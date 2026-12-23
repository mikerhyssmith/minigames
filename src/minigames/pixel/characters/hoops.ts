import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Hoops: tall, flat-top hair with a team headband, numbered tank top, long baggy shorts, high-tops.
export const HOOPS: CharacterDef = {
  id: 'hoops',
  head: {
    rows: [
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.BBBBBBBBB',
      '.hdssssss.',
      '.dsssskss.',
      '.dssssssss',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', B: 'teamMid', s: 'skin4', d: 'skin4d', m: 'skin4d', k: 'ink' },
  },
  headExtra: { bitmap: { rows: ['..hhhh..', '.hhhhhh.', 'hhhhhhhh'], keys: { h: 'hairBlack' } }, dx: 1, dy: -3 },
  headBack: {
    rows: [
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.BBBBBBBB.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '..ssssss..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', B: 'teamMid', s: 'skin4', d: 'skin4d', m: 'skin4d', k: 'ink' },
  },
  headFront: {
    rows: [
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '.BBBBBBBB.',
      '.ssssssss.',
      '.ssksskss.',
      '.ssssssss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', B: 'teamMid', s: 'skin4', d: 'skin4d', m: 'skin4d', k: 'ink' },
  },
  headExtraBack: { bitmap: { rows: ['..hhhh..', '.hhhhhh.', 'hhhhhhhh'], keys: { h: 'hairBlack' } }, dx: 1, dy: -3 },
  headExtraFront: { bitmap: { rows: ['..hhhh..', '.hhhhhh.', 'hhhhhhhh'], keys: { h: 'hairBlack' } }, dx: 1, dy: -3 },
  torsoBack: { along: [[0, 'teamMid']], pattern: 'number', patternColour: 'snow', number: 8 },
  skin: 'skin4',
  build: 'slim',
  tall: 2,
  torso: { along: [[0, 'teamMid']], pattern: 'number', patternColour: 'snow', number: 8 },
  upperArm: { along: [[0, 'skin4']] },
  lowerArm: { along: [[0, 'skin4']] },
  upperLeg: { along: [[0, 'teamMid']] },
  lowerLeg: { along: [[0, 'teamMid'], [0.25, 'skin4'], [0.55, 'snow']] },
  foot: { rows: ['BBBB', 'wwww'], keys: { B: 'teamMid', w: 'snow' } },
  prop: 'basketball',
  wave: WAVES.hoops,
  rest: RESTS.hoops,
};
