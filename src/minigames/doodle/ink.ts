// Ink to pixels: one section's drawing on its own small canvas, kept up to date as points arrive, and
// a whole picture put together from its sections.

import { PAL, makeCanvas } from '../pixel';
import { type Ink, PAPER_H, PAPER_W } from './drawing';
import type { Picture, Show } from './logic';
import { Raster, guideOf } from './raster';

// The pens, in the order of their numbers on the wire. White is the paper's own colour: it rubs out.
export const PAPER = PAL.snow;
export const PENS = [PAL.ink, PAL.bad, PAL.orange, PAL.yellow, PAL.grassD, PAL.blue, PAL.pink, PAL.leather, PAPER, PAL.silver] as const;
export const FOLD = PAL.silver;
const GUIDE = '#c3cbdb'; // pale enough to ignore

type C = CanvasRenderingContext2D;

const rgb = (hex: string): number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const COLOUR = [[0, 0, 0], ...PENS.map(rgb)]; // by the raster's numbers

// The faint body of a section, to draw over. Only ever on the phone that is drawing.
export function guideCanvas(section: number): HTMLCanvasElement {
  const canvas = makeCanvas(PAPER_W, PAPER_H);
  const c = canvas.getContext('2d')!;
  c.fillStyle = GUIDE;
  guideOf(section).forEach((on, i) => {
    if (on) c.fillRect(i % PAPER_W, Math.floor(i / PAPER_W), 1, 1);
  });
  return canvas;
}

export class InkLayer {
  readonly canvas = makeCanvas(PAPER_W, PAPER_H);
  readonly raster: Raster;
  private c = this.canvas.getContext('2d')!;
  private image = this.c.createImageData(PAPER_W, PAPER_H);
  constructor(section: number) {
    this.raster = new Raster(section);
  }

  sync(ink: Ink): HTMLCanvasElement {
    if (!this.raster.sync(ink)) return this.canvas;
    const { data } = this.image;
    this.raster.px.forEach((v, i) => {
      const [r, g, b] = COLOUR[v]!;
      data[i * 4] = r!;
      data[i * 4 + 1] = g!;
      data[i * 4 + 2] = b!;
      data[i * 4 + 3] = v === 0 ? 0 : 255;
    });
    this.c.putImageData(this.image, 0, 0);
    return this.canvas;
  }
}

// The sections of a show, drawn when asked for.
export class Gallery {
  private layers = new Map<number, InkLayer>();
  constructor(private show: Show) {}

  section(slot: number): HTMLCanvasElement {
    const from = this.show.plan.slots[slot]!;
    let layer = this.layers.get(slot);
    if (!layer) this.layers.set(slot, (layer = new InkLayer(from.section)));
    return layer.sync(this.show.inkOf(from));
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
