// Ink to pixels: one section's drawing on its own small canvas, kept up to date as points arrive, and
// a whole picture put together from its sections.

import { PAL, makeCanvas } from '../pixel';
import { type Ink, PAPER_H, PAPER_W, type Picture, type Show } from './logic';

// The pens, in the order of their numbers on the wire.
export const PENS = [PAL.ink, PAL.bad, PAL.orange, PAL.yellow, PAL.grassD, PAL.blue, PAL.pink, PAL.leather] as const;
export const PAPER = PAL.snow;
export const FOLD = PAL.silver;

type C = CanvasRenderingContext2D;

// A 4 px round nib.
function dab(c: C, x: number, y: number): void {
  c.fillRect(x - 2, y - 1, 4, 2);
  c.fillRect(x - 1, y - 2, 2, 4);
}

export class InkLayer {
  readonly canvas = makeCanvas(PAPER_W, PAPER_H);
  private c = this.canvas.getContext('2d')!;
  private strokes = 0; // strokes begun on the canvas
  private points = 0;  // numbers drawn of the last of them
  private undos = 0;

  sync(ink: Ink): HTMLCanvasElement {
    if (ink.undos !== this.undos) {
      this.c.clearRect(0, 0, PAPER_W, PAPER_H);
      this.undos = ink.undos;
      this.strokes = this.points = 0;
    }
    for (let i = Math.max(0, this.strokes - 1); i < ink.strokes.length; i++) {
      const { colour, points } = ink.strokes[i]!;
      if (i >= this.strokes) {
        this.strokes = i + 1;
        this.points = 0;
      }
      this.c.fillStyle = PENS[colour]!;
      for (; this.points + 1 < points.length; this.points += 2) {
        const x = points[this.points]!;
        const y = points[this.points + 1]!;
        const fromX = points[this.points - 2] ?? x;
        const fromY = points[this.points - 1] ?? y;
        const steps = Math.max(1, Math.abs(x - fromX), Math.abs(y - fromY));
        for (let k = 1; k <= steps; k++) dab(this.c, Math.round(fromX + ((x - fromX) * k) / steps), Math.round(fromY + ((y - fromY) * k) / steps));
      }
    }
    return this.canvas;
  }
}

// The sections of a show, drawn when asked for.
export class Gallery {
  private layers = new Map<number, InkLayer>();
  constructor(private show: Show) {}

  section(slot: number): HTMLCanvasElement {
    let layer = this.layers.get(slot);
    if (!layer) this.layers.set(slot, (layer = new InkLayer()));
    return layer.sync(this.show.inkOf(this.show.plan.slots[slot]!));
  }

  // The first `count` sections of a picture as one sheet, `w` wide, at x, y in the context's own units.
  // `count` may be part of a section: that one is still folding down.
  draw(c: C, picture: Picture, x: number, y: number, w: number, count = picture.slots.length): void {
    const k = w / PAPER_W;
    const h = PAPER_H * k;
    const smooth = c.imageSmoothingEnabled;
    c.fillStyle = PAPER;
    c.fillRect(x, y, w, h * count);
    c.imageSmoothingEnabled = true; // whatever the size, a line must not lose pixels
    c.imageSmoothingQuality = 'high';
    picture.slots.forEach((slot, i) => {
      const open = Math.min(1, count - i);
      if (open > 0) c.drawImage(this.section(slot.index), x, y + h * i, w, h * open);
    });
    c.imageSmoothingEnabled = smooth;
  }
}
