import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Curler: team toque with a white pompom, team jacket, black trousers, broom.
export const CURLER: CharacterDef = {
  id: 'curler',
  head: {
    rows: [
      '..BBBBBB..',
      '.BABABABB.',
      '.BBBBBBBBB',
      '.AAAAAAAAA',
      '.ACACACAC.',
      '.rdsssksss',
      '.rdssssss.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', r: 'hairBrown', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headExtra: {
    bitmap: { rows: ['.ww.', 'wwww', 'wwwz', '.zz.'], keys: { w: 'snow', z: 'silver' } },
    dx: 3,
    dy: -4,
  },
  headBack: {
    rows: [
      '..BBBBBB..',
      '.BABABABB.',
      '.BBBBBBBB.',
      '.AAAAAAAA.',
      '.ACACACAC.',
      '.rrrrrrrr.',
      '..rrrrrr..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', r: 'hairBrown', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headFront: {
    rows: [
      '..BBBBBB..',
      '.BABABABB.',
      '.BBBBBBBB.',
      '.AAAAAAAA.',
      '.ACACACAC.',
      '.ssksskss.',
      '.ssssssss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', r: 'hairBrown', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headExtraBack: {
    bitmap: { rows: ['.ww.', 'wwww', 'wwwz', '.zz.'], keys: { w: 'snow', z: 'silver' } },
    dx: 3,
    dy: -4,
  },
  headExtraFront: {
    bitmap: { rows: ['.ww.', 'wwww', 'wwwz', '.zz.'], keys: { w: 'snow', z: 'silver' } },
    dx: 3,
    dy: -4,
  },
  skin: 'skin3',
  build: 'regular',
  torso: { along: [[0, 'teamMid']], pattern: 'zip', patternColour: 'snow' },
  upperArm: { along: [[0, 'teamMid']] },
  lowerArm: { along: [[0, 'teamMid'], [0.7, 'charcoal']] },
  upperLeg: { along: [[0, 'charcoal']] },
  lowerLeg: { along: [[0, 'charcoal']] },
  foot: { rows: ['zzzz', 'wwww'], keys: { z: 'silver', w: 'snow' } },
  prop: 'broom',
  wave: WAVES.curler,
  rest: RESTS.curler,
};
