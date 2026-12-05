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
  FINAL_BANNER_MS, FLY_SPEED, GEAR_SPEED, PAR_RACE_MS, POSE, POSE_ANIM, RACES, TOP_GEAR, TRACK_M, WINDOW_PERFECT, beatWindow, gapText,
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
  // behind the furthest lane the track is empty: a darker strip, so the lanes read as the racing surface
  rect(c, 0, l.trackTop, PX_W, Math.max(0, l.laneTop - l.trackTop), PAL.trackD);
  // the apron in front of your lane, darker
  rect(c, 0, FEET_Y + LANE_LINE + 1, PX_W, bottom - (FEET_Y + LANE_LINE + 1), PAL.trackD);
  // lane lines: white, one pixel
  for (let k = 0; k <= l.n; k++) rect(c, 0, laneFeet(l, k) + LANE_LINE, PX_W, 1, PAL.snow);
  rect(c, 0, l.laneTop, PX_W, 1, PAL.snow);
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
const LABEL_Y = 44;   // the sky band: above the runners, clear of the lanes
const PROMPT_Y = 112;

// A result word (T5): at 2x in the sky band above your lane, with what it did to the total beneath.
function drawLabel(c: C, l: Label, s: SprintState, now: number): void {
  const age = now - l.at;
  if (age < 0 || age > LABEL_MS) return;
  if (age > LABEL_MS - 300 && Math.floor(age / 100) % 2 === 0) return;
  let y = LABEL_Y;
  l.lines.forEach((line, i) => {
    y += callout(c, 90, y, line, i === 0 ? TONE[l.tone] : PAL.yellow) + 1;
  });
  // The reason for a change to the total, said once, under the word.
  const idle = l.lines[0] === 'FALSE START';
  if (idle) prompt(c, 90, y + 1, 'YOU START 0.5s AFTER THE GUN', PAL.white);
  else {
    const raceTimes = s.times;
    const upto = raceTimes.reduce<number>((n, v, k) => (k <= l.race && v !== null ? n + v : n), 0);
    prompt(c, 90, y + 1, `RACE ${l.race + 1} TIME   TOTAL ${secs(upto)}`, PAL.white);
  }
}

// ---------------------------------------------------------------- the stride meter
const BAR_X = 6;
const BAR_W = 118;
const ZONE_X = 96;              // the beat, in bar px
const HINT_X = 152;              // the demonstration hand taps here, in the meter panel's free right side
const PX_PER_MS = 0.25;          // the marker's speed: ±60 ms is a 30 px zone

function drawFoot(c: C, x: number, y: number, lit: boolean, left: boolean): void {
  const col = lit ? PAL.white : PAL.slate;
  rect(c, x, y, 4, 6, PAL.ink);
  rect(c, x + 1, y + 1, 2, 4, col);
  rect(c, left ? x - 1 : x + 3, y + 5, 2, 2, PAL.ink);
  rect(c, left ? x : x + 3, y + 5, 1, 1, col);
}

function drawMeter(c: C, v: PhoneView): void {
  const { s } = v;
  const r = s.race;
  const t = v.t;
  panel(c, 2, METER_TOP, PX_W - 4, PX_H - METER_TOP - 2);
  text(c, 'STRIDE', BAR_X, METER_TOP + 5, { colour: PAL.mist });
  // flash words, once per beat
  const fl = s.flash;
  if (fl && t - fl.at < 600 && t >= fl.at) {
    const col = fl.tone === 'gold' ? PAL.yellow : fl.tone === 'good' ? PAL.good : PAL.bad;
    text(c, fl.text, ZONE_X, METER_TOP + 5, { align: 'center', colour: col, shadow: true });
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
  text(c, `ON THE BEAT +-${win}MS`, BAR_X, by + bh + 2, { align: 'left', colour: s.k === RACES - 1 ? PAL.yellow : PAL.good });
  const running = v.phase === 'playing' && r.mode === 'run' && r.due !== null;
  const waiting = v.phase !== 'over' && r.mode === 'wait';
  if (running) {
    const mx = ZONE_X + Math.round((t - r.due!) * PX_PER_MS);
    const x = clamp(mx, BAR_X + 2, zr + 2);
    rect(c, x - 1, by - 2, 3, bh + 4, PAL.ink);
    rect(c, x, by - 1, 1, bh + 2, PAL.white);
    if (mx >= zr) rect(c, x, by - 1, 1, bh + 2, PAL.bad);
  } else if (waiting && Math.floor(v.clock / 500) % 2 === 0) {
    // the marker rests at the left, ready
    rect(c, BAR_X + 2, by - 1, 1, bh + 2, PAL.mist);
  }
  // footprints, left then right on every stride
  const next = r.strides % 2;
  drawFoot(c, ZONE_X - 14, by + bh + 12, running && next === 0, true);
  drawFoot(c, ZONE_X + 8, by + bh + 12, running && next === 1, false);
  if (!v.hint) {
  // speed
  const sy = METER_TOP + 50;
  text(c, 'SPEED', BAR_X, sy, { colour: PAL.mist });
  const frac = r.mode === 'run' ? r.v / TOP_SPEED : 0;
  bar(c, 46, sy - 1, 126, 9, frac, v.me.colour);
  rect(c, 46 + 1 + Math.round(((GOOD_SPEED / TOP_SPEED) * 124)), sy, 1, 7, PAL.white);
  }
  // what to do now, every time it applies (also while the hand shows it)
  let word: string | null = null;
  let col: string = PAL.yellow;
  if (v.phase === 'playing') {
    if (r.mode === 'run') word = 'TAP ON THE BEAT';
    else if (r.mode === 'wait' && r.falseStart) { word = 'FALSE START: WAIT'; col = PAL.bad; }
    else if (r.mode === 'wait' && t < s.sched[s.k]!.gun) { word = t < s.sched[s.k]!.set ? 'GET READY' : 'WAIT FOR THE GUN'; col = PAL.white; }
    else if (r.mode === 'wait') word = 'TAP NOW!';
  } else if (v.phase === 'ready') { word = 'WAIT FOR THE GUN'; col = PAL.white; }
  if (v.hint) { word = 'TAP ON THE BEAT'; col = PAL.yellow; }
  if (word) text(c, word, 90, METER_TOP + 62, { align: 'center', colour: col, shadow: true });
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
  parText: string;
}

export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const l = lanesFor(v.nLanes - 1);
  const playing = v.phase === 'playing';
  const gt = v.phase === 'ready' ? v.now : v.t;
  const sched = s.sched[s.k]!;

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
    if (!f.figure) {
      marker(c, x, feet - 4, f.player?.colour ?? PAL.mist);
      continue;
    }
    drawFigure(c, x, feet, f, 'far');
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

  // you, in front
  shadow(c, ME_X, FEET_Y + 1, 14);
  drawCharacter(c, ME_X, FEET_Y, {
    character: v.me.character as never, colour: v.me.colour, anim: POSE_ANIM[v.mePose.pose] ?? 'idle', t: v.mePose.animT, view: 'side',
  });

  // teaching: the gesture hint, over the empty track to the right (nothing runs there before the gun)
  drawMeter(c, v);
  // the hand taps on the meter's green zone, which is what the player taps to (anywhere works)
  if (v.hint) drawGestureHint(c, 'tap-rhythm', HINT_X, METER_TOP + 32, v.clock, undefined, 2);

  // ---- the words in the sky band
  const r = s.race;
  const nextStart = s.k + 1 < RACES ? s.sched[s.k + 1]!.start : null;
  let main: string | null = null;
  let sub: string | null = null;
  if (v.phase === 'ready') {
    const left = Math.max(1, Math.ceil((sched.start - v.now) / 1000));
    main = null;
    sub = `RACE 1 IN ${left}`;
  } else if (v.phase === 'playing' || v.phase === 'over') {
    if (r.mode === 'wait') {
      if (s.t < sched.set) {
        main = 'ON YOUR MARKS';
        sub = 'THEN WAIT FOR THE GUN';
      } else if (s.t < sched.gun) {
        main = 'SET';
        sub = 'WAIT FOR THE GUN';
      } else if (r.falseStart) {
        sub = s.t < sched.gun + FALSE_START_MS ? 'YOU START JUST AFTER THE GUN' : null;
      } else {
        main = s.t - sched.gun < 700 ? 'GO!' : null;
        sub = 'TAP NOW!';
      }
    } else if (r.mode === 'done' && nextStart !== null) {
      const left = Math.max(1, Math.ceil((nextStart - s.t) / 1000));
      sub = `RACE ${s.k + 2} IN ${left}`;
    } else if (r.mode === 'done') {
      sub = 'FINAL RESULT';
    }
    if (s.k === RACES - 1 && s.t - sched.start < FINAL_BANNER_MS && r.mode === 'wait') main = 'FINAL';
  }
  const hasLabel = s.labels.some((lb) => gt - lb.at >= 0 && gt - lb.at <= LABEL_MS);
  if (main && !hasLabel) callout(c, 90, LABEL_Y, main, main === 'GO!' ? PAL.good : PAL.yellow);
  if (s.k === RACES - 1 && main !== 'FINAL' && r.mode === 'wait' && s.t < sched.gun) {
    // the last race is named all through the build-up
    prompt(c, 90, LABEL_Y + 40, 'FINAL RACE', PAL.yellow);
  }
  if (sub) prompt(c, 90, PROMPT_Y, sub, PAL.white);
  if (v.phase !== 'ready') for (const lb of s.labels) drawLabel(c, lb, s, s.t);

  // ---- the HUD and the rival strip (over everything, last)
  rect(c, 0, 0, PX_W, 30, PAL.night);
  text(c, '100 METRES', 4, 2, { colour: PAL.mist });
  const total = secs(s.total);
  text(c, total, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, 'TOTAL', 176 - textWidth(total) - 4, 2, { align: 'right', colour: PAL.mist });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, { direction: 'lower-wins', par: PAR_TOTAL_MS, parText: `${(PAR_TOTAL_MS / 1000).toFixed(0)}s`, gapText, w: 172 });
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
  text(c, `RACE ${s.k + 1} OF ${RACES}`, 42, 22, { colour: PAL.mist });
  if (v.phase !== 'ready') {
    const sinceGun = s.t - sched.gun;
    const left = sched.cutoff - s.t;
    if (r.mode === 'run' && left <= 3000 && left > 0) {
      const flash = Math.floor(v.t / 250) % 2 === 0;
      text(c, `CUT-OFF ${Math.ceil(left / 1000)}`, 176, 22, { align: 'right', colour: flash ? PAL.bad : PAL.white });
    } else {
      const shown = r.mode === 'done' ? (r.timeMs ?? 0) : sinceGun;
      const str = sinceGun < 0 && r.mode !== 'done' ? '--' : secs(shown);
      text(c, str, 176, 22, { align: 'right', colour: PAL.white });
      text(c, 'TIME', 176 - textWidth(str) - 4, 22, { align: 'right', colour: PAL.mist });
    }
  }
  void CUTOFF_MS;
  void parDistance;
  void line;
  void bar;
}
