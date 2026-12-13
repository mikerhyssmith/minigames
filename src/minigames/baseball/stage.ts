// Home Run Derby on the stage: the stadium from above with every ball flying out in its batter's colour, and the
// leaderboard (home runs, pitches left) from the same ResultBook as the phones. All of it comes from ctx.now() and the
// stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld, type StageHit } from './draw';
import { HitBook, PITCHES, buildRound, hrOf, pitchAt, resultSpec } from './logic';

declare global {
  interface Window {
    __baseballStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

// Home runs under HR, pitches left under LEFT.
export const boardText = (hr: number, left: number): string => `${String(hr).padStart(2)}${String(left).padStart(6)}`;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const book = new ResultBook(ctx.players, resultSpec);
  const hits = new HitBook();
  const round = buildRound(ctx.seed);

  ctx.onMessage((m) => {
    book.push(m);
    hits.push(m);
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null,
      text: r.result ? boardText(hrOf(r.result.score), PITCHES - (r.result.attempts ?? 0)) : boardText(0, PITCHES),
    }));
  const status = (): string => `Pitch ${Math.max(0, pitchAt(round, ctx.now())) + 1} of ${PITCHES}`;

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    header: 'HR  LEFT',
    rows,
    status,
    drawWorld(c, t) {
      const all: StageHit[] = [];
      for (const player of ctx.players) for (const h of hits.of(player.id)) if (h.feet > 0) all.push({ ...h, player });
      drawStageWorld(c, t, all);
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__baseballStage = debug;
  return {
    destroy() {
      if (window.__baseballStage === debug) delete window.__baseballStage;
      view.destroy();
    },
    status,
  };
}
