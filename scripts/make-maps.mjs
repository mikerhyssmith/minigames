// Makes src/minigames/quiz/map-data.ts, the pixel maps of Pin Drop, from Natural Earth (public domain) as
// packaged by `world-atlas`. Run by hand, only when a map changes; nothing here is a dependency of the app:
//
//   mkdir /tmp/geo && cd /tmp/geo && npm init -y && npm i world-atlas topojson-client
//   node scripts/make-maps.mjs /tmp/geo
import { writeFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const from = createRequire(join(resolve(process.argv[2]), 'x.js'));
const { feature } = from('topojson-client');
const atlas = (scale) => {
  const topo = JSON.parse(readFileSync(from.resolve(`world-atlas/countries-${scale}.json`), 'utf8'));
  return feature(topo, topo.objects.countries).features;
};
const world = { '10m': atlas('10m'), '50m': atlas('50m') };

const MAX_W = 176;
const MAX_H = 214;
// west, east, south, north
const MAPS = {
  britain: { title: 'Britain and Ireland', box: [-11, 2.4, 49.7, 60.9], scale: '10m' },
  europe: { title: 'Europe', box: [-24.7, 42, 34.3, 70.5], scale: '50m' },
  africa: { title: 'Africa', box: [-19, 52.5, -36, 38], scale: '50m' },
  asia: { title: 'Asia', box: [33, 146.5, -11.5, 57], scale: '50m' },
  namerica: { title: 'North America', box: [-128, -58, 6.5, 60], scale: '50m' },
  samerica: { title: 'South America', box: [-92.5, -34, -56, 13], scale: '50m' },
  oceania: { title: 'Australia and NZ', box: [111.5, 179.5, -48.5, -4], scale: '50m' },
};
const SUB = 3; // samples across a pixel

const out = {};
for (const [id, { title, box, scale }] of Object.entries(MAPS)) {
  const [w0, e0, s0, n0] = box;
  const squash = Math.cos((((s0 + n0) / 2) * Math.PI) / 180);
  const ratio = ((e0 - w0) * squash) / (n0 - s0);
  let w = MAX_W;
  let h = Math.round(w / ratio);
  if (h > MAX_H) {
    h = MAX_H;
    w = Math.round(h * ratio);
  }
  const SW = w * SUB;
  const SH = h * SUB;
  const grid = new Int16Array(SW * SH); // 0 sea, else country index + 1
  world[scale].forEach((f, ci) => {
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const poly of polys) {
      for (let y = 0; y < SH; y++) {
        const lat = n0 - ((y + 0.5) / SH) * (n0 - s0);
        const xs = [];
        for (const ring of poly) {
          for (let i = 1; i < ring.length; i++) {
            const [x1, y1] = ring[i - 1];
            const [x2, y2] = ring[i];
            if (y1 > lat !== y2 > lat) xs.push(x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1));
          }
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) {
          const a = Math.max(0, Math.ceil(((xs[i] - w0) / (e0 - w0)) * SW - 0.5));
          const b = Math.min(SW - 1, Math.floor(((xs[i + 1] - w0) / (e0 - w0)) * SW - 0.5));
          for (let x = a; x <= b; x++) grid[y * SW + x] = ci + 1;
        }
      }
    }
  });
  // A pixel belongs to the country most of its samples are in, if at least 4 of 9 are land.
  const cell = new Int16Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const n = new Map();
      for (let i = 0; i < SUB * SUB; i++) {
        const c = grid[(y * SUB + Math.floor(i / SUB)) * SW + x * SUB + (i % SUB)];
        if (c) n.set(c, (n.get(c) ?? 0) + 1);
      }
      const land = [...n.values()].reduce((a, b) => a + b, 0);
      if (land >= 4) cell[y * w + x] = [...n].sort((a, b) => b[1] - a[1])[0][0];
    }
  }
  // Runs of s(ea), l(and) and b(order), left to right and top to bottom; a run of one has no number.
  const kind = (x, y) => {
    const c = cell[y * w + x];
    if (!c) return 's';
    const right = x + 1 < w ? cell[y * w + x + 1] : c;
    const below = y + 1 < h ? cell[(y + 1) * w + x] : c;
    return (right && right !== c) || (below && below !== c) ? 'b' : 'l';
  };
  let runs = '';
  let last = '';
  let len = 0;
  const flush = () => { if (len) runs += last + (len > 1 ? len : ''); };
  for (let i = 0; i < w * h; i++) {
    const k = kind(i % w, Math.floor(i / w));
    if (k === last) len++;
    else {
      flush();
      last = k;
      len = 1;
    }
  }
  flush();
  out[id] = { title, box, w, h, runs };
  console.log(id, w, h, runs.length);
}
writeFileSync(
  new URL('../src/minigames/quiz/map-data.ts', import.meta.url),
  `// Made by scripts/make-maps.mjs from Natural Earth (public domain). Do not edit.\n// box: west, east, south, north. runs: s(ea), l(and), b(order), each with its length if over one.\nexport const MAP_DATA = {\n${Object.entries(out).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}\n} as const;\n`,
);
