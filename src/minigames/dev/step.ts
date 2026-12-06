// Step mode for the dev page (dev-games.html?game=<id>&step=1): a virtual clock that moves only when
// told, so a gameplay critic (or a script) can play a game frame by frame from screenshots.
//
// Everything time-based reads that one clock: the kit (setKitClock), the dev relay, ctx.now(), the
// intro card's hand and the countdown. requestAnimationFrame is replaced by a virtual one that runs
// once per 1/60 s of virtual time inside advance(), so a game steps exactly as it would on a phone
// but without waiting for real frames. Pointer events get the virtual time as their timeStamp (the
// kit judges taps by it), so a hold of 600 virtual ms is a hold however fast the script dispatches it.
//
// Sequence, on the virtual clock (0 = the intro card appears): intro card until 6000, the game
// mounted in its ready state under the countdown until 10000 (go), play until finish() or time-up,
// then done. Same numbers as the room's beats (INTRO_MS, COUNTDOWN_MS).

import { COUNTDOWN_MS, INTRO_MS } from '../../shared/constants';
import { setKitClock } from '../kit';
import { GESTURE_CAPTIONS, PAL, PX_H, PX_W, createPixelCanvas, drawGestureHint, text, textWidth, type PixelCanvas } from '../pixel';
import type { MinigameInstance, MinigameModule, MinigamePlayer } from '../types';
import type { MinigameMeta } from '../meta';
import { countdownSpot } from '../../play/logic';
import { createDevRelay, type DevRelay } from './relay';

export const STEP_CHUNK_MS = 1000 / 60;

export type StepPhase = 'intro' | 'countdown' | 'playing' | 'done';

export interface DevStepApi {
  advance(ms: number): Promise<void>;
  t(): number;
  phase(): StepPhase;
  score(): number | null;
}

interface Timer {
  id: number;
  at: number;
  fn: () => void;
}

// A clock with timers, moved by advanceTo only.
export class VirtualClock {
  t = 0;
  private timers: Timer[] = [];
  private nextId = 1;

  now = (): number => this.t;

  setTimer = (fn: () => void, ms: number): number => {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + Math.max(0, ms), fn });
    return id;
  };

  clearTimer = (handle: unknown): void => {
    this.timers = this.timers.filter((x) => x.id !== handle);
  };

  // Moves to `target`, firing every timer that falls due on the way, each with the clock set to its own time.
  advanceTo(target: number): void {
    for (;;) {
      let next: Timer | null = null;
      for (const x of this.timers) if (x.at <= target && (!next || x.at < next.at)) next = x; // first of equals stays first
      if (!next) break;
      this.timers = this.timers.filter((x) => x !== next);
      this.t = Math.max(this.t, next.at);
      try {
        next.fn();
      } catch (err) {
        console.error(err);
      }
    }
    this.t = Math.max(this.t, target);
  }
}

// What the phone's big countdown says at `now` (src/play/logic.ts, countdownLabel).
export function stepCountdownLabel(goAt: number, now: number, goWord = 'GO!'): string | null {
  const remaining = goAt - now;
  if (remaining <= 0) return remaining > -700 && goWord !== '' ? goWord : null;
  if (remaining > 3000) return 'Get ready';
  return String(Math.ceil(remaining / 1000));
}

// Greedy word wrap into lines of at most `width` art pixels.
export function wrapPixelText(str: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of str.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next) > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// A plain stand-in for the intro card the art team builds in src/play: title, instruction, how, gesture hand.
export function drawIntroCard(c: CanvasRenderingContext2D, meta: MinigameMeta, t: number): void {
  c.fillStyle = PAL.night;
  c.fillRect(0, 0, PX_W, PX_H);
  text(c, meta.title.toUpperCase(), PX_W / 2, 26, { align: 'center', scale: 2, colour: PAL.yellow, shadow: true });
  let y = 56;
  for (const line of wrapPixelText(meta.instruction, PX_W - 16)) {
    text(c, line, PX_W / 2, y, { align: 'center', colour: PAL.white });
    y += 12;
  }
  y += 6;
  for (const line of wrapPixelText(meta.howTo ?? '', PX_W - 16)) {
    text(c, line, PX_W / 2, y, { align: 'center', colour: PAL.mist });
    y += 12;
  }
  if (meta.gesture) drawGestureHint(c, meta.gesture, PX_W / 2, 214, t, GESTURE_CAPTIONS[meta.gesture]);
  else text(c, 'NO GESTURE', PX_W / 2, 214, { align: 'center', colour: PAL.slate });
}

export interface StepOptions {
  meta: MinigameMeta;
  seed: number;
  players: MinigamePlayer[];
  module: MinigameModule;
  frame: HTMLElement; // the phone-shaped frame (the countdown goes over it)
  box: HTMLElement;   // where the intro card and then the game are drawn
  setInfo(html: string): void;
  setState(state: 'idle' | 'countdown' | 'playing' | 'done'): void;
  onScore(score: number, early: boolean): void;
  onProgress(value: number): void;
}

export interface StepHandle {
  api: DevStepApi;
  instance(): MinigameInstance | null;
  relay: DevRelay;
  destroy(): void;
}

export function startStep(o: StepOptions): StepHandle {
  const { meta } = o;
  const clock = new VirtualClock();
  const goAt = INTRO_MS + COUNTDOWN_MS;

  // A virtual requestAnimationFrame: callbacks run once per chunk of virtual time.
  const realRaf = window.requestAnimationFrame.bind(window);
  const realCancel = window.cancelAnimationFrame.bind(window);
  let rafQueue = new Map<number, FrameRequestCallback>();
  let rafId = 1;
  window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    const id = rafId++;
    rafQueue.set(id, cb);
    return id;
  };
  window.cancelAnimationFrame = (id: number): void => {
    rafQueue.delete(id);
  };

  // Pointer events carry virtual time, so the kit's tap test (press length) is judged on it.
  const stamp = (e: Event): void => {
    try {
      Object.defineProperty(e, 'timeStamp', { value: clock.now(), configurable: true });
    } catch {
      // an event that cannot be changed keeps its real time
    }
  };
  const pointerEvents = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const;
  for (const name of pointerEvents) window.addEventListener(name, stamp, true);

  setKitClock(clock.now);

  const relay = createDevRelay({ players: o.players, durationMs: meta.durationMs, clock });
  relay.open(goAt);

  let phase: StepPhase = 'intro';
  let score: number | null = null;
  let instance: MinigameInstance | null = null;
  let intro: PixelCanvas | null = createPixelCanvas(o.box, PX_W, PX_H, () => drawIntro());
  let destroyed = false;

  const overlay = document.createElement('div');
  overlay.className = 'dev-countdown dev-step-count';
  overlay.hidden = true;
  o.frame.appendChild(overlay);

  function drawIntro(): void {
    if (!intro) return;
    drawIntroCard(intro.c, meta, clock.t);
    intro.present();
  }

  const finalize = (value: number, early: boolean): void => {
    if (score !== null) return;
    score = value;
    phase = 'done';
    o.setState('done');
    o.onScore(value, early);
  };

  clock.setTimer(() => {
    // The card goes, the game is mounted in its ready state.
    intro?.destroy();
    intro = null;
    phase = 'countdown';
    o.setState('countdown');
    instance = o.module.mount(o.box, {
      seed: o.seed,
      durationMs: meta.durationMs,
      me: o.players[0]!,
      players: o.players,
      now: () => clock.now() - goAt,
      reportProgress: o.onProgress,
      finish: (value) => finalize(value, true),
      ...relay.playerContext(o.players[0]!.id),
    });
  }, INTRO_MS);
  clock.setTimer(() => {
    phase = 'playing';
    o.setState('playing');
    instance!.start();
  }, goAt);
  clock.setTimer(() => {
    if (score === null) finalize(instance!.end(), false);
  }, goAt + meta.durationMs);

  drawIntro();
  o.setState('idle');

  const runFrame = (): void => {
    const queue = rafQueue;
    rafQueue = new Map();
    for (const cb of queue.values()) {
      try {
        cb(clock.t);
      } catch (err) {
        console.error(err);
      }
    }
    drawIntro();
    const label = phase === 'countdown' || (phase === 'playing' && clock.t < goAt + 700) ? stepCountdownLabel(goAt, clock.t, meta.goWord) : null;
    overlay.hidden = label === null;
    if (label !== null) {
      overlay.textContent = label;
      // Placed as the phone shell places it (src/play/logic.ts, countdownSpot): above the picture when
      // there is a strip there, otherwise a badge in the picture's top right corner.
      const box = o.box.getBoundingClientRect();
      const frame = o.frame.getBoundingClientRect();
      const spot = countdownSpot(box.width, box.height, window.devicePixelRatio || 1, Math.min(box.width / PX_W, box.height / PX_H));
      const corner = spot.place === 'corner';
      overlay.classList.toggle('dev-step-corner', corner);
      overlay.classList.toggle('dev-step-word', corner && !/^\d+$/.test(label));
      overlay.style.top = corner ? `${box.top - frame.top + spot.top}px` : '';
      overlay.style.right = corner ? `${frame.right - box.right + spot.right}px` : '';
    }
    if (phase !== 'done') o.setInfo(`${meta.icon} ${meta.title} &middot; step mode &middot; ${phase} &middot; t = ${Math.round(clock.t - goAt)} ms`);
  };
  runFrame();

  const twoFrames = (): Promise<void> => new Promise((resolve) => realRaf(() => realRaf(() => resolve())));

  const api: DevStepApi = {
    async advance(ms) {
      if (destroyed) return;
      const target = clock.t + Math.max(0, Number(ms) || 0);
      let first = true;
      while (first || clock.t < target) {
        first = false;
        clock.advanceTo(Math.min(target, clock.t + STEP_CHUNK_MS));
        runFrame();
      }
      await twoFrames();
    },
    t: () => clock.t - goAt,
    phase: () => phase,
    score: () => score,
  };

  return {
    api,
    instance: () => instance,
    relay,
    destroy() {
      destroyed = true;
      instance?.destroy();
      instance = null;
      intro?.destroy();
      intro = null;
      overlay.remove();
      relay.close();
      for (const name of pointerEvents) window.removeEventListener(name, stamp, true);
      window.requestAnimationFrame = realRaf;
      window.cancelAnimationFrame = realCancel;
      rafQueue.clear();
      setKitClock(null);
    },
  };
}
