import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Skier: white helmet, big orange goggles, bulky team ski jacket, dark pants, boots.
export const SKIER: CharacterDef = {
  id: 'skier',
  head: {
    rows: [
      '..wwwwww..',
      '.wWwwwwww.',
      '.wwwwwwwww',
      '.vvvvvvvvv',
      '.vkoYooooo',
      '.dkooooooo',
      '.dkgggggg.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { w: 'snow', W: 'white', v: 'snowShade', k: 'ink', o: 'orange', Y: 'yellow', g: 'gold', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  headBack: {
    rows: [
      '..wwwwww..',
      '.wWwwwwww.',
      '.wwwwwwww.',
      '.wwwwwwww.',
      '.vvvvvvvv.',
      '.oooooooo.',
      '.vvvvvvvv.',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { w: 'snow', W: 'white', v: 'snowShade', k: 'ink', o: 'orange', Y: 'yellow', g: 'gold', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  headFront: {
    rows: [
      '..wwwwww..',
      '.wWwwwwww.',
      '.wwwwwwww.',
      '.vvvvvvvv.',
      '.kooooook.',
      '.kokookok.',
      '.kggggggk.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { w: 'snow', W: 'white', v: 'snowShade', k: 'ink', o: 'orange', Y: 'yellow', g: 'gold', s: 'skin1', d: 'skin1d', m: 'skin1d' },
  },
  torsoBack: { along: [[0, 'teamMid']], pattern: 'number', patternColour: 'snow', number: 2 },
  skin: 'skin1',
  mount: 'skis',
  build: 'bulky',
  torso: { along: [[0, 'teamMid']], pattern: 'zip', patternColour: 'teamDark' },
  upperArm: { along: [[0, 'teamMid']] },
  lowerArm: { along: [[0, 'teamMid'], [0.7, 'charcoal']] },
  upperLeg: { along: [[0, 'charcoal']] },
  lowerLeg: { along: [[0, 'charcoal']] },
  foot: { rows: ['cccc', 'zzzz'], keys: { c: 'charcoal', z: 'silver' } },
  prop: 'skiPoles',
  wave: WAVES.skier,
  rest: RESTS.skier,
};
