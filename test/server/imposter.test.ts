import { beforeEach, describe, expect, it } from 'vitest';
import { Harness } from './harness';
import { introMs } from '../../src/minigames/setup';
import { AWAY_TAG, BACK_TAG, COUNTDOWN_MS } from '../../src/shared/constants';
import { MINIGAMES } from '../../src/minigames/meta';

// What the Director does for a game that asks for it in its meta: presence, variants, points.
let h: Harness;
beforeEach(() => {
  h = new Harness();
  h.stage();
  h.join('a', 'Ann');
  h.join('b', 'Ben');
  h.join('c', 'Cy');
});

const data = (id: string): unknown[] => h.msgs(id).flatMap((m) => (m.type === 'game' ? m.items.map((i) => [i.from, ...(i.data as unknown[])]) : []));
function toLive(playlist = ['imposter']): void {
  h.send('a', { type: 'start', playlist });
  h.advance(introMs('imposter') + COUNTDOWN_MS);
  expect(h.state('stage').beat.kind).toBe('live');
}

describe('presence', () => {
  it('tells the channel when a phone drops and returns, in order for the phone that returns', () => {
    toLive();
    h.director.onDisconnect('b');
    expect(data('stage')).toEqual([['p2', AWAY_TAG]]);
    h.join('b2', 'Ben', 'token-b-xxxx');
    expect(data('a')).toEqual([['p2', AWAY_TAG], ['p2', BACK_TAG]]);
    expect(data('b2')).toEqual([['p2', AWAY_TAG], ['p2', BACK_TAG]]);
  });

  it('covers a phone that dropped during the countdown', () => {
    h.send('a', { type: 'start', playlist: ['imposter'] });
    h.advance(introMs('imposter') + 100);
    h.director.onDisconnect('c');
    h.advance(COUNTDOWN_MS);
    expect(data('stage')).toEqual([['p3', AWAY_TAG]]);
  });

  it('says nothing in a game that did not ask', () => {
    toLive(['tiles']);
    h.director.onDisconnect('b');
    expect(data('stage')).toEqual([]);
  });
});

it('never repeats a question in a room until all have been used, across parties', () => {
  const n = MINIGAMES.imposter!.variants!;
  const seen: number[] = [];
  let r = 7;
  while (seen.length < n) {
    h.send('a', { type: 'start', playlist: Array(12).fill('imposter') });
    for (let i = 0; i < 12; i++) {
      h.randomValue = (r = (r * 16807) % 2147483647) / 2147483647;
      h.advance(introMs('imposter'));
      const beat = h.state('stage').beat;
      if (beat.kind !== 'countdown') throw new Error(beat.kind);
      expect(beat.seed).toBeLessThan(2 ** 32);
      seen.push(beat.seed % n);
      h.advance(COUNTDOWN_MS + 1);
      for (const id of ['a', 'b', 'c']) h.send(id, { type: 'result', round: i, score: 1 });
      while (h.state('stage').beat.kind !== 'intro' && h.state('stage').beat.kind !== 'finale') h.advance(500);
      // land exactly on the next intro's start
      const next = h.state('stage').beat;
      if (next.kind === 'intro') h.advance(next.startedAt - h.time);
    }
    h.send('a', { type: 'again' });
    h.clear();
  }
  expect(new Set(seen.slice(0, n)).size).toBe(n);
});

it('gives the points of the outcome, not of the place', () => {
  toLive();
  h.send('a', { type: 'result', round: 0, score: 2 });
  h.send('b', { type: 'result', round: 0, score: 0 });
  h.advance(1000);
  h.send('c', { type: 'result', round: 0, score: 2 });
  const beat = h.state('stage').beat;
  if (beat.kind !== 'reveal') throw new Error(beat.kind);
  expect(beat.results.map((x) => [x.playerId, x.place, x.points])).toEqual([['p1', 1, 5], ['p3', 1, 5], ['p2', 3, 0]]);
});

describe('the imposter pack', () => {
  it('is a whole party of Imposter', () => {
    h.send('a', { type: 'start', pack: 'imposter' });
    expect(h.state('stage').playlist).toEqual(Array(5).fill('imposter'));
  });
});
