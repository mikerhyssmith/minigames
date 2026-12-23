// The rules of Imposter, with no DOM and no clock of their own: a pure function of the seed, the round's
// players and the ordered stream of the game channel. Every phone, the stage and the bots fold the same
// stream, so they agree on when each phase ends without anyone being in charge.
//
//   answer    everyone answers their question; ends when all have, or at ANSWER_MS
//   discuss   the real question and all the answers are up; voting is open the whole time
//   lastCall  the two minutes are over: a few seconds for whoever has not voted
//   verdict   the votes, then the imposter
//   over
//
// Messages: ['a', text or player id] an answer (the first one counts), ['v', player id] a vote (the last
// one counts), and from the server ['@away'] / ['@back'] when a phone drops or returns.

import { createRng } from '../../shared/rng';
import { AWAY_TAG, BACK_TAG } from '../../shared/constants';
import { hasGlyph } from '../pixel/font';
import { QUESTIONS, type Kind } from './questions';

export const ANSWER_MS = 60_000;
export const ANSWER_GRACE_MS = 1_000;  // phones hand in a half-typed answer at ANSWER_MS: time for it to arrive
export const DISCUSS_MS = 120_000;
export const LAST_CALL_MS = 15_000;
export const ALL_ANSWERED_MS = 800;    // from the last answer to the answers going up
export const ALL_VOTED_MS = 2_000;     // from the last vote to the verdict: a slip of the thumb can still be put right
export const SUSPENSE_AT = 4_000;      // verdict: the votes until here, then "the imposter was..."
export const UNMASK_AT = 6_500;        // ...and here the answer
export const VERDICT_MS = 15_000;
export const MAX_ROUND_MS = ANSWER_MS + ANSWER_GRACE_MS + DISCUSS_MS + LAST_CALL_MS + VERDICT_MS;
export const MAX_ANSWER = 24;
export const MAX_DIGITS = 7;
export const MIN_PLAYERS = 3;

export const ANSWER_TAG = 'a';
export const VOTE_TAG = 'v';

export const SCORE = { got_away: 3, caught_them: 2, fooled: 1, busted: 0 } as const; // points: the game's meta

export interface Setup {
  ids: string[];
  imposter: string;
  kind: Kind;
  real: string;   // the question everyone but the imposter has
  fake: string;   // the imposter's
}

// The question is seed % QUESTIONS.length (meta.variants: the Director avoids repeats). The imposter is
// drawn afresh from the seed every round, so the same player can be it twice running.
export function setup(seed: number, players: readonly { id: string; name: string }[]): Setup {
  const q = QUESTIONS[(seed >>> 0) % QUESTIONS.length]!;
  const rng = createRng(seed);
  const imposter = players[rng.int(players.length)]!.id;
  const flip = rng.next() < 0.5;
  const subject = players[rng.int(players.length)]!.name;
  const fill = (s: string): string => s.replaceAll('{name}', () => subject);
  const [a, b] = q.pair;
  return { ids: players.map((p) => p.id), imposter, kind: q.kind, real: fill(flip ? b : a), fake: fill(flip ? a : b) };
}

export function questionFor(s: Setup, id: string): string {
  return id === s.imposter ? s.fake : s.real;
}

// What the pixel font can show of what was typed: accents folded, anything else without a glyph dropped.
// A number is its digits.
export function cleanAnswer(raw: string, kind: Kind = 'text'): string {
  if (kind === 'number') return raw.replace(/[^0-9]/g, '').slice(0, MAX_DIGITS);
  const folded = raw.normalize('NFKD').replace(/[\u2018\u2019`]/g, "'").replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ');
  return Array.from(folded).filter(hasGlyph).join('').replace(/ +/g, ' ').trim().slice(0, MAX_ANSWER).trim();
}

export interface State {
  setup: Setup;
  answers: ReadonlyMap<string, string>; // player -> text, or a player id for a 'who' question
  votes: ReadonlyMap<string, string>;   // voter -> suspect
  away: ReadonlySet<string>;
  answerEnd: number;                    // ms since go; moved forward when everyone is in
  voteEnd: number;
}

export type Phase = 'answer' | 'discuss' | 'lastCall' | 'verdict' | 'over';

const latestVoteEnd = (answerEnd: number): number => answerEnd + DISCUSS_MS + LAST_CALL_MS;

export function start(s: Setup): State {
  const answerEnd = ANSWER_MS + ANSWER_GRACE_MS;
  return { setup: s, answers: new Map(), votes: new Map(), away: new Set(), answerEnd, voteEnd: latestVoteEnd(answerEnd) };
}

export function phaseAt(s: State, t: number): Phase {
  if (t < s.answerEnd) return 'answer';
  if (t < s.voteEnd) return t < s.answerEnd + DISCUSS_MS ? 'discuss' : 'lastCall';
  return t < s.voteEnd + VERDICT_MS ? 'verdict' : 'over';
}

export function apply(s: State, m: { from: string; at: number; data: unknown }): State {
  const { ids, kind } = s.setup;
  if (!Array.isArray(m.data) || !ids.includes(m.from)) return s;
  const [tag, value] = m.data as [unknown, unknown];
  const answering = m.at < s.answerEnd;
  const voting = !answering && m.at < s.voteEnd;
  let next: State;
  if (tag === ANSWER_TAG && answering && typeof value === 'string' && !s.answers.has(m.from)) {
    const answer = kind === 'who' ? (ids.includes(value) ? value : '') : cleanAnswer(value, kind);
    if (!answer) return s;
    next = { ...s, answers: new Map(s.answers).set(m.from, answer) };
  } else if (tag === VOTE_TAG && voting && typeof value === 'string' && value !== m.from && ids.includes(value)) {
    next = { ...s, votes: new Map(s.votes).set(m.from, value) };
  } else if (tag === AWAY_TAG || tag === BACK_TAG) {
    const away = new Set(s.away);
    if (tag === AWAY_TAG) away.add(m.from);
    else away.delete(m.from);
    next = { ...s, away };
  } else return s;

  // Whoever is here has answered (or voted): do not sit out the clock. With nobody here there is nobody to hurry for.
  const here = ids.filter((id) => !next.away.has(id));
  const all = (done: ReadonlyMap<string, string>): boolean => here.length > 0 && here.every((id) => done.has(id));
  if (answering && all(next.answers)) {
    const answerEnd = Math.min(next.answerEnd, m.at + ALL_ANSWERED_MS);
    return { ...next, answerEnd, voteEnd: latestVoteEnd(answerEnd) };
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

export function scoreOf(s: State, id: string): number {
  if (id === s.setup.imposter) return caught(s) ? SCORE.busted : SCORE.got_away;
  return caught(s) ? SCORE.caught_them : SCORE.fooled;
}

// Time left on the phase's clock, ms (0 when it has none).
export function timeLeft(s: State, t: number): number {
  switch (phaseAt(s, t)) {
    case 'answer': return Math.max(0, Math.min(ANSWER_MS, s.answerEnd) - t);
    case 'discuss': return s.answerEnd + DISCUSS_MS - t;
    case 'lastCall': return s.voteEnd - t;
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
