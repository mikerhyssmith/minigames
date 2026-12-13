// 100 Metres on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. One race that starts at the countdown's GO!; rivals are pictures only (dithered ghosts in the lanes behind yours and
// the finished times in the strip), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, STEP_MS, mountGame, type RivalRow } from '../kit';
import { drawPhone, screenX, type Fig } from './draw';
import {
  CHECK_EVERY_MS, END_HOLD_MS, POSE, POSE_ANIM, TRACK_M, gearOfCode, packPose, poseOf, pxPerM, turn, type Turner, boardEntry, checkMessage, createState, finishMessage, press, restoreFrom,
  resultSpec, runnerView, score, step, type SprintEvent,
} from './logic';

declare global {
  interface Window {
    __sprint?: unknown;
  }
}

const FIGURES_SHOWN = 6;   // at most this many rivals drawn as ghost runners; the rest are markers
const HINT_STRIDES = 3;    // the hand goes away once you have taken this many strides

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const lane = Math.max(0, ctx.players.findIndex((p) => p.id === ctx.me.id));
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      let lastCheck = -1;
      let finished = false;

      const handle = (events: SprintEvent[]): void => {
        for (const e of events) {
          if (e.kind === 'finish') {
            kit.send(finishMessage(e.ms));
            kit.progress(1);
          }
          // A tick for each gear reached, one buzz at the line; none per stride.
          if (e.kind === 'stride') continue;
          try {
            navigator.vibrate?.(e.kind === 'gear' ? 8 + 6 * e.gear : 40); // a short tick for each gear reached
          } catch {
            // not supported
          }
        }
      };

      kit.input({
        // Every finger counts, the second while the first is still down; judged at the touch: the press carries its own game time.
        maxPointers: 10,
        hold: (down, _at, _id, t) => {
          if (down) handle(press(s, t));
        },
      });

      kit.onMessage((m) => {
        book.push(m);
        if (m.from === ctx.me.id) restoreFrom(s, m.data); // the echo, or the replay after a reload: rebuilt, never sent twice
      });

      // A rival's last seen place and pose code, for when their ghost has gone quiet.
      const seen = new Map<string, { d: number; code: number }>();
      const rivalState = (id: string, t: number): { d: number; code: number } => {
        if (t <= 0) return { d: 0, code: POSE.set };
        const g = kit.ghosts.poses().find((p) => p.player.id === id);
        if (g) {
          const r = { d: g.y / 10, code: g.s !== undefined && POSE_ANIM[poseOf(g.s)] ? g.s : POSE.run };
          seen.set(id, r);
          return r;
        }
        return seen.get(id) ?? { d: 0, code: POSE.set };
      };

      const rows = (t: number, myDist: number): RivalRow[] =>
        ctx.players.map((p) => {
          const mine = p.id === ctx.me.id;
          const done = mine ? s.timeMs : book.get(p.id)?.score ?? null;
          const e = t <= 0 ? { score: null, text: '', tentative: false } : boardEntry(done, mine ? myDist : rivalState(p.id, t).d, t);
          return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: e.score, text: e.text, ...(e.tentative ? { tentative: true } : {}) };
        });

      const turners = new Map<string, Turner>();
      const figs = (t: number, myD: number): Fig[] => {
        const all = rivalPlayers.map((player, i) => {
          const r = rivalState(player.id, t);
          const pose = poseOf(r.code);
          const gear = gearOfCode(r.code);
          let tn = turners.get(player.id);
          if (!tn) turners.set(player.id, (tn = { at: r.d, cyc: 0 }));
          const run = turn(tn, r.d, gear);
          return { player, lane: 1 + i, d: r.d, pose: pose as Fig['pose'], gear, animT: pose === POSE.run ? run : t, near: Math.abs(r.d - myD) };
        });
        const near = new Set(
          all.filter((f) => { const x = screenX(f.d, myD, pxPerM(s.v)); return x >= 6 && x <= 174; }).sort((a, b) => a.near - b.near).slice(0, FIGURES_SHOWN).map((f) => f.player.id),
        );
        return all.map(({ near: _n, ...f }) => ({ ...f, figure: near.has(f.player.id) }));
      };

      debug = { state: s, t: () => kit.t, rivals: () => rivalPlayers.map((p) => ({ id: p.id })), STEP_MS };
      window.__sprint = debug;

      return {
        update() {
          handle(step(s));
          const v = runnerView(s);
          // Your place to the others, as often as the kit lets it: distance in decimetres, and the pose that is true now.
          kit.ghosts.publish(lane, Math.round(v.dist * 10), packPose(v.pose, v.gear));
          kit.progress(Math.min(1, s.dist / TRACK_M));
          // once a second while running: where you are, for a reload to pick up
          const sec = Math.floor(s.t / CHECK_EVERY_MS);
          if (s.timeMs === null && s.dist > 0 && sec !== lastCheck) {
            lastCheck = sec;
            kit.send(checkMessage(s));
          }
          if (!finished && s.timeMs !== null && s.t >= (s.finishAt ?? 0) + END_HOLD_MS) {
            finished = true;
            kit.finish(s.timeMs);
          }
        },

        draw(c, f) {
          const clock = f.phase === 'ready' ? f.readyMs : ctx.now() + 10000; // the kit repaints the countdown every frame: it moves
          const mePose = runnerView(s);
          const myD = f.phase === 'ready' ? 0 : mePose.dist;
          const hint = f.phase === 'ready' || (f.phase === 'playing' && s.timeMs === null && s.taps < HINT_STRIDES);
          drawPhone(c, { s, t: f.t, clock, phase: f.phase, me: ctx.me, rows: rows(f.t, myD), figs: figs(f.t, myD), mePose, hint });
        },

        // At time-up: the finish time, or how far you got as a cut-off would count it.
        score: () => score(s),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__sprint === debug) delete window.__sprint; // the next game's object stays
      instance.destroy();
    },
  };
}
