// The rules of Imposter, with no DOM and no clock of their own: a pure function of the seed, the round's
// players and the ordered stream of the game channel. Every phone, the stage and the bots fold the same
// stream, so they agree on when each phase ends without anyone being in charge.
//
//   clue      everyone types a one-word clue; ends when all have, or at CLUE_MS
//   discuss   the clues are turned over; voting is open the whole time
//   lastCall  the time is up: a few seconds for whoever has not voted
//   verdict   the votes, then the imposter's face
//   steal     only if caught: the imposter picks the secret word from the card
//   reveal    the secret word
//   over
//
// Messages: ['a', clue] (the first one counts), ['v', player id] a vote (the last one counts), ['g', word]
// the caught imposter's guess (the first one counts), and from the server ['@away'] / ['@back'] when a
// phone drops or returns.

import { createRng } from '../../shared/rng';
import { AWAY_TAG, BACK_TAG } from '../../shared/constants';
import { hasGlyph } from '../pixel/font';
import { CARDS, type Card } from './cards';

export const CLUE_MS = 45_000;
export const CLUE_GRACE_MS = 1_000;    // phones hand in a half-typed clue at CLUE_MS: time for it to arrive
export const DISCUSS_MS = 90_000;
export const LAST_CALL_MS = 15_000;
export const ALL_CLUES_MS = 800;       // from the last clue to the clues going up
export const ALL_VOTED_MS = 2_000;     // from the last vote to the verdict: a slip of the thumb can still be put right
export const SUSPENSE_AT = 4_000;      // verdict: the votes until here, then "the imposter was..."
export const UNMASK_AT = 6_500;        // ...and here the face
export const STEAL_AFTER_MS = 2_500;   // caught: from the face to the words going up on their phone
export const STEAL_MS = 15_000;
export const STEAL_GRACE_MS = 1_000;   // a tap at the last moment still has to arrive
export const GUESS_HOLD_MS = 1_200;    // from the guess to the answer
export const WORD_AFTER_MS = 3_500;    // got away: from the face to the secret word
export const REVEAL_MS = 7_000;
export const MAX_ROUND_MS = CLUE_MS + CLUE_GRACE_MS + DISCUSS_MS + LAST_CALL_MS + UNMASK_AT + STEAL_AFTER_MS + STEAL_MS + STEAL_GRACE_MS + REVEAL_MS;
export const MAX_CLUE = 14;
export const MIN_PLAYERS = 3;

export const CLUE_TAG = 'a';
export const VOTE_TAG = 'v';
export const GUESS_TAG = 'g';

// The outcome, as a score: higher is worth at least as much (the points are in the game's meta).
export const SCORE = { busted: 0, fooled: 1, so_close: 2, nice_catch: 3, stole_it: 4, got_away: 5 } as const;

export interface Setup {
  ids: string[];
  imposter: string;
  card: Card;
  secret: string;
}

// The card is seed % CARDS.length (meta.variants: the Director avoids repeats). The secret word and the
// imposter are drawn afresh from the seed every round, so the same player can be it twice running.
export function setup(seed: number, players: readonly { id: string }[]): Setup {
  const card = CARDS[(seed >>> 0) % CARDS.length]!;
  const rng = createRng(seed);
  const imposter = players[rng.int(players.length)]!.id;
  const secret = card.words[rng.int(card.words.length)]!;
  return { ids: players.map((p) => p.id), imposter, card, secret };
}

// What the pixel font can show of what was typed: accents folded, anything else without a glyph dropped.
export function cleanClue(raw: string): string {
  const folded = raw.normalize('NFKD').replace(/[\u2018\u2019`]/g, "'").replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ');
  return Array.from(folded).filter(hasGlyph).join('').replace(/ +/g, ' ').trim().replace(/[.,!?;:]+$/, '');
}

// A word without its ending, so that "toasting", "toasted" and "toasts" are all "toast".
function stem(word: string): string {
  let w = word.toLowerCase().replace(/[^a-z0-9]/g, '');
  w = w.replace(/ies$/, 'y');
  for (const end of ['ing', 'ed', 'es', 's', 'er', 'y']) {
    if (w.endsWith(end) && w.length - end.length >= 3) {
      w = w.slice(0, -end.length);
      break;
    }
  }
  return w.replace(/e$/, '').replace(/([b-df-hj-np-tv-z])\1$/, '$1');
}

// The word itself, a form of it, or a compound that gives it away ("toaster", "cupcake", "snow" for Snowman).
export function tooClose(clue: string, word: string): boolean {
  const c = clue.toLowerCase().replace(/[^a-z0-9]/g, '');
  const w = word.toLowerCase();
  if (c === w || stem(c) === stem(w)) return true;
  if (w.length >= 4 && (c.startsWith(w) || (c.endsWith(w) && c.length - w.length >= 3))) return true;
  return c.length >= 4 && (w.startsWith(c) || (w.endsWith(c) && w.length - c.length >= 3));
}

// Why a clue will not do, in words for the phone, or null if it will. Every word on the card is refused, not
// only the secret one: refusing just that would tell an imposter which it is.
export function clueProblem(raw: string, card: Card): string | null {
  const clue = cleanClue(raw);
  if (!/[a-z0-9]/i.test(clue)) return 'Type a word';
  if (clue.includes(' ')) return 'Just one word, please';
  if (clue.length > MAX_CLUE) return 'That one is a bit long';
  if (card.words.some((w) => tooClose(clue, w))) return 'Too close to a word on the card';
  return null;
}

export interface State {
  setup: Setup;
  clues: ReadonlyMap<string, string>;
  votes: ReadonlyMap<string, string>;   // voter -> suspect
  guess: { word: string; at: number } | null;
  away: ReadonlySet<string>;
  clueEnd: number;                      // ms since go; moved forward when everyone is in
  voteEnd: number;
}

export type Phase = 'clue' | 'discuss' | 'lastCall' | 'verdict' | 'steal' | 'reveal' | 'over';

const latestVoteEnd = (clueEnd: number): number => clueEnd + DISCUSS_MS + LAST_CALL_MS;

export function start(s: Setup): State {
  const clueEnd = CLUE_MS + CLUE_GRACE_MS;
  return { setup: s, clues: new Map(), votes: new Map(), guess: null, away: new Set(), clueEnd, voteEnd: latestVoteEnd(clueEnd) };
}

// When the imposter's words go up, when that window shuts, and when the secret word is shown.
export const stealStart = (s: State): number => s.voteEnd + UNMASK_AT + STEAL_AFTER_MS;
export function stealEnd(s: State): number {
  const latest = stealStart(s) + STEAL_MS + STEAL_GRACE_MS;
  return s.guess ? Math.min(latest, s.guess.at + GUESS_HOLD_MS) : latest;
}
export const wordAt = (s: State): number => (caught(s) ? stealEnd(s) : s.voteEnd + UNMASK_AT + WORD_AFTER_MS);

export function phaseAt(s: State, t: number): Phase {
  if (t < s.clueEnd) return 'clue';
  if (t < s.voteEnd) return t < s.clueEnd + DISCUSS_MS ? 'discuss' : 'lastCall';
  const word = wordAt(s);
  if (t < word) return caught(s) && t >= stealStart(s) ? 'steal' : 'verdict';
  return t < word + REVEAL_MS ? 'reveal' : 'over';
}

export function apply(s: State, m: { from: string; at: number; data: unknown }): State {
  const { ids, card, imposter } = s.setup;
  if (!Array.isArray(m.data) || !ids.includes(m.from)) return s;
  const [tag, value] = m.data as [unknown, unknown];
  const clueing = m.at < s.clueEnd;
  const voting = !clueing && m.at < s.voteEnd;
  let next: State;
  if (tag === CLUE_TAG && clueing && typeof value === 'string' && !s.clues.has(m.from)) {
    if (clueProblem(value, card)) return s;
    next = { ...s, clues: new Map(s.clues).set(m.from, cleanClue(value)) };
  } else if (tag === VOTE_TAG && voting && typeof value === 'string' && value !== m.from && ids.includes(value)) {
    next = { ...s, votes: new Map(s.votes).set(m.from, value) };
  } else if (tag === GUESS_TAG && m.from === imposter && typeof value === 'string' && card.words.includes(value)) {
    return !s.guess && phaseAt(s, m.at) === 'steal' ? { ...s, guess: { word: value, at: m.at } } : s;
  } else if (tag === AWAY_TAG || tag === BACK_TAG) {
    const away = new Set(s.away);
    if (tag === AWAY_TAG) away.add(m.from);
    else away.delete(m.from);
    next = { ...s, away };
  } else return s;

  // Whoever is here has given a clue (or voted): do not sit out the clock. With nobody here there is nobody to hurry for.
  const here = ids.filter((id) => !next.away.has(id));
  const all = (done: ReadonlyMap<string, string>): boolean => here.length > 0 && here.every((id) => done.has(id));
  if (clueing && all(next.clues)) {
    const clueEnd = Math.min(next.clueEnd, m.at + ALL_CLUES_MS);
    return { ...next, clueEnd, voteEnd: latestVoteEnd(clueEnd) };
  }
  if (voting && all(next.votes)) return { ...next, voteEnd: Math.min(next.voteEnd, m.at + ALL_VOTED_MS) };
  return next;
}

// Suspects with their voters, most votes first; ties in join order.
export function tally(s: State): { id: string; voters: string[] }[] {
  return s.setup.ids
    .map((id) => ({ id, voters: s.setup.ids.filter((v) => s.votes.get(v) === id) }))
    .filter((r) => r.voters.length > 0)
    .sort((a, b) => b.voters.length - a.voters.length);
}

// The player with more votes than anyone else, or null: a tie accuses nobody, so the imposter walks.
export function accused(s: State): string | null {
  const [first, second] = tally(s);
  return first && first.voters.length > (second?.voters.length ?? 0) ? first.id : null;
}

export const caught = (s: State): boolean => accused(s) === s.setup.imposter;
export const stolen = (s: State): boolean => caught(s) && s.guess?.word === s.setup.secret;

export function scoreOf(s: State, id: string): number {
  if (id === s.setup.imposter) return !caught(s) ? SCORE.got_away : stolen(s) ? SCORE.stole_it : SCORE.busted;
  return !caught(s) ? SCORE.fooled : stolen(s) ? SCORE.so_close : SCORE.nice_catch;
}

// Time left on the phase's clock, ms (0 when it has none).
export function timeLeft(s: State, t: number): number {
  switch (phaseAt(s, t)) {
    case 'clue': return Math.max(0, Math.min(CLUE_MS, s.clueEnd) - t);
    case 'discuss': return s.clueEnd + DISCUSS_MS - t;
    case 'lastCall': return s.voteEnd - t;
    case 'steal': return Math.max(0, stealStart(s) + STEAL_MS - t);
    default: return 0;
  }
}

export function clockText(ms: number): string {
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Greedy word wrap to at most `max` characters a line (a longer word is cut).
export function wrap(str: string, max: number): string[] {
  const lines: string[] = [];
  let cur = '';
  for (const word of str.split(' ').filter(Boolean)) {
    if (cur && cur.length + 1 + word.length > max) {
      lines.push(cur);
      cur = '';
    }
    cur = cur ? `${cur} ${word}` : word.slice(0, max);
  }
  if (cur) lines.push(cur);
  return lines;
}
