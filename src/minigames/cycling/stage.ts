// Keirin on the stage: the velodrome from above with every rider as their head going round at their distance, the
// derny as a marker until the bell, a finish-cam strip underneath with the leading six as figures, the bell, and the
// leaderboard from the same ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a
// stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawCharacter, drawHead, circle, dither, rect, tag, teamRamp, text } from '../pixel';
import {
  BELL_M, DURATION_MS, LIMIT_MS, LAP_M, RACE_M, buildPacer, parseProgress, gapText, stageRow, pacerPosAt, parseResult, pedalTime, poseName,
  resultSpec, resultText, FLAG_PRESSED,
} from './logic';

declare global {
  interface Window {
    __cyclingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;
export const STAGE_WORLD = { w: 212, h: 172 };

// The oval: two half circles joined by straights, in px. The centre line has radius R; riders spread over the width.
const CX1 = 56;
const CX2 = 156;
const CY = 56;
const R = 41;
const HALF = 9;        // half the track width
const STRAIGHT = CX2 - CX1;
const PERIM = 2 * STRAIGHT + 2 * Math.PI * R;
const CAM_Y = 116;
const CAM_FEET = 166;
const CAM_PX_PER_M = 5; // gaps scaled up: a 0.2 s gap (about 3 m) is 15 px
const CAM_ROW_FEET = [150, 158, 166] as const;
const CAM_SEP = 17;    // px: the least space between two riders on the finish cam // three depth rows, far to near

// The point on the oval for a distance `s` px along the centre line from the finish line (bottom middle), going
// anticlockwise on screen, pushed `off` px outwards.
export function ovalPoint(s: number, off: number): { x: number; y: number } {
  let p = ((s % PERIM) + PERIM) % PERIM;
  const half = STRAIGHT / 2;
  if (p < half) return { x: (CX1 + CX2) / 2 + p, y: CY + R + off };
  p -= half;
  const arc = Math.PI * R;
  if (p < arc) {
    const th = p / R;
    return { x: CX2 + (R + off) * Math.sin(th), y: CY + (R + off) * Math.cos(th) };
  }
  p -= arc;
  if (p < STRAIGHT) return { x: CX2 - p, y: CY - R - off };
  p -= STRAIGHT;
  if (p < arc) {
    const th = p / R;
    return { x: CX1 - (R + off) * Math.sin(th), y: CY - (R + off) * Math.cos(th) };
  }
  p -= arc;
  return { x: CX1 + p, y: CY + R + off };
}

export const lapPx = (metres: number): number => (metres / LAP_M) * PERIM;

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const pacer = buildPacer(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const dropAt = new Map<string, number>();
  const lastD = new Map<string, number>();
  const lastRaw = new Map<string, number>(); // the newest ghost distance heard, in decimetres
  const projOf = new Map<string, number>();  // each rider's own projection from their 'p' message, in 100 ms
  const movedAt = new Map<string, number>(); // the stream time that distance last changed
  const pressed = new Set<string>();         // riders seen holding (a ghost's pose, or the flag in their 'p')

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[1] as number, d[2], typeof d[3] === 'number' ? d[3] : undefined);
      if (lastRaw.get(m.from) !== d[2]) movedAt.set(m.from, m.at);
      if (typeof d[3] === 'number' && d[3] > 0) pressed.add(m.from);
      lastRaw.set(m.from, d[2]);
    } else if (parseProgress(d) !== null) {
      projOf.set(m.from, parseProgress(d)!.proj); // what that rider's own phone projects: the stage shows the same number
      if ((parseProgress(d)!.flags & FLAG_PRESSED) !== 0) pressed.add(m.from);
    } else if (parseResult(d) !== null) {
      book.push(m);
      dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
    }
  });

  interface Rider {
    id: string;
    player: (typeof ctx.players)[number];
    d: number;          // metres
    code: number;
    finished: boolean;
    score: number | null;
  }
  const riders = (t: number): Rider[] =>
    ctx.players.map((player) => {
      const r = book.get(player.id);
      const g = ghosts.pose(player.id, t);
      if (g) lastD.set(player.id, g.y / 10);
      const d = r ? (r.score <= DURATION_MS ? RACE_M : Math.max(0, RACE_M - (r.score - DURATION_MS) / 20)) : g ? g.y / 10 : lastD.get(player.id) ?? 0;
      return { id: player.id, player, d, code: g?.s ?? 0, finished: !!r && r.score <= DURATION_MS, score: r?.score ?? null };
    });

  const rows = (): RivalRow[] => {
    const t = ctx.now();
    return riders(t).map((r) => {
      const row = stageRow({ result: book.get(r.id) ?? undefined, t, d: r.d, lastRaw: lastRaw.get(r.id), proj: projOf.get(r.id) ?? 0, pacer, pressed: pressed.has(r.id), idleMs: movedAt.has(r.id) ? t - movedAt.get(r.id)! : undefined, order: ctx.players.findIndex((p) => p.id === r.id) });
      return { id: r.id, name: r.player.name, colour: r.player.colour, character: r.player.character, score: row.score, text: row.text, tentative: row.tentative };
    });
  };

  const status = (): string => {
    const t = ctx.now();
    const rs = riders(t);
    if (rs.length > 0 && rs.every((r) => book.get(r.id))) return 'Finished';
    if (t >= pacer.bellMs) return 'Bell lap';
    const lead = Math.max(0, ...rs.map((r) => r.d));
    return lead < LAP_M ? '2 laps to go' : '1 lap to go';
  };

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    tieWithin: 50,
    minNameChars: 5, // the tenths tell a pack apart: a name gives up its sixth letter for them
    status,
    banner: () => {
      const since = ctx.now() - pacer.bellMs;
      return since >= 0 && since < BANNER_MS ? 'BELL' : null;
    },
    drawWorld(c, t) {
      for (const [id, at] of dropAt) {
        if (t >= at) {
          ghosts.drop(id);
          dropAt.delete(id);
        }
      }
      drawOval(c, t, riders(t));
      drawCam(c, t, riders(t));
    },
  });

  type C = CanvasRenderingContext2D;

  function drawOval(c: C, t: number, rs: Rider[]): void {
    rect(c, 0, 0, STAGE_WORLD.w, CAM_Y - 2, PAL.night);
    // the track: an outer stadium in wood, the infield cut out of it
    const outer = R + HALF;
    const inner = R - HALF;
    circle(c, CX1, CY, outer + 1, PAL.ink);
    circle(c, CX2, CY, outer + 1, PAL.ink);
    rect(c, CX1, CY - outer - 1, STRAIGHT, 2 * outer + 3, PAL.ink);
    circle(c, CX1, CY, outer, PAL.wood);
    circle(c, CX2, CY, outer, PAL.wood);
    rect(c, CX1, CY - outer, STRAIGHT, 2 * outer + 1, PAL.wood);
    circle(c, CX1, CY, inner + 1, PAL.woodD);
    circle(c, CX2, CY, inner + 1, PAL.woodD);
    rect(c, CX1, CY - inner - 1, STRAIGHT, 2 * inner + 3, PAL.woodD);
    circle(c, CX1, CY, inner, PAL.grassD);
    circle(c, CX2, CY, inner, PAL.grassD);
    rect(c, CX1, CY - inner, STRAIGHT, 2 * inner + 1, PAL.grassD);
    // the finish line and the bell line (the pacer's second lap ends at the same place)
    const fl = ovalPoint(0, 0);
    for (let k = -HALF; k <= HALF; k += 2) rect(c, fl.x, fl.y + k, 2, 2, (k / 2) % 2 === 0 ? PAL.ink : PAL.snow);
    tag(c, fl.x + 3, CY + outer + 2, 'FINISH', PAL.yellow);

    // the infield: what is happening and what is next
    const bellIn = Math.max(0, pacer.bellMs - t);
    const line1 = t < 0 ? 'KEIRIN' : t < pacer.bellMs ? 'DERNY LEADS' : 'BELL LAP';
    const line2 = t < 0 ? '' : t < pacer.bellMs ? `BELL IN ${Math.ceil(bellIn / 1000)}s` : 'SPRINT TO THE LINE';
    text(c, line1, (CX1 + CX2) / 2, CY - 22, { align: 'center', colour: PAL.white, shadow: true });
    if (line2) text(c, line2, (CX1 + CX2) / 2, CY - 12, { align: 'center', colour: t < pacer.bellMs && bellIn < 3000 ? PAL.yellow : PAL.mist, shadow: true });
    // finished riders park in the infield in the order they finished
    const done = rs.filter((r) => r.finished).sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
    done.forEach((r, i) => {
      const x = 62 + (i % 6) * 14;
      const y = CY + 2 + Math.floor(i / 6) * 14;
      drawHead(c, x, y, { character: r.player.character as never, colour: r.player.colour });
      text(c, String(i + 1), x + 3, y + 11, { colour: i === 0 ? PAL.yellow : PAL.white, shadow: true });
    });
    // the derny, a marker, until the bell
    if (t >= 0 && t < pacer.bellMs) {
      const p = ovalPoint(lapPx(pacerPosAt(pacer, t)), 0);
      rect(c, Math.round(p.x) - 4, Math.round(p.y) - 3, 9, 7, PAL.ink);
      rect(c, Math.round(p.x) - 3, Math.round(p.y) - 2, 7, 5, PAL.yellow);
      text(c, 'D', Math.round(p.x) - 2, Math.round(p.y) - 3, { colour: PAL.ink });
    }
    // the riders still racing: heads, leader last so they are on top; spread over the width of the track
    // Riders within 2 m of the one ahead are spread over the track width (inner, middle, outer by order), so heads do
    // not pile up. The leader is drawn last with a 1 px yellow ring.
    const racing = rs.filter((r) => !r.finished).sort((a, b) => b.d - a.d); // leader first
    const lanes = new Map<string, number>();
    let k = 0;
    racing.forEach((r, i) => {
      k = i > 0 && racing[i - 1]!.d - r.d < 2 ? k + 1 : 0;
      lanes.set(r.id, [0, -6, 6][k % 3]!);
    });
    for (let i = racing.length - 1; i >= 0; i--) {
      const r = racing[i]!;
      const p = ovalPoint(lapPx(r.d), lanes.get(r.id) ?? 0);
      const x = Math.round(p.x) - 5;
      const y = Math.round(p.y) - 5;
      if (i === 0) rect(c, x - 1, y - 1, 12, 12, PAL.yellow);
      drawHead(c, x, y, { character: r.player.character as never, colour: r.player.colour });
    }
    // the bell
    if (t >= pacer.bellMs && t < pacer.bellMs + BANNER_MS) rect(c, 0, 0, 0, 0, PAL.ink);
  }

  function drawCam(c: C, t: number, rs: Rider[]): void {
    const w = STAGE_WORLD.w;
    rect(c, 0, CAM_Y, w, STAGE_WORLD.h - CAM_Y, PAL.night);
    rect(c, 0, CAM_Y, w, 18, PAL.indigo);
    rect(c, 0, CAM_Y, w, 1, PAL.slate);
    dither(c, 0, CAM_Y + 18, w, 4, PAL.indigo, PAL.wood);
    rect(c, 0, CAM_Y + 22, w, STAGE_WORLD.h - CAM_Y - 22, PAL.wood);
    rect(c, 0, CAM_FEET + 3, w, 1, PAL.woodD);
    // the order: finishers by time, then the road by distance
    const order = rs.slice().sort((a, b) => {
      if (a.finished !== b.finished) return a.finished ? -1 : 1;
      if (a.finished) return (a.score ?? 0) - (b.score ?? 0);
      return b.d - a.d;
    }).slice(0, 6);
    if (order.length === 0) return;
    const lead = Math.max(...rs.filter((r) => !r.finished).map((r) => r.d), 0);
    const camD = Math.min(RACE_M - 10, Math.max(lead, order[0]!.finished ? RACE_M : 0));
    const X0 = 150;
    const lineX = Math.round(X0 + (RACE_M - camD) * CAM_PX_PER_M);
    if (lineX < w + 4) {
      for (let y = CAM_Y + 19; y < CAM_FEET + 4; y += 2) {
        for (let k = 0; k < 2; k++) rect(c, lineX + k * 2, y, 2, 2, ((y - CAM_Y) / 2 + k) % 2 === 0 ? PAL.ink : PAL.snow);
      }
    }
    const placed = order.map((r, i) => {
      let d = r.d;
      if (r.finished) {
        const tau = Math.max(0, (t - (r.score ?? 0)) / 1000);
        d = RACE_M + Math.max(0, Math.min(9, 16 * tau - 3 * tau * tau));
      }
      return { r, i, d };
    });
    // the leader is on the near row, the next on the middle one, then the far one, and round again; far rows first
    const rowOf = (i: number): number => 2 - (i % 3);
    placed.sort((a, b) => rowOf(a.i) - rowOf(b.i) || b.i - a.i);
    // each rider is told apart: no two closer than CAM_SEP px along the line, in the order of the finish cam (the leader keeps
    // their true place, the rest are pushed back only as far as they have to be)
    const byOrder = placed.slice().sort((a, b) => a.i - b.i);
    const xs = new Map<number, number>();
    byOrder.forEach(({ i, d }, k) => {
      const raw = Math.round(X0 + (d - camD) * CAM_PX_PER_M) - 9;
      xs.set(i, k === 0 ? raw : Math.min(raw, xs.get(byOrder[k - 1]!.i)! - CAM_SEP));
    });
    for (const { r, i, d } of placed) {
      void d;
      const x = xs.get(i)!;
      const y = CAM_ROW_FEET[rowOf(i)]!;
      if (x < -20 || x > w + 20) continue;
      drawCharacter(c, x, y, {
        character: r.player.character as never, colour: r.player.colour,
        anim: r.finished ? 'bikeArmsUp' : poseName(r.code), t: r.finished ? Math.max(0, t - (r.score ?? 0)) : pedalTime(d), view: 'side',
      });
      // the initial sits inside the frame, left of the rear wheel and clear of the border
      const ramp = teamRamp(r.player.colour);
      rect(c, x - 9, y - 9, 8, 8, ramp.dark);
      text(c, (Array.from(r.player.name.trim())[0] ?? '?').toUpperCase(), x - 7, y - 8, { colour: PAL.white });
    }
    // the caption last, so nothing covers it
    tag(c, 2, CAM_Y + 2, 'FINISH CAM: TOP SIX', PAL.navy);
    void BELL_M;
    void resultText;
    void gapText;
  }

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
