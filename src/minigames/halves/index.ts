// Fair Shares on the phone: one swipe cuts the food. The rules are in logic.ts; everybody's halves are
// compared on the TV, and this screen waits for it before it says how you did.

import type { MinigameContext, MinigameInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { type Game, type Kit, mountGame } from '../kit';
import { PAL, bar, drawCharacter, drawGestureHint, gestureFrame, rect, text } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { Board, type Cut, FOODS, GRID, type Phase, bestCut, cuts, pointsFor, shareOf, splitText, tidy } from './logic';
import { aim, food, knife, plate } from './draw';

interface Spot { x: number; y: number }
declare global {
  interface Window {
    // Spots are logical units; cells are the food picture's own.
    __halves?: { show: Board; phase(): Phase; at(x: number, y: number): Spot; best(food: number): [Spot, Spot]; rivals(): string[] };
  }
}

const CY = 162;                    // the plate's middle, art px
const LEFT = 90 - GRID;            // the picture, drawn 2 px a cell
const TOP = CY - GRID;
const SLASH_MS = 220;              // the knife's trip, before the halves part

export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const game = mountGame(container, ctx, (kit) => build(kit, ctx), { pixel: true, calm: true });
  return { ...game, destroy() { delete window.__halves; game.destroy(); } };
}

function build(kit: Kit, ctx: MinigameContext): Game {
  const me = ctx.me.id;
  const board = new Board(ctx.seed, ctx.players.map((p) => p.id));
  const now = (): number => ctx.now();
  const phase = (): Phase => board.phaseAt(now());
  const look = { character: ctx.me.character as CharacterId, colour: ctx.me.colour };
  let swipe: { id: number; x0: number; y0: number; x1: number; y1: number } | null = null; // art px
  let sent: { food: number; cut: Cut; at: number } | null = null; // my cut, before its echo
  let cutAt = 0;

  kit.onMessage((m) => board.handle(m));
  const mine = (i: number): Cut | null => board.cut(i, me) ?? (sent?.food === i ? sent.cut : null);

  kit.input({
    maxPointers: 5,
    hold(down, at, id) {
      const p = phase();
      if (p.kind !== 'cut' || mine(p.food)) return;
      const [x, y] = [at.x / 2, at.y / 2];
      if (down) {
        swipe = { id, x0: x, y0: y, x1: x, y1: y };
        return;
      }
      if (swipe?.id !== id) return;
      const cut = tidy([(swipe.x0 - LEFT) / 2, (swipe.y0 - TOP) / 2, (x - LEFT) / 2, (y - TOP) / 2]);
      swipe = null;
      if (!cuts(board.foods[p.food]!, cut)) return;
      sent = { food: p.food, cut, at: now() };
      cutAt = now();
      kit.send(['h', p.food, ...cut]);
      try { navigator.vibrate?.(25); } catch { /* unsupported */ }
    },
    drag(_dx, _dy, at, id) {
      if (swipe?.id === id) [swipe.x1, swipe.y1] = [at.x / 2, at.y / 2];
    },
  });

  const spot = (x: number, y: number): Spot => ({ x: 2 * (LEFT + 2 * x), y: 2 * (TOP + 2 * y) });
  window.__halves = {
    show: board,
    phase,
    at: spot,
    best(i) {
      const [x0, y0, x1, y1] = bestCut(board.foods[i]!);
      return [spot(x0, y0), spot(x1, y1)];
    },
    rivals: () => board.ids.filter((id) => id !== me),
  };

  // The food as it lies, cut `since` ms ago if it is.
  function served(c: CanvasRenderingContext2D, i: number, cut: Cut | null, since: number): void {
    plate(c, 90, CY, 87);
    const f = board.foods[i]!;
    if (!cut || since < SLASH_MS) food(c, f, LEFT, TOP, 2);
    else food(c, f, LEFT, TOP, 2, { cut, gap: Math.min(4, (since - SLASH_MS) / 30) });
    if (cut && since < SLASH_MS) {
      const [x0, y0, x1, y1] = cut.map((v, k) => (k % 2 ? TOP : LEFT) + 2 * v);
      const len = Math.hypot(x1! - x0!, y1! - y0!);
      const [dx, dy] = [(x1! - x0!) / len, (y1! - y0!) / len];
      aim(c, x0!, y0!, x1!, y1!, 90, CY, 86);
      const mid = (90 - x0!) * dx + (CY - y0!) * dy;
      const s = mid - 80 + (160 * since) / SLASH_MS;
      knife(c, x0! + dx * s, y0! + dy * s, dx, dy);
    }
  }

  const word = (c: CanvasRenderingContext2D, s: string, colour: string = PAL.yellow): void =>
    text(c, s, 90, 44, { scale: 3, align: 'center', colour, shadow: true });
  // Which of the five this is.
  function pips(c: CanvasRenderingContext2D, at: number): void {
    for (let i = 0; i < FOODS; i++) {
      rect(c, 66 + i * 11, 14, 8, 8, PAL.ink);
      rect(c, 67 + i * 11, 15, 6, 6, i < at ? PAL.teal : i === at ? PAL.yellow : PAL.white);
    }
  }
  const chef = (c: CanvasRenderingContext2D, anim: 'idle' | 'cheer' | 'slump', t: number): void =>
    drawCharacter(c, 90, 314, { ...look, view: 'front', scale: 2, anim, t });

  return {
    update() {
      const p = phase();
      kit.progress(p.kind === 'cut' || p.kind === 'show' ? p.food / FOODS : p.kind === 'ready' ? 0 : 1);
      if (p.kind === 'over') kit.finish(board.score(me));
    },
    draw(c, f) {
      const p = phase();
      const t = now();
      kitchen(c, 180, 320, 72);
      if (f.phase === 'ready' || p.kind === 'ready') {
        // Show the swipe on the pizza itself.
        const g = gestureFrame('drag', f.readyMs);
        const tip = 90 + g.dx * 2;
        const done = g.state === 'release' || (g.state === 'up' && g.index > 1 && g.dx > 0);
        pips(c, 0);
        served(c, 0, done ? [-5, (CY - TOP) / 2, GRID + 5, (CY - TOP) / 2] : null, 1000);
        if (g.state === 'press') aim(c, 46, CY, tip, CY, 90, CY, 86);
        chef(c, 'idle', f.readyMs);
        drawGestureHint(c, 'drag', 90, CY, f.readyMs);
        return;
      }
      if (p.kind === 'cut') {
        const cut = mine(p.food);
        pips(c, p.food);
        const left = (p.full - t) / (p.full - p.start);
        bar(c, 4, 28, 172, 7, left, left < 0.3 ? PAL.bad : PAL.yellow);
        served(c, p.food, cut, t - cutAt);
        if (cut) word(c, 'SHHH!');
        else if (swipe) aim(c, swipe.x0, swipe.y0, swipe.x1, swipe.y1, 90, CY, 86);
        chef(c, 'idle', t);
        return;
      }
      if (p.kind === 'show') {
        const since = t - p.start;
        const told = since > board.turnAt(board.order(p.food).indexOf(me)) + 500; // the TV goes first
        const cut = board.cut(p.food, me);
        const share = cut ? shareOf(board.foods[p.food]!, cut) : null;
        const points = share === null ? 0 : pointsFor(share);
        pips(c, p.food);
        served(c, p.food, cut, 1000);
        if (told) {
          word(c, share === null ? 'NO CUT' : splitText(share), points >= 80 ? PAL.yellow : points ? PAL.white : PAL.bad);
          text(c, `+${points}`, 46, 272, { scale: 2, align: 'center', colour: points ? PAL.yellow : PAL.bad, shadow: true });
        }
        text(c, String(board.score(me, p.food + (told ? 1 : 0))), 136, 272, { scale: 2, align: 'center', shadow: true });
        chef(c, !told ? 'idle' : points >= 80 ? 'cheer' : points ? 'idle' : 'slump', since);
        return;
      }
      text(c, `${board.score(me)} PTS`, 90, 110, { scale: 3, align: 'center', colour: PAL.yellow, shadow: true });
      plate(c, 90, 232, 52);
      drawCharacter(c, 90, 262, { ...look, view: 'front', scale: 3, anim: 'cheer', t });
    },
    score: () => board.score(me),
  };
}
