// Home Run Derby on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Twelve pitches on a shared schedule; rivals are pictures only (their balls landing on your field map),
// nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalMarks } from './draw';
import {
  HitBook, PITCHES, STEP_MS, adoptOwn, allDecided, arrivalAt, createState, decided, finishAt, parseResult, pitchAt, pitchNumber, pressDown,
  releaseAt, resultMessage, resultSpec, step, swingCloseAt, teachPitches, windupStart,
} from './logic';

declare global {
  interface Window {
    __baseball?: unknown;
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const teach = teachPitches(s.round);
      const book = new ResultBook(ctx.players, resultSpec);
      const hits = new HitBook();
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      let finished = false;

      kit.input({
        // Judged at the touch: the press carries its own game time. Only the press counts; there is nothing to hold.
        // Known limit: a reload between a tap and touch + 120 ms loses that swing (the result for it goes out only when
        // the bat meets the ball), so the catch-up counts the pitch as a strike. A reload at any other time is replayed.
        hold: (down, _at, _id, t) => {
          if (!down) return;
          const before = s.swings.filter(Boolean).length;
          pressDown(s, t);
          if (s.swings.filter(Boolean).length > before) {
            try {
              navigator.vibrate?.(15);
            } catch {
              // not supported
            }
          }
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

      // What the phone shows of every rival: their ball on this pitch and on the one before (a rival with no ball
      // down yet still has a chip on the rail), so every rival is always listed.
      const rivalMarks = (now: number): RivalMarks[] => {
        const pk = pitchNumber(now);
        return rivalPlayers.map((player) => ({
          player, cur: hits.hitOn(player.id, pk), prev: pk > 1 ? hits.hitOn(player.id, pk - 1) : null,
          struck: hits.of(player.id).some((h) => h.pitch === pk),
          miss: hits.of(player.id).find((h) => h.pitch === pk && h.feet <= 0) ?? null,
        }));
      };

      // The pitch the player is on: the first whose swing window has not closed.
      const pitch = (): { k: number; number: number; shown: number; type: string; flight: number; windupEnd: number; arrival: number; swung: boolean } | null => {
        for (let k = 0; k < PITCHES; k++) {
          if (kit.t < swingCloseAt(s.round, k)) {
            const p = s.round.pitches[k]!;
            return { k, number: k + 1, shown: pitchNumber(kit.t), type: p.type, flight: p.flight, windupEnd: releaseAt(s.round, k), arrival: arrivalAt(s.round, k), swung: !!s.swings[k] };
          }
        }
        return null;
      };

      // For scripted players (the e2e test, the skill test); the drawing never uses pitch().
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalMarks(kit.t).map((r) => ({ id: r.player.id, kind: r.cur ? ('mark' as const) : ('rail' as const) })),
        pitch,
        STEP_MS,
      };
      window.__baseball = debug;

      return {
        update(dt, t) {
          void dt;
          const events = step(s);
          for (const e of events) {
            kit.send(resultMessage(s, e.k));
            kit.progress(decided(s) / PITCHES);
          }
          if (!finished && allDecided(s) && t >= finishAt(s)) {
            finished = true;
            kit.finish(s.total);
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const now = f.phase === 'playing' ? kit.t : f.t;
          const lastTouch = Math.max(-1, ...s.swings.map((x) => x?.touch ?? -1));
          const lastNone = Math.max(-1, ...s.swings.map((x) => (x && x.touch === null && x.resolved ? x.resolveAt : -1)));
          // the hint stays until the first swing, and comes back if a pitch has passed with no swing since
          const hint = f.phase === 'ready' || (f.phase === 'playing' && (pitchAt(now) <= 2 || pitchAt(now) === teach.changeup || pitchAt(now) === teach.curve || !s.everSwung || lastNone > lastTouch));
          drawPhone(c, { s, t: f.t, now, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalMarks(now), hint });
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
void windupStart;
