// Penalty Save on the phone: wiring, input and the channel on top of the kit. The rules are in logic.ts, the
// drawing in draw.ts. Twelve shots on a shared schedule; rivals are pictures only (their dives from the channel),
// nothing here reads them into the rules.

import type { MinigameContext, MinigameInstance } from '../types';
import { ResultBook, STEP_MS, mountGame, type Frame, type RivalRow } from '../kit';
import { drawPhone, waitingX, windowOf, type RivalView } from './draw';
import {
  SHOTS, ShootoutBook, crossAt, createState, diveMessage, kickAt, parseDive, parseResult, press, resultMessage, resultSpec,
  restoreDive, restoreResult, runStart, step,
} from './logic';

declare global {
  interface Window {
    __football?: unknown;
  }
}

const FIGURES_SHOWN = 6; // at most this many rival keepers drawn as dithered figures; the rest are markers

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  let debug: object | null = null;
  let stopReady = (): void => {};
  const instance = mountGame(
    container,
    ctx,
    (kit) => {
      const s = createState(ctx.seed);
      const mountedAt = performance.now();
      const book = new ResultBook(ctx.players, resultSpec);
      const shoot = new ShootoutBook();
      const rivalPlayers = ctx.players.filter((p) => p.id !== ctx.me.id);
      kit.input({
        // Judged at the touch: the press carries its own game time.
        hold: (down, at, _id, t) => {
          if (!down) return;
          const e = press(s, at, t);
          if (e && e.kind === 'dive') {
            kit.send(diveMessage(e.k, e.dive));
            try {
              navigator.vibrate?.(10);
            } catch {
              // not supported
            }
          }
        },
      });

      kit.onMessage((m) => {
        book.push(m);
        shoot.push(m);
        // A reload: the channel's replay hands back our own messages before the first step. Take up what we had
        // done, so the catch-up never reports a shot twice and never reports a lower total.
        if (m.from === ctx.me.id && s.steps === 0) {
          const r = parseResult(m.data);
          if (r) restoreResult(s, r);
          const d = parseDive(m.data);
          if (d) restoreDive(s, d);
        }
      });

      const rows = (): RivalRow[] =>
        book.standings().map((r) => ({
          id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
          score: r.result?.score ?? null, text: r.result?.text ?? '',
        }));

      // Every rival, always: a marker waiting on the goal line (join order); the six most recent to dive become
      // ghost keepers from their marker; the rest stay markers at their dive.
      const rivalViews = (now: number): RivalView[] => {
        const k = windowOf(now);
        const dives = rivalPlayers.map((player) => {
          const d = shoot.dive(player.id, k);
          return { player, dive: d && d.ms <= now + 50 ? d : null };
        });
        const recent = dives.filter((d) => d.dive).sort((a, b) => b.dive!.ms - a.dive!.ms).slice(0, FIGURES_SHOWN).map((d) => d.player.id);
        return dives.map(({ player, dive }, i) => {
          const li = shoot.lastResult(player.id);
          const r = li >= 0 ? shoot.result(player.id, li) : undefined;
          return {
            player, dive, asFigure: recent.includes(player.id), homeX: waitingX(i, rivalPlayers.length),
            last: r ? { saved: r.saved, at: r.at, shot: r.shot } : null,
          };
        });
      };

      // For scripted players (the e2e test, the skill test); the drawing never uses these.
      debug = {
        state: s,
        t: () => kit.t,
        rivals: () => {
          const now = kit.t;
          const X = crossAt(windowOf(now));
          return rivalViews(now).map((r) => ({
            id: r.player.id,
            kind: r.dive && r.asFigure && now < X ? ('ghost' as const) : r.dive ? ('marker' as const) : ('mark' as const),
          }));
        },
        // The current shot (the one whose ball has not yet crossed): its number, times and true crossing point.
        shot: () => {
          const now = kit.t;
          for (let k = 0; k < SHOTS; k++) {
            if (now < crossAt(k)) {
              const p = s.plans[k]!;
              return { k, number: k + 1, runStart: runStart(k), kickAt: kickAt(k), crossAt: crossAt(k), x: p.x, y: p.y, flight: p.flight, hint: p.hint, dived: !!s.dives[k] };
            }
          }
          return null;
        },
        STEP_MS,
      };
      window.__football = debug;

      const paint = (c: CanvasRenderingContext2D, f: Frame): void => {
        const clock = ctx.now() + 10000; // runs in the countdown too
        const now = f.phase === 'over' ? f.t + f.overMs : f.t;
        const k = windowOf(now);
        const open = f.phase === 'playing' && now >= runStart(k) && now < crossAt(k) && !s.dives[k];
        // The hand: in the countdown and through shot 2, and again after a shot with no dive, up to shot 4.
        const hint = f.phase === 'ready' || (f.phase === 'playing' && open && (k < 2 || (k < 4 && !s.dives[k - 1])));
        drawPhone(c, { s, t: f.t, clock, phase: f.phase, overMs: f.overMs, me: ctx.me, rows: rows(), rivals: rivalViews(now), hint, readyMs: performance.now() - mountedAt });
      };

      // The kit paints the ready state once; the countdown is a demonstration, so keep it moving until go.
      let readyRaf = 0;
      const readyLoop = (): void => {
        readyRaf = 0;
        if (kit.phase !== 'ready') return;
        const c = kit.arena.begin();
        paint(c, { t: 0, phase: 'ready', overMs: 0 });
        kit.arena.end();
        readyRaf = requestAnimationFrame(readyLoop);
      };
      readyRaf = requestAnimationFrame(readyLoop);
      stopReady = (): void => {
        if (readyRaf) cancelAnimationFrame(readyRaf);
        readyRaf = 0;
      };

      return {
        update() {
          for (const e of step(s)) {
            if (e.kind === 'result') {
              kit.send(resultMessage(s, e.k)); // every shot, dive or not
              kit.progress((e.k + 1) / SHOTS);
              try {
                if (s.results[e.k]!.saved) navigator.vibrate?.(25);
              } catch {
                // not supported
              }
            } else if (e.kind === 'finish') kit.finish(s.total);
          }
        },

        draw: (c, f) => paint(c, f),

        // At time-up: what the shootout is worth now.
        score: () => s.total,
      };
    },
    { pixel: true },
  );
  return {
    ...instance,
    destroy() {
      if (debug && window.__football === debug) delete window.__football; // the next game's object stays
      stopReady();
      instance.destroy();
    },
  };
}
