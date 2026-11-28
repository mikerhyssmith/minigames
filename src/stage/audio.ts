// All sound is synthesised with Web Audio; the announcer uses speechSynthesis.
// Every entry point swallows errors: headless browsers and locked-down TVs may
// have no audio, a suspended context, or no speech at all.

export type MusicMode = 'off' | 'chill' | 'urgent';

const MUTE_KEY = 'stage-muted';
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

// Four-bar progression (root MIDI note, chord tones) for the grooves.
const CHORDS = [
  { root: 45, tones: [57, 60, 64, 67] }, // Am7
  { root: 41, tones: [53, 57, 60, 64] }, // Fmaj7
  { root: 48, tones: [55, 60, 64, 67] }, // C
  { root: 43, tones: [55, 59, 62, 65] }, // G7
];

export interface Audio {
  unlock(): void;
  readonly muted: boolean;
  setMuted(m: boolean): void;
  music(mode: MusicMode): void;
  speak(text: string): void;
  cancelSpeech(): void;
  sfx(name: Sfx): void;
}

export type Sfx = 'join' | 'emote' | 'ready' | 'beep' | 'go' | 'row' | 'winner' | 'award' | 'fanfare' | 'lead' | 'tick';

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export function createAudio(): Audio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicBus: GainNode | null = null;
  let noise: AudioBuffer | null = null;
  let muted = loadMuted();
  let mode: MusicMode = 'off';
  let timer: ReturnType<typeof setInterval> | null = null;
  let nextStep = 0;
  let nextTime = 0;
  let speaking = 0;
  let speechSafety: ReturnType<typeof setTimeout> | null = null;

  function ready(): AudioContext | null {
    return ctx && ctx.state === 'running' ? ctx : null;
  }

  function unlock(): void {
    try {
      if (!ctx) {
        const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return;
        ctx = new Ctor();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 0.8;
        master.connect(ctx.destination);
        musicBus = ctx.createGain();
        musicBus.gain.value = 0.5;
        musicBus.connect(master);
        noise = ctx.createBuffer(1, ctx.sampleRate / 4, ctx.sampleRate);
        const data = noise.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      }
      void ctx.resume().catch(() => {});
      applyMusic();
    } catch {
      ctx = null;
    }
  }

  function tone(opts: {
    freq: number; at: number; dur: number; type?: OscillatorType; gain?: number;
    to?: number; bus?: AudioNode; attack?: number; lowpass?: number;
  }): void {
    const c = ctx;
    if (!c || !master) return;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(opts.freq, opts.at);
    if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to, opts.at + opts.dur);
    const peak = opts.gain ?? 0.2;
    g.gain.setValueAtTime(0.0001, opts.at);
    g.gain.exponentialRampToValueAtTime(peak, opts.at + (opts.attack ?? 0.01));
    g.gain.exponentialRampToValueAtTime(0.0001, opts.at + opts.dur);
    let out: AudioNode = osc;
    if (opts.lowpass) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.lowpass;
      osc.connect(f);
      out = f;
    }
    out.connect(g);
    g.connect(opts.bus ?? master);
    osc.start(opts.at);
    osc.stop(opts.at + opts.dur + 0.05);
  }

  function hat(at: number, gain: number): void {
    const c = ctx;
    if (!c || !noise || !musicBus) return;
    const src = c.createBufferSource();
    src.buffer = noise;
    const f = c.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 7000;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05);
    src.connect(f);
    f.connect(g);
    g.connect(musicBus);
    src.start(at);
    src.stop(at + 0.06);
  }

  // One sixteenth step of the groove.
  function playStep(step: number, at: number, urgent: boolean): void {
    const bar = Math.floor(step / 16) % CHORDS.length;
    const s = step % 16;
    const chord = CHORDS[bar]!;
    const bus = musicBus!;
    if (urgent) {
      if (s % 4 === 0) tone({ freq: 140, to: 45, at, dur: 0.16, gain: 0.5, bus });
      if (s % 2 === 0) tone({ freq: midi(chord.root - 12 + (s % 8 === 6 ? 7 : 0)), at, dur: 0.12, type: 'sawtooth', gain: 0.16, bus, lowpass: 600 });
      if (s % 2 === 1) hat(at, 0.12);
      if (s % 4 === 2) tone({ freq: midi(chord.tones[(s >> 1) % 4]! + 12), at, dur: 0.1, type: 'square', gain: 0.05, bus, lowpass: 2500 });
      if (s === 4 || s === 12) hat(at, 0.25);
    } else {
      if (s === 0 || s === 8) tone({ freq: 120, to: 45, at, dur: 0.18, gain: 0.4, bus });
      if (s === 0 || s === 6 || s === 10) tone({ freq: midi(chord.root), at, dur: 0.3, type: 'triangle', gain: 0.3, bus });
      if (s % 2 === 0) hat(at, s % 4 === 2 ? 0.1 : 0.04);
      if (s % 2 === 0) tone({ freq: midi(chord.tones[(s >> 1) % 4]! + 12), at, dur: 0.22, type: 'sine', gain: 0.11, bus });
      if (s === 3 || s === 11) tone({ freq: midi(chord.tones[2]! + 12), at, dur: 0.3, type: 'triangle', gain: 0.07, bus });
    }
  }

  function schedule(): void {
    const c = ready();
    if (!c || mode === 'off') return;
    const urgent = mode === 'urgent';
    const stepLen = 60 / (urgent ? 142 : 96) / 4;
    if (nextTime < c.currentTime) nextTime = c.currentTime + 0.05;
    while (nextTime < c.currentTime + 0.3) {
      playStep(nextStep, nextTime, urgent);
      nextStep++;
      nextTime += stepLen;
    }
  }

  function applyMusic(): void {
    if (mode === 'off' || !ctx) {
      if (timer) clearInterval(timer);
      timer = null;
      return;
    }
    if (!timer) {
      nextTime = 0;
      timer = setInterval(() => {
        try {
          schedule();
        } catch {
          // keep the show going without music
        }
      }, 100);
    }
  }

  function duck(down: boolean): void {
    if (!ctx || !musicBus) return;
    musicBus.gain.setTargetAtTime(down ? 0.15 : 0.5, ctx.currentTime, 0.1);
  }

  function endSpeech(): void {
    speaking = 0;
    if (speechSafety) clearTimeout(speechSafety);
    speechSafety = null;
    duck(false);
  }

  function chime(notes: number[], opts: { step: number; type?: OscillatorType; gain?: number; dur?: number }): void {
    const c = ready();
    if (!c) return;
    notes.forEach((n, i) => tone({ freq: midi(n), at: c.currentTime + i * opts.step, dur: opts.dur ?? 0.35, type: opts.type ?? 'triangle', gain: opts.gain ?? 0.25 }));
  }

  const sfxTable: Record<Sfx, () => void> = {
    join: () => chime([76, 83], { step: 0.07, gain: 0.22 }),
    emote: () => {
      const c = ready();
      if (c) tone({ freq: 500, to: 900, at: c.currentTime, dur: 0.12, gain: 0.12 });
    },
    ready: () => chime([60], { step: 0, type: 'sine', gain: 0.18, dur: 0.2 }),
    beep: () => chime([69], { step: 0, type: 'square', gain: 0.14, dur: 0.22 }),
    tick: () => chime([81], { step: 0, type: 'sine', gain: 0.1, dur: 0.08 }),
    go: () => chime([76, 81, 88], { step: 0.0, type: 'square', gain: 0.12, dur: 0.7 }),
    row: () => chime([64, 71], { step: 0.06, gain: 0.18, dur: 0.2 }),
    winner: () => chime([67, 72, 76, 79, 84], { step: 0.09, type: 'square', gain: 0.1, dur: 0.5 }),
    lead: () => chime([72, 79, 84], { step: 0.08, type: 'triangle', gain: 0.22, dur: 0.4 }),
    award: () => chime([79, 84, 91], { step: 0.1, type: 'sine', gain: 0.22, dur: 0.6 }),
    fanfare: () => chime([60, 64, 67, 72, 67, 72, 76, 79, 84], { step: 0.13, type: 'square', gain: 0.09, dur: 0.6 }),
  };

  return {
    unlock,
    get muted() {
      return muted;
    },
    setMuted(m) {
      muted = m;
      try {
        localStorage.setItem(MUTE_KEY, m ? '1' : '0');
      } catch {
        // storage blocked: the choice just won't persist
      }
      try {
        if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
        if (m) window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
    },
    music(next) {
      mode = next;
      try {
        applyMusic();
      } catch {
        // ignore
      }
    },
    speak(text) {
      try {
        const synth = window.speechSynthesis;
        if (muted || !synth || typeof SpeechSynthesisUtterance === 'undefined') return;
        synth.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 1.05;
        u.pitch = 1.15;
        u.onstart = () => {
          speaking++;
          duck(true);
        };
        u.onend = endSpeech;
        u.onerror = endSpeech;
        synth.speak(u);
        if (speechSafety) clearTimeout(speechSafety);
        speechSafety = setTimeout(endSpeech, 15000);
      } catch {
        // no speech available
      }
    },
    cancelSpeech() {
      try {
        window.speechSynthesis?.cancel();
      } catch {
        // ignore
      }
      if (speaking || speechSafety) endSpeech();
    },
    sfx(name) {
      try {
        if (!muted) sfxTable[name]();
      } catch {
        // ignore
      }
    },
  };
}
