// How a bot plays a round: shared by the bots that join over the network (scripts/bots.mjs) and those on the
// practice page (src/practice), so there is one set of opponents. No I/O here. In the page's build,
// vite.config.ts swaps game-logic.mjs for src/practice/game-logic.ts.
import { loadLogic } from './game-logic.mjs';

// The rules of Fuse, Crossfire and Power Struggle, from the games' own logic.ts, so the bots play the
// same game the phones do.
const { fuse: FUSE, crossfire: CROSS, power: POWER } = await loadLogic();

export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));

// What one bot does in one round: submit `score` at `at` ms after go, having
// reached `progress` (0..1) by then. Scales and directions follow
// docs/minigames.md and meta.ts. Survival games submit when the bot goes out,
// not at the end, so the stage's OUT view can be watched.
function planRound(game, durationMs, player) {
  if (player?.plan) return player.plan(durationMs, { rand, randInt });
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

// Plays one round for one bot. `player` is the game's file in scripts/bot-players, if it has one; now() is
// the room's clock (as goAt is) and send() takes the messages a phone would send.
export function playRound({ player, game, round, seed, ids, me, goAt, durationMs, now, send }) {
  const timers = new Set();
  const later = (fn, ms) => {
    const t = setTimeout(() => {
      timers.delete(t);
      fn();
    }, ms);
    timers.add(t);
  };
  const elapsedNow = () => now() - goAt;
  const { at, score, progress, ...rest } = planRound(game, durationMs, player);
  const say = (data, volatile) => send({ type: 'game', round, data, ...(volatile ? { volatile: true } : {}) });
  let ended = false;
  // The bot's result goes out once: at the planned time, or earlier if its sender says it is done
  // (a dodger who is out, a gunner with every dodger out, a team that won).
  const end = (finalScore, finalProgress) => {
    if (ended) return;
    ended = true;
    sender?.finish?.(say);
    send({ type: 'progress', round, value: finalProgress });
    send({ type: 'result', round, score: finalScore });
  };
  const sender = (player?.sender ?? SENDERS[game])?.({ plan: { at, score, progress, ...rest }, durationMs, seed, ids: ids.slice(), me, goAt, now: elapsedNow, end });
  const chatter = () => {
    if (ended) return;
    sender.tick(elapsedNow(), say);
    later(chatter, SENDER_TICK_MS);
  };
  const tick = () => {
    if (ended) return;
    const elapsed = elapsedNow();
    if (elapsed >= at) {
      const r = sender?.result?.();
      end(r?.score ?? score, r?.progress ?? progress);
      return;
    }
    if (elapsed > 0) send({ type: 'progress', round, value: Math.min(progress, (elapsed / at) * progress) });
    later(tick, 250);
  };
  const wait = Math.max(0, goAt - now());
  later(tick, wait);
  if (sender) later(chatter, wait);
  return {
    receive(items) {
      if (!ended) sender?.receive?.(items);
    },
    stop() {
      ended = true;
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    },
  };
}
