import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { connectRoom } from '../../src/client/connection';

// A WebSocket stand-in the test drives by hand.
class FakeSocket {
  static all: FakeSocket[] = [];
  readyState = 0;
  sent: Record<string, unknown>[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    this.closed = true;
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.();
  }
  receive(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const hello = { type: 'hello', role: 'player', name: 'Ann', token: 'token-ann-123' } as const;

describe('connectRoom', () => {
  it('gives up a socket that stops answering and opens a new one at once', () => {
    const statuses: string[] = [];
    const c = connectRoom({ url: 'ws://x', hello, onMessage: () => {}, onStatus: (s) => statuses.push(s) });
    const first = FakeSocket.all[0]!;
    first.open();
    expect(first.sent[0]).toEqual(hello);
    // answer the opening burst of pings
    vi.advanceTimersByTime(1000);
    for (const m of first.sent.filter((m) => m.type === 'sync')) first.receive({ type: 'sync', t0: m.t0, t1: m.t0 });
    // the path dies silently: the next periodic ping (at 5 s) gets nothing back within 3 s
    vi.advanceTimersByTime(4000 + 2999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(first.closed).toBe(true);
    expect(statuses).toContain('reconnecting');
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1]!.open();
    expect(FakeSocket.all[1]!.sent[0]).toEqual(hello);
    expect(c.status).toBe('open');
    c.close();
  });

  it('keeps a socket that answers, however slowly within the limit', () => {
    const c = connectRoom({ url: 'ws://x', hello, onMessage: () => {} });
    const s = FakeSocket.all[0]!;
    s.open();
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(2500);
      s.receive({ type: 'state', state: {} });
    }
    expect(FakeSocket.all).toHaveLength(1);
    expect(s.closed).toBe(false);
    c.close();
  });

  it('gives up a socket that never opens, and backs off after a retry that fails too', () => {
    const c = connectRoom({ url: 'ws://x', hello, onMessage: () => {} });
    vi.advanceTimersByTime(8000);
    expect(FakeSocket.all[0]!.closed).toBe(true);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);
    FakeSocket.all[1]!.onclose?.(); // refused at once
    vi.advanceTimersByTime(498);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(2);
    expect(FakeSocket.all).toHaveLength(3);
    c.close();
  });

  it('stops for good when the room has closed itself', () => {
    const got: unknown[] = [];
    const c = connectRoom({ url: 'ws://x', hello, onMessage: (m) => got.push(m) });
    const s = FakeSocket.all[0]!;
    s.open();
    s.receive({ type: 'error', code: 'room-closed', message: 'closed' });
    s.onclose?.();
    vi.advanceTimersByTime(60_000);
    expect(got).toHaveLength(1);
    expect(c.status).toBe('closed');
    expect(FakeSocket.all).toHaveLength(1);
  });
});
