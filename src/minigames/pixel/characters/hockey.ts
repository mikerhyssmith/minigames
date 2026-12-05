import type { CharacterDef } from '../rig/types';
import { WAVES } from '../rig/waves';

// Hockey: caged helmet, bulky team jersey with white sleeve stripes, black pants, skates.
export const HOCKEY: CharacterDef = {
  id: 'hockey',
  head: {
    rows: [
      '.hhhhhhhh.',
      'hhHHhhhhhh',
      'hHhhhhhhhh',
      'hhhhhhhhhh',
      'hdsssbsssb',
      'hdsssbksbs',
      '.dsssbsssb',
      '.bbbbbbbbb',
      '..dsssbsb.',
      '...bbbbb..',
    ],
    keys: { h: 'teamMid', H: 'teamLight', b: 'silver', s: 'skin2', d: 'skin2d', k: 'ink' },
  },
  skin: 'skin2',
  build: 'bulky',
  torso: { along: [[0, 'teamMid'], [0.82, 'snow'], [0.92, 'teamMid']] },
  upperArm: { along: [[0, 'teamMid'], [0.45, 'snow'], [0.65, 'teamMid']] },
  lowerArm: { along: [[0, 'teamMid'], [0.6, 'charcoal']] },
  upperLeg: { along: [[0, 'charcoal']] },
  lowerLeg: { along: [[0, 'charcoal']] },
  foot: { rows: ['cccc', 'zzzz'], keys: { c: 'charcoal', z: 'silver' } },
  prop: 'hockeyStick',
  wave: WAVES.hockey,
};
