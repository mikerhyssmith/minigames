// The rig renderer (docs/art.md, "How the rig works"). A pose is joint positions
// in a 32 x 32 frame; this fills strips pixel by pixel from the character's
// textures, adds gear, props, skis and the bike, outlines the figure with 1 px
// of ink, caches the result per character, pose, colour and facing, and
// mirrors it for facing left.
//
// The pure part (rasterise, stripPixels, frameAt, cacheKey) has no DOM and is
// unit-tested; only `spriteFor` and `drawCharacter` touch a canvas.

import { ALPHA, PAL, teamRamp, type PalName, type TeamRamp } from '../palette';
import type { CharacterId } from '../../../shared/characters';
import { getCharacterDef } from '../characters';
import {
  BIKE, FLAT_TORSO, FRAME, GROUND_ANKLE, solve, arm as solveArm, flatHipDx, flatShoulderDx, hipJoint, mirrorPose, pedalFeet, shoulder,
} from './geometry';
import { ANIMS } from './poses';
import { BACK, FRONT, SIDE_EXTRA } from './poses-extra';
import { skiBody } from './skiset';
import type {
  Anim, AnimName, Bitmap, CharacterDef, Limb, Pose, PropKind, PropPlacement, StripTexture, View, XY,
} from './types';

export { pedalFeet } from './geometry';

// The buffer is the 32 x 32 frame plus padding all round, so a swung bat or a
// raised stick can leave the frame.
export const PAD = 16;
export const BUF = FRAME + PAD * 2;

// ---------------------------------------------------------------- frame selection

export function animLength(anim: AnimName | Anim, character?: CharacterId | 'npc', view: View = 'side'): number {
  const a = resolveAnim(anim, character, view);
  let total = 0;
  for (const ms of a.ms) total += ms;
  return total;
}

// The frame index at `t` ms into the animation: stepped, never tweened.
export function frameAt(anim: Anim, t: number): number {
  const n = anim.frames.length;
  if (n <= 1 || !(t > 0)) return 0;
  let total = 0;
  for (const ms of anim.ms) total += ms;
  if (total <= 0) return 0;
  let u = t;
  if (anim.loop) u = t % total;
  else if (u >= total) return n - 1;
  for (let i = 0; i < n; i++) {
    const ms = anim.ms[i] ?? 0;
    if (u < ms) return i;
    u -= ms;
  }
  return n - 1;
}

const MOUNTED = new Set<AnimName>(['idle', 'cheer', 'slump']);
const BIKE_ANIM: Partial<Record<AnimName, AnimName>> = { idle: 'bikeIdle', cheer: 'bikeArmsUp', slump: 'bikeSlump' };
const mountCache = new Map<string, Anim>();

// Everything lifted 2 px with skis under the boots: the skier stays on skis.
function onSkis(a: Anim): Anim {
  const up = (p: XY): XY => [p[0], p[1] - 2];
  const limb = (l: Limb): Limb => [up(l[0]), up(l[1])];
  return {
    ...a,
    frames: a.frames.map((p) => ({
      ...p, head: up(p.head), chest: up(p.chest), hip: up(p.hip), armFront: limb(p.armFront), armBack: limb(p.armBack),
      legFront: limb(p.legFront), legBack: limb(p.legBack), skis: true,
      props: p.props?.map((pl) => (pl.at ? { ...pl, at: up(pl.at) } : pl)),
    })),
  };
}

export function resolveAnim(anim: AnimName | Anim, character?: CharacterId | 'npc', view: View = 'side'): Anim {
  if (typeof anim !== 'string') return anim;
  const def = character ? getCharacterDef(character) : undefined;
  if (view !== 'side') {
    // back and front: separate keyframes. A front view is the back pose mirrored (the renderer does
    // that), except the NPC's own front action poses.
    const own = view === 'front' && def?.id === 'npc' ? FRONT[anim] : undefined;
    return own ?? BACK[anim] ?? BACK.idle!;
  }
  if (anim === 'wave') return def ? def.wave : ANIMS.idle;
  if (anim === 'rest') return def ? def.rest : ANIMS.idle;
  const table = ANIMS as Record<string, Anim | undefined>;
  if (def?.mount === 'bike' && MOUNTED.has(anim)) return table[BIKE_ANIM[anim] as string]!;
  const base = anim === 'idle' ? def?.idle ?? ANIMS.idle : table[anim] ?? SIDE_EXTRA[anim] ?? ANIMS.idle;
  if (def?.mount === 'skis' && MOUNTED.has(anim)) {
    const key = `${character}|${anim}`;
    let m = mountCache.get(key);
    if (!m) {
      m = onSkis(base);
      mountCache.set(key, m);
    }
    return m;
  }
  return base;
}

// ---------------------------------------------------------------- colours

type ColourName = PalName | 'teamLight' | 'teamMid' | 'teamDark';

// The shadow tone of each palette colour (back limbs, the far side of a body).
const DARK: Record<PalName, PalName | 'ink'> = {
  ink: 'ink', night: 'ink', navy: 'night', indigo: 'navy', slate: 'indigo', lavender: 'slate', mist: 'lavender',
  white: 'snowShade', yellow: 'gold', gold: 'leather', pink: 'bad', teal: 'waterD', blue: 'indigo', good: 'grassD',
  bad: 'trackD', orange: 'track',
  skin1: 'skin1d', skin1d: 'skin2d', skin2: 'skin2d', skin2d: 'skin3d', skin3: 'skin3d', skin3d: 'skin4d',
  skin4: 'skin4d', skin4d: 'ink',
  hairBlack: 'ink', hairBrown: 'hairBlack', hairBlond: 'wood', hairRed: 'leather',
  snow: 'snowShade', silver: 'steel', steel: 'charcoal', charcoal: 'ink',
  wood: 'woodD', woodD: 'leather', leather: 'ink', ballOrange: 'track',
  ice: 'iceD', iceD: 'waterD', snowField: 'snowShade', snowShade: 'silver',
  water: 'waterD', waterD: 'indigo', grass: 'grassD', grassD: 'charcoal',
  track: 'trackD', trackD: 'leather', dirt: 'dirtD', dirtD: 'woodD', road: 'roadD', roadD: 'charcoal',
  sky: 'skyD', skyD: 'blue', piggy: 'piggyD', piggyD: 'skin2d',
};

export interface Colourer {
  (name: ColourName, shaded?: boolean, lit?: boolean): string;
}

// The highlight tone of a colour: the inverse of DARK where there is one, else the colour itself.
const LIGHT: Partial<Record<PalName, PalName>> = {};
for (const [k, v] of Object.entries(DARK) as [PalName, PalName | 'ink'][]) {
  if (v !== 'ink' && v !== k && !(v in LIGHT)) LIGHT[v] = k;
}

export function makeColourer(ramp: TeamRamp): Colourer {
  return (name, shaded = false, lit = false) => {
    switch (name) {
      case 'teamLight': return shaded ? ramp.mid : ramp.light;
      case 'teamMid': return shaded ? ramp.dark : lit ? ramp.light : ramp.mid;
      case 'teamDark': return shaded ? PAL.ink : lit ? ramp.mid : ramp.dark;
      default: return shaded ? PAL[DARK[name]] : lit ? PAL[LIGHT[name] ?? name] : PAL[name];
    }
  };
}

// ---------------------------------------------------------------- raster

export class Raster {
  readonly px: (string | null)[];
  constructor(readonly w: number, readonly h: number) {
    this.px = new Array<string | null>(w * h).fill(null);
  }
  set(x: number, y: number, col: string): void {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = col;
  }
  get(x: number, y: number): string | null {
    return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x]! : null;
  }
  // 1 px outline outside the filled pixels (4-neighbour, so corners stay clean).
  outline(col: string): void {
    const add: number[] = [];
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (this.px[y * this.w + x] !== null) continue;
        if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push(y * this.w + x);
      }
    }
    for (const i of add) this.px[i] = col;
  }
  // Ghost dither, fixed in sprite space: true = every other pixel (checkerboard), 'crowd' = one in four.
  // The outer outline (an ink pixel with an empty 4-neighbour) stays solid; only the fill is dithered,
  // so a white kit on snow keeps its edge.
  dithered(mode: true | 'crowd'): Raster {
    const r = new Raster(this.w, this.h);
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const c = this.px[y * this.w + x]!;
        if (!c) continue;
        const outline = c === PAL.ink && (!this.get(x - 1, y) || !this.get(x + 1, y) || !this.get(x, y - 1) || !this.get(x, y + 1));
        const keep = outline || (mode === 'crowd' ? (x & 1) === 0 && (y & 1) === 0 : ((x + y) & 1) === 0);
        if (keep) r.px[y * this.w + x] = c;
      }
    }
    return r;
  }
  mirror(): Raster {
    const r = new Raster(this.w, this.h);
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) r.px[y * this.w + (this.w - 1 - x)] = this.px[y * this.w + x]!;
    return r;
  }
}

// ---------------------------------------------------------------- strips

export interface StripSample {
  x: number; // buffer pixel
  y: number;
  t: number; // distance along the strip from its start joint, in px
  s: number; // signed distance across, positive toward the lower right
  len: number; // strip length
  across: number; // 0 .. w-1 from the upper-left edge
}

// Every pixel a strip of width `w` covers between joints a and b (pixel corners).
// Round-capped unless `butt`. Odd widths are centred half a pixel to the lower
// right of the line so a width always covers exactly that many pixels on an axis.
export function stripPixels(a: XY, b: XY, w: number, butt = false): StripSample[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const ex = len > 0 ? dx / len : 0;
  const ey = len > 0 ? dy / len : 1;
  let nx = -ey;
  let ny = ex;
  if (nx + ny < -1e-9 || (Math.abs(nx + ny) < 1e-9 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  const shift = w % 2 === 1 ? 0.5 : 0;
  const r = w / 2 - 0.01;
  const pad = Math.ceil(w / 2) + 1;
  const x0 = Math.floor(Math.min(a[0], b[0])) - pad;
  const x1 = Math.ceil(Math.max(a[0], b[0])) + pad;
  const y0 = Math.floor(Math.min(a[1], b[1])) - pad;
  const y1 = Math.ceil(Math.max(a[1], b[1])) + pad;
  const out: StripSample[] = [];
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const rx = x + 0.5 - a[0];
      const ry = y + 0.5 - a[1];
      const t = rx * ex + ry * ey;
      const s = rx * nx + ry * ny - shift;
      if (butt) {
        if (t < 0 || t > len || Math.abs(s) > r) continue;
      } else {
        const tt = Math.min(len, Math.max(0, t));
        if (Math.hypot(t - tt, s) > r) continue;
      }
      out.push({ x, y, t, s, len, across: Math.min(w - 1, Math.max(0, Math.floor(s + w / 2))) });
    }
  }
  return out;
}

// The texture's colour at `frac` along the strip.
export function alongColour(tex: StripTexture, frac: number): ColourName {
  let col = tex.along[0]![1];
  for (const [from, c] of tex.along) if (from <= frac + 1e-9) col = c;
  return col;
}

// the 3 x 3 number on a bib or a shirt, digits 0 to 9 (a texture's `number`, default 7)
const NUMBER_GLYPHS: readonly (readonly string[])[] = [
  ['###', '#.#', '###'], ['.#.', '.#.', '.#.'], ['##.', '.#.', '.##'], ['##.', '.##', '##.'], ['#.#', '###', '..#'],
  ['.##', '.#.', '##.'], ['#..', '##.', '###'], ['###', '..#', '.#.'], ['.##', '###', '##.'], ['###', '###', '..#'],
];

interface Ctx {
  r: Raster;
  col: Colourer;
  ox: number; // buffer offset of the frame
  oy: number;
  silhouette: boolean;
}

function put(ctx: Ctx, x: number, y: number, c: string): void {
  ctx.r.set(x + ctx.ox, y + ctx.oy, ctx.silhouette ? PAL.ink : c);
}

function drawStrip(
  ctx: Ctx, a: XY, b: XY, w: number, tex: StripTexture,
  o: { shaded: boolean; butt?: boolean; shadeCols: number; torso?: boolean; front?: boolean },
): void {
  const samples = stripPixels(a, b, w, o.butt);
  const inStrip = new Set(samples.map((p) => p.x * 4096 + p.y));
  for (const p of samples) {
    const frac = p.len > 0 ? Math.min(1, Math.max(0, p.t / p.len)) : 0;
    let name: ColourName = alongColour(tex, frac);
    let shade = o.shaded;
    let lit = false;
    if (o.torso && tex.pattern) {
      const row = Math.floor(p.t);
      const pc: ColourName = tex.patternColour ?? 'white';
      switch (tex.pattern) {
        case 'hoops': if (Math.floor(p.t / 2) % 2 === 1) name = pc; break;
        case 'pinstripe': if (p.across % 3 === 1) name = pc; break;
        case 'sideStripe': if (p.across === (w >> 1)) name = pc; break;
        case 'zip': if (p.across === w - 2) name = pc; break;
        case 'bib':
        case 'number': {
          const gx = p.across - Math.floor((w - 3) / 2);
          const gy = row - 2;
          if (tex.pattern === 'bib' && p.across >= 1 && p.across <= w - 2 && row >= 1 && row <= 5) name = 'snow';
          if (gx >= 0 && gx < 3 && gy >= 0 && gy < 3 && (NUMBER_GLYPHS[Math.abs(Math.floor(tex.number ?? 7)) % 10]!)[gy]![gx] === '#') name = tex.pattern === 'bib' ? (tex.patternColour ?? 'ink') : pc;
          break;
        }
      }
    }
    if (o.torso) {
      // back-edge shadow column, hem shadow row, a highlight at the front of the shoulder
      if (p.across === 0 || p.t >= p.len - 1) shade = true;
      else if (p.across === w - 1 && p.t < 1.5) lit = true;
    } else if (!shade && o.shadeCols > 0 && p.across >= w - o.shadeCols) shade = true;
    let col = ctx.col(name, shade, lit);
    if (o.front && !shade && !ctx.silhouette) {
      // a front limb over a body part of its own colour: the limb's edge pixels take the shadow tone
      const under = ctx.r.get(p.x + ctx.ox, p.y + ctx.oy);
      const edge = !inStrip.has((p.x - 1) * 4096 + p.y) || !inStrip.has((p.x + 1) * 4096 + p.y)
        || !inStrip.has(p.x * 4096 + p.y - 1) || !inStrip.has(p.x * 4096 + p.y + 1);
      if (edge && under === col) col = ctx.col(name, true);
    }
    put(ctx, p.x, p.y, col);
  }
}

// ---------------------------------------------------------------- bitmaps

const bitmapCache = new WeakMap<Bitmap, string[][]>();

function bitmapGrid(bm: Bitmap): string[][] {
  let g = bitmapCache.get(bm);
  if (!g) {
    g = bm.rows.map((row) => row.split(''));
    bitmapCache.set(bm, g);
  }
  return g;
}

function drawBitmap(ctx: Ctx, bm: Bitmap, x: number, y: number, o: { shaded?: boolean; turn?: number; flip?: boolean; sway?: number } = {}): void {
  const g = bitmapGrid(bm);
  const h = g.length;
  const w = Math.max(...g.map((r) => r.length));
  const turn = ((o.turn ?? 0) % 4 + 4) % 4;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const key = g[j]![i];
      if (!key || key === '.' || key === ' ') continue;
      const name = bm.keys[key];
      if (!name) continue;
      let dx = o.flip ? w - 1 - i : i;
      let dy = j;
      // quarter turns clockwise inside a w x h box (square for heads)
      for (let k = 0; k < turn; k++) {
        const nx = (k % 2 === 0 ? h : w) - 1 - dy;
        const ny = dx;
        dx = nx;
        dy = ny;
      }
      // sway: the top row moves by the whole amount, the bottom row not at all
      if (o.sway) dx += Math.round((o.sway * (h - 1 - j)) / Math.max(1, h - 1));
      put(ctx, x + dx, y + dy, ctx.col(name, o.shaded));
    }
  }
}

// ---------------------------------------------------------------- props

const STEPS = 16;
function dirVec(dir: number): XY {
  const a = (((dir % STEPS) + STEPS) % STEPS) * (Math.PI * 2 / STEPS);
  return [Math.cos(a), Math.sin(a)];
}

function resolveProp(kind: PropKind, own: PropKind, override: PropKind | undefined): PropKind {
  if (kind === 'own') return override ?? own;
  return kind;
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, colourAt: (dx: number, dy: number) => ColourName | null): void {
  const R = Math.ceil(r) + 1;
  for (let y = Math.floor(cy) - R; y <= Math.floor(cy) + R; y++) {
    for (let x = Math.floor(cx) - R; x <= Math.floor(cx) + R; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (Math.hypot(dx, dy) > r) continue;
      const c = colourAt(dx, dy);
      if (c) put(ctx, x, y, ctx.col(c));
    }
  }
}

// A straight run of `w`-wide colour along `d` from a0 to a1 (px from the anchor).
function bar(ctx: Ctx, g: XY, d: XY, a0: number, a1: number, w: number, colour: (t: number, across: number) => ColourName): void {
  const A: XY = [g[0] + d[0] * a0, g[1] + d[1] * a0];
  const B: XY = [g[0] + d[0] * a1, g[1] + d[1] * a1];
  for (const p of stripPixels(A, B, w, true)) put(ctx, p.x, p.y, ctx.col(colour(p.t, p.across)));
}

// Draws one prop. `g` is the anchor (a hand, or a free prop's own anchor).
function paintProp(ctx: Ctx, kind: PropKind, g: XY, dir: number, own: { arrowTo?: XY; top?: boolean; size?: number } = {}): void {
  const d = dirVec(dir);
  const n: XY = [-d[1], d[0]];
  switch (kind) {
    case 'own': case 'none': case 'gloves': return;
    case 'quiver': {
      bar(ctx, g, d, -4, 5, 3, (t) => (t < 1 ? 'woodD' : 'leather'));
      bar(ctx, [g[0] + n[0], g[1] + n[1]], d, 5, 8, 1, () => 'snow');
      bar(ctx, [g[0] - n[0], g[1] - n[1]], d, 5, 7, 1, () => 'bad');
      return;
    }
    case 'trackBike': { drawBike(ctx, 0); return; }
    case 'derny': { drawDerny(ctx); return; }
    case 'startingBlocks': {
      // 12 x 5: a rail with two angled foot plates, the pads facing the runner (right)
      const x = Math.floor(g[0]);
      const y = Math.floor(g[1]);
      for (let i = 0; i < 12; i++) put(ctx, x + i - 6, y - 1, ctx.col(i === 0 || i === 11 ? 'charcoal' : 'steel'));
      for (const bx of [-5, 0]) {
        for (let j = 0; j < 4; j++) {
          const px = bx + 3 - j;       // the pad leans back as it rises
          put(ctx, px, y - 2 - j, ctx.col('steel'));
          put(ctx, px + 1, y - 2 - j, ctx.col('silver'));
          put(ctx, px + 2, y - 2 - j, ctx.col('mist'));
        }
      }
      return;
    }
    case 'hockeyStick': {
      bar(ctx, g, d, -3, 12, 1, () => 'wood');
      // blade: bends to the figure's front
      const sx = n[0] >= 0 ? 1 : -1;
      const tip: XY = [g[0] + d[0] * 12, g[1] + d[1] * 12];
      for (const p of stripPixels(tip, [tip[0] + n[0] * sx * 3, tip[1] + n[1] * sx * 3], 2, true)) put(ctx, p.x, p.y, ctx.col('charcoal'));
      return;
    }
    case 'broom': {
      bar(ctx, g, d, -3, 10, 1, () => 'woodD');
      bar(ctx, g, d, 10, 14, 5, (t) => (t > 2 ? 'gold' : 'yellow'));
      return;
    }
    case 'skiPoles': {
      bar(ctx, g, d, -2, 1, 2, () => 'leather');
      bar(ctx, g, d, 1, 13, 1, () => 'silver');
      const tip: XY = [g[0] + d[0] * 11, g[1] + d[1] * 11];
      bar(ctx, tip, n, -2, 2, 1, () => 'steel');
      disc(ctx, tip[0] + d[0], tip[1] + d[1], 1.2, () => 'steel');
      return;
    }
    case 'rugbyBall': {
      const c: XY = [g[0] + d[0] * 3, g[1] + d[1] * 3];
      const R = 4;
      for (let y = Math.floor(c[1]) - R; y <= Math.floor(c[1]) + R; y++) {
        for (let x = Math.floor(c[0]) - R; x <= Math.floor(c[0]) + R; x++) {
          const rx = x + 0.5 - c[0];
          const ry = y + 0.5 - c[1];
          const a = rx * d[0] + ry * d[1];
          const b = rx * n[0] + ry * n[1];
          if ((a / 3.4) ** 2 + (b / 2.1) ** 2 > 1) continue;
          const lace = Math.abs(b) < 0.7 && Math.abs(a) < 1.6;
          put(ctx, x, y, ctx.col(lace ? 'snow' : b > 0.8 ? 'woodD' : 'leather'));
        }
      }
      return;
    }
    case 'football': {
      const c: XY = [g[0] + d[0] * 3 + 0.5, g[1] + d[1] * 3 + 0.5];
      disc(ctx, c[0], c[1], 2.6, (dx, dy) => (Math.abs(dx) < 0.6 && Math.abs(dy) < 0.6) || (Math.abs(dx) > 1.4 && Math.abs(dy) > 0.9 && dx * dy > 0 && Math.abs(dx) + Math.abs(dy) > 2.4) ? 'charcoal' : dx + dy > 1.6 ? 'snowShade' : 'snow');
      return;
    }
    case 'basketball': {
      const c: XY = [g[0] + d[0] * 3, g[1] + d[1] * 3];
      disc(ctx, c[0], c[1], 3.3, (dx, dy) => (Math.abs(dx) < 0.6 || Math.abs(dy) < 0.6 ? 'leather' : dx + dy > 2.2 ? 'track' : 'ballOrange'));
      return;
    }
    case 'baseball': {
      disc(ctx, g[0] + 0.5, g[1] + 0.5, 1.5, () => 'snow');
      return;
    }
    case 'tennisBall': {
      disc(ctx, g[0] + 0.5, g[1] + 0.5, 1.5, (dx, dy) => (dx > 0 && dy < 0 ? 'white' : 'yellow'));
      return;
    }
    case 'puck': {
      for (const [dx, dy, c] of [[-1, -1, 'silver'], [0, -1, 'silver'], [1, -1, 'silver'], [-1, 0, 'charcoal'], [0, 0, 'charcoal'], [1, 0, 'charcoal']] as const) put(ctx, Math.floor(g[0]) + dx, Math.floor(g[1]) + dy, ctx.col(c));
      return;
    }
    case 'bat': {
      bar(ctx, g, d, -3, 2, 1, () => 'woodD');
      bar(ctx, g, d, 2, 13, 2, (t) => (t > 7 ? 'wood' : 'wood'));
      return;
    }
    case 'racket': {
      // handle, then an oval frame about 5 x 7 with a strings checker
      bar(ctx, g, d, -3, 3, 1, () => 'leather');
      const c: XY = [g[0] + d[0] * 7, g[1] + d[1] * 7];
      for (let y = Math.floor(c[1]) - 5; y <= Math.floor(c[1]) + 5; y++) {
        for (let x = Math.floor(c[0]) - 5; x <= Math.floor(c[0]) + 5; x++) {
          const rx = x + 0.5 - c[0];
          const ry = y + 0.5 - c[1];
          const a = rx * d[0] + ry * d[1];
          const b = rx * n[0] + ry * n[1];
          const q = (a / 3.7) ** 2 + (b / 2.7) ** 2;
          if (q > 1) continue;
          put(ctx, x, y, ctx.col(q > 0.45 ? 'silver' : (x + y) % 2 === 0 ? 'snow' : 'mist'));
        }
      }
      return;
    }
    case 'curlingStone': {
      const x = Math.floor(g[0]);
      const y = Math.floor(g[1]);
      if (own.top && own.size) {
        // from above at 6, 8, 10 or 12 px across: the disc, a 2 px handle across it in the team colour
        const n2 = Math.max(4, Math.round(own.size / 2) * 2);
        disc(ctx, x, y, n2 / 2, (dx, dy) => (Math.hypot(dx, dy) > n2 / 2 - 1.1 ? 'steel' : dx + dy > 0 ? 'silver' : 'snowShade'));
        const len = n2 - 2;
        for (let i = 0; i < len; i++) { put(ctx, x - len / 2 + i, y - 1, ctx.col('teamMid')); put(ctx, x - len / 2 + i, y, ctx.col('teamDark')); }
        return;
      }
      if (own.top) {
        // from above: the granite disc with the handle across it in the team colour
        disc(ctx, x + 0.5, y + 0.5, 4.2, (dx, dy) => (Math.hypot(dx, dy) > 3.2 ? 'steel' : dx + dy > 1.5 ? 'silver' : 'snowShade'));
        for (let i = -2; i <= 2; i++) put(ctx, x + i, y, ctx.col('teamMid'));
        for (let i = -2; i <= 2; i++) put(ctx, x + i, y + 1, ctx.col('teamDark'));
        return;
      }
      for (let i = -3; i < 3; i++) for (let j = 0; j < 4; j++) put(ctx, x + i, y + j - 1, ctx.col(j === 0 ? 'silver' : j === 3 ? 'charcoal' : 'steel'));
      for (let i = -2; i < 2; i++) put(ctx, x + i, y - 2, ctx.col('teamMid'));
      return;
    }
    case 'bow': {
      // handle at the anchor, the limbs curve back toward the archer; d points where the arrow goes
      const tips: XY[] = [];
      for (let b = -7; b <= 7; b++) {
        const a = -Math.round((b * b) / 13);
        const px = Math.floor(g[0] + d[0] * a + n[0] * b);
        const py = Math.floor(g[1] + d[1] * a + n[1] * b);
        put(ctx, px, py, ctx.col(Math.abs(b) <= 1 ? 'woodD' : 'wood'));
        if (Math.abs(b) === 7) tips.push([g[0] + d[0] * a + n[0] * b, g[1] + d[1] * a + n[1] * b]);
      }
      const nock = own.arrowTo;
      const [t0, t1] = [tips[0]!, tips[1]!];
      const pull: XY | null = nock ?? null;
      const line = (p: XY, q: XY): void => {
        for (const s of stripPixels(p, q, 1, false)) put(ctx, s.x, s.y, ctx.col('mist'));
      };
      if (pull) { line(t0, pull); line(pull, t1); } else line(t0, t1);
      return;
    }
    case 'arrow': {
      bar(ctx, g, d, 0, 11, 1, (t) => (t > 9 ? 'silver' : 'woodD'));
      bar(ctx, g, d, 0, 2, 1, () => 'bad');
      bar(ctx, [g[0] + n[0], g[1] + n[1]], d, 0, 2, 1, () => 'bad');
      return;
    }
  }
}

// A ball at a given diameter, centred on (cx, cy): the football's 3, 5, 7 and 9 px sprites.
function ballSized(ctx: Ctx, kind: PropKind, cx: number, cy: number, size: number | undefined, dir: number): void {
  const dia = size ?? (kind === 'basketball' ? 6 : kind === 'football' ? 5 : 3);
  const r = dia / 2 + 0.15;
  const odd = dia % 2 === 1;
  const ccx = cx + (odd ? 0.5 : 0);
  const ccy = cy + (odd ? 0.5 : 0);
  if (kind === 'rugbyBall') { paintProp(ctx, kind, [cx - Math.cos(0) * 3, cy], dir); return; }
  disc(ctx, ccx, ccy, r, (dx, dy) => {
    const k = Math.hypot(dx, dy);
    if (kind === 'basketball') return Math.abs(dx) < 0.6 || Math.abs(dy) < 0.6 ? 'leather' : dx + dy > dia * 0.35 ? 'track' : 'ballOrange';
    if (kind === 'baseball') return 'snow';
    if (kind === 'tennisBall') return dx > 0 && dy < 0 ? 'white' : 'yellow';
    // football: a centre patch and, when big enough, ring patches
    if (k < Math.max(0.7, dia * 0.17)) return 'charcoal';
    if (dia >= 7) {
      for (let a = 0; a < 5; a++) {
        const ang = (a * Math.PI * 2) / 5 - Math.PI / 2;
        if (Math.hypot(dx - Math.cos(ang) * dia * 0.34, dy - Math.sin(ang) * dia * 0.34) < (dia >= 9 ? 1.1 : 0.8)) return 'charcoal';
      }
    }
    return dx + dy > dia * 0.38 ? 'snowShade' : 'snow';
  });
}

// ---------------------------------------------------------------- skis and bike

// Seen from behind or the front, skis are two short tails under the boots.
// Back view: two parallel skis seen from behind, running up the screen from the boots with the tips
// showing beyond the knees. The edges are the dark tone; a leaning figure edges its skis (the dark
// edge takes the lean side, the top face narrows). A fallen figure's skis splay with the shins.
function drawSkisFlat(ctx: Ctx, pose: Pose): void {
  const lean = Math.sign(Math.abs(pose.chest[0] - pose.hip[0]) >= 2 ? pose.chest[0] - pose.hip[0] : 0);
  for (const limb of [pose.legBack, pose.legFront]) {
    const [kx, ky] = limb[0];
    const [ax, ay] = limb[1];
    // ankle to knee, blended with straight up, so a tumbling skier's skis splay
    let dx = kx - ax;
    let dy = ky - ay;
    const n = Math.hypot(dx, dy) || 1;
    dx = dx / n;
    dy = dy / n;
    // mostly up the screen, tips a little apart; a fallen skier's shins pull them round
    dx = dx * 0.4 + (ax >= pose.hip[0] ? 0.3 : -0.3);
    dy = dy * 0.4 - 1;
    const m = Math.hypot(dx, dy) || 1;
    dx /= m;
    dy /= m;
    const side = ax >= pose.hip[0] ? 1 : -1;
    const ox = side; // the ski sits a pixel outside the boot so it shows beside the leg
    const tail: XY = [ax + ox - dx * 2, ay + 2 - dy * 2];
    const tip: XY = [ax + ox + dx * 14, ay + dy * 14];
    for (const p of stripPixels(tail, tip, 4, true)) {
      const dark = lean === 0 ? p.across === 0 || p.across === 3 : lean > 0 ? p.across >= 2 : p.across <= 1;
      let name: ColourName = dark ? 'charcoal' : 'orange';
      if (p.t > p.len - 2) name = 'gold';
      put(ctx, p.x, p.y, ctx.col(name));
    }
  }
}

// The back-view ski set: the hand-drawn body in the character's own colours (jacket and trousers from
// its torso and leg textures), the head drawn on top by the caller.
function drawSkiSet(ctx: Ctx, def: CharacterDef, set: NonNullable<Pose['skiSet']>, step: number): void {
  const body = skiBody(set, step);
  const jacket = alongColour(def.torso, 0.3);
  const sleeve = alongColour(def.upperArm, 0.3);
  const trousers = alongColour(def.upperLeg, 0.3);
  const colourOf = (k: string): string | undefined => {
    switch (k) {
      case 'B': return ctx.col(jacket);
      case 'A': return ctx.col(jacket, false, true);
      case 'C': return ctx.col(jacket, true);
      case 'S': return ctx.col(sleeve);
      case 'L': return ctx.col(trousers);
      case 's': return ctx.col(def.fur ?? def.skin);
      case 'x': return ctx.col('charcoal');
      case 'e': return ctx.col('charcoal');
      case 'O': return ctx.col('orange');
      case 'g': return ctx.col('gold');
      case 'p': return ctx.col('steel');
      case 'q': return ctx.col('steel');
      case 'w': return ctx.col('white');
      case 'v': return ctx.col('snowShade');
      default: return undefined;
    }
  };
  body.rows.forEach((row, y) => row.split('').forEach((k, x) => {
    const c = colourOf(k);
    if (c) ctx.r.set(x + ctx.ox, y + ctx.oy, ctx.silhouette ? PAL.ink : c);
  }));
}

// The derny: a pacing motorbike, drawn in frame coordinates, with its rider crouched on it.
function drawDerny(ctx: Ctx): void {
  const seg = (p: XY, q: XY, colour: ColourName, w = 1): void => {
    for (const s of stripPixels(p, q, w, false)) put(ctx, s.x, s.y, ctx.col(colour));
  };
  ring(ctx, [6, 25], 5.7, 'steel');
  ring(ctx, [26, 25], 5.7, 'steel');
  seg([6, 25], [14, 24], 'charcoal', 2);
  seg([13, 21], [22, 21], 'charcoal', 4);   // tank and engine
  seg([22, 22], [26, 25], 'silver');
  seg([22, 22], [24, 17], 'charcoal');
  seg([23, 17], [26, 17], 'steel');
  seg([8, 18], [16, 18], 'leather', 2);     // the seat
  put(ctx, 6, 24, ctx.col('silver')); put(ctx, 26, 24, ctx.col('silver'));
  // the rider: helmet, back, arms to the bars
  seg([11, 17], [17, 10], 'charcoal', 4);
  seg([17, 11], [24, 17], 'charcoal', 2);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) if (!((i === 0 || i === 4) && (j === 0 || j === 4))) put(ctx, 15 + i, 5 + j, ctx.col(j === 2 && i > 2 ? 'ink' : 'silver'));
}


function drawSkis(ctx: Ctx, pose: Pose): void {
  for (const [limb, shaded] of [[pose.legBack, true], [pose.legFront, false]] as const) {
    const ax = limb[1][0];
    const ay = limb[1][1] + 2; // directly under the boot
    for (let i = -6; i <= 7; i++) {
      put(ctx, ax + i, ay, ctx.col('orange', shaded));
      put(ctx, ax + i, ay + 1, ctx.col('gold', shaded));
    }
    put(ctx, ax + 8, ay - 1, ctx.col('orange', shaded));
    put(ctx, ax + 8, ay, ctx.col('gold', shaded));
    put(ctx, ax + 9, ay - 2, ctx.col('orange', shaded));
  }
}

function ring(ctx: Ctx, c: XY, r: number, colour: ColourName): void {
  for (let y = Math.floor(c[1] - r) - 1; y <= Math.ceil(c[1] + r); y++) {
    for (let x = Math.floor(c[0] - r) - 1; x <= Math.ceil(c[0] + r); x++) {
      const d = Math.hypot(x + 0.5 - c[0], y + 0.5 - c[1]);
      if (d <= r && d > r - 1.1) put(ctx, x, y, ctx.col(colour));
    }
  }
}

function drawBike(ctx: Ctx, crank: number): void {
  const { rearHub, frontHub, bottomBracket: bb, saddle, headTube } = BIKE;
  ring(ctx, rearHub, BIKE.wheelR, 'steel');
  ring(ctx, frontHub, BIKE.wheelR, 'steel');
  const seg = (p: XY, q: XY, colour: ColourName, w = 1): void => {
    for (const s of stripPixels(p, q, w, false)) put(ctx, s.x, s.y, ctx.col(colour));
  };
  seg(rearHub, bb, 'steel');
  seg(rearHub, saddle, 'steel');
  seg(bb, saddle, 'silver');
  seg(bb, headTube, 'silver', 2);
  seg(saddle, headTube, 'silver');
  seg(headTube, frontHub, 'silver');
  seg([headTube[0], headTube[1] - 1], [headTube[0] + 1, headTube[1] - 2], 'charcoal');
  seg([saddle[0] - 2, saddle[1] - 1], [saddle[0] + 2, saddle[1] - 1], 'charcoal', 2);
  for (const h of [rearHub, frontHub]) {
    put(ctx, h[0] - 1, h[1] - 1, ctx.col('silver'));
    put(ctx, h[0], h[1] - 1, ctx.col('silver'));
    put(ctx, h[0] - 1, h[1], ctx.col('steel'));
    put(ctx, h[0], h[1], ctx.col('steel'));
  }
  // the crank
  const f = pedalFeet(crank);
  seg(bb, [f.front[0] + 1, f.front[1] + 1], 'charcoal');
  seg(bb, [f.back[0] + 1, f.back[1] + 1], 'steel');
}

// A lifted foot turns with its leg, in quarter steps: toes down when it trails behind, toes up
// when the shin points forward (a kick). A planted foot stays flat.
export function footTurn(limb: Limb): 0 | 1 | 3 {
  const [mid, end] = limb;
  if (end[1] >= GROUND_ANKLE - 1) return 0;
  const vx = end[0] - mid[0];
  const vy = end[1] - mid[1];
  if (Math.abs(vy) >= Math.abs(vx)) return 0;
  return vx < 0 ? 1 : 3;
}

// ---------------------------------------------------------------- the figure

export interface RasterOptions {
  prop?: PropKind;      // everyone's tool, replacing 'own'
  silhouette?: boolean; // ink only (for checking shapes)
  view?: View;          // default 'side'; 'front' is the back pose mirrored, with the front head and torso
}

function limbWidth(def: CharacterDef): number {
  return def.build === 'broad' || def.build === 'bulky' ? 3 : 2;
}
function torsoWidth(def: CharacterDef): number {
  return { slim: 5, regular: 6, broad: 7, bulky: 8 }[def.build];
}

function lift(p: XY, by: number): XY {
  return [p[0], p[1] - by];
}

// A pose for this character: `tall` raises everything above the feet and
// stretches the legs. Free props and the bike stay where they are.
export function applyTall(pose: Pose, tall: number): Pose {
  if (!tall) return pose;
  const arm = (l: Limb): Limb => [lift(l[0], tall), lift(l[1], tall)];
  const leg = (l: Limb): Limb => [lift(l[0], tall / 2), l[1]];
  return {
    ...pose,
    head: lift(pose.head, tall),
    chest: lift(pose.chest, tall),
    hip: lift(pose.hip, tall),
    armFront: arm(pose.armFront),
    armBack: arm(pose.armBack),
    legFront: leg(pose.legFront),
    legBack: leg(pose.legBack),
  };
}

// ---------------------------------------------------------------- rest placements

// How each prop is carried when it is not in use (docs/art.md, "Pose list"): which hand(s) hold
// it, where the hand sits relative to the chest, and the prop's direction. Never a lance.
interface Rest {
  hand: 'front' | 'back' | 'both';
  front?: XY;   // front hand, relative to the chest
  back?: XY;    // back hand
  dir: number;
  layer?: 'behind' | 'front';
}
const UNDER_ARM: Rest = { hand: 'front', front: [4, 8], dir: 8 };
export const REST: Partial<Record<PropKind, Rest>> = {
  hockeyStick: { hand: 'both', front: [4, 9], back: [1, 8], dir: 4 },
  broom: { hand: 'both', front: [4, 9], back: [1, 8], dir: 4 },
  skiPoles: { hand: 'both', front: [3, 9], back: [-1, 9], dir: 6 },
  rugbyBall: UNDER_ARM,
  football: UNDER_ARM,
  basketball: UNDER_ARM,
  baseball: { hand: 'front', front: [4, 8], dir: 0 },
  tennisBall: { hand: 'front', front: [4, 8], dir: 0 },
  bat: { hand: 'front', front: [4, 3], dir: 10 },
  racket: { hand: 'front', front: [4, 9], dir: 4 },
  bow: { hand: 'back', back: [-3, 8], dir: 0, layer: 'behind' },
};

// Poses with rest props: the carrying arm(s) go to the kind's hand position and the prop is
// placed by its rest placement. Kinds without a rest (a stone, an arrow) are not drawn.
// The same, seen from behind (and, mirrored, from the front): a stick or racket by the body, a broom
// beside it, the bow in the left hand out to the side, the bat on the shoulder. Kinds not listed here
// use REST (the ball under the arm looks the same from behind).
const REST_FLAT: Partial<Record<PropKind, Rest>> = {
  hockeyStick: { hand: 'front', front: [5, 9], dir: 5 }, // held low, the blade out to the left of the legs
  broom: { hand: 'front', front: [5, 5], dir: 4 },
  skiPoles: { hand: 'both', front: [5, 9], back: [-5, 9], dir: 3 },
  baseball: { hand: 'front', front: [5, 8], dir: 0 },
  tennisBall: { hand: 'front', front: [5, 8], dir: 0 },
  bat: { hand: 'front', front: [5, 2], dir: 13 },
  racket: { hand: 'front', front: [5, 8], dir: 4 },
  bow: { hand: 'back', back: [-6, 6], dir: 8 },
};

export function applyRest(pose: Pose, own: PropKind, override: PropKind | undefined, flat = false): Pose {
  if (!pose.props?.some((p) => p.rest)) return pose;
  let { armFront, armBack } = pose;
  const props: PropPlacement[] = [];
  for (const pl of pose.props) {
    if (!pl.rest) { props.push(pl); continue; }
    const kind = resolveProp(pl.kind, own, override);
    const r = (flat ? REST_FLAT[kind] : undefined) ?? REST[kind];
    if (!r) continue;
    const [cx, cy] = pose.chest;
    const dx = flatShoulderDx(FLAT_TORSO);
    const arm = (right: boolean, to: XY): Limb => (flat && r === REST_FLAT[kind]
      ? solve([cx + (right ? dx : -dx), cy + 1], to, 4, 4, right ? [1, 0.6] : [-1, 0.6])
      : solveArm(pose.chest, to, [-0.3, 1]));
    if (r.front && (r.hand === 'front' || r.hand === 'both')) armFront = arm(true, [cx + r.front[0], cy + r.front[1]]);
    if (r.back && (r.hand === 'back' || r.hand === 'both')) armBack = arm(false, [cx + r.back[0], cy + r.back[1]]);
    props.push({ kind, hand: r.hand, dir: r.dir, ...(r.layer ? { layer: r.layer } : {}) });
  }
  return { ...pose, armFront, armBack, props };
}

// The whole figure in a BUF x BUF raster (frame origin at PAD, PAD): facing right for the side
// view; for the back and front views drawn flat (no depth), with the front mirrored.
export function rasterise(def: CharacterDef, pose0: Pose, colour: string, opts: RasterOptions = {}): Raster {
  const view = opts.view ?? 'side';
  const flat = view !== 'side';
  const pose = applyTall(applyRest(pose0, def.prop, opts.prop, flat), def.tall ?? 0);
  const ramp = teamRamp(colour);
  const ctx: Ctx = { r: new Raster(BUF, BUF), col: makeColourer(ramp), ox: PAD, oy: PAD, silhouette: !!opts.silhouette };
  const w = limbWidth(def);
  const tw = torsoWidth(def) + (flat ? 2 : 0);
  const limbShade = w >= 3 ? 1 : 0;
  const torsoTex = (view === 'back' ? def.torsoBack : view === 'front' ? def.torsoFront : undefined) ?? def.torso;
  const headBm = (view === 'back' ? def.headBack : view === 'front' ? def.headFront : undefined) ?? def.head;
  const headEx = (view === 'back' ? def.headExtraBack : view === 'front' ? def.headExtraFront : undefined) ?? def.headExtra;
  const shown = (pl: PropPlacement): PropKind => resolveProp(pl.kind, def.prop, opts.prop);
  const props = pose.props ?? [];
  const handOf = (h: 'front' | 'back'): XY => (h === 'front' ? pose.armFront[1] : pose.armBack[1]);
  const anchorOf = (pl: PropPlacement): XY => pl.at ?? handOf(pl.hand === 'back' ? 'back' : 'front');
  const layerOf = (pl: PropPlacement): 'behind' | 'front' => pl.layer ?? (pl.hand === 'back' && !pl.at ? 'behind' : 'front');
  const nockOf = (): XY | undefined => {
    const a = props.find((p) => p.kind === 'arrow' && p.hand === 'back' && !p.at);
    return a ? handOf('back') : undefined;
  };
  const drawProps = (layer: 'behind' | 'front'): void => {
    for (const pl of props) {
      if (layerOf(pl) !== layer) continue;
      const kind = shown(pl);
      if (kind === 'gloves') {
        if (layer === 'front') drawGloves(ctx, pose, flat);
        continue;
      }
      if (kind === 'skiPoles' && pl.hand === 'both') {
        // seen from behind the two poles splay out, right hand at pl.dir, left hand mirrored
        for (const h of ['back', 'front'] as const) paintProp(ctx, kind, handOf(h), flat ? (h === 'front' ? pl.dir : (8 - pl.dir + 16) % 16) : pl.dir);
        continue;
      }
      paintProp(ctx, kind, anchorOf(pl), pl.dir, { arrowTo: kind === 'bow' ? nockOf() : undefined, top: flat && kind === 'curlingStone' });
    }
  };

  if (pose.bike) drawBike(ctx, pose.bike.crank);
  if (pose.skis) (flat ? drawSkisFlat : drawSkis)(ctx, pose);
  drawProps('behind');

  const handColour = (): ColourName => {
    const last = alongColour(def.lowerArm, 1);
    return last === 'teamLight' || last === 'teamMid' || last === 'teamDark' ? (def.fur ?? def.skin) : last;
  };
  const shoulderRoot = (right: boolean): XY => (flat ? [pose.chest[0] + (right ? 1 : -1) * flatShoulderDx(tw), pose.chest[1] + 1] : shoulder(pose.chest));
  const hipRoot = (right: boolean): XY => (flat ? [pose.hip[0] + (right ? 1 : -1) * flatHipDx(tw), pose.hip[1]] : hipJoint(pose.hip, right));
  const drawArm = (limb: Limb, right: boolean, shaded: boolean): void => {
    drawStrip(ctx, shoulderRoot(right), limb[0], w, def.upperArm, { shaded, shadeCols: shaded ? 0 : limbShade, front: !shaded });
    drawStrip(ctx, limb[0], limb[1], w, def.lowerArm, { shaded, shadeCols: shaded ? 0 : limbShade, front: !shaded });
    // the hand: a 2 x 2 blob centred on the arm's end
    const [hx, hy] = limb[1];
    const hc = ctx.col(handColour(), shaded);
    for (const [dx, dy] of [[-1, -1], [0, -1], [-1, 0], [0, 0]] as const) put(ctx, hx + dx, hy + dy, hc);
  };
  const drawLeg = (limb: Limb, right: boolean, shaded: boolean): void => {
    const root = hipRoot(right);
    drawStrip(ctx, root, limb[0], w, def.upperLeg, { shaded, shadeCols: shaded ? 0 : limbShade, front: !shaded });
    drawStrip(ctx, limb[0], limb[1], w, def.lowerLeg, { shaded, shadeCols: shaded ? 0 : limbShade, front: !shaded });
  };
  const drawFoot = (limb: Limb, shaded: boolean): void => {
    if (flat) {
      // heels: the foot sprite's first columns, as wide as the leg
      const heel: Bitmap = { rows: def.foot.rows.map((r) => r.slice(0, w)), keys: def.foot.keys };
      drawBitmap(ctx, heel, limb[1][0] - 1, limb[1][1], { shaded });
      return;
    }
    const turn = footTurn(limb);
    drawBitmap(ctx, def.foot, limb[1][0] - 1, limb[1][1] - (turn === 3 ? 2 : 0), { shaded, turn });
  };
  const drawHeadAndGear = (): void => {
    const hx = pose.head[0] - 5;
    const hy = pose.head[1] - 5;
    const shut = !flat && pose.shut ? def.shut : undefined;
    const flip = !flat && pose.headFlip;
    const o = { turn: pose.headTurn ?? 0, flip };
    drawBitmap(ctx, shut?.head ?? headBm, hx, hy, o);
    if (!headEx) return;
    const extra = shut?.extra ?? headEx.bitmap;
    const dx = headEx.dx + (flat ? 0 : pose.ears ?? 0);
    const width = Math.max(...extra.rows.map((r) => r.length));
    drawBitmap(ctx, extra, hx + (flip ? 10 - width - dx : dx), hy + headEx.dy, o);
  };
  const torsoOpts = { shaded: false, butt: true, shadeCols: 0, torso: true };

  if (view === 'back' && pose.skiSet) {
    drawSkiSet(ctx, def, pose.skiSet, pose.skiStep ?? 0);
    drawHeadAndGear();
    ctx.r.outline(PAL.ink);
    return ctx.r;
  }

  if (flat) {
    // flat: legs and feet, torso, the gear on the back, head, then both arms
    drawLeg(pose.legBack, false, false);
    drawFoot(pose.legBack, false);
    drawLeg(pose.legFront, true, false);
    drawFoot(pose.legFront, false);
    drawStrip(ctx, pose.chest, pose.hip, tw, torsoTex, torsoOpts);
    if (def.back && view === 'back') {
      const bw = Math.max(...def.back.bitmap.rows.map((r) => r.length));
      drawBitmap(ctx, def.back.bitmap, pose.chest[0] - (bw >> 1), pose.chest[1] + def.back.dy);
    }
    if (def.tail?.back && view === 'back') {
      const tw2 = Math.max(...def.tail.back.rows.map((r) => r.length));
      drawBitmap(ctx, def.tail.back, pose.hip[0] - (tw2 >> 1), pose.hip[1] + (def.tail.backDy ?? 0));
    }
    drawHeadAndGear();
    drawArm(pose.armBack, false, false);
    drawArm(pose.armFront, true, false);
  } else {
    if (def.tail) drawBitmap(ctx, def.tail.bitmap, pose.hip[0] + def.tail.dx, pose.hip[1] + def.tail.dy, { sway: pose.tail });
    drawArm(pose.armBack, false, true);
    drawLeg(pose.legBack, false, true);
    drawFoot(pose.legBack, true);
    drawStrip(ctx, pose.chest, pose.hip, tw, torsoTex, torsoOpts);
    if (def.back) drawBitmap(ctx, def.back.bitmap, pose.chest[0] + def.back.dx, pose.chest[1] + def.back.dy);
    drawLeg(pose.legFront, true, false);
    drawFoot(pose.legFront, false);
    drawHeadAndGear();
    drawArm(pose.armFront, true, false);
  }
  drawProps('front');
  if (!flat) {
    for (const b of pose.bits ?? []) {
      const [x, y] = b.from === 'head' ? pose.head : handOf(b.from === 'handFront' ? 'front' : 'back');
      drawBitmap(ctx, b.bitmap, x + b.dx, y + b.dy);
    }
  }

  ctx.r.outline(PAL.ink);
  return view === 'front' ? ctx.r.mirror() : ctx.r;
}

// Keeper gloves: 3 x 3 hands in `snow` with a team-colour cuff on the wrist side. Centred on the
// hand's end joint, so they land within 2 px of handAt().
function drawGloves(ctx: Ctx, pose: Pose, flat: boolean): void {
  for (const limb of [pose.armBack, pose.armFront]) {
    const [hx, hy] = limb[1];
    const vx = hx - limb[0][0];
    const vy = hy - limb[0][1];
    const horizontal = Math.abs(vx) > Math.abs(vy);
    // the cuff: a 3 px bar on the forearm side of the glove
    const cx = hx - (horizontal ? Math.sign(vx) * 2 : 0);
    const cy = hy - (horizontal ? 0 : Math.sign(vy) * 2);
    for (let i = -1; i <= 1; i++) put(ctx, horizontal ? cx : cx + i, horizontal ? cy + i : cy, ctx.col('teamMid'));
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) put(ctx, hx + i, hy + j, ctx.col(i === 1 && j === 1 ? 'snowShade' : 'snow'));
  }
  void flat;
}

// ---------------------------------------------------------------- far: a 16 x 16 frame

export const FAR_PAD = 8;
export const FAR_BUF = 16 + FAR_PAD * 2;

// A 10 x 10 bitmap as a 6 x 6 icon: each cell takes the commonest colour of the source pixels
// it covers (ink only if nothing else is there), so the headgear colour survives.
export function downsampleHead(bm: Bitmap, extra?: { bitmap: Bitmap; dx: number; dy: number }): (string | null)[][] {
  const src: (string | null)[][] = Array.from({ length: 10 }, () => new Array<string | null>(10).fill(null));
  const lay = (b: Bitmap, dx: number, dy: number): void => {
    bitmapGrid(b).forEach((row, j) => row.forEach((k, i) => {
      const name = b.keys[k as string];
      if (k && k !== '.' && name && src[j + dy] && i + dx >= 0 && i + dx < 10) src[j + dy]![i + dx] = name;
    }));
  };
  lay(bm, 0, 0);
  if (extra) lay(extra.bitmap, extra.dx, extra.dy);
  const out: (string | null)[][] = [];
  for (let j = 0; j < 6; j++) {
    const row: (string | null)[] = [];
    for (let i = 0; i < 6; i++) {
      const counts = new Map<string, number>();
      for (let y = Math.floor((j * 10) / 6); y < Math.max(Math.floor((j * 10) / 6) + 1, Math.ceil(((j + 1) * 10) / 6)); y++) {
        for (let x = Math.floor((i * 10) / 6); x < Math.max(Math.floor((i * 10) / 6) + 1, Math.ceil(((i + 1) * 10) / 6)); x++) {
          const n = src[y]?.[x];
          if (n) counts.set(n, (counts.get(n) ?? 0) + 1);
        }
      }
      let best: string | null = null;
      let bn = 0;
      for (const [n, c] of counts) {
        const ink = n === 'ink' ? 0.5 : 1;
        if (c * ink > bn) { bn = c * ink; best = n; }
      }
      row.push(best);
    }
    out.push(row);
  }
  return out;
}

// The same poses at half joint positions: 1 px limbs, a 6 x 6 head icon, no props. Identity is
// the team colour and the headgear.
export function rasteriseFar(def: CharacterDef, pose0: Pose, colour: string, opts: RasterOptions = {}): Raster {
  const view = opts.view ?? 'side';
  const flat = view !== 'side';
  const pose = applyTall(applyRest(pose0, def.prop, opts.prop), def.tall ?? 0);
  const ctx: Ctx = { r: new Raster(FAR_BUF, FAR_BUF), col: makeColourer(teamRamp(colour)), ox: FAR_PAD, oy: FAR_PAD, silhouette: !!opts.silhouette };
  const half = (p: XY): XY => [Math.round(p[0] / 2), Math.round(p[1] / 2)];
  const hl = (l: Limb): Limb => [half(l[0]), half(l[1])];
  const chest = half(pose.chest);
  const hip = half(pose.hip);
  const torsoTex = (view === 'back' ? def.torsoBack : view === 'front' ? def.torsoFront : undefined) ?? def.torso;
  const headBm = (view === 'back' ? def.headBack : view === 'front' ? def.headFront : undefined) ?? def.head;
  const headEx = (view === 'back' ? def.headExtraBack : view === 'front' ? def.headExtraFront : undefined) ?? def.headExtra;
  const tw = flat ? 4 : 3;
  const limbs = { aF: hl(pose.armFront), aB: hl(pose.armBack), lF: hl(pose.legFront), lB: hl(pose.legBack) };
  const sx = flat ? 1 : 0;
  const skin = alongColour(def.lowerArm, 1);
  const handName: ColourName = skin === 'teamLight' || skin === 'teamMid' || skin === 'teamDark' ? (def.fur ?? def.skin) : skin;
  const arm = (l: Limb, right: boolean, shaded: boolean): void => {
    const root: XY = [chest[0] + (flat ? (right ? sx : -sx) : 0), chest[1]];
    drawStrip(ctx, root, l[0], 1, def.upperArm, { shaded, shadeCols: 0 });
    drawStrip(ctx, l[0], l[1], 1, def.lowerArm, { shaded, shadeCols: 0 });
    put(ctx, l[1][0], l[1][1], ctx.col(handName, shaded));
  };
  const legs = (l: Limb, right: boolean, shaded: boolean): void => {
    const root: XY = [hip[0] + (flat ? (right ? sx : -sx) : 0), hip[1]];
    drawStrip(ctx, root, l[0], 1, def.upperLeg, { shaded, shadeCols: 0 });
    drawStrip(ctx, l[0], l[1], 1, def.lowerLeg, { shaded, shadeCols: 0 });
    const foot = def.foot.keys[def.foot.rows[0]?.[0] ?? ''] ?? def.foot.keys[def.foot.rows[1]?.[0] ?? ''];
    const fc = foot ? ctx.col(foot, shaded) : ctx.col('charcoal', shaded);
    const fx = flat ? l[1][0] - 1 : l[1][0];
    put(ctx, fx, l[1][1], fc);
    put(ctx, fx + 1, l[1][1], fc);
  };
  if (pose.skis) for (const l of [limbs.lB, limbs.lF]) for (let i = -2; i <= 3; i++) put(ctx, l[1][0] + i, l[1][1] + 1, ctx.col('orange'));
  if (!flat) arm(limbs.aB, false, true);
  legs(limbs.lB, false, !flat);
  legs(limbs.lF, true, false);
  drawStrip(ctx, chest, hip, tw, torsoTex, { shaded: false, butt: true, shadeCols: 0 });
  // the head icon, centred on the halved head joint
  const hc = half(pose.head);
  downsampleHead(headBm, headEx).forEach((row, j) => row.forEach((name, i) => {
    if (name) put(ctx, hc[0] - 3 + i, hc[1] - 3 + j, ctx.col(name as ColourName));
  }));
  if (flat) arm(limbs.aB, false, false);
  arm(limbs.aF, true, false);
  ctx.r.outline(PAL.ink);
  return view === 'front' ? ctx.r.mirror() : ctx.r;
}

export function rasteriseHead(def: CharacterDef, colour: string): Raster {
  const ctx: Ctx = { r: new Raster(16, 16), col: makeColourer(teamRamp(colour)), ox: 3, oy: 3, silhouette: false };
  drawBitmap(ctx, def.head, 0, 0);
  if (def.headExtra) drawBitmap(ctx, def.headExtra.bitmap, def.headExtra.dx, def.headExtra.dy);
  ctx.r.outline(PAL.ink);
  return ctx.r;
}

// ---------------------------------------------------------------- cache

const poseIds = new WeakMap<Pose, number>();
let nextPoseId = 1;
function poseId(p: Pose): number {
  let id = poseIds.get(p);
  if (!id) {
    id = nextPoseId++;
    poseIds.set(p, id);
  }
  return id;
}

export function cacheKey(
  character: CharacterId | 'npc', pose: Pose, colour: string, facing: 'right' | 'left', prop?: PropKind, silhouette = false,
  view: View = 'side', size: 'far' | 'normal' = 'normal', ghost?: true | 'crowd',
): string {
  return `${character}|${poseId(pose)}|${colour.toLowerCase()}|${facing}|${prop ?? ''}|${silhouette ? 's' : ''}|${view}|${size}${ghost ? `|g${ghost === true ? 1 : 2}` : ''}`;
}

type SpriteCanvas = HTMLCanvasElement | OffscreenCanvas;
const cache = new Map<string, SpriteCanvas>();
const MAX_CACHE = 4000;

function makeCanvas(w: number, h: number): SpriteCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  return new OffscreenCanvas(w, h);
}

function toCanvas(r: Raster): SpriteCanvas {
  const cv = makeCanvas(r.w, r.h);
  const g = cv.getContext('2d') as CanvasRenderingContext2D;
  for (let y = 0; y < r.h; y++) {
    for (let x = 0; x < r.w; x++) {
      const col = r.px[y * r.w + x];
      if (!col) continue;
      g.fillStyle = col;
      g.fillRect(x, y, 1, 1);
    }
  }
  return cv;
}

// The same character with a plain bare head (short brown hair, no headgear): for the opponents in Breakaway.
const BARE_ROWS = {
  side: ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhsssss.', '.hdssssss.', '.dsssskss.', '.dssssssss', '..ssssmss.', '..dsssss..', '...dddd...'],
  back: ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '..hhhhhh..', '..ssssss..', '..ssssss..', '..dddddd..', '...dddd...'],
  front: ['..hhhhhh..', '.hhhhhhhh.', '.hhhhhhhh.', '.hhsssshh.', '.ssssssss.', '.ssksskss.', '.ssssssss.', '..ssssss..', '..dssssd..', '...dddd...'],
};
export function bareHead(def: CharacterDef): CharacterDef {
  const keys = { h: 'hairBrown', s: def.skin, d: `${def.skin}d`, m: `${def.skin}d`, k: 'ink' };
  return {
    ...def, head: { rows: BARE_ROWS.side, keys }, headBack: { rows: BARE_ROWS.back, keys }, headFront: { rows: BARE_ROWS.front, keys },
    headExtra: undefined, headExtraBack: undefined, headExtraFront: undefined,
  } as CharacterDef;
}

export function spriteFor(
  character: CharacterId | 'npc', pose: Pose, colour: string, facing: 'right' | 'left', prop?: PropKind, silhouette = false,
  view: View = 'side', size: 'far' | 'normal' = 'normal', ghost?: true | 'crowd', bare = false,
): SpriteCanvas {
  const key = cacheKey(character, pose, colour, facing, prop, silhouette, view, size, ghost) + (bare ? '|bare' : '');
  let cv = cache.get(key);
  if (!cv) {
    if (cache.size >= MAX_CACHE) cache.clear();
    const def0 = getCharacterDef(character);
    const def = bare ? bareHead(def0) : def0;
    let r = (size === 'far' ? rasteriseFar : rasterise)(def, pose, colour, { prop, silhouette, view });
    if (facing === 'left') r = r.mirror();
    if (ghost) r = r.dithered(ghost);
    cv = toCanvas(r);
    cache.set(key, cv);
  }
  return cv;
}

// ---------------------------------------------------------------- drawing

export interface DrawCharacterOptions {
  character: CharacterId | 'npc';
  colour: string;
  anim: AnimName | Anim;
  t: number;               // ms since this animation started, in game time
  view?: View;             // default 'side'
  facing?: 'right' | 'left';
  prop?: PropKind;
  alpha?: number;          // old logical-unit games only; pixel games use `ghost`
  ghost?: true | 'crowd';  // another player: a checkerboard dither (crowd: one pixel in four), true colours
  size?: 'far' | 'normal'; // far: a 16 x 16 frame
  scale?: number;          // whole numbers only
  silhouette?: boolean;    // ink only, for checking shapes
  bare?: boolean;          // a plain bare head (short hair) in place of the character's own headgear; default off
}

type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function blit(c: Ctx2D, sprite: SpriteCanvas, dx: number, dy: number, w: number, h: number, alpha?: number): void {
  const prevSmooth = c.imageSmoothingEnabled;
  const prevAlpha = c.globalAlpha;
  c.imageSmoothingEnabled = false;
  if (alpha !== undefined) c.globalAlpha = alpha;
  c.drawImage(sprite as CanvasImageSource, dx, dy, w, h);
  c.imageSmoothingEnabled = prevSmooth;
  c.globalAlpha = prevAlpha;
}

// x, y: the figure's feet, bottom centre (the line just under the soles).
export function drawCharacter(c: Ctx2D, x: number, y: number, o: DrawCharacterOptions): void {
  const view = o.view ?? 'side';
  const anim = resolveAnim(o.anim, o.character, view);
  const pose = anim.frames[frameAt(anim, o.t)] ?? anim.frames[0]!;
  const facing = o.facing ?? 'right';
  const scale = Math.max(1, Math.round(o.scale ?? 1));
  const size = o.size ?? 'normal';
  const sprite = spriteFor(o.character, pose, o.colour, facing, o.prop, o.silhouette, view, size, o.ghost, o.bare);
  if (size === 'far') {
    blit(c, sprite, Math.round(x) - (FAR_BUF / 2) * scale, Math.round(y) - (FAR_PAD + 16) * scale, FAR_BUF * scale, FAR_BUF * scale, o.alpha);
    return;
  }
  blit(c, sprite, Math.round(x) - (BUF / 2) * scale, Math.round(y) - (PAD + GROUND_ANKLE + 2) * scale, BUF * scale, BUF * scale, o.alpha);
}

// A character's 10 x 10 head (with its headgear and outline) for lists and name plates.
// x, y: the top-left of the 10 x 10; the outline extends 1 px beyond it.
// ghost: a checker-dithered fill with a solid ink outline (like a ghost figure); `alpha` is for old callers.
export function drawHead(c: Ctx2D, x: number, y: number, o: { character: CharacterId | 'npc'; colour: string; scale?: number; alpha?: number; ghost?: true | 'crowd' }): void {
  const key = `head|${o.character}|${o.colour.toLowerCase()}${o.ghost ? `|g${o.ghost === true ? 1 : 2}` : ''}`;
  let cv = cache.get(key);
  if (!cv) {
    const r = rasteriseHead(getCharacterDef(o.character), o.colour);
    cv = toCanvas(o.ghost ? r.dithered(o.ghost) : r);
    cache.set(key, cv);
  }
  const scale = Math.max(1, Math.round(o.scale ?? 1));
  blit(c, cv, Math.round(x) - 3 * scale, Math.round(y) - 3 * scale, 16 * scale, 16 * scale, o.alpha);
}

// ---------------------------------------------------------------- hand positions

// The hands in the 32 x 32 frame for a frame of an animation, so a game can put the gloves on a
// target (tap a spot, the keeper dives there). `front`/`back` are the pose's arms; in the front
// view the pose is mirrored, so x is 32 - x.
export function handAt(anim: AnimName | Anim, frame: number, view: View = 'side', character?: CharacterId | 'npc'): { front: XY; back: XY } {
  const a = resolveAnim(anim, character, view);
  let p = a.frames[Math.min(Math.max(0, frame), a.frames.length - 1)]!;
  if (view === 'front') p = mirrorPose(p);
  return { front: p.armFront[1], back: p.armBack[1] };
}

// ---------------------------------------------------------------- shared props on their own

export interface DrawPropOptions {
  kind: PropKind;
  dir?: number;              // 16 steps, 0 = right (a held prop's axis); default 0
  colour?: string;           // the team colour (a stone's handle, a glove's cuff)
  size?: number;             // balls: the diameter in px (football 3, 5, 7 or 9)
  view?: 'side' | 'top';     // the curling stone: from the side or from above
  shadow?: number;           // y of a ground shadow row under a ball (1 px tall, as wide as the ball)
  scale?: number;
  alpha?: number;
  ghost?: true | 'crowd';
}

const PROP_BUF = 64;

export function rasterProp(o: DrawPropOptions): Raster {
  const ctx: Ctx = { r: new Raster(PROP_BUF, PROP_BUF), col: makeColourer(teamRamp(o.colour ?? '#ff5a5f')), ox: PROP_BUF / 2, oy: PROP_BUF / 2, silhouette: false };
  const k = o.kind;
  if (k === 'football' || k === 'basketball' || k === 'rugbyBall' || k === 'baseball' || k === 'tennisBall') {
    ballSized(ctx, k, 0, 0, o.size, o.dir ?? 0);
  } else if (k === 'gloves') {
    // a pair, hands up: each a 3 x 3 snow glove with a team-colour cuff below it
    for (const gx of [-3, 2]) {
      for (let i = 0; i < 3; i++) put(ctx, gx + i, 2, ctx.col('teamMid'));
      for (let j = -1; j <= 1; j++) for (let i = 0; i < 3; i++) put(ctx, gx + i, j, ctx.col(i === 2 && j === 1 ? 'snowShade' : 'snow'));
    }
  } else if (k === 'trackBike' || k === 'derny') {
    // drawn in frame coordinates: frame bottom (y = 30) on the anchor, centre line x = 16 on the anchor
    ctx.ox = PROP_BUF / 2 - 16;
    ctx.oy = PROP_BUF / 2 - 30;
    paintProp(ctx, k, [16, 30], o.dir ?? 0, {});
  } else {
    paintProp(ctx, k, [0, 0], o.dir ?? 0, { top: o.view === 'top', size: o.view === 'top' ? o.size : undefined });
  }
  ctx.r.outline(PAL.ink);
  return ctx.r;
}

const propCache = new Map<string, SpriteCanvas>();

// x, y: the prop's anchor (a ball's centre; a bike's ground contact, bottom centre).
export function drawProp(c: Ctx2D, x: number, y: number, o: DrawPropOptions): void {
  const key = `${o.kind}|${o.dir ?? 0}|${o.colour ?? ''}|${o.size ?? 0}|${o.view ?? ''}|${o.ghost ?? ''}`;
  let cv = propCache.get(key);
  if (!cv) {
    cv = toCanvas(o.ghost ? rasterProp(o).dithered(o.ghost) : rasterProp(o));
    propCache.set(key, cv);
  }
  const scale = Math.max(1, Math.round(o.scale ?? 1));
  if (o.shadow !== undefined && o.size) {
    const wdt = o.size * scale;
    const prev = c.globalAlpha;
    c.globalAlpha = ALPHA.shadow;
    c.fillStyle = PAL.ink;
    c.fillRect(Math.round(x) - (wdt >> 1), Math.round(o.shadow), wdt, scale);
    c.globalAlpha = prev;
  }
  blit(c, cv, Math.round(x) - (PROP_BUF / 2) * scale, Math.round(y) - (PROP_BUF / 2) * scale, PROP_BUF * scale, PROP_BUF * scale, o.alpha);
}
