import { createRng } from '../../src/shared/rng';
import { describe, expect, it } from 'vitest';
import { MINIGAMES, formatScore } from '../../src/minigames/meta';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { BLADE, CUTS, type Coat, GH, GW, Groom, LIFT, MAX_ROUND_MS, NICK, Parlour, STYLES, TRIM_MS, makeCoat, overAt, phaseAt, point } from '../../src/minigames/poodle/logic';

// Clips every spot whose blade stays `margin` cells off the fur to keep.
function clip(coat: Coat, margin: number): string {
  let out = '';
  for (let y = 0; y < GH; y += 3) {
    for (let x = 0; x < GW; x += 2) {
      let hit = false;
      for (let dy = -margin; dy <= margin; dy++) for (let dx = -margin; dx <= margin; dx++) if (dx * dx + dy * dy <= margin * margin + margin && x + dx >= 0 && x + dx < GW && coat.keep[(y + dy) * GW + x + dx]) hit = true;
      out += hit ? LIFT : point(x, y);
    }
    out += LIFT;
  }
  return out;
}
const coats = STYLES.map((_, seed) => makeCoat(seed));

describe('the coats', () => {
  it('a seed for each haircut, all with plenty to clip and to keep', () => {
    expect(coats.map((c) => c.style)).toEqual([...STYLES]);
    expect(MINIGAMES.poodle!.variants).toBe(STYLES.length);
    for (const c of coats) {
      expect(c.keepN).toBeGreaterThan(1000);
      expect(c.extraN).toBeGreaterThan(1200);
      // The face is on fur that stays.
      expect(c.keep[CUTS[c.style].face * GW + 36]).toBe(1);
      for (const ch of CUTS[c.style].name) expect(ch === ' ' || hasGlyph(ch)).toBe(true);
    }
  });
});

describe('the score', () => {
  it('careful clipping scores high, scalping and doing nothing score nothing', () => {
    for (const coat of coats) {
      const neat = new Groom(coat);
      neat.add(0, clip(coat, BLADE));
      expect(neat.bald, coat.style).toBe(0);
      expect(neat.score, coat.style).toBeGreaterThan(750);
      const scalped = new Groom(coat);
      for (let y = 0; y < GH; y += 4) scalped.add(scalped.text.length, point(0, y) + point(GW - 1, y) + LIFT);
      expect(scalped.score).toBe(0);
      expect(new Groom(coat).score).toBe(0);
    }
  });
  // The owner's play test: staying well clear of the white used to win.
  it('going in close wins, even with a nick here and there; hanging back does not', () => {
    for (const coat of coats) {
      const at = (margin: number): number => {
        const g = new Groom(coat);
        g.add(0, clip(coat, margin));
        return g.score;
      };
      const [nicked, close, back, far] = [at(BLADE - NICK), at(BLADE), at(BLADE + 3), at(BLADE + 5)];
      expect(close, coat.style).toBeGreaterThan(back + 100);
      expect(back, coat.style).toBeGreaterThan(far);
      expect(nicked, coat.style).toBeGreaterThan(back + 100);
    }
  });
  it('a shaky hand that goes in close does about as well as a steady one that hangs back, or better', () => {
    const mean = (f: (coat: Coat) => string): number => coats.reduce((n, coat) => {
      const g = new Groom(coat);
      g.add(0, f(coat));
      return n + g.score;
    }, 0) / coats.length;
    const shaky = (coat: Coat): string => {
      const rng = createRng(7);
      const off = (): number => Math.round((rng.next() - 0.5) * 6);
      return clip(coat, BLADE - 3).replace(/../gs, (p) => (p === LIFT ? p : point(p.charCodeAt(0) - 35 + off(), p.charCodeAt(1) - 35 + off())));
    };
    expect(mean(shaky)).toBeGreaterThan(mean((coat) => clip(coat, BLADE + 3)));
  });
  it('the clippers cut between two points, and not across a lift', () => {
    const joined = new Groom(coats[0]!);
    joined.add(0, point(4, 45) + point(68, 45));
    const lifted = new Groom(coats[0]!);
    lifted.add(0, point(4, 45) + LIFT + point(68, 45));
    expect(joined.gone + joined.bald).toBeGreaterThan(2 * (lifted.gone + lifted.bald));
  });
});

describe('the stream', () => {
  const text = clip(coats[1]!, 3);
  it('gives the same poodle in one part, in many, and with parts sent twice; a gap is refused', () => {
    const whole = new Groom(coats[1]!);
    whole.add(0, text);
    const parts = new Groom(coats[1]!);
    for (let i = 0; i < text.length; i += 118) parts.add(Math.max(0, i - 20), text.slice(Math.max(0, i - 20), i + 118));
    expect(parts.text).toBe(text);
    expect([...parts.fur]).toEqual([...whole.fur]);
    expect(parts.add(text.length + 2, point(1, 1))).toBe(false);
  });
  it('ignores cuts after the time, strangers and rubbish', () => {
    const p = new Parlour(1, ['a', 'b']);
    for (const m of [{ from: 'x', at: 5, data: ['c', 0, text] }, { from: 'a', at: 99999, data: ['c', 0, text] }, { from: 'a', at: 5, data: ['c', -4, 'zz'] }, { from: 'a', at: 5, data: null }, { from: 'a', at: 5, data: ['c', 0, 7] }]) p.handle(m);
    expect(p.dogs.get('a')!.text).toBe('');
    p.handle({ from: 'b', at: 5, data: ['c', 0, text] });
    expect(p.running()).toEqual(['a', 'b']);
  });
});

it('the show: trim, settle, a turn each, the finale, within the meta entry', () => {
  for (const n of [1, 3, 12]) {
    const kinds = new Set<string>();
    for (let t = 0; t < overAt(n); t += 50) kinds.add(phaseAt(t, n).kind);
    expect([...kinds]).toEqual(['trim', 'settle', 'parade', 'finale']);
    expect(phaseAt(overAt(n), n).kind).toBe('over');
  }
  expect(phaseAt(TRIM_MS - 1, 3).kind).toBe('trim');
  expect(MINIGAMES.poodle!.durationMs).toBeGreaterThanOrEqual(MAX_ROUND_MS);
  expect(formatScore('poodle', 874)).toBe('87% neat');
});
