// The announcer's voice: recorded clips (public/voice, made by scripts/voice) played one after another. A line
// that was never recorded, such as one for a game still being built, is read by the browser's own voice.
import type { SpokenLine } from '../minigames/types';
import { clipsFor, lineText } from './speech';

type Manifest = Readonly<Record<string, readonly [file: string, ms: number]>>;

const NAME_GAP_S = 0.1;   // between the clips of a line; each clip has its own short tail as well
const LATEST_START_MS = 2500; // clips slower than this to arrive are not played: the moment has gone
const KEEP_CLIPS = 160;

export interface Voice {
  speak(line: SpokenLine): void;
  cancel(): void;
  prepare(lines: readonly SpokenLine[]): void; // fetch now what will be said soon
}

export function createVoice(ctx: AudioContext, out: AudioNode, onSpeaking: (on: boolean) => void): Voice {
  const manifest: Promise<Manifest> = import('./voice-manifest.json').then((m) => m.default as unknown as Manifest).catch(() => ({}));
  const clips = new Map<string, Promise<AudioBuffer>>();
  let playing: AudioBufferSourceNode[] = [];
  let turn = 0;

  function clip(file: string): Promise<AudioBuffer> {
    let p = clips.get(file);
    if (!p) {
      p = fetch(`/voice/${file}.mp3`).then(async (res) => {
        if (!res.ok) throw new Error(`voice clip ${file}: ${res.status}`);
        return ctx.decodeAudioData(await res.arrayBuffer());
      });
      p.catch(() => clips.delete(file)); // tried again next time
    }
    clips.delete(file);
    clips.set(file, p); // newest last
    if (clips.size > KEEP_CLIPS) clips.delete(clips.keys().next().value!);
    return p;
  }

  async function load(line: SpokenLine): Promise<AudioBuffer[] | null> {
    const m = await manifest;
    const keys = clipsFor(line, (k) => Object.hasOwn(m, k));
    return keys && Promise.all(keys.map((k) => clip(m[k]![0])));
  }

  function cancel(): void {
    turn++;
    for (const s of playing) {
      s.onended = null;
      s.stop();
    }
    playing = [];
    window.speechSynthesis?.cancel();
    onSpeaking(false);
  }

  function robot(text: string): void {
    const synth = window.speechSynthesis;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return;
    const u = new SpeechSynthesisUtterance(text);
    u.onstart = () => onSpeaking(true);
    u.onend = u.onerror = () => onSpeaking(false);
    synth.speak(u);
  }

  return {
    speak(line) {
      cancel();
      const mine = turn;
      const asked = performance.now();
      load(line).then(
        (buffers) => {
          if (mine !== turn || performance.now() - asked > LATEST_START_MS) return;
          if (!buffers) return robot(lineText(line));
          let at = ctx.currentTime + 0.02;
          playing = buffers.map((buffer) => {
            const s = ctx.createBufferSource();
            s.buffer = buffer;
            s.connect(out);
            s.start(at);
            at += buffer.duration + NAME_GAP_S;
            return s;
          });
          onSpeaking(true);
          playing.at(-1)!.onended = () => mine === turn && onSpeaking(false);
        },
        (err) => console.warn('announcer:', err),
      );
    },
    cancel,
    prepare(lines) {
      for (const line of lines) load(line).catch(() => {});
    },
  };
}
