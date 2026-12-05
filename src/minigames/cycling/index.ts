// Keirin on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. A throttle (hold = pedal hard) and a race on a shared clock; rivals are pictures only (ghosts on the
// banking rows), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalView } from './draw';
import {
  DURATION_MS, PAR_MS, PROGRESS_EVERY_MS, RACE_M, STEP_MS, applyOwnResult, catchUp, dnfScore, createState, parseProgress, parseResult, progressMessage, type CyclingEvent, type Progress, projectMs, poseCode, reachNow, resultMessage,
  resultSpec, resultText, setHolding, step, gapNow, pacerSpeedAt, tellAt, type CyclingState,
} from './logic';

declare global {
  interface Window {
    __cycling?: unknown;
  }
}

const HINT_RETURN_MS = 3000; // the hint comes back after this long with no input in act one
const LATE_FINISH_MS = 200;  // a did-not-finish is handed to the kit this long before the round ends
const NEAR_M = 15;
const FAR_M = 19;
const FIGURES = 5;           // rival figures at once (and the par rider makes the art bible's six)

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s: CyclingState = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      const dropAt = new Map<string, number>();
      const lastD = new Map<string, number>(); // metres: where each rival was last seen
      let ownResult: number | null = null;     // from the replay after a reload
      let sent = false;
      let restore: Progress | null = null;     // this rider's own latest 'p' from the replay after a reload
      let nextProgress = PROGRESS_EVERY_MS;
      let updates = 0;
      let lateFinish: number | null = null;
      let restoredFrom: (Progress & { at: number; upd: number; pos2?: number }) | null = null;
      // A change in the order, said in words for 2 s: who passed whom.
      let note: { text: string; tone: 'good' | 'warn' | 'bad'; until: number } | null = null;
      let lastAhead = new Set<string>();
      let lastCheck = 0;

      kit.input({ hold: (down, _at, _id, t) => setHolding(s, down, t) });

      kit.onMessage((m) => {
        if (m.from === ctx.me.id) {
          const p = parseProgress(m.data);
          // Only a replay after a reload counts: it is read before the first step, or it is ahead of this rider's own clock.
          // A live echo of a message just sent is behind it and must not wind the ride back.
          if (p !== null && (updates === 0 || p.t > s.t + 500) && (restore === null || p.t > restore.t)) restore = p;
        }
        const score = parseResult(m.data);
        if (score === null) return;
        book.push(m);
        if (m.from === ctx.me.id) {
          if (ownResult === null) ownResult = score;
        } else {
          dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
        }
      });

      // The strip compares like with like: finish times, and for riders still on the road the finish time they are on
      // for. Nobody whose distance is not known shows `--` and ranks last.
      const rows = (): RivalRow[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        const now = kit.phase === 'playing' ? kit.t : 0;
        const proj = (d: number | undefined): { score: number | null; text: string } => {
          const ms = d === undefined ? null : projectMs(now, d);
          // to a tenth of a second: riders on the same pace tie instead of swapping places every frame
          return ms === null ? { score: null, text: '' } : { score: Math.round(ms / 100) * 100, text: (ms / 1000).toFixed(1) };
        };
        return ctx.players.map((player) => {
          const r = book.get(player.id);
          let v: { score: number | null; text: string };
          if (r) v = { score: r.score, text: r.text };
          else if (player.id === ctx.me.id) {
            v = s.score !== null ? { score: s.score, text: resultText(s.score) } : proj(s.pos);
            if (s.score === null && v.score !== null) v.text = `PROJ ${v.text}`;
          }
          else {
            const g = poses.get(player.id);
            v = proj(g ? g.y / 10 : lastD.get(player.id));
          }
          return { id: player.id, name: player.name, colour: player.colour, character: player.character, score: v.score, text: v.text };
        });
      };

      // What the phone shows of every rival, once per frame: the five nearest on the screen as dithered figures,
      // the other on-screen riders as markers, riders off the screen as edge markers, finished riders as a mark at the line.
      const rivalViews = (): RivalView[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        const views: RivalView[] = rivalPlayers.map((player, i) => {
          const done = book.get(player.id);
          const g = poses.get(player.id);
          if (g) lastD.set(player.id, g.y / 10);
          const d = done ? RACE_M : g ? g.y / 10 : lastD.get(player.id) ?? 0;
          return { player, d, pose: g?.s ?? 0, finished: !!done, row: (i % 3) as 0 | 1 | 2, kind: 'marker' as const };
        });
        const onScreen = (v: RivalView): boolean => v.d - s.pos >= -NEAR_M && v.d - s.pos <= FAR_M;
        const figs = views.filter((v) => !v.finished && onScreen(v)).sort((a, b) => Math.abs(a.d - s.pos) - Math.abs(b.d - s.pos)).slice(0, FIGURES);
        for (const v of views) {
          if (!onScreen(v)) v.kind = 'edge';
          else if (v.finished) v.kind = 'mark';
          else v.kind = figs.includes(v) ? 'figure' : 'marker';
        }
        return views;
      };

      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalViews().map((r) => ({ id: r.player.id, kind: r.kind })),
        restored: () => restoredFrom,
        gap: () => gapNow(s),
        pacerSpeed: () => pacerSpeedAt(s.pacer, s.t),
        pacerSpeedAhead: (ms: number) => pacerSpeedAt(s.pacer, s.t + ms),
        reach: () => reachNow(s),
        tell: () => tellAt(s.pacer, s.t + 300),
        bellMs: s.pacer.bellMs,
        PAR_MS,
      };
      window.__cycling = debug;

      return {
        update(dt, t) {
          if (ownResult !== null && !s.finished) {
            // A reload after the finish: the result is already out; show it and send nothing more.
            applyOwnResult(s, ownResult);
            sent = true;
            kit.progress(1);
            kit.finish(ownResult);
            return;
          }
          void dt;
          updates++;
          if (lateFinish !== null && t >= DURATION_MS - LATE_FINISH_MS) {
            kit.finish(lateFinish);
            lateFinish = null;
          }
          let events: CyclingEvent[];
          if (restore !== null && t >= restore.t - STEP_MS) {
            // A reload mid-race: when the catch-up reaches the last 'p' this rider sent, rebuild from it and ride on with
            // no input to the game clock (the steps before it were idle ones, which the rebuild replaces).
            restoredFrom = { ...restore, at: s.t, upd: t };
            events = catchUp(s, restore, Math.max(s.t, t));
            restoredFrom.pos2 = s.pos;
            restore = null;
            nextProgress = (Math.floor(s.t / PROGRESS_EVERY_MS) + 1) * PROGRESS_EVERY_MS;
          } else {
            events = step(s);
          }
          if (!s.finished) kit.ghosts.publish(0, s.pos * 10, poseCode(s));
          if (!s.finished && s.t >= nextProgress) {
            kit.send(progressMessage(s));
            nextProgress += PROGRESS_EVERY_MS;
          }
          for (const e of events) {
            if (e.kind === 'finish' || e.kind === 'timeup') {
              // the result goes out once, computed once here (a did-not-finish score too), and only then the kit finishes
              const score = e.kind === 'finish' ? e.ms : e.score;
              if (!sent) {
                sent = true;
                kit.send(resultMessage(score));
              }
              kit.progress(Math.min(1, s.pos / RACE_M));
              // A finish is handed to the kit at once. A did-not-finish waits until just before the round ends, so the
              // stage has the result (sent above) on its board for the last stretch instead of the round closing on it.
              if (e.kind === 'finish') kit.finish(score);
              else lateFinish = score;
            } else if (e.kind === 'touch') {
              try {
                navigator.vibrate?.(30);
              } catch {
                // not supported
              }
            }
          }
          if (!s.finished && t - lastCheck >= 250 && t > 3000) {
            lastCheck = t;
            const ahead = new Set<string>();
            for (const p of rivalPlayers) {
              const g = kit.ghosts.poses().find((x) => x.player.id === p.id);
              const d = g ? g.y / 10 : lastD.get(p.id);
              if (d !== undefined && d > s.pos + 0.5) ahead.add(p.id);
            }
            if (lastAhead.size > 0 || t > 6000) {
              for (const p of rivalPlayers) {
                const name = p.name.toUpperCase().slice(0, 10);
                if (ahead.has(p.id) && !lastAhead.has(p.id) && t > 6000) note = { text: `${name} PASSES YOU`, tone: 'bad', until: t + 2000 };
                else if (!ahead.has(p.id) && lastAhead.has(p.id)) note = { text: `YOU PASS ${name}`, tone: 'good', until: t + 2000 };
              }
            }
            lastAhead = ahead;
          }
          if (!s.finished && Math.floor(t / 250) !== Math.floor((t - dt) / 250)) kit.progress(Math.min(1, s.pos / RACE_M));
          for (const [id, at] of dropAt) {
            if (kit.t >= at) {
              kit.ghosts.drop(id);
              dropAt.delete(id);
            }
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const act1Idle = !s.actTwo && !s.finished && f.t - s.inputAt > HINT_RETURN_MS;
          const hint = f.phase === 'ready' || (f.phase === 'playing' && !s.finished && (!s.everPressed || act1Idle));
          // Nobody seen has beaten your time.
          let won = s.score !== null && s.score <= DURATION_MS;
          if (won) for (const p of rivalPlayers) {
            const r = book.get(p.id);
            if (r && r.score < (s.score ?? 0)) won = false;
          }
          drawPhone(c, {
            s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), hint, won,
            solo: rivalPlayers.length === 0,
            note: note && f.t < note.until ? note : null,
          });
        },

        // At time-up (if the last step has not already said): the did-not-finish score.
        score: () => s.score ?? dnfScore(s.pos),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__cycling === debug) delete window.__cycling; // the next game's object stays
      instance.destroy();
    },
  };
}
