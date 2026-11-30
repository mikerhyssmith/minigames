// Fake players for testing the room server. Plain Node 22 ESM, no dependencies.
//
//   node scripts/bots.mjs --url http://localhost:8801 [--create | --room CODE] --count 4
//        [--host] [--playlist tiles,beam,rail] [--start-after 2000] [--stage] [--stay] [--emote] [--timeout 300]
import { randomBytes } from 'node:crypto';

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

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What one bot does in one round: submit `score` at `at` ms after go, having
// reached `progress` (0..1) by then. Scales and directions follow
// docs/minigames.md and meta.ts. Survival games submit when the bot goes out,
// not at the end, so the stage's OUT view can be watched.
function planRound(game, durationMs) {
  const atEnd = durationMs + randInt(0, 80); // a game that runs to time-up reports just after it
  const plan = (at, score, progress) => ({ at, score, progress });
  switch (game) {
    case 'masher':
      return plan(durationMs * rand(0.4, 0.95), randInt(30, 110), 1);
    case 'timing':
      return plan(durationMs * rand(0.4, 0.95), randInt(20, 400), 1);
    case 'memory':
      return plan(durationMs * rand(0.4, 0.95), randInt(1, 8) * 100 + randInt(0, 99), 1);
    case 'tiles':
    case 'beam': {
      if (Math.random() < 0.2) return plan(atEnd, 30000, 1); // still alive at the end
      const survived = randInt(3000, 29000);
      return plan(survived, survived, survived / durationMs);
    }
    case 'rail': {
      if (Math.random() < 0.15) {
        const rowsLeft = randInt(5, 40);
        return plan(atEnd, durationMs + rowsLeft * 200, 1 - rowsLeft / 60);
      }
      const time = randInt(24000, 33000);
      return plan(time, time, 1);
    }
    case 'slide': {
      const shot = () => (Math.random() < 0.15 ? 0 : randInt(20, 100));
      return plan(rand(14000, 30000), shot() + shot() + shot(), 1);
    }
    case 'stack': {
      // A miss ends the round for that player (OUT on the stage); some keep stacking until time-up.
      if (Math.random() < 0.25) {
        const blocks = randInt(15, 30);
        return plan(atEnd, blocks * 100 + randInt(0, 99), Math.min(1, blocks / 25));
      }
      const blocks = randInt(3, 20);
      return plan(Math.min(28000, blocks * 1300 + randInt(0, 3000)), blocks * 100 + randInt(0, 99), Math.min(1, blocks / 25));
    }
    case 'maze': {
      if (Math.random() < 0.2) {
        const cellsLeft = randInt(2, 14);
        return plan(atEnd, durationMs + cellsLeft * 500, 0.6);
      }
      const time = randInt(8000, 25000); // measured from the walls hiding, 5 s in
      return plan(5000 + time, time, 1);
    }
    case 'vault': {
      if (Math.random() < 0.2) {
        const tumblersLeft = randInt(1, 3);
        return plan(atEnd, durationMs + tumblersLeft * 5000, 1 - tumblersLeft / 4);
      }
      const time = randInt(9000, 24000);
      return plan(time, time, 1);
    }
    case 'charge': {
      const attempt = () => (Math.random() < 0.3 ? 0 : randInt(20, 90)); // 0 = it blew
      return plan(rand(21000, 25000), attempt() + attempt() + attempt(), 1);
    }
    default:
      return plan(durationMs * rand(0.4, 0.95), randInt(0, 100), 1);
  }
}

// What a bot says on the game channel while it plays, per game. A sender is
// created per round: tick(elapsedMs, say) runs every TICK_MS after go, finish(say) runs
// just before the bot's result goes out. say(data, volatile) sends ['g', ...] and friends.
// A game that has no entry here sends nothing, which is fine for games that do not use
// the channel. Add one next to the game's planRound entry.
const SENDER_TICK_MS = 125; // the kit's ghost rate: 8 a second

const SENDERS = {
  // Last Tile: wander about the grid at running pace; say ['out'] when the plan says the bot fell.
  tiles({ plan, durationMs }) {
    const GX = 12, GY = 100, GW = 336, GH = 476; // the grid, from src/minigames/tiles/logic.ts
    let x = 180, y = 336; // the start tile
    let goal = { x, y };
    const speed = rand(110, 200);
    let out = false;
    return {
      tick(elapsed, say) {
        if (out || elapsed > plan.at) return;
        if (Math.hypot(goal.x - x, goal.y - y) < 6) goal = { x: GX + rand(8, GW - 8), y: GY + rand(8, GH - 8) };
        const d = Math.hypot(goal.x - x, goal.y - y);
        const step = Math.min(d, (speed * SENDER_TICK_MS) / 1000);
        x += ((goal.x - x) / d) * step;
        y += ((goal.y - y) / d) * step;
        say(['g', Math.round(x), Math.round(y)], true);
      },
      finish(say) {
        if (!out && plan.score < durationMs) say(['out'], false);
        out = true;
      },
    };
  },

  // Rail Rush: ghost position is the cart's x in arena units and its distance in tenths of a row.
  rail({ plan }) {
    let lane = 1;
    let nextSwitch = rand(600, 1800);
    let done = false;
    return {
      tick(elapsed, say) {
        if (done || elapsed > plan.at) return;
        if (elapsed > nextSwitch) {
          lane = Math.max(0, Math.min(2, lane + (Math.random() < 0.5 ? -1 : 1)));
          nextSwitch = elapsed + rand(600, 1800);
        }
        const rowsDone = plan.progress * 62 * Math.min(1, elapsed / plan.at);
        say(['g', Math.round(180 + (lane - 1) * 108), Math.round((-2 + rowsDone) * 10)], true);
      },
      finish() {
        done = true;
      },
    };
  },
};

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
    }
  }

  serverNow() {
    return Date.now() + this.offset;
  }
}

class Bot extends Conn {
  constructor(name, isStarter) {
    super(name, { type: 'hello', role: 'player', name, token: randomBytes(12).toString('hex') });
    this.isStarter = isStarter;
    this.handledRound = -1;
    this.game = { batches: 0, items: 0, bytes: 0 }; // what the game channel delivered to this bot
    this.timers = [];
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
        if (this.state.beat.kind === 'lobby' && cur?.isHost) this.send({ type: 'start', ...(opts.playlist ? { playlist: opts.playlist } : {}) });
        this.startScheduled = false;
      }, opts.startAfter);
    }

    if ((beat.kind === 'countdown' || beat.kind === 'live') && state.roundPlayers.includes(this.playerId) && beat.round !== this.handledRound) {
      this.handledRound = beat.round;
      this.playRound(beat);
    }
    if (beat.kind !== 'countdown' && beat.kind !== 'live') this.clearTimers();
  }

  clearTimers() {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }

  playRound(beat) {
    this.clearTimers();
    const goLocal = beat.goAt - this.offset;
    const { at, score, progress } = planRound(beat.game, beat.durationMs);
    const round = beat.round;
    const say = (data, volatile) => this.send({ type: 'game', round, data, ...(volatile ? { volatile: true } : {}) });
    const sender = SENDERS[beat.game]?.({ plan: { at, score, progress }, durationMs: beat.durationMs });
    const chatter = () => {
      sender.tick(Date.now() - goLocal, say);
      this.timers.push(setTimeout(chatter, SENDER_TICK_MS));
    };
    const tick = () => {
      const elapsed = Date.now() - goLocal;
      if (elapsed >= at) {
        sender?.finish(say);
        this.send({ type: 'progress', round, value: progress });
        this.send({ type: 'result', round, score });
        return;
      }
      if (elapsed > 0) this.send({ type: 'progress', round, value: Math.min(progress, (elapsed / at) * progress) });
      this.timers.push(setTimeout(tick, 250));
    };
    this.timers.push(setTimeout(tick, Math.max(0, goLocal - Date.now())));
    if (sender) this.timers.push(setTimeout(chatter, Math.max(0, goLocal - Date.now())));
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
