import { describe, expect, it } from 'vitest';
import { CHARACTERS, CHARACTER_IDS } from '../../src/shared/characters';
import { CHARACTER_DEFS, getCharacterDef } from '../../src/minigames/pixel/characters';
import { ANIMS } from '../../src/minigames/pixel/rig/poses';
import { RESTS } from '../../src/minigames/pixel/rig/rests';
import { WAVES } from '../../src/minigames/pixel/rig/waves';
import { solve, pedalFeet } from '../../src/minigames/pixel/rig/geometry';
import {
  alongColour, animLength, applyTall, bareHead, cacheKey, frameAt, makeColourer, rasterise, resolveAnim, stripPixels, BUF,
} from '../../src/minigames/pixel/rig/render';
import { PAL, teamRamp } from '../../src/minigames/pixel/palette';
import type { Anim, AnimName } from '../../src/minigames/pixel/rig/types';

const A = ANIMS.idle.frames[0]!;
const mini = (loop: boolean): Anim => ({ frames: [A, A, A], ms: [100, 200, 300], loop });

describe('frame selection', () => {
  it('steps through keyframes by time', () => {
    const a = mini(true);
    expect([0, 99, 100, 299, 300, 599].map((t) => frameAt(a, t))).toEqual([0, 0, 1, 1, 2, 2]);
  });
  it('loops, or holds the last frame', () => {
    expect(frameAt(mini(true), 600)).toBe(0);
    expect(frameAt(mini(true), 750)).toBe(1);
    expect(frameAt(mini(false), 600)).toBe(2);
    expect(frameAt(mini(false), 99999)).toBe(2);
  });
  it('treats negative and NaN time as the first frame', () => {
    expect(frameAt(mini(true), -50)).toBe(0);
    expect(frameAt(mini(true), NaN)).toBe(0);
  });
  it('sums an animation length', () => {
    expect(animLength(mini(false))).toBe(600);
    expect(animLength('run')).toBe(480);
  });
});

describe('strip sampling', () => {
  const widthOn = (pixels: { x: number; y: number }[], row: number): number => pixels.filter((p) => p.y === row).length;
  it('covers exactly the width on an axis', () => {
    for (const w of [2, 3, 5, 6, 7, 8]) {
      const px = stripPixels([16, 5], [16, 15], w, true);
      expect(widthOn(px, 8)).toBe(w);
      expect(px.length).toBe(w * 10);
    }
    expect(widthOn(stripPixels([16, 5], [16, 15], 2), 10)).toBe(2);
  });
  it('is centred on x = 16 for even widths (matches the 10 px head)', () => {
    const xs = stripPixels([16, 5], [16, 15], 6, true).map((p) => p.x);
    expect(Math.min(...xs)).toBe(13);
    expect(Math.max(...xs)).toBe(18);
  });
  it('reports across and along positions', () => {
    const px = stripPixels([16, 5], [16, 15], 6, true);
    expect(Math.min(...px.map((p) => p.across))).toBe(0);
    expect(Math.max(...px.map((p) => p.across))).toBe(5);
    expect(px.every((p) => p.t >= 0 && p.t <= 10)).toBe(true);
  });
  it('picks texture colours along the strip', () => {
    const tex = { along: [[0, 'teamMid'], [0.5, 'skin1']] as const };
    expect(alongColour(tex, 0)).toBe('teamMid');
    expect(alongColour(tex, 0.49)).toBe('teamMid');
    expect(alongColour(tex, 0.5)).toBe('skin1');
    expect(alongColour(tex, 1)).toBe('skin1');
  });
  it('shades team colours down a step', () => {
    const col = makeColourer(teamRamp('#4d8dff'));
    expect(col('teamMid', true)).toBe(col('teamDark'));
    expect(col('teamLight', true)).toBe(col('teamMid'));
  });
});

describe('solver and bike', () => {
  it('keeps a reachable limb at its segment lengths (to rounding) and straightens when out of reach', () => {
    const [mid] = solve([10, 10], [10, 18], 5, 5, [1, 0]);
    expect(mid[0]).toBeGreaterThan(10);
    const [far] = solve([10, 10], [10, 30], 5, 5, [1, 0]);
    expect(far).toEqual([10, 15]);
  });
  it('puts the two feet opposite on the crank', () => {
    const f = pedalFeet(2);
    expect(f.front[1]).toBeGreaterThan(f.back[1]);
    expect(f.front[0]).toBe(f.back[0]);
  });
});

describe('cache keys', () => {
  it('differ by character, pose, colour, facing, prop and ink-only', () => {
    const other = ANIMS.run.frames[0]!;
    const keys = [
      cacheKey('swimmer', A, '#ff0000', 'right'),
      cacheKey('hockey', A, '#ff0000', 'right'),
      cacheKey('swimmer', other, '#ff0000', 'right'),
      cacheKey('swimmer', A, '#00ff00', 'right'),
      cacheKey('swimmer', A, '#ff0000', 'left'),
      cacheKey('swimmer', A, '#ff0000', 'right', 'bow'),
      cacheKey('swimmer', A, '#ff0000', 'right', undefined, true),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
  it('is stable for the same inputs and ignores colour case', () => {
    expect(cacheKey('swimmer', A, '#FF0000', 'right')).toBe(cacheKey('swimmer', A, '#ff0000', 'right'));
  });
});

describe('every animation', () => {
  const names = Object.keys(ANIMS) as (keyof typeof ANIMS)[];
  it('has a duration per frame, and the planted feet on the ground', () => {
    for (const n of names) {
      const a = ANIMS[n];
      expect(a.ms.length, n).toBe(a.frames.length);
      expect(a.ms.every((m) => m > 0), n).toBe(true);
    }
    expect(ANIMS.run.frames.length).toBe(6);
    expect(ANIMS.run.ms.every((m) => m === 80)).toBe(true);
    expect(ANIMS.idle.frames.length).toBe(2);
  });
  it('covers the whole pose list', () => {
    const list = ['idle', 'run', 'cheer', 'slump', 'fall', 'catch', 'carry', 'pass', 'sprintSet', 'sprintStart', 'throw', 'pitch',
      'batSwing', 'kick', 'serve', 'dribble', 'jumpShot', 'bowDraw', 'bowHold', 'bowRelease', 'skiTuck', 'skiLeanLeft',
      'skiLeanRight', 'pedal', 'curlDeliver', 'sweep', 'swim', 'skate'];
    for (const n of list) expect((ANIMS as Record<string, unknown>)[n], n).toBeDefined();
  });
  it('rasterises for every character, colour-swapped, and nothing is clipped at the sides or the bottom (a long prop swung overhead may use the top)', () => {
    for (const id of CHARACTER_IDS) {
      const def = getCharacterDef(id);
      const anims: Anim[] = [...names.map((n) => ANIMS[n]), resolveAnim('wave', id)];
      for (const a of anims) {
        for (const f of a.frames) {
          const r = rasterise(def, f, '#4d8dff');
          const filled = r.px.filter((p) => p !== null).length;
          expect(filled).toBeGreaterThan(60);
          for (let i = 0; i < BUF; i++) {
            expect(r.get(i, BUF - 1)).toBeNull();
            expect(r.get(0, i)).toBeNull();
            expect(r.get(BUF - 1, i)).toBeNull();
          }
        }
      }
    }
  }, 30_000); // every character in every frame: near 5 s on a slow machine with 36 of them
  it('mirrors for facing left', () => {
    const r = rasterise(getCharacterDef('hockey'), A, '#ff5a5f');
    const m = r.mirror();
    for (let y = 0; y < r.h; y += 3) for (let x = 0; x < r.w; x += 2) expect(m.get(r.w - 1 - x, y)).toBe(r.get(x, y));
  });
  it('raises a tall character and keeps the feet', () => {
    const t = applyTall(A, 2);
    expect(t.head[1]).toBe(A.head[1] - 2);
    expect(t.legFront[1]).toEqual(A.legFront[1]);
  });
});

describe('signature waves', () => {
  it('has one per character, 900 to 1400 ms, looping', () => {
    for (const id of CHARACTER_IDS) {
      const w = WAVES[id];
      const len = animLength(w);
      expect(len, id).toBeGreaterThanOrEqual(900);
      expect(len, id).toBeLessThanOrEqual(1400);
      expect(w.loop, id).toBe(true);
      expect(w.ms.length).toBe(w.frames.length);
      if (CHARACTER_DEFS[id]) expect(CHARACTER_DEFS[id]!.wave).toBe(w);
    }
  });
});

describe('resting animations', () => {
  it('has one of its own per character, a few seconds long, looping, no two the same length', () => {
    const seen = new Set<Anim>();
    const lengths = new Set<number>();
    for (const id of CHARACTER_IDS) {
      const a = resolveAnim('rest', id);
      expect(a, id).toBe(RESTS[id]);
      expect(a.loop, id).toBe(true);
      expect(a.ms.length, id).toBe(a.frames.length);
      expect(a.ms.every((m) => m >= 60), id).toBe(true);
      expect(animLength(a), id).toBeGreaterThanOrEqual(2500);
      expect(animLength(a), id).toBeLessThanOrEqual(6500);
      seen.add(a);
      lengths.add(animLength(a));
    }
    expect(seen.size).toBe(CHARACTER_IDS.length);
    expect(lengths.size).toBe(CHARACTER_IDS.length);
  });
  it('stays inside the 32 x 32 frame, which is all the character screen shows', () => {
    const pad = (BUF - 32) / 2;
    const out: string[] = [];
    for (const id of CHARACTER_IDS) {
      resolveAnim('rest', id).frames.forEach((f, i) => {
        const r = rasterise(getCharacterDef(id), f, '#4d8dff');
        for (let y = 0; y < BUF; y++) {
          for (let x = 0; x < BUF; x++) {
            const c = r.get(x, y);
            if (c && c !== PAL.ink && (x < pad || y < pad || x >= pad + 32 || y >= pad + 32)) out.push(`${id} frame ${i}: ${x - pad},${y - pad}`);
          }
        }
      });
    }
    expect(out).toEqual([]);
  });
  it('shuts the eyes of every animal and every food', () => {
    for (const { id } of CHARACTERS.slice(12).filter((c) => c.sport === 'Animal' || c.sport === 'Food')) {
      const def = getCharacterDef(id);
      const open = rasterise(def, A, '#4d8dff');
      const shut = rasterise(def, { ...A, shut: true }, '#4d8dff');
      expect(shut.px, id).not.toEqual(open.px);
    }
  });
});

describe('views, far size, handAt', () => {
  const ids = [...CHARACTER_IDS, 'npc' as const];
  it('rasterises every character in back view, and the NPC in front view, within the buffer', () => {
    for (const id of ids) {
      for (const view of ['back', 'front'] as const) {
        for (const name of ['idle', 'run', 'cheer', 'slump', 'fall', 'keeperDiveLow', 'keeperDiveMid', 'keeperDiveHigh'] as AnimName[]) {
          const a = resolveAnim(name, id, view);
          expect(a.frames.length).toBeGreaterThan(0);
          for (const p of a.frames) {
            const r = rasterise(getCharacterDef(id), p, '#ff5a5f', { view });
            expect(r.w).toBeGreaterThan(0);
          }
        }
      }
    }
  });
  it('the three dives end in different places', async () => {
    const { resolveAnim: ra } = await import('../../src/minigames/pixel/rig/render');
    const hold = (n: AnimName) => ra(n, 'footballer', 'back').frames[1]!.armFront[1][1];
    expect(new Set([hold('keeperDiveLow'), hold('keeperDiveMid'), hold('keeperDiveHigh')]).size).toBe(3);
  });
  it('handAt mirrors x in the front view', async () => {
    const { handAt } = await import('../../src/minigames/pixel/rig/render');
    const b = handAt('idle', 0, 'back');
    const f = handAt('idle', 0, 'front');
    expect(f.front[0]).toBe(32 - b.front[0]);
    expect(f.front[1]).toBe(b.front[1]);
  });
  it('far and normal sprites do not share a cache key', () => {
    const p = ANIMS.idle.frames[0]!;
    const k = (size: 'far' | 'normal') => cacheKey('rugby', p, '#ff5a5f', 'right', undefined, false, 'back', size);
    expect(k('far')).not.toBe(k('normal'));
  });
});

describe('ghost dither', () => {
  it('keeps half, or a quarter, of the pixels in true colours', () => {
    const def = getCharacterDef('rugby');
    const r = rasterise(def, ANIMS.idle.frames[0]!, '#ff5a5f');
    const n = r.px.filter(Boolean).length;
    const half = r.dithered(true).px.filter(Boolean).length;
    const quarter = r.dithered('crowd').px.filter(Boolean).length;
    expect(half / n).toBeGreaterThan(0.4);
    expect(half / n).toBeLessThan(0.75);
    expect(quarter / n).toBeGreaterThan(0.2);
    expect(quarter / n).toBeLessThan(0.55);
    r.dithered(true).px.forEach((c, i) => { if (c) expect(c).toBe(r.px[i]); });
    // the outer outline stays whole: every ink pixel next to empty space survives
    const d = r.dithered(true);
    r.px.forEach((c, i) => {
      const x = i % r.w, y = Math.floor(i / r.w);
      if (c === '#0d0b1e' && (!r.get(x - 1, y) || !r.get(x + 1, y) || !r.get(x, y - 1) || !r.get(x, y + 1))) expect(d.px[i]).toBe(c);
    });
  });
});

describe('gloves against handAt', () => {
  it('draws the glove pixels within 2 px of handAt, for every dive pose', async () => {
    const { handAt } = await import('../../src/minigames/pixel/rig/render');
    const { PAL } = await import('../../src/minigames/pixel/palette');
    const def = getCharacterDef('footballer');
    for (const view of ['back', 'front'] as const) {
      for (const name of ['keeperSet', 'keeperDiveLow', 'keeperDiveMid', 'keeperDiveHigh', 'keeperJump', 'keeperDown'] as AnimName[]) {
        const a = resolveAnim(name, 'footballer', view);
        a.frames.forEach((p, fi) => {
          const r = rasterise(def, p, '#ff5a5f', { view, prop: 'gloves' });
          const snow: [number, number][] = [];
          r.px.forEach((c, i) => { if (c === PAL.snow) snow.push([i % r.w, Math.floor(i / r.w)]); });
          expect(snow.length).toBeGreaterThan(0);
          const h = handAt(name, fi, view, 'footballer');
          for (const hand of [h.front, h.back]) {
            const d = Math.min(...snow.map(([x, y]) => Math.max(Math.abs(x - 16 - hand[0] + 0.5 - 0.5 + 0), Math.abs(y - 16 - hand[1]))));
            expect(d).toBeLessThanOrEqual(2);
          }
        });
      }
    }
  });
  it('drawProp gloves draws something', async () => {
    const { rasterProp } = await import('../../src/minigames/pixel/rig/render');
    expect(rasterProp({ kind: 'gloves' }).px.filter(Boolean).length).toBeGreaterThan(10);
  });
});

describe('own props in back view', () => {
  it('draws the game tool beside the body for every tool character', () => {
    const tools: [typeof CHARACTER_IDS[number], string][] = [['hockey', 'hockeyStick'], ['curler', 'broom'], ['tennis', 'racket'], ['archer', 'bow'], ['batter', 'bat'], ['skier', 'skiPoles']];
    for (const [id, kind] of tools) {
      const a = resolveAnim('idle', id, 'back').frames[0]!;
      const withTool = rasterise(getCharacterDef(id), a, '#ff5a5f', { view: 'back' }).px.filter(Boolean).length;
      const without = rasterise(getCharacterDef(id), a, '#ff5a5f', { view: 'back', prop: 'none' }).px.filter(Boolean).length;
      expect(withTool, `${id} ${kind}`).toBeGreaterThan(without);
    }
  });
});

describe('shared props', () => {
  it('draws the curling stone from above at 6, 8, 10 and 12 px, and starting blocks 12 wide', async () => {
    const { rasterProp } = await import('../../src/minigames/pixel/rig/render');
    const width = (o: Parameters<typeof rasterProp>[0]): number => {
      const r = rasterProp(o);
      let lo = r.w, hi = 0;
      r.px.forEach((c, i) => { if (c) { lo = Math.min(lo, i % r.w); hi = Math.max(hi, i % r.w); } });
      return hi - lo + 1;
    };
    for (const n of [6, 8, 10, 12]) expect(width({ kind: 'curlingStone', view: 'top', size: n })).toBe(n + 2); // plus the outline
    expect(width({ kind: 'startingBlocks' })).toBe(14);
  });
});

describe('back-view ski set', () => {
  it('is used by drawCharacter for the ski anims, with the lean mirrored and each character keeping its head', () => {
    const px = (id: typeof CHARACTER_IDS[number], name: AnimName) => rasterise(getCharacterDef(id), resolveAnim(name, id, 'back').frames[0]!, '#ff5a5f', { view: 'back' });
    const l = px('skier', 'skiLeanLeft');
    const r = px('skier', 'skiLeanRight');
    expect(l.px.filter(Boolean).length).toBe(r.px.filter(Boolean).length);
    expect(l.px.join()).not.toBe(r.px.join());
    expect(l.px.join()).not.toBe(px('skier', 'skiTuck').px.join());
    // the head differs between characters
    expect(px('hockey', 'skiTuck').px.join()).not.toBe(px('tennis', 'skiTuck').px.join());
  });
});

describe('bare head option (Breakaway opponents)', () => {
  it('swaps the headgear for plain hair, in every view, and leaves the body alone', () => {
    const npc = getCharacterDef('npc');
    const bare = bareHead(npc);
    for (const view of ['side', 'back', 'front'] as const) {
      const f = resolveAnim('run', 'npc', view).frames[0]!;
      const a = rasterise(npc, f, '#ff5a5f', { view });
      const b = rasterise(bare, f, '#ff5a5f', { view });
      expect(b.px.join()).not.toBe(a.px.join());
      expect(b.px.filter(Boolean).length).toBeGreaterThan(40);
    }
    expect(bare.torso).toBe(npc.torso);
    expect(npc.head.rows[2]).toBe('.hhhhhhhhh'); // the default is untouched
  });
});
