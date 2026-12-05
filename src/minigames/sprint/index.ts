// 100 Metres on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Three races on a shared schedule; rivals are pictures only (ghosts in the lanes behind yours and the
// finished times in the strip), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, STEP_MS, mountGame, type RivalRow } from '../kit';
import { drawPhone, screenX, type Fig } from './draw';
import {
  RACES, POSE, RaceBook, TRACK_M, createState, finishMessage, liveScore, parDistance, parseFinish, press, restore, resultSpec,
  runnerView, score, step, FALSE_TAG, type PoseCode,
} from './logic';

declare global {
  interface Window {
    __sprint?: unknown;
  }
}

const FIGURES_SHOWN = 6;   // at most this many rivals drawn as far figures; the rest are markers
const END_HOLD_MS = 1500;  // the last race's result stays up this long before the round ends
const HINT_AGAIN_MS = 2000;

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const races = new RaceBook();
      const lane = Math.max(0, ctx.players.findIndex((p) => p.id === ctx.me.id));
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      // A rival's last seen place and pose code (and since when the code has held), for when their ghost is gone.
      const seen = new Map<string, { d: number; code: PoseCode; since: number }>();
      let sinceFinish = 0;

      kit.input({
        // Judged at the touch: the press carries its own game time.
        hold: (down, _at, _id, t) => {
          if (down) handle(press(s, t));
        },
      });

      kit.onMessage((m) => {
        book.push(m);
        races.push(m);
        if (m.from === ctx.me.id) {
          // Your own finished races, from the echo or the replay after a reload: rebuilt, never sent twice.
          const f = parseFinish(m.data);
          if (f) restore(s, f.race, f.ms);
        }
      });

      const handle = (events: ReturnType<typeof press>): void => {
        for (const e of events) {
          if (e.kind === 'false') {
            kit.send([FALSE_TAG, e.race + 1]);
          } else if (e.kind === 'finish') {
            kit.send(finishMessage(e.race + 1, e.ms, s.total));
            kit.progress((e.race + 1) / RACES);
            sinceFinish = s.t;
          } else if (e.kind === 'start' || e.kind === 'stumble') {
            try {
              navigator.vibrate?.(e.kind === 'start' ? 10 : 25);
            } catch {
              // not supported
            }
          }
        }
      };

      const mineBetter = (): boolean => {
        const ms = s.race.timeMs;
        return ms !== null && races.beatenBy(s.k, ms, ctx.me.id);
      };
      const myView = (t: number) => runnerView(s, t, mineBetter());

      // The rows of the rival strip: what each player's total is now, a race in progress as it looks at the moment.
      const finishedBefore = (id: string, k: number): number => {
        let n = 0;
        for (let i = 0; i < k; i++) n += id === ctx.me.id ? (s.times[i] ?? 0) : (races.time(id, i) ?? 0);
        return n;
      };
      const rows = (t: number): RivalRow[] =>
        ctx.players.map((p) => {
          const k = s.k;
          const gun = s.sched[k]!.gun;
          const poseOf = p.id === ctx.me.id ? null : seen.get(p.id);
          const over = p.id === ctx.me.id ? s.times[k] !== null : races.time(p.id, k) !== null;
          let sc: number | null;
          if (over) sc = finishedBefore(p.id, k + 1);
          else if (t < gun) sc = k > 0 ? finishedBefore(p.id, k) : null;
          else sc = liveScore(finishedBefore(p.id, k), t - gun, p.id === ctx.me.id ? s.race.dist : (poseOf?.d ?? 0));
          return {
            id: p.id, name: p.name, colour: p.colour, character: p.character, score: sc,
            text: sc === null ? '' : (sc / 1000).toFixed(1),
          };
        });

      // Everyone in the lanes behind yours: the par runner next to you, then the rivals in player order.
      const figs = (t: number, myD: number): Fig[] => {
        const sched = s.sched[s.k]!;
        const poses = new Map(kit.ghosts.poses().map((p) => [p.player.id, p]));
        const out: Fig[] = [];
        const rivalFigs = rivalPlayers.map((player, i) => {
          const g = poses.get(player.id);
          let d: number;
          let code: PoseCode;
          if (t < sched.gun) {
            // nobody has moved before the gun, whatever the last race's ghost says
            d = 0;
            code = t < sched.set ? POSE.marks : POSE.set;
          } else if (g) {
            d = g.y / 10;
            code = (g.s !== undefined && g.s >= 0 && g.s <= 8 ? g.s : POSE.run) as PoseCode;
          } else {
            const last = seen.get(player.id);
            d = last?.d ?? 0;
            code = last?.code ?? POSE.set;
          }
          let r = seen.get(player.id);
          if (!r || r.code !== code) seen.set(player.id, (r = { d, code, since: t }));
          r.d = d;
          const animT = code === POSE.run ? d * 70 : Math.max(0, t - r.since);
          return { player, lane: 2 + i, d, pose: code, animT, dist: Math.abs(d - myD) };
        });
        const near = new Set(
          rivalFigs
            .filter((f) => { const x = screenX(f.d, myD); return x >= 6 && x <= 174; })
            .sort((a, b) => a.dist - b.dist)
            .slice(0, FIGURES_SHOWN)
            .map((f) => f.player.id),
        );
        const pd = t < sched.gun ? 0 : Math.min(parDistance(t - sched.gun), TRACK_M + 10);
        const pastLine = pd >= TRACK_M;
        out.push({ player: null, lane: 1, d: pd, pose: t < sched.gun ? (t < sched.set ? POSE.marks : POSE.set) : pastLine ? POSE.idle : POSE.run, animT: pd * 70, figure: true });
        for (const f of rivalFigs) out.push({ player: f.player, lane: f.lane, d: f.d, pose: f.pose, animT: f.animT, figure: near.has(f.player.id) });
        return out;
      };

      // For scripted players (the e2e test, the skill test); the drawing is a function of the same state.
      let lastFigs: Fig[] = [];
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => lastFigs.filter((f) => f.player).map((f) => ({ id: f.player!.id, kind: f.figure ? ('ghost' as const) : ('mark' as const) })),
        STEP_MS,
      };
      window.__sprint = debug;

      return {
        update() {
          handle(step(s));
          const v = myView(s.t);
          // Your place to the others, as often as the kit lets it: distance in decimetres, and the pose that is true now.
          kit.ghosts.publish(lane, Math.round(v.dist * 10), v.pose);
          if (s.phase === 'done' && s.t >= (s.doneAt ?? 0) + END_HOLD_MS && s.t >= sinceFinish) kit.finish(s.total);
          const prog = (s.k + Math.min(1, s.race.dist / TRACK_M)) / RACES;
          kit.progress(Math.min(1, prog));
          void GHOST_DELAY_MS;
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const mePose = myView(f.t);
          const myD = f.phase === 'ready' ? 0 : mePose.dist;
          lastFigs = figs(f.t, myD);
          const sched = s.sched[s.k]!;
          // The hand stays until your first stride, and comes back if nothing has happened 2 s after a gun.
          const hint =
            f.phase === 'ready' ||
            (f.phase === 'playing' && s.race.mode !== 'done' &&
              (!s.strideEver || (s.race.mode === 'wait' && !s.race.falseStart && f.t > sched.gun + HINT_AGAIN_MS)));
          drawPhone(c, {
            s, t: f.t, now: ctx.now(), clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(f.t), figs: lastFigs, myD, mePose,
            hint, nLanes: rivalPlayers.length + 1, parText: '30s',
          });
        },

        // At time-up: the finished races and the one in progress as a cut-off would count it.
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
