import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PAL, teamRamp, ALPHA } from '../../src/minigames/pixel/palette';
import { PX_H, PX_W, choosePixelScale, toPx } from '../../src/minigames/pixel/canvas';
import { GLYPHS, GLYPH_H, GLYPH_W, ICON, glyphRuns, hasGlyph } from '../../src/minigames/pixel/font';
import { text, textWidth } from '../../src/minigames/pixel/text';
import { circle, dither, line, rect, shadow } from '../../src/minigames/pixel/shapes';
import { resolveKey, spriteColours } from '../../src/minigames/pixel/sprite';
import { animLength, blink, frameAt, popStep } from '../../src/minigames/pixel/anim';
import { inkOn, panel, tag } from '../../src/minigames/pixel/ui';
import type { Anim, Bitmap } from '../../src/minigames/pixel/rig/types';

// A context that records filled pixels.
function fake() {
  const px = new Map<string, string>();
  const calls: Array<{ x: number; y: number; w: number; h: number; colour: string; alpha: number }> = [];
  const c = {
    fillStyle: '#000', globalAlpha: 1,
    fillRect(x: number, y: number, w: number, h: number) {
      calls.push({ x, y, w, h, colour: this.fillStyle, alpha: this.globalAlpha });
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px.set(`${x + i},${y + j}`, this.fillStyle);
    },
  };
  return { c: c as unknown as CanvasRenderingContext2D, px, calls };
}

describe('grid', () => {
  it('converts logical units to px', () => {
    expect(PX_W * 2).toBe(360);
    expect(PX_H * 2).toBe(640);
    expect(toPx(101)).toBe(51);
    expect(toPx(100)).toBe(50);
  });

  it('uses a whole scale on a 390 x 844 phone at DPR 3 (6 device px per px)', () => {
    const l = choosePixelScale(390 * 3, 844 * 3, PX_W, PX_H);
    expect(l.whole).toBe(true);
    expect(l.scale).toBe(6);
    expect(l.destW).toBe(1080);
    expect(l.offX).toBe(45);
    expect(Number.isInteger(l.offY)).toBe(true);
  });

  it('falls back to a fractional scale when whole would be under 80% of the fit', () => {
    // fit = 5.4 (width 972), floor 5 = 92.6%: whole. fit 1.9 floor 1 = 52.6%: fractional.
    expect(choosePixelScale(972, 2000, 180, 320).scale).toBe(5);
    const l = choosePixelScale(342, 2000, 180, 320);
    expect(l.whole).toBe(false);
    expect(l.scale).toBeCloseTo(1.9, 5);
    expect(l.destW).toBe(342);
    // 320 x 568 at DPR 2: fit 3.555, floor 3 is 84.4%: whole.
    expect(choosePixelScale(640, 1136, 180, 320).scale).toBe(3);
    // fit 5.9 floor 5 = 84.7%: whole.
    expect(choosePixelScale(1062, 2000, 180, 320).scale).toBe(5);
    expect(choosePixelScale(640, 980, 180, 320).scale).toBe(3);
  });

  it('never goes below a whole px by whole logic, and offsets are whole', () => {
    const l = choosePixelScale(100, 100, 180, 320);
    expect(l.whole).toBe(false);
    expect(l.scale).toBeLessThan(1);
    for (const [w, h] of [[390, 844], [1280, 720], [333, 777], [1920, 1080]] as const) {
      const r = choosePixelScale(w * 2.625, h * 2.625, 320, 180);
      expect(Number.isInteger(r.offX) && Number.isInteger(r.offY)).toBe(true);
      expect(r.destW).toBeLessThanOrEqual(Math.round(w * 2.625));
    }
  });

  it('stage grid: 4 css px per px at 1280 x 720', () => {
    expect(choosePixelScale(1280, 720, 320, 180).scale).toBe(4);
    expect(choosePixelScale(1920, 1080, 320, 180).scale).toBe(6);
  });
});

describe('font', () => {
  const needed = [
    ...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
    ...".,!?:'-+/%#()x ",
    ...Object.values(ICON),
  ];

  it('covers letters, digits, punctuation and icons', () => {
    for (const ch of needed) expect(hasGlyph(ch), ch).toBe(true);
  });

  it('has 9 rows of 5 columns for every glyph', () => {
    for (const [ch, rows] of Object.entries(GLYPHS)) {
      expect(rows.length, ch).toBe(GLYPH_H);
      for (const r of rows) expect(r, ch).toMatch(/^[#.]{5}$/);
      expect(r_len(rows), ch).toBe(GLYPH_W);
    }
  });

  it('draws visible glyphs with ink, and only descenders below the baseline', () => {
    for (const ch of needed.filter((x) => x !== ' ')) expect(glyphRuns(ch).length, ch).toBeGreaterThan(0);
    const below = (ch: string): boolean => glyphRuns(ch).some(([row]) => row >= 7);
    for (const ch of 'gjpqy,') expect(below(ch), ch).toBe(true);
    for (const ch of 'abcdefhiklmnorstuvwxzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') expect(below(ch), ch).toBe(false);
  });

  it('keeps lower case x-height on rows 2 to 6', () => {
    for (const ch of 'aceimnorsuvwxz') expect(Math.min(...glyphRuns(ch).filter(([r]) => !(ch === 'i')).map(([r]) => r)), ch).toBeGreaterThanOrEqual(2);
  });

  it('measures 30 characters across a 180 px arena', () => {
    expect(textWidth('')).toBe(0);
    expect(textWidth('a')).toBe(5);
    expect(textWidth('a'.repeat(30))).toBe(179);
    expect(textWidth('ab', 2)).toBe(22);
    expect(textWidth('ab', 2.4)).toBe(22);
  });

  it('aligns by width and draws whole px at whole scales', () => {
    const left = fake();
    text(left.c, 'Hi', 10, 20, { scale: 2 });
    const right = fake();
    text(right.c, 'Hi', 10 + textWidth('Hi', 2), 20, { scale: 2, align: 'right' });
    expect([...right.px.keys()].sort()).toEqual([...left.px.keys()].sort());
    for (const k of left.calls) {
      expect(Number.isInteger(k.x) && Number.isInteger(k.y)).toBe(true);
      expect(k.h).toBe(2);
    }
    const centre = fake();
    text(centre.c, 'Hi', 50.4, 20, { scale: 2, align: 'center' });
    for (const k of centre.calls) expect(Number.isInteger(k.x)).toBe(true);
  });

  it('draws the shadow in ink one px below', () => {
    const f = fake();
    text(f.c, '!', 0, 0, { shadow: true, colour: PAL.yellow });
    expect(f.px.get('2,0')).toBe(PAL.yellow);
    expect(f.px.get('2,1')).toBe(PAL.yellow);
    expect(f.px.get('2,7')).toBe(PAL.ink); // the shadow of row 6
  });
});

function r_len(rows: readonly string[]): number {
  return Math.max(...rows.map((r) => r.length));
}

describe('shapes', () => {
  it('rounds rects to whole px', () => {
    const f = fake();
    rect(f.c, 1.4, 2.6, 3.2, 1.1, PAL.white);
    for (const k of f.calls) for (const v of [k.x, k.y, k.w, k.h]) expect(Number.isInteger(v)).toBe(true);
    expect(f.calls[0]!.x).toBe(1);
    const e = fake();
    rect(e.c, 0, 0, 0, 5, PAL.white);
    expect(e.calls.length).toBe(0);
  });

  it('draws a line with both ends and one px per step', () => {
    const f = fake();
    line(f.c, 0, 0, 9, 4, PAL.white);
    expect(f.px.has('0,0') && f.px.has('9,4')).toBe(true);
    expect(f.px.size).toBe(10);
    const g = fake();
    line(g.c, 5, 5, 5, 5, PAL.white);
    expect(g.px.size).toBe(1);
  });

  it('draws symmetrical circles, filled and ring', () => {
    for (const r of [1, 2, 3, 5, 8]) {
      const f = fake();
      circle(f.c, 20, 20, r, PAL.white);
      for (const k of f.px.keys()) {
        const [x, y] = k.split(',').map(Number) as [number, number];
        expect(f.px.has(`${40 - x},${y}`), `${r} ${k}`).toBe(true);
        expect(f.px.has(`${x},${40 - y}`), `${r} ${k}`).toBe(true);
      }
      expect(f.px.has('20,20')).toBe(true);
      const ring = fake();
      circle(ring.c, 20, 20, r, PAL.white, false);
      expect(ring.px.has('20,20')).toBe(false);
      expect(ring.px.has(`${20 + r},20`)).toBe(true);
      expect(ring.px.size).toBeLessThan(f.px.size);
    }
    const dot = fake();
    circle(dot.c, 3, 3, 0, PAL.white);
    expect(dot.px.size).toBe(1);
  });

  it('dithers a 2 x 2 checker anchored to the grid', () => {
    const f = fake();
    dither(f.c, 0, 0, 4, 4, PAL.water, PAL.waterD);
    expect(f.px.get('0,0')).toBe(PAL.water);
    expect(f.px.get('1,1')).toBe(PAL.water);
    expect(f.px.get('2,0')).toBe(PAL.waterD);
    expect(f.px.get('3,1')).toBe(PAL.waterD);
    expect(f.px.get('0,2')).toBe(PAL.waterD);
    expect(f.px.get('2,2')).toBe(PAL.water);
    // an odd start does not shift the checker
    const g = fake();
    dither(g.c, 1, 1, 4, 2, PAL.water, PAL.waterD);
    expect(g.px.get('1,1')).toBe(PAL.water);
    expect(g.px.get('2,1')).toBe(PAL.waterD);
    expect(g.px.get('0,1')).toBeUndefined();
  });

  it('draws the shadow with the shadow alpha only', () => {
    const f = fake();
    shadow(f.c, 10, 30, 8);
    expect(f.calls.length).toBe(2);
    for (const k of f.calls) expect(k.alpha).toBe(ALPHA.shadow);
    expect((f.c as unknown as { globalAlpha: number }).globalAlpha).toBe(1);
    expect(f.calls[0]!.h).toBe(1);
  });
});

describe('sprites and the team ramp', () => {
  const bitmap: Bitmap = {
    rows: ['.AB', 'CK.', 'XYZ'],
    keys: { A: 'teamLight', B: 'teamMid', C: 'teamDark', K: 'yellow' },
  };
  const ramp = teamRamp('#4d8dff');

  it('swaps the team keys for the ramp and keeps palette keys', () => {
    const g = spriteColours(bitmap, ramp);
    expect(g[0]).toEqual([null, ramp.light, ramp.mid]);
    expect(g[1]).toEqual([ramp.dark, PAL.yellow, null]);
    expect(g[2]).toEqual([null, null, null]); // unknown keys are transparent
  });

  it('uses only palette or ramp colours', () => {
    const allowed = new Set<string>([...Object.values(PAL), ramp.light, ramp.mid, ramp.dark]);
    for (const row of spriteColours(bitmap, ramp)) for (const colour of row) if (colour) expect(allowed.has(colour)).toBe(true);
  });

  it('reads A, B, C as the ramp when the key table omits them', () => {
    const b: Bitmap = { rows: ['ABC'], keys: {} };
    expect(spriteColours(b, ramp)[0]).toEqual([ramp.light, ramp.mid, ramp.dark]);
    expect(resolveKey(b, '.')).toBeNull();
  });

  it('gives a team ramp three distinct, stable shades', () => {
    const r = teamRamp('#FF5A8A');
    expect(r.mid).toBe('#ff5a8a');
    expect(new Set([r.light, r.mid, r.dark]).size).toBe(3);
    expect(teamRamp('#ff5a8a')).toEqual(r);
  });
});

describe('animation helpers', () => {
  const pose = {} as Anim['frames'][number];
  const loop: Anim = { frames: [pose, pose, pose], ms: [80, 80, 160], loop: true };
  const once: Anim = { ...loop, loop: false };

  it('measures and steps', () => {
    expect(animLength(loop)).toBe(320);
    expect([0, 79, 80, 159, 160, 319].map((t) => frameAt(loop, t))).toEqual([0, 0, 1, 1, 2, 2]);
    expect(frameAt(loop, 320)).toBe(0);
    expect(frameAt(loop, 320 + 100)).toBe(1);
    expect(frameAt(once, 5000)).toBe(2);
    expect(frameAt(loop, -50)).toBe(0);
  });

  it('blinks and pops by time', () => {
    expect(blink(0)).toBe(true);
    expect(blink(499)).toBe(true);
    expect(blink(500)).toBe(false);
    expect(blink(1000)).toBe(true);
    expect([0, 59, 60, 119, 120, 500].map((t) => popStep(t))).toEqual([0, 0, 1, 1, 2, 3]);
  });
});

describe('ui', () => {
  it('sizes a tag by its label and picks readable lettering', () => {
    const f = fake();
    expect(tag(f.c, 0, 0, 'OUT', PAL.bad)).toEqual({ w: textWidth('OUT') + 4, h: 9 });
    expect(inkOn(PAL.yellow)).toBe(PAL.ink);
    expect(inkOn(PAL.navy)).toBe(PAL.white);
  });
});

import { GESTURES, gestureFrame, gestureLength, drawGestureHint, hintHeight, DEFAULT_HINT_SCALE, RING_STEPS, RING_STEP_MS } from '../../src/minigames/pixel/hand';

describe('gesture hand', () => {
  it('has eight gestures with loops of 1600 to 2400 ms', () => {
    expect(GESTURES.length).toBe(8);
    for (const g of GESTURES) {
      expect(gestureLength(g), g).toBeGreaterThanOrEqual(1600);
      expect(gestureLength(g), g).toBeLessThanOrEqual(2400);
    }
  });

  it('is a function of time: loops, no dependence on call order', () => {
    for (const g of GESTURES) {
      const len = gestureLength(g);
      for (const t of [0, 137, 640, 1111, len - 1]) {
        expect(gestureFrame(g, t + len)).toEqual(gestureFrame(g, t));
        expect(gestureFrame(g, t + 5 * len)).toEqual(gestureFrame(g, t));
      }
      expect(Number.isInteger(gestureFrame(g, 333).dx)).toBe(true);
    }
  });

  it('presses land with a 3-step ring that then goes', () => {
    // tap-spot: up 600, press 200, release 200, up 800
    expect(gestureFrame('tap-spot', 100).state).toBe('up');
    expect(gestureFrame('tap-spot', 100).ringStep).toBe(-1);
    for (let k = 0; k < RING_STEPS; k++) expect(gestureFrame('tap-spot', 600 + k * RING_STEP_MS + 1).ringStep).toBe(k);
    expect(gestureFrame('tap-spot', 600 + RING_STEPS * RING_STEP_MS + 1).ringStep).toBe(-1);
    expect(gestureFrame('tap-spot', 700).state).toBe('press');
    expect(gestureFrame('tap-spot', 850).state).toBe('release');
  });

  it('hold stays down and a tap does not', () => {
    const states = (g: (typeof GESTURES)[number]): string[] => {
      const out: string[] = [];
      for (let t = 0; t < gestureLength(g); t += 20) out.push(gestureFrame(g, t).state);
      return out;
    };
    const downFor = (g: (typeof GESTURES)[number]): number => states(g).filter((s) => s === 'hold' || s === 'press').length * 20;
    expect(downFor('tap-spot')).toBeLessThanOrEqual(220);
    expect(states('hold-modulate').filter((s) => s === 'hold').length * 20).toBeGreaterThanOrEqual(1500);
    expect(states('hold-sides').filter((s) => s === 'hold').length * 20).toBeGreaterThanOrEqual(1200);
  });

  it('pull-release shows the pull, the pause and the let-go in order', () => {
    const seq: string[] = [];
    for (let t = 0; t < 2000; t += 10) {
      const f = gestureFrame('pull-release', t);
      const tag = f.state === 'hold' ? 'pause' : f.state === 'press' && f.dy > 0 ? 'pull' : f.state === 'release' ? 'release' : '';
      if (tag && seq[seq.length - 1] !== tag) seq.push(tag);
    }
    expect(seq).toEqual(['pull', 'pause', 'release']);
    expect(gestureFrame('pull-release', 1100).dy).toBe(14);
  });

  it('drag leaves dots behind only while moving', () => {
    expect(gestureFrame('drag', 100).trail.length).toBe(0);
    expect(gestureFrame('drag', 900).trail.length).toBeGreaterThan(1);
    expect(gestureFrame('tap-spot', 650).trail.length).toBe(0);
  });

  it('tap-rhythm taps twice per loop', () => {
    let presses = 0;
    let prev = '';
    for (let t = 0; t < 2000; t += 10) {
      const s = gestureFrame('tap-rhythm', t).state;
      if (s === 'press' && prev !== 'press') presses++;
      prev = s;
    }
    expect(presses).toBe(2);
  });

  beforeAll(() => {
    (globalThis as unknown as { document: unknown }).document = {
      createElement: () => ({ width: 0, height: 0, getContext: () => ({ fillRect() {}, set fillStyle(_v: string) {} }) }),
    };
  });
  afterAll(() => {
    delete (globalThis as unknown as { document?: unknown }).document;
  });

  it('draws only palette colours and whole px', () => {
    const allowed = new Set<string>(Object.values(PAL));
    for (const g of GESTURES) {
      for (let t = 0; t < gestureLength(g); t += 70) {
        const f = fake();
        // sprites need a canvas; draw with a stub that records drawImage
        (f.c as unknown as { drawImage: () => void }).drawImage = () => {};
        for (const m of ['save', 'restore', 'translate', 'scale']) (f.c as unknown as Record<string, () => void>)[m] = () => {};
        drawGestureHint(f.c, g, 90, 60, t, 'TAP TWICE');
        for (const k of f.calls) {
          expect(allowed.has(k.colour), `${g} ${k.colour}`).toBe(true);
          for (const v of [k.x, k.y, k.w, k.h]) expect(Number.isInteger(v)).toBe(true);
        }
      }
    }
  });
});

describe('wave-2 fixes', () => {
  it('offsets the text shadow by the scale', () => {
    for (const k of [1, 2, 3]) {
      const f = fake();
      text(f.c, '!', 0, 0, { scale: k, shadow: true, colour: PAL.yellow });
      expect(f.px.get(`${2 * k},${6 * k + k}`)).toBe(PAL.ink);
      expect(f.px.get(`${2 * k},${6 * k}`)).toBe(PAL.yellow);
    }
  });

  it('bevels a panel all round: lit top and left, shaded bottom and right', () => {
    const f = fake();
    panel(f.c, 0, 0, 20, 12);
    expect(f.px.get('2,1')).toBe(PAL.slate);   // top
    expect(f.px.get('1,4')).toBe(PAL.slate);   // left
    expect(f.px.get('10,9')).toBe(PAL.indigo); // bottom
    expect(f.px.get('18,4')).toBe(PAL.indigo); // right
    expect(f.px.get('10,5')).toBe(PAL.navy);   // fill
    expect(f.px.get('0,0')).toBeUndefined();   // cut corner
  });

  it('gives n and m rounded shoulders', () => {
    expect(GLYPHS['n']![2]).toBe('#.##.');
    expect(GLYPHS['n']![3]).toBe('##..#');
  });

  it('hold-sides alternates between two zones', () => {
    const sides = new Set<number>();
    for (let t = 0; t < gestureLength('hold-sides'); t += 50) {
      const g = gestureFrame('hold-sides', t);
      if (g.state === 'hold') sides.add(Math.sign(g.dx));
    }
    expect([...sides].sort()).toEqual([-1, 1]);
  });

  it('sizes the hint canvas by scale', () => {
    expect(hintHeight(2)).toBeGreaterThan(hintHeight(1));
    expect(hintHeight()).toBe(hintHeight(DEFAULT_HINT_SCALE));
    expect(DEFAULT_HINT_SCALE).toBe(2);
  });
});
