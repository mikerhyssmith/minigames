// BMX on the stage: the whole course as one long strip of track, a banner at the finish, and every rider as their head
// on it at the place their phone says (from the ghost messages), the leader ringed. The order is on the board from the
// same ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads in the
// middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawHead, rect } from '../pixel';
import { COURSE_PX, DNF_BASE, DURATION_MS, boardEntry, buildCourse, resultSpec } from './logic';

declare global {
  interface Window {
    __cyclingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

export const STAGE_WORLD = { w: 212, h: 172 };
const X0 = 12;
const X1 = 196;
const TOP = 70;
const BOT = 130;
const LANES = 4;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const course = buildCourse(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const dropAt = new Map<string, number>();
  const lastX = new Map<string, number>();

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, typeof d[1] === 'number' ? d[1] : 0, d[2], typeof d[3] === 'number' ? d[3] : undefined);
    } else if (d[0] === 'f') {
      book.push(m);
      dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
    }
  });

  const place = (id: string, t: number): { x: number; crashed: boolean } => {
    const g = ghosts.pose(id, t);
    if (g) lastX.set(id, g.y);
    return { x: lastX.get(id) ?? 0, crashed: (g?.s ?? 0) === 1 };
  };

  const rows = (): RivalRow[] => {
    const t = ctx.now();
    return ctx.players.map((p) => {
      const e = boardEntry(book.get(p.id)?.score ?? null, place(p.id, t).x, t, t >= DURATION_MS);
      return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: e.score, text: e.text, tentative: e.tentative };
    });
  };
  const status = (): string => 'BMX';

  const px = (d: number): number => X0 + (Math.min(d, COURSE_PX) / COURSE_PX) * (X1 - X0);

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    status,
    tieWithin: 50,
    minNameChars: 5,
    drawWorld(c, t) {
      for (const [id, at] of dropAt) {
        if (t >= at) {
          ghosts.drop(id);
          dropAt.delete(id);
        }
      }
      rect(c, 0, 34, STAGE_WORLD.w, TOP - 34, PAL.sky);
      rect(c, 0, TOP - 3, STAGE_WORLD.w, 3, PAL.grassD);
      rect(c, X0, TOP, X1 - X0, BOT - TOP, PAL.dirtD);
      rect(c, X0, TOP, X1 - X0, 2, PAL.dirt);
      // the obstacles, as little marks on the strip
      for (const o of course) {
        const x = Math.round(px(o.x));
        const w = Math.max(2, Math.round((o.w / COURSE_PX) * (X1 - X0)));
        if (o.kind === 'gap') rect(c, x, TOP + 2, w, BOT - TOP - 2, PAL.waterD);
        else rect(c, x, TOP - 4, w, 4, o.kind === 'mound' ? PAL.wood : PAL.leather);
      }
      // the finish
      const fx = Math.round(px(COURSE_PX));
      for (let y = TOP; y < BOT; y += 2) rect(c, fx, y, 2, 2, (y / 2) % 2 === 0 ? PAL.ink : PAL.snow);
      rect(c, fx, 40, 2, TOP - 40, PAL.snow);
      rect(c, fx + 2, 40, 9, 6, PAL.yellow);
      // the riders: finished ones at the line, the rest by distance, in lanes so nobody hides
      const rs = ctx.players
        .map((p) => {
          const r = book.get(p.id);
          const done = !!r && r.score < DNF_BASE;
          const pl = place(p.id, t);
          return { p, x: px(done ? COURSE_PX : pl.x), crashed: pl.crashed };
        })
        .sort((a, b) => b.x - a.x);
      for (let i = rs.length - 1; i >= 0; i--) {
        const { p, x, crashed } = rs[i]!;
        const y = TOP + 6 + (i % LANES) * 14;
        if (crashed && Math.floor(t / 90) % 2 === 1) continue;
        if (i === 0 && rs.length > 1 && x > X0 + 2) rect(c, Math.round(x) - 6, y - 1, 12, 12, PAL.yellow);
        drawHead(c, Math.round(x) - 5, y, { character: p.character as never, colour: p.colour });
      }
    },
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__cyclingStage = debug;
  return {
    destroy() {
      if (window.__cyclingStage === debug) delete window.__cyclingStage;
      view.destroy();
    },
    status,
  };
}
