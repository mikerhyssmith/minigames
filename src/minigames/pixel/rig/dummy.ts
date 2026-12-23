// A plain test character: the rig's own, so the renderer can be checked (and
// the registry has something to fall back on) before, or without, the twelve
// real ones. Not one of the twelve; never shown in a game.

import type { CharacterDef } from './types';
import { ANIMS } from './poses';

export const DUMMY: CharacterDef = {
  id: 'swimmer', // the id is irrelevant; the dummy is looked up by fallback
  head: {
    rows: [
      '..AAAAAA..',
      '.AAAAAAAA.',
      '.AAAAAAAAB',
      '.HSSSSSSSS',
      '.HSSSSSESS',
      '.HSSSSSESS',
      '.HSSSSSSSD',
      '..DSSSSSS.',
      '..DDSSSSD.',
      '...DDDDD..',
    ],
    keys: { A: 'teamMid', B: 'teamDark', S: 'skin1', D: 'skin1d', H: 'hairBrown', E: 'ink' },
  },
  skin: 'skin1',
  build: 'regular',
  torso: { along: [[0, 'teamMid'], [0.8, 'white']] },
  upperArm: { along: [[0, 'teamMid'], [0.6, 'skin1']] },
  lowerArm: { along: [[0, 'skin1']] },
  upperLeg: { along: [[0, 'charcoal'], [0.7, 'skin1']] },
  lowerLeg: { along: [[0, 'skin1'], [0.55, 'white']] },
  foot: { rows: ['WWWK', 'KKKK'], keys: { W: 'white', K: 'charcoal' } },
  prop: 'none',
  wave: ANIMS.idle,
  rest: ANIMS.idle,
};
