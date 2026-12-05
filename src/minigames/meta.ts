export interface MinigameMeta {
  id: string;
  title: string;
  instruction: string;  // one line, shown on the intro card
  icon: string;         // a single emoji
  durationMs: number;
  scoring: 'higher-wins' | 'lower-wins';
  // How the stage shows the round: a bar per player (race), the same bars
  // with players marked OUT (survival), or the game's own stage view (custom).
  live: 'race' | 'survival' | 'custom';
  minPlayers: number;  // only picked when at least this many players are connected
  // Optional: the lowest and highest score an honest phone can report. The server clamps results into
  // it, so a modified phone cannot claim an impossible score (docs/netcode.md, "Security").
  scoreRange?: readonly [number, number];
}

export const MINIGAMES: Record<string, MinigameMeta> = {
  masher: {
    id: 'masher',
    title: 'Thumb Sprint',
    instruction: 'Tap left, right, left, right as fast as you can!',
    icon: '🏃',
    durationMs: 10000,
    scoring: 'higher-wins',
    live: 'race',
    minPlayers: 1,
  },
  timing: {
    id: 'timing',
    title: 'Dead Centre',
    instruction: 'Tap to stop the slider in the middle of the target. Five tries!',
    icon: '🎯',
    durationMs: 20000,
    scoring: 'lower-wins',
    live: 'race',
    minPlayers: 1,
  },
  memory: {
    id: 'memory',
    title: 'Echo',
    instruction: 'Watch the pattern, then tap it back. It gets longer!',
    icon: '🧠',
    durationMs: 25000,
    scoring: 'higher-wins',
    live: 'race',
    minPlayers: 1,
  },
  tiles: {
    id: 'tiles',
    title: 'Last Tile',
    instruction: 'Drag to move. Flashing tiles are about to drop!',
    icon: '🟦',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'survival',
    minPlayers: 1,
  },
  beam: {
    id: 'beam',
    title: 'Beam Jump',
    instruction: "Jump the low beams, duck the high ones. One hit and you're out!",
    icon: '⚡',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'survival',
    minPlayers: 1,
  },
  rail: {
    id: 'rail',
    title: 'Rail Rush',
    instruction: 'Tap left or right to switch track and dodge the barriers.',
    icon: '🛤️',
    durationMs: 35000,
    scoring: 'lower-wins',
    live: 'race',
    minPlayers: 1,
  },
  slide: {
    id: 'slide',
    title: 'Slide',
    instruction: 'Pull back and let go. Stop the puck on the bullseye. Three shots!',
    icon: '🥌',
    durationMs: 32000,
    scoring: 'higher-wins',
    live: 'race',
    minPlayers: 1,
  },
  stack: {
    id: 'stack',
    title: 'Stack',
    instruction: 'Tap to drop each block. Line them up to build the tallest tower.',
    icon: '🧱',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'survival',
    minPlayers: 1,
  },
  maze: {
    id: 'maze',
    title: 'Blind Maze',
    instruction: 'Memorise the maze, then find the exit with the walls hidden.',
    icon: '🧩',
    durationMs: 30000,
    scoring: 'lower-wins',
    live: 'race',
    minPlayers: 1,
  },
  vault: {
    id: 'vault',
    title: 'Crack the Vault',
    instruction: 'Turn the dial to each number and hold it steady. Fastest wins.',
    icon: '🔐',
    durationMs: 25000,
    scoring: 'lower-wins',
    live: 'race',
    minPlayers: 1,
  },
  charge: {
    id: 'charge',
    title: 'Overcharge',
    instruction: 'Hold to charge, let go to bank it. Too greedy and it blows!',
    icon: '🔋',
    durationMs: 26000,
    scoring: 'higher-wins',
    live: 'race',
    minPlayers: 1,
  },
  fuse: {
    id: 'fuse',
    title: 'Fuse',
    instruction: "Holding the bomb? Tap a rival to throw it. Don't be holding it when it blows!",
    icon: '💣',
    durationMs: 40000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 2,
  },
  power: {
    id: 'power',
    title: 'Power Struggle',
    instruction: 'Two teams, one meter. Tap as fast as you can to drag it to your side!',
    icon: '🪢',
    durationMs: 20000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 2,
  },
  crossfire: {
    id: 'crossfire',
    title: 'Crossfire',
    instruction: 'One gunner calls the strikes. Everyone else: keep moving and stay out of the circles!',
    icon: '💥',
    durationMs: 25000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 2,
  },
};

export const GAME_IDS = Object.keys(MINIGAMES);

// Human-readable score for the stage and the phone.
export function formatScore(gameId: string, score: number): string {
  switch (gameId) {
    case 'masher':
      return `${score} taps`;
    case 'timing':
      return `${score} off target`;
    case 'memory':
      return `Level ${Math.floor(score / 100)}`;
    case 'tiles':
    case 'beam':
    case 'crossfire':
      return `${(score / 1000).toFixed(1)}s`;
    case 'rail':
    case 'maze':
    case 'vault':
      // Unfinished runs score durationMs plus a penalty, so they are above the limit.
      return score > MINIGAMES[gameId]!.durationMs ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
    case 'slide':
      return `${score} pts`;
    case 'stack': {
      const blocks = Math.floor(score / 100);
      return blocks === 1 ? '1 block' : `${blocks} blocks`;
    }
    case 'charge':
      return `${score} charge`;
    case 'fuse': {
      // hits * 10000 + hold time in hundredths of a second.
      const hits = Math.floor(score / 10000);
      const held = `held ${((score % 10000) / 100).toFixed(1)}s`;
      return `${hits === 0 ? 'No hits' : hits === 1 ? '1 hit' : `${hits} hits`}, ${held}`;
    }
    case 'power': {
      // 1000 (win) or 500 (draw) or 0 (loss), plus taps (at most 400).
      const taps = score >= 1000 ? score - 1000 : score >= 500 ? score - 500 : score;
      return `${score >= 1000 ? 'Won' : score >= 500 ? 'Draw' : 'Lost'}, ${taps === 1 ? '1 tap' : `${taps} taps`}`;
    }
    default:
      return String(score);
  }
}
