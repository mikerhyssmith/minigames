import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Swimmer: team swim cap, yellow goggles, team racer suit, bare arms and legs.
export const SWIMMER: CharacterDef = {
  id: 'swimmer',
  head: {
    rows: [
      '...BBBB...',
      '..BAABBB..',
      '.BAABBBBB.',
      '.BBBBBBBBC',
      '.CCCCCCCC.',
      '.CYYYYYYY.',
      '.CYwYYYYY.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', Y: 'yellow', w: 'white', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  headBack: {
    rows: [
      '...BBBB...',
      '..BAABBB..',
      '.BAABBBBB.',
      '.BBBBBBBB.',
      '.CCCCCCCC.',
      '.CCCCCCCC.',
      '..ssssss..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', Y: 'yellow', w: 'white', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  headFront: {
    rows: [
      '...BBBB...',
      '..BAABBB..',
      '.BAABBBBB.',
      '.BBBBBBBB.',
      '.CCCCCCCC.',
      'CYYYssYYYC',
      '.YwYssYYY.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', Y: 'yellow', w: 'white', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  skin: 'skin1',
  build: 'regular',
  torso: { along: [[0, 'teamMid']] },
  upperArm: { along: [[0, 'skin1']] },
  lowerArm: { along: [[0, 'skin1']] },
  upperLeg: { along: [[0, 'teamMid'], [0.45, 'skin1']] },
  lowerLeg: { along: [[0, 'skin1']] },
  foot: { rows: ['ssss', 'dddd'], keys: { s: 'skin1', d: 'skin1d' } },
  prop: 'none',
  wave: WAVES.swimmer,
  rest: RESTS.swimmer,
};
