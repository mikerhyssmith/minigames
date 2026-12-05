// The minigame kit: everything a canvas game needs except its own rules,
// input mapping and drawing. Import from here.

export { mountGame, setKitClock, AFTERGLOW_MS, type Game, type Kit, type Frame } from './game';
export { type Arena } from './arena';
export { toPx, PX_W, PX_H } from '../pixel/canvas';
export { drawGestureHint, type GestureId } from '../pixel/hand';
export { type InputHandlers } from './input';
export { ARENA_W, ARENA_H, clamp, type Point } from './geometry';
export { STEP_MS, type Phase } from './session';
export { PALETTE, FONT, mix, lighten, darken, rgba } from './colour';
export { fillBackground, fillRoundRect, roundRectPath, drawAvatar, drawGhostAvatar, drawText, drawHud, fitSize, type TextOpts } from './draw';
export { GhostBook, GHOST_TAG, GHOST_DELAY_MS, GHOST_INTERVAL_MS, GHOST_SILENCE_MS, type Ghosts, type KitGhostPose } from './ghosts';
export {
  ResultBook, rankRows, ordinal, rivalStripText, rivalStripParts, drawRivalStrip, STRIP_H,
  type Direction, type PlayerResult, type ResultSpec, type StandingRow, type RivalRow, type RankedRow, type RivalStripOpts,
} from './sports';
export { mountSportsStage, type SportsStageOptions, type SportsStageDebug } from './sports-stage';
