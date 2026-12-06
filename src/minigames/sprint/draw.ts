// 100 Metres drawing: the phone's broadcast side view (a flat track in shallow perspective, your lane in front, the
// rivals in the lanes behind), its HUD, the stride meter, the teaching and the labels. Everything is whole art
// pixels from the pixel kit's palette (docs/art.md) and a function of the state and the game clock.
//
// Layout (px, 180 x 320): the HUD and rival strip on top (0 to 30); the stands, 50 px with their wall (30 to 80), where
// the big words go; the track (80 to 242), your runner at x = 60, 1 m = 4 px, the camera following you, the lanes
// filling all of it so that every rival and the par runner have one; the stride meter below (244 to 320).

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, bar, drawCharacter, drawGestureHint, drawProp, line, panel, rect, shadow, tag, teamRamp, text, textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  CUTOFF_MS, FINAL_BANNER_MS, FORGIVE_STRIDES, FLY_SPEED, GEAR_SPEED, PAR_RACE_MS, POSE, POSE_ANIM, RACES, TOP_GEAR, TRACK_M, WINDOW_PERFECT, beatWindow, cutoffWarning, gapText,
  type Label, type PoseCode, type RunnerView, type SprintState,
} from './logic';

type C = CanvasRenderingContext2D;

export const PX_PER_M = 4;
export const ME_X = 60;
export const FEET_Y = 226;          // your lane: the runner's feet
const LANE_LINE = 3;                // a lane line sits this far under the feet of the lane it closes
const METER_TOP = 244;

const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

// ---------------------------------------------------------------- the lanes
export interface Lanes {
  n: number;        // lanes behind yours (the par runner and the rivals)
  spacing: number;  // px between the feet of neighbouring lanes
  topFeet: number;  // feet y of the furthest lane
  trackTop: number; // the top of the track, under the stands' wall
  laneTop: number;  // the first lane line (above it the track is empty)
}

export const STANDS_TOP = 30;
export const TRACK_TOP = 80;        // the stands and their wall take 50 px
const WALL_H = 6;
const ROW_A = 33;                   // the big word (2x) in the stands
const ROW_B = 56;                   // the line under it (1x)

// Up to twelve rivals and the par runner: the lanes share the whole track, your lane stays full size.
export function lanesFor(rivals: number): Lanes {
  const n = rivals + 1;
  const spacing = clamp(Math.floor((FEET_Y - (TRACK_TOP + 14)) / n), 4, 22);
  const topFeet = FEET_Y - n * spacing;
  return { n, spacing, topFeet, trackTop: TRACK_TOP, laneTop: topFeet - spacing + LANE_LINE };
}

export const laneFeet = (l: Lanes, lane: number): number => FEET_Y - lane * l.spacing;
// Which edge chip a runner at screen x needs: -1 left, 1 right, 0 none. Within 2 m of the edge of the picture, or beyond it.
export const EDGE_CHIP_PX = 6 + 2 * PX_PER_M;
export const edgeChip = (x: number): -1 | 0 | 1 => (x < EDGE_CHIP_PX ? -1 : x > PX_W - EDGE_CHIP_PX ? 1 : 0);
export const screenX = (d: number, myD: number): number => Math.round(ME_X + (d - myD) * PX_PER_M);

// ---------------------------------------------------------------- the figures
export interface Fig {
  player: MinigamePlayer | null;  // null: the par runner
  lane: number;                   // 1 = the lane behind yours
  d: number;                      // metres
  pose: PoseCode;
  animT: number;
  figure: boolean;                // drawn as a far figure (the six nearest), else as a marker
}

function drawFigure(c: C, x: number, feet: number, f: { player: MinigamePlayer | null; pose: PoseCode; animT: number }, size: 'normal' | 'far'): void {
  const anim = POSE_ANIM[f.pose] ?? 'idle';
  if (f.player === null) {
    shadow(c, x, feet + 1, 8);
    drawCharacter(c, x, feet, { character: 'npc', colour: PAL.mist, anim, t: f.animT, view: 'side', size });
    return;
  }
  shadow(c, x, feet + 1, size === 'far' ? 8 : 14);
  drawCharacter(c, x, feet, { character: f.player.character as never, colour: f.player.colour, anim, t: f.animT, view: 'side', size });
}

// A rival too far or too many to draw as a figure: a block in their colour with an ink outline.
function marker(c: C, x: number, y: number, colour: string): void {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
}

// ---------------------------------------------------------------- the scenery
function drawStands(c: C, l: Lanes, myD: number, final: boolean): void {
  const top = STANDS_TOP;
  const bottom = l.trackTop - WALL_H;
  // the final is run under the lights: a brighter crowd and floodlit tiers
  rect(c, 0, top, PX_W, bottom - top, final ? PAL.indigo : PAL.navy);
  for (let y = top + 3; y < bottom; y += 6) rect(c, 0, y, PX_W, 1, final ? PAL.slate : PAL.indigo);
  // the crowd: sparse dots in the tiers, drifting with the far scenery
  const off = Math.floor(myD * PX_PER_M * 0.25);
  for (let y = top + 5; y < bottom - 1; y += 6) {
    for (let x = 0; x < PX_W; x += 3) {
      const h = ((x + off) * 31 + y * 17) % 11;
      if (h < 3) rect(c, x, y, 2, 2, h === 0 ? PAL.lavender : h === 1 ? PAL.pink : PAL.slate);
    }
  }
  // floodlight posts, drifting by a quarter of the camera
  for (let i = -1; i < 6; i++) {
    const x = (((i * 40 - off) % 240) + 240) % 240 - 20;
    rect(c, x, top, 2, bottom - top, PAL.night);
  }
}

// The advertising boards along the back of the track (every 5 m, two shades) and the foreground rail.
function drawWall(c: C, l: Lanes, myD: number, final: boolean): void {
  const y = l.trackTop - WALL_H;
  const first = Math.floor((myD - ME_X / PX_PER_M) / 5) - 1;
  for (let i = first; i <= first + 12; i++) {
    const x0 = screenX(i * 5, myD);
    rect(c, x0, y, 20, WALL_H, final ? (i % 2 === 0 ? PAL.gold : PAL.orange) : i % 2 === 0 ? PAL.indigo : PAL.slate);
    rect(c, x0, y, 20, 1, final ? PAL.yellow : PAL.lavender);
  }
  rect(c, 0, l.trackTop - 1, PX_W, 1, PAL.ink);
}

function drawTrack(c: C, l: Lanes, myD: number): void {
  const bottom = FEET_Y + LANE_LINE + 4;
  rect(c, 0, l.trackTop, PX_W, bottom - l.trackTop, PAL.track);
  // the apron in front of your lane, darker
  rect(c, 0, FEET_Y + LANE_LINE + 1, PX_W, bottom - (FEET_Y + LANE_LINE + 1), PAL.trackD);
  // lane lines: white, one pixel
  // (a real track has its lanes whether or not anyone is in them: the empty ones go on up to the stands)
  for (let k = 0; laneFeet(l, k) + LANE_LINE > l.trackTop + 2; k++) rect(c, 0, laneFeet(l, k) + LANE_LINE, PX_W, 1, PAL.snow);
  // marks every 2 m along your lane's line: the ground you are covering
  const first = Math.floor((myD - ME_X / PX_PER_M) / 2) - 1;
  for (let i = first; i <= first + 26; i++) {
    const x = screenX(i * 2, myD);
    rect(c, x, FEET_Y + LANE_LINE + 1, 1, 3, PAL.track);
  }
  // the rail in front: distance boards every 10 m
  const railY = bottom;
  rect(c, 0, railY, PX_W, 9, PAL.navy);
  rect(c, 0, railY, PX_W, 1, PAL.slate);
  const firstB = Math.floor((myD - ME_X / PX_PER_M) / 10);
  for (let i = firstB; i <= firstB + 5; i++) {
    const m = i * 10;
    if (m < 0 || m > TRACK_M + 10) continue;
    const x = screenX(m, myD);
    const label = String(m);
    const w = textWidth(label) + 4;
    rect(c, x - Math.floor(w / 2), railY + 1, w, 8, m === TRACK_M ? PAL.yellow : PAL.teal);
    text(c, label, x - Math.floor(textWidth(label) / 2), railY + 1, { colour: PAL.ink });
  }
}

function drawLines(c: C, l: Lanes, myD: number): void {
  const bottom = FEET_Y + LANE_LINE + 4;
  // the start line and the finish line, over every lane
  const sx = screenX(0, myD);
  rect(c, sx - 1, l.trackTop, 2, bottom - l.trackTop, PAL.snow);
  const fx = screenX(TRACK_M, myD);
  for (let y = l.trackTop, i = 0; y < bottom; y += 2, i++) {
    rect(c, fx, y, 2, 2, i % 2 === 0 ? PAL.white : PAL.ink);
    rect(c, fx + 2, y, 2, 2, i % 2 === 0 ? PAL.ink : PAL.white);
  }
  if (fx > -30 && fx < PX_W + 30) tag(c, fx - 14, l.trackTop - 10, 'FINISH', PAL.yellow);
}

function drawBlocks(c: C, l: Lanes, myD: number): void {
  const x = screenX(0, myD);
  for (let k = l.n; k >= 0; k--) drawProp(c, x - 5, laneFeet(l, k) + 1, { kind: 'startingBlocks' });
}

// ---------------------------------------------------------------- text on panels
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): number {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
  return h;
}

function prompt(c: C, cx: number, top: number, str: string, colour: string): void {
  const w = textWidth(str) + 8;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 13);
  text(c, str, x + 4, top + 3, { colour });
}

const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;
const LABEL_MS = 2200;

// The result word (T5): at 2x in the stands over your lane, with what it did to the total beneath it at 1x.
function drawLabel(c: C, l: Label, s: SprintState, now: number): void {
  const age = now - l.at;
  if (age < 0 || age > LABEL_MS) return;
  if (age > LABEL_MS - 300 && Math.floor(age / 100) % 2 === 0) return;
  callout(c, 90, ROW_A, l.lines[0]!, TONE[l.tone]);
  prompt(c, 90, ROW_B, reasonOf(l, s), PAL.white);
}

// What a label did to the total, in words.
function reasonOf(l: Label, s: SprintState): string {
  if (l.lines[0] === 'FALSE START') return 'YOU START 0.5s AFTER THE GUN';
  if (l.lines[0] === 'NO FINISH') return `${l.lines[1]}, COUNTS ${l.lines[2]}`;
  const upto = s.times.reduce<number>((n, v, k) => (k <= l.race && v !== null ? n + v : n), 0);
  return `R${l.race + 1} ${secs(s.times[l.race] ?? 0)}  TOTAL ${secs(upto)}`;
}

// ---------------------------------------------------------------- the stride meter
const BAR_X = 6;
const BAR_W = 118;
const ZONE_X = 96;              // the beat, in bar px
const PX_PER_MS = 0.25;          // the marker's speed: ±60 ms is a 30 px zone
const PAD_X = 168;               // the tap pad: both footprints and, in the demonstration, the hand's target
const PAD_Y = 296;

function drawFoot(c: C, x: number, y: number, lit: boolean, left: boolean): void {
  const col = lit ? PAL.white : PAL.slate;
  rect(c, x, y, 4, 6, PAL.ink);
  rect(c, x + 1, y + 1, 2, 4, col);
  rect(c, left ? x - 1 : x + 3, y + 5, 2, 2, PAL.ink);
  rect(c, left ? x : x + 3, y + 5, 1, 1, col);
}

const BEAT_LIT_MS = 140;

function drawMeter(c: C, v: PhoneView): void {
  const { s } = v;
  const r = s.race;
  const t = v.t;
  panel(c, 2, METER_TOP, PX_W - 4, PX_H - METER_TOP - 2);
  const running = v.phase === 'playing' && r.mode === 'run' && r.due !== null;
  const ready = v.phase === 'ready';
  text(c, 'STRIDE', BAR_X, METER_TOP + 5, { colour: PAL.mist });
  // the gear, and FLYING in top gear (the beat is steady within a gear: the gear is how fast it goes)
  const flying = r.flying && r.mode === 'run';
  const gearWord = flying ? 'FLYING' : `GEAR ${r.gear + 1}`;
  const shifted = running && t - r.shiftAt < 700 && t >= r.shiftAt;
  const gearCol = flying ? (Math.floor(t / 150) % 2 === 0 ? PAL.yellow : PAL.white) : shifted ? (r.shiftDir > 0 ? PAL.good : PAL.bad) : PAL.white;
  text(c, gearWord, 176, METER_TOP + 5, { align: 'right', colour: gearCol, shadow: flying });
  // two slip pips beside the gear: a slip fills one red; the second slip drops the gear and clears them
  if (!ready) {
    const pos = r.strides + r.stumbles;
    const filled = r.mode === 'run' && Number.isFinite(r.failAt) && pos - r.failAt <= FORGIVE_STRIDES ? r.slips : 0;
    const px0 = 176 - textWidth(gearWord) - 4 - 13;
    for (let i = 0; i < 2; i++) {
      rect(c, px0 + i * 7, METER_TOP + 5, 5, 5, PAL.ink);
      rect(c, px0 + i * 7 + 1, METER_TOP + 6, 3, 3, i < filled ? PAL.bad : PAL.slate);
    }
  }
  // flash words, once per beat
  const fl = s.flash;
  if (fl && t - fl.at < 600 && t >= fl.at) {
    const col = fl.tone === 'gold' || fl.tone === 'warn' ? PAL.yellow : fl.tone === 'good' ? PAL.good : PAL.bad;
    text(c, fl.text, ZONE_X - 8, METER_TOP + 5, { align: 'center', colour: col, shadow: true });
  }
  // the bar: a time axis at 4 px per 16 ms, the beat at ZONE_X
  const by = METER_TOP + 15;
  const bh = 13;
  rect(c, BAR_X, by, BAR_W, bh, PAL.ink);
  rect(c, BAR_X + 1, by + 1, BAR_W - 2, bh - 2, PAL.night);
  const win = beatWindow(r.k);
  const zl = ZONE_X - Math.round(win * PX_PER_MS);
  const zr = ZONE_X + Math.round(win * PX_PER_MS);
  rect(c, zl, by + 1, zr - zl, bh - 2, PAL.grassD);
  const pw = Math.round(WINDOW_PERFECT * PX_PER_MS);
  rect(c, ZONE_X - pw, by + 1, pw * 2, bh - 2, PAL.good);
  rect(c, ZONE_X, by + 1, 1, bh - 2, PAL.white);
  // the window, in words that say what it asks (race 2 and 3 are tighter, and say so for the first seconds)
  const tighter = s.k > 0 && v.phase === 'playing' && t - s.sched[s.k]!.start < 7000;
  const freeNow = running && r.freeLeft > 0;
  const lastFlash = s.flash;
  const offBeat = running && !!lastFlash && lastFlash.tone === 'bad' && t - lastFlash.at >= 0 && t - lastFlash.at < 1200;
  const smaller = s.k === RACES - 1 ? 'FINAL: SMALLER WINDOW' : 'SMALLER WINDOW';
  const info = ready || !s.strideEver ? 'TAP WHEN THE MARK' : freeNow ? (r.freeDir < 0 ? 'SLOWER BEAT' : 'NEW BEAT') : offBeat ? 'OFF THE BEAT' : tighter ? smaller : 'ON THE BEAT';
  const infoCol = ready || !s.strideEver || freeNow ? PAL.yellow : offBeat ? PAL.bad : tighter || s.k === RACES - 1 ? PAL.yellow : PAL.good;
  text(c, info, BAR_X, by + bh + 2, { align: 'left', colour: infoCol });
  if (ready || !s.strideEver) text(c, 'HITS THE LINE', BAR_X, by + bh + 10, { align: 'left', colour: PAL.yellow });
  // a slip on a free stride is said to be free: yellow FREE under the new-beat note, never a red word and no pip
  else if (freeNow && lastFlash && lastFlash.text === 'FREE' && t - lastFlash.at >= 0 && t - lastFlash.at < 1200) {
    text(c, 'FREE', BAR_X, by + bh + 10, { align: 'left', colour: PAL.yellow });
  }
  // the marker, and in the countdown a demonstration of it: the mark runs to the line and the feet light
  let beatLit = false;
  if (running) {
    const mx = ZONE_X + Math.round((t - r.due!) * PX_PER_MS);
    const x = clamp(mx, BAR_X + 2, zr + 2);
    rect(c, x - 1, by - 2, 3, bh + 4, PAL.ink);
    rect(c, x, by - 1, 1, bh + 2, PAL.white);
    if (mx >= zr) rect(c, x, by - 1, 1, bh + 2, PAL.bad);
    // both footprints light as each beat goes by
    beatLit = (r.lastBeat !== null && t - r.lastBeat >= 0 && t - r.lastBeat < BEAT_LIT_MS) || Math.abs(t - r.due!) < 40;
  } else if (ready || (v.phase === 'playing' && r.mode === 'wait')) {
    // a demonstration: the mark travels the bar and reaches the line on a 1.2 s loop
    const phase = (v.clock % 1200) / 1; // ms into the loop
    const toLine = 384 - phase;
    const mx = ZONE_X - Math.round(toLine * PX_PER_MS);
    if (phase < 384) {
      const x = clamp(mx, BAR_X + 2, zr);
      rect(c, x - 1, by - 2, 3, bh + 4, PAL.ink);
      rect(c, x, by - 1, 1, bh + 2, PAL.white);
    } else if (phase < 384 + BEAT_LIT_MS) {
      rect(c, ZONE_X - 1, by - 2, 3, bh + 4, PAL.ink);
      rect(c, ZONE_X, by - 1, 1, bh + 2, PAL.white);
      beatLit = true;
    } else rect(c, BAR_X + 2, by - 1, 1, bh + 2, PAL.mist);
  }
  // the tap pad: both footprints, lit on every beat; the hand in the demonstration presses on it
  drawFoot(c, PAD_X - 11, PAD_Y - 2, beatLit, true);
  drawFoot(c, PAD_X + 6, PAD_Y - 2, beatLit, false);
  // speed, with a tick at each gear's target and the flying one
  const sy = METER_TOP + 50;
  if (ready) {
    // the gear rule, in the countdown (the speed bar has nothing to show yet)
    text(c, '3 ON THE BEAT = FASTER', BAR_X, sy, { colour: PAL.good });
    text(c, 'NO TAP OR OFF BEAT = SLIP', BAR_X, sy + 8, { colour: PAL.white });
    text(c, '2 SLIPS = SLOWER', BAR_X, sy + 16, { colour: PAL.bad });
  } else {
    text(c, 'SPEED', BAR_X, sy, { colour: PAL.mist });
    const frac = r.mode === 'run' ? r.v / FLY_SPEED : 0;
    const sx0 = 40;
    const sw = 84;
    bar(c, sx0, sy - 1, sw, 9, Math.min(1, frac), v.me.colour);
    for (let g = 1; g <= TOP_GEAR; g++) rect(c, sx0 + 1 + Math.round((GEAR_SPEED[g]! / FLY_SPEED) * (sw - 2)), sy, 1, 7, PAL.white);
  }
  // what to do now, every time it applies (also while the hand shows it)
  let word: string | null = null;
  let col: string = PAL.yellow;
  if (v.phase === 'playing') {
    if (r.mode === 'run') word = offBeat ? null : 'TAP ON THE BEAT'; // the red OFF THE BEAT line says what to do instead
    else if (r.mode === 'wait' && r.falseStart) { word = 'FALSE START: WAIT'; col = PAL.bad; }
    else if (r.mode === 'wait' && t < s.sched[s.k]!.gun) { word = 'NOT YET: WAIT FOR THE GUN'; col = PAL.white; }
    else if (r.mode === 'wait') word = 'TAP NOW!';
  }
  if (v.hint && !ready && !offBeat && !(v.phase === 'playing' && r.mode === 'wait' && !r.falseStart && t < s.sched[s.k]!.gun)) { word = 'TAP ON THE BEAT'; col = PAL.yellow; }
  if (word) text(c, word, BAR_X, METER_TOP + 62, { align: 'left', colour: col, shadow: true });
}

// ---------------------------------------------------------------- the whole phone screen
const PX_H = 320;

export interface PhoneView {
  s: SprintState;
  t: number;                 // the frame's game time (0 in the ready state)
  now: number;               // ctx.now(): negative before go
  clock: number;             // a clock that runs in the countdown too (the hand, the blinking)
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  figs: Fig[];               // every rival and the par runner
  myD: number;
  mePose: RunnerView;
  hint: boolean;
  nLanes: number;
  projMs: number | null;     // your projected race time, from your own pace (null: nothing to go on yet)
  hudTitle: string;          // what the strip's numbers are: PROJECTED, TOTALS, ...
  stripPar: number;          // the par the strip shows a solo player: one race's, or the races run so far
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const l = lanesFor(v.nLanes - 1);
  const playing = v.phase === 'playing';
  const gt = v.phase === 'ready' ? v.now : v.t;
  const sched = s.sched[s.k]!;
  const r0 = s.race;

  drawStands(c, l, v.myD, s.k === RACES - 1);
  drawWall(c, l, v.myD, s.k === RACES - 1);
  drawTrack(c, l, v.myD);
  drawLines(c, l, v.myD);
  drawBlocks(c, l, v.myD);

  // the starter's flash at the start line, as the gun goes
  if (v.phase !== 'ready' && s.t >= sched.gun && s.t - sched.gun < 300) {
    const x = screenX(0, v.myD) - 12;
    const y = l.trackTop - WALL_H - 6;
    const step = Math.floor((s.t - sched.gun) / 100);
    const r = 5 - step;
    rect(c, x - r, y, r * 2 + 1, 1, PAL.yellow);
    rect(c, x, y - r, 1, r * 2 + 1, PAL.yellow);
    rect(c, x - 1, y - 1, 3, 3, PAL.white);
  }

  // rivals and the par runner, the furthest lane first; your lane last
  const figs = [...v.figs].sort((a, b) => b.lane - a.lane);
  const tags: Array<{ x: number; y: number; label: string; colour: string }> = [];
  // initials on the three rivals nearest to you; the par runner always says so
  const named = new Set(
    v.figs
      .filter((f) => f.player && f.figure)
      .sort((a, b) => Math.abs(a.d - v.myD) - Math.abs(b.d - v.myD))
      .slice(0, 3)
      .map((f) => f.player!.id),
  );
  for (const f of figs) {
    const feet = laneFeet(l, f.lane);
    const x = screenX(f.d, v.myD);
    const off = x < 6 ? -1 : x > PX_W - 6 ? 1 : 0;
    const name = f.player ? initial(f.player) : 'PAR';
    const colour = f.player ? teamRamp(f.player.colour).mid : PAL.mist;
    if (off !== 0) {
      // off the screen: an edge marker with the initial, in their lane
      tags.push({ x: off < 0 ? 0 : PX_W - textWidth(name) - 4, y: feet - 10, label: name, colour });
      continue;
    }
    // within 2 m of the edge (8 px) a runner is half out of the picture: an edge chip says who, whatever else is drawn
    const nearEdge = edgeChip(x);
    if (nearEdge !== 0) tags.push({ x: nearEdge < 0 ? 0 : PX_W - textWidth(name) - 4, y: feet - 10, label: name, colour });
    if (!f.figure) {
      marker(c, x, feet - 4, f.player?.colour ?? PAL.mist);
      continue;
    }
    drawFigure(c, x, feet, f, 'far');
    if (nearEdge !== 0) continue;
    if (f.player && !named.has(f.player.id)) continue;
    tags.push({ x: x - Math.floor((textWidth(name) + 4) / 2), y: feet - 24, label: name === 'PAR' ? `PAR ${(PAR_RACE_MS / 1000).toFixed(0)}s` : name, colour });
  }
  // Tags keep clear of each other and of your own figure: the nearest lanes win.
  const taken: Array<[number, number, number, number]> = [[ME_X - 12, FEET_Y - 34, ME_X + 12, FEET_Y]];
  for (const t of tags.reverse()) {
    const w = textWidth(t.label) + 4;
    const box: [number, number, number, number] = [t.x, t.y, t.x + w, t.y + 9];
    if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
    taken.push(box);
    tag(c, t.x, t.y, t.label, t.colour);
  }

  // the reaction time of a good start, by the blocks, for a second
  if (playing && r0.mode === 'run' && !r0.falseStart && r0.reaction !== null && r0.startAt !== null && s.t - r0.startAt >= 0 && s.t - r0.startAt < 1000) {
    text(c, `REACTION ${(Math.max(0, r0.reaction) / 1000).toFixed(2)}`, ME_X + 16, FEET_Y - 22, { colour: PAL.white, shadow: true });
  }
  // you, in front
  shadow(c, ME_X, FEET_Y + 1, 14);
  drawCharacter(c, ME_X, FEET_Y, {
    character: v.me.character as never, colour: v.me.colour, anim: POSE_ANIM[v.mePose.pose] ?? 'idle', t: v.mePose.animT, view: 'side',
  });

  // the stride meter, and in it the demonstration: the hand presses on the pad (both footprints), where the player taps
  drawMeter(c, v);
  if (v.hint) drawGestureHint(c, 'tap-rhythm', PAD_X, PAD_Y + 4, v.clock, undefined, 1);

  // ---- the words in the stands: the big one (2x) and the line under it (1x). Never over the lanes.
  const r = s.race;
  const nextStart = s.k + 1 < RACES ? s.sched[s.k + 1]!.start : null;
  const hasLabel = playing && s.labels.some((lb) => s.t - lb.at >= 0 && s.t - lb.at <= LABEL_MS);
  let main: string | null = null;
  let mainCol: string = PAL.yellow;
  let sub: string | null = null;
  if (v.phase === 'ready') {
    main = 'GET READY'; // the kit counts 3, 2, 1: one number on the screen at a time
    sub = `FINISH INSIDE ${CUTOFF_MS / 1000} S`;
  } else {
    if (r.mode === 'wait') {
      const final = s.k === RACES - 1;
      if (s.t < sched.set) {
        main = final && s.t - sched.start < FINAL_BANNER_MS ? 'FINAL' : 'ON YOUR MARKS';
        sub = final ? 'FINAL: SMALLER WINDOW' : s.k > 0 ? 'SMALLER WINDOW' : 'THEN WAIT FOR THE GUN';
      } else if (s.t < sched.gun) {
        main = 'SET';
        sub = final ? 'FINAL RACE' : 'WAIT FOR THE GUN';
      } else if (!r.falseStart) {
        main = s.t - sched.gun < 700 ? 'GO!' : null;
        mainCol = PAL.good;
        sub = 'TAP NOW!';
      }
    } else if (r.mode === 'run') {
      // a note about the stride, said once where it happens: FLYING, the gear changes
      if (r.flyEvent && s.t - r.flyAt < 1500 && s.t >= r.flyAt) sub = r.flyEvent === 'on' ? 'FLYING! KEEP IT PERFECT' : 'FLYING LOST';
      else if (s.t - r.shiftAt < 1200 && s.t >= r.shiftAt) {
        // one banner at a time: a newer MISSED or STUMBLE replaces the shift note at once
        const fl = s.flash;
        sub = fl && fl.tone === 'bad' && fl.at > r.shiftAt && s.t - fl.at < 1200 && s.t >= fl.at ? fl.text : r.shiftDir > 0 ? `SHIFT UP: GEAR ${r.gear + 1}` : 'DOWN A GEAR';
      }
    } else if (r.mode === 'done') {
      if (nextStart !== null) main = `RACE ${s.k + 2} IN ${Math.max(1, Math.ceil((nextStart - s.t) / 1000))}`;
      else main = 'FINAL RESULT';
      const upto = s.times.reduce<number>((n, x, k) => (k <= s.k && x !== null ? n + x : n), 0);
      sub = `R${s.k + 1} ${secs(r.timeMs ?? 0)}  TOTAL ${secs(upto)}`;
    }
  }
  if (hasLabel) {
    for (const lb of s.labels) drawLabel(c, lb, s, s.t);
  } else {
    if (main) callout(c, 90, ROW_A, main, main === 'GO!' ? PAL.good : mainCol);
    if (sub) prompt(c, 90, ROW_B, sub, sub.startsWith('FLYING!') ? PAL.yellow : sub === 'FLYING LOST' || sub === 'DOWN A GEAR' || sub === 'MISSED' || sub === 'STUMBLE' ? PAL.bad : PAL.white);
  }

  // ---- the HUD and the rival strip (over everything, last)
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, v.hudTitle, 4, 2, { colour: PAL.mist });
  const total = secs(s.total);
  text(c, total, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, 'DONE', 176 - textWidth(total) - 4, 2, { align: 'right', colour: PAL.mist });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'lower-wins', par: v.stripPar, parText: (v.stripPar / 1000).toFixed(1), gapText, w: 172, tieWithin: 'text' });
  // race pips, then the clock
  for (let i = 0; i < RACES; i++) {
    const x = 4 + i * 12;
    const y = 22;
    const ms = s.times[i];
    rect(c, x, y, 10, 6, PAL.ink);
    const fill =
      ms !== null && ms !== undefined ? (s.dnfs[i] ? PAL.bad : ms <= PAR_RACE_MS ? PAL.good : ms <= PAR_RACE_MS + 1500 ? PAL.orange : PAL.bad)
      : i === s.k && playing ? (Math.floor(v.t / 400) % 2 === 0 ? PAL.yellow : PAL.white)
      : PAL.slate;
    rect(c, x + 1, y + 1, 8, 4, fill);
  }
  const cutoffWarn = v.phase !== 'ready' && r.mode === 'run' && cutoffWarning(sched.cutoff - s.t, v.projMs);
  if (!cutoffWarn) text(c, `RACE ${s.k + 1} OF ${RACES}`, 42, 22, { colour: PAL.mist }); // the cut-off words need the room
  if (v.phase !== 'ready') {
    const sinceGun = s.t - sched.gun;
    const left = sched.cutoff - s.t;
    if (cutoffWarn) {
      text(c, `CUT-OFF IN ${Math.ceil(left / 1000)}`, 176, 22, { align: 'right', colour: PAL.orange });
    } else {
      const shown = r.mode === 'done' ? (r.timeMs ?? 0) : sinceGun;
      const str = sinceGun < 0 && r.mode !== 'done' ? '--' : secs(shown);
      text(c, str, 176, 22, { align: 'right', colour: PAL.white });
      text(c, 'TIME', 176 - textWidth(str) - 4, 22, { align: 'right', colour: PAL.mist });
    }
  }
  void line;
}
