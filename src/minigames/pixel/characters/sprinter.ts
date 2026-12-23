import type { CharacterDef, Pose } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Bouncing on the toes: frame 2 is up on the toes, one px higher, knees slightly bent.
const BOUNCE_DOWN: Pose = {
  head: [16, 6], chest: [16, 11], hip: [16, 19],
  armFront: [[18, 15], [18, 18]], armBack: [[14, 15], [14, 18]],
  legFront: [[18, 24], [18, 29]], legBack: [[14, 24], [14, 29]],
};
const BOUNCE_UP: Pose = {
  head: [16, 5], chest: [16, 10], hip: [16, 18],
  armFront: [[19, 14], [19, 17]], armBack: [[13, 14], [13, 17]],
  legFront: [[18, 23], [18, 28]], legBack: [[14, 23], [14, 28]],
};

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
  headBack: {
    rows: [
      '...hhhh...',
      '..hhhhhh..',
      '.hhhhhhhh.',
      '.wwwwwwww.',
      '.hhhhhhhh.',
      '.hhhhhhhh.',
      '..hhhhhh..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', w: 'snow', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headFront: {
    rows: [
      '...hhhh...',
      '..hhhhhh..',
      '.hhhhhhhh.',
      '.wwwwwwww.',
      '.ssssssss.',
      '.ssksskss.',
      '.ssssssss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', w: 'snow', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headExtraBack: { bitmap: { rows: ['ww', '.w'], keys: { w: 'snow' } }, dx: 4, dy: 4 },
  torsoBack: { along: [[0, 'teamMid']], pattern: 'bib', patternColour: 'ink', number: 5 },
  torsoFront: { along: [[0, 'teamMid']], pattern: 'bib', patternColour: 'ink', number: 5 },
  headExtraFront: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  skin: 'skin3',
  build: 'regular',
  torso: { along: [[0, 'teamMid']], pattern: 'bib', patternColour: 'ink', number: 5 },
  upperArm: { along: [[0, 'skin3']] },
  lowerArm: { along: [[0, 'skin3']] },
  upperLeg: { along: [[0, 'teamDark'], [0.45, 'skin3']] },
  lowerLeg: { along: [[0, 'skin3']] },
  foot: { rows: ['yyyy', 'zyzy'], keys: { y: 'yellow', z: 'silver' } },
  prop: 'none',
  wave: WAVES.sprinter,
  rest: RESTS.sprinter,
  idle: { frames: [BOUNCE_DOWN, BOUNCE_UP], ms: [260, 260], loop: true },
};
