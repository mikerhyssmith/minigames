// Archery on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. Eight arrows, shot whenever you like; rivals are pictures only (their arrows stuck in your target),
// nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalMarks } from './draw';
import {
  ARROWS, ArrowBook, FLIGHT_MS, LandingFeed, adoptOwn, addDrag, createState, parseResult, pressDown, release, resultMessage,
  resultSpec, startMessage, scoreNow, step, targetX, BASE, GAIN, TARGET_Y,
} from './logic';

declare global {
  interface Window {
    __archery?: unknown;
  }
}

const FINISH_AFTER_MS = 1000; // the last arrow stays up this long before the round is reported finished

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
      let announced = false;

      kit.input({
        // Judged at the touch: the press and the lift carry their own game time.
        hold: (down, _at, _id, t) => {
          if (down) {
            pressDown(s, t);
            return;
          }
          for (const e of release(s, t)) {
            kit.send(resultMessage(s, e.k));
            try {
              navigator.vibrate?.(10);
            } catch {
              // not supported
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
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      // For scripted players (the e2e test); the drawing never uses these helpers.
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalPlayers.map((p) => p.id),
        targetX: (t: number) => targetX(s.round, t),
        BASE, GAIN, TARGET_Y, FLIGHT_MS, ARROWS,
      };
      window.__archery = debug;

      return {
        update(dt, t) {
          void dt;
          if (!announced) {
            announced = true;
            if (s.shots.length === 0) kit.send(startMessage());
          }
          for (const e of step(s)) {
            if (e.kind === 'land') {
              kit.progress(s.shots.filter((x) => x.landed).length / ARROWS);
              try {
                navigator.vibrate?.(25); // the thud
              } catch {
                // not supported
              }
            }
          }
          feed.drain(t);
          if (!finished && s.shots.length >= ARROWS && s.shots.every((x) => x.landed) && t >= s.shots[ARROWS - 1]!.landAt + FINISH_AFTER_MS) {
            finished = true;
            kit.finish(scoreNow(s));
          }
        },

        draw(c, f) {
          const now = f.phase === 'playing' ? kit.t : f.t;
          const marks: RivalMarks[] = rivalPlayers.map((player) => ({ player, arrows: arrows.landed(player.id, now) }));
          drawPhone(c, {
            s, now, clock: ctx.now() + 10000, phase: f.phase, me: ctx.me, rows: rows(), marks,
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
