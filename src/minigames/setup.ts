// The party setup (docs/flow.md): which games a party is drawn from and how many it plays. Pure; used by
// the Director, the host's menu and the stage. Not in meta.ts, which the scripts load without a bundler
// and so may not import anything.
import { COUNTDOWN_MS, INTRO_MS, PARTY_LENGTH, ROUND_END_HOLD_MS, STANDINGS_MS, revealDurationMs } from '../shared/constants';
import type { PartySetup } from '../shared/protocol';
import { DEFAULT_PACK, MINIGAMES, packOf, packs } from './meta';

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

export function setupOf(packIds: string[], rounds = PARTY_LENGTH): PartySetup {
  return { games: inOrder(packIds.flatMap(packGames)), rounds };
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

// About how long a party takes, if every game runs its full time.
export function setupMinutes(setup: PartySetup, players: number): number {
  const n = Math.max(1, setup.games.length);
  const play = setup.games.reduce((sum, id) => sum + (MINIGAMES[id]?.durationMs ?? 0), 0) / n;
  const show = INTRO_MS + COUNTDOWN_MS + ROUND_END_HOLD_MS + revealDurationMs(players) + STANDINGS_MS;
  return Math.max(1, Math.round((setup.rounds * (play + show)) / 60_000));
}
