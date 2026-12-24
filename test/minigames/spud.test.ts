import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { createRng } from '../../src/shared/rng';
import {
  BLADE, CX, CY, DONE, DURATION_MS, GH, GW, MAX_SCORE, Peeler, STEP, Spud, TIP, cellX, cellY, makePotato,
} from '../../src/minigames/spud/logic';

const bared = (s: Spud): number[] => [...s.bare.keys()].filter((i) => s.bare[i]);
const stroke = (p: Peeler, ax: number, ay: number, bx: number, by: number): void => {
  p.down(1, ax, ay);
  for (let i = 1; i <= 8; i++) p.move(1, ax + ((bx - ax) * i) / 8, ay + ((by - ay) * i) / 8);
  p.up(1);
};

describe('the potatoes', () => {
  it('are lumpy, different every time, the same for everyone, and fit the mask and the screen', () => {
    for (let seed = 0; seed < 100; seed++) {
      const a = makePotato(seed, 0);
      expect(makePotato(seed, 0)).toEqual(a);
      expect(makePotato(seed, 1).skin).not.toEqual(a.skin);
      for (const i of [...a.skin.keys()].filter((k) => a.skin[k])) {
        expect(i % GW > 0 && i % GW < GW - 1 && i >= GW && i < GW * (GH - 1)).toBe(true);
      }
    }
  });
});

describe('the peeler', () => {
  it('cuts exactly a blade-wide strip along the path, and only potato', () => {
    const s = new Spud(3);
    s.cut(70, 100, 110, 200);
    const [ux, uy] = [40 / Math.hypot(40, 100), 100 / Math.hypot(40, 100)];
    expect(bared(s).length).toBeGreaterThan(500);
    for (let i = 0; i < s.bare.length; i++) {
      const [x, y] = [cellX(i) - 70, cellY(i) - 100];
      const along = x * ux + y * uy;
      const off = Math.abs(y * ux - x * uy);
      if (s.bare[i]) {
        expect(s.potato.skin[i]).toBe(1);
        expect(off).toBeLessThanOrEqual(BLADE);
      } else if (s.potato.skin[i] && along > 0 && along < Math.hypot(40, 100)) expect(off).toBeGreaterThan(BLADE);
    }
  });
  it('a swipe down the middle takes about a quarter', () => {
    const s = new Spud(3);
    stroke(new Peeler(s), CX, CY - 85, CX, CY + 85);
    expect(s.peeled / s.potato.cells).toBeGreaterThan(0.25);
    expect(s.peeled / s.potato.cells).toBeLessThan(0.4);
  });
  it('a tap or a trembling finger takes only its own spot', () => {
    const s = new Spud(3);
    const p = new Peeler(s);
    p.down(1, CX, CY);
    for (let i = 0; i < 50; i++) p.move(1, CX + (i % 2 ? 1 : -1) * (STEP / 3), CY);
    expect(bared(s).length).toBeGreaterThan(0);
    for (const i of bared(s)) expect(Math.hypot(cellX(i) - CX, cellY(i) - CY)).toBeLessThanOrEqual(TIP);
  });
  it('the newest finger takes over', () => {
    const s = new Spud(3);
    const p = new Peeler(s);
    p.down(1, 60, 120);
    p.down(2, 120, 180);
    const n = s.peeled;
    p.move(1, 60, 200);
    p.up(1);
    expect(s.peeled).toBe(n);
    p.move(2, 120, 130);
    expect(s.peeled).toBeGreaterThan(n + 300);
  });
  it('at 88 % the next is in, and the same stroke goes on peeling it', () => {
    const s = new Spud(3);
    const finished: number[] = [];
    s.watch = { done: (potato, bare) => finished.push([...bare].reduce((a, b) => a + b, 0) / potato.cells) };
    const p = new Peeler(s);
    p.down(1, CX - 60, CY - 90);
    for (let i = 0, x = -40; finished.length === 0; i++, x += 20) p.move(1, CX + x, CY + (i % 2 ? -90 : 90));
    expect(finished[0]).toBeGreaterThanOrEqual(DONE);
    expect(finished[0]).toBeLessThan(DONE + 0.05);
    expect(s.done).toBe(1);
    const before = s.peeled;
    p.move(1, CX - 40, CY);
    expect(s.peeled).toBeGreaterThan(before);
    expect(s.score()).toBe(100 + s.percent());
  });
});

// Ways of playing, `rate` goes a second, over many seeds. 'brisk' swipes across the potato where skin is left;
// 'scatter' does not look; 'neat' is slow, tidy lanes.
type Style = 'brisk' | 'scatter' | 'neat' | 'rub' | 'tap' | 'same' | 'idle';
function play(seed: number, style: Style, rate: number): number {
  const rng = createRng(seed + 99);
  const s = new Spud(seed);
  const p = new Peeler(s);
  const n = style === 'idle' || style === 'rub' ? 0 : Math.floor((DURATION_MS / 1000) * rate);
  for (let i = 0; i < n; i++) {
    const d = i % 2 ? -80 : 80;
    const off = (): number => (rng.next() - 0.5) * 20;
    if (style === 'tap') {
      p.down(1, CX + (rng.next() - 0.5) * 110, CY + (rng.next() - 0.5) * 130);
      p.up(1);
    } else if (style === 'same') stroke(p, CX, CY - d, CX, CY + d);
    else if (style === 'neat') stroke(p, CX + ((i % 5) - 2) * 27, CY - d, CX + ((i % 5) - 2) * 27, CY + d);
    else {
      const left = [...s.bare.keys()].filter((k) => s.potato.skin[k] && !s.bare[k]);
      const x = style === 'brisk' ? cellX(rng.pick(left)) + off() : CX + (rng.next() - 0.5) * 100;
      stroke(p, x + off(), CY - d, x + off(), CY + d);
    }
  }
  if (style === 'rub') {
    p.down(1, CX, CY);
    for (let t = 0; t < DURATION_MS / 16; t++) {
      const a = (t / 60) * Math.PI * 2 * rate;
      p.move(1, CX + 18 * Math.cos(a), CY + 18 * Math.sin(a));
    }
  }
  return s.score();
}

describe('over many seeds', () => {
  const SEEDS = Array.from({ length: 12 }, (_, i) => i * 7777 + 1);
  const mean = (style: Style, rate: number): number => SEEDS.reduce((n, seed) => n + play(seed, style, rate), 0) / SEEDS.length;
  it('every bit faster peels more, from 3 swipes a second to 10', () => {
    for (const style of ['brisk', 'scatter'] as const) {
      const at = [3, 5, 7, 10].map((r) => mean(style, r));
      for (let i = 1; i < at.length; i++) expect(at[i]!, `${style} ${i}`).toBeGreaterThan(at[i - 1]! * 1.2);
    }
  }, 30000);
  it('brisk beats clumsy and neat; rubbing, tapping and one line over and over come nowhere; idle gets nothing', () => {
    const brisk = mean('brisk', 5);
    const clumsy = mean('scatter', 2);
    expect(brisk).toBeGreaterThan(clumsy * 2);
    expect(brisk).toBeGreaterThan(mean('neat', 2.5) * 1.4);
    for (const lazy of [mean('rub', 3), mean('rub', 8), mean('tap', 10), mean('same', 7)]) expect(lazy).toBeLessThan(clumsy / 4);
    expect(mean('idle', 0)).toBe(0);
    expect(Math.max(...SEEDS.map((seed) => play(seed, 'brisk', 10)))).toBeLessThan(MAX_SCORE);
  }, 30000);
});

it('the meta entry', () => {
  expect(MINIGAMES.spud).toMatchObject({ pack: 'cooking', durationMs: DURATION_MS, scoreRange: [0, MAX_SCORE] });
  expect(formatScore('spud', 1269)).toBe('12.6 spuds');
});
