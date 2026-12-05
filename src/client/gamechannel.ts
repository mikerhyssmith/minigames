// The client end of the game channel for one round: sends through the room
// connection, and turns the server's batches (absolute server times) into
// messages with `at` in ms since go. Messages that arrive before anyone is
// listening are held, in order, for the first handler. No DOM, so it is unit
// tested in Node. The phone shell and the stage both use it.

import type { ClientMessage, GameItem } from '../shared/protocol';
import type { GameMessage } from '../minigames/types';

const SEEN_MAX = 6000; // a little over a round's kept messages

export type GameHandler = (m: GameMessage) => void;

export class GameChannel {
  private handlers: GameHandler[] = [];
  private held: GameMessage[] = [];
  private closed = false;
  // What this channel has been given, by content, so that a replay after a dropped and
  // restored socket (the game is still mounted) does not deliver anything twice. Counted,
  // not a set: a player can send identical messages in the same millisecond.
  private seen = new Map<string, number>();

  readonly round: number;
  private goAt: number;
  private transmit: (msg: ClientMessage) => void;

  // Plain fields rather than parameter properties, so Node can run this file by stripping types (scripts/netbench.mjs).
  constructor(round: number, goAt: number, transmit: (msg: ClientMessage) => void) {
    this.round = round;
    this.goAt = goAt;
    this.transmit = transmit;
  }

  send(data: unknown, opts?: { volatile?: boolean }): void {
    if (this.closed) return;
    this.transmit({ type: 'game', round: this.round, data, ...(opts?.volatile ? { volatile: true } : {}) });
  }

  // A batch from the server. A replay (the round's normal messages so far, sent when the
  // socket comes back or after a reload) skips what has been received already.
  receive(items: readonly GameItem[], replay = false): void {
    if (this.closed) return;
    const matched = new Map<string, number>(); // replay: how many of each key were already known
    const fresh: string[] = [];
    for (const it of items) {
      const key = `${it.from}|${it.at}|${JSON.stringify(it.data)}`;
      if (replay) {
        const used = matched.get(key) ?? 0;
        if (used < (this.seen.get(key) ?? 0)) {
          matched.set(key, used + 1);
          continue;
        }
      }
      fresh.push(key);
      const m: GameMessage = { from: it.from, at: it.at - this.goAt, data: it.data };
      if (this.handlers.length === 0) this.held.push(m);
      else this.deliver(m);
    }
    // Remembered after the loop, so that identical messages inside one replay are not mistaken for repeats.
    for (const key of fresh) this.seen.set(key, (this.seen.get(key) ?? 0) + 1);
    while (this.seen.size > SEEN_MAX) this.seen.delete(this.seen.keys().next().value!);
  }

  onMessage(handler: GameHandler): () => void {
    this.handlers.push(handler);
    if (this.held.length > 0) {
      const held = this.held;
      this.held = [];
      for (const m of held) this.run(handler, m);
    }
    return () => {
      this.handlers = this.handlers.filter((h) => h !== handler);
    };
  }

  close(): void {
    this.closed = true;
    this.handlers = [];
    this.held = [];
    this.seen.clear();
  }

  private deliver(m: GameMessage): void {
    for (const h of [...this.handlers]) this.run(h, m);
  }

  // A broken game must not stop the others from hearing, or break the shell.
  private run(h: GameHandler, m: GameMessage): void {
    try {
      h(m);
    } catch (err) {
      console.error(err);
    }
  }
}

// What a stage view gets as its `onMessage`. The channel hands the messages that arrived before
// the first listener (the replay after a reload of the stage) to that listener only, so a view
// that registers more than one handler (Crossfire: its own and the arena helper's) would leave
// every later one without the replay. Handlers are therefore collected while the view mounts,
// and `attach()`, called once mount() has returned, makes the one subscription that feeds them all.
export function viewMessages(channel: Pick<GameChannel, 'onMessage'>): {
  onMessage(handler: GameHandler): () => void;
  attach(): () => void;
} {
  const handlers: GameHandler[] = [];
  return {
    onMessage(handler) {
      handlers.push(handler);
      return () => {
        const i = handlers.indexOf(handler);
        if (i >= 0) handlers.splice(i, 1);
      };
    },
    attach() {
      return channel.onMessage((m) => {
        for (const h of [...handlers]) {
          try {
            h(m);
          } catch (err) {
            console.error(err);
          }
        }
      });
    },
  };
}
