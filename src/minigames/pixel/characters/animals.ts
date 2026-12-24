// The twelve animals. They stand and move on the athletes' skeleton, in a team jersey and shorts, so they
// can play every game; what tells them apart at 30 px is the head, the fur and the tail. Short legs
// (tall: -2) leave room in the frame for ears.

import type { CharacterId } from '../../../shared/characters';
import type { PalName } from '../palette';
import type { Bitmap, CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

type Keys = Bitmap['keys'];
type AnimalId = Extract<CharacterId, 'dog' | 'cat' | 'rabbit' | 'fox' | 'bear' | 'panda' | 'pig' | 'frog' | 'duck' | 'penguin' | 'raccoon' | 'monkey'>;

interface Look {
  build: CharacterDef['build'];
  fur: PalName;       // arms and legs
  paw: PalName;
  keys: Keys;         // for every bitmap below; f and d are the fur and its shade
  side: string[];     // 10 x 10, facing right
  front: string[];
  back: string[];
  // The rows of `side` that change when the eyes are shut.
  shut: Record<number, string>;
  shutEars?: string[];
  // Rows above the head (ears), 10 wide, their foot on the head's top row.
  ears?: { side: string[]; front: string[]; back?: string[] };
  tail?: { side: string[]; dx: number; dy: number; back: string[]; backDy: number };
}

// Also makes the food (kitchen.ts): whatever has a head, coloured limbs and perhaps something on top.
export function animal(id: CharacterId, l: Look): CharacterDef {
  const keys: Keys = { k: 'ink', w: 'snow', ...l.keys };
  const bm = (rows: string[]): Bitmap => ({ rows, keys });
  const above = (rows: string[] | undefined): CharacterDef['headExtra'] => (rows ? { bitmap: bm(rows), dx: 0, dy: -rows.length } : undefined);
  return {
    id,
    head: bm(l.side),
    headFront: bm(l.front),
    headBack: bm(l.back),
    headExtra: above(l.ears?.side),
    headExtraFront: above(l.ears?.front),
    headExtraBack: above(l.ears?.back ?? l.ears?.front),
    skin: 'skin1',
    fur: l.fur,
    build: l.build,
    tall: -2,
    torso: { along: [[0, 'teamMid']] },
    upperArm: { along: [[0, 'teamMid'], [0.6, l.fur]] },
    lowerArm: { along: [[0, l.fur]] },
    upperLeg: { along: [[0, 'teamDark'], [0.7, l.fur]] },
    lowerLeg: { along: [[0, l.fur]] },
    foot: { rows: ['ffff', 'pppp'], keys: { f: l.fur, p: l.paw } },
    ...(l.tail ? { tail: { bitmap: bm(l.tail.side), dx: l.tail.dx, dy: l.tail.dy, back: bm(l.tail.back), backDy: l.tail.backDy } } : {}),
    prop: 'none',
    wave: WAVES[id],
    rest: RESTS[id],
    shut: {
      head: bm(l.side.map((row, i) => l.shut[i] ?? row)),
      ...(l.ears && l.shutEars ? { extra: bm(l.shutEars) } : {}),
    },
  };
}

export const ANIMALS: Record<AnimalId, CharacterDef> = {
  // Floppy brown ears and a long snout.
  dog: animal('dog', {
    shut: { 2: '.ddfffddf.' },
    build: 'regular', fur: 'wood', paw: 'woodD', keys: { f: 'wood', d: 'hairBrown' },
    side: ['..ffffff..', '.ffffffff.', '.ddffffff.', 'ddddffkff.', 'ddddfffwww', 'dddffwwwkk', 'dddffwwwww', '.ddffwwww.', '..ffffw...', '...fff....'],
    front: ['..ffffff..', '.ffffffff.', 'ddffffffdd', 'ddffffffdd', 'ddfkffkfdd', 'ddffwwffdd', 'ddfwkkwfdd', '.dfwwwwfd.', '..fwwwwf..', '...wwww...'],
    back: ['..ffffff..', '.ffffffff.', 'ddffffffdd', 'ddffffffdd', 'ddffffffdd', 'ddffffffdd', 'ddffffffdd', '.dffffffd.', '..ffffff..', '...ffff...'],
    tail: { side: ['ff...', '.ff..', '..ff.', '...ff'], dx: -7, dy: -4, back: ['..f', '.ff', '.ff', 'ff.'], backDy: -3 },
  }),
  // A black and white cat: pointed ears, green eyes, a long tail held up.
  cat: animal('cat', {
    shut: { 3: '.ffffffff.', 4: '.fffffeef.' },
    build: 'slim', fur: 'charcoal', paw: 'snow', keys: { f: 'charcoal', d: 'hairBlack', e: 'piggy', g: 'good' },
    side: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.fffffggf.', '.fffffgkf.', '.ffffwwwwe', '.fffwwwww.', '..fffwwww.', '...fffw...', '...ffff...'],
    front: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.fggffggf.', '.fgkffkgf.', '.fffwwfff.', '.ffweewff.', '..fwwwwf..', '..fwwwwf..', '...ffff...'],
    back: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..ffffff..', '...ffff...'],
    ears: { side: ['..f....f..', '..ff..fef.'], front: ['.f......f.', '.fe....ef.'], back: ['.f......f.', '.ff....ff.'] },
    tail: { side: ['w....', 'ff...', 'ff...', 'ff...', '.ff..', '..fff'], dx: -7, dy: -7, back: ['..w', '..f', '..f', '.ff', 'ff.', 'f..'], backDy: -6 },
  }),
  // Two tall ears, pink inside, and a cotton tail.
  rabbit: animal('rabbit', {
    shut: { 4: '.dffffffd.', 5: '.dffffddfe' },
    build: 'slim', fur: 'snow', paw: 'silver', keys: { f: 'snow', d: 'snowShade', e: 'piggy' },
    side: ['..dff.ff..', '..dffff...', '..ffffff..', '.dfffffff.', '.dffffkff.', '.dffffkffe', '.dfffeffff', '..ffffffw.', '..dfffff..', '...ddd....'],
    front: ['.fef..fef.', '..ff..ff..', '..ffffff..', '.ffffffff.', '.fkffffkf.', '.fkffffkf.', '.effeeffe.', '..ffffff..', '..dfkkfd..', '...dffd...'],
    back: ['.fff..fff.', '..ff..ff..', '..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    ears: { side: ['..df.ff...', '..df.fe...', '..dffff...'], front: ['.ff....ff.', '.fef..fef.', '.fef..fef.'], back: ['.ff....ff.', '.fff..fff.', '.fff..fff.'] },
    tail: { side: ['.ww', 'www', '.ww'], dx: -6, dy: -1, back: ['.ww.', 'wwww', 'wwww', '.ww.'], backDy: -2 },
  }),
  // Orange, white cheeks, black ear tips, a sharp nose and a thick white-tipped tail.
  fox: animal('fox', {
    shut: { 3: '.dfffddff.' },
    build: 'regular', fur: 'ballOrange', paw: 'hairBlack', keys: { f: 'ballOrange', d: 'trackD' },
    side: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.dffffkff.', '.dfffffff.', '.dffffffff', '.dwwwwfffk', '..wwwwwww.', '...wwww...', '...www....'],
    front: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.fkffffkf.', '.wwffffww.', '.wwwffwww.', '..wwffww..', '...wkkw...', '....ww....'],
    back: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    ears: { side: ['..k...k...', '..ff..ff..'], front: ['.k......k.', '.ff....ff.'] },
    tail: { side: ['ww.....', 'wff....', '.ffff..', '..fffff', '...fff.'], dx: -8, dy: -2, back: ['.ff.', 'ffff', 'ffff', 'ffff', '.ww.'], backDy: 0 },
  }),
  // Big, dark brown, round ears and a pale muzzle.
  bear: animal('bear', {
    shut: { 3: '.dfffddff.' },
    build: 'bulky', fur: 'leather', paw: 'hairBrown', keys: { f: 'leather', d: 'hairBrown', m: 'wood' },
    side: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.dffffkff.', '.dffffffm.', '.dfffmmmkk', '.dfffmmmmm', '..dffmmmm.', '..ddffff..', '...dddd...'],
    front: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.fkffffkf.', '.ffmmmmff.', '.ffmkkmff.', '..fmmmmf..', '..ffffff..', '...dddd...'],
    back: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    ears: { side: ['.ff..ff...', '.fdf.fdf..'], front: ['.ff....ff.', 'ffd....dff'], back: ['.ff....ff.', 'fff....fff'] },
    tail: { side: ['ff', 'ff'], dx: -6, dy: 0, back: ['.ff.', 'ffff'], backDy: -1 },
  }),
  // White, with black ears, eye patches, arms and legs.
  panda: animal('panda', {
    shut: { 4: '.dfffbbbf.' },
    build: 'broad', fur: 'charcoal', paw: 'hairBlack', keys: { f: 'snow', d: 'snowShade', b: 'charcoal' },
    side: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.dfffbbff.', '.dfffbwbf.', '.dfffbbffk', '.dffffffff', '..dffffff.', '..ddffff..', '...dddd...'],
    front: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.fbbffbbf.', '.fbwffwbf.', '.fbbffbbf.', '.fffkkfff.', '..ffffff..', '..dffffd..', '...dddd...'],
    back: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    ears: { side: ['.bb..bb...', '.bbb.bbb..'], front: ['.bb....bb.', 'bbb....bbb'] },
    tail: { side: ['ff', 'ff'], dx: -6, dy: 0, back: ['.ff.', 'ffff'], backDy: -1 },
  }),
  // Pink, a flat snout and a curly tail.
  pig: animal('pig', {
    shut: { 3: '.ffffddff.' },
    build: 'broad', fur: 'piggy', paw: 'leather', keys: { f: 'piggy', d: 'piggyD' },
    side: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.fffffkff.', '.ffffffddd', '.ffffffdkd', '.ffffffdkd', '..fffffddd', '..ffffff..', '...ffff...'],
    front: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.fkffffkf.', '.ffffffff.', '.fddddddf.', '.fdkddkdf.', '..dddddd..', '..ffffff..', '...ffff...'],
    back: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..ffffff..', '...dddd...'],
    ears: { side: ['.dd..dd...', '.ddf.fdd..'], front: ['dd......dd', 'ddf....fdd'], back: ['ff......ff', 'fff....fff'] },
    tail: { side: ['.dd.', 'd..d', '.dd.', 'd...'], dx: -7, dy: -3, back: ['.dd.', 'd..d', '.dd.'], backDy: -1 },
  }),
  // Green, eyes on top of its head, a very wide mouth.
  frog: animal('frog', {
    shut: {}, shutEars: ['....ffff..', '....dddd..'],
    build: 'slim', fur: 'grass', paw: 'grassD', keys: { f: 'grass', d: 'grassD', m: 'good' },
    side: ['..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', 'ffffffffff', 'fffdkkkkkk', 'fffmmmmmmm', '.fmmmmmmm.', '..mmmmmm..', '...mmmm...'],
    front: ['.ffffffff.', '.ffffffff.', 'ffffffffff', 'ffffffffff', 'fkffffffkf', 'ffkkkkkkff', 'fmmmmmmmmf', '.mmmmmmmm.', '..mmmmmm..', '...mmmm...'],
    back: ['.ffffffff.', '.ffffffff.', 'ffffffffff', 'fdffffffdf', 'ffffffffff', 'ffdffffdff', 'ffffffffff', '.ffffffff.', '..ffffff..', '...dddd...'],
    ears: { side: ['....fwww..', '....fwkw..'], front: ['.www..www.', '.wkk..kkw.'], back: ['.fff..fff.', '.fff..fff.'] },
  }),
  // Yellow, an orange bill and a tuft.
  duck: animal('duck', {
    shut: { 3: '..fffddff.' },
    build: 'slim', fur: 'yellow', paw: 'orange', keys: { f: 'yellow', d: 'gold', o: 'orange', O: 'ballOrange' },
    side: ['...fffff..', '..fffffff.', '..fffffff.', '..ffffkff.', '..fffffooo', '..ffffoooo', '..fffffOOO', '..dfffff..', '...dfff...', '...dfff...'],
    front: ['...ffff...', '..ffffff..', '.ffffffff.', '.fkffffkf.', '.ffffffff.', '.ffoooof..', '.foooooof.', '..fOOOOf..', '...ffff...', '...ffff...'],
    back: ['...ffff...', '..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '...dffd...', '...dffd...'],
    ears: { side: ['...f.f....', '....ff....'], front: ['...f.f....', '....ff....'] },
    tail: { side: ['ff...', '.fff.', '..fff'], dx: -7, dy: -3, back: ['f.f.f', '.fff.', '.fff.'], backDy: -2 },
  }),
  // Blue-black, a white face and an orange beak.
  penguin: animal('penguin', {
    shut: { 4: '.fffwddww.' },
    build: 'broad', fur: 'waterD', paw: 'orange', keys: { f: 'waterD', d: 'navy', o: 'orange' },
    side: ['...ffff...', '..ffffff..', '.ffffffff.', '.ffffwwwf.', '.fffwwkww.', '.fffwwwooo', '.fffwwwoo.', '..ffwwww..', '..fffwww..', '...ffff...'],
    front: ['...ffff...', '..ffffff..', '.ffffffff.', '.fwwffwwf.', '.wkwwwwkw.', '.wwwoowww.', '.fwwoowwf.', '..fwwwwf..', '..ffwwff..', '...ffff...'],
    back: ['...ffff...', '..ffffff..', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..ffffff..', '...ffff...'],
    tail: { side: ['.ff', 'fff'], dx: -6, dy: 1, back: ['.ff.', 'ffff'], backDy: 1 },
  }),
  // Grey, with a black mask and a ringed tail.
  raccoon: animal('raccoon', {
    shut: { 4: '.fbbbbbbb.' },
    build: 'regular', fur: 'silver', paw: 'charcoal', keys: { f: 'silver', d: 'steel', b: 'hairBlack' },
    side: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffwwww.', '.fbbbbwbb.', '.fbbbbbbbk', '.dffwwwwww', '..dfwwww..', '..ddfff...', '...ddd....'],
    front: ['.ffffffff.', '.ffffffff.', '.fffddfff.', '.wwwffwww.', '.bbwbbwbb.', '.bbbbbbbb.', '.fwwkkwwf.', '..wwwwww..', '..ffwwff..', '...dddd...'],
    back: ['.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    ears: { side: ['..w...w...', '.fdf.fdf..'], front: ['.ww....ww.', '.fdf..fdf.'], back: ['.ww....ww.', '.fff..fff.'] },
    tail: { side: ['bb......', 'bff.....', '.fbb....', '..bff...', '...fbb..', '....bff.'], dx: -9, dy: -4, back: ['.ff.', 'bbbb', 'ffff', 'bbbb', 'ffff', '.bb.'], backDy: 0 },
  }),
  // Brown, a pale face, big round ears at the sides and a long curled tail.
  monkey: animal('monkey', {
    shut: { 3: '.ffffsSSs.' },
    build: 'slim', fur: 'dirtD', paw: 'skin2', keys: { f: 'dirtD', d: 'hairBrown', s: 'skin2', S: 'skin2d' },
    side: ['..ffffff..', '.ffffffff.', '.fffffsss.', '.fffffsks.', '.fssffsss.', '.fsSfsssss', '.fssfsssSS', '..fffsssss', '..dfffss..', '...ddd....'],
    front: ['..ffffff..', '.ffffffff.', '.ffsffsff.', 'ssssssssss', 'sSfkssksSs', 'ssssssssss', '.fssSSssf.', '..ssssss..', '..fssssf..', '...dddd...'],
    back: ['..ffffff..', '.ffffffff.', '.ffffffff.', 'ssffffffss', 'ssffffffss', 'ssffffffss', '.ffffffff.', '..ffffff..', '..dffffd..', '...dddd...'],
    tail: { side: ['.ff....', 'f..f...', '...f...', '..ff...', '..f....', '..fffff'], dx: -9, dy: -4, back: ['ff..', '..f.', '..f.', '.ff.', '.f..'], backDy: -3 },
  }),
};
