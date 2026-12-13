// Bike Race on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One input (hold anywhere to pedal). Rivals are pictures only: ghosts on the same track from their progress.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { PAL } from '../pixel';
import { drawPhone, type Message, type RivalView } from './draw';
import {
  DURATION_MS, LAPS, PROGRESS_EVERY_MS, STEP_MS, createState, dnfScore, ghostY, lapsRidden, parseProgress, parseResult, poseCode, POSE_CRASH,
  progressMessage, resultMessage, resultSpec, restoreFrom, riderRow, setHolding, step, timeText, type CyclingState, type Progress,
} from './logic';

declare global {
  interface Window {
    __cycling?: unknown;
  }
}

const MESSAGE_MS = { crash: 1200, lap: 1500 };

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s: CyclingState = createState(ctx.seed);
      const len = s.track.len;
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      const dropAt = new Map<string, number>();
      const lastD = new Map<string, number>(); // px along the race: where each rival was last seen
      let ownResult: number | null = null;     // from the replay after a reload
      let restore: Progress | null = null;     // this rider's own latest 'p' from the replay after a reload
      let sent = false;
      let updates = 0;
      let nextProgress = PROGRESS_EVERY_MS;
      let message: (Message & { until: number }) | null = null;

      kit.input({ hold: (down) => setHolding(s, down) });

      kit.onMessage((m) => {
        if (m.from === ctx.me.id) {
          const p = parseProgress(m.data);
          // Only a replay after a reload counts: it is read before the first step, or it is ahead of this rider's own clock.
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

      const rivalViews = (): RivalView[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        return rivalPlayers.map((player, i) => {
          const g = poses.get(player.id);
          if (g) lastD.set(player.id, (g.y / 1000) * len);
          const r = book.get(player.id);
          const done = !!r && r.score <= DURATION_MS;
          return { player, d: done ? LAPS * len : lastD.get(player.id) ?? 0, crashed: (g?.s ?? 0) === POSE_CRASH, finished: done, lane: i % 2 === 0 ? -4 : 4 };
        });
      };

      // The strip is the stage board's: the same rows from the same function (riderRow), so the phone's place is the stage's.
      const rows = (): RivalRow[] =>
        ctx.players.map((player) => {
          const mine = player.id === ctx.me.id;
          const r = mine ? (s.score !== null ? { score: s.score, text: timeText(s.score) } : null) : book.get(player.id);
          const row = riderRow(r, mine ? lapsRidden(s) : (lastD.get(player.id) ?? 0) / len);
          return { id: player.id, name: player.name, colour: player.colour, character: player.character, score: row.score, text: row.text, tentative: row.tentative };
        });

      debug = {
        state: s,
        track: { len, corners: s.track.corners },
        t: () => kit.t,
        rivals: () => rivalViews().map((r) => ({ id: r.player.id })),
        message: () => message?.text ?? null,
      };
      window.__cycling = debug;

      const say = (text: string, colour: string, ms: number, t: number): void => {
        message = { text, colour, until: ms > 0 ? t + ms : Infinity };
      };

      return {
        update(dt, t) {
          void dt;
          if (ownResult !== null && !s.finished) {
            // A reload after the finish: the result is already out; show it and send nothing more.
            s.finished = true;
            s.score = ownResult;
            if (ownResult <= DURATION_MS) s.dist = LAPS * len;
            sent = true;
            kit.progress(1);
            kit.finish(ownResult);
            return;
          }
          updates++;
          // A reload mid-race: when the catch-up reaches the last 'p' this rider sent, carry on from it.
          if (restore !== null && s.t + STEP_MS >= restore.t) {
            restoreFrom(s, restore);
            nextProgress = (Math.floor(restore.t / PROGRESS_EVERY_MS) + 1) * PROGRESS_EVERY_MS;
            restore = null;
          }
          for (const e of step(s)) {
            if (e.kind === 'crash') {
              say('CRASH!', PAL.bad, MESSAGE_MS.crash, t);
              try {
                navigator.vibrate?.(80);
              } catch {
                // no haptics here
              }
            } else if (e.kind === 'lap') say(e.lap >= LAPS ? 'FINAL LAP' : `LAP ${e.lap}`, PAL.yellow, MESSAGE_MS.lap, t);
            else if (e.kind === 'finish') {
              say('FINISHED', PAL.good, 0, t);
              kit.progress(1);
              kit.finish(e.ms);
            } else if (e.kind === 'timeup') {
              kit.progress(lapsRidden(s) / LAPS);
              kit.finish(e.score);
            }
          }
          if (!s.finished) kit.ghosts.publish(0, ghostY(s), poseCode(s));
          if (!s.finished && s.t >= nextProgress) {
            kit.send(progressMessage(s));
            nextProgress += PROGRESS_EVERY_MS;
          }
          if (!s.finished && Math.floor(t / 250) !== Math.floor((t - dt) / 250)) kit.progress(lapsRidden(s) / LAPS);
          for (const [id, at] of dropAt) {
            if (kit.t >= at) {
              kit.ghosts.drop(id);
              dropAt.delete(id);
            }
          }
        },

        draw(c, f) {
          if (message && f.t >= message.until) message = null;
          drawPhone(c, { s, me: ctx.me, rows: rows(), rivals: rivalViews(), message, t: f.t });
        },

        // The round's last message, from the kit once the score is handed in (a finish, or the round's end).
        handIn(score) {
          if (sent) return;
          sent = true;
          kit.send(resultMessage(score));
        },

        // At time-up (if the last step has not already said): the did-not-finish score.
        score: () => s.score ?? dnfScore(lapsRidden(s)),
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
