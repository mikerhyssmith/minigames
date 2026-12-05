// Curling on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Four stones on a shared schedule; rivals are pictures only (their stones sliding up your sheet and
// their best stone in your house), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, STEP_MS, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalView } from './draw';
import {
  HouseBook, STONES, addPull, createState, isMoving, parseResult, predict, pressDown, releaseFinger, restoreFromResult,
  resultMessage, resultSpec, step, windowStart,
} from './logic';

declare global {
  interface Window {
    __curling?: unknown;
  }
}

const HINT_RETURN_MS = 3000; // the hint comes back after this long with nothing done while aiming
const MOVERS_SHOWN = 6;      // at most this many rival stones drawn as dithered stones; the rest are markers

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const houses = new HouseBook();
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      // A rival's stone is "moving" from their first position message until their result for it arrives.
      const movingSince = new Map<string, number>();
      const dropAt = new Map<string, number>();

      kit.input({
        // Judged at the touch: the lift that throws carries its own game time.
        hold: (down, _at, _id, t) => (down ? pressDown(s) : releaseFinger(s, t)),
        drag: (dx, dy) => addPull(s, dx, dy),
      });

      kit.onMessage((m) => {
        const d = m.data;
        if (!Array.isArray(d)) return;
        if (d[0] === 'g') {
          if (m.from !== ctx.me.id && !movingSince.has(m.from)) movingSince.set(m.from, m.at);
        } else if (d[0] === 'r') {
          // A reload: the channel's replay hands back our own results before the first step. Pick the round up
          // from the latest, so the catch-up never reports a stone again.
          if (m.from === ctx.me.id && s.steps === 0) {
            const mine = parseResult(d);
            if (mine && mine.stone > s.k + (s.phase === 'aim' ? 0 : 1)) restoreFromResult(s, mine);
          }
          book.push(m);
          houses.push(m);
          if (m.from !== ctx.me.id) {
            movingSince.delete(m.from);
            // Keep their stone on screen until the delayed ghost has arrived where it stopped.
            dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
          }
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      // What the phone shows of every rival, once per frame: the six who started moving most recently as dithered
      // stones, the other movers as markers; the best stone of each in the house. Every rival is always listed
      // (the rail on the right-hand boards), a mover or not, so `kind` says what is drawn in the sheet itself.
      const rivalViews = (): RivalView[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        const movers = rivalPlayers
          .filter((p) => movingSince.has(p.id) && poses.has(p.id))
          .sort((a, b) => movingSince.get(b.id)! - movingSince.get(a.id)!);
        const stones = new Set(movers.slice(0, MOVERS_SHOWN).map((p) => p.id));
        return rivalPlayers.map((player) => {
          const pose = movingSince.has(player.id) ? poses.get(player.id) : undefined;
          return {
            player,
            moving: pose ? { x: pose.x, y: pose.y } : null,
            asStone: stones.has(player.id),
            best: houses.best(player.id),
          };
        });
      };

      // For scripted players (the e2e test, the skill test); the drawing never uses predict.
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalViews().map((r) => ({ id: r.player.id, kind: r.moving ? ('ghost' as const) : ('mark' as const) })),
        predict: (pull: { x: number; y: number }, sweepFrom?: number) => predict(s, pull, sweepFrom),
        STEP_MS,
      };
      window.__curling = debug;

      return {
        update(dt) {
          const events = step(s, dt);
          // Your stone sliding: its position to the others, as often as the kit lets it.
          if (s.thrown && s.bodies.includes(s.thrown) && isMoving(s.thrown)) kit.ghosts.publish(s.thrown.x, s.thrown.y);
          for (const e of events) {
            if (e.kind === 'launch') {
              try {
                navigator.vibrate?.(15);
              } catch {
                // not supported
              }
            } else {
              // After every stone, whatever happened: the total and every stone of yours still in play.
              kit.send(resultMessage(s, e.k));
              kit.progress((e.k + 1) / STONES);
              if (s.phase === 'done') kit.finish(s.total);
            }
          }
          for (const [id, at] of dropAt) {
            if (kit.t >= at) {
              kit.ghosts.drop(id);
              dropAt.delete(id);
            }
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const aimingIdle = s.phase === 'aim' && !s.pulling;
          const hint =
            f.phase === 'ready' ||
            (f.phase === 'playing' && aimingIdle && (!s.everThrown || f.t - Math.max(s.inputAt, windowStart(s.k)) > HINT_RETURN_MS));
          drawPhone(c, { s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), hint });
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
