// Hot Pot's kitchen at night: the chillies, the cauldron on its fire and the foam, for the phone and the TV.

import { kitchen } from '../cooking/kitchen';
import { PAL, circle, rect } from '../pixel';

type C = CanvasRenderingContext2D;

// The shared kitchen with the lights off: dark tiles (red ones when the pot boils over) and a moon.
export function night(c: C, w: number, h: number, top: number, alarm = false): void {
  kitchen(c, w, h, top);
  rect(c, 0, 0, w, top, alarm ? PAL.trackD : PAL.night);
  const tile = alarm ? PAL.bad : PAL.navy;
  for (let y = 0; y < top; y += 14) for (let x = (y / 14) % 2 ? -10 : 0; x < w; x += 20) rect(c, x, y, 19, Math.min(13, top - y), tile);
}

export function moonWindow(c: C, x: number, y: number): void {
  rect(c, x - 1, y - 1, 38, 32, PAL.ink);
  rect(c, x, y, 36, 30, PAL.woodD);
  rect(c, x + 3, y + 3, 30, 24, PAL.ink);
  circle(c, x + 23, y + 11, 6, PAL.hairBlond);
  circle(c, x + 26, y + 9, 5, PAL.ink);
  for (const [sx, sy] of [[8, 8], [13, 19], [28, 22], [7, 23], [16, 6]] as const) rect(c, x + sx, y + sy, 1, 1, PAL.white);
  rect(c, x + 17, y + 3, 2, 24, PAL.woodD);
}

// A chilli, 11 x 12 at scale 1; (x, y) its top left.
const CHILLI = [
  '.......kk..', '......kggk.', '.....kggk..', '....kgggk..', '...krrrrrk.', '..krwwrrrk.',
  '..krwrrrdk.', '.krrrrrdk..', '.krrrrdk...', 'krrrrdk....', 'krrddk.....', 'kkkkk......',
];
const INKS: Record<string, string> = { k: PAL.ink, g: PAL.grass, r: PAL.bad, w: PAL.piggy, d: PAL.trackD };
export function chilli(c: C, x: number, y: number, k = 1, look: 'fresh' | 'faded' | 'burnt' = 'fresh'): void {
  CHILLI.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const p = row[i]!;
      if (p !== '.') rect(c, x + i * k, y + j * k, k, k, look === 'fresh' || p === 'k' ? INKS[p]! : look === 'faded' ? PAL.slate : p === 'w' ? PAL.steel : PAL.charcoal);
    }
  });
}

function oval(c: C, cx: number, cy: number, rx: number, ry: number, colour: string): void {
  for (let j = -ry; j <= ry; j++) {
    const half = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2)));
    rect(c, cx - half, cy + j, half * 2, 1, colour);
  }
}

// Brown, then orange, then angry red as the pot nears what it can take.
export const soupColours = (heat: number): readonly [string, string] =>
  heat < 0.4 ? [PAL.leather, PAL.wood] : heat < 0.75 ? [PAL.ballOrange, PAL.orange] : [PAL.bad, PAL.orange];

function fire(c: C, cx: number, y: number, w: number, t: number): void {
  const step = Math.floor(t / 110);
  const n = Math.max(3, Math.round(w / 11));
  for (let i = 0; i < n; i++) {
    const x = cx - w / 2 + ((i + 0.5) * w) / n;
    const tall = Math.round(w / 9) + ((i * 5 + step * 3) % 5);
    for (const [s, colour] of [[1, PAL.track], [0.7, PAL.orange], [0.4, PAL.yellow]] as const) {
      const h = Math.round(tall * s);
      for (let j = 0; j < h; j++) {
        const half = Math.max(0, Math.round((w / n) * 0.55 * s * (1 - j / h)));
        rect(c, x - half + (j > h / 2 ? ((step + i) % 3) - 1 : 0), y - j, half * 2 + 1, 1, colour);
      }
    }
  }
  for (const [dx, lift] of [[-0.3, 0], [0.3, 0], [0, 2]] as const) {
    const x = cx + w * dx - w * 0.22;
    rect(c, x - 1, y - lift, w * 0.44 + 2, 6, PAL.ink);
    rect(c, x, y - lift + 1, w * 0.44, 4, PAL.woodD);
    rect(c, x, y - lift + 1, w * 0.44, 1, PAL.wood);
    rect(c, x, y - lift + 1, 3, 4, PAL.hairBlond);
  }
}

// The great black pot. (cx, rim): the middle of its mouth. It is w wide, and stands on its fire 0.6 w below.
export function cauldron(c: C, cx: number, rim: number, w: number, heat: number, t: number): void {
  const r = Math.round(w / 2);
  const deep = Math.round(w * 0.46);
  const lip = Math.max(4, Math.round(w / 10));
  fire(c, cx, rim + deep + Math.round(w * 0.14), Math.round(w * 0.82), t);
  // Ring handles, then the legs, then the belly.
  for (const side of [-1, 1]) {
    const hx = cx + side * (r + 2);
    circle(c, hx, rim + deep * 0.34, lip + 1, PAL.ink);
    circle(c, hx, rim + deep * 0.34, lip - 1, PAL.steel);
    circle(c, hx, rim + deep * 0.34, Math.max(1, lip - 3), PAL.ink);
    const leg = cx + side * r * 0.58;
    rect(c, leg - lip / 2 - 1, rim + deep - lip, lip + 2, lip * 2 + 1, PAL.ink);
    rect(c, leg - lip / 2, rim + deep - lip, lip, lip * 2, PAL.charcoal);
  }
  const belly = (j: number): number => Math.round(r * Math.sqrt(1 - ((j / deep - 0.3) / 0.76) ** 2) * 1.07);
  for (let j = 0; j <= deep + 1; j++) {
    const half = belly(Math.min(j, deep));
    rect(c, cx - half - 1, rim + j, half * 2 + 2, 1, PAL.ink);
    if (j > deep) break;
    rect(c, cx - half, rim + j, half * 2, 1, PAL.charcoal);
    rect(c, cx + half * 0.55, rim + j, half * 0.45, 1, PAL.night);
    if (j > lip && j < deep * 0.75) rect(c, cx - half + Math.max(2, w / 18), rim + j, Math.max(2, w / 22), 1, PAL.steel);
  }
  oval(c, cx, rim, r + 3, lip + 2, PAL.ink);
  oval(c, cx, rim, r + 2, lip + 1, PAL.steel);
  oval(c, cx, rim - 1, r, lip, PAL.silver);
  oval(c, cx, rim, r - 3, lip - 1, PAL.ink);
  const [soup, froth] = soupColours(heat);
  oval(c, cx, rim + 1, r - 5, Math.max(1, lip - 2), soup);
  // Bubbles: more of them, and faster, the hotter it is.
  const n = 3 + Math.round(Math.min(1, heat) * (w / 8));
  for (let i = 0; i < n; i++) {
    const life = (t / (900 - Math.min(1, heat) * 500) + i * 0.618) % 1;
    const x = cx + Math.sin(i * 12.9) * (r - 10);
    const y = rim + 1 + Math.cos(i * 7.7) * (lip - 3);
    const size = Math.round(life * (w > 80 ? 3.4 : 2.2));
    if (life > 0.86) for (const dx of [-3, 3]) rect(c, x + dx, y - 3, 1, 1, froth);
    else {
      circle(c, x, y - size / 2, size, froth);
      rect(c, x - 1, y - size, 1, 1, PAL.hairBlond);
    }
  }
}

function blob(c: C, x: number, y: number, r: number): void {
  circle(c, x, y, r + 1, PAL.ink);
  circle(c, x, y, r, PAL.orange);
  circle(c, x - 1, y - 1, Math.max(0, r - 2), PAL.hairBlond);
}

// The pot erupting: a fountain out of the mouth and foam running down the sides to the floor.
export function boilOver(c: C, cx: number, rim: number, w: number, since: number): void {
  const r = w / 2;
  const up = Math.min(1, since / 250);
  for (let i = 0; i < 26; i++) {
    const life = (since / 700 + i * 0.381) % 1;
    const side = Math.sin(i * 5.3);
    blob(c, cx + side * r * (0.4 + life * 1.2), rim - (Math.sin(life * Math.PI) * (0.35 + (i % 4) * 0.12) * w * up - life * 8), 2 + (i % 3));
  }
  for (let i = -4; i <= 4; i++) blob(c, cx + (i * r) / 4.3, rim - 3 - ((i * i * 3 + Math.floor(since / 90)) % 4), Math.round(w / 16) + (i % 2 ? 1 : 0));
  for (const [at, speed] of [[-1, 1], [-0.62, 0.65], [0.55, 0.85], [1, 0.7]] as const) {
    const x = Math.round(cx + at * r);
    const long = Math.round(Math.min(w * 0.6, since * speed * w * 0.0006));
    rect(c, x - 4, rim - 2, 8, long + 2, PAL.ink);
    blob(c, x, rim + long, 4);
    rect(c, x - 3, rim - 2, 6, long, PAL.orange);
    rect(c, x - 2, rim - 2, 2, long, PAL.hairBlond);
  }
}

// A happy puff of steam, rising and thinning away.
export function puff(c: C, cx: number, y: number, since: number): void {
  const k = Math.min(1, since / 1300);
  if (k >= 1) return;
  for (let i = 0; i < 9; i++) {
    const x = cx + Math.sin(i * 2.4) * (8 + k * 22);
    const r = Math.round((5 + (i % 3) * 2) * (1 - k * k));
    const at = y - k * (26 + (i % 4) * 8) - (i % 3) * 4;
    circle(c, x, at, r + 1, PAL.lavender);
    circle(c, x, at - 1, r, PAL.snow);
  }
}
