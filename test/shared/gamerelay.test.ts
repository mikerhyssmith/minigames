import { describe, expect, it } from 'vitest';
import { GameRelay, itemsFor, type RelayEntry } from '../../src/shared/gamerelay';
import { GAME_FLUSH_MS, GAME_LOG_MAX } from '../../src/shared/constants';

function setup() {
  const s = {
    time: 0,
    timers: [] as { at: number; fn: () => void }[],
    batches: [] as RelayEntry[][],
    relay: null as unknown as GameRelay,
    advance(ms: number) {
      const target = s.time + ms;
      for (;;) {
        const due = s.timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        s.timers = s.timers.filter((t) => t !== due);
        s.time = due.at;
        due.fn();
      }
      s.time = target;
    },
  };
  s.relay = new GameRelay({
    now: () => s.time,
    setTimer(fn, ms) {
      const t = { at: s.time + ms, fn };
      s.timers.push(t);
      return t;
    },
    clearTimer(h) {
      s.timers = s.timers.filter((t) => t !== h);
    },
    flush: (e) => s.batches.push(e),
  });
  return s;
}

describe('GameRelay', () => {
  it('keeps at most GAME_LOG_MAX normal messages but still relays the rest', () => {
    const s = setup();
    let relayed = 0;
    // 40 players at 15 per second each, so the cap is reached well inside one "round"
    for (let step = 0; step < 8; step++) {
      for (let p = 0; p < 40; p++) for (let i = 0; i < 15; i++) s.relay.submit(`p${p}`, ['n', step, i], false);
      s.advance(1000);
    }
    for (const b of s.batches) relayed += b.length;
    expect(relayed).toBe(4800);
    expect(s.relay.kept).toHaveLength(GAME_LOG_MAX);
    expect(s.relay.kept[0]!.data).toEqual(['n', 0, 0]); // the first ones are the ones kept
  });

  it('reset clears the log, the pending batch and the buckets', () => {
    const s = setup();
    for (let i = 0; i < 15; i++) s.relay.submit('a', i, true); // volatile: they wait for the flush
    expect(s.relay.submit('a', 'x', false)).toBe(false);
    s.relay.reset();
    s.advance(GAME_FLUSH_MS * 2);
    expect(s.batches).toEqual([]);
    expect(s.relay.submit('a', 'x', false)).toBe(true);
  });

  it('itemsFor leaves out a sender\'s own volatile messages only', () => {
    const e: RelayEntry[] = [
      { from: 'a', at: 1, data: 1, volatile: true },
      { from: 'a', at: 2, data: 2, volatile: false },
      { from: 'b', at: 3, data: 3, volatile: true },
    ];
    expect(itemsFor(e, 'a').map((i) => i.data)).toEqual([2, 3]);
    expect(itemsFor(e, 'b').map((i) => i.data)).toEqual([1, 2]);
    expect(itemsFor(e, null).map((i) => i.data)).toEqual([1, 2, 3]);
    expect(itemsFor(e, 'a')[0]).not.toHaveProperty('volatile');
  });

  it('sends a normal message at once and holds a volatile one for GAME_FLUSH_MS', () => {
    const s = setup();
    s.relay.submit('a', ['g', 1], true);
    expect(s.batches).toEqual([]);
    s.relay.submit('b', ['t'], false);
    expect(s.batches.map((b) => b.map((e) => e.data))).toEqual([[['g', 1], ['t']]]);
    expect(s.relay.kept.map((k) => k.data)).toEqual([['t']]);
    s.relay.submit('a', ['g', 2], true);
    s.advance(GAME_FLUSH_MS - 1);
    expect(s.batches).toHaveLength(1);
    s.advance(1);
    expect(s.batches).toHaveLength(2);
  });

  it('rejects data that cannot be serialised to JSON', () => {
    const s = setup();
    expect(s.relay.submit('a', undefined, false)).toBe(false);
  });
});
