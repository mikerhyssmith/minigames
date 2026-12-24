// Chop Chop on the phone: vegetables slide down the board to the cleaver; tap as each dotted line gets there.
// The rules are in logic.ts.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, drawCharacter, drawGestureHint, drawHead, rect, text } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { Board, type Chop, DURATION_MS, HEAD_MS, KINDS, type Menu, TAIL_MS, makeMenu } from './logic';
import { type Lane, cleaver, produce } from './draw';

const BLADE = 225;
const HALF_W = 43;
const LANE: Lane = { down: true, blade: BLADE, mid: 90, k: 1, speed: 0.12, from: 0, to: 320 };

// The demonstration under the countdown: a line every 0.9 s, each chopped on the dot.
const DEMO_EVERY = 900;
const DEMO: Menu = {
  lines: Array.from({ length: 12 }, (_, i) => DEMO_EVERY * (i + 1)),
  vegs: Array.from({ length: 6 }, (_, i) => ({ kind: KINDS[i]!, lead: DEMO_EVERY * (2 * i + 1) - HEAD_MS * 2, tail: DEMO_EVERY * (2 * i + 2) + TAIL_MS * 2 })),
};

declare global {
  interface Window {
    __chop?: { lines: number[]; board: Board; t(): number; result(): number; rivals(): string[] };
  }
}

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true });
  return { ...game, destroy() { delete window.__chop; game.destroy(); } };
}

function board(c: CanvasRenderingContext2D, lit: boolean): void {
  kitchen(c, 180, 320, 44);
  const x = LANE.mid - HALF_W;
  rect(c, x - 3, 0, HALF_W * 2 + 6, 320, lit ? PAL.bad : PAL.ink);
  rect(c, x - 1, 0, HALF_W * 2 + 2, 320, PAL.woodD);
  rect(c, x, 0, HALF_W * 2, 320, PAL.skin1);
  for (let i = 0; i < 24; i++) rect(c, x + 3 + ((i * 31) % (HALF_W * 2 - 16)), (i * 53) % 312, 1, 9 + (i % 4) * 5, PAL.skin1d);
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const menu = makeMenu(ctx.seed);
  const mine = new Board(menu.lines);
  const demo = new Board(DEMO.lines);
  const others = new Map(ctx.players.filter((p) => p.id !== me).map((p) => [p.id, new Board(menu.lines)]));
  const handed = new Map<string, number>();
  let tapped = false;
  let last: (Chop & { at: number }) | null = null; // the chop the knife is showing, and when it was made

  kit.input({
    maxPointers: 5,
    hold(down, _at, _id, t) {
      if (!down) return;
      tapped = true;
      const ms = Math.round(t);
      const chop = mine.chop(ms);
      last = { ...chop, at: ms };
      try { navigator.vibrate?.(chop.kind === 'stray' ? [40, 30, 40] : chop.kind === 'perfect' ? 25 : 15); } catch { /* unsupported */ }
      kit.send(['c', ms]);
    },
  });
  kit.onMessage((m) => {
    if (!Array.isArray(m.data) || typeof m.data[1] !== 'number') return;
    const [tag, n] = m.data as [string, number];
    if (tag === 's') handed.set(m.from, n);
    else if (tag !== 'c') return;
    else if (m.from !== me) others.get(m.from)?.chop(n);
    // After a reload my own chops come back; before that, this is only the echo.
    else if (!tapped) mine.chop(n);
  });
  window.__chop = { lines: menu.lines, board: mine, t: () => kit.t, result: () => mine.score(), rivals: () => [...others.keys()] };

  const percent = (score: number): string => `${Math.round(score / 10)}%`;

  return {
    update(_dt, t) {
      kit.progress(t / DURATION_MS);
    },
    draw(c, f) {
      const ready = f.phase === 'ready';
      const t = ready ? f.readyMs : f.t;
      if (ready) while (demo.chops.length < DEMO.lines.length && DEMO.lines[demo.chops.length]! <= t) demo.chop(DEMO.lines[demo.chops.length]!);
      const shown = ready ? demo : mine;
      const chop = ready ? (demo.chops.length ? { ...demo.chops.at(-1)!, at: demo.chops.at(-1)!.t } : null) : last;
      // A tap can be a little ahead of the newest step, or behind it.
      const since = chop ? Math.max(0, t - chop.at) : -1;
      board(c, chop?.kind === 'stray' && since < 260);
      produce(c, LANE, ready ? DEMO.vegs : menu.vegs, shown, t);
      cleaver(c, LANE, HALF_W, ctx.me.colour, since, chop?.kind ?? null);
      drawCharacter(c, 22, 306, { character: ctx.me.character as CharacterId, colour: ctx.me.colour, view: 'front', scale: 2, anim: chop && since < 300 && chop.kind !== 'stray' ? 'cheer' : 'idle', t: chop && since < 300 ? since : t });

      if (chop && since < 450) {
        const word = chop.kind === 'perfect' ? 'PERFECT' : chop.kind === 'ok' ? 'OK' : 'NO!';
        text(c, word, 157, BLADE - 20, { align: 'center', shadow: true, colour: chop.kind === 'perfect' ? PAL.yellow : chop.kind === 'ok' ? PAL.white : PAL.bad });
      }
      if (ready) {
        // Pressing as each line gets there.
        drawGestureHint(c, 'tap-spot', 90, 266, ((t + 300) % DEMO_EVERY) + 300);
        return;
      }
      text(c, percent(mine.score()), 179, 14, { scale: 2, align: 'right', shadow: true });
      // The others, best first, down the side of the board.
      const rows = ctx.players.filter((p) => p.id !== me)
        .map((p) => ({ p, score: handed.get(p.id) ?? others.get(p.id)!.score() }))
        .sort((a, b) => b.score - a.score);
      rows.forEach(({ p, score }, i) => {
        const y = 20 + i * 14;
        drawHead(c, 3, y, { character: p.character as CharacterId, colour: p.colour });
        text(c, percent(score), 16, y + 2, { shadow: true });
      });
    },
    score: () => mine.score(),
    handIn: (score) => kit.send(['s', score]),
  };
}
