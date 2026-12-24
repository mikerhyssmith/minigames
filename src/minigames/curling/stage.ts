// Curling on the stage: the house large and top-down, every player's stones from their latest result in their
// colours with their initials, stones on their way from the ghost messages, the guard from the seed, and the leaderboard from the same ResultBook as the phones. All of it comes from the seed, ctx.now() and
// the stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld } from './draw';
import { BUTTON, HOUSE_REACH, HouseBook, POP_MS, buildRound, parseChange, parseThrow, resultSpec, trajectory, trajectoryAt, type Point } from './logic';

declare global {
  interface Window {
    __curlingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

// Up to this many players, every stone of everyone's is on the big screen with its number; with more, the leader's
// every stone and each other player's best, or the house could not be read.
const ALL_STONES_PLAYERS = 3;

// The stone closest to the button that touches the house (at most one).
function bestOf(stones: Point[]): Point[] {
  let best: Point | null = null;
  let bd = HOUSE_REACH;
  for (const p of stones) {
    const d = Math.hypot(p.x - BUTTON.x, p.y - BUTTON.y);
    if (d < bd) {
      bd = d;
      best = p;
    }
  }
  return best ? [best] : [];
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const round = buildRound(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const houses = new HouseBook();
  const replays = new Map<string, { path: Point[]; at: number }>();
  const changes = new Map<string, { list: Array<Point & { delta: number }>; at: number }>(); // the last throw that changed a number

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 't') {
      const pull = parseThrow(d);
      if (pull) replays.set(m.from, { path: trajectory(round, pull), at: m.at });
    } else if (d[0] === 'r') {
      book.push(m);
      houses.push(m);
    } else if (d[0] === 'k') {
      changes.set(m.from, { list: parseChange(d), at: m.at });
    }
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? 0, text: r.result?.text ?? '0', // a player who has not thrown yet is on 0
    }));

  // Stones in the house so far, over every player.
  const status = (): string => `${ctx.players.reduce((n, p) => n + houses.stones(p.id).length, 0)} stones in play`;

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    status,
    drawWorld(c, t) {
      // The leader's every stone, and the best stone of everyone else: twelve players stay readable.
      const leader = rows().reduce<RivalRow | null>((a, r) => (r.score !== null && r.score > 0 && (!a || r.score > (a.score ?? -1)) ? r : a), null);
      const players = ctx.players.map((player) => {
        const r = replays.get(player.id);
        const pose = r ? trajectoryAt(r.path, t - r.at) : null;
        const all = houses.stones(player.id);
        const isLeader = !!leader && leader.id === player.id;
        const stones = isLeader || ctx.players.length <= ALL_STONES_PLAYERS ? all : bestOf(all);
        return { player, stones, total: isLeader ? (leader!.score ?? 0) : 0, leader: isLeader, at: houses.updatedAt(player.id), moving: pose ? { x: pose.x, y: pose.y } : null };
      });
      const pops = ctx.players.flatMap((who) => {
        const ch = changes.get(who.id);
        const age = ch ? t - ch.at : -1;
        return ch && age >= 0 && age < POP_MS ? ch.list.map((p) => ({ ...p, age, who })) : [];
      });
      drawStageWorld(c, { t, round, players, guard: true, pops });
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__curlingStage = debug;
  return {
    destroy() {
      if (window.__curlingStage === debug) delete window.__curlingStage;
      view.destroy();
    },
    status,
  };
}
