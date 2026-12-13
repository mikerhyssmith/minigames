// Breakaway on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. A relative drag sidesteps the runner; rivals are pictures only (ghosts at their distance to the line), nothing
// here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalView } from './draw';
import {
  ATTACK_LEN, DURATION_MS, HINT_RETURN_MS, STEP_MS, addDrag, createState, dLineOf, liveScore, metresOf, parseProgress, parseResult, rivalRise, rivalSpot, poseCodeOf, progressMessage, restoreTarget, PROGRESS_EVERY_MS,
  poseOf, resultMessage, shortText, totalGround, resultSpec, restoreFromResult, runSpeed, scoreOf, step, type ParsedResult,
} from './logic';

declare global {
  interface Window {
    __rugby?: unknown;
  }
}

const FIGURES = 6;           // at most this many rivals drawn as dithered figures; the rest are markers
const NAME_TAGS = 3;
const TOP_PX = 24;           // the picture's top (px)
const BOTTOM_PX = 318;

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      // What is known of every rival: their latest result and their newest position message.
      interface Known { r: ParsedResult | null; rAt: number; gAt: number; gD: number; gX: number; code: number; codeAt: number }
      const known = new Map<string, Known>(rivalPlayers.map((p) => [p.id, { r: null, rAt: -1, gAt: -1, gD: ATTACK_LEN, gX: 180, code: 1, codeAt: 0 }]));
      let sentFinal = false;
      let ended = false;

      let ownR: { r: ParsedResult; at: number } | null = null;
      let ownP: { p: NonNullable<ReturnType<typeof parseProgress>>; at: number } | null = null;
      let nextP = PROGRESS_EVERY_MS;
      const reload = (): void => {
        if (s.steps !== 0) return;
        const target = restoreTarget(ownR, ownP);
        if (target) restoreFromResult(s, target, Math.max(0, ctx.now()));
      };

      kit.input({ drag: (dx) => addDrag(s, dx) });

      kit.onMessage((m) => {
        const d = m.data;
        if (!Array.isArray(d)) return;
        if (d[0] === 'g') {
          const k = known.get(m.from);
          if (k && typeof d[1] === 'number' && typeof d[2] === 'number' && m.at >= k.gAt) {
            k.gAt = m.at;
            k.gX = d[1];
            k.gD = d[2];
            if (typeof d[3] === 'number' && d[3] !== k.code) {
              k.code = d[3];
              k.codeAt = m.at;
            }
          }
        } else if (d[0] === 'p' && m.from === ctx.me.id) {
          const p = parseProgress(d);
          if (p && (!ownP || m.at >= ownP.at)) ownP = { p, at: m.at };
          reload();
        } else if (d[0] === 'r') {
          const r = parseResult(d);
          book.push(m);
          if (!r) return;
          if (m.from === ctx.me.id) {
            // A reload: the replay hands back our own messages before the first step; the newer of the latest 'r' and
            // 'p' is where we carry on.
            ownR = { r, at: m.at };
            reload();
          } else {
            const k = known.get(m.from);
            if (k) {
              k.r = r;
              k.rAt = m.at;
            }
          }
        }
      });

      // A rival's score as it stands: the result they sent, and while they run the ground made since (from their ghost).
      const scoreOfRival = (id: string): { score: number | null; text: string } => {
        const k = known.get(id);
        const r = book.get(id);
        if (!k || !r) {
          // no result yet: the ghost alone says where they are, with no tries
          if (k && k.gAt >= 0) return { score: liveScore(0, k.gD), text: shortText(liveScore(0, k.gD)) };
          return { score: null, text: '' };
        }
        if (r.done || !k.r || k.gAt <= k.rAt) return { score: r.score, text: r.text };
        const sc = liveScore(k.r.tries, k.gD);
        return { score: sc, text: shortText(sc) };
      };

      const rows = (): RivalRow[] =>
        ctx.players.map((player) => {
          if (player.id === ctx.me.id) {
            const sc = scoreOf(s);
            return { id: player.id, name: player.name, colour: player.colour, character: player.character, score: sc, text: shortText(sc) };
          }
          const v = scoreOfRival(player.id);
          return { id: player.id, name: player.name, colour: player.colour, character: player.character, score: v.score, text: v.text };
        });

      // What the phone shows of every rival, once per frame: the six nearest on screen as dithered figures (name tags on
      // the nearest three), the other on-screen runners as markers, the ones off the picture as edge markers.
      const rivalViews = (now: number): RivalView[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        // everyone is placed by the ground made altogether, so someone with more tries is never drawn behind you
        const myTotal = s.tries * ATTACK_LEN + (s.mode === 'try' ? 0 : s.y);
        const views: RivalView[] = rivalPlayers.map((player) => {
          const g = poses.get(player.id);
          const k = known.get(player.id)!;
          const x = g ? g.x : k.gX;
          const dLine = g ? g.y : k.gD;
          const code = g?.s ?? k.code;
          const tries = k.r?.tries ?? 0;
          const total = totalGround(tries, dLine);
          const { gap } = rivalSpot(s.tries, myTotal, tries, total);
          return { player, x, dLine, tries, total, gap, code, poseT: Math.max(0, now - k.codeAt), kind: 'marker' as const, near: 99 };
        });
        const feet = (v: RivalView): number => 235 - rivalRise(v.total - myTotal);
        const onScreen = views.filter((v) => feet(v) >= TOP_PX + 30 && feet(v) <= BOTTOM_PX);
        onScreen.sort((a, b) => Math.abs(feet(a) - 235) - Math.abs(feet(b) - 235));
        onScreen.forEach((v, i) => {
          v.kind = i < FIGURES ? 'figure' : 'marker';
          v.near = i < NAME_TAGS ? i : 99;
        });
        for (const v of views) if (!onScreen.includes(v)) v.kind = 'edge';
        return views;
      };

      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalViews(kit.t).map((r) => ({ id: r.player.id, kind: r.kind === 'figure' ? ('ghost' as const) : r.kind === 'marker' ? ('mark' as const) : ('edge' as const) })),
        // the current line and the runner, for scripted players (the e2e test, the skill test); the drawing never uses it
        defenders: () => ({
          runner: { x: s.x, y: s.y, dLine: dLineOf(s), speed: runSpeed(s), mode: s.mode },
          list: s.defenders.map((d) => ({ id: d.id, x: d.x, y: d.y, a: d.a, speed: d.speed, fixed: d.fixed, passed: d.passed, committed: d.committed, commitAt: d.commitAt })),
        }),
        STEP_MS,
        DURATION_MS,
      };
      window.__rugby = debug;

      const finalSend = (): void => {
        if (sentFinal) return;
        sentFinal = true;
        kit.send(resultMessage(s, true));
      };

      return {
        update(_dt, t) {
          if (ended) return;
          const live = t >= s.resumeAt;
          const events = step(s);
          if (t >= nextP) {
            nextP = t + PROGRESS_EVERY_MS;
            if (live && (s.mode === 'run' || s.mode === 'recycle') && dLineOf(s) > 0) kit.send(progressMessage(s, t));
          }
          if (live && s.mode !== 'over') kit.ghosts.publish(s.x, dLineOf(s), poseCodeOf(poseOf(s)));
          for (const e of events) {
            if (e.kind === 'tackle' || e.kind === 'try') {
              kit.send(resultMessage(s));
              try {
                navigator.vibrate?.(e.kind === 'try' ? 40 : 25);
              } catch {
                // not supported
              }
            } else if (e.kind === 'bump') {
              try {
                navigator.vibrate?.(12);
              } catch {
                // not supported
              }
            } else if (e.kind === 'timeup') {
              ended = true;
              kit.progress(1); // the kit hands the score in next (handIn below)
            }
          }
          if (!ended && Math.floor(t / 250) !== Math.floor((t - STEP_MS) / 250)) kit.progress(Math.min(1, t / ctx.durationMs));
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const hint = f.phase === 'ready' || (f.phase === 'playing' && s.mode === 'run' && !s.everDragged);
          drawPhone(c, {
            s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(f.phase === 'over' ? f.t + f.overMs : f.t),
            hint, solo: rivalPlayers.length === 0, readyMs: f.readyMs, untilGo: f.phase === 'ready' ? Math.max(0, -ctx.now()) : 0,
          });
        },

        // At time-up: what he has as it stands.
        score: () => scoreOf(s),

        // The kit is handing this score in: the stage gets the same number, from the same message, before the reveal.
        handIn: () => finalSend(),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__rugby === debug) delete window.__rugby; // the next game's object stays
      instance.destroy();
    },
  };
}
