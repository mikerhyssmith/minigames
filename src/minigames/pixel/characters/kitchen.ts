// The kitchen: two chefs, a waiter, a waitress, and eight things off the menu that walk about on the same
// skeleton as everyone else. A food is one picture of its head without a face; the face goes on by view.

import type { CharacterId } from '../../../shared/characters';
import type { PalName } from '../palette';
import type { Bitmap, CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';
import { animal } from './animals';

type Keys = Bitmap['keys'];
type Id<T extends CharacterId> = Extract<CharacterId, T>;
type StaffId = Id<'gus' | 'rosa' | 'waiter' | 'waitress'>;
type FoodId = Id<'burger' | 'pizza' | 'carrot' | 'broccoli' | 'pineapple' | 'egg' | 'doughnut' | 'strawberry'>;

// ---------------------------------------------------------------- staff

const HAT_KEYS: Keys = { w: 'snow', v: 'snowShade' };
const HAT: Bitmap = { rows: ['..wwwwww..', '.wwwwwwwv.', 'wwwwwwwwwv'], keys: HAT_KEYS };
const TALL_HAT: Bitmap = { rows: ['..wwwwww..', '.wwwwwwwv.', '.wwwwwwwv.'], keys: HAT_KEYS };

// White jacket, neckerchief and cuffs in the team colour, dark checked trousers.
const CHEF = {
  tall: -2,
  torso: { along: [[0, 'teamMid'], [0.24, 'snow']], pattern: 'zip', patternColour: 'silver' },
  torsoBack: { along: [[0, 'teamMid'], [0.2, 'snow'], [0.75, 'teamDark'], [0.88, 'snow']] },
  torsoFront: { along: [[0, 'teamMid'], [0.24, 'snow']], pattern: 'sideStripe', patternColour: 'silver' },
  upperArm: { along: [[0, 'snow']] },
  lowerLeg: { along: [[0, 'teamDark']] },
  upperLeg: { along: [[0, 'teamMid']] }, // the apron
  foot: { rows: ['kkkk', 'cccc'], keys: { k: 'hairBlack', c: 'charcoal' } },
  prop: 'none',
} as const;

// Black waistcoat and white sleeves over a long apron in the team colour.
const WAITING = {
  torso: { along: [[0, 'teamLight'], [0.18, 'charcoal'], [0.85, 'teamMid']], pattern: 'zip', patternColour: 'snow' },
  torsoFront: { along: [[0, 'teamLight'], [0.18, 'charcoal'], [0.85, 'teamMid']], pattern: 'sideStripe', patternColour: 'snow' },
  torsoBack: { along: [[0, 'snow'], [0.12, 'charcoal'], [0.85, 'teamMid']] },
  upperArm: { along: [[0, 'snow']] },
  upperLeg: { along: [[0, 'teamMid']] },
  foot: { rows: ['kkkk', 'cccc'], keys: { k: 'hairBlack', c: 'charcoal' } },
  prop: 'none',
} as const;

const GUS: Keys = { w: 'snow', v: 'snowShade', t: 'teamMid', h: 'hairRed', s: 'skin1', d: 'skin1d', k: 'ink', p: 'piggy' };
const ROSA: Keys = { w: 'snow', v: 'snowShade', t: 'teamMid', h: 'hairBlack', s: 'skin3', d: 'skin3d', k: 'ink', r: 'bad', y: 'yellow' };
const WAITER: Keys = { h: 'hairBlack', H: 'charcoal', s: 'skin2', d: 'skin2d', k: 'ink' };
const WAITRESS: Keys = { h: 'hairBlond', H: 'gold', w: 'snow', t: 'teamMid', s: 'skin1', d: 'skin1d', k: 'ink', r: 'pink' };

export const STAFF: Record<StaffId, CharacterDef> = {
  // A big man with a big ginger moustache.
  gus: {
    ...CHEF, id: 'gus', skin: 'skin1', build: 'bulky',
    head: { rows: ['wwwwwwwwwv', '.wwwwwwwv.', '.tttttttt.', '.hhssssss.', '.hdssskss.', '.hdsssssss', '.ddpshhhhh', '..dshhhhh.', '..dsssss..', '...dddd...'], keys: GUS },
    headFront: { rows: ['wwwwwwwwwv', '.wwwwwwwv.', '.tttttttt.', '.hssssssh.', '.ssksskss.', '.spssssps.', '.hhhsshhh.', 'hh.hhhh.hh', '..dssssd..', '...dddd...'], keys: GUS },
    headBack: { rows: ['wwwwwwwwwv', '.wwwwwwwv.', '.tttttttt.', '.hhhhhhhh.', '.hhhhhhhh.', '.shhhhhhs.', '.shhhhhhs.', '..ssssss..', '..dddddd..', '...dddd...'], keys: GUS },
    headExtra: { bitmap: HAT, dx: 0, dy: -3 },
    lowerArm: { along: [[0, 'snow'], [0.45, 'teamMid'], [0.7, 'skin1']] },
    wave: WAVES.gus, rest: RESTS.gus,
  },
  // Dark hair in a bun, a tall straight hat, a gold earring.
  rosa: {
    ...CHEF, id: 'rosa', skin: 'skin3', build: 'slim',
    head: { rows: ['.wwwwwwwv.', '.wwwwwwwv.', '.tttttttt.', 'hhhhsssss.', 'hhhdsskss.', 'hhhdssssss', '.hhydssrr.', '..hdsssss.', '..dsssss..', '...dddd...'], keys: ROSA },
    headFront: { rows: ['.wwwwwwwv.', '.wwwwwwwv.', '.tttttttt.', '.hhsssshh.', '.hskssksh.', '.hssssssh.', '.yssrrssy.', '..ssssss..', '..dssssd..', '...dddd...'], keys: ROSA },
    headBack: { rows: ['.wwwwwwwv.', '.wwwwwwwv.', '.tttttttt.', '.hhhhhhhh.', '.hhhhhhhh.', '.hhkhhkhh.', '..hhkkhh..', '...hhhh...', '..dddddd..', '...dddd...'], keys: ROSA },
    headExtra: { bitmap: TALL_HAT, dx: 0, dy: -3 },
    lowerArm: { along: [[0, 'snow'], [0.45, 'teamMid'], [0.7, 'skin3']] },
    wave: WAVES.rosa, rest: RESTS.rosa,
  },
  // Slicked-back black hair and a thin moustache.
  waiter: {
    ...WAITING, id: 'waiter', skin: 'skin2', build: 'regular',
    head: { rows: ['...hhhhhh.', '..hhHHhhhh', '.hhHhhhhhh', '.hhhhhssh.', '.hhdsssss.', '.hdssskss.', '..dsssssss', '..dssskkk.', '..dsssss..', '...dddd...'], keys: WAITER },
    headFront: { rows: ['..hhhhhh..', '.hhHhhHhh.', '.hhhhhhhh.', '.hhssshhh.', '.hssssssh.', '.ssksskss.', '.ssssssss.', '..kksskk..', '..dssssd..', '...dddd...'], keys: WAITER },
    headBack: { rows: ['..hhhhhh..', '.hhHhhHhh.', '.hhhhhhhh.', '.hhhhhhhh.', '.hhhhhhhh.', '.shhhhhhs.', '.shhhhhhs.', '..ssssss..', '..dddddd..', '...dddd...'], keys: WAITER },
    lowerArm: { along: [[0, 'snow'], [0.75, 'skin2']] },
    lowerLeg: { along: [[0, 'teamDark'], [0.4, 'hairBlack']] },
    wave: WAVES.waiter, rest: RESTS.waiter,
  },
  // A blonde ponytail and a frilled cap.
  waitress: {
    ...WAITING, id: 'waitress', skin: 'skin1', build: 'slim',
    torso: { along: [[0, 'snow'], [0.18, 'teamMid']], pattern: 'zip', patternColour: 'snow' },
    torsoFront: { along: [[0, 'snow'], [0.18, 'teamMid']], pattern: 'sideStripe', patternColour: 'snow' },
    torsoBack: { along: [[0, 'snow'], [0.18, 'teamMid'], [0.7, 'snow'], [0.85, 'teamMid']] },
    upperLeg: { along: [[0, 'snow'], [0.8, 'teamMid']] },
    head: { rows: ['..hwwwwh..', '.hhttttwh.', '.hhhhhhhh.', '.hhhhhsss.', '.hhhdssss.', '.hhdsskss.', '.Hhdssssss', '..Hdssrrs.', '..dsssss..', '...dddd...'], keys: WAITRESS },
    headFront: { rows: ['..wwwwww..', '.wttttttw.', '.hhhhhhhh.', '.hhhhsshh.', '.hssssssh.', '.hskssksh.', '.hssssssh.', '..ssrrss..', '..dssssd..', '...dddd...'], keys: WAITRESS },
    headBack: { rows: ['..hhhhhh..', '.hwwwwwwh.', '.hhhhhhhh.', '.hhhtthhh.', '.hhhhhhhh.', '.hhhhhhhh.', '..HhhhhH..', '..ssHHss..', '..dddddd..', '...dddd...'], keys: WAITRESS },
    headExtra: { bitmap: { rows: ['.hh', 'hhh', 'hh.', 'Hh.', 'H..'], keys: WAITRESS }, dx: -3, dy: 2 },
    headExtraFront: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
    headExtraBack: { bitmap: { rows: ['hh', 'hh', 'hh', 'HH'], keys: WAITRESS }, dx: 4, dy: 4 },
    lowerArm: { along: [[0, 'skin1']] },
    lowerLeg: { along: [[0, 'hairBlack']] },
    wave: WAVES.waitress, rest: RESTS.waitress,
  },
};

// ---------------------------------------------------------------- food

interface Dish {
  build: CharacterDef['build'];
  limbs: PalName;
  shoes: PalName;
  keys: Keys;        // 'k' (ink) is the face
  rows: string[];    // 10 x 10, the same from every side
  top?: string[];    // what sticks up above it
  eyes: number;      // the row of the eyes, two tall
  side: readonly [number, number]; // the eyes' columns seen from the side; from in front they are 3 and 6
  mouth?: { row: number; side: number; front: number; w: number; hole?: boolean }; // a smile: `w` wide at `row`, a corner either side above; or a hole
}

const paint = (row: string, x: number, w: number): string => row.slice(0, x) + 'k'.repeat(w) + row.slice(x + w);

function food(id: FoodId, d: Dish): CharacterDef {
  const face = (view: 'side' | 'front', shut = false): string[] => {
    const [a, b] = view === 'side' ? d.side : [3, 6];
    return d.rows.map((row, y) => {
      let out = row;
      if (y === d.eyes + 1 || (y === d.eyes && !shut)) out = paint(paint(out, a, 1), b, 1);
      if (d.mouth) {
        const x = d.mouth[view];
        if (y === d.mouth.row) out = paint(out, x, d.mouth.w);
        if (y === d.mouth.row - 1) out = d.mouth.hole ? paint(out, x, d.mouth.w) : paint(paint(out, x - 1, 1), x + d.mouth.w, 1);
      }
      return out;
    });
  };
  const shut = face('side', true);
  return animal(id, {
    build: d.build, fur: d.limbs, paw: d.shoes, keys: d.keys,
    side: face('side'), front: face('front'), back: d.rows,
    shut: { [d.eyes]: shut[d.eyes]! },
    ...(d.top ? { ears: { side: d.top, front: d.top } } : {}),
  });
}

export const FOODS: Record<FoodId, CharacterDef> = {
  burger: food('burger', {
    build: 'bulky', limbs: 'wood', shoes: 'bad', keys: { b: 'wood', d: 'woodD', n: 'hairBlond', g: 'good', G: 'grass', y: 'yellow', p: 'hairBrown' },
    top: ['..bbbbbb..', '.bnbbbnbb.'],
    rows: ['bbbbnbbbbb', 'bbbbbbbbbb', 'bbbbbbbbbb', 'bbbbbbbbbb', 'gGgggGggGg', 'yyyyyyyyyy', 'pypppypppp', 'pppppppppp', 'bbbbbbbbbb', '.dddddddd.'],
    eyes: 1, side: [5, 8],
  }),
  pizza: food('pizza', {
    build: 'slim', limbs: 'hairBlond', shoes: 'track', keys: { c: 'dirt', d: 'woodD', y: 'yellow', r: 'bad', o: 'gold' },
    top: ['.cccccccc.', 'cccccccccc'],
    rows: ['dddddddddd', 'yyyyyyyyyy', 'yrryyyyyyy', '.rryyyyyy.', '.yyyyyyyy.', '.oyyyyyyo.', '..yyyyyr..', '..oyyyyo..', '...yyyy...', '....oo....'],
    eyes: 3, side: [5, 7], mouth: { row: 6, side: 5, front: 4, w: 2 },
  }),
  carrot: food('carrot', {
    build: 'slim', limbs: 'orange', shoes: 'grassD', keys: { o: 'orange', d: 'ballOrange', g: 'good', G: 'grass' },
    top: ['.g..G..g..', '.gG.g.Gg..', '..gGgGgG..'],
    rows: ['..oooooo..', '.oooooooo.', '.ddoooooo.', '.oooooooo.', '.oooooooo.', '..ooooood.', '..dooooo..', '...oooo...', '...dooo...', '....oo....'],
    eyes: 3, side: [5, 7], mouth: { row: 6, side: 5, front: 4, w: 2 },
  }),
  broccoli: food('broccoli', {
    build: 'regular', limbs: 'good', shoes: 'grassD', keys: { g: 'grass', G: 'grassD', l: 'good' },
    top: ['..gglggg..', '.glggggGg.'],
    rows: ['gggglggglg', 'glggggGggg', 'GggGgggggG', '.GGgGGgGG.', '..llllll..', '..llllll..', '..llllll..', '..llllll..', '..gllllg..', '...gggg...'],
    eyes: 5, side: [5, 7], mouth: { row: 8, side: 5, front: 4, w: 2 },
  }),
  pineapple: food('pineapple', {
    build: 'broad', limbs: 'yellow', shoes: 'woodD', keys: { y: 'yellow', d: 'gold', g: 'grass', G: 'grassD' },
    top: ['g..g..g..g', '.gGg.gGg..', '..gGggGg..'],
    rows: ['..yyyyyy..', '.ydyydyyd.', '.dyydyydy.', '.yyyyyyyy.', '.yyyyyyyy.', '.ydyydyyd.', '.dyyyyyyy.', '.yydyydyy.', '..dyydyy..', '...dddd...'],
    eyes: 3, side: [5, 7], mouth: { row: 6, side: 5, front: 4, w: 2 },
  }),
  egg: food('egg', {
    build: 'regular', limbs: 'snow', shoes: 'gold', keys: { w: 'snow', v: 'snowShade', y: 'yellow', o: 'gold' },
    top: ['...www....'],
    rows: ['.wwwwwwww.', 'wwwyyyywww', 'wwyyyyyyww', 'wwyyyyyyww', '.wyyyyyyww', 'wwyyyyyyw.', 'wwoyyyyoww', 'wwwooooww.', '.vwwwwwwv.', '..vv..vv..'],
    eyes: 3, side: [4, 7], mouth: { row: 6, side: 5, front: 4, w: 2 },
  }),
  doughnut: food('doughnut', {
    build: 'broad', limbs: 'pink', shoes: 'dirt', keys: { p: 'pink', u: 'dirt', d: 'dirtD', w: 'white', t: 'teal', y: 'yellow' },
    top: ['..pppppp..'],
    rows: ['.pwppptpp.', 'ppppppppyp', 'ptpppppppp', 'pppppppppp', 'pppuuuuppp', 'pypuuuuptp', 'pppuuuuppp', 'uwpuuuupwu', '.upptppyu.', '..uddddu..'],
    eyes: 2, side: [4, 8], mouth: { row: 6, side: 5, front: 4, w: 2, hole: true },
  }),
  strawberry: food('strawberry', {
    build: 'slim', limbs: 'bad', shoes: 'grass', keys: { r: 'bad', d: 'track', s: 'hairBlond', g: 'grass', G: 'grassD' },
    top: ['....G.....', '..g.G.gg..', '.gggGgggg.'],
    rows: ['rggrGgrggr', 'rrgrrrrgrr', 'rsrrrrrrsr', 'rrrrrrrrrr', 'rrrrrrrrrr', '.rsrrrrrr.', '.rrrrrrsr.', '..rrsrrr..', '...drrd...', '....dd....'],
    eyes: 3, side: [5, 8], mouth: { row: 6, side: 5, front: 4, w: 2 },
  }),
};
