// Pure rig geometry shared by the poses and the renderer: where limbs attach,
// two-bone limb solving (so poses are authored as hip, foot and a bend hint
// instead of by hand-placed knees), and the bike's pedals.

import type { Limb, XY } from './types';

export const FRAME = 32;

// Segment lengths used by the pose helpers (the renderer draws whatever joints it is given).
export const UPPER_ARM = 4;
export const LOWER_ARM = 4;
export const UPPER_LEG = 5;
export const LOWER_LEG = 5;

// Where a limb's strip starts, relative to the pose's chest and hip joints.
export function shoulder(chest: XY): XY {
  return [chest[0], chest[1] + 1];
}
export function hipJoint(hip: XY, front: boolean): XY {
  return [hip[0] + (front ? 1 : -1), hip[1]];
}

// Two-bone solve: the middle joint (elbow, knee) for a limb from `root` to `end`,
// bending toward `hint` (a direction, e.g. [1, 0] for a knee that points forward).
// Out of reach: the limb is straight, as long as it can be.
export function solve(root: XY, end: XY, upper: number, lower: number, hint: XY): Limb {
  const dx = end[0] - root[0];
  const dy = end[1] - root[1];
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return [[root[0], root[1] + upper], end];
  const ex = dx / d;
  const ey = dy / d;
  if (d >= upper + lower) {
    const k = upper / (upper + lower);
    return [[Math.round(root[0] + dx * k), Math.round(root[1] + dy * k)], end];
  }
  const a = (upper * upper - lower * lower + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, upper * upper - a * a));
  let px = -ey;
  let py = ex;
  if (px * hint[0] + py * hint[1] < 0) {
    px = -px;
    py = -py;
  }
  return [[Math.round(root[0] + ex * a + px * h), Math.round(root[1] + ey * a + py * h)], end];
}

// A leg from the pose's hip to an ankle; the knee points forward unless told otherwise.
export function leg(hip: XY, front: boolean, ankle: XY, hint: XY = [1, 0]): Limb {
  return solve(hipJoint(hip, front), ankle, UPPER_LEG, LOWER_LEG, hint);
}
// An arm from the pose's chest to a hand; the elbow points down and back unless told otherwise.
export function arm(chest: XY, hand: XY, hint: XY = [-0.5, 1]): Limb {
  return solve(shoulder(chest), hand, UPPER_ARM, LOWER_ARM, hint);
}

// A planted ankle: the foot sprite (4 x 2) hangs from it, so the sole is on row 30.
export const GROUND_ANKLE = 29;

// ---------------------------------------------------------------- bike

// The bike is fixed in the frame; only the crank turns. Both feet sit on the pedals.
export const BIKE = {
  bottomBracket: [15, 22] as XY,
  crank: 3,
  rearHub: [7, 25] as XY,
  frontHub: [25, 25] as XY,
  wheelR: 5.7,
  saddle: [11, 17] as XY,
  headTube: [23, 17] as XY,
};

// Ankle positions for the crank angle (0..7 in 45 degree steps, 0 = forward, 2 = straight down).
// `front` is the foot of the near leg.
export function pedalFeet(crank: number): { front: XY; back: XY } {
  const a = (crank * Math.PI) / 4;
  const px = BIKE.bottomBracket[0] + Math.cos(a) * BIKE.crank;
  const py = BIKE.bottomBracket[1] + Math.sin(a) * BIKE.crank;
  const qx = BIKE.bottomBracket[0] - Math.cos(a) * BIKE.crank;
  const qy = BIKE.bottomBracket[1] - Math.sin(a) * BIKE.crank;
  // the foot's heel (ankle) is 1 px back from the pedal axle and 2 px above its sole
  return {
    front: [Math.round(px) - 1, Math.round(py) - 1],
    back: [Math.round(qx) - 1, Math.round(qy) - 1],
  };
}
