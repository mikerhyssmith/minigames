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
  rules?: string;       // what the announcer reads out over the card, if the instruction alone is not enough
  icon: string;         // a single emoji
  durationMs: number;
  scoring: 'higher-wins' | 'lower-wins';
  // How the stage shows the round: a bar per player (race), the same bars
  // with players marked OUT (survival), or the game's own stage view (custom).
  live: 'race' | 'survival' | 'custom';
  minPlayers: number;  // only picked when at least this many players are connected
  howTo?: string;      // second line of the intro card, at most 30 characters
  gesture?: Gesture;   // the gesture the intro card and the ready state demonstrate
  // The themed set the game belongs to ('sports'); a random party draws from one pack. Games
  // without one are in the 'classic' pack. See packOf, PACKS and DEFAULT_PACK below.
  pack?: string;
  par?: undefined;     // no game has a par, so a stray `par:` is a type error
  parked?: boolean;    // never picked at random; an explicit playlist may name it
  // The word the countdown ends on, on the phones and the stage, in place of GO!: for a game whose
  // play opens with a wait, where GO! would be a lie. Three to six characters, or '' for no word at
  // all (100 Metres, which draws its own ON YOUR MARKS three seconds before the gun).
  goWord?: string;
  // Optional: the lowest and highest score an honest phone can report. The server clamps results into
  // it, so a modified phone cannot claim an impossible score (docs/netcode.md, "Security").
  scoreRange?: readonly [number, number];
  // The game shows its own clock: a round in phases, usually over well before durationMs. The phone and
  // the stage then leave out their bars and countdown for the whole round.
  ownClock?: boolean;
  // Rounds are dealt from one deck: in place of a random seed the Director gives deck * 8 + n, where n
  // counts this game's rounds in the room, so a game can avoid showing the same thing twice.
  dealt?: boolean;
  // The game's stage view has the whole screen: the stage leaves out its header (title and count) as well.
  ownHeader?: boolean;
  // Optional: points by score, in place of placement points, for a game whose result is an outcome and
  // not a race (Imposter). A score that is not listed earns nothing.
  points?: Readonly<Record<number, number>>;
  // Optional: how many different contents the game has (questions). The game uses number `seed % variants`,
  // and the Director picks seeds so that a room sees each one once before any comes round again.
  variants?: number;
  // The server tells the game's channel when a round player's phone drops (['@away']) and returns (['@back']),
  // so a game that waits for everyone does not wait for a dead phone.
  presence?: boolean;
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
    pack: 'sports',
    title: 'Curling',
    instruction: 'Pull back and let go. Keep them all on the target!',
    rules: "Get all five on the target. They all count, so don't knock any off!",
    icon: '🥌',
    durationMs: 35000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Every stone on it scores.',
    gesture: 'pull-release',
    scoreRange: [0, 500], // five stones, 0 to 100 each
  },
  skiing: {
    id: 'skiing',
    pack: 'sports',
    title: 'Slalom',
    instruction: 'Tap to turn. Go through every gate!',
    icon: '⛷️',
    durationMs: 45000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Clean gates make you faster.',
    gesture: 'tap-spot',
    scoreRange: [15000, 216000], // about 11 400 u at under 690 u/s is over 16 s; DNF 200000 + units left
  },
  rugby: {
    id: 'rugby',
    pack: 'sports',
    title: 'Breakaway',
    instruction: 'Drag to sidestep. Score tries; metres break ties!',
    icon: '🏉',
    durationMs: 40000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Weaving slows you. Step late.',
    gesture: 'drag',
    scoreRange: [0, 50300], // at most 5 tries * 10000 + net metres (40 a try, under 300)
  },
  football: {
    id: 'football',
    pack: 'sports',
    title: 'Penalty Kick',
    instruction: 'Swipe the ball past the keeper.',
    icon: '⚽',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Aim away from the keeper.',
    gesture: 'hold-drag-release',
    scoreRange: [0, 80792], // 8 goals * 10000 + 8 * 99 corner bonus
  },
  archery: {
    id: 'archery',
    pack: 'sports',
    title: 'Archery',
    instruction: 'Pull back, aim, let go.',
    icon: '🏹',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Lead the moving target.',
    gesture: 'hold-drag-release',
    scoreRange: [0, 500000], // ring points * 1000, open-ended: the reload allows about 50 arrows of at most 10
  },
  baseball: {
    id: 'baseball',
    pack: 'sports',
    title: 'Home Run Derby',
    instruction: 'Tap to swing as the ball arrives.',
    icon: '⚾',
    durationMs: 38000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Tap as it crosses the plate.',
    gesture: 'tap-spot',
    scoreRange: [0, 104700], // 10 home runs * 10000 + 10 * 470 ft
  },
  cycling: {
    id: 'cycling',
    pack: 'sports',
    title: 'Velodrome',
    instruction: "Tap to pedal. Don't burn out.",
    icon: '🚴',
    durationMs: 40000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Tap. Mind the bar.',
    gesture: 'tap-spot',
    scoreRange: [18000, 40501], // a well-paced race about 23.5 s; a rider short of the line scores 40001 plus the metres to go
  },
  sprint: {
    id: 'sprint',
    pack: 'sports',
    title: '100 Metres',
    instruction: 'Tap as fast as you can!',
    icon: '🏃',
    durationMs: 20000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Faster taps, faster legs.',
    gesture: 'tap-rhythm',
    scoreRange: [6000, 35100], // 100 m takes at least about 6.7 s even mashing (top speed is capped); DNF is 20000 + 150 * metres short
  },
  doodle: {
    id: 'doodle',
    pack: 'drawing',
    title: 'Foldover',
    instruction: 'Draw your bit. Nobody sees the rest until it unfolds!',
    icon: '✏️',
    durationMs: 163000, // the longest it can take (logic.ts, MAX_ROUND_MS); most rounds end sooner
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 3,
    howTo: 'Then vote for the best.',
    scoreRange: [0, 1000],
    ownClock: true,
    dealt: true,
  },
  imposter: {
    id: 'imposter',
    pack: 'imposter',
    title: 'Imposter',
    instruction: 'One of you does not know the secret word. Find them!',
    rules: 'Everyone gets the same secret word, except the imposter. Give a one word clue, then vote for who is bluffing.',
    icon: '🕵️',
    durationMs: 183000, // the longest it can run; every phase ends early once everyone is in (imposter/logic.ts)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 3,
    goWord: '', // the card appears at go, and nothing should cover it
    scoreRange: [0, 5],
    // busted / fooled / team so close (word stolen) / team nice catch / imposter stole it / got away
    points: { 5: 10, 4: 5, 3: 5, 2: 2, 1: 0, 0: 0 },
    variants: 65,
    ownClock: true,
    ownHeader: true,
    presence: true,
  },
  sneak: {
    id: 'sneak',
    pack: 'drawing',
    title: 'Sneak Peek',
    instruction: 'Draw your secret word. Then race to name the others!',
    icon: '👀',
    durationMs: 168000, // the longest it can take (logic.ts, MAX_ROUND_MS); most rounds end sooner
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 3,
    howTo: 'Quicker guess, more points.',
    scoreRange: [0, 1200],
    ownClock: true,
    dealt: true,
  },
  quickfire: {
    id: 'quickfire',
    pack: 'quiz',
    title: 'Quick Fire',
    instruction: 'Ten questions. Tap the right answer!',
    rules: 'Ten questions. Tap the right answer. Being right beats being fast, but speed breaks ties.',
    icon: '❓',
    durationMs: 153000, // the longest it can take (logic.ts, MAX_ROUND_MS); a question ends once everyone is in
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Right first, then fast.',
    gesture: 'tap-spot',
    scoreRange: [0, 11000], // ten right answers at 1000, up to 100 each for speed
    ownClock: true,
    ownHeader: true,
    dealt: true,
    presence: true,
  },
  bagsy: {
    id: 'bagsy',
    pack: 'quiz',
    title: 'Bagsy',
    instruction: 'Every answer is right. Grab the best one before someone else does!',
    rules: 'Every answer is right, but some are worth more. Tap the best one first. Only one player can have each.',
    icon: '🙋',
    durationMs: 95000, // the longest it can take (logic.ts, MAX_ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'One each. Quickest gets it.',
    gesture: 'tap-spot',
    scoreRange: [0, 300], // three lists, 100 for the top of each
    ownClock: true,
    ownHeader: true,
    dealt: true,
    presence: true,
  },
  pindrop: {
    id: 'pindrop',
    pack: 'quiz',
    title: 'Pin Drop',
    instruction: 'Find the place on the map. Closest wins!',
    rules: 'Slide your pin to the right place on the map, then lock it in. Closest scores most.',
    icon: '📍',
    durationMs: 102000, // the longest it can take (logic.ts, MAX_ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Touch, slide, lock it in.',
    gesture: 'tap-spot',
    scoreRange: [0, 4000], // four places at 1000
    ownClock: true,
    ownHeader: true,
    dealt: true,
    presence: true,
  },
  roast: {
    id: 'roast',
    pack: 'animals',
    title: 'Sunday Roast',
    instruction: 'Hold to creep. Freeze when the cook looks. First there wins!',
    rules: 'Hold to creep up to the roast. Let go before the cook turns round. First one there wins.',
    icon: '🍗',
    durationMs: 30000,
    scoring: 'lower-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'hold-modulate',
    scoreRange: [7000, 32000], // ms; never getting there is 30000 + units short (logic.ts)
  },
  goodboy: {
    id: 'goodboy',
    pack: 'animals',
    title: 'Good Boy',
    instruction: 'Swipe towards the bone to catch it. Leave the cucumber!',
    rules: 'Swipe towards the bone to catch it. But if it is a cucumber, do not move!',
    icon: '🦴',
    durationMs: 40000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'drag',
    scoreRange: [0, 3800],
  },
  poodle: {
    id: 'poodle',
    pack: 'animals',
    title: 'Poodle Parlour',
    instruction: 'Clip off the grey fluff. Leave the white!',
    rules: 'Clip off the grey fluff, but leave the white. The neatest poodle wins.',
    icon: '🐩',
    durationMs: 41000, // the longest it can take (logic.ts, MAX_ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'drag',
    scoreRange: [0, 1000],
    ownClock: true,
    variants: 6, // haircuts
  },
  bowls: {
    id: 'bowls',
    pack: 'animals',
    title: 'Feeding Time',
    instruction: 'Pick a bowl. Share it and nobody eats!',
    rules: 'Pick a bowl. Get it to yourself and you eat the lot. Share it, and nobody eats.',
    icon: '🥣',
    durationMs: 66600, // the longest it can take (logic.ts, MAX_ROUND_MS); a meal ends once everyone has picked
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 3,
    gesture: 'tap-spot',
    scoreRange: [0, 60],
    ownClock: true,
  },
  headcount: {
    id: 'headcount',
    pack: 'animals',
    title: 'Head Count',
    instruction: 'Watch the TV. Count the right animal with plus and minus!',
    rules: 'Count the animal the TV asks for. Tap plus for each one, and minus if you slip. Closest wins.',
    icon: '🐾',
    durationMs: 63800, // the show's length (logic.ts, ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'tap-spot',
    scoreRange: [0, 300],
    ownClock: true,
  },
  orderup: {
    id: 'orderup',
    pack: 'cooking',
    title: 'Order Up',
    instruction: 'Look at the order, then build it from memory!',
    rules: 'Look at the order for as long as you like. Once you start building, it flips over. Serve the most burgers!',
    icon: '🍔',
    durationMs: 45000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    howTo: 'Bottom to top.',
    gesture: 'tap-spot',
    scoreRange: [0, 6000], // 100 a burger, plus the layers on the one being built
    parked: true, // until the owner has played it
  },
  chop: {
    id: 'chop',
    pack: 'cooking',
    title: 'Chop Chop',
    instruction: 'Tap as each line reaches the knife!',
    rules: 'Tap to chop, just as each line reaches the knife. Keep to the beat!',
    icon: '🔪',
    durationMs: 40000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'tap-timing',
    scoreRange: [0, 1000],
    parked: true, // until the owner has played it
  },
  spud: {
    id: 'spud',
    pack: 'cooking',
    title: 'Spud Bash',
    instruction: 'Swipe the skin off. Peel the most potatoes!',
    rules: 'Swipe to peel, as fast as you can. The most potatoes wins!',
    icon: '🥔',
    durationMs: 30000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'drag',
    scoreRange: [0, 10000], // 100 a potato, plus the percent peeled of the last one
    parked: true, // until the owner has played it
  },
  tray: {
    id: 'tray',
    pack: 'cooking',
    title: 'Full Tray',
    instruction: 'Slide to balance the plates. More keep coming!',
    rules: 'Slide left and right to keep the plates balanced. The most plates still standing at the end wins!',
    icon: '🍽️',
    durationMs: 35000,
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'drag',
    scoreRange: [0, 60], // plates
    parked: true, // until the owner has played it
  },
  halves: {
    id: 'halves',
    pack: 'cooking',
    title: 'Fair Shares',
    instruction: 'One swipe. Cut it exactly in half!',
    rules: 'You get one swipe. Cut the food exactly in half!',
    icon: '🍕',
    durationMs: 70000, // the longest it can take (logic.ts, MAX_ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 1,
    gesture: 'drag',
    scoreRange: [0, 500], // five foods, 100 each
    ownClock: true,
    parked: true, // until the owner has played it
  },
  hotpot: {
    id: 'hotpot',
    pack: 'cooking',
    title: 'Hot Pot',
    instruction: "Add chillies for points. Don't be the greediest if it boils over!",
    rules: 'Add chillies in secret. Each one is a point. But if the pot boils over, whoever added the most gets nothing!',
    icon: '🌶️',
    durationMs: 70000, // the longest it can take (logic.ts, MAX_ROUND_MS)
    scoring: 'higher-wins',
    live: 'custom',
    minPlayers: 3,
    gesture: 'tap-spot',
    scoreRange: [0, 25], // five pots, up to 5 each
    ownClock: true,
    parked: true, // until the owner has played it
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
      return `${n} ${n === 1 ? 'goal' : 'goals'}`;
    }
    case 'archery':
      return `${Math.floor(score / 1000)} pts`;
    case 'baseball':
      return `${Math.floor(score / 10000)} HR`;
    case 'cycling':
      return score > 40000 ? 'Did not finish' : `${(score / 1000).toFixed(2)}s`;
    case 'sprint':
      return `${(score / 1000).toFixed(2)}s`;
    case 'doodle':
    case 'sneak':
    case 'bagsy':
    case 'pindrop':
      return `${score} pts`;
    case 'quickfire':
      return `${Math.min(10, Math.floor(score / 1000))} right`; // the rest is speed (10 instant answers reach 11000)
    case 'roast': {
      return score <= 30000 ? `${(score / 1000).toFixed(2)}s` : `${Math.floor((32000 - score) / 20)}% there`;
    }
    case 'goodboy':
    case 'headcount':
      return `${score} pts`;
    case 'poodle':
      return `${Math.round(score / 10)}% neat`;
    case 'bowls':
      return `${score} ${score === 1 ? 'treat' : 'treats'}`;
    case 'orderup': {
      const n = Math.floor(score / 100);
      return `${n} ${n === 1 ? 'burger' : 'burgers'}`;
    }
    case 'chop':
      return `${Math.round(score / 10)}% on the beat`;
    case 'spud':
      return `${(Math.floor(score / 10) / 10).toFixed(1)} spuds`;
    case 'tray':
      return `${score} ${score === 1 ? 'plate' : 'plates'}`;
    case 'halves':
      return `${score} pts`;
    case 'hotpot':
      return `${score} ${score === 1 ? 'chilli' : 'chillies'}`;
    case 'imposter':
      return ['Busted', 'Fooled', 'So close', 'Nice catch', 'Stole it', 'Got away'][score] ?? String(score);
    default:
      return String(score);
  }
}

// The rules as the announcer reads them out.
export function rulesOf(game: string): string {
  const meta = MINIGAMES[game];
  return meta?.rules ?? meta?.instruction ?? '';
}

// The word a game's countdown ends on (meta.goWord, GO! by default).
export const GO_WORD = 'GO!';
export function goWordOf(game: string): string {
  return MINIGAMES[game]?.goWord ?? GO_WORD;
}

// Packs: themed sets of games. A party is drawn from the games of the room's setup, which the host's
// menu shows pack by pack (docs/flow.md). A new pack is just a new `pack` value on its games.
export const CLASSIC_PACK = 'classic';
export const DEFAULT_PACK = 'sports';
export function packOf(game: string): string { return MINIGAMES[game]?.pack ?? CLASSIC_PACK; }
// Rounds in a random party of a pack whose games are long; other packs play PARTY_LENGTH.
export const PACK_ROUNDS: Readonly<Record<string, number>> = { drawing: 3 };
export function packs(): string[] { return [...new Set(Object.keys(MINIGAMES).map(packOf))]; }
