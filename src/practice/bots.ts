// The bots of scripts/bots.mjs, for the page: the same play, from the same files. Loaded when a game is picked.
import { playRound, type BotPlayer, type BotRound } from '../../scripts/bot-brain.mjs';

const players = import.meta.glob<BotPlayer>('../../scripts/bot-players/*.mjs');

export async function loadBot(game: string): Promise<BotPlayer | undefined> {
  return players[`../../scripts/bot-players/${game}.mjs`]?.();
}

export { playRound, type BotPlayer, type BotRound };
