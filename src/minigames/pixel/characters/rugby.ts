import type { CharacterDef } from '../rig/types';
import { WAVES } from '../rig/waves';

// Rugby: black scrum cap, broad build, hooped team and white jersey, white shorts, hooped socks.
export const RUGBY: CharacterDef = {
  id: 'rugby',
  head: {
    rows: [
      '..hhhhhh..',
      '.hhchhchh.',
      'hhchhchhhh',
      'hhhhhhhhhh',
      '.hhssssss.',
      '.hhsssksss',
      '.hhsssssss',
      '..hssssmss',
      '..dsssssd.',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', c: 'charcoal', s: 'skin4', d: 'skin4d', m: 'skin4d', k: 'ink' },
  },
  skin: 'skin4',
  build: 'broad',
  torso: { along: [[0, 'teamMid']], pattern: 'hoops', patternColour: 'snow' },
  upperArm: { along: [[0, 'teamMid'], [0.25, 'snow'], [0.5, 'teamMid'], [0.75, 'snow']] },
  lowerArm: { along: [[0, 'teamMid'], [0.25, 'snow'], [0.5, 'teamMid'], [0.75, 'skin4']] },
  upperLeg: { along: [[0, 'snow'], [0.7, 'skin4']] },
  lowerLeg: { along: [[0, 'skin4'], [0.15, 'teamMid'], [0.4, 'snow'], [0.65, 'teamMid']] },
  foot: { rows: ['cccc', 'cccc'], keys: { c: 'charcoal' } },
  prop: 'rugbyBall',
  wave: WAVES.rugby,
};
