// Home Run Derby on the stage: the stadium from above, every ball in play flying out in its batter's colour from the
// stream, home-run callouts (at most three), earlier pitches' marks dithered, and the leaderboard from the same
// ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads in the
// middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld, type StageHit } from './draw';
import { HitBook, PITCHES, hrOf, buildRound, pitchAt, resultSpec, windupStart } from './logic';

declare global {
  interface Window {
    __baseballStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;
// The board reads home runs then feet (the tie-break), in fixed columns under the header: ' 6 2451' under 'HR   FT'.
const boardText = (score: number): string => `${String(hrOf(score)).padStart(2)} ${String(score % 10000).padStart(4)}`;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const round = buildRound(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const hits = new HitBook();

  ctx.onMessage((m) => {
    book.push(m);
    hits.push(m);
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null, text: r.result ? boardText(r.result.score) : '',
    }));
  const status = (): string => `Pitch ${Math.max(1, pitchAt(ctx.now()) + 1)} of ${PITCHES}`;

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    header: 'HR   FT',
    tieWithin: 'text',
    rows,
    status,
    banner: () => {
      const since = ctx.now() - windupStart(PITCHES - 1);
      return since >= 0 && since < BANNER_MS ? 'LAST PITCH' : null;
    },
    drawWorld(c, t) {
      const all: StageHit[] = [];
      for (const player of ctx.players) for (const h of hits.of(player.id)) if (h.feet > 0) all.push({ ...h, player });
      const results: StageHit[] = [];
      for (const player of ctx.players) for (const h of hits.of(player.id)) results.push({ ...h, player });
      drawStageWorld(c, { t, round, hits: all, players: ctx.players, results });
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
