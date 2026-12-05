// Curling on the stage: the house large and top-down, every player's stones from their latest result in their
// colours with their initials, stones on their way from the ghost messages, the guard from the seed until stone 3
// opens, and the leaderboard from the same ResultBook as the phones. All of it comes from the seed, ctx.now() and
// the stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld } from './draw';
import { HouseBook, STONES, WINDOW_MS, buildRound, resultSpec, stoneAt, windowStart } from './logic';

declare global {
  interface Window {
    __curlingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const round = buildRound(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const houses = new HouseBook();
  const ghosts = new GhostBook();
  const movingSince = new Map<string, number>();
  const dropAt = new Map<string, number>();

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[1] === 'number' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[1], d[2]);
      if (!movingSince.has(m.from)) movingSince.set(m.from, m.at);
    } else if (d[0] === 'r') {
      book.push(m);
      houses.push(m);
      movingSince.delete(m.from);
      dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
    }
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null, text: r.result?.text ?? '',
    }));
  const status = (): string => `Stone ${stoneAt(ctx.now()) + 1} of ${STONES}`;

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    status,
    banner: () => {
      const since = ctx.now() - windowStart(STONES - 1);
      return since >= 0 && since < BANNER_MS ? 'FINAL STONE' : null;
    },
    drawWorld(c, t) {
      for (const [id, at] of dropAt) {
        if (t >= at) {
          ghosts.drop(id);
          dropAt.delete(id);
        }
      }
      drawStageWorld(c, {
        t,
        round,
        // The phones may have moved the guard by stone 3: until it opens it is where the seed says.
        guard: t < 2 * WINDOW_MS,
        players: ctx.players.map((player) => {
          const pose = movingSince.has(player.id) ? ghosts.pose(player.id, t) : null;
          return { player, stones: houses.stones(player.id), moving: pose ? { x: pose.x, y: pose.y } : null };
        }),
      });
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
