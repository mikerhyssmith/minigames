// Plays the tunes (tunes.ts) with a small chip synth: pulse-wave melody with an echo, chord stabs, bass and
// drums made from noise. Works on any BaseAudioContext, so a tune can also be rendered to a file.
import { TUNES, chordAt, parseBar, type Note, type Tune, type TuneId } from './tunes';

const STEPS = 16;
const freq = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
// The pitch class `pc` in the octave that starts at MIDI note `low`.
const from = (low: number, pc: number): number => low + ((pc - (low % 12) + 12) % 12);

interface Voices {
  ctx: BaseAudioContext;
  dry: AudioNode;
  echo: AudioNode;
  noise: AudioBuffer;
  waves: Record<'pulse' | 'thin' | 'comp', PeriodicWave>;
}

// A pulse wave by its harmonics: 0.5 is a square, narrower is thinner and reedier. Forty harmonics keep the
// edge without the fizz.
function pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const n = 40;
  const real = new Float32Array(n);
  for (let k = 1; k < n; k++) real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
  return ctx.createPeriodicWave(real, new Float32Array(n));
}

export function createVoices(ctx: BaseAudioContext, out: AudioNode): Voices {
  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate / 2), ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  const echo = ctx.createGain();
  echo.gain.value = 0.22;
  const delay = ctx.createDelay(1);
  delay.delayTime.value = 0.31;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.3;
  const dull = ctx.createBiquadFilter();
  dull.type = 'lowpass';
  dull.frequency.value = 2200;
  echo.connect(delay);
  delay.connect(dull);
  dull.connect(out);
  dull.connect(feedback);
  feedback.connect(delay);

  return { ctx, dry: out, echo, noise, waves: { pulse: pulseWave(ctx, 0.25), thin: pulseWave(ctx, 0.125), comp: pulseWave(ctx, 0.5) } };
}

interface Tone { midi: number; at: number; dur: number; gain: number; wave: PeriodicWave | OscillatorType; lowpass: number; echo?: boolean; vibrato?: boolean; pan?: number }

function tone(v: Voices, o: Tone): void {
  const { ctx } = v;
  const osc = ctx.createOscillator();
  if (o.wave instanceof PeriodicWave) osc.setPeriodicWave(o.wave);
  else osc.type = o.wave;
  osc.frequency.value = freq(o.midi);
  const end = o.at + o.dur;
  if (o.vibrato && o.dur > 0.35) {
    // Only once the note has settled, as a player would.
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = 5.5;
    depth.gain.setValueAtTime(0, o.at);
    depth.gain.setValueAtTime(0, o.at + 0.2);
    depth.gain.linearRampToValueAtTime(9, o.at + 0.4); // cents
    lfo.connect(depth);
    depth.connect(osc.detune);
    lfo.start(o.at);
    lfo.stop(end + 0.1);
  }
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = o.lowpass;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, o.at);
  g.gain.linearRampToValueAtTime(o.gain, o.at + 0.006);
  g.gain.setTargetAtTime(o.gain * 0.55, o.at + 0.006, 0.09);
  g.gain.setTargetAtTime(0, Math.max(o.at + 0.02, end - 0.02), 0.025);
  const pan = ctx.createStereoPanner();
  pan.pan.value = o.pan ?? 0;
  osc.connect(filter).connect(g).connect(pan);
  pan.connect(v.dry);
  if (o.echo) pan.connect(v.echo);
  osc.start(o.at);
  osc.stop(end + 0.15);
}

function drum(v: Voices, kind: 'kick' | 'snare' | 'hat', at: number, level: number): void {
  const { ctx } = v;
  const hit = (node: AudioNode, gain: number, decay: number): void => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain * level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + decay);
    node.connect(g).connect(v.dry);
  };
  if (kind !== 'hat') {
    const body = ctx.createOscillator();
    const [high, low] = kind === 'kick' ? [150, 48] : [240, 150];
    body.type = kind === 'kick' ? 'sine' : 'triangle';
    body.frequency.setValueAtTime(high, at);
    body.frequency.exponentialRampToValueAtTime(low, at + 0.07);
    hit(body, kind === 'kick' ? 0.5 : 0.16, kind === 'kick' ? 0.2 : 0.11);
    body.start(at);
    body.stop(at + 0.25);
  }
  if (kind !== 'kick') {
    const src = ctx.createBufferSource();
    src.buffer = v.noise;
    const f = ctx.createBiquadFilter();
    f.type = kind === 'hat' ? 'highpass' : 'bandpass';
    f.frequency.value = kind === 'hat' ? 8000 : 2100;
    f.Q.value = 0.6;
    src.connect(f);
    hit(f, kind === 'hat' ? 0.07 : 0.24, kind === 'hat' ? 0.045 : 0.15);
    src.start(at, Math.random() * 0.2);
    src.stop(at + 0.2);
  }
}

const bars = new Map<string, Note[]>();
function notesOf(bar: string): Note[] {
  let n = bars.get(bar);
  if (!n) bars.set(bar, (n = parseBar(bar).notes));
  return n;
}

const LEADS = {
  pulse: { gain: 0.17, lowpass: 4200 },
  thin: { gain: 0.19, lowpass: 5000 },
  soft: { gain: 0.27, lowpass: 2600 },
} as const;

const ARP = [0, 1, 2, 1];

export const stepSeconds = (tune: Tune, rate = 1): number => 60 / (tune.bpm * rate) / 4;

// One sixteenth of a tune. `step` counts on for ever; the tune goes round.
function playStep(v: Voices, tune: Tune, step: number, at: number, len: number): void {
  const bar = Math.floor(step / STEPS) % tune.chords.length;
  const s = step % STEPS;
  const chord = chordAt(tune.chords[bar]!, s);
  const t = at + (s % 2 ? tune.swing * len : 0);

  const lead = LEADS[tune.lead];
  const wave: Tone['wave'] = tune.lead === 'soft' ? 'triangle' : v.waves[tune.lead];
  for (const n of notesOf(tune.melody[bar]!)) {
    if (n.step === s) tone(v, { midi: n.midi, at: t, dur: n.len * len * 0.9, gain: lead.gain, wave, lowpass: lead.lowpass, echo: true, vibrato: true });
  }

  const comp = tune.comp[s]!;
  if (comp !== '.') {
    const dur = tune.lead === 'soft' ? len * 5 : len * 0.9;
    chord.tones.forEach((pc, i) => tone(v, { midi: from(55, pc), at: t, dur, gain: comp === 'x' ? 0.06 : 0.04, wave: v.waves.comp, lowpass: 1500, pan: i % 2 ? 0.35 : -0.35 }));
  }
  if (tune.arp) {
    const pc = chord.tones[ARP[s % 4]!]!;
    tone(v, { midi: from(67, pc), at: t, dur: len * 0.7, gain: 0.028, wave: v.waves.pulse, lowpass: 2600, pan: s % 4 < 2 ? 0.5 : -0.5 });
  }
  const b = tune.bass[s]!;
  if (b !== '.') {
    const root = from(33, chord.root);
    const midi = b === 'o' ? root + 12 : b === '5' ? from(33, chord.root) + 7 : root;
    tone(v, { midi, at: t, dur: len * 1.6, gain: 0.23, wave: 'triangle', lowpass: 1200 });
  }
  for (const kind of ['kick', 'snare', 'hat'] as const) {
    const h = tune[kind][s]!;
    if (h !== '.') drum(v, kind, t, h === 'x' ? 1 : 0.45);
  }
}

export interface MusicPlayer {
  play(id: TuneId | null): void; // null: silence. The tune already playing carries on.
  setRate(rate: number): void;   // 1 is the tune's own speed
}

const AHEAD_S = 0.35;
const TICK_MS = 100;
const FADE_S = 0.12;

export function createMusic(ctx: BaseAudioContext, out: AudioNode): MusicPlayer {
  let current: { id: TuneId; deck: GainNode; voices: Voices; step: number; next: number } | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let rate = 1;

  function schedule(): void {
    if (!current || ctx.state !== 'running') return;
    const tune = TUNES[current.id];
    const len = stepSeconds(tune, rate);
    // The page was asleep: pick the tune up from here and not from where it would have been.
    if (current.next < ctx.currentTime) current.next = ctx.currentTime + 0.05;
    while (current.next < ctx.currentTime + AHEAD_S) {
      playStep(current.voices, tune, current.step++, current.next, len);
      current.next += len;
    }
  }

  function stop(): void {
    if (!current) return;
    const { deck } = current;
    current = null;
    deck.gain.setTargetAtTime(0, ctx.currentTime, FADE_S);
    setTimeout(() => deck.disconnect(), 1500);
  }

  return {
    play(id) {
      if (current?.id === id) return;
      stop();
      rate = 1;
      if (id) {
        const deck = ctx.createGain();
        deck.connect(out);
        current = { id, deck, voices: createVoices(ctx, deck), step: 0, next: 0 };
        timer ??= setInterval(schedule, TICK_MS);
        schedule();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
    setRate(r) {
      rate = r;
    },
  };
}

// The first `seconds` of a tune, all at once: for an OfflineAudioContext.
export function scheduleTune(ctx: BaseAudioContext, out: AudioNode, id: TuneId, seconds: number): void {
  const voices = createVoices(ctx, out);
  const len = stepSeconds(TUNES[id]);
  for (let i = 0; i * len < seconds; i++) playStep(voices, TUNES[id], i, i * len, len);
}
