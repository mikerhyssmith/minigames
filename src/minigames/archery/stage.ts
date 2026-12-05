// Archery on the stage: a giant face with every arrow in its shooter's colour and initial (the current end bright,
// earlier ends checkered), arrows flying in for half a second after each result, and below it the shooting line with
// every archer drawing and releasing, and the leaderboard from the same ResultBook as the phones. All of it comes
// from the seed, ctx.now() and the stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld } from './draw';
import { ARROWS, ArrowBook, LandingFeed, arrowAt, buildRound, resultSpec, windowStart } from './logic';

declare global {
  interface Window {
    __archeryStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const round = buildRound(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const arrows = new ArrowBook();
  const feed = new LandingFeed((m) => book.push(m));

  ctx.onMessage((m) => {
    arrows.push(m);
    feed.add(m);
  });

  const rows = (): RivalRow[] => {
    feed.drain(ctx.now());
    return book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null, text: r.result?.text ?? '',
    }));
  };
  // The last arrow is announced in the header, not over the face: the face is what the room is watching.
  const status = (): string => {
    const k = arrowAt(Math.max(0, ctx.now()));
    const since = ctx.now() - windowStart(ARROWS - 1);
    return since >= 0 && since < BANNER_MS ? `LAST ARROW (${ARROWS} of ${ARROWS})` : `Arrow ${k + 1} of ${ARROWS}`;
  };

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    status,
    drawWorld(c, t) {
      drawStageWorld(c, {
        t,
        round,
        archers: ctx.players.map((player) => {
          const p = arrows.pose(player.id, t);
          return { player, anim: p.anim, t: p.t, arrows: arrows.arrowsOf(player.id) };
        }),
      });
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__archeryStage = debug;
  return {
    destroy() {
      if (window.__archeryStage === debug) delete window.__archeryStage;
      view.destroy();
    },
    status,
  };
}
