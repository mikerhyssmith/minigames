// The rules of Head Count, with no DOM. Three herds pass on the TV, each in a different kind of scene; before
// each, everyone is told which animal to count. The phone is a clicker: plus and minus. Closest to the right
// number scores. The herds come from the seed; the answers are on the game channel.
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

// The field, in the TV's art px.
export const FIELD_W = 304;
export const FIELD_H = 139;
export const EDGE = 16;            // off the picture by this much, an animal is out of sight
export const CLEAR = 24;           // the least room between two in a lane
export const SIGN_H = 21;          // what to count hangs at the top, over the middle
export const signWidth = (target: Kind): number => 30 + MANY[target].length * 12;

export const CALL_MS = 2600;       // "count the rabbits"
export const LAST_MS = 2200;       // they have gone: the last clicks
export const SLACK_MS = 400;       // a click on its way when time is up still counts
export const SHOW_MS = 5600;       // the reveal
export const COUNT_MS = 2600;      // of which: counting them out loud
export const RESULT_MS = 2600;
// The three herds of a round: each bigger and quicker than the one before.
export const HERDS = [
  { run: 9000, target: [5, 8], others: [4, 6], alike: 0 },
  { run: 10000, target: [7, 11], others: [8, 11], alike: 0.6 },
  { run: 11000, target: [9, 14], others: [12, 15], alike: 0.7 },
] as const;
export const POINTS = [100, 50, 20]; // spot on, one out, two out
export const MAX_SCORE = HERDS.length * POINTS[0]!;
export const MAX_COUNT = 99;

// How a herd passes, easiest first. A round deals three different ones; the first is one of EASY.
export const SCENES = ['run', 'drop', 'popups', 'hedges', 'stacks', 'stampede'] as const;
export type SceneKind = (typeof SCENES)[number];
export const EASY: readonly SceneKind[] = ['run', 'drop', 'popups'];

// The layout of the scenes.
export const RUN_LANES = [61, 85, 109, 133];   // far enough apart that a nearer animal never covers a head behind
export const HEDGE_LANES = [62, 98, 134];
export const BURROW_ROWS = [64, 100, 136];
export const BURROW_COLS = [32, 92, 152, 212, 272];
export const STACK_FEET = 132;                 // the bottom of a tower stands on its cart here
export const STACK_STEP = 26;                  // each one up stands this much higher
export const RISE_MS = 180;                    // up out of a burrow
export const HOP_MS = 220;                     // and out of it
const POP_SPEED = 170;                         // then away

export type SceneryKind = 'bush' | 'sheet' | 'tree';
export const SCENERY: Record<SceneryKind, { w: number; top: number; bottom: number }> = { // px above its lane
  bush: { w: 34, top: 24, bottom: 0 },   // ears and the top of the head show
  sheet: { w: 26, top: 40, bottom: 8 },  // washing: the feet show
  tree: { w: 14, top: 44, bottom: 0 },   // gone for a blink
};
export interface Scenery { kind: SceneryKind; x: number; y: number; z: number }

export interface Runner {
  kind: Kind;
  shirt: number;
  at: number;            // ms into the run when it first shows
  speed: number;         // px a second: across, or down under a canopy
  dir: 1 | -1;
  x: number;             // canopy: its column. Burrow: the hole
  y: number;             // the feet (stacks: of this one in the tower)
  level: number;         // stacks: 0 is on the cart
  hold: number;          // popups: how long it looks about
  sway: number;          // canopy: the swing's period, ms
  chute: boolean;        // canopy: a parachute, not an umbrella
}
export interface Herd { scene: SceneKind; target: Kind; count: number; runners: Runner[]; scenery: Scenery[] }

// Where one is at a moment, and how it is drawn. x, y: its feet.
export interface Spot {
  x: number; y: number; z: number;
  facing: 'right' | 'left';
  view: 'side' | 'front';
  anim: 'run' | 'idle' | 'cheer';
  clip: number;          // nothing of it shows from this row down (a burrow)
  canopy: boolean;
}

// -1 to 1 and back over one period. No Math.sin: every screen must get the same number.
const swing = (t: number, period: number): number => 1 - 4 * Math.abs((((t % period) + period) % period) / period - 0.5);
const across = (r: Runner, t: number): number | null => {
  const gone = ((t - r.at) * r.speed) / 1000;
  if (gone < 0 || gone > FIELD_W + 2 * EDGE) return null;
  return r.dir === 1 ? gone - EDGE : FIELD_W + EDGE - gone;
};

// Where a runner is, `t` ms into the run; null while it is out of sight.
export function where(scene: SceneKind, r: Runner, t: number): Spot | null {
  const facing = r.dir === 1 ? 'right' as const : 'left' as const;
  const base = { facing, view: 'side' as const, anim: 'run' as const, clip: Infinity, canopy: false };
  if (scene === 'drop') {
    const y = ((t - r.at) * r.speed) / 1000;
    if (y < 0 || y > FIELD_H + 48) return null;
    return { ...base, x: Math.round(r.x + 6 * swing(t + r.at * 3, r.sway)), y: Math.round(y), z: r.x, view: 'front', anim: 'idle', canopy: true };
  }
  if (scene === 'popups') {
    const u = t - r.at;
    const row = r.y * 2;
    if (u < 0) return null;
    if (u < RISE_MS + r.hold) {
      const down = u < RISE_MS ? Math.round(30 * (1 - u / RISE_MS)) : 0;
      return { ...base, x: r.x, y: r.y + down, z: row, view: 'front', anim: 'idle', clip: r.y };
    }
    const out = u - RISE_MS - r.hold;
    if (out < HOP_MS) return { ...base, x: r.x, y: r.y - Math.round(12 * (1 - Math.abs((2 * out) / HOP_MS - 1))), z: row + 1, view: 'front', anim: 'cheer' };
    const x = r.x + r.dir * ((out - HOP_MS) * POP_SPEED) / 1000;
    if (x < -EDGE || x > FIELD_W + EDGE) return null;
    return { ...base, x: Math.round(x), y: r.y, z: row + 1 };
  }
  const x = across(r, t);
  if (x === null) return null;
  if (scene === 'stacks') {
    // A tower leans and straightens as it goes: more, the higher up.
    const lean = Math.round(swing(t + r.at, 1300) * r.level * 0.7);
    return { ...base, x: Math.round(x) + lean, y: r.y, z: 10 - r.level, view: 'front', anim: 'idle' };
  }
  const bob = scene === 'stampede' ? Math.round(swing(t + r.at * 7, 340)) : 0;
  return { ...base, x: Math.round(x), y: r.y + bob, z: r.y };
}

// ---------------------------------------------------------------- what can be seen

export interface Box { x0: number; y0: number; x1: number; y1: number }
// The 10 x 10 head of a figure whose feet are at the spot, and what a figure drawn in front may cover.
export function headBox(s: Spot): Box {
  const x0 = s.x + (s.view === 'front' ? -5 : s.facing === 'right' ? -3 : -7);
  return { x0, y0: s.y - 29, x1: x0 + 10, y1: s.y - 19 };
}
export function coverBoxes(s: Spot): Box[] {
  const h = headBox(s);
  const boxes = [{ x0: h.x0 - 1, y0: s.y - 34, x1: h.x1 + 1, y1: s.y - 19 }, { x0: s.x - 7, y0: s.y - 19, x1: s.x + 7, y1: s.y }];
  if (s.canopy) boxes.push({ x0: s.x - 12, y0: s.y - 46, x1: s.x + 12, y1: s.y - 35 });
  return boxes.map((b) => ({ ...b, y1: Math.min(b.y1, s.clip) })).filter((b) => b.y1 > b.y0);
}
export function sceneryBox(p: Scenery): Box {
  const k = SCENERY[p.kind];
  return { x0: p.x - k.w / 2, y0: p.y - k.top, x1: p.x + k.w / 2, y1: p.y - k.bottom };
}

// Everyone on the field at a moment, in the order they are drawn (the far ones first).
export function spotsAt(herd: Herd, t: number): { r: Runner; i: number; s: Spot }[] {
  const list: { r: Runner; i: number; s: Spot }[] = [];
  herd.runners.forEach((r, i) => {
    const s = where(herd.scene, r, t);
    if (s) list.push({ r, i, s });
  });
  return list.sort((a, b) => a.s.z - b.s.z || a.i - b.i);
}

// How much of runner `i`'s head shows at `t`, 0 to 1: not off the picture, down a hole, behind the sign, the
// scenery or anybody drawn in front.
export function headShows(herd: Herd, i: number, t: number, spots = spotsAt(herd, t)): number {
  const at = spots.findIndex((p) => p.i === i);
  if (at < 0) return 0;
  const me = spots[at]!.s;
  const head = headBox(me);
  const w = signWidth(herd.target);
  const sx = Math.round((FIELD_W - w) / 2);
  const covers: Box[] = [{ x0: sx, y0: 0, x1: sx + w, y1: SIGN_H }];
  for (let n = at + 1; n < spots.length; n++) covers.push(...coverBoxes(spots[n]!.s));
  for (const p of herd.scenery) if (p.z > me.z) covers.push(sceneryBox(p));
  const near = covers.filter((b) => b.x0 < head.x1 && b.x1 > head.x0 && b.y0 < head.y1 && b.y1 > head.y0);
  const floor = Math.min(FIELD_H, me.clip);
  if (!near.length && head.x0 >= 0 && head.x1 <= FIELD_W && head.y0 >= 0 && head.y1 <= floor) return 1;
  let seen = 0;
  for (let y = head.y0; y < head.y1; y++) {
    for (let x = head.x0; x < head.x1; x++) {
      if (x >= 0 && x < FIELD_W && y >= 0 && y < floor && !near.some((b) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1)) seen++;
    }
  }
  return seen / 100;
}

export const SEEN = 0.7;           // this much of the head is enough to know it by
export const SEEN_MS = 600;        // and every one to be counted shows that much for at least this long
const STEP_MS = 50;

// The ms in all that each of the ones to count shows its head.
export function seenTimes(herd: Herd, run: number): number[] {
  const mine = herd.runners.map((r, i) => (r.kind === herd.target ? i : -1)).filter((i) => i >= 0);
  const ms = mine.map(() => 0);
  for (let t = 0; t < run; t += STEP_MS) {
    const spots = spotsAt(herd, t);
    mine.forEach((i, n) => {
      if (headShows(herd, i, t, spots) >= SEEN) ms[n]! += STEP_MS;
    });
  }
  return ms;
}

// ---------------------------------------------------------------- the deal

type Rng = ReturnType<typeof createRng>;
type Placed = { runners: Runner[]; scenery: Scenery[] };
const blank = { dir: 1 as 1 | -1, x: 0, y: 0, level: 0, hold: 0, sway: 1, chute: false };

// Lanes: everyone in one keeps its pace, so nobody hides behind anybody in it.
function lanes(rng: Rng, kinds: readonly Kind[], run: number, ys: readonly number[], pace: number, bothWays: boolean): Runner[] {
  const lists = ys.map(() => [] as Kind[]);
  kinds.forEach((k, n) => lists[n % ys.length]!.push(k));
  const flip = rng.next() < 0.5 ? 1 : 0;
  const one: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
  return lists.flatMap((list, lane) => {
    const speed = pace * (0.92 + rng.next() * 0.2);
    const dir: 1 | -1 = bothWays ? ((lane + flip) % 2 ? -1 : 1) : one;
    const slot = (run - ((FIELD_W + 2 * EDGE) / speed) * 1000) / list.length;
    const loose = Math.max(0, slot - (CLEAR / speed) * 1000);
    return list.map((kind, n): Runner => ({ ...blank, kind, at: Math.round(n * slot + rng.next() * loose), speed, dir, y: ys[lane]!, shirt: rng.int(12) }));
  });
}

const PLACE: Record<SceneKind, (rng: Rng, kinds: readonly Kind[], level: number, run: number) => Placed> = {
  run: (rng, kinds, level, run) => ({ runners: lanes(rng, kinds, run, RUN_LANES, [58, 72, 86][level]!, level === 2), scenery: [] }),

  hedges(rng, kinds, level, run) {
    const runners = lanes(rng, kinds, run, HEDGE_LANES, [50, 62, 74][level]!, level === 2);
    // Three things in front of each lane, one of each, out of step with the lanes next to it.
    const first = rng.int(3);
    const scenery = HEDGE_LANES.flatMap((y, lane) => {
      const things = rng.shuffle(['bush', 'sheet', 'tree'] as const);
      return things.map((kind, n): Scenery => ({ kind, x: 36 + ((first + lane) % 3) * 33 + n * 100 + rng.int(9) - 4, y, z: y + 1 }));
    });
    return { runners, scenery };
  },

  drop(rng, kinds, level, run) {
    const cols = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]);
    const lists = cols.map(() => [] as Kind[]);
    kinds.forEach((k, n) => lists[n % cols.length]!.push(k));
    const pace = [34, 41, 48][level]!;
    const runners = lists.flatMap((list, n) => {
      const speed = pace * (0.9 + rng.next() * 0.25);
      const slot = (run - ((FIELD_H + 48) / speed) * 1000) / Math.max(1, list.length);
      const loose = Math.max(0, slot - (60 / speed) * 1000);
      const x = 19 + cols[n]! * 38;
      return list.map((kind, k): Runner => ({ ...blank, kind, speed, x, at: Math.round(k * slot + rng.next() * loose), sway: 1500 + rng.int(900), chute: rng.next() < 0.5, shirt: rng.int(12) }));
    });
    return { runners, scenery: [] };
  },

  popups(rng, kinds, level, run) {
    const holes = BURROW_ROWS.flatMap((y) => BURROW_COLS.map((x) => ({ x, y, free: 0 })));
    const hold = [1150, 1000, 900][level]!;
    const last = run - RISE_MS - hold - 150 - HOP_MS - ((FIELD_W - BURROW_COLS[1]!) / POP_SPEED) * 1000;
    const slot = last / Math.max(1, kinds.length - 1);
    const runners = kinds.map((kind, n): Runner => {
      const at = Math.round(Math.max(0, n * slot + (n && n < kinds.length - 1 ? (rng.next() - 0.5) * slot * 0.6 : 0)));
      const stay = hold + rng.int(150);
      const open = holes.filter((h) => h.free <= at);
      const h = open.length ? rng.pick(open) : holes.reduce((a, b) => (b.free < a.free ? b : a));
      h.free = at + RISE_MS + stay + HOP_MS + 350;
      // Off by the nearer side.
      const dir: 1 | -1 = h.x === FIELD_W / 2 ? (rng.next() < 0.5 ? 1 : -1) : h.x < FIELD_W / 2 ? -1 : 1;
      return { ...blank, kind, at, hold: stay, x: h.x, y: h.y, dir, speed: POP_SPEED, shirt: rng.int(12) };
    });
    return { runners, scenery: [] };
  },

  stacks(rng, kinds, level, run) {
    const towers: Kind[][] = [];
    const tallest = [3, 4, 4][level]!;
    for (let n = 0; n < kinds.length;) {
      let h = 2 + rng.int(tallest - 1);
      const left = kinds.length - n;
      if (left - h < 2) h = left <= tallest ? left : left - 2; // nobody is left to walk alone
      towers.push(kinds.slice(n, (n += h)));
    }
    const speed = [50, 62, 72][level]!;
    const dir: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
    const slot = (run - ((FIELD_W + 2 * EDGE) / speed) * 1000) / towers.length;
    const loose = Math.max(0, slot - (28 / speed) * 1000);
    const runners = towers.flatMap((tower, n) => {
      const at = Math.round(n * slot + rng.next() * loose);
      return tower.map((kind, up): Runner => ({ ...blank, kind, at, speed, dir, level: up, y: STACK_FEET - up * STACK_STEP, shirt: rng.int(12) }));
    });
    return { runners, scenery: [] };
  },

  stampede(rng, kinds, level, run) {
    const pace = [56, 66, 76][level]!;
    const dir: 1 | -1 = rng.next() < 0.5 ? 1 : -1;
    // In bunches of about seven, on top of one another, with a breather between.
    const bunches = Math.max(1, Math.round(kinds.length / 7));
    const long = 1400;
    const gap = (run - ((FIELD_W + 2 * EDGE) / (pace * 0.88)) * 1000 - long) / Math.max(1, bunches - 1);
    let row = rng.int(5);
    const runners = kinds.map((kind, n): Runner => {
      row = (row + 1 + rng.int(3)) % 5; // never two running in the same depth one after the other
      const at = Math.round((n % bunches) * gap + rng.next() * long);
      return { ...blank, kind, dir, at, speed: pace * (0.88 + rng.next() * 0.24), y: 84 + row * 11 + rng.int(6), shirt: rng.int(12) };
    });
    return { runners, scenery: [] };
  },
};

const TRIES = 40;

export function makeHerds(seed: number): Herd[] {
  const rng = createRng(seed);
  const between = ([a, b]: readonly [number, number]): number => a + rng.int(b - a + 1);
  const targets = rng.shuffle(KINDS);
  const first = rng.pick(EASY);
  const rank = (s: SceneKind): number => SCENES.indexOf(s);
  const later = rng.shuffle(SCENES.filter((s) => rank(s) > rank(first))).slice(0, 2).sort((a, b) => rank(a) - rank(b));
  const scenes = [first, ...later];
  return HERDS.map((h, level) => {
    const target = targets[level]!;
    const scene = scenes[level]!;
    const count = between(h.target);
    const strangers = KINDS.filter((k) => k !== target && !ALIKE[target].includes(k));
    // Fewer others pop up: each of those takes longer to look at.
    const others = Math.round(between(h.others) * (scene === 'popups' ? 0.65 : 1));
    const kinds: Kind[] = rng.shuffle([
      ...Array.from({ length: count }, () => target),
      ...Array.from({ length: others }, () => (rng.next() < h.alike ? rng.pick(ALIKE[target]) : rng.pick(strangers))),
    ]);
    // Placed again until every one to be counted can be. Who and how many is settled above.
    const fork = rng.int(1e9);
    let herd: Herd | null = null;
    let worst = -1;
    for (let n = 0; n < TRIES && worst < SEEN_MS + 200; n++) {
      const tried: Herd = { scene, target, count, ...PLACE[scene](createRng(fork + n), kinds, level, h.run) };
      const least = Math.min(...seenTimes(tried, h.run));
      if (least > worst) [herd, worst] = [tried, least];
    }
    return herd!;
  });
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
