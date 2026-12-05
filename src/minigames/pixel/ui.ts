// UI pieces in px: panel, button, bar, tag, name tag (docs/art.md, "UI pieces").
// Every piece has a 1 px ink outline with the corners cut by one px, a 1 px
// highlight along the top and a 2 px ink bottom edge.

import { PAL, teamRamp } from './palette';
import { rect } from './shapes';
import { text, textWidth } from './text';

type C = CanvasRenderingContext2D;

export interface Box { w: number; h: number }

// Ink body of a cut-corner block `bottom` rows thicker at the foot.
function body(c: C, x: number, y: number, w: number, h: number, bottom: number, fill: string): void {
  // Outline: top row, sides, and `bottom` rows at the foot, all inset one px at the corners.
  rect(c, x + 1, y, w - 2, h, PAL.ink);
  rect(c, x, y + 1, w, h - 1 - bottom, PAL.ink);
  // Face inside the outline.
  rect(c, x + 1, y + 1, w - 2, h - 1 - bottom, fill);
}

interface Chunk {
  fill: string;
  highlight: string;
  bevel: readonly [tl: string, br: string] | null;
  bottom: number;
}

function chunk(c: C, x: number, y: number, w: number, h: number, s: Chunk): { fx: number; fy: number; fw: number; fh: number } {
  body(c, x, y, w, h, s.bottom, s.fill);
  const fx = x + 1;
  const fy = y + 1;
  const fw = w - 2;
  const fh = h - 1 - s.bottom;
  if (s.bevel !== null && fh > 2 && fw > 2) {
    // Light from the top left: top and left lit, bottom and right in shade.
    rect(c, fx + 1, fy + fh - 1, fw - 1, 1, s.bevel[1]);
    rect(c, fx + fw - 1, fy, 1, fh, s.bevel[1]);
    rect(c, fx, fy, fw - 1, 1, s.bevel[0]);
    rect(c, fx, fy, 1, fh, s.bevel[0]);
  } else if (fw > 2) rect(c, fx + 1, fy, fw - 2, 1, s.highlight);
  return { fx, fy, fw, fh };
}

export interface PanelOpts { raised?: boolean }

export function panel(c: C, x: number, y: number, w: number, h: number, opts: PanelOpts = {}): void {
  chunk(c, Math.round(x), Math.round(y), Math.round(w), Math.round(h), {
    fill: opts.raised ? PAL.indigo : PAL.navy,
    highlight: PAL.slate,
    bevel: [PAL.slate, opts.raised ? PAL.navy : PAL.indigo],
    bottom: 2,
  });
}

export interface ButtonOpts { pressed?: boolean; main?: boolean }

// h includes the 2 px bottom edge. Pressed: the face drops 2 px and the edge is gone.
export function button(c: C, x: number, y: number, w: number, h: number, label: string, opts: ButtonOpts = {}): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  const bw = Math.round(w);
  const bh = Math.round(h);
  const pressed = opts.pressed === true;
  const face = chunk(c, bx, pressed ? by + 2 : by, bw, pressed ? bh - 2 : bh, {
    fill: opts.main ? PAL.yellow : PAL.indigo,
    highlight: opts.main ? PAL.white : PAL.slate,
    bevel: null,
    bottom: pressed ? 1 : 2,
  });
  const labelY = face.fy + Math.floor((face.fh - 7) / 2);
  text(c, label, face.fx + face.fw / 2, labelY, { align: 'center', colour: opts.main ? PAL.ink : PAL.white });
}

// A bar with an ink track; the fill is in the player's colour (mid, with a light top row) and fills in whole px.
export function bar(c: C, x: number, y: number, w: number, h: number, fraction: number, colour: string): void {
  const bx = Math.round(x);
  const by = Math.round(y);
  const bw = Math.round(w);
  const bh = Math.round(h);
  rect(c, bx, by, bw, bh, PAL.ink);
  const inner = Math.max(0, bw - 2);
  const filled = Math.floor(inner * Math.min(1, Math.max(0, fraction)) + 1e-9);
  if (filled <= 0 || bh < 3) return;
  const ramp = teamRamp(colour);
  rect(c, bx + 1, by + 1, filled, bh - 2, ramp.mid);
  rect(c, bx + 1, by + 1, filled, 1, ramp.light);
}

// Black or white lettering, whichever reads on `colour`.
export function inkOn(colour: string): string {
  const n = parseInt(colour.replace('#', ''), 16);
  const luma = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return luma > 150 ? PAL.ink : PAL.white;
}

// A 1x label on a solid block with 1 px padding. x, y = top-left. Returns its size.
export function tag(c: C, x: number, y: number, label: string, colour: string): Box {
  const w = textWidth(label) + 4;
  const h = 9;
  const tx = Math.round(x);
  const ty = Math.round(y);
  rect(c, tx + 1, ty, w - 2, h, colour);
  rect(c, tx, ty + 1, w, h - 2, colour);
  text(c, label, tx + 2, ty + 1, { colour: inkOn(colour) });
  return { w, h };
}

// The player's name over a head: white on their dark shade with a mid underline. cx = centre, y = top.
export function nameTag(c: C, cx: number, y: number, name: string, colour: string): Box {
  const ramp = teamRamp(colour);
  const w = textWidth(name) + 4;
  const h = 10;
  const left = Math.round(cx - w / 2);
  const top = Math.round(y);
  rect(c, left + 1, top, w - 2, h - 1, ramp.dark);
  rect(c, left, top + 1, w, h - 3, ramp.dark);
  rect(c, left, top + h - 1, w, 1, ramp.mid);
  text(c, name, left + 2, top + 1, { colour: PAL.white });
  return { w, h };
}
