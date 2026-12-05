import type { CharacterDef } from '../rig/types';
import { WAVES } from '../rig/waves';

// Sprinter: white headband, team singlet with a race bib, short shorts, spikes.
export const SPRINTER: CharacterDef = {
  id: 'sprinter',
  head: {
    rows: [
      '...hhhhh..',
      '..hhhhhhh.',
      '.hhhhhhhh.',
      '.wwwwwwwww',
      '.hdssssss.',
      '.dsssskss.',
      '.dssssssss',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', w: 'snow', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headExtra: { bitmap: { rows: ['ww', '.w'], keys: { w: 'snow' } }, dx: -2, dy: 3 },
  skin: 'skin3',
  build: 'regular',
  torso: { along: [[0, 'teamMid']], pattern: 'bib', patternColour: 'snow' },
  upperArm: { along: [[0, 'skin3']] },
  lowerArm: { along: [[0, 'skin3']] },
  upperLeg: { along: [[0, 'teamDark'], [0.35, 'skin3']] },
  lowerLeg: { along: [[0, 'skin3']] },
  foot: { rows: ['wwww', 'gggg'], keys: { w: 'snow', g: 'gold' } },
  prop: 'none',
  wave: WAVES.sprinter,
};
