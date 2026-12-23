// Drawing the quiz games share, phone and stage: the header, a wrapped text, heads, maps and pins.
import type { MinigamePlayer } from '../types';
import type { CharacterId } from '../../shared/characters';
import { PAL, bar, circle, drawCharacter, drawHead, line, makeCanvas, rect, teamRamp, text } from '../pixel';
import { type MapId, groundRuns, mapInfo } from './maps';
import type { Phase } from './show';
import { type Theme, THEME_TITLE } from './themes';
import { fit } from './wrap';

type C = CanvasRenderingContext2D;
export interface Rect { x: number; y: number; w: number; h: number }
export const inside = (r: Rect, p: { x: number; y: number }): boolean => p.x >= r.x && p.y >= r.y && p.x < r.x + r.w && p.y < r.y + r.h;

export const HEAD = 11; // a head and its gap

export function head(c: C, p: MinigamePlayer, x: number, y: number, scale = 1): void {
  drawHead(c, Math.round(x), Math.round(y), { character: p.character as CharacterId, colour: p.colour, scale });
}

// Text in the middle of a box, as large as fits.
export function boxed(c: C, str: string, r: Rect, opts: { colour?: string; max?: number; left?: boolean } = {}): void {
  const { scale, lines } = fit(str, r.w, r.h, opts.max);
  const lh = 9 * scale;
  let y = Math.round(r.y + (r.h - lines.length * lh) / 2) + (scale > 1 ? 1 : 0);
  for (const l of lines) {
    text(c, l, opts.left ? r.x : r.x + r.w / 2, y, { scale, align: opts.left ? 'left' : 'center', colour: opts.colour, shadow: true });
    y += lh;
  }
}

// The phone's top: what is being asked, or how it went, and the time. The top left corner (22 x 14 px) stays
// empty: the host's tab sits there.
export function phoneHeader(c: C, p: Phase, now: number, label: string, colour: string = PAL.mist): void {
  const news = colour !== PAL.mist; // how it went, not what it is about
  text(c, label, 90, news ? 1 : 4, { align: 'center', colour, scale: news ? 2 : 1, shadow: news });
  if (p.kind !== 'ask') return;
  const left = p.full - now;
  const secs = Math.max(0, Math.ceil(left / 1000));
  const hot = secs <= 4;
  text(c, String(secs), 177, 1, { scale: 2, align: 'right', colour: hot ? PAL.bad : PAL.white });
  bar(c, 2, 18, 176, 5, left / (p.full - p.start), hot ? PAL.bad : PAL.yellow);
}

export const askLabel = (theme: Theme, q: number, count: number): string => `${THEME_TITLE[theme].toUpperCase()} ${q + 1}/${count}`;

// You at double size with a line of text: before go, and when the questions are done.
export function hero(c: C, me: MinigamePlayer, t: number, title: string, sub: string, cheer: boolean): void {
  drawCharacter(c, 90, 196, { character: me.character as CharacterId, colour: me.colour, anim: cheer ? 'cheer' : 'idle', t: Math.max(0, t), view: 'front', scale: 2 });
  if (title) text(c, title, 90, 208, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  if (sub) text(c, sub, 90, 232, { align: 'center', colour: PAL.mist });
}

const GROUND = { s: PAL.waterD, l: PAL.grass, b: PAL.grassD } as const;
const pictures = new Map<MapId, HTMLCanvasElement>();
export function mapPicture(id: MapId): HTMLCanvasElement {
  let canvas = pictures.get(id);
  if (!canvas) {
    const { w, h } = mapInfo(id);
    canvas = makeCanvas(w, h);
    const g = canvas.getContext('2d')!;
    for (const r of groundRuns(id)) {
      g.fillStyle = GROUND[r.kind];
      g.fillRect(r.x, r.y, r.len, 1);
    }
    pictures.set(id, canvas);
  }
  return canvas;
}

// A pin with its point at x, y.
export function drawPin(c: C, x: number, y: number, colour: string): void {
  const px = Math.round(x);
  const py = Math.round(y);
  const ramp = teamRamp(colour);
  rect(c, px - 1, py - 9, 3, 10, PAL.ink);
  rect(c, px, py - 9, 1, 10, PAL.white);
  circle(c, px, py - 13, 6, PAL.ink);
  circle(c, px, py - 13, 5, ramp.mid);
  rect(c, px - 2, py - 16, 2, 2, ramp.light);
}

// The true place: a target you cannot miss.
export function drawTarget(c: C, x: number, y: number, t: number): void {
  const r = 4 + (Math.floor(t / 250) % 2);
  circle(c, x, y, r + 1, PAL.ink);
  circle(c, x, y, r, PAL.yellow);
  circle(c, x, y, 2, PAL.bad);
}

export function dashed(c: C, x0: number, y0: number, x1: number, y1: number, colour: string): void {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 6));
  const at = (f: number): [number, number] => [x0 + (x1 - x0) * f, y0 + (y1 - y0) * f];
  for (let i = 0; i < n; i++) line(c, ...at(i / n), ...at((i + 0.55) / n), colour);
}
