import type { CharacterDef } from '../rig/types';
import { WAVES } from '../rig/waves';

// Cyclist: team aero helmet with a tail, dark glasses, team skinsuit with a white side stripe.
export const CYCLIST: CharacterDef = {
  id: 'cyclist',
  head: {
    rows: [
      '..BBBBBB..',
      '.BAAABBBB.',
      'BBBBBBBBBB',
      'BBBBBBBBBC',
      '.CCCCCCCC.',
      '.dkzkkkkk.',
      '.dssssssss',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { B: 'teamMid', A: 'teamLight', C: 'teamDark', k: 'ink', z: 'steel', s: 'skin4', d: 'skin4d', m: 'skin4d' },
  },
  headExtra: {
    bitmap: { rows: ['.BBB', 'BBBC', '.BCC', '..CC'], keys: { B: 'teamMid', C: 'teamDark' } },
    dx: -4,
    dy: 2,
  },
  skin: 'skin4',
  mount: 'bike',
  build: 'slim',
  torso: { along: [[0, 'teamMid']], pattern: 'sideStripe', patternColour: 'snow' },
  upperArm: { along: [[0, 'teamMid']] },
  lowerArm: { along: [[0, 'teamMid'], [0.75, 'charcoal']] },
  upperLeg: { along: [[0, 'teamMid']] },
  lowerLeg: { along: [[0, 'teamMid'], [0.6, 'skin4']] },
  foot: { rows: ['wBww', 'zzzz'], keys: { w: 'snow', B: 'teamMid', z: 'silver' } },
  prop: 'none',
  wave: WAVES.cyclist,
};
