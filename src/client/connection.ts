import type { ClientMessage, ServerMessage } from '../shared/protocol';
import { practiceHost, type RoomSocket } from './practice';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomConnection {
  send(msg: ClientMessage): void; // dropped silently while not open
  serverNow(): number;            // Date.now() + estimated clock offset
  close(): void;
  readonly status: ConnectionStatus;
}

// Clock sync (docs/netcode.md, iteration 3): a burst of pings when the socket opens, then one ping
// every SYNC_EVERY_MS. The offset comes from the sample with the smallest round trip among the last
// SYNC_WINDOW, the one least delayed by queueing. Samples are kept across pings, so the estimate only
// gets better while the socket lives; a new socket starts afresh, as the path may have changed.
const SYNC_PINGS = 8;
const SYNC_SPACING_MS = 100;
const SYNC_EVERY_MS = 5000;
const SYNC_WINDOW = 24;
const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 5000;
// A socket can die without a close event (wifi drops out, the phone sleeps, a NAT forgets the
// connection): it still says OPEN and nothing ever arrives. So every ping expects an answer: if nothing
// at all comes back within DEAD_AFTER_MS, the socket is given up and a new one is opened. A socket
// that has not opened within CONNECT_TIMEOUT_MS is given up the same way. (docs/netcode.md, iteration 4)
const DEAD_AFTER_MS = 3000;
const CONNECT_TIMEOUT_MS = 8000;

// The clock offset estimate: server time minus local time, from the sync sample with the smallest
// round trip among the last SYNC_WINDOW. Pure, so it is unit tested.
export class ClockSync {
  private samples: { rtt: number; offset: number }[] = [];
  offset = 0;

  // t0: local send time, t1: server time in the reply, now: local receive time.
  add(t0: number, t1: number, now: number): void {
    const rtt = now - t0;
    if (!(rtt >= 0) || !Number.isFinite(t1)) return;
    this.samples.push({ rtt, offset: t1 - (t0 + rtt / 2) });
    if (this.samples.length > SYNC_WINDOW) this.samples.shift();
    let best = this.samples[0]!;
    for (const x of this.samples) if (x.rtt < best.rtt) best = x;
    this.offset = best.offset;
  }

  // A new socket: forget the samples (the path may have changed) but keep the offset until new ones come.
  restart(): void {
    this.samples = [];
  }
}

export function roomSocketUrl(code: string, origin?: string): string {
  const base = origin ?? location.origin;
  return `${base.replace(/^http/, 'ws')}/api/rooms/${encodeURIComponent(code)}/ws`;
}

export function connectRoom(opts: {
  url: string;
  hello: Extract<ClientMessage, { type: 'hello' }>;
  onMessage(msg: ServerMessage): void;
  onStatus?(status: ConnectionStatus): void;
}): RoomConnection {
  let ws: RoomSocket | null = null;
  let status: ConnectionStatus = 'connecting';
  let stopped = false;
  const clock = new ClockSync();
  let backoff = BACKOFF_START_MS;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let syncTimers: ReturnType<typeof setTimeout>[] = [];
  let resyncTimer: ReturnType<typeof setInterval> | null = null;
  let deadTimer: ReturnType<typeof setTimeout> | null = null;
  let retriedAtOnce = false; // the first retry after a socket that was open goes at once

  function setStatus(next: ConnectionStatus): void {
    if (status === next) return;
    status = next;
    opts.onStatus?.(next);
  }

  function rawSend(socket: RoomSocket, msg: ClientMessage): void {
    socket.send(JSON.stringify(msg));
  }

  function clearSyncTimers(): void {
    syncTimers.forEach(clearTimeout);
    syncTimers = [];
  }

  function ping(socket: RoomSocket): void {
    if (socket.readyState !== 1) return;
    rawSend(socket, { type: 'sync', t0: Date.now() });
    expectAnswer(socket);
  }

  function expectAnswer(socket: RoomSocket): void {
    if (deadTimer) return;
    deadTimer = setTimeout(() => {
      deadTimer = null;
      if (ws === socket) abandon(socket);
    }, DEAD_AFTER_MS);
  }

  function clearDeadTimer(): void {
    if (deadTimer) clearTimeout(deadTimer);
    deadTimer = null;
  }

  // Gives up on a socket that is silent or never opened, as if it had closed.
  function abandon(socket: RoomSocket): void {
    try {
      socket.close();
    } catch {
      // nothing to close
    }
    lost(socket);
  }

  function lost(socket: RoomSocket): void {
    if (ws !== socket) return;
    ws = null;
    clearSyncTimers();
    clearDeadTimer();
    if (resyncTimer) clearInterval(resyncTimer);
    resyncTimer = null;
    if (stopped) {
      setStatus('closed');
      return;
    }
    setStatus('reconnecting');
    scheduleReconnect();
  }

  function runSync(socket: RoomSocket): void {
    clearSyncTimers();
    clock.restart();
    for (let i = 0; i < SYNC_PINGS; i++) {
      syncTimers.push(
        setTimeout(() => ping(socket), i * SYNC_SPACING_MS),
      );
    }
  }

  function onSyncReply(msg: Extract<ServerMessage, { type: 'sync' }>): void {
    clock.add(msg.t0, msg.t1, Date.now());
  }

  function connect(): void {
    if (stopped) return;
    const socket: RoomSocket = practiceHost()?.openSocket() ?? new WebSocket(opts.url);
    ws = socket;
    expectOpen(socket);

    socket.onopen = () => {
      if (ws !== socket) return;
      clearDeadTimer();
      backoff = BACKOFF_START_MS;
      retriedAtOnce = false;
      setStatus('open');
      rawSend(socket, opts.hello);
      runSync(socket);
      if (resyncTimer) clearInterval(resyncTimer);
      resyncTimer = setInterval(() => ping(socket), SYNC_EVERY_MS);
    };

    socket.onmessage = (ev) => {
      if (ws !== socket) return;
      clearDeadTimer(); // anything at all shows the socket is alive
      let msg: ServerMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage;
      } catch {
        return;
      }
      if (msg.type === 'sync') {
        onSyncReply(msg);
        return;
      }
      if (msg.type === 'error' && (msg.code === 'room-not-found' || msg.code === 'room-full' || msg.code === 'room-closed')) {
        stopped = true;
        opts.onMessage(msg);
        shutdown();
        return;
      }
      opts.onMessage(msg);
    };

    socket.onclose = () => lost(socket);
    socket.onerror = () => {
      // onclose follows and does the work
    };
  }

  function expectOpen(socket: RoomSocket): void {
    clearDeadTimer();
    deadTimer = setTimeout(() => {
      deadTimer = null;
      if (ws === socket && socket.readyState !== 1) abandon(socket);
    }, CONNECT_TIMEOUT_MS);
  }

  function scheduleReconnect(): void {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    let wait = backoff;
    if (!retriedAtOnce) {
      retriedAtOnce = true; // a blip: try again at once; the backoff starts if that fails too
      wait = 0;
    } else {
      backoff = Math.min(BACKOFF_MAX_MS, backoff * 2);
    }
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, wait);
  }

  function shutdown(): void {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    clearSyncTimers();
    clearDeadTimer();
    if (resyncTimer) clearInterval(resyncTimer);
    resyncTimer = null;
    const socket = ws;
    ws = null;
    try {
      socket?.close();
    } catch {
      // already closed
    }
    setStatus('closed');
  }

  function onVisible(): void {
    if (stopped || document.visibilityState !== 'visible') return;
    if (ws && ws.readyState === 1) {
      ping(ws); // back from the background: make sure the socket still works
      return;
    }
    if (ws && ws.readyState === 0) return;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    backoff = BACKOFF_START_MS;
    connect();
  }

  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

  connect();

  return {
    send(msg) {
      if (status === 'open' && ws && ws.readyState === 1) rawSend(ws, msg);
    },
    serverNow: () => Date.now() + clock.offset,
    close() {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      shutdown();
    },
    get status() {
      return status;
    },
  };
}
