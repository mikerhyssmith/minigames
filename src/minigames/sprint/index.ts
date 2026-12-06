// 100 Metres on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing
// in draw.ts. Three races on a shared schedule; rivals are pictures only (ghosts in the lanes behind yours and the
// finished times in the strip), nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, STEP_MS, mountGame, ordinal, rankRows, type RivalRow } from '../kit';
import { drawPhone, screenX, type Fig } from './draw';
import {
  RACES, POSE, PAR_RACE_MS, boardEntry, PaceTracker, RaceBook, TRACK_M, createState, finishMessage, parDistance, parseFinish, press, projectRace,
  restore, resultSpec, runnerView, score, step, FALSE_TAG, type PoseCode,
} from './logic';

declare global {
  interface Window {
    __sprint?: unknown;
  }
}

const FIGURES_SHOWN = 6;   // at most this many rivals drawn as far figures; the rest are markers
const END_HOLD_MS = 1500;  // the last race's result stays up this long before the round ends
const HINT_AGAIN_MS = 2000;
const HINT_STRIDES = 3;    // the hand goes away once you have taken this many strides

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

      // The strip compares like with like. During a race it is this race: your projected time against the rivals'
      // (from their ghosts) and the par race, nothing before the gun. Between races and at the end it is the totals
      // of the races run, against the par for those races. A rival with nothing to show yet is `--` and ranks last.
      const paces = new Map<string, PaceTracker>();
      let paceRace = -1;
      const paceOf = (id: string): PaceTracker => {
        let p = paces.get(id);
        if (!p) paces.set(id, (p = new PaceTracker()));
        return p;
      };
      const finishedTotal = (id: string, upto: number): number | null => {
        let n = 0;
        for (let i = 0; i < upto; i++) {
          const ms = id === ctx.me.id ? s.times[i] : races.time(id, i);
          if (ms === null || ms === undefined) return null;
          n += ms;
        }
        return n;
      };
      const raceMode = (t: number): boolean => {
        const sc = s.sched[s.k]!;
        if (t < sc.gun) return false;
        if (s.race.mode === 'done') return s.k < RACES - 1 && t < (s.race.finishAt ?? 0) + 2500 ? true : s.k === RACES - 1 && s.phase !== 'done';
        return true;
      };
      let strip = { title: '100 METRES', par: PAR_RACE_MS };
      const rows = (t: number): RivalRow[] => {
        const k = s.k;
        const sc = s.sched[k]!;
        if (paceRace !== k) {
          paceRace = k;
          paces.clear();
        }
        const inRace = raceMode(t);
        // the totals are over the races whose results are in
        const upto = s.race.mode === 'done' ? k + 1 : k;
        strip = inRace ? { title: 'PROJECTED', par: PAR_RACE_MS } : { title: upto === 0 ? '100 METRES' : upto === RACES ? 'FINAL TOTALS' : 'TOTALS', par: Math.max(1, upto) * PAR_RACE_MS };
        return ctx.players.map((p) => {
          const mine = p.id === ctx.me.id;
          let sc2: number | null = null;
          let text = '';
          let tentative = false;
          if (inRace) {
            const done = mine ? s.times[k] : races.time(p.id, k);
            const d = mine ? s.race.dist : seen.get(p.id)?.d ?? 0;
            if (rivalPlayers.length === 0) {
              // alone: your projected race time against the par runner, by your own pace
              if (done !== null && done !== undefined) {
                sc2 = done;
                text = `TIME ${(done / 1000).toFixed(1)}`;
              } else {
                const proj = projectRace(t - sc.gun, d, paceOf(p.id).pace());
                if (proj !== null) {
                  sc2 = proj;
                  text = `PROJ ${(proj / 1000).toFixed(1)}`;
                }
              }
            } else {
              // with rivals the rows are the stage's: the same quantity from the same function (`boardEntry`)
              const e = boardEntry(finishedTotal(p.id, k), done ?? null, t - sc.gun, mine || seen.has(p.id) || d > 0 ? d : null);
              sc2 = e.score;
              text = e.text === '--' ? '' : e.text;
              tentative = e.tentative;
            }
          } else {
            const tot = upto === 0 ? null : finishedTotal(p.id, upto);
            if (tot !== null) {
              sc2 = tot;
              text = (tot / 1000).toFixed(1);
            }
          }
          return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: sc2, text, ...(tentative ? { tentative: true } : {}) };
        });
      };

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
          const clock = f.phase === 'ready' ? f.readyMs : ctx.now() + 10000; // the kit repaints the countdown every frame: it moves
          const mePose = myView(f.t);
          const myD = f.phase === 'ready' ? 0 : mePose.dist;
          lastFigs = figs(f.t, myD);
          if (f.phase === 'playing') {
            paceOf(ctx.me.id).sample(f.t, s.race.mode === 'done' ? TRACK_M : s.race.dist);
            for (const fg of lastFigs) if (fg.player) paceOf(fg.player.id).sample(f.t, fg.d);
          }
          const sched = s.sched[s.k]!;
          // The hand stays until your first stride, and comes back if nothing has happened 2 s after a gun.
          const hint =
            f.phase === 'ready' ||
            (f.phase === 'playing' && s.race.mode !== 'done' &&
              (s.strideCount < HINT_STRIDES || (s.race.mode === 'wait' && !s.race.falseStart && f.t > sched.gun + HINT_AGAIN_MS)));
          const rowsNow = f.phase === 'ready' ? ctx.players.map((p) => ({ id: p.id, name: p.name, colour: p.colour, character: p.character, score: null, text: '' })) : rows(f.t);
          // The header's place is the TV's: from the same rows, the same order. Your place in this race comes only once you are in.
          let hudTitle = f.phase === 'ready' ? '100 METRES' : strip.title;
          if (f.phase === 'playing' && rivalPlayers.length > 0 && raceMode(f.t)) {
            if (s.race.mode === 'done' && s.times[s.k] !== null) {
              const mine = s.times[s.k]!;
              const place = 1 + ctx.players.filter((p) => p.id !== ctx.me.id && (races.time(p.id, s.k) ?? Infinity) < mine).length;
              hudTitle = `${ordinal(place).toUpperCase()} THIS RACE`;
            } else {
              const place = rankRows(rowsNow, 'lower-wins', 'text').find((r) => r.id === ctx.me.id)?.place;
              if (place) hudTitle = `${ordinal(place).toUpperCase()} OVERALL`;
            }
          }
          drawPhone(c, {
            s, t: f.t, now: ctx.now(), clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rowsNow, figs: lastFigs, myD, mePose,
            hint, nLanes: rivalPlayers.length + 1, projMs: s.race.mode === 'run' ? projectRace(f.t - sched.gun, s.race.dist, paceOf(ctx.me.id).pace()) : null, hudTitle, stripPar: strip.par,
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
