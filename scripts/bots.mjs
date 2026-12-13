// Fake players for testing the room server. Plain Node 22 ESM, no dependencies.
//
//   node scripts/bots.mjs --url http://localhost:8801 [--create | --room CODE] --count 4
//        [--host] [--character ID] [--playlist tiles,beam,rail] [--start-after 2000] [--stage] [--stay] [--emote] [--timeout 300]
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadLogic } from './game-logic.mjs';

// The rules of Fuse, Crossfire and Power Struggle, loaded from the games' own logic.ts so the bots
// play the same game the phones do (scripts/game-logic.mjs).
const { fuse: FUSE, crossfire: CROSS, power: POWER } = await loadLogic();

// The newer games plug in from a file each: scripts/bot-players/<id>.mjs exports plan(durationMs,
// { rand, randInt }) -> { at, score, progress } and, optionally, sender(args) (the same as a SENDERS
// entry). They are looked up before the built-in tables below.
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

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.floor(rand(a, b + 1));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// What one bot does in one round: submit `score` at `at` ms after go, having
// reached `progress` (0..1) by then. Scales and directions follow
// docs/minigames.md and meta.ts. Survival games submit when the bot goes out,
// not at the end, so the stage's OUT view can be watched.
function planRound(game, durationMs) {
  if (BOT_PLAYERS[game]?.plan) return BOT_PLAYERS[game].plan(durationMs, { rand, randInt });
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
    case 'fuse':
    case 'crossfire':
    case 'power':
      // The result comes from the game's rules over the stream (SENDERS), at time-up or earlier.
      return plan(atEnd, 0, 1);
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

// ---- the games that talk to each other ---------------------------------------------------
// These senders keep the game's own state (the games' logic.ts, fed with the stream the server
// relays) and decide what to do from it, so the bots' scores come from the rules and not from a
// plan. A sender may also have receive(items) (the round's channel batches, `at` is the server's
// clock), result() ({ score, progress } at time-up, if it has not ended already) and may call
// ctx.end(score, progress) to hand in its result early, which ends it for good.

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5; // about -1..1, bunched in the middle
const relTo = (goAt) => (it) => ({ from: it.from, at: it.at - goAt, data: it.data });

Object.assign(SENDERS, {
  // Fuse: whoever holds the bomb throws it at a random rival once they have held it a while. The
  // wait is each bot's own habit (0.7 to 3 s), and one in ten freezes and never throws.
  fuse({ seed, ids, me, goAt, durationMs }) {
    const mine = ids.indexOf(me);
    const patience = Math.random() < 0.1 ? Infinity : rand(750, 3000);
    let state = FUSE.createFuse(seed, ids);
    let lastSend = -Infinity;
    return {
      receive(items) {
        for (const it of items) state = FUSE.applyMessage(state, relTo(goAt)(it));
      },
      tick(elapsed, say) {
        const s = FUSE.advance(state, elapsed);
        if (!s.live || s.holder !== mine || elapsed - s.heldSince < patience || elapsed - lastSend < 700) return;
        lastSend = elapsed;
        const rivals = ids.filter((id) => id !== me);
        say([FUSE.THROW_TAG, rivals[Math.floor(Math.random() * rivals.length)]], false);
      },
      finish() {},
      result: () => ({ score: FUSE.scoreOf(FUSE.advance(state, durationMs), mine, durationMs), progress: 1 }),
    };
  },

  // Crossfire. The gunner strikes where a dodger is heading (its last two positions, a little
  // ahead, never exact) as soon as the cooldown lets it. A dodger wanders the floor and, if it
  // notices a circle that has not gone off (most do, after a short reaction), runs out of it at
  // full speed; if it is inside one when it detonates it says ['o', ms] and is out.
  crossfire({ ids, me, seed, goAt, durationMs, end, now }) {
    const D = durationMs;
    const round = CROSS.newRound(seed, ids.map((id) => ({ id })));
    const rel = relTo(goAt);
    if (round.gunnerId === me) {
      const seen = new Map(); // dodger -> its last two positions [{ at, x, y }]
      let sentAt = -Infinity;
      return {
        receive(items) {
          for (const it of items) {
            const m = rel(it);
            CROSS.applyMessage(round, m, D);
            const d = m.data;
            if (Array.isArray(d) && d[0] === 'g' && round.dodgerIds.includes(m.from)) {
              const list = seen.get(m.from) ?? [];
              list.push({ at: m.at, x: d[1], y: d[2] });
              seen.set(m.from, list.slice(-2));
            }
          }
          if (CROSS.allCountedOut(round)) end(CROSS.gunnerScore(round, D), 1);
        },
        tick(elapsed, say) {
          const ready = CROSS.strikeReadyAt(round.lastStrikeAt, sentAt, round.dodgerIds.length);
          if (elapsed < ready + 40) return;
          const alive = round.dodgerIds.filter((id) => !round.out.has(id) && seen.has(id));
          if (alive.length === 0) return;
          const list = seen.get(alive[Math.floor(Math.random() * alive.length)]);
          const last = list[list.length - 1];
          const prev = list[0];
          const dt = Math.max(1, last.at - prev.at);
          const lead = 600 + (elapsed - last.at); // where it will be when the circle goes off, roughly
          const aim = (a, b) => a + ((a - b) / dt) * lead * rand(0.2, 0.6);
          sentAt = elapsed;
          say([CROSS.STRIKE_TAG, Math.round(aim(last.x, prev.x) + gauss() * 25), Math.round(aim(last.y, prev.y) + gauss() * 25)], false);
        },
        finish() {},
        result: () => ({ score: CROSS.gunnerScore(round, D), progress: CROSS.outShare(round) }),
      };
    }
    // a dodger
    const start = CROSS.startPositions(seed, round.dodgerIds)[me];
    const pos = { x: start.x, y: start.y };
    const awareness = rand(0.45, 0.95);
    const speed = rand(60, 140);
    const clampPlay = () => {
      pos.x = Math.min(CROSS.PLAY.x + CROSS.PLAY.w, Math.max(CROSS.PLAY.x, pos.x));
      pos.y = Math.min(CROSS.PLAY.y + CROSS.PLAY.h, Math.max(CROSS.PLAY.y, pos.y));
    };
    let goal = { ...pos };
    const pending = []; // { strike, arrived, notices }
    let last = 0;
    let out = false;
    return {
      receive(items) {
        for (const it of items) {
          const m = rel(it);
          const a = CROSS.applyMessage(round, m, D);
          if (a.kind === 'strike') pending.push({ strike: a.strike, arrived: now(), noticed: Math.random() < awareness ? rand(180, 500) : Infinity, done: false });
        }
      },
      tick(elapsed, say) {
        if (out) return;
        const dt = Math.min(0.25, Math.max(0, (elapsed - last) / 1000));
        last = elapsed;
        // Judge every circle whose time has come, from where I am.
        for (const p of pending) {
          if (p.done || elapsed < CROSS.judgeTime(p.strike, p.arrived)) continue;
          p.done = true;
          if (CROSS.isHit(pos.x, pos.y, p.strike) && !out) {
            out = true;
            const ms = CROSS.survivedMs(CROSS.judgeTime(p.strike, p.arrived), D);
            say([CROSS.OUT_TAG, ms], false);
            end(ms, ms / D);
            return;
          }
        }
        while (pending.length && pending[0].done) pending.shift();
        // Run from the nearest circle I have noticed and am inside (or about to be), else wander.
        const threat = pending.find((p) => !p.done && elapsed - p.arrived >= p.noticed && Math.hypot(pos.x - p.strike.x, pos.y - p.strike.y) < CROSS.STRIKE_R + 18);
        if (threat) {
          const dx = pos.x - threat.strike.x || rand(-1, 1);
          const dy = pos.y - threat.strike.y || rand(-1, 1);
          const d = Math.hypot(dx, dy);
          pos.x += (dx / d) * 215 * dt;
          pos.y += (dy / d) * 215 * dt;
        } else {
          if (Math.hypot(goal.x - pos.x, goal.y - pos.y) < 8) {
            goal = { x: CROSS.PLAY.x + rand(0, CROSS.PLAY.w), y: CROSS.PLAY.y + rand(0, CROSS.PLAY.h) };
          }
          const d = Math.hypot(goal.x - pos.x, goal.y - pos.y);
          const step = Math.min(d, speed * dt);
          pos.x += ((goal.x - pos.x) / d) * step;
          pos.y += ((goal.y - pos.y) / d) * step;
        }
        clampPlay();
        say(['g', Math.round(pos.x), Math.round(pos.y)], true);
      },
      finish() {
        out = true;
      },
      result: () => ({ score: D, progress: 1 }),
    };
  },

  // Power Struggle: each bot taps at its team's pace (drawn from the seed, so the two teams differ,
  // sometimes by a lot and sometimes hardly at all) give or take a fifth, and says its count five
  // times a second. When the meter reaches an end it hands in its result at once.
  power({ ids, me, seed, goAt, durationMs, end }) {
    const D = durationMs;
    const team = POWER.initPower(seed, ids).teamOf[me];
    const paceOf = (t) => 3 + 5 * ((Math.imul(seed ^ (t === 'a' ? 0x9e3779b9 : 0x85ebca6b), 2654435761) >>> 0) / 2 ** 32);
    const rate = paceOf(team) * rand(0.8, 1.2);
    let state = POWER.initPower(seed, ids);
    let taps = 0;
    let lastT = 0;
    let sentAt = 0;
    let sentFinal = false;
    return {
      receive(items) {
        for (const it of items) state = POWER.applyMessage(state, relTo(goAt)(it), D);
        if (state.winner) end(POWER.powerScore(state, me), 1);
      },
      tick(elapsed, say) {
        if (state.winner || elapsed < 0) return;
        taps = Math.min(POWER.TAP_CAP, taps + (rate * Math.max(0, elapsed - lastT)) / 1000);
        lastT = elapsed;
        if (elapsed - sentAt >= POWER.SEND_EVERY_MS && Math.floor(taps) > 0) {
          sentAt = elapsed;
          say([POWER.COUNT_TAG, Math.floor(taps)], false);
        } else if (elapsed >= D - 60 && !sentFinal && elapsed < D) {
          sentFinal = true;
          say([POWER.COUNT_TAG, Math.floor(taps)], false);
        }
      },
      finish() {},
      result: () => ({ score: POWER.powerScore(state, me), progress: POWER.teamShare(state, me) }),
    };
  },
});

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
        if (this.state.beat.kind === 'lobby' && cur?.isHost) this.send({ type: 'start', ...(opts.playlist ? { playlist: opts.playlist } : {}), ...(opts.pack ? { pack: opts.pack } : {}) });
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
    let ended = false;
    // The bot's result goes out once: at the planned time, or earlier if its sender says it is done
    // (a dodger who is out, a gunner with every dodger out, a team that won).
    const end = (finalScore, finalProgress) => {
      if (ended) return;
      ended = true;
      sender?.finish?.(say);
      this.send({ type: 'progress', round, value: finalProgress });
      this.send({ type: 'result', round, score: finalScore });
    };
    const sender = (BOT_PLAYERS[beat.game]?.sender ?? SENDERS[beat.game])?.({
      plan: { at, score, progress },
      durationMs: beat.durationMs,
      seed: beat.seed,
      ids: this.state.roundPlayers.slice(),
      me: this.playerId,
      goAt: beat.goAt,
      now: () => Date.now() - goLocal,
      end,
    });
    this.roundGame = sender?.receive ? { round, receive: (items) => !ended && sender.receive(items) } : null;
    const chatter = () => {
      if (ended) return;
      sender.tick(Date.now() - goLocal, say);
      this.timers.push(setTimeout(chatter, SENDER_TICK_MS));
    };
    const tick = () => {
      if (ended) return;
      const elapsed = Date.now() - goLocal;
      if (elapsed >= at) {
        const r = sender?.result?.();
        end(r?.score ?? score, r?.progress ?? progress);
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
