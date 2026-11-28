import type { ClientMessage, ServerMessage } from '../shared/protocol';
import { ROOM_CODE_ALPHABET, ROOM_CODE_LENGTH } from '../shared/constants';

export interface Env {
  ROOM: DurableObjectNamespace;
  ASSETS: Fetcher;
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ROOM_CODE_LENGTH));
  return Array.from(bytes, (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length]).join('');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/api/rooms') {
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
      const stub = env.ROOM.get(env.ROOM.idFromName(code));
      return stub.fetch(request);
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

// Minimal placeholder room; the internals are replaced later.
export class Room implements DurableObject {
  constructor(private ctx: DurableObjectState, private env: Env) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/create') {
      if (await this.ctx.storage.get('created')) return new Response('exists', { status: 409 });
      await this.ctx.storage.put('created', true);
      await this.ctx.storage.put('code', request.headers.get('x-room-code'));
      return new Response('created', { status: 201 });
    }

    if (request.headers.get('Upgrade') !== 'websocket') {
      return new Response('expected websocket', { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    server.accept();
    const send = (msg: ServerMessage) => server.send(JSON.stringify(msg));

    if (!(await this.ctx.storage.get('created'))) {
      send({ type: 'error', code: 'room-not-found', message: 'No such room.' });
      server.close(1008, 'room-not-found');
      return new Response(null, { status: 101, webSocket: client });
    }

    server.addEventListener('message', (ev) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(String(ev.data)) as ClientMessage;
      } catch {
        send({ type: 'error', code: 'bad-message', message: 'Invalid JSON.' });
        return;
      }
      if (msg.type === 'sync') send({ type: 'sync', t0: msg.t0, t1: Date.now() });
    });
    return new Response(null, { status: 101, webSocket: client });
  }
}
