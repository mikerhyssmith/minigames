// Chop Chop on the big screen: a board for every cook, the same vegetables coming along all of them at once,
// each cut as that player cut it.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { PAL, drawCharacter, drawHead, rect, text } from '../pixel';
import { kitchen } from '../cooking/kitchen';
import { TIMED_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { Board, type Chop, makeMenu } from './logic';
import { type Arm, type Lane, cleaver, produce } from './draw';

const SPEED = 0.09;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const menu = makeMenu(ctx.seed);
  const boards = new Map(ctx.players.map((p) => [p.id, new Board(menu.lines)]));
  const shown = new Map<string, Chop & { at: number }>(); // each knife's last chop, and when it got here
  const handed = new Map<string, number>();
  ctx.onMessage((m) => {
    if (!Array.isArray(m.data) || typeof m.data[1] !== 'number') return;
    const [tag, n] = m.data as [string, number];
    if (tag === 's') handed.set(m.from, n);
    const board = boards.get(m.from);
    if (tag === 'c' && board) shown.set(m.from, { ...board.chop(n), at: m.at });
  });
  const score = (id: string): number => handed.get(id) ?? boards.get(id)?.score() ?? 0;

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__chopStage',
    score,
    status: () => leader(ctx.players, score) || 'Chop to the beat',
    draw(c, now) {
      const n = ctx.players.length;
      const cols = n > 4 ? 2 : 1;
      const rows = Math.ceil(n / cols);
      const high = Math.min(56, Math.floor(TIMED_H / rows));
      const wide = SHOW_W / cols;
      const t = Math.max(0, now);
      kitchen(c, SHOW_W, TIMED_H, 0);
      ctx.players.forEach((p, i) => {
        const x = (i % cols) * wide;
        const y = Math.floor((TIMED_H - rows * high) / 2) + Math.floor(i / cols) * high;
        const big = cols === 1 && high >= 33;
        const info = big ? 66 : 42;
        // The hand hangs below the board, so the board sits high in its row.
        const half = Math.min(19, Math.floor((high - (cols === 1 ? 16 : 8)) / 2));
        const mid = y + half + 2;
        const centre = y + Math.floor(high / 2);
        const arm: Arm = cols === 1 ? [2, 5, 4] : [1, 3, 2];
        const from = x + info;
        const lane: Lane = { down: false, blade: from + (cols === 1 ? 62 : 34), mid, k: half / 22, speed: SPEED, from, to: x + wide - 3 };
        const chop = shown.get(p.id);
        const since = chop ? now - chop.at : -1;
        rect(c, from - 1, mid - half - 1, lane.to - from + 3, half * 2 + 3, chop?.kind === 'stray' && since < 260 ? PAL.bad : PAL.ink);
        rect(c, from, mid - half, lane.to - from + 1, half * 2 + 1, PAL.skin1);
        produce(c, lane, menu.vegs, boards.get(p.id)!, t);
        cleaver(c, lane, half, p.colour, since, chop?.kind ?? null, arm);
        const pct = `${Math.round(score(p.id) / 10)}%`;
        const who = { character: p.character as CharacterId, colour: p.colour };
        rect(c, x + 1, y + 1, info - 3, high - 2, PAL.navy);
        if (big) {
          drawCharacter(c, x + 13, y + high - 3, { ...who, view: 'front', anim: since >= 0 && since < 300 && chop?.kind !== 'stray' ? 'cheer' : 'idle', t: since >= 0 && since < 300 ? since : t });
          text(c, p.name.slice(0, 6), x + 25, centre - 10, { shadow: true });
          text(c, pct, x + 25, centre + 2, { colour: PAL.yellow, shadow: true });
        } else if (high >= 20) {
          label(c, p, x + 20, y + 2, 36);
          text(c, pct, x + 20, y + 13, { align: 'center', colour: PAL.yellow, shadow: true });
        } else {
          drawHead(c, x + 3, centre - 5, who);
          text(c, pct, x + 39, centre - 3, { align: 'right', colour: PAL.yellow, shadow: true });
        }
      });
    },
  });
}
