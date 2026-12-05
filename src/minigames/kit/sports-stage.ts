// The sports stage view: the game's world on the left, a live leaderboard on the
// right, all in pixels on the 320 x 180 stage grid (docs/art.md). Everything is a
// function of ctx.now() and the rows the game gives, so a reloaded stage draws the
// same picture. A row that changes place moves in three whole steps, not smoothly.

import type { StageContext, StageViewInstance } from '../types';
import { PAL, ALPHA, createPixelCanvas, rect, panel, text, textWidth, CELL_W, teamRamp } from '../pixel';
import { drawHead } from '../pixel/rig/render';
import { isCharacterId } from '../../shared/characters';
import { rankRows, type Direction, type RankedRow, type RivalRow } from './sports';

export const STAGE_W = 320;
export const STAGE_H = 180;
const MARGIN = 4;
const MAX_ROWS = 12;
const MOVE_STEP_MS = 60;
const MOVE_STEPS = 3;

export interface SportsStageOptions {
  world: { w: number; h: number };
  drawWorld(c: CanvasRenderingContext2D, t: number): void; // t = ms since go (ctx.now()); draw in px
  rows(): RivalRow[];
  direction: Direction;
  status?(): string;
  banner?(): string | null;
}

export interface SportsStageDebug {
  rows(): RankedRow[];
  status(): string;
}

declare global {
  interface Window {
    __sportsStage?: SportsStageDebug;
  }
}

type C = CanvasRenderingContext2D;

// The head icon of a row; a plain team-colour block where the character is unknown.
function head(c: C, x: number, y: number, r: RivalRow, alpha: number): void {
  if (r.character !== undefined && isCharacterId(r.character)) {
    drawHead(c, x, y, { character: r.character, colour: r.colour, alpha: alpha < 1 ? alpha : undefined });
    return;
  }
  const ramp = teamRamp(r.colour);
  c.save();
  c.globalAlpha = alpha;
  rect(c, x, y, 10, 10, PAL.ink);
  rect(c, x + 1, y + 1, 8, 8, ramp.mid);
  rect(c, x + 1, y + 1, 8, 1, ramp.light);
  c.restore();
}

export function mountSportsStage(
  container: HTMLElement,
  ctx: StageContext,
  opts: SportsStageOptions,
): StageViewInstance & { rows(): RankedRow[] } {
  container.innerHTML = '';
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;inset:0';
  container.appendChild(host);

  const worldX = MARGIN;
  const worldY = Math.max(0, Math.floor((STAGE_H - opts.world.h) / 2));
  const boardX = worldX + opts.world.w + MARGIN;
  const boardW = STAGE_W - boardX - MARGIN;
  const boardY = MARGIN;
  const boardH = STAGE_H - 2 * MARGIN;

  // Where each row was last drawn, for the stepped move: id -> { slot (target), from slot, since }.
  const moves = new Map<string, { slot: number; from: number; since: number }>();

  const ranked = (): RankedRow[] => rankRows(opts.rows(), opts.direction);

  const px = createPixelCanvas(host, STAGE_W, STAGE_H);
  const c = px.c;

  function drawBoard(c: C, rows: RankedRow[], now: number): void {
    panel(c, boardX, boardY, boardW, boardH);
    const shown = rows.slice(0, MAX_ROWS);
    const pitch = Math.min(16, Math.floor((boardH - 6) / Math.max(1, shown.length)));
    const rowH = pitch - 1;
    const innerX = boardX + 2;
    const innerW = boardW - 4;
    const top = boardY + 3;
    const placeW = 2 * CELL_W - 1;
    for (let i = 0; i < shown.length; i++) {
      const r = shown[i]!;
      let m = moves.get(r.id);
      if (!m) moves.set(r.id, (m = { slot: i, from: i, since: now - MOVE_STEP_MS * MOVE_STEPS }));
      if (m.slot !== i) {
        // Start from where it is drawn now, so a second change mid-move does not jump.
        const k = Math.min(MOVE_STEPS, Math.floor((now - m.since) / MOVE_STEP_MS) + 1);
        m.from = Math.round(m.from + (m.slot - m.from) * (k / MOVE_STEPS));
        m.slot = i;
        m.since = now;
      }
    }
    // Draw in slot order of their displayed positions; leaders' highlight follows the row.
    for (const r of shown.slice().reverse()) {
      const m = moves.get(r.id)!;
      const i = shown.indexOf(r);
      const k = Math.min(MOVE_STEPS, Math.floor((now - m.since) / MOVE_STEP_MS) + 1);
      const slot = m.from + (i - m.from) * (k / MOVE_STEPS);
      const y = Math.round(top + slot * pitch);
      const has = r.score !== null;
      const lead = has && r.place === 1;
      if (lead) rect(c, innerX, y, innerW, rowH, PAL.indigo);
      const dim = !has;
      const place = has && r.place !== null ? String(r.place) : '-';
      text(c, place, innerX + 2 + placeW - textWidth(place), y + Math.floor((rowH - 7) / 2), { colour: lead ? PAL.yellow : dim ? PAL.slate : PAL.white });
      head(c, innerX + 2 + placeW + 3 + 1, y + Math.floor((rowH - 10) / 2), r, dim ? ALPHA.ghost : 1);
      const textX = innerX + 2 + placeW + 3 + 12 + 2;
      const score = r.text !== '' ? r.text : '--';
      const scoreW = textWidth(score);
      const nameRoom = innerX + innerW - 2 - scoreW - 3 - textX;
      const chars = Math.floor((nameRoom + 1) / CELL_W);
      const name = r.name.length > chars ? r.name.slice(0, Math.max(0, chars)) : r.name;
      const ty = y + Math.floor((rowH - 7) / 2);
      text(c, name, textX, ty, { colour: dim ? PAL.lavender : lead ? PAL.white : PAL.mist });
      text(c, score, innerX + innerW - 2, ty, { colour: dim ? PAL.slate : PAL.white, align: 'right' });
    }
  }

  function drawBanner(c: C, label: string): void {
    const w = textWidth(label, 2) + 10;
    const h = 7 * 2 + 8;
    const x = worldX + Math.floor((opts.world.w - w) / 2);
    const y = worldY + Math.floor((opts.world.h - h) / 2);
    panel(c, x, y, w, h, { raised: true });
    text(c, label, x + Math.floor(w / 2), y + 4, { scale: 2, align: 'center', colour: PAL.yellow, shadow: true });
  }

  function draw(): void {
    const now = ctx.now();
    c.globalAlpha = 1;
    rect(c, 0, 0, STAGE_W, STAGE_H, PAL.night);
    c.save();
    c.beginPath();
    c.rect(worldX, worldY, opts.world.w, opts.world.h);
    c.clip();
    c.translate(worldX, worldY);
    try {
      opts.drawWorld(c, now);
    } finally {
      c.restore();
    }
    drawBoard(c, ranked(), now);
    const banner = opts.banner?.();
    if (banner) drawBanner(c, banner);
    px.present();
  }

  let raf = 0;
  let dead = false;
  const frame = (): void => {
    if (dead) return;
    draw();
    raf = requestAnimationFrame(frame);
  };
  frame();

  const statusFn = opts.status;
  window.__sportsStage = { rows: ranked, status: () => statusFn?.() ?? '' };

  const instance: StageViewInstance & { rows(): RankedRow[] } = {
    rows: ranked,
    destroy() {
      dead = true;
      cancelAnimationFrame(raf);
      px.destroy();
      delete window.__sportsStage;
      container.innerHTML = '';
    },
  };
  if (statusFn) instance.status = () => statusFn();
  return instance;
}
