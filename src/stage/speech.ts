// What the announcer says. The voice is recorded (scripts/voice, docs/sound.md): a line is a row of clips,
// and a player's name is a clip of its own from a bank of common names. So names come last, where a host
// would leave a beat for them anyway: "And the winner is... Sarah!". A name with no clip gets the line's
// `plain` form, which does without it; the screen shows the name.
import { MINIGAMES, rulesOf } from '../minigames/meta';
import type { SpokenLine, SpokenPart } from '../minigames/types';

const name = (n: string): SpokenPart => ({ name: n });

// Varied by round number, so five rounds do not repeat one sentence. Same input, same line.
function pick<T>(options: readonly T[], n: number): T {
  return options[n % options.length]!;
}

const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
export const ROUND_LABELS = WORDS.map((w) => `Round ${w}!`);
const FINAL_LABEL = 'Final round!';
const WINS = ['And the winner is...', 'This one goes to...', 'Top of the pile...', 'Give it up for...'];
const WINS_PLAIN = ['We have a winner!', 'What a performance!', 'Now that is how you do it!'];
const TIES = ['It\'s a tie at the top!', 'Nothing between them! They share it.'];
const LEADS = ['We have a new leader! It\'s...', 'Moving into first place...', 'All change at the top! Now in front...'];
const LEADS_PLAIN = 'We have a new leader!';
const OUTS = ['First one out...', 'Oh no! We\'ve lost...', 'Down goes...'];
const OUTS_PLAIN = 'And that\'s the first one out!';
const LASTS = ['Last one standing...', 'Only one left! It\'s...'];
const LASTS_PLAIN = 'And then there was one!';
const CHAMPION = 'That\'s the party! And your champion is...';
const CHAMPION_PLAIN = 'That\'s the party! Take a bow, champion!';
const CHAMPIONS = 'That\'s the party! And they share the title!';

// Every line above, for the recording script and the test that nothing was left out.
export const FIXED_LINES: readonly string[] = [
  ...ROUND_LABELS, FINAL_LABEL, ...WINS, ...WINS_PLAIN, ...TIES, ...LEADS, LEADS_PLAIN, ...OUTS, OUTS_PLAIN, ...LASTS, LASTS_PLAIN,
  CHAMPION, CHAMPION_PLAIN, CHAMPIONS,
];

export const introLine = (game: string): string => `${MINIGAMES[game]?.title ?? ''}! ${rulesOf(game)}`.trim();

// Then the rules, every time: someone may be new to the game (the owner's call).
export function introSpeech(round: number, totalRounds: number, game: string): SpokenLine {
  const label = round === totalRounds - 1 && totalRounds > 1 ? FINAL_LABEL : (ROUND_LABELS[round] ?? 'Next round!');
  return { say: [label, introLine(game)] };
}

export function winsSpeech(names: string[], round: number): SpokenLine {
  if (names.length !== 1) return { say: [pick(TIES, round)] };
  return { say: [pick(WINS, round), name(names[0]!)], plain: [pick(WINS_PLAIN, round)] };
}

export function leadSpeech(who: string, round: number): SpokenLine {
  return { say: [pick(LEADS, round), name(who)], plain: [LEADS_PLAIN] };
}

export function championSpeech(names: string[]): SpokenLine {
  return names.length === 1 ? { say: [CHAMPION, name(names[0]!)], plain: [CHAMPION_PLAIN] } : { say: [CHAMPIONS] };
}

export function knockoutSpeech(who: string, round: number): SpokenLine {
  return { say: [pick(OUTS, round), name(who)], plain: [OUTS_PLAIN] };
}

export function lastStandingSpeech(who: string, round: number): SpokenLine {
  return { say: [pick(LASTS, round), name(who)], plain: [LASTS_PLAIN] };
}

// ---- from a line to clips

// How a name is looked up: "  SARAH " and "Sarah" are one clip, and so are "Zoe" with and without its dots.
export const nameKey = (n: string): string =>
  `name:${n.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()}`;

export const partKey = (p: SpokenPart): string => (typeof p === 'string' ? p : nameKey(p.name));
export const lineText = (l: SpokenLine): string => l.say.map((p) => (typeof p === 'string' ? p : `${p.name}!`)).join(' ');

// The clips to play, or null if the line was never recorded (a game still being built).
export function clipsFor(line: SpokenLine, has: (key: string) => boolean): string[] | null {
  for (const parts of [line.say, line.plain]) {
    const keys = parts?.map(partKey);
    if (keys?.length && keys.every(has)) return keys;
  }
  return null;
}
