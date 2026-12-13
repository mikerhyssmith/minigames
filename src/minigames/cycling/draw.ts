// Bike Race drawing: the whole circuit seen from above on the 180 x 320 buffer, the riders as their heads on it (you
// solid with a yellow halo, the others dithered), the kit's rival strip, a lap counter and at most one message. The
// track is painted once per seed into a layer: grey road, and each corner in red (more of it the tighter the corner)
// with red-and-white kerbs, so the corners read without a word. Everything is a function of the state.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, drawHead, makeCanvas, rect, text } from '../pixel';
import { artContext } from '../pixel/canvas';
import { drawRivalStrip, type RivalRow } from '../kit';
import { CRASH_MS, LAPS, TRACK_W, V_MAX, gapText as gapLabel, lapOf, trackAt, type CyclingState, type Track } from './logic';

type C = CanvasRenderingContext2D;

export interface RivalView {
  player: MinigamePlayer;
  d: number;          // px along the race (laps * lap length)
  crashed: boolean;
  finished: boolean;
  lane: number;       // px across the road, so rivals side by side do not sit on one another
}

export interface Message {
  text: string;
  colour: string;
}

export interface PhoneView {
  s: CyclingState;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  message: Message | null;
  t: number;          // game ms (what the crash shake and the flicker run on)
}

export const HALF = TRACK_W / 2;

function stamp(c: C, cx: number, cy: number, r: number, colour: (x: number, y: number) => string): void {
  const x0 = Math.floor(cx - r);
  const x1 = Math.ceil(cx + r);
  const y0 = Math.floor(cy - r);
  const y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
      c.fillStyle = colour(x, y);
      c.fillRect(x, y, 1, 1);
    }
  }
}

// How the phone-sized circuit lands on a canvas: the phone's own buffer, or the stage's turned on its side.
export interface Fit {
  w: number;
  h: number;
  k: number; // the scale of the road
  at(x: number, y: number): [number, number];
}
export const PHONE_FIT: Fit = { w: PX_W, h: 320, k: 1, at: (x, y) => [x, y] };

const layers = new WeakMap<Track, Map<number, HTMLCanvasElement>>();

export function trackLayer(tr: Track, fit: Fit): HTMLCanvasElement {
  let m = layers.get(tr);
  if (!m) layers.set(tr, (m = new Map()));
  const key = fit.w * 1000 + fit.h;
  let cv = m.get(key);
  if (!cv) m.set(key, (cv = paintTrack(tr, fit)));
  return cv;
}

export function paintTrack(tr: Track, fit: Fit): HTMLCanvasElement {
  const cv = makeCanvas(fit.w, fit.h);
  const c = artContext(cv);
  const half = HALF * fit.k;
  const at = (i: number): [number, number] => fit.at(tr.x[i]!, tr.y[i]!);
  rect(c, 0, 0, fit.w, fit.h, PAL.grassD);
  const pts = Array.from({ length: tr.len }, (_, i) => i);
  for (const i of pts) stamp(c, ...at(i), half + 1.5, () => PAL.charcoal);
  // kerbs: a red and white ring round each corner, wider the tighter it is
  for (const i of pts) {
    const k = tr.corner[i]!;
    if (k < 0) continue;
    const band = Math.floor(i / 3) % 2 === 0 ? PAL.bad : PAL.white;
    stamp(c, ...at(i), half + 1.5 + (tr.corners[k]!.level * fit.k + 0.5), () => band);
  }
  // the road: grey, and in a corner red (dithered with grey on the gentler ones)
  for (const i of pts) {
    const k = tr.corner[i]!;
    const level = k < 0 ? -1 : tr.corners[k]!.level;
    stamp(c, ...at(i), half, (x, y) => (level < 1 ? PAL.road : level === 1 ? ((x + y) & 1 ? PAL.track : PAL.road) : PAL.track));
  }
  // the start line: a chequered strip across the road, then three chevrons showing the way
  const s0 = trackAt(tr, 0);
  const cs = Math.cos(s0.h);
  const sn = Math.sin(s0.h);
  for (let u = -HALF; u < HALF; u += 2) {
    for (let w = 0; w < 4; w += 2) {
      const [px, py] = fit.at(s0.x - sn * (u + 1) + cs * (w - 1), s0.y + cs * (u + 1) + sn * (w - 1));
      rect(c, px - 1, py - 1, 2, 2, ((u + w) / 2) % 2 === 0 ? PAL.ink : PAL.snow);
    }
  }
  for (const d of [14, 22, 30]) {
    const p = trackAt(tr, d);
    for (let j = -3; j <= 3; j++) {
      const a = -Math.abs(j) * 0.9;
      const [px, py] = fit.at(p.x + Math.cos(p.h) * a - Math.sin(p.h) * j, p.y + Math.sin(p.h) * a + Math.cos(p.h) * j);
      rect(c, px, py, 1, 1, PAL.mist);
    }
  }
  return cv;
}

// The head's top-left for a rider at distance d, `lane` px across and `out` px off the road (a crash).
function headAt(tr: Track, d: number, lane: number, out: number): { x: number; y: number } {
  const p = trackAt(tr, d);
  const off = lane + out;
  return { x: Math.round(p.x - Math.sin(p.h) * off) - 5, y: Math.round(p.y + Math.cos(p.h) * off) - 5 };
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const crashT = s.crashLeft > 0 ? CRASH_MS - s.crashLeft : -1;
  const corner = s.track.corner[Math.floor(((s.dist % s.track.len) + s.track.len) % s.track.len)]!;
  const side = corner >= 0 ? s.track.corners[corner]!.side : 1;
  // a crash slides the rider off the outside of the corner and back, spinning their sparks
  const out = crashT >= 0 ? -side * 10 * Math.sin(Math.PI * Math.min(1, crashT / CRASH_MS)) : 0;
  const h = headAt(s.track, s.dist, 0, out);
  if (s.v > V_MAX * 0.5 && crashT < 0) {
    // a short trail of dashes behind a fast rider
    const n = s.v > V_MAX * 0.85 ? 3 : 2;
    for (let k = 1; k <= n; k++) {
      const p = headAt(s.track, s.dist - 5 - k * 4, 0, 0);
      rect(c, p.x + 4, p.y + 4, 2, 1, PAL.mist);
    }
  }
  const hidden = crashT >= 0 && Math.floor(crashT / 90) % 2 === 1;
  if (!hidden) {
    rect(c, h.x - 1, h.y - 1, 12, 12, s.finished && s.score !== null ? PAL.good : PAL.yellow);
    drawHead(c, h.x, h.y, { character: v.me.character as never, colour: v.me.colour });
  }
  if (crashT >= 0) {
    const a = (crashT / 1000) * 14;
    for (let k = 0; k < 4; k++) {
      const an = a + (k * Math.PI) / 2;
      rect(c, h.x + 5 + Math.cos(an) * 9, h.y + 5 + Math.sin(an) * 9, 2, 2, k % 2 === 0 ? PAL.yellow : PAL.white);
    }
  }
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const shake = s.crashLeft > CRASH_MS - 160 ? (Math.floor(v.t / 40) % 2 === 0 ? 1 : -1) : 0;
  c.save();
  c.translate(shake, 0);
  c.drawImage(trackLayer(s.track, PHONE_FIT), 0, 0);
  for (const r of v.rivals) {
    if (r.finished) continue;
    const h = headAt(s.track, r.d, r.lane, r.crashed ? 7 : 0);
    if (r.crashed && Math.floor(v.t / 90) % 2 === 1) continue;
    drawHead(c, h.x, h.y, { character: r.player.character as never, colour: r.player.colour, ghost: true });
  }
  drawMe(c, v);
  c.restore();
  drawRivalStrip(c, 4, 4, v.rows, v.me.id, { direction: 'lower-wins', gapText: gapLabel });
  const lap = s.finished && s.score !== null && s.score <= 44000 ? `${(s.score / 1000).toFixed(2)}s` : `LAP ${lapOf(s)}/${LAPS}`;
  text(c, lap, 6, 21, { colour: PAL.white, shadow: true });
  if (v.message) text(c, v.message.text, PX_W / 2, 36, { align: 'center', scale: 2, colour: v.message.colour, shadow: true });
}
