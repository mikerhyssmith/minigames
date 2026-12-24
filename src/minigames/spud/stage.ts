// Spud Bash on the big screen: everyone at a pot, peeling like mad, a heap of bare potatoes growing beside each.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, drawCharacter, rect, text } from '../pixel';
import { TIMED_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { kitchen } from '../cooking/kitchen';
import { figure, heapSpot, peeled } from './draw';

type C = CanvasRenderingContext2D;

const BUSY_MS = 700;               // peeling this long after the last word of progress

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const scores = new Map<string, number>();
  const busyAt = new Map<string, number>();
  ctx.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 's') return;
    const [, done, percent] = m.data as number[];
    const s = done! * 100 + percent!;
    if (s <= (scores.get(m.from) ?? 0)) return;
    scores.set(m.from, s);
    busyAt.set(m.from, m.at);
  });
  const score = (id: string): number => scores.get(id) ?? 0;

  // One player's corner: w px wide, from `top`, h tall. Up to six stand in one row, at twice the size.
  function station(c: C, i: number, now: number, x: number, top: number, w: number, h: number): void {
    const p = ctx.players[i]!;
    const n = ctx.players.length;
    const s = score(p.id);
    const spuds = Math.floor(s / 100);
    const best = s > 0 && ctx.players.every((q) => score(q.id) <= s);
    const k = n <= 6 ? 2 : 1;
    const beside = n <= 3 || n > 6; // the heap: beside the peeler, or in front
    const floor = top + h - (k === 2 ? beside ? 8 : 24 : 3);
    const busy = now - (busyAt.get(p.id) ?? -1e9) < BUSY_MS;
    const cx = Math.round(x + (!beside ? w / 2 : k === 2 ? w / 2 - 22 : 13));
    drawCharacter(c, cx, floor, { character: p.character as CharacterId, colour: p.colour, view: 'front', anim: best && !busy ? 'cheer' : 'idle', t: now + i * 137, scale: k });
    // The bucket of peelings at their feet.
    rect(c, cx - 7 * k, floor - 6 * k, 14 * k, 7 * k, PAL.ink);
    rect(c, cx - 6 * k, floor - 5 * k, 12 * k, 5 * k, PAL.steel);
    rect(c, cx - 4 * k, floor - 5 * k, 2 * k, 5 * k, PAL.silver);
    rect(c, cx - 7 * k, floor - 6 * k, 14 * k, k, PAL.silver);
    if (busy) {
      // The potato in hand, going from brown to bare, the blade flying up and down and the skin flying off.
      const hx = cx + k;
      const hy = floor - 10 * k;
      const brown = Math.round((5 * k * (99 - (s % 100))) / 99);
      peeled(c, hx, hy, 2 * k);
      rect(c, hx - 2 * k, hy - k, brown, 2 * k + 1, PAL.wood);
      const stroke = Math.abs((Math.floor(now / 50) + i) % 6 - 3);
      rect(c, hx - 4 * k, hy + (stroke - 2) * k, 8 * k, k + 1, PAL.ink);
      rect(c, hx - 4 * k + 1, hy + (stroke - 2) * k, 8 * k - 2, k, PAL.snow);
      for (let j = 0; j < 6; j++) {
        const age = ((now + j * 83 + i * 57) % 500) / 500;
        const side = j % 2 ? 1 : -1;
        const fx = Math.round(hx + side * (4 + age * (8 + j)) * k);
        const fy = Math.round(hy - Math.sin(age * 2.7) * (7 + j) * k);
        const long = (j + Math.floor(age * 6)) % 2;
        rect(c, fx - 1, fy - 1, long ? 3 + k : 4, long ? 4 : 3 + k, PAL.ink);
        rect(c, fx, fy, long ? 1 + k : 2, long ? 2 : 1 + k, j % 3 ? PAL.wood : PAL.woodD);
      }
    }
    // The heap: the more done, the higher.
    const heap = n <= 3 ? { r: 3, dx: 9, dy: 6, across: 6 } : n <= 6 ? { r: 2, dx: 7, dy: 5, across: 6 } : { r: 2, dx: 5, dy: 4, across: 6 };
    const hx = Math.round(x + (!beside ? w / 2 : n <= 3 ? w / 2 + 22 : w - 18));
    const base = beside ? floor - 3 : top + h - 5;
    for (let j = 0; j < Math.min(spuds, 21); j++) { // a full pyramid: past that the figure says it
      const at = heapSpot(j, heap.across);
      peeled(c, Math.round(hx + at.dx * heap.dx), base - at.row * heap.dy, heap.r);
    }
    label(c, p, x + w / 2, top + 2, w - 2, PAL.ink);
    const size = n <= 3 ? 4 : n <= 6 ? 3 : 2;
    const left = figure(c, spuds, x + (n > 6 ? w - 13 : w / 2), top + 14, size, best ? PAL.yellow : PAL.white);
    if (best) text(c, ICON.crown, left - (size > 2 ? 13 : 8), top + (size > 2 ? 20 : 16), { scale: size > 2 ? 2 : 1, colour: PAL.gold, shadow: true });
  }

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__spudStage',
    score,
    status: () => leader(ctx.players, score) || 'Peel!',
    draw(c, now) {
      const n = ctx.players.length;
      const rows = n > 6 ? 2 : 1;
      const cols = Math.ceil(n / rows);
      const w = Math.floor(SHOW_W / Math.max(cols, 2));
      const h = TIMED_H / rows;
      kitchen(c, SHOW_W, TIMED_H, rows === 1 ? 86 : 0);
      ctx.players.forEach((_, i) => {
        const row = Math.floor(i / cols);
        const inRow = row === 0 ? cols : n - cols;
        const x = Math.round((SHOW_W - inRow * w) / 2 + (i - row * cols) * w);
        if (rows === 2) {
          rect(c, x + 1, row * h + 1, w - 2, h - 2, PAL.ink);
          rect(c, x + 2, row * h + 2, w - 4, h - 4, PAL.iceD);
          rect(c, x + 2, row * h + h - 14, w - 4, 12, PAL.woodD);
        }
        station(c, i, now, x, row * h, w, h);
      });
    },
  });
}
