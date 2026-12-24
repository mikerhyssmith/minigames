// The places the herds pass through, in the TV's art px, and everyone in them. What stands where is
// logic.ts's: a head is counted as seen by the same boxes that are filled here.

import { PLAYER_COLOURS } from '../../shared/constants';
import { PAL, circle, drawCharacter, line, rect, teamRamp } from '../pixel';
import {
  BURROW_COLS, BURROW_ROWS, FIELD_H as H, FIELD_W as W, HEDGE_LANES, type Herd, RUN_LANES, type Scenery, type Spot, STACK_FEET,
  sceneryBox, spotsAt,
} from './logic';

type C = CanvasRenderingContext2D;

export function meadow(c: C): void {
  rect(c, 0, 0, W, 26, PAL.sky);
  rect(c, 0, 26, W, H - 26, PAL.grassD);
  for (let i = 0; i < 80; i++) rect(c, (i * 97) % W, 29 + ((i * 53) % (H - 30)), 3, 1, PAL.grass);
}

function cloud(c: C, x: number, y: number): void {
  circle(c, x, y, 6, PAL.white);
  circle(c, x + 9, y - 3, 8, PAL.white);
  circle(c, x + 19, y, 6, PAL.white);
  rect(c, x, y, 20, 7, PAL.white);
}

function burrow(c: C, x: number, y: number): void {
  rect(c, x - 13, y - 3, 26, 7, PAL.dirtD);
  rect(c, x - 10, y - 5, 20, 11, PAL.dirtD);
  rect(c, x - 9, y - 2, 18, 4, PAL.ink);
}

function ground(c: C, herd: Herd): void {
  if (herd.scene === 'drop') {
    rect(c, 0, 0, W, H, PAL.sky);
    for (const [x, y] of [[22, 40], [128, 84], [236, 46], [190, 122], [64, 116]] as const) cloud(c, x, y);
    return;
  }
  meadow(c);
  if (herd.scene === 'run') for (const y of RUN_LANES) rect(c, 0, y - 1, W, 3, PAL.dirt);
  if (herd.scene === 'hedges') for (const y of HEDGE_LANES) rect(c, 0, y - 2, W, 4, PAL.dirt);
  if (herd.scene === 'popups') for (const y of BURROW_ROWS) for (const x of BURROW_COLS) burrow(c, x, y);
  if (herd.scene === 'stampede') {
    rect(c, 0, 58, W, H - 58, PAL.dirt);
    for (let i = 0; i < 90; i++) rect(c, (i * 89) % W, 60 + ((i * 47) % (H - 62)), 3, 1, PAL.dirtD);
  }
  if (herd.scene === 'stacks') {
    rect(c, 0, 26, W, 40, PAL.sky);
    for (let x = 0; x < W; x += 16) circle(c, x + 8, 68, 10 + ((x / 16) % 3), PAL.grass);
    rect(c, 0, 68, W, H - 68, PAL.grassD);
    rect(c, 0, STACK_FEET - 4, W, H - STACK_FEET + 4, PAL.road);
    for (let x = 6; x < W; x += 24) rect(c, x, H - 1, 10, 1, PAL.mist);
  }
}

// A trolley under a tower.
function cart(c: C, x: number): void {
  rect(c, x - 13, STACK_FEET, 26, 4, PAL.ink);
  rect(c, x - 12, STACK_FEET, 24, 3, PAL.wood);
  for (const wx of [x - 8, x + 8]) {
    circle(c, wx, STACK_FEET + 5, 2, PAL.ink);
    rect(c, wx, STACK_FEET + 5, 1, 1, PAL.silver);
  }
}

// What stands in front of a lane. Each fills exactly its box in logic.ts, so what it hides there it hides here.
function thing(c: C, p: Scenery): void {
  const b = sceneryBox(p);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  if (p.kind === 'bush') {
    rect(c, b.x0, b.y0 + 3, w, h - 3, PAL.ink);
    for (let x = b.x0 + 1; x < b.x1 - 4; x += 8) rect(c, x, b.y0, 7, 4, PAL.ink);
    rect(c, b.x0 + 1, b.y0 + 3, w - 2, h - 4, PAL.grass);
    for (let x = b.x0 + 2; x < b.x1 - 4; x += 8) rect(c, x, b.y0 + 1, 5, 3, PAL.grass);
    for (let i = 0; i < 16; i++) rect(c, b.x0 + 3 + ((i * 11) % (w - 8)), b.y0 + 6 + ((i * 7) % (h - 10)), 3, 2, PAL.grassD);
  } else if (p.kind === 'sheet') {
    // washing on a line between two posts
    for (const x of [b.x0 - 3, b.x1 + 1]) rect(c, x, b.y0 - 2, 2, p.y - b.y0 + 2, PAL.woodD);
    line(c, b.x0 - 2, b.y0 - 1, b.x1 + 1, b.y0 - 1, PAL.ink);
    rect(c, b.x0, b.y0, w, h, PAL.ink);
    rect(c, b.x0 + 1, b.y0 + 1, w - 2, h - 2, PAL.snow);
    for (let x = b.x0 + 5; x < b.x1 - 3; x += 8) rect(c, x, b.y0 + 1, 3, h - 2, PAL.pink);
    for (const x of [b.x0 + 3, b.x1 - 5]) rect(c, x, b.y0 - 3, 2, 5, PAL.wood);
  } else {
    // a clipped tree
    rect(c, b.x0, b.y0 + 4, w, h - 4, PAL.ink);
    rect(c, b.x0 + 3, b.y0, w - 6, 4, PAL.ink);
    rect(c, b.x0 + 1, b.y0 + 5, w - 2, h - 10, PAL.grass);
    rect(c, b.x0 + 3, b.y0 + 1, w - 6, 4, PAL.grass);
    for (let i = 0; i < 9; i++) rect(c, b.x0 + 2 + ((i * 5) % (w - 6)), b.y0 + 7 + ((i * 11) % (h - 16)), 3, 2, PAL.grassD);
    rect(c, p.x - 3, b.y1 - 5, 6, 5, PAL.woodD);
  }
}

// The canopy over a drifting one: a parachute on two strings, or an umbrella on its stick.
function canopy(c: C, s: Spot, colour: string, chute: boolean): void {
  const { light, mid, dark } = teamRamp(colour);
  const top = s.y - 46;
  if (chute) {
    line(c, s.x - 11, top + 10, s.x - 5, s.y - 17, PAL.ink);
    line(c, s.x + 11, top + 10, s.x + 5, s.y - 17, PAL.ink);
  } else {
    line(c, s.x + 7, top + 9, s.x + 7, s.y - 12, PAL.ink);
  }
  [[6, 1], [9, 3], [11, 5], [12, 8]].forEach(([half, down], n, rows) => {
    const from = n ? rows[n - 1]![1]! : 0;
    rect(c, s.x - half! - 1, top + from, half! * 2 + 2, down! - from + 2, PAL.ink);
  });
  rect(c, s.x - 6, top + 1, 12, 2, light);
  rect(c, s.x - 9, top + 3, 18, 2, mid);
  rect(c, s.x - 11, top + 5, 22, 3, mid);
  rect(c, s.x - 12, top + 8, 24, 2, dark);
  if (chute) rect(c, s.x - 3, top + 2, 6, 8, light);
  else rect(c, s.x, top - 3, 1, 3, PAL.ink);
}

// The whole scene `t` ms into its run: the far things first.
export function drawScene(c: C, herd: Herd, t: number): void {
  ground(c, herd);
  const spots = spotsAt(herd, t);
  const scenery = [...herd.scenery].sort((a, b) => a.z - b.z);
  let next = 0;
  for (const { r, s } of spots) {
    while (next < scenery.length && scenery[next]!.z <= s.z) thing(c, scenery[next++]!);
    const colour = PLAYER_COLOURS[r.shirt]!;
    if (s.canopy) canopy(c, s, colour, r.chute);
    if (herd.scene === 'stacks' && r.level === 0) cart(c, s.x);
    const holed = s.clip !== Infinity;
    if (holed) {
      c.save();
      c.beginPath();
      c.rect(0, 0, W, s.clip);
      c.clip();
    }
    drawCharacter(c, s.x, s.y, { character: r.kind, colour, view: s.view, facing: s.facing, anim: s.anim, t: t + r.at * 3 });
    if (holed) {
      c.restore();
      rect(c, s.x - 10, s.clip, 20, 3, PAL.dirt); // the near lip of the hole
    }
    if (herd.scene === 'stampede' && Math.floor((t + r.at) / 110) % 2) {
      const back = s.facing === 'right' ? -1 : 1;
      rect(c, s.x + back * 9, s.y - 2, 3, 2, PAL.snowShade);
      rect(c, s.x + back * 13, s.y - 5, 2, 2, PAL.snowShade);
    }
  }
  while (next < scenery.length) thing(c, scenery[next++]!);
}
