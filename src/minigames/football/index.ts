// Penalty Kick on the phone: input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One swipe, one shot; each kick goes out as one message and everyone works out its result from the seed.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type Frame, type RivalRow } from '../kit';
import { drawPhone } from './draw';
import {
  FIRST_BALL_MS, SHOTS, ShotBook, createState, endMessage, goalsOf, keeperAt, kick, parseShot, readyAt, resultSpec, restoreShot, shotMessage, step, swipeFor,
  totalOf,
} from './logic';

declare global {
  interface Window {
    __football?: unknown;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec(ctx.seed));
      const shotBook = new ShotBook(ctx.seed);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      let drag: { sx: number; sy: number; cx: number; cy: number } | null = null;

      kit.input({
        hold: (down, at, _id, t) => {
          if (down) {
            drag = { sx: at.x, sy: at.y, cx: at.x, cy: at.y };
            return;
          }
          if (!drag) return;
          const shot = kick(s, t, at.x - drag.sx, at.y - drag.sy);
          drag = null;
          if (!shot) return;
          kit.send(shotMessage(shot));
          kit.progress(s.shots.length / SHOTS);
          try {
            navigator.vibrate?.(10);
          } catch {
            // not supported
          }
        },
        drag: (_dx, _dy, at) => {
          if (drag) {
            drag.cx = at.x;
            drag.cy = at.y;
          }
        },
      });

      kit.onMessage((m) => {
        book.push(m);
        shotBook.push(m);
        // A reload: the channel hands back our own kicks before the first step. Take them up.
        if (m.from === ctx.me.id && s.steps === 0) {
          const p = parseShot(m.data);
          if (p) restoreShot(s, p);
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => {
          const mine = r.player.id === ctx.me.id && s.shots.length > 0;
          const goals = mine ? goalsOf(s.shots) : Math.floor((r.result?.score ?? 0) / 10000);
          return {
            id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
            score: mine ? totalOf(s.shots) : r.result?.score ?? null,
            text: mine || r.result ? `${goals} ${goals === 1 ? 'goal' : 'goals'}` : '',
          };
        });

      debug = {
        state: s,
        t: () => kit.t,
        ready: () => kit.t >= readyAt(s),
        keeperAt: (t: number) => keeperAt(ctx.seed, t),
        swipeFor,
        FIRST_BALL_MS,
        rivals: () => rivalPlayers.map((p) => ({ id: p.id, shots: shotBook.shots(p.id).length })),
      };
      window.__football = debug;

      return {
        update() {
          for (const e of step(s)) if (e.kind === 'finish') kit.finish(totalOf(s.shots));
        },
        draw: (c, f: Frame) => {
          const t = f.phase === 'over' ? f.t + f.overMs : f.t;
          const hint = f.phase === 'ready' || (f.phase === 'playing' && s.shots.length === 0 && !drag);
          drawPhone(c, {
            seed: ctx.seed, shots: s.shots, t, readyAt: readyAt(s), phase: f.phase, me: ctx.me, rows: rows(),
            rivals: rivalPlayers.map((player) => ({ player, shots: shotBook.shots(player.id) })),
            drag: f.phase === 'playing' ? drag : null, hint, readyMs: f.readyMs,
          });
        },
        score: () => totalOf(s.shots),
        handIn: () => kit.send(endMessage()),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__football === debug) delete window.__football;
      instance.destroy();
    },
  };
}
