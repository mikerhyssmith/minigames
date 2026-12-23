import type { ServerMessage } from '../shared/protocol';
import { Director } from './director';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH, ROOM_IDLE_CLOSE_MS, ROUND_END_HOLD_MS } from '../shared/constants';
import { CODE_RE, allow, clientAddress, originAllowed } from './gate';
// Only handlers and Durable Object classes may be exported from this module (workerd treats every
// export as an entrypoint), so the request checks live in ./gate.

export interface Env {
  ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
}

// The same answer a Room gives for a code it does not hold, so the phone shows "That room doesn't
// exist" instead of retrying; no Durable Object is touched.
function noSuchRoom(request: Request): Response {
  if (request.headers.get('Upgrade') !== 'websocket') return new Response('no such room', { status: 404 });
  const pair = new WebSocketPair();
  const server = pair[1];
  server.accept();
  const err: ServerMessage = { type: 'error', code: 'room-not-found', message: 'No such room.' };
  server.send(JSON.stringify(err));
  server.close(1008, 'room-not-found');
  return new Response(null, { status: 101, webSocket: pair[0] });
}

function randomCode(): string {
  // Rejection sampling: 256 is not a multiple of the alphabet, and b % 20 would favour 16 letters.
  const n = ROOM_CODE_ALPHABET.length;
  const limit = 256 - (256 % n);
  let code = '';
  while (code.length < ROOM_CODE_LENGTH) {
    for (const b of crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH * 2))) {
      if (b < limit && code.length < ROOM_CODE_LENGTH) code += ROOM_CODE_ALPHABET[b % n];
    }
  }
  return code;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
      if (!originAllowed(request)) return new Response('forbidden', { status: 403 });
      if (!allow('create', clientAddress(request))) return new Response('too many rooms, wait a minute', { status: 429 });
      for (let i = 0; i < 20; i++) {
        const code = randomCode();
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        const res = await stub.fetch('https://room/create', { method: 'POST', headers: { 'x-room-code': code } });
        if (res.status === 201) return Response.json({ code });
        if (res.status !== 409) return new Response('room create failed', { status: 500 });
      }
      return new Response('could not allocate a room code', { status: 503 });
    }

    const m = /^\/api\/rooms\/([A-Za-z]+)\/ws$/.exec(url.pathname);
    if (m) {
      const code = m[1]!.toUpperCase();
      if (!CODE_RE.test(code)) return noSuchRoom(request);
      if (!originAllowed(request)) return new Response('forbidden', { status: 403 });
      if (!allow('connect', clientAddress(request))) return new Response('too many connections, wait a minute', { status: 429 });
      const stub = env.ROOM.get(env.ROOM.idFromName(code));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

const IDLE_RESET_MS = 10 * 60 * 1000;
const SILENT_PLAYER_MS = 45_000; // a player socket silent this long is closed (clients ping every 5 s)
const HELLO_TIMEOUT_MS = 10_000;  // a socket that has not said hello by then is closed
// Sockets one room holds at once: 12 players, stages, and slack for sockets on their way out.
const MAX_ROOM_SOCKETS = 32;

// Thin adapter: sockets and timers in, Director calls out. State lives in memory,
// so a restarted object loses its party but keeps the room code reserved.
export class Room implements DurableObject {
  private director: Director | null = null;
  private sockets = new Map<string, WebSocket>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private ctx: DurableObjectState, private env: Env) {
    void this.ctx.blockConcurrencyWhile(async () => {
      const code = await this.ctx.storage.get<string>('code');
      if (code) this.openRoom(code);
    });
  }

  private openRoom(code: string): void {
    this.director = new Director({
      code,
      now: () => Date.now(),
      setTimer: (fn, ms) => setTimeout(fn, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      random: () => Math.random(),
      silentPlayerMs: SILENT_PLAYER_MS,
      helloTimeoutMs: HELLO_TIMEOUT_MS,
      roundEndHoldMs: ROUND_END_HOLD_MS,
      idleCloseMs: ROOM_IDLE_CLOSE_MS,
      onIdleClose: () => void this.resetRoom(),
      send: (id, msg) => {
        try {
          this.sockets.get(id)?.send(JSON.stringify(msg));
        } catch {
          // socket already gone; its close event will clean up
        }
      },
      close: (id) => {
        const ws = this.sockets.get(id);
        this.sockets.delete(id);
        try {
          ws?.close(1000, 'closed by the room');
        } catch {
          // already closed
        }
        if (this.director && this.director.connectionCount === 0) this.armIdleTimer();
      },
    });
    this.armIdleTimer();
  }

  private armIdleTimer(): void {
    this.cancelIdleTimer();
    this.idleTimer = setTimeout(() => void this.resetRoom(), IDLE_RESET_MS);
  }

  private cancelIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = null;
  }

  // Frees the room code: the next POST /api/rooms may hand it out again.
  private async resetRoom(): Promise<void> {
    this.cancelIdleTimer();
    this.director?.dispose();
    this.director = null;
    this.sockets.clear();
    await this.ctx.storage.deleteAll();
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/create') {
      if (this.director) return new Response('exists', { status: 409 });
      const code = request.headers.get('x-room-code') ?? '';
      await this.ctx.storage.put('code', code);
      this.openRoom(code);
      return new Response('created', { status: 201 });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();

    const director = this.director;
    if (!director) {
      const err: ServerMessage = { type: 'error', code: 'room-not-found', message: 'No such room.' };
      server.send(JSON.stringify(err));
      server.close(1008, 'room-not-found');
      return new Response(null, { status: 101, webSocket: client });
    }

    if (this.sockets.size >= MAX_ROOM_SOCKETS) {
      server.close(1013, 'room busy');
      return new Response(null, { status: 101, webSocket: client });
    }

    const connId = crypto.randomUUID();
    this.sockets.set(connId, server);
    this.cancelIdleTimer();
    director.onConnect(connId);

    server.addEventListener('message', (ev) => {
      try {
        director.onMessage(connId, typeof ev.data === 'string' ? ev.data : '');
      } catch (e) {
        console.error('director error', e);
      }
    });
    const gone = () => {
      this.sockets.delete(connId);
      director.onDisconnect(connId);
      if (this.director === director && director.connectionCount === 0) this.armIdleTimer();
    };
    server.addEventListener('close', gone);
    server.addEventListener('error', gone);
    return new Response(null, { status: 101, webSocket: client });
  }
}
