// Crossfire on the stage: the floor from above with every dodger moving, every
// warning circle and its detonation, and a roster that marks the gunner and
// shows IN or OUT. It reads only the seed, the players, the clock and the
// stream (the kit's stage helper draws the avatars from the ghost messages), so
// after a stage reload it is right once the replay has arrived and dodgers
// reappear as their next positions come in.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GHOST_TAG, GhostBook } from '../kit';
import { mountArenaStage } from '../kit/stageview';
import { BURST_MS, drawBurst, drawFloor, drawStrike } from './draw';
import { OUT_TAG, applyMessage, dodgersInText, newRound } from './logic';

interface Burst {
  x: number;
  y: number;
  at: number;
  colour: string;
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const round = newRound(ctx.seed, ctx.players);
  const book = new GhostBook(); // my own copy of the positions, to place a burst where a dodger fell
  const colours = new Map(ctx.players.map((p) => [p.id, p.colour]));
  const bursts: Burst[] = [];
  const outAts: number[] = []; // when each dodger's out message was stamped

  const off = ctx.onMessage((m) => {
    const d = m.data;
    if (Array.isArray(d) && d[0] === GHOST_TAG) {
      const [, x, y] = d;
      if (typeof x === 'number' && typeof y === 'number') book.push(m.from, m.at, x, y);
    }
    const a = applyMessage(round, { from: m.from, at: m.at, data: m.data }, ctx.durationMs);
    if (a.kind === 'out') {
      outAts.push(m.at);
      // Where the dodger was when their message was stamped (the book looks 150 ms behind the time it is given).
      const pose = book.pose(a.id, m.at + GHOST_DELAY_MS);
      if (pose) bursts.push({ x: pose.x, y: pose.y, at: m.at, colour: colours.get(a.id) ?? '#fff' });
    }
  });

  const view = mountArenaStage(container, ctx, {
    // Just the floor (20, 108, 320 x 420) and a 6 u rim: the arena box is as tall as the stage's
    // live area allows, so the less of the 360 x 640 arena it shows the bigger the floor is.
    focus: { x: 14, y: 102, w: 332, h: 432 },
    avatarRadius: 16,
    outTag: OUT_TAG,
    roles: { [round.gunnerId]: { label: 'GUNNER' } }, // neither IN nor OUT: the row sits on top and wears a tag
    drawBoard(c, t) {
      drawFloor(c);
      for (const s of round.strikes) if (t >= s.at) drawStrike(c, s, t);
      for (const b of bursts) drawBurst(c, b.x, b.y, b.colour, (t - b.at) / BURST_MS);
    },
  });

  return {
    // The header's count: dodgers still in, as the roster shows them (a fall counts when it is drawn).
    status: () => dodgersInText(round.dodgerIds.length, outAts, ctx.now() - GHOST_DELAY_MS),
    destroy() {
      off();
      view.destroy();
    },
  };
}
