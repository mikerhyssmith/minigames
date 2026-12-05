// Back-view skiing: a hand-drawn body set (docs/art.md, "Back-view skiing is a hand-drawn set"), not the
// rig. Five bodies (tuck, lean left, lean right as its mirror, push-off, fall) in the 32 x 32 frame,
// centre line between x = 15 and 16. The skis lie on the snow, seen from above: two parallel strips, 2 px
// wide with a dark edge, 6 px apart centre to centre. Their TAILS run 6 px below the boots (y 25 to 30)
// toward the camera where nothing covers them; the tips show beside the knees. The character's back head
// is drawn on top by the renderer, so each keeps its headgear.
//
// Keys: B jacket, A jacket lit, C jacket shade, S sleeve, L trousers, s skin, x boot, e ski edge,
// O ski top, g ski tip, p pole, q basket, w snow (white), v snow (snowShade).

export type SkiSet = 'tuck' | 'left' | 'right' | 'push' | 'fall';
export interface SkiBody { rows: string[]; head: readonly [number, number] } // 32 rows of 32 keys; head centre

type Grid = string[][];
const blank = (): Grid => Array.from({ length: 32 }, () => new Array<string>(32).fill('.'));
const dot = (g: Grid, x: number, y: number, k: string): void => { if (x >= 0 && y >= 0 && x < 32 && y < 32) g[y]![x] = k; };
const rect = (g: Grid, x0: number, y0: number, x1: number, y1: number, k: string): void => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) dot(g, x, y, k);
};
const line = (g: Grid, x0: number, y0: number, x1: number, y1: number, k: string): void => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) dot(g, Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), k);
};
const both = (g: Grid, draw: (put: (x: number, y: number, k: string) => void) => void): void => {
  draw((x, y, k) => dot(g, x, y, k));
  draw((x, y, k) => dot(g, 31 - x, y, k));
};

// Two parallel skis on the snow. `across` angles them (px of sideways drift over their length, the same
// for both so they stay parallel); `edged` shows them on their edge (all dark).
function skis(g: Grid, across = 0, edged = false): void {
  const drift = (y: number): number => Math.round(((y - 21) * across) / 9);
  for (let y = 21; y <= 30; y++) {
    const d = drift(y);
    // edged skis show their dark edge up to the boots; the tails still show the top face
    const top = edged && y < 25 ? 'e' : 'O';
    dot(g, 12 + d, y, 'e'); dot(g, 13 + d, y, top);
    dot(g, 18 + d, y, top); dot(g, 19 + d, y, 'e');
  }
  for (const d of [drift(21)]) {
    dot(g, 12 + d, 21, 'g'); dot(g, 13 + d, 21, 'g'); dot(g, 18 + d, 21, 'g'); dot(g, 19 + d, 21, 'g');
  }
}

// The crouch over the skis: back rounded, the head ducked below the shoulder line, knees out and bent.
// `sh(y)` shears the body above the boots (a lean); the boots and skis stay put.
function crouch(g: Grid, sh: (y: number) => number): void {
  both(g, (put) => {
    // boots on the skis
    for (let y = 23; y <= 24; y++) { put(12, y, 'x'); put(13, y, 'x'); }
    // thighs out to the knees, shins back in
    for (let x = 9; x <= 12; x++) put(x + sh(21), 21, 'L');
    for (let x = 9; x <= 11; x++) put(x + sh(22), 22, 'L');
    for (let x = 10; x <= 12; x++) put(x + sh(23), 23, 'L');
  });
  rect(g, 12 + sh(20), 20, 19 + sh(20), 20, 'L');
  // the rounded back: the strap of shoulders above the head, then the back below it
  for (let y = 8; y <= 19; y++) {
    const d = sh(y);
    const x0 = y === 8 ? 12 : y === 9 ? 11 : 10;
    const x1 = 31 - x0;
    rect(g, x0 + d, y, x1 + d, y, 'B');
    dot(g, x0 + d, y, 'A');
    dot(g, x1 + d, y, 'C');
    if (y === 19) rect(g, 11 + d, y, 20 + d, y, 'C');
  }
  // arms hanging at the sides, hands low on the poles
  for (let y = 10; y <= 17; y++) { dot(g, 8 + sh(y), y, 'S'); dot(g, 9 + sh(y), y, 'S'); dot(g, 22 + sh(y), y, 'S'); dot(g, 23 + sh(y), y, 'S'); }
  for (let y = 18; y <= 19; y++) { dot(g, 8 + sh(y), y, 's'); dot(g, 9 + sh(y), y, 's'); dot(g, 22 + sh(y), y, 's'); dot(g, 23 + sh(y), y, 's'); }
  // poles angled back and down toward the camera, the baskets beside the ski tails
  line(g, 8 + sh(20), 20, 10, 28, 'p');
  line(g, 23 + sh(20), 20, 21, 28, 'p');
  for (const x of [9, 10, 11, 20, 21, 22]) dot(g, x, 29, 'q');
}

function tuck(): SkiBody {
  const g = blank();
  skis(g);
  crouch(g, () => 0);
  return { rows: g.map((r) => r.join('')), head: [16, 14] };
}

function leanLeft(step: number): SkiBody {
  const g = blank();
  const sh = (y: number): number => (y >= 24 ? 0 : -Math.round((24 - y) * 0.36));
  skis(g, 2, true);
  crouch(g, sh);
  // a spray of snow flicks off the outside edge (the left ski's tail), stepped on game time
  const spray: [number, number, string][][] = [
    [[10, 26, 'w'], [9, 27, 'v'], [10, 28, 'w'], [8, 26, 'v']],
    [[9, 25, 'w'], [8, 27, 'v'], [9, 29, 'w'], [10, 27, 'v'], [7, 26, 'w']],
    [[10, 24, 'v'], [8, 26, 'w'], [9, 28, 'v'], [7, 28, 'w']],
  ];
  for (const [x, y, k] of spray[step % 3]!) dot(g, x, y, k);
  return { rows: g.map((r) => r.join('')), head: [16 + sh(14), 14] };
}

function push(): SkiBody {
  const g = blank();
  skis(g);
  both(g, (put) => {
    for (let y = 23; y <= 24; y++) { put(12, y, 'x'); put(13, y, 'x'); }
    for (let y = 21; y <= 22; y++) { put(12, y, 'L'); put(13, y, 'L'); }
  });
  rect(g, 12, 20, 19, 20, 'L');
  // an upright push: both poles planted behind, arms back and down
  for (let y = 11; y <= 19; y++) {
    const x0 = y === 11 ? 12 : 11;
    rect(g, x0, y, 31 - x0, y, 'B');
    dot(g, x0, y, 'A'); dot(g, 31 - x0, y, 'C');
    if (y === 19) rect(g, 11, y, 20, y, 'C');
  }
  both(g, (put) => {
    for (let y = 12; y <= 19; y++) { put(9, y, 'S'); put(10, y, 'S'); }
    for (let y = 20; y <= 21; y++) { put(8, y, 's'); put(9, y, 's'); }
    for (let y = 22; y <= 29; y++) put(8, y, 'p');
    put(7, 29, 'q'); put(9, 29, 'q'); put(7, 30, 'q'); put(8, 30, 'q'); put(9, 30, 'q');
  });
  return { rows: g.map((r) => r.join('')), head: [16, 10] };
}

function fall(step: number): SkiBody {
  const g = blank();
  // skis crossed in an X behind the sprawl
  for (let i = 0; i < 2; i++) {
    line(g, 3, 19 + i, 28, 28 + i - 1, 'e');
    line(g, 3, 20 + i, 28, 28 + i, 'O');
    line(g, 3, 29 - i, 28, 19 - i + 1, 'e');
    line(g, 3, 28 - i, 28, 18 - i + 1, 'O');
  }
  rect(g, 8, 22, 19, 27, 'B');
  rect(g, 8, 22, 19, 22, 'A');
  rect(g, 8, 27, 19, 27, 'C');
  rect(g, 3, 23, 8, 26, 'L');
  rect(g, 1, 25, 3, 27, 'x');
  rect(g, 17, 18, 20, 21, 'S');
  rect(g, 20, 17, 21, 18, 's');
  rect(g, 6, 19, 8, 21, 'S');
  line(g, 27, 30, 30, 25, 'p');
  // a two-step puff of snow
  const puff: [number, number, string][][] = [
    [[6, 29, 'w'], [7, 30, 'v'], [5, 30, 'w']],
    [[4, 28, 'w'], [8, 29, 'v'], [6, 27, 'w'], [3, 30, 'v'], [9, 30, 'w']],
  ];
  for (const [x, y, k] of puff[step % 2]!) dot(g, x, y, k);
  return { rows: g.map((r) => r.join('')), head: [24, 23] };
}

const mirror = (b: SkiBody): SkiBody => ({ rows: b.rows.map((r) => r.split('').reverse().join('')), head: [32 - b.head[0], b.head[1]] });

const cache = new Map<string, SkiBody>();
// the body for a ski set at an animation step (spray in the leans, puff in the fall), memoised
export function skiBody(set: SkiSet, step = 0): SkiBody {
  const key = `${set}${set === 'left' || set === 'right' ? step % 3 : set === 'fall' ? step % 2 : 0}`;
  let b = cache.get(key);
  if (!b) {
    b = set === 'tuck' ? tuck() : set === 'push' ? push() : set === 'fall' ? fall(step) : set === 'left' ? leanLeft(step) : mirror(leanLeft(step));
    cache.set(key, b);
  }
  return b;
}
