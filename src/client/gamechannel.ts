// The client end of the game channel for one round: sends through the room
// connection, and turns the server's batches (absolute server times) into
// messages with `at` in ms since go. Messages that arrive before anyone is
// listening are held, in order, for the first handler. No DOM, so it is unit
// tested in Node. The phone shell and the stage both use it.

import type { ClientMessage, GameItem } from '../shared/protocol';
import type { GameMessage } from '../minigames/types';

export type GameHandler = (m: GameMessage) => void;

export class GameChannel {
  private handlers: GameHandler[] = [];
  private held: GameMessage[] = [];
  private closed = false;

  constructor(
    readonly round: number,
    private goAt: number,
    private transmit: (msg: ClientMessage) => void,
  ) {}

  send(data: unknown, opts?: { volatile?: boolean }): void {
    if (this.closed) return;
    this.transmit({ type: 'game', round: this.round, data, ...(opts?.volatile ? { volatile: true } : {}) });
  }

  // A batch from the server (also the replay after a reload).
  receive(items: readonly GameItem[]): void {
    if (this.closed) return;
    for (const it of items) {
      const m: GameMessage = { from: it.from, at: it.at - this.goAt, data: it.data };
      if (this.handlers.length === 0) this.held.push(m);
      else this.deliver(m);
    }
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
