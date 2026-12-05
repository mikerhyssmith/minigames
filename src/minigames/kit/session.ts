// Pure game clock and lifecycle (no DOM, unit-tested in Node). It turns elapsed
// time since start() into whole 1/60 s simulation steps, and enforces the
// MinigameInstance rules: nothing before start(), finish reported at most once,
// end() returns the score finish already reported, nothing after the end.

export const STEP_HZ = 60;
export const STEP_MS = 1000 / STEP_HZ;

export type Phase = 'ready' | 'playing' | 'over';

// How many whole steps fit in elapsedMs. Integer maths on purpose: 30 s must be
// exactly 1800 steps, not 1799 because of float error.
export function stepsDue(elapsedMs: number): number {
  if (!(elapsedMs > 0)) return 0;
  return Math.floor((elapsedMs * STEP_HZ) / 1000 + 1e-6);
}

// Simulation time in ms after `steps` steps.
export function stepTime(steps: number): number {
  return (steps * 1000) / STEP_HZ;
}

export interface SessionOptions {
  durationMs: number;
  now(): number;                          // wall clock in ms (performance.now)
  update(dtMs: number, t: number): void;  // one step; t is game time in ms at the END of the step
  score(): number;                        // score if time runs out
  onFinish(score: number): void;          // called once, from finish()
  // The round's score, told once and before anything else hears it: from finish() ahead of
  // onFinish, or from end() at time-up. Never both.
  handIn?(score: number): void;
}

export class Session {
  phase: Phase = 'ready';
  private t0 = 0;
  private steps = 0;
  private finalScore: number | null = null;

  constructor(private o: SessionOptions) {}

  // Game time simulated so far, in ms.
  get t(): number {
    return stepTime(this.steps);
  }

  // Game time right now, in ms: the wall clock since start, not rounded down
  // to a step. 0 before start, the simulated time once the game is over.
  now(): number {
    if (this.phase === 'ready') return 0;
    if (this.phase === 'over') return this.t;
    return Math.max(0, Math.min(this.o.now() - this.t0, this.o.durationMs));
  }

  // `lateMs`: how long ago the shared game clock started, if this phone is late (it reloaded in the
  // middle of the round). The game's time then begins there, and the steps it has missed run at once,
  // as for a phone that stalled.
  start(lateMs = 0): void {
    if (this.phase !== 'ready') return;
    this.phase = 'playing';
    this.t0 = this.o.now() - Math.max(0, Math.min(lateMs, this.o.durationMs));
  }

  // Runs every step that is due. A stalled phone runs many at once, so it
  // never falls behind the shared clock. Stops at the game's duration.
  advance(): void {
    if (this.phase !== 'playing') return;
    const elapsed = Math.min(this.o.now() - this.t0, this.o.durationMs);
    const due = stepsDue(elapsed);
    while (this.steps < due && this.phase === 'playing') {
      this.steps++;
      this.o.update(STEP_MS, stepTime(this.steps));
    }
  }

  // The game is done early. Ignored unless playing, and only the first call counts.
  finish(score: number): void {
    if (this.phase !== 'playing') return;
    this.finalScore = Math.round(score);
    this.phase = 'over';
    this.o.handIn?.(this.finalScore);
    this.o.onFinish(this.finalScore);
  }

  // Time-up. Catches up first so the last steps are not lost; if the game
  // finishes during that, its score stands.
  end(): number {
    if (this.finalScore === null) {
      this.advance();
      if (this.finalScore === null) {
        this.finalScore = Math.round(this.o.score());
        this.phase = 'over';
        this.o.handIn?.(this.finalScore);
      }
    }
    return this.finalScore;
  }
}
