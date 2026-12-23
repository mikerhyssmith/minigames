// The kitchen, for the phone (from behind the thief, the cook at the far end) and the TV (side-on).

import type { Bitmap } from '../pixel/rig/types';
import { PAL, drawSprite, rect, shadow, sprite, text } from '../pixel';
import type { CookBeat } from './logic';

type C = CanvasRenderingContext2D;

const KEYS: Bitmap['keys'] = { w: 'snow', W: 'snowShade', s: 'skin1', d: 'skin1d', k: 'ink', h: 'hairBrown', r: 'bad', g: 'silver', n: 'skin2' };
// The cook, down to the waist: his back while he works, his face when he looks.
const BACK = sprite({ keys: KEYS, rows: [
  '......wwwwwwwwwwww......', '....wwwwwwwwwwwwwwww....', '...wwwwwWwwwwwwWwwwww...', '...wwwwwWwwwwwwWwwwww...', '....wwwwWwwwwwwWwwww....',
  '.....wwwwwwwwwwwwww.....', '......WWWWWWWWWWWW......', '......wwwwwwwwwwww......', '......wwwwwwwwwwww......', '......hhhhhhhhhhhh......',
  '......hhhhhhhhhhhh......', '....ddhhhhhhhhhhhhdd....', '....ddhhhhhhhhhhhhdd....', '......hhhhhhhhhhhh......', '......ssssssssssss......',
  '.......ssssssssss.......', '........dddddddd........', '....wwwwrrrrrrrrwwww....', '..wwwwwwwwwwwwwwwwwwww..', '.wwwwwwwwwwwwwwwwwwwwww.',
  '.wwwwwwwwwwwwwwwwwwwwww.', 'wwwwWwwwwwwwwwwwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww',
  'wwwwWwwwwWWWWWWwwwwWwwww', 'wwwwWwwwWwwwwwwWwwwWwwww', '.wwwWwwwwwwwwwwwwwwWwww.', '....wwwwwwwwwwwwwwww....', '....wwwwwwwwwwwwwwww....',
] });
const FACE = sprite({ keys: KEYS, rows: [
  '......wwwwwwwwwwww......', '....wwwwwwwwwwwwwwww....', '...wwwwwWwwwwwwWwwwww...', '...wwwwwWwwwwwwWwwwww...', '....wwwwWwwwwwwWwwww....',
  '.....wwwwwwwwwwwwww.....', '......WWWWWWWWWWWW......', '......wwwwwwwwwwww......', '......kkkssssskkks......', '.....skkkkssskkkkss.....',
  '....sswwwwssswwwwsss....', '....ddwkkwsnswkkwsdd....', '....ddwkkwnnnwkkwsdd....', '......ssssnnnsssss......', '.....hhhhhhhhhhhhhh.....',
  '....hhhhhhkkkkhhhhhh....', '........dkrrkddd........', '....wwwwrrrrrrrrwwww....', '..wwwwwwwrrrrwwwwwwwww..', '.wwwwwwwwwwwwwwwwwwwwww.',
  '.wwwwwwwwwwwwwwwwwwwwww.', 'wwwwWwwwwgwwwwgwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww', 'wwwwWwwwwgwwwwgwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww',
  'wwwwWwwwwgwwwwgwwwwWwwww', 'wwwwWwwwwwwwwwwwwwwWwwww', '.ssdWwwwwwwwwwwwwwwWdss.', '.sssddwwwwwwwwwwwwddsss.', '..ss................ss..',
] });
export const COOK_W = 24;
export const COOK_H = 30;

const ROAST: Bitmap['keys'] = { b: 'dirtD', B: 'woodD', l: 'wood', w: 'snow', g: 'silver', v: 'grass', o: 'orange' };
const BIRD = sprite({ keys: ROAST, rows: [
  '...........llll...........', '........bblllllbb.........', '.ww....blllllbbbbb....ww..', '.wwbb.bllllbbbbbbbb.bbww..', '...bbbbllbbbbbbbbbbbbb....',
  '....bBbbbbbbbbbbbbbBb.....', '..v..BBbbbbbbbbbbBBB..v...', '.vvvo.BBBBBBBBBBBBB.ovvv..', 'gggggggggggggggggggggggggg', '..gggggggggggggggggggggg..',
] });
const LEG = sprite({ keys: ROAST, rows: ['.bb.....', 'blbb....', 'bbbbb...', '.bbbBw..', '..BB.www', '......ww'] });

// k: a whole-number scale, 2 on the phone.
export function roast(c: C, cx: number, y: number, k = 1): void {
  scaled(c, BIRD, cx - 13 * k, y, k);
}
function scaled(c: C, s: ReturnType<typeof sprite>, x: number, y: number, k: number): void {
  c.save();
  c.translate(Math.round(x), Math.round(y));
  c.scale(k, k);
  drawSprite(c, s, 0, 0);
  c.restore();
}
// A drumstick: one bite.
export function drumstick(c: C, x: number, y: number): void {
  drawSprite(c, LEG, x, y);
}

// The cook at cx, his waist at y. He whistles while he works; the notes stop when he has heard something.
export function cook(c: C, cx: number, y: number, b: CookBeat, t: number, k = 1): void {
  const left = cx - (COOK_W * k) / 2;
  const top = y - COOK_H * k;
  const side = left + COOK_W * k + 4;
  const since = t - b.from;
  if (b.kind === 'look') {
    scaled(c, FACE, left, top, k);
    text(c, '!', side, top, { scale: 2 * k, shadow: true });
    return;
  }
  if (b.kind === 'tell') {
    // Stock still, then a jerk of the shoulders.
    scaled(c, BACK, left + (Math.floor(since / 90) % 2) * k, top - k, k);
    text(c, '?', side, top, { scale: 2 * k, colour: PAL.yellow, shadow: true });
    return;
  }
  const sway = Math.floor(t / 240) % 4;
  scaled(c, BACK, left + (sway === 1 ? k : sway === 3 ? -k : 0), top, k);
  for (let i = 0; i < 2; i++) {
    const up = (t / 1100 + i / 2) % 1;
    note(c, side + 2 + i * 9 + Math.round(2 * Math.sin(up * 9)), top + 16 * k - Math.round(up * 20 * k));
  }
}
function note(c: C, x: number, y: number): void {
  rect(c, x + 2, y, 1, 6, PAL.ink);
  rect(c, x + 3, y, 2, 2, PAL.ink);
  rect(c, x, y + 5, 3, 2, PAL.ink);
}

// Tiles, a hob and a shelf: the wall behind the cook.
export function wall(c: C, w: number, h: number, alarm: boolean): void {
  rect(c, 0, 0, w, h, alarm ? PAL.orange : PAL.iceD);
  const line = alarm ? PAL.bad : PAL.sky;
  for (let y = 9; y < h; y += 10) rect(c, 0, y, w, 1, line);
  for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 ? 4 : 12; x < w; x += 16) rect(c, x, y, 1, 9, line);
}
export function counter(c: C, x: number, y: number, w: number, h: number): void {
  rect(c, x, y, w, 1, PAL.ink);
  rect(c, x, y + 1, w, 4, PAL.snow);
  rect(c, x, y + 5, w, 2, PAL.snowShade);
  rect(c, x, y + 7, w, h - 8, PAL.teal);
  for (let i = x + 4; i < x + w - 8; i += 34) {
    rect(c, i, y + 10, 28, Math.max(0, h - 14), PAL.waterD);
    rect(c, i + 1, y + 11, 26, Math.max(0, h - 16), PAL.teal);
    rect(c, i + 11, y + 13, 6, 1, PAL.snow);
  }
  rect(c, x, y + h - 1, w, 1, PAL.ink);
}
export function floor(c: C, x: number, y: number, w: number, h: number): void {
  rect(c, x, y, w, h, PAL.wood);
  for (let j = 0; j < h; j += 12) {
    rect(c, x, y + j, w, 1, PAL.dirtD);
    for (let i = (j / 12) % 2 ? 14 : 38; i < w; i += 48) rect(c, x + i, y + j, 1, Math.min(12, h - j), PAL.dirtD);
  }
}
export { shadow };
