import { Director, type Snapshot } from '../../src/server/director';
import type { ClientMessage, RoomState, ServerMessage } from '../../src/shared/protocol';

interface Timer {
  id: number;
  at: number;
  fn: () => void;
}

export class Harness {
  time = 1_000_000;
  timers: Timer[] = [];
  nextTimerId = 1;
  inbox = new Map<string, ServerMessage[]>();
  closed: string[] = [];
  randomValue = 0.5;
  director: Director;

  constructor(opts: { silentPlayerMs?: number; helloTimeoutMs?: number; roundEndHoldMs?: number; idleCloseMs?: number; onIdleClose?: () => void; save?: (s: Snapshot) => void } = {}) {
    this.director = new Director({
      ...opts,
      code: 'ABCD',
      now: () => this.time,
      setTimer: (fn, ms) => {
        const t = { id: this.nextTimerId++, at: this.time + ms, fn };
        this.timers.push(t);
        return t.id;
      },
      clearTimer: (h) => {
        this.timers = this.timers.filter((t) => t.id !== h);
      },
      send: (id, msg) => {
        if (!this.inbox.has(id)) this.inbox.set(id, []);
        this.inbox.get(id)!.push(msg);
      },
      close: (id) => this.closed.push(id),
      random: () => this.randomValue,
    });
  }

  // Moves the clock forward, firing due timers in order.
  advance(ms: number): void {
    const target = this.time + ms;
    for (;;) {
      const due = this.timers.filter((t) => t.at <= target).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      this.timers = this.timers.filter((t) => t !== due);
      this.time = Math.max(this.time, due.at);
      due.fn();
    }
    this.time = target;
  }

  connect(id: string): string {
    this.director.onConnect(id);
    return id;
  }

  send(id: string, msg: ClientMessage | Record<string, unknown>): void {
    this.director.onMessage(id, JSON.stringify(msg));
  }

  join(id: string, name: string, token = `token-${id}-xxxx`, character?: string): string {
    this.connect(id);
    this.send(id, { type: 'hello', role: 'player', name, token, ...(character !== undefined ? { character } : {}) });
    return id;
  }

  stage(id = 'stage'): string {
    this.connect(id);
    this.send(id, { type: 'hello', role: 'stage' });
    return id;
  }

  msgs(id: string): ServerMessage[] {
    return this.inbox.get(id) ?? [];
  }

  clear(id?: string): void {
    if (id) this.inbox.delete(id);
    else this.inbox.clear();
  }

  last<T extends ServerMessage['type']>(id: string, type: T): Extract<ServerMessage, { type: T }> | undefined {
    return [...this.msgs(id)].reverse().find((m) => m.type === type) as never;
  }

  state(id: string): RoomState {
    const m = this.last(id, 'state') ?? this.last(id, 'welcome');
    if (!m) throw new Error('no state for ' + id);
    return 'state' in m ? m.state : (m as never);
  }

  errors(id: string): string[] {
    return this.msgs(id).flatMap((m) => (m.type === 'error' ? [m.code] : []));
  }
}
