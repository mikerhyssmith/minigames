// Each character's signature wave (docs/art.md, "Characters and the rig"),
// built from the shared poses plus the 'own' prop. STUBS for now: every wave
// is a two-frame idle until builder B's real ones land. Character files import
// their wave from here: `wave: WAVES.swimmer`.

import type { CharacterId } from '../../../shared/characters';
import type { Anim, Pose } from './types';

const STAND: Pose = {
  head: [16, 6],
  chest: [16, 11],
  hip: [16, 19],
  armFront: [[18, 15], [18, 19]],
  armBack: [[14, 15], [14, 19]],
  legFront: [[18, 24], [18, 29]],
  legBack: [[14, 24], [14, 29]],
  props: [{ kind: 'own', hand: 'front', dir: 4 }],
};

const STUB: Anim = { frames: [STAND, STAND], ms: [500, 500], loop: true };

export const WAVES: Record<CharacterId, Anim> = {
  swimmer: STUB,
  hockey: STUB,
  curler: STUB,
  skier: STUB,
  rugby: STUB,
  footballer: STUB,
  archer: STUB,
  batter: STUB,
  cyclist: STUB,
  sprinter: STUB,
  tennis: STUB,
  hoops: STUB,
};
