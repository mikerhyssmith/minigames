// The game channel's relay: size and rate limits, timestamps, batching of
// volatile messages and the round's log. No I/O of its own (clock and timers are injected), so the
// Director and the split-screen dev page run the very same rules.

import { GAME_FLUSH_MS, GAME_LOG_MAX, GAME_MAX_BYTES, GAME_RATE_PER_S } from './constants';
import type { GameItem } from './protocol';

export interface RelayEntry extends GameItem {
  volatile: boolean;
}

export interface RelayDeps {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(handle: unknown): void;
  // One batch, in arrival order. Hand each recipient itemsFor(entries, theirPlayerId).
  flush(entries: RelayEntry[]): void;
}

// What one recipient gets from a batch: everything, except that volatile
// messages do not go back to their sender. playerId null = a stage.
export function itemsFor(entries: readonly RelayEntry[], playerId: string | null): GameItem[] {
  const items: GameItem[] = [];
  for (const e of entries) if (!(e.volatile && e.from === playerId)) items.push({ from: e.from, at: e.at, data: e.data });
  return items;
}

const encoder = new TextEncoder();

export class GameRelay {
  private pending: RelayEntry[] = [];
  private log: GameItem[] = [];
  private timer: unknown = null;
  private lastAt = -Infinity;
  private buckets = new Map<string, { tokens: number; at: number }>();

  constructor(private deps: RelayDeps) {}

  // The normal messages of this round that have been flushed, for replay.
  get kept(): readonly GameItem[] {
    return this.log;
  }

  // Start of a round: nothing carries over.
  reset(): void {
    this.cancelTimer();
    this.pending = [];
    this.log = [];
    this.buckets.clear();
  }

  // Returns whether the message was accepted. Oversize and over-rate ones are dropped silently.
  submit(from: string, data: unknown, volatile: boolean): boolean {
    const json = JSON.stringify(data);
    if (json === undefined || encoder.encode(json).length > GAME_MAX_BYTES) return false;
    const now = this.deps.now();
    if (!this.takeToken(from, now)) return false;
    this.lastAt = Math.max(this.lastAt, now);
    this.pending.push({ from, at: this.lastAt, data, volatile });
    if (!volatile) {
      // A normal message is an action (a throw, a strike, a count) whose sender waits for the
      // echo: it goes out at once, with any volatile ones waiting, in order (docs/netcode.md).
      this.flush();
      return true;
    }
    this.timer ??= this.deps.setTimer(() => {
      this.timer = null;
      this.flush();
    }, GAME_FLUSH_MS);
    return true;
  }

  // A message from the server itself about a player (the presence tags): kept like a normal one, no rate limit.
  post(from: string, data: unknown): void {
    this.lastAt = Math.max(this.lastAt, this.deps.now());
    this.pending.push({ from, at: this.lastAt, data, volatile: false });
    this.flush();
  }

  // Sends what is waiting (nothing, if nothing is) and keeps the normal messages.
  flush(): void {
    this.cancelTimer();
    if (this.pending.length === 0) return;
    const entries = this.pending;
    this.pending = [];
    for (const e of entries) {
      if (!e.volatile && this.log.length < GAME_LOG_MAX) this.log.push({ from: e.from, at: e.at, data: e.data });
    }
    this.deps.flush(entries);
  }

  private takeToken(from: string, now: number): boolean {
    const b = this.buckets.get(from) ?? { tokens: GAME_RATE_PER_S, at: now };
    b.tokens = Math.min(GAME_RATE_PER_S, b.tokens + (Math.max(0, now - b.at) * GAME_RATE_PER_S) / 1000);
    b.at = now;
    this.buckets.set(from, b);
    if (b.tokens < 1) return false;
    b.tokens -= 1;
    return true;
  }

  private cancelTimer(): void {
    if (this.timer) this.deps.clearTimer(this.timer);
    this.timer = null;
  }
}
