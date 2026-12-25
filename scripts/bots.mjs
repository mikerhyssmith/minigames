// Fake players for testing the room server. Plain Node 22 ESM, no dependencies.
//
//   node scripts/bots.mjs --url http://localhost:8801 [--create | --room CODE] --count 4
//        [--host] [--character ID] [--playlist tiles,beam,rail] [--start-after 2000] [--stage] [--stay] [--emote] [--timeout 300]
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { playRound, rand, randInt } from './bot-brain.mjs';

// The newer games plug in from a file each: scripts/bot-players/<id>.mjs exports plan(durationMs,
// { rand, randInt }) -> { at, score, progress } and, optionally, sender(args) (the same as a SENDERS
// entry). They are looked up before the built-in tables in bot-brain.mjs.
const BOT_PLAYERS = {};
const botDir = join(dirname(fileURLToPath(import.meta.url)), 'bot-players');
for (const file of readdirSync(botDir).filter((f) => f.endsWith('.mjs')).sort()) {
  BOT_PLAYERS[file.replace(/\.mjs$/, '')] = await import(pathToFileURL(join(botDir, file)).href);
}

const NAMES = ['Mum', 'Dad', 'Gran', 'Grandad', 'Auntie Jo', 'Uncle Bob', 'Sis', 'Bro', 'Nana', 'Pops', 'Cousin Ed', 'Lily'];

function parseArgs(argv) {
  const opts = { url: 'http://localhost:8787', count: 4, startAfter: 2000, timeout: 300, flags: new Set() };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') opts.url = argv[++i];
    else if (a === '--room') opts.room = argv[++i].toUpperCase();
    else if (a === '--count') opts.count = Number(argv[++i]);
    else if (a === '--start-after') opts.startAfter = Number(argv[++i]);
    else if (a === '--timeout') opts.timeout = Number(argv[++i]);
    else if (a === '--character') opts.character = argv[++i];
    else if (a === '--pack') opts.pack = argv[++i];
    else if (a === '--playlist') opts.playlist = argv[++i].split(',').map((id) => id.trim()).filter(Boolean);
    else if (['--create', '--host', '--stage', '--stay', '--emote'].includes(a)) opts.flags.add(a.slice(2));
    else fail(`unknown argument ${a}`);
  }
  if (!opts.room && !opts.flags.has('create')) fail('need --create or --room CODE');
  if (!Number.isInteger(opts.count) || opts.count < 0) fail('bad --count');
  return opts;
}

function fail(msg) {
  console.error(`bots: ${msg}`);
  process.exit(1);
}

const opts = parseArgs(process.argv.slice(2));
const wsBase = opts.url.replace(/^http/, 'ws');
let code = opts.room;
let finished = false;
let lastBeatKey = '';
const bots = [];
let stageCounts = { progress: 0, emote: 0, game: 0, gameItems: 0, gameBytes: 0 };

if (opts.flags.has('create')) {
  const res = await fetch(`${opts.url}/api/rooms`, { method: 'POST' });
  if (!res.ok) fail(`room creation failed: ${res.status}`);
  code = (await res.json()).code;
  console.log(`ROOM ${code}`);
}

const deadline = setTimeout(() => fail(`finale not reached within ${opts.timeout}s`), opts.timeout * 1000);

function logBeat(state) {
  const b = state.beat;
  const key = `${b.kind}:${b.round ?? ''}`;
  if (key === lastBeatKey) return;
  lastBeatKey = key;
  const extra = b.round !== undefined ? ` round=${b.round + 1}/${b.totalRounds}` : '';
  console.log(`BEAT ${b.kind}${extra}${b.game ? ` game=${b.game}` : ''}`);
  if (b.kind === 'finale') finish(state);
}

function finish(state) {
  const names = new Map(state.players.map((p) => [p.id, p.name]));
  console.log('FINAL STANDINGS');
  for (const s of state.beat.standings) console.log(`  ${s.rank}. ${names.get(s.playerId)} - ${s.score}`);
  for (const a of state.beat.awards) console.log(`  award ${a.title}: ${names.get(a.playerId)} (${a.detail})`);
  if (opts.flags.has('stage')) {
    console.log(`STAGE received progress=${stageCounts.progress} emote=${stageCounts.emote} game=${stageCounts.game} (${stageCounts.gameItems} items, ${stageCounts.gameBytes} bytes)`);
  }
  const first = bots.find((b) => b instanceof Bot);
  if (first?.game.batches) console.log(`BOT ${first.label} received game=${first.game.batches} (${first.game.items} items, ${first.game.bytes} bytes)`);
  if (finished) return;
  finished = true;
  clearTimeout(deadline);
  if (!opts.flags.has('stay')) {
    for (const b of bots) b.close();
    setTimeout(() => process.exit(0), 100);
  }
}

class Conn {
  constructor(label, hello) {
    this.label = label;
    this.hello = hello;
    this.offset = 0;
    this.bestRtt = Infinity;
    this.state = null;
    this.playerId = null;
  }

  // Connects, and reconnects with the same token if the socket drops (the server keeps
  // the player's slot, exactly as for a phone). Resolves once the first welcome arrives.
  open() {
    return new Promise((resolve) => {
      let attempts = 0;
      const connect = () => {
        const ws = new WebSocket(`${wsBase}/api/rooms/${code}/ws`);
        this.ws = ws;
        ws.onopen = () => {
          this.send(this.hello);
          for (let i = 0; i < 5; i++) setTimeout(() => this.send({ type: 'sync', t0: Date.now() }), i * 150);
          // keep pinging like a phone: the room closes a player socket that is silent for 45 s
          clearInterval(this.pinger);
          this.pinger = setInterval(() => this.ws === ws && this.send({ type: 'sync', t0: Date.now() }), 5000);
        };
        ws.onmessage = (ev) => {
          const raw = String(ev.data);
          const msg = JSON.parse(raw);
          if (msg.type === 'welcome') {
            attempts = 0;
            this.playerId = msg.playerId;
            this.state = msg.state;
            resolve();
          }
          this.handle(msg, raw.length);
        };
        ws.onerror = () => {}; // onclose follows
        ws.onclose = () => {
          if (this.closing || finished || this.ws !== ws) return;
          if (++attempts > 20) fail(`${this.label}: could not reconnect`);
          console.log(`RECONNECT ${this.label} (socket dropped, attempt ${attempts})`);
          this.bestRtt = Infinity;
          setTimeout(connect, Math.min(3000, 250 * attempts));
        };
      };
      connect();
    });
  }

  send(msg) {
    if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }

  close() {
    this.closing = true;
    clearInterval(this.pinger);
    this.ws.close();
  }

  handle(msg, bytes = 0) {
    if (msg.type === 'error') fail(`${this.label}: server error ${msg.code}: ${msg.message}`);
    if (msg.type === 'sync') {
      const rtt = Date.now() - msg.t0;
      if (rtt < this.bestRtt) {
        this.bestRtt = rtt;
        this.offset = msg.t1 - (msg.t0 + rtt / 2);
      }
    } else if (msg.type === 'welcome' || msg.type === 'state') {
      this.state = msg.state;
      this.onState(msg.state);
    } else if (msg.type === 'progress') {
      this.onProgress?.(msg);
    } else if (msg.type === 'emote') {
      this.onEmote?.(msg);
    } else if (msg.type === 'game') {
      if (this.game) {
        this.game.batches++;
        this.game.items += msg.items.length;
        this.game.bytes += bytes;
      }
      this.onGame?.(msg, bytes);
      if (this.roundGame?.round === msg.round) this.roundGame.receive(msg.items);
    }
  }

  serverNow() {
    return Date.now() + this.offset;
  }
}

class Bot extends Conn {
  constructor(name, isStarter) {
    super(name, { type: 'hello', role: 'player', name, token: randomBytes(12).toString('hex'), ...(opts.character ? { character: opts.character } : {}) });
    this.isStarter = isStarter;
    this.handledRound = -1;
    this.game = { batches: 0, items: 0, bytes: 0 }; // what the game channel delivered to this bot
    this.startScheduled = false;
  }

  onState(state) {
    logBeat(state);
    const me = state.players.find((p) => p.id === this.playerId);
    const beat = state.beat;

    if (this.isStarter && opts.flags.has('host') && beat.kind === 'lobby' && me?.isHost && !this.startScheduled) {
      this.startScheduled = true;
      setTimeout(() => {
        const cur = this.state.players.find((p) => p.id === this.playerId);
        if (this.state.beat.kind === 'lobby' && cur?.isHost) this.send({ type: 'start', ...(opts.playlist ? { playlist: opts.playlist } : { pack: opts.pack ?? 'sports' }) });
        this.startScheduled = false;
      }, opts.startAfter);
    }

    if ((beat.kind === 'countdown' || beat.kind === 'live') && state.roundPlayers.includes(this.playerId) && beat.round !== this.handledRound) {
      this.handledRound = beat.round;
      this.playRound(beat);
    }
    if (beat.kind !== 'countdown' && beat.kind !== 'live') this.roundGame?.stop();
  }

  playRound(beat) {
    this.roundGame?.stop();
    const offset = this.offset; // the clock as it stood when the round was dealt, so it does not jump mid-round
    const play = playRound({
      player: BOT_PLAYERS[beat.game],
      game: beat.game,
      round: beat.round,
      seed: beat.seed,
      ids: this.state.roundPlayers,
      me: this.playerId,
      goAt: beat.goAt,
      durationMs: beat.durationMs,
      now: () => Date.now() + offset,
      send: (msg) => this.send(msg),
    });
    this.roundGame = { ...play, round: beat.round };
  }

  startEmotes() {
    const loop = () => {
      if (finished) return;
      if (this.state?.beat.kind === 'lobby') this.send({ type: 'emote' });
      setTimeout(loop, rand(800, 2500));
    };
    setTimeout(loop, rand(200, 1500));
  }
}

const offset = randInt(0, NAMES.length - 1);
for (let i = 0; i < opts.count; i++) {
  const bot = new Bot(NAMES[(offset + i) % NAMES.length], i === 0);
  bots.push(bot);
  await bot.open(); // sequential, so the first bot is the first joiner
  if (opts.flags.has('emote')) bot.startEmotes();
}

if (opts.flags.has('stage')) {
  const stage = new Conn('stage', { type: 'hello', role: 'stage' });
  stage.onState = (state) => {
    if (bots.length === 0) logBeat(state);
  };
  stage.onProgress = () => stageCounts.progress++;
  stage.onEmote = () => stageCounts.emote++;
  stage.onGame = (m, bytes) => {
    stageCounts.game++;
    stageCounts.gameItems += m.items.length;
    stageCounts.gameBytes += bytes;
  };
  await stage.open();
  bots.push(stage);
}

console.log(`JOINED ${bots.filter((b) => b instanceof Bot).map((b) => b.label).join(', ')}`);
if (opts.count > 0 && !opts.flags.has('host') && !opts.room) console.log('waiting for someone else to start the game');
