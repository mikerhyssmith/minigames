// A food bowl, as big as what is in it. (cx, y): the middle of its foot.

import type { CharacterId } from '../../shared/characters';
import { PAL, drawHead, rect } from '../pixel';

type C = CanvasRenderingContext2D;

export const bowlWidth = (value: number): number => 18 + value * 2;

export function bowl(c: C, cx: number, y: number, value: number, empty = false): void {
  const w = bowlWidth(value);
  const h = 7 + Math.round(value / 2);
  const x = Math.round(cx - w / 2);
  const top = Math.round(y) - h;
  if (!empty) {
    // A heap of kibble.
    const heap = 2 + value;
    for (let j = 0; j < heap; j++) {
      const half = Math.round((w / 2 - 3) * Math.sqrt(1 - (j / heap) ** 2));
      rect(c, cx - half - 1, top - j, half * 2 + 2, 1, PAL.ink);
      rect(c, cx - half, top - j, half * 2, 1, PAL.leather);
    }
    for (let i = 0; i < value * 3; i++) {
      const j = (i * 5) % heap;
      const half = (w / 2 - 5) * Math.sqrt(1 - (j / heap) ** 2);
      rect(c, cx + Math.round(half * Math.sin(i * 2.4)), top - j, 2, 2, i % 3 ? PAL.wood : PAL.dirt);
    }
  }
  rect(c, x - 1, top, w + 2, 4, PAL.ink);
  rect(c, x, top + 1, w, 2, empty ? PAL.charcoal : PAL.pink);
  for (let j = 3; j < h; j++) {
    const out = Math.round((j / h) * 3);
    rect(c, x - out - 1 + 2, top + j, w + 2 * out - 2, 1, PAL.ink);
    rect(c, x - out + 2, top + j, w + 2 * out - 4, 1, j < h - 2 ? PAL.bad : PAL.trackD);
  }
  rect(c, x - 1, top + h, w + 2, 1, PAL.ink);
  // A bone on the side.
  rect(c, cx - 4, top + Math.floor(h / 2) + 1, 8, 1, PAL.snow);
  for (const dx of [-5, 3]) rect(c, cx + dx, top + Math.floor(h / 2), 2, 3, PAL.snow);
}

// A cartoon fight: a boiling cloud with stars, and the fighters' heads coming out of it in turn.
export function fight(c: C, cx: number, cy: number, r: number, t: number, who: readonly { character: string; colour: string }[]): void {
  const step = Math.floor(t / 90);
  for (const [grow, colour] of [[1, PAL.ink], [0, PAL.silver], [-3, PAL.snow]] as const) {
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9 + (step % 3) * 0.3;
      const s = Math.max(2, r * 0.55 + ((i + step) % 3) + grow);
      const x = cx + Math.cos(a) * r * 0.6;
      const y = cy + Math.sin(a) * r * 0.45;
      for (let j = -Math.round(s); j <= s; j++) {
        const half = Math.round(Math.sqrt(s * s - j * j));
        rect(c, x - half, y + j, half * 2, 1, colour);
      }
    }
  }
  // Scribbles inside, and a head bursting out, somewhere else each time.
  for (let i = 0; i < 5; i++) {
    const a = i * 1.3 + (step % 4) * 0.8;
    rect(c, cx + Math.cos(a) * r * 0.55 - 2, cy + Math.sin(a) * r * 0.4, 5, 1, PAL.ink);
    rect(c, cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.4 - 2, 1, 3, PAL.ink);
  }
  const turn = Math.floor(t / 260);
  const k = r > 25 ? 2 : 1;
  for (let i = 0; i < Math.min(2, who.length); i++) {
    const p = who[(turn + i) % who.length]!;
    const a = turn * 2.4 + i * Math.PI;
    drawHead(c, cx + Math.cos(a) * r * 0.75 - 6 * k, cy + Math.sin(a) * r * 0.6 - 6 * k, { character: p.character as CharacterId, colour: p.colour, scale: k });
  }
  for (let i = 0; i < 4; i++) {
    const a = (step % 8) * 0.8 + i * 1.6;
    const x = cx + Math.cos(a) * (r + 5);
    const y = cy + Math.sin(a) * (r * 0.8 + 3);
    rect(c, x - 2, y, 5, 1, PAL.yellow);
    rect(c, x, y - 2, 1, 5, PAL.yellow);
  }
}
