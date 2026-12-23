import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Striker: blond ponytail, numbered team jersey, black shorts, team socks, cleats.
export const FOOTBALLER: CharacterDef = {
  id: 'footballer',
  head: {
    rows: [
      '..yyyyyy..',
      '.yyGyyyyy.',
      '.yyyyyyyyy',
      '.yyyssssss',
      '.ydssssss.',
      '.dsssskss.',
      '.dssssssss',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { y: 'hairBlond', G: 'gold', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  headExtra: {
    bitmap: {
      rows: ['..BB', '.yyy', 'yyyy', 'yyyG', 'yyG.', 'yyG.', '.yG.', '..G.'],
      keys: { B: 'teamMid', y: 'hairBlond', G: 'gold' },
    },
    dx: -3,
    dy: 1,
  },
  headBack: {
    rows: [
      '..yyyyyy..',
      '.yyGyyyyy.',
      '.yyyyyyyy.',
      '.yyyyyyyy.',
      '.yyyyyyyy.',
      '.yyyyyyyy.',
      '..yyyyyy..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { y: 'hairBlond', G: 'gold', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  headFront: {
    rows: [
      '..yyyyyy..',
      '.yyGyyyyy.',
      '.yyyyyyyy.',
      '.yyyyyyyy.',
      '.yssssssy.',
      '.ssksskss.',
      '.ssssssss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { y: 'hairBlond', G: 'gold', s: 'skin2', d: 'skin2d', m: 'skin2d', k: 'ink' },
  },
  headExtraBack: { bitmap: { rows: ['.BB.', '.yy.', 'yyyy', 'yyyG', '.yG.', '.yG.', '..G.'], keys: { B: 'teamMid', y: 'hairBlond', G: 'gold' } }, dx: 3, dy: 2 },
  torsoBack: { along: [[0, 'teamMid']], pattern: 'number', patternColour: 'snow', number: 9 },
  headExtraFront: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  skin: 'skin2',
  build: 'slim',
  torso: { along: [[0, 'teamMid']], pattern: 'number', patternColour: 'snow', number: 9 },
  upperArm: { along: [[0, 'teamMid'], [0.5, 'skin2']] },
  lowerArm: { along: [[0, 'skin2']] },
  upperLeg: { along: [[0, 'charcoal'], [0.55, 'skin2']] },
  lowerLeg: { along: [[0, 'teamMid']] },
  foot: { rows: ['wwww', 'cccc'], keys: { w: 'snow', c: 'charcoal' } },
  prop: 'football',
  wave: WAVES.footballer,
  rest: RESTS.footballer,
};
