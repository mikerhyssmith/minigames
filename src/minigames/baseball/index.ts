// Home Run Derby on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Ten pitches on a shared schedule; rivals are pictures only (their balls flying out), nothing here reads
// them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone } from './draw';
import {
  HitBook, PITCHES, STEP_MS, adoptOwn, allDecided, arrivalAt, createState, decided, finishAt, parseResult, pressDown,
  releaseAt, resultMessage, resultSpec, step, swingCloseAt,
} from './logic';

declare global {
  interface Window {
    __baseball?: unknown;
  }
}

// The bat meets the ball: a long buzz for a home run, a short one for a hit.
function buzz(kind: string): void {
  try {
    if (kind === 'hr') navigator.vibrate?.(30);
    else if (kind === 'hit') navigator.vibrate?.(15);
  } catch {
    // not supported
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const hits = new HitBook();
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      let finished = false;

      kit.input({
        // Judged at the touch: the tap carries its own game time. Known limit: a reload between a tap and the bat
        // meeting the ball (33 ms) loses that swing.
        hold: (down, _at, _id, t) => {
          if (down) pressDown(s, t);
        },
      });

      kit.onMessage((m) => {
        book.push(m);
        hits.push(m);
        if (m.from === ctx.me.id && s.steps === 0) {
          // A reload: the replay hands back our own results before the first step. What we have decided stays
          // decided, so the catch-up neither sends it again nor reports less.
          const r = parseResult(m.data);
          if (r) adoptOwn(s, r, m.at);
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      // The pitch the player is on: the first whose swing window has not closed.
      const pitch = (): { k: number; flight: number; windupEnd: number; arrival: number; swung: boolean } | null => {
        for (let k = 0; k < PITCHES; k++) {
          if (kit.t < swingCloseAt(s.round, k)) {
            return { k, flight: s.round.pitches[k]!.flight, windupEnd: releaseAt(s.round, k), arrival: arrivalAt(s.round, k), swung: !!s.swings[k] };
          }
        }
        return null;
      };

      // For scripted players (the e2e test, the skill test); the drawing never uses pitch().
      debug = { state: s, t: () => kit.t, pitch, rivals: () => rivalPlayers.map((p) => ({ id: p.id })), STEP_MS };
      window.__baseball = debug;

      return {
        update() {
          for (const e of step(s)) {
            buzz(s.swings[e.k]!.kind);
            kit.send(resultMessage(s, e.k));
            kit.progress(decided(s) / PITCHES);
          }
          if (!finished && allDecided(s) && kit.t >= finishAt(s)) {
            finished = true;
            kit.finish(s.total);
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const now = f.phase === 'playing' ? kit.t : f.t;
          drawPhone(c, {
            s, t: f.t, now, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(),
            rivals: rivalPlayers.map((player) => ({ player, hits: hits.of(player.id) })),
          });
        },

        // At time-up, what the pitches decided are worth.
        score: () => s.total,
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__baseball === debug) delete window.__baseball; // the next game's object stays
      instance.destroy();
    },
  };
}
