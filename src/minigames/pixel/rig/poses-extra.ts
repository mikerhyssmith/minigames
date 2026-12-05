// The second wave of poses (docs/art.md, "Pose list"): extra side poses, the back-view set
// (the player's own figure and ghosts: flat, seen from behind), and the NPC's front-view
// action poses. A front view of a player is the back pose mirrored (see `resolveAnim`).
//
// Back and front poses are drawn flat: the figure is symmetric about x = 16, the right arm
// and leg are `armFront`/`legFront` (screen right in the back view), limbs attach at the
// torso's sides (geometry.ts: flatShoulderDx, flatHipDx), and a lifted foot or hand just
// moves up the frame. Dives and falls are authored upright and rotated with `rotatePose`.

import {
  FLAT_TORSO, GROUND_ANKLE, flatHipDx, flatShoulderDx, pedalFeet, rotatePose, solve,
} from './geometry';
import { ANIMS, pose } from './poses';
import { skiBody, type SkiSet } from './skiset';
import type { Anim, AnimName, Limb, Pose, PropPlacement, XY } from './types';

const G = GROUND_ANKLE;
const SH = flatShoulderDx(FLAT_TORSO);
const HP = flatHipDx(FLAT_TORSO);

interface FSpec {
  chest: XY; hip: XY; head?: XY;
  rh: XY; lh: XY;             // hands: right (armFront), left (armBack)
  rf: XY; lf: XY;             // ankles
  elbowR?: XY; elbowL?: XY; kneeR?: XY; kneeL?: XY;
  props?: PropPlacement[];
  skis?: boolean;
}

// A flat pose: the limbs are solved from the side attach points.
export function fp(s: FSpec): Pose {
  const arm = (dx: number, hand: XY, hint: XY): Limb => solve([s.chest[0] + dx, s.chest[1] + 1], hand, 4, 4, hint);
  const leg = (dx: number, foot: XY, hint: XY): Limb => solve([s.hip[0] + dx, s.hip[1]], foot, 5, 5, hint);
  return {
    head: s.head ?? [s.chest[0], s.chest[1] - 5],
    chest: s.chest, hip: s.hip,
    armFront: arm(SH, s.rh, s.elbowR ?? [1, 0.6]),
    armBack: arm(-SH, s.lh, s.elbowL ?? [-1, 0.6]),
    legFront: leg(HP, s.rf, s.kneeR ?? [0.8, 0]),
    legBack: leg(-HP, s.lf, s.kneeL ?? [-0.8, 0]),
    ...(s.props ? { props: s.props } : {}),
    ...(s.skis ? { skis: true } : {}),
  };
}

const anim = (frames: Pose[], ms: number | number[], loop: boolean): Anim => ({ frames, ms: typeof ms === 'number' ? frames.map(() => ms) : ms, loop });
const rest = (): PropPlacement => ({ kind: 'own', hand: 'front', dir: 0, rest: true });
const gloves = (): PropPlacement => ({ kind: 'gloves', hand: 'both', dir: 0 });
const HIPC: XY = [16, 20];

// ---------------------------------------------------------------- back view

const bIdle = (dy: number, props: PropPlacement[] = [rest()]): Pose => fp({ chest: [16, 11 + dy], hip: [16, 19], rh: [20, 19], lh: [12, 19], rf: [19, G], lf: [13, G], props });

function backRun(carry: boolean): Pose[] {
  const out: Pose[] = [];
  for (let k = 0; k < 6; k++) {
    const th = (k * Math.PI) / 3;
    const sr = Math.sin(th);
    const liftR = Math.round(Math.max(0, sr) * 6);
    const liftL = Math.round(Math.max(0, -sr) * 6);
    const bob = k % 3 === 0 ? 1 : 0;
    out.push(fp({
      chest: [16, 11 + bob], hip: [16, 19 + bob],
      rh: carry ? [21, 17 + bob] : [21, Math.round(19 - 5 * sr)], lh: carry ? [12, 19] : [11, Math.round(19 + 5 * sr)],
      rf: [19, G - liftR], lf: [13, G - liftL], kneeR: [0.5, -0.5], kneeL: [-0.5, -0.5],
      props: [rest()],
    }));
  }
  return out;
}

const RAISED = (): PropPlacement => ({ kind: 'own', hand: 'front', dir: 12 });
const bCheerA = fp({ chest: [16, 11], hip: [16, 19], rh: [23, 3], lh: [9, 3], rf: [19, G], lf: [13, G], elbowR: [1, 0], elbowL: [-1, 0], props: [RAISED()] });
const bCheerB = fp({ chest: [16, 9], hip: [16, 17], rh: [24, 1], lh: [8, 1], rf: [19, G - 3], lf: [13, G - 2], elbowR: [1, 0], elbowL: [-1, 0], props: [RAISED()] });
const bSlump0 = fp({ chest: [16, 12], hip: [16, 19], head: [16, 7], rh: [19, 20], lh: [13, 20], rf: [19, G], lf: [13, G] });
const bSlump1 = fp({ chest: [16, 14], hip: [16, 20], head: [16, 11], rh: [18, 24], lh: [14, 24], rf: [19, G], lf: [13, G], elbowR: [1, 0.2], elbowL: [-1, 0.2] });

const bStand: Pose = fp({ chest: [16, 12], hip: [16, 20], head: [16, 7], rh: [19, 3], lh: [13, 3], rf: [17, G], lf: [15, G], elbowR: [0.3, 0], elbowL: [-0.3, 0], props: [gloves()] });
const bLying = (dx = 0): Pose => rotatePose(bIdle(0, []), 90, HIPC, [dx, 8]);

const bFall = anim([
  fp({ chest: [16, 12], hip: [16, 19], head: [16, 8], rh: [24, 8], lh: [8, 8], rf: [20, G - 1], lf: [13, G], elbowR: [1, 0], elbowL: [-1, 0] }),
  rotatePose(bIdle(0, []), 40, HIPC, [2, 2]),
  bLying(),
], [120, 140, 900], false);

const bDip = fp({ chest: [16, 14], hip: [16, 20], head: [16, 10], rh: [23, 18], lh: [9, 18], rf: [19, G], lf: [13, G - 2], elbowR: [1, 0.2], elbowL: [-1, 0.2] });
const bStumble = anim([
  fp({ chest: [14, 12], hip: [16, 19], head: [13, 7], rh: [23, 9], lh: [6, 11], rf: [20, G - 4], lf: [13, G], elbowR: [1, 0], elbowL: [-1, 0] }),
  fp({ chest: [15, 13], hip: [16, 20], head: [14, 8], rh: [8, 8], lh: [23, 12], rf: [19, G], lf: [11, G - 3], elbowR: [1, 0], elbowL: [-1, 0] }),
], [120, 140], false);

// rugby (back view, ball carried under the arm)
const bCarryIdle = anim([bIdle(0, [rest()]), bIdle(1, [rest()])], 500, true);
const sidestep = (dir: 1 | -1): Anim => anim([
  fp({ chest: [16 + dir * 2, 12], hip: [16, 20], head: [16 + dir * 2, 7], rh: [20, 19], lh: [12, 19], rf: [16 + dir * 7, G], lf: [16 + dir * 1 - 2, G], props: [rest()] }),
  fp({ chest: [16 + dir * 3, 12], hip: [16 + dir, 20], head: [16 + dir * 3, 7], rh: [20, 19], lh: [12, 19], rf: [16 + dir * 7, G], lf: [16 + dir * 2, G], props: [rest()] }),
], [110, 150], false);
const bTackled = anim([
  fp({ chest: [14, 12], hip: [16, 19], head: [13, 7], rh: [22, 11], lh: [9, 14], rf: [19, G], lf: [13, G - 1], elbowR: [1, 0], elbowL: [-1, 0] }),
  rotatePose(bIdle(0, []), 55, HIPC, [1, 2]),
  bLying(),
], [120, 140, 900], false);
const bGetUp = anim([
  bLying(),
  rotatePose(fp({ chest: [16, 12], hip: [16, 19], rh: [19, 21], lh: [13, 21], rf: [19, G], lf: [13, G] }), 60, HIPC, [1, 6]),
  fp({ chest: [16, 15], hip: [16, 22], head: [16, 10], rh: [20, 24], lh: [12, 24], rf: [21, G], lf: [11, G] }),
  bIdle(0, []),
], [200, 160, 160, 200], false);
const bTryDive = anim([
  fp({ chest: [16, 13], hip: [16, 20], head: [16, 8], rh: [20, 4], lh: [12, 4], rf: [19, G], lf: [13, G - 3], props: [{ kind: 'own', hand: 'front', dir: 12, at: [16, 1] }] }),
  rotatePose(fp({ chest: [16, 12], hip: [16, 20], rh: [19, 3], lh: [13, 3], rf: [17, G], lf: [15, G] }), 80, HIPC, [4, 8]),
  bLying(3),
], [100, 220, 900], false);

// football keeper: gloves up, set wide; dives to screen left (mirror for right)
const bKeeperSet = fp({ chest: [16, 13], hip: [16, 21], head: [16, 8], rh: [23, 14], lh: [9, 14], rf: [22, G], lf: [10, G], elbowR: [1, 0.6], elbowL: [-1, 0.6], kneeR: [1, 0], kneeL: [-1, 0], props: [gloves()] });
// One straight, full-stretch body: gloves lead past the head, the body is straight, the near leg
// straight and the far leg bent a little. Every dive is this pose rotated about the hip.
const STRETCH = fp({
  chest: [16, 15], hip: [16, 22], head: [16, 12], rh: [18, 8], lh: [14, 8],
  rf: [17, 32], lf: [14, 31], elbowR: [0.2, 0], elbowL: [-0.2, 0], kneeR: [0.1, 0], kneeL: [-1, 0.2], props: [gloves()],
});
const DIVE_PIVOT: XY = [16, 22];
// deg: how far the body is turned from upright toward screen left (90 minus its elevation above the ground)
function dive(deg: number, shift: XY, hold = 900): Anim {
  return anim([
    rotatePose(STRETCH, -Math.round(deg / 3), DIVE_PIVOT, [-1, 1]), // take-off
    rotatePose(STRETCH, -deg, DIVE_PIVOT, shift),                   // the stretch
  ], [100, hold], false);
}
const keeperJump = anim([
  fp({ chest: [16, 14], hip: [16, 22], head: [16, 10], rh: [20, 15], lh: [12, 15], rf: [20, G], lf: [12, G], kneeR: [1, 0], kneeL: [-1, 0], props: [gloves()] }),
  rotatePose(STRETCH, 0, DIVE_PIVOT, [0, -5]),
], [90, 600], false);
const keeperDown = anim([rotatePose(STRETCH, -88, DIVE_PIVOT, [0, 5])], 500, true);

// baseball (back): at the plate, bat up over the shoulder, then through
const bBatStance = anim([
  fp({ chest: [16, 12], hip: [16, 20], head: [17, 7], rh: [20, 10], lh: [18, 11], rf: [21, G], lf: [11, G], props: [{ kind: 'own', hand: 'both', dir: 11 }] }),
  fp({ chest: [16, 13], hip: [16, 20], head: [17, 8], rh: [20, 11], lh: [18, 12], rf: [21, G], lf: [11, G], props: [{ kind: 'own', hand: 'both', dir: 11 }] }),
], 400, true);
const bBatSwing = anim([
  fp({ chest: [16, 12], hip: [16, 20], head: [17, 7], rh: [20, 10], lh: [18, 11], rf: [21, G], lf: [11, G], props: [{ kind: 'own', hand: 'both', dir: 11 }] }),
  fp({ chest: [17, 12], hip: [16, 20], head: [18, 7], rh: [23, 13], lh: [20, 14], rf: [21, G], lf: [11, G], props: [{ kind: 'own', hand: 'both', dir: 0 }] }),
  fp({ chest: [19, 12], hip: [17, 20], head: [20, 7], rh: [25, 13], lh: [22, 14], rf: [22, G], lf: [12, G], props: [{ kind: 'own', hand: 'both', dir: 14 }] }),
], [150, 90, 330], false);

// skiing (back): skis shown as two short tails
// The hand-drawn ski bodies (skiset.ts) draw the body; these joints only place the hands for handAt and the far icon.
const skiPose = (set: SkiSet, s: Omit<Parameters<typeof fp>[0], 'head'>, step = 0): Pose => ({ ...fp({ ...s, head: skiBody(set, step).head }), skiSet: set, skiStep: step });
const J_TUCK = { chest: [16, 12], hip: [16, 20], rh: [22, 19], lh: [9, 19], rf: [18, 24], lf: [13, 24] } as const;
const bSkiTuck = skiPose('tuck', J_TUCK);
const leanFrames = (set: 'left' | 'right'): Pose[] => [0, 1, 2].map((k) => skiPose(set, set === 'left'
  ? { chest: [13, 12], hip: [15, 20], rh: [18, 19], lh: [6, 19], rf: [18, 24], lf: [13, 24] }
  : { chest: [19, 12], hip: [17, 20], rh: [25, 19], lh: [13, 19], rf: [18, 24], lf: [13, 24] }, k));
const bSkiPush = anim([
  skiPose('tuck', J_TUCK),
  skiPose('push', { chest: [16, 13], hip: [16, 20], rh: [22, 21], lh: [9, 21], rf: [18, 24], lf: [13, 24] }),
], [140, 160], false);
const bSkiFall = anim([
  skiPose('tuck', J_TUCK),
  skiPose('fall', { chest: [18, 23], hip: [12, 23], rh: [22, 17], lh: [8, 20], rf: [8, 27], lf: [5, 27] }, 0),
  skiPose('fall', { chest: [18, 23], hip: [12, 23], rh: [22, 17], lh: [8, 20], rf: [8, 27], lf: [5, 27] }, 1),
], [140, 140, 900], false);

// curling (back): the stone and broom are away from the camera, up the frame
// the sliding lunge from behind: low, the sliding foot under the body, the trailing leg toward the camera
// (short, foreshortened, its sole showing), the throwing arm forward up the screen, the broom held
// horizontal out to the side. No stone: the game draws it on the ice at handAt.
const bCurl = fp({
  chest: [16, 20], hip: [16, 25], head: [16, 15], rh: [19, 12], lh: [9, 23], rf: [21, 30], lf: [14, 28],
  elbowR: [0.3, 0], elbowL: [-1, 0.2], kneeR: [1, 0.4], kneeL: [-1, 0],
  props: [{ kind: 'broom', hand: 'back', dir: 8 }],
});
const bSweep = (d: number, hx: number): Pose => fp({ chest: [16, 14], hip: [16, 21], head: [16, 9], rh: [17 + hx, 18], lh: [15 - hx, 17], rf: [20, G], lf: [12, G], kneeR: [1, 0], kneeL: [-1, 0], props: [{ kind: 'broom', hand: 'both', dir: d }] });

// ---------------------------------------------------------------- the NPC's own front-view poses

const fDefend = fp({ chest: [16, 13], hip: [16, 21], head: [16, 8], rh: [24, 17], lh: [8, 17], rf: [22, G], lf: [10, G], elbowR: [1, 0.6], elbowL: [-1, 0.6], kneeR: [1, 0], kneeL: [-1, 0] });
const fTackle = anim([
  fp({ chest: [18, 15], hip: [16, 21], head: [19, 10], rh: [25, 19], lh: [9, 17], rf: [21, G], lf: [11, G - 1], elbowR: [1, 0.4], elbowL: [-1, 0.4] }),
  rotatePose(fp({ chest: [16, 12], hip: [16, 20], rh: [24, 5], lh: [8, 5], rf: [17, G], lf: [15, G], elbowR: [1, 0], elbowL: [-1, 0] }), -80, HIPC, [-2, 8]),
  rotatePose(bIdle(0, []), -90, HIPC, [-2, 8]),
], [110, 200, 900], false);
const fKickRun = anim([
  fp({ chest: [16, 12], hip: [16, 20], rh: [21, 17], lh: [11, 20], rf: [19, G - 5], lf: [13, G], kneeR: [0.5, -0.5] }),
  fp({ chest: [16, 11], hip: [16, 19], rh: [11, 17], lh: [21, 20], rf: [19, G], lf: [13, G - 5], kneeL: [-0.5, -0.5] }),
], 140, true);
const fKick = anim([
  fp({ chest: [15, 12], hip: [16, 20], rh: [22, 16], lh: [9, 15], rf: [24, 25], lf: [13, G], elbowR: [1, 0.4], elbowL: [-1, 0.4] }),
  fp({ chest: [14, 12], hip: [16, 20], head: [14, 7], rh: [23, 17], lh: [8, 14], rf: [22, 21], lf: [13, G], elbowR: [1, 0.4], elbowL: [-1, 0.4] }),
  fp({ chest: [14, 12], hip: [16, 20], head: [14, 7], rh: [23, 17], lh: [8, 14], rf: [18, 19], lf: [13, G], elbowR: [1, 0.4], elbowL: [-1, 0.4] }),
], [110, 100, 220], false);
const fPitchWind = anim([
  fp({ chest: [16, 12], hip: [16, 20], rh: [18, 14], lh: [14, 14], rf: [19, G], lf: [13, G], elbowR: [0.3, 1], elbowL: [-0.3, 1] }),
  fp({ chest: [16, 11], hip: [16, 19], rh: [17, 5], lh: [15, 5], rf: [19, 23], lf: [13, G], elbowR: [0.3, 0], elbowL: [-0.3, 0] }),
], [250, 350], false);
const fPitch = anim([
  fp({ chest: [16, 11], hip: [16, 19], rh: [17, 4], lh: [15, 12], rf: [19, 24], lf: [13, G], elbowR: [0.3, 0], elbowL: [-0.3, 1] }),
  fp({ chest: [17, 13], hip: [16, 20], head: [17, 8], rh: [20, 8], lh: [11, 15], rf: [21, G], lf: [12, G], elbowR: [1, 0], elbowL: [-1, 1] }),
  fp({ chest: [17, 15], hip: [16, 21], head: [17, 10], rh: [18, 22], lh: [12, 17], rf: [21, G], lf: [12, G], elbowR: [0.5, 1], elbowL: [-1, 1] }),
], [100, 120, 400], false);
const bCatcher = anim([
  fp({ chest: [16, 16], hip: [16, 23], head: [16, 11], rh: [21, 15], lh: [11, 21], rf: [23, G], lf: [9, G], kneeR: [1, 0], kneeL: [-1, 0], props: [gloves()] }),
  fp({ chest: [16, 17], hip: [16, 23], head: [16, 12], rh: [22, 16], lh: [11, 21], rf: [23, G], lf: [9, G], kneeR: [1, 0], kneeL: [-1, 0], props: [gloves()] }),
], 400, true);

// ---------------------------------------------------------------- extra side poses

const sDip = pose({
  chest: [21, 15], hip: [14, 20], head: [25, 12],
  hf: [14, 17], hb: [12, 15], ff: [21, G - 2], fb: [8, G],
  elbowF: [-1, 0.4], elbowB: [-1, 0.2], kneeF: [1, -0.4], kneeB: [0, -1],
});
const sStumble = anim([
  pose({ chest: [20, 13], hip: [15, 20], head: [24, 10], hf: [28, 15], hb: [26, 11], ff: [21, G], fb: [8, 25], elbowF: [0.3, 1], elbowB: [0.3, -1], kneeF: [1, 0], kneeB: [0, 1] }),
  pose({ chest: [22, 15], hip: [16, 21], head: [26, 12], hf: [30, 21], hb: [28, 17], ff: [23, G], fb: [11, 23], elbowF: [0.3, 1], elbowB: [0.3, -1], kneeF: [1, 0], kneeB: [0, 1] }),
], [110, 170], false);
const sBatStance = anim([ANIMS.batSwing.frames[0]!, { ...ANIMS.batSwing.frames[0]!, head: [16, 8], chest: [15, 13] }], 350, true);
const sPedalSprint = anim([0, 1, 2, 3, 4, 5, 6, 7].map((k) => {
  const f = pedalFeet(k);
  return pose({ chest: [19, 9], hip: [13, 15], head: [23, 5], hf: [24, 15], hb: [23, 15], ff: f.front, fb: f.back, elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, -0.5], kneeB: [1, -0.5], bike: { crank: k } });
}), 60, true);
const sSkiPush = anim([
  pose({ chest: [19, 14], hip: [14, 20], head: [22, 10], hf: [14, 22], hb: [12, 20], ff: [16, 27], fb: [11, 27], elbowF: [-1, 0.4], elbowB: [-1, 0.4], kneeF: [1, -0.3], kneeB: [1, -0.3], skis: true, props: [{ kind: 'skiPoles', hand: 'both', dir: 6 }] }),
  pose({ chest: [20, 15], hip: [14, 20], head: [23, 11], hf: [9, 25], hb: [7, 23], ff: [17, 27], fb: [10, 27], elbowF: [-1, 0.2], elbowB: [-1, 0.2], kneeF: [1, -0.3], kneeB: [1, -0.3], skis: true, props: [{ kind: 'skiPoles', hand: 'both', dir: 5 }] }),
  pose({ chest: [19, 13], hip: [14, 19], head: [22, 9], hf: [23, 19], hb: [21, 20], ff: [18, 27], fb: [11, 27], elbowF: [0, 1], elbowB: [0, 1], skis: true, props: [{ kind: 'skiPoles', hand: 'both', dir: 7 }] }),
], [150, 170, 200], false);

// ---------------------------------------------------------------- tables

// Side poses that only exist in the second wave.
export const SIDE_EXTRA: Partial<Record<AnimName, Anim>> = {
  dip: anim([sDip], 400, false),
  stumble: sStumble,
  carryRun: { ...ANIMS.carry },
  batStance: sBatStance,
  pitchWindup: anim([ANIMS.pitch.frames[0]!, ANIMS.pitch.frames[1]!, ANIMS.pitch.frames[2]!], [260, 260, 160], false),
  skiPushOff: sSkiPush,
  pedalSprint: sPedalSprint,
};

// The back view: every pose seen from behind.
export const BACK: Partial<Record<AnimName, Anim>> = {
  idle: anim([bIdle(0), bIdle(1)], 500, true),
  run: anim(backRun(false), 80, true),
  cheer: anim([bCheerA, bCheerB], 180, true),
  slump: anim([bSlump0, bSlump1], [200, 700], false),
  fall: bFall,
  dip: anim([bDip], 400, false),
  stumble: bStumble,
  carryIdle: bCarryIdle,
  carryRun: anim(backRun(true), 80, true),
  sidestepLeft: sidestep(-1),
  sidestepRight: sidestep(1),
  tackled: bTackled,
  getUp: bGetUp,
  tryDive: bTryDive,
  keeperSet: anim([bKeeperSet], 500, true),
  keeperDiveLow: dive(80, [0, 5]),
  keeperDiveMid: dive(60, [-1, -1]),
  keeperDiveHigh: dive(30, [-1, -4]),
  keeperJump,
  keeperDown,
  batStance: bBatStance,
  batSwing: bBatSwing,
  skiTuck: anim([bSkiTuck], 500, true),
  skiLeanLeft: anim(leanFrames('left'), 110, true),
  skiLeanRight: anim(leanFrames('right'), 110, true),
  skiPushOff: bSkiPush,
  skiFall: bSkiFall,
  curlDeliver: anim([bCurl], 500, true),
  sweep: anim([bSweep(12, 0), bSweep(11, 2), bSweep(12, 0), bSweep(13, -2)], 90, true),
  catcherCrouch: bCatcher,
};

// The NPC's own front-view poses; everything else in the front view is the back pose mirrored.
export const FRONT: Partial<Record<AnimName, Anim>> = {
  defendSet: anim([fDefend], 500, true),
  tackleLunge: fTackle,
  kickRunUp: fKickRun,
  kick: fKick,
  pitchWindup: fPitchWind,
  pitch: fPitch,
};

