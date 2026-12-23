// A restarted room object (a deploy, a crash) carries on from its last snapshot.
import { describe, expect, it } from 'vitest';
import type { Snapshot } from '../../src/server/director';
import { COUNTDOWN_MS, STANDINGS_MS, revealDurationMs } from '../../src/shared/constants';
import { introMs } from '../../src/minigames/setup';
import { Harness } from './harness';

const LIST = ['tiles', 'rail'];

function party() {
  const saves: string[] = [];
  const h = new Harness({ save: (s) => void saves.push(JSON.stringify(s)) });
  h.join('a', 'Ann', 'token-ann-xxxx');
  h.join('b', 'Ben', 'token-ben-xxxx');
  h.send('a', { type: 'start', playlist: LIST });
  // Storage holds a copy, so what is restored has been through JSON.
  const restart = (): Harness => {
    const next = new Harness();
    next.time = h.time + 2000;
    expect(next.director.restore(JSON.parse(saves.at(-1)!) as Snapshot)).toBe(true);
    next.join('b2', 'Ben', 'token-ben-xxxx');
    next.join('a2', 'Ann', 'token-ann-xxxx');
    return next;
  };
  const playRound = (scores: [number, number]): void => {
    h.advance(introMs(LIST[0]!) + COUNTDOWN_MS + 3000);
    h.send('a', { type: 'result', round: 0, score: scores[0] });
    h.send('b', { type: 'result', round: 0, score: scores[1] });
  };
  return { h, saves, restart, playRound };
}

describe('a restarted room', () => {
  it('gives everyone their seat, name, character and the host back', () => {
    const { h, restart } = party();
    const before = h.state('a').players;
    const after = restart().state('a2').players;
    expect(after).toEqual(before);
  });

  it('plays a round that was cut off again, from its intro', () => {
    const { h, restart } = party();
    h.advance(introMs(LIST[0]!) + COUNTDOWN_MS + 1000);
    expect(h.state('a').beat.kind).toBe('live');
    const next = restart();
    expect(next.state('a2').beat).toMatchObject({ kind: 'intro', round: 0, game: 'tiles', totalRounds: 2 });
    next.advance(introMs(LIST[0]!) + COUNTDOWN_MS + 100);
    expect(next.state('a2').beat.kind).toBe('live');
    expect(next.state('a2').roundPlayers).toEqual(['p1', 'p2']);
  });

  it('counts a round whose results were on show once, whichever side of the standings it stopped', () => {
    for (const wait of [0, revealDurationMs(2) + 100]) {
      const { h, restart, playRound } = party();
      playRound([900, 100]);
      h.advance(wait);
      expect(h.state('a').beat.kind).toBe(wait ? 'standings' : 'reveal');
      const next = restart();
      if (!wait) next.advance(STANDINGS_MS + 100);
      const s = next.state('a2');
      expect(s.beat).toMatchObject({ kind: 'intro', round: 1, game: 'rail' });
      expect(s.players.map((p) => p.score)).toEqual([10, 7]);
    }
  });

  it('keeps a finale, and drops from a lobby whoever does not come back', () => {
    const { h, restart, playRound } = party();
    playRound([900, 100]);
    h.advance(100);
    h.send('a', { type: 'end' });
    const finale = restart();
    expect(finale.state('a2').beat).toMatchObject({ kind: 'finale', standings: [{ playerId: 'p1', score: 10 }, { playerId: 'p2', score: 7 }] });

    const saves: Snapshot[] = [];
    const lobby = new Harness({ save: (s) => void saves.push(s) });
    lobby.join('a', 'Ann');
    lobby.join('b', 'Ben');
    const next = new Harness();
    next.director.restore(saves.at(-1)!);
    next.join('a2', 'Ann', 'token-a-xxxx');
    next.advance(20_000);
    expect(next.state('a2').players.map((p) => p.name)).toEqual(['Ann']);
  });

  it('starts empty from a snapshot of another version, or one naming a game that is gone', () => {
    const { saves } = party();
    const good = JSON.parse(saves.at(-1)!) as Snapshot;
    for (const bad of [{ ...good, v: 0 as never }, { ...good, playlist: ['no-such-game'] }]) {
      const next = new Harness();
      expect(next.director.restore(bad)).toBe(false);
      next.join('a', 'Ann');
      expect(next.state('a')).toMatchObject({ beat: { kind: 'lobby' }, players: [{ name: 'Ann' }] });
    }
  });

  it('writes only when something worth keeping changed', () => {
    const { h, saves } = party();
    h.advance(introMs(LIST[0]!) + COUNTDOWN_MS + 1000);
    const n = saves.length;
    h.send('a', { type: 'result', round: 0, score: 5 });
    h.send('b', { type: 'progress', round: 0, value: 0.5 });
    h.stage();
    expect(saves.length).toBe(n);
  });
});
