import { describe, expect, it, vi } from 'vitest';
import { GameChannel, viewMessages } from '../../src/client/gamechannel';
import type { ClientMessage } from '../../src/shared/protocol';
import type { GameMessage } from '../../src/minigames/types';

const GO = 1_000_000;
const make = () => {
  const sent: ClientMessage[] = [];
  return { sent, ch: new GameChannel(3, GO, (m) => sent.push(m)) };
};

describe('GameChannel', () => {
  it('sends normal and volatile messages for its round', () => {
    const { ch, sent } = make();
    ch.send(['out']);
    ch.send(['g', 1, 2], { volatile: true });
    ch.send(['x'], { volatile: false });
    expect(sent).toEqual([
      { type: 'game', round: 3, data: ['out'] },
      { type: 'game', round: 3, data: ['g', 1, 2], volatile: true },
      { type: 'game', round: 3, data: ['x'] },
    ]);
  });

  it('converts at to ms since go', () => {
    const { ch } = make();
    const got: GameMessage[] = [];
    ch.onMessage((m) => got.push(m));
    ch.receive([{ from: 'p1', at: GO + 1234, data: ['a'] }, { from: 'p2', at: GO - 10, data: ['b'] }]);
    expect(got).toEqual([{ from: 'p1', at: 1234, data: ['a'] }, { from: 'p2', at: -10, data: ['b'] }]);
  });

  it('holds messages until a handler is registered, then delivers them in order, once', () => {
    const { ch } = make();
    ch.receive([{ from: 'p1', at: GO + 1, data: 1 }, { from: 'p1', at: GO + 2, data: 2 }]);
    ch.receive([{ from: 'p2', at: GO + 3, data: 3 }]);
    const got: unknown[] = [];
    ch.onMessage((m) => got.push(m.data));
    expect(got).toEqual([1, 2, 3]);
    ch.receive([{ from: 'p2', at: GO + 4, data: 4 }]);
    expect(got).toEqual([1, 2, 3, 4]);
    const second: unknown[] = [];
    ch.onMessage((m) => second.push(m.data)); // later handlers only hear what follows
    ch.receive([{ from: 'p2', at: GO + 5, data: 5 }]);
    expect(second).toEqual([5]);
    expect(got).toEqual([1, 2, 3, 4, 5]);
  });

  it('lets a handler be removed, and keeps going if one throws', () => {
    const { ch } = make();
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const a: unknown[] = [];
    const off = ch.onMessage((m) => a.push(m.data));
    const b: unknown[] = [];
    ch.onMessage(() => {
      throw new Error('broken game');
    });
    ch.onMessage((m) => b.push(m.data));
    ch.receive([{ from: 'p1', at: GO, data: 1 }]);
    off();
    ch.receive([{ from: 'p1', at: GO, data: 2 }]);
    expect(a).toEqual([1]);
    expect(b).toEqual([1, 2]);
    quiet.mockRestore();
  });

  it('skips what it already has when a replay arrives, and delivers what it missed', () => {
    const { ch } = make();
    const got: unknown[] = [];
    ch.onMessage((m) => got.push(m.data));
    ch.receive([{ from: 'p1', at: GO + 1, data: ['a'] }, { from: 'p2', at: GO + 2, data: ['g', 1, 1] }]);
    ch.receive([{ from: 'p1', at: GO + 3, data: ['b'] }]);
    // the socket dropped; ['c'] was sent meanwhile; the replay holds every normal message so far
    ch.receive([{ from: 'p1', at: GO + 1, data: ['a'] }, { from: 'p1', at: GO + 3, data: ['b'] }, { from: 'p3', at: GO + 4, data: ['c'] }], true);
    expect(got).toEqual([['a'], ['g', 1, 1], ['b'], ['c']]);
    // a second replay later brings nothing new
    ch.receive([{ from: 'p1', at: GO + 1, data: ['a'] }, { from: 'p1', at: GO + 3, data: ['b'] }, { from: 'p3', at: GO + 4, data: ['c'] }], true);
    expect(got).toHaveLength(4);
  });

  it('treats identical messages as separate ones, and a replay on a fresh channel as all new', () => {
    const { ch } = make();
    const got: unknown[] = [];
    ch.onMessage((m) => got.push(m.data));
    const twice = [{ from: 'p1', at: GO + 5, data: ['tap'] }, { from: 'p1', at: GO + 5, data: ['tap'] }];
    ch.receive(twice, true);
    expect(got).toHaveLength(2);
    ch.receive([...twice, { from: 'p1', at: GO + 5, data: ['tap'] }], true); // a third arrived meanwhile
    expect(got).toHaveLength(3);
  });

  it('does nothing after close', () => {
    const { ch, sent } = make();
    const got: unknown[] = [];
    ch.onMessage((m) => got.push(m));
    ch.close();
    ch.send(['x']);
    ch.receive([{ from: 'p1', at: GO, data: 1 }]);
    expect(sent).toEqual([]);
    expect(got).toEqual([]);
  });
});

describe('viewMessages (a stage view with several handlers)', () => {
  it('gives the replay to every handler the view registered while mounting, not only the first', () => {
    const { ch } = make();
    ch.receive([{ from: 'p1', at: GO + 1, data: ['o', 5] }, { from: 'p2', at: GO + 2, data: ['s', 1, 2] }]); // the replay, before the view exists
    const view = viewMessages(ch);
    const first: unknown[] = [];
    const second: unknown[] = [];
    view.onMessage((m) => first.push(m.data));
    view.onMessage((m) => second.push(m.data));
    view.attach();
    expect(first).toEqual([['o', 5], ['s', 1, 2]]);
    expect(second).toEqual([['o', 5], ['s', 1, 2]]);
    ch.receive([{ from: 'p1', at: GO + 3, data: ['g', 3, 4] }]);
    expect(first).toHaveLength(3);
    expect(second).toHaveLength(3);
  });

  it('stops delivering to a handler that was removed, and when detached', () => {
    const { ch } = make();
    const view = viewMessages(ch);
    const a: unknown[] = [];
    const b: unknown[] = [];
    const offA = view.onMessage((m) => a.push(m.data));
    view.onMessage((m) => b.push(m.data));
    const detach = view.attach();
    ch.receive([{ from: 'p1', at: GO + 1, data: 1 }]);
    offA();
    ch.receive([{ from: 'p1', at: GO + 2, data: 2 }]);
    detach();
    ch.receive([{ from: 'p1', at: GO + 3, data: 3 }]);
    expect(a).toEqual([1]);
    expect(b).toEqual([1, 2]);
  });
});
