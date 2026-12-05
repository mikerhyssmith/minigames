// Stepped animation helpers: everything is a function of game time, nothing
// tweens (docs/art.md, "Animation timing").

import type { Anim } from './rig/types';

// Total length of one pass of an animation, in ms.
export function animLength(anim: Anim): number {
  let total = 0;
  for (const ms of anim.ms) total += ms;
  return total;
}

// The frame index shown t ms after the animation started: looping anims wrap,
// one-shots hold their last frame.
export function frameAt(anim: Anim, t: number): number {
  const n = anim.frames.length;
  if (n <= 1) return 0;
  const total = animLength(anim);
  if (total <= 0) return 0;
  let at = Math.max(0, t);
  if (anim.loop) at %= total;
  else if (at >= total) return n - 1;
  for (let i = 0; i < n; i++) {
    at -= anim.ms[i] ?? 0;
    if (at < 0) return i;
  }
  return n - 1;
}

// UI timing helpers, for blinks and pops.

// true during the "on" half of a blink (500 on, 500 off by default).
export function blink(t: number, onMs = 500, offMs = 500): boolean {
  const period = onMs + offMs;
  return ((t % period) + period) % period < onMs;
}

// A pop that takes `steps` steps of `stepMs` each: 0 at sinceMs = 0, then 1, 2 ... up to steps.
export function popStep(sinceMs: number, steps = 3, stepMs = 60): number {
  return Math.max(0, Math.min(steps, Math.floor(sinceMs / stepMs)));
}
