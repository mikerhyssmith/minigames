// The rules of Sneak Peek, with no DOM: who draws what, the four answers for each drawing, the show's
// phases and the scores. Every phone and the stage run this on the same ordered stream (the game channel).
//
//   ['i', ...], ['d', ...]   ink and done (doodle/drawing.ts)
//   ['g', reveal, option]    my one guess at a drawing

import { createRng } from '../../shared/rng';
import { DRAW_MS, type Msg, PASS_MS, READ_MS, SETTLE_MS, Turns } from '../doodle/drawing';
import { ROWS } from './words';

export * from '../doodle/drawing';

export const ALL_IN_MS = 600;     // after the last guess, before the answer
export const ANSWER_MS = 2800;
export const RESULT_MS = 6000;    // every drawing on the wall
export const TOP = 100;           // for a guess the moment a drawing starts to show
export const LEAST = 50;          // for one at the last moment

export const STYLES = ['peel', 'spot', 'pixels', 'rub', 'tiles', 'zoom'] as const;
export type Style = (typeof STYLES)[number];

export interface Slot {
  index: number;
  player: string;
  turn: number;
  word: string;
  options: string[]; // four, the word among them
  style: Style;      // how the stage uncovers it
}

// Two drawings each in a small room, so there is something to guess.
export const turnsFor = (players: number): number => (players <= 4 ? 2 : 1);
// A big room has more drawings to get through.
export const revealMsFor = (players: number): number => (players > 8 ? 7000 : 9000);

// The Director deals this game's rounds from one deck (meta.dealt): the low 3 bits of the seed count the
// rounds, the rest is the deck. A round's answers come from half of the rows and its red herrings from the
// other half, so no word is seen twice in a round, and no answer comes back in eight rounds.
export const HANDS = 8;
export function makeSlots(seed: number, ids: readonly string[]): Slot[] {
  const hand = (seed >>> 0) % HANDS;
  const deck = createRng(Math.floor((seed >>> 0) / HANDS));
  const rows = deck.shuffle(ROWS).map((r) => deck.shuffle(r));
  const half = rows.length / 2;
  const rng = createRng(seed ^ 0x2545f491);
  const mine = hand % 2;
  const answers = rng.shuffle(rows.slice(mine * half, (mine + 1) * half));
  const others = rng.shuffle(rows.slice((1 - mine) * half, (2 - mine) * half));
  const at = Math.floor(hand / 2);

  // The order the drawings are shown in: a turn at a time, in no order anyone can work out.
  const order: { player: string; turn: number }[] = [];
  for (let turn = 0; turn < turnsFor(ids.length); turn++) {
    const round = rng.shuffle(ids);
    if (round.length > 1 && round[0] === order.at(-1)?.player) round.push(round.shift()!);
    order.push(...round.map((player) => ({ player, turn })));
  }
  const styles = ['peel' as Style, ...rng.shuffle(STYLES.slice(1))];
  return order.map(({ player, turn }, index) => {
    const row = answers[index]!;
    const word = row[at]!;
    const twin = rng.pick(row.filter((w) => w !== word));
    const options = rng.shuffle([word, twin, ...rng.shuffle(others[index]!).slice(0, 2)]);
    return { index, player, turn, word, options, style: styles[index % styles.length]! };
  });
}

export type Phase =
  | { kind: 'draw'; turn: number; start: number; open: number; end: number }
  | { kind: 'settle'; start: number; end: number }
  | { kind: 'guess'; slot: number; start: number; end: number; full: number } // full: when it would end by itself
  | { kind: 'answer'; slot: number; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

export interface Guess { option: number; at: number; right: boolean; points: number }

export class Show extends Turns {
  readonly slots: Slot[];
  readonly revealMs: number;
  private guesses = new Map<number, Map<string, Guess>>();

  constructor(seed: number, ids: readonly string[]) {
    super(ids, turnsFor(ids.length));
    this.slots = makeSlots(seed, ids);
    this.revealMs = revealMsFor(ids.length);
  }

  protected get inkUntil(): number {
    return this.showStart;
  }
  get showStart(): number {
    return this.turnTimes(this.turns - 1).end + SETTLE_MS;
  }
  slotOf(turn: number, player: string): Slot | undefined {
    return this.slots.find((s) => s.turn === turn && s.player === player);
  }
  inkOf(slot: Slot) {
    return this.ink(slot.turn, slot.player);
  }
  // Blank paper is not shown. Only settled once the show has started.
  shown(): Slot[] {
    return this.slots.filter((s) => this.inkOf(s).strokes.length > 0);
  }
  guessesAt(slot: number): ReadonlyMap<string, Guess> {
    return this.guesses.get(slot) ?? new Map<string, Guess>();
  }

  // When each shown drawing starts, stops taking guesses and gives way to the next.
  private times(): { slot: Slot; start: number; end: number; next: number }[] {
    let start = this.showStart;
    return this.shown().map((slot) => {
      const got = this.guessesAt(slot.index);
      const full = start + this.revealMs;
      const allIn = got.size > 0 && got.size === this.ids.length - 1;
      const end = allIn ? Math.min(full, Math.max(...[...got.values()].map((g) => g.at)) + ALL_IN_MS) : full;
      const row = { slot, start, end, next: end + ANSWER_MS };
      start = row.next;
      return row;
    });
  }

  phaseAt(t: number): Phase {
    for (let turn = 0; turn < this.turns; turn++) {
      const times = this.turnTimes(turn);
      if (t < times.end) return { kind: 'draw', turn, ...times };
    }
    let start = this.showStart;
    if (t < start) return { kind: 'settle', start: start - SETTLE_MS, end: start };
    for (const row of this.times()) {
      if (t < row.end) return { kind: 'guess', slot: row.slot.index, start: row.start, end: row.end, full: row.start + this.revealMs };
      if (t < row.next) return { kind: 'answer', slot: row.slot.index, start: row.end, end: row.next };
      start = row.next;
    }
    const wall = this.shown().length > 0 ? RESULT_MS : 0;
    if (t < start + wall) return { kind: 'result', start, end: start + wall };
    return { kind: 'over', start: start + wall, end: Infinity };
  }
  get overAt(): number {
    const last = this.times().at(-1);
    return last ? last.next + RESULT_MS : this.showStart;
  }

  handle(m: Msg): void {
    if (!Array.isArray(m.data) || !this.ids.includes(m.from)) return;
    const [tag, ...rest] = m.data as unknown[];
    if (this.drew(m, tag, rest) || tag !== 'g') return;
    const [index, option] = rest;
    const p = this.phaseAt(m.at);
    if (p.kind !== 'guess' || p.slot !== index || typeof option !== 'number') return;
    const slot = this.slots[p.slot]!;
    if (slot.player === m.from || slot.options[option] === undefined) return;
    let got = this.guesses.get(p.slot);
    if (!got) this.guesses.set(p.slot, (got = new Map()));
    if (got.has(m.from)) return; // one go each
    const right = slot.options[option] === slot.word;
    got.set(m.from, { option, at: m.at, right, points: right ? this.worth(m.at - p.start) : 0 });
  }

  // What a right guess is worth, this long after the drawing began to show.
  worth(ms: number): number {
    return Math.round(TOP - (TOP - LEAST) * Math.min(1, Math.max(0, ms / this.revealMs)));
  }

  // What a drawing earned its artist: the average of what everyone else got from it.
  artistPoints(slot: Slot): number {
    let sum = 0;
    for (const g of this.guessesAt(slot.index).values()) sum += g.points;
    return this.ids.length > 1 ? Math.round(sum / (this.ids.length - 1)) : 0;
  }

  score(player: string): number {
    let sum = 0;
    for (const slot of this.slots) {
      sum += slot.player === player ? this.artistPoints(slot) : (this.guessesAt(slot.index).get(player)?.points ?? 0);
    }
    return sum;
  }
}

export const MAX_SCORE = 12 * TOP; // twelve drawings at most

// The longest a round can take, whatever the room.
export const MAX_ROUND_MS = Math.max(
  ...Array.from({ length: 12 }, (_, i) => i + 1).map((n) => {
    const turns = turnsFor(n);
    return turns * (READ_MS + DRAW_MS) + (turns - 1) * PASS_MS + SETTLE_MS + n * turns * (revealMsFor(n) + ANSWER_MS) + RESULT_MS;
  }),
);
