// Last Tile on the stage: the board from above, tiles flashing and dropping on
// the seeded schedule, every avatar moving, and the roster. All of it comes from
// the seed, the clock and the channel (the kit's stage helper does the rest).

import type { StageContext, StageViewInstance } from '../types';
import { mountArenaStage } from '../kit/stageview';
import { drawBoard } from './draw';
import { buildBoard, OUT_TAG } from './logic';

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const board = buildBoard(ctx.seed);
  return mountArenaStage(container, ctx, {
    // The grid with a little margin; the rest of the 360 x 640 arena is only HUD on the phone.
    focus: { x: 2, y: 90, w: 356, h: 496 },
    avatarRadius: 18,
    outTag: OUT_TAG,
    drawBoard: (c, t) => drawBoard(c, board, t),
  });
}
