// Velodrome on the stage: the race as one long strip of track from the start line to the finish, under a halfway arch and
// a LAST 100 M arch, the crowd thickening towards the flag, and every rider as their head
// on it at the place their phone says (from the ghost messages), the leader ringed. The order is on the board from the
// same ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads in the
// middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawHead, rect, text, textWidth } from '../pixel';
import { crowdAt } from './draw';
import { DNF_BASE, DURATION_MS, HALF_M, LAST_M, RACE_M, boardEntry, resultSpec } from './logic';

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
  const status = (): string => 'VELODROME';

  const px = (d: number): number => X0 + (Math.min(d, RACE_M) / RACE_M) * (X1 - X0);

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
      // the stand behind the track, fuller towards the finish
      const CROWD = [PAL.pink, PAL.lavender, PAL.teal, PAL.slate, PAL.mist, PAL.yellow, PAL.indigo, PAL.blue] as const;
      rect(c, 0, 44, STAGE_WORLD.w, TOP - 44, PAL.navy);
      for (let row = 0; row < 5; row++) {
        for (let x = (row % 2) * 2; x < STAGE_WORLD.w; x += 4) {
          const h = (Math.imul(x * 31 + row * 977 + 5, 2654435761) >>> 0) >>> 8;
          const m = ((x - X0) / (X1 - X0)) * RACE_M;
          if (h % 100 >= crowdAt(m) - (row < 2 ? 40 : 0)) continue; // the back rows fill last
          rect(c, x, 47 + row * 4, 2, 2, PAL.skin1);
          rect(c, x, 49 + row * 4, 2, 2, CROWD[(h >>> 8) % CROWD.length]!);
        }
      }
      rect(c, 0, TOP - 3, STAGE_WORLD.w, 3, PAL.navy);
      rect(c, X0, TOP, X1 - X0, BOT - TOP, PAL.woodD);
      rect(c, X0, TOP, X1 - X0, 2, PAL.wood);
      // the start and the finish, chequered
      const fx = Math.round(px(RACE_M));
      for (const lx of [X0, fx]) {
        for (let y = TOP; y < BOT; y += 2) rect(c, lx, y, 2, 2, (y / 2) % 2 === 0 ? PAL.ink : PAL.snow);
      }
      rect(c, fx, 40, 2, TOP - 40, PAL.snow);
      rect(c, fx + 2, 40, 9, 6, PAL.yellow);
      // the two arches: a line across the track under a banner
      for (const [at, label, face, ink] of [[HALF_M, 'HALF', PAL.yellow, PAL.ink], [RACE_M - LAST_M, `LAST ${LAST_M} M`, PAL.bad, PAL.white]] as const) {
        const ax = Math.round(px(at));
        const w = textWidth(label, 1) + 6;
        for (let y = TOP + 2; y < BOT; y += 4) rect(c, ax, y, 1, 2, face);
        rect(c, ax - Math.round(w / 2), 50, 1, TOP - 50, PAL.silver);
        rect(c, ax - Math.round(w / 2) + w - 1, 50, 1, TOP - 50, PAL.silver);
        rect(c, ax - Math.round(w / 2) - 1, 41, w + 2, 11, PAL.ink);
        rect(c, ax - Math.round(w / 2), 42, w, 9, face);
        text(c, label, ax, 43, { align: 'center', colour: ink });
      }
      // the riders: finished ones at the line, the rest by distance, in lanes so nobody hides
      const rs = ctx.players
        .map((p) => {
          const r = book.get(p.id);
          const done = !!r && r.score < DNF_BASE;
          const pl = place(p.id, t);
          return { p, x: px(done ? RACE_M : pl.x) };
        })
        .sort((a, b) => b.x - a.x);
      for (let i = rs.length - 1; i >= 0; i--) {
        const { p, x } = rs[i]!;
        const y = TOP + 6 + (i % LANES) * 14;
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
