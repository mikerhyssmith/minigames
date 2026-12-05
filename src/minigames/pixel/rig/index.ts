// The rig's public surface. Games import these from src/minigames/pixel (the
// kit index), which re-exports them.

export { drawCharacter, drawHead, animLength, resolveAnim, handAt, drawProp, type DrawCharacterOptions, type DrawPropOptions } from './render';
export { rotatePose, mirrorPose } from './geometry';
export { CHARACTER_DEFS, getCharacterDef } from '../characters';
export { WAVES } from './waves';
export { ANIMS } from './poses';
export type { View, Anim, AnimName, Pose, PropKind, CharacterDef } from './types';
