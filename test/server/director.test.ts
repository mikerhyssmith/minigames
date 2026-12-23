import { beforeEach, describe, expect, it } from 'vitest';
import { Harness } from './harness';
import { LOBBY_REMOVE_AFTER_MS } from '../../src/server/director';
import {
  PLACEMENT_POINTS,
  COUNTDOWN_MS,
  EMOTE_MIN_INTERVAL_MS,
  INTRO_MS,
  MAX_NAME_LENGTH,
  MAX_PLAYERS,
  PARTY_LENGTH,
  PLAYER_COLOURS,
  PROGRESS_BROADCAST_MS,
  RESULT_GRACE_MS,
  STANDINGS_MS,
  revealDurationMs,
} from '../../src/shared/constants';
import type { Beat } from '../../src/shared/protocol';
import { DEFAULT_PACK, GAME_IDS, MINIGAMES, packOf } from '../../src/minigames/meta';
import { introMs, packGames, setupOf } from '../../src/minigames/setup';

let h: Harness;
beforeEach(() => {
  h = new Harness();
});

const CLASSIC = ['masher', 'timing', 'memory'];
const beat = (id = 'stage') => h.state(id).beat;

function setupThree(): void {
  h.stage();
  h.join('a', 'Ann');
  h.join('b', 'Ben');
  h.join('c', 'Cy');
}

function toLive(): void {
  h.send('a', { type: 'start', playlist: CLASSIC });
  h.advance(INTRO_MS);
  h.advance(COUNTDOWN_MS);
}

// Plays a round where each player submits the given score; undefined = no result.
function playRound(scores: Record<string, number | undefined>): void {
  const round = (beat() as { round: number }).round;
  for (const [id, score] of Object.entries(scores)) {
    if (score !== undefined) h.send(id, { type: 'result', round, score });
  }
}

describe('connections', () => {
  it('answers sync before hello and rejects other messages before hello', () => {
    h.connect('x');
    h.send('x', { type: 'sync', t0: 5 });
    expect(h.last('x', 'sync')).toEqual({ type: 'sync', t0: 5, t1: h.time });
    h.send('x', { type: 'start' });
    expect(h.errors('x')).toEqual(['bad-message']);
    expect(h.closed).toEqual([]);
  });

  it('rejects malformed JSON, unknown types and wrong field types', () => {
    h.connect('x');
    h.director.onMessage('x', '{nope');
    h.director.onMessage('x', '[]');
    h.send('x', { type: 'dance' });
    h.send('x', { type: 'sync', t0: 'now' });
    h.send('x', { type: 'hello', role: 'player', name: 5, token: 'abcdefgh' });
    h.send('x', { type: 'hello', role: 'boss' });
    expect(h.errors('x')).toHaveLength(6);
    h.send('x', { type: 'hello', role: 'player', name: 'Ann', token: 'abcdefgh' });
    h.send('x', { type: 'progress', round: 'one', value: 0.5 });
    h.send('x', { type: 'result', round: 0, score: null });
    expect(h.errors('x')).toHaveLength(8);
  });

  it('validates names and tokens', () => {
    h.connect('x');
    h.send('x', { type: 'hello', role: 'player', name: '   ', token: 'abcdefgh' });
    h.send('x', { type: 'hello', role: 'player', name: 'Ann', token: 'short' });
    h.send('x', { type: 'hello', role: 'player', name: 'Ann', token: 'x'.repeat(65) });
    expect(h.errors('x')).toEqual(['bad-message', 'bad-message', 'bad-message']);
  });

  it('welcomes the stage and a player, then broadcasts state', () => {
    h.stage();
    expect(h.last('stage', 'welcome')).toMatchObject({ role: 'stage', playerId: null, serverNow: h.time });
    h.join('a', 'Ann');
    const w = h.last('a', 'welcome')!;
    expect(w.role).toBe('player');
    expect(w.playerId).toBe(h.state('a').players[0]!.id);
    expect(h.msgs('a').map((m) => m.type)).toEqual(['welcome', 'state']);
    expect(h.last('stage', 'state')!.state.players).toHaveLength(1);
    expect(h.state('a').code).toBe('ABCD');
  });

  it('cleans names, assigns colours and de-duplicates names', () => {
    h.join('a', '  Ann   Marie  Longname  ');
    h.join('b', 'Bob');
    h.join('c', 'bob'.replace('b', 'B'));
    h.join('d', 'Bob');
    const players = h.state('a').players;
    expect(players[0]!.name).toBe('Ann Marie Lon'.slice(0, MAX_NAME_LENGTH).trim());
    expect(players.map((p) => p.name).slice(1)).toEqual(['Bob', 'Bob 2', 'Bob 3']);
    expect(players.map((p) => p.colour)).toEqual(PLAYER_COLOURS.slice(0, 4));
  });

  it('refuses the 13th player', () => {
    for (let i = 0; i < MAX_PLAYERS; i++) h.join(`c${i}`, `P${i}`);
    h.join('extra', 'Late');
    expect(h.errors('extra')).toEqual(['room-full']);
    expect(h.state('c0').players).toHaveLength(MAX_PLAYERS);
    // an existing player can still re-attach
    h.join('c0b', 'P0', 'token-c0-xxxx');
    expect(h.errors('c0b')).toEqual([]);
  });

  it('re-attaches by token, keeps id and score, replaces the old connection', () => {
    h.join('a', 'Ann', 'token-ann-1');
    const id = h.state('a').players[0]!.id;
    h.join('a2', 'Annie', 'token-ann-1');
    expect(h.closed).toEqual(['a']);
    const players = h.state('a2').players;
    expect(players).toHaveLength(1);
    expect(players[0]).toMatchObject({ id, name: 'Annie', connected: true });
    // closing the old socket afterwards must not mark the player away
    h.director.onDisconnect('a');
    expect(h.state('a2').players[0]!.connected).toBe(true);
    h.advance(LOBBY_REMOVE_AFTER_MS + 1);
    expect(h.state('a2').players).toHaveLength(1);
  });

  it('reassigns host to the first connected player', () => {
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    h.join('c', 'Cy');
    const hosts = () => h.state('c').players.filter((p) => p.isHost).map((p) => p.name);
    expect(hosts()).toEqual(['Ann']);
    h.director.onDisconnect('a');
    expect(hosts()).toEqual(['Ben']);
    h.join('a2', 'Ann', 'token-a-xxxx');
    expect(hosts()).toEqual(['Ann']);
  });

  it('removes lobby players after 15 s away, but not if they return', () => {
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    h.join('c', 'Cy');
    h.director.onDisconnect('b');
    h.director.onDisconnect('c');
    h.advance(LOBBY_REMOVE_AFTER_MS - 1);
    expect(h.state('a').players).toHaveLength(3);
    h.join('c2', 'Cy', 'token-c-xxxx');
    h.advance(2);
    expect(h.state('a').players.map((p) => p.name)).toEqual(['Ann', 'Cy']);
  });

  it('never removes players outside the lobby', () => {
    setupThree();
    toLive();
    h.director.onDisconnect('c');
    h.advance(60_000);
    expect(h.state('a').players).toHaveLength(3);
  });

  it('does not remove a player who disconnected just before the host started', () => {
    setupThree();
    h.director.onDisconnect('c');
    h.send('a', { type: 'start', playlist: CLASSIC });
    h.advance(LOBBY_REMOVE_AFTER_MS + 1000);
    expect(h.state('a').players).toHaveLength(3);
  });
});

describe('emotes and progress', () => {
  it('forwards emotes to stages only, rate limited', () => {
    setupThree();
    const pid = h.state('a').players[0]!.id;
    h.clear();
    h.send('a', { type: 'emote' });
    h.send('a', { type: 'emote' });
    h.send('b', { type: 'emote' });
    h.advance(EMOTE_MIN_INTERVAL_MS);
    h.send('a', { type: 'emote' });
    expect(h.msgs('stage').filter((m) => m.type === 'emote')).toHaveLength(3);
    expect(h.msgs('stage')[0]).toEqual({ type: 'emote', playerId: pid });
    expect(h.msgs('b').filter((m) => m.type === 'emote')).toHaveLength(0);
  });

  it('throttles progress to stage connections, clamps values and only sends changes', () => {
    setupThree();
    toLive();
    const pids = h.state('a').players.map((p) => p.id);
    h.clear();
    h.send('a', { type: 'progress', round: 0, value: 0.1 });
    h.send('a', { type: 'progress', round: 0, value: 0.2 });
    h.send('b', { type: 'progress', round: 0, value: 7 });
    const progress = () => h.msgs('stage').filter((m) => m.type === 'progress');
    expect(progress()).toHaveLength(1); // first goes out at once
    expect(h.msgs('a').some((m) => m.type === 'progress')).toBe(false);
    h.advance(PROGRESS_BROADCAST_MS);
    expect(progress()).toHaveLength(2);
    expect(progress()[1]).toEqual({ type: 'progress', round: 0, values: { [pids[0]!]: 0.2, [pids[1]!]: 1 } });
    h.advance(PROGRESS_BROADCAST_MS * 3);
    expect(progress()).toHaveLength(2); // nothing changed
    h.send('c', { type: 'progress', round: 0, value: -3 });
    expect(progress()).toHaveLength(3);
    expect((progress()[2] as { values: Record<string, number> }).values[pids[2]!]).toBe(0);
  });

  it('ignores progress and results that are late, for another round or from non-participants', () => {
    setupThree();
    h.send('a', { type: 'start', playlist: CLASSIC });
    h.send('a', { type: 'progress', round: 0, value: 0.5 }); // intro
    h.advance(INTRO_MS);
    h.send('a', { type: 'result', round: 0, score: 5 }); // countdown
    h.advance(COUNTDOWN_MS);
    h.join('d', 'Dan'); // joined mid-round
    h.clear();
    h.send('d', { type: 'result', round: 0, score: 5 });
    h.send('a', { type: 'result', round: 3, score: 5 });
    h.send('stage', { type: 'result', round: 0, score: 5 });
    expect(h.msgs('a').filter((m) => m.type === 'state')).toEqual([]); // nothing changed
    expect(h.msgs('stage').filter((m) => m.type === 'progress')).toHaveLength(0);
    for (const id of ['a', 'd', 'stage']) expect(h.errors(id)).toEqual([]);
  });
});

describe('show flow', () => {
  it('only the host can start, only from the lobby', () => {
    setupThree();
    h.send('b', { type: 'start' });
    h.send('stage', { type: 'start' });
    expect(beat().kind).toBe('lobby');
    h.send('a', { type: 'start', playlist: CLASSIC });
    expect(beat()).toMatchObject({ kind: 'intro', round: 0, totalRounds: 3, game: 'masher', endsAt: h.time + INTRO_MS });
    h.send('a', { type: 'start', playlist: CLASSIC });
    expect(beat().kind).toBe('intro');
  });

  it('runs intro -> countdown -> live with seed, goAt and endsAt', () => {
    setupThree();
    h.randomValue = 0.999999;
    const t0 = h.time;
    h.send('a', { type: 'start', playlist: CLASSIC });
    h.advance(INTRO_MS);
    const c = beat();
    expect(c).toMatchObject({ kind: 'countdown', round: 0, game: 'masher', goAt: t0 + INTRO_MS + COUNTDOWN_MS, durationMs: 10000 });
    expect((c as { seed: number }).seed).toBe(Math.floor(0.999999 * 2 ** 32));
    expect(h.state('a').roundPlayers).toHaveLength(3);
    h.advance(COUNTDOWN_MS);
    expect(beat()).toMatchObject({ kind: 'live', endsAt: t0 + INTRO_MS + COUNTDOWN_MS + 10000 + RESULT_GRACE_MS });
  });

  it('plays a full party to the finale with correct points and standings', () => {
    setupThree();
    const [A, B, C] = h.state('a').players.map((p) => p.id) as [string, string, string];
    h.send('a', { type: 'start', playlist: CLASSIC });

    // Round 0 masher (higher wins): c 90, b 60, a 40
    h.advance(INTRO_MS + COUNTDOWN_MS);
    playRound({ a: 40, b: 60, c: 90 });
    let reveal = beat() as Extract<ReturnType<typeof beat>, { kind: 'reveal' }>;
    expect(reveal.kind).toBe('reveal');
    expect(reveal.results.map((r) => [r.playerId, r.place, r.points])).toEqual([[C, 1, 10], [B, 2, 7], [A, 3, 5]]);
    expect(reveal.endsAt - reveal.startedAt).toBe(revealDurationMs(3));
    expect(h.state('a').players.every((p) => p.score === 0)).toBe(true); // not spoiled
    expect(h.state('a').roundPlayers).toEqual([]);
    h.advance(revealDurationMs(3));
    let st = beat() as Extract<ReturnType<typeof beat>, { kind: 'standings' }>;
    expect(st).toMatchObject({ kind: 'standings', round: 0, isFinal: false });
    expect(st.standings.map((s) => [s.playerId, s.score, s.rank, s.previousRank])).toEqual([
      [C, 10, 1, null], [B, 7, 2, null], [A, 5, 3, null],
    ]);
    expect(st.awards).toEqual([]);

    // Round 1 timing (lower wins): a 10, b 50, c 300 -> a wins
    h.advance(STANDINGS_MS);
    expect(beat()).toMatchObject({ kind: 'intro', round: 1, game: 'timing' });
    h.advance(introMs('timing') + COUNTDOWN_MS);
    playRound({ a: 10, b: 50, c: 300 });
    reveal = beat() as typeof reveal;
    expect(reveal.results.map((r) => r.playerId)).toEqual([A, B, C]);
    h.advance(revealDurationMs(3));
    st = beat() as typeof st;
    expect(st.standings.map((s) => [s.playerId, s.score, s.rank, s.previousRank])).toEqual([
      [A, 15, 1, 3], [C, 15, 1, 1], [B, 14, 3, 2],
    ].sort((x, y) => (x[2] as number) - (y[2] as number)));
    expect(st.awards.map((a) => a.id)).toEqual(['biggest-climber']);
    expect(st.awards[0]).toMatchObject({ playerId: A, detail: 'Up 2 places' });

    // Round 2 memory (higher wins): a 500, b 700, c 100 -> b wins, a no result
    h.advance(STANDINGS_MS + introMs('memory') + COUNTDOWN_MS);
    expect(beat()).toMatchObject({ kind: 'live', round: 2, game: 'memory' });
    h.send('b', { type: 'result', round: 2, score: 700 });
    h.send('c', { type: 'result', round: 2, score: 100 });
    h.advance(MINIGAMES.memory!.durationMs + RESULT_GRACE_MS); // a never answers
    reveal = beat() as typeof reveal;
    expect(reveal.results.map((r) => [r.playerId, r.score, r.place, r.points])).toEqual([
      [B, 700, 1, 10], [C, 100, 2, 7], [A, null, 3, 0],
    ]);
    h.advance(revealDurationMs(3));
    st = beat() as typeof st;
    expect(st.isFinal).toBe(true);
    expect(st.standings.map((s) => [s.playerId, s.score, s.rank])).toEqual([[B, 24, 1], [C, 22, 2], [A, 15, 3]]);

    h.advance(STANDINGS_MS);
    const fin = beat() as Extract<ReturnType<typeof beat>, { kind: 'finale' }>;
    expect(fin.kind).toBe('finale');
    expect(fin.standings.map((s) => s.playerId)).toEqual([B, C, A]);
    expect(fin.awards.map((a) => [a.id, a.playerId])).toEqual([['champion', B]]);
    expect(h.timers).toEqual([]); // finale has no timer
    expect(h.state('a').players.map((p) => p.score)).toEqual([15, 24, 22]);
  });

  it('awards on-a-roll and most-wins', () => {
    setupThree();
    const [, , C] = h.state('a').players.map((p) => p.id) as [string, string, string];
    h.send('a', { type: 'start', playlist: CLASSIC });
    h.advance(INTRO_MS + COUNTDOWN_MS);
    playRound({ a: 10, b: 20, c: 90 });
    h.advance(revealDurationMs(3) + STANDINGS_MS + introMs('timing') + COUNTDOWN_MS);
    playRound({ a: 300, b: 200, c: 5 }); // c wins again (lower)
    h.advance(revealDurationMs(3));
    const st = beat() as Extract<ReturnType<typeof beat>, { kind: 'standings' }>;
    expect(st.awards.map((a) => [a.id, a.playerId])).toEqual([['on-a-roll', C]]);
    h.advance(STANDINGS_MS + introMs('memory') + COUNTDOWN_MS);
    playRound({ a: 900, b: 100, c: 200 }); // a wins memory
    h.advance(revealDurationMs(3) + STANDINGS_MS);
    const fin = beat() as Extract<ReturnType<typeof beat>, { kind: 'finale' }>;
    expect(fin.awards.map((a) => [a.id, a.playerId])).toEqual([['champion', C]]);
  });

  it('ends early once every connected participant has submitted; first result wins; clamps', () => {
    setupThree();
    toLive();
    const pid = h.state('a').players[0]!.id;
    h.send('a', { type: 'result', round: 0, score: 50 });
    h.send('a', { type: 'result', round: 0, score: 99 });
    expect(h.state('a').submitted).toEqual([pid]);
    h.send('b', { type: 'result', round: 0, score: 1e9 });
    expect(beat().kind).toBe('live');
    h.send('c', { type: 'result', round: 0, score: -1e9 });
    const reveal = beat() as Extract<ReturnType<typeof beat>, { kind: 'reveal' }>;
    expect(reveal.kind).toBe('reveal');
    expect(reveal.results.map((r) => r.score)).toEqual([1e6, 50, -1e6]);
    // late result after the round ended is ignored
    h.send('a', { type: 'result', round: 0, score: 1 });
    expect(beat().kind).toBe('reveal');
  });

  it('with a hold, waits it out after the last result, and the clock still ends the round if sooner', () => {
    h = new Harness({ roundEndHoldMs: 2600 });
    setupThree();
    toLive();
    for (const id of ['a', 'b', 'c']) h.send(id, { type: 'result', round: 0, score: 50 });
    h.advance(2599);
    expect(beat().kind).toBe('live');
    h.advance(1);
    expect(beat().kind).toBe('reveal');
    h.advance(revealDurationMs(3) + STANDINGS_MS + introMs('timing') + COUNTDOWN_MS);
    h.advance(MINIGAMES[(beat() as { game: string }).game]!.durationMs + RESULT_GRACE_MS - 1000);
    for (const id of ['a', 'b', 'c']) h.send(id, { type: 'result', round: 1, score: 50 });
    h.advance(1000);
    expect(beat().kind).toBe('reveal');
  });

  it('ends at endsAt when someone has not submitted', () => {
    setupThree();
    toLive();
    h.send('a', { type: 'result', round: 0, score: 50 });
    h.send('b', { type: 'result', round: 0, score: 40 });
    h.advance(10000 + RESULT_GRACE_MS - 1);
    expect(beat().kind).toBe('live');
    h.advance(1);
    expect(beat().kind).toBe('reveal');
  });

  it('a participant who disconnects mid-round does not block the early end', () => {
    setupThree();
    toLive();
    h.send('a', { type: 'result', round: 0, score: 50 });
    h.send('b', { type: 'result', round: 0, score: 40 });
    h.director.onDisconnect('c');
    const reveal = beat() as Extract<ReturnType<typeof beat>, { kind: 'reveal' }>;
    expect(reveal.kind).toBe('reveal');
    expect(reveal.results.find((r) => r.score === null)).toMatchObject({ points: 0 });
  });

  it('a late joiner sits out the current round and plays the next', () => {
    setupThree();
    toLive();
    h.join('d', 'Dan');
    const did = h.state('d').players[3]!.id;
    expect(h.state('d').roundPlayers).not.toContain(did);
    playRound({ a: 1, b: 2, c: 3, d: 4 });
    const reveal = beat() as Extract<ReturnType<typeof beat>, { kind: 'reveal' }>;
    expect(reveal.results.map((r) => r.playerId)).not.toContain(did);
    h.advance(revealDurationMs(3));
    const st = beat() as Extract<ReturnType<typeof beat>, { kind: 'standings' }>;
    expect(st.standings).toHaveLength(4);
    expect(st.standings.find((s) => s.playerId === did)).toMatchObject({ score: 0, rank: 4 });
    h.advance(STANDINGS_MS + introMs('timing') + COUNTDOWN_MS);
    expect(h.state('a').roundPlayers).toContain(did);
  });

  it('a disconnected player is not in the next round but keeps score', () => {
    setupThree();
    toLive();
    playRound({ a: 1, b: 2, c: 3 });
    h.director.onDisconnect('c');
    h.advance(revealDurationMs(3) + STANDINGS_MS + introMs('timing') + COUNTDOWN_MS);
    const s = h.state('a');
    expect(s.roundPlayers).toHaveLength(2);
    expect(s.players[2]).toMatchObject({ connected: false, score: 10 });
  });

  it('again returns to the lobby, resets scores and drops disconnected players', () => {
    setupThree();
    h.send('a', { type: 'start', playlist: CLASSIC });
    for (let r = 0; r < 3; r++) {
      h.advance(introMs(CLASSIC[r]!) + COUNTDOWN_MS);
      playRound({ a: 1, b: 2, c: 3 });
      h.advance(revealDurationMs(3) + STANDINGS_MS);
    }
    expect(beat().kind).toBe('finale');
    h.director.onDisconnect('c');
    h.send('b', { type: 'again' }); // not host
    expect(beat().kind).toBe('finale');
    h.send('a', { type: 'again' });
    const s = h.state('a');
    expect(s.beat.kind).toBe('lobby');
    expect(s.players.map((p) => [p.name, p.score])).toEqual([['Ann', 0], ['Ben', 0]]);
    h.send('a', { type: 'start', playlist: CLASSIC });
    expect(beat().kind).toBe('intro');
  });

  it('again is ignored outside the finale', () => {
    setupThree();
    h.send('a', { type: 'again' });
    expect(beat().kind).toBe('lobby');
  });
});

describe('host controls', () => {
  const GAMES = ['masher', 'timing', 'memory'];
  function start(): void {
    h.stage();
    h.join('a', 'Ann');
    h.join('b', 'Bob');
    h.send('a', { type: 'start', playlist: GAMES });
  }
  const toLive = () => h.advance(INTRO_MS + COUNTDOWN_MS);
  function finish(round: number): void {
    h.send('a', { type: 'result', round, score: 5 });
    h.send('b', { type: 'result', round, score: 3 });
    expect(beat().kind).toBe('reveal');
  }

  it('skips a game from its intro, countdown or play, for no points', () => {
    start();
    h.send('b', { type: 'skip', round: 0 }); // not the host
    h.send('a', { type: 'skip', round: 1 }); // not this round
    expect(beat()).toMatchObject({ kind: 'intro', round: 0 });
    h.send('a', { type: 'skip', round: 0 });
    expect(beat()).toMatchObject({ kind: 'intro', round: 1, totalRounds: 3 });
    toLive();
    h.send('b', { type: 'result', round: 1, score: 3 });
    h.send('a', { type: 'skip', round: 1 });
    h.send('a', { type: 'skip', round: 1 }); // a second tap does not skip the next one
    expect(beat()).toMatchObject({ kind: 'intro', round: 2 });
    expect(h.state('stage')).toMatchObject({ roundPlayers: [], submitted: [] });
    toLive();
    expect(beat()).toMatchObject({ kind: 'live', round: 2 }); // the dropped round's clock does not fire
    finish(2);
    h.advance(revealDurationMs(2));
    const s = beat() as Extract<Beat, { kind: 'standings' }>;
    expect(s.standings.map((x) => [x.score, x.previousRank])).toEqual([[PLACEMENT_POINTS[0], null], [PLACEMENT_POINTS[1], null]]);
  });

  it('goes to the finale when the last game is skipped, or to the lobby if nothing was scored', () => {
    start();
    toLive();
    finish(0);
    h.send('a', { type: 'skip', round: 0 }); // too late: its results stand
    expect(beat().kind).toBe('reveal');
    h.advance(revealDurationMs(2) + STANDINGS_MS);
    h.send('a', { type: 'skip', round: 1 });
    h.send('a', { type: 'skip', round: 2 });
    expect(beat()).toMatchObject({ kind: 'finale', standings: [{ score: PLACEMENT_POINTS[0] }, { score: PLACEMENT_POINTS[1] }] });
    h.send('a', { type: 'again' });
    h.send('a', { type: 'start', playlist: ['masher'] });
    h.send('a', { type: 'skip', round: 0 });
    expect(beat().kind).toBe('lobby');
  });

  it('ends the party: results on show count, a game in play does not', () => {
    start();
    toLive();
    finish(0);
    h.send('b', { type: 'end' });
    expect(beat().kind).toBe('reveal');
    h.send('a', { type: 'end' });
    expect(beat()).toMatchObject({ kind: 'finale', standings: [{ score: PLACEMENT_POINTS[0] }, { score: PLACEMENT_POINTS[1] }] });
    expect(h.state('stage').playlist).toEqual(['masher']);
    h.advance(600_000);
    expect(beat().kind).toBe('finale');
    h.send('a', { type: 'again' });
    h.send('a', { type: 'start', playlist: GAMES });
    toLive();
    h.send('b', { type: 'result', round: 0, score: 3 });
    h.send('a', { type: 'end' });
    expect(beat().kind).toBe('lobby');
    h.send('a', { type: 'end' }); // nothing to end
    expect(beat().kind).toBe('lobby');
  });
});

describe('choosing the playlist', () => {
  const playlist = () => h.state('stage').playlist;

  function freshRoom(players = 3, random = 0.5): void {
    h.director.dispose();
    h = new Harness();
    h.randomValue = random;
    h.stage();
    for (let i = 0; i < players; i++) h.join(`p${i}`, `Player ${i}`);
    h.send('p0', { type: 'setup', setup: setupOf([DEFAULT_PACK]) });
  }

  // Starts the party as the host and plays every round to the finale.
  function playParty(playlistToPlay?: string[]): string[] {
    h.send('p0', { type: 'start', ...(playlistToPlay ? { playlist: playlistToPlay } : {}) });
    const games = playlist();
    h.advance(introMs(games[0]!) + COUNTDOWN_MS);
    for (let round = 0; round < games.length; round++) {
      if (round > 0) h.advance(STANDINGS_MS + introMs(games[round]!) + COUNTDOWN_MS);
      for (const id of ['p0', 'p1', 'p2']) h.send(id, { type: 'result', round, score: 1 });
      h.advance(revealDurationMs(3));
    }
    h.advance(STANDINGS_MS);
    expect(beat().kind).toBe('finale');
    return games;
  }

  it('is empty in the lobby', () => {
    freshRoom();
    expect(playlist()).toEqual([]);
  });

  it('picks PARTY_LENGTH distinct known games and starts with the first', () => {
    for (const r of [0, 0.3, 0.77, 0.999999]) {
      freshRoom(3, r);
      h.send('p0', { type: 'start' });
      const list = playlist();
      expect(list).toHaveLength(PARTY_LENGTH);
      expect(new Set(list).size).toBe(PARTY_LENGTH);
      expect(list.every((id) => GAME_IDS.includes(id))).toBe(true);
      expect(beat()).toMatchObject({ kind: 'intro', totalRounds: PARTY_LENGTH, game: list[0] });
    }
  });

  it('still picks a full party for one player', () => {
    freshRoom(1);
    h.send('p0', { type: 'start' });
    expect(new Set(playlist()).size).toBe(PARTY_LENGTH);
  });

  it('never gives a one-player room a game that needs two (the real pool), and can for two', () => {
    const needTwo = GAME_IDS.filter((id) => MINIGAMES[id]!.minPlayers >= 2);
    expect(needTwo).toEqual(expect.arrayContaining(['fuse', 'crossfire', 'power']));
    const seen = (players: number) => {
      const out = new Set<string>();
      for (let r = 0; r < 1; r += 0.01) {
        freshRoom(players, r);
        h.send('p0', { type: 'start' });
        for (const id of playlist()) out.add(id);
      }
      return out;
    };
    for (const id of needTwo) expect(seen(1)).not.toContain(id);
    // A parked game is not picked at random however many players there are.
    for (const id of needTwo.filter((id) => !MINIGAMES[id]!.parked && packOf(id) === DEFAULT_PACK)) expect(seen(2)).toContain(id);
  });

  it('only picks games the connected players are enough for', () => {
    MINIGAMES.duo = { ...MINIGAMES.masher!, id: 'duo', minPlayers: 2, parked: false, pack: DEFAULT_PACK };
    MINIGAMES.crowd = { ...MINIGAMES.masher!, id: 'crowd', minPlayers: 4, parked: false, pack: DEFAULT_PACK };
    try {
      const picked = (players: number) => {
        const seen = new Set<string>();
        for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.999999]) {
          freshRoom(players, r);
          h.send('p0', { type: 'start' });
          for (const id of playlist()) seen.add(id);
        }
        return seen;
      };
      expect(picked(1)).not.toContain('duo');
      expect(picked(1)).not.toContain('crowd');
      expect(picked(3)).toContain('duo');
      expect(picked(3)).not.toContain('crowd');
      expect(picked(4)).toContain('crowd'); // the last game in the pool is picked when random() is near 1
    } finally {
      delete MINIGAMES.duo;
      delete MINIGAMES.crowd;
    }
  });

  it('avoids the previous party when the pool allows', () => {
    for (const r of [0, 0.4, 0.999999]) {
      freshRoom(3, r);
      const first = playParty();
      h.send('p0', { type: 'again' });
      expect(playlist()).toEqual([]);
      h.send('p0', { type: 'start' });
      const second = playlist();
      expect(new Set(second).size).toBe(PARTY_LENGTH);
      // The pool is the default pack's unparked games: when it is smaller than two parties, only the shortfall repeats.
      const pool = GAME_IDS.filter((id) => !MINIGAMES[id]!.parked && packOf(id) === DEFAULT_PACK).length;
      expect(second.filter((id) => first.includes(id))).toHaveLength(Math.max(0, 2 * PARTY_LENGTH - pool));
    }
  });

  it('reuses previous games, without duplicates, only when the pool is too small', () => {
    freshRoom();
    // The previous party used all but 3 of the games (a playlist holds at most 12), so the pool
    // is too small to avoid them; whatever the pool's size, the unused ones must all come back.
    const pool = GAME_IDS.filter((id) => !MINIGAMES[id]!.parked && packOf(id) === DEFAULT_PACK); // parked games are never picked at random
    const used = pool.slice(0, Math.min(12, pool.length - 3));
    const unused = pool.slice(used.length);
    playParty(used);
    h.send('p0', { type: 'again' });
    h.send('p0', { type: 'start' });
    const list = playlist();
    expect(new Set(list).size).toBe(PARTY_LENGTH);
    const fresh = Math.min(PARTY_LENGTH, unused.length);
    expect(list.filter((id) => unused.includes(id))).toHaveLength(fresh);
    expect(list.filter((id) => used.includes(id))).toHaveLength(PARTY_LENGTH - fresh);
  });

  it('draws a random party from one pack: the default pack, or the one the host names', () => {
    MINIGAMES.alpha = { ...MINIGAMES.masher!, id: 'alpha', parked: false, pack: 'other' };
    MINIGAMES.beta = { ...MINIGAMES.masher!, id: 'beta', parked: false, pack: 'other' };
    try {
      for (const r of [0, 0.5, 0.999999]) {
        freshRoom(3, r);
        h.send('p0', { type: 'start' });
        expect(playlist().every((id) => packOf(id) === DEFAULT_PACK)).toBe(true);
        freshRoom(3, r);
        h.send('p0', { type: 'start', pack: 'other' });
        expect(playlist()).toHaveLength(PARTY_LENGTH);
        expect(playlist().every((id) => id === 'alpha' || id === 'beta')).toBe(true);
      }
    } finally {
      delete MINIGAMES.alpha;
      delete MINIGAMES.beta;
    }
  });

  it('gives a pack with long games its own number of rounds', () => {
    freshRoom(3, 0.5);
    h.send('p0', { type: 'start', pack: 'drawing' });
    expect(playlist()).toHaveLength(3);
    expect(new Set(playlist())).toEqual(new Set(['doodle', 'sneak']));
  });

  it('falls back to the default pack when the named one has nothing to play', () => {
    // Too few players for the drawing game; every classic game parked.
    for (const [players, pack] of [[2, 'drawing'], [4, 'classic']] as const) {
      for (const r of [0, 0.5, 0.999999]) {
        freshRoom(players, r);
        h.send('p0', { type: 'start', pack });
        expect(playlist(), pack).toHaveLength(PARTY_LENGTH);
        expect(playlist().every((id) => packOf(id) === DEFAULT_PACK), pack).toBe(true);
      }
    }
  });

  it('deals a game with meta.dealt from one deck: consecutive hands, a new deck after eight', () => {
    freshRoom(3, 0.25);
    const seeds: number[] = [];
    h.send('p0', { type: 'start', playlist: Array(9).fill('doodle') });
    h.advance(introMs('doodle'));
    for (let round = 0; round < 9; round++) {
      seeds.push((beat() as { seed: number }).seed);
      h.randomValue = 0.75;
      h.advance(COUNTDOWN_MS);
      for (const id of ['p0', 'p1', 'p2']) h.send(id, { type: 'result', round, score: 1 });
      h.advance(revealDurationMs(3) + STANDINGS_MS + introMs('doodle'));
    }
    const deck = (r: number) => Math.floor(r * 2 ** 29) * 8;
    expect(seeds).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((n) => deck(0.25) + n).concat(deck(0.75)));
  });

  it('honours an explicit playlist, including repeats', () => {
    freshRoom();
    h.send('p0', { type: 'start', playlist: ['timing', 'masher', 'timing'] });
    expect(playlist()).toEqual(['timing', 'masher', 'timing']);
    expect(beat()).toMatchObject({ kind: 'intro', totalRounds: 3, game: 'timing' });
  });

  it('never picks a parked game at random, but plays one named in a playlist', () => {
    const parked = GAME_IDS.filter((id) => MINIGAMES[id]!.parked);
    expect(parked).toEqual(expect.arrayContaining(['masher', 'stack', 'maze']));
    for (let r = 0; r < 1; r += 0.01) {
      freshRoom(3, r);
      h.send('p0', { type: 'start' });
      for (const id of playlist()) expect(parked).not.toContain(id);
    }
    freshRoom();
    h.send('p0', { type: 'start', playlist: ['skiing', 'masher'] });
    expect(playlist()).toEqual(['skiing', 'masher']);
    expect(beat()).toMatchObject({ kind: 'intro', totalRounds: 2, game: 'skiing' });
    h.advance(INTRO_MS + COUNTDOWN_MS);
    expect(beat()).toMatchObject({ kind: 'live', game: 'skiing' });
  });

  it('rejects an invalid explicit playlist and stays in the lobby', () => {
    freshRoom();
    const bad = [[], ['nope'], ['masher', 'nope'], 'masher', [1], Array(13).fill('masher'), null, ['toString']];
    for (const playlist of bad) h.send('p0', { type: 'start', playlist });
    expect(h.errors('p0')).toEqual(Array(bad.length).fill('bad-message'));
    expect(beat().kind).toBe('lobby');
    h.send('p0', { type: 'start', playlist: Array(12).fill('masher') });
    expect(playlist()).toHaveLength(12);
  });

  describe('the setup', () => {
    const setup = () => h.state('stage').setup;
    const choose = (from: string, games: string[], rounds: number) => h.send(from, { type: 'setup', setup: { games, rounds } });

    it('starts empty: nothing plays until the host has chosen', () => {
      h.stage();
      h.join('a', 'Ann');
      expect(setup()).toEqual({ games: [], rounds: PARTY_LENGTH });
      h.send('a', { type: 'start' });
      expect(beat().kind).toBe('lobby');
      choose('a', ['curling'], 3);
      h.send('a', { type: 'start' });
      expect(beat().kind).toBe('intro');
    });

    it('follows the host only, in the lobby only', () => {
      freshRoom();
      choose('p1', ['curling'], 3);
      expect(setup().rounds).toBe(PARTY_LENGTH);
      choose('p0', ['sprint', 'curling', 'sprint'], 3);
      expect(setup()).toEqual({ games: ['curling', 'sprint'], rounds: 3 }); // once each, in list order
      h.send('p0', { type: 'start' });
      expect(beat().kind).toBe('intro');
      choose('p0', ['rugby'], 8);
      expect(setup().rounds).toBe(3);
    });

    it('draws the party from the chosen games, evenly and never the same twice running', () => {
      for (const r of [0, 0.5, 0.999999]) {
        freshRoom(3, r);
        choose('p0', ['curling', 'rugby', 'masher'], 8); // a parked game, chosen by name
        h.send('p0', { type: 'start' });
        const list = playlist();
        expect(list).toHaveLength(8);
        const counts = ['curling', 'rugby', 'masher'].map((g) => list.filter((x) => x === g).length);
        expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
        expect(list.some((g, i) => g === list[i - 1])).toBe(false);
      }
    });

    it('gives every pack a round, however small, unless the room is too small for it', () => {
      for (const r of [0, 0.3, 0.5, 0.8, 0.999999]) {
        const games = [...packGames('sports'), 'doodle', 'imposter'];
        freshRoom(3, r);
        choose('p0', games, 3);
        h.send('p0', { type: 'start' });
        expect(new Set(playlist().map(packOf))).toEqual(new Set(['sports', 'drawing', 'imposter']));
        freshRoom(2, r);
        choose('p0', games, 3);
        h.send('p0', { type: 'start' });
        expect(new Set(playlist().map(packOf))).toEqual(new Set(['sports']));
      }
    });

    it('plays one game over and over if that is all there is', () => {
      freshRoom();
      choose('p0', ['curling'], 3);
      h.send('p0', { type: 'start' });
      expect(playlist()).toEqual(['curling', 'curling', 'curling']);
    });

    it('does not start with no games, or none these players can play', () => {
      freshRoom(1);
      choose('p0', [], 5);
      h.send('p0', { type: 'start' });
      expect(beat().kind).toBe('lobby');
      choose('p0', ['fuse'], 5);
      h.send('p0', { type: 'start' });
      expect(beat().kind).toBe('lobby');
    });

    it('is kept for the next party and the next host; again then start is an instant rematch', () => {
      freshRoom();
      choose('p0', ['curling', 'rugby'], 3);
      playParty();
      h.director.onDisconnect('p0');
      h.send('p1', { type: 'again' });
      h.send('p1', { type: 'start' });
      expect(beat()).toMatchObject({ kind: 'intro', round: 0, totalRounds: 3 });
      expect(setup()).toEqual({ games: ['curling', 'rugby'], rounds: 3 });
      expect(h.state('stage').players.every((p) => p.score === 0)).toBe(true);
    });

    it('rejects a bad one', () => {
      freshRoom();
      const bad = [null, {}, { games: ['nope'], rounds: 3 }, { games: ['toString'], rounds: 3 }, { games: 'curling', rounds: 3 },
        { games: ['curling'], rounds: 0 }, { games: ['curling'], rounds: 13 }, { games: ['curling'], rounds: 2.5 }];
      for (const s of bad) h.send('p0', { type: 'setup', setup: s });
      expect(h.errors('p0')).toEqual(Array(bad.length).fill('bad-message'));
      expect(setup().rounds).toBe(PARTY_LENGTH);
    });
  });

  it('is deterministic for the same random() sequence', () => {
    const run = (values: number[]) => {
      freshRoom();
      let i = 0;
      h.director['deps'].random = () => values[i++ % values.length]!;
      h.send('p0', { type: 'start' });
      return playlist();
    };
    const seq = [0.1, 0.9, 0.5, 0.33, 0.7];
    expect(run(seq)).toEqual(run(seq));
    expect(run(seq)).not.toEqual(run([0.8, 0.1, 0.3, 0.6, 0.05]));
  });
});

describe('characters', () => {
  const mine = (id: string, who: string) => h.state(id).players.find((p) => p.id === who)!.character;

  it('gives a new player the first free character by default', () => {
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    expect(mine('a', 'p1')).toBe('swimmer');
    expect(mine('a', 'p2')).toBe('hockey');
  });

  it('honours a free preference and falls back when it is taken', () => {
    h.join('a', 'Ann', 'token-a-xxxx', 'hoops');
    h.join('b', 'Ben', 'token-b-xxxx', 'hoops');
    expect(mine('a', 'p1')).toBe('hoops');
    expect(mine('a', 'p2')).toBe('swimmer');
  });

  it('keeps the character when rejoining by token', () => {
    h.join('a', 'Ann', 'token-a-xxxx', 'tennis');
    h.join('b', 'Ben');
    h.connect('a2');
    h.send('a2', { type: 'hello', role: 'player', name: 'Ann', token: 'token-a-xxxx', character: 'archer' });
    expect(mine('a2', 'p1')).toBe('tennis');
  });

  it('changes in the lobby, first come first served', () => {
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    h.send('b', { type: 'character', character: 'skier' });
    expect(mine('a', 'p2')).toBe('skier');
    h.send('a', { type: 'character', character: 'skier' });
    expect(mine('a', 'p1')).toBe('swimmer');
    h.send('a', { type: 'character', character: 'nobody' });
    expect(mine('a', 'p1')).toBe('swimmer');
    expect(h.errors('a')).toEqual([]);
  });

  it('holds a character for a disconnected player', () => {
    h.join('a', 'Ann');
    h.join('b', 'Ben');
    h.join('c', 'Cy');
    h.director.onDisconnect('a');
    h.send('b', { type: 'character', character: 'swimmer' });
    expect(mine('b', 'p2')).toBe('hockey');
  });

  it('ignores a change outside the lobby', () => {
    setupThree();
    toLive();
    h.send('b', { type: 'character', character: 'hoops' });
    expect(mine('b', 'p2')).toBe('hockey');
  });

  it('rejects a non-string character', () => {
    h.join('a', 'Ann');
    h.send('a', { type: 'character', character: 5 });
    expect(h.errors('a')).toEqual(['bad-message']);
    h.connect('x');
    h.send('x', { type: 'hello', role: 'player', name: 'Zed', token: 'abcdefgh', character: 5 });
    expect(h.errors('x')).toEqual(['bad-message']);
  });

  it('gives twelve players twelve different characters', () => {
    for (let i = 0; i < 12; i++) h.join(`c${i}`, `P${i}`);
    const chars = h.state('c0').players.map((p) => p.character);
    expect(new Set(chars).size).toBe(12);
  });
});
