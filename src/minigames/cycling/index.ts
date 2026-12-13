// Velodrome on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One input: every pointerdown is a pedal stroke (a second finger too). Rivals are pictures only: dithered
// ghost riders at the place their phones say, and their finished times in the strip.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, mountGame, type RivalRow } from '../kit';
import { PAL } from '../pixel';
import { drawPhone, type GhostRider, type Word } from './draw';
import {
  CHECK_EVERY_MS, DNF_BASE, END_HOLD_MS, LAPS, POSE, RACE_M, boardEntry, checkMessage, createState, dnfScore, finishMessage, gearOf, lapOf, poseCode, press,
  resultSpec, restoreFrom, step, type VeloEvent,
} from './logic';

declare global {
  interface Window {
    __cycling?: unknown;
  }
}

const WORD_MS = 1100;

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      const lastX = new Map<string, number>();
      let lastCheck = -1;
      let finished = false;
      let word: (Word & { until: number }) | null = null;
      let saidSpent = false;
      let bellAt = -1;
      let gear = 0;
      let gearAt = -1;

      const buzz = (ms: number): void => {
        try {
          navigator.vibrate?.(ms);
        } catch {
          // not supported
        }
      };

      const handle = (events: VeloEvent[]): void => {
        for (const e of events) {
          if (e.kind === 'red') buzz(15);
          else if (e.kind === 'spent') {
            buzz(160);
            if (!saidSpent) {
              saidSpent = true;
              word = { text: 'SPENT', colour: PAL.bad, until: s.t + WORD_MS };
            }
          } else if (e.kind === 'finish') {
            kit.send(finishMessage(e.ms));
            kit.progress(1);
          }
        }
      };

      // Every finger counts, the second while the first is still down.
      kit.input({ maxPointers: 10, hold: (down) => { if (down) press(s); } });

      kit.onMessage((m) => {
        book.push(m);
        if (m.from === ctx.me.id) restoreFrom(s, m.data); // the echo, or the replay after a reload: rebuilt, never sent twice
      });

      const rivals = (): GhostRider[] => {
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        return rivalPlayers.map((player) => {
          const g = poses.get(player.id);
          const r = book.get(player.id);
          if (g) lastX.set(player.id, g.y);
          const done = !!r && r.score < DNF_BASE;
          const x = done ? RACE_M : lastX.get(player.id) ?? 0;
          return { player, x, bar: done || !g ? 0 : g.x, spent: !done && g?.s === POSE.spent, done };
        });
      };

      const rows = (t: number): RivalRow[] =>
        ctx.players.map((p) => {
          const mine = p.id === ctx.me.id;
          const e = boardEntry(mine ? s.timeMs : book.get(p.id)?.score ?? null, mine ? s.x : lastX.get(p.id) ?? 0, t);
          return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: e.score, text: e.text, ...(e.tentative ? { tentative: true } : {}) };
        });

      debug = { state: s, t: () => kit.t, rivals: () => rivalPlayers.map((p) => ({ id: p.id })), word: () => word?.text ?? null };
      window.__cycling = debug;

      return {
        update() {
          const lap = lapOf(s.x);
          handle(step(s));
          if (lap < LAPS && lapOf(s.x) === LAPS && s.timeMs === null) bellAt = s.t;
          const g = gearOf(s.v, gear); // a tick for each speed step reached
          if (g > gear && s.timeMs === null) {
            gearAt = s.t;
            buzz(8 + 6 * g);
          }
          gear = g;
          kit.ghosts.publish(s.bar, s.x, poseCode(s));
          kit.progress(Math.min(1, s.x / RACE_M));
          // once a second while riding: where you are, for a reload to pick up
          const sec = Math.floor(s.t / CHECK_EVERY_MS);
          if (s.timeMs === null && s.x > 1 && sec !== lastCheck) {
            lastCheck = sec;
            kit.send(checkMessage(s));
          }
          if (!finished && s.timeMs !== null && s.t >= (s.finishAt ?? 0) + END_HOLD_MS) {
            finished = true;
            kit.finish(s.timeMs);
          }
        },

        draw(c, f) {
          if (word && f.t >= word.until) word = null;
          const clock = f.phase === 'ready' ? f.readyMs : f.t;
          drawPhone(c, { s, t: f.t, clock, phase: f.phase, me: ctx.me, rows: rows(f.t), ghosts: rivals(), word, bellAt, gear, gearAt });
        },

        // The round's last message, from the kit once the score is handed in: a rider short of the line says where they got to,
        // so the stage has the same score as the server.
        handIn(sc) {
          if (s.timeMs === null) kit.send(finishMessage(sc));
        },

        // At time-up: the finish time, or the did-not-finish score by how far you got.
        score: () => s.timeMs ?? dnfScore(s.x),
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
