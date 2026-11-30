// Crossfire on the stage: the floor from above with every dodger moving, every
// warning circle and its detonation, and a roster that marks the gunner and
// shows IN or OUT. It reads only the seed, the players, the clock and the
// stream (the kit's stage helper draws the avatars from the ghost messages), so
// after a stage reload it is right once the replay has arrived and dodgers
// reappear as their next positions come in.

import './stage.css';
import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook } from '../kit';
import { mountArenaStage } from '../kit/stageview';
import { BURST_MS, drawBurst, drawFloor, drawStrike } from './draw';
import { OUT_TAG, applyMessage, newRound } from './logic';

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

  const off = ctx.onMessage((m) => {
    const d = m.data;
    if (Array.isArray(d) && d[0] === 'g') { // 'g' is the kit's ghost tag
      const [, x, y] = d;
      if (typeof x === 'number' && typeof y === 'number') book.push(m.from, m.at, x, y);
    }
    const a = applyMessage(round, { from: m.from, at: m.at, data: m.data }, ctx.durationMs);
    if (a.kind === 'out') {
      // Where the dodger was when their message was stamped (the book looks 150 ms behind the time it is given).
      const pose = book.pose(a.id, m.at + GHOST_DELAY_MS);
      if (pose) bursts.push({ x: pose.x, y: pose.y, at: m.at, colour: colours.get(a.id) ?? '#fff' });
    }
  });

  const view = mountArenaStage(container, ctx, {
    focus: { x: 8, y: 98, w: 344, h: 440 },
    avatarRadius: 16,
    outTag: OUT_TAG,
    drawBoard(c, t) {
      drawFloor(c);
      for (const s of round.strikes) if (t >= s.at) drawStrike(c, s, t);
      for (const b of bursts) drawBurst(c, b.x, b.y, b.colour, (t - b.at) / BURST_MS);
    },
  });

  // The kit's roster lists every player as IN or OUT; the gunner is neither,
  // so mark that row, keep it on top, and keep it out of the IN/OUT colours.
  const decorate = (): void => {
    const row = container.querySelector<HTMLElement>(`.as-row[data-player="${CSS.escape(round.gunnerId)}"]`);
    if (!row || row.classList.contains('cf-gunner')) return;
    row.classList.add('cf-gunner');
    const tag = row.querySelector<HTMLElement>('.as-tag');
    if (tag) tag.textContent = 'GUNNER';
  };
  const list = container.querySelector('.as-roster');
  const mo = new MutationObserver(decorate);
  if (list) mo.observe(list, { childList: true });
  decorate();

  return {
    destroy() {
      mo.disconnect();
      off();
      view.destroy();
    },
  };
}
