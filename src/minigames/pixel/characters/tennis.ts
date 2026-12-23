import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Tennis: white visor, white polo with team trim, wristbands, racket.
export const TENNIS: CharacterDef = {
  id: 'tennis',
  head: {
    rows: [
      '..rrrrrr..',
      '.rrrrrrrr.',
      '.rrrrrrrrr',
      '.wwwwwwwww',
      '.zzzzzzzzz',
      '.rdsssksss',
      '.rdssssss.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { r: 'hairBrown', w: 'white', z: 'silver', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  headExtra: { bitmap: { rows: ['wwwww', '.zzzz'], keys: { w: 'white', z: 'silver' } }, dx: 9, dy: 3 },
  headBack: {
    rows: [
      '..rrrrrr..',
      '.rrrrrrrr.',
      '.rrrrrrrr.',
      '.wwwwwwww.',
      '.rrrrrrrr.',
      '.rrrrrrrr.',
      '..rrrrrr..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { r: 'hairBrown', w: 'white', z: 'silver', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  headFront: {
    rows: [
      '..rrrrrr..',
      '.rrrrrrrr.',
      '.rrrrrrrr.',
      '.wwwwwwww.',
      'wwwwwwwwww',
      '.dddddddd.',
      '.ssksskss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { r: 'hairBrown', w: 'white', z: 'silver', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  torsoBack: { along: [[0, 'snow']] },
  headExtraBack: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  headExtraFront: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  skin: 'skin2',
  build: 'slim',
  torso: { along: [[0, 'teamMid'], [0.12, 'snow']] },
  upperArm: { along: [[0, 'snow'], [0.5, 'teamMid'], [0.65, 'skin2']] },
  lowerArm: { along: [[0, 'skin2'], [0.7, 'snow']] },
  upperLeg: { along: [[0, 'snow'], [0.55, 'skin2']] },
  lowerLeg: { along: [[0, 'skin2'], [0.7, 'snow']] },
  foot: { rows: ['wwww', 'vvvv'], keys: { w: 'snow', v: 'snowShade' } },
  prop: 'racket',
  wave: WAVES.tennis,
  rest: RESTS.tennis,
};
