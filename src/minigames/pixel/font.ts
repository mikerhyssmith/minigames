// The one bitmap font (docs/art.md, "Type"): 5 x 7 glyphs in a 6 x 9 cell, so
// 1x text is 30 characters across the 180 px phone arena. Caps and digits sit
// on rows 0 to 6, lower case x-height on rows 2 to 6, ascenders from row 0,
// descenders (g j p q y , ) on rows 7 and 8.
//
// Each glyph is written as "[firstRow|]row row row ..." with '#' set and '.'
// clear; rows above the first and below the last are blank.

export const GLYPH_W = 5;
export const GLYPH_H = 9;
export const CELL_W = 6;
export const CELL_H = 9;

// Icons live at code points that never appear in ordinary text.
export const ICON = {
  arrow: '→',
  tick: '✓',
  cross: '✗',
  star: '★',
  crown: '♛',
  heart: '♥',
  timer: '⏱',
} as const;

const SOURCE: Record<string, string> = {
  // upper case
  A: '.###. #...# #...# ##### #...# #...# #...#',
  B: '####. #...# #...# ####. #...# #...# ####.',
  C: '.###. #...# #.... #.... #.... #...# .###.',
  D: '####. #...# #...# #...# #...# #...# ####.',
  E: '##### #.... #.... ####. #.... #.... #####',
  F: '##### #.... #.... ####. #.... #.... #....',
  G: '.###. #...# #.... #.### #...# #...# .###.',
  H: '#...# #...# #...# ##### #...# #...# #...#',
  I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
  K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
  L: '#.... #.... #.... #.... #.... #.... #####',
  M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
  N: '#...# ##..# #.#.# #..## #...# #...# #...#',
  O: '.###. #...# #...# #...# #...# #...# .###.',
  P: '####. #...# #...# ####. #.... #.... #....',
  Q: '.###. #...# #...# #...# #.#.# #..#. .##.#',
  R: '####. #...# #...# ####. #.#.. #..#. #...#',
  S: '.#### #.... #.... .###. ....# ....# ####.',
  T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
  U: '#...# #...# #...# #...# #...# #...# .###.',
  V: '#...# #...# #...# #...# #...# .#.#. ..#..',
  W: '#...# #...# #...# #.#.# #.#.# ##.## #...#',
  X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
  Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
  Z: '##### ....# ...#. ..#.. .#... #.... #####',
  // lower case
  a: '2|.###. ....# .#### #...# .####',
  b: '#.... #.... ####. #...# #...# #...# ####.',
  c: '2|.###. #...# #.... #...# .###.',
  d: '....# ....# .#### #...# #...# #...# .####',
  e: '2|.###. #...# ##### #.... .###.',
  f: '..##. .#..# .#... ###.. .#... .#... .#...',
  g: '2|.#### #...# #...# .#### ....# #...# .###.',
  h: '#.... #.... #.##. ##..# #...# #...# #...#',
  i: '..#.. ..... .##.. ..#.. ..#.. ..#.. .###.',
  j: '...#. ..... ..##. ...#. ...#. ...#. ...#. #..#. .##..',
  k: '#.... #.... #..#. #.#.. ##... #.#.. #..#.',
  l: '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  m: '2|##.#. #.#.# #.#.# #.#.# #.#.#',
  n: '2|#.##. ##..# #...# #...# #...#',
  o: '2|.###. #...# #...# #...# .###.',
  p: '2|####. #...# #...# #...# ####. #.... #....',
  q: '2|.#### #...# #...# #...# .#### ....# ....#',
  r: '2|#.##. ##..# #.... #.... #....',
  s: '2|.#### #.... .###. ....# ####.',
  t: '.#... .#... ###.. .#... .#... .#..# ..##.',
  u: '2|#...# #...# #...# #..## .##.#',
  v: '2|#...# #...# #...# .#.#. ..#..',
  w: '2|#...# #...# #.#.# #.#.# .#.#.',
  x: '2|#...# .#.#. ..#.. .#.#. #...#',
  y: '2|#...# #...# #...# .#### ....# #...# .###.',
  z: '2|##### ...#. ..#.. .#... #####',
  // digits
  0: '.###. #...# #..## #.#.# ##..# #...# .###.',
  1: '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
  2: '.###. #...# ....# ...#. ..#.. .#... #####',
  3: '####. ....# ....# .###. ....# ....# ####.',
  4: '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
  5: '##### #.... ####. ....# ....# #...# .###.',
  6: '.###. #.... #.... ####. #...# #...# .###.',
  7: '##### ....# ...#. ..#.. .#... .#... .#...',
  8: '.###. #...# #...# .###. #...# #...# .###.',
  9: '.###. #...# #...# .#### ....# ....# .###.',
  // punctuation
  '.': '6|..#..',
  ',': '6|..#.. .#...',
  '!': '..#.. ..#.. ..#.. ..#.. ..#.. ..... ..#..',
  '?': '.###. #...# ....# ...#. ..#.. ..... ..#..',
  ':': '2|..#.. ..... ..... ..#..',
  ';': '2|..#.. ..... ..... ..... ..#.. .#...',
  "'": '..#.. ..#.. .#...',
  '-': '4|.###.',
  '+': '3|..#.. ##### ..#..',
  '/': '....# ....# ...#. ..#.. .#... #.... #....',
  '%': '##..# ##..# ...#. ..#.. .#... #..## #..##',
  '#': '1|.#.#. ##### .#.#. ##### .#.#.',
  '(': '...#. ..#.. .#... .#... .#... ..#.. ...#.',
  ')': '.#... ..#.. ...#. ...#. ...#. ..#.. .#...',
  '=': '3|##### ..... #####',
  ' ': '',
  // icons
  [ICON.arrow]: '1|..#.. ...#. ##### ...#. ..#..',
  [ICON.tick]: '1|....# ...## #.##. ###.. .#...',
  [ICON.cross]: '1|#...# .#.#. ..#.. .#.#. #...#',
  [ICON.star]: '1|..#.. .###. ##### .###. .#.#.',
  [ICON.crown]: '1|#.#.# ##### ##### #####',
  [ICON.heart]: '1|.#.#. ##### ##### .###. ..#..',
  [ICON.timer]: '0|..#.. .###. ##.## ##..# ##### .###.',
};

function parse(src: string): string[] {
  const rows: string[] = [];
  let body = src;
  let first = 0;
  const bar = src.indexOf('|');
  if (bar >= 0) {
    first = Number(src.slice(0, bar));
    body = src.slice(bar + 1);
  }
  for (let i = 0; i < first; i++) rows.push('.....');
  for (const token of body.split(' ')) if (token) rows.push(token);
  while (rows.length < GLYPH_H) rows.push('.....');
  return rows;
}

// Glyph bitmaps by character: GLYPH_H rows of GLYPH_W characters, '#' set.
export const GLYPHS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  Object.entries(SOURCE).map(([ch, src]) => [ch, parse(src)]),
);

export function hasGlyph(ch: string): boolean {
  return ch in GLYPHS;
}

// Unknown characters draw as '?', so a stray emoji in a name is visible but harmless.
export function glyphFor(ch: string): readonly string[] {
  return GLYPHS[ch] ?? GLYPHS['?']!;
}

// Horizontal runs of set pixels per glyph row: [row, from, length].
export type Run = readonly [row: number, from: number, len: number];
const runCache = new Map<string, readonly Run[]>();

export function glyphRuns(ch: string): readonly Run[] {
  const key = hasGlyph(ch) ? ch : '?';
  let runs = runCache.get(key);
  if (!runs) {
    const out: Run[] = [];
    glyphFor(key).forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        if (row[x] !== '#') {
          x++;
          continue;
        }
        let end = x;
        while (end < row.length && row[end] === '#') end++;
        out.push([y, x, end - x]);
        x = end;
      }
    });
    runs = out;
    runCache.set(key, runs);
  }
  return runs;
}
