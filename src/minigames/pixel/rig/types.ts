// The character rig contract (docs/art.md, "Characters and the rig"). A pose
// is authored once, as joint positions, and drawn for every character from
// that character's data: head sprite, kit textures, build, feet, props.
//
// Frame: 32 x 32 art pixels, origin top-left, y down, the figure FACING RIGHT,
// standing on y = 30 (y = 31 is the shadow row). Mirroring for facing left is
// done by the renderer, never authored.
//
// Joint convention (builder B): a joint (x, y) is the pixel CORNER, the grid
// intersection at the top-left of pixel (x, y), so a 2 px limb through it covers
// pixels x-1 and x. The frame's centre line is x = 16. A planted foot has its
// ankle at y = 29: the 4 x 2 foot bitmap's top-left sits at (ankle.x - 1, ankle.y),
// so its sole is on row 30. The head's top-left is (head.x - 5, head.y - 5).
// Gear (`back`) and headExtra are placed by the offsets given on their fields.
// The renderer draws into a padded buffer, so limbs and props may leave the
// 32 x 32 frame; `tall` characters are drawn with everything above the feet
// raised by `tall` px and the legs stretched.

import type { CharacterId } from '../../../shared/characters';
import type { PalName } from '../palette';

export type XY = readonly [number, number]; // whole art pixels in the 32 x 32 frame

// ---------------------------------------------------------------- poses

// One limb: the middle joint (elbow or knee) and the end (hand or foot).
// Shoulders sit at `chest`, hips at `hip`.
export type Limb = readonly [mid: XY, end: XY];

// What a hand holds, drawn by the renderer. 'own' = the character's signature
// prop (CharacterDef.prop); a game passes another kind to give everyone the
// same tool (everyone draws a bow in Archery).
export type PropKind =
  | 'own' | 'none'
  | 'hockeyStick' | 'broom' | 'skiPoles' | 'rugbyBall' | 'football' | 'bow' | 'arrow'
  | 'bat' | 'baseball' | 'racket' | 'tennisBall' | 'basketball' | 'curlingStone'
  | 'puck'  // added by builder B: the hockey slapshot's puck, a free prop
  | 'gloves' | 'quiver' | 'trackBike' | 'derny' | 'startingBlocks'; // shared props (keeper gloves are both hands)

export interface PropPlacement {
  kind: PropKind;
  // The hand that holds it ('both' = gripped by both hands, anchored on the front hand).
  hand: 'front' | 'back' | 'both';
  // Direction the prop points from the anchor hand, in 16 steps: 0 = right, 4 = down, 8 = left, 12 = up.
  dir: number;
  // Drawn behind the body (back hand) or in front (front hand) unless set.
  layer?: 'behind' | 'front';
  // Free props (a ball in flight, an arrow loosed): drawn at this frame position instead of a hand.
  // `at` is the prop's anchor: its centre for balls and the puck, its tail (the nock) for an arrow.
  at?: XY;
  // Carried, not in use: the renderer uses the kind's rest placement (hand, direction, layer, and
  // the carrying arm's hand position), never pointed forward like a lance. `hand` and `dir` are ignored.
  rest?: boolean;
}

// A small drawing that belongs to one pose and not to a sport (a carrot, a drinks bottle, a tongue),
// placed from the centre of the head or from a hand, drawn over the figure and inside its outline.
export interface PoseBit {
  bitmap: Bitmap;
  from: 'head' | 'handFront' | 'handBack';
  dx: number;
  dy: number;
}

export interface Pose {
  head: XY;            // centre of the head sprite
  chest: XY;           // top of the torso, where the arms join
  hip: XY;             // bottom of the torso, where the legs join
  armFront: Limb;
  armBack: Limb;
  legFront: Limb;
  legBack: Limb;
  // Head sprite rotation in quarter turns, clockwise (1 = face down, for a swimmer lying flat).
  headTurn?: 0 | 1 | 2 | 3;
  props?: readonly PropPlacement[];
  // Side view only, for the resting animations (rig/rests.ts):
  headFlip?: boolean;  // looks back over the shoulder
  shut?: boolean;      // eyes shut (CharacterDef.shut; nothing happens without it)
  ears?: number;       // the ears (headExtra) moved by this many px
  tail?: number;       // the free end of the tail moved by this many px, its root staying put
  bits?: readonly PoseBit[];
  // The skis and the bike are fixed to the feet and drawn by the renderer when set.
  skis?: boolean;
  // Back view only: the hand-drawn ski body (rig/skiset.ts) replaces the joints' body; the joints still place the hands.
  skiSet?: 'tuck' | 'left' | 'right' | 'push' | 'fall';
  skiStep?: number; // the step of the ski set's snow spray or puff, stepped on game time
  bike?: { crank: number }; // crank angle in 8 steps; feet must sit on the pedals (renderer helper pedalFeet)
}

// A keyframe sequence. Frames are STEPPED (no tweening): frame i shows for ms[i].
export interface Anim {
  frames: readonly Pose[];
  ms: readonly number[];
  loop: boolean;       // false: holds the last frame after it ends
}

// Poses of the second wave (docs/art.md, "Pose list"). Some exist for the side view only, some for
// the back view, some for the NPC's front view; `resolveAnim` picks by view.
export type ExtraAnimName =
  | 'dip' | 'stumble' | 'carryRun' | 'carryIdle' | 'batStance' | 'pitchWindup' | 'skiPushOff' | 'pedalSprint'
  | 'sidestepLeft' | 'sidestepRight' | 'tackled' | 'getUp' | 'tryDive'
  | 'keeperSet' | 'keeperDiveLow' | 'keeperDiveMid' | 'keeperDiveHigh' | 'keeperJump' | 'keeperDown'
  | 'skiFall' | 'defendSet' | 'tackleLunge' | 'kickRunUp' | 'catcherCrouch';

export type View = 'side' | 'back' | 'front';

// Every pose the rig must provide. Game builders ask for these by name.
export type AnimName =
  | 'idle' | 'run' | 'sprintSet' | 'sprintStart' | 'throw' | 'pitch' | 'batSwing' | 'kick'
  | 'bowDraw' | 'bowHold' | 'bowRelease' | 'skiTuck' | 'skiLeanLeft' | 'skiLeanRight'
  | 'pedal' | 'curlDeliver' | 'sweep' | 'catch' | 'carry' | 'cheer' | 'slump' | 'fall'
  | 'swim' | 'skate' | 'dribble' | 'serve' | 'jumpShot' | 'pass'
  | 'bikeIdle' | 'bikeArmsUp' | 'bikeSlump'  // cycling: on the bike (a mounted cyclist uses them for idle, cheer, slump)
  | 'sprintMarks'
  | ExtraAnimName
  | 'wave'             // resolves to the character's own signature wave (CharacterDef.wave)
  | 'rest';            // what it does while it waits (CharacterDef.rest); the plain idle from behind or in front

// ---------------------------------------------------------------- characters

// A small bitmap as data: one string per row, one character per pixel, '.' is transparent.
// Keys map to palette names, or to the team ramp: 'A' = team light, 'B' = team mid, 'C' = team dark.
export interface Bitmap {
  rows: readonly string[];
  keys: Readonly<Record<string, PalName | 'teamLight' | 'teamMid' | 'teamDark'>>;
}

// A strip texture for a limb or the torso: how the colour changes along it (u, from the
// joint nearest the body) and across it (v, from the front edge). Sampled per pixel, so a
// limb at any angle keeps its sleeve line, hoops or stripes.
export interface StripTexture {
  // Colour per step along the strip, as fractions of its length: [[0, 'teamMid'], [0.5, 'skin1']]
  // = sleeve to halfway, then skin. Overlays (stripes, numbers) are optional extras below.
  along: readonly (readonly [from: number, colour: PalName | 'teamLight' | 'teamMid' | 'teamDark'])[];
  // Optional pattern across the width, used by the torso: 'hoops' = horizontal bands every 2 px,
  // 'pinstripe' = 1 px lines along, 'bib' = white patch with a 3x3 number, 'number' = number only.
  pattern?: 'hoops' | 'pinstripe' | 'sideStripe' | 'bib' | 'number' | 'zip';
  patternColour?: PalName | 'teamLight' | 'teamMid' | 'teamDark';
  // 'bib' / 'number': the shirt number to draw, one digit 0 to 9 (a 3 x 3 glyph). Default 7.
  number?: number;
}

export interface CharacterDef {
  id: CharacterId | 'npc';
  // 10 x 10 head, facing right, with its headgear (cap, helmet and cage, goggles, toque).
  head: Bitmap;
  // Hair or headgear that sticks out beyond the 10 x 10 (a ponytail, a pompom, a cap bill),
  // drawn at an offset from the head's top-left. Optional.
  headExtra?: { bitmap: Bitmap; dx: number; dy: number };
  // The head seen from behind and from the front (docs/art.md, "Views"): the same 10 x 10, and
  // extras placed like `headExtra`. Missing ones fall back to the side head.
  headBack?: Bitmap;
  headFront?: Bitmap;
  headExtraBack?: { bitmap: Bitmap; dx: number; dy: number };
  headExtraFront?: { bitmap: Bitmap; dx: number; dy: number };
  skin: 'skin1' | 'skin2' | 'skin3' | 'skin4';
  build: 'slim' | 'regular' | 'broad' | 'bulky'; // limb width 2,2,3,3; torso width 5,6,7,8
  // Hands (and paws) where the skin is not a person's: animals.
  fur?: PalName;
  tall?: -2 | 0 | 1 | 2; // extra leg length in px (basketball 2; animals -2, which leaves room for ears)
  // A tail, placed from the hip joint: behind the legs from the side, over the shorts from behind.
  // Side: the bitmap's top-left is at (hip.x + dx, hip.y + dy). Back: centred on the hip, at hip.y + backDy.
  tail?: { bitmap: Bitmap; dx: number; dy: number; back?: Bitmap; backDy?: number };
  torso: StripTexture;
  // The torso from behind and from the front (number, hoops, bib, crest). Missing: `torso`.
  torsoBack?: StripTexture;
  torsoFront?: StripTexture;
  // The skier stays on skis and the cyclist on the bike in idle, cheer, slump and wave.
  mount?: 'skis' | 'bike';
  upperArm: StripTexture;
  lowerArm: StripTexture;
  upperLeg: StripTexture;
  lowerLeg: StripTexture;
  // Footwear: 4 x 2 (facing right), placed with its heel at the foot joint.
  foot: Bitmap;
  // Gear worn on the body: drawn after the torso. Optional.
  // quiver, number on the back. The bitmap's top-left is at (chest.x + dx, chest.y + dy); it is
  // not rotated with the torso. Authored facing right, so a back item has a negative dx.
  back?: { bitmap: Bitmap; dx: number; dy: number };
  prop: PropKind;       // signature prop, shown by 'own'
  wave: Anim;           // the signature wave, built from the shared poses plus the own prop
  rest: Anim;           // the resting animation, for the character screen and the lobby (rig/rests.ts)
  // The head (and ears, where the eyes are up there) with the eyes shut.
  shut?: { head: Bitmap; extra?: Bitmap };
  idle?: Anim;          // an own idle if the shared one does not read (sprinter bouncing on toes)
}
