import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLogic as nodeLogic } from '../../scripts/game-logic.mjs';
import { CHARACTER_IDS } from '../../src/shared/characters';
import type { RoomState, RoundResult, ServerMessage } from '../../src/shared/protocol';
import { MINIGAMES } from '../../src/minigames/meta';
import * as kit from '../../src/practice/bots';
import { loadLogic as pageLogic } from '../../src/practice/game-logic';
import { notesText } from '../../src/practice/notes';
import { PracticeRoom } from '../../src/practice/room';

const bots = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `Bot ${i}`, character: CHARACTER_IDS[i]! }));
const settle = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function open(count = 3) {
  const seen: RoomState[] = [];
  const room = new PracticeRoom({ bots: bots(count), kit, onState: (s) => seen.push(s) });
  const socket = room.openSocket();
  const got: ServerMessage[] = [];
  socket.onmessage = (ev) => got.push(JSON.parse(ev.data as string) as ServerMessage);
  socket.onopen = () => socket.send(JSON.stringify({ type: 'hello', role: 'player', name: 'You', token: 'practice-person-token' }));
  return { room, seen, got };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('the practice room', () => {
  // Every game, start to finish, with the person's phone doing nothing.
  it.each(Object.keys(MINIGAMES))('%s: every bot plays a round and scores', async (game) => {
    await kit.loadBot(game);
    const { room, seen, got } = open();
    await settle(10);
    await room.play(game, true);
    expect(room.state.beat).toMatchObject({ kind: 'countdown', game });
    expect(room.state.roundPlayers).toHaveLength(4);
    let results: RoundResult[] | null = null;
    for (let t = 0; t < MINIGAMES[game]!.durationMs + 15_000 && !results; t += 500) {
      await settle(500);
      const beat = seen.at(-1)!.beat;
      if (beat.kind === 'reveal') results = beat.results;
    }
    expect(results!.filter((r) => r.score !== null)).toHaveLength(3);
    expect(got.some((m) => m.type === 'error')).toBe(false);
    room.close();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts again at any moment, and keeps the host\'s job from the person', async () => {
    const { room } = open(1);
    await settle(10);
    await room.play('skiing', false);
    expect(room.state.beat.kind).toBe('intro');
    room.hurry();
    expect(room.state.beat.kind).toBe('countdown');
    await settle(8000);
    expect(room.state.beat.kind).toBe('live');
    room.hurry(); // a round in play is never cut short by it
    expect(room.state.beat.kind).toBe('live');
    await Promise.all([room.play('rugby', true), room.play('goodboy', true)]); // the last one asked for wins
    expect(room.state.beat).toMatchObject({ kind: 'countdown', game: 'goodboy' });
    expect(room.state.players.at(-1)).toMatchObject({ name: 'You', isHost: false });
    room.stop();
    expect(room.state.beat.kind).toBe('lobby');
    room.close();
  });
});

it('gives the bots the same rules in the page as in Node', async () => {
  vi.useRealTimers();
  expect(Object.keys(await pageLogic()).sort()).toEqual(Object.keys(await nodeLogic()).sort());
});

it('writes the notes out by title, in the menu\'s order', () => {
  expect(notesText({ skiing: 'Too fast ', curling: 'Good' })).toBe('Curling: Good\n\nSlalom: Too fast');
});
