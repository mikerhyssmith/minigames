// Contract between the phone shell and a minigame. Minigames are plain
// TypeScript + DOM/canvas, with no framework.

export interface MinigamePlayer {
  id: string;
  name: string;
  colour: string; // hex, from the shared palette
  character: string; // a CharacterId, unique in the room
}

// One message of the game channel. `at` is ms since go (the server's receive time).
export interface GameMessage {
  from: string; // player id
  at: number;
  data: unknown;
}

export interface MinigameContext {
  seed: number;        // same for every player this round; use createRng(seed)
  durationMs: number;  // maximum play time, from the game's meta
  me: MinigamePlayer;
  players: MinigamePlayer[]; // everyone in this round, same order on every phone
  // Ms since go on the synced server clock (negative before go). Normally 0 when the game starts;
  // a phone that reloaded in the middle of the round mounts its game later than that, and a kit
  // game starts its clock from it, so its time is the same as everyone else's.
  now(): number;
  // Live progress for the stage's race view, 0..1. Call as often as you
  // like; the shell throttles it.
  reportProgress(value: number): void;
  // Call at most once if the player completes the game before time-up.
  finish(score: number): void;
  // Game channel (docs/minigames.md): phones talk through the room server.
  // A normal message goes to everyone including this phone (the echo is the
  // truth); a volatile one goes to everyone else and is not kept. data is JSON,
  // at most 200 bytes serialised; by convention an array starting with a tag.
  send(data: unknown, opts?: { volatile?: boolean }): void;
  // Messages that arrived before the first handler was registered are delivered
  // to it, in order, when it is. Returns a function that removes the handler.
  onMessage(handler: (m: GameMessage) => void): () => void;
}

// A line for the announcer: recorded clips in a row, a player's name being one of them. Not every name has a
// clip; `plain` is the line to use then. New lines need recording (docs/sound.md).
export type SpokenPart = string | { name: string };
export interface SpokenLine { say: readonly SpokenPart[]; plain?: readonly SpokenPart[] }

// What a stage view gets. It depends on nothing else, so after a reload of
// the stage it draws the same picture as before.
export interface StageContext {
  seed: number;
  durationMs: number;
  players: MinigamePlayer[];
  now(): number; // ms since go, on the synced clock (negative before go)
  onMessage(handler: (m: GameMessage) => void): () => void; // the stream the phones get, volatile included, replay included
  // The announcer, if the stage has one. Only for a moment that has just happened: never while catching up on a replay.
  say?(line: SpokenLine): void;
}

export interface StageViewInstance {
  destroy(): void;
  // Optional: a short text for the stage's header, shown in place of the race count
  // ("3 of 5 finished") while this view is up. The stage calls it every frame as it
  // renders the header, so it must be cheap and must come from the same state as the picture.
  // An empty string (or a throw) falls back to the count.
  status?(): string;
}

export interface StageViewModule {
  // Fill the container: the whole area of the stage's live screen below its header.
  mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance;
}

export interface MinigameInstance {
  // Called exactly at "go". Before this, show a ready state and ignore input.
  start(): void;
  // Called by the shell at time-up if finish() has not been called.
  // Stop accepting input and return the final score.
  end(): number;
  // Remove listeners, cancel timers and animation frames.
  destroy(): void;
}

export interface MinigameModule {
  // Fill the container (the whole phone screen, portrait).
  mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance;
}
