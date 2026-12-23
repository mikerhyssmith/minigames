import { describe, expect, it, vi } from 'vitest';
import {
  cleanName, countdownLabel, countdownSpot, createProgressSender, makeToken, movement, movementText,
  normaliseCode, ordinal, packsFromSearch, playlistFromSearch, pointsText, timeLeftFraction,
} from '../../src/play/logic';
import { createStore } from '../../src/play/storage';

describe('playlist testing aid', () => {
  it('reads ?playlist= from the address', () => {
    expect(playlistFromSearch('?room=ABCD&playlist=timing, masher,')).toEqual(['timing', 'masher']);
    expect(playlistFromSearch('?room=ABCD')).toBeUndefined();
    expect(playlistFromSearch('?playlist=')).toBeUndefined();
  });

  it('reads the known packs of ?pack= from the address', () => {
    expect(packsFromSearch('?room=ABCD&pack=sports, classic,nope').sort()).toEqual(['classic', 'sports']);
    expect(packsFromSearch('?room=ABCD')).toEqual([]);
  });
});

describe('text helpers', () => {
  it('uppercases and trims room codes', () => {
    expect(normaliseCode('ab-c d')).toBe('ABCD');
    expect(normaliseCode('abcdefg')).toBe('ABCD');
    expect(normaliseCode('12')).toBe('');
  });
  it('cleans names', () => {
    expect(cleanName('  Auntie   Jo  ')).toBe('Auntie Jo');
    expect(cleanName('abcdefghijklmnop')).toHaveLength(12);
  });
  it('makes ordinals', () => {
    const got = [1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal);
    expect(got).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '101st', '111th']);
  });
  it('makes long tokens', () => {
    expect(makeToken(() => 0.5)).toHaveLength(32);
    expect(makeToken()).toMatch(/^[0-9a-f]{32}$/);
  });
  it('describes movement', () => {
    expect(movementText(movement({ rank: 1, previousRank: 3 }))).toBe('Up 2 places!');
    expect(movementText(movement({ rank: 3, previousRank: 2 }))).toBe('Down 1 place');
    expect(movementText(movement({ rank: 2, previousRank: 2 }))).toBe('Holding your place');
    expect(movement({ rank: 2, previousRank: null }).direction).toBe('new');
    expect(pointsText(1)).toBe('1 point');
    expect(pointsText(12)).toBe('12 points');
  });
});

describe('clock helpers', () => {
  it('labels the countdown', () => {
    expect(countdownLabel(10_000, 5_000)).toBe('Get ready');
    expect(countdownLabel(10_000, 7_000)).toBe('3');
    expect(countdownLabel(10_000, 7_001)).toBe('3');
    expect(countdownLabel(10_000, 8_500)).toBe('2');
    expect(countdownLabel(10_000, 9_999)).toBe('1');
    expect(countdownLabel(10_000, 10_000)).toBe('GO!');
    expect(countdownLabel(10_000, 10_500)).toBe('GO!');
    expect(countdownLabel(10_000, 10_800)).toBeNull();
    // a game's own word in place of GO! (meta.goWord), or none at all
    expect(countdownLabel(10_000, 9_999, 'MARKS')).toBe('1');
    expect(countdownLabel(10_000, 10_000, 'MARKS')).toBe('MARKS');
    expect(countdownLabel(10_000, 10_800, 'MARKS')).toBeNull();
    expect(countdownLabel(10_000, 10_000, '')).toBeNull();
  });
  it('puts the countdown above the picture when there is a strip there, else in its top right corner', () => {
    // 390 x 840 box at 2x: the 180 x 320 picture is 360 x 640 CSS px, 100 CSS px (50 art px) free above it.
    expect(countdownSpot(390, 840, 2, 2)).toEqual({ place: 'above', top: 0, right: 0 });
    // A phone in a browser: 390 x 656 box. 8 CSS px above the picture is no room for the number,
    // so it goes in the corner of the picture: 8 px down, 15 px in from the box's right edge.
    expect(countdownSpot(390, 656, 2, 2)).toEqual({ place: 'corner', top: 8, right: 15 });
    // The picture fills the height exactly.
    expect(countdownSpot(360, 640, 3, 2)).toEqual({ place: 'corner', top: 0, right: 0 });
    // Just enough: 32 art px.
    expect(countdownSpot(360, 640 + 2 * 64, 2, 2).place).toBe('above');
    expect(countdownSpot(360, 640 + 2 * 62, 2, 2).place).toBe('corner');
  });
  it('drains the time bar', () => {
    expect(timeLeftFraction(0, 1000, 10_000)).toBe(1);
    expect(timeLeftFraction(6000, 1000, 10_000)).toBe(0.5);
    expect(timeLeftFraction(99_000, 1000, 10_000)).toBe(0);
  });
});

describe('progress sender', () => {
  function setup() {
    vi.useFakeTimers();
    const sent: number[] = [];
    const sender = createProgressSender((v) => sent.push(v), () => Date.now(), 250);
    return { sent, sender };
  }

  it('sends the first value at once and limits to four per second', () => {
    const { sent, sender } = setup();
    sender.report(0.1);
    sender.report(0.2);
    sender.report(0.3);
    expect(sent).toEqual([0.1]);
    vi.advanceTimersByTime(249);
    expect(sent).toEqual([0.1]);
    vi.advanceTimersByTime(1);
    expect(sent).toEqual([0.1, 0.3]); // latest value wins
    vi.useRealTimers();
  });

  it('skips unchanged values and clamps', () => {
    const { sent, sender } = setup();
    sender.report(0.5);
    vi.advanceTimersByTime(1000);
    sender.report(0.5);
    sender.report(2);
    expect(sent).toEqual([0.5, 1]);
    vi.useRealTimers();
  });

  it('sends nothing after stop', () => {
    const { sent, sender } = setup();
    sender.report(0.1);
    sender.report(0.2);
    sender.stop();
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual([0.1]);
    vi.useRealTimers();
  });
});

describe('store', () => {
  function fakeStorage(): Storage {
    const data = new Map<string, string>();
    return {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    } as Storage;
  }
  const broken = {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('blocked'); },
    removeItem() { throw new Error('blocked'); },
  } as unknown as Storage;

  it('keeps one token and remembers name and room', () => {
    const backing = fakeStorage();
    const a = createStore(backing);
    const token = a.token();
    expect(token.length).toBeGreaterThanOrEqual(16);
    expect(a.token()).toBe(token);
    a.saveName('Gran');
    a.saveRoom('abcd');
    const b = createStore(backing);
    expect(b.token()).toBe(token);
    expect(b.name()).toBe('Gran');
    expect(b.room()).toBe('ABCD');
    b.clearRoom();
    expect(b.room()).toBe('');
  });

  it('falls back to memory when storage throws or is missing', () => {
    for (const backing of [broken, null]) {
      const s = createStore(backing);
      const token = s.token();
      expect(token.length).toBeGreaterThanOrEqual(16);
      expect(s.token()).toBe(token);
      s.saveName('Pops');
      s.saveRoom('QRST');
      expect(s.name()).toBe('Pops');
      expect(s.room()).toBe('QRST');
      s.clearRoom();
      expect(s.room()).toBe('');
    }
  });
});
