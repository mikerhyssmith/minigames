// Penalty Kick on the stage: the goal face-on with the keeper swaying, everyone's balls in the air, and each player's
// row of eight pips with their goals. All of it comes from the seed, ctx.now() and the stream, so a stage that
// reloads mid-round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { STAGE_WORLD, drawStageWorld, initialsFor, type StageRow } from './draw';
import { SHOTS, ShotBook, resultSpec } from './logic';

declare global {
  interface Window {
    __footballStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const book = new ResultBook(ctx.players, resultSpec(ctx.seed));
  const shotBook = new ShotBook(ctx.seed);
  ctx.onMessage((m) => {
    book.push(m);
    shotBook.push(m);
  });

  const rows = (): RivalRow[] =>
    book.standings().map((r) => ({
      id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
      score: r.result?.score ?? null, text: r.result?.text ?? '',
    }));
  const tags = initialsFor(ctx.players);
  const status = (): string => `Ball ${Math.min(SHOTS, Math.max(...ctx.players.map((p) => shotBook.shots(p.id).length), 0) + 1)} of ${SHOTS}`;

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: 'higher-wins',
    tieWithin: 'text',
    rows,
    status,
    drawWorld(c, t) {
      const board: StageRow[] = ctx.players.map((player) => {
        const shots = shotBook.shots(player.id);
        return { player, shots, goals: shots.filter((s) => s.outcome === 'goal' && t >= s.crossAt).length, tag: tags.get(player.id) ?? '?' };
      });
      drawStageWorld(c, { seed: ctx.seed, t, board });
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
