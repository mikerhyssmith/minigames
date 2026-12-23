// Every shared pose and animation (docs/art.md, "Pose list"), authored once on
// the 32 x 32 frame, figure facing right, planted feet on ankle y = 29 (soles on
// row 30). Poses are STEPPED keyframes in time (never frame counts). Joints are
// pixel corners (see rig/types.ts). Limbs are authored as a hip or chest, an
// end point and a bend hint; geometry.ts solves the elbow or knee.
//
// Props: 'own' is the character's own prop (or the game's, via drawCharacter's
// `prop`). Bows, ski poles, brooms and the curling stone are fixed to their
// poses.

import { GROUND_ANKLE, arm, leg, pedalFeet } from './geometry';
import type { Anim, AnimName, ExtraAnimName, Limb, Pose, PropPlacement, XY } from './types';

const G = GROUND_ANKLE;

export interface Spec {
  chest: XY;
  hip: XY;
  head?: XY;                  // default: sitting on the chest
  hf: XY; hb: XY;             // hands: front, back
  ff: XY; fb?: XY;            // ankles: front, back (omit when legB is given)
  elbowF?: XY; elbowB?: XY;   // bend hints
  kneeF?: XY; kneeB?: XY;
  props?: PropPlacement[];
  skis?: boolean;
  bike?: { crank: number };
  headTurn?: 0 | 1 | 2 | 3;
  armF?: Limb; armB?: Limb; legF?: Limb; legB?: Limb; // explicit limbs override the solver
}

export function pose(s: Spec): Pose {
  return {
    head: s.head ?? [s.chest[0], s.chest[1] - 5],
    chest: s.chest,
    hip: s.hip,
    armFront: s.armF ?? arm(s.chest, s.hf, s.elbowF),
    armBack: s.armB ?? arm(s.chest, s.hb, s.elbowB),
    legFront: s.legF ?? leg(s.hip, true, s.ff, s.kneeF),
    legBack: s.legB ?? leg(s.hip, false, s.fb ?? [s.ff[0] - 4, G], s.kneeB),
    ...(s.headTurn ? { headTurn: s.headTurn } : {}),
    ...(s.props ? { props: s.props } : {}),
    ...(s.skis ? { skis: true } : {}),
    ...(s.bike ? { bike: s.bike } : {}),
  };
}

const rest = (): PropPlacement => ({ kind: 'own', hand: 'front', dir: 0, rest: true });
const own = (hand: 'front' | 'back' | 'both', dir: number, extra: Partial<PropPlacement> = {}): PropPlacement => ({ kind: 'own', hand, dir, ...extra });
const held = (kind: PropPlacement['kind'], hand: 'front' | 'back' | 'both', dir: number, extra: Partial<PropPlacement> = {}): PropPlacement => ({ kind, hand, dir, ...extra });

function anim(frames: Pose[], ms: number | number[], loop: boolean): Anim {
  return { frames, ms: typeof ms === 'number' ? frames.map(() => ms) : ms, loop };
}

// ---------------------------------------------------------------- basics

const idleA = pose({
  chest: [16, 11], hip: [16, 19],
  hf: [19, 20], hb: [13, 20], ff: [18, G], fb: [14, G],
  props: [rest()],
});
const idleB = pose({
  chest: [16, 12], hip: [16, 19],
  hf: [19, 20], hb: [13, 20], ff: [18, G], fb: [14, G],
  props: [rest()],
});

// Leg x offset and lift for the run cycle, by phase in degrees.
function runLeg(deg: number): { x: number; lift: number } {
  const S = 4.5;
  const th = (((deg % 360) + 360) % 360) * Math.PI / 180;
  if (th < Math.PI) return { x: S - 2 * S * (th / Math.PI), lift: 0 };
  const s = (th - Math.PI) / Math.PI;
  return { x: -S + 2 * S * s, lift: 6 * Math.sin(Math.PI * s) };
}

function runFrame(k: number, carry: boolean): Pose {
  const bob = [1, 1, 0, 1, 1, 0][k]!;
  const hip: XY = [15, 19 + bob];
  const chest: XY = [17, 11 + bob];
  const lf = runLeg(60 * k);
  const lb = runLeg(60 * k + 180);
  const ff: XY = [hip[0] + 2 + Math.round(lf.x), G - Math.round(lf.lift)];
  const fb: XY = [hip[0] + 2 + Math.round(lb.x), G - Math.round(lb.lift)];
  const kneeF: XY = [1, lf.lift > 0 ? 0.2 : 0.4];
  const kneeB: XY = [1, lb.lift > 0 ? 0.2 : 0.4];
  if (carry) {
    return pose({
      chest, hip, head: [chest[0] + 1, chest[1] - 5],
      hf: [chest[0] + 6, chest[1] + 5], hb: [chest[0] + 3, chest[1] + 6],
      ff, fb, kneeF, kneeB, elbowF: [0, 1], elbowB: [0, 1],
      props: [rest()],
    });
  }
  const aF = -lf.x;
  const aB = -lb.x;
  const hand = (a: number): XY => [chest[0] + 1 + Math.round(a * 0.9), chest[1] + 8 - Math.round(Math.max(0, a) * 1.3)];
  return pose({
    chest, hip, head: [chest[0] + 1, chest[1] - 5],
    hf: hand(aF), hb: hand(aB), ff, fb, kneeF, kneeB,
    elbowF: aF > 0 ? [0, 1] : [-1, 0.4], elbowB: aB > 0 ? [0, 1] : [-1, 0.4],
    props: [rest()],
  });
}

const cheerA = pose({
  chest: [16, 11], hip: [16, 19], head: [16, 6],
  hf: [21, 3], hb: [11, 3], ff: [19, G], fb: [13, G],
  elbowF: [1, 0], elbowB: [-1, 0], props: [own('front', 12)],
});
const cheerB = pose({
  chest: [16, 9], hip: [16, 17], head: [16, 4],
  hf: [22, 1], hb: [10, 1], ff: [18, G - 3], fb: [14, G - 2],
  elbowF: [1, 0], elbowB: [-1, 0], kneeF: [1, 0.3], kneeB: [-1, 0.3], props: [own('front', 12)],
});

const slump0 = pose({
  chest: [16, 12], hip: [16, 19], head: [17, 7],
  hf: [18, 20], hb: [14, 20], ff: [18, G], fb: [14, G], props: [rest()],
});
const slump1 = pose({
  chest: [15, 14], hip: [16, 20], head: [18, 11],
  hf: [17, 24], hb: [13, 23], ff: [19, G], fb: [13, G],
  elbowF: [1, 0.3], elbowB: [-1, 0.3], kneeF: [1, 0], kneeB: [1, 0], props: [rest()],
});
const slump2 = pose({
  chest: [15, 14], hip: [16, 20], head: [18, 12],
  hf: [17, 24], hb: [13, 24], ff: [19, G], fb: [13, G],
  elbowF: [1, 0.3], elbowB: [-1, 0.3], kneeF: [1, 0], kneeB: [1, 0], props: [rest()],
});

const fall0 = pose({
  chest: [14, 12], hip: [17, 19], head: [12, 7],
  hf: [22, 7], hb: [7, 9], ff: [21, G - 1], fb: [15, G],
  elbowF: [1, -0.5], elbowB: [-1, -0.5], kneeF: [1, 0],
});
const fall1 = pose({
  chest: [11, 17], hip: [18, 21], head: [6, 14],
  hf: [14, 10], hb: [4, 21], ff: [26, 25], fb: [22, G],
  elbowF: [0, -1], elbowB: [-1, 0.5], kneeF: [0.5, -1], kneeB: [0, -1],
});
const fall2 = pose({
  chest: [11, 26], hip: [19, 26], head: [6, 26],
  hf: [16, 29], hb: [8, 22], ff: [27, 28], fb: [27, G],
  elbowF: [0, -1], elbowB: [0, -1], kneeF: [0, -1], kneeB: [0, -1],
});

const catch0 = pose({
  chest: [16, 12], hip: [16, 20], hf: [24, 13], hb: [23, 16], ff: [19, G], fb: [13, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
});
const catch1 = pose({
  chest: [16, 12], hip: [16, 20], hf: [20, 14], hb: [19, 17], ff: [19, G], fb: [13, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 1)],
});

const pass0 = pose({
  chest: [16, 12], hip: [16, 20], hf: [11, 19], hb: [9, 16], ff: [19, G], fb: [12, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0], head: [17, 7],
  props: [own('both', 8)],
});
const pass1 = pose({
  chest: [17, 12], hip: [16, 20], hf: [21, 17], hb: [18, 18], ff: [20, G], fb: [12, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0], head: [18, 7],
  props: [own('both', 1)],
});
const pass2 = pose({
  chest: [17, 12], hip: [16, 20], hf: [25, 14], hb: [22, 15], ff: [20, G], fb: [12, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0], head: [18, 7],
});

// ---------------------------------------------------------------- sprinting

// On your marks: front foot forward, back knee down, hands on the line, head down.
const sprintMarks = pose({
  chest: [19, 21], hip: [12, 22], head: [23, 18],
  hf: [23, 30], hb: [20, 30], ff: [16, G],
  legB: [[9, 28], [4, 29]],
  elbowF: [-0.3, -1], elbowB: [-0.3, -1], kneeF: [1, -0.4],
});
// Set: hips the highest point, arms straight and vertical from the shoulder to the line, the head in
// line with the back (not tucked below the shoulders).
const sprintSet = pose({
  chest: [17, 22], hip: [11, 19], head: [21, 23],
  hf: [18, 30], hb: [17, 30], ff: [15, G], fb: [8, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, -0.5], kneeB: [1, -0.4],
});
const sprintStart0 = pose({
  chest: [21, 14], hip: [14, 19], head: [25, 11],
  hf: [27, 17], hb: [10, 18], ff: [19, 23], fb: [5, G],
  elbowF: [0.3, 1], elbowB: [-1, 0], kneeF: [1, -0.3], kneeB: [0, -1],
});
const sprintStart1 = pose({
  chest: [20, 13], hip: [14, 19], head: [24, 9],
  hf: [12, 16], hb: [25, 15], ff: [20, 24], fb: [8, G],
  elbowF: [-1, 0], elbowB: [0, 1], kneeF: [1, -0.5], kneeB: [0, -1],
});
const sprintStart2 = pose({
  chest: [19, 12], hip: [15, 19], head: [22, 7],
  hf: [24, 16], hb: [10, 14], ff: [20, G], fb: [11, 24],
  elbowF: [0.2, 1], elbowB: [-1, 0.5], kneeF: [1, 0], kneeB: [1, -0.3],
});

// ---------------------------------------------------------------- throwing and hitting

const throw0 = pose({
  chest: [15, 12], hip: [16, 20], head: [14, 7],
  hf: [21, 15], hb: [6, 10], ff: [21, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('back', 3)],
});
const throw1 = pose({
  chest: [17, 12], hip: [16, 20], head: [18, 7],
  hf: [23, 12], hb: [10, 7], ff: [22, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('back', 3)],
});
const throw2 = pose({
  chest: [19, 12], hip: [16, 20], head: [21, 8],
  hf: [27, 12], hb: [10, 10], ff: [22, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('front', 0)],
});
const throw3 = pose({
  chest: [19, 14], hip: [15, 20], head: [21, 10],
  hf: [24, 22], hb: [10, 17], ff: [23, G], fb: [8, G - 2],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [-0.5, 1],
});

const pitch0 = pose({
  chest: [16, 12], hip: [16, 20], head: [17, 7],
  hf: [21, 16], hb: [19, 16], ff: [18, G], fb: [14, G],
  elbowF: [0, 1], elbowB: [0, 1], props: [own('back', 4)],
});
const pitch1 = pose({
  chest: [15, 11], hip: [15, 19], head: [15, 6],
  hf: [19, 13], hb: [18, 14], ff: [20, 24], fb: [14, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0], props: [own('back', 4)],
});
const pitch2 = pose({
  chest: [14, 12], hip: [14, 19], head: [13, 7],
  hf: [24, 12], hb: [8, 8], ff: [24, G], fb: [9, G],
  elbowF: [0, 1], elbowB: [-1, -1], kneeF: [1, 0], kneeB: [1, 0], props: [own('back', 12)],
});
const pitch3 = pose({
  chest: [18, 13], hip: [15, 20], head: [20, 9],
  hf: [26, 14], hb: [9, 8], ff: [23, G], fb: [8, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [0.5, 1],
});
const pitch4 = pose({
  chest: [19, 15], hip: [16, 21], head: [21, 11],
  hf: [14, 20], hb: [27, 20], ff: [23, G], fb: [9, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
});

const bat0 = pose({
  chest: [15, 12], hip: [16, 20], head: [16, 7],
  hf: [12, 9], hb: [11, 11], ff: [21, G], fb: [11, G],
  elbowF: [1, 0.5], elbowB: [1, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 13)],
});
const bat1 = pose({
  chest: [17, 12], hip: [16, 20], head: [18, 7],
  hf: [21, 14], hb: [19, 14], ff: [22, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 14)],
});
const bat2 = pose({
  chest: [19, 12], hip: [16, 20], head: [21, 7],
  hf: [26, 14], hb: [24, 14], ff: [22, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 0)],
});
const bat3 = pose({
  chest: [18, 12], hip: [16, 20], head: [20, 7],
  hf: [14, 7], hb: [16, 9], ff: [22, G], fb: [12, G - 1],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 10)],
});

const kick0 = pose({
  chest: [15, 12], hip: [15, 20], head: [15, 7],
  hf: [19, 18], hb: [10, 16], ff: [9, 25], fb: [16, G],
  elbowF: [1, 0.4], elbowB: [-1, 0.5], kneeF: [-1, 0.3], kneeB: [1, 0],
});
const kick1 = pose({
  chest: [14, 12], hip: [15, 20], head: [14, 7],
  hf: [21, 14], hb: [8, 15], ff: [8, 26], fb: [16, G],
  elbowF: [1, 0.4], elbowB: [-1, 0.5], kneeF: [-1, 0.3], kneeB: [1, 0],
});
const kick2 = pose({
  chest: [14, 12], hip: [15, 20], head: [14, 7],
  hf: [8, 14], hb: [21, 15], ff: [26, 25], fb: [15, G],
  elbowF: [-1, 0.4], elbowB: [1, 0.5], kneeF: [1, 0.2], kneeB: [1, 0],
});
const kick3 = pose({
  chest: [15, 12], hip: [15, 20], head: [15, 7],
  hf: [8, 15], hb: [21, 15], ff: [28, 20], fb: [15, G],
  elbowF: [-1, 0.4], elbowB: [1, 0.5], kneeF: [1, 0.5], kneeB: [1, 0],
});

const serve0 = pose({
  chest: [16, 12], hip: [16, 20], head: [16, 7],
  hf: [19, 19], hb: [14, 19], ff: [19, G], fb: [12, G],
  props: [rest()],
});
const serve1 = pose({
  chest: [15, 12], hip: [15, 20], head: [16, 6],
  hf: [12, 12], hb: [21, 2], ff: [18, G], fb: [11, G],
  elbowF: [-1, 1], elbowB: [1, 0.3], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('front', 11)],
});
const serve2 = pose({
  chest: [14, 12], hip: [15, 20], head: [16, 7],
  hf: [8, 9], hb: [20, 4], ff: [18, G], fb: [10, G],
  elbowF: [-1, 0.5], elbowB: [1, 0.3], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('front', 10)],
});
const serve3 = pose({
  chest: [17, 11], hip: [16, 19], head: [18, 6],
  hf: [22, 3], hb: [13, 14], ff: [19, G - 1], fb: [12, G],
  elbowF: [0.5, 0], elbowB: [-1, 1], kneeF: [1, 0.3], kneeB: [1, 0],
  props: [own('front', 12)],
});
const serve4 = pose({
  chest: [18, 14], hip: [15, 20], head: [20, 9],
  hf: [14, 22], hb: [20, 19], ff: [21, G], fb: [8, G - 3],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('front', 6)],
});

function bounceBall(y: number, x = 24): PropPlacement {
  return own('front', 0, { at: [x, y] });
}
const dribble0 = pose({
  chest: [17, 13], hip: [15, 20], head: [18, 8],
  hf: [22, 14], hb: [12, 17], ff: [20, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0.2], kneeB: [1, 0.2],
  props: [bounceBall(17, 25)],
});
const dribble1 = pose({
  chest: [17, 13], hip: [15, 20], head: [18, 8],
  hf: [23, 20], hb: [12, 17], ff: [20, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0.2], kneeB: [1, 0.2],
  props: [bounceBall(26, 26)],
});
const dribble2 = pose({
  chest: [17, 13], hip: [15, 20], head: [18, 8],
  hf: [23, 22], hb: [12, 17], ff: [20, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0.2], kneeB: [1, 0.2],
  props: [bounceBall(27, 26)],
});
const dribble3 = pose({
  chest: [17, 13], hip: [15, 20], head: [18, 8],
  hf: [23, 19], hb: [12, 17], ff: [20, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0.2], kneeB: [1, 0.2],
  props: [bounceBall(21, 26)],
});

const jump0 = pose({
  chest: [16, 14], hip: [15, 21], head: [17, 9],
  hf: [21, 18], hb: [19, 20], ff: [19, G], fb: [11, G],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 1)],
});
const jump1 = pose({
  chest: [16, 8], hip: [15, 16], head: [17, 3],
  hf: [21, 5], hb: [18, 8], ff: [20, G - 5], fb: [12, G - 4],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('both', 12)],
});
const jump2 = pose({
  chest: [16, 8], hip: [15, 16], head: [17, 3],
  hf: [22, 0], hb: [19, 2], ff: [20, G - 5], fb: [12, G - 4],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  props: [own('front', 1, { at: [24, -1] })],
});
const jump3 = pose({
  chest: [16, 10], hip: [15, 18], head: [17, 5],
  hf: [24, 4], hb: [20, 7], ff: [19, G - 2], fb: [12, G - 2],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
});

// ---------------------------------------------------------------- archery

const bowStance = { hip: [16, 20] as XY, ff: [19, G] as XY, fb: [13, G] as XY };
const bowDraw0 = pose({
  chest: [16, 12], ...bowStance, head: [17, 7],
  hf: [23, 15], hb: [19, 16], elbowF: [0, 1], elbowB: [0, 1],
  props: [held('bow', 'front', 0)],
});
const bowDraw1 = pose({
  chest: [16, 12], ...bowStance, head: [17, 7],
  hf: [24, 12], hb: [17, 13], elbowF: [0, 1], elbowB: [-0.3, 1],
  props: [held('bow', 'front', 0), held('arrow', 'back', 0)],
});
const bowFull = pose({
  chest: [16, 12], ...bowStance, head: [17, 7],
  hf: [24, 12], hb: [13, 11], elbowF: [0, 1], elbowB: [-0.5, -1],
  props: [held('bow', 'front', 0), held('arrow', 'back', 0)],
});
const bowFull2 = pose({
  chest: [16, 12], ...bowStance, head: [17, 7],
  hf: [24, 12], hb: [12, 11], elbowF: [0, 1], elbowB: [-0.5, -1],
  props: [held('bow', 'front', 0), held('arrow', 'back', 0)],
});
const bowRel0 = pose({
  chest: [16, 12], ...bowStance, head: [17, 7],
  hf: [24, 12], hb: [10, 12], elbowF: [0, 1], elbowB: [-0.5, -1],
  props: [held('bow', 'front', 0), held('arrow', 'front', 0, { at: [25, 11] })],
});
const bowRel1 = pose({
  chest: [15, 12], ...bowStance, head: [16, 7],
  hf: [23, 13], hb: [7, 14], elbowF: [0, 1], elbowB: [-0.5, 1],
  props: [held('bow', 'front', 1)],
});

// ---------------------------------------------------------------- skiing

const skiA = 27; // planted ankle: the skis sit 2 px under the boots
const skiTuck = pose({
  chest: [19, 14], hip: [13, 19], head: [22, 10],
  hf: [24, 19], hb: [22, 20], ff: [14, skiA], fb: [11, skiA],
  elbowF: [-0.5, 1], elbowB: [-0.5, 1], kneeF: [1, -0.4], kneeB: [1, -0.5],
  skis: true, props: [held('skiPoles', 'both', 9)],
});
const skiLeft = pose({
  chest: [14, 12], hip: [16, 19], head: [12, 7],
  hf: [18, 19], hb: [10, 18], ff: [20, skiA], fb: [13, skiA],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [1, 0],
  skis: true, props: [held('skiPoles', 'both', 5)],
});
const skiRight = pose({
  chest: [18, 12], hip: [15, 19], head: [20, 7],
  hf: [24, 17], hb: [20, 19], ff: [19, skiA], fb: [11, skiA],
  elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  skis: true, props: [held('skiPoles', 'both', 3)],
});

// ---------------------------------------------------------------- cycling

function pedalFrame(crank: number): Pose {
  const f = pedalFeet(crank);
  return pose({
    chest: [18, 10], hip: [11, 16], head: [22, 6],
    hf: [24, 15], hb: [23, 15], ff: f.front, fb: f.back,
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, -0.5], kneeB: [1, -0.5],
    bike: { crank },
  });
}

// Static on the bike: the crank is fixed, the rider is the pose.
function onBike(s: Omit<Spec, 'ff' | 'fb'> & { ff?: XY; fb?: XY }, crank: number): Pose {
  const f = pedalFeet(crank);
  return pose({ ...s, ff: s.ff ?? f.front, fb: s.fb ?? f.back, bike: { crank }, kneeF: s.kneeF ?? [1, -0.5], kneeB: s.kneeB ?? [1, -0.5] });
}
// Astride the bike with one foot down.
const bikeIdleA = onBike({ chest: [16, 10], hip: [12, 18], head: [18, 5], hf: [24, 15], hb: [23, 15], ff: [17, G], elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0.1] }, 0);
const bikeIdleB = onBike({ chest: [16, 11], hip: [12, 18], head: [18, 6], hf: [24, 15], hb: [23, 15], ff: [17, G], elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0.1] }, 0);
const bikeUpA = onBike({ chest: [13, 9], hip: [11, 16], head: [14, 4], hf: [22, 3], hb: [4, 3], elbowF: [1, 0], elbowB: [-1, 0] }, 1);
const bikeUpB = onBike({ chest: [13, 9], hip: [11, 16], head: [14, 4], hf: [22, 3], hb: [4, 3], elbowF: [1, 0], elbowB: [-1, 0] }, 3);
const bikeSlump0 = onBike({ chest: [17, 12], hip: [11, 17], head: [20, 9], hf: [24, 17], hb: [23, 17], elbowF: [0, 1], elbowB: [0, 1] }, 0);
const bikeSlump1 = onBike({ chest: [18, 14], hip: [11, 17], head: [21, 12], hf: [24, 18], hb: [23, 18], elbowF: [0, 1], elbowB: [0, 1] }, 0);

// ---------------------------------------------------------------- curling

const curlDeliver = pose({
  chest: [18, 21], hip: [12, 23], head: [21, 16],
  hf: [24, 28], hb: [9, 22], ff: [17, G], fb: [4, G],
  elbowF: [0, 1], elbowB: [-1, 1], kneeF: [1, -0.2], kneeB: [0, 1],
  props: [held('curlingStone', 'front', 0, { layer: 'front' })],
});
function sweepFrame(d: number, swing: number): Pose {
  return pose({
    chest: [19, 14], hip: [14, 20], head: [21, 9],
    hf: [24 + swing, 20], hb: [20 - swing, 22], ff: [20, G], fb: [11, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, -0.2], kneeB: [1, 0.2],
    props: [held('broom', 'both', d)],
  });
}

// ---------------------------------------------------------------- water and ice

// Freestyle along the body's line: each arm reaches long, enters, pulls through under the body,
// and recovers back over it, never straight through the torso. The two arms are half a cycle apart.
const SWIM_ARM: XY[] = [[31, 17], [30, 21], [25, 27], [15, 28], [11, 21], [19, 15]];
function swimFrame(k: number): Pose {
  const kick = k % 2 === 0 ? 1 : -1;
  return pose({
    chest: [21, 22], hip: [13, 22], head: [27, 22], headTurn: k === 3 ? 0 : 1,
    hf: SWIM_ARM[k % 6]!, hb: SWIM_ARM[(k + 3) % 6]!, ff: [3, 21 + kick], fb: [3, 23 - kick],
    elbowF: [0, -1], elbowB: [0, -1], kneeF: [0, 1], kneeB: [0, 1],
  });
}

function skateFrame(k: number): Pose {
  const push = k % 2 === 0;
  return pose({
    chest: [19, 13], hip: [14, 19], head: [21, 8],
    hf: push ? [14, 20] : [23, 18], hb: push ? [24, 18] : [9, 20],
    ff: push ? [20, G] : [24, G], fb: push ? [4, G - 1] : [11, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [-0.5, 1],
    props: [rest()],
  });
}

// ---------------------------------------------------------------- the table

export const ANIMS: Record<Exclude<AnimName, 'wave' | 'rest' | ExtraAnimName>, Anim> = {
  idle: anim([idleA, idleB], 500, true),
  run: anim([0, 1, 2, 3, 4, 5].map((k) => runFrame(k, false)), 80, true),
  carry: anim([0, 1, 2, 3, 4, 5].map((k) => runFrame(k, true)), 80, true),
  cheer: anim([cheerA, cheerB], 180, true),
  slump: anim([slump0, slump1, slump2], [150, 200, 600], false),
  fall: anim([fall0, fall1, fall2], [120, 120, 800], false),
  catch: anim([catch0, catch1], [160, 300], false),
  pass: anim([pass0, pass1, pass2], [140, 100, 200], false),
  sprintMarks: anim([sprintMarks], 500, true),
  sprintSet: anim([sprintSet], 500, true),
  sprintStart: anim([sprintStart0, sprintStart1, sprintStart2], 60, false),
  throw: anim([throw0, throw1, throw2, throw3], [110, 100, 160, 200], false),
  pitch: anim([pitch0, pitch1, pitch2, pitch3, pitch4], [120, 140, 100, 160, 200], false),
  batSwing: anim([bat0, bat1, bat2, bat3], [160, 70, 140, 220], false),
  kick: anim([kick0, kick1, kick2, kick3], [120, 90, 160, 200], false),
  serve: anim([serve0, serve1, serve2, serve3, serve4], [120, 160, 120, 140, 200], false),
  dribble: anim([dribble0, dribble1, dribble2, dribble3], 90, true),
  jumpShot: anim([jump0, jump1, jump2, jump3], [140, 100, 140, 220], false),
  bowDraw: anim([bowDraw0, bowDraw1, bowFull], [140, 140, 160], false),
  bowHold: anim([bowFull, bowFull2], [500, 500], true),
  bowRelease: anim([bowRel0, bowRel1], [100, 400], false),
  skiTuck: anim([skiTuck], 500, true),
  skiLeanLeft: anim([skiLeft], 500, true),
  skiLeanRight: anim([skiRight], 500, true),
  bikeIdle: anim([bikeIdleA, bikeIdleB], 500, true),
  bikeArmsUp: anim([bikeUpA, bikeUpB], 180, true),
  bikeSlump: anim([bikeSlump0, bikeSlump1], [250, 600], false),
  pedal: anim([0, 1, 2, 3, 4, 5, 6, 7].map(pedalFrame), 70, true),
  curlDeliver: anim([curlDeliver], 500, true),
  sweep: anim([sweepFrame(4, -1), sweepFrame(3, 1), sweepFrame(4, -1), sweepFrame(5, 1)], 90, true),
  swim: anim([0, 1, 2, 3, 4, 5].map(swimFrame), 100, true),
  skate: anim([0, 1, 2, 3].map(skateFrame), 160, true),
};
