import type { CharacterDef } from '../rig/types';
import { WAVES } from '../rig/waves';

// Slugger: team cap with a bill, white pinstripe jersey, white pants, team socks, bat.
export const BATTER: CharacterDef = {
  id: 'batter',
  head: {
    rows: [
      '..BBBBBB..',
      '.BBAABBBB.',
      '.BAABBBBBB',
      '.BBBBBBBBC',
      '.hdsssssss',
      '.hdsssksss',
      '.hdssssss.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', h: 'hairBlack', s: 'skin1', d: 'skin1d', m: 'skin1d', k: 'ink' },
  },
  headExtra: { bitmap: { rows: ['CCCC', '.CCC'], keys: { C: 'teamDark' } }, dx: 9, dy: 3 },
  skin: 'skin1',
  build: 'regular',
  torso: { along: [[0, 'snow']], pattern: 'pinstripe', patternColour: 'teamMid' },
  upperArm: { along: [[0, 'snow'], [0.8, 'teamMid']] },
  lowerArm: { along: [[0, 'snow'], [0.55, 'skin1']] },
  upperLeg: { along: [[0, 'snow']] },
  lowerLeg: { along: [[0, 'snow'], [0.45, 'teamMid']] },
  foot: { rows: ['cccc', 'zzzz'], keys: { c: 'charcoal', z: 'silver' } },
  prop: 'bat',
  wave: WAVES.batter,
};
