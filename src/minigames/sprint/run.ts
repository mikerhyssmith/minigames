// The sprinter's run cycle, authored here (the library's `run` has a short stride and small arms, which at speed read as
// shuffling). A cartoon sprint: the legs are longer than the library's and open wide (at top gear the front foot reaches
// ten art px ahead of the hip and the back foot kicks twelve behind and up, a split about the runner's own height), there
// is a flight between the steps when both feet are off the ground and the whole body rises, and a squash as a foot lands.
// The arms swing big and opposite the legs (the front hand up at the face, the back hand well behind the hip), the torso
// leans hard in the upper gears and sways with each stride, the head dips on landing.
//
// The lower gears run a full eight-frame cycle. The top two gears run FOUR bold key poses (contact, reach, contact, reach)
// that each last long enough to read on a phone (about 100 ms at five strides a second); draw.ts blurs the legs between
// them in top gear. Rivals and the stage use the same cycle at their scale. Frames are whole art pixels in the rig's frame.

import type { Anim, Pose, XY } from '../pixel/rig/types';
import { CYCLE_MS } from './logic';

const GROUND = 29;                         // the ankle's row on the ground (the rig's GROUND_ANKLE)
const HIP_X = 15;

interface Gait {
  hipH: number;     // the hip's height above the ankle line when a foot is planted
  leg: number;      // thigh and shin length
  front: number;    // how far ahead of the hip the front foot reaches
  back: number;     // how far behind the hip the back foot kicks
  land: number;     // where the planted foot lands, ahead of the hip, and where it leaves behind it
  leave: number;
  kick: number;     // the back foot's height as it kicks
  swing: number;    // the knee-up height of the passing foot
  reachUp: number;  // how high the front foot is as it reaches
  rise: number;     // the body's rise in flight
  squash: number;   // the body's drop as a foot lands
  stance: number;   // the share of a cycle one foot is down
  lean: number;     // chest forward of the hip
  armF: number;     // the arm's forward and back swing, degrees
  armB: number;
  sway: number;     // the chest's counter-swing against the legs
  keys: boolean;    // four key poses instead of eight frames
}

const G: readonly Gait[] = [
  { hipH: 8.6, leg: 5.6, front: 2.6, back: 2.6, land: 1.8, leave: 1.8, kick: 5, swing: 6, reachUp: 0, rise: 0.6, squash: 0, stance: 0.45, lean: 5, armF: 55, armB: 60, sway: 0, keys: false },
  { hipH: 9.2, leg: 5.8, front: 5.5, back: 5.5, land: 2.5, leave: 3.5, kick: 6, swing: 6.5, reachUp: 0.5, rise: 1, squash: 0, stance: 0.45, lean: 3, armF: 65, armB: 65, sway: 0, keys: false },
  { hipH: 10, leg: 6.4, front: 7, back: 7.5, land: 3, leave: 4.5, kick: 6.5, swing: 7, reachUp: 1.5, rise: 1.8, squash: 0.5, stance: 0.4, lean: 4, armF: 75, armB: 80, sway: 0.5, keys: false },
  { hipH: 10.4, leg: 7, front: 8.5, back: 10, land: 3.5, leave: 5.5, kick: 8, swing: 7, reachUp: 2.5, rise: 2.6, squash: 1, stance: 0.36, lean: 5, armF: 78, armB: 100, sway: 1, keys: true },
  { hipH: 10.8, leg: 7.6, front: 10, back: 12, land: 4, leave: 6.5, kick: 9, swing: 7, reachUp: 3, rise: 3.2, squash: 1.5, stance: 0.33, lean: 7, armF: 80, armB: 112, sway: 1.5, keys: true },
];

const rad = (d: number): number => (d * Math.PI) / 180;

// Two-bone leg from the hip to the ankle: the knee bends forward (+x). A leg that cannot reach is drawn straight.
function knee(h: XY, f: XY, leg: number): XY {
  const dx = f[0] - h[0];
  const dy = f[1] - h[1];
  const len = Math.hypot(dx, dy) || 1;
  const d = Math.min(len, 2 * leg - 0.01);
  const ux = dx / len;
  const uy = dy / len;
  const a = d / 2;
  const hh = Math.sqrt(Math.max(0, leg * leg - a * a));
  return [Math.round(h[0] + a * ux + hh * uy), Math.round(h[1] + a * uy - hh * ux)];
}

const smooth = (u: number): number => u * u * (3 - 2 * u);

// Smooth steps through control points [u, value].
function through(pts: readonly (readonly [number, number])[], u: number): number {
  for (let i = 1; i < pts.length; i++) {
    const [u1, v1] = pts[i]!;
    if (u <= u1) {
      const [u0, v0] = pts[i - 1]!;
      return v0 + (v1 - v0) * smooth((u - u0) / (u1 - u0));
    }
  }
  return pts[pts.length - 1]![1];
}

// A foot's offset from the hip (x) and height above the ground, by the leg's own phase in [0, 1). The planted foot
// slides back; the free foot kicks up behind (at u = .15), the knee drives through (the heel under the seat), and the
// foot reaches ahead (u = .85) and drops to the ground.
function foot(q: number, g: Gait): { x: number; lift: number } {
  if (q < g.stance) {
    const s = q / g.stance;
    return { x: g.land - (g.land + g.leave) * s, lift: 0 };
  }
  const u = (q - g.stance) / (1 - g.stance);
  const x = through([[0, -g.leave], [0.15, -g.back], [0.5, g.land * 0.3], [0.85, g.front], [1, g.land + (g.front - g.land) * 0.3]], u);
  const lift = through([[0, 0], [0.15, g.kick], [0.5, g.swing], [0.85, g.reachUp + 1], [1, 0]], u);
  return { x, lift };
}

function arm(chest: XY, swing: number, g: Gait): readonly [XY, XY] {
  // swing in [-1, 1]: 1 = the upper arm forward (up to the horizontal), -1 = back. Upper arm and forearm 4.5.
  const th = rad(swing > 0 ? g.armF * swing : g.armB * swing);
  const bend = 72 - 32 * Math.max(0, -swing);       // the elbow opens as the arm goes back, so the hand trails the hip
  const tf = th + rad(bend);
  const e: XY = [Math.round(chest[0] + 4.5 * Math.sin(th)), Math.round(chest[1] + 4.5 * Math.cos(th))];
  return [e, [Math.round(e[0] + 4.5 * Math.sin(tf)), Math.round(e[1] + 4.5 * Math.cos(tf))]];
}

// `crouch` (0 to 3): the drive out of the blocks, a lower body leaning further, rising as the first gear is run.
function frame(phase: number, g: Gait, crouch: number): Pose {
  const c = crouch;
  // lowest as a foot is mid-stance, highest mid-flight
  const wave = (1 - Math.cos(4 * Math.PI * (phase - g.stance / 2))) / 2;
  const bob = Math.round(-g.squash * (1 - wave) + g.rise * wave - 0.4 * c);
  const hipY = Math.round(GROUND - g.hipH - bob + (c > 0 ? c : 0));
  const hip: XY = [HIP_X, hipY];
  const lean = g.lean + (c > 0 ? c + 1 : 0) + Math.round(1.5 * (wave - 0.5) * (g.keys ? 1 : 0));
  // the chest sways against the leading leg (front leg forward = chest back), the torso stretching in flight
  const sw = -g.sway * Math.cos(2 * Math.PI * (phase - 0.925));
  const tLen = 9 + Math.round(1 * wave) - (g.squash > 0 && wave < 0.2 ? 1 : 0);
  const chest: XY = [Math.round(HIP_X + lean + sw), Math.round(hipY - Math.sqrt(Math.max(16, tLen * tLen - lean * lean)))];
  // the head dips as the foot lands, and lifts in flight
  const head: XY = [chest[0] + 2, chest[1] - 5 + (wave < 0.3 ? 1 : 0) + (c > 1 ? 1 : 0)];
  const lf = foot(phase, g);
  const lb = foot((phase + 0.5) % 1, g);
  const ff: XY = [Math.round(hip[0] + 1 + lf.x), Math.round(GROUND - lf.lift)];
  const fb: XY = [Math.round(hip[0] + 1 + lb.x), Math.round(GROUND - lb.lift)];
  const sw2 = Math.max(-1, Math.min(1, (g.keys ? 1.4 : 1) * Math.cos(2 * Math.PI * (phase - 0.3))));
  const aF = arm(chest, sw2, g);
  const aB = arm(chest, -sw2, g);
  return { head, chest, hip, armFront: aF, armBack: aB, legFront: [knee(hip, ff, g.leg), ff], legBack: [knee(hip, fb, g.leg), fb] };
}

// The two poses the top gears hold: a foot landing (mid-stance) and the stride's flight (the front foot reaching).
const KEYS = [0.175, 0.425, 0.675, 0.925] as const;

const cache = new Map<number, Anim>();
// The run cycle in a gear (0 to 4). In the first gear `drive` (0 to 3, by the quarter of that gear's speed; 3 for anyone
// not being watched closely) is the drive out of the blocks: low and leaning at 0, rising to the stride by 3.
export function sprintRun(gear: number, drive = 3): Anim {
  const gi = Math.max(0, Math.min(G.length - 1, Math.round(gear)));
  const c = gi === 0 ? Math.max(0, Math.min(3, Math.round(drive))) : 0;
  const key = gi * 4 + c;
  let a = cache.get(key);
  if (!a) {
    const g = G[gi]!;
    const phases = g.keys ? KEYS : Array.from({ length: 8 }, (_, k) => (k + 0.5) / 8);
    const frames = phases.map((p) => frame(p, g, gi === 0 ? 3 - c : 0));
    a = { frames, ms: frames.map(() => CYCLE_MS / frames.length), loop: true };
    cache.set(key, a);
  }
  return a;
}

// Whether a gear holds four key poses (draw.ts blurs the legs between them in top gear).
export const isKeyed = (gear: number): boolean => G[Math.max(0, Math.min(G.length - 1, Math.round(gear)))]!.keys;
