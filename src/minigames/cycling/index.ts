// Keirin on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. A throttle (hold = pedal hard) and a race on a shared clock; rivals are pictures only (ghosts on the
// banking rows), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { drawPhone, type RivalView } from './draw';
import { demoState } from './demo';
import {
  DURATION_MS, PAR_MS, PROGRESS_EVERY_MS, RACE_M, STEP_MS, applyOwnResult, catchUp, dnfScore, createState, parseProgress, parseResult, progressMessage, type CyclingEvent, type Progress, projectBell, projectOwnMs, poseCode, reachNow, resultMessage,
  resultSpec, resultText, setHolding, step, gapNow, pacerSpeedAt, tellAt, tellDir, stageRow, FLAG_PRESSED, type CyclingState,
} from './logic';

declare global {
  interface Window {
    __cycling?: unknown;
  }
}

const HINT_RETURN_MS = 3000; // the hint comes back after this long with no input in act one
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
      const rivalProj = new Map<string, number>(); // each rival's own projection, from their 'p' message, in 100 ms
      const pressedSeen = new Set<string>();       // rivals seen holding (a ghost's pose, or the flag in their 'p')
      let ownResult: number | null = null;     // from the replay after a reload
      let sent = false;
      let restore: Progress | null = null;     // this rider's own latest 'p' from the replay after a reload
      let ownProj = 0;                         // the projection in this rider's own latest 'p': what the stage board has for them, so the strip and the board agree
      let nextProgress = PROGRESS_EVERY_MS;
      let updates = 0;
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
        if (m.from !== ctx.me.id) {
          const rp = parseProgress(m.data);
          if (rp !== null) {
            rivalProj.set(m.from, rp.proj);
            if ((rp.flags & FLAG_PRESSED) !== 0) pressedSeen.add(m.from);
          }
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

      // The strip is the stage board's: the same rows from the same function (stageRow) and the same ties, so the phone's
      // place is the stage's place. Finish times where there are results; for riders on the road the finish time they
      // are on for (their own phone's projection); `--` for one who has not pressed or is far off the back.
      const rows = (): RivalRow[] => {
        return ctx.players.map((player, order) => {
          const r = book.get(player.id);
          const mine = player.id === ctx.me.id;
          const own = mine && s.score === null ? projectOwnMs(s) : null;
          const rp = rivalProj.get(player.id);
          const d = mine ? s.pos : lastD.get(player.id) ?? 0;
          const row = stageRow({
            result: r ? { score: r.score, text: r.text } : mine && s.score !== null ? { score: s.score, text: resultText(s.score) } : undefined,
            t: s.t, d, lastRaw: Math.round(d * 10),
            proj: mine ? (ownProj > 0 ? ownProj : own === null ? 0 : Math.round(own / 100)) : rp ?? 0,
            pacer: s.pacer, pressed: mine ? s.everPressed : pressedSeen.has(player.id), order,
          });
          const text = mine && row.tentative ? `PROJ ${row.text}` : row.text;
          return { id: player.id, name: player.name, colour: player.colour, character: player.character, score: row.score, text, tentative: row.tentative };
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
          if (g && (g.s ?? 0) > 0) pressedSeen.add(player.id);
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
        tellNow: () => tellDir(s.pacer, s.t),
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
            const pm = progressMessage(s);
            kit.send(pm);
            ownProj = parseProgress(pm)?.proj ?? ownProj;
            nextProgress += PROGRESS_EVERY_MS;
          }
          for (const e of events) {
            if (e.kind === 'finish' || e.kind === 'timeup') {
              // the kit hands the score in (handIn below), which sends the result; the phone only finishes
              const score = e.kind === 'finish' ? e.ms : e.score;
              kit.progress(Math.min(1, s.pos / RACE_M));
              kit.finish(score);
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
          // the countdown shows the demonstration: a rider in the green, a surge, a hold that keeps the green
          const demo = f.phase === 'ready' ? demoState(f.readyMs) : null;
          drawPhone(c, {
            s: demo ? demo.s : s, demoT: demo?.t, readyMs: f.readyMs, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), hint, won,
            solo: rivalPlayers.length === 0,
            note: note && f.t < note.until ? note : null,
          });
        },

        // The round's last message, from the kit once the score is handed in (a finish, or the round's end): the result,
        // once, reliable. The stage has it before the reveal.
        handIn(score) {
          if (sent) return;
          sent = true;
          kit.send(resultMessage(score));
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
