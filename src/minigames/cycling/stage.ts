// Bike Race on the stage: the whole course side-on as one long track, all three laps end to end, with the bends marked
// in red (banked up, deeper and steeper the tighter), a banner at each lap line and every rider as their head on it,
// the leader ringed. The order is on the board from the same ResultBook as the phones. All of it comes from the seed,
// ctx.now() and the stream, so a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawHead, rect } from '../pixel';
import { LAPS, DURATION_MS, buildTrack, parseResult, resultSpec, riderRow } from './logic';
import { BANK, bendColours } from './draw';

declare global {
  interface Window {
    __cyclingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

export const STAGE_WORLD = { w: 212, h: 172 };
const X0 = 10;
const X1 = 202;
const WALL_TOP = 34;
const TOP = 64;      // the track's top edge
const BOT = 134;
const LANES = 4;
const BANK_K = 0.5;  // the stage draws the banking half as tall

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const track = buildTrack(ctx.seed);
  const len = track.len;
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const dropAt = new Map<string, number>();
  const lastD = new Map<string, number>(); // laps, from the newest ghost heard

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
    laps: number;
    crashed: boolean;
    finished: boolean;
    score: number | null;
  }
  const riders = (t: number): Rider[] =>
    ctx.players.map((player) => {
      const r = book.get(player.id);
      const g = ghosts.pose(player.id, t);
      if (g) lastD.set(player.id, g.y / 1000);
      const finished = !!r && r.score <= DURATION_MS;
      const laps = finished ? LAPS : r ? Math.max(lastD.get(player.id) ?? 0, 0) : g ? g.y / 1000 : lastD.get(player.id) ?? 0;
      return { id: player.id, player, laps, crashed: (g?.s ?? 0) === 1, finished, score: r?.score ?? null };
    });

  const rows = (): RivalRow[] =>
    riders(ctx.now()).map((r) => {
      const row = riderRow(book.get(r.id), r.laps);
      return { id: r.id, name: r.player.name, colour: r.player.colour, character: r.player.character, score: row.score, text: row.text, tentative: row.tentative };
    });

  const status = (): string => {
    const rs = riders(ctx.now());
    if (rs.length > 0 && rs.every((r) => r.score !== null)) return 'Finished';
    const lead = Math.max(0, ...rs.map((r) => r.laps));
    return `Lap ${Math.min(LAPS, Math.floor(lead) + 1)} of ${LAPS}`;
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
      const total = LAPS * len;
      const px = (d: number): number => X0 + (d / total) * (X1 - X0);
      // the wall, then the strip of track with the bends on it, lap after lap
      rect(c, 0, WALL_TOP, STAGE_WORLD.w, TOP - WALL_TOP, PAL.navy);
      rect(c, 0, TOP - 2, STAGE_WORLD.w, 2, PAL.woodD);
      rect(c, X0, TOP, X1 - X0, BOT - TOP, PAL.wood);
      rect(c, X0, BOT, X1 - X0, 2, PAL.woodD);
      for (let lap = 0; lap < LAPS; lap++) {
        for (const b of track.bends) {
          const x0 = Math.round(px(lap * len + b.from));
          const x1 = Math.round(px(lap * len + b.to));
          const col = bendColours(b.level);
          const h = Math.round(BANK[b.level] * BANK_K);
          rect(c, x0, TOP - h, x1 - x0, h, col.face);
          rect(c, x0, TOP - h - 1, x1 - x0, 1, PAL.white);
          rect(c, x0, TOP, x1 - x0, BOT - TOP, col.top);
          for (let x = x0; x < x1; x += 4) {
            rect(c, x, BOT, 2, 2, PAL.bad);
            rect(c, x + 2, BOT, 2, 2, PAL.white);
          }
        }
      }
      // the banner at each lap line, the finish last
      for (let k = 0; k <= LAPS; k++) {
        const x = Math.round(px(k * len)) - (k === LAPS ? 2 : 0);
        for (let y = TOP; y < BOT; y += 2) rect(c, x, y, 2, 2, (y / 2) % 2 === 0 ? PAL.ink : PAL.snow);
        rect(c, x, WALL_TOP + 2, 2, TOP - WALL_TOP - 2, PAL.snow);
        rect(c, x + 2, WALL_TOP + 2, 8, 5, k === LAPS ? PAL.yellow : PAL.white);
      }
      // the riders: finished ones at the line, the rest by distance, neighbours in different lanes so nobody hides
      const rs = riders(t).map((r) => ({ r, x: px(r.finished ? total : Math.min(total, r.laps * len)) })).sort((a, b) => b.x - a.x);
      for (let i = rs.length - 1; i >= 0; i--) {
        const { r, x } = rs[i]!;
        const y = TOP + 3 + (i % LANES) * 16;
        if (r.crashed && Math.floor(t / 90) % 2 === 1) continue;
        if (i === 0 && rs.length > 1 && r.laps > 0) rect(c, Math.round(x) - 6, y - 1, 12, 12, PAL.yellow);
        drawHead(c, Math.round(x) - 5, y, { character: r.player.character as never, colour: r.player.colour });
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
