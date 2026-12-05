// Penalty Save on the stage: the goal face-on, every player's keeper in front view diving where and when they
// dived (from the stream), the ball, and the shootout board from the same books as the phones. All of it comes
// from the seed, ctx.now() and the stream, so a stage that reloads mid-round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld, windowOf, type StageKeeper, type StageRow } from './draw';
import { KEEPER, SHOTS, ShootoutBook, buildRound, resultSpec, runStart, shotNumberAt } from './logic';

declare global {
  interface Window {
    __footballStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const plans = buildRound(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const shoot = new ShootoutBook();
  ctx.onMessage((m) => {
    book.push(m);
    shoot.push(m);
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null, text: r.result?.text ?? '',
    }));
  const status = (): string => `Shot ${shotNumberAt(ctx.now())} of ${SHOTS}`;

  // Where each keeper stands: spread along the line, in player order, so twelve of them can all be seen.
  const homes = ctx.players.map((_, i) => ({
    x: ctx.players.length === 1 ? KEEPER.x : Math.round(84 + (i * (276 - 84)) / (ctx.players.length - 1)),
    y: KEEPER.y,
  }));

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    status,
    banner: () => {
      const since = ctx.now() - runStart(SHOTS - 1);
      return since >= 0 && since < BANNER_MS ? 'LAST PENALTY' : null;
    },
    drawWorld(c, t) {
      const k = windowOf(t);
      const standings = book.standings();
      const leader = standings[0]?.result && standings[0].place === 1 ? standings[0].player.id : null;
      const keepers: StageKeeper[] = ctx.players.map((player, i) => {
        const d = shoot.dive(player.id, k);
        const r = shoot.result(player.id, k);
        return {
          player, dive: d && d.ms <= t + 50 ? d : null, result: r ? { saved: r.saved, quality: r.quality, at: r.at } : null,
          leader: player.id === leader, home: homes[i]!,
        };
      });
      const board: StageRow[] = ctx.players.map((player) => {
        const pips = Array.from({ length: SHOTS }, (_, j) => {
          const r = shoot.result(player.id, j);
          return r ? r.saved : null;
        });
        const res = book.get(player.id);
        return { player, pips, leader: player.id === leader, text: res ? `${res.text}` : '--' };
      });
      drawStageWorld(c, { t, plans, keepers, board });
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__footballStage = debug;
  return {
    destroy() {
      if (window.__footballStage === debug) delete window.__footballStage;
      view.destroy();
    },
    status,
  };
}
