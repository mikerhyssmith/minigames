// Sunday Roast on the big screen: the kitchen side-on, a strip of floor each, and the cook at the far end.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { GhostBook } from '../kit/ghosts';
import { ICON, PAL, drawCharacter, rect, text } from '../pixel';
import { TIMED_H, SHOW_W, label, mountShow } from '../animals/show';
import { MODES, TRIP, cookAt, makeShift, scoreShort, there } from './logic';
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
  const score = (id: string): number => told.get(id) ?? scoreShort(spot.get(id) ?? 0);
  // Who is there, the first first.
  const home = () => ctx.players.filter((p) => there(score(p.id))).sort((a, b) => score(a.id) - score(b.id));
  const over = (): boolean => ctx.now() >= ctx.durationMs;

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__roastStage',
    score,
    lowest: true,
    status: () => {
      const b = cookAt(shift, Math.max(0, ctx.now()));
      const first = home()[0];
      return over() ? 'Dinner time!' : b.kind === 'look' ? 'FREEZE!' : first ? `${first.name} got there first!` : 'Shhh...';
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
        const done = there(score(p.id));
        const mode = done ? 'done' : MODES[g?.s ?? 0] ?? 'still';
        const x = DOOR_X + (COUNTER_X - DOOR_X) * (done ? 1 : (g?.x ?? spot.get(p.id) ?? 0) / TRIP);
        const back = mode === 'seen' && (g?.x ?? 0) > (spot.get(p.id) ?? 0) + 1; // still running
        drawCharacter(c, x, y, {
          character: p.character as CharacterId, colour: p.colour, facing: back ? 'left' : 'right',
          anim: done ? 'cheer' : back || mode === 'creep' ? 'run' : mode === 'seen' ? 'slump' : 'idle', t: mode === 'creep' ? t / 2 : back || done ? t : 0,
          size: n > 7 ? 'far' : 'normal',
        });
        if (done) drumstick(c, x - 12, y - (n > 7 ? 10 : 18));
        if (mode === 'seen') text(c, '!', x + 8, y - 16, { colour: PAL.bad, scale: 2, shadow: true });
      });
      // Names and times over everything, so a tall neighbour hides neither.
      ctx.players.forEach((p, i) => {
        const y = Math.round(top + i * pitch);
        // A full room is faces only, in three columns, so none covers another.
        if (pitch < 13) label(c, p, 12 + (i % 3) * 14, y - 11, 13);
        else label(c, p, 26, y - 11, 50);
      });
      home().forEach((p, place) => {
        const i = ctx.players.indexOf(p);
        const y = Math.round(top + i * pitch) - 9;
        const tx = COUNTER_X + 13 + (pitch < 13 ? (i % 2) * 32 : 0);
        text(c, `${place === 0 ? ICON.crown : ''}${(score(p.id) / 1000).toFixed(1)}`, tx, y, { colour: place === 0 ? PAL.yellow : PAL.white, shadow: true });
      });
      if (beat.kind === 'look' && now >= 0 && !over()) for (const r of [[0, 0, SHOW_W, 2], [0, TIMED_H - 2, SHOW_W, 2], [0, 0, 2, TIMED_H], [SHOW_W - 2, 0, 2, TIMED_H]] as const) rect(c, r[0], r[1], r[2], r[3], PAL.bad);
    },
  });
}
