import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { BLOCK_MS, Cook, DURATION_MS, KINDS, LAYERS, TALLEST, makeOrders } from '../../src/minigames/orderup/logic';
import { createRng } from '../../src/shared/rng';

interface Reader { look: number; perLayer: number; tap: number; slips: number }
const careful: Reader = { look: 250, perLayer: 180, tap: 330, slips: 0.03 };
const clumsy: Reader = { look: 500, perLayer: 350, tap: 550, slips: 0.15 };

// Looks at the whole order, then taps it out; after a slip the ticket is up again, and they look again.
function read(seed: number, who: Reader): number {
  const rng = createRng(seed + 1);
  const cook = new Cook(makeOrders(seed));
  let t = 0;
  while (t < DURATION_MS) {
    t += who.look + who.perLayer * (cook.order.length - cook.layers);
    for (;;) {
      t += who.tap;
      if (t >= DURATION_MS) break;
      const right = cook.order[cook.layers]!;
      const kind = rng.next() < who.slips ? rng.pick(KINDS.filter((k) => k !== right)) : right;
      const out = cook.tap(kind, t);
      if (out === 'wrong') { t = cook.blockedUntil; break; }
      if (out === 'served') break;
    }
  }
  return cook.score;
}

function mash(seed: number, pick: (n: number) => number): number {
  const cook = new Cook(makeOrders(seed));
  for (let n = 0, t = 0; t < DURATION_MS; n++, t += 125) cook.tap(KINDS[pick(n) % KINDS.length]!, t);
  return cook.score;
}

const mean = (f: (seed: number) => number): number => {
  let sum = 0;
  for (let seed = 1; seed <= 300; seed++) sum += f(seed);
  return sum / 300;
};

describe('the orders', () => {
  it('grow to eight layers, never the same thing twice running, the same from the same seed', () => {
    const orders = makeOrders(7);
    expect(orders.slice(0, 13).map((o) => o.length)).toEqual([...LAYERS, TALLEST, TALLEST]);
    for (let seed = 1; seed < 50; seed++) for (const o of makeOrders(seed)) o.forEach((k, i) => expect(k).not.toBe(o[i - 1]));
    expect(makeOrders(7)).toEqual(orders);
    expect(makeOrders(8)).not.toEqual(orders);
  });
});

describe('the cook', () => {
  it('turns the ticket with the first layer, keeps what was right after a wrong one, and serves on the last', () => {
    const cook = new Cook([['patty', 'cheese'], ['egg', 'bacon']]);
    expect(cook.tap('cheese', 0)).toBe('wrong');
    expect(cook.up).toBe(true);
    expect(cook.tap('patty', BLOCK_MS - 1)).toBeNull();
    expect(cook.tap('patty', BLOCK_MS)).toBe('layer');
    expect(cook.up).toBe(false);
    expect(cook.tap('egg', 800)).toBe('wrong');
    expect([cook.up, cook.layers, cook.score]).toEqual([true, 1, 1]);
    expect(cook.tap('cheese', 800 + BLOCK_MS)).toBe('served');
    expect([cook.up, cook.layers, cook.score]).toEqual([true, 0, 100]);
    expect(cook.order).toEqual(['egg', 'bacon']);
  });
});

describe('play', () => {
  it('careful beats clumsy beats mashing, and mashing or doing nothing comes nowhere near', () => {
    const good = mean((s) => read(s, careful));
    const poor = mean((s) => read(s, clumsy));
    const rng = createRng(99);
    const random = mean((s) => mash(s, () => rng.int(8)));
    const round = mean((s) => mash(s, (n) => n));
    const one = mean((s) => mash(s, () => 0));
    console.log({ good, poor, random, round, one });
    expect(good).toBeGreaterThan(poor * 1.4);
    expect(poor).toBeGreaterThan(random * 1.5);
    for (const lazy of [random, round, one]) expect(lazy).toBeLessThan(good / 3);
    expect(new Cook(makeOrders(1)).score).toBe(0);
  });

  it('fits the score range, and reads as burgers', () => {
    const [low, high] = MINIGAMES.orderup!.scoreRange!;
    const best = read(3, { look: 0, perLayer: 50, tap: 150, slips: 0 }); // quicker than anyone
    expect(best).toBeGreaterThan(low);
    expect(best).toBeLessThan(high);
    expect(formatScore('orderup', 1207)).toBe('12 burgers');
  });
});
