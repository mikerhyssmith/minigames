// Sports helpers, the pure and phone-side half (the stage half is sports-stage.ts).
//
// Results: attempt games send one normal ['r', attempt, value, ...] message per
// finished attempt and race games ['f', ms] at the finish. A game's ResultSpec
// folds those messages into one PlayerResult per player and the ResultBook keeps
// and sorts them, the same code on every phone and on the stage, so they agree.
// Volatile ghost messages ('g') never reach a fold.
//
// Drawing helpers take plain RivalRow rows, because a race ranks by live position
// before anyone has finished, and that comes from ghosts, which the book does not
// see. A game builds the rows from the book (attempt games) or from ghost distances.

import type { GameMessage, MinigamePlayer } from '../types';
import { PAL, teamRamp, text, panel, CELL_W } from '../pixel';
import { GHOST_TAG } from './ghosts';

export type Direction = 'higher-wins' | 'lower-wins';

export interface PlayerResult {
  score: number;
  text: string;
  attempts?: number;
  done?: boolean;
}

export interface ResultSpec {
  direction: Direction;
  // Fold one normal message into a player's result. Return the new result, or
  // undefined to ignore the message. Volatile ghost messages ('g') never reach it.
  fold(prev: PlayerResult | undefined, m: GameMessage): PlayerResult | undefined;
}

export interface StandingRow {
  player: MinigamePlayer;
  result: PlayerResult | null;
  place: number | null;
}

// Ranks `items` best first by `score` (null last, in the given order). Ties share
// the place of the first of them (1, 1, 3). Stable: equal scores keep their order.
// `tieWithin`: scores no further than this from the first of a group count as tied with it (0:
// only equal scores), for a board that shows less precision than the score has.
function rank<T>(items: T[], score: (t: T) => number | null, direction: Direction, tieWithin = 0): { item: T; place: number | null; tied: boolean }[] {
  const sign = direction === 'higher-wins' ? -1 : 1;
  const scored = items.map((item, i) => ({ item, i, s: score(item) }));
  const have = scored.filter((x): x is { item: T; i: number; s: number } => x.s !== null && Number.isFinite(x.s));
  const none = scored.filter((x) => x.s === null || !Number.isFinite(x.s));
  have.sort((a, b) => sign * (a.s - b.s) || a.i - b.i);
  const out: { item: T; place: number | null; tied: boolean }[] = [];
  let place = 0;
  let first = 0; // the score of the first row of the group
  have.forEach((x, k) => {
    if (k === 0 || Math.abs(x.s - first) > tieWithin) {
      place = k + 1;
      first = x.s;
    }
    out.push({ item: x.item, place, tied: false });
  });
  for (let k = 0; k < out.length; k++) {
    const p = out[k]!.place;
    out[k]!.tied = (k > 0 && out[k - 1]!.place === p) || (k + 1 < out.length && out[k + 1]!.place === p);
  }
  for (const x of none) out.push({ item: x.item, place: null, tied: false });
  return out;
}

export class ResultBook {
  private results = new Map<string, PlayerResult>();
  private ids: Set<string>;

  constructor(private players: MinigamePlayer[], private spec: ResultSpec) {
    this.ids = new Set(players.map((p) => p.id));
  }

  // Feed one message of the stream (normal or volatile, replay included). True if a result changed.
  push(m: GameMessage): boolean {
    const d = m.data;
    if (Array.isArray(d) && d[0] === GHOST_TAG) return false;
    if (!this.ids.has(m.from)) return false;
    const prev = this.results.get(m.from);
    const next = this.spec.fold(prev, m);
    if (next === undefined) return false;
    if (prev && prev.score === next.score && prev.text === next.text && prev.attempts === next.attempts && prev.done === next.done) return false;
    this.results.set(m.from, next);
    return true;
  }

  get(id: string): PlayerResult | null {
    return this.results.get(id) ?? null;
  }

  // Best first by the spec's direction; ties share a place; players with no result
  // last (place null), in player order.
  standings(): StandingRow[] {
    return rank(this.players, (p) => this.results.get(p.id)?.score ?? null, this.spec.direction).map(({ item, place }) => ({
      player: item,
      result: this.results.get(item.id) ?? null,
      place,
    }));
  }
}

// One line of a leaderboard or the strip: who, and how they stand now.
export interface RivalRow {
  id: string;
  name: string;
  colour: string;
  character?: string;
  score: number | null; // null: no result yet
  text: string;         // what to show for the score ("176", "12.34s", "3 saves")
  tentative?: boolean;  // a projection, not a result yet: the stage board draws its text in mist
}

// tied: the place is shared with another row (the stage board writes it "=1").
export type RankedRow = RivalRow & { place: number | null; tied?: boolean };

// How rows come to share a place: scores no further apart than a number (0: equal scores only), or
// 'text': rows next to each other whose score text reads the same (never a `tentative` row, whose
// text is not its score: two runners both at "45 m" are not level). 'text' is for a board that
// shows results at less precision than the score holds: two rows never read the same and rank
// apart, and never read differently and share a place.
export type Tie = number | 'text';

// The rows best first by `direction` with their places; no score last, in the given order.
export function rankRows(rows: RivalRow[], direction: Direction, tie: Tie = 0): RankedRow[] {
  const ranked = rank(rows, (r) => r.score, direction, tie === 'text' ? 0 : tie);
  if (tie === 'text') {
    for (let k = 1; k < ranked.length; k++) {
      const a = ranked[k - 1]!;
      const b = ranked[k]!;
      if (b.place === null || a.place === null || b.item.text === '' || a.item.text !== b.item.text) continue;
      if (a.item.tentative || b.item.tentative) continue; // a projection's text is not its score
      b.place = a.place;
      a.tied = b.tied = true;
    }
  }
  return ranked.map(({ item, place, tied }) => (tied ? { ...item, place, tied } : { ...item, place }));
}

// 1st, 2nd, 3rd, 4th, 11th, 12th, 13th, 21st, 22nd ...
export function ordinal(n: number): string {
  const v = Math.abs(Math.trunc(n));
  const last2 = v % 100;
  if (last2 >= 11 && last2 <= 13) return `${v}th`;
  const last = v % 10;
  return `${v}${last === 1 ? 'st' : last === 2 ? 'nd' : last === 3 ? 'rd' : 'th'}`;
}

// ---------------------------------------------------------------------------
// The rival strip

export interface RivalStripOpts {
  direction: Direction;
  par?: number;        // the round's par, in score units (a solo player's yardstick)
  parText?: string;    // how the par reads ("180"); defaults to the number
  // How a gap between two scores (always positive) reads in "+12 ON DAD"; default: the rounded number.
  gapText?(diff: number): string;
  maxChars?: number;   // default 30 (the phone's width at 1x)
  tieWithin?: Tie;     // as the stage board's, so the phone and the stage give the same places
}

export type StripPartKind = 'place' | 'name' | 'text' | 'dim';
export interface StripPart {
  text: string;
  kind: StripPartKind;
  colour?: string; // set for a name: the player's colour
}

export const STRIP_H = 12;

const clip = (s: string, n: number): string => (n <= 0 ? '' : s.length <= n ? s : s.slice(0, n));

// The strip as coloured parts, and its text. Pure.
export function rivalStripParts(rows: RivalRow[], meId: string, opts: RivalStripOpts): StripPart[] {
  // The player above is the first thing to go when the line is too long to keep names readable.
  return stripParts(rows, meId, opts, true) ?? stripParts(rows, meId, opts, false)!;
}

const MIN_NAME = 3;

function stripParts(rows: RivalRow[], meId: string, opts: RivalStripOpts, withAbove: boolean): StripPart[] | null {
  const max = opts.maxChars ?? 30;
  const ranked = rankRows(rows, opts.direction, opts.tieWithin ?? 0);
  const meIdx = ranked.findIndex((r) => r.id === meId);
  const me = meIdx >= 0 ? ranked[meIdx]! : null;
  const gap = opts.gapText ?? ((d: number): string => String(Math.round(Math.abs(d))));

  // Alone: your score and the par.
  if (ranked.length <= 1) {
    const mine = me && me.score !== null ? me.text : '--';
    const parts: StripPart[] = [
      { text: 'YOU ', kind: 'dim' },
      { text: mine, kind: 'text' },
    ];
    const par = opts.parText ?? (opts.par !== undefined ? String(opts.par) : undefined);
    if (par !== undefined) parts.push({ text: '  PAR ', kind: 'dim' }, { text: par, kind: 'text' });
    return fit(parts, max, withAbove);
  }

  const scored = ranked.filter((r) => r.score !== null);
  if (scored.length === 0) return [{ text: 'NO SCORES YET', kind: 'dim' }];

  const leader = scored[0]!;
  // Pieces that may be cut: names. Each has a share of the room left after the fixed text.
  const parts: StripPart[] = [];
  if (me && me.place !== null) {
    parts.push({ text: ordinal(me.place).toUpperCase(), kind: 'place' });
    if (me.place === 1) {
      const rest = scored.filter((r) => r.place !== 1);
      const tied = scored.filter((r) => r.place === 1 && r.id !== meId);
      if (tied.length > 0) {
        parts.push({ text: '  TIED ', kind: 'dim' }, nameOf(tied[0]!));
      } else if (rest.length > 0) {
        const second = rest[0]!;
        parts.push({ text: `  +${gap(Math.abs((me.score ?? 0) - (second.score ?? 0)))} ON `, kind: 'dim' }, nameOf(second));
      }
      return fit(parts, max, withAbove);
    }
    // Behind: the player directly above (strictly better), then the leader.
    let above: RankedRow | undefined;
    for (let i = meIdx - 1; i >= 0; i--) {
      if (ranked[i]!.place !== null && ranked[i]!.place! < me.place) { above = ranked[i]; break; }
    }
    if (withAbove && above && above.id !== leader.id) {
      parts.push({ text: '  ', kind: 'dim' }, nameOf(above), { text: ` ${above.text}`, kind: 'text' });
    }
  } else {
    parts.push({ text: '--', kind: 'dim' });
  }
  parts.push({ text: '  ', kind: 'dim' }, nameOf(leader), { text: ' LEADS ', kind: 'dim' }, { text: leader.text, kind: 'text' });
  return fit(parts, max, withAbove);
}

function nameOf(r: RankedRow): StripPart {
  return { text: r.name.toUpperCase(), kind: 'name', colour: r.colour };
}

// Cut the names (longest first, down to MIN_NAME characters, or 2 without the player above) until
// the line fits in `max` characters. With `strict` (the full line) a line that still does not fit is
// refused (null), so the caller can drop the player above instead of cutting names to nothing; the
// shorter line ends by cutting its tail as a last resort.
function fit(parts: StripPart[], max: number, strict: boolean): StripPart[] | null {
  const out = parts.map((p) => ({ ...p }));
  const len = (): number => out.reduce((n, p) => n + p.text.length, 0);
  const floor = strict ? MIN_NAME : 2;
  while (len() > max) {
    let longest: StripPart | undefined;
    for (const p of out) if (p.kind === 'name' && p.text.length > floor && (!longest || p.text.length > longest.text.length)) longest = p;
    if (!longest) break;
    longest.text = longest.text.slice(0, longest.text.length - 1);
  }
  if (strict && len() > max) return null;
  let over = len() - max;
  for (let i = out.length - 1; i >= 0 && over > 0; i--) {
    const cut = Math.min(over, out[i]!.text.length);
    out[i]!.text = clip(out[i]!.text, out[i]!.text.length - cut);
    over -= cut;
  }
  return out.filter((p) => p.text.length > 0);
}

// The strip's text, at most `maxChars` (30) characters:
//   `3RD  DAD 176  MUM LEADS 188`, `1ST  +12 ON DAD`, `NO SCORES YET`, `YOU 143  PAR 180`.
export function rivalStripText(rows: RivalRow[], meId: string, opts: RivalStripOpts): string {
  return rivalStripParts(rows, meId, opts).map((p) => p.text).join('');
}

// Draws the strip with its top-left at x, y on the phone's 180 x 320 buffer: one
// panel STRIP_H px tall and `w` wide (default: to the same margin on the right),
// the text centred in it at 1x. Names are in their team colour, the rest white and mist.
export function drawRivalStrip(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  rows: RivalRow[],
  meId: string,
  opts: RivalStripOpts & { w?: number },
): void {
  const w = opts.w ?? 180 - 2 * x;
  const maxChars = Math.min(opts.maxChars ?? 30, Math.floor((w - 4 + 1) / CELL_W));
  const parts = rivalStripParts(rows, meId, { ...opts, maxChars });
  panel(c, x, y, w, STRIP_H);
  const total = parts.reduce((n, p) => n + p.text.length, 0);
  const tw = total === 0 ? 0 : total * CELL_W - 1;
  let tx = Math.round(x + (w - tw) / 2);
  const ty = y + 2;
  for (const p of parts) {
    const colour =
      p.kind === 'name' ? teamRamp(p.colour ?? PAL.white).mid
      : p.kind === 'place' ? (p.text === '1ST' ? PAL.yellow : PAL.white)
      : p.kind === 'text' ? PAL.white
      : PAL.mist;
    text(c, p.text, tx, ty, { colour });
    tx += p.text.length * CELL_W;
  }
}
