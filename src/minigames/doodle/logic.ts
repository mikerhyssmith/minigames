// The rules of Foldover, with no DOM: who draws which section of which picture, the ink on the wire,
// the show's phases and the scores. Every phone and the stage run this on the same ordered stream
// (the game channel), so they agree without anyone being in charge.
//
// Each player's drawing for a turn is one string of 3-character tokens: a pen-down (with its colour),
// a fill (with its colour, and the point after it), a point, or an undo. It goes out in chunks with the offset they start at, so a chunk lost to a
// dropped socket is sent again and nothing is ever applied twice.
//
//   ['i', turn, offset, chunk]   ink
//   ['d', turn, 1 | 0]           done (or not after all)
//   ['v', picture, picture...]   my ranking so far, closest to the prompt first
//   ['p', slot]                  the section I like best (rooms of up to three)

import { createRng } from '../../shared/rng';
import { PROMPTS, type Prompt } from './prompts';

export const PAPER_W = 176; // one section, in ink units
export const PAPER_H = 160;
export const SECTION_NAMES = ['HEAD', 'BODY', 'LEGS', 'FLOOR'] as const;

export const PASS_MS = 1500;       // the next sheet slides in
export const READ_MS = 7000;       // your clock starts with your first line, or after this
export const DRAW_MS = 25000;      // each player's own drawing time
export const DONE_BEAT_MS = 700;   // after the last Done, before the turn ends
export const SETTLE_MS = 1500;     // the last ink arrives
export const UNFOLD_MS = 1400;     // per section
export const ADMIRE_MS = 3200;     // the whole picture, its prompt and its artists
export const VOTE_MS = 25000;
export const VOTE_HOLD_MS = 1500;  // after the last vote: time to change your mind
export const RESULT_MS = 7000;
export const MAX_INK = 9000;       // characters per player and turn: 3000 points, more than 25 s of finger
export const TOP_SCORE = 1000;

// ---- who draws what ------------------------------------------------------

export interface Slot { index: number; picture: number; section: number; turn: number; player: string }
export interface Picture { index: number; prompt: Prompt; slots: Slot[] } // slots in section order
export interface Plan {
  turns: number;
  pictures: Picture[];
  slots: Slot[];
  // none: one player, nothing to compare. part: up to three players all worked on every picture, so
  // they vote for a section instead. rank: put the pictures in order.
  vote: 'none' | 'part' | 'rank';
}

// Turns each and number of pictures, by players: always 3 or 4 sections a picture and, from three
// players up, 3 or 4 pictures.
export function shape(players: number): { turns: number; pictures: number } {
  if (players <= 4) return { turns: 3, pictures: Math.max(1, players) };
  if (players <= 8) return { turns: 2, pictures: players === 5 ? 3 : 4 };
  return { turns: 1, pictures: players >= 12 ? 4 : 3 };
}

// The Director deals this game's rounds from one deck (meta.dealt): the low 3 bits of the seed count
// the rounds, the rest is the deck. Eight hands of four go by before a prompt can come back.
export const HANDS = 8;
export function dealPrompts(seed: number, count: number): Prompt[] {
  const hand = (seed >>> 0) % HANDS;
  const deck = createRng(Math.floor((seed >>> 0) / HANDS)).shuffle(PROMPTS);
  return deck.slice(hand * 4, hand * 4 + count);
}

export function makePlan(seed: number, ids: readonly string[]): Plan {
  const n = ids.length;
  const { turns, pictures: count } = shape(n);
  const rng = createRng(seed ^ 0x5f3759df);
  const order = rng.shuffle(ids);
  const total = n * turns;
  const sizes = Array.from({ length: count }, (_, i) => Math.floor(total / count) + (i < total % count ? 1 : 0));

  // Slots are dealt round the table picture by picture, so nobody gets the same picture twice (from
  // three players up). Which section each one is turns with the picture; try a few turnings and keep
  // the one where the fewest players draw the same section again.
  let best: Slot[] = [];
  let fewest = Infinity;
  for (let attempt = 0; attempt < 400 && fewest > 0; attempt++) {
    const slots: Slot[] = [];
    const seen = new Set<string>();
    let repeats = 0;
    let i = 0;
    sizes.forEach((size, picture) => {
      const places = rng.shuffle(Array.from({ length: size }, (_, s) => s));
      for (const section of places) {
        const player = order[i % n]!;
        const key = `${player}|${section}`;
        if (seen.has(key)) repeats++;
        seen.add(key);
        slots.push({ index: 0, picture, section, turn: Math.floor(i / n), player });
        i++;
      }
    });
    if (repeats < fewest) {
      fewest = repeats;
      best = slots;
    }
  }
  best.sort((a, b) => a.picture - b.picture || a.section - b.section);
  best.forEach((s, i) => (s.index = i));
  const prompts = dealPrompts(seed, count);
  return {
    turns,
    slots: best,
    pictures: prompts.map((prompt, index) => ({ index, prompt, slots: best.filter((s) => s.picture === index) })),
    vote: n <= 1 ? 'none' : n <= 3 ? 'part' : 'rank',
  };
}

export const slotOf = (plan: Plan, turn: number, player: string): Slot | undefined =>
  plan.slots.find((s) => s.turn === turn && s.player === player);

// The pictures a player may rank. With one turn each you drew on exactly one, and cannot rank it.
export function rankable(plan: Plan, player: string): number[] {
  return plan.pictures
    .filter((p) => plan.turns > 1 || !p.slots.some((s) => s.player === player))
    .map((p) => p.index);
}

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

// ---- the show ------------------------------------------------------------

export type Phase =
  | { kind: 'draw'; turn: number; start: number; open: number; end: number } // the pen works from `open`
  | { kind: 'settle'; start: number; end: number }
  | { kind: 'reveal'; picture: number; start: number; end: number }
  | { kind: 'vote'; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

export interface Msg { from: string; at: number; data: unknown }

const revealMs = (p: Picture): number => p.slots.length * UNFOLD_MS + ADMIRE_MS;

export class Show {
  readonly plan: Plan;
  readonly ids: string[];
  readonly ballots = new Map<string, number[]>();  // rank: pictures in order; part: one slot
  private inks = new Map<string, Ink>();
  private done: Map<string, number>[];              // when each said so, turn by turn
  private began: Map<string, number>[];             // when each player's first ink arrived
  private votesIn: number | null = null;

  constructor(seed: number, ids: readonly string[]) {
    this.ids = ids.slice();
    this.plan = makePlan(seed, ids);
    this.done = Array.from({ length: this.plan.turns }, () => new Map<string, number>());
    this.began = this.done.map(() => new Map<string, number>());
  }

  ink(turn: number, player: string): Ink {
    const key = `${turn}|${player}`;
    let ink = this.inks.get(key);
    if (!ink) this.inks.set(key, (ink = new Ink()));
    return ink;
  }
  inkOf(slot: Slot): Ink {
    return this.ink(slot.turn, slot.player);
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
  get revealStart(): number {
    return this.turnTimes(this.plan.turns - 1).end + SETTLE_MS;
  }
  get voteStart(): number {
    return this.plan.pictures.reduce((t, p) => t + revealMs(p), this.revealStart);
  }
  get voteEnd(): number {
    if (this.plan.vote === 'none') return this.voteStart;
    const end = this.voteStart + VOTE_MS;
    return this.votesIn === null ? end : Math.min(end, this.votesIn + VOTE_HOLD_MS);
  }

  phaseAt(t: number): Phase {
    for (let turn = 0; turn < this.plan.turns; turn++) {
      const times = this.turnTimes(turn);
      if (t < times.end) return { kind: 'draw', turn, ...times };
    }
    let start = this.revealStart;
    if (t < start) return { kind: 'settle', start: start - SETTLE_MS, end: start };
    for (const p of this.plan.pictures) {
      const end = start + revealMs(p);
      if (t < end) return { kind: 'reveal', picture: p.index, start, end };
      start = end;
    }
    const voteEnd = this.voteEnd;
    if (t < voteEnd) return { kind: 'vote', start, end: voteEnd };
    if (t < voteEnd + RESULT_MS) return { kind: 'result', start: voteEnd, end: voteEnd + RESULT_MS };
    return { kind: 'over', start: voteEnd + RESULT_MS, end: Infinity };
  }

  handle(m: Msg): void {
    if (!Array.isArray(m.data) || !this.ids.includes(m.from)) return;
    const [tag, ...rest] = m.data as unknown[];
    if (tag === 'i') {
      const [turn, offset, chunk] = rest;
      if (this.isTurn(turn) && typeof offset === 'number' && typeof chunk === 'string' && m.at < this.voteStart) {
        const { end } = this.turnTimes(turn);
        this.ink(turn, m.from).add(offset, chunk);
        if (m.at < end && !this.began[turn]!.has(m.from)) this.began[turn]!.set(m.from, m.at);
      }
    } else if (tag === 'd') {
      const [turn, on] = rest;
      if (!this.isTurn(turn)) return;
      const { open, end } = this.turnTimes(turn);
      if (m.at < open || m.at >= end || this.everyoneDone(turn)) return;
      if (on === 1) this.done[turn]!.set(m.from, m.at);
      else this.done[turn]!.delete(m.from);
    } else if (tag === 'v' || tag === 'p') {
      if (m.at < this.voteStart || m.at >= this.voteEnd || !this.validBallot(tag, m.from, rest)) return;
      this.ballots.set(m.from, rest as number[]);
      if (this.votesIn === null && this.ids.every((id) => this.hasVoted(id))) this.votesIn = m.at;
    }
  }

  private everyoneDone(turn: number): boolean {
    return this.done[turn]!.size === this.ids.length;
  }

  private isTurn(v: unknown): v is number {
    return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < this.plan.turns;
  }

  private validBallot(tag: string, from: string, picks: unknown[]): boolean {
    if (tag === 'v') {
      const allowed: unknown[] = rankable(this.plan, from);
      return this.plan.vote === 'rank' && new Set(picks).size === picks.length && picks.every((x) => allowed.includes(x));
    }
    const slot = this.plan.slots.find((s) => s.index === picks[0]);
    return this.plan.vote === 'part' && picks.length === 1 && slot !== undefined && slot.player !== from;
  }

  hasVoted(id: string): boolean {
    const b = this.ballots.get(id);
    if (!b) return false;
    return this.plan.vote === 'part' || b.length === rankable(this.plan, id).length;
  }

  // ---- scores, 0 to TOP_SCORE

  // How near the top the voters put a picture, averaged over those who could rank it and did: 1 is
  // everyone's first choice, 0 everyone's last. Pictures a voter left out share the places left over.
  pictureShare(picture: number): number {
    const marks: number[] = [];
    for (const [id, picks] of this.ballots) {
      const allowed = rankable(this.plan, id);
      if (this.plan.vote !== 'rank' || picks.length === 0 || !allowed.includes(picture)) continue;
      const last = allowed.length - 1;
      const at = picks.indexOf(picture);
      marks.push((last - (at >= 0 ? at : (picks.length + last) / 2)) / last);
    }
    return marks.length === 0 ? 0 : marks.reduce((a, b) => a + b, 0) / marks.length;
  }

  slotVotes(slot: number): number {
    if (this.plan.vote !== 'part') return 0;
    return [...this.ballots.values()].filter((b) => b[0] === slot).length;
  }

  score(player: string): number {
    const mine = this.plan.slots.filter((s) => s.player === player);
    if (this.plan.vote === 'part') {
      const votes = mine.reduce((n, s) => n + this.slotVotes(s.index), 0);
      return Math.round((TOP_SCORE * votes) / (this.ids.length - 1));
    }
    if (mine.length === 0) return 0;
    return Math.round((TOP_SCORE * mine.reduce((n, s) => n + this.pictureShare(s.picture), 0)) / mine.length);
  }

  // Pictures with their place, best first; equal shares share a place.
  ranking(): { picture: number; share: number; place: number }[] {
    const rows = this.plan.pictures.map((p) => ({ picture: p.index, share: this.pictureShare(p.index) }));
    rows.sort((a, b) => b.share - a.share || a.picture - b.picture);
    return rows.map((r) => ({ ...r, place: 1 + rows.filter((o) => o.share > r.share + 1e-9).length }));
  }
}

// The longest a round can take: three turns, and four pictures of three (rooms of four).
export const MAX_ROUND_MS =
  3 * (READ_MS + DRAW_MS) + 2 * PASS_MS + SETTLE_MS + 4 * (3 * UNFOLD_MS + ADMIRE_MS) + VOTE_MS + RESULT_MS;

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
