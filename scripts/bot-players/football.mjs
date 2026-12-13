// football (Penalty Kick): the bots' entry for this game (scripts/bots.mjs loads every file in this folder).
// A bot takes its eight balls on its own pace: after each ball appears it thinks for a moment, then either reads the
// keeper's lean and aims away from it (a skilled bot, mostly) or aims anywhere in the goal (a bot has no finger: it
// names the ball's target directly, the point a swipe's angle and length would give). Each kick goes out as ['s', k, kt, tx, ty, flight],
// the message src/minigames/football/logic.ts builds; the bot's result is what those rules say. The rules are loaded
// from logic.ts itself (Node 22.18+ strips the types) so there is no copy to drift.

import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { registerHooks } from 'node:module';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
registerHooks({
  resolve(specifier, context, next) {
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && !/\.[a-z]+$/.test(specifier)) {
      try {
        return next(`${specifier}.ts`, context);
      } catch {
        // fall through to the plain specifier
      }
    }
    return next(specifier, context);
  },
});
const L = await import(pathToFileURL(join(root, 'src/minigames/football/logic.ts')).href);

function lcg(seed) {
  let a = (Number(String(seed).replace(/\D/g, '').slice(0, 9)) || 1) >>> 0;
  return () => ((a = (Math.imul(a, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// What a bot's round is worth to the plan: about a third are sharp, the rest middling.
export function plan(durationMs, { rand, randInt }) {
  const skill = rand() < 0.35 ? 0.85 : 0.5;
  return { at: Math.min(durationMs - 600, 22000 + randInt(0, 3000)), score: Math.round(skill * 8) * 10000, progress: 1, skill };
}

export function sender({ plan: p, seed }) {
  const rand = lcg((Number(seed) >>> 0) ^ Math.floor(Math.random() * 1e9));
  const skill = p.skill ?? 0.5;
  const shots = [];
  let ready = L.FIRST_BALL_MS;
  for (let k = 0; k < L.SHOTS; k++) {
    const kt = Math.round(ready + 500 + rand() * 1200);
    const lean = L.keeperAt(seed, kt).dir;
    const clever = rand() < skill;
    // clever: the corner away from his lean, at a mid height; careless: anywhere in the goal, at any height
    const tx = Math.round(clever ? 180 - lean * (78 + rand() * 22) : 180 + (rand() * 2 - 1) * 120);
    const ty = Math.round(L.GOAL.line - (clever ? 0.3 + rand() * 0.3 : rand()) * (L.GOAL.line - L.GOAL.top));
    const flight = L.flightOfSpeed(600 + rand() * 1000);
    const shot = L.resolveShot(seed, k, kt, tx, ty, flight);
    shots.push(shot);
    ready = shot.crossAt + L.NEXT_BALL_MS;
  }
  const sent = new Set();
  const say1 = (k, say) => {
    if (!sent.has(k)) {
      sent.add(k);
      say(L.shotMessage(shots[k]));
    }
  };
  return {
    tick(elapsed, say) {
      for (let k = 0; k < L.SHOTS; k++) if (elapsed >= shots[k].kt) say1(k, say);
    },
    finish(say) {
      for (let k = 0; k < L.SHOTS; k++) say1(k, say);
      say(L.endMessage());
    },
    result() {
      return { score: L.totalOf(shots), progress: 1 };
    },
  };
}
