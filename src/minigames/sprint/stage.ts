// 100 Metres on the stage: the broadcast side view. Every lane runs across the world area, every runner at the
// distance their phone says (from the ghost messages, poses from their codes), the race clock above, and after each
// race a photo-finish strip with the places for 3 s. Rows are totals over finished races, from the same ResultBook
// as the phones. All of it comes from the seed, ctx.now() and the stream, so a stage that reloads draws the same.

import type { MinigamePlayer, StageContext, StageViewInstance } from '../types';
import { GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawCharacter, drawHead, line, panel, rect, shadow, tag, teamRamp, text, textWidth } from '../pixel';
import { isCharacterId } from '../../shared/characters';
import {
  FINAL_BANNER_MS, PAR_RACE_MS, POSE, POSE_ANIM, RACES, RaceBook, TRACK_M, buildSchedule, liveScore, parDistance, resultSpec, raceAt,
  type PoseCode,
} from './logic';

declare global {
  interface Window {
    __sprintStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

type C = CanvasRenderingContext2D;

export const STAGE_WORLD = { w: 212, h: 172 };
const X0 = 30;                    // the start line, px: left of it every lane has its graphic (head and initial)
const PX_PER_M = 1.5;
const BAND_H = 32;                // the stands above the track: clock and photo finish
const RAIL_H = 11;
const STRIP_MS = 3000;
const BANNER_MS = FINAL_BANNER_MS;

const xOf = (d: number): number => Math.round(X0 + d * PX_PER_M);
const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
const secs = (ms: number): string => (Math.max(0, ms) / 1000).toFixed(2);

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const sched = buildSchedule(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const races = new RaceBook();
  const ghosts = new GhostBook();
  // When the last result of each race came in (server time), and how many.
  const heard = Array.from({ length: RACES }, () => ({ n: 0, at: 0 }));
  const seen = new Map<string, { code: PoseCode; since: number; d: number }>();

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[2], typeof d[1] === 'number' ? d[1] : 0, typeof d[3] === 'number' ? d[3] : undefined);
    } else if (d[0] === 'f') {
      book.push(m);
      if (races.push(m)) {
        const r = typeof d[1] === 'number' ? d[1] - 1 : -1;
        if (r >= 0 && r < RACES) {
          heard[r]!.n++;
          heard[r]!.at = Math.max(heard[r]!.at, m.at);
        }
      }
    }
  });

  const totalBefore = (id: string, k: number): number | null => {
    let n = 0;
    for (let i = 0; i < k; i++) {
      const ms = races.time(id, i);
      if (ms === null) return null;
      n += ms;
    }
    return n;
  };
  // During a race the board is live: finished totals plus this race as it stands (from the ghosts), `52 m` for a
  // runner still running and, for one who has finished, the running total (race 1: the race time, which is the total). Once everyone is in, or the cut-off has gone,
  // it is the book again: the same totals the phones and the server have.
  const rows = (): RivalRow[] => {
    const t = ctx.now();
    const k = raceAt(t);
    const sc = sched[k]!;
    const live = t >= sc.gun + 300 && t < sc.cutoff + 300 && races.count(k) < ctx.players.length;
    if (!live) {
      return book.standings().map((r) => ({
        id: r.player.id, name: r.player.name, colour: r.player.colour, character: r.player.character,
        score: r.result?.score ?? null, text: r.result?.text ?? '',
      }));
    }
    return ctx.players.map((p) => {
      const before = totalBefore(p.id, k);
      const done = races.time(p.id, k);
      let score: number | null = null;
      let label = '--';
      let running = false; // still on the track: the text is metres, not a score, so it never ties on text
      if (before !== null) {
        if (done !== null) {
          score = before + done;
          label = k > 0 ? secs(score) : secs(done); // from race 2 on a finished runner shows the running total, so the board is the standing
        } else {
          const g = ghosts.pose(p.id, t);
          if (g) {
            score = liveScore(before, t - sc.gun, g.x / 10);
            label = `${Math.min(99, Math.floor(g.x / 10))} m`;
            running = true;
          }
        }
      }
      return { id: p.id, name: p.name, colour: p.colour, character: p.character, score, text: label, ...(running ? { tentative: true } : {}) };
    });
  };
  const status = (): string => `Race ${raceAt(ctx.now()) + 1} of ${RACES}`;

  const n = ctx.players.length;
  const lanes = n + 1; // the par runner is the furthest lane
  const laneTop = BAND_H + 2;
  const laneBottom = STAGE_WORLD.h - RAIL_H;
  const pitch = Math.max(8, Math.min(22, Math.floor((laneBottom - laneTop) / lanes)));
  const big = n <= 6;
  const feetOf = (lane: number): number => laneTop + pitch * (lane + 1) - 3;

  // What a runner is doing at stage time t: place and pose (before the gun everyone is in the blocks).
  const runner = (p: MinigamePlayer, t: number): { d: number; code: PoseCode; animT: number } => {
    const k = raceAt(t);
    const sc = sched[k]!;
    let d = 0;
    let code: PoseCode;
    if (t < sc.gun) {
      code = t < sc.set ? POSE.marks : POSE.set;
    } else {
      const g = ghosts.pose(p.id, t);
      if (g) {
        d = g.x / 10;
        code = (g.s !== undefined && g.s >= 0 && g.s <= 8 ? g.s : POSE.run) as PoseCode;
      } else {
        const last = seen.get(p.id);
        d = last?.d ?? 0;
        code = last?.code ?? POSE.set;
      }
    }
    let r = seen.get(p.id);
    if (!r || r.code !== code) seen.set(p.id, (r = { code, since: t, d }));
    r.d = d;
    return { d, code, animT: code === POSE.run ? d * 70 : Math.max(0, t - r.since) };
  };

  const finishBox = (c: C, x: number): void => {
    const y0 = laneTop;
    for (let y = y0, i = 0; y < laneBottom; y += 2, i++) {
      rect(c, x, y, 2, 2, i % 2 === 0 ? PAL.white : PAL.ink);
      rect(c, x + 2, y, 2, 2, i % 2 === 0 ? PAL.ink : PAL.white);
    }
  };

  // The photo finish of the race whose strip is up at stage time t, if any.
  const stripRace = (t: number): number | null => {
    for (let k = RACES - 1; k >= 0; k--) {
      const everyone = heard[k]!.n >= n && n > 0;
      const at = everyone ? heard[k]!.at : sched[k]!.cutoff + 300;
      if (heard[k]!.n === 0 && t < sched[k]!.cutoff + 300) continue;
      if (t >= at && t < Math.min(at + STRIP_MS, k < RACES - 1 ? sched[k + 1]!.start + 1500 : Infinity)) return k;
    }
    return null;
  };

  function drawStrip(c: C, k: number): void {
    const places = races.places(k);
    panel(c, 2, 1, STAGE_WORLD.w - 4, BAND_H - 2);
    text(c, `PHOTO FINISH  RACE ${k + 1}`, 8, 4, { colour: PAL.yellow });
    const shown = places.slice(0, 8);
    shown.forEach((p, i) => {
      const pl = ctx.players.find((q) => q.id === p.id);
      if (!pl) return;
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = 4 + col * 51;
      const y = 14 + row * 9;
      text(c, String(i + 1), x, y + 1, { colour: i === 0 ? PAL.yellow : PAL.white });
      if (isCharacterId(pl.character)) drawHead(c, x + 6, y - 1, { character: pl.character, colour: pl.colour });
      text(c, (p.ms / 1000).toFixed(2), x + 17, y + 1, { colour: i === 0 ? PAL.yellow : PAL.white });
    });
  }

  function drawWorld(c: C, t: number): void {
    const k = raceAt(t);
    const sc = sched[k]!;
    const final = k === RACES - 1;
    // stands and clock band
    rect(c, 0, 0, STAGE_WORLD.w, BAND_H, final ? PAL.indigo : PAL.navy);
    for (let y = 3; y < BAND_H; y += 6) rect(c, 0, y, STAGE_WORLD.w, 1, final ? PAL.slate : PAL.indigo);
    tag(c, xOf(TRACK_M) - 14, BAND_H - 10, 'FINISH', PAL.yellow);
    const strip = stripRace(t);
    if (strip !== null) drawStrip(c, strip);
    else {
      panel(c, 2, 2, 120, 16, { raised: true });
      const since = t - sc.gun;
      const clock = since < 0 ? '--' : secs(Math.min(since, 60000));
      text(c, `RACE ${k + 1}`, 8, 6, { colour: PAL.mist });
      text(c, 'TIME', 52, 6, { colour: PAL.mist });
      text(c, clock, 116, 6, { align: 'right', colour: PAL.white, scale: 1 });
      const word = t < sc.set ? 'ON YOUR MARKS' : t < sc.gun ? 'SET' : since < 700 ? 'GO!' : '';
      if (word) text(c, word, 130, 6, { colour: word === 'GO!' ? PAL.good : PAL.yellow });
    }
    // track
    rect(c, 0, laneTop - 1, STAGE_WORLD.w, laneBottom - laneTop + 2, PAL.track);
    for (let l = 0; l <= lanes; l++) rect(c, 0, laneTop + pitch * l, STAGE_WORLD.w, 1, PAL.snow);
    rect(c, xOf(0) - 1, laneTop, 2, laneBottom - laneTop, PAL.snow);
    finishBox(c, xOf(TRACK_M));
    rect(c, 0, laneBottom, STAGE_WORLD.w, RAIL_H, PAL.navy);
    for (let m = 0; m <= TRACK_M; m += 10) {
      const x = xOf(m);
      const lab = String(m);
      const w = textWidth(lab) + 4;
      rect(c, x - Math.floor(w / 2), laneBottom + 2, w, 8, m === TRACK_M ? PAL.yellow : PAL.teal);
      text(c, lab, x - Math.floor(textWidth(lab) / 2), laneBottom + 2, { colour: PAL.ink });
    }
    // every lane's graphic, left of the start line: the head and the initial, always visible
    const gfx = (lane: number, label: string, p: MinigamePlayer | null): void => {
      const y = laneTop + pitch * lane + Math.floor((pitch - 10) / 2);
      if (p && isCharacterId(p.character)) drawHead(c, 3, y, { character: p.character, colour: p.colour });
      else rect(c, 3, y + 2, 8, 6, PAL.slate);
      text(c, label, 16, y + 2, { colour: p ? teamRamp(p.colour).mid : PAL.mist });
    };
    gfx(0, 'P', null);
    ctx.players.forEach((p, i) => gfx(i + 1, initial(p), p));
    // runners, furthest lane first; the par runner is lane 0
    const size = big ? 'normal' : 'far';
    const pd = t < sc.gun ? 0 : Math.min(parDistance(t - sc.gun), TRACK_M + 10);
    const parCode: PoseCode = t < sc.set ? POSE.marks : t < sc.gun ? POSE.set : pd >= TRACK_M ? POSE.idle : POSE.run;
    const px = xOf(pd);
    shadow(c, px, feetOf(0) + 1, 8);
    drawCharacter(c, px, feetOf(0), { character: 'npc', colour: PAL.mist, anim: POSE_ANIM[parCode], t: pd * 70, view: 'side', size });
    const tags: Array<{ x: number; y: number; label: string; colour: string }> = [];
    if (big) tags.push({ x: Math.min(STAGE_WORLD.w - textWidth(`PAR ${(PAR_RACE_MS / 1000).toFixed(0)}s`) - 6, px + 10), y: feetOf(0) - 9, label: `PAR ${(PAR_RACE_MS / 1000).toFixed(0)}s`, colour: PAL.mist });
    ctx.players.forEach((p, i) => {
      const lane = i + 1;
      const r = runner(p, t);
      const x = xOf(r.d);
      shadow(c, x, feetOf(lane) + 1, big ? 14 : 8);
      drawCharacter(c, x, feetOf(lane), { character: p.character as never, colour: p.colour, anim: POSE_ANIM[r.code], t: r.animT, view: 'side', size });
      // up to six runners carry their name; beyond that the lane graphic on the left is the name
      // the tag sits beside the runner's feet, in front of them, inside the runner's own lane (never over the lane above or the runner)
      if (big) {
        const label = p.name.slice(0, 8).toUpperCase();
        tags.push({ x: Math.min(STAGE_WORLD.w - textWidth(label) - 6, x + 10), y: feetOf(lane) - 9, label, colour: teamRamp(p.colour).mid });
      }
    });
    const taken: Array<[number, number, number, number]> = [];
    for (const g of tags.reverse()) {
      const w = textWidth(g.label) + 4;
      const box: [number, number, number, number] = [g.x, g.y, g.x + w, g.y + 9];
      if (taken.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1])) continue;
      taken.push(box);
      tag(c, g.x, g.y, g.label, g.colour);
    }
    void line;
  }

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    rows,
    tieWithin: 'text', // rows next to each other that read the same share a place
    header: 'TOTAL',
    status,
    banner: () => {
      const since = ctx.now() - sched[RACES - 1]!.start;
      return since >= 0 && since < BANNER_MS ? 'FINAL' : null;
    },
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
