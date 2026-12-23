// Sunday Roast on the big screen: the kitchen side-on, a strip of floor each, and the cook at the far end.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { GhostBook } from '../kit/ghosts';
import { PAL, drawCharacter, rect, text } from '../pixel';
import { TIMED_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { MODES, TRIP, cookAt, makeShift, scoreOf } from './logic';
import { cook, counter, drumstick, floor, roast, wall } from './draw';

const DOOR_X = 62;
const COUNTER_X = 226;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const shift = makeShift(ctx.seed);
  const ghosts = new GhostBook();
  const told = new Map<string, number>(); // the last score each phone sent
  const spot = new Map<string, number>(); // where it last was
  ctx.onMessage((m) => {
    if (!Array.isArray(m.data)) return;
    const [tag, a, b, s] = m.data as unknown[];
    if (typeof a !== 'number') return;
    if (tag === 'g' && typeof b === 'number') {
      ghosts.push(m.from, m.at, a, b, typeof s === 'number' ? s : undefined);
      spot.set(m.from, a);
    } else if (tag === 'r') told.set(m.from, a);
  });
  const bites = (id: string): number => Math.floor((told.get(id) ?? 0) / TRIP);
  const over = (): boolean => ctx.now() >= ctx.durationMs;

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__roastStage',
    score: (id) => told.get(id) ?? scoreOf(0, spot.get(id) ?? 0),
    status: () => {
      const b = cookAt(shift, Math.max(0, ctx.now()));
      return over() ? 'Dinner time!' : b.kind === 'look' ? 'FREEZE!' : leader(ctx.players, bites) || 'Shhh...';
    },
    draw(c, now) {
      const t = Math.max(0, now);
      const beat = cookAt(shift, t);
      wall(c, SHOW_W, 44, beat.kind === 'look');
      floor(c, 0, 44, SHOW_W, TIMED_H - 44);
      const n = ctx.players.length;
      const pitch = Math.min(26, (TIMED_H - 50) / n);
      const top = TIMED_H - 4 - pitch * (n - 1);
      counter(c, COUNTER_X + 10, 40, SHOW_W - COUNTER_X - 10, TIMED_H - 40);
      cook(c, 268, 40, beat, t);
      roast(c, 268, 34);
      ctx.players.forEach((p, i) => {
        const y = Math.round(top + i * pitch);
        rect(c, 0, y, COUNTER_X + 10, 1, PAL.dirtD);
        const g = ghosts.pose(p.id, now);
        const mode = MODES[g?.s ?? 0] ?? 'still';
        const x = DOOR_X + (COUNTER_X - DOOR_X) * ((g?.x ?? spot.get(p.id) ?? 0) / TRIP);
        const home = mode === 'dash' || (mode === 'seen' && (g?.x ?? 0) > 0);
        drawCharacter(c, x, y, {
          character: p.character as CharacterId, colour: p.colour, facing: home ? 'left' : 'right',
          anim: home || mode === 'creep' ? 'run' : mode === 'seen' ? 'slump' : 'idle', t: mode === 'creep' ? t / 2 : home ? t : 0,
          size: n > 7 ? 'far' : 'normal',
        });
        if (mode === 'dash') drumstick(c, x - 12, y - (n > 7 ? 10 : 18));
        if (mode === 'seen') text(c, '!', x + 8, y - 16, { colour: PAL.bad, scale: 2, shadow: true });
      });
      // Names and bites over everything, so a tall neighbour hides neither.
      ctx.players.forEach((p, i) => {
        const y = Math.round(top + i * pitch);
        // A full room is faces only, in three columns, so none covers another.
        if (pitch < 13) label(c, p, 12 + (i % 3) * 14, y - 11, 13);
        else label(c, p, 26, y - 11, 50);
        for (let k = 0; k < bites(p.id); k++) drumstick(c, COUNTER_X + 14 + k * 9, y - 9);
      });
      if (beat.kind === 'look' && now >= 0 && !over()) for (const r of [[0, 0, SHOW_W, 2], [0, TIMED_H - 2, SHOW_W, 2], [0, 0, 2, TIMED_H], [SHOW_W - 2, 0, 2, TIMED_H]] as const) rect(c, r[0], r[1], r[2], r[3], PAL.bad);
    },
  });
}
