// The pixel kit. Import from here, never from its files.

export * from './palette';
export { PX_W, PX_H, toPx, createPixelCanvas, choosePixelScale, WHOLE_SCALE_MIN, makeCanvas, type PixelCanvas, type PixelLayout } from './canvas';
export { rect, line, circle, dither, shadow } from './shapes';
export { sprite, drawSprite, spriteColours, resolveKey, type Sprite, type SpriteOpts } from './sprite';
export { text, textWidth, textHeight, type TextOpts } from './text';
export { CELL_W, CELL_H, GLYPH_W, GLYPH_H, GLYPHS, ICON, hasGlyph } from './font';
export { panel, button, bar, tag, nameTag, inkOn, type PanelOpts, type ButtonOpts, type Box } from './ui';
export { drawGestureHint, hintHeight, DEFAULT_HINT_SCALE, gestureFrame, gestureLength, GESTURES, GESTURE_CAPTIONS, HINT_EXTENT, type GestureId, type GestureFrame, type HandState } from './hand';
export { frameAt, blink, popStep } from './anim';
// The rig (builder B): characters, animation lengths for named or bare anims.
export {
  drawCharacter, drawHead, drawProp, handAt, rotatePose, animLength, CHARACTER_DEFS, getCharacterDef,
  type DrawCharacterOptions, type DrawPropOptions, type View, type AnimName, type PropKind,
} from './rig';
