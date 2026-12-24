// Each character's signature wave (docs/art.md, "Characters and the rig"): a
// short stepped animation built from the shared poses plus the 'own' prop and,
// where something flies off (puck, ball, arrow), a free prop. 900 to 1400 ms in
// total, looping. Character files import theirs: `wave: WAVES.swimmer`.

import type { CharacterId } from '../../../shared/characters';
import { GROUND_ANKLE, pedalFeet } from './geometry';
import { ANIMS, pose } from './poses';
import type { Anim, Bitmap, Pose, PoseBit, PropPlacement, XY } from './types';

const G = GROUND_ANKLE;

function loopAnim(frames: Pose[], ms: number | number[]): Anim {
  return { frames, ms: typeof ms === 'number' ? frames.map(() => ms) : ms, loop: true };
}
const free = (kind: PropPlacement['kind'], at: XY, dir = 0): PropPlacement => ({ kind, hand: 'front', dir, at });
const fromAnim = (name: keyof typeof ANIMS, i: number): Pose => ANIMS[name].frames[i]!;

// ---- swimmer: freestyle, torso leaned about 45 degrees, arms reaching long and pulling through,
// the head turning to breathe on one frame
function swimmerWave(): Anim {
  const frames: Pose[] = [];
  // hands for one arm over a cycle: reach over the head, catch, pull, push, exit, recover
  const arc: XY[] = [[31, 5], [30, 12], [27, 20], [20, 22], [15, 14], [22, 4]];
  for (let k = 0; k < 6; k++) {
    frames.push(pose({
      chest: [22, 13], hip: [16, 19], head: [26, 9], headTurn: k === 4 ? 0 : 1,
      hf: arc[k]!, hb: arc[(k + 3) % 6]!, ff: [20, G], fb: [12, G],
      elbowF: [-0.5, -1], elbowB: [-0.5, -1], kneeF: [1, 0.2], kneeB: [1, 0.2],
    }));
  }
  return loopAnim(frames, 150);
}

// ---- hockey: slapshot. Stick back over the shoulder, swing through, the puck flies
function hockeyWave(): Anim {
  const stance = { hip: [15, 20] as XY, ff: [20, G] as XY, fb: [10, G] as XY, kneeF: [1, 0.2] as XY, kneeB: [1, 0.2] as XY };
  const stick = (dir: number): PropPlacement[] => [{ kind: 'own', hand: 'both', dir }];
  const f0 = pose({ chest: [15, 12], ...stance, head: [16, 7], hf: [18, 18], hb: [15, 18], elbowF: [0, 1], elbowB: [0, 1], props: stick(3) });
  const f1 = pose({ chest: [13, 12], ...stance, head: [14, 7], hf: [12, 14], hb: [10, 10], elbowF: [-1, 0.5], elbowB: [-1, 0], props: stick(10) });
  const f2 = pose({ chest: [14, 12], ...stance, head: [15, 7], hf: [14, 11], hb: [10, 8], elbowF: [-1, 0.3], elbowB: [-1, 0], props: stick(11) });
  const f3 = pose({
    chest: [18, 13], ...stance, head: [20, 8], hf: [21, 19], hb: [18, 18], elbowF: [0, 1], elbowB: [0, 1],
    props: [...stick(3), free('puck', [25, 29])],
  });
  const f4 = pose({
    chest: [19, 12], ...stance, head: [21, 7], hf: [24, 12], hb: [21, 10], elbowF: [0, 1], elbowB: [0, 1],
    props: [...stick(13), free('puck', [32, 23])],
  });
  return loopAnim([f0, f1, f2, f3, f4], [300, 220, 160, 140, 380]);
}

// ---- curler: sweeping hard, the broom head blurring side to side
function curlerWave(): Anim {
  const sw = (dir: number, swing: number): Pose => pose({
    chest: [19, 14], hip: [14, 20], head: [21, 9],
    hf: [24 + swing, 20], hb: [20 - swing, 22], ff: [20, G], fb: [11, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, -0.2], kneeB: [1, 0.2],
    props: [{ kind: 'own', hand: 'both', dir }],
  });
  return loopAnim([sw(4, -2), sw(3, 2), sw(5, -2), sw(3, 2), sw(4, -2), sw(5, 2), sw(3, -2), sw(4, 2)], 120);
}

// ---- skier: hop turn, skis jumping left and right, poles planting
function skierWave(): Anim {
  const skiA = 27;
  const mk = (lean: number, up: number, poleDir: number): Pose => pose({
    chest: [16 + lean, 12 + (up ? -2 : 1)], hip: [16 - Math.trunc(lean / 2), 19 + (up ? -2 : 1)], head: [16 + Math.round(lean * 1.5), up ? 5 : 7],
    hf: [19 + lean, 18], hb: [13 + lean, 18], ff: [19 + lean * 2, skiA - up], fb: [13 + lean * 2, skiA - up],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0.3], kneeB: [1, 0.3],
    skis: true, props: [{ kind: 'skiPoles', hand: 'both', dir: poleDir }],
  });
  return loopAnim([mk(0, 0, 4), mk(-2, 3, 7), mk(-3, 0, 4), mk(0, 0, 4), mk(2, 3, 2), mk(3, 0, 4)], [160, 150, 220, 160, 150, 220]);
}

// ---- rugby: spin pass. The ball swings across the body, flies off and spins back
function rugbyWave(): Anim {
  const base = { hip: [16, 20] as XY, ff: [19, G] as XY, fb: [12, G] as XY, kneeF: [1, 0] as XY, kneeB: [1, 0] as XY, elbowF: [0, 1] as XY, elbowB: [0, 1] as XY };
  const f0 = pose({ chest: [16, 12], ...base, head: [17, 7], hf: [11, 19], hb: [9, 16], props: [{ kind: 'own', hand: 'both', dir: 8 }] });
  const f1 = pose({ chest: [17, 12], ...base, head: [18, 7], hf: [20, 18], hb: [17, 19], props: [{ kind: 'own', hand: 'both', dir: 1 }] });
  const f2 = pose({ chest: [17, 12], ...base, head: [18, 7], hf: [25, 14], hb: [22, 15], props: [free('own', [28, 12])] });
  const f3 = pose({ chest: [17, 12], ...base, head: [18, 7], hf: [25, 14], hb: [22, 15], props: [free('own', [32, 7])] });
  const f4 = pose({ chest: [17, 12], ...base, head: [18, 7], hf: [24, 15], hb: [21, 16], props: [free('own', [28, 4])] });
  const f5 = pose({ chest: [16, 12], ...base, head: [17, 7], hf: [21, 14], hb: [18, 15], props: [free('own', [24, 9])] });
  return loopAnim([f0, f1, f2, f3, f4, f5], [220, 120, 140, 140, 140, 220]);
}

// ---- footballer: keepy-uppy. Knee, foot, knee, the ball bobbing above
function footballerWave(): Anim {
  const up = (frontKnee: boolean, ball: XY): Pose => pose({
    chest: [16, 12], hip: [16, 20], head: [16, 7],
    hf: [20, 18], hb: [12, 18],
    ff: frontKnee ? [21, 21] : [19, G], fb: frontKnee ? [13, G] : [12, 21],
    elbowF: [0.5, 1], elbowB: [-0.5, 1], kneeF: [1, -0.3], kneeB: [1, -0.3],
    props: [free('own', ball)],
  });
  return loopAnim([up(true, [21, 14]), up(true, [21, 5]), up(false, [13, 14]), up(false, [14, 4]), up(true, [20, 12]), up(true, [20, 3])], 170);
}

// ---- archer: draws, holds, looses; the arrow streaks off
function archerWave(): Anim {
  const rel = fromAnim('bowRelease', 0);
  const flight = (x: number): Pose => ({ ...fromAnim('bowRelease', 1), props: [{ kind: 'bow', hand: 'front', dir: 1 }, { kind: 'arrow', hand: 'front', dir: 0, at: [x, 11] }] });
  return loopAnim(
    [fromAnim('bowDraw', 0), fromAnim('bowDraw', 1), fromAnim('bowDraw', 2), fromAnim('bowHold', 1), rel, flight(30), fromAnim('bowRelease', 1)],
    [140, 140, 200, 360, 90, 100, 300],
  );
}

// ---- batter: a full bat swing with follow-through
function batterWave(): Anim {
  const f = ANIMS.batSwing.frames;
  return loopAnim([ANIMS.idle.frames[0]!, f[0]!, f[0]!, f[1]!, f[2]!, f[2]!, f[3]!, f[3]!], [260, 180, 140, 70, 160, 120, 200, 200]);
}

// ---- cyclist: the finish-line salute. Sits up, both arms up, legs still pedalling
function cyclistWave(): Anim {
  const frames: Pose[] = [];
  for (let k = 0; k < 8; k++) {
    const f = pedalFeet(k);
    frames.push(pose({
      chest: [13, 9], hip: [11, 16], head: [14, 4],
      hf: [22, 3], hb: [4, 3], ff: f.front, fb: f.back,
      elbowF: [1, 0], elbowB: [-1, 0], kneeF: [1, -0.5], kneeB: [1, -0.5],
      bike: { crank: k },
    }));
  }
  return loopAnim(frames, 140);
}

// ---- sprinter: on the marks, set, then explodes into high knees
function sprinterWave(): Anim {
  const hk = (front: boolean, bob: number): Pose => pose({
    chest: [17, 11 + bob], hip: [16, 19 + bob], head: [18, 6 + bob],
    hf: front ? [14, 15] : [22, 11], hb: front ? [22, 11] : [14, 15],
    ff: front ? [22, 22] : [17, G], fb: front ? [14, G] : [22, 22],
    elbowF: front ? [-1, 0.2] : [0.3, 1], elbowB: front ? [0.3, 1] : [-1, 0.2],
    kneeF: [1, -0.3], kneeB: [1, -0.3],
  });
  const frames = [fromAnim('sprintMarks', 0), fromAnim('sprintSet', 0)];
  const ms = [250, 250];
  for (let i = 0; i < 8; i++) {
    frames.push(hk(i % 2 === 0, i % 2));
    ms.push(100);
  }
  return loopAnim(frames, ms);
}

// ---- tennis: tosses the ball and serves
function tennisWave(): Anim {
  const s = ANIMS.serve.frames;
  const ball = (p: Pose, at: XY): Pose => ({ ...p, props: [...(p.props ?? []), free('tennisBall', at)] });
  return loopAnim(
    [s[0]!, ball(s[1]!, [22, 0]), ball(s[2]!, [22, -4]), ball(s[3]!, [20, 1]), ball(s[4]!, [29, 8]), s[0]!],
    [220, 170, 190, 90, 220, 260],
  );
}

// ---- hoops: dribbles twice and rises into a jump shot
function hoopsWave(): Anim {
  const d = ANIMS.dribble.frames;
  const j = ANIMS.jumpShot.frames;
  const frames = [d[0]!, d[1]!, d[2]!, d[3]!, d[0]!, d[1]!, d[2]!, d[3]!, j[0]!, j[1]!, j[2]!, j[3]!];
  return loopAnim(frames, [85, 85, 85, 85, 85, 85, 85, 85, 140, 100, 200, 260]);
}

// ---- the animals and the food share four: a big wave, a hop, a beat on the chest and a flap

const stand = { ff: [18, G] as XY, fb: [14, G] as XY };
function pawWave(): Anim {
  const at = (hand: XY, hb: XY): Pose => pose({ chest: [16, 11], hip: [16, 19], ...stand, hf: hand, hb, elbowF: [1, 0.5] });
  const l = at([20, 3], [12, 20]);
  const r = at([25, 5], [12, 20]);
  return loopAnim([l, r, l, r, l, r], 170);
}
function hopWave(): Anim {
  const low = pose({ chest: [16, 14], hip: [15, 21], hf: [20, 20], hb: [13, 20], ff: [18, G], fb: [14, G], kneeF: [1, 0], kneeB: [1, 0] });
  const up = pose({ chest: [16, 7], hip: [16, 15], hf: [22, 1], hb: [10, 1], ff: [18, 25], fb: [14, 25] });
  const top = pose({ chest: [16, 5], hip: [16, 13], hf: [23, 1], hb: [9, 1], ff: [20, 21], fb: [12, 21] });
  return loopAnim([low, up, top, up, low], [220, 110, 220, 110, 340]);
}
function chestWave(): Anim {
  const at = (hf: XY, hb: XY): Pose => pose({ chest: [16, 11], hip: [16, 19], ff: [20, G], fb: [12, G], hf, hb, elbowF: [1, -0.4], elbowB: [-1, -0.4] });
  const a = at([17, 13], [9, 11]);
  const b = at([24, 11], [15, 13]);
  const roar = at([24, 4], [8, 4]);
  return loopAnim([a, b, a, b, roar], [140, 140, 140, 140, 480]);
}
function flapWave(): Anim {
  const at = (dx: number, y: number): Pose => pose({ chest: [16 + dx, 11], hip: [16, 19], ...stand, hf: [24 + dx, y], hb: [8 + dx, y], elbowF: [1, 0], elbowB: [-1, 0] });
  return loopAnim([at(1, 5), at(1, 16), at(0, 5), at(-1, 16), at(-1, 5), at(0, 16)], 160);
}
const PAW = pawWave();
const HOP = hopWave();
const CHEST = chestWave();
const FLAP = flapWave();

// ---- the kitchen: what they carry is drawn as bits hung from a hand

const PAN: PoseBit = { bitmap: { rows: ['..c......c', 'wwcssssssc', '...cccccc.'], keys: { c: 'charcoal', s: 'steel', w: 'woodD' } }, from: 'handFront', dx: 0, dy: -2 };
const from = (rows: string[], keys: Bitmap['keys'], dx: number, dy: number, hand: PoseBit['from'] = 'handFront'): PoseBit => ({ bitmap: { rows, keys }, from: hand, dx, dy });

// Gus flips a pancake, high, and catches it.
function gusWave(): Anim {
  const flat = ['dyyyyd', '.dddd.'];
  const edge = ['dd', 'yy', 'yy', 'dd'];
  const at = (hand: number, cake: string[], dy: number, look = 0): Pose => ({
    ...pose({ chest: [15, 12], hip: [15, 20], head: [15, 7 - look], hf: [21, hand], hb: [11, 19], ff: [18, G], fb: [12, G], elbowF: [0, 1], elbowB: [-1, 0.5] }),
    bits: [PAN, from(cake, { y: 'hairBlond', d: 'wood' }, cake === edge ? 5 : 3, dy)],
  });
  return loopAnim([at(17, flat, -3), at(19, flat, -3), at(14, flat, -7, 1), at(15, edge, -14, 1), at(15, flat, -17, 1), at(15, edge, -12, 1), at(17, flat, -3), at(18, flat, -3)], [180, 150, 90, 130, 180, 130, 140, 280]);
}

// Rosa spins a pizza base on her fingertips and throws it up.
function rosaWave(): Anim {
  const keys: Bitmap['keys'] = { c: 'hairBlond', d: 'wood' };
  const wide = ['.cccccccccc.', 'cdccccdccccd'];
  const slim = ['..cccccccc..', '.ccdccccdcc.'];
  const at = (base: string[], up: number, bob: number): Pose => ({
    ...pose({ chest: [16, 12 + bob], hip: [16, 20], head: [15, 7 + bob], hf: [21, 5 + bob], hb: [12, 18], ff: [18, G], fb: [13, G], elbowF: [1, 0.3], elbowB: [-1, 0.5] }),
    bits: [from(base, keys, -6, -3 - up)],
  });
  return loopAnim([at(wide, 0, 0), at(slim, 0, 0), at(wide, 0, 1), at(slim, 3, 0), at(wide, 6, 0), at(slim, 3, 0), at(wide, 0, 1), at(slim, 0, 0)], [130, 130, 180, 110, 170, 110, 180, 130]);
}

// The waiter bows, his tray held high and level.
function waiterWave(): Anim {
  const tray = from(['...ggg...', '...ggg...', 'sssssssss', '.ddddddd.'], { s: 'silver', d: 'steel', g: 'pink' }, -4, -5, 'handBack');
  const up: Pose = { ...pose({ chest: [16, 11], hip: [16, 19], hf: [19, 19], hb: [9, 7], ff: [18, G], fb: [14, G], elbowB: [-1, 0.4] }), bits: [tray] };
  const bow = (x: number): Pose => ({ ...pose({ chest: [19 + x, 14], hip: [14, 19], head: [23 + x, 11], hf: [17, 17], hb: [10, 8], ff: [18, G], fb: [13, G], elbowF: [1, 0.6], elbowB: [-1, 0.4] }), bits: [tray] });
  return loopAnim([up, bow(-1), bow(0), bow(-1), up], [280, 120, 480, 120, 300]);
}

// The waitress whips the lid off a dish: a roast, steaming.
function waitressWave(): Anim {
  const dish = (open: boolean, puff: number): PoseBit => from(
    open ? [puff ? '..m..m...' : '...m..m..', puff ? '...m..m..' : '..m..m...', '...bbbb..', '..bbbbbb.', 'sssssssss'] : ['....y....', '..ssssss.', '.swssssss', '.swssssss', 'sssssssss'],
    { s: 'silver', w: 'white', y: 'gold', m: 'mist', b: 'wood' }, -4, -5);
  const lid = from(['...y...', '.sssss.', 'swsssss', 'sssssss'], { s: 'silver', w: 'white', y: 'gold' }, -3, -4, 'handBack');
  const at = (open: boolean, hb: XY, puff = 0): Pose => ({
    ...pose({ chest: [15, 11], hip: [15, 19], head: [16, 6], hf: [24, 17], hb, ff: [18, G], fb: [12, G], elbowF: [0, 1], elbowB: [-1, 0.4] }),
    bits: open ? [dish(true, puff), lid] : [dish(false, 0)],
  });
  return loopAnim([at(false, [22, 13]), at(true, [12, 8]), at(true, [9, 5], 1), at(true, [9, 6]), at(true, [9, 5], 1), at(false, [22, 13])], [300, 110, 220, 220, 220, 200]);
}

export const WAVES: Record<CharacterId, Anim> = {
  swimmer: swimmerWave(),
  hockey: hockeyWave(),
  curler: curlerWave(),
  skier: skierWave(),
  rugby: rugbyWave(),
  footballer: footballerWave(),
  archer: archerWave(),
  batter: batterWave(),
  cyclist: cyclistWave(),
  sprinter: sprinterWave(),
  tennis: tennisWave(),
  hoops: hoopsWave(),
  dog: PAW,
  cat: PAW,
  rabbit: HOP,
  fox: PAW,
  bear: CHEST,
  panda: CHEST,
  pig: HOP,
  frog: HOP,
  duck: FLAP,
  penguin: FLAP,
  raccoon: PAW,
  monkey: CHEST,
  gus: gusWave(),
  rosa: rosaWave(),
  waiter: waiterWave(),
  waitress: waitressWave(),
  burger: CHEST,
  pizza: HOP,
  carrot: PAW,
  broccoli: CHEST,
  pineapple: FLAP,
  egg: HOP,
  doughnut: FLAP,
  strawberry: PAW,
};

