// The stage's sound: music (music.ts), the announcer (voice.ts) and effects, each on a fader of its own into
// one limiter. Every entry point swallows errors: headless browsers and locked-down TVs may have no audio, or
// a context that never starts.
import { createMusic, type MusicPlayer } from './music';
import type { TuneId } from './tunes';
import { createVoice, type Voice } from './voice';
import type { SpokenLine } from '../minigames/types';

const MUTE_KEY = 'pixelparty.muted';
const MUSIC_LEVEL = 0.6;
const MUSIC_UNDER_SPEECH = 0.18;
const midi = (n: number): number => 440 * Math.pow(2, (n - 69) / 12);

export interface Audio {
  unlock(): void;
  readonly muted: boolean;
  setMuted(m: boolean): void;
  music(tune: TuneId | null): void; // the tune already playing carries on
  hurry(on: boolean): void;         // the tune a little faster, until the next one
  speak(line: SpokenLine): void;
  cancelSpeech(): void;
  prepare(lines: readonly SpokenLine[]): void; // lines likely to be wanted soon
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
  let effects: AudioNode | null = null;
  let player: MusicPlayer | null = null;
  let voice: Voice | null = null;
  let muted = loadMuted();
  let tune: TuneId | null = null;

  function quietly(fn: () => void): void {
    try {
      fn();
    } catch {
      // the show goes on without this sound
    }
  }

  function ready(): AudioContext | null {
    return ctx && ctx.state === 'running' ? ctx : null;
  }

  function build(): void {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.18;
    limiter.connect(ctx.destination);
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(limiter);
    musicBus = ctx.createGain();
    musicBus.gain.value = MUSIC_LEVEL;
    musicBus.connect(master);
    effects = master;
    const voiceBus = ctx.createGain();
    voiceBus.gain.value = 1;
    voiceBus.connect(master);
    player = createMusic(ctx, musicBus);
    voice = createVoice(ctx, voiceBus, duck);
  }

  function duck(down: boolean): void {
    if (ctx && musicBus) musicBus.gain.setTargetAtTime(down ? MUSIC_UNDER_SPEECH : MUSIC_LEVEL, ctx.currentTime, down ? 0.06 : 0.25);
  }

  function tone(opts: {
    freq: number; at: number; dur: number; type?: OscillatorType; gain?: number;
    to?: number; attack?: number; lowpass?: number;
  }): void {
    const c = ctx;
    if (!c || !effects) return;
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
    g.connect(effects);
    osc.start(opts.at);
    osc.stop(opts.at + opts.dur + 0.05);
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
    unlock() {
      quietly(() => {
        if (!ctx) build();
        void ctx?.resume().catch(() => {});
        player?.play(tune);
      });
    },
    get muted() {
      return muted;
    },
    setMuted(m) {
      muted = m;
      quietly(() => localStorage.setItem(MUTE_KEY, m ? '1' : '0')); // storage blocked: the choice just won't persist
      quietly(() => {
        if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.05);
        if (m) voice?.cancel();
      });
    },
    music(next) {
      tune = next;
      quietly(() => player?.play(next));
    },
    hurry(on) {
      quietly(() => player?.setRate(on ? 1.18 : 1));
    },
    speak(line) {
      if (!muted && ready()) quietly(() => voice?.speak(line));
    },
    cancelSpeech() {
      quietly(() => voice?.cancel());
    },
    prepare(lines) {
      quietly(() => voice?.prepare(lines));
    },
    sfx(name) {
      if (!muted) quietly(() => sfxTable[name]());
    },
  };
}
