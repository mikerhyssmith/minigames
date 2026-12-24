// The rules of Fair Shares, with no DOM: five foods, one secret cut each. A food is a picture on a square of
// cells, and the two sides of a cut are counted over the very cells that are drawn. Every phone and the TV
// run this on the same ordered stream (the game channel).
//
//   ['h', food, x0, y0, x1, y1]   my cut: the swipe's two ends, in cells, to one decimal. The first counts.

import { createRng, type Rng } from '../../shared/rng';
import { PAL } from '../pixel/palette';
import { OTHERS, PIZZA, type Paint, type Recipe } from './foods';

export const GRID = 80;            // the picture is GRID x GRID cells
const LONGEST = 62;                // the most cells a food covers, either way
export const FOODS = 5;            // a pizza, then four others
export const OPEN_MS = 400;
export const CUT_MS = 8000;        // the longest a food waits
export const ALL_IN_MS = 700;      // after the last cut
export const SHOW_MS = 4500;       // the reveal
export const TURN_MS = 300;        // into the reveal, the worst is turned up...
export const TURNING_MS = 2000;    // ...and the best this long after it
export const RESULT_MS = 2600;
export const MIN_SWIPE = 15;       // cells (30 art px)
export const MIN_PIECE = 0.01;     // of the food, on each side, or it was no cut

export type Cut = [number, number, number, number];

export interface Food {
  name: string;
  cells: (string | null)[];        // GRID * GRID colours, row by row, outline and all
  colourAt(x: number, y: number): string | null; // the picture at any point in cells, without the outline
}

// Ink wherever the food meets nothing.
export function outline(cells: readonly (string | null)[], w: number): (string | null)[] {
  const h = cells.length / w;
  return cells.map((col, i) => {
    const x = i % w;
    const y = (i - x) / w;
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !cells[i - 1] || !cells[i + 1] || !cells[i - w] || !cells[i + w];
    return col && edge ? PAL.ink : col;
  });
}

// Puts a painting on the grid, turned and mirrored, its middle (by area) `off` cells from the picture's in
// direction `dir`, and as big as that leaves room for.
function place(name: string, paint: Paint, turn: number, mirror: number, off: number, dir: number): Food {
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  let n = 0;
  let sx = 0;
  let sy = 0;
  const lo = [Infinity, Infinity];
  const hi = [-Infinity, -Infinity];
  const STEP = 0.02;
  for (let v = -1.9; v < 1.9; v += STEP) {
    for (let u = -1.9; u < 1.9; u += STEP) {
      if (!paint(u, v)) continue;
      const p = [u * mirror * cos - v * sin, u * mirror * sin + v * cos] as const;
      n++;
      sx += p[0];
      sy += p[1];
      for (const i of [0, 1] as const) {
        lo[i] = Math.min(lo[i]!, p[i]);
        hi[i] = Math.max(hi[i]!, p[i]);
      }
    }
  }
  const mid = [sx / n, sy / n] as const;
  const at = [GRID / 2 + Math.cos(dir) * off, GRID / 2 + Math.sin(dir) * off] as const;
  const size = Math.min(...([0, 1] as const).flatMap((i) => [(at[i] - 1) / (mid[i] - lo[i]!), (GRID - 1 - at[i]) / (hi[i]! - mid[i]), LONGEST / (hi[i]! - lo[i]!)]));
  const colourAt = (x: number, y: number): string | null => {
    const p = (x - at[0]) / size + mid[0];
    const q = (y - at[1]) / size + mid[1];
    return paint((p * cos + q * sin) * mirror, q * cos - p * sin);
  };
  const raw = Array.from({ length: GRID * GRID }, (_, i) => colourAt((i % GRID) + 0.5, Math.floor(i / GRID) + 0.5));
  return { name, cells: outline(raw, GRID), colourAt };
}

export function makeFoods(seed: number): Food[] {
  const rng: Rng = createRng(seed);
  const pizza = place(PIZZA.name, PIZZA.make(rng), 0, 1, 0, 0); // round and in the middle: a first go that goes well
  const picked: Recipe[] = rng.shuffle([...OTHERS]).slice(0, FOODS - 1);
  // Off the middle in directions 45 degrees apart, so no one line through the middle suits them all.
  const base = rng.next() * Math.PI * 2;
  const turns = rng.shuffle([0, 1, 2, 3]);
  return [pizza, ...picked.map((r, i) => {
    const turn = (rng.next() < 0.5 ? -1 : 1) * r.turn * (0.35 + 0.65 * rng.next());
    const dir = base + (turns[i]! * Math.PI) / 4 + (rng.next() < 0.5 ? Math.PI : 0) + (rng.next() - 0.5) * 0.3;
    return place(r.name, r.make(rng), turn, rng.next() < 0.5 ? -1 : 1, 7.5 + rng.next() * 2, dir);
  })];
}

// Which side of the cut a point is on.
export const side = (cut: Cut, x: number, y: number): 0 | 1 =>
  (cut[2] - cut[0]) * (y - cut[1]) - (cut[3] - cut[1]) * (x - cut[0]) >= 0 ? 0 : 1;

export function areas(food: Food, cut: Cut): [number, number] {
  const n: [number, number] = [0, 0];
  food.cells.forEach((col, i) => {
    if (col) n[side(cut, (i % GRID) + 0.5, Math.floor(i / GRID) + 0.5)]++;
  });
  return n;
}

export const tidy = (cut: Cut): Cut => cut.map((v) => Math.round(Math.min(200, Math.max(-200, v)) * 10) / 10) as Cut;

export function cuts(food: Food, cut: Cut): boolean {
  if (Math.hypot(cut[2] - cut[0], cut[3] - cut[1]) < MIN_SWIPE) return false;
  const [a, b] = areas(food, cut);
  return Math.min(a, b) >= (a + b) * MIN_PIECE;
}

// The bigger piece's share, whole per cent: what the TV says and what is scored.
export function shareOf(food: Food, cut: Cut): number {
  const [a, b] = areas(food, cut);
  return Math.round((100 * Math.max(a, b)) / (a + b));
}
export const pointsFor = (share: number): number => Math.max(0, 100 - 5 * (share - 50));
export const splitText = (share: number): string => `${share} / ${100 - share}`;

// The line at `angle`, `offset` cells to one side of the middle of the picture.
export function lineAt(angle: number, offset: number): Cut {
  const [dx, dy] = [Math.cos(angle) * 34, Math.sin(angle) * 34];
  const x = GRID / 2 - Math.sin(angle) * offset;
  const y = GRID / 2 + Math.cos(angle) * offset;
  return [x - dx, y - dy, x + dx, y + dy];
}

// The offset at which a line at `angle` halves the food.
export function halfway(food: Food, angle: number): number {
  let lo = -GRID;
  let hi = GRID;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    const [a, b] = areas(food, lineAt(angle, mid)); // side 0 shrinks as the offset grows
    if (a > b) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// As near to exactly half as a search finds, for the tests and the scripted players.
export function bestCut(food: Food): Cut {
  let best: Cut = lineAt(0.3, 0);
  let off = Infinity;
  for (let k = 0; k < 6 && off > 0.002; k++) {
    const cut = tidy(lineAt(0.3 + k * 0.53, halfway(food, 0.3 + k * 0.53)));
    const [a, b] = areas(food, cut);
    const d = Math.abs(a / (a + b) - 0.5);
    if (d < off) [best, off] = [cut, d];
  }
  return best;
}

export type Phase =
  | { kind: 'ready'; start: number; end: number }
  | { kind: 'cut'; food: number; start: number; end: number; full: number }
  | { kind: 'show'; food: number; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

interface Made { cut: Cut; at: number; share: number; off: number }

export class Board {
  readonly foods: Food[];
  readonly ids: readonly string[];
  private made: Map<string, Made>[] = Array.from({ length: FOODS }, () => new Map());

  constructor(seed: number, ids: readonly string[]) {
    this.ids = ids;
    this.foods = makeFoods(seed);
  }

  private times(): { start: number; end: number; next: number }[] {
    let start = OPEN_MS;
    return this.made.map((got) => {
      const full = start + CUT_MS;
      const end = got.size === this.ids.length ? Math.min(full, Math.max(...[...got.values()].map((m) => m.at)) + ALL_IN_MS) : full;
      const row = { start, end, next: end + SHOW_MS };
      start = row.next;
      return row;
    });
  }

  phaseAt(t: number): Phase {
    if (t < OPEN_MS) return { kind: 'ready', start: 0, end: OPEN_MS };
    const times = this.times();
    for (const [food, r] of times.entries()) {
      if (t < r.end) return { kind: 'cut', food, start: r.start, end: r.end, full: r.start + CUT_MS };
      if (t < r.next) return { kind: 'show', food, start: r.end, end: r.next };
    }
    const start = times.at(-1)!.next;
    if (t < start + RESULT_MS) return { kind: 'result', start, end: start + RESULT_MS };
    return { kind: 'over', start: start + RESULT_MS, end: Infinity };
  }

  handle(m: { from: string; at: number; data: unknown }): void {
    if (!Array.isArray(m.data) || m.data[0] !== 'h' || m.data.length !== 6 || !this.ids.includes(m.from)) return;
    const [, food, ...ends] = m.data as unknown[];
    const p = this.phaseAt(m.at);
    if (p.kind !== 'cut' || p.food !== food || !ends.every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    const got = this.made[p.food]!;
    const cut = tidy(ends as Cut);
    const f = this.foods[p.food]!;
    if (got.has(m.from) || !cuts(f, cut)) return;
    const [a, b] = areas(f, cut);
    got.set(m.from, { cut, at: m.at, share: shareOf(f, cut), off: Math.abs(a - b) / (a + b) });
  }

  cut(food: number, id: string): Cut | null {
    return this.made[food]?.get(id)?.cut ?? null;
  }
  share(food: number, id: string): number | null {
    return this.made[food]?.get(id)?.share ?? null;
  }
  points(food: number, id: string): number {
    const share = this.share(food, id);
    return share === null ? 0 : pointsFor(share);
  }
  // The score over the first `foods` foods (all of them by default).
  score(id: string, foods = FOODS): number {
    let sum = 0;
    for (let i = 0; i < foods; i++) sum += this.points(i, id);
    return sum;
  }
  private off(food: number, id: string): number {
    return this.made[food]!.get(id)?.off ?? 2; // no cut is worse than any cut
  }
  // The order they are turned up in: worst first.
  order(food: number): string[] {
    return [...this.ids].sort((a, b) => this.off(food, b) - this.off(food, a));
  }
  // How far into a food's reveal the i-th of them turns up.
  turnAt(i: number): number {
    return TURN_MS + (this.ids.length < 2 ? 0 : (TURNING_MS * i) / (this.ids.length - 1));
  }
}

export const MAX_SCORE = FOODS * 100;
export const MAX_ROUND_MS = OPEN_MS + FOODS * (CUT_MS + SHOW_MS) + RESULT_MS;
