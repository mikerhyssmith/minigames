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
  ATTACK_LEN, FIELD_L, FIELD_R, FORM_MS, HINT_RETURN_MS, M, MORE_NOTE_MS, PAR_SCORE, PAR_TRIES, START_X, DURATION_MS,
  bannerAt, nearTouch, pickedOut, poseName, triesWord, viewBack, metresOf,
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
  if (ty > PITCH_TOP - 2 && ty < 340) {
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
  hint: boolean;
  solo: boolean;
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

// A small chevron over the head of the defender who has picked him out.
function chevron(c: C, x: number, y: number): void {
  rect(c, x - 4, y - 1, 9, 2, PAL.ink);
  rect(c, x - 3, y + 1, 7, 1, PAL.ink);
  rect(c, x - 2, y + 2, 5, 1, PAL.ink);
  rect(c, x - 1, y + 3, 3, 1, PAL.ink);
  rect(c, x, y + 4, 1, 1, PAL.ink);
  rect(c, x - 3, y, 7, 1, PAL.yellow);
  rect(c, x - 2, y + 1, 5, 1, PAL.yellow);
  rect(c, x - 1, y + 2, 3, 1, PAL.yellow);
  rect(c, x, y + 3, 1, 1, PAL.yellow);
}

function drawDefender(c: C, d: Defender, cam: number, v: PhoneView, running: boolean): void {
  const x = wx(d.x);
  const y = wy(d.y, cam);
  const forming = v.s.t - d.born < FORM_MS && v.phase !== 'ready';
  const go = running && !d.fixed && !d.passed;
  figure(c, x, y, {
    character: 'npc', colour: FOE, anim: go || d.passed ? 'run' : 'defendSet', t: v.clock + d.id * 53, view: 'front',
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

  // ---- every figure, far to near; the runner is drawn last, over everyone
  const items: Item[] = [];
  const picked = playing && s.mode === 'run' ? pickedOut(s) : null;
  const running = v.phase !== 'ready' && s.mode === 'run';
  for (const d of s.defenders) {
    items.push({ y: wy(d.y, cam), draw: () => {
      drawDefender(c, d, cam, v, running);
      if (d === picked) chevron(c, wx(d.x), wy(d.y, cam) - 37);
    } });
  }
  for (const d of s.gone) items.push({ y: wy(d.y, cam), draw: () => drawDefender(c, d, cam, v, true) });

  const rel = (dLine: number): number => RUNNER_FEET - (myD - dLine) / 2;
  // name tags: nearest rival first, and none that would sit on another tag or under the words
  const tags: Array<{ near: number; cx: number; top: number; w: number; draw: () => void }> = [];
  const edges: Array<{ x: number; top: boolean; who: MinigamePlayer | null; label: string; colour: string }> = [];
  for (const r of v.rivals) {
    const feet = Math.round(rel(r.dLine));
    const x = clamp(wx(r.x), PX_L + 1, PX_R - 1);
    if (r.kind === 'figure') {
      items.push({ y: feet, draw: () => {
        figure(c, x, feet, {
          character: r.player.character as never, colour: r.player.colour, anim: poseName(r.code), t: r.code === 4 || r.code === 5 || r.code === 6 || r.code === 7 ? r.poseT : v.clock,
          view: 'back', ghost: true, prop: 'rugbyBall',
        });
        if (r.near < 3) {
          const name = r.player.name.slice(0, 6).toUpperCase();
          tags.push({ near: r.near, cx: x, top: feet - 42, w: textWidth(name) + 4, draw: () => nameTag(c, x, feet - 42, name, r.player.colour) });
        }
      } });
    } else if (r.kind === 'marker') {
      items.push({ y: feet, draw: () => marker(c, x, feet - 2, r.player.colour) });
    } else {
      edges.push({ x, top: feet < PITCH_TOP + 10, who: r.player, label: initial(r.player), colour: r.player.colour });
    }
  }
  // the par runner, for a player on his own: steady pace, dithered, labelled PAR
  let parEdge: { top: boolean } | null = null;
  if (v.solo && v.phase !== 'ready') {
    const pd = parDLine(now);
    const feet = Math.round(rel(pd));
    if (feet > PITCH_TOP + 36 && feet < 316) {
      items.push({ y: feet, draw: () => {
        figure(c, wx(START_X), feet, { character: 'npc', colour: PAL.mist, anim: 'run', t: v.clock, view: 'back', ghost: true });
        tags.push({ near: -1, cx: wx(START_X), top: feet - 41, w: 18, draw: () => tag(c, wx(START_X) - 9, feet - 41, 'PAR', PAL.navy) });
      } });
    } else parEdge = { top: feet <= PITCH_TOP + 36 };
  }
  items.sort((a, b) => a.y - b.y);
  for (const it of items) it.draw();

  // ---- the runner, then the tackler lunging over him
  const { anim, t: at } = runnerAnim(s, now, v.phase);
  const rx = wx(s.x);
  figure(c, rx, RUNNER_FEET, {
    character: v.me.character as never, colour: v.me.colour, anim, t: at, view: 'back', prop: 'rugbyBall',
  });
  if (s.tackler && s.mode === 'recycle') {
    const lt = Math.max(0, now - (s.tackler.lungeAt ?? s.modeAt));
    drawCharacter(c, rx + 4, RUNNER_FEET + 1, { character: 'npc', colour: FOE, anim: 'tackleLunge', t: lt, view: 'front' });
  }
  const taken: Array<{ l: number; r: number; t: number; b: number }> = [];
  for (const t of tags.sort((a, b) => a.near - b.near)) {
    const box = { l: Math.round(t.cx - t.w / 2) - 1, r: Math.round(t.cx + t.w / 2) + 1, t: t.top - 1, b: t.top + 11 };
    if (box.b > LABEL_TOP - 1 || box.t < PITCH_TOP) continue;
    if (taken.some((o) => box.l < o.r && o.l < box.r && box.t < o.b && o.t < box.b)) continue;
    taken.push(box);
    t.draw();
  }
  // edge markers: someone off the top or the bottom of the picture
  const placed: number[] = [];
  const edgeList = [...edges];
  if (parEdge) edgeList.push({ x: wx(START_X), top: parEdge.top, who: null, label: 'PAR', colour: PAL.mist });
  for (const e of edgeList.sort((a, b) => a.x - b.x)) {
    let x = e.x;
    for (const p of placed) if (Math.abs(p - x) < 12 && e.top) x = p + 12;
    if (e.top) placed.push(x);
    const y = e.top ? PITCH_TOP + 2 : 308;
    const w = textWidth(e.label) + 4;
    const left = clamp(x - Math.floor(w / 2), 2, PX_W - w - 2);
    const fill = e.who ? teamRamp(e.colour).mid : PAL.slate;
    rect(c, left, y, w, 9, PAL.ink);
    rect(c, left + 1, y + 1, w - 2, 7, fill);
    text(c, e.label, left + 2, y + 1, { colour: PAL.white });
    // an arrow showing which way they are
    rect(c, left + Math.floor(w / 2), e.top ? y - 1 : y + 9, 1, 1, PAL.white);
  }

  // ---- the HUD and the rival strip
  rect(c, 0, 0, PX_W, PITCH_TOP, PAL.night);
  text(c, 'BREAKAWAY', 4, 2, { colour: PAL.mist });
  const trs = `TRIES ${s.tries}`;
  text(c, trs, 176, 2, { align: 'right', colour: PAL.yellow, shadow: true });
  text(c, `${metresOf(s)} m`, 176 - textWidth(trs) - 6, 2, { align: 'right', colour: PAL.mist });
  drawRivalStrip(c, 4, 10, v.rows, v.me.id, {
    direction: 'higher-wins', par: PAR_SCORE, parText: `${PAR_TRIES} tries`, w: 172,
    gapText: (d) => (d >= 10000 ? `${Math.floor(d / 10000)} ${triesWord(Math.floor(d / 10000))}` : `${Math.round(d)}m`),
  });

  // ---- teaching and words, below the runner
  const cx = clamp(rx, 46, 134);
  if (v.hint && (v.phase === 'ready' || (playing && s.mode === 'run'))) {
    drawGestureHint(c, 'drag', cx, RUNNER_FEET - 21, v.clock, 'DRAG TO SIDESTEP');
  }
  let y = LABEL_TOP;
  const banner = v.phase === 'ready' ? null : bannerAt(s, now);
  const lastAt = s.labels.length > 0 ? s.labels[s.labels.length - 1]!.at : -1e9;
  if (banner) {
    y = drawBanner(c, banner, 90);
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
    if (warn !== 0) lines.push(['TOUCHLINE!', PAL.bad]);
    if (s.mode === 'recycle') lines.push(['RUN IN 1', PAL.white]);
    if (s.mode === 'try') lines.push(['NEW ATTACK, 50 m', PAL.white]);
    if (s.moreAt !== null && s.mode === 'run' && now - s.moreAt < MORE_NOTE_MS) lines.push(['MORE TACKLERS EACH TRY', PAL.yellow]);
    if (v.hint && s.mode === 'run') lines.push(['STEP LATE, WHEN HE COMMITS', PAL.yellow]);
    if (v.phase === 'ready') {
      if (lines.length === 0) lines.push(['STEP LATE, WHEN HE COMMITS', PAL.yellow]);
    }
    const top = v.hint && s.mode === 'run' ? RUNNER_FEET + 44 : y;
    const first = lines[0];
    if (first) note(c, 90, Math.min(top, 306), first[0], first[1]);
  }
}

// Where the par runner is: a steady pace that makes PAR_TRIES tries in the round.
export function parDLine(now: number): number {
  const total = (Math.max(0, now) / DURATION_MS) * PAR_TRIES * ATTACK_LEN;
  if (total >= PAR_TRIES * ATTACK_LEN) return 0;
  return ATTACK_LEN - (total % ATTACK_LEN);
}

// ---------------------------------------------------------------- the stage's world
export const STAGE_WORLD = { w: 148, h: 172 };
const SW_L = 6;                  // the attack's start, px
const SW_R = 138;                // the try line, px
const ROW_FEET = [124, 142, 160] as const;
const BAND_Y = 30;               // the TRY flashes live above the pitch

export interface StageRunner {
  player: MinigamePlayer;
  dLine: number;        // 1500 at the start of an attack, 0 at the line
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

const stageX = (dLine: number): number => Math.round(SW_L + (1 - dLine / ATTACK_LEN) * (SW_R - SW_L));

const SIDE_ANIM: Record<number, 'carryRun' | 'fall' | 'idle' | 'cheer'> = { 0: 'idle', 1: 'carryRun', 2: 'carryRun', 3: 'carryRun', 4: 'fall', 5: 'fall', 6: 'cheer', 7: 'cheer', 8: 'idle' };

export function drawStageWorld(c: C, v: StageViewState): void {
  const w = STAGE_WORLD.w;
  const h = STAGE_WORLD.h;
  rect(c, 0, 0, w, h, PAL.night);
  // the pitch side-on: stripes every 5 m, the try line on the right, the in-goal beyond it
  const top = 70;
  for (let k = 0; k < 10; k++) {
    const x0 = Math.round(SW_L + (k / 10) * (SW_R - SW_L));
    const x1 = Math.round(SW_L + ((k + 1) / 10) * (SW_R - SW_L));
    rect(c, x0, top, x1 - x0, h - top, k % 2 === 0 ? PAL.grass : PAL.grassD);
  }
  rect(c, SW_R, top, w - SW_R, h - top, PAL.grassD);
  rect(c, SW_L - 1, top, 1, h - top, PAL.white);
  rect(c, SW_R, top - 2, 2, h - top + 2, PAL.white);
  for (let m = 1; m <= 4; m++) {
    const x = Math.round(SW_L + (m / 5) * (SW_R - SW_L));
    rect(c, x, top, 1, h - top, PAL.white);
    text(c, String(50 - m * 10), x - 5, h - 9, { colour: PAL.white, shadow: true });
  }
  text(c, '50', SW_L + 2, h - 9, { colour: PAL.white, shadow: true });
  // the posts at the line
  for (const dy of [-14, 14]) {
    rect(c, SW_R + 6 + dy / 2, top - 24, 2, 26, PAL.ink);
    rect(c, SW_R + 6 + dy / 2, top - 24, 1, 26, PAL.white);
  }
  rect(c, SW_R + 6 - 7, top - 12, 16, 2, PAL.ink);
  rect(c, SW_R + 6 - 7, top - 12, 16, 1, PAL.white);

  // runners: three depth rows, near ones drawn later; near-equals spread a few px apart; the leader last, ringed
  const order = v.runners.slice().sort((a, b) => Number(a.leader) - Number(b.leader) || ROW_FEET[a.row]! - ROW_FEET[b.row]! || b.dLine - a.dLine);
  const used: Array<{ x: number; row: number }> = [];
  for (const r of order) {
    let x = stageX(r.dLine);
    for (const u of used) if (u.row === r.row && Math.abs(u.x - x) < 8) x = u.x + 8;
    used.push({ x, row: r.row });
    const feet = ROW_FEET[r.row]!;
    const anim = SIDE_ANIM[r.code] ?? 'carryRun';
    shadow(c, x, feet + 1, 14);
    drawCharacter(c, x, feet, {
      character: r.player.character as never, colour: r.player.colour, anim,
      t: anim === 'fall' || anim === 'cheer' ? r.poseT : v.t + r.row * 37, view: 'side', prop: 'rugbyBall', facing: 'right',
    });
    const tgt = initial(r.player);
    const ramp = teamRamp(r.player.colour);
    rect(c, x - 3, feet + 3, 7, 9, ramp.dark);
    rect(c, x - 3, feet + 11, 7, 1, ramp.mid);
    text(c, tgt, x - 2, feet + 4, { colour: PAL.white });
    if (r.leader) circle(c, x, feet - 14, 18, PAL.yellow, false);
  }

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
