import { describe, expect, it } from 'vitest';
import { CLASSIC_PACK, DEFAULT_PACK, MINIGAMES, formatScore, packOf } from '../../src/minigames/meta';
import { loaders } from '../../src/minigames/index';
import { stageViews } from '../../src/minigames/stage-views';
import { hasGlyph } from '../../src/minigames/pixel/font';
import { GESTURE_CAPTIONS } from '../../src/minigames/pixel/hand';

const SPORTS = ['curling', 'skiing', 'rugby', 'football', 'archery', 'baseball', 'cycling', 'sprint'];
// Games that have passed their critic and been unparked (docs/sports.md, "Unparking").
const UNPARKED = ['curling', 'archery', 'football', 'skiing', 'baseball', 'sprint', 'cycling', 'rugby'];
const GESTURES = ['pull-release', 'hold-sides', 'drag', 'tap-spot', 'hold-drag-release', 'tap-timing', 'hold-modulate', 'tap-rhythm'];

describe('the eight sports games', () => {
  it('use only characters the pixel font can draw on their intro cards', () => {
    // A missing glyph draws as '?': "scores; closer" once read "scores? closer" on Curling's card.
    for (const id of SPORTS) {
      const m = MINIGAMES[id]!;
      // The hand's caption is on the card too: plain words (not the gesture's id), at most 30 characters.
      const caption = m.gesture ? GESTURE_CAPTIONS[m.gesture] : '';
      expect(caption.length, `${id}: caption "${caption}"`).toBeLessThanOrEqual(30);
      for (const line of [m.title, m.instruction, m.howTo ?? '', caption]) {
        for (const ch of line.toUpperCase()) {
          if (ch !== ' ') expect(hasGlyph(ch), `${id}: "${ch}" in "${line}"`).toBe(true);
        }
      }
    }
  });

  it('have complete meta entries, parked until they pass their critic', () => {
    for (const id of SPORTS) {
      const m = MINIGAMES[id]!;
      expect(m, id).toBeDefined();
      expect(m.id).toBe(id);
      expect(m.pack, id).toBe('sports');
      expect(m).toMatchObject({ live: 'custom', minPlayers: 1 });
      expect(m.parked === true, id).toBe(!UNPARKED.includes(id));
      expect(m.howTo!.length, id).toBeGreaterThan(0);
      expect(m.howTo!.length, id).toBeLessThanOrEqual(30);
      expect(GESTURES).toContain(m.gesture);
      expect(m.par, id).toBeUndefined(); // no par anywhere (owner's call, 2026-12)
      if (m.goWord) expect(m.goWord, id).toMatch(/^[A-Z!?]{3,6}$/);
    }
  });

  it('have a loader and a stage view each', () => {
    for (const id of SPORTS) {
      expect(loaders[id], id).toBeTypeOf('function');
      expect(stageViews[id], id).toBeTypeOf('function');
    }
  });

  it('park the fourteen older games: the random pool is the unparked sports games', () => {
    const old = Object.values(MINIGAMES).filter((g) => packOf(g.id) === CLASSIC_PACK);
    expect(old).toHaveLength(14);
    expect(old.every((g) => g.parked)).toBe(true);
    expect(Object.values(MINIGAMES).filter((g) => !g.parked && packOf(g.id) === DEFAULT_PACK).map((g) => g.id).sort()).toEqual([...UNPARKED].sort());
  });

  it('format scores as agreed', () => {
    expect(formatScore('curling', 123)).toBe('123 pts');
    expect(formatScore('skiing', 34567)).toBe('34.57s');
    expect(formatScore('skiing', 200000)).toBe('Did not finish');
    expect(formatScore('skiing', 199999)).toBe('200.00s');
    expect(formatScore('rugby', 10000 + 35)).toBe('1 try, 35 m');
    expect(formatScore('rugby', 0)).toBe('0 tries, 0 m');
    expect(formatScore('rugby', 20000 + 5)).toBe('2 tries, 5 m');
    expect(formatScore('football', 10000)).toBe('1 goal');
    expect(formatScore('football', 30000)).toBe('3 goals');
    expect(formatScore('archery', 42999)).toBe('42 pts');
    expect(formatScore('baseball', 30000 + 412)).toBe('3 HR');
    expect(formatScore('cycling', 44000)).toBe('44.00s');
    expect(formatScore('cycling', 44001)).toBe('Did not finish');
    expect(formatScore('sprint', 12345)).toBe('12.35s');
  });
});
