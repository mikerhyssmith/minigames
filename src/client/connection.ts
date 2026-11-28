import type { ClientMessage, ServerMessage } from '../shared/protocol';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface RoomConnection {
  send(msg: ClientMessage): void; // dropped silently while not open
  serverNow(): number;            // Date.now() + estimated clock offset
  close(): void;
  readonly status: ConnectionStatus;
}

const SYNC_PINGS = 5;
const SYNC_SPACING_MS = 150;
const RESYNC_MS = 30_000;
const BACKOFF_START_MS = 500;
const BACKOFF_MAX_MS = 5000;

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
  let ws: WebSocket | null = null;
  let status: ConnectionStatus = 'connecting';
  let stopped = false;
  let offset = 0;
  let bestRtt = Infinity;
  let backoff = BACKOFF_START_MS;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let syncTimers: ReturnType<typeof setTimeout>[] = [];
  let resyncTimer: ReturnType<typeof setInterval> | null = null;

  function setStatus(next: ConnectionStatus): void {
    if (status === next) return;
    status = next;
    opts.onStatus?.(next);
  }

  function rawSend(socket: WebSocket, msg: ClientMessage): void {
    socket.send(JSON.stringify(msg));
  }

  function clearSyncTimers(): void {
    syncTimers.forEach(clearTimeout);
    syncTimers = [];
  }

  function runSync(socket: WebSocket): void {
    clearSyncTimers();
    bestRtt = Infinity; // forget old samples: the path may have changed
    for (let i = 0; i < SYNC_PINGS; i++) {
      syncTimers.push(
        setTimeout(() => {
          if (socket.readyState === 1) rawSend(socket, { type: 'sync', t0: Date.now() });
        }, i * SYNC_SPACING_MS),
      );
    }
  }

  function onSyncReply(msg: Extract<ServerMessage, { type: 'sync' }>): void {
    const rtt = Date.now() - msg.t0;
    if (rtt < bestRtt) {
      bestRtt = rtt;
      offset = msg.t1 - (msg.t0 + rtt / 2);
    }
  }

  function connect(): void {
    if (stopped) return;
    const socket = new WebSocket(opts.url);
    ws = socket;

    socket.onopen = () => {
      if (ws !== socket) return;
      backoff = BACKOFF_START_MS;
      setStatus('open');
      rawSend(socket, opts.hello);
      runSync(socket);
      if (resyncTimer) clearInterval(resyncTimer);
      resyncTimer = setInterval(() => {
        if (socket.readyState === 1) runSync(socket);
      }, RESYNC_MS);
    };

    socket.onmessage = (ev) => {
      if (ws !== socket) return;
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
      if (msg.type === 'error' && (msg.code === 'room-not-found' || msg.code === 'room-full')) {
        stopped = true;
        opts.onMessage(msg);
        shutdown();
        return;
      }
      opts.onMessage(msg);
    };

    socket.onclose = () => {
      if (ws !== socket) return;
      ws = null;
      clearSyncTimers();
      if (resyncTimer) clearInterval(resyncTimer);
      resyncTimer = null;
      if (stopped) {
        setStatus('closed');
        return;
      }
      setStatus('reconnecting');
      scheduleReconnect();
    };
    socket.onerror = () => {
      // onclose follows and does the work
    };
  }

  function scheduleReconnect(): void {
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, backoff);
    backoff = Math.min(BACKOFF_MAX_MS, backoff * 2);
  }

  function shutdown(): void {
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    clearSyncTimers();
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
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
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
    serverNow: () => Date.now() + offset,
    close() {
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      shutdown();
    },
    get status() {
      return status;
    },
  };
}
