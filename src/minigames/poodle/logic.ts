// The rules of Poodle Parlour, with no DOM. A poodle is a grid of fur: some of it should stay, the rest is
// overgrown. The clippers take off everything under them. The score is how much of the overgrowth is gone,
// the grey next to the haircut above all, less the bald patches. Every phone and the TV run the same cuts over the same grid, so they agree.
//
//   ['c', offset, text]   the next part of my cuts, from character `offset` on (see point and LIFT)

import { createRng } from '../../shared/rng';

export const GW = 72;              // the grid, in cells
export const GH = 88;
export const BLADE = 5;            // the clippers' radius, in cells
export const TRIM_MS = 26000;
export const SETTLE_MS = 1500;     // the last cuts arrive
export const FINALE_MS = 3200;     // best in show
// Going in close is the game: the grey next to the haircut is worth the most, and brushing the edge of the
// white costs nothing. Only a real bite out of it does.
export const FUZZ = 1;             // overgrowth this close to the haircut may stay: nobody clips that finely
export const NICK = 2;             // the outer cells of the haircut: cut into them and it is a slightly smaller poodle
export const CLOSE = 8;            // overgrowth within this many cells of the haircut...
export const CLOSE_WORTH = 4;      // ...counts this many times
export const BALD = 2;             // a bald patch costs this much more than the same share of overgrowth

export const STYLES = ['classic', 'heart', 'mohawk', 'tree', 'bunny', 'star'] as const;
export type Style = (typeof STYLES)[number];

type Shape = (x: number, y: number) => boolean;
const disc = (cx: number, cy: number, r: number): Shape => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
const oval = (cx: number, cy: number, rx: number, ry: number): Shape => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const box = (x0: number, y0: number, x1: number, y1: number): Shape => (x, y) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
function poly(...p: [number, number][]): Shape {
  return (x, y) => {
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, ay] = p[i]!;
      const [bx, by] = p[j]!;
      if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    }
    return inside;
  };
}
const STAR = Array.from({ length: 10 }, (_, i): [number, number] => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5;
  const r = i % 2 === 0 ? 35 : 17;
  return [36 + r * Math.cos(a), 42 + r * Math.sin(a)];
});

// The haircuts: what stays, and where the face is (its middle). The body stands on the grid's bottom rows.
export const CUTS: Record<Style, { name: string; face: number; parts: Shape[] }> = {
  classic: { name: 'THE CLASSIC', face: 28, parts: [disc(36, 13, 10), disc(36, 28, 11), disc(20, 30, 7), disc(52, 30, 7), disc(36, 51, 14), box(26, 60, 31, 76), box(41, 60, 46, 76), disc(28, 78, 7), disc(44, 78, 7)] },
  heart: { name: 'THE HEART', face: 24, parts: [disc(25, 20, 13), disc(47, 20, 13), poly([13, 25], [59, 25], [36, 52]), box(31, 44, 41, 66), oval(36, 72, 17, 12)] },
  mohawk: { name: 'THE MOHAWK', face: 35, parts: [poly([29, 30], [36, 2], [43, 30]), poly([24, 32], [17, 8], [35, 27]), poly([37, 27], [55, 8], [48, 32]), disc(36, 35, 11), oval(36, 64, 14, 20), disc(24, 81, 5), disc(48, 81, 5)] },
  tree: { name: 'THE TREE', face: 34, parts: [poly([36, 2], [54, 27], [18, 27]), poly([36, 14], [61, 51], [11, 51]), poly([36, 34], [68, 75], [4, 75]), box(30, 74, 42, 86)] },
  bunny: { name: 'THE BUNNY', face: 36, parts: [oval(26, 16, 6, 15), oval(46, 16, 6, 15), disc(36, 36, 13), oval(36, 66, 16, 19), disc(56, 72, 6)] },
  star: { name: 'THE STAR', face: 40, parts: [poly(...STAR)] },
};

// extra: what clipping a cell of the overgrowth is worth. edge: 1 where the haircut may be nicked.
export interface Coat { style: Style; keep: Uint8Array; edge: Uint8Array; fluff: Uint8Array; extra: Uint8Array; keepN: number; extraN: number }

export function styleOf(seed: number): Style {
  return STYLES[(seed >>> 0) % STYLES.length]!;
}

// The poodle before anyone touches it: the haircut, buried in a lumpy ball of fluff.
export function makeCoat(seed: number): Coat {
  const style = styleOf(seed);
  const rng = createRng(seed ^ 0x51f15e);
  const { parts } = CUTS[style];
  const lumps = Array.from({ length: 16 }, (_, i) => {
    const a = (i * Math.PI) / 8;
    return disc(36 + 24 * Math.cos(a), 45 + 32 * Math.sin(a), 9 + rng.next() * 3);
  });
  const ball = oval(36, 45, 29, 38);
  const keep = new Uint8Array(GW * GH);
  const fluff = new Uint8Array(GW * GH);
  let keepN = 0;
  let extraN = 0;
  for (let y = 0; y < GH; y++) {
    for (let x = 0; x < GW; x++) {
      const i = y * GW + x;
      keep[i] = parts.some((f) => f(x, y)) ? 1 : 0;
      fluff[i] = keep[i] || ball(x, y) || lumps.some((f) => f(x, y)) ? 1 : 0;
      if (keep[i]) keepN++;
    }
  }
  // Whether a cell with this in it (`what`) lies within r of cell i.
  const near = (i: number, r: number, what: 0 | 1): boolean => {
    const x = i % GW;
    const y = (i - x) / GW;
    for (let yy = Math.max(0, y - r); yy <= Math.min(GH - 1, y + r); yy++) {
      for (let xx = Math.max(0, x - r); xx <= Math.min(GW - 1, x + r); xx++) if (keep[yy * GW + xx] === what) return true;
    }
    return false;
  };
  const extra = new Uint8Array(GW * GH);
  const edge = new Uint8Array(GW * GH);
  for (let i = 0; i < extra.length; i++) {
    if (keep[i]) {
      if (near(i, NICK, 0)) {
        edge[i] = 1;
        keepN--;
      }
    } else if (fluff[i] && !near(i, FUZZ, 1)) {
      extra[i] = near(i, CLOSE, 1) ? CLOSE_WORTH : 1;
      extraN += extra[i]!;
    }
  }
  return { style, keep, edge, fluff, extra, keepN, extraN };
}

// Cuts as text: two characters a point, and LIFT where the clippers leave the fur.
const BASE = 35;
export const LIFT = '!!';
const within = (v: number, n: number): number => Math.max(0, Math.min(n - 1, Math.round(v)));
export function point(x: number, y: number): string {
  return String.fromCharCode(BASE + within(x, GW), BASE + within(y, GH));
}

export class Groom {
  readonly fur: Uint8Array;
  text = '';
  gone = 0;                        // overgrowth cut off, by what it is worth
  bald = 0;                        // cells cut out of the haircut, its edge aside
  private at: [number, number] | null = null;
  private read = 0;

  readonly coat: Coat;

  constructor(coat: Coat) {
    this.coat = coat;
    this.fur = Uint8Array.from(coat.fluff);
  }

  // Text from `offset` on; what is already here is skipped, and a part that starts after a gap is refused.
  add(offset: number, text: string): boolean {
    if (offset > this.text.length || offset + text.length <= this.text.length) return false;
    this.text += text.slice(this.text.length - offset);
    while (this.read + 2 <= this.text.length) {
      const x = this.text.charCodeAt(this.read) - BASE;
      const y = this.text.charCodeAt(this.read + 1) - BASE;
      this.read += 2;
      if (x < 0 || y < 0 || x >= GW || y >= GH) {
        this.at = null;
        continue;
      }
      const [px, py] = this.at ?? [x, y];
      const n = Math.max(1, Math.abs(x - px), Math.abs(y - py));
      for (let i = 1; i <= n; i++) this.snip(Math.round(px + ((x - px) * i) / n), Math.round(py + ((y - py) * i) / n));
      this.at = [x, y];
    }
    return true;
  }

  private snip(cx: number, cy: number): void {
    for (let dy = -BLADE; dy <= BLADE; dy++) {
      for (let dx = -BLADE; dx <= BLADE; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (dx * dx + dy * dy > BLADE * BLADE + BLADE || x < 0 || y < 0 || x >= GW || y >= GH) continue;
        const i = y * GW + x;
        if (!this.fur[i]) continue;
        this.fur[i] = 0;
        if (!this.coat.keep[i]) this.gone += this.coat.extra[i]!;
        else if (!this.coat.edge[i]) this.bald++;
      }
    }
  }

  // 0 to 1000. The last few hairs in the corners are forgiven.
  get score(): number {
    const clear = Math.min(1, this.gone / (this.coat.extraN * 0.97));
    return Math.round(1000 * Math.max(0, clear - BALD * (this.bald / this.coat.keepN)));
  }
}

// ---- the round: everyone clips, then the poodles are paraded on the TV, worst first.

export const eachMs = (players: number): number => (players > 8 ? 850 : 1200);
export type Phase =
  | { kind: 'trim'; start: number; end: number }
  | { kind: 'settle'; start: number; end: number }
  | { kind: 'parade'; start: number; end: number; n: number }  // the nth poodle is on
  | { kind: 'finale'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

export const overAt = (players: number): number => TRIM_MS + SETTLE_MS + players * eachMs(players) + FINALE_MS;
export const MAX_ROUND_MS = Math.max(...Array.from({ length: 12 }, (_, i) => overAt(i + 1)));

export function phaseAt(t: number, players: number): Phase {
  if (t < TRIM_MS) return { kind: 'trim', start: 0, end: TRIM_MS };
  const show = TRIM_MS + SETTLE_MS;
  if (t < show) return { kind: 'settle', start: TRIM_MS, end: show };
  const each = eachMs(players);
  const n = Math.floor((t - show) / each);
  if (n < players) return { kind: 'parade', start: show + n * each, end: show + (n + 1) * each, n };
  const end = overAt(players);
  return t < end ? { kind: 'finale', start: end - FINALE_MS, end } : { kind: 'over', start: end, end: Infinity };
}

export class Parlour {
  readonly coat: Coat;
  readonly dogs: Map<string, Groom>;
  readonly ids: readonly string[];
  constructor(seed: number, ids: readonly string[]) {
    this.ids = ids;
    this.coat = makeCoat(seed);
    this.dogs = new Map(ids.map((id) => [id, new Groom(this.coat)]));
  }
  handle(m: { from: string; at: number; data: unknown }): void {
    if (!Array.isArray(m.data) || m.data[0] !== 'c' || m.at > TRIM_MS + SETTLE_MS) return;
    const [, offset, text] = m.data as unknown[];
    if (typeof offset === 'number' && offset >= 0 && typeof text === 'string') this.dogs.get(m.from)?.add(offset, text);
  }
  score(id: string): number {
    return this.dogs.get(id)?.score ?? 0;
  }
  // Worst first; equal scores in the room's order.
  running(): string[] {
    return [...this.ids].sort((a, b) => this.score(a) - this.score(b) || this.ids.indexOf(a) - this.ids.indexOf(b));
  }
}
