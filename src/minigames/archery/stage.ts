// Archery on the stage: one big drifting target (at the starting speed: each phone's own target speeds up with its
// player's score, which the stage does not follow) with every arrow stuck in it in its shooter's colour, arrows flying
// in for 0.4 s after each result, and below it the shooting line with every archer, and the leaderboard from the same
// ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads in the
// middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld } from './draw';
import { ArrowBook, LandingFeed, buildRound, resultSpec } from './logic';

declare global {
  interface Window {
    __archeryStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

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
  // How many arrows are in the target so far.
  const status = (): string => `${ctx.players.reduce((n, p) => n + arrows.landed(p.id, ctx.now()).length, 0)} arrows`;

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
