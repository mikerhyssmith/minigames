// Good Boy on the big screen: the whole class sitting, the same throw coming at every one of them at once, and
// each catching, biting or missing as it did on its phone.

import type { StageContext, StageViewInstance } from '../types';
import type { CharacterId } from '../../shared/characters';
import { PAL, text } from '../pixel';
import { TIMED_H, SHOW_W, label, leader, mountShow } from '../animals/show';
import { DIRS, airborne, judge, makeThrows, meetAt, FOOLED, HELD, worth } from './logic';
import { type Leap, type Seat, room, scene, verdict, word } from './draw';

// Where player i of n sits. Up to three are drawn big; five or more take two rows.
export function seatOf(i: number, n: number): { seat: Seat; width: number } {
  const perRow = n > 4 ? Math.ceil(n / 2) : n;
  const row = Math.floor(i / perRow);
  const inRow = row === 0 ? perRow : n - perRow;
  const width = (SHOW_W - 4) / perRow;
  const x = Math.round(SHOW_W / 2 + ((i % perRow) - (inRow - 1) / 2) * width);
  if (n <= 3) return { width, seat: { x, y: 117, k: 2, b: 2, from: Math.min(110, width / 2), spot: 36, top: 122, over: 76 } };
  if (n === 4) return { width, seat: { x, y: 112, k: 1, b: 2, from: width / 2, spot: 27, top: 104, over: 50 } };
  return { width, seat: { x, y: 52 + row * 66, k: 1, b: 1, from: Math.min(46, width / 2 + 8), spot: 17, top: 54, over: 36 } };
}

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const throws = makeThrows(ctx.seed);
  const totals = new Map<string, number>();
  const leaps = new Map<string, Leap[]>(ctx.players.map((p) => [p.id, []]));
  ctx.onMessage((m) => {
    if (!Array.isArray(m.data) || m.data[0] !== 'r') return;
    const [, index, d, total] = m.data as unknown[];
    if (typeof total === 'number') totals.set(m.from, total);
    const th = throws[index as number];
    const mine = leaps.get(m.from);
    if (!th || !mine) return;
    const dir = DIRS[d as number];
    const t = m.at;
    if (!dir) {
      mine.push({ th, kind: 'held', dir: null, t: th.end, meet: th.end, points: HELD });
      return;
    }
    const kind = judge(th, dir);
    const points = kind === 'catch' ? worth(th, t) : kind === 'bite' ? -FOOLED : 0;
    mine.push({ th, kind, dir, t, meet: meetAt(th, Math.min(t, th.end)), points });
  });
  const score = (id: string): number => totals.get(id) ?? 0;
  const red = (now: number): boolean => airborne(throws, now).some((th) => !th.treat);

  return mountShow(container, ctx, {
    h: TIMED_H,
    debug: '__goodboyStage',
    score,
    status: () => (red(ctx.now()) ? 'LEAVE IT!' : leader(ctx.players, score) || 'Catch the bones'),
    draw(c, now) {
      const n = ctx.players.length;
      const floor = n > 4 ? 40 : 96;
      room(c, SHOW_W, TIMED_H, floor, { x: 4, y: floor + 8, w: SHOW_W - 8, h: TIMED_H - floor - 10 }, red(now));
      ctx.players.forEach((p, i) => {
        const { seat, width } = seatOf(i, n);
        const mine = leaps.get(p.id) ?? [];
        label(c, p, seat.x - 10, seat.y + 2, Math.max(13, width - 28));
        text(c, String(score(p.id)), seat.x + width / 2 - 2, seat.y + 5, { align: 'right', colour: PAL.yellow, shadow: true });
        scene(c, seat, { character: p.character as CharacterId, colour: p.colour }, throws, mine, now);
        const said = verdict(mine, now);
        if (said) word(c, said, seat.x, seat.y - (seat.k === 2 ? 76 : 40), n <= 3 ? 2 : 1);
      });
    },
  });
}
