// The foods of Fair Shares, each a picture in its own units: paint(u, v) is the colour there, or null for no
// food. logic.ts turns, places and counts them. No DOM.

import { PAL } from '../pixel/palette';
import type { Rng } from '../../shared/rng';

export type Paint = (u: number, v: number) => string | null;
export interface Recipe {
  name: string;
  turn: number;                       // the most it is turned either way: a gerbil upside down is no gerbil
  make(rng: Rng): Paint;
}

const inEllipse = (u: number, v: number, x: number, y: number, rx: number, ry: number = rx, a = 0): boolean => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  const p = (u - x) * c + (v - y) * s;
  const q = (v - y) * c - (u - x) * s;
  return (p / rx) ** 2 + (q / ry) ** 2 <= 1;
};
// A fat line from a (radius ra) to b (radius rb): how far along (0..1) the point is, or -1 if outside.
const inLimb = (u: number, v: number, ax: number, ay: number, bx: number, by: number, ra: number, rb: number = ra): number => {
  const dx = bx - ax;
  const dy = by - ay;
  const k = Math.min(1, Math.max(0, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(u - ax - dx * k, v - ay - dy * k) <= ra + (rb - ra) * k ? k : -1;
};
const inPoly = (u: number, v: number, pts: readonly number[]): boolean => {
  let inside = false;
  for (let i = 0, j = pts.length - 2; i < pts.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [pts[i]!, pts[i + 1]!, pts[j]!, pts[j + 1]!];
    if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
// A speckle: the same number, 0..1, for everything in one little square.
const speck = (u: number, v: number, size = 0.07): number => {
  const n = Math.sin(Math.floor(u / size) * 127.1 + Math.floor(v / size) * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export const PIZZA: Recipe = {
  name: 'Pizza',
  turn: Math.PI,
  make(rng) {
    // Toppings crowd to one side: they look like a guide and are not one.
    const side = rng.next() * Math.PI * 2;
    const put = (n: number): [number, number][] =>
      Array.from({ length: n }, (_, i) => {
        const a = side + (rng.next() - 0.5) * (i % 3 ? 3.6 : 6.3);
        const r = 0.18 + rng.next() * 0.52;
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
    const pepperoni = put(9);
    const peppers = put(5);
    const olives = put(5);
    return (u, v) => {
      const r = Math.hypot(u, v);
      if (r > 1) return null;
      if (r > 0.84) return speck(u, v, 0.11) < 0.22 ? PAL.woodD : r < 0.92 && u + v < 0 ? PAL.hairBlond : PAL.wood;
      if (r > 0.77) return PAL.track;
      for (const [x, y] of olives) {
        const d = Math.hypot(u - x, v - y);
        if (d < 0.075) return d < 0.03 ? PAL.yellow : PAL.ink;
      }
      for (const [x, y] of peppers) {
        const d = Math.hypot(u - x, v - y);
        if (d < 0.14 && d > 0.065 && v < y + 0.05) return PAL.grass;
      }
      for (const [x, y] of pepperoni) {
        const d = Math.hypot(u - x, v - y);
        if (d < 0.135) return d > 0.1 ? PAL.trackD : speck(u, v, 0.05) < 0.2 ? PAL.track : PAL.bad;
      }
      const s = speck(u, v, 0.14);
      return s < 0.14 ? PAL.gold : s > 0.93 ? PAL.orange : PAL.yellow;
    };
  },
};

const croissant: Recipe = {
  name: 'Croissant',
  turn: Math.PI,
  make: () => (u, v) => {
    const a = Math.atan2(u, 0.75 - v);
    const [lo, peak, hi] = [-1.1, -0.2, 1.25];
    if (a < lo || a > hi) return null;
    const s = a < peak ? (a - lo) / (peak - lo) : (hi - a) / (hi - peak);
    const w = 0.07 + 0.4 * s ** 0.75;
    // Each roll of pastry bulges between its creases.
    const k = (a + 2) / 0.34;
    const f = k - Math.floor(k);
    const d = Math.hypot(u, v - 0.75) - 1;
    if (Math.abs(d) > w * (0.9 + 0.12 * Math.sin(f * Math.PI))) return null;
    if (f < 0.13) return PAL.leather;
    if (d > w * 0.25 && f > 0.3 && f < 0.75) return d > w * 0.45 && d < w * 0.7 ? PAL.yellow : PAL.hairBlond;
    return d < -w * 0.5 ? PAL.woodD : f > 0.8 ? PAL.woodD : PAL.wood;
  },
};

const fish: Recipe = {
  name: 'Fish',
  turn: 0.6,
  make: () => (u, v) => {
    const body = inEllipse(u, v, -0.15, 0, 0.78, 0.48) || inPoly(u, v, [-1.02, 0.08, -0.7, -0.28, -0.6, 0.3]);
    if (body) {
      if (inEllipse(u, v, -0.6, -0.12, 0.15)) return !inEllipse(u, v, -0.62, -0.11, 0.085) ? PAL.white : inEllipse(u, v, -0.65, -0.14, 0.03) ? PAL.white : PAL.ink;
      if (u < -0.76 && Math.abs(v - 0.11 - (u + 0.9) * 0.4) < 0.035) return PAL.ink;
      const gill = Math.hypot(u + 0.66, v + 0.02);
      if (u > -0.5 && gill > 0.31 && gill < 0.37) return PAL.trackD;
      if (inEllipse(u, v, -0.12, 0.1, 0.17, 0.09, 0.4)) return PAL.bad;
      if (u > -0.25 && u < 0.5) {
        const row = Math.floor((v + 1) / 0.19);
        const x = (((u + (row % 2) * 0.1) % 0.2) + 0.2) % 0.2;
        const y = v + 1 - row * 0.19;
        const d = Math.hypot(x - 0.04, y - 0.095);
        if (x > 0.05 && d > 0.07 && d < 0.11) return v > 0.14 ? PAL.gold : PAL.trackD;
      }
      return v > 0.17 ? PAL.yellow : v < -0.3 ? PAL.orange : PAL.ballOrange;
    }
    const tail = inPoly(u, v, [0.5, -0.08, 1.12, -0.52, 0.92, 0, 1.12, 0.5, 0.5, 0.1]);
    const fins = inPoly(u, v, [-0.45, -0.38, -0.02, -0.74, 0.34, -0.32]) || inPoly(u, v, [-0.12, 0.4, 0.2, 0.7, 0.3, 0.34]);
    if (!tail && !fins) return null;
    return Math.abs(Math.sin(Math.atan2(v, u - 0.2) * 11)) < 0.4 ? PAL.trackD : PAL.bad;
  },
};

// The owner was promised a gerbil cake.
const gerbil: Recipe = {
  name: 'Gerbil cake',
  turn: 0.4,
  make: () => (u, v) => {
    // Face.
    if (inEllipse(u, v, 0.57, -0.24, 0.135, 0.15)) return inEllipse(u, v, 0.53, -0.29, 0.045) ? PAL.white : PAL.ink;
    if (inEllipse(u, v, 0.89, -0.09, 0.08, 0.07)) return PAL.pink;
    const head = inEllipse(u, v, 0.45, -0.17, 0.42, 0.38) || inEllipse(u, v, 0.73, -0.07, 0.2, 0.17);
    if (head) {
      if (inEllipse(u, v, 0.45, -0.01, 0.1, 0.06)) return PAL.pink;
      if (u > 0.62 && u < 0.88 && (Math.abs(v - 0.02 - (u - 0.62) * 0.25) < 0.018 || Math.abs(v + 0.05 + (u - 0.62) * 0.1) < 0.018)) return PAL.woodD;
      return inEllipse(u, v, 0.74, 0.04, 0.26, 0.16) ? PAL.skin1 : PAL.skin2;
    }
    if (inEllipse(u, v, 0.24, -0.57, 0.19, 0.22, -0.3)) return inEllipse(u, v, 0.25, -0.55, 0.1, 0.13, -0.3) ? PAL.pink : PAL.skin2;
    if (inEllipse(u, v, 0.6, -0.61, 0.16, 0.19, 0.3)) return inEllipse(u, v, 0.6, -0.59, 0.08, 0.11, 0.3) ? PAL.piggyD : PAL.skin2d;
    if (inEllipse(u, v, 0.45, 0.28, 0.14, 0.09, 0.5)) return PAL.pink;
    if (inEllipse(u, v, 0.26, 0.67, 0.19, 0.09) || inEllipse(u, v, -0.34, 0.67, 0.21, 0.09)) return PAL.pink;
    if (inEllipse(u, v, -0.08, 0.24, 0.62, 0.48)) {
      // Piped icing round the bottom, and sprinkles: it is a cake.
      if (v > 0.47 + 0.07 * Math.abs(Math.sin(u * 11))) return speck(u, v, 0.11) < 0.2 ? PAL.pink : PAL.snow;
      if (inEllipse(u, v, 0.2, 0.28, 0.24, 0.3)) return PAL.skin1;
      const s = speck(u, v, 0.075);
      return s < 0.04 ? PAL.blue : s < 0.08 ? PAL.yellow : s < 0.11 ? PAL.good : s < 0.14 ? PAL.pink : PAL.skin2;
    }
    // One candle.
    if (inEllipse(u, v, -0.19, -0.56, 0.085, 0.14)) return inEllipse(u, v, -0.19, -0.52, 0.035, 0.07) ? PAL.yellow : PAL.orange;
    if (inLimb(u, v, -0.19, -0.1, -0.19, -0.4, 0.085) >= 0) return Math.sin((u + v) * 34) > 0 ? PAL.snow : PAL.blue;
    if (inEllipse(u, v, -0.83, -0.35, 0.16, 0.19, -0.5)) return speck(u, v, 0.06) < 0.4 ? PAL.leather : PAL.woodD;
    const tail = [-0.55, 0.48, -0.86, 0.42, -1.02, 0.17, -0.97, -0.08, -0.85, -0.3];
    for (let i = 0; i + 3 < tail.length; i += 2) if (inLimb(u, v, tail[i]!, tail[i + 1]!, tail[i + 2]!, tail[i + 3]!, 0.08) >= 0) return PAL.skin2;
    return null;
  },
};

const pear: Recipe = {
  name: 'Pear',
  turn: 0.8,
  make: () => (u, v) => {
    if (inLimb(u, v, 0.1, 0.35, 0.02, -0.4, 0.6, 0.27) >= 0 || inEllipse(u, v, 0.12, 0.33, 0.62, 0.58)) {
      if (inEllipse(u, v, -0.19, 0.19, 0.08, 0.16, 0.5)) return PAL.white;
      if (inEllipse(u, v, -0.13, 0.23, 0.21, 0.33, 0.5)) return PAL.yellow;
      if (!inEllipse(u, v, -0.06, 0.15, 0.6, 0.78)) return PAL.grass;
      return speck(u, v, 0.07) < 0.09 ? PAL.gold : PAL.good;
    }
    if (inEllipse(u, v, 0.33, -0.79, 0.3, 0.14, -0.35)) return Math.abs(v + 0.79 + (u - 0.33) * 0.36) < 0.03 ? PAL.good : PAL.grassD;
    if (inLimb(u, v, 0.01, -0.55, -0.09, -0.96, 0.075) >= 0) return PAL.woodD;
    return null;
  },
};

const melon: Recipe = {
  name: 'Watermelon',
  turn: Math.PI,
  make(rng) {
    const seeds: [number, number, number][] = Array.from({ length: 9 }, (_, i) => {
      const a = -0.36 + (i % 5) * 0.2 + (rng.next() - 0.5) * 0.08;
      const r = (i < 5 ? 1.22 : 0.82) + (rng.next() - 0.5) * 0.14;
      return [0.15 + Math.sin(a) * r, -0.9 + Math.cos(a) * r, -a];
    });
    return (u, v) => {
      const r = Math.hypot(u - 0.15, v + 0.9);
      const a = Math.atan2(u - 0.15, v + 0.9);
      if (r > 1.75 || a < -0.52 || a > 0.66) return null;
      // Somebody has had a bite.
      for (const [x, y, s] of [[0.73, -0.14, 0.16], [0.86, 0.06, 0.15], [0.62, -0.31, 0.11]] as const) if (Math.hypot(u - x, v - y) < s) return null;
      if (r > 1.62) return Math.sin(a * 24) > 0.2 ? PAL.grass : PAL.grassD;
      if (r > 1.53) return PAL.good;
      if (r > 1.45) return PAL.snow;
      for (const [x, y, t] of seeds) if (inEllipse(u, v, x, y, 0.05, 0.085, t)) return PAL.ink;
      if (a > -0.4 && a < -0.3 && r > 0.45 && r < 1.3) return PAL.pink;
      return speck(u, v, 0.1) < 0.08 ? PAL.track : PAL.bad;
    };
  },
};

const ginger: Recipe = {
  name: 'Gingerbread man',
  turn: 0.8,
  make: () => (u, v) => {
    // One arm up, waving.
    const limbs = [
      inLimb(u, v, -0.1, -0.2, -0.76, -0.62, 0.19, 0.17),
      inLimb(u, v, 0.1, -0.14, 0.82, 0.02, 0.19, 0.17),
      inLimb(u, v, -0.1, 0.18, -0.44, 0.84, 0.23, 0.2),
      inLimb(u, v, 0.1, 0.18, 0.54, 0.74, 0.23, 0.2),
    ];
    const head = inEllipse(u, v, 0, -0.62, 0.38);
    const body = inLimb(u, v, 0, -0.26, 0, 0.18, 0.31) >= 0;
    if (!head && !body && limbs.every((t) => t < 0)) return null;
    if (head) {
      if (inEllipse(u, v, -0.13, -0.69, 0.065, 0.08) || inEllipse(u, v, 0.13, -0.69, 0.065, 0.08)) return PAL.ink;
      const d = Math.hypot(u, v + 0.62);
      if (v > -0.54 && d > 0.13 && d < 0.2) return PAL.snow;
      if (inEllipse(u, v, -0.24, -0.54, 0.065, 0.05) || inEllipse(u, v, 0.24, -0.54, 0.065, 0.05)) return PAL.pink;
    }
    if (body && !head) {
      if (inEllipse(u, v, 0, -0.17, 0.08)) return PAL.bad;
      if (inEllipse(u, v, 0, 0.04, 0.08)) return PAL.good;
      if (inEllipse(u, v, 0, 0.25, 0.08)) return PAL.blue;
    }
    // Icing cuffs, wavy.
    if (!body && !head) {
      const wave = 0.04 * Math.sin((u + v) * 26);
      if (limbs.some((t) => t > 0.66 + wave && t < 0.8 + wave)) return PAL.snow;
    }
    return speck(u, v, 0.08) < 0.12 ? PAL.woodD : PAL.wood;
  },
};

const banana: Recipe = {
  name: 'Banana',
  turn: Math.PI,
  make: () => (u, v) => {
    const a = Math.atan2(u, v + 1);
    const d = Math.hypot(u, v + 1) - 1.3;
    if (a < -0.98 || a > 0.86) return null;
    if (a < -0.8) return Math.abs(d + 0.02) < 0.09 ? (a < -0.92 ? PAL.woodD : PAL.grass) : null;
    const w = 0.09 + 0.2 * Math.max(0, 1 - Math.abs((a - 0.05) / 0.82) ** 3);
    if (Math.abs(d) > w) return null;
    if (a > 0.76) return PAL.hairBrown;
    if (d > w * 0.45) return PAL.gold;
    if (d > w * 0.2 || Math.abs(d + w * 0.45) < 0.028) return d < 0 ? PAL.hairBlond : PAL.gold;
    if (speck(u, v, 0.08) < 0.04) return PAL.woodD;
    return PAL.yellow;
  },
};

const drumstick: Recipe = {
  name: 'Drumstick',
  turn: Math.PI,
  make: () => (u, v) => {
    if (inLimb(u, v, -0.42, -0.08, 0.34, 0.11, 0.58, 0.17) >= 0) {
      if (inEllipse(u, v, -0.56, -0.34, 0.2, 0.09, -0.6)) return PAL.yellow;
      if (inEllipse(u, v, -0.5, -0.24, 0.36, 0.22, -0.4)) return speck(u, v, 0.08) < 0.25 ? PAL.gold : PAL.orange;
      if (!inEllipse(u, v, -0.45, -0.18, 0.66, 0.47, 0.15)) return speck(u, v, 0.08) < 0.3 ? PAL.woodD : PAL.leather;
      const s = speck(u, v, 0.09);
      return s < 0.18 ? PAL.leather : s > 0.84 ? PAL.orange : PAL.ballOrange;
    }
    if (inLimb(u, v, 0.3, 0.1, 0.9, 0.24, 0.1) >= 0 || inEllipse(u, v, 0.96, 0.15, 0.14) || inEllipse(u, v, 0.92, 0.37, 0.14)) return v > 0.34 ? PAL.silver : PAL.snow;
    return null;
  },
};

const jelly: Recipe = {
  name: 'Jelly',
  turn: 0.35,
  make: () => (u, v) => {
    const x = u - (0.55 - v) * 0.24; // it leans, mid-wobble
    const top = -0.5;
    const half = v < -0.1 ? 0.52 * Math.sqrt(Math.max(0, 1 - ((v + 0.1) / 0.4) ** 2)) : 0.52 + (v + 0.1) * 0.45 + 0.035 * Math.sin(v * 22);
    if (v >= top && v < 0.55 + 0.09 * Math.abs(Math.sin(x * 9)) && Math.abs(x) <= Math.min(half, 0.75)) {
      if (inEllipse(x, v, -0.33, -0.08, 0.07, 0.24, 0.45)) return PAL.white;
      if (v > 0.5) return PAL.piggy;
      const flute = Math.abs(Math.sin((x / Math.max(0.35, half)) * 7.5));
      return flute > 0.9 ? PAL.trackD : flute > 0.55 ? PAL.bad : flute < 0.15 ? PAL.piggy : PAL.pink;
    }
    if (inEllipse(x, v, 0.02, -0.63, 0.19)) return inEllipse(x, v, -0.04, -0.69, 0.05) ? PAL.white : PAL.bad;
    if (inLimb(x, v, 0.05, -0.75, 0.25, -1, 0.055) >= 0) return PAL.grassD;
    return null;
  },
};

export const OTHERS: readonly Recipe[] = [croissant, fish, gerbil, pear, melon, ginger, banana, drumstick, jelly];
