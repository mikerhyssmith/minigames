// Slalom on the stage: a leader cam (the stretch of course round the leader in the phone's plan view, every skier in
// it as their character in side view with their tracks), a clock, a course strip below with every skier as a dot, and
// the leaderboard from the same ResultBook as the phones. All of it comes from the seed, ctx.now() and the stream, so
// a stage that reloads in the middle of a round draws the same picture.

import type { StageContext, StageViewInstance } from '../types';
import { GHOST_DELAY_MS, GhostBook, ResultBook, mountSportsStage, type RivalRow } from '../kit';
import { PAL, drawCharacter, line, nameTag, panel, rect, shadow, teamRamp, text, textWidth } from '../pixel';
import { SKIER_Y, drawGate, drawNets, drawSnow } from './draw';
import {
  DNF_BASE, boardText, FINAL_GATE, FINISH_D, GATES, MISS_MS, buildCourse, clockBox, snapTies, parseMiss, parseResult, poseView, projectMs, resultSpec,
} from './logic';

declare global {
  interface Window {
    __skiingStage?: { standings(): Array<{ id: string; score: number | null }>; status(): string };
  }
}

const BANNER_MS = 2000;
const FLASH_MS = 1400;
export const STAGE_WORLD = { w: 212, h: 172 };
const CAM_H = 128;
const CAM_Y = 44;       // the leader's row in the cam
const KX = 0.5;
const KY = 0.15;
const OX = 16;          // the slope's left edge in the world
const STRIP_Y = 132;

const initial = (p: { name: string }): string => (Array.from(p.name.trim())[0] ?? '?').toUpperCase();
const fmt = (ms: number): string => (ms / 1000).toFixed(2);

export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const gates = buildCourse(ctx.seed);
  const book = new ResultBook(ctx.players, resultSpec);
  const ghosts = new GhostBook();
  const dropAt = new Map<string, number>();
  const lastPose = new Map<string, { x: number; d: number; code: number }>();
  const misses = new Map<string, number>();
  const flashes: Array<{ id: string; at: number }> = [];
  let finalAt = -1;

  ctx.onMessage((m) => {
    const d = m.data;
    if (!Array.isArray(d)) return;
    if (d[0] === 'g' && typeof d[1] === 'number' && typeof d[2] === 'number') {
      ghosts.push(m.from, m.at, d[1], d[2], typeof d[3] === 'number' ? d[3] : undefined);
    } else if (parseResult(d) !== null) {
      book.push(m);
      dropAt.set(m.from, m.at + GHOST_DELAY_MS + 60);
    } else if (parseMiss(d) !== null) {
      misses.set(m.from, (misses.get(m.from) ?? 0) + 1);
      flashes.push({ id: m.from, at: m.at });
    }
  });

  interface Skier {
    id: string;
    player: (typeof ctx.players)[number];
    x: number;
    d: number;
    code: number;
    finished: boolean;
    score: number | null;
    missed: number;
  }
  const skiers = (t: number): Skier[] =>
    ctx.players.map((player) => {
      const r = book.get(player.id);
      const g = ghosts.pose(player.id, t);
      if (g) lastPose.set(player.id, { x: g.x, d: g.y, code: g.s ?? 0 });
      const last = lastPose.get(player.id);
      const crossed = !!r && r.score < DNF_BASE;
      return {
        id: player.id, player, x: last?.x ?? 180, d: crossed ? FINISH_D : last?.d ?? 0, code: crossed ? 6 : last?.code ?? 4,
        finished: crossed, score: r?.score ?? null, missed: misses.get(player.id) ?? 0,
      };
    });

  const rows = (): RivalRow[] => {
    const t = ctx.now();
    const all = skiers(t);
    const scores = all.map((k) => {
      if (k.score !== null) return { k, score: k.score, text: k.score >= DNF_BASE ? 'DNF' : fmt(k.score), done: true };
      const ms = projectMs(Math.max(0, t), k.d, k.missed);
      return { k, score: ms, text: '', done: false };
    });
    // Skiers within 50 ms of each other are tied: the one that holds the time (the lowest score) is listed first, so the
    // board reads `1 Ben 29.67` then `=1 Dev +0.00`, never the gap above the time.
    const snapped = snapTies(scores.map((x) => ({ score: x.score })), 50).map((x) => x.score);
    const order = scores
      .map((x, i) => ({ x, i, key: snapped[i] ?? Infinity }))
      .sort((p, q) => p.key - q.key || (p.x.score ?? Infinity) - (q.x.score ?? Infinity) || p.i - q.i)
      .map((p) => p.x);
    const texts = boardText(order.map((x) => ({ score: x.score, done: x.done })));
    return order.map((x, i) => ({
      id: x.k.id, name: x.k.player.name, colour: x.k.player.colour, character: x.k.player.character, score: x.score, text: texts[i]!,
      ...(x.done ? {} : { tentative: true }),
    }));
  };

  const leadOf = (rs: Skier[]): Skier | null => rs.reduce<Skier | null>((a, k) => (!a || k.d > a.d ? k : a), null);
  const status = (): string => {
    const t = ctx.now();
    const rs = skiers(t);
    if (rs.length > 0 && rs.every((k) => k.score !== null)) return 'Finished';
    const lead = leadOf(rs);
    const passed = lead ? gates.filter((g) => g.d <= lead.d).length : 0;
    return `Gate ${Math.min(GATES, passed + 1)} of ${GATES}`;
  };

  type C = CanvasRenderingContext2D;
  const sx = (x: number): number => Math.round(OX + x * KX);

  const view = mountSportsStage(container, ctx, {
    world: STAGE_WORLD,
    direction: resultSpec.direction,
    tieWithin: 50,
    minNameChars: 4, // a gap keeps its decimals (+4.35) before a name gets its sixth letter
    rows,
    status,
    banner: () => {
      const lead = leadOf(skiers(ctx.now()));
      if (finalAt < 0 && lead && lead.d >= gates[FINAL_GATE - 1]!.d) finalAt = ctx.now();
      const since = ctx.now() - finalAt;
      return finalAt >= 0 && since >= 0 && since < BANNER_MS ? 'FINAL GATES' : null;
    },
    drawWorld(c, t) {
      for (const [id, at] of dropAt) {
        if (t >= at) {
          ghosts.drop(id);
          dropAt.delete(id);
        }
      }
      const rs = skiers(t);
      drawCam(c, t, rs);
      drawStrip(c, t, rs);
    },
  });

  function drawCam(c: C, t: number, rs: Skier[]): void {
    const lead = leadOf(rs);
    const camD = Math.min(Math.max(0, lead?.d ?? 0), FINISH_D - 40);
    c.save();
    c.beginPath();
    c.rect(0, 0, STAGE_WORLD.w, CAM_H);
    c.clip();
    c.translate(0, CAM_Y - SKIER_Y);
    const y0 = SKIER_Y - CAM_Y;
    rect(c, 0, y0, STAGE_WORLD.w, CAM_H, PAL.night);
    drawSnow(c, camD, y0, y0 + CAM_H, OX, OX + 180, KY);
    drawNets(c, camD, y0, y0 + CAM_H, OX, 180, KY, KX);
    const yAt = (d: number): number => Math.round(SKIER_Y + (d - camD) * KY);
    // the start and the finish line
    if (yAt(0) > y0 - 6) rect(c, OX + 12, yAt(0) - 1, 156, 2, PAL.steel);
    const yf = yAt(FINISH_D);
    if (yf < y0 + CAM_H + 4) for (let x = OX + 10; x < OX + 170; x += 3) for (let k = 0; k < 2; k++) rect(c, x, yf + k * 2, 3, 2, ((x - OX) / 3 + k) % 2 === 0 ? PAL.ink : PAL.white);
    // the gates, the next one for the leader glowing
    const nextIdx = lead ? gates.findIndex((g) => g.d > lead.d) : 0;
    for (let i = gates.length - 1; i >= 0; i--) {
      const g = gates[i]!;
      const y = yAt(g.d);
      if (y < y0 - 6 || y > y0 + CAM_H + 6) continue;
      drawGate(c, g, sx(g.cx - g.gap / 2), sx(g.cx + g.gap / 2), y, i < nextIdx ? 'passed' : i === nextIdx ? 'next' : 'future', t, false);
    }
    // tracks, then the skiers from the top of the screen down; the leader is the only one at full size
    const order = rs.slice().sort((a, b) => a.d - b.d);
    for (const k of order) {
      if (k.finished && t - (k.score ?? 0) > 6000 && k !== lead) continue;
      const col = teamRamp(k.player.colour).mid;
      for (const off of [-1, 1]) {
        let prev: { x: number; d: number } | null = null;
        for (let i = 0; i <= 8; i++) {
          const g = ghosts.pose(k.id, t - i * 100);
          if (!g) break;
          if (prev) line(c, sx(prev.x) + off, yAt(prev.d), sx(g.x) + off, yAt(g.y), col);
          prev = { x: g.x, d: g.y };
        }
      }
    }
    for (const k of order) {
      const y = yAt(k.d);
      if (y < y0 - 20 || y > y0 + CAM_H + 20) continue;
      const pv = poseView(k.code);
      const big = k === lead;
      const x = sx(k.x);
      shadow(c, x, y + 1, big ? 18 : 10);
      drawCharacter(c, x, y, {
        character: k.player.character as never, colour: k.player.colour, anim: pv.anim, t: t % 900, view: 'side', facing: pv.facing,
        ...(big ? {} : { size: 'far' as const }),
      });
      if (big) nameTag(c, x, y - 42, k.player.name.toUpperCase().slice(0, 8), k.player.colour);
      else text(c, initial(k.player), x - 2, y - 17, { colour: teamRamp(k.player.colour).light, shadow: true });
      for (const f of flashes) {
        if (f.id === k.id && t - f.at >= 0 && t - f.at < FLASH_MS && Math.floor((t - f.at) / 150) % 2 === 0) {
          text(c, '+2', x, y - (big ? 52 : 26), { align: 'center', scale: 2, colour: PAL.bad, shadow: true });
        }
      }
    }
    c.restore();
    // the finish clock: the leader's run time, and the winning time once they are home
    // WINNER only once every skier is home (or out): the best final then, never the last to finish; until then the run clock.
    const box = clockBox(rs.map((k) => k.score), t);
    const clock = fmt(box.ms);
    const label: string = box.label;
    const w = textWidth(label) + textWidth(clock, 2) + 14;
    panel(c, 3, CAM_H - 21, w, 18, { raised: true }); // low in the cam: the leader skis near the top
    text(c, label, 7, CAM_H - 15, { colour: PAL.mist });
    text(c, clock, 7 + textWidth(label) + 4, CAM_H - 19, { scale: 2, colour: PAL.yellow, shadow: true });
  }

  function drawStrip(c: C, t: number, rs: Skier[]): void {
    const w = STAGE_WORLD.w;
    rect(c, 0, STRIP_Y, w, STAGE_WORLD.h - STRIP_Y, PAL.night);
    panel(c, 2, STRIP_Y + 1, w - 4, STAGE_WORLD.h - STRIP_Y - 3);
    const x0 = 12;
    const x1 = w - 14;
    const ymid = STRIP_Y + 22;
    text(c, 'COURSE', 6, STRIP_Y + 4, { colour: PAL.mist });
    text(c, 'YELLOW: FINAL 8', x1 + 4, STRIP_Y + 4, { align: 'right', colour: PAL.mist });
    rect(c, x0, ymid, x1 - x0, 2, PAL.slate);
    for (const g of gates) rect(c, Math.round(x0 + ((x1 - x0) * g.d) / FINISH_D), ymid - 2, 1, 6, g.n >= FINAL_GATE ? PAL.yellow : PAL.silver);
    rect(c, x1, ymid - 6, 2, 14, PAL.white);
    text(c, 'START', x0, STRIP_Y + 31, { colour: PAL.mist });
    text(c, 'FINISH', x1 + 2, STRIP_Y + 31, { align: 'right', colour: PAL.mist });
    const lead = leadOf(rs);
    rs.forEach((k, i) => {
      const lane = ((i % 3) - 1) * 6;
      const x = Math.round(x0 + ((x1 - x0) * Math.min(1, k.d / FINISH_D)));
      const y = ymid + 1 + lane;
      rect(c, x - 3, y - 3, 7, 7, k === lead ? PAL.yellow : PAL.ink);
      rect(c, x - 2, y - 2, 5, 5, PAL.ink);
      rect(c, x - 1, y - 1, 3, 3, teamRamp(k.player.colour).mid);
    });
    void t;
    void MISS_MS;
  }

  const debug = { standings: () => view.rows().map((r) => ({ id: r.id, score: r.score })), status };
  window.__skiingStage = debug;
  return {
    destroy() {
      if (window.__skiingStage === debug) delete window.__skiingStage;
      view.destroy();
    },
    status,
  };
}
