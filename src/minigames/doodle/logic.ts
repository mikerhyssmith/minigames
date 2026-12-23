// The rules of Foldover, with no DOM: who draws which section of which picture, the ink on the wire,
// the show's phases and the scores. Every phone and the stage run this on the same ordered stream
// (the game channel), so they agree without anyone being in charge.
//
// The ink, and each player's clock while they draw, are in drawing.ts, shared with the pack's other games.
//
//   ['i', ...], ['d', ...]       ink and done (drawing.ts)
//   ['v', picture, picture...]   my ranking so far, closest to the prompt first
//   ['p', slot]                  the section I like best (rooms of up to three)

import { createRng } from '../../shared/rng';
import { DRAW_MS, type Ink, type Msg, PASS_MS, READ_MS, SETTLE_MS, Turns } from './drawing';
import { PROMPTS, type Prompt } from './prompts';

export * from './drawing';

export const SECTION_NAMES = ['HEAD', 'BODY', 'LEGS', 'FLOOR'] as const;

export const UNFOLD_MS = 1400;     // per section
export const ADMIRE_MS = 3200;     // the whole picture, its prompt and its artists
export const VOTE_MS = 25000;
export const VOTE_HOLD_MS = 1500;  // after the last vote: time to change your mind
export const RESULT_MS = 7000;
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

// ---- the show ------------------------------------------------------------

export type Phase =
  | { kind: 'draw'; turn: number; start: number; open: number; end: number } // the pen works from `open`
  | { kind: 'settle'; start: number; end: number }
  | { kind: 'reveal'; picture: number; start: number; end: number }
  | { kind: 'vote'; start: number; end: number }
  | { kind: 'result'; start: number; end: number }
  | { kind: 'over'; start: number; end: number };

const revealMs = (p: Picture): number => p.slots.length * UNFOLD_MS + ADMIRE_MS;

export class Show extends Turns {
  readonly plan: Plan;
  readonly ballots = new Map<string, number[]>();  // rank: pictures in order; part: one slot
  private votesIn: number | null = null;

  constructor(seed: number, ids: readonly string[]) {
    super(ids, shape(ids.length).turns);
    this.plan = makePlan(seed, ids);
  }

  inkOf(slot: Slot): Ink {
    return this.ink(slot.turn, slot.player);
  }
  get revealStart(): number {
    return this.turnTimes(this.plan.turns - 1).end + SETTLE_MS;
  }
  protected get inkUntil(): number {
    return this.voteStart;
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
    if (this.drew(m, tag, rest)) return;
    if (tag === 'v' || tag === 'p') {
      if (m.at < this.voteStart || m.at >= this.voteEnd || !this.validBallot(tag, m.from, rest)) return;
      this.ballots.set(m.from, rest as number[]);
      if (this.votesIn === null && this.ids.every((id) => this.hasVoted(id))) this.votesIn = m.at;
    }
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
