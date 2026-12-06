// The sports stage view: the game's world on the left, a live leaderboard on the
// right, all in pixels on the 320 x 180 stage grid (docs/art.md). Everything is a
// function of ctx.now() and the rows the game gives, so a reloaded stage draws the
// same picture. A row is drawn in its slot at once, never between two, so rows do not cross or
// cover each other; a row whose place changes wears a mark for a moment (green up, red down).

import type { StageContext, StageViewInstance } from '../types';
import { PAL, createPixelCanvas, rect, panel, text, textWidth, CELL_W, teamRamp } from '../pixel';
import { drawHead } from '../pixel/rig/render';
import { isCharacterId } from '../../shared/characters';
import { rankRows, type Direction, type RankedRow, type RivalRow, type Tie } from './sports';

export const STAGE_W = 320;
export const STAGE_H = 180;
const MARGIN = 4;
const MAX_ROWS = 12;
// How long a row that changed place wears its mark. Shorter than RESORT_MS, so a mark is gone before
// the next change.
export const MARK_MS = 400;
// The board re-sorts at most this often. In a race the order comes from live positions and two close
// rivals can swap on every frame: without this the board would never hold still long enough to read.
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

// The order the board wants: best first, except that rows sharing a place keep the order the board
// already shows them in. A pack on the same projection would otherwise shuffle on every re-sort
// though nobody's place changed. Pure, so it is tested without a canvas.
export function holdTies(prev: string[] | null, rows: Array<{ id: string; place: number | null }>): string[] {
  const ids = rows.map((r) => r.id);
  if (!prev) return ids;
  const at = new Map(prev.map((id, i) => [id, i]));
  const was = (id: string): number => at.get(id) ?? prev.length;
  for (let a = 0; a < rows.length; ) {
    let b = a + 1;
    while (b < rows.length && rows[a]!.place !== null && rows[b]!.place === rows[a]!.place) b++;
    if (b - a > 1) ids.splice(a, b - a, ...ids.slice(a, b).sort((x, y) => was(x) - was(y)));
    a = b;
  }
  return ids;
}

// How a place reads in the board's two-character column: "=1" when it is shared. From 10th down
// there is no room for the mark, and the same number on two rows says it.
export function placeLabel(place: number, shared: boolean): string {
  return shared && place < 10 ? `=${place}` : String(place);
}

// The height the board's line of column titles takes (SportsStageOptions.header).
export const HEADER_H = 9;

// A name gets this many letters before a gap or a projection keeps its decimals.
export const MIN_NAME_CHARS = 6;
// Stands for the letters left out when two names would read the same: "Gr'm" and "Gr'd".
export const NAME_MARK = "'";

// One decimal fewer on each number in a score text, rounded: "+10.56", "+10.6", "+11". Null when
// there is none left to drop.
export function fewerDecimals(s: string): string | null {
  if (!/\d\.\d/.test(s)) return null;
  return dropDecimals(s, 1);
}

// `n` decimals fewer on each number, rounded once from what was written (never a rounding of a rounding).
function dropDecimals(s: string, n: number): string {
  return s.replace(/\d+\.\d+/g, (num) => Number(num).toFixed(Math.max(0, num.length - num.indexOf('.') - 1 - n)));
}

// The decimals a score text shows (of its first number that has any).
function decimalsOf(s: string): number {
  const m = /\d\.(\d+)/.exec(s);
  return m ? m[1]!.length : 0;
}

export interface BoardCell { name: string; text: string; trim: boolean }

// What each board row writes in `room` px of name and score. A name comes before decimals: where a
// name would get fewer than minNameChars letters, a row marked `trim` (a gap or a projection, never
// a result) drops decimals from its score until the name fits, and then every such row on the board
// drops as many: "35.6" never sits beside "36". Names that would then read the same get the letters
// that tell them apart: more of the name if dropping decimals makes room, else the start, NAME_MARK
// and the first letter that differs. Pure, so it is tested without a canvas.
export function fitBoard(cells: BoardCell[], room: number, minNameChars = MIN_NAME_CHARS): Array<{ name: string; score: string }> {
  const charsFor = (score: string): number => Math.max(0, Math.floor((room - textWidth(score) - 3 + 1) / CELL_W));
  const names = cells.map((c) => Array.from(c.name));
  const scores = cells.map((c) => c.text);
  const drops = cells.map(() => 0);
  const drop = (i: number): void => {
    drops[i]!++;
    scores[i] = dropDecimals(cells[i]!.text, drops[i]!);
  };
  const want = (i: number, n: number): void => {
    const need = Math.min(n, names[i]!.length);
    while (cells[i]!.trim && charsFor(scores[i]!) < need && decimalsOf(scores[i]!) > 0) drop(i);
  };
  // Every row that may be trimmed and was written with decimals shows as few as the one that lost most.
  const level = (): void => {
    const rows = cells.map((_, i) => i).filter((i) => cells[i]!.trim && decimalsOf(cells[i]!.text) > 0);
    const least = Math.min(...rows.map((i) => decimalsOf(scores[i]!)));
    for (const i of rows) while (decimalsOf(scores[i]!) > least) drop(i);
  };
  const shown = (i: number): string => names[i]!.slice(0, charsFor(scores[i]!)).join('');
  // Rows that read the same though their names differ, with the length of the start they share.
  const clashes = (): Array<{ rows: number[]; shared: number }> => {
    const groups = new Map<string, number[]>();
    cells.forEach((_, i) => groups.set(shown(i), [...(groups.get(shown(i)) ?? []), i]));
    const out: Array<{ rows: number[]; shared: number }> = [];
    for (const rows of groups.values()) {
      if (new Set(rows.map((i) => cells[i]!.name)).size < 2) continue;
      let shared = 0;
      while (rows.every((i) => names[i]![shared] !== undefined && names[i]![shared] === names[rows[0]!]![shared])) shared++;
      out.push({ rows, shared });
    }
    return out;
  };
  cells.forEach((_, i) => want(i, minNameChars));
  level();
  for (const g of clashes()) for (const i of g.rows) want(i, g.shared + 1);
  level();
  const out = cells.map((_, i) => ({ name: shown(i), score: scores[i]! }));
  for (const g of clashes()) {
    for (const i of g.rows) {
      const chars = charsFor(scores[i]!);
      const letter = names[i]![g.shared];
      if (chars >= 3 && letter !== undefined) out[i]!.name = names[i]!.slice(0, chars - 2).join('') + NAME_MARK + letter;
    }
  }
  return out;
}

export interface SportsStageOptions {
  world: { w: number; h: number };
  drawWorld(c: CanvasRenderingContext2D, t: number): void; // t = ms since go (ctx.now()); draw in px
  rows(): RivalRow[];
  direction: Direction;
  // Scores this close share a place, written "=1" on the board (default 0: equal scores only), or
  // 'text': rows that read the same share a place. Use 'text' when every row shows a result at
  // less precision than the score (times to a tenth), a number when rows show gaps to the leader.
  tieWithin?: Tie;
  // Letters a name gets before a gap or a projection keeps its decimals (default MIN_NAME_CHARS).
  minNameChars?: number;
  // One line of column titles over the score column, right-aligned like the scores: "TRIES  M" over
  // "3  192m". It lets a score text go without its unit words.
  header?: string;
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

  // The place each row shows, for the mark it wears after a change: id -> its place, how many places
  // it rose by (negative: fell) and when. A row that only changes slot among rows sharing its place
  // has not moved up or down, and wears nothing.
  const moves = new Map<string, { place: number | null; rise: number; since: number }>();

  const ranked = (): RankedRow[] => rankRows(opts.rows(), opts.direction, opts.tieWithin ?? 0);

  const px = createPixelCanvas(host, STAGE_W, STAGE_H);
  const c = px.c;

  let order: BoardOrder | null = null;
  let heldRows = new Map<string, RankedRow>();

  function drawBoard(c: C, rows: RankedRow[], now: number): void {
    panel(c, boardX, boardY, boardW, boardH);
    const top12 = rows.slice(0, MAX_ROWS);
    const want = holdTies(order ? order.ids : null, top12);
    order = settleOrder(order, want, now);
    const byId = new Map(top12.map((r) => [r.id, r]));
    // While the board holds an older order (RESORT_MS at most), each row keeps the place and the score
    // text it had in that order: the places read 1, 2, 3 down the board and every place agrees with
    // the text beside it. Live text under held places put "=9" on rows that read 166m and 165m.
    if (order.ids.every((id, i) => id === want[i])) heldRows = byId;
    const shown = order.ids.map((id) => heldRows.get(id) ?? byId.get(id)!);
    // A shared place reads "=1". Worked out from what is shown, so it is right while an order is held.
    const sharers = new Map<number, number>();
    for (const r of shown) if (r.score !== null && r.place !== null) sharers.set(r.place, (sharers.get(r.place) ?? 0) + 1);
    const headH = opts.header ? HEADER_H : 0;
    const pitch = Math.min(16, Math.floor((boardH - 6 - headH) / Math.max(1, shown.length)));
    const rowH = pitch - 1;
    const innerX = boardX + 2;
    const innerW = boardW - 4;
    const top = boardY + 3 + headH;
    if (opts.header) text(c, opts.header, innerX + innerW - 2, boardY + 3, { colour: PAL.slate, align: 'right' });
    const placeW = 2 * CELL_W - 1;
    const textX = innerX + 2 + placeW + 4 + 12 + 2;
    // A score that may lose decimals to the name: a projection, or a gap ("+1.25"). Never a result.
    const fitted = fitBoard(
      shown.map((r) => ({ name: r.name, text: r.text !== '' ? r.text : '--', trim: r.tentative === true || /^[+-]/.test(r.text) })),
      innerX + innerW - 2 - textX,
      opts.minNameChars,
    );
    const fitOf = new Map(shown.map((r, i) => [r.id, fitted[i]!]));
    for (let i = 0; i < shown.length; i++) {
      const r = shown[i]!;
      const place = r.score !== null ? r.place : null;
      const m = moves.get(r.id);
      if (!m) moves.set(r.id, { place, rise: 0, since: now - MARK_MS });
      else if (m.place !== place) {
        m.rise = m.place !== null && place !== null ? m.place - place : 0;
        m.place = place;
        m.since = now;
      }
    }
    for (let i = 0; i < shown.length; i++) {
      const r = shown[i]!;
      const y = top + i * pitch;
      const has = r.score !== null;
      const lead = has && r.place === 1;
      rect(c, innerX, y, innerW, rowH, lead ? PAL.indigo : PAL.navy);
      const dim = !has;
      // The mark of a row whose place has just changed. now < since: the clock went back (a new round).
      const m = moves.get(r.id)!;
      const mark = m.rise !== 0 && now >= m.since && now - m.since < MARK_MS ? (m.rise > 0 ? PAL.good : PAL.bad) : null;
      if (mark) rect(c, innerX, y, 1, rowH, mark);
      const place = has && r.place !== null ? placeLabel(r.place, (sharers.get(r.place) ?? 0) > 1) : '-';
      text(c, place, innerX + 2 + placeW - textWidth(place), y + Math.floor((rowH - 7) / 2), { colour: mark ?? (lead ? PAL.yellow : dim ? PAL.slate : PAL.white) });
      head(c, innerX + 2 + placeW + 4 + 1, y + Math.floor((rowH - 10) / 2), r, dim);
      const { name, score } = fitOf.get(r.id)!;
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
