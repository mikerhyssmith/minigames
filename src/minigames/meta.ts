export interface MinigameMeta {
  id: string;
  title: string;
  instruction: string;  // one line, shown on the intro card
  icon: string;         // a single emoji
  durationMs: number;
  scoring: 'higher-wins' | 'lower-wins';
}

export const MINIGAMES: Record<string, MinigameMeta> = {
  masher: {
    id: 'masher',
    title: 'Thumb Sprint',
    instruction: 'Tap left, right, left, right as fast as you can!',
    icon: '🏃',
    durationMs: 10000,
    scoring: 'higher-wins',
  },
  timing: {
    id: 'timing',
    title: 'Dead Centre',
    instruction: 'Tap to stop the slider in the middle of the target. Five tries!',
    icon: '🎯',
    durationMs: 20000,
    scoring: 'lower-wins',
  },
  memory: {
    id: 'memory',
    title: 'Echo',
    instruction: 'Watch the pattern, then tap it back. It gets longer!',
    icon: '🧠',
    durationMs: 25000,
    scoring: 'higher-wins',
  },
};

export const DEFAULT_PLAYLIST = ['masher', 'timing', 'memory'];

// Human-readable score for the stage and the phone.
export function formatScore(gameId: string, score: number): string {
  switch (gameId) {
    case 'masher':
      return `${score} taps`;
    case 'timing':
      return `${score} off target`;
    case 'memory':
      return `Level ${Math.floor(score / 100)}`;
    default:
      return String(score);
  }
}
