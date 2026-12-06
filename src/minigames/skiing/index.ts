// Slalom on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One run on a course from the seed: hold the left or right half to carve, let go to tuck. Rivals are
// pictures only (ghosts down the same course); nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { PX_H, TOP, drawPhone, yPx, type RivalView } from './draw';
import {
  FINAL_GATE, FINISH_D, GATES, PAR_MS, PROGRESS_EVERY_MS, PROJECT_SPEED, STRONG, WEAK_PERSON, STRONG_PERSON, applyOwnResult, catchUp, createState,
  dnfScore, missMessage, netsAhead, parseMiss, parseProgress, parseResult, personPolicy, poseCode, progressMessage, projectMs, restoreFrom,
  resultMessage, resultSpec, resultText, setHold, sideOfPress, snapTies, step, strongPolicy, turnPrompt, type Hold, type PersonOpts, type Progress,
  type StrongOpts,
} from './logic';

declare global {
  interface Window {
    __skiing?: unknown;
  }
}

const FIGURES = 5;             // rival figures at once (and the par skier makes the art bible's six)
const TRAIL_MS = 800;
const NOTE_MS = 3000;          // LET GO = TUCK = FASTER
const FINAL_MS = 2000;
const OWN_RING_MS = 600;       // own (t, d) kept this long: the phone ranks you from where you were GHOST_DELAY_MS ago, as the stage does
const TIE_MS = 50;             // projected or real finish times this close are a tie (the strip says =1ST)
const HINT_MS = 2000;
const HINT_GATE_U = 200;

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
      const misses = new Map<string, number>();          // gates each rival has said they missed
      const trails = new Map<string, Array<{ t: number; x: number; d: number }>>();
      const ownMisses = new Set<number>();               // from the replay after a reload
      let ownResult: number | null = null;
      let sent = false;
      let warn: { kind: 'turn' | 'nets'; side: 1 | -1 } | null = null;
      let latestP: Progress | null = null;              // my newest own 'p', for a reload
      let restoring: boolean | null = null;             // null: not decided yet (first update)
      let lastProgressAt = 0;
      const ring: Array<{ t: number; d: number }> = [];
      let warnAt = -1e9;
      let tuckAt = -1;
      let finalAt = -1;
      let lastNext = 0;
      let netsAt = -1;

      kit.input({
        // The side is decided where the press started; letting go (or the browser cancelling) tucks.
        hold: (down, at) => setHold(s, down ? sideOfPress(at.x) : 0),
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
        if (gate !== null) {
          if (m.from === ctx.me.id) ownMisses.add(gate);
          else misses.set(m.from, (misses.get(m.from) ?? 0) + 1);
        }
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
        const proj = (d: number | undefined, missed: number): { score: number | null; text: string; tentative: boolean } => {
          const ms = d === undefined ? null : projectMs(now, d, missed);
          return ms === null ? { score: null, text: '', tentative: false } : { score: ms, text: (ms / 1000).toFixed(2), tentative: true };
        };
        const alone = ctx.players.length <= 1;
        const out: RivalRow[] = ctx.players.map((player) => {
          const r = book.get(player.id);
          let v: { score: number | null; text: string; tentative?: boolean };
          if (r) v = { score: r.score, text: r.text };
          else if (player.id === ctx.me.id) {
            v = s.score !== null ? { score: s.score, text: resultText(s.score) } : proj(alone ? s.d : ownDelayedD(), s.missed);
            if (alone && v.score !== null && v.tentative) v.text = `PROJ ${v.text}`;
          } else v = proj(rivalState(player.id)?.d, misses.get(player.id) ?? 0);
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
          const d = done ? (done.score >= 200000 ? g?.d ?? 0 : FINISH_D) : g?.d ?? 0;
          const x = g?.x ?? 180;
          let tr = trails.get(player.id);
          if (!tr) trails.set(player.id, (tr = []));
          if (g && !done && (tr.length === 0 || tr[tr.length - 1]!.d !== d)) tr.push({ t: now, x, d });
          while (tr.length > 0 && now - tr[0]!.t > TRAIL_MS) tr.shift();
          const theirs = rowList.find((r) => r.id === player.id)?.score ?? null;
          return {
            player, x, d, code: done && done.score < 200000 ? 6 : g?.code ?? 4, finished: !!done, kind: 'marker' as const,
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
        // The skill test's controllers on the live state (for the scripted players): the hold they want now.
        strong: (o?: Partial<StrongOpts>, pending?: Hold[]): Hold => strongPolicy(s, s.gates, { ...STRONG, ...o }, pending ?? []),
        // The skill test's people on the live state: a newcomer and a practised skier, one policy per run (they keep their own
        // reaction and aim). Call the policy once per game step.
        makeWeak: (o?: Partial<PersonOpts>): ((c: unknown, g: unknown) => Hold) => personPolicy(ctx.seed, { ...WEAK_PERSON, ...o }) as never,
        makeStrong: (): ((c: unknown, g: unknown) => Hold) => personPolicy(ctx.seed, STRONG_PERSON) as never,
        PAR_MS,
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
                kit.progress(Math.min(1, s.d / FINISH_D));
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
              ownMisses.add(e.gate);
              try {
                navigator.vibrate?.(30);
              } catch {
                // not supported
              }
            } else if (e.kind === 'net') {
              if (netsAt < 0) netsAt = t;
            } else if (e.kind === 'finish' || e.kind === 'timeup') {
              kit.progress(Math.min(1, s.d / FINISH_D));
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
          if (s.next !== lastNext) {
            if (s.next === 1 && tuckAt < 0) tuckAt = t;
            if (s.next === FINAL_GATE - 1 && finalAt < 0) finalAt = t;
            lastNext = s.next;
          }
          if (!s.finished && t - warnAt >= 120) {
            warnAt = t;
            const net = netsAhead(s, s.gates, s.hold);
            const turn = net === 0 ? turnPrompt(s, s.gates, s.hold) : 0;
            warn = net !== 0 ? { kind: 'nets', side: net } : turn !== 0 ? { kind: 'turn', side: turn } : null;
          }
          if (!s.finished && Math.floor(t / 250) !== Math.floor((t - 1000 / 60) / 250)) kit.progress(Math.min(1, s.d / FINISH_D));
          for (const [id, at] of dropAt) {
            if (kit.t >= at) {
              kit.ghosts.drop(id);
              dropAt.delete(id);
            }
          }
        },

        draw(c, f) {
          const clock = ctx.now() + 10000; // runs in the countdown too
          const playing = f.phase === 'playing' && !s.finished;
          const nextGate = s.gates[s.next];
          // The HOLD boxes and LEFT/RIGHT: the countdown, then until 2 s after go or the next gate is within 200 u.
          const hint = f.phase === 'ready' || (playing && f.t < HINT_MS && (!nextGate || nextGate.d - s.d >= HINT_GATE_U));
          drawPhone(c, {
            s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), hint,
            warn: playing ? warn : null,
            tuckNote: playing && tuckAt >= 0 && f.t - tuckAt < NOTE_MS,
            netNote: playing && netsAt >= 0 && f.t - netsAt < NOTE_MS,
            finalGates: finalAt >= 0 && f.t - finalAt < FINAL_MS,
            par: true, parGhost: ctx.players.length <= 1, readyMs: f.readyMs, parText: (PAR_MS / 1000).toFixed(1),
          });
        },

        // The kit's hand-in (a finish or time-up): the round's last message, so the stage has it before the reveal.
        handIn(score) {
          if (sent) return;
          sent = true;
          kit.send(resultMessage(score));
        },

        // At time-up (if the last step has not already said): the did-not-finish score.
        score: () => s.score ?? dnfScore(s),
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
void GATES;
