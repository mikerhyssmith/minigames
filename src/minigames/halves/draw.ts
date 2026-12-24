// The food, whole or in two, and what goes round it; shared by the phone and the TV.

import { PAL, circle, line, makeCanvas, rect } from '../pixel';
import { type Cut, type Food, GRID, outline, side } from './logic';

type C = CanvasRenderingContext2D;
export interface Box { x: number; y: number; w: number; h: number } // cells

export const WHOLE: Box = { x: 0, y: 0, w: GRID, h: GRID };

export function bounds(food: Food): Box {
  const at = food.cells.flatMap((col, i) => (col ? [[i % GRID, Math.floor(i / GRID)] as const] : []));
  const xs = at.map((p) => p[0]);
  const ys = at.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  return { x, y, w: Math.max(...xs) + 1 - x, h: Math.max(...ys) + 1 - y };
}

const made = new WeakMap<Food, Map<string, HTMLCanvasElement>>();

// The picture of `box`, `res` pixels to a cell, or one side of it after a cut. At one pixel a cell these
// are the very cells that are counted.
function sprite(food: Food, box: Box, res: number, cut?: Cut, half?: 0 | 1): HTMLCanvasElement {
  let kept = made.get(food);
  if (!kept) made.set(food, (kept = new Map()));
  const key = `${box.x},${box.y},${box.w},${box.h},${res},${cut?.join()},${half}`;
  let canvas = kept.get(key);
  if (canvas) return canvas;
  const w = Math.max(1, Math.ceil(box.w * res));
  const h = Math.max(1, Math.ceil(box.h * res));
  let cells: (string | null)[] = Array.from({ length: w * h }, (_, i) => {
    const x = box.x + ((i % w) + 0.5) / res;
    const y = box.y + (Math.floor(i / w) + 0.5) / res;
    if (cut && side(cut, x, y) !== half) return null;
    return res === 1 ? food.cells[Math.floor(y) * GRID + Math.floor(x)]! : food.colourAt(x, y);
  });
  if (res !== 1 || cut) cells = outline(cells, w); // the cut edge gets its line too
  canvas = makeCanvas(w, h);
  const c = canvas.getContext('2d')!;
  cells.forEach((col, i) => {
    if (col) rect(c, i % w, Math.floor(i / w), 1, 1, col);
  });
  kept.set(key, canvas);
  return canvas;
}

// The food with the top left of `box` at (x, y), `scale` art px to a cell; with a cut, each side `gap` px away
// from the line.
export function food(c: C, f: Food, x: number, y: number, scale: number, o: { box?: Box; cut?: Cut; gap?: number } = {}): void {
  const box = o.box ?? WHOLE;
  const zoom = Number.isInteger(scale) ? scale : 1;
  const res = scale / zoom;
  const draw = (img: HTMLCanvasElement, dx: number, dy: number): void => c.drawImage(img, Math.round(x + dx), Math.round(y + dy), img.width * zoom, img.height * zoom);
  if (!o.cut) return draw(sprite(f, box, res), 0, 0);
  const [x0, y0, x1, y1] = o.cut;
  const len = Math.hypot(x1 - x0, y1 - y0);
  const [nx, ny] = [-(y1 - y0) / len, (x1 - x0) / len];
  for (const half of [0, 1] as const) {
    const g = (o.gap ?? 0) * (half ? -1 : 1);
    draw(sprite(f, box, res, o.cut, half), nx * g, ny * g);
  }
}

export function plate(c: C, cx: number, cy: number, r: number): void {
  circle(c, cx, cy + 3, r, PAL.woodD);
  circle(c, cx, cy, r, PAL.ink);
  circle(c, cx, cy, r - 1, PAL.snow);
  circle(c, cx, cy, r - 6, PAL.silver, false);
}

// The line a cut will take: the swipe (art px) carried on both ways, as far as the circle round (cx, cy).
export function aim(c: C, x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 3) return;
  const [dx, dy] = [(x1 - x0) / len, (y1 - y0) / len];
  const mid = (cx - x0) * dx + (cy - y0) * dy;
  const off = (cx - x0) * dy - (cy - y0) * dx;
  const reach = Math.sqrt(Math.max(0, r * r - off * off));
  for (let s = mid - reach; s < mid + reach; s += 9) {
    line(c, x0 + dx * s, y0 + dy * s + 1, x0 + dx * (s + 5), y0 + dy * (s + 5) + 1, PAL.ink);
    line(c, x0 + dx * s, y0 + dy * s, x0 + dx * (s + 5), y0 + dy * (s + 5), PAL.white);
  }
}

// A chef's knife, tip first, its point at (x, y), going the way (dx, dy) (a unit vector).
export function knife(c: C, x: number, y: number, dx: number, dy: number): void {
  const at = (back: number, out: number): [number, number] => [x - dx * back - dy * out, y - dy * back + dx * out];
  const bar = (from: number, to: number, lo: number, hi: number, colour: string): void => {
    for (let b = from; b <= to; b++) {
      for (let o = lo; o <= hi; o++) {
        const [px, py] = at(b, o);
        rect(c, px - 1, py - 1, 2, 2, colour);
      }
    }
  };
  for (let b = 0; b <= 30; b++) {
    const wide = Math.min(5, b * 0.45);
    bar(b, b, -wide - 1, -wide, PAL.ink);
    bar(b, b, -wide + 1, 1, PAL.silver);
    bar(b, b, 2, 2, PAL.ink);
    bar(b, b, -wide + 1, -wide + 1, PAL.white);
  }
  bar(31, 48, -4, 3, PAL.ink);
  bar(32, 46, -2, 1, PAL.woodD);
}

// A silver lid over a plate not yet turned up; (cx, y): the middle of its foot.
export function cloche(c: C, cx: number, y: number, r: number): void {
  for (let j = 0; j <= r; j++) {
    const half = Math.round(Math.sqrt(r * r - j * j));
    rect(c, cx - half - 1, y - j - 1, half * 2 + 2, 1, PAL.ink);
    rect(c, cx - half, y - j, half * 2, 1, PAL.silver);
    rect(c, cx - Math.round(half * 0.7), y - j, Math.max(1, Math.round(half * 0.25)), 1, PAL.snow);
  }
  rect(c, cx - 3, y - r - 5, 6, 5, PAL.ink);
  rect(c, cx - 2, y - r - 4, 4, 3, PAL.silver);
  rect(c, cx - r - 3, y, r * 2 + 6, 3, PAL.ink);
  rect(c, cx - r - 2, y + 1, r * 2 + 4, 1, PAL.snow);
}

export function crown(c: C, cx: number, y: number): void {
  const rows = ['X....X....X', 'XX..XXX..XX', 'XXXXXXXXXXX', 'XXXXXXXXXXX', 'XXXXXXXXXXX'];
  for (const [grow, colour] of [[1, PAL.ink], [0, PAL.yellow]] as const) {
    rows.forEach((row, j) => [...row].forEach((ch, i) => {
      if (ch === 'X') rect(c, cx - 5 + i - grow, y + j - grow, 1 + grow * 2, 1 + grow * 2, colour);
    }));
  }
  rect(c, cx - 4, y + 3, 9, 1, PAL.bad);
}
