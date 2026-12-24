// Slalom on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One run on a course from the seed: the skier is always carving and a tap anywhere swaps the way. Rivals are
// pictures only (ghosts down the same course); nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { PX_H } from '../pixel';
import { TOP, drawPhone, yPx, type RivalView } from './draw';
import {
  DNF_BASE, PROGRESS_EVERY_MS, PROJECT_SPEED, EXPERT, CLUMSY, GOOD, applyOwnResult, catchUp, createState, dnfScore,
  humanPlayer, missMessage, parseMiss, parseProgress, parseResult, poseCode, progressMessage, projectMs, restoreFrom,
  resultMessage, resultSpec, resultText, snapTies, step, tap, type HumanOpts, type Player, type Progress,
} from './logic';

declare global {
  interface Window {
    __skiing?: unknown;
  }
}

const FIGURES = 5;             // rival figures at once
const TRAIL_MS = 800;
const OWN_RING_MS = 600;       // own (t, d) kept this long: the phone ranks you from where you were GHOST_DELAY_MS ago, as the stage does
const TIE_MS = 50;             // projected or real finish times this close are a tie (the strip says =1ST)

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const book = new ResultBook(ctx.players, resultSpec);
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      const dropAt = new Map<string, number>();
      const lastPose = new Map<string, { x: number; d: number; code: number }>();
      const trails = new Map<string, Array<{ t: number; x: number; d: number }>>();
      const ownMisses = new Set<number>();               // from the replay after a reload
      let ownResult: number | null = null;
      let sent = false;
      let latestP: Progress | null = null;              // my newest own 'p', for a reload
      let restoring: boolean | null = null;             // null: not decided yet (first update)
      let lastProgressAt = 0;
      const ring: Array<{ t: number; d: number }> = [];

      const buzz = (ms: number): void => {
        try {
          navigator.vibrate?.(ms);
        } catch {
          // not supported
        }
      };
      kit.input({
        // Every finger that goes down, anywhere, swaps the carve.
        hold: (down) => {
          if (down && tap(s)) buzz(15);
        },
        maxPointers: 10,
      });

      kit.onMessage((m) => {
        const prog = parseProgress(m.data);
        if (prog) {
          if (m.from === ctx.me.id && (!latestP || prog.t >= latestP.t)) latestP = prog;
          return;
        }
        const score = parseResult(m.data);
        if (score !== null) {
          book.push(m);
          if (m.from === ctx.me.id) {
            if (ownResult === null) ownResult = score;
          } else dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
          return;
        }
        const gate = parseMiss(m.data);
        if (gate !== null && m.from === ctx.me.id) ownMisses.add(gate);
      });

      // What every rival is doing now, from the newest ghost heard (or the last one, when they have gone quiet).
      const rivalState = (id: string): { x: number; d: number; code: number } | undefined => {
        const g = kit.ghosts.poses().find((p) => p.player.id === id);
        if (g) lastPose.set(id, { x: g.x, d: g.y, code: g.s ?? 0 });
        return lastPose.get(id);
      };

      // The strip and the board compare like with like: finish times, and for skiers still on the course the finish
      // time they are on for. Nobody whose distance is not known shows `--` and ranks last.
      const ownDelayedD = (): number => {
        const at = kit.t - GHOST_DELAY_MS;
        let d = 0;
        for (const r of ring) if (r.t <= at) d = r.d;
        return d;
      };
      // The same numbers the stage uses: a projection from each skier's ghost distance (delayed), your own taken at the same
      // delay, and a gap under TIE_MS is a tie. `raw` keeps the unsnapped scores for the edge chips' standings.
      const rows = (): RivalRow[] => {
        const now = kit.phase === 'playing' ? kit.t : 0;
        const proj = (d: number | undefined): { score: number | null; text: string; tentative: boolean } => {
          const ms = d === undefined ? null : projectMs(now, d, s.end);
          return ms === null ? { score: null, text: '', tentative: false } : { score: ms, text: (ms / 1000).toFixed(2), tentative: true };
        };
        const alone = ctx.players.length <= 1;
        const out: RivalRow[] = ctx.players.map((player) => {
          const r = book.get(player.id);
          let v: { score: number | null; text: string; tentative?: boolean };
          if (r) v = { score: r.score, text: r.text };
          else if (player.id === ctx.me.id) {
            v = s.score !== null ? { score: s.score, text: resultText(s.score) } : proj(alone ? s.d : ownDelayedD());
            if (alone && v.score !== null && v.tentative) v.text = `PROJ ${v.text}`;
          } else v = proj(rivalState(player.id)?.d);
          return {
            id: player.id, name: player.name, colour: player.colour, character: player.character, score: v.score, text: v.text,
            ...(v.tentative ? { tentative: true } : {}),
          };
        });
        return snapTies(out, TIE_MS);
      };

      // What the phone shows of every rival, once per frame: the five nearest on the screen as dithered skiers, the
      // other on-screen skiers as markers, skiers off the screen as edge markers, finished skiers as a mark at the line.
      const rivalViews = (): RivalView[] => {
        const now = kit.t;
        const rowList = rows();
        const mine = rowList.find((r) => r.id === ctx.me.id)?.score ?? null;
        const views: RivalView[] = rivalPlayers.map((player) => {
          const done = book.get(player.id);
          const g = rivalState(player.id);
          const d = done ? (done.score >= DNF_BASE ? g?.d ?? 0 : s.end) : g?.d ?? 0;
          const x = g?.x ?? 180;
          let tr = trails.get(player.id);
          if (!tr) trails.set(player.id, (tr = []));
          if (g && !done && (tr.length === 0 || tr[tr.length - 1]!.d !== d)) tr.push({ t: now, x, d });
          while (tr.length > 0 && now - tr[0]!.t > TRAIL_MS) tr.shift();
          const theirs = rowList.find((r) => r.id === player.id)?.score ?? null;
          return {
            player, x, d, code: done && done.score < DNF_BASE ? 6 : g?.code ?? 4, finished: !!done, kind: 'marker' as const,
            trail: tr.map((p) => ({ x: p.x, d: p.d })), gapMs: ((d - s.d) / PROJECT_SPEED) * 1000, pace: 0,
            standMs: mine === null || theirs === null ? null : theirs - mine,
          };
        });
        const onScreen = (v: RivalView): boolean => {
          const y = yPx(v.d, s.d);
          return y >= TOP + 8 && y <= PX_H - 2;
        };
        const figs = views.filter((v) => !v.finished && onScreen(v)).sort((a, b) => Math.abs(a.d - s.d) - Math.abs(b.d - s.d)).slice(0, FIGURES);
        figs.forEach((v, i) => (v.pace = i));
        for (const v of views) {
          if (!onScreen(v)) v.kind = 'edge';
          else if (v.finished) v.kind = 'mark';
          else v.kind = figs.includes(v) ? 'figure' : 'marker';
        }
        return views;
      };

      const gateList = (): Array<{ n: number; d: number; cx: number; gap: number }> => s.gates.map((g) => ({ n: g.n, d: g.d, cx: g.cx, gap: g.gap }));
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => rivalViews().map((r) => ({ id: r.player.id, kind: r.kind })),
        gates: gateList,
        // The skill test's people on the live state (for the scripted players): call once per game step, true means tap now.
        player: (who: 'expert' | 'good' | 'clumsy', o?: Partial<HumanOpts>): Player =>
          humanPlayer(ctx.seed, { ...(who === 'expert' ? EXPERT : who === 'good' ? GOOD : CLUMSY), ...o }),
      };
      window.__skiing = debug;

      return {
        update(_dt, t) {
          if (ownResult !== null && !s.finished) {
            // A reload after the run was over: the result is already out; show it and send nothing more.
            applyOwnResult(s, ownResult);
            sent = true; // already out: handIn sends nothing
            kit.progress(1);
            kit.finish(ownResult);
            return;
          }
          if (restoring === null) restoring = latestP !== null;
          if (restoring && latestP) {
            // A reload: until the shared clock reaches my newest 'p', nothing is simulated (no input is known);
            // then the run is rebuilt from it and carried on with no input to now.
            if (t < latestP.t) return;
            restoreFrom(s, latestP, ownMisses);
            restoring = false;
            lastProgressAt = Math.floor(t / PROGRESS_EVERY_MS);
            for (const e of catchUp(s, t)) {
              if (e.kind === 'miss' && !ownMisses.has(e.gate)) {
                ownMisses.add(e.gate);
                kit.send(missMessage(e.gate));
              } else if (e.kind === 'finish' || e.kind === 'timeup') {
                kit.progress(Math.min(1, s.d / s.end));
                kit.finish(e.score);
                return;
              }
            }
          }
          const events = step(s);
          if (!s.finished) kit.ghosts.publish(s.x, s.d, poseCode(s));
          ring.push({ t: s.t, d: s.d });
          while (ring.length > 0 && s.t - ring[0]!.t > OWN_RING_MS) ring.shift();
          for (const e of events) {
            if (e.kind === 'miss') {
              if (!ownMisses.has(e.gate)) kit.send(missMessage(e.gate));
              ownMisses.add(e.gate); // the snow plume says it
            } else if (e.kind === 'finish' || e.kind === 'timeup') {
              kit.progress(Math.min(1, s.d / s.end));
              if (!sent) {
                sent = true; // the final goes out at the line, before the kit's own hand-in (which then sends nothing more)
                kit.send(resultMessage(e.score));
              }
              kit.finish(e.score);
              return;
            }
          }
          const slot = Math.floor(s.t / PROGRESS_EVERY_MS);
          if (slot > lastProgressAt && !s.finished) {
            lastProgressAt = slot;
            kit.send(progressMessage(s));
          }
          if (!s.finished && Math.floor(t / 250) !== Math.floor((t - 1000 / 60) / 250)) kit.progress(Math.min(1, s.d / s.end));
          for (const [id, at] of dropAt) {
            if (kit.t >= at) {
              kit.ghosts.drop(id);
              dropAt.delete(id);
            }
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          drawPhone(c, {
            s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), readyMs: f.readyMs,
          });
        },

        // The kit's hand-in (a finish or time-up): the round's last message, so the stage has it before the reveal.
        handIn(score) {
          if (sent) return;
          sent = true;
          kit.send(resultMessage(score));
        },

        // At time-up (if the last step has not already said): the did-not-finish score.
        score: () => s.score ?? dnfScore(s, s.gates),
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__skiing === debug) delete window.__skiing; // the next game's object stays
      instance.destroy();
    },
  };
}
