import type { ClientMessage, GameItem } from '../src/shared/protocol';

// What a file in scripts/bot-players exports.
export interface BotPlayer {
  plan?: unknown;
  sender?: unknown;
}
export interface BotRound {
  receive(items: readonly GameItem[]): void;
  stop(): void;
}
export function rand(a?: number, b?: number): number;
export function randInt(a: number, b: number): number;
export function playRound(opts: {
  player?: BotPlayer;
  game: string;
  round: number;
  seed: number;
  ids: readonly string[];
  me: string;
  goAt: number;
  durationMs: number;
  now(): number;
  send(msg: ClientMessage): void;
}): BotRound;
