import type { Award, RoundResult, Standing } from '../shared/protocol';
import { PARTICIPATION_POINTS, PLACEMENT_POINTS } from '../shared/constants';

export type ScoringDirection = 'higher-wins' | 'lower-wins';

export interface RoundEntry {
  playerId: string;
  score: number | null;
}

export function placementPoints(place: number): number {
  return PLACEMENT_POINTS[place - 1] ?? PARTICIPATION_POINTS;
}

// Best to worst. Ties share a place (1, 1, 3). Players without a result share
// the place after the last scored player and get no points. Entries that tie
// keep their input order, so pass them in join order. `points` (a game's meta) gives points by score
// instead of by place.
export function rankRound(
  entries: RoundEntry[],
  direction: ScoringDirection,
  points?: Readonly<Record<number, number>>,
): RoundResult[] {
  const scored = entries.filter((e) => e.score !== null);
  const unscored = entries.filter((e) => e.score === null);
  const sign = direction === 'higher-wins' ? -1 : 1;
  scored.sort((a, b) => sign * (a.score! - b.score!));

  const results: RoundResult[] = [];
  scored.forEach((e, i) => {
    const prev = results[i - 1];
    const place = prev && prev.score === e.score ? prev.place : i + 1;
    results.push({ playerId: e.playerId, score: e.score, place, points: points ? (points[e.score!] ?? 0) : placementPoints(place) });
  });
  const lastPlace = scored.length + 1;
  for (const e of unscored) {
    results.push({ playerId: e.playerId, score: null, place: lastPlace, points: 0 });
  }
  return results;
}

// Ranks by total, highest first. Ties share a rank. Input order breaks ties in the list order.
export function rankTotals(totals: { playerId: string; score: number }[]): Map<string, number> {
  const sorted = [...totals].sort((a, b) => b.score - a.score);
  const ranks = new Map<string, number>();
  sorted.forEach((t, i) => {
    const prev = sorted[i - 1];
    ranks.set(t.playerId, prev && prev.score === t.score ? ranks.get(prev.playerId)! : i + 1);
  });
  return ranks;
}

export function computeStandings(
  totals: { playerId: string; score: number }[],
  previousRanks: Map<string, number> | null,
): Standing[] {
  const ranks = rankTotals(totals);
  return totals
    .map((t) => ({
      playerId: t.playerId,
      score: t.score,
      rank: ranks.get(t.playerId)!,
      previousRank: previousRanks ? (previousRanks.get(t.playerId) ?? null) : null,
    }))
    .sort((a, b) => a.rank - b.rank); // stable: ties stay in join order
}

export interface RoundAwardInput {
  standings: Standing[];       // in join order or any order; ties go to the earliest in joinOrder
  joinOrder: string[];
  winnersByRound: string[][];  // player ids that took place 1 in each finished round, oldest first
}

function earliest(ids: string[], joinOrder: string[]): string[] {
  return [...ids].sort((a, b) => joinOrder.indexOf(a) - joinOrder.indexOf(b));
}

export function roundAwards(input: RoundAwardInput): Award[] {
  const { standings, joinOrder, winnersByRound } = input;
  const awards: Award[] = [];

  let best: { playerId: string; up: number } | null = null;
  for (const id of joinOrder) {
    const s = standings.find((x) => x.playerId === id);
    if (!s || s.previousRank === null) continue;
    const up = s.previousRank - s.rank;
    if (up >= 2 && (!best || up > best.up)) best = { playerId: id, up };
  }
  if (best) {
    awards.push({ id: 'biggest-climber', title: 'Biggest climber', playerId: best.playerId, detail: `Up ${best.up} places` });
  }

  // Streak = consecutive rounds won, ending with the latest one.
  const latest = winnersByRound[winnersByRound.length - 1] ?? [];
  let roll: { playerId: string; streak: number } | null = null;
  for (const id of earliest(latest, joinOrder)) {
    let streak = 0;
    for (let r = winnersByRound.length - 1; r >= 0 && winnersByRound[r]!.includes(id); r--) streak++;
    if (streak >= 2 && (!roll || streak > roll.streak)) roll = { playerId: id, streak };
  }
  if (roll) {
    awards.push({ id: 'on-a-roll', title: 'On a roll', playerId: roll.playerId, detail: `${roll.streak} wins in a row` });
  }
  return awards;
}

export function finaleAwards(input: RoundAwardInput): Award[] {
  const { standings, joinOrder, winnersByRound } = input;
  const awards: Award[] = [];

  const top = standings.filter((s) => s.rank === 1).map((s) => s.playerId);
  const champion = earliest(top, joinOrder)[0];
  if (champion) {
    const total = standings.find((s) => s.playerId === champion)!.score;
    awards.push({ id: 'champion', title: 'Champion', playerId: champion, detail: `${total} points` });
  }

  let mostWins: { playerId: string; wins: number } | null = null;
  for (const id of joinOrder) {
    const wins = winnersByRound.filter((w) => w.includes(id)).length;
    if (wins >= 2 && (!mostWins || wins > mostWins.wins)) mostWins = { playerId: id, wins };
  }
  if (mostWins && mostWins.playerId !== champion) {
    awards.push({ id: 'most-wins', title: 'Most wins', playerId: mostWins.playerId, detail: `${mostWins.wins} round wins` });
  }
  return awards;
}
