// The demonstrating hand (docs/art.md, "The hand"): a white glove with an ink
// outline, 16 x 16, pointing up-left, performing one of eight gestures in a
// loop. Everything is a function of game time t: poses and rings step, the
// hand's position glides between keyframes and snaps to whole px.

import { PAL } from './palette';
import { circle, line, rect } from './shapes';
import { sprite, drawSprite } from './sprite';
import { text } from './text';
import type { Bitmap } from './rig/types';

type C = CanvasRenderingContext2D;

export const GESTURES = [
  'pull-release', 'hold-sides', 'drag', 'tap-spot',
  'hold-drag-release', 'tap-timing', 'hold-modulate', 'tap-rhythm',
] as const;
export type GestureId = (typeof GESTURES)[number];

// The plain words that go under each hand on an intro card: two to four words, what the thumb does.
// A game may pass its own caption in play; this is the one the cards and the dev pages use.
export const GESTURE_CAPTIONS: Record<GestureId, string> = {
  'pull-release': 'PULL BACK, LET GO',
  'hold-sides': 'HOLD A SIDE TO TURN',
  drag: 'DRAG ACROSS',
  'tap-spot': 'TAP WHERE IT GOES',
  'hold-drag-release': 'HOLD, DRAG, LET GO',
  'tap-timing': 'TAP IN TIME',
  'hold-modulate': 'HOLD AND LET GO',
  'tap-rhythm': 'TAP ON THE BEAT',
};

// What the hand is doing at an instant.
//   up       hovering over the screen, glove raised
//   press    finger down (squashed glove); a 3-step ring where it landed
//   hold     finger down and staying: a filled ring that pulses
//   release  finger just lifted: a 3-step ring that spreads outwards
export type HandState = 'up' | 'press' | 'hold' | 'release';

type Seg = readonly [ms: number, state: HandState, toDx: number, toDy: number];
interface Script {
  start: readonly [number, number];
  segs: readonly Seg[];
  trail?: boolean;       // press-and-move leaves 2 px dots behind
  reach: number;         // how far below the target the hand gets (caption goes under it)
}

const SCRIPTS: Record<GestureId, Script> = {
  // Press, pull down, hold the pull, let go.
  'pull-release': {
    start: [0, 0], reach: 14, trail: true,
    segs: [[320, 'up', 0, 0], [240, 'press', 0, 0], [560, 'press', 0, 14], [560, 'hold', 0, 14], [200, 'release', 0, 14], [120, 'up', 0, 0]],
  },
  // Hold the left side, then the right side.
  'hold-sides': {
    start: [-21, 6], reach: 6,
    segs: [[240, 'up', -21, 6], [700, 'hold', -21, 6], [140, 'release', -21, 6], [120, 'up', 21, 6], [140, 'press', 21, 6], [700, 'hold', 21, 6], [160, 'release', 21, 6]],
  },
  // Press, slide across, lift.
  drag: {
    start: [-22, 0], reach: 0, trail: true,
    segs: [[320, 'up', -22, 0], [200, 'press', -22, 0], [760, 'press', 22, 0], [240, 'release', 22, 0], [280, 'up', -22, 0]],
  },
  // Hover, one tap, hover.
  'tap-spot': {
    start: [0, 0], reach: 0,
    segs: [[600, 'up', 0, 0], [200, 'press', 0, 0], [200, 'release', 0, 0], [800, 'up', 0, 0]],
  },
  // Hold, drag while holding, let go at the end.
  'hold-drag-release': {
    start: [-14, 6], reach: 6, trail: true,
    segs: [[240, 'up', -14, 6], [560, 'hold', -14, 6], [640, 'hold', 14, -6], [320, 'hold', 14, -6], [200, 'release', 14, -6], [240, 'up', -14, 6]],
  },
  // One tap, timed to a marker crossing the line.
  'tap-timing': {
    start: [0, 0], reach: 0,
    segs: [[1000, 'up', 0, 0], [200, 'press', 0, 0], [200, 'release', 0, 0], [800, 'up', 0, 0]],
  },
  // Hold (the gauge fills), lift (it drains), hold again: the thumb stays where it is.
  'hold-modulate': {
    start: [0, 0], reach: 8,
    segs: [[120, 'up', 0, 0], [760, 'hold', 0, 0], [160, 'release', 0, 0], [280, 'up', 0, 0], [760, 'hold', 0, 0], [160, 'release', 0, 0], [160, 'up', 0, 0]],
  },
  // Two taps in a row, a pause, again.
  'tap-rhythm': {
    start: [0, 0], reach: 0,
    segs: [[320, 'up', 0, 0], [140, 'press', 0, 0], [140, 'release', 0, 0], [220, 'up', 0, 0], [140, 'press', 0, 0], [140, 'release', 0, 0], [900, 'up', 0, 0]],
  },
};

interface Timed { script: Script; starts: number[]; runStarts: number[]; total: number }
const TIMED = Object.fromEntries(
  (Object.keys(SCRIPTS) as GestureId[]).map((id) => {
    const script = SCRIPTS[id];
    const starts: number[] = [];
    const runStarts: number[] = [];
    let at = 0;
    script.segs.forEach((seg, i) => {
      starts.push(at);
      runStarts.push(i > 0 && script.segs[i - 1]![1] === seg[1] ? runStarts[i - 1]! : at);
      at += seg[0];
    });
    return [id, { script, starts, runStarts, total: at } as Timed];
  }),
) as Record<GestureId, Timed>;

// Loop length of a gesture in ms (1600 to 2400).
export function gestureLength(g: GestureId): number {
  return TIMED[g].total;
}

export interface GestureFrame {
  state: HandState;
  index: number;                              // segment index (the stepped keyframe)
  dx: number;                                 // fingertip offset from the target, whole px
  dy: number;
  since: number;                              // ms since this state began
  ringStep: number;                           // 0..2 while a press or release ring is showing, else -1
  ringAt: readonly [number, number];          // where the press ring landed (offset from the target)
  trail: readonly (readonly [number, number])[]; // dots left behind
  loopT: number;                              // t within the loop
}

function locate(g: GestureId, t: number): { i: number; into: number; loopT: number } {
  const { script, starts, total } = TIMED[g];
  const loopT = ((Math.floor(t) % total) + total) % total;
  let i = script.segs.length - 1;
  while (i > 0 && starts[i]! > loopT) i--;
  return { i, into: loopT - starts[i]!, loopT };
}

function posAt(g: GestureId, i: number, into: number): [number, number] {
  const { script } = TIMED[g];
  const seg = script.segs[i]!;
  const from = i === 0 ? script.start : ([script.segs[i - 1]![2], script.segs[i - 1]![3]] as const);
  const k = Math.min(1, into / seg[0]);
  return [Math.round(from[0] + (seg[2] - from[0]) * k), Math.round(from[1] + (seg[3] - from[1]) * k)];
}

export const RING_STEP_MS = 60;
export const RING_STEPS = 3;

export function gestureFrame(g: GestureId, t: number): GestureFrame {
  const timed = TIMED[g];
  const { i, into, loopT } = locate(g, t);
  const seg = timed.script.segs[i]!;
  const [dx, dy] = posAt(g, i, into);
  const since = loopT - timed.runStarts[i]!;
  const step = Math.floor(since / RING_STEP_MS);
  const ringStep = (seg[1] === 'press' || seg[1] === 'release') && step < RING_STEPS ? step : -1;
  const runI = timed.runStarts[i] === timed.starts[i] ? i : (() => {
    let j = i;
    while (j > 0 && timed.runStarts[j - 1] === timed.runStarts[i]) j--;
    return j;
  })();
  const ringAt = posAt(g, runI, 0);
  const trail: [number, number][] = [];
  if (timed.script.trail && (seg[1] === 'press' || seg[1] === 'hold')) {
    for (let k = 1; k <= 5; k++) {
      const back = loopT - k * 100;
      if (back < timed.runStarts[i]!) break;
      const p = locate(g, back);
      const pp = posAt(g, p.i, p.into);
      if (Math.abs(pp[0] - dx) + Math.abs(pp[1] - dy) >= 3) trail.push(pp);
    }
  }
  return { state: seg[1], index: i, dx, dy, since, ringStep, ringAt, trail, loopT };
}

// ---------------------------------------------------------------- the glove

const KEYS: Bitmap['keys'] = { O: 'ink', W: 'white', S: 'silver' };
const HAND_ROWS = [
  '..OO............',
  '.OWWO...........',
  '.OWWO...........',
  '.OWWO...........',
  '.OWWOOOO........',
  '.OWWOWWWOO......',
  '.OWWWWWWWWO.....',
  'OOWWWWWWWWWO....',
  'OWWWWWWWWWWO....',
  '.OWWWWWWWWWO....',
  '..OWWWWWWWWO....',
  '..OWSWSWSWWO....',
  '...OWWWWWWO.....',
  '...OSSSSSSO.....',
  '....OOOOOO......',
  '................',
];
const HAND = sprite({ rows: HAND_ROWS, keys: KEYS });
// Pressed: one row of finger removed, so the glove is 1 px shorter.
const HAND_PRESSED = sprite({ rows: [...HAND_ROWS.slice(0, 2), ...HAND_ROWS.slice(3)], keys: KEYS });
export const HAND_SIZE = 16;
// The fingertip inside the sprite.
const TIP_X = 2;

// Where the hand's top-left sits for a fingertip at (fx, fy).
export function handOrigin(fx: number, fy: number, down: boolean): [number, number] {
  return [fx - TIP_X, down ? fy : fy - 3];
}

// ---------------------------------------------------------------- drawing

function ring(c: C, x: number, y: number, r: number, colour: string): void {
  circle(c, x, y, r, colour, false);
}

// Space the demo needs at scale 1, relative to the target: for layout.
export const HINT_EXTENT = { left: 40, right: 40, up: 24, down: 34 } as const;
export const DEFAULT_HINT_SCALE = 2;

// Height in art px of the canvas a hint needs at a scale (the width is the 180 px phone grid).
export function hintHeight(scale = DEFAULT_HINT_SCALE): number {
  return HINT_EXTENT.up * scale + 27 * scale + 20;
}

// scale: whole number, 2 by default (the glove is too small at 1x). The hand and
// its furniture are drawn at that scale; the caption stays 1x text under them.
export function drawGestureHint(
  c: C, gesture: GestureId, x: number, y: number, t: number, caption?: string, scale = DEFAULT_HINT_SCALE,
): void {
  const k = Math.max(1, Math.round(scale));
  const ox = Math.round(x);
  const oy = Math.round(y);
  const script = TIMED[gesture].script;
  c.save();
  c.translate(ox, oy);
  c.scale(k, k);
  drawDemo(c, gesture, t);
  c.restore();
  if (caption) text(c, caption, ox, oy + (script.reach + 13) * k + 9, { align: 'center', colour: PAL.yellow, shadow: true });
}

// The demo at scale 1 around the origin (the target).
function drawDemo(c: C, gesture: GestureId, t: number): void {
  const f = gestureFrame(gesture, t);
  const script = TIMED[gesture].script;
  const px = 0;
  const py = 0;
  const down = f.state === 'press' || f.state === 'hold';
  const tipX = px + f.dx;
  const tipY = py + f.dy;
  // Targets and furniture, drawn under the hand.
  switch (gesture) {
    case 'pull-release': {
      rect(c, px - 1, py - 1, 3, 3, PAL.mist);
      if (down && f.dy > 0) line(c, px, py, tipX, tipY, PAL.mist);
      if (f.state === 'release' || (f.state === 'up' && f.index === script.segs.length - 1)) {
        const spent = f.state === 'release' ? f.since : 200 + f.since;
        for (const ox of [-4, 0, 4]) {
          const len = ox === 0 ? 7 : 4;
          const top = py - 3 - Math.floor(spent / 40) * 2;
          line(c, px + ox, top, px + ox, top + len, PAL.yellow);
        }
      }
      break;
    }
    case 'hold-sides': {
      // Two half-zones, each with its HOLD label; the one being held lights up.
      const left = f.dx < 0;
      for (const side of [-1, 1]) {
        const lit = down && (side < 0) === left;
        const zx = side < 0 ? px - 39 : px + 3;
        rect(c, zx, py - 10, 36, 32, lit ? PAL.teal : PAL.slate);
        rect(c, zx + 1, py - 9, 34, 30, lit ? PAL.indigo : PAL.navy);
        text(c, 'HOLD', zx + 18, py - 8, { align: 'center', colour: lit ? PAL.teal : PAL.lavender });
      }
      break;
    }
    case 'drag': {
      ring(c, px + 22, py, 3, PAL.mist);
      rect(c, px - 22 - 1, py - 1, 3, 3, PAL.mist);
      break;
    }
    case 'tap-spot': {
      ring(c, px, py, 2, PAL.mist);
      break;
    }
    case 'hold-drag-release': {
      rect(c, px - 14 - 1, py + 6 - 1, 3, 3, PAL.mist);
      ring(c, px + 14, py - 6, 3, PAL.mist);
      break;
    }
    case 'tap-timing': {
      // A marker sweeps a track; the tap lands as it crosses the green zone.
      const ty = py - 20;
      rect(c, px - 30, ty, 60, 8, PAL.ink);
      rect(c, px - 5, ty + 1, 10, 6, PAL.good);
      const sweep = Math.min(1, f.loopT / 2100);
      const mx = px - 28 + Math.round(sweep * 56);
      rect(c, mx - 1, ty - 3, 3, 14, f.loopT >= 1000 ? PAL.white : PAL.yellow);
      break;
    }
    case 'hold-modulate': {
      const gx = px + 22;
      rect(c, gx - 2, py - 12, 5, 26, PAL.ink);
      rect(c, gx - 1, py - 11, 3, 24, PAL.navy);
      // The gauge follows the thumb: up while it is down, down while it is lifted.
      // (One whole loop first, so the level is the same at the end of a loop as at its start.)
      let power = 0;
      for (const upTo of [Infinity, f.loopT]) {
        let at = 0;
        for (const [ms, state] of script.segs) {
          const dt = Math.min(ms, Math.max(0, upTo - at));
          power = Math.max(0, Math.min(1, power + (state === 'press' || state === 'hold' ? dt / 700 : -dt / 600)));
          at += ms;
        }
      }
      const level = py + 13 - Math.round(power * 24);
      rect(c, gx - 1, level, 3, py + 13 - level, down ? PAL.teal : PAL.lavender);
      rect(c, gx - 3, level, 7, 1, PAL.white);
      break;
    }
    case 'tap-rhythm': {
      // Two beats light up as the taps land.
      const taps = [320, 820];
      for (let k = 0; k < 2; k++) {
        const lit = f.loopT >= taps[k]! && f.loopT < taps[k]! + 380;
        rect(c, px - 13 + k * 16, py - 20, 10, 10, lit ? PAL.yellow : PAL.slate);
        if (lit) rect(c, px - 13 + k * 16, py - 20, 10, 1, PAL.white);
      }
      ring(c, px, py, 2, PAL.mist);
      break;
    }
  }

  // The trail of a drag: 2 px dots.
  for (const [dx, dy] of f.trail) rect(c, px + dx, py + dy, 2, 2, PAL.white);

  // Rings.
  if (f.ringStep >= 0) {
    const at = f.state === 'press' ? f.ringAt : [f.dx, f.dy];
    const r = f.state === 'press' ? 2 + f.ringStep * 2 : 3 + f.ringStep * 2;
    ring(c, px + at[0]!, py + at[1]!, r, f.state === 'press' ? PAL.white : PAL.yellow);
  }
  if (f.state === 'hold') {
    const big = Math.floor(f.since / 250) % 2 === 1;
    circle(c, tipX, tipY, big ? 4 : 3, PAL.yellow);
    ring(c, tipX, tipY, big ? 7 : 6, PAL.white);
  }

  // The glove.
  const [hx, hy] = handOrigin(tipX, tipY, down);
  drawSprite(c, down ? HAND_PRESSED : HAND, hx, hy);

}
