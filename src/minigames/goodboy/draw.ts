// What Good Boy's phone and TV share: the living room, the things thrown, and one animal catching them. The
// picture is made from the same throws and results as the score.

import type { Anim, Pose } from '../pixel/rig/types';
import type { CharacterId } from '../../shared/characters';
import { ICON, PAL, drawCharacter, drawSprite, rect, shadow, sprite, text, type Sprite } from '../pixel';
import { pose } from '../pixel/rig/poses';
import { type Dir, type Result, STUN_MS, type Throw } from './logic';

type C = CanvasRenderingContext2D;

// Where one animal's scene lies, in art pixels.
export interface Seat {
  x: number;    // the animal
  y: number;    // its feet, at home
  k: 1 | 2;     // its size
  b: 1 | 2;     // the size of what is thrown
  from: number; // a side throw starts this far out...
  spot: number; // ...and flies to here beside the animal
  top: number;  // a throw from above starts this far over the feet...
  over: number; // ...and flies to here over the head
}

const MOUTH = 20; // over the feet, per unit of the animal's size
const BACK_MS = 190;
const HOLD_MS = 180;

// ---- the things

const BONE = sprite({ keys: { w: 'snow', W: 'snowShade' }, rows: [
  '.ww..........ww.', 'wwww........wwww', 'wwwww......wwwww', '.wwwwwwwwwwwwww.', '.wwwwwwwwwwwwww.', 'WWWWWWWWWWWWWWWW', 'wwww........wwww', '.WW..........WW.',
] });

// A cucumber seen at one of sixteen angles: long, dark, knobbly, with a yellow end.
function cucumberAt(turn: number, len: number, wide: number): Sprite {
  const a = (turn * Math.PI) / 8;
  const [ux, uy] = [Math.cos(a), Math.sin(a)];
  const size = len + 2;
  const rows: string[] = [];
  for (let y = 0; y < size; y++) {
    let row = '';
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - size / 2;
      const dy = y + 0.5 - size / 2;
      const u = dx * ux + dy * uy; // along
      const v = dy * ux - dx * uy; // across
      const over = Math.max(0, Math.abs(u) - (len - wide) / 2);
      const d = Math.hypot(over, v);
      const r = wide / 2;
      row += d > r ? '.' : u > len / 2 - 3 ? 'y' : d > r - 1.2 ? 'G' : Math.abs(v + r / 3) < 0.7 ? 'l' : ((Math.round(u) % 5) + 5) % 5 === 0 && Math.abs(v - r / 3) < 1 ? 'G' : 'g';
    }
    rows.push(row);
  }
  return sprite({ rows, keys: { g: 'grass', G: 'grassD', l: 'good', y: 'hairBlond' } });
}
const CUCUMBERS = [1, 2].map((b) => Array.from({ length: 16 }, (_, i) => cucumberAt(i, b === 2 ? 38 : 20, b === 2 ? 14 : 8)));

const inks = new Map<Sprite, Sprite>();
// A sprite with a 1 px ink line round it (k times as big), centred on x, y.
function thing(c: C, s: Sprite, x: number, y: number, k: number): void {
  let ink = inks.get(s);
  if (!ink) inks.set(s, (ink = sprite({ rows: s.bitmap.rows.map((r) => r.replace(/[^.]/g, 'k')), keys: { k: 'ink' } })));
  c.save();
  c.translate(Math.round(x - (s.w * k) / 2), Math.round(y - (s.h * k) / 2));
  c.scale(k, k);
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) drawSprite(c, ink, ox!, oy!);
  drawSprite(c, s, 0, 0);
  c.restore();
}
const bone = (c: C, x: number, y: number, b: number): void => thing(c, BONE, x, y, b);
const cucumber = (c: C, x: number, y: number, b: number, turn: number): void => thing(c, CUCUMBERS[b - 1]![((turn % 16) + 16) % 16]!, x, y, 1);

// ---- where a throw is

const sideOf = (dir: Dir): number => (dir === 'left' ? -1 : dir === 'right' ? 1 : 0);

// The centre of the thing at t, untouched: along its lane, then down to the floor (a treat) or on and away
// over the animal (a cucumber).
export function pathOf(s: Seat, th: Throw, t: number): { x: number; y: number } {
  const side = sideOf(th.dir);
  const p = Math.max(0, (t - th.at) / th.fly);
  const q = Math.min(p, 1);
  let x = side ? s.x + side * (s.from - (s.from - s.spot) * q) : s.x;
  let y = side ? s.y - MOUTH * s.k : s.y - (s.top - (s.top - s.over) * q);
  if (p > 1) {
    const after = t - th.at - th.fly;
    const end = th.end - th.at - th.fly;
    const a = after / end;
    if (th.treat) {
      const floor = s.y - 4 * s.b;
      const d = Math.min(1, a);
      x = side ? x - side * 4 * s.b * d : s.x + s.spot * d;
      y += (floor - y) * d * d;
    } else if (side) {
      x -= (side * ((s.from - s.spot) * after)) / th.fly + side * s.spot * a;
      y -= 22 * s.k * Math.sin(Math.min(1, a / 2) * Math.PI);
    } else {
      x += 70 * s.k * a;
      y += 8 * s.k * a * a;
    }
  }
  return { x, y };
}

function flying(c: C, s: Seat, th: Throw, at: { x: number; y: number }, t: number): void {
  if (th.treat) bone(c, at.x, at.y + Math.round(Math.sin(t / 90)) , s.b);
  // End over end, wobbling.
  else cucumber(c, at.x, at.y + Math.round(Math.sin(t / 70) * 3 * s.b), s.b, Math.floor((t - th.at) / 55) * (th.dir === 'right' ? -1 : 1));
}

// ---- the animal

const G = 29;
const loop = (frames: Anim['frames'], ms: number): Anim => ({ frames, ms: frames.map(() => ms), loop: true });
const sit = pose({ chest: [16, 13], hip: [16, 21], ff: [20, G], fb: [12, G], hf: [18, 23], hb: [14, 23], kneeF: [1, 0], kneeB: [-1, 0] });
const SIT = loop([sit], 400);
const LEAP = loop([pose({ chest: [16, 11], hip: [16, 19], ff: [21, 25], fb: [11, 25], hf: [23, 9], hb: [9, 9], elbowF: [1, 1], elbowB: [-1, 1], kneeF: [1, 0], kneeB: [-1, 0] })], 400);
// Shaking its head: no, thank you.
const shaken = (dx: number): Pose => pose({ chest: [16, 13], hip: [16, 21], head: [16 + dx, 8], ff: [20, G], fb: [12, G], hf: [21, 17], hb: [11, 17], kneeF: [1, 0], kneeB: [-1, 0] });
const SHAKE = loop([shaken(-3), shaken(0), shaken(3), shaken(0)], 70);
const SAD = loop([pose({ chest: [16, 14], hip: [16, 21], head: [16, 11], ff: [20, G], fb: [12, G], hf: [18, 25], hb: [14, 25], kneeF: [1, 0], kneeB: [-1, 0] })], 400);

export interface Who { character: CharacterId; colour: string }
interface Spot { x: number; y: number }

// Where a leap is heading: the thing where the animal will meet it, or thin air.
function aim(s: Seat, r: Leap, th: Throw | null): Spot {
  if (th && r.kind !== 'wrong') {
    const at = pathOf(s, th, r.meet);
    return { x: at.x, y: at.y + MOUTH * s.k };
  }
  const side = sideOf(r.dir!);
  return side ? { x: s.x + side * s.spot, y: s.y - 7 * s.k } : { x: s.x, y: s.y - (s.over - MOUTH * s.k) };
}

// A leap made by the player. r.th is null for a swipe at nothing.
export type Leap = Omit<Result, 'th'> & { th: Throw | null };

interface Body { x: number; y: number; anim: Anim; since: number; inMouth: 'bone' | 'cucumber' | null }

function body(s: Seat, leaps: readonly Leap[], live: Throw | null, t: number): Body {
  const home = { x: s.x, y: s.y };
  let last: Leap | null = null;
  for (const r of leaps) if (r.dir && r.t <= t && (!last || r.t >= last.t)) last = r;
  if (last) {
    const hold = last.kind === 'wrong' ? 100 : HOLD_MS;
    const meet = last.kind === 'wrong' ? last.t + 170 : last.meet;
    const back = meet + hold + BACK_MS;
    const inMouth = last.th && last.kind !== 'wrong' && t >= meet ? (last.th.treat ? 'bone' : 'cucumber') : null;
    if (t < back) {
      const to = aim(s, last, last.th);
      const k = t < meet ? 1 - (1 - (t - last.t) / (meet - last.t)) ** 2 : t < meet + hold ? 1 : 1 - (t - meet - hold) / BACK_MS;
      return { x: home.x + (to.x - home.x) * k, y: home.y + (to.y - home.y) * k, anim: LEAP, since: 0, inMouth };
    }
    if (last.kind === 'bite' && t < last.t + STUN_MS + 500) return { ...home, anim: SHAKE, since: t, inMouth: null };
  }
  if (live && !live.treat) {
    // It draws back from the thing and shakes its head.
    const side = sideOf(live.dir);
    const k = Math.min(1, (t - live.at) / 250);
    return { x: s.x - side * 7 * s.k * k, y: s.y, anim: SHAKE, since: t, inMouth: null };
  }
  const missed = leaps.some((r) => r.th?.treat && r.kind === 'wrong' && t < r.th.end + 450 && t >= back(r));
  return { ...home, anim: missed ? SAD : SIT, since: t, inMouth: null };
}
const back = (r: Leap): number => r.t + 170 + 100 + BACK_MS;

// A burst of bits, flying out from x, y.
function burst(c: C, x: number, y: number, age: number, k: number, colours: readonly string[]): void {
  if (age < 0 || age > 380) return;
  const d = age / 380;
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7 + 0.3;
    const far = (10 + (i % 3) * 7) * k * d;
    rect(c, x + Math.cos(a) * far, y + Math.sin(a) * far + 14 * k * d * d, k + 1, k + 1, colours[i % colours.length]!);
  }
}

// One animal's whole scene at t: the things in the air, the animal, crumbs and floor.
export function scene(c: C, s: Seat, who: Who, throws: readonly Throw[], leaps: readonly Leap[], t: number): void {
  // The newest word on a throw: a cucumber swiped past can still be bitten.
  const of = (th: Throw): Leap | undefined => leaps.reduce<Leap | undefined>((found, r) => (r.th?.index === th.index ? r : found), undefined);
  const shown = throws.filter((th) => t >= th.at && t < th.end + (th.treat ? 400 : 250));
  const live = shown.find((th) => !th.treat && t < th.end && of(th)?.kind !== 'bite') ?? null;
  const b = body(s, leaps, live, t);
  const air = s.y - b.y;
  shadow(c, Math.round(b.x), s.y - 1, Math.max(6, Math.round((17 - air / 8) * s.k)));
  const taken = (th: Throw): boolean => {
    const r = of(th);
    return !!r && (r.kind === 'catch' || r.kind === 'bite') && t >= r.meet;
  };
  // A cucumber going by passes behind the animal.
  for (const th of shown) if (!th.treat && t >= th.at + th.fly && !taken(th)) flying(c, s, th, pathOf(s, th, t), t);
  drawCharacter(c, Math.round(b.x), Math.round(b.y), { character: who.character, colour: who.colour, view: 'front', scale: s.k, anim: b.anim, t: b.since });
  const mouth = { x: Math.round(b.x), y: Math.round(b.y) - MOUTH * s.k };
  // Small in the mouth, so the face still shows.
  if (b.inMouth === 'bone') bone(c, mouth.x, mouth.y + 3 * s.k, 1);
  if (b.inMouth === 'cucumber') cucumber(c, mouth.x, mouth.y + 3 * s.k, 1, 0);
  for (const th of shown) {
    if (taken(th)) continue;
    if (!th.treat) {
      if (t < th.at + th.fly) flying(c, s, th, pathOf(s, th, t), t);
    } else if (t < th.end) flying(c, s, th, pathOf(s, th, t), t);
    else {
      // On the floor, and gone.
      const at = pathOf(s, th, th.end);
      if (t < th.end + 200) bone(c, at.x, at.y, s.b);
      burst(c, at.x, at.y + 2 * s.b, t - th.end, s.k, [PAL.lavender, PAL.snowShade]);
    }
  }
  for (const r of leaps) {
    if (!r.th || (r.kind !== 'catch' && r.kind !== 'bite')) continue;
    const at = pathOf(s, r.th, r.meet);
    burst(c, at.x, at.y, t - r.meet, s.k, r.kind === 'catch' ? [PAL.hairBlond, PAL.white, PAL.yellow] : [PAL.grass, PAL.good, PAL.hairBlond]);
  }
}

// The newest thing worth a word: what came of a throw, for a moment after it happened.
export function verdict(leaps: readonly Leap[], t: number): Leap | null {
  let found: Leap | null = null;
  const when = (r: Leap): number => (r.kind === 'held' || r.kind === 'wrong' ? r.t : r.meet);
  for (const r of leaps) if (r.th && t >= when(r) && t < when(r) + 700 && (!found || when(r) >= when(found))) found = r;
  return found && found.kind !== 'wrong' ? found : null;
}

export function word(c: C, r: Leap, x: number, y: number, k: number): void {
  const opts = { align: 'center', shadow: true } as const;
  if (r.kind === 'catch') text(c, `+${r.points}`, x, y, { ...opts, scale: k, colour: PAL.yellow });
  else if (r.kind === 'held') text(c, `${ICON.tick} +${r.points}`, x, y, { ...opts, scale: k, colour: PAL.good });
  else {
    text(c, 'YUCK!', x, y, { ...opts, scale: k, colour: PAL.white });
    text(c, String(r.points), x, y + 8 * k + 1, { ...opts, scale: Math.max(1, k - 1), colour: PAL.white });
  }
}

// The living room (its wall and floor go red for a cucumber): a wall with a skirting board, floorboards and a rug.
export function room(c: C, w: number, h: number, floorY: number, rug: { x: number; y: number; w: number; h: number }, no = false): void {
  rect(c, 0, 0, w, floorY, no ? PAL.bad : PAL.indigo);
  for (let x = 6; x < w; x += 16) rect(c, x, 0, 1, floorY, no ? PAL.trackD : PAL.navy);
  rect(c, 0, floorY - 5, w, 5, PAL.lavender);
  rect(c, 0, floorY - 1, w, 1, PAL.ink);
  rect(c, 0, floorY, w, h - floorY, no ? PAL.trackD : PAL.woodD);
  for (let y = floorY + 9; y < h; y += 10) rect(c, 0, y, w, 1, no ? PAL.bad : PAL.leather);
  rect(c, rug.x, rug.y, rug.w, rug.h, PAL.trackD);
  rect(c, rug.x + 2, rug.y + 2, rug.w - 4, rug.h - 4, PAL.track);
  rect(c, rug.x + 5, rug.y + 5, rug.w - 10, 1, PAL.hairBlond);
  rect(c, rug.x + 5, rug.y + rug.h - 6, rug.w - 10, 1, PAL.hairBlond);
}

// A white glove with one finger out: the pixel kit's hand, which only knows how to drag to the right.
const GLOVE = sprite({ keys: { O: 'ink', W: 'white', S: 'silver' }, rows: [
  '..OO..........', '.OWWO.........', '.OWWO.........', '.OWWO.........', '.OWWOOOO......', '.OWWOWWWOO....', '.OWWWWWWWWO...', 'OOWWWWWWWWWO..',
  'OWWWWWWWWWWO..', '.OWWWWWWWWWO..', '..OWWWWWWWWO..', '..OWSWSWSWWO..', '...OWWWWWWO...', '...OSSSSSSO...', '....OOOOOO....',
] });

// The demo's finger, flicking one way from x, y (its tip).
export function finger(c: C, dir: Dir, x: number, y: number, since: number): void {
  const [wx, wy] = dir === 'up' ? [0, -1] : [sideOf(dir), 0];
  const go = Math.min(1, Math.max(0, since / 260));
  const far = 40;
  const px = Math.round(x + wx * go * far);
  const py = Math.round(y + wy * go * far);
  for (let i = 1; i <= 6; i++) rect(c, px - wx * far * go * (i / 7) - 2, py - wy * far * go * (i / 7) - 2, 5, 5, PAL.yellow);
  c.save();
  c.translate(px - 5, py - 1);
  c.scale(2, 2);
  drawSprite(c, GLOVE, 0, 0);
  c.restore();
}
