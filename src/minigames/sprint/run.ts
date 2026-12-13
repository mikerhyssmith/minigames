// The sprinter's run cycle, authored here (the library's `run` has a short stride and small arms, which at speed read as
// shuffling). Eight frames per cycle (two steps). One foot is on the ground for 45% of the cycle and, while it is, it
// moves back along the ground: its travel is 0.45 * STRIDE_ART[gear] art px. Your own cycle count follows the speed
// (logic.ts strideRate), so at a jog the foot slides a little; rivals' follows distance. The other
// foot swings through high (heel to the seat, then the knee drives), the arms pump opposite the legs with the elbows at
// a right angle, and `lean` pushes the upper body forward at speed. Frames are whole art pixels in the rig's 32 x 32 frame.

import type { Anim, Pose, XY } from '../pixel/rig/types';
import { CYCLE_MS, LEAN_PX } from './logic';

// Art px the planted foot's cycle covers, by gear (your runner is drawn 3x, so 21 is 63 screen px a cycle: a long stride, the foot
// slides back faster than the ground a little). The bounce of the hips, in art px, grows with the gear too.
const STRIDE_ART = [8, 12, 15, 18, 21] as const;
const BOB = [0.6, 1, 1.5, 2, 2.6] as const;

const FRAMES = 8;
const STANCE = 0.45;                       // the share of the cycle a foot is down
const GROUND = 29;                         // the ankle's row on the ground (the rig's GROUND_ANKLE)
const THIGH = 5.4;
const SHIN = 5.4;
const HIP_X = 15;
const HIP_Y = 21;

// Two-bone leg from the hip to the ankle: the knee bends forward (+x).
function knee(h: XY, f: XY): XY {
  const dx = f[0] - h[0];
  const dy = f[1] - h[1];
  const d = Math.min(Math.hypot(dx, dy), THIGH + SHIN - 0.01);
  const ux = dx / (Math.hypot(dx, dy) || 1);
  const uy = dy / (Math.hypot(dx, dy) || 1);
  const a = (THIGH * THIGH - SHIN * SHIN + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, THIGH * THIGH - a * a));
  return [Math.round(h[0] + a * ux + hh * uy), Math.round(h[1] + a * uy - hh * ux)];
}

// The ankle's offset from the hip (x) and height above the ground, by the leg's phase in [0, 1).
function foot(phase: number, sx: number): { x: number; lift: number } {
  if (phase < STANCE) return { x: sx - (2 * sx * phase) / STANCE, lift: 0 };
  const u = (phase - STANCE) / (1 - STANCE);
  const e = u * u * (3 - 2 * u);
  return { x: -sx + 2 * sx * e, lift: (6.5 + 1.1 * sx) * Math.sin(Math.PI * Math.pow(u, 0.8)) };
}

function arm(chest: XY, swing: number): readonly [XY, XY] {
  // swing in [-1, 1]: 1 = the upper arm forward and up. Upper arm 4, forearm 4, the elbow a right angle.
  const th = (swing > 0 ? 52 : 62) * swing * (Math.PI / 180);
  const tf = th + (85 * Math.PI) / 180;
  const e: XY = [Math.round(chest[0] + 4 * Math.sin(th)), Math.round(chest[1] + 4 * Math.cos(th))];
  return [e, [Math.round(e[0] + 4 * Math.sin(tf)), Math.round(e[1] + 4 * Math.cos(tf))]];
}

function frame(k: number, lean: number, sx: number, bobMax: number): Pose {
  const phase = (k + 0.5) / FRAMES;
  const bob = Math.round(bobMax * Math.abs(Math.sin(2 * Math.PI * phase)));
  const hip: XY = [HIP_X, HIP_Y - bob];
  const chest: XY = [HIP_X + 2 + lean, HIP_Y - bob - 8];
  const head: XY = [chest[0] + 1, chest[1] - 5];
  const lf = foot(phase, sx);
  const lb = foot((phase + 0.5) % 1, sx);
  const ff: XY = [Math.round(hip[0] + 1 + lf.x), Math.round(GROUND - lf.lift)];
  const fb: XY = [Math.round(hip[0] + 1 + lb.x), Math.round(GROUND - lb.lift)];
  // the near arm swings forward as the near leg goes back
  const aF = arm(chest, Math.cos(2 * Math.PI * (phase + 0.5)));
  const aB = arm(chest, Math.cos(2 * Math.PI * phase));
  return { head, chest, hip, armFront: aF, armBack: aB, legFront: [knee(hip, ff), ff], legBack: [knee(hip, fb), fb] };
}

const cache = new Map<number, Anim>();
// The run cycle in a gear (0 to 4): the planted foot travels 0.45 * that gear's cycle length, so the stride grows with
// the gear, and the upper body leans further. `t` in ms advances by CYCLE_MS per cycle.
export function sprintRun(gear: number): Anim {
  const g = Math.max(0, Math.min(STRIDE_ART.length - 1, Math.round(gear)));
  let a = cache.get(g);
  if (!a) {
    const sx = (STANCE * STRIDE_ART[g]!) / 2;
    const frames = Array.from({ length: FRAMES }, (_, k) => frame(k, LEAN_PX[g]!, sx, BOB[g]!));
    a = { frames, ms: frames.map(() => CYCLE_MS / FRAMES), loop: true };
    cache.set(g, a);
  }
  return a;
}
