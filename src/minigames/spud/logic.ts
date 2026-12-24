// The rules of Spud Bash, with no DOM. Swiping strips the skin off a potato, a strip as wide as the peeler along
// the finger's real path; when it is nearly bare the next one drops in, and the rest of the same stroke peels
// that one. Potato n is the same for everyone. Lengths are art px on the phone's 180 x 320 screen.
//
//   ['s', potatoes, percent]   done so far, and how far through the one in hand (0 to 99)

import { createRng } from '../../shared/rng';

export const DURATION_MS = 30000;
export const CELL = 2;            // art px: the potato is a mask of these, shared with the drawing
export const GW = 70;             // cells, room for the biggest potato
export const GH = 86;
export const CX = 90;             // the middle of the potato
export const CY = 152;
export const BLADE = 15;          // half the width of a strip
export const TIP = 5;             // a tap only nicks: the blade's own spot
export const STEP = 6;            // a finger must travel this far to cut, so trembling in place peels nothing more
export const DONE = 0.88;         // bare enough: nobody hunts for the last speck
const PIECE = 8;                  // a long jump between pointer events is cut a bit at a time
const LAP = 3;                    // pieces overlap, so a curve leaves no wedges

export interface Potato {
  index: number;
  rx: number;
  ry: number;
  skin: Uint8Array;               // 1: this cell is potato
  cells: number;
  eyes: number[];                 // cell indices
}

export const cellX = (i: number): number => CX + ((i % GW) - GW / 2 + 0.5) * CELL;
export const cellY = (i: number): number => CY + (Math.floor(i / GW) - GH / 2 + 0.5) * CELL;

export function makePotato(seed: number, index: number): Potato {
  const rng = createRng((seed + index * 7919) >>> 0);
  const rx = 52 + rng.next() * 8;
  const ry = 63 + rng.next() * 9;
  const tilt = (rng.next() - 0.5) * 0.5;
  // Three slow bumps round the edge.
  const bumps = [2, 3, 5].map((k) => ({ k, amp: 0.012 + rng.next() * (k === 5 ? 0.012 : 0.024), phase: rng.next() * Math.PI * 2 }));
  const skin = new Uint8Array(GW * GH);
  const all: number[] = [];
  for (let i = 0; i < skin.length; i++) {
    const x = cellX(i) - CX;
    const y = cellY(i) - CY;
    const u = (x * Math.cos(tilt) + y * Math.sin(tilt)) / rx;
    const v = (y * Math.cos(tilt) - x * Math.sin(tilt)) / ry;
    const a = Math.atan2(v, u);
    if (Math.hypot(u, v) > bumps.reduce((r, b) => r + b.amp * Math.sin(b.k * a + b.phase), 1)) continue;
    skin[i] = 1;
    all.push(i);
  }
  const eyes = Array.from({ length: 7 }, () => rng.pick(all));
  return { index, rx, ry, skin, cells: all.length, eyes };
}

export interface Watcher {
  cut?(cells: readonly number[], dx: number, dy: number): void; // these have just been bared (dx, dy: the way of the blade)
  done?(potato: Potato, bare: Uint8Array): void;                // that one is finished; the next is already in
}

export class Spud {
  done = 0;
  potato: Potato;
  bare: Uint8Array;
  peeled = 0;
  readonly seed: number;
  watch: Watcher = {};
  constructor(seed: number) {
    this.seed = seed;
    this.potato = makePotato(seed, 0);
    this.bare = new Uint8Array(GW * GH);
  }

  // How far through the one in hand, as a share of what it takes.
  percent(): number {
    return Math.min(99, Math.floor((this.peeled / (this.potato.cells * DONE)) * 100));
  }
  score(): number {
    return this.done * 100 + this.percent();
  }
  // After a reload: that many are done.
  skip(done: number): void {
    if (done <= this.done) return;
    this.done = done;
    this.next();
  }

  // A touch: only what is under the blade.
  spot(x: number, y: number): void {
    this.bareWhere(x, y, x, y, TIP, (cx, cy) => Math.hypot(cx - x, cy - y) <= TIP, 0, 1);
  }

  // The blade dragged from one point to another, across it.
  cut(x0: number, y0: number, x1: number, y1: number): void {
    const length = Math.hypot(x1 - x0, y1 - y0);
    if (!length) return;
    const ux = (x1 - x0) / length;
    const uy = (y1 - y0) / length;
    for (let from = 0; from < length; from += PIECE) {
      const len = Math.min(PIECE, length - from);
      const ax = x0 + ux * from;
      const ay = y0 + uy * from;
      this.bareWhere(ax, ay, ax + ux * len, ay + uy * len, BLADE + LAP, (cx, cy) => {
        const along = (cx - ax) * ux + (cy - ay) * uy;
        return along >= -LAP && along <= len + LAP && Math.abs((cy - ay) * ux - (cx - ax) * uy) <= BLADE;
      }, ux, uy);
    }
  }

  private bareWhere(x0: number, y0: number, x1: number, y1: number, reach: number, hit: (x: number, y: number) => boolean, dx: number, dy: number): void {
    const col = (x: number): number => Math.floor((x - CX) / CELL + GW / 2);
    const row = (y: number): number => Math.floor((y - CY) / CELL + GH / 2);
    const cells: number[] = [];
    for (let r = Math.max(0, row(Math.min(y0, y1) - reach)); r <= Math.min(GH - 1, row(Math.max(y0, y1) + reach)); r++) {
      for (let c = Math.max(0, col(Math.min(x0, x1) - reach)); c <= Math.min(GW - 1, col(Math.max(x0, x1) + reach)); c++) {
        const i = r * GW + c;
        if (!this.potato.skin[i] || this.bare[i] || !hit(cellX(i), cellY(i))) continue;
        this.bare[i] = 1;
        cells.push(i);
      }
    }
    if (!cells.length) return;
    this.peeled += cells.length;
    this.watch.cut?.(cells, dx, dy);
    if (this.peeled < this.potato.cells * DONE) return;
    const { potato, bare } = this;
    this.done++;
    this.next();
    this.watch.done?.(potato, bare);
  }

  private next(): void {
    this.potato = makePotato(this.seed, this.done);
    this.bare = new Uint8Array(GW * GH);
    this.peeled = 0;
  }
}

// The one finger that peels: the newest to come down.
export class Peeler {
  private id: number | null = null;
  x = 0;
  y = 0;
  readonly spud: Spud;
  constructor(spud: Spud) {
    this.spud = spud;
  }
  get held(): boolean {
    return this.id !== null;
  }
  down(id: number, x: number, y: number): void {
    this.id = id;
    this.x = x;
    this.y = y;
    this.spud.spot(x, y);
  }
  move(id: number, x: number, y: number): void {
    if (id !== this.id || Math.hypot(x - this.x, y - this.y) < STEP) return;
    this.spud.cut(this.x, this.y, x, y);
    this.x = x;
    this.y = y;
  }
  up(id: number): void {
    if (id === this.id) this.id = null;
  }
}

export const MAX_SCORE = 10000;
