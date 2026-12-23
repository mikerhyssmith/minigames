import { describe, expect, it } from 'vitest';
import { PLAY_TUNES, TUNES, chordAt, parseBar } from '../../src/stage/tunes';

describe.each(Object.entries(TUNES))('the tune %s', (_id, tune) => {
  it('has a full bar of melody for every bar of chords, and sixteen steps in every pattern', () => {
    expect(tune.melody.length).toBe(tune.chords.length);
    expect(tune.chords.length % 4).toBe(0);
    tune.melody.forEach((bar, i) => expect(parseBar(bar).length, `bar ${i + 1}`).toBe(16));
    for (const p of [tune.comp, tune.bass, tune.kick, tune.snare, tune.hat]) expect(p).toHaveLength(16);
  });

  it('lands on the chord on beats one and three, and stays in a comfortable range', () => {
    tune.melody.forEach((bar, i) => {
      for (const n of parseBar(bar).notes) {
        expect(n.midi).toBeGreaterThanOrEqual(65);
        expect(n.midi).toBeLessThanOrEqual(86);
        if (n.step % 8 === 0) expect(chordAt(tune.chords[i]!, n.step).tones, `bar ${i + 1} step ${n.step}`).toContain(n.midi % 12);
      }
    });
  });
});

it('has a different tune for each of three rounds in a row', () => {
  expect(new Set(PLAY_TUNES).size).toBeGreaterThanOrEqual(3);
});
