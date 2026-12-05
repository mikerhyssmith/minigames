// The sports stage view: the game's world on the left, a live leaderboard on the
// right, all in pixels on the 320 x 180 stage grid (docs/art.md). Everything is a
// function of ctx.now() and the rows the game gives, so a reloaded stage draws the
// same picture. A row that changes place moves in three whole steps, not smoothly.

import type { StageContext, StageViewInstance } from '../types';
import { PAL, createPixelCanvas, rect, panel, text, textWidth, CELL_W, teamRamp } from '../pixel';
import { drawHead } from '../pixel/rig/render';
import { isCharacterId } from '../../shared/characters';
import { rankRows, type Direction, type RankedRow, type RivalRow } from './sports';

export const STAGE_W = 320;
export const STAGE_H = 180;
const MARGIN = 4;
const MAX_ROWS = 12;
const MOVE_STEP_MS = 60;
const MOVE_STEPS = 3;
// The board re-sorts at most this often, so every move finishes before the next starts. In a race the
// order comes from live positions and two close rivals can swap on every frame: without this, their
// rows sat half way between two slots, one on top of the other, with an empty slot beside them.
export const RESORT_MS = 500;

// The order the board shows: the wanted order, taken up at most once every RESORT_MS. A row that
// joins or leaves is taken up at once. Pure, so it is tested without a canvas.
export interface BoardOrder { ids: string[]; since: number }
export function settleOrder(prev: BoardOrder | null, want: string[], now: number): BoardOrder {
  if (!prev) return { ids: want, since: now - RESORT_MS };
  const same = prev.ids.length === want.length && prev.ids.every((id, i) => id === want[i]);
  if (same) return prev;
  const members = prev.ids.length === want.length && want.every((id) => prev.ids.includes(id));
  // now < since: the clock went back (a new round on the same view); take the order up.
  if (!members || now - prev.since >= RESORT_MS || now < prev.since) return { ids: want, since: now };
  return prev;
}

// How a place reads in the board's two-character column: "=1" when it is shared. From 10th down
// there is no room for the mark, and the same number on two rows says it.
export function placeLabel(place: number, shared: boolean): string {
  return shared && place < 10 ? `=${place}` : String(place);
}

export interface SportsStageOptions {
  world: { w: number; h: number };
  drawWorld(c: CanvasRenderingContext2D, t: number): void; // t = ms since go (ctx.now()); draw in px
  rows(): RivalRow[];
  direction: Direction;
  // Scores this close share a place, written "=1" on the board (default 0: equal scores only).
  // Give the precision the score text shows: 50 for times in ms shown to a tenth.
  tieWithin?: number;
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
    // What the board held when the view was taken down (the reveal): the e2e test compares this
    // with the server's results, so the check does not depend on when it last looked.
    __sportsStageLast?: Array<{ id: string; score: number | null }>;
  }
}

type C = CanvasRenderingContext2D;

// The head icon of a row; a plain team-colour block where the character is unknown.
function head(c: C, x: number, y: number, r: RivalRow, dim: boolean): void {
  if (r.character !== undefined && isCharacterId(r.character)) {
    drawHead(c, x, y, { character: r.character, colour: r.colour, ghost: dim ? true : undefined });
    return;
  }
  const ramp = teamRamp(r.colour);
  rect(c, x, y, 10, 10, PAL.ink);
  rect(c, x + 1, y + 1, 8, 8, dim ? ramp.dark : ramp.mid);
  if (!dim) rect(c, x + 1, y + 1, 8, 1, ramp.light);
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

  const ranked = (): RankedRow[] => rankRows(opts.rows(), opts.direction, opts.tieWithin ?? 0);

  const px = createPixelCanvas(host, STAGE_W, STAGE_H);
  const c = px.c;

  let order: BoardOrder | null = null;
  let heldPlaces = new Map<string, number | null>();

  function drawBoard(c: C, rows: RankedRow[], now: number): void {
    panel(c, boardX, boardY, boardW, boardH);
    const top12 = rows.slice(0, MAX_ROWS);
    order = settleOrder(order, top12.map((r) => r.id), now);
    const byId = new Map(top12.map((r) => [r.id, r]));
    // While the board holds an older order, each row keeps the place it had in that order (its score
    // text stays live), so the places always read 1, 2, 3 down the board.
    if (order.ids.every((id, i) => id === top12[i]!.id)) heldPlaces = new Map(top12.map((r) => [r.id, r.place]));
    const shown = order.ids.map((id) => ({ ...byId.get(id)!, place: heldPlaces.get(id) ?? byId.get(id)!.place }));
    // A shared place reads "=1". Worked out from what is shown, so it is right while an order is held.
    const sharers = new Map<number, number>();
    for (const r of shown) if (r.score !== null && r.place !== null) sharers.set(r.place, (sharers.get(r.place) ?? 0) + 1);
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
    // Rows at rest first, then the ones on the move, the one going up last. Each row has a solid face,
    // so where two rows cross one covers the other; the leader's highlight follows its row.
    const placed = shown.map((r, i) => {
      const m = moves.get(r.id)!;
      const k = Math.min(MOVE_STEPS, Math.floor((now - m.since) / MOVE_STEP_MS) + 1);
      return { r, slot: m.from + (i - m.from) * (k / MOVE_STEPS), rise: k < MOVE_STEPS ? m.from - i : 0, moving: k < MOVE_STEPS && m.from !== i };
    });
    placed.sort((a, b) => Number(a.moving) - Number(b.moving) || a.rise - b.rise || b.slot - a.slot);
    for (const { r, slot } of placed) {
      const y = Math.round(top + slot * pitch);
      const has = r.score !== null;
      const lead = has && r.place === 1;
      rect(c, innerX, y, innerW, rowH, lead ? PAL.indigo : PAL.navy);
      const dim = !has;
      const place = has && r.place !== null ? placeLabel(r.place, (sharers.get(r.place) ?? 0) > 1) : '-';
      text(c, place, innerX + 2 + placeW - textWidth(place), y + Math.floor((rowH - 7) / 2), { colour: lead ? PAL.yellow : dim ? PAL.slate : PAL.white });
      head(c, innerX + 2 + placeW + 4 + 1, y + Math.floor((rowH - 10) / 2), r, dim);
      const textX = innerX + 2 + placeW + 4 + 12 + 2;
      const score = r.text !== '' ? r.text : '--';
      const scoreW = textWidth(score);
      const nameRoom = innerX + innerW - 2 - scoreW - 3 - textX;
      const chars = Math.floor((nameRoom + 1) / CELL_W);
      const name = r.name.length > chars ? r.name.slice(0, Math.max(0, chars)) : r.name;
      const ty = y + Math.floor((rowH - 7) / 2);
      text(c, name, textX, ty, { colour: dim ? PAL.mist : lead ? PAL.white : PAL.mist });
      text(c, score, innerX + innerW - 2, ty, { colour: dim || r.tentative ? PAL.mist : PAL.white, align: 'right' });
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
      try {
        window.__sportsStageLast = ranked().map((r) => ({ id: r.id, score: r.score }));
      } catch (err) {
        console.error(err);
      }
      px.destroy();
      delete window.__sportsStage;
      container.innerHTML = '';
    },
  };
  if (statusFn) instance.status = () => statusFn();
  return instance;
}
