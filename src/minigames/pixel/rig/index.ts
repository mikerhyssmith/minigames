// The rig's public surface. Games import these from src/minigames/pixel (the
// kit index), which re-exports them.

export { drawCharacter, drawHead, animLength, resolveAnim, type DrawCharacterOptions } from './render';
export { CHARACTER_DEFS, getCharacterDef } from '../characters';
export { WAVES } from './waves';
export { ANIMS } from './poses';
export type { Anim, AnimName, Pose, PropKind, CharacterDef } from './types';
