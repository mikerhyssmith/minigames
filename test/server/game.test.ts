import { beforeEach, describe, expect, it } from 'vitest';
import { Harness } from './harness';
import { COUNTDOWN_MS, GAME_FLUSH_MS, GAME_MAX_BYTES, GAME_RATE_PER_S, INTRO_MS, RESULT_GRACE_MS } from '../../src/shared/constants';
import type { GameItem, ServerMessage } from '../../src/shared/protocol';

let h: Harness;
beforeEach(() => {
  h = new Harness();
});

const gameMsgs = (id: string): Extract<ServerMessage, { type: 'game' }>[] =>
  h.msgs(id).filter((m): m is Extract<ServerMessage, { type: 'game' }> => m.type === 'game');
const items = (id: string): GameItem[] => gameMsgs(id).flatMap((m) => m.items);
const say = (id: string, data: unknown, volatile = false, r = 0) =>
  h.send(id, { type: 'game', round: r, data, ...(volatile ? { volatile: true } : {}) });

// Stage plus three round players (a, b, c), in the live beat of round 0.
function toLive(): void {
  h.stage();
  h.join('a', 'Ann');
  h.join('b', 'Ben');
  h.join('c', 'Cy');
  h.send('a', { type: 'start', playlist: ['tiles', 'rail'] });
  h.advance(INTRO_MS);
  h.advance(COUNTDOWN_MS);
  expect(h.state('stage').beat.kind).toBe('live');
  h.clear();
}

const pid = (id: string): string => ({ a: 'p1', b: 'p2', c: 'p3' })[id]!; // join order

describe('game channel: who may send, and when', () => {
  it('accepts messages only in live', () => {
    h.stage();
    h.join('a', 'Ann');
    h.send('a', { type: 'game', round: 0, data: ['x'] });
    h.send('a', { type: 'start', playlist: ['tiles'] });
    h.advance(INTRO_MS);
    say('a', ['intro'], false, 0);
    h.advance(COUNTDOWN_MS - 1);
    expect(h.state('stage').beat.kind).toBe('countdown');
    say('a', ['countdown']);
    h.advance(1);
    expect(h.state('stage').beat.kind).toBe('live');
    h.advance(1000);
    expect(gameMsgs('a')).toEqual([]);
    say('a', ['live']);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage').map((i) => i.data)).toEqual([['live']]);
    // reveal: the last round player's result ends the round
    h.send('a', { type: 'result', round: 0, score: 5 });
    expect(h.state('stage').beat.kind).toBe('reveal');
    h.clear();
    say('a', ['late'], false, 0);
    h.advance(1000);
    expect(gameMsgs('stage')).toEqual([]);
  });

  it('accepts only the current round', () => {
    toLive();
    say('a', ['old'], false, -1);
    say('a', ['future'], false, 1);
    say('a', ['now']);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage').map((i) => i.data)).toEqual([['now']]);
  });

  it('accepts only round players, whether or not they have sent a result', () => {
    toLive();
    h.join('late', 'Late'); // joins during live: not one of the round's players
    h.clear();
    say('late', ['no']);
    h.advance(GAME_FLUSH_MS);
    expect(gameMsgs('stage')).toEqual([]);
    h.send('b', { type: 'result', round: 0, score: 1 });
    say('b', ['after my result']);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage').map((i) => i.data)).toEqual([['after my result']]);
    // and the late player receives nothing, though connected
    expect(gameMsgs('late')).toEqual([]);
  });

  it('ignores game messages from a stage and rejects malformed ones', () => {
    toLive();
    h.send('stage', { type: 'game', round: 0, data: ['x'] });
    h.advance(GAME_FLUSH_MS);
    expect(gameMsgs('a')).toEqual([]);
    h.send('a', { type: 'game', round: 'zero', data: 1 });
    h.send('a', { type: 'game', round: 0 }); // no data
    h.send('a', { type: 'game', round: 0, data: 1, volatile: 'yes' });
    expect(h.errors('a')).toEqual(['bad-message', 'bad-message', 'bad-message']);
  });
});

describe('game channel: limits', () => {
  it('drops data over 200 bytes serialised, keeps data of exactly 200', () => {
    toLive();
    say('a', 'x'.repeat(GAME_MAX_BYTES - 2)); // 198 chars + 2 quotes = 200 bytes
    say('a', 'x'.repeat(GAME_MAX_BYTES - 1)); // 201
    say('a', 'é'.repeat(100)); // 100 chars but 200 + 2 bytes in UTF-8
    h.advance(GAME_FLUSH_MS);
    expect(items('stage')).toHaveLength(1);
    expect(h.errors('a')).toEqual([]); // dropped silently
  });

  it('drops messages over 15 per second and refills at 15 per second', () => {
    toLive();
    for (let i = 0; i < 20; i++) say('a', ['n', i]);
    for (let i = 0; i < 20; i++) say('b', ['n', i]); // each player has their own bucket
    h.advance(GAME_FLUSH_MS);
    expect(items('stage').filter((i) => i.from === pid('a'))).toHaveLength(GAME_RATE_PER_S);
    expect(items('stage').filter((i) => i.from === pid('b'))).toHaveLength(GAME_RATE_PER_S);
    h.clear();
    h.advance(200); // 250 ms since the bucket emptied: 3.75 tokens
    for (let i = 0; i < 10; i++) say('a', ['m', i]);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage').filter((i) => i.from === pid('a'))).toHaveLength(3);
  });

  it('does not charge a token for a message that was dropped for size', () => {
    toLive();
    for (let i = 0; i < 30; i++) say('a', 'x'.repeat(300));
    for (let i = 0; i < 15; i++) say('a', ['ok']);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage')).toHaveLength(15);
  });
});

describe('game channel: batching, order and time', () => {
  it('holds volatile messages until the flush, then sends one batch in arrival order', () => {
    toLive();
    say('a', ['g', 1, 1], true);
    h.advance(5);
    say('b', ['g', 2, 2], true);
    h.advance(5);
    say('c', ['g', 3, 3], true);
    say('a', ['g', 4, 4], true);
    expect(gameMsgs('stage')).toEqual([]);
    h.advance(GAME_FLUSH_MS - 11);
    expect(gameMsgs('stage')).toEqual([]);
    h.advance(1);
    expect(gameMsgs('stage')).toHaveLength(1);
    expect(gameMsgs('stage')[0]!.items.map((i) => i.data)).toEqual([['g', 1, 1], ['g', 2, 2], ['g', 3, 3], ['g', 4, 4]]);
    expect(gameMsgs('stage')[0]!.items.map((i) => i.from)).toEqual([pid('a'), pid('b'), pid('c'), pid('a')]);
    expect(gameMsgs('stage')[0]!.round).toBe(0);
  });

  it('sends a normal message at once, with the volatile ones waiting before it, in order', () => {
    toLive();
    say('a', ['g', 1, 1], true);
    h.advance(5);
    say('b', ['throw']);
    expect(gameMsgs('stage')).toHaveLength(1);
    expect(gameMsgs('stage')[0]!.items.map((i) => i.data)).toEqual([['g', 1, 1], ['throw']]);
    expect(items('b').map((i) => i.data)).toEqual([['g', 1, 1], ['throw']]); // the echo, at once
    expect(items('a').map((i) => i.data)).toEqual([['throw']]);
    // nothing is left waiting, so the volatile timer sends nothing more
    h.advance(GAME_FLUSH_MS);
    expect(gameMsgs('stage')).toHaveLength(1);
    say('c', ['g', 3, 3], true);
    h.advance(GAME_FLUSH_MS - 1);
    expect(gameMsgs('stage')).toHaveLength(1);
    h.advance(1);
    expect(gameMsgs('stage')).toHaveLength(2);
  });

  it('stamps the server receive time and never lets it go backwards', () => {
    toLive();
    const t0 = h.time;
    say('a', ['1']);
    h.advance(10);
    say('b', ['2']);
    h.time -= 25; // a clock that steps back
    say('c', ['3']);
    h.advance(GAME_FLUSH_MS + 30);
    const ats = items('stage').map((i) => i.at);
    expect(ats[0]).toBe(t0);
    expect(ats[1]).toBe(t0 + 10);
    expect(ats[2]).toBe(t0 + 10);
  });

  it('starts a new batch window after each flush', () => {
    toLive();
    say('a', ['g', 1, 1], true);
    h.advance(GAME_FLUSH_MS);
    h.advance(500);
    say('a', ['g', 2, 2], true);
    h.advance(GAME_FLUSH_MS - 1);
    expect(gameMsgs('stage')).toHaveLength(1);
    h.advance(1);
    expect(gameMsgs('stage')).toHaveLength(2);
  });

  it('sends nothing when there is nothing to flush', () => {
    toLive();
    h.advance(2000);
    expect(gameMsgs('stage')).toEqual([]);
    say('a', 'x'.repeat(500)); // dropped, so nothing is pending
    say('a', ['g', 'x'.repeat(500)], true);
    expect(h.timers.filter((t) => t.at - h.time <= GAME_FLUSH_MS)).toEqual([]);
    h.advance(1000);
    expect(gameMsgs('stage')).toEqual([]);
    expect(gameMsgs('a')).toEqual([]);
  });

  it('sends a player nothing when the batch holds only their own volatile messages', () => {
    toLive();
    say('a', ['g', 1, 2], true);
    h.advance(GAME_FLUSH_MS);
    expect(gameMsgs('a')).toEqual([]);
    expect(gameMsgs('b')).toHaveLength(1);
    expect(gameMsgs('stage')).toHaveLength(1);
  });
});

describe('game channel: echo and volatile', () => {
  it('echoes a normal message to everyone, the sender included', () => {
    toLive();
    say('a', ['out']);
    h.advance(GAME_FLUSH_MS);
    for (const id of ['a', 'b', 'c', 'stage']) expect(items(id).map((i) => i.data)).toEqual([['out']]);
    expect(items('a')[0]!.from).toBe(pid('a'));
  });

  it('sends a volatile message to everyone but its sender, stages included', () => {
    toLive();
    say('a', ['g', 10, 20], true);
    say('b', ['normal']);
    h.advance(GAME_FLUSH_MS);
    expect(items('a').map((i) => i.data)).toEqual([['normal']]);
    expect(items('b').map((i) => i.data)).toEqual([['g', 10, 20], ['normal']]);
    expect(items('c').map((i) => i.data)).toEqual([['g', 10, 20], ['normal']]);
    expect(items('stage').map((i) => i.data)).toEqual([['g', 10, 20], ['normal']]);
  });

  it('does not keep volatile messages for a replay', () => {
    toLive();
    say('a', ['g', 1, 1], true);
    say('a', ['keep']);
    h.advance(GAME_FLUSH_MS);
    h.stage('stage2');
    expect(items('stage2').map((i) => i.data)).toEqual([['keep']]);
  });
});

describe('game channel: replay', () => {
  it('replays the round so far to a stage that connects during live, in one message', () => {
    toLive();
    say('a', ['1']);
    h.advance(100);
    say('b', ['2']);
    say('c', ['3']);
    h.advance(100);
    h.stage('stage2');
    expect(gameMsgs('stage2')).toHaveLength(1);
    const replay = gameMsgs('stage2')[0]!;
    expect(replay.round).toBe(0);
    expect(replay.replay).toBe(true);
    expect(gameMsgs('stage')[0]).not.toHaveProperty('replay'); // live batches are not replays
    expect(replay.items.map((i) => i.data)).toEqual([['1'], ['2'], ['3']]);
    // after the welcome, so the stage knows the round when the items arrive
    expect(h.msgs('stage2')[0]!.type).toBe('welcome');
    expect(h.msgs('stage2').at(-1)!.type).toBe('game');
  });

  it('replays to a round player who reconnects with the same token, but not to a late player', () => {
    toLive();
    say('a', ['1']);
    say('b', ['2']);
    h.advance(GAME_FLUSH_MS);
    h.director.onDisconnect('b');
    h.join('b2', 'Ben', 'token-b-xxxx');
    expect(items('b2').map((i) => i.data)).toEqual([['1'], ['2']]);
    h.join('late', 'Late');
    expect(gameMsgs('late')).toEqual([]);
  });

  it('replays a normal message once, though it went out with no wait', () => {
    toLive();
    say('a', ['1']);
    say('a', ['g', 5, 5], true); // waiting when the stage connects; volatile, so never replayed
    h.stage('stage2');
    expect(items('stage2').map((i) => i.data)).toEqual([['1']]);
    say('b', ['2']);
    h.advance(GAME_FLUSH_MS);
    expect(items('stage2').map((i) => i.data)).toEqual([['1'], ['g', 5, 5], ['2']]);
  });

  it('sends no replay when the round has no messages, or outside live', () => {
    toLive();
    h.stage('stage2');
    expect(gameMsgs('stage2')).toEqual([]);
    say('a', ['1']);
    h.advance(GAME_FLUSH_MS);
    for (const r of [0, 1]) h.send(['a', 'b', 'c'][r]!, { type: 'result', round: 0, score: 1 });
    h.send('c', { type: 'result', round: 0, score: 1 });
    expect(h.state('stage').beat.kind).toBe('reveal');
    h.stage('stage3');
    expect(gameMsgs('stage3')).toEqual([]);
  });

  it('clears the log between rounds', () => {
    toLive();
    say('a', ['round one']);
    h.advance(GAME_FLUSH_MS);
    for (const id of ['a', 'b', 'c']) h.send(id, { type: 'result', round: 0, score: 1 });
    h.advance(60_000); // reveal, standings, intro, countdown of round 2
    expect(h.state('stage').beat).toMatchObject({ kind: 'live', round: 1 });
    h.stage('stage2');
    expect(gameMsgs('stage2')).toEqual([]);
    say('b', ['round two'], false, 1);
    h.advance(GAME_FLUSH_MS);
    h.stage('stage3');
    expect(items('stage3').map((i) => i.data)).toEqual([['round two']]);
  });

  it('flushes what is pending when the round ends, and drops later messages', () => {
    toLive();
    say('a', ['last'], true);
    for (const id of ['a', 'b', 'c']) h.send(id, { type: 'result', round: 0, score: 1 });
    expect(h.state('stage').beat.kind).toBe('reveal');
    expect(items('stage').map((i) => i.data)).toEqual([['last']]);
    h.clear();
    say('a', ['too late'], false, 0);
    h.advance(1000);
    expect(gameMsgs('stage')).toEqual([]);
  });

  it('keeps relaying to the time-up of the round: the grace period is still live', () => {
    toLive();
    h.advance(30_000 + RESULT_GRACE_MS - 5);
    say('a', ['grace'], true);
    h.advance(10); // the round ends 5 ms in, before the batch is due; the batch goes out with it
    expect(h.state('stage').beat.kind).toBe('reveal');
    expect(items('stage').map((i) => i.data)).toEqual([['grace']]);
  });
});
