// The party setup's helpers, behind the host's menu (docs/flow.md).
import { describe, expect, it } from 'vitest';
import { INTRO_MS, ROUND_CHOICES, MAX_PLAYLIST_LENGTH, PARTY_LENGTH } from '../../src/shared/constants';
import { MINIGAMES } from '../../src/minigames/meta';
import { describeSetup, introMs, menuPacks, packGames, setupMinutes, setupOf, setupProblem } from '../../src/minigames/setup';

const sports = setupOf(['sports']);

describe('party setup', () => {
  it('offers the default length, and none the server would refuse', () => {
    expect(ROUND_CHOICES).toContain(PARTY_LENGTH);
    expect(Math.max(...ROUND_CHOICES)).toBeLessThanOrEqual(MAX_PLAYLIST_LENGTH);
  });

  it('keeps a wholly parked pack off the menu unless it is named or in use', () => {
    MINIGAMES.old = { ...MINIGAMES.masher!, id: 'old', pack: 'attic', parked: true };
    try {
      expect(menuPacks(sports)).not.toContain('attic');
      expect(menuPacks(sports, ['attic'])).toContain('attic');
      expect(menuPacks(setupOf(['attic']))).toContain('attic');
      expect(menuPacks(sports, ['attic'])[0]).toBe('sports');
      MINIGAMES.young = { ...MINIGAMES.old, id: 'young', parked: false };
      expect(menuPacks(sports)).toContain('attic');
      expect(packGames('attic')).toEqual(['young']); // its parked games stay out
    } finally {
      delete MINIGAMES.old;
      delete MINIGAMES.young;
    }
  });

  it('lists every pack with an unparked game, and plays a lone pack at its own length', () => {
    expect(menuPacks(sports)).toEqual(['sports', 'drawing', 'imposter', 'quiz', 'animals', 'cooking']);
    expect(setupOf(['drawing'])).toEqual({ games: packGames('drawing'), rounds: 3 });
    expect(setupOf(['sports', 'drawing']).rounds).toBe(PARTY_LENGTH);
  });

  it('says what will be played', () => {
    expect(describeSetup(sports)).toBe('5 rounds of Sports');
    expect(describeSetup(setupOf(['sports', 'classic']))).toBe('5 rounds of Classic + Sports');
    expect(describeSetup(setupOf(['sports', 'classic']), 18)).toMatch(/^5 rounds, \d+ games$/);
    expect(describeSetup({ games: ['curling'], rounds: 3 })).toBe('3 rounds, 1 game');
    expect(describeSetup({ games: [], rounds: 3 })).toBe('No games picked');
  });

  it('says why it cannot start', () => {
    expect(setupProblem(sports, 1)).toBe('');
    expect(setupProblem({ games: [], rounds: 3 }, 4)).toBe('Pick a game');
    expect(setupProblem({ games: ['fuse'], rounds: 3 }, 1)).toBe('Needs 2 players');
    expect(setupProblem({ games: ['fuse', 'curling'], rounds: 3 }, 1)).toBe('');
  });

  it('takes longer with more rounds', () => {
    const all = setupOf(['sports', 'drawing', 'imposter']);
    expect(setupMinutes(all, 3)).toBeGreaterThan(setupMinutes(sports, 3) + 4); // both long games can come up
    expect(setupMinutes(all, 2)).toBe(setupMinutes(sports, 2)); // neither can, with two players
    expect(setupMinutes(setupOf(['drawing']), 2)).toBe(0);
    expect(setupMinutes({ ...sports, rounds: 12 }, 4)).toBeGreaterThan(setupMinutes({ ...sports, rounds: 3 }, 4));
  });

  it('holds the intro long enough to read the rules out, and no longer than ten seconds', () => {
    expect(introMs('curling')).toBe(INTRO_MS);
    expect(introMs('bagsy')).toBeGreaterThan(8000);
    for (const id of Object.keys(MINIGAMES)) {
      expect(introMs(id), id).toBeGreaterThanOrEqual(INTRO_MS);
      expect(introMs(id), id).toBeLessThanOrEqual(10_000);
    }
  });
});
