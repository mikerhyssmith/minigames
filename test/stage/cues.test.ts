// The announcer over the intro: the game's rules, every round, and not cut off by the countdown.
import { describe, expect, it } from 'vitest';
import type { Audio } from '../../src/stage/audio';
import { createCues } from '../../src/stage/cues';
import { MINIGAMES, rulesOf } from '../../src/minigames/meta';
import type { Beat, RoomState } from '../../src/shared/protocol';

function rig() {
  const log: string[] = [];
  const audio: Audio = {
    unlock() {}, muted: false, setMuted() {}, music() {}, sfx() {},
    speak: (t) => void log.push(t),
    cancelSpeech: () => void log.push('(cut)'),
  };
  const cues = createCues(audio);
  const show = (beat: Partial<Beat>, now: number): void =>
    cues.update({ players: [], roundPlayers: [], submitted: [], beat } as unknown as RoomState, now);
  return { log, show };
}

describe('the announcer', () => {
  it('reads out the rules of every game as it is introduced', () => {
    for (const [id, meta] of Object.entries(MINIGAMES)) {
      const { log, show } = rig();
      show({ kind: 'intro', round: 0, totalRounds: 5, game: id, startedAt: 0, endsAt: 6000 }, 10);
      expect(log.at(-1)).toBe(`Round one. ${meta.title}. ${rulesOf(id)}`);
      expect(rulesOf(id).length).toBeGreaterThan(10);
    }
  });

  it('lets the rules run on into the countdown, but not into the game or past a skip', () => {
    const { log, show } = rig();
    show({ kind: 'intro', round: 0, totalRounds: 5, game: 'bagsy', startedAt: 0, endsAt: 9000 }, 10);
    log.length = 0;
    show({ kind: 'countdown', round: 0, totalRounds: 5, game: 'bagsy', startedAt: 9000, goAt: 13000 }, 9010);
    expect(log).toEqual([]);
    show({ kind: 'live', round: 0, game: 'bagsy', goAt: 13000, durationMs: 74000 }, 13010);
    expect(log).toEqual(['(cut)']);

    const skipped = rig();
    skipped.show({ kind: 'intro', round: 0, totalRounds: 5, game: 'bagsy', startedAt: 0, endsAt: 9000 }, 10);
    skipped.log.length = 0;
    skipped.show({ kind: 'intro', round: 1, totalRounds: 5, game: 'pindrop', startedAt: 2000, endsAt: 9000 }, 2010);
    expect(skipped.log).toEqual(['(cut)', `Round two is Pin Drop. ${rulesOf('pindrop')}`]);
  });
});
