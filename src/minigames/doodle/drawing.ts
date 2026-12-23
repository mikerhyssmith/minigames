// What the drawing pack's games share, with no DOM: the paper, the ink on the wire, and each player's own
// clock while they draw. The marker and the fill are in raster.ts, the phone's drawing screen in pad.ts.
//
// Each player's drawing for a turn is one string of 3-character tokens: a pen-down (with its colour),
// a fill (with its colour, and the point after it), a point, or an undo. It goes out in chunks with the offset they start at, so a chunk lost to a
// dropped socket is sent again and nothing is ever applied twice.
//
//   ['i', turn, offset, chunk]   ink
//   ['d', turn, 1 | 0]           done (or not after all)

export const PAPER_W = 176; // one section, in ink units
export const PAPER_H = 160;

export const PASS_MS = 1500;       // the next sheet slides in
export const READ_MS = 7000;       // your clock starts with your first line, or after this
export const DRAW_MS = 25000;      // each player's own drawing time
export const DONE_BEAT_MS = 700;   // after the last Done, before the turn ends
export const SETTLE_MS = 1500;     // the last ink arrives
export const MAX_INK = 9000;       // characters per player and turn: 3000 points, more than 25 s of finger

// ---- ink -----------------------------------------------------------------

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const POINTS = PAPER_W * PAPER_H;
const UNDO = POINTS + 100;
export const COLOURS = 10;
const token = (v: number): string => DIGITS[(v >> 12) & 63]! + DIGITS[(v >> 6) & 63]! + DIGITS[v & 63]!;

export const undoToken = (): string => token(UNDO);
export const penToken = (colour: number): string => token(POINTS + colour);
export const fillToken = (colour: number): string => token(POINTS + COLOURS + colour);
export function pointToken(x: number, y: number): string {
  const cx = Math.max(0, Math.min(PAPER_W - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(PAPER_H - 1, Math.round(y)));
  return token(cy * PAPER_W + cx);
}

export interface Stroke { colour: number; points: number[]; fill?: true } // x, y, x, y...; a fill has one point

export class Ink {
  raw = '';
  strokes: Stroke[] = [];
  undos = 0; // changes when ink was taken away, so a cached picture must be drawn again
  private parsed = 0;

  // A chunk that starts at `offset`. What is already here is skipped; a chunk past the end is ignored
  // (one before it went missing, and its sender will send both again).
  add(offset: number, chunk: string): void {
    if (!Number.isInteger(offset) || offset < 0 || offset > this.raw.length) return;
    const fresh = chunk.slice(this.raw.length - offset);
    if (fresh === '') return;
    this.raw = (this.raw + fresh).slice(0, MAX_INK);
    for (; this.parsed + 3 <= this.raw.length; this.parsed += 3) this.apply(this.raw.slice(this.parsed, this.parsed + 3));
  }

  push(text: string): void {
    this.add(this.raw.length, text);
  }

  private apply(tok: string): void {
    let v = 0;
    for (const ch of tok) {
      const d = DIGITS.indexOf(ch);
      if (d < 0) return;
      v = v * 64 + d;
    }
    if (v < POINTS) this.strokes.at(-1)?.points.push(v % PAPER_W, Math.floor(v / PAPER_W));
    else if (v < POINTS + COLOURS) this.strokes.push({ colour: v - POINTS, points: [] });
    else if (v < POINTS + 2 * COLOURS) this.strokes.push({ colour: v - POINTS - COLOURS, points: [], fill: true });
    else if (v === UNDO && this.strokes.pop()) this.undos++;
  }
}

// ---- the turns -----------------------------------------------------------

export interface Msg { from: string; at: number; data: unknown }

// Everyone draws at once, a turn at a time. A game's show extends this with what follows the drawing.
export abstract class Turns {
  readonly ids: string[];
  readonly turns: number;
  private inks = new Map<string, Ink>();
  private done: Map<string, number>[];  // when each said so, turn by turn
  private began: Map<string, number>[]; // when each player's first ink arrived

  constructor(ids: readonly string[], turns: number) {
    this.ids = ids.slice();
    this.turns = turns;
    this.done = Array.from({ length: turns }, () => new Map<string, number>());
    this.began = this.done.map(() => new Map<string, number>());
  }

  // Ink that arrives after this is not drawn.
  protected abstract get inkUntil(): number;

  ink(turn: number, player: string): Ink {
    const key = `${turn}|${player}`;
    let ink = this.inks.get(key);
    if (!ink) this.inks.set(key, (ink = new Ink()));
    return ink;
  }
  isDone(turn: number, player: string): boolean {
    return this.done[turn]?.has(player) ?? false;
  }

  turnTimes(turn: number): { start: number; open: number; end: number } {
    const start = turn === 0 ? 0 : this.turnTimes(turn - 1).end;
    const open = turn === 0 ? 0 : start + PASS_MS;
    // The turn lasts until the last player is done or out of time.
    let end = open;
    for (const id of this.ids) {
      const own = this.ownTimes(turn, id, open);
      end = Math.max(end, Math.min(own.end, (this.done[turn]!.get(id) ?? Infinity) + DONE_BEAT_MS));
    }
    return { start, open, end };
  }
  // A player's own clock in a turn.
  ownTimes(turn: number, player: string, open = this.turnTimes(turn).open): { began: boolean; start: number; end: number } {
    const first = this.began[turn]!.get(player);
    const start = Math.min(open + READ_MS, Math.max(open, first ?? Infinity));
    return { began: first !== undefined, start, end: start + DRAW_MS };
  }

  // Takes an ink or a done message. False if it was something else.
  protected drew(m: Msg, tag: unknown, rest: unknown[]): boolean {
    if (tag === 'i') {
      const [turn, offset, chunk] = rest;
      if (this.isTurn(turn) && typeof offset === 'number' && typeof chunk === 'string' && m.at < this.inkUntil) {
        const { end } = this.turnTimes(turn);
        this.ink(turn, m.from).add(offset, chunk);
        if (m.at < end && !this.began[turn]!.has(m.from)) this.began[turn]!.set(m.from, m.at);
      }
      return true;
    }
    if (tag !== 'd') return false;
    const [turn, on] = rest;
    if (!this.isTurn(turn)) return true;
    const { open, end } = this.turnTimes(turn);
    if (m.at < open || m.at >= end || this.everyoneDone(turn)) return true;
    if (on === 1) this.done[turn]!.set(m.from, m.at);
    else this.done[turn]!.delete(m.from);
    return true;
  }

  private everyoneDone(turn: number): boolean {
    return this.done[turn]!.size === this.ids.length;
  }

  private isTurn(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < this.turns;
  }
}

// ---- text ----------------------------------------------------------------

export function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}
