// One simulated phone (or the stage) for scripts/netbench.mjs, run in a worker thread so that
// it has its own clock: Date.now() is shifted by a random skew, as on a real phone, while the
// harness measures against the true clock (the server runs on this machine, so the server's
// clock is the true one). The phone uses the real client code: src/client/connection.ts
// (socket, reconnect, clock sync), src/client/gamechannel.ts and the kit's ghosts
// (src/minigames/kit/ghosts.ts), loaded straight from the TypeScript sources.
//
// The network between this phone and the server is SIMULATED here, at message level, by a
// WebSocket wrapper: every message waits a base delay plus a queueing delay in each direction,
// in order (TCP never reorders), and now and then the whole stream stalls, which is how a lost
// packet looks to a WebSocket (TCP head-of-line blocking). See makePipe.
// Opening a socket costs three simulated round trips (TCP, TLS 1.3, HTTP upgrade).
import { parentPort, workerData } from 'node:worker_threads';
import { registerHooks } from 'node:module';

registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context);
      } catch {
        // fall through
      }
    }
    return next(specifier, context);
  },
});

const W = workerData;
const trueNow = Date.now.bind(Date); // the server's clock
Date.now = () => trueNow() + W.skewMs;

// ---------------------------------------------------------------- simulated link

let seed = W.seed >>> 0;
function rand() {
  seed = (seed + 0x6d2b79f5) >>> 0;
  let t = seed;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const expo = (mean) => (mean > 0 ? -Math.log(1 - rand()) * mean : 0);

// One direction of a link. The queueing delay (jitter) is a process in time, not a draw per
// message: it holds a value for a while (exponential, mean 30 ms) and then takes a new one, so a
// burst of messages shares a queue, as on a real link, and a dense stream is not penalised for
// being dense. Loss is modelled the way a WebSocket sees it: TCP retransmits, so a loss is a
// stall of the whole stream (head-of-line blocking) for about two round trips; stalls come at
// random times at a rate per second, again independent of how many messages there are.
function makePipe({ base, jitter, stallsPerS, stallMs }) {
  let last = 0;
  let clock = trueNow();
  let current = expo(jitter);
  let nextChange = clock + expo(30);
  let stallUntil = 0;
  let nextStall = stallsPerS > 0 ? clock + expo(1000 / stallsPerS) : Infinity;
  const advance = (t) => {
    while (nextChange <= t) {
      current = expo(jitter);
      nextChange += expo(30);
    }
    while (nextStall <= t) {
      stallUntil = Math.max(stallUntil, nextStall + stallMs);
      nextStall += expo(1000 / stallsPerS);
    }
  };
  return {
    // A one-off delay (connection setup), from the same distribution.
    delay() {
      return base + expo(jitter);
    },
    // Runs fn after this direction's delay, never before something sent earlier.
    deliver(fn) {
      const now = trueNow();
      advance(now);
      let t = now + base + current;
      if (now < stallUntil) t = Math.max(t, stallUntil + base);
      t = Math.max(t, last);
      last = t;
      const wait = t - now;
      if (wait <= 0) fn();
      else setTimeout(fn, wait);
    },
  };
}

const L = W.link; // { up, down, jitter, stallsPerS }
const stallMs = Math.max(40, 2 * (L.up + L.down) + L.jitter);
const upLink = { base: L.up, jitter: L.jitter, stallsPerS: L.stallsPerS, stallMs };
const downLink = { base: L.down, jitter: L.jitter, stallsPerS: L.stallsPerS, stallMs };
const counters = { rxBytes: 0, rxMsgs: 0, txBytes: 0, txMsgs: 0, rxByType: {} };
let counting = false;
const RealWebSocket = globalThis.WebSocket;
let current = null; // the live LaggyWebSocket, for the drop test

class LaggyWebSocket {
  constructor(url) {
    this.readyState = 0;
    this.onopen = this.onmessage = this.onclose = this.onerror = null;
    this.up = makePipe(upLink);
    this.down = makePipe(downLink);
    this.dead = false;
    current = this;
    const setup = 3 * (this.up.delay() + this.down.delay());
    const ws = new RealWebSocket(url);
    this.ws = ws;
    ws.onopen = () =>
      setTimeout(() => {
        if (this.dead) return;
        this.readyState = 1;
        this.onopen?.({});
      }, Math.max(0, setup - 1)); // the local socket itself opened in ~1 ms
    ws.onmessage = (ev) => {
      const data = String(ev.data);
      if (this.blackholed) return;
      this.down.deliver(() => {
        if (this.dead || this.blackholed) return;
        if (counting) {
          counters.rxBytes += Buffer.byteLength(data);
          counters.rxMsgs++;
          const type = /"type":"([a-z]+)"/.exec(data)?.[1] ?? '?';
          counters.rxByType[type] = (counters.rxByType[type] ?? 0) + 1;
        }
        this.onmessage?.({ data });
      });
    };
    ws.onclose = () => this.down.deliver(() => this.finish());
    ws.onerror = () => {};
  }
  send(data) {
    if (this.readyState !== 1) return;
    if (counting) {
      counters.txBytes += Buffer.byteLength(data);
      counters.txMsgs++;
    }
    if (this.blackholed) return;
    this.up.deliver(() => {
      if (!this.dead && !this.blackholed && this.ws.readyState === 1) this.ws.send(data);
    });
  }
  // The path dies silently (wifi blip, NAT rebinding): nothing goes either way and nobody is told.
  // A new socket works again.
  blackhole() {
    this.blackholed = true;
  }
  close() {
    this.readyState = 2;
    try {
      this.ws.close();
    } catch {}
  }
  // The phone loses its connection: nothing more arrives, the close is noticed at once.
  drop() {
    try {
      this.ws.close();
    } catch {}
    this.finish();
  }
  finish() {
    if (this.dead) return;
    this.dead = true;
    this.readyState = 3;
    this.onclose?.({});
  }
}
globalThis.WebSocket = LaggyWebSocket;

const { connectRoom } = await import('../src/client/connection.ts');
const { GameChannel } = await import('../src/client/gamechannel.ts');
const { createGhosts, GhostBook } = await import('../src/minigames/kit/ghosts.ts');

// ---------------------------------------------------------------- the phone

const CX = 180;
const CY = 320;
const R = 120;
const OMEGA = (2 * Math.PI) / 4000; // one lap in 4 s: about 190 arena units per second
const phase = (playerId) => (2 * Math.PI * Number(String(playerId).slice(1))) / 13;
// Where the player's finger has put the avatar: a function of real time, because a finger moves in real time.
const truePos = (id, t) => ({ x: CX + R * Math.cos(OMEGA * t + phase(id)), y: CY + R * Math.sin(OMEGA * t + phase(id)) });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

const m = {
  role: W.role,
  link: W.link,
  joinMs: null,
  clockErr: [],     // serverNow() - true time, sampled during live
  startErr: null,   // true time this phone started the game minus goAt
  lag: [],          // per frame per rival: how far behind the true position the rival is drawn (ms)
  frozen: 0,        // frames where a rival did not move although the player did
  frames: 0,
  peer: [],         // normal message: send on one phone to delivery on another (ms)
  echo: [],         // normal message: send to the echo coming back to the sender (ms)
  drop: null,       // { welcomeMs, ghostsMs }
  counters,
  windowMs: 0,
};

let me = null;
let state = null;
let channel = null;
let ghostKit = null;
let gameStart = null; // performance.now() at the phone's go
let live = null;
let ghostSeen = new Map();
let dropAt = null;
const connectStart = trueNow();
const hello = W.role === 'stage' ? { type: 'hello', role: 'stage' } : { type: 'hello', role: 'player', name: W.name, token: W.token };

const conn = connectRoom({
  url: W.url,
  hello,
  onMessage(msg) {
    if (msg.type === 'welcome') {
      me = msg.playerId;
      if (m.joinMs === null) {
        m.joinMs = trueNow() - connectStart;
        parentPort.postMessage({ type: 'joined', playerId: me });
      }
      if (dropAt !== null && m.drop && m.drop.welcomeMs === null) m.drop.welcomeMs = trueNow() - dropAt;
      onState(msg.state);
    } else if (msg.type === 'state') onState(msg.state);
    else if (msg.type === 'game') {
      if (channel && channel.round === msg.round) channel.receive(msg.items, msg.replay === true);
    }
  },
});

function onState(s) {
  state = s;
  const b = s.beat;
  if ((b.kind === 'countdown' || b.kind === 'live') && (!live || live.round !== b.round)) beginRound(b);
  if (b.kind === 'reveal' && live && !live.reported) {
    live.reported = true;
    parentPort.postMessage({ type: 'metrics', m });
  }
}

function beginRound(b) {
  live = { round: b.round, goAt: b.goAt, durationMs: b.durationMs, reported: false, sent: false };
  const goAt = b.goAt;
  const players = state.players.filter((p) => state.roundPlayers.includes(p.id)).map(({ id, name, colour }) => ({ id, name, colour }));
  const playing = W.role === 'player' && state.roundPlayers.includes(me);
  channel = new GameChannel(b.round, goAt, (msg) => conn.send(msg));
  if (W.role === 'player') parentPort.postMessage({ type: 'round', goAt, durationMs: b.durationMs });
  const clock = () => (gameStart === null ? conn.serverNow() - goAt : performance.now() - gameStart);
  const book = new GhostBook(); // the stage's picture, drawn from the same messages
  if (playing) {
    ghostKit = createGhosts({
      me: players.find((p) => p.id === me),
      players,
      clock,
      playing: () => gameStart !== null && clock() < b.durationMs,
      send: (data, opts) => channel.send(data, opts),
    });
  }
  channel.onMessage((msg) => {
    const d = msg.data;
    if (ghostKit) ghostKit.handle(msg);
    if (Array.isArray(d) && d[0] === 'g') {
      if (W.role === 'stage') book.push(msg.from, msg.at, d[1], d[2]);
      if (dropAt !== null && m.drop && m.drop.ghostsMs === null && msg.from !== me) m.drop.ghostsMs = trueNow() - dropAt;
    }
    if (Array.isArray(d) && d[0] === 'b' && inWindow()) {
      const ms = trueNow() - d[2];
      if (msg.from === me) m.echo.push(ms);
      else m.peer.push(ms);
    }
  });

  const inWindow = () => {
    const t = trueNow() - goAt;
    return t >= 2000 && t <= b.durationMs - 1000;
  };

  // Starts like the phone shell: re-checks the synced clock until go.
  const scheduleStart = () => {
    const wait = goAt - conn.serverNow();
    if (wait <= 2) {
      m.startErr = trueNow() - goAt;
      gameStart = performance.now() - Math.max(0, conn.serverNow() - goAt);
      return;
    }
    setTimeout(scheduleStart, wait - 1);
  };
  if (playing) scheduleStart();
  else gameStart = null;
  // A phone cut off from the server never sees the reveal: report anyway.
  setTimeout(() => {
    if (live && live.round === b.round && !live.reported) {
      live.reported = true;
      parentPort.postMessage({ type: 'metrics', m });
    }
  }, goAt + b.durationMs + 4000 - trueNow());

  let seq = 0;
  let nextProbe = goAt + 1000 + rand() * 500;
  let windowStart = null;
  const frame = () => {
    if (!live || live.round !== b.round) return;
    const now = trueNow();
    const t = now - goAt;
    if (t > b.durationMs + 200) {
      counting = false;
      if (playing && !live.sent) {
        live.sent = true;
        conn.send({ type: 'result', round: b.round, score: 1 });
      }
      return;
    }
    if (W.role === 'player' && gameStart !== null && playing) {
      const p = truePos(me, now);
      ghostKit.ghosts.publish(p.x, p.y);
      if (now >= nextProbe) {
        channel.send(['b', seq++, now]);
        nextProbe = now + 300 + rand() * 400;
      }
    }
    const measuring = t >= 2000 && t <= b.durationMs - 1000;
    if (measuring && windowStart === null) {
      windowStart = now;
      counting = true;
    }
    if (!measuring && windowStart !== null && counting) {
      counting = false;
      m.windowMs = now - windowStart;
    }
    if (measuring) {
      m.clockErr.push(conn.serverNow() - now);
      const poses = W.role === 'stage' ? stagePoses(book, clock()) : ghostKit ? ghostKit.ghosts.poses() : [];
      for (const g of poses) {
        const id = g.id;
        if (dropAt !== null && now - dropAt < 3000) continue; // the drop test is measured on its own
        const tp = Math.atan2(truePos(id, now).y - CY, truePos(id, now).x - CX);
        const gp = Math.atan2(g.y - CY, g.x - CX);
        m.lag.push(wrap(tp - gp) / OMEGA);
        const prev = ghostSeen.get(id);
        if (prev && prev.x === g.x && prev.y === g.y) m.frozen++;
        ghostSeen.set(id, { x: g.x, y: g.y });
        m.frames++;
      }
    }
    setTimeout(frame, 1000 / 60);
  };
  setTimeout(frame, Math.max(0, goAt - trueNow()));
}

// The stage draws the arena GHOST_DELAY_MS in the past, so a rival on the stage is posed at shown().
function stagePoses(book, now) {
  return book.poses(now);
}

parentPort.on('message', (cmd) => {
  if (cmd.type === 'start') conn.send({ type: 'start', playlist: cmd.playlist });
  if (cmd.type === 'drop' || cmd.type === 'blackhole') {
    dropAt = trueNow();
    m.drop = { kind: cmd.type, welcomeMs: null, ghostsMs: null };
    if (cmd.type === 'drop') current?.drop();
    else current?.blackhole();
  }
  if (cmd.type === 'stop') {
    conn.close();
    setTimeout(() => process.exit(0), 50);
  }
});
