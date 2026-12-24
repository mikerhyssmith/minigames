// What each character does while it waits: on the character screen, in the lobby and on the TV's title
// screen (`anim: 'rest'`, docs/art.md, "Characters and the rig"). A loop of a few seconds: a quiet spell,
// then a bit of business that belongs to this character and nobody else. The lengths all differ, so
// twelve of them side by side never fall into step. Everything stays inside the 32 x 32 frame, because
// that is the size of the canvas (test/minigames/rig.test.ts checks).
//
// Animals are drawn 2 px lower than authored (`tall: -2`); bits hang from the head or a hand, so they follow.

import type { CharacterId } from '../../../shared/characters';
import { GROUND_ANKLE, pedalFeet } from './geometry';
import { pose, type Spec } from './poses';
import type { Anim, Bitmap, Pose, PoseBit, PropPlacement, XY } from './types';

const G = GROUND_ANKLE;

type Step = [pose: Pose, ms: number];
type Extra = Pick<Pose, 'headFlip' | 'shut' | 'ears' | 'tail' | 'bits'>;

const loop = (...steps: Step[]): Anim => ({ frames: steps.map((s) => s[0]), ms: steps.map((s) => s[1]), loop: true });
const times = (n: number, ...steps: Step[]): Step[] => Array.from({ length: n }, () => steps).flat();
const p = (s: Partial<Spec>, extra: Extra = {}): Pose => ({
  ...pose({ chest: [16, 11], hip: [16, 19], hf: [19, 20], hb: [13, 20], ff: [18, G], fb: [14, G], ...s }),
  ...extra,
});
const carried: PropPlacement[] = [{ kind: 'own', hand: 'front', dir: 0, rest: true }];
// The breath out of the shared idle.
const OUT: Partial<Spec> = { chest: [16, 12] };

const bit = (rows: string[], keys: Bitmap['keys'], from: PoseBit['from'], dx: number, dy: number): PoseBit => ({ bitmap: { rows, keys }, from, dx, dy });

// A ball by its centre, whichever way it is turned (its anchor is 3 px behind the centre).
function ball(c: XY, dir = 0): PropPlacement[] {
  const a = (dir * Math.PI) / 8;
  return [{ kind: 'own', hand: 'front', dir, at: [c[0] - Math.cos(a) * 3, c[1] - Math.sin(a) * 3] }];
}

// ---------------------------------------------------------------- athletes

// Settles the goggles, then shakes the arms loose.
function swimmer(): Anim {
  const goggles = (y: number): Pose => p({ head: [16, 6 + y], hf: [21, 6 + y], hb: [19, 7 + y], elbowF: [1, 1], elbowB: [1, 1] });
  const shake = (l: number, r: number): Pose => p({ ...OUT, hf: [20, l], hb: [12, r], elbowF: [1, 0.3], elbowB: [-1, 0.3] });
  return loop(
    [p({}), 600], [p(OUT), 500], [goggles(0), 260], [goggles(1), 160], [goggles(0), 380], [p(OUT), 300],
    ...times(4, [shake(17, 20), 90], [shake(20, 17), 90]), [p({}), 500],
  );
}

// Dribbles the puck from side to side, the blade following it.
function hockey(): Anim {
  const at = (dir: number, puck: number, lean = 0): Pose => p({
    chest: [15 + lean, 12], hip: [15, 20], head: [17 + lean, 8], hf: [18 + lean, 18], hb: [15 + lean, 18], ff: [19, G], fb: [11, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0.2], kneeB: [1, 0.2],
    props: [{ kind: 'own', hand: 'both', dir }, { kind: 'puck', hand: 'front', dir: 0, at: [puck, 29] }],
  });
  return loop([at(3, 28), 700], ...times(3, [at(4, 24), 130], [at(4, 22), 170], [at(3, 25), 130], [at(3, 28), 190]), [at(3, 28, 1), 420]);
}

// Leans on the broom with a foot tapping, then gives the ice a quick brush.
function curler(): Anim {
  const lean = (toe: number, nod = 0): Pose => p({
    chest: [18, 14], hip: [15, 20], head: [19, 9 + nod], hf: [23, 15], hb: [22, 17], ff: [19, G - toe], fb: [12, G],
    elbowF: [0, 1], elbowB: [0, 1], props: [{ kind: 'own', hand: 'both', dir: 4 }],
  });
  const brush = (dir: number, x: number): Pose => p({
    chest: [18, 15], hip: [14, 21], head: [20, 10], hf: [22 + x, 17], hb: [19 + x, 19], ff: [19, G], fb: [11, G],
    elbowF: [0, 1], elbowB: [0, 1], props: [{ kind: 'own', hand: 'both', dir }],
  });
  return loop([lean(0), 800], [lean(0, 1), 500], ...times(3, [lean(2), 140], [lean(0), 260]), [lean(0, 1), 400], ...times(3, [brush(4, -1), 110], [brush(4, 2), 110]));
}

// Slides the skis back and forth, then puts a glove to the goggles.
function skier(): Anim {
  const A = 27;
  const slide = (d: number, dip = 0): Pose => p({
    chest: [16, 10 + dip], hip: [15, 17 + dip], head: [17, 5 + dip], hf: [20, 17], hb: [12, 17], ff: [17 + d, A], fb: [14 - d, A],
    elbowF: [0, 1], elbowB: [-1, 0.5], skis: true, props: [{ kind: 'skiPoles', hand: 'both', dir: 4 }],
  });
  const goggles = (y: number): Pose => p({
    chest: [16, 10], hip: [15, 17], head: [17, 5 + y], hf: [22, 5 + y], hb: [12, 17], ff: [17, A], fb: [14, A],
    elbowF: [1, 1], elbowB: [-1, 0.5], skis: true, props: [{ kind: 'skiPoles', hand: 'back', dir: 4 }],
  });
  return loop([slide(0), 650], [slide(0, 1), 450], ...times(3, [slide(3, 1), 200], [slide(0), 100], [slide(-3, 1), 200], [slide(0), 100]), [goggles(0), 250], [goggles(1), 180], [goggles(0), 420]);
}

// Tosses the ball up, turning end over end, and catches it.
function rugby(): Anim {
  const hold = (y: number, c: XY, dir: number, up = 0): Pose => p({
    chest: [15, 12], hip: [15, 20], head: [16, 7 - up], hf: [23, 16 + y], hb: [20, 17 + y], ff: [18, G], fb: [12, G],
    elbowF: [0, 1], elbowB: [0, 1], props: ball(c, dir),
  });
  return loop(
    [hold(0, [23, 14], 0), 800], [hold(1, [23, 15], 0), 300],
    ...times(2, [hold(-2, [24, 11], 14), 100], [hold(-1, [24, 7], 12, 1), 110], [hold(0, [24, 5], 10, 1), 170], [hold(0, [24, 8], 8, 1), 110], [hold(1, [23, 15], 8), 340]),
    [hold(0, [23, 14], 0), 200],
  );
}

// Rolls the ball to and fro under a boot.
function footballer(): Anim {
  const at = (x: number, lean = 0): Pose => p({
    chest: [15, 11 + lean], hip: [15, 19], head: [16, 6 + lean], hf: [19, 18], hb: [10, 16], ff: [x - 1, 23], fb: [13, G],
    elbowF: [1, 0.5], elbowB: [-1, 0.3], props: ball([x, 27]),
  });
  return loop([at(21), 750], [at(21, 1), 450], ...times(3, [at(22), 110], [at(24), 170], [at(22), 110], [at(20), 110], [at(19), 170], [at(20), 110]), [at(21), 250]);
}

// Checks the bow: plucks the string, then turns it over to look along it.
function archer(): Anim {
  const bow = (dir: number, hf: XY, hb: XY, head: XY): Pose => p({
    chest: [15, 12], hip: [15, 20], head, hf, hb, ff: [18, G], fb: [12, G], elbowF: [0, 1], elbowB: [-0.3, 1],
    props: [{ kind: 'own', hand: 'front', dir, layer: 'front' }],
  });
  const easy = bow(0, [23, 16], [14, 20], [16, 7]);
  const touch = bow(0, [23, 16], [20, 16], [17, 8]);
  const pluck = bow(0, [23, 16], [17, 16], [17, 8]);
  const along = bow(12, [21, 15], [16, 17], [16, 8]);
  return loop([easy, 800], [touch, 260], [pluck, 200], [touch, 120], [pluck, 200], [touch, 260], [bow(14, [22, 15], [17, 17], [16, 7]), 140], [along, 700], [bow(12, [21, 14], [16, 16], [16, 7]), 420], [bow(14, [22, 15], [15, 19], [16, 7]), 140]);
}

// Taps the plate twice, then twirls the bat back up to the shoulder.
function batter(): Anim {
  const bat = (dir: number, y = 0): Pose => p({
    chest: [15, 12], hip: [15, 20], head: [16, 7 + y], hf: [19, 16], hb: [17, 16], ff: [19, G], fb: [11, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0], props: [{ kind: 'own', hand: 'both', dir }],
  });
  const up = (y: number): Pose => p({ chest: [16, 11 + y], ff: [19, G], fb: [12, G], props: carried });
  return loop([up(0), 700], [up(1), 500], [bat(1), 110], [bat(3, 1), 220], [bat(2, 1), 130], [bat(3, 1), 300], [bat(1), 80], [bat(15), 80], [bat(13), 80], [bat(11), 80], [up(1), 350], [up(0), 300]);
}

// Astride the bike, takes a drink.
function cyclist(): Anim {
  const back = pedalFeet(0).back;
  const at = (y: number, hf: XY, bits?: PoseBit[]): Pose => p({
    chest: [16, 10 + y], hip: [12, 18], head: [18, 5 + y], hf, hb: [23, 15], ff: [17, G], fb: back,
    ...(hf[1] < 10 ? { armF: [[22, 14], hf] } : {}), // drinking: the elbow low, so the arm is not across the face
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0.1], kneeB: [1, -0.5], bike: { crank: 0 },
  }, bits ? { bits } : {});
  const keys: Bitmap['keys'] = { w: 'snow', t: 'teamMid', c: 'steel' };
  const upright = bit(['cc', 'ww', 'tt', 'ww'], keys, 'handFront', -1, -4);
  const tipped = bit(['cwtw', 'cwtw'], keys, 'handFront', -1, -2);
  return loop(
    [at(0, [24, 15]), 700], [at(1, [24, 15]), 500], [at(0, [18, 16]), 180], [at(0, [22, 14], [upright]), 260],
    [at(0, [24, 7], [tipped]), 320], [at(0, [24, 6], [tipped]), 300], [at(0, [24, 7], [tipped]), 320], [at(0, [22, 14], [upright]), 260], [at(0, [18, 16]), 180],
  );
}

// Stretches one thigh, heel in hand, then goes back to bouncing on the toes.
function sprinter(): Anim {
  const bounce = (up: boolean): Pose => p({
    chest: [16, up ? 10 : 12], hip: [16, up ? 18 : 20], hf: [21, up ? 14 : 16], hb: [12, up ? 16 : 18], ff: [18, up ? G - 1 : G], fb: [14, up ? G - 1 : G],
    elbowF: [0, 1], elbowB: [-1, 0.5], kneeF: [1, 0], kneeB: [1, 0],
  });
  const stretch = (hf: XY, x = 0): Pose => p({ chest: [16 + x, 11], hip: [16, 19], hf, hb: [10, 20], ff: [17, G], legB: [[14, 24], [9, 21]], elbowF: [0, 1], elbowB: [-1, 0] });
  return loop(...times(3, [bounce(false), 230], [bounce(true), 230]), [bounce(false), 200], [stretch([23, 13]), 540], [stretch([24, 11], 1), 260], [stretch([23, 13]), 420], [stretch([24, 12], 1), 260]);
}

// Bounces a ball on the court, racket in the other hand.
function tennis(): Anim {
  const at = (hand: number, b: number): Pose => p({
    chest: [16, 11], hip: [15, 19], head: [17, 7], hf: [22, hand], hb: [11, 18], ff: [18, G], fb: [12, G], elbowF: [0, 1], elbowB: [-1, 0.5],
    props: [{ kind: 'own', hand: 'back', dir: 6 }, { kind: 'tennisBall', hand: 'front', dir: 0, at: [23, b] }],
  });
  const caught = at(17, 15);
  return loop([caught, 900], ...times(4, [at(18, 20), 80], [at(19, 25), 70], [at(19, 28), 80], [at(18, 24), 80], [at(17, 19), 110]), [caught, 500]);
}

// Spins the ball on one fingertip, giving it a slap to keep it going.
function hoops(): Anim {
  const keys: Bitmap['keys'] = { o: 'ballOrange', l: 'leather', t: 'track' };
  const faces = [
    ['..oo..', '.looo.', 'lloool', 'olooot', '.loot.', '..tt..'],
    ['..lo..', '.oloo.', 'llllll', 'oolott', '.olot.', '..lt..'],
    ['..ol..', '.oolo.', 'loooll', 'ooootl', '.ootl.', '..tt..'],
  ].map((rows) => bit(rows, keys, 'handFront', -3, -7));
  const at = (i: number, slap = false, y = 0): Pose => p({
    chest: [13, 16], hip: [13, 22], head: [13, 11 + y], hb: slap ? [21, 13] : [9, 23], ff: [17, G], fb: [10, G], armF: [[19, 20], [25, 15]],
    elbowB: slap ? [0, 1] : [-1, 0.5], kneeF: [1, 0], kneeB: [1, 0],
  }, { bits: [faces[i % 3]!] });
  const spin = (n: number, ms: number): Step[] => Array.from({ length: n }, (_, i): Step => [at(i, false, i >> 2 & 1), ms]);
  return loop(...spin(12, 90), ...spin(6, 130), [at(0, true), 110], [at(1, true), 90], ...spin(9, 70));
}

// ---------------------------------------------------------------- animals

// Pants, tail going like mad.
function dog(): Anim {
  const tongue = (dy: number): PoseBit => bit(['tt', 'tt'], { t: 'pink' }, 'head', 2, 2 + dy);
  const wag = (tail: number, y: number): Pose => p({ chest: [16, 11 + y] }, { tail, bits: [tongue(y)] });
  return loop([p({}), 640], [p({}, { shut: true }), 130], [p(OUT), 500], ...times(6, [wag(2, 0), 100], [wag(0, 0), 60], [wag(-2, 1), 100], [wag(0, 1), 60]), [p(OUT, { tail: 1 }), 250]);
}

// Licks a paw and washes its face with it, tail swaying.
function cat(): Anim {
  const lick = (y: number, tail: number): Pose => p({ head: [16, 6], hf: [22, 9 + y], elbowF: [0, 1] }, { tail, shut: true, ...(y ? {} : { bits: [bit(['t'], { t: 'pink' }, 'head', 4, 2)] }) });
  const wipe = (hf: XY, tail: number): Pose => p({ head: [16, 7], hf, elbowF: [1, 0.6] }, { tail, shut: true });
  return loop(
    [p({}, { tail: -1 }), 500], [p(OUT), 400], [p(OUT, { tail: 1 }), 400], [p({}, { tail: 1, shut: true }), 130], [p({}), 300],
    ...times(3, [lick(0, 1), 150], [lick(1, 1), 150]), ...times(2, [wipe([20, 4], 0), 170], [wipe([21, 7], 0), 150], [wipe([21, 10], -1), 170]),
  );
}

// Nibbles a carrot down to the greens, ears twitching.
function rabbit(): Anim {
  const keys: Bitmap['keys'] = { o: 'orange', d: 'ballOrange', g: 'good' };
  const carrot = [['.oooog.', 'oddddgg', '......g'], ['.ooog.', 'odddgg', '.....g'], ['.oog.', 'oddgg', '....g'], ['.og.', 'odgg', '...g']];
  const eat = (size: number, y: number, ears = 0): Pose => p({ head: [15, 6 + y], hf: [23, 11], hb: [21, 12], elbowF: [0, 1], elbowB: [0, 1] }, { ears, bits: [bit(carrot[size]!, keys, 'handFront', -2, -3)] });
  const munch = (size: number, ears = 0): Step[] => times(3, [eat(size, 0, ears), 80], [eat(size, 1), 80]);
  return loop([p({}), 500], [p({}, { ears: 1 }), 100], [p({}), 100], [p({}, { ears: 1 }), 100], [p(OUT), 400], [eat(0, 0), 350], ...munch(0), ...munch(1, 1), ...munch(2), ...munch(3, 1), [p({}, { shut: true }), 350]);
}

// Shifty: a look over the shoulder, a creep forward, another look.
function fox(): Anim {
  const back = (tail: number, shut = false): Pose => p({ ...OUT, hf: [20, 17], hb: [14, 18] }, { headFlip: true, tail, shut });
  const creep = (n: number, tail: number): Pose => p({ chest: [18, 13], hip: [15, 20], head: [20, 9], hf: [23, 15 + n], hb: [21, 16 - n], ff: [19, G - (n ? 2 : 0)], fb: [12, G - (n ? 0 : 1)], elbowF: [0, 1], elbowB: [0, 1] }, { tail });
  return loop([p({}, { tail: 0 }), 500], [p(OUT, { tail: 1 }), 400], [back(1), 550], [back(-1, true), 120], [back(-1), 400], ...times(3, [creep(1, 1), 210], [creep(0, -1), 210]), [back(0), 420]);
}

// Scratches its belly, then a yawn with both arms up.
function bear(): Anim {
  const scratch = (hf: XY): Pose => p({ ...OUT, hf, elbowF: [1, 0.6] });
  const yawn = (h: number, mouth: string[]): Pose => p({ chest: [16, 11], head: [16, 6], hf: [24, h], hb: [8, h], ff: [19, G], fb: [13, G], elbowF: [1, 0], elbowB: [-1, 0] }, { shut: true, bits: [bit(mouth, { k: 'ink', t: 'pink' }, 'head', 2, 2)] });
  return loop(
    [p({}), 600], [p(OUT), 500], ...times(4, [scratch([19, 15]), 120], [scratch([20, 18]), 120]), [p(OUT, { shut: true }), 350],
    [yawn(9, ['k']), 180], [yawn(5, ['kk', 'tt']), 220], [yawn(4, ['kkk', 'ktt']), 900], [yawn(9, ['kk']), 200], [p(OUT, { shut: true }), 300],
  );
}

// Sits down with a stick of bamboo and gets through it.
function panda(): Anim {
  const keys: Bitmap['keys'] = { g: 'grass', l: 'good', d: 'grassD' };
  const bamboo = (len: number): PoseBit => bit(['llg.', '..gl', '..g.', '..d.', '..gl', '..g.', '..g.', '..d.', '..g.'].slice(9 - len), keys, 'handFront', -3, -len + 2);
  const sit = (hf: XY, len: number, nod: number, shut = false): Pose => p({
    chest: [14, 17], hip: [13, 25], head: [15, 12 + nod], hf, hb: [18, 22], ff: [24, G], fb: [21, G],
    elbowF: [0, 1], elbowB: [0, 1], kneeF: [0.4, -1], kneeB: [0.4, -1],
  }, { bits: [bamboo(len)], shut });
  const bite = (len: number): Step[] => [[sit([23, 17], len, 0), 220], [sit([22, 15], len, 0), 160], ...times(3, [sit([23, 20], len - 1, 1), 130], [sit([23, 20], len - 1, 0), 130])];
  return loop([sit([23, 20], 9, 0), 600], [sit([23, 20], 9, 0, true), 130], [sit([23, 20], 9, 0), 300], ...bite(9), ...bite(8), ...bite(7), [sit([23, 20], 6, 0, true), 400]);
}

// Nose down for a snuffle about, curly tail wriggling.
function pig(): Anim {
  const down = (x: number, y: number, tail: number): Pose => p({
    chest: [18, 16], hip: [13, 20], head: [21 + x, 17 + y], hf: [20, 24], hb: [17, 24], ff: [16, G], fb: [11, G], elbowF: [-1, 0.5], elbowB: [-1, 0.5],
  }, { tail });
  const half = p({ chest: [17, 13], hip: [15, 19], head: [20, 10], hf: [20, 21], hb: [15, 21] });
  return loop([p({}), 600], [p(OUT), 450], [half, 110], ...times(3, [down(0, 0, 1), 130], [down(1, 1, -1), 130], [down(2, 0, 1), 130], [down(1, 1, -1), 130]), [half, 110], [p({}, { shut: true, tail: 1 }), 220], [p({}, { shut: true, tail: -1 }), 220], [p({}), 300]);
}

// Squats, eyes a fly, and has it.
function frog(): Anim {
  const fly = (dx: number, dy: number, flap: boolean): PoseBit => bit(flap ? ['w.w', '.s.'] : ['...', 'wsw'], { w: 'mist', s: 'silver' }, 'head', dx, dy);
  const squat = (bits: PoseBit[], y = 0, shut = false): Pose => p({
    chest: [14, 17 + y], hip: [13, 23], head: [15, 12 + y], hf: [19, 25], hb: [13, 26], ff: [16, G], fb: [11, G],
    elbowF: [1, 0.5], elbowB: [1, 0.5], kneeF: [1, -0.6], kneeB: [1, -0.6],
  }, { bits, shut });
  const path: XY[] = [[10, -10], [8, -8], [10, -6], [12, -8], [11, -4], [9, -5], [11, -2], [12, 0]];
  const tongue = (len: number): PoseBit => bit(['t'.repeat(len)], { t: 'pink' }, 'head', 4, 1);
  return loop(
    [squat([]), 700], [squat([], 1), 450], [squat([], 0, true), 130], ...path.map(([x, y], i): Step => [squat([fly(x, y, i % 2 === 0)], i >> 2 & 1), 110]),
    [squat([fly(12, 0, true)]), 200], [squat([tongue(9), fly(12, 0, false)]), 120], [squat([tongue(5), fly(8, 0, false)]), 70], [squat([], 1, true), 260], [squat([], 0, true), 200], [squat([], 1, true), 200],
  );
}

// Tucks its bill under a wing to preen, then shakes its tail out.
function duck(): Anim {
  const preen = (y: number): Pose => p({ chest: [16, 12], head: [14, 9 + y], hf: [19, 19], hb: [8, 15], elbowB: [-1, 0] }, { headFlip: true, shut: true });
  const shake = (x: number): Pose => p({ chest: [16 + x, 12], hip: [16 - x, 19], hf: [21, 17], hb: [11, 17], elbowF: [1, 0], elbowB: [-1, 0] }, { tail: x * 2 });
  return loop([p({}), 600], [p({}, { shut: true }), 130], [p(OUT), 450], ...times(4, [preen(0), 140], [preen(1), 140]), [p(OUT), 200], ...times(5, [shake(1), 80], [shake(-1), 80]), [p({}), 300]);
}

// Waddles on the spot, flippers out.
function penguin(): Anim {
  const step = (x: number): Pose => p({
    chest: [16 + x, 11], hip: [16, 19], head: [16 + x * 2, 6], hf: [22 + x, 16 - x], hb: [10 + x, 16 + x],
    ff: [18, G - (x < 0 ? 2 : 0)], fb: [14, G - (x > 0 ? 2 : 0)], elbowF: [1, 0], elbowB: [-1, 0],
  });
  const mid = p({ hf: [22, 17], hb: [10, 17], elbowF: [1, 0], elbowB: [-1, 0] });
  return loop([p({}), 500], [p(OUT), 450], [p(OUT, { shut: true }), 130], ...times(4, [step(1), 210], [mid, 80], [step(-1), 210], [mid, 80]), [p({}, { headFlip: true }), 450]);
}

// Rubs its paws together over some plan.
function raccoon(): Anim {
  const rub = (n: number, extra: Extra = {}): Pose => p({
    chest: [17, 13], hip: [15, 20], head: [18, 8 + (n & 1)], hf: [23, n ? 14 : 17], hb: [23, n ? 17 : 14], elbowF: [0, 1], elbowB: [0, 1], ff: [18, G], fb: [12, G],
  }, extra);
  return loop([p({}), 550], [p({}, { ears: 1 }), 110], [p(OUT, { tail: 1 }), 450], ...times(4, [rub(0), 130], [rub(1), 130]), [rub(0, { shut: true, tail: 1 }), 380], ...times(3, [rub(1, { tail: 1 }), 110], [rub(0), 110]), [p(OUT), 250]);
}

// Scratches its head with one hand and its side with the other.
function monkey(): Anim {
  const at = (n: number, side: number): Pose => p({
    chest: [15 + side, 12], hip: [15, 19], head: [14 + side * 2, 7], armF: [[23, 9], n ? [18 + side, 2] : [16 + side, 1]], armB: [[8, 14], n ? [12, 16] : [12, 18]],
    ff: [19, G], fb: [11, G], kneeF: [1, 0], kneeB: [-1, 0],
  }, { tail: n ? 1 : -1 });
  const bout = (foot: number): Step[] => times(3, [at(0, foot), 100], [at(1, foot), 100]);
  return loop([p({}), 550], [p(OUT, { tail: 1 }), 450], [p({}, { shut: true }), 130], ...bout(0), ...bout(1), ...bout(0), [p(OUT), 350]);
}

// ---------------------------------------------------------------- the kitchen

// Tastes the soup off a ladle, thinks about it, approves.
function gus(): Anim {
  const ladle = bit(['....ss', 'ssssro', '....ss'], { s: 'silver', r: 'track', o: 'orange' }, 'handFront', -5, -2);
  const sip = (hf: XY, nod: number, shut = 0): Pose => p({ ...OUT, head: [16, 7 + nod - shut], hf, hb: [11, 18], elbowF: [1, 0.8], elbowB: [-1, 0.5] }, { bits: [ladle] });
  const nice = (y: number): Pose => p({ head: [16, 6 + (y > 12 ? 1 : 0)], hf: [23, y], elbowF: [0, 1] }, { bits: [bit(['s', 's', 'ss'], { s: 'skin1' }, 'handFront', -1, -3)] });
  return loop([p({}), 600], [p(OUT), 500], [sip([24, 17], 0), 300], [sip([24, 13], 0), 220], [sip([23, 11], 0), 500], ...times(2, [sip([23, 12], 1), 170], [sip([23, 12], 0), 170]), [sip([24, 17], 0), 220], ...times(2, [nice(12), 240], [nice(13), 160]), [nice(12), 400]);
}

// A pinch of salt from on high.
function rosa(): Anim {
  const salt = (n: number): PoseBit => bit([['.w.', '...', 'w..', '..w', '...', '.w.', '...', 'w.w'], ['...', 'w..', '..w', '...', '.w.', 'w..', '..w', '...']][n]!, { w: 'white' }, 'handFront', -1, 1);
  const shake = (n: number): Pose => p({ chest: [15, 11], head: [15, 6], hf: [24, 7 + n], hb: [11, 17], elbowF: [1, -0.4], elbowB: [-1, 0.5] }, { bits: [salt(n)] });
  const raise = p({ hf: [22, 12], elbowF: [1, 0.3], hb: [11, 17], elbowB: [-1, 0.5] });
  return loop([p({}), 700], [p(OUT), 500], [raise, 160], ...times(6, [shake(0), 130], [shake(1), 130]), [raise, 160], [p(OUT), 260]);
}

// Holds a tray up on his fingertips; the glass slides, and he saves it.
function waiter(): Anim {
  const tray = (glass: number, tip: number): PoseBit => {
    const g = (row: string): string => '.'.repeat(glass) + row + '.'.repeat(7 - glass);
    return bit([g('ww'), g('rr'), g('.w'), tip < 0 ? 'sss......' : tip > 0 ? '......sss' : '.........', tip < 0 ? '...ssssss' : tip > 0 ? 'ssssss...' : 'sssssssss'], { s: 'silver', w: 'ice', r: 'bad' }, 'handFront', -4, -6);
  };
  const at = (x: number, y: number, glass: number, tip: number, lean = 0): Pose => p({ chest: [15 + lean, 12], hip: [15, 20], head: [15 + lean, 7], hf: [23 + x, 11 + y], hb: [12, 18], ff: [18 + lean, G], fb: [12, G], elbowF: [0.4, 1], elbowB: [-1, 0.5] }, { bits: [tray(glass, tip)] });
  return loop([at(0, 0, 4, 0), 900], [at(0, 1, 4, 0), 500], [at(0, 0, 4, 1), 140], [at(1, 0, 5, 1), 130], [at(2, 0, 6, 1, 1), 160], [at(3, 0, 6, 0, 1), 200], [at(3, 0, 5, -1, 1), 140], [at(2, 0, 3, -1, 1), 140], [at(1, 0, 2, -1), 160], [at(0, 0, 2, 0), 160], [at(0, 0, 3, 1), 140], [at(0, 0, 4, 0), 600]);
}

// Takes an order down on her pad.
function waitress(): Anim {
  const pad = (n: number): PoseBit => bit(['wwww', n > 0 ? 'wkkw' : 'wwww', 'wwww', n > 1 ? 'wkkw' : 'wwww', 'wwww'], { w: 'white', k: 'lavender' }, 'handBack', 0, -4);
  const pencil = bit(['.y', 'y.', 'k.'], { y: 'yellow', k: 'ink' }, 'handFront', -1, -2);
  const write = (n: number, x: number): Pose => p({ ...OUT, head: [17, 7], hf: [23 + x, 14], hb: [20, 17], elbowF: [0.6, 1], elbowB: [0, 1] }, { bits: [pad(n), pencil] });
  const look = p({ head: [16, 6], hf: [24, 16], hb: [20, 17], elbowF: [0.5, 1], elbowB: [0, 1] }, { bits: [pad(2), pencil] });
  const line = (n: number): Step[] => times(3, [write(n, 0), 100], [write(n, 1), 100]);
  return loop([p({}), 550], [p(OUT), 450], [write(0, 0), 260], ...line(0), [write(1, 0), 320], ...line(1), [look, 750]);
}

// Tips its bun like a hat, twice.
function burger(): Anim {
  const tip = (ears: number, y: number): Pose => p({ ...OUT, head: [16, 7 + y], hf: [23, 6], elbowF: [1, 0.4] }, { ears });
  return loop([p({}), 600], [p(OUT), 450], [p({}, { shut: true }), 130], [p({}), 250], ...times(2, [tip(0, 0), 160], [tip(1, 0), 120], [tip(2, 1), 380], [tip(1, 0), 120]), [p(OUT), 300]);
}

// Its cheese drips, stretches and snaps back up.
function pizza(): Anim {
  const drip = (n: number): PoseBit[] => (n ? [bit(Array.from({ length: n }, (_, i) => (i === n - 1 ? 'yy' : 'y.')), { y: 'yellow' }, 'head', -4, 0)] : []);
  const at = (n: number, y = 0): Pose => p(y ? { chest: [16, 11 + y] } : {}, { bits: drip(n) });
  return loop([at(0), 700], [at(0, 1), 500], [at(1), 260], [at(2), 260], [at(3), 240], [at(5), 200], [at(7), 200], [at(9), 420], [at(4), 70], [at(0), 90], [p(OUT, { shut: true }), 160], [p({}), 290]);
}

// Sways its greens and touches its toes.
function carrot(): Anim {
  const bend = p({ chest: [20, 17], hip: [14, 20], head: [23, 19], hf: [23, 27], hb: [21, 27], ff: [17, G], fb: [12, G], elbowF: [0, 1], elbowB: [0, 1] });
  const half = p({ chest: [18, 13], hip: [15, 19], head: [20, 9], hf: [23, 18], hb: [21, 18] });
  const reach = p({ hf: [21, 4], hb: [12, 4], elbowF: [1, 0], elbowB: [-1, 0] }, { shut: true });
  return loop([p({}, { ears: 0 }), 500], ...times(3, [p({}, { ears: 1 }), 200], [p(OUT, { ears: -1 }), 200]), ...times(2, [reach, 360], [half, 110], [bend, 320], [half, 110]), [p({}), 270]);
}

// Shows you its muscles.
function broccoli(): Anim {
  const flex = (y: number, shut = false): Pose => p({ chest: [16, 11 + (y > 8 ? 1 : 0)], armF: [[22, 13], [22, y]], armB: [[10, 13], [10, y]], ff: [19, G], fb: [13, G] }, { shut });
  const one = (y: number): Pose => p({ chest: [16, 12], hip: [15, 20], armF: [[23, 14], [22, y]], hb: [11, 18], elbowB: [-1, 0.5], ff: [20, G], fb: [12, G], kneeF: [1, 0] });
  return loop([p({}), 600], [p(OUT), 450], ...times(3, [flex(8), 170], [flex(9, true), 170]), [p(OUT), 200], ...times(3, [one(8), 180], [one(9), 160]), [p({}, { shut: true }), 230]);
}

// A slow hula.
function pineapple(): Anim {
  const sway = (x: number, y: number): Pose => p({
    chest: [16 - x, 12], hip: [16 + x * 2, 19], head: [16 - x, 7], hf: [23, 13 + y], hb: [19, 15 - y], ff: [18, G], fb: [13, G], elbowF: [0, 1], elbowB: [0, 1], kneeF: [1, 0], kneeB: [1, 0],
  }, { ears: -x });
  return loop([p({}), 550], [p(OUT), 450], ...times(4, [sway(1, 1), 230], [sway(0, 0), 110], [sway(-1, -1), 230], [sway(0, 0), 110]), [p({}, { shut: true }), 310]);
}

// Feels the heat: hops from foot to foot, sizzling.
function egg(): Anim {
  const steam = (n: number): PoseBit => bit(n ? ['m....m', '.m..m.', 'm....m'] : ['.m..m.', 'm....m', '.m..m.'], { m: 'mist' }, 'head', -3, -8);
  const hot = (n: number): Pose => p({ chest: [16, 11], hip: [16, 18], hf: [22, n ? 12 : 15], hb: [10, n ? 15 : 12], ff: [18, G - (n ? 3 : 0)], fb: [14, G - (n ? 0 : 3)], elbowF: [1, 0.3], elbowB: [-1, 0.3] }, { bits: [steam(n)] });
  return loop([p({}), 650], [p(OUT), 500], [p({}, { shut: true }), 130], [p({}), 350], ...times(6, [hot(0), 110], [hot(1), 110]), [p(OUT, { shut: true }), 480]);
}

// Pats its tummy and sheds a few sprinkles.
function doughnut(): Anim {
  const fall = (n: number): PoseBit => bit([...Array.from({ length: n * 3 }, () => '.'), 't...y', '..w..'], { t: 'teal', y: 'yellow', w: 'white' }, 'head', 3, 3);
  const pat = (hf: XY, n: number): Pose => p({ ...OUT, hf, hb: [12, 18], elbowF: [1, 0.6] }, n < 5 ? { bits: [fall(n)] } : {});
  return loop([p({}), 700], [p(OUT), 450], ...times(2, [pat([19, 16], 5), 130], [pat([21, 17], 0), 130], [pat([19, 16], 1), 130], [pat([21, 17], 2), 130], [pat([19, 16], 3), 130], [pat([21, 17], 5), 200]), [p({}, { shut: true }), 200], [p({}), 210]);
}

// Blows a kiss.
function strawberry(): Anim {
  const heart = (x: number, y: number): PoseBit => bit(['p.p', 'ppp', '.p.'], { p: 'pink' }, 'head', x, y);
  const lips = p({ head: [16, 6], hf: [22, 9], elbowF: [0.5, 1] }, { shut: true });
  const blow = (bits: PoseBit[]): Pose => p({ chest: [16, 11], head: [17, 6], hf: [25, 12], elbowF: [0, 1], hb: [12, 18] }, { bits });
  return loop([p({}), 600], [p(OUT), 480], [lips, 420], [blow([heart(6, -1)]), 170], [blow([heart(7, -3)]), 170], [blow([heart(9, -4)]), 170], [blow([heart(10, -6)]), 260], [blow([]), 200], [p({}, { ears: 1 }), 170], [p({}, { ears: -1 }), 170], [p(OUT), 260]);
}

// The quiet part twice over: with twelve on screen, most should be standing still at any moment.
function settle(a: Anim): Anim {
  return { ...a, frames: [...a.frames.slice(0, 2), ...a.frames], ms: [...a.ms.slice(0, 2), ...a.ms] };
}

export const RESTS: Record<CharacterId, Anim> = {
  swimmer: settle(swimmer()), hockey: hockey(), curler: settle(curler()), skier: settle(skier()), rugby: settle(rugby()), footballer: settle(footballer()),
  archer: settle(archer()), batter: settle(batter()), cyclist: settle(cyclist()), sprinter: settle(sprinter()), tennis: tennis(), hoops: settle(hoops()),
  dog: settle(dog()), cat: settle(cat()), rabbit: settle(rabbit()), fox: settle(fox()), bear: settle(bear()), panda: settle(panda()),
  pig: settle(pig()), frog: settle(frog()), duck: settle(duck()), penguin: settle(penguin()), raccoon: settle(raccoon()), monkey: settle(monkey()),
  gus: settle(gus()), rosa: settle(rosa()), waiter: waiter(), waitress: settle(waitress()), burger: settle(burger()), pizza: settle(pizza()),
  carrot: settle(carrot()), broccoli: settle(broccoli()), pineapple: settle(pineapple()), egg: settle(egg()), doughnut: settle(doughnut()), strawberry: settle(strawberry()),
};
