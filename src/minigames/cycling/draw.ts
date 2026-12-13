// Bike Race drawing: the side-on view on the 180 x 320 buffer. The rider is near the left third, riding right, and the
// course scrolls under them (one distance unit is one art px). A bend is unmistakable without a word: the far edge of the
// track banks up and the surface turns red with red-and-white kerbs for its length, deeper red and steeper the tighter it
// is, and it comes in from the right edge well before you reach it. Speed shows in the pedalling, the scroll, the speed
// lines and one small bar beside the rider with a tick at the safe speed of the bend you are in or approaching. Rivals
// are dithered ghost riders in three rows, placed by their distance from you. Everything is whole art pixels from the
// palette and a function of the state and the game clock.

import type { MinigamePlayer } from '../types';
import { PAL, PX_W, drawCharacter, rect, shadow, text } from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import { CRASH_MS, LAPS, V_MAX, bendAhead, gapText as gapLabel, lapOf, pedalTime, type Bend, type CyclingState, type Track } from './logic';

type C = CanvasRenderingContext2D;

export interface RivalView {
  player: MinigamePlayer;
  d: number;          // px along the race (laps * lap length)
  crashed: boolean;
  finished: boolean;
  row: number;        // 0 far .. 2 near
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

export const FRONT_X = 60;    // the screen x of the rider's front hub, and of the distance they have ridden
const WALL_TOP = 112;
const TRACK_TOP = 136;
const TRACK_BOT = 238;
const GY = 222;               // the ground under the wheels
const ROW_FEET = [158, 176, 194] as const;
export const BANK = [8, 14, 22] as const; // banking height by bend level, px
const RAMP = 14;              // px over which the banking rises and falls inside a bend
const WARN_PX = 140;          // the speed bar's tick shows a bend this close

const crowdColours = [PAL.pink, PAL.teal, PAL.blue, PAL.yellow, PAL.orange, PAL.mist] as const;
const mod = (a: number, n: number): number => ((a % n) + n) % n;
const hash = (n: number): number => (Math.imul(n ^ 0x9e3779b9, 2654435761) >>> 0) >>> 8;

// The surface colour of a bend by its level: the deeper the red, the tighter.
export function bendColours(level: number): { top: string; face: string; alt: string } {
  return level === 0
    ? { top: PAL.track, face: PAL.track, alt: PAL.track }
    : level === 1
      ? { top: PAL.track, face: PAL.trackD, alt: PAL.trackD }
      : { top: PAL.trackD, face: PAL.bad, alt: PAL.trackD };
}

function bendOf(tr: Track, d: number): { b: Bend | null; wd: number } {
  if (d < 0) return { b: null, wd: 0 };
  const wd = mod(d, tr.len);
  const id = tr.bendIx[Math.floor(wd)]!;
  return { b: id < 0 ? null : tr.bends[id]!, wd };
}

function drawVenue(c: C, tr: Track, dist: number): void {
  // the wall and the crowd behind the track (the crowd scrolls at half speed)
  rect(c, 0, WALL_TOP, PX_W, TRACK_TOP - WALL_TOP, PAL.navy);
  rect(c, 0, WALL_TOP, PX_W, 1, PAL.slate);
  const off = Math.floor(dist * 0.5);
  for (let x = -(off % 4); x < PX_W; x += 4) {
    const h = hash(Math.floor((x + off) / 4));
    if (h % 5 === 0) continue;
    const y = WALL_TOP + 3 + (h % 3) * 6;
    rect(c, x, y, 2, 2, crowdColours[h % crowdColours.length]!);
    rect(c, x, y + 2, 2, 3, PAL.indigo);
  }
  // the track, a column at a time: banking behind the lane, the surface, the kerbs
  for (let x = 0; x < PX_W; x++) {
    const d = dist + x - FRONT_X;
    const { b, wd } = bendOf(tr, d);
    const stripe = Math.floor(wd / 5) % 2 === 0;
    if (!b) {
      rect(c, x, TRACK_TOP - 3, 1, 3, PAL.woodD);
      rect(c, x, TRACK_TOP, 1, TRACK_BOT - TRACK_TOP, PAL.wood);
      rect(c, x, TRACK_BOT, 1, 2, PAL.woodD);
      continue;
    }
    const col = bendColours(b.level);
    const h = Math.round(BANK[b.level] * Math.min(1, Math.min(wd - b.from, b.to - wd) / RAMP));
    if (h > 0) rect(c, x, TRACK_TOP - h, 1, h, col.face);
    rect(c, x, TRACK_TOP - h - 2, 1, 2, stripe ? PAL.bad : PAL.white);
    rect(c, x, TRACK_TOP, 1, TRACK_BOT - TRACK_TOP, b.level === 1 && (x + Math.floor(wd)) % 2 === 0 ? col.alt : col.top);
    rect(c, x, TRACK_BOT, 1, 3, stripe ? PAL.bad : PAL.white);
  }
  // lane dashes under the wheels, every 24 px of road
  for (let d = Math.floor((dist - FRONT_X) / 24) * 24; d < dist + PX_W; d += 24) rect(c, FRONT_X + d - dist, GY + 5, 10, 1, PAL.woodD);
}

// The start/finish banner scrolls past at every lap line (the last one is the finish).
function drawBanners(c: C, tr: Track, dist: number): void {
  for (let k = 0; k <= LAPS; k++) {
    const x = Math.round(FRONT_X + k * tr.len - dist);
    if (x < -28 || x > PX_W + 2) continue;
    for (let y = TRACK_TOP; y < TRACK_BOT; y += 2) for (let j = 0; j < 2; j++) rect(c, x + j * 2, y, 2, 2, ((y - TRACK_TOP) / 2 + j) % 2 === 0 ? PAL.ink : PAL.snow);
    rect(c, x, WALL_TOP - 14, 2, TRACK_TOP - WALL_TOP + 14, PAL.snow);
    for (let j = 0; j < 12; j++) for (let i = 0; i < 2; i++) rect(c, x + 2 + j * 2, WALL_TOP - 14 + i * 3, 2, 3, (i + j) % 2 === 0 ? PAL.ink : PAL.snow);
    if (k === LAPS) rect(c, x, WALL_TOP - 18, 4, 4, PAL.yellow);
  }
}

// Speed lines: streaks along the track that come more often and longer the faster you go.
function drawSpeedLines(c: C, s: CyclingState): void {
  const n = Math.round((s.v / V_MAX) * 12);
  for (let i = 0; i < n; i++) {
    const y = TRACK_TOP + 6 + ((i * 29) % 96);
    const len = 3 + Math.round(s.v / 5);
    const x = mod(i * 47 - Math.floor(s.dist * 1.8), PX_W + 40) - 20;
    rect(c, x, y, len, 1, PAL.mist);
  }
}

function drawRivals(c: C, v: PhoneView): void {
  const order = v.rivals.slice().sort((a, b) => a.row - b.row);
  for (const r of order) {
    const x = Math.round(FRONT_X + (r.d - v.s.dist)) - 13;
    if (x < -24 || x > PX_W + 4) continue;
    if (r.crashed && Math.floor(v.t / 90) % 2 === 1) continue;
    drawCharacter(c, x, ROW_FEET[r.row]!, {
      character: r.player.character as never, colour: r.player.colour, ghost: true, size: 'far', view: 'side',
      anim: r.finished ? 'bikeArmsUp' : r.crashed ? 'bikeSlump' : 'pedal', t: r.crashed ? Math.floor(v.t % 1200) : pedalTime(r.d),
    });
  }
}

function drawMe(c: C, v: PhoneView): void {
  const { s } = v;
  const crashT = s.crashLeft > 0 ? CRASH_MS - s.crashLeft : -1;
  const u = crashT >= 0 ? Math.sin(Math.PI * Math.min(1, crashT / CRASH_MS)) : 0;
  // a crash slides the rider forward and off the racing line, and back
  const x = FRONT_X - 9 + Math.round(u * 26);
  const y = GY + Math.round(u * 12);
  const done = s.finished && s.score !== null && s.score <= 44000;
  const anim = crashT >= 0 ? 'bikeSlump' : done ? 'bikeArmsUp' : s.holding && s.v > 0 ? 'pedalSprint' : 'pedal';
  const t = crashT >= 0 ? crashT : done ? Math.max(0, v.t - s.t) : pedalTime(s.dist);
  const hidden = crashT >= 0 && crashT > CRASH_MS * 0.6 && Math.floor(crashT / 90) % 2 === 1;
  if (crashT >= 0) for (let k = 0; k < 5; k++) rect(c, FRONT_X - 2 + Math.round(((x - FRONT_X + 9) * k) / 5), GY + 4 + Math.round((u * 12 * k) / 5), 6, 1, PAL.snow); // the skid
  shadow(c, x, y + 1, 26);
  if (!hidden) drawCharacter(c, x, y, { character: v.me.character as never, colour: v.me.colour, anim, t, view: 'side' });
  if (crashT >= 0) {
    for (let k = 0; k < 4; k++) {
      const an = (crashT / 1000) * 14 + (k * Math.PI) / 2;
      rect(c, x + 14 + Math.cos(an) * 12, y - 12 + Math.sin(an) * 8, 2, 2, k % 2 === 0 ? PAL.yellow : PAL.white);
    }
  }
}

// The one gauge: how fast you are, green under the tick (the safe speed of the bend you are in or coming to), red over it.
function drawSpeedBar(c: C, s: CyclingState): void {
  const x = 30;
  const h = 44;
  const y0 = GY - h;
  const ahead = bendAhead(s.track, s.dist, Math.min(WARN_PX, LAPS * s.track.len - s.dist));
  rect(c, x - 1, y0 - 1, 7, h + 2, PAL.ink);
  rect(c, x, y0, 5, h, PAL.navy);
  const fill = Math.round((Math.min(V_MAX, s.v) / V_MAX) * h);
  const tick = ahead ? Math.round((ahead.vs / V_MAX) * h) : h + 1;
  const green = Math.min(fill, tick);
  if (green > 0) rect(c, x, GY - green, 5, green, PAL.good);
  if (fill > tick) rect(c, x, GY - fill, 5, fill - tick, PAL.bad);
  if (ahead) rect(c, x - 3, GY - tick, 11, 1, PAL.white);
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  rect(c, 0, 0, PX_W, 320, PAL.night);
  const shake = s.crashLeft > CRASH_MS - 160 ? (Math.floor(v.t / 40) % 2 === 0 ? 1 : -1) : 0;
  c.save();
  c.translate(shake, 0);
  drawVenue(c, s.track, s.dist);
  drawBanners(c, s.track, s.dist);
  drawSpeedLines(c, s);
  drawRivals(c, v);
  drawMe(c, v);
  c.restore();
  if (!s.finished) drawSpeedBar(c, s);
  drawRivalStrip(c, 4, 4, v.rows, v.me.id, { direction: 'lower-wins', gapText: gapLabel });
  const lap = s.finished && s.score !== null && s.score <= 44000 ? `${(s.score / 1000).toFixed(2)}s` : `LAP ${lapOf(s)}/${LAPS}`;
  text(c, lap, 6, 21, { colour: PAL.white, shadow: true });
  if (v.message) text(c, v.message.text, PX_W / 2, 36, { align: 'center', scale: 2, colour: v.message.colour, shadow: true });
}
