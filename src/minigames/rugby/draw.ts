// Breakaway drawing: the phone's pitch (a fixed camera behind the runner, scrolling with him), the figures, the
// labels and the teaching, and the stage's side-on world. Everything is in whole art pixels from the pixel kit's
// palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// The phone's camera is orthographic: every figure is `normal` size wherever it is. Logic units are 2 per px.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, circle, drawCharacter, drawGestureHint, drawHead, drawProp, panel, rect, shadow, teamRamp, text,
  textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  ATTACK_LEN, FIELD_L, FIELD_R, FORM_MS, LANE_LEN, rivalRise, START_X,
  nearTouch, totalGround, pickedOut, poseName, triesWord, viewBack, metresOf,
  SKID_FROM, SKID_STEPS, swerveSlow, GETUP_AT_MS, DIVE_MS, BUMP_MS, BUMP_LATE_MS, RECYCLE_MS, TRY_PAUSE_MS, STEP_MS, type Defender, type Label, type PoseName, type RugbyState,
} from './logic';

type C = CanvasRenderingContext2D;

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();

// ---------------------------------------------------------------- the phone's layout (px)
export const RUNNER_FEET = 235;  // y 470 u
export const PITCH_TOP = 24;
const PX_L = FIELD_L / 2;        // the touchlines
const PX_R = FIELD_R / 2;
const BAND = 150;                // a stripe is 5 m
const DEMO_MS = 2000;            // the countdown demo's loop
const FOE = PAL.charcoal;        // the generic opponent's kit

const wx = (u: number): number => Math.round(u / 2);
// Feet y in px of something `worldY` units up the attack, with the camera at `cam`.
const wy = (worldY: number, cam: number): number => Math.round(RUNNER_FEET - (worldY - cam) / 2);

// ---------------------------------------------------------------- the pitch
function drawPitch(c: C, cam: number, warnSide: -1 | 0 | 1, now: number): void {
  rect(c, 0, PITCH_TOP, PX_W, 320 - PITCH_TOP, PAL.night);
  // stripes of 5 m, in two flat tones; the in-goal is darker
  const k0 = Math.floor((cam - (320 - RUNNER_FEET) * 2) / BAND) - 1;
  const k1 = Math.ceil((cam + (RUNNER_FEET - PITCH_TOP) * 2) / BAND) + 1;
  for (let k = k0; k <= k1; k++) {
    const top = wy((k + 1) * BAND, cam);
    const bottom = wy(k * BAND, cam);
    const inGoal = k * BAND >= ATTACK_LEN;
    rect(c, PX_L, top, PX_R - PX_L, bottom - top, inGoal ? PAL.grassD : k % 2 === 0 ? PAL.grass : PAL.grassD);
  }
  // lines every 10 m, the try line thicker
  for (let m = 0; m <= 5; m++) {
    const wyU = m * 2 * BAND;
    const y = wy(wyU, cam);
    if (y < PITCH_TOP - 2 || y > 322) continue;
    const isTry = wyU >= ATTACK_LEN;
    if (wyU > ATTACK_LEN) continue;
    rect(c, PX_L, y - (isTry ? 1 : 0), PX_R - PX_L, isTry ? 2 : 1, PAL.white);
  }
  // the touchlines, solid; the near one flashes red when he is close to it
  const flash = Math.floor(now / 200) % 2 === 0;
  rect(c, PX_L - 1, PITCH_TOP, 1, 320 - PITCH_TOP, warnSide < 0 && flash ? PAL.bad : PAL.white);
  rect(c, PX_R, PITCH_TOP, 1, 320 - PITCH_TOP, warnSide > 0 && flash ? PAL.bad : PAL.white);
  if (warnSide < 0) rect(c, PX_L - 2, PITCH_TOP, 1, 320 - PITCH_TOP, PAL.bad);
  if (warnSide > 0) rect(c, PX_R + 1, PITCH_TOP, 1, 320 - PITCH_TOP, PAL.bad);
  // the posts stand on the try line
  const ty = wy(ATTACK_LEN, cam);
  if (ty > PITCH_TOP - 2 && ty < 340 && cam <= ATTACK_LEN + 1) {
    for (const px of [START_X / 2 - 16, START_X / 2 + 16]) {
      rect(c, px - 1, ty - 22, 3, 22, PAL.ink);
      rect(c, px, ty - 21, 1, 21, PAL.white);
    }
    rect(c, START_X / 2 - 17, ty - 12, 35, 3, PAL.ink);
    rect(c, START_X / 2 - 16, ty - 11, 33, 1, PAL.white);
  }
}

// ---------------------------------------------------------------- figures
export interface RivalView {
  player: MinigamePlayer;
  x: number;          // lateral place, u
  dLine: number;      // distance to the line, u
  tries: number;      // tries so far (placed by total ground)
  total: number;      // ground made altogether, u
  gap: string;        // for an edge marker: how far ahead (+1 TRY, +12 m) or ''
  code: number;       // pose code (ghost)
  poseT: number;      // ms since the pose changed
  kind: 'figure' | 'marker' | 'edge';
  near: number;       // 0 = nearest to the runner on screen
}

export interface PhoneView {
  s: RugbyState;
  t: number;               // the frame's game time (f.t; 0 in the ready state)
  clock: number;           // a clock that runs in the countdown too, for the hand and the figures
  phase: 'ready' | 'playing' | 'over';
  overMs: number;
  me: MinigamePlayer;
  rows: RivalRow[];
  rivals: RivalView[];
  hint: boolean;           // the hand and DRAG ACROSS (until the first sidestep)
  solo: boolean;
  readyMs: number;         // wall ms since the countdown began (0 from go): the demo loops and the two lines take turns
  untilGo: number;         // in the countdown: ms to go on the synced clock (0 when unknown or after go): the kick lands then
}

interface Item {
  y: number;          // feet y (draw order: lower on screen is nearer, drawn later)
  draw(): void;
}

function figure(c: C, x: number, y: number, o: Parameters<typeof drawCharacter>[3]): void {
  shadow(c, x, y + 1, 14);
  drawCharacter(c, x, y, o);
}

// The opponents: plain charcoal kit, bare heads.
function foeFigure(c: C, x: number, y: number, o: Omit<Parameters<typeof drawCharacter>[3], 'character' | 'colour' | 'bare'>): void {
  figure(c, x, y, { ...o, character: 'npc', colour: FOE, bare: true });
}

const marker = (c: C, x: number, y: number, colour: string): void => {
  rect(c, x - 2, y - 2, 5, 5, PAL.ink);
  rect(c, x - 1, y - 1, 3, 3, teamRamp(colour).mid);
};

// A small chevron over the head of the defender who has picked him out: mist while he tracks, red once he has committed.
function chevron(c: C, x: number, y: number, red: boolean): void {
  const fill = red ? PAL.bad : PAL.mist;
  rect(c, x - 4, y - 1, 9, 2, PAL.ink);
  rect(c, x - 3, y + 1, 7, 1, PAL.ink);
  rect(c, x - 2, y + 2, 5, 1, PAL.ink);
  rect(c, x - 1, y + 3, 3, 1, PAL.ink);
  rect(c, x, y + 4, 1, 1, PAL.ink);
  rect(c, x - 3, y, 7, 1, fill);
  rect(c, x - 2, y + 1, 5, 1, fill);
  rect(c, x - 1, y + 2, 3, 1, fill);
  rect(c, x, y + 3, 1, 1, fill);
}

// The lane a committed defender shows: a red strip on the grass, LANE_LEN long, along the heading he has committed to
// (from his feet towards where the runner was going). Drawn under every figure.
function drawLane(c: C, d: Defender, cam: number): void {
  const x0 = wx(d.x);
  const y0 = wy(d.y, cam);
  const len = LANE_LEN / 2;
  const sx = Math.sin(d.a);
  const sy = Math.cos(d.a); // screen down is towards the runner
  for (let k = 0; k <= len; k++) {
    const px = Math.round(x0 + sx * k);
    const py = Math.round(y0 + sy * k);
    rect(c, px - 4, py - 1, 9, 3, PAL.ink);
  }
  for (let k = 0; k <= len; k++) {
    const px = Math.round(x0 + sx * k);
    const py = Math.round(y0 + sy * k);
    rect(c, px - 3, py, 7, 1, PAL.bad);
  }
}

function drawDefender(c: C, d: Defender, cam: number, v: PhoneView, running: boolean, off = { x: 0, y: 0 }): void {
  const x = wx(d.x) + off.x;
  const y = wy(d.y, cam) + off.y;
  const forming = v.s.t - d.born < FORM_MS && v.phase !== 'ready';
  const go = running && !d.fixed && !d.passed;
  // committed: he crouches into the start of his tackle (held until he arrives)
  if (d.committed && !d.passed && v.phase !== 'ready') {
    foeFigure(c, x, y, { anim: 'tackleLunge', t: Math.min(100, Math.max(0, v.s.t - (d.commitAt ?? v.s.t))), view: 'front' });
    return;
  }
  foeFigure(c, x, y, {
    anim: go || d.passed ? 'run' : 'defendSet', t: v.clock + d.id * 53, view: 'front',
    ...(forming ? { ghost: true as const } : {}),
  });
}

export function runnerAnim(s: RugbyState, now: number, phase: 'ready' | 'playing' | 'over'): { anim: PoseName; t: number } {
  if (phase === 'ready') return { anim: 'carryIdle', t: now };
  const since = now - s.modeAt;
  switch (s.mode) {
    case 'recycle': return since < GETUP_AT_MS ? { anim: 'tackled', t: since } : { anim: 'getUp', t: since - GETUP_AT_MS };
    case 'try': return since < DIVE_MS ? { anim: 'tryDive', t: since } : { anim: 'cheer', t: since - DIVE_MS };
    case 'over': return s.tries > 0 ? { anim: 'cheer', t: since } : { anim: 'slump', t: since };
    default: {
      if (s.vxs > 140) return { anim: 'sidestepRight', t: now };
      if (s.vxs < -140) return { anim: 'sidestepLeft', t: now };
      return { anim: 'carryRun', t: now };
    }
  }
}


// ---------------------------------------------------------------- the kick to the runner (every restart)
// The ball comes in from behind him (the bottom of the picture) in an arc with its shadow, and he catches it as the pause
// ends. All of it is a function of the state and the clock; no pause is lengthened.
const KICK_FLIGHT_MS = 480;
const KICK_CATCH_MS = 120;
const RECYCLE_KICK_AT = RECYCLE_MS - KICK_CATCH_MS - 560; // the flight takes 560 ms here: the tackled man is up by then
const TRY_CUT_MS = TRY_PAUSE_MS - KICK_CATCH_MS - 380;     // the picture cuts to the restart; the flight takes 380 ms

interface Kick {
  p: number;     // 0..1 in flight, -1 otherwise
  has: boolean;  // the ball is in his arms
  hop: number;   // 0..1 across the catch, else -1
  cut: boolean;  // after a try: the picture is already at the restart
}

const HELD: Kick = { p: -1, has: true, hop: -1, cut: false };

function kickOf(v: PhoneView, now: number): Kick {
  const s = v.s;
  const fly = (e: number, start: number, flight: number): Kick => {
    if (e < start) return { p: -1, has: false, hop: -1, cut: false };
    if (e < start + flight) return { p: (e - start) / flight, has: false, hop: -1, cut: false };
    return { p: -1, has: true, hop: Math.min(1, (e - start - flight) / KICK_CATCH_MS), cut: false };
  };
  if (v.phase === 'ready') {
    const u = v.untilGo;
    if (u <= 0) return HELD;
    return fly(KICK_FLIGHT_MS + KICK_CATCH_MS - u, 0, KICK_FLIGHT_MS);
  }
  if (v.phase !== 'playing') return HELD;
  const e = now - s.modeAt;
  if (s.mode === 'recycle') return fly(e, RECYCLE_KICK_AT, RECYCLE_MS - KICK_CATCH_MS - RECYCLE_KICK_AT);
  if (s.mode === 'try') {
    if (e < TRY_CUT_MS) return HELD;
    const k = fly(e, TRY_CUT_MS, TRY_PAUSE_MS - KICK_CATCH_MS - TRY_CUT_MS);
    return { ...k, cut: true };
  }
  return HELD;
}

// The ball in the air: its shadow runs along the grass, the ball rises over it and spins end over end.
function drawKick(c: C, rx: number, p: number): void {
  const x = Math.round(rx - 36 * (1 - p));
  const ground = Math.round(326 + (RUNNER_FEET - 1 - 326) * p);
  const h = Math.round(64 * 4 * p * (1 - p) + 17 * p);
  shadow(c, x, ground, h > 40 ? 4 : h > 16 ? 6 : 8);
  drawProp(c, x, ground - h - 3, { kind: 'rugbyBall', dir: Math.floor(p * 18) % 16, size: 7 });
}

// ---------------------------------------------------------------- the bump
// BUMPED has no word on the phone any more: the picture says it. A white burst where they meet, the runner white for a
// moment, the screen shaking, the defender knocked away, and for as long as the slow lasts a staggering runner with
// dizzy specks and a dull, short trail.
const SHAKE: ReadonlyArray<readonly [number, number]> = [[2, 0], [-2, 1], [2, -1], [-1, 1], [1, 0], [-1, 0], [1, 0]];
const SPOKES: ReadonlyArray<readonly [number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
const BURST_MS = 200;
const FLASH_MS = 2.4 * STEP_MS; // two frames
const BOUNCE_MS = 280;

interface Bump {
  age: number;               // ms since the bump frame
  slowed: boolean;
  by: Defender | null;       // the defender who bumped him (nearest of those who have)
}

function bumpOf(s: RugbyState, now: number, active: boolean): Bump | null {
  if (!active || s.mode !== 'run' || now >= s.bumpUntil) return null;
  const age = now - (s.bumpUntil - (s.attack >= 3 ? BUMP_LATE_MS : BUMP_MS));
  let by: Defender | null = null;
  let best = Infinity;
  for (const d of s.defenders) {
    const dist = Math.hypot(d.x - s.x, d.y - s.y);
    if (d.bumped && dist < best) { best = dist; by = d; }
  }
  return { age, slowed: true, by };
}

let flashCv: HTMLCanvasElement | null = null;
// The figure as one flat white shape (the flash on the bump frame).
function whiteFigure(c: C, x: number, y: number, o: Parameters<typeof drawCharacter>[3]): void {
  if (typeof document === 'undefined') { drawCharacter(c, x, y, o); return; }
  if (!flashCv) {
    flashCv = document.createElement('canvas');
    flashCv.width = 64;
    flashCv.height = 64;
  }
  const g = flashCv.getContext('2d');
  if (!g) { drawCharacter(c, x, y, o); return; }
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, 64, 64);
  drawCharacter(g, 32, 47, o);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = PAL.white;
  g.fillRect(0, 0, 64, 64);
  const smooth = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = false;
  c.drawImage(flashCv, Math.round(x) - 32, Math.round(y) - 47);
  c.imageSmoothingEnabled = smooth;
}

function drawBurst(c: C, cx: number, cy: number, age: number): void {
  if (age < 0 || age >= BURST_MS) return;
  const k = age / BURST_MS;
  if (age < 70) {
    const r = 3 + Math.round(k * 6);
    rect(c, cx - r - 1, cy - r - 1, 2 * r + 3, 2 * r + 3, PAL.ink);
    rect(c, cx - r, cy - r, 2 * r + 1, 2 * r + 1, PAL.white);
  }
  const r0 = 4 + Math.round(k * 9);
  for (const [dx, dy] of SPOKES) {
    const f = dx !== 0 && dy !== 0 ? 0.75 : 1;
    for (let r = r0; r < r0 + 4; r++) {
      const px = cx + Math.round(dx * r * f);
      const py = cy + Math.round(dy * r * f);
      rect(c, px - 1, py - 1, 3, 3, PAL.ink);
    }
    for (let r = r0; r < r0 + 4; r++) rect(c, cx + Math.round(dx * r * f), cy + Math.round(dy * r * f), 2, 2, PAL.white);
  }
}

// Specks circling the head and a dull puff trail behind his feet, for as long as he is slowed.
function drawSlowed(c: C, rx: number, now: number): void {
  const head = RUNNER_FEET - 33;
  for (let k = 0; k < 3; k++) {
    const a = now / 130 + (k * 2 * Math.PI) / 3;
    const px = rx + Math.round(Math.cos(a) * 9);
    const py = head + Math.round(Math.sin(a) * 3);
    rect(c, px - 1, py - 1, 4, 4, PAL.ink);
    rect(c, px, py, 2, 2, k === 0 ? PAL.yellow : PAL.white);
  }
  for (let k = 0; k < 2; k++) { // sweat flung off him
    const ph = ((now / 90 + k * 4) % 8);
    const px = rx + (k === 0 ? -9 : 9) + (k === 0 ? -1 : 1) * Math.round(ph / 3);
    rect(c, px, head + 6 + Math.round(ph), 1, 2, PAL.water);
  }
  for (let k = 0; k < 3; k++) { // a dull trail, not the quick puffs of a run
    const ph = (now / 120 + k * 1.3) % 3;
    const sz = 3 - Math.floor(ph);
    rect(c, rx - 4 + k * 4 - Math.floor(sz / 2), RUNNER_FEET + 3 + Math.round(ph * 4), sz, sz, PAL.slate);
  }
}

// ---------------------------------------------------------------- weaving
// What weaving costs, on the grass: the zigzag he has run is torn into the turf behind him, and clods fly off his
// boots for as long as it is slowing him (the pitch is going by slower too).
function drawSkids(c: C, s: RugbyState, cam: number): void {
  for (const k of s.skids) {
    if (s.steps - k.step > SKID_STEPS) continue;
    const x = wx(k.x);
    const y = wy(k.y, cam);
    rect(c, x - 4, y - 1, 3, 2, PAL.dirtD);
    rect(c, x + 3, y - 1, 3, 2, PAL.dirtD);
  }
}

function drawClods(c: C, rx: number, vx: number, slow: number, now: number): void {
  const away = vx > 20 ? -1 : vx < -20 ? 1 : 0; // thrown out behind the way he is cutting
  const n = Math.round(3 + 8 * slow);
  for (let k = 0; k < n; k++) {
    const ph = ((now / 260 + k * 0.37) % 1);
    const side = away !== 0 ? away : k % 2 === 0 ? -1 : 1;
    const x = rx + side * Math.round(7 + ph * (12 + (k % 3) * 4));
    const y = RUNNER_FEET - Math.round(Math.sin(Math.PI * ph) * (7 + (k % 4) * 3)) + Math.round(ph * 6);
    rect(c, x - 1, y - 1, 4, 4, PAL.ink);
    rect(c, x, y, 2, 2, k % 3 === 0 ? PAL.grass : PAL.dirt); // clods of turf
  }
}

// ---------------------------------------------------------------- the words (T5)
const TONE = { good: PAL.good, warn: PAL.yellow, bad: PAL.bad } as const;
const LABEL_TOP = RUNNER_FEET + 9;

// A 2x word on a solid panel, centred on cx, top at `top`.
function callout(c: C, cx: number, top: number, str: string, colour: string, scale = 2): { x: number; y: number; w: number; h: number } {
  const w = textWidth(str, scale) + 8;
  const h = 7 * scale + 7;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, h, { raised: true });
  text(c, str, x + 4, top + 3, { scale, colour });
  return { x, y: top, w, h };
}

// The one word showing now: only the big events (TRY!, TACKLED; a touch reads as TACKLED), the newest still alive.
function wordAt(s: RugbyState, now: number): Label | null {
  for (let i = s.labels.length - 1; i >= 0; i--) {
    const l = s.labels[i]!;
    if ((l.text === 'TRY!' || l.text === 'TACKLED' || l.text === 'TOUCH') && now >= l.at && now - l.at < l.life) return l;
  }
  return null;
}

// ---------------------------------------------------------------- the phone
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const now = v.phase === 'over' ? s.t + v.overMs : v.t;
  const kick = kickOf(v, now);
  const cut = kick.cut; // after a try: the restart is on screen already (the ball is kicked to him there)
  const cam = cut ? 0 : s.mode === 'try' ? ATTACK_LEN : s.y + viewBack(s, now);
  const warn = playing && nearTouch(s) ? (s.x - FIELD_L < FIELD_R - s.x ? -1 : 1) : 0;
  const bump = bumpOf(s, now, playing);
  rect(c, 0, 0, PX_W, 320, PAL.night);
  c.save();
  if (bump && bump.age < SHAKE.length * STEP_MS * 2) { // a short shake of the whole picture, settling
    const [sx, sy] = SHAKE[clamp(Math.floor(bump.age / (2 * STEP_MS)), 0, SHAKE.length - 1)]!;
    c.translate(sx, sy);
  }
  drawPitch(c, cam, warn, now);

  // ---- the red lanes of the defenders who have committed, on the grass under everyone
  if (v.phase !== 'ready' && !cut) for (const dd of s.defenders) if (dd.committed && !dd.passed) drawLane(c, dd, cam);

  if (playing && s.mode === 'run') drawSkids(c, s, cam);

  // ---- every figure, far to near; the runner is drawn last, over everyone
  const items: Item[] = [];
  const picked = playing && s.mode === 'run' ? pickedOut(s) : null;
  const running = v.phase !== 'ready' && s.mode === 'run';
  for (const d of cut ? [] : s.defenders) {
    // the one who bumped him is knocked away from the runner, in an arc, for a moment
    const k = bump && bump.by === d && bump.age < BOUNCE_MS ? bump.age / BOUNCE_MS : -1;
    const dir = d.x >= s.x ? 1 : -1;
    const off = k < 0 ? { x: 0, y: 0 } : { x: Math.round(dir * 14 * (1 - (1 - k) * (1 - k))), y: -Math.round(6 * 4 * k * (1 - k)) };
    items.push({ y: wy(d.y, cam), draw: () => {
      drawDefender(c, d, cam, v, running, off);
      if (d === picked) chevron(c, wx(d.x), wy(d.y, cam) - 37, d.committed);
    } });
  }
  for (const d of cut ? [] : s.gone) items.push({ y: wy(d.y, cam), draw: () => drawDefender(c, d, cam, v, true) });

  const myTotal = s.tries * ATTACK_LEN + (s.mode === 'try' ? 0 : cam);
  // rivals ahead of you stand above you, behind you below: one rule for figures, markers and edges
  const rel = (total: number): number => RUNNER_FEET - rivalRise(total - myTotal);
  let onPitch = false;
  let edgeNear: { r: RivalView; top: boolean; gapU: number } | null = null;
  for (const r of v.phase === 'ready' ? [] : v.rivals) { // in the countdown everyone stands at the start: nothing is drawn over your runner
    const feet = Math.round(rel(r.total));
    const x = clamp(wx(r.x), PX_L + 1, PX_R - 1);
    if (r.kind !== 'edge') onPitch = true;
    else if (!edgeNear || Math.abs(r.total - myTotal) < edgeNear.gapU) edgeNear = { r, top: feet < PITCH_TOP + 10, gapU: Math.abs(r.total - myTotal) };
    if (r.kind === 'figure') {
      items.push({ y: feet, draw: () => {
        figure(c, x, feet, {
          character: r.player.character as never, colour: r.player.colour, anim: poseName(r.code), t: r.code === 4 || r.code === 5 || r.code === 6 || r.code === 7 ? r.poseT : v.clock,
          view: 'back', ghost: true, prop: 'rugbyBall',
        });
      } });
    } else if (r.kind === 'marker') {
      items.push({ y: feet, draw: () => marker(c, x, feet - 2, r.player.colour) });
    }
  }
  // nobody on the picture: the nearest rival shows as a half-visible ghost clamped at the top or bottom edge (the chips stay)
  if (!onPitch && edgeNear) {
    const en = edgeNear as { r: RivalView; top: boolean; gapU: number };
    const ex = clamp(wx(en.r.x), PX_L + 14, PX_R - 14);
    const ef = en.top ? PITCH_TOP + 2 + 30 + 14 : 288 + 16; // half of him clear of the three rows of chips, half under them
    items.push({ y: ef, draw: () => figure(c, ex, ef, {
      character: en.r.player.character as never, colour: en.r.player.colour, anim: poseName(en.r.code), t: v.clock,
      view: 'back', ghost: true, prop: 'rugbyBall',
    }) });
  }
  // the countdown's demonstration, looping every 2 s: the defender stands set, then crouches and his lane goes red, and the
  // runner steps away from it (the hand swipes then)
  const demoP = v.readyMs % DEMO_MS;
  const demoStep = v.phase === 'ready' && !(v.untilGo > 0 && v.untilGo <= KICK_FLIGHT_MS + KICK_CATCH_MS) ? clamp((demoP - 700) / 300, 0, 1) : 0;
  if (v.phase === 'ready') {
    const red = demoP >= 500;
    const dy = RUNNER_FEET - 76;
    const dx = wx(START_X) - 6;
    items.push({ y: dy, draw: () => {
      if (red) {
        // the lane, straight at where he was going
        for (let k = 0; k <= 30; k++) rect(c, dx - 4, dy + k - 1, 9, 3, PAL.ink);
        for (let k = 0; k <= 30; k++) rect(c, dx - 3, dy + k, 7, 1, PAL.bad);
        foeFigure(c, dx, dy, { anim: 'tackleLunge', t: Math.min(100, demoP - 500), view: 'front' });
      } else foeFigure(c, dx, dy, { anim: 'defendSet', t: v.clock, view: 'front' });
      chevron(c, dx, dy - 37, red);
    } });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();

  // ---- the runner, then the tackler lunging over him
  const { anim, t: at } = runnerAnim(s, now, v.phase);
  const rx0 = wx(v.phase === 'ready' ? START_X + 44 * demoStep : cut ? START_X : s.x);
  const stagger = bump ? (Math.floor(now / 66) % 2 === 0 ? -1 : 1) * (bump.age < 250 ? 2 : 1) : 0;
  const rx = rx0 + stagger;
  const hop = kick.hop >= 0 && kick.hop < 1 ? Math.round(3 * Math.sin(Math.PI * kick.hop)) : 0;
  const feetY = RUNNER_FEET + (bump && stagger > 0 ? 1 : 0) - hop;
  // a tackle: the tackler lunges in from his side, 6 px off the runner, and the runner falls away from him; the picture
  // holds for the first 0.4 s of the recycle (the drive-back steps start then)
  const hit = s.mode === 'recycle' && s.tackler !== null;
  const side = s.tackleSide;
  const runnerOpts: Parameters<typeof drawCharacter>[3] = {
    character: v.me.character as never, colour: v.me.colour,
    anim: cut ? 'carryIdle' : bump ? (bump.age < 260 ? 'stumble' : 'carryRun') : anim,
    t: cut ? now : bump ? (bump.age < 260 ? bump.age : now / 2) : at, // slowed: his legs go at half pace
    view: 'back', prop: kick.has ? 'rugbyBall' : 'none',
  };
  if (bump) drawSlowed(c, rx, now);
  if (bump && bump.age < FLASH_MS) {
    shadow(c, rx + (hit ? -3 * side : 0), feetY + 1, 14);
    whiteFigure(c, rx + (hit ? -3 * side : 0), feetY, runnerOpts);
  } else figure(c, rx + (hit ? -3 * side : 0), feetY, runnerOpts);
  const slow = playing && s.mode === 'run' ? swerveSlow(s) : 0;
  if (slow > SKID_FROM) drawClods(c, rx, s.vxs, slow, now);
  if (kick.p >= 0) drawKick(c, rx, kick.p);
  if (bump?.by && bump.age < BURST_MS) {
    const cy0 = Math.round((feetY + wy(bump.by.y, cam)) / 2) - 14;
    drawBurst(c, Math.round((rx + wx(bump.by.x)) / 2), cy0, bump.age);
  }
  if (s.tackler && s.mode === 'recycle') {
    const lt = Math.max(0, now - (s.tackler.lungeAt ?? s.modeAt));
    drawCharacter(c, rx + 6 * side, RUNNER_FEET + 1, { character: 'npc', colour: FOE, anim: 'tackleLunge', t: lt, view: 'front', bare: true });
  }
  c.restore();
  // ---- the one readout and the rival strip
  rect(c, 0, 0, PX_W, PITCH_TOP, PAL.night);
  text(c, `TRIES ${s.tries}  ${metresOf(s)} m`, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', tieWithin: 'text', w: 172,
    gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} ${triesWord(Math.floor(d / 10000))}` : `${Math.round(d)}m`),
  });

  // ---- the hand in the countdown and until the first sidestep; then one short word for the big events only
  const dragHint = v.hint && (v.phase === 'ready' || (playing && s.mode === 'run' && !s.everDragged));
  if (dragHint) {
    // in the countdown the hand's swipe lands on the runner's step (about 0.7 s into the 2 s loop)
    const ht = v.phase === 'ready' ? ((demoP + 1655) % DEMO_MS) * 0.9 : v.clock;
    drawGestureHint(c, 'drag', clamp(rx, 46, 134), RUNNER_FEET - 21, ht);
  }
  const word = v.phase === 'ready' ? null : wordAt(s, now);
  if (word) callout(c, 90, LABEL_TOP, word.text === 'TOUCH' ? 'TACKLED' : word.text, TONE[word.tone]);
}

// ---------------------------------------------------------------- the stage's world
// The pitch takes about 60% of the stage's picture (the board is beside it): the tries are the markings, and runners stand
// where their total ground puts them against the leader's, so the leader is furthest right.
export const STAGE_WORLD = { w: 196, h: 172 };
const SW_L = 8;                  // nobody has moved yet, px
const SW_R = 184;                // the leader, px
const ROW_FEET = [82, 116, 150] as const;
const BAND_Y = 30;               // the TRY flashes live above the pitch
export const STAGE_SCALE_MIN = 3 * ATTACK_LEN; // the pitch shows at least this much ground (3 tries) end to end

export interface StageRunner {
  player: MinigamePlayer;
  total: number;        // ground made altogether, u
  code: number;
  poseT: number;
  leader: boolean;
  row: number;
  tries: number;
}

export interface StageFlash {
  who: MinigamePlayer;
  age: number;
}

export interface StageViewState {
  t: number;
  runners: StageRunner[];
  flashes: StageFlash[];
  lastTen: boolean;
}

// How far along the pitch a total of ground is: the leader's total (or three tries, if he has made less) is the right edge.
export const stageScale = (runners: StageRunner[]): number => Math.max(STAGE_SCALE_MIN, ...runners.map((r) => r.total));
const stageX = (total: number, scale: number): number => Math.round(SW_L + (Math.min(total, scale) / scale) * (SW_R - SW_L));

const SIDE_ANIM: Record<number, 'carryRun' | 'fall' | 'idle' | 'cheer'> = { 0: 'idle', 1: 'carryRun', 2: 'carryRun', 3: 'carryRun', 4: 'fall', 5: 'fall', 6: 'cheer', 7: 'cheer', 8: 'idle' };

export function drawStageWorld(c: C, v: StageViewState): void {
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  const scale = stageScale(v.runners);
  rect(c, 0, 0, w, h, PAL.night);
  // the pitch side-on: stripes every 5 m of the attack; a white line and a number at every try's worth of ground
  const top = 6;
  for (let k = 0; k < 12; k++) {
    const x0 = Math.round(SW_L + (k / 12) * (SW_R - SW_L));
    const x1 = Math.round(SW_L + ((k + 1) / 12) * (SW_R - SW_L));
    rect(c, x0, top, x1 - x0, h - top, k % 2 === 0 ? PAL.grass : PAL.grassD);
  }
  rect(c, SW_R + 4, top, w - SW_R - 4, h - top, PAL.grassD);
  rect(c, SW_L - 1, top, 1, h - top, PAL.white);
  text(c, 'START', SW_L + 1, h - 9, { colour: PAL.white, shadow: true });
  for (let k = 1; k * ATTACK_LEN < scale; k++) {
    const x = stageX(k * ATTACK_LEN, scale);
    rect(c, x, top, 1, h - top, PAL.white);
    text(c, `${k} TRY`, x - 8, h - 9, { colour: PAL.white, shadow: true });
  }
  // the leader's end of the pitch, and the posts planted on the grass there
  rect(c, SW_R + 4, top - 2, 2, h - top + 2, PAL.white);
  const baseY = top + 84;
  shadow(c, SW_R + 4, baseY + 1, 30);
  for (const dx of [-6, 6]) {
    rect(c, SW_R + 4 + dx - 1, baseY - 40, 3, 41, PAL.ink);
    rect(c, SW_R + 4 + dx, baseY - 39, 1, 40, PAL.white);
  }
  rect(c, SW_R + 4 - 7, baseY - 26, 15, 3, PAL.ink);
  rect(c, SW_R + 4 - 6, baseY - 25, 13, 1, PAL.white);

  // runners: three depth rows, near ones drawn later; near-equals spread a few px apart; the leader last, ringed
  // runners within 1 m of each other spread over the three rows and a few px apart in x, so a group shows every head
  const byTotal = v.runners.slice().sort((a, b) => b.total - a.total);
  const spot = new Map<StageRunner, { x: number; row: number }>();
  const clusters: StageRunner[][] = [];
  let clusterTop = Infinity;
  for (const r of byTotal) {
    if (clusterTop - r.total > 30) { clusterTop = r.total; clusters.push([]); }
    clusters[clusters.length - 1]!.push(r);
  }
  for (const grp of clusters) {
    // a group spreads over the three rows and over x, 8 px a column (a label is 7 px wide), leftwards from the leader of
    // the group; where that would run off the START line (the whole room stands there at the whistle) it spreads rightwards
    const gx = stageX(grp[0]!.total, scale);
    const cols = Math.ceil(grp.length / 3);
    const dir = gx - (cols - 1) * 8 - 2 < SW_L + 2 ? 1 : -1;
    const x0 = dir > 0 ? Math.max(gx, SW_L + 3) : gx;
    grp.forEach((r, idx) => spot.set(r, { x: x0 + dir * Math.floor(idx / 3) * 8 + dir * (idx % 3) * 2, row: idx % 3 }));
  }
  const order = v.runners.slice().sort((a, b) => Number(a.leader) - Number(b.leader) || ROW_FEET[spot.get(a)!.row]! - ROW_FEET[spot.get(b)!.row]! || a.total - b.total);
  const labels: Array<() => void> = [];
  for (const r of order) {
    const x = Math.max(SW_L, spot.get(r)!.x);
    const feet = ROW_FEET[spot.get(r)!.row]!;
    const anim = SIDE_ANIM[r.code] ?? 'carryRun';
    shadow(c, x, feet + 1, 14);
    drawCharacter(c, x, feet, {
      character: r.player.character as never, colour: r.player.colour, anim,
      t: anim === 'fall' || anim === 'cheer' ? r.poseT : v.t + r.row * 37, view: 'side', prop: 'rugbyBall', facing: 'right',
    });
    // the label waits for every figure to be down: a row's labels sit where the next row's heads are
    labels.push(() => {
      const ramp = teamRamp(r.player.colour);
      rect(c, x - 3, feet + 3, 7, 9, ramp.dark);
      rect(c, x - 3, feet + 11, 7, 1, ramp.mid);
      text(c, initial(r.player), x - 2, feet + 4, { colour: PAL.white });
    });
    if (r.leader) circle(c, x, feet - 14, 18, PAL.yellow, false);
  }
  for (const l of labels) l();

  // the tries: TRY and the name, 1.5 s each, at most three, in the band above the pitch
  v.flashes.slice(-3).forEach((f, i) => {
    const y = BAND_Y - 26 + i * 12;
    if (f.age % 300 > 150 && f.age < 600) return;
    const name = f.who.name.slice(0, 8).toUpperCase();
    const label = `TRY ${name}`;
    const wd = textWidth(label) + 8;
    const x = Math.round((w - wd) / 2);
    panel(c, x, y + 26, wd, 11, { raised: true });
    drawHead(c, x - 11, y + 26, { character: f.who.character as never, colour: f.who.colour });
    text(c, label, x + 4, y + 28, { colour: PAL.yellow });
  });
  if (v.lastTen) {
    const a = 'LAST 10';
    const b = 'SECONDS';
    const bw = textWidth(b, 2) + 10;
    const x = Math.round((w - bw) / 2);
    panel(c, x, 40, bw, 33, { raised: true });
    text(c, a, w / 2, 43, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
    text(c, b, w / 2, 58, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  }
}
