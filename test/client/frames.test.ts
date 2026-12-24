import { describe, expect, it } from 'vitest';
import { CALM_FPS, FAST_FPS, frameDue } from '../../src/client/frames';

// Frames drawn in a second on a screen that offers `hz`.
function drawn(hz: number, fps: number): number {
  let last = -Infinity;
  let n = 0;
  for (let i = 0; i < hz; i++) {
    const now = (i * 1000) / hz;
    if (!frameDue(now, last, fps)) continue;
    last = now;
    n++;
  }
  return n;
}

describe('frame pacing', () => {
  it('never draws a 120 Hz screen more than 60 times a second, and never drops frames on slower ones', () => {
    expect([60, 90, 120].map((hz) => drawn(hz, FAST_FPS))).toEqual([60, 90, 60]);
  });
  it('draws a calm game 30 times a second on any screen', () => {
    expect([60, 90, 120].map((hz) => drawn(hz, CALM_FPS))).toEqual([30, 30, 30]);
  });
});
