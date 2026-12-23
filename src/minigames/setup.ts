// The party setup (docs/flow.md): which games a party is drawn from and how many it plays. Pure; used by
// the Director, the host's menu and the stage. Not in meta.ts, which the scripts load without a bundler
// and so may not import anything.
import { COUNTDOWN_MS, INTRO_MS, PARTY_LENGTH, ROUND_END_HOLD_MS, STANDINGS_MS, revealDurationMs } from '../shared/constants';
import type { PartySetup } from '../shared/protocol';
import { DEFAULT_PACK, MINIGAMES, PACK_ROUNDS, packOf, packs, rulesOf } from './meta';

export function packTitle(pack: string): string { return pack.charAt(0).toUpperCase() + pack.slice(1); }

// The games a pack offers: its unparked ones, or all of them if the whole pack is parked (which the
// menu shows only when the pack was asked for by name).
export function packGames(pack: string): string[] {
  const all = Object.keys(MINIGAMES).filter((id) => packOf(id) === pack);
  const open = all.filter((id) => !MINIGAMES[id]!.parked);
  return open.length > 0 ? open : all;
}

// The packs on the host's menu, the default first: those with an unparked game, those named on the
// address, and those the setup already draws from.
export function menuPacks(setup: PartySetup, named: string[] = []): string[] {
  const shown = packs().filter(
    (p) => named.includes(p) || packGames(p).some((id) => !MINIGAMES[id]!.parked || setup.games.includes(id)),
  );
  return shown.sort((a, b) => Number(b === DEFAULT_PACK) - Number(a === DEFAULT_PACK));
}

// Whole packs. One pack alone plays its own number of rounds, if it has one (PACK_ROUNDS).
export function setupOf(packIds: string[], rounds?: number): PartySetup {
  const own = packIds.length === 1 ? PACK_ROUNDS[packIds[0]!] : undefined;
  return { games: inOrder(packIds.flatMap(packGames)), rounds: rounds ?? own ?? PARTY_LENGTH };
}

// Known games once each, in MINIGAMES order, so equal setups are equal lists.
export function inOrder(games: string[]): string[] {
  return Object.keys(MINIGAMES).filter((id) => games.includes(id));
}

export function sameSetup(a: PartySetup, b: PartySetup): boolean {
  return a.rounds === b.rounds && a.games.join() === b.games.join();
}

// Why this many players cannot play this setup, in a word or two for the start button; '' if they can.
export function setupProblem(setup: PartySetup, players: number): string {
  if (setup.games.length === 0) return 'Pick a game';
  const need = Math.min(...setup.games.map((id) => MINIGAMES[id]?.minPlayers ?? 1));
  return need > players ? `Needs ${need} players` : '';
}

// "5 rounds of Sports" when the setup is whole packs and that fits `max` characters, else "5 rounds, 7 games".
export function describeSetup(setup: PartySetup, max = 30): string {
  const rounds = `${setup.rounds} ${setup.rounds === 1 ? 'round' : 'rounds'}`;
  const n = setup.games.length;
  if (n === 0) return 'No games picked';
  const inIt = [...new Set(setup.games.map(packOf))];
  const whole = sameSetup(setup, setupOf(inIt, setup.rounds));
  const named = `${rounds} of ${inIt.map(packTitle).join(' + ')}`;
  return whole && named.length <= max ? named : `${rounds}, ${n} ${n === 1 ? 'game' : 'games'}`;
}

// How long a game's intro lasts: INTRO_MS, or longer if the announcer needs it to read the rules out. The recorded
// voice takes 49 to 60 ms a character over every game's line (69 for the shortest, which fits INTRO_MS easily), so
// this leaves a second or so to take in the picture. test/stage/speech.test.ts holds it against the recordings.
const SPEECH_MS_PER_CHAR = 65;
export function introMs(game: string): number {
  const line = `Final round is ${MINIGAMES[game]?.title ?? ''}. ${rulesOf(game)}`;
  return Math.max(INTRO_MS, line.length * SPEECH_MS_PER_CHAR);
}

// The longest a party can take: the longest games these players may be dealt, each running its full
// time. Most parties end sooner. The draw repeats games only once all have been played, as this does.
export function setupMinutes(setup: PartySetup, players: number): number {
  const times = setup.games.map((id) => MINIGAMES[id]!).filter((g) => g.minPlayers <= players).map((g) => g.durationMs + introMs(g.id)).sort((a, b) => b - a);
  if (times.length === 0) return 0;
  const show = COUNTDOWN_MS + ROUND_END_HOLD_MS + revealDurationMs(players) + STANDINGS_MS;
  let ms = 0;
  for (let i = 0; i < setup.rounds; i++) ms += times[i % times.length]! + show;
  return Math.ceil(ms / 60_000);
}
