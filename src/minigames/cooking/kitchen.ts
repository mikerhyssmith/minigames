// The room every cooking game is set in, on the phone and the TV: a tiled wall and a wooden worktop.

import { PAL, rect } from '../pixel';

type C = CanvasRenderingContext2D;

// Pale tiles down to `top`, the worktop's back edge; wood from there to `h`.
export function kitchen(c: C, w: number, h: number, top: number): void {
  rect(c, 0, 0, w, top, PAL.iceD);
  for (let y = 0; y < top; y += 14) for (let x = (y / 14) % 2 ? -10 : 0; x < w; x += 20) rect(c, x, y, 19, 13, PAL.ice);
  rect(c, 0, top, w, h - top, PAL.wood);
  rect(c, 0, top, w, 1, PAL.ink);
  rect(c, 0, top + 1, w, 2, PAL.hairBlond);
  for (let y = top + 14; y < h; y += 16) rect(c, 0, y, w, 1, PAL.woodD);
  for (let i = 0; i * 37 < w * 2; i++) rect(c, (i * 37) % w, top + 6 + ((i * 29) % Math.max(1, h - top - 8)), 9, 1, PAL.woodD);
}
