// Breakaway drawing: the phone's pitch (a fixed camera behind the runner, scrolling with him), the figures, the
// labels and the teaching, and the stage's side-on world. Everything is in whole art pixels from the pixel kit's
// palette (docs/art.md); every moving thing is a function of the state and the game clock.
//
// The phone's camera is orthographic: every figure is `normal` size wherever it is. Logic units are 2 per px.

import type { MinigamePlayer } from '../types';
import {
  PAL, PX_W, circle, drawCharacter, drawGestureHint, drawHead, line, panel, rect, shadow, tag, nameTag, teamRamp, text,
  textWidth,
} from '../pixel';
import { drawRivalStrip, type RivalRow } from '../kit';
import {
  ATTACK_LEN, FIELD_L, FIELD_R, FORM_MS, LANE_LEN, LANE_HALF, TACKLE_R, M, MORE_NOTE_MS, rivalRise, PAR_SCORE, PAR_TRIES, START_X, DURATION_MS,
  bannerAt, nearTouch, totalGround, pickedOut, poseName, triesWord, viewBack, metresOf,
  GETUP_AT_MS, DIVE_MS, type Defender, type Label, type PoseName, type RugbyState,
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
  // metre lines every 10 m, labelled at the touchline with how far from the try line
  for (let m = 0; m <= 5; m++) {
    const wyU = m * 2 * BAND;
    const y = wy(wyU, cam);
    if (y < PITCH_TOP - 2 || y > 322) continue;
    const isTry = wyU >= ATTACK_LEN;
    if (wyU > ATTACK_LEN) continue; // one try line, one TRY LINE label: nothing marked past it
    rect(c, PX_L, y - (isTry ? 1 : 0), PX_R - PX_L, isTry ? 2 : 1, PAL.white);
    if (!isTry) text(c, String(Math.round((ATTACK_LEN - wyU) / M)), PX_L + 3, y - 8, { colour: PAL.white, shadow: true });
    else text(c, 'TRY LINE', PX_L + 3, y - 8, { colour: PAL.white, shadow: true });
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
}

interface Item {
  y: number;          // feet y (draw order: lower on screen is nearer, drawn later)
  draw(): void;
}

function figure(c: C, x: number, y: number, o: Parameters<typeof drawCharacter>[3]): void {
  shadow(c, x, y + 1, 14);
  drawCharacter(c, x, y, o);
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
  const hw = Math.round(Math.max(LANE_HALF, TACKLE_R) / 2 / Math.max(0.5, Math.cos(d.a))); // half the band's width, in pixels, across a row
  for (let k = 0; k <= len; k++) {
    const px = Math.round(x0 + sx * k);
    const py = Math.round(y0 + sy * k);
    rect(c, px - hw - 1, py - 1, 2 * hw + 3, 3, PAL.ink);
  }
  for (let k = 0; k <= len; k++) {
    const px = Math.round(x0 + sx * k);
    const py = Math.round(y0 + sy * k);
    rect(c, px - hw, py, 2 * hw + 1, 1, PAL.bad);
  }
}

function drawDefender(c: C, d: Defender, cam: number, v: PhoneView, running: boolean): void {
  const x = wx(d.x);
  const y = wy(d.y, cam);
  const go = running && !d.fixed && !d.passed;
  // committed: he crouches into the start of his tackle (held until he arrives)
  if (d.committed && !d.passed && v.phase !== 'ready') {
    figure(c, x, y, { character: 'npc', colour: FOE, anim: 'tackleLunge', t: Math.min(100, Math.max(0, v.s.t - (d.commitAt ?? v.s.t))), view: 'front' });
    return;
  }
  figure(c, x, y, {
    character: 'npc', colour: FOE, anim: go || d.passed ? 'run' : 'defendSet', t: v.clock + d.id * 53, view: 'front',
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

// A small 1x line on a panel, centred on cx.
function note(c: C, cx: number, top: number, str: string, colour: string): number {
  const w = textWidth(str) + 6;
  const x = clamp(Math.round(cx - w / 2), 1, PX_W - w - 1);
  panel(c, x, top, w, 11);
  text(c, str, x + 3, top + 2, { colour });
  return top + 12;
}

// The banner and its small line, below the runner. Returns the next free y.
function drawBanner(c: C, l: Label, cx: number): number {
  let y = LABEL_TOP;
  const colour = TONE[l.tone];
  if (textWidth(l.text, 2) + 8 > PX_W - 2) {
    const [a, b] = splitWords(l.text);
    y += callout(c, cx, y, a, colour).h + 1;
    y += callout(c, cx, y, b, colour).h + 1;
  } else {
    y += callout(c, cx, y, l.text, colour).h + 1;
  }
  if (l.sub) y = note(c, cx, y, l.sub, PAL.white);
  return y;
}

// The banner in the header band over the HUD: the word at 2x when it fits (else 1x), and its small line beside it.
function drawHeaderBanner(c: C, l: Label): void {
  const colour = TONE[l.tone];
  rect(c, 0, 0, PX_W, PITCH_TOP, PAL.night);
  const scale = textWidth(l.text, 2) + 8 <= PX_W - 2 ? 2 : 1;
  const w = textWidth(l.text, scale) + 8;
  const h = 7 * scale + 7;
  const sub = l.sub ? textWidth(l.sub) + 6 : 0;
  const total = w + (sub ? sub + 3 : 0);
  const x = clamp(Math.round((PX_W - total) / 2), 1, PX_W - total - 1);
  const top = Math.max(1, Math.round((PITCH_TOP - h) / 2));
  panel(c, x, top, w, h, { raised: true });
  text(c, l.text, x + 4, top + 3, { scale, colour });
  if (sub && x + w + 3 + sub <= PX_W - 1) {
    panel(c, x + w + 3, top + Math.floor((h - 11) / 2), sub, 11);
    text(c, l.sub, x + w + 6, top + Math.floor((h - 11) / 2) + 2, { colour: PAL.white });
  }
}

function splitWords(str: string): [string, string] {
  const words = str.split(' ');
  const half = Math.ceil(words.length / 2);
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')];
}

// ---------------------------------------------------------------- the phone
export function drawPhone(c: C, v: PhoneView): void {
  const { s } = v;
  const playing = v.phase === 'playing';
  const now = v.phase === 'over' ? s.t + v.overMs : v.t;
  const cam = s.mode === 'try' ? ATTACK_LEN : s.y + viewBack(s, now);
  const myD = ATTACK_LEN - cam;
  const warn = playing && nearTouch(s) ? (s.x - FIELD_L < FIELD_R - s.x ? -1 : 1) : 0;
  drawPitch(c, cam, warn, now);

  // ---- the red lanes of the defenders who have committed, on the grass under everyone
  if (v.phase !== 'ready') for (const dd of s.defenders) if (dd.committed && !dd.passed) drawLane(c, dd, cam);

  // ---- every figure, far to near; the runner is drawn last, over everyone
  const items: Item[] = [];
  const picked = playing && s.mode === 'run' ? pickedOut(s) : null;
  const running = v.phase !== 'ready' && s.mode === 'run';
  for (const d of s.defenders) {
    items.push({ y: wy(d.y, cam), draw: () => {
      drawDefender(c, d, cam, v, running);
      if (d === picked) chevron(c, wx(d.x), wy(d.y, cam) - 37, d.committed);
    } });
  }
  for (const d of s.gone) items.push({ y: wy(d.y, cam), draw: () => drawDefender(c, d, cam, v, true) });

  const myTotal = s.tries * ATTACK_LEN + (s.mode === 'try' ? 0 : cam);
  // rivals ahead of you stand above you, behind you below: one rule for figures, markers and edges
  const rel = (total: number): number => RUNNER_FEET - rivalRise(total - myTotal);
  // name tags: nearest rival first, and none that would sit on another tag or under the words
  const tags: Array<{ near: number; cx: number; top: number; w: number; draw: () => void }> = [];
  const edges: Array<{ x: number; top: boolean; who: MinigamePlayer | null; label: string; colour: string }> = [];
  let onPitch = false;
  let edgeNear: { r: RivalView; top: boolean; gapU: number } | null = null;
  for (const r of v.phase === 'ready' ? [] : v.rivals) { // in the countdown everyone stands at the start: nothing is drawn over your runner
    const feet = Math.round(rel(r.total));
    const x = clamp(wx(r.x), PX_L + 1, PX_R - 1);
    if (r.kind !== 'edge') onPitch = true;
    else if (!edgeNear || Math.abs(r.total - myTotal) < edgeNear.gapU) edgeNear = { r, top: feet < PITCH_TOP + 10, gapU: Math.abs(r.total - myTotal) };
    if (r.kind === 'figure') {
      items.push({ y: feet, draw: () => {
        circle(c, x, feet - 14, 17, teamRamp(r.player.colour).mid, false); // an outline in his colour: a rival, not a defender
        figure(c, x, feet, {
          character: r.player.character as never, colour: r.player.colour, anim: poseName(r.code), t: r.code === 4 || r.code === 5 || r.code === 6 || r.code === 7 ? r.poseT : v.clock,
          view: 'back', ghost: true, prop: 'rugbyBall',
        });
        // a rival within 30 u of the runner gets no tag: it would sit on him
        const nearMe = Math.abs(r.total - myTotal) < 30 + 84 && Math.abs(r.x - s.x) < 40;
        if (r.near < 3 && !nearMe) {
          const name = r.player.name.slice(0, 6).toUpperCase();
          tags.push({ near: r.near, cx: x, top: feet - 42, w: textWidth(name) + 4, draw: () => nameTag(c, x, feet - 42, name, r.player.colour) });
        }
      } });
    } else if (r.kind === 'marker') {
      items.push({ y: feet, draw: () => marker(c, x, feet - 2, r.player.colour) });
    } else {
      edges.push({ x, top: feet < PITCH_TOP + 10, who: r.player, label: r.gap ? `${initial(r.player)} ${r.gap}` : initial(r.player), colour: r.player.colour });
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
  // PAR: the par runner is a dithered ghost only when you are alone in the round; with rivals it is a marker on the
  // pitch's left edge (PAR in the margin, a dashed line across), and an edge marker when it is off the picture. Its tag
  // never sits on the field, so it cannot cover a defender.
  let parEdge: { top: boolean } | null = null;
  let parLine: number | null = null;
  if (v.phase !== 'ready') {
    const feet = Math.round(rel(parTotal(now)));
    if (feet > PITCH_TOP + 36 && feet < 316) {
      if (v.solo) {
        items.push({ y: feet, draw: () => figure(c, wx(START_X), feet, { character: 'npc', colour: PAL.mist, anim: 'run', t: v.clock, view: 'back', ghost: true }) });
      }
      parLine = feet;
    } else parEdge = { top: feet <= PITCH_TOP + 36 };
  }
  // the countdown's demonstration, looping every 2 s: the defender stands set, then crouches and his lane goes red, and the
  // runner steps away from it (the hand swipes then)
  const demoP = v.readyMs % DEMO_MS;
  const demoStep = v.phase === 'ready' ? clamp((demoP - 700) / 300, 0, 1) : 0;
  if (v.phase === 'ready') {
    const red = demoP >= 500;
    const dy = RUNNER_FEET - 76;
    const dx = wx(START_X) - 6;
    items.push({ y: dy, draw: () => {
      if (red) {
        // the lane, straight at where he was going
        for (let k = 0; k <= 30; k++) rect(c, dx - 4, dy + k - 1, 9, 3, PAL.ink);
        for (let k = 0; k <= 30; k++) rect(c, dx - 3, dy + k, 7, 1, PAL.bad);
        figure(c, dx, dy, { character: 'npc', colour: FOE, anim: 'tackleLunge', t: Math.min(100, demoP - 500), view: 'front' });
      } else figure(c, dx, dy, { character: 'npc', colour: FOE, anim: 'defendSet', t: v.clock, view: 'front' });
      chevron(c, dx, dy - 37, red);
    } });
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();
  if (parLine !== null) {
    // the margin marker: P A R down the left margin and a dashed mist line across the pitch
    for (let px = PX_L; px < PX_R; px += 6) rect(c, px, parLine, 3, 1, PAL.mist);
    ['P', 'A', 'R'].forEach((ch, k) => text(c, ch, 3, parLine - 10 + k * 8, { colour: PAL.mist, shadow: true }));
  }

  // ---- the runner, then the tackler lunging over him
  const { anim, t: at } = runnerAnim(s, now, v.phase);
  const rx = wx(v.phase === 'ready' ? START_X + 44 * demoStep : s.x);
  // a tackle: the tackler lunges in from his side, 6 px off the runner, and the runner falls away from him; the picture
  // holds for the first 0.4 s of the recycle (the drive-back steps start then)
  const hit = s.mode === 'recycle' && s.tackler !== null;
  const side = s.tackleSide;
  figure(c, rx + (hit ? -3 * side : 0), RUNNER_FEET, {
    character: v.me.character as never, colour: v.me.colour, anim, t: at, view: 'back', prop: 'rugbyBall',
  });
  if (s.tackler && s.mode === 'recycle') {
    const lt = Math.max(0, now - (s.tackler.lungeAt ?? s.modeAt));
    drawCharacter(c, rx + 6 * side, RUNNER_FEET + 1, { character: 'npc', colour: FOE, anim: 'tackleLunge', t: lt, view: 'front' });
  }
  const taken: Array<{ l: number; r: number; t: number; b: number }> = [{ l: rx - 14, r: rx + 14, t: RUNNER_FEET - 36, b: RUNNER_FEET + 2 }]; // the runner's own place
  for (const t of tags.sort((a, b) => a.near - b.near)) {
    const box = { l: Math.round(t.cx - t.w / 2) - 1, r: Math.round(t.cx + t.w / 2) + 1, t: t.top - 1, b: t.top + 11 };
    if (box.b > LABEL_TOP - 1 || box.t < PITCH_TOP) continue;
    if (taken.some((o) => box.l < o.r && o.l < box.r && box.t < o.b && o.t < box.b)) continue;
    taken.push(box);
    t.draw();
  }
  // edge markers: someone off the top or the bottom of the picture
  const rowEnd = { top: [2, 2, 2], bottom: [2, 2, 2] };
  const edgeList = [...edges];
  if (parEdge) edgeList.push({ x: wx(START_X), top: parEdge.top, who: null, label: 'PAR', colour: PAL.mist });
  for (const e of edgeList.sort((a, b) => a.x - b.x)) {
    // markers sit side by side and, when the row is full, stack in a second and third row: none covers another
    const ends = e.top ? rowEnd.top : rowEnd.bottom;
    let label = e.label;
    let w = textWidth(label) + 4;
    let row = ends.findIndex((end) => Math.max(end + 1, clamp(e.x - Math.floor(w / 2), 2, PX_W - w - 2)) + w <= PX_W - 2);
    if (row < 0) {
      label = label.slice(0, 1); // no room anywhere: the initial alone
      w = textWidth(label) + 4;
      row = ends.findIndex((end) => end + 1 + w <= PX_W - 2);
      if (row < 0) continue;
    }
    const left = Math.max(ends[row]! + 1, clamp(e.x - Math.floor(w / 2), 2, PX_W - w - 2));
    ends[row] = left + w;
    const y = e.top ? PITCH_TOP + 2 + row * 10 : 308 - row * 10;
    const fill = e.who ? teamRamp(e.colour).mid : PAL.slate;
    rect(c, left, y, w, 9, PAL.ink);
    rect(c, left + 1, y + 1, w - 2, 7, fill);
    text(c, label, left + 2, y + 1, { colour: PAL.white });
    // an arrow showing which way they are
    if (row === 0) rect(c, left + Math.floor(w / 2), e.top ? y - 1 : y + 9, 1, 1, PAL.white);
  }

  // ---- the HUD and the rival strip
  rect(c, 0, 0, PX_W, PITCH_TOP, PAL.night);
  text(c, 'BREAKAWAY', 4, 2, { colour: PAL.mist });
  const trs = `TRIES ${s.tries}`;
  text(c, trs, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, `${metresOf(s)} m`, 176 - textWidth(trs) - 6, 2, { align: 'right', colour: PAL.mist });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', tieWithin: 'text', par: PAR_SCORE, parText: `${PAR_TRIES} tries`, w: 172,
    gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} ${triesWord(Math.floor(d / 10000))}` : `${Math.round(d)}m`),
  });

  if (v.phase !== 'ready' && bannerAt(s, now)) drawHeaderBanner(c, bannerAt(s, now)!);

  // ---- teaching and words, below the runner: one banner slot, and one 1x line under it
  const cx = clamp(rx, 46, 134);
  const dragHint = v.hint && (v.phase === 'ready' || (playing && s.mode === 'run' && !s.everDragged));
  if (dragHint) {
    // in the countdown the hand's swipe lands on the runner's step (about 0.7 s into the 2 s loop)
    const ht = v.phase === 'ready' ? ((demoP + 1655) % DEMO_MS) * 0.9 : v.clock;
    drawGestureHint(c, 'drag', cx, RUNNER_FEET - 21, ht, 'DRAG ACROSS');
  }
  let y = LABEL_TOP;
  const banner = v.phase === 'ready' ? null : bannerAt(s, now);
  const lastAt = s.labels.length > 0 ? s.labels[s.labels.length - 1]!.at : -1e9;
  if (banner) {
    // the banner lives in the header band (drawn after the HUD, below), never over the defenders
  } else if (v.phase === 'over' || s.mode === 'over') {
    // the end card, once the last words have had their second
    if (now - lastAt >= 1000 || lastAt < 0) {
      const word = `${s.tries} ${triesWord(s.tries)}`;
      const box = callout(c, 90, LABEL_TOP, word, PAL.yellow, 2);
      note(c, 90, box.y + box.h + 1, `${metresOf(s)} m GAINED`, PAL.white);
    }
  }
  if (playing || v.phase === 'ready') {
    // one 1x line at a time: the warning first, then what comes next, then the lesson
    const lines: Array<[string, string]> = [];
    if (v.phase === 'ready') {
      lines.push([Math.floor(v.readyMs / DEMO_MS) % 2 === 0 ? COUNTDOWN_A : COUNTDOWN_B, PAL.yellow]);
    } else {
      if (warn !== 0) lines.push(['TOUCHLINE!', PAL.bad]);
      if (s.mode === 'recycle') lines.push(['RUN IN 1', PAL.white]);
      if (s.mode === 'try') lines.push([`NEW ATTACK, ${ATTACK_LEN / M} m`, PAL.white]);
      if (s.moreAt !== null && s.mode === 'run' && now - s.moreAt < MORE_NOTE_MS) lines.push(['MORE TACKLERS EACH TRY', PAL.yellow]);
      if (s.mode === 'run' && s.redHintDue === 2 && now - s.redHintAt < RED_HINT_MS && !dragHint) lines.push([RED_HINT, PAL.yellow]);
    }
    const first = lines[0];
    // under the banner when there is one; the countdown's line sits under the demo
    // one slot: a banner owns it (TOUCHLINE! never goes under LAST 10 SECONDS); the 1x line shows only when there is none
    if (first && !banner) note(c, 90, v.phase === 'ready' ? RUNNER_FEET + 44 : Math.min(y, 306), first[0], first[1]);
  }
}

export const COUNTDOWN_A = 'RED LINE: HE DIVES THERE';
export const COUNTDOWN_B = 'STEP AWAY, INTO THE GAP';
export const RED_HINT = 'STEP AWAY FROM THE RED';
const RED_HINT_MS = 3000;

// How much ground the par runner has made: a steady pace that makes PAR_TRIES tries in the round.
export const parTotal = (now: number): number => Math.min(PAR_TRIES * ATTACK_LEN, (Math.max(0, now) / DURATION_MS) * PAR_TRIES * ATTACK_LEN);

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
