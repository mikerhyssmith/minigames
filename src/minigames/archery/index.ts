// Archery on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. Six arrows on a shared schedule; rivals are pictures only (their arrows landing in your face, their
// archers on the line beside you), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalFigure, type RivalMarks } from './draw';
import {
  ARROWS, ArrowBook, LandingFeed, STEP_MS, adoptOwn, addDrag, arrowAt, createState, deadline, drawMessage, parseDraw, parseResult,
  pressDown, release, resultMessage, resultSpec, scoreNow, step, swayAt, windOf, windowStart, WIND_PUSH,
} from './logic';

declare global {
  interface Window {
    __archery?: unknown;
  }
}

const HINT_RETURN_MS = 3000; // the hint comes back after this long with nothing done in an open window
const FIGURES_SHOWN = 6;     // at most this many rival archers drawn as dithered figures; the rest are markers
const FINISH_AFTER_MS = 1000; // the last arrow's word stays up this long before the round is reported finished

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const arrows = new ArrowBook();
      const feed = new LandingFeed((m) => book.push(m));
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      let finished = false;

      kit.input({
        // Judged at the touch: the press and the lift carry their own game time.
        hold: (down, _at, _id, t) => {
          const events = down ? pressDown(s, t) : release(s, t);
          for (const e of events) {
            if (e.kind === 'draw') kit.send(drawMessage(e.k));
            else if (e.kind === 'shot') {
              kit.send(resultMessage(s, e.k));
              try {
                navigator.vibrate?.(15);
              } catch {
                // not supported
              }
            }
          }
        },
        drag: (dx, dy) => addDrag(s, dx, dy),
      });

      kit.onMessage((m) => {
        arrows.push(m);
        feed.add(m);
        if (m.from === ctx.me.id) {
          // Your own earlier messages (a reload's replay, or the echo): what you have done is not done twice.
          const r = parseResult(m.data);
          if (r) adoptOwn(s, r, m.at);
          const n = parseDraw(m.data);
          if (n !== null) s.sent[n - 1] = true;
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      const figures = (now: number): RivalFigure[] =>
        rivalPlayers.map((player, i) => {
          const p = arrows.pose(player.id, now);
          return { player, anim: p.anim, t: p.t, asFigure: i < FIGURES_SHOWN };
        });

      // For scripted players (the e2e test, the skill test); the drawing never uses these helpers.
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => figures(kit.t).map((r) => ({ id: r.player.id, kind: r.asFigure ? ('figure' as const) : ('marker' as const) })),
        swayAt: (k: number, heldMs: number) => swayAt(s.round, k, heldMs),
        windOf: (k: number) => windOf(s.round, k),
        windowStart,
        deadline,
        windPush: WIND_PUSH,
        STEP_MS,
      };
      window.__archery = debug;

      return {
        update(dt, t) {
          void dt;
          const events = step(s);
          for (const e of events) {
            if (e.kind === 'time') kit.send(resultMessage(s, e.k));
            else if (e.kind === 'land') kit.progress((s.shots.filter((x) => x?.landed).length) / ARROWS);
          }
          feed.drain(t);
          if (!finished && s.shots.every((x) => x && x.landed) && t >= Math.max(...s.shots.map((x) => x!.landAt)) + FINISH_AFTER_MS) {
            finished = true;
            kit.finish(scoreNow(s));
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const now = f.phase === 'playing' ? kit.t : f.t;
          const k = arrowAt(f.t);
          const open = f.phase === 'playing' && !s.draw && !s.shots[k] && f.t < deadline(k);
          const hint =
            f.phase === 'ready' || (open && (!s.everShot || f.t - Math.max(s.inputAt, windowStart(k)) > HINT_RETURN_MS));
          const marks: RivalMarks[] = rivalPlayers.map((player) => ({ player, arrows: arrows.landed(player.id, now) }));
          drawPhone(c, {
            s, t: f.t, now, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: figures(now), marks, hint,
          });
        },

        // At time-up, what the arrows let go are worth.
        score: () => scoreNow(s),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__archery === debug) delete window.__archery; // the next game's object stays
      instance.destroy();
    },
  };
}
