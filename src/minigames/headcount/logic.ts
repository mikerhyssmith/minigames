// The rules of Head Count, with no DOM. Three herds run across the TV; before each, everyone is told which
// animal to count. The phone is a clicker: plus and minus. Closest to the right number scores. The herds come
// from the seed; the answers are on the game channel.
//
//   ['n', herd, count]   what my clicker says (sent as it changes; the last one before the reveal counts)

import { createRng } from '../../shared/rng';

export const KINDS = ['dog', 'cat', 'rabbit', 'fox', 'bear', 'panda', 'pig', 'frog', 'duck', 'penguin', 'raccoon', 'monkey'] as const;
export type Kind = (typeof KINDS)[number];
export const MANY: Record<Kind, string> = {
  dog: 'DOGS', cat: 'CATS', rabbit: 'RABBITS', fox: 'FOXES', bear: 'BEARS', panda: 'PANDAS', pig: 'PIGS', frog: 'FROGS', duck: 'DUCKS',
  penguin: 'PENGUINS', raccoon: 'RACCOONS', monkey: 'MONKEYS',
};
// What each is taken for at a glance: the later herds are full of these.
export const ALIKE: Record<Kind, readonly [Kind, Kind]> = {
  dog: ['bear', 'monkey'], bear: ['dog', 'monkey'], monkey: ['bear', 'dog'], cat: ['raccoon', 'bear'], raccoon: ['cat', 'panda'],
  panda: ['rabbit', 'raccoon'], rabbit: ['panda', 'pig'], pig: ['rabbit', 'fox'], fox: ['dog', 'pig'], duck: ['penguin', 'frog'],
  penguin: ['duck', 'raccoon'], frog: ['duck', 'penguin'],
};

// The field, in the TV's art px. Lanes are far enough apart that a nearer animal never covers a head behind it.
export const FIELD_W = 304;
export const EDGE = 16;            // off the picture by this much, an animal is out of sight
export const LANES = 4;
export const CLEAR = 24;           // the least room between two in a lane

export const CALL_MS = 2600;       // "count the rabbits"
export const LAST_MS = 2200;       // they have gone: the last clicks
export const SLACK_MS = 400;       // a click on its way when time is up still counts
export const SHOW_MS = 5600;       // the reveal
export const COUNT_MS = 2600;      // of which: counting them out loud
export const RESULT_MS = 2600;
export const HERDS = [
  { run: 9000, speed: 58, target: [5, 8], others: [4, 6], alike: 0, bothWays: false },
  { run: 10000, speed: 72, target: [7, 11], others: [8, 11], alike: 0.6, bothWays: false },
  { run: 11000, speed: 86, target: [9, 14], others: [12, 15], alike: 0.7, bothWays: true },
] as const;
export const POINTS = [100, 50, 20]; // spot on, one out, two out
export const MAX_SCORE = HERDS.length * POINTS[0]!;
export const MAX_COUNT = 99;

export interface Runner { kind: Kind; lane: number; at: number; speed: number; dir: 1 | -1; shirt: number }
export interface Herd { target: Kind; count: number; runners: Runner[] }

export function makeHerds(seed: number): Herd[] {
  const rng = createRng(seed);
  const between = ([a, b]: readonly [number, number]): number => a + rng.int(b - a + 1);
  const targets = rng.shuffle(KINDS);
  return HERDS.map((h, i) => {
    const target = targets[i]!;
    const count = between(h.target);
    const strangers = KINDS.filter((k) => k !== target && !ALIKE[target].includes(k));
    const kinds: Kind[] = [
      ...Array.from({ length: count }, () => target),
      ...Array.from({ length: between(h.others) }, () => (rng.next() < h.alike ? rng.pick(ALIKE[target]) : rng.pick(strangers))),
    ];
    const lanes = Array.from({ length: LANES }, () => [] as Kind[]);
    rng.shuffle(kinds).forEach((k, n) => lanes[n % LANES]!.push(k));
    const flip = rng.next() < 0.5 ? 1 : 0;
    const runners = lanes.flatMap((list, lane) => {
      const speed = h.speed * (0.92 + rng.next() * 0.2);
      const dir: 1 | -1 = h.bothWays && (lane + flip) % 2 ? -1 : 1;
      // Everyone in the lane keeps the lane's pace, so nobody hides behind anybody.
      const slot = (h.run - ((FIELD_W + 2 * EDGE) / speed) * 1000) / list.length;
      const loose = Math.max(0, slot - (CLEAR / speed) * 1000);
      return list.map((kind, n): Runner => ({ kind, lane, at: Math.round(n * slot + rng.next() * loose), speed, dir, shirt: rng.int(12) }));
    });
    return { target, count, runners };
  });
}

// Where a runner is, `t` ms into the run; null while it is out of sight.
export function runnerX(r: Runner, t: number): number | null {
  const gone = ((t - r.at) * r.speed) / 1000;
  if (gone < 0 || gone > FIELD_W + 2 * EDGE) return null;
  return r.dir === 1 ? gone - EDGE : FIELD_W + EDGE - gone;
}

export type Phase =
  | { kind: 'call' | 'run' | 'last' | 'show'; herd: number; start: number; end: number }
  | { kind: 'result' | 'over'; start: number; end: number };

const BEATS: Phase[] = [];
{
  let t = 0;
  HERDS.forEach((h, herd) => {
    for (const [kind, ms] of [['call', CALL_MS], ['run', h.run], ['last', LAST_MS], ['show', SHOW_MS]] as const) BEATS.push({ kind, herd, start: t, end: (t += ms) });
  });
  BEATS.push({ kind: 'result', start: t, end: t + RESULT_MS });
}
export const ROUND_MS = BEATS.at(-1)!.end;

export function phaseAt(t: number): Phase {
  return BEATS.find((b) => t < b.end) ?? { kind: 'over', start: ROUND_MS, end: Infinity };
}
const closesAt = (herd: number): number => BEATS.find((b) => b.kind === 'last' && b.herd === herd)!.end + SLACK_MS;
const opensAt = (herd: number): number => BEATS.find((b) => b.kind === 'call' && b.herd === herd)!.start;

export class Tally {
  readonly herds: Herd[];
  readonly ids: readonly string[];
  private said = HERDS.map(() => new Map<string, number>());

  constructor(seed: number, ids: readonly string[]) {
    this.herds = makeHerds(seed);
    this.ids = ids;
  }
  handle(m: { from: string; at: number; data: unknown }): void {
    if (!Array.isArray(m.data) || m.data[0] !== 'n' || !this.ids.includes(m.from)) return;
    const [, herd, count] = m.data as unknown[];
    const said = this.said[herd as number];
    if (!said || !Number.isInteger(count) || (count as number) < 0 || (count as number) > MAX_COUNT) return;
    if (m.at < opensAt(herd as number) || m.at > closesAt(herd as number)) return;
    said.set(m.from, count as number);
  }
  // null: never touched the clicker.
  answer(herd: number, id: string): number | null {
    return this.said[herd]?.get(id) ?? null;
  }
  points(herd: number, id: string): number {
    const n = this.answer(herd, id);
    return n === null ? 0 : POINTS[Math.abs(n - this.herds[herd]!.count)] ?? 0;
  }
  // The score over the first `herds` herds (all of them by default).
  score(id: string, herds: number = HERDS.length): number {
    let sum = 0;
    for (let i = 0; i < herds; i++) sum += this.points(i, id);
    return sum;
  }
}
