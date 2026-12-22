// Ink to pixels, with no DOM: the faint body people draw over, the marker, and the fill. Every phone and
// the stage work a drawing out from the same strokes, so it must come out the same everywhere: whole
// pixels only, no canvas and no smoothing.

import { type Ink, PAPER_H, PAPER_W } from './drawing';

const SIZE = PAPER_W * PAPER_H;

// ---- the faint body

const ellipse = (x: number, y: number, cx: number, cy: number, rx: number, ry: number): boolean =>
  ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;

// A thick line with round ends.
function limb(x: number, y: number, x1: number, y1: number, x2: number, y2: number, r: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2 <= r * r;
}

// Half widths that must agree across a fold: the neck and the waist.
const NECK = 15;
const WAIST = 30;

// One side of the body: x is mirrored about the middle, so `u` is the distance from it.
const SHAPES: readonly ((u: number, x: number, y: number) => boolean)[] = [
  (u, x, y) => ellipse(x, y, 87.5, 84, 40, 46) || (y > 110 && u <= NECK),
  (u, _x, y) =>
    (y < 24 && u <= NECK) ||
    (y >= 14 && u <= 40 - (10 * (y - 14)) / (PAPER_H - 14) && (y >= 24 || ellipse(u, y, 0, 24, 40, 10))) ||
    limb(u, y, 36, 30, 66, 92, 10) || ellipse(u, y, 69, 101, 12, 12),
  (u, _x, y) => (y < 44 && u <= WAIST) || limb(u, y, 17, 40, 28, 134, 13) || (y < 150 && ellipse(u, y, 36, 149, 23, 13)),
  (_u, _x, y) => y >= 60,
];

const guides: Uint8Array[] = [];

// The outline of a section's body, 1 where the line is. Two pixels thick, just inside the shape.
// NO_GUIDE is a sheet with nothing on it.
export const NO_GUIDE = -1;
export function guideOf(section: number): Uint8Array {
  let line = guides[section];
  if (line) return line;
  const shape = SHAPES[section] ?? (() => false);
  const inside = (x: number, y: number): boolean => shape(Math.abs(x - 87.5), x, Math.max(0, Math.min(PAPER_H - 1, y)));
  line = new Uint8Array(SIZE);
  for (let y = 0; y < PAPER_H; y++) {
    for (let x = 0; x < PAPER_W; x++) {
      if (!inside(x, y)) continue;
      const edge = !inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)
        || !inside(x - 2, y) || !inside(x + 2, y) || !inside(x, y - 2) || !inside(x, y + 2);
      if (edge) line[y * PAPER_W + x] = 1;
    }
  }
  return (guides[section] = line);
}

// ---- the marker and the fill

// An 8 px round nib: how far each row reaches either side of the middle.
const NIB = [2, 3, 4, 4, 4, 4, 3, 2];

export class Raster {
  readonly px = new Uint8Array(SIZE); // 0 is bare paper, otherwise the pen's number + 1
  private strokes = 0; // strokes begun
  private points = 0;  // numbers used of the last of them
  private undos = 0;

  constructor(private section: number) {}

  // Draws what has arrived since the last time. True if anything changed.
  sync(ink: Ink): boolean {
    let changed = false;
    if (ink.undos !== this.undos) {
      this.px.fill(0);
      this.undos = ink.undos;
      this.strokes = this.points = 0;
      changed = true;
    }
    for (let i = Math.max(0, this.strokes - 1); i < ink.strokes.length; i++) {
      const { colour, points, fill } = ink.strokes[i]!;
      if (i >= this.strokes) {
        this.strokes = i + 1;
        this.points = 0;
      }
      if (this.points + 1 >= points.length) continue;
      changed = true;
      if (fill) {
        if (this.points === 0) this.fill(points[0]!, points[1]!, colour + 1);
        this.points = points.length;
        continue;
      }
      for (; this.points + 1 < points.length; this.points += 2) {
        const x = points[this.points]!;
        const y = points[this.points + 1]!;
        const fromX = points[this.points - 2] ?? x;
        const fromY = points[this.points - 1] ?? y;
        const steps = Math.max(1, Math.abs(x - fromX), Math.abs(y - fromY));
        for (let k = 1; k <= steps; k++) this.dab(Math.round(fromX + ((x - fromX) * k) / steps), Math.round(fromY + ((y - fromY) * k) / steps), colour + 1);
      }
    }
    return changed;
  }

  private dab(x: number, y: number, v: number): void {
    NIB.forEach((r, i) => {
      const row = y - 4 + i;
      if (row < 0 || row >= PAPER_H) return;
      this.px.fill(v, row * PAPER_W + Math.max(0, x - r), row * PAPER_W + Math.min(PAPER_W, x + r));
    });
  }

  // Colours in the shape round a point. A shape is closed by ink. If it is not (the colour would run off
  // the left or right of the paper) the faint body holds it in too, so one tap on a bare torso gives a
  // whole coloured torso, and one beside it the background.
  private fill(x: number, y: number, v: number): void {
    const seed = y * PAPER_W + x;
    if (this.px[seed] === v) return;
    let area = this.flood(seed, null);
    const guide = guideOf(this.section);
    let across: number[] = [];
    if (area.leaked && this.px[seed] === 0) {
      area = this.flood(this.offGuide(x, y, guide), guide);
      // The torso cuts its background in two: one tap does both sides.
      const other = y * PAPER_W + PAPER_W - 1 - x;
      if (this.section === 1 && area.leaked && this.px[other] === 0) across = this.flood(this.offGuide(PAPER_W - 1 - x, y, guide), guide).found;
    }
    for (const i of area.found) this.px[i] = v;
    for (const i of across) this.px[i] = v;
  }

  // A finger that lands on the faint line itself means one side of it.
  private offGuide(x: number, y: number, guide: Uint8Array): number {
    for (let r = 0; r <= 4; r++) {
      for (const [dx, dy] of [[0, -r], [0, r], [-r, 0], [r, 0]] as const) {
        const i = (y + dy) * PAPER_W + x + dx;
        if (x + dx < 0 || x + dx >= PAPER_W || y + dy < 0 || y + dy >= PAPER_H) continue;
        if (guide[i] === 0 && this.px[i] === 0) return i;
      }
    }
    return y * PAPER_W + x;
  }

  private flood(seed: number, guide: Uint8Array | null): { found: number[]; leaked: boolean } {
    const { px } = this;
    const from = px[seed];
    const seen = new Uint8Array(SIZE);
    const found = [seed];
    seen[seed] = 1;
    let leaked = false;
    for (let n = 0; n < found.length; n++) {
      const i = found[n]!;
      const x = i % PAPER_W;
      if (x === 0 || x === PAPER_W - 1) leaked = true;
      if (guide?.[i] === 1 && i !== seed) continue; // the line itself is coloured, and goes no further
      const near = [x > 0 ? i - 1 : -1, x < PAPER_W - 1 ? i + 1 : -1, i - PAPER_W, i + PAPER_W];
      for (const j of near) {
        if (j < 0 || j >= SIZE || seen[j] === 1 || px[j] !== from) continue;
        seen[j] = 1;
        found.push(j);
      }
    }
    return { found, leaked };
  }
}
