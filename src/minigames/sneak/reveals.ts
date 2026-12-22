// The ways the stage uncovers a drawing. Each is drawn from scratch for a moment `f` (0 hidden, 1 all there),
// so a stage that reloads half way shows the same thing. `seed` varies where it starts and what goes first.

import { createRng } from '../../shared/rng';
import { PAL, makeCanvas, text } from '../pixel';
import { PAPER_H, PAPER_W } from '../doodle/drawing';
import type { InkLayer } from '../doodle/ink';
import { PAPER } from '../doodle/ink';
import type { Style } from './logic';

type C = CanvasRenderingContext2D;
export interface Box { x: number; y: number; w: number; h: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// The part of the paper the drawing is on, with a margin, in the paper's own shape: a small drawing in a
// corner fills the screen like any other, and every reveal has something under it.
export function frameOf(px: Uint8Array): Box {
  let [x0, y0, x1, y1] = [PAPER_W, PAPER_H, 0, 0];
  px.forEach((v, i) => {
    if (v === 0) return;
    const x = i % PAPER_W;
    const y = Math.floor(i / PAPER_W);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x + 1);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y + 1);
  });
  if (x1 <= x0) return { x: 0, y: 0, w: PAPER_W, h: PAPER_H };
  const k = clamp(Math.max((x1 - x0 + 16) / PAPER_W, (y1 - y0 + 16) / PAPER_H), 0.4, 1);
  const w = PAPER_W * k;
  const h = PAPER_H * k;
  return { x: clamp((x0 + x1 - w) / 2, 0, PAPER_W - w), y: clamp((y0 + y1 - h) / 2, 0, PAPER_H - h), w, h };
}

export class Reveal {
  private sheet = makeCanvas(PAPER_W, PAPER_H); // ink on paper
  private frame: Box;
  private start: { x: number; y: number };      // zoom begins on a bit of ink
  private order: number[];                      // tiles
  private cover = makeCanvas(PAPER_W, PAPER_H);
  private small = makeCanvas(PAPER_W, PAPER_H);
  private turn: number;

  constructor(private style: Style, layer: InkLayer, seed: number) {
    const rng = createRng(seed);
    const c = this.sheet.getContext('2d')!;
    c.fillStyle = PAPER;
    c.fillRect(0, 0, PAPER_W, PAPER_H);
    c.drawImage(layer.canvas, 0, 0);
    this.frame = frameOf(layer.raster.px);
    const inked: number[] = [];
    layer.raster.px.forEach((v, i) => v !== 0 && inked.push(i));
    const from = inked.length > 0 ? rng.pick(inked) : (PAPER_W * PAPER_H) / 2;
    this.start = { x: from % PAPER_W, y: Math.floor(from / PAPER_W) };
    this.order = rng.shuffle(Array.from({ length: TILES_X * TILES_Y }, (_, i) => i));
    this.turn = rng.next() * Math.PI * 2;
  }

  // The whole drawing.
  plain(c: C, b: Box, from: Box = this.frame): void {
    c.save();
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(this.sheet, from.x, from.y, from.w, from.h, b.x, b.y, b.w, b.h);
    c.restore();
  }

  draw(c: C, b: Box, f: number): void {
    c.save();
    c.beginPath();
    c.rect(b.x, b.y, b.w, b.h);
    c.clip();
    if (f >= 1) this.plain(c, b);
    else this[this.style](c, b, Math.max(0, f));
    c.restore();
  }

  // The lid the covered styles lift: question marks on indigo.
  private lid(): HTMLCanvasElement {
    const c = this.cover.getContext('2d')!;
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = PAL.indigo;
    c.fillRect(0, 0, PAPER_W, PAPER_H);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 7; col++) text(c, '?', col * 28 + (row % 2) * 14 - 4, row * 25 + 4, { scale: 2, colour: PAL.lavender });
    }
    return this.cover;
  }

  // A sticker peeled back from the bottom right corner: the lid up to the fold, and the part already
  // lifted turned over it, underside up.
  private peel(c: C, b: Box, f: number): void {
    this.plain(c, b);
    const s = 2 - 2.05 * f; // where the fold crosses: 2 is the bottom right corner, 0 the top left
    if (s <= 0) return;
    type P = [number, number];
    const at = (x: number, y: number): P => [b.x + x * b.w, b.y + y * b.h];
    const [p, q] = s >= 1 ? [at(1, s - 1), at(s - 1, 1)] : [at(s, 0), at(0, s)]; // the two ends of the fold
    const lifted: P[] = s >= 1 ? [p, at(1, 1), q] : [p, at(1, 0), at(1, 1), at(0, 1), q];
    const stuck: P[] = s >= 1 ? [p, at(1, 0), at(0, 0), at(0, 1), q] : [p, at(0, 0), q];
    const trace = (pts: P[]): void => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
      c.closePath();
    };
    c.save();
    trace(stuck);
    c.clip();
    c.imageSmoothingEnabled = false;
    c.drawImage(this.lid(), b.x, b.y, b.w, b.h);
    c.restore();
    // Away from the fold, towards the top left.
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const n: P = [(p[1] - q[1]) / len, (q[0] - p[0]) / len];
    if (n[0] + n[1] > 0) n.forEach((v, i) => (n[i] = -v));
    const reach = b.h * 0.42;
    const over = (pt: P): P => {
      const d = -((pt[0] - p[0]) * n[0] + (pt[1] - p[1]) * n[1]); // how far it was from the fold
      const up = d + Math.min(d * 0.75, reach);                    // it stands up, so it falls short of flat
      return [pt[0] + n[0] * up, pt[1] + n[1] * up];
    };
    const flap = lifted.map(over);
    c.globalAlpha = 0.3;
    c.fillStyle = PAL.ink;
    trace(flap.map(([x, y]) => [x + n[0] * 3 + 1, y + n[1] * 3 + 3]));
    c.fill();
    c.globalAlpha = 1;
    const deep = Math.max(6, Math.min(reach, ...[Math.max(...lifted.map((pt) => -((pt[0] - p[0]) * n[0] + (pt[1] - p[1]) * n[1]))) * 0.75]));
    const shade = c.createLinearGradient(p[0], p[1], p[0] + n[0] * deep, p[1] + n[1] * deep);
    shade.addColorStop(0, PAL.steel);
    shade.addColorStop(0.3, PAL.silver);
    shade.addColorStop(0.6, PAL.white);
    shade.addColorStop(1, PAL.silver);
    c.fillStyle = shade;
    trace(flap);
    c.fill();
    c.strokeStyle = PAL.ink;
    c.lineWidth = 1;
    c.stroke();
  }

  // A torch wandering over it in the dark, growing as it goes.
  private spot(c: C, b: Box, f: number): void {
    this.plain(c, b);
    const a = this.turn + f * 9;
    const r = b.h * (0.13 + 0.17 * f + Math.max(0, f - 0.8) * 5);
    const x = b.x + b.w * (0.5 + 0.34 * Math.cos(a) * (1 - f * 0.5));
    const y = b.y + b.h * (0.5 + 0.34 * Math.sin(a * 1.31) * (1 - f * 0.5));
    c.fillStyle = PAL.ink;
    c.beginPath();
    c.rect(b.x, b.y, b.w, b.h);
    c.arc(x, y, r, 0, Math.PI * 2, true);
    c.fill();
  }

  // Big blocks that get smaller.
  private pixels(c: C, b: Box, f: number): void {
    const steps = [4, 5, 6, 8, 10, 13, 17, 23, 32, 48];
    const n = steps[Math.min(steps.length - 1, Math.floor(f * steps.length))]!;
    const m = Math.round((n * PAPER_H) / PAPER_W);
    const s = this.small.getContext('2d')!;
    s.imageSmoothingEnabled = true;
    s.imageSmoothingQuality = 'high';
    const { x, y, w, h } = this.frame;
    // Halve it step by step: one big jump down would skip the lines instead of blending them.
    let [cw, ch] = [PAPER_W, PAPER_H];
    s.drawImage(this.sheet, x, y, w, h, 0, 0, cw, ch);
    while (cw > n) {
      const nw = Math.max(n, Math.ceil(cw / 2));
      const nh = Math.max(m, Math.ceil(ch / 2));
      s.drawImage(this.small, 0, 0, cw, ch, 0, 0, nw, nh);
      [cw, ch] = [nw, nh];
    }
    c.imageSmoothingEnabled = false;
    c.drawImage(this.small, 0, 0, cw, ch, b.x, b.y, b.w, b.h);
  }

  // A scratch card, rubbed off in one long zigzag.
  private rub(c: C, b: Box, f: number): void {
    this.plain(c, b);
    this.lid();
    const m = this.cover.getContext('2d')!;
    m.globalCompositeOperation = 'destination-out';
    m.lineWidth = 34;
    m.lineCap = m.lineJoin = 'round';
    m.beginPath();
    const legs = 7;
    const done = f * legs * 1.05;
    for (let i = 0; i <= Math.min(legs, Math.ceil(done)); i++) {
      const part = clamp(done - (i - 1), 0, 1);
      const side = (n: number): number => (n % 2 === 0 ? 0 : PAPER_W);
      const down = (n: number): number => mix(4, PAPER_H - 4, n / legs);
      if (i === 0) m.moveTo(side(0), down(0));
      else m.lineTo(mix(side(i - 1), side(i), part), mix(down(i - 1), down(i), part));
    }
    if (done > 0) m.stroke();
    c.imageSmoothingEnabled = false;
    c.drawImage(this.cover, b.x, b.y, b.w, b.h);
  }

  // Tiles turning over one by one.
  private tiles(c: C, b: Box, f: number): void {
    this.plain(c, b);
    const w = b.w / TILES_X;
    const h = b.h / TILES_Y;
    const turned = f * (this.order.length + 2);
    this.order.forEach((tile, i) => {
      const shut = 1 - clamp(turned - i, 0, 1);
      if (shut <= 0) return;
      const x = b.x + (tile % TILES_X) * w;
      const y = b.y + Math.floor(tile / TILES_X) * h;
      c.fillStyle = PAL.ink;
      c.fillRect(x + (w * (1 - shut)) / 2, y, w * shut, h);
      c.fillStyle = (tile + Math.floor(tile / TILES_X)) % 2 === 0 ? PAL.indigo : PAL.slate;
      c.fillRect(x + (w * (1 - shut)) / 2 + 0.5, y + 0.5, Math.max(0, w * shut - 1), h - 1);
    });
  }

  // Far too close, then slowly back.
  private zoom(c: C, b: Box, f: number): void {
    const k = 0.1 ** (1 - f);
    const w = this.frame.w * k;
    const h = this.frame.h * k;
    const t = f * f;
    const x = mix(this.start.x - w / 2, this.frame.x, t);
    const y = mix(this.start.y - h / 2, this.frame.y, t);
    this.plain(c, b, { x: clamp(x, 0, PAPER_W - w), y: clamp(y, 0, PAPER_H - h), w, h });
  }
}

const TILES_X = 6;
const TILES_Y = 5;
