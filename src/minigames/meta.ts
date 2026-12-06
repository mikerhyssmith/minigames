export type Gesture =
  | 'pull-release'
  | 'hold-sides'
  | 'drag'
  | 'tap-spot'
  | 'hold-drag-release'
  | 'tap-timing'
  | 'hold-modulate'
  | 'tap-rhythm';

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
  howTo?: string;      // second line of the intro card, at most 30 characters
  gesture?: Gesture;   // the gesture the intro card and the ready state demonstrate
  par?: number;        // the solo target, in score units
  parked?: boolean;    // never picked at random; an explicit playlist may name it
  // The word the countdown ends on, on the phones and the stage, in place of GO!: for a game whose
  // play opens with a wait, where GO! would be a lie. Three to six characters, or '' for no word at
  // all (100 Metres, which draws its own ON YOUR MARKS three seconds before the gun).
  goWord?: string;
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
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
    parked: true, // retired from the random pool (2026-12): the pool is the sports games
  },
  curling: {
    id: 'curling',
    title: 'Curling',
    instruction: 'Pull back, let go. Every stone in the house scores; closer scores more.',
    icon: '🥌',
    durationMs: 45000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Hold to sweep: goes further.',
    gesture: 'pull-release',
    par: 180,
    scoreRange: [0, 400], // four stones, 0 to 100 each
  },
  skiing: {
    id: 'skiing',
    title: 'Slalom',
    instruction: 'Hold left or right to turn. Go through every gate!',
    icon: '⛷️',
    durationMs: 45000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Let go to tuck and speed up.',
    gesture: 'hold-sides',
    par: 44000,
    scoreRange: [21000, 283200], // 11 200 u at 520 u/s is over 21 s; DNF 200000 + 11200 + 36 * 2000
  },
  rugby: {
    id: 'rugby',
    title: 'Breakaway',
    instruction: 'Drag to sidestep. Score tries; metres break ties!',
    icon: '🏉',
    durationMs: 40000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Step late, into the gap.',
    gesture: 'drag',
    par: 20092,
    scoreRange: [0, 50300], // at most 5 tries * 10000 + net metres (40 a try, under 300)
    parked: true,
  },
  football: {
    id: 'football',
    title: 'Penalty Save',
    instruction: 'Tap where the ball is going. Your keeper dives there!',
    icon: '🧤',
    durationMs: 40000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Dive as it leaves the boot.',
    gesture: 'tap-spot',
    par: 60000,
    scoreRange: [0, 121188], // 12 saves * 10000 + 12 * 99 quality
  },
  archery: {
    id: 'archery',
    title: 'Archery',
    instruction: 'Hold to draw, slide onto the gold, let go to shoot.',
    icon: '🏹',
    durationMs: 42000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Aim off for the wind.',
    gesture: 'hold-drag-release',
    par: 42000,
    scoreRange: [0, 60720], // 60 ring points * 1000 + 6 arrows * 120 closeness
  },
  baseball: {
    id: 'baseball',
    title: 'Home Run Derby',
    instruction: 'Tap before the ball reaches the box. Hit it over the fence!',
    icon: '⚾',
    durationMs: 42000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Watch for the slow ones.',
    gesture: 'tap-timing',
    par: 50000,
    scoreRange: [0, 125640], // 12 home runs * 10000 + 12 * 470 ft
  },
  cycling: {
    id: 'cycling',
    title: 'Keirin',
    instruction: 'Hold when the pacer speeds up. At the bell, sprint on GO!',
    icon: '🚴',
    durationMs: 44000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Save your legs for the bell.',
    gesture: 'hold-modulate',
    par: 38700,
    scoreRange: [25000, 53600], // 480 m at the 19 m/s top speed; DNF 44000 + 20 * 480
  },
  sprint: {
    id: 'sprint',
    title: '100 Metres',
    instruction: 'Tap on the gun, then on the beat. Lowest total over three races wins.',
    icon: '🏃',
    durationMs: 46000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'On the beat, not faster.',
    gesture: 'tap-rhythm',
    par: 31000,
    goWord: '', // the game draws its own ON YOUR MARKS, SET and the gun: a word from the kit would say it twice
    scoreRange: [21000, 83000], // three races of at least 7 s; at most 12000 + 150 * 100 (+500) each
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
    case 'curling':
      return `${score} pts`;
    case 'skiing':
      return score >= 200000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
    case 'rugby': {
      const t = Math.floor(score / 10000);
      const m = score % 10000;
      return `${t} ${t === 1 ? 'try' : 'tries'}, ${m} m`;
    }
    case 'football': {
      const n = Math.floor(score / 10000);
      return `${n} ${n === 1 ? 'save' : 'saves'}`;
    }
    case 'archery':
      return `${Math.floor(score / 1000)} pts`;
    case 'baseball':
      return `${Math.floor(score / 10000)} HR, ${score % 10000} ft`;
    case 'cycling':
      return score > 44000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
    case 'sprint':
      return `${(score / 1000).toFixed(2)}s`;
    default:
      return String(score);
  }
}

// The word a game's countdown ends on (meta.goWord, GO! by default).
export const GO_WORD = 'GO!';
export function goWordOf(game: string): string {
  return MINIGAMES[game]?.goWord ?? GO_WORD;
}
