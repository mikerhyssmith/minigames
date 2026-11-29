// Contract between the phone shell and a minigame. Minigames are plain
// TypeScript + DOM/canvas, with no framework.

export interface MinigamePlayer {
  id: string;
  name: string;
  colour: string; // hex, from the shared palette
}

export interface MinigameContext {
  seed: number;        // same for every player this round; use createRng(seed)
  durationMs: number;  // maximum play time, from the game's meta
  me: MinigamePlayer;
  players: MinigamePlayer[]; // everyone in this round, same order on every phone
  // Live progress for the stage's race view, 0..1. Call as often as you
  // like; the shell throttles it.
  reportProgress(value: number): void;
  // Call at most once if the player completes the game before time-up.
  finish(score: number): void;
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
