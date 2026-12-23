import type { CharacterDef } from '../rig/types';
import { RESTS } from '../rig/rests';
import { WAVES } from '../rig/waves';

// Archer: top-knot under a team visor, team polo, leather arm guard, quiver at the hip.
export const ARCHER: CharacterDef = {
  id: 'archer',
  head: {
    rows: [
      '...hhhh...',
      '...hhhh...',
      '..hhhhhhh.',
      '.AAAAAAAAA',
      '.BBBBBBBBB',
      '.hdsssksss',
      '.hdssssss.',
      '..ssssmss.',
      '..dsssss..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', A: 'teamLight', B: 'teamMid', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink' },
  },
  headExtra: { bitmap: { rows: ['CCC', '.CC'], keys: { C: 'teamDark' } }, dx: 10, dy: 4 },
  headBack: {
    rows: [
      '...hhhh...',
      '...hhhh...',
      '..hhhhhh..',
      '.hhhhhhhh.',
      '.AAAAAAAA.',
      '.BBBBBBBB.',
      '..hhhhhh..',
      '..ssssss..',
      '..dddddd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', A: 'teamLight', B: 'teamMid', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink', C: 'teamDark' },
  },
  headFront: {
    rows: [
      '...hhhh...',
      '...hhhh...',
      '..hhhhhh..',
      '.AAAAAAAA.',
      '.BBBBBBBB.',
      '.CCCCCCCC.',
      '.ssksskss.',
      '..ssssss..',
      '..dssssd..',
      '...dddd...',
    ],
    keys: { h: 'hairBlack', A: 'teamLight', B: 'teamMid', s: 'skin3', d: 'skin3d', m: 'skin3d', k: 'ink', C: 'teamDark' },
  },
  headExtraBack: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  headExtraFront: { bitmap: { rows: ['.'], keys: {} }, dx: 0, dy: 0 },
  skin: 'skin3',
  build: 'regular',
  torso: { along: [[0, 'teamMid']] },
  upperArm: { along: [[0, 'teamMid'], [0.5, 'skin3']] },
  lowerArm: { along: [[0, 'skin3'], [0.25, 'leather'], [0.8, 'skin3']] },
  upperLeg: { along: [[0, 'charcoal']] },
  lowerLeg: { along: [[0, 'charcoal']] },
  foot: { rows: ['llll', 'dddd'], keys: { l: 'leather', d: 'woodD' } },
  back: {
    bitmap: {
      rows: ['.A.A', '..A.', 'llll', 'lddl', 'lddl', 'llll', 'ldl.'],
      keys: { A: 'snow', l: 'leather', d: 'woodD' },
    },
    dx: -5,
    dy: 3,
  },
  prop: 'bow',
  wave: WAVES.archer,
  rest: RESTS.archer,
};
