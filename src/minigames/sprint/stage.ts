// 100 Metres on the stage: the broadcast side view. Every runner in a lane across the world area, at the distance
// their phone says (from the ghost messages, poses from their codes), the clock above, and the board beside it from
// the same ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads
// draws the same.

import type { MinigamePlayer, StageContext, StageViewInstance } from '../types';
import { GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawCharacter, drawHead, panel, rect, shadow, teamRamp, text } from '../pixel';
import { isCharacterId } from '../../shared/characters';
import { DURATION_MS, POSE, POSE_ANIM, TRACK_M, boardEntry, resultSpec, type PoseCode } from './logic';
import { cycleMs, runAnim } from './draw';

declare global {
  interface Window {
    __sprintStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

type C = CanvasRenderingContext2D;

export const STAGE_WORLD = { w: 212, h: 172 };
const X0 = 30;                    // the start line, px: left of it every lane has its head
const PX_PER_M = 1.5;
const BAND_H = 24;                // the stands above the track: the clock
const RAIL_H = 6;

const xOf = (d: number): number => Math.round(X0 + d * PX_PER_M);
const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const seen = new Map<string, { code: PoseCode; d: number }>();
  const speed = new Map<string, { t: number; d: number; v: number }>(); // a runner's speed from their places, for the lean and the lines

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[2] === 'number') ghosts.push(m.from, m.at, d[2], typeof d[1] === 'number' ? d[1] : 0, typeof d[3] === 'number' ? d[3] : undefined);
    else book.push(m);
  });

  // What a runner is doing at stage time t: place and pose (until GO everyone is crouched in the blocks).
  const runner = (p: MinigamePlayer, t: number): { d: number; code: PoseCode } => {
    if (t <= 0) return { d: 0, code: POSE.set };
    const g = ghosts.pose(p.id, t);
    const r = g ? { d: g.x / 10, code: (g.s !== undefined && POSE_ANIM[g.s] ? g.s : POSE.run) as PoseCode } : seen.get(p.id) ?? { d: 0, code: POSE.set as PoseCode };
    seen.set(p.id, r);
    return r;
  };

  const rows = (): RivalRow[] => {
    const t = ctx.now();
    return ctx.players.map((p) => {
      const done = book.get(p.id)?.score ?? null;
      const over = t >= DURATION_MS;
      const e = t <= 0 ? { score: null, text: '', tentative: false } : boardEntry(done, runner(p, t).d, t, over);
      return { id: p.id, name: p.name, colour: p.colour, character: p.character, score: e.score, text: e.text, ...(e.tentative ? { tentative: true } : {}) };
    });
  };
  const status = (): string => '100 metres';

  const n = ctx.players.length;
  const laneTop = BAND_H + 2;
  const laneBottom = STAGE_WORLD.h - RAIL_H;
  const pitch = Math.max(8, Math.min(22, Math.floor((laneBottom - laneTop) / Math.max(1, n))));
  const big = n <= 6;
  const feetOf = (lane: number): number => laneTop + pitch * (lane + 1) - 3;

  function drawWorld(c: C, t: number): void {
    rect(c, 0, 0, STAGE_WORLD.w, BAND_H, PAL.navy);
    for (let y = 3; y < BAND_H; y += 6) rect(c, 0, y, STAGE_WORLD.w, 1, PAL.indigo);
    panel(c, 2, 3, 64, 16, { raised: true });
    const clock = t <= 0 ? '--' : secs(Math.min(t, 99000));
    text(c, clock, 62, 7, { align: 'right', colour: PAL.white });
    // the track
    rect(c, 0, laneTop - 1, STAGE_WORLD.w, laneBottom - laneTop + 2, PAL.track);
    for (let l = 0; l <= n; l++) rect(c, 0, laneTop + pitch * l, STAGE_WORLD.w, 1, PAL.snow);
    rect(c, xOf(0) - 1, laneTop, 2, laneBottom - laneTop, PAL.snow);
    for (let y = laneTop, i = 0; y < laneBottom; y += 2, i++) {
      rect(c, xOf(TRACK_M), y, 2, 2, i % 2 === 0 ? PAL.white : PAL.ink);
      rect(c, xOf(TRACK_M) + 2, y, 2, 2, i % 2 === 0 ? PAL.ink : PAL.white);
    }
    rect(c, 0, laneBottom, STAGE_WORLD.w, RAIL_H, PAL.navy);
    // every lane's head, left of the start line
    ctx.players.forEach((p, i) => {
      const y = laneTop + pitch * i + Math.floor((pitch - 10) / 2);
      if (isCharacterId(p.character)) drawHead(c, 3, y, { character: p.character, colour: p.colour });
      else rect(c, 3, y + 2, 8, 6, teamRamp(p.colour).mid);
    });
    // the tape, until the first runner has broken it
    const first = ctx.players.some((p) => runner(p, t).d >= TRACK_M);
    if (!first) for (let y = laneTop; y < laneBottom; y += 3) rect(c, xOf(TRACK_M) + 4, y, 1, 2, y % 6 === 0 ? PAL.pink : PAL.white);
    // runners
    ctx.players.forEach((p, i) => {
      const r = runner(p, t);
      const x = xOf(Math.min(r.d, TRACK_M + 12));
      // speed from their places: the last second's worth, smoothed
      const prev = speed.get(p.id);
      let v = prev?.v ?? 0;
      if (!prev || t - prev.t >= 120) {
        if (prev && t > prev.t) v = v * 0.5 + 0.5 * Math.max(0, (r.d - prev.d) / ((t - prev.t) / 1000));
        speed.set(p.id, { t, d: r.d, v });
      }
      if (r.code === POSE.run && v > 3) {
        const n = Math.min(4, Math.floor(v / 2.5));
        const len = Math.round(3 + v * 1.2);
        for (let k = 0; k < n; k++) rect(c, x - 8 - len - ((k * 7 + Math.floor(t / 40) * 3) % 9), feetOf(i) - 4 - k * 4, len, 1, k % 2 ? PAL.lavender : PAL.white);
      }
      const lean = v >= 8 ? 2 : v >= 4.5 ? 1 : 0;
      const anim = r.code === POSE.run ? runAnim(lean) : POSE_ANIM[r.code] ?? 'idle';
      shadow(c, x, feetOf(i) + 1, big ? 14 : 8);
      drawCharacter(c, x, feetOf(i), { character: p.character as never, colour: p.colour, anim, t: r.code === POSE.run ? cycleMs(r.d) : t, view: 'side', size: big ? 'normal' : 'far' });
    });
  }

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    tieWithin: 'text',
    status,
    drawWorld,
  });

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__sprintStage = debug;
  return {
    destroy() {
      if (window.__sprintStage === debug) delete window.__sprintStage;
      view.destroy();
    },
    status,
  };
}
