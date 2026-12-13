// Bike Race on the stage: the whole road drawn small as a winding ribbon from the start on the left to the finish on the
// right (its bends exaggerated sideways so you can see them), with every rider as their head on it, the leader ringed.
// The order is on the board from the same ResultBook as the phones. All of it comes from the seed, ctx.now() and the
// stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawHead, rect } from '../pixel';
import { DURATION_MS, buildTrack, parseResult, resultSpec, riderRow, roadX } from './logic';

declare global {
  interface Window {
    __cyclingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

export const STAGE_WORLD = { w: 212, h: 172 };
const X0 = 12;
const X1 = 200;
const Y_MID = 112;
const HALF = 4;      // half the ribbon's thickness
const AMP = 46;      // the ribbon's greatest swing from the middle, px

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const track = buildTrack(ctx.seed);
  const len = track.len;
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const dropAt = new Map<string, number>();
  const lastP = new Map<string, number>(); // fraction of the road, from the newest ghost heard
  let xLo = 0;
  let xHi = 0;
  for (let d = 0; d <= len; d += 4) {
    xLo = Math.min(xLo, roadX(track, d));
    xHi = Math.max(xHi, roadX(track, d));
  }
  const xMid = (xLo + xHi) / 2;
  const k = Math.min(0.5, AMP / Math.max(20, (xHi - xLo) / 2));
  const ribbonY = (d: number): number => Y_MID + (roadX(track, d) - xMid) * k;
  const ribbonX = (p: number): number => X0 + p * (X1 - X0);

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[1] as number, d[2], typeof d[3] === 'number' ? d[3] : undefined);
    } else if (parseResult(d) !== null) {
      book.push(m);
      dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
    }
  });

  interface Rider {
    id: string;
    player: (typeof ctx.players)[number];
    p: number;
    crashed: boolean;
    finished: boolean;
    score: number | null;
  }
  const riders = (t: number): Rider[] =>
    ctx.players.map((player) => {
      const r = book.get(player.id);
      const g = ghosts.pose(player.id, t);
      if (g) lastP.set(player.id, Math.min(1, g.y / 1000));
      const finished = !!r && r.score <= DURATION_MS;
      const p = finished ? 1 : lastP.get(player.id) ?? 0;
      return { id: player.id, player, p, crashed: (g?.s ?? 0) === 1, finished, score: r?.score ?? null };
    });

  const rows = (): RivalRow[] =>
    riders(ctx.now()).map((r) => {
      const row = riderRow(book.get(r.id), r.p);
      return { id: r.id, name: r.player.name, colour: r.player.colour, character: r.player.character, score: row.score, text: row.text, tentative: row.tentative };
    });

  const status = (): string => {
    const rs = riders(ctx.now());
    if (rs.length > 0 && rs.every((r) => r.score !== null)) return 'Finished';
    return `${Math.min(99, Math.round(Math.max(0, ...rs.map((r) => r.p)) * 100))}% ridden`;
  };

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
      rect(c, 0, 34, STAGE_WORLD.w, STAGE_WORLD.h - 34, PAL.grass);
      // the ribbon: kerbs, road and the dashed middle, a column at a time
      let prev = ribbonY(0);
      for (let x = X0; x <= X1; x++) {
        const y = ribbonY(((x - X0) / (X1 - X0)) * len);
        const lo = Math.round(Math.min(prev, y));
        const hi = Math.round(Math.max(prev, y));
        prev = y;
        rect(c, x, lo - HALF - 1, 1, hi - lo + 2 * HALF + 3, PAL.snow);
        rect(c, x, lo - HALF, 1, hi - lo + 2 * HALF + 1, PAL.road);
        if (Math.floor((x - X0) / 4) % 2 === 0) rect(c, x, Math.round(y), 1, 1, PAL.mist);
      }
      // the start and the finish
      for (const [p, col] of [[0, PAL.snow], [1, PAL.yellow]] as const) {
        const x = Math.round(ribbonX(p)) - (p === 1 ? 2 : 0);
        const y = Math.round(ribbonY(p * len));
        for (let i = -HALF - 2; i <= HALF + 2; i += 2) rect(c, x, y + i, 2, 2, (i / 2) % 2 === 0 ? PAL.ink : col);
      }
      // the riders: a dot on the road and the head above it, neighbours at different heights so nobody hides
      const rs = riders(t).sort((a, b) => b.p - a.p);
      for (let i = rs.length - 1; i >= 0; i--) {
        const r = rs[i]!;
        const x = Math.round(ribbonX(r.p));
        const y = Math.round(ribbonY(r.p * len));
        if (r.crashed && Math.floor(t / 90) % 2 === 1) continue;
        const hy = y - HALF - 15 - (i % 3) * 11;
        rect(c, x, hy + 10, 1, y - hy - 10, r.player.colour);
        rect(c, x - 2, y - 2, 5, 5, PAL.ink);
        rect(c, x - 1, y - 1, 3, 3, r.player.colour);
        if (i === 0 && rs.length > 1 && r.p > 0) rect(c, x - 6, hy - 1, 12, 12, PAL.yellow);
        drawHead(c, x - 5, hy, { character: r.player.character as never, colour: r.player.colour });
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
