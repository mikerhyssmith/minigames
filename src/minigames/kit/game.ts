// mountGame: turns a small Game (rules, input, drawing) into a correct
// MinigameInstance on a canvas arena. It owns the lifecycle so a game file
// does not: ready state before start(), fixed 1/60 s steps with full catch-up,
// finish reported once, end() returning the same score, input ignored outside
// play, the final frame left visible, destroy() cleaning up.

import type { GameMessage, MinigameContext, MinigameInstance } from '../types';
import { createGhosts, type Ghosts } from './ghosts';
import { createArena, type Arena } from './arena';
import { bindInput, type InputHandlers } from './input';
import { inputLag } from './geometry';
import { Session, type Phase } from './session';
import { CALM_FPS, FAST_FPS, frameDue } from '../../client/frames';

export interface Frame {
  t: number;       // game time in ms, a whole number of 1/60 s steps
  phase: Phase;
  overMs: number;  // wall ms since the game ended (0 while playing), capped at AFTERGLOW_MS; for cosmetics only
  // Wall ms since the game was mounted, while it waits in its ready state (the countdown); 0 from
  // go. The ready state is a demonstration and is drawn every frame: move it with this.
  readyMs: number;
}

export interface Game {
  // One 1/60 s step. t is game time in ms at the end of the step. Call
  // kit.finish(score) here when the player is done; no more steps follow.
  update(dtMs: number, t: number): void;
  // Draw the current state. Called every animation frame (in the ready state too:
  // the countdown is a demonstration), and once on every phase change and resize. c is in logical units (360 x 640), already clipped;
  // in pixel mode (mountGame's { pixel: true }) it is a 180 x 320 art-pixel
  // buffer, smoothing off (input and ghosts stay in logical units; see toPx).
  draw(c: CanvasRenderingContext2D, f: Frame): void;
  // The score if time runs out (end() returns it unless finish already ran).
  score(): number;
  // The score the kit is handing to the server, told once: after finish(score), or at time-up
  // with what score() gave. Send the round's last message from here (kit.send, not volatile) and
  // the stage has the same number before the reveal, with nothing left to stop early for.
  handIn?(score: number): void;
}

export interface Kit {
  ctx: MinigameContext;
  arena: Arena;
  readonly phase: Phase;
  // Game time right now in ms (continuous, 0 before start). Input handlers
  // also receive the game time of the press, so a press can be judged against
  // the world as the player saw it. Frame.t is the simulated time instead.
  readonly t: number;
  finish(score: number): void;
  // Progress 0..1 for the stage; ignored outside play.
  progress(value: number): void;
  // Bind pointer input. Handlers only fire while playing.
  input(handlers: InputHandlers): void;
  // The game channel (ctx.send and ctx.onMessage). Register handlers inside
  // the build function: messages that arrive before it returns are held and
  // delivered to every handler, in order, as soon as it has. Several handlers
  // are fine; the kit's own (ghosts) is one of them.
  send(data: unknown, opts?: { volatile?: boolean }): void;
  onMessage(handler: (m: GameMessage) => void): () => void;
  // Other players as translucent avatars, and publishing your own position.
  readonly ghosts: Ghosts;
}

// The kit's time source: performance.now unless the dev page's step mode (docs: README, "Minigame
// dev harness") has set its own. Read at every call, so a hook set before mountGame runs governs
// the session, the channel clock and the afterglow. Nothing in production sets it.
let kitClock: (() => number) | null = null;
export function setKitClock(now: (() => number) | null): void {
  kitClock = now;
}
const clockNow = (): number => (kitClock ? kitClock() : performance.now());

const TOUCHED_MS = 400; // a calm game is drawn at full rate this long after a touch
export const AFTERGLOW_MS = 1200; // how long to keep animating after the game ends

export function mountGame(
  container: HTMLElement,
  ctx: MinigameContext,
  build: (kit: Kit) => Game,
  // calm: little moves (a quiz, a clicker, a sheet of paper), so it is drawn less often, except while it is touched.
  opts: { pixel?: boolean; calm?: boolean } = {},
): MinigameInstance {
  let game: Game;
  let raf = 0;
  let wait: ReturnType<typeof setTimeout> | null = null;
  let drawnAt = -Infinity;
  let touchedAt = -Infinity;
  let overAt = 0;
  const mountedAt = clockNow();
  let destroyed = false;
  let startedAt: number | null = null; // clockNow() at start(); the game clock of the channel
  const unbind: Array<() => void> = [];
  const handlers: Array<(m: GameMessage) => void> = [];
  let held: GameMessage[] | null = []; // until build() has returned
  const dispatch = (m: GameMessage): void => {
    if (held) {
      held.push(m);
      return;
    }
    for (const h of [...handlers]) {
      try {
        h(m);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const markOver = (): void => {
    overAt = clockNow();
    loop();
  };

  const session = new Session({
    durationMs: ctx.durationMs,
    now: () => clockNow(),
    update: (dt, t) => game.update(dt, t),
    score: () => game.score(),
    onFinish: (score) => {
      markOver();
      ctx.finish(score);
    },
    handIn: (score) => {
      try {
        game.handIn?.(score);
      } catch (err) {
        console.error(err); // a game's last message must not cost the player their score
      }
    },
  });

  const arena = createArena(container, () => render(), { pixel: opts.pixel });
  if (opts.calm) {
    const touched = (): void => void (touchedAt = performance.now());
    for (const type of ['pointerdown', 'pointermove'] as const) arena.canvas.addEventListener(type, touched);
  }

  const render = (): void => {
    if (destroyed) return;
    const overMs = session.phase === 'over' ? Math.min(AFTERGLOW_MS, clockNow() - overAt) : 0;
    const c = arena.begin();
    const readyMs = session.phase === 'ready' ? Math.max(0, clockNow() - mountedAt) : 0;
    game.draw(c, { t: session.t, phase: session.phase, overMs, readyMs });
    arena.end();
  };

  const loop = (): void => {
    if (raf || wait || destroyed) return;
    const frame = (): void => {
      raf = 0;
      if (destroyed) return;
      // The dev page's step mode runs its own clock and wants every frame.
      const now = performance.now();
      const fps = opts.calm && now - touchedAt > TOUCHED_MS ? CALM_FPS : FAST_FPS;
      if (!kitClock && !frameDue(now, drawnAt, fps)) {
        raf = requestAnimationFrame(frame);
        return;
      }
      drawnAt = now;
      session.advance();
      render();
      const animating = session.phase !== 'over' || clockNow() - overAt < AFTERGLOW_MS;
      if (!animating) return;
      if (kitClock || fps === FAST_FPS) raf = requestAnimationFrame(frame);
      else {
        // Asleep until the next frame is nearly due, so the screen can slow down too.
        wait = setTimeout(() => {
          wait = null;
          raf = requestAnimationFrame(frame);
        }, 1000 / CALM_FPS - 16);
      }
    };
    raf = requestAnimationFrame(frame);
  };

  // Game time for the channel keeps running after the game is over (a ghost
  // still fades), unlike kit.t, which stops with the game.
  const channelClock = (): number => (startedAt === null ? 0 : clockNow() - startedAt);
  const ghostKit = createGhosts({
    me: ctx.me,
    players: ctx.players,
    clock: channelClock,
    playing: () => session.phase === 'playing',
    send: (data, opts) => ctx.send(data, opts),
  });
  handlers.push(ghostKit.handle);
  unbind.push(ctx.onMessage(dispatch));

  const kit: Kit = {
    ctx,
    arena,
    ghosts: ghostKit.ghosts,
    send: (data, opts) => ctx.send(data, opts),
    onMessage(handler) {
      handlers.push(handler);
      return () => {
        const i = handlers.indexOf(handler);
        if (i >= 0) handlers.splice(i, 1);
      };
    },
    get phase() {
      return session.phase;
    },
    get t() {
      return session.now();
    },
    finish: (score) => session.finish(score),
    progress(value) {
      if (session.phase === 'playing') ctx.reportProgress(Math.min(1, Math.max(0, value)));
    },
    input(handlers) {
      // Step mode's clock is not the browser's, so an event's stamp says nothing about it there.
      const lagOf = (e: PointerEvent): number => (kitClock ? 0 : inputLag(performance.now(), e.timeStamp));
      unbind.push(bindInput(arena.canvas, arena.toLogical, () => session.phase === 'playing', handlers, () => session.now(), lagOf));
    },
  };

  game = build(kit);
  const early = held!;
  held = null;
  for (const m of early) dispatch(m);
  render();
  loop(); // the ready state is drawn every frame until go

  return {
    start() {
      if (session.phase !== 'ready') return;
      // Normally go has only just happened; a phone that reloaded mid-round is late, and its game
      // starts on the shared clock instead of at 0.
      const late = Math.max(0, ctx.now());
      session.start(late);
      startedAt = clockNow() - Math.min(late, ctx.durationMs);
      loop();
    },
    end() {
      const wasOver = session.phase === 'over';
      const score = session.end();
      if (!wasOver) markOver();
      return score;
    },
    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (wait) clearTimeout(wait);
      wait = null;
      unbind.forEach((u) => u());
      arena.destroy();
      container.innerHTML = '';
    },
  };
}
