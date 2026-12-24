// Potatoes, peel, the peeler and the pot as pixels. The big potato is painted cell by cell into a small image
// and only the cells that change are painted again.

import { PAL, circle, makeCanvas, rect, text, textWidth } from '../pixel';
import { CELL, CX, CY, GH, GW, type Potato, cellX, cellY } from './logic';

type C = CanvasRenderingContext2D;

const OX = CX - (GW / 2) * CELL;
const OY = CY - (GH / 2) * CELL;

// The potato in hand (or on its way to the pot). The canvas has a cell to spare all round for the outline.
export class Portrait {
  private canvas = makeCanvas((GW + 2) * CELL, (GH + 2) * CELL);
  private g = this.canvas.getContext('2d')!;
  private eyes = new Set<number>();
  readonly potato: Potato;
  readonly bare: Uint8Array;
  constructor(potato: Potato, bare: Uint8Array) {
    this.potato = potato;
    this.bare = bare;
    for (const e of potato.eyes) for (const d of [0, 1, GW]) this.eyes.add(e + d);
    for (let y = -1; y <= GH; y++) {
      for (let x = -1; x <= GW; x++) {
        if (this.solid(x, y)) this.paint(y * GW + x);
        else if (this.solid(x - 1, y) || this.solid(x + 1, y) || this.solid(x, y - 1) || this.solid(x, y + 1)) this.cell(x, y, PAL.ink);
      }
    }
  }

  // These cells have just been bared: they and the skin beside them look different now.
  peel(cells: readonly number[]): void {
    const near = new Set<number>();
    for (const i of cells) for (const d of [0, -1, 1, -GW, GW, GW + 1]) near.add(i + d);
    for (const i of near) if (this.potato.skin[i]) this.paint(i);
  }

  // Drawn where the mask is, or moved by (dx, dy); size shrinks it about its middle.
  draw(c: C, dx = 0, dy = 0, size = 1): void {
    const w = this.canvas.width * size;
    const h = this.canvas.height * size;
    c.drawImage(this.canvas, Math.round(CX + dx - w / 2), Math.round(CY + dy - h / 2), Math.round(w), Math.round(h));
  }

  private solid(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < GW && y < GH && this.potato.skin[y * GW + x] === 1;
  }
  private cell(x: number, y: number, colour: string): void {
    rect(this.g, (x + 1) * CELL, (y + 1) * CELL, CELL, CELL, colour);
  }
  private paint(i: number): void {
    const x = i % GW;
    const y = Math.floor(i / GW);
    const nx = (cellX(i) - CX) / this.potato.rx;
    const ny = (cellY(i) - CY) / this.potato.ry;
    const shade = nx * 0.55 + ny * 0.8;                       // lit from the top left
    const lit = (nx + 0.42) ** 2 + (ny + 0.48) ** 2;
    const grain = (x * 37 + y * 91 + ((x * y) % 13) * 7) % 41;
    let colour: string;
    if (this.bare[i]) {
      colour = shade > 0.74 ? PAL.gold : shade > 0.46 ? PAL.hairBlond : PAL.skin1;
      if (lit < 0.018) colour = PAL.white;
      else if (grain === 0) colour = PAL.hairBlond;
      if (this.eyes.has(i)) colour = PAL.woodD;
    } else {
      colour = shade > 0.62 ? PAL.leather : shade > 0.34 ? PAL.woodD : PAL.wood;
      if (grain < 3) colour = shade > 0.34 ? PAL.skin4 : PAL.woodD;
      else if (grain === 5) colour = PAL.hairBlond;
      if (this.eyes.has(i)) colour = PAL.skin4d;
      // The torn edge of the skin casts a line on the flesh.
      else if ([-1, 1, -GW, GW].some((d) => this.bare[i + d])) colour = PAL.skin3d;
    }
    this.cell(x, y, colour);
  }
}

// A strip of skin, len px long, lifting off at (x, y): it heads off at `angle` and rolls up.
export function peelStrip(c: C, x: number, y: number, angle: number, len: number, curl: number): void {
  const points: [number, number][] = [];
  let px = x;
  let py = y;
  for (let s = 0; s <= len; s += 2) {
    points.push([Math.round(px), Math.round(py)]);
    const a = angle + curl * (s / Math.max(24, len)) ** 2 * 6;
    px += Math.cos(a) * 2;
    py += Math.sin(a) * 2;
  }
  for (const [qx, qy] of points) rect(c, qx - 5, qy - 5, 10, 10, PAL.ink);
  for (const [qx, qy] of points) rect(c, qx - 4, qy - 4, 8, 8, PAL.wood);
  points.forEach(([qx, qy], i) => {
    if (i % 4 === 1) rect(c, qx - 1, qy - 1, 2, 2, PAL.woodD);
    rect(c, qx - (curl > 0 ? 2 : -1), qy + 1, 2, 2, PAL.skin1);
  });
}

// A line with some body to it.
function stick(c: C, x0: number, y0: number, x1: number, y1: number, w: number, colour: string): void {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2) || 1;
  for (let i = 0; i <= n; i++) rect(c, x0 + ((x1 - x0) * i) / n - w / 2, y0 + ((y1 - y0) * i) / n - w / 2, w, w, colour);
}

// A swivel peeler with its blade across (x, y), square to the way it is going (dx, dy), and the handle trailing
// to the right of it, so the strip just cut shows.
export function peeler(c: C, x: number, y: number, dx: number, dy: number, colour: string): void {
  let ax = -dy;
  let ay = dx;
  if (ax < 0 || (ax === 0 && ay < 0)) [ax, ay] = [-ax, -ay];
  const ends: [number, number][] = [[x - ax * 14, y - ay * 14], [x + ax * 14, y + ay * 14]];
  const neck: [number, number] = [x + 17, y + 17];
  const butt: [number, number] = [x + 31, y + 33];
  for (const [w, col] of [[5, PAL.ink], [3, PAL.silver]] as const) {
    for (const [ex, ey] of ends) stick(c, ex, ey, neck[0], neck[1], w, col);
  }
  stick(c, neck[0], neck[1], butt[0], butt[1], 11, PAL.ink);
  stick(c, neck[0], neck[1], butt[0], butt[1], 9, colour);
  stick(c, ...ends[0]!, ...ends[1]!, 8, PAL.ink);
  stick(c, ...ends[0]!, ...ends[1]!, 6, PAL.snow);
  stick(c, ...ends[0]!, ...ends[1]!, 2, PAL.steel);
}

// A peeled potato, about 2r + 3 px wide.
export function peeled(c: C, x: number, y: number, r: number): void {
  const rx = r + Math.ceil(r / 3);
  for (let dy = -r - 1; dy <= r + 1; dy++) {
    const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (r + 1.3)) ** 2)));
    rect(c, x - w - 1, y + dy, w * 2 + 3, 1, PAL.ink);
  }
  for (let dy = -r; dy <= r; dy++) {
    const w = Math.round((rx - 1) * Math.sqrt(Math.max(0, 1 - (dy / (r + 0.6)) ** 2)));
    rect(c, x - w, y + dy, w * 2 + 1, 1, dy > r / 2 ? PAL.hairBlond : PAL.skin1);
  }
  if (r >= 3) rect(c, x - Math.round(r / 2), y - Math.round(r / 2), 2, 1, PAL.white);
  rect(c, x + 1, y, 1, 1, PAL.woodD);
}

// Where the nth potato sits in a heap `across` wide at the bottom, from the heap's bottom middle (in potatoes).
export function heapSpot(n: number, across: number): { dx: number; row: number } {
  let row = 0;
  let width = across;
  while (n >= width) {
    n -= width;
    row++;
    width = Math.max(1, width - 1);
  }
  return { dx: n - (width - 1) / 2, row };
}

// A big number, ringed in ink: at this size a drop shadow only muddles the figures. x: its middle.
export function figure(c: C, n: number, x: number, y: number, scale: number, colour: string): number {
  const s = String(n);
  const left = Math.round(x - textWidth(s, scale) / 2);
  const r = Math.ceil(scale / 2);
  for (const [dx, dy] of [[-r, 0], [r, 0], [0, -r], [0, r], [r, r]] as const) text(c, s, left + dx, y + dy, { scale, colour: PAL.ink });
  text(c, s, left, y, { scale, colour });
  return left;
}

// The big pot, its rim's middle at (x, y), with what has gone into it heaped above the rim.
export function pot(c: C, x: number, y: number, count: number): void {
  rect(c, x - 33, y - 3, 66, 6, PAL.ink);
  rect(c, x - 31, y - 2, 62, 4, PAL.charcoal);
  for (let i = 0; i < Math.min(count, 26); i++) {
    const at = heapSpot(i, 6);
    peeled(c, Math.round(x + at.dx * 10), y - 1 - at.row * 6, 4);
  }
  // Handles, then the belly in front of the potatoes.
  for (const side of [-1, 1]) {
    rect(c, x + side * 34 - 6, y + 9, 12, 8, PAL.ink);
    rect(c, x + side * 34 - 4, y + 11, 8, 4, PAL.silver);
  }
  rect(c, x - 33, y + 1, 66, 36, PAL.ink);
  rect(c, x - 30, y + 36, 60, 3, PAL.ink);
  rect(c, x - 32, y + 2, 64, 34, PAL.steel);
  rect(c, x - 30, y + 36, 60, 1, PAL.steel);
  rect(c, x - 26, y + 6, 8, 28, PAL.silver);
  rect(c, x - 15, y + 6, 3, 28, PAL.silver);
  rect(c, x + 24, y + 6, 6, 29, PAL.charcoal);
  rect(c, x - 34, y, 68, 5, PAL.ink);
  rect(c, x - 33, y + 1, 66, 3, PAL.silver);
}

// Little flecks of skin, thrown off where the blade is.
export function fleck(c: C, x: number, y: number, big: boolean): void {
  if (big) circle(c, x, y, 2, PAL.woodD);
  rect(c, x - 1, y - 1, 2, 2, PAL.wood);
}
