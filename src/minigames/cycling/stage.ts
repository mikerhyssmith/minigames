// Bike Race on the stage: the circuit from above, turned on its side to fill the screen, with every rider as their head
// on it, the leader ringed, and the order on the board from the same ResultBook as the phones. A finished rider
// parks in the infield with their place. All of it comes from the seed, ctx.now() and the stream, so a stage that
// reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawHead, rect, text } from '../pixel';
import { LAPS, DURATION_MS, buildTrack, parseResult, resultSpec, riderRow, trackAt } from './logic';
import { trackLayer, type Fit } from './draw';

declare global {
  interface Window {
    __cyclingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

export const STAGE_WORLD = { w: 212, h: 172 };
const K = 0.84;
// the phone's portrait circuit, turned a quarter so it is wide
const FIT: Fit = { w: STAGE_WORLD.w, h: STAGE_WORLD.h, k: K, at: (x, y) => [106 + (y - 182) * K, 86 + (x - 90) * K] };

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
      c.drawImage(trackLayer(track, FIT), 0, 0);
      const rs = riders(t);
      // finished riders park in the infield in the order they finished, with their place
      rs.filter((r) => r.finished).sort((a, b) => (a.score ?? 0) - (b.score ?? 0)).forEach((r, i) => {
        const x = 70 + (i % 5) * 16;
        const y = 70 + Math.floor(i / 5) * 18;
        drawHead(c, x, y, { character: r.player.character as never, colour: r.player.colour });
        text(c, String(i + 1), x + 3, y + 11, { colour: i === 0 ? PAL.yellow : PAL.white, shadow: true });
      });
      // the riders on the road: the leader last (on top) with a yellow ring, spread over the width when close
      const racing = rs.filter((r) => !r.finished).sort((a, b) => b.laps - a.laps);
      const lanes = new Map<string, number>();
      let k = 0;
      racing.forEach((r, i) => {
        k = i > 0 && (racing[i - 1]!.laps - r.laps) * len < 6 ? k + 1 : 0;
        lanes.set(r.id, [0, -4, 4][k % 3]!);
      });
      for (let i = racing.length - 1; i >= 0; i--) {
        const r = racing[i]!;
        const p = trackAt(track, r.laps * len);
        const [x, y] = FIT.at(p.x - Math.sin(p.h) * (lanes.get(r.id) ?? 0), p.y + Math.cos(p.h) * (lanes.get(r.id) ?? 0));
        if (r.crashed && Math.floor(t / 90) % 2 === 1) continue;
        if (i === 0 && racing.length > 1 && racing[0]!.laps > 0) rect(c, x - 6, y - 6, 12, 12, PAL.yellow);
        drawHead(c, Math.round(x) - 5, Math.round(y) - 5, { character: r.player.character as never, colour: r.player.colour });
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
