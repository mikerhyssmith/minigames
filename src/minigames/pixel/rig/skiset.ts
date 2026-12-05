// Back-view skiing: a hand-drawn body set (docs/art.md, "Back-view skiing is a hand-drawn set"), not the
// rig. Five bodies (tuck, lean left, lean right as its mirror, push-off, fall), each about 16 x 28 px
// in the 32 x 32 frame, centre line between x = 15 and 16, boots on the ground at y = 29. The
// character's back head is drawn on top by the renderer, so each keeps its headgear.
//
// Keys: B jacket, A jacket lit, C jacket shade, S sleeve, L trousers, s skin, x boot, e ski edge,
// O ski top, g ski tip, p pole, q basket.

export type SkiSet = 'tuck' | 'left' | 'right' | 'push' | 'fall';
export interface SkiBody { rows: string[]; head: readonly [number, number] } // 32 rows of 32 keys; head centre

type Grid = string[][];
const blank = (): Grid => Array.from({ length: 32 }, () => new Array<string>(32).fill('.'));
const rect = (g: Grid, x0: number, y0: number, x1: number, y1: number, k: string): void => {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && y >= 0 && x < 32 && y < 32) g[y]![x] = k;
};
const dot = (g: Grid, x: number, y: number, k: string): void => rect(g, x, y, x, y, k);
const line = (g: Grid, x0: number, y0: number, x1: number, y1: number, k: string): void => {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) dot(g, Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), k);
};
// draw ops for the left half, then the same mirrored about the centre line (x -> 31 - x)
const both = (g: Grid, draw: (put: (x: number, y: number, k: string) => void, side: 'l' | 'r') => void): void => {
  draw((x, y, k) => dot(g, x, y, k), 'l');
  draw((x, y, k) => dot(g, 31 - x, y, k), 'r');
};

function skis(g: Grid, edged: boolean, dx = 0): void {
  // two parallel skis, 2 px wide with dark edges, feet 4 px apart, running up the screen from the boots
  both(g, (put, side) => {
    for (let y = 24; y <= 30; y++) {
      put(13 + dx, y, 'e');
      put(14 + dx, y, edged ? 'e' : 'O');
    }
    put(13 + dx, 24, 'g'); put(14 + dx, 24, 'g'); put(13 + dx, 23, 'g'); put(14 + dx, 23, 'g');
    void side;
  });
}

function jacket(g: Grid, topDx: (y: number) => number, y0 = 14, y1 = 19): void {
  for (let y = y0; y <= y1; y++) {
    const d = topDx(y);
    rect(g, 11 + d, y, 20 + d, y, 'B');
    dot(g, 11 + d, y, 'A');
    dot(g, 20 + d, y, 'C');
    if (y === y1) rect(g, 12 + d, y, 19 + d, y, 'C');
  }
}

function tuck(): SkiBody {
  const g = blank();
  // poles tucked under the arms, pointing back and out: from the hands down and away to the ground
  both(g, (put) => {
    for (const [x, y] of [[9, 21], [8, 22], [8, 23], [7, 24], [7, 25], [6, 26], [6, 27]] as const) put(x, y, 'p');
    rect(g, 0, 0, 0, 0, '.');
    put(5, 28, 'q'); put(6, 28, 'q'); put(7, 28, 'q');
  });
  // low, compact legs: thighs out to the knees, shins back in to the boots
  both(g, (put) => {
    const rows: [number, number, number][] = [[22, 10, 12], [23, 9, 11], [24, 9, 11], [25, 10, 12], [26, 11, 13], [27, 12, 14]];
    for (const [y, a, b] of rows) for (let x = a; x <= b; x++) put(x, y, 'L');
    for (let y = 28; y <= 29; y++) for (let x = 12; x <= 14; x++) put(x, y, 'x');
  });
  skis(g, false);
  rect(g, 12, 20, 19, 21, 'L');
  jacket(g, () => 0);
  both(g, (put) => {
    for (let y = 15; y <= 18; y++) { put(9, y, 'S'); put(10, y, 'S'); }
    for (let y = 19; y <= 20; y++) { put(9, y, 's'); put(10, y, 's'); }
  });
  return { rows: g.map((r) => r.join('')), head: [16, 10] };
}

function push(): SkiBody {
  const g = blank();
  // both poles planted behind (toward the camera): arms back and down, poles to the ground
  both(g, (put) => {
    for (let y = 24; y <= 29; y++) put(8 - Math.floor((y - 24) / 3), y, 'p');
    put(6, 30, 'q'); put(7, 30, 'q'); put(8, 30, 'q');
  });
  both(g, (put) => {
    for (let y = 21; y <= 27; y++) for (let x = 12; x <= 14; x++) put(x, y, 'L');
    for (let y = 28; y <= 29; y++) for (let x = 12; x <= 14; x++) put(x, y, 'x');
  });
  skis(g, false);
  rect(g, 12, 20, 19, 20, 'L');
  jacket(g, () => 0, 13, 19);
  both(g, (put) => {
    for (let y = 14; y <= 21; y++) { put(9, y, 'S'); put(10, y, 'S'); }
    for (let y = 22; y <= 23; y++) { put(9, y, 's'); put(10, y, 's'); }
    put(8, 23, 'p'); put(8, 24, 'p');
  });
  return { rows: g.map((r) => r.join('')), head: [16, 9] };
}

// the body tilted about 20 degrees about the boots (a shear, tan 20 = 0.36), the skis edged
function leanLeft(): SkiBody {
  const g = blank();
  const s = (y: number): number => -Math.round(((29 - y) * 0.34));
  both(g, (put, side) => {
    // legs straight, sheared with the body
    for (let y = 21; y <= 27; y++) for (let x = 12; x <= 14; x++) put(x + (side === 'l' ? s(y) : s(y)), y, 'L');
    for (let y = 28; y <= 29; y++) for (let x = 12; x <= 14; x++) put(x, y, 'x');
  });
  // after both(): the mirrored side was shifted the same way in screen terms only if drawn explicitly; redo the right leg
  for (let y = 21; y <= 27; y++) for (let x = 17; x <= 19; x++) { dot(g, x + s(y), y, 'L'); }
  for (let y = 21; y <= 27; y++) for (let x = 12; x <= 14; x++) dot(g, x + s(y), y, 'L');
  skis(g, true, 0);
  rect(g, 12 + s(20), 20, 19 + s(20), 20, 'L');
  jacket(g, s, 13, 19);
  // arms in, a pole hanging back on each side
  for (let y = 14; y <= 20; y++) { dot(g, 9 + s(y), y, 'S'); dot(g, 10 + s(y), y, 'S'); dot(g, 21 + s(y), y, 'S'); dot(g, 22 + s(y), y, 'S'); }
  for (let y = 21; y <= 22; y++) { dot(g, 9 + s(y), y, 's'); dot(g, 10 + s(y), y, 's'); dot(g, 21 + s(y), y, 's'); dot(g, 22 + s(y), y, 's'); }
  line(g, 8 + s(22), 23, 5 + s(22), 29, 'p');
  line(g, 23 + s(22), 23, 26 + s(22), 29, 'p');
  return { rows: g.map((r) => r.join('')), head: [16 + s(9) - 1, 9] };
}

function mirrored(b: SkiBody): SkiBody {
  return { rows: b.rows.map((r) => r.split('').reverse().join('')), head: [32 - b.head[0], b.head[1]] };
}

function fall(): SkiBody {
  const g = blank();
  // sprawled on the side, skis crossed over each other, a pole flung out
  for (let i = 0; i < 2; i++) {
    line(g, 4 + i, 27, 24 + i, 17, 'e');
    line(g, 5 + i, 27, 25 + i, 17, 'O');
    line(g, 4 + i, 17, 24 + i, 27, 'e');
    line(g, 5 + i, 17, 25 + i, 27, 'O');
  }
  line(g, 26, 29, 29, 24, 'p');
  rect(g, 9, 21, 20, 26, 'B');
  rect(g, 9, 21, 20, 21, 'A');
  rect(g, 9, 26, 20, 26, 'C');
  rect(g, 6, 22, 9, 25, 'L');
  rect(g, 4, 27, 7, 28, 'x');
  rect(g, 19, 18, 22, 21, 'S');
  rect(g, 22, 17, 23, 18, 's');
  rect(g, 7, 19, 9, 21, 'S');
  return { rows: g.map((r) => r.join('')), head: [23, 24] };
}

const leftBody = leanLeft();
export const SKI_SETS: Record<SkiSet, SkiBody> = {
  tuck: tuck(),
  left: leftBody,
  right: mirrored(leftBody),
  push: push(),
  fall: fall(),
};
