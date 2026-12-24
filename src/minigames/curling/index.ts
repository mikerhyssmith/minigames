// Curling on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Five stones thrown whenever the player likes; rivals are pictures only (their throws replayed as
// ghosts from the moment the message arrives), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, STEP_MS, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalView } from './draw';
import {
  STONES, addPull, buildRound, changeMessage, createState, parseResult, parseThrow, predict, pressDown, releaseFinger, restoreFromResult,
  resultMessage, resultSpec, step, throwMessage, trajectory, trajectoryAt, type Point,
} from './logic';

declare global {
  interface Window {
    __curling?: unknown;
  }
}

const HINT_RETURN_MS = 3000; // the hint comes back after this long with nothing done while aiming

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      const round = buildRound(ctx.seed);
      // A rival's throw, replayed from the moment it arrived; replaced by their next throw.
      const replays = new Map<string, { path: Point[]; at: number }>();

      kit.input({
        // Judged at the touch: the lift that throws carries its own game time.
        hold: (down, _at, _id, t) => (down ? pressDown(s) : releaseFinger(s, t)),
        drag: (dx, dy) => addPull(s, dx, dy),
      });

      kit.onMessage((m) => {
        const d = m.data;
        if (!Array.isArray(d)) return;
        if (d[0] === 't') {
          const pull = parseThrow(d);
          if (pull && m.from !== ctx.me.id) replays.set(m.from, { path: trajectory(round, pull), at: m.at });
        } else if (d[0] === 'r') {
          // A reload: the channel's replay hands back our own results before the first step. Pick the round up
          // from the latest, so the catch-up never reports a stone again.
          if (m.from === ctx.me.id && s.steps === 0) {
            const mine = parseResult(d);
            if (mine && mine.stone > s.k + (s.phase === 'aim' ? 0 : 1)) restoreFromResult(s, mine);
          }
          book.push(m);
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      // What the phone shows of every rival: their stone as a dithered ghost while it slides up the sheet.
      const rivalViews = (t: number): RivalView[] =>
        rivalPlayers.map((player) => {
          const r = replays.get(player.id);
          return { player, moving: r ? trajectoryAt(r.path, t - r.at) : null };
        });

      // For scripted players (the e2e test, the skill test); the drawing never uses predict.
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalViews(kit.t).map((r) => ({ id: r.player.id, kind: r.moving ? ('ghost' as const) : ('mark' as const) })),
        predict: (pull: { x: number; y: number }) => predict(s, pull),
        STEP_MS,
      };
      window.__curling = debug;

      return {
        update(dt) {
          const events = step(s, dt);
          for (const e of events) {
            if (e.kind === 'launch') {
              kit.send(throwMessage(e.k, e.pull));
              try {
                navigator.vibrate?.(15);
              } catch {
                // not supported
              }
            } else if (e.kind === 'result') {
              // After every stone, whatever happened: the total and every stone of yours still in play.
              kit.send(resultMessage(s, e.k));
              if (s.pops.length > 0) kit.send(changeMessage(s));
              if (s.phase !== 'count') kit.progress((e.k + 1) / STONES);
            } else {
              // the count-up has been seen
              kit.progress(1);
              kit.finish(s.total);
            }
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const aimingIdle = s.phase === 'aim' && !s.pulling;
          const hint =
            f.phase === 'ready' ||
            (f.phase === 'playing' && aimingIdle && (!s.everThrown || f.t - s.inputAt > HINT_RETURN_MS));
          drawPhone(c, { s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(f.t), hint });
        },

        // At time-up, what the house is worth now (a stone still sliding is not counted).
        score: () => s.total,
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__curling === debug) delete window.__curling; // the next game's object stays
      instance.destroy();
    },
  };
}
