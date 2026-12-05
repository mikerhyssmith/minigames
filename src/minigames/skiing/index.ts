// Slalom on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the drawing in
// draw.ts. One run on a course from the seed: hold the left or right half to carve, let go to tuck. Rivals are
// pictures only (ghosts down the same course); nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { GHOST_DELAY_MS, ResultBook, mountGame, type RivalRow } from '../kit';
import { PX_H, TOP, drawPhone, yPx, type RivalView } from './draw';
import {
  FINAL_GATE, FINISH_D, GATES, PAR_MS, PROJECT_SPEED, STRONG, WEAK_PERSON, STRONG_PERSON, applyOwnResult, createState, dnfScore, missMessage,
  netsAhead, parseMiss, parseResult, personPolicy, poseCode, projectMs, resultMessage, resultSpec, resultText, setHold, sideOfPress, step,
  strongPolicy, turnNow, type Hold, type PersonOpts, type StrongOpts,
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
const FINISH_HOLD_MS = 700;    // the finish card is shown this long before the result is handed in (the stage sees it first)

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
      let warn: { text: string; side: 1 | -1 } | null = null;
      let warnAt = -1e9;
      let tuckAt = -1;
      let finalAt = -1;
      let lastNext = 0;
      let netsAt = -1;
      if (ctx.now() > 1500) s.everTurned = true; // a phone that reloads mid-run has already played: no teaching hint
      let handIn: { at: number; score: number } | null = null;

      kit.input({
        // The side is decided where the press started; letting go (or the browser cancelling) tucks.
        hold: (down, at) => setHold(s, down ? sideOfPress(at.x) : 0),
      });

      kit.onMessage((m) => {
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
      const rows = (): RivalRow[] => {
        const now = kit.phase === 'playing' ? kit.t : 0;
        const proj = (d: number | undefined, missed: number): { score: number | null; text: string; tentative: boolean } => {
          const ms = d === undefined ? null : projectMs(now, d, missed);
          return ms === null ? { score: null, text: '', tentative: false } : { score: ms, text: (ms / 1000).toFixed(1), tentative: true };
        };
        const alone = ctx.players.length <= 1;
        return ctx.players.map((player) => {
          const r = book.get(player.id);
          let v: { score: number | null; text: string; tentative?: boolean };
          if (r) v = { score: r.score, text: r.text };
          else if (player.id === ctx.me.id) {
            v = s.score !== null ? { score: s.score, text: resultText(s.score) } : proj(s.d, s.missed);
            if (alone && v.score !== null && v.tentative) v.text = `PROJ ${v.text}`;
          } else v = proj(rivalState(player.id)?.d, misses.get(player.id) ?? 0);
          return {
            id: player.id, name: player.name, colour: player.colour, character: player.character, score: v.score, text: v.text,
            ...(v.tentative ? { tentative: true } : {}),
          };
        });
      };

      // What the phone shows of every rival, once per frame: the five nearest on the screen as dithered skiers, the
      // other on-screen skiers as markers, skiers off the screen as edge markers, finished skiers as a mark at the line.
      const rivalViews = (): RivalView[] => {
        const now = kit.t;
        const views: RivalView[] = rivalPlayers.map((player) => {
          const done = book.get(player.id);
          const g = rivalState(player.id);
          const d = done ? (done.score >= 200000 ? g?.d ?? 0 : FINISH_D) : g?.d ?? 0;
          const x = g?.x ?? 180;
          let tr = trails.get(player.id);
          if (!tr) trails.set(player.id, (tr = []));
          if (g && !done && (tr.length === 0 || tr[tr.length - 1]!.d !== d)) tr.push({ t: now, x, d });
          while (tr.length > 0 && now - tr[0]!.t > TRAIL_MS) tr.shift();
          return {
            player, x, d, code: done && done.score < 200000 ? 6 : g?.code ?? 4, finished: !!done, kind: 'marker' as const,
            trail: tr.map((p) => ({ x: p.x, d: p.d })), gapMs: ((d - s.d) / PROJECT_SPEED) * 1000, pace: 0,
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
            sent = true;
            kit.progress(1);
            kit.finish(ownResult);
            return;
          }
          if (handIn && t >= handIn.at) {
            kit.progress(1);
            kit.finish(handIn.score);
            handIn = null;
            return;
          }
          if (handIn) return;
          const events = step(s);
          if (!s.finished) kit.ghosts.publish(s.x, s.d, poseCode(s));
          for (const e of events) {
            if (e.kind === 'miss') {
              if (!ownMisses.has(e.gate)) kit.send(missMessage(e.gate));
              try {
                navigator.vibrate?.(30);
              } catch {
                // not supported
              }
            } else if (e.kind === 'net') {
              if (netsAt < 0) netsAt = t;
            } else if (e.kind === 'finish' || e.kind === 'timeup') {
              if (!sent) {
                sent = true;
                kit.send(resultMessage(e.score));
              }
              kit.progress(Math.min(1, s.d / FINISH_D));
              if (e.kind === 'finish') handIn = { at: t + FINISH_HOLD_MS, score: e.score };
              else kit.finish(e.score);
            }
          }
          if (s.next !== lastNext) {
            if (s.next === 1 && tuckAt < 0) tuckAt = t;
            if (s.next === FINAL_GATE - 1 && finalAt < 0) finalAt = t;
            lastNext = s.next;
          }
          if (!s.finished && t - warnAt >= 120) {
            warnAt = t;
            const net = netsAhead(s, s.gates, s.hold);
            const turn = net === 0 ? turnNow(s, s.gates, s.hold) : 0;
            warn = net !== 0 ? { text: 'NETS!', side: net } : turn !== 0 ? { text: 'TURN NOW', side: turn } : null;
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
          const hint = f.phase === 'ready' || (playing && !s.everTurned); // the countdown, and until the first turn
          drawPhone(c, {
            s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(), hint,
            warn: playing ? warn : null,
            tuckNote: playing && tuckAt >= 0 && f.t - tuckAt < NOTE_MS,
            netNote: playing && netsAt >= 0 && f.t - netsAt < NOTE_MS,
            finalGates: finalAt >= 0 && f.t - finalAt < FINAL_MS,
            par: true, parText: (PAR_MS / 1000).toFixed(1),
          });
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
