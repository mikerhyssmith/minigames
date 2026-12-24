# Art bible

The look of the sports collection: pixel art, played straight. Clean
competitive sport, bright kit on a dark night-stadium ground, chunky readable
shapes. All-ages, not childish: no faces pulling jokes, no cartoon sweat drops.
The drama comes from motion: a run cycle, a swing, a fall.

This file is the target for everyone drawing anything. If something here is
wrong for your game, ask; do not quietly diverge.

## The pixel grid

One **art pixel** (px) is the unit of all art. Nothing is drawn smaller than
one px, nothing sits between px, and nothing is scaled by a fraction of a px.

| Surface | Grid (px) | Notes |
|---|---|---|
| Phone arena | 180 x 320 | 1 px = 2 logical units of the existing 360 x 640 arena. Game logic, input and ghost messages stay in logical units; only drawing is in px. `toPx(v) = Math.round(v / 2)`. |
| Phone shell (DOM) | 180 wide | `--px` = the arena's px size in CSS px. |
| Stage | 320 x 180 | 4 CSS px per px at 1280 x 720, 6 at 1920 x 1080. `--px` set by the stage from the window. |

### Scaling: crisp on every screen

- Art is drawn on a canvas of the grid's own size (180 x 320 for a game), which CSS enlarges
  (`image-rendering: pixelated`). Never copy it to a full-size canvas: filling a phone's three million pixels
  every frame emptied everyone's battery at the family party (2026-12-24). See "Battery".
  This is what keeps every game at one pixel density: a game cannot draw a
  half-px line even by accident.
- The copy uses the largest **whole number of device pixels** per px that
  fits. A 390 x 844 phone at DPR 3 gets 6 device px per px (2 CSS px); a
  320 x 568 phone at DPR 2 gets 3 device px per px (1.5 CSS px). The rest is
  letterbox in `night`.
- Only if a whole-number scale would leave the arena under 80% of the size
  that fits does the copy use a fractional scale (still nearest-neighbour, so
  some px are one device pixel wider than others; never blurred).
- DOM pieces (the shell, the stage) follow the same rule through `--px`, and
  any `<canvas>` or `<img>` of art carries `image-rendering: pixelated`, has a
  CSS size that is a whole multiple of its pixel size, and is never resized by
  `transform: scale()` with a fraction. CSS animation of art moves by whole
  `--px` steps (`steps()` timing), not smoothly.
- Never: `filter: blur`, CSS gradients, `border-radius` on art, box shadows
  with blur, smooth canvas `arc`/`ellipse` (use the kit's `circle`), canvas
  text with a system font, `globalAlpha` on art (the shadow ellipse is the one
  exception).

## Palette

`src/minigames/pixel/palette.ts` (`PAL`) is the palette. It keeps the theme's
night-sky UI colours (`night`, `navy`, `indigo`, `mist`, the accents) and adds
skin, hair, kit neutrals and venue materials (ice, snow, water, grass, track,
dirt, road, sky, wood). Every pixel is a `PAL` colour or a shade of a player's
**team ramp**.

- **The player's colour is their team colour.** `teamRamp(colour)` gives three
  flat shades (light, mid, dark). Characters wear it on the main kit piece
  (jersey, suit, cap); name tags, bars and markers use `mid`. Nothing else in
  a scene uses the player colours, so a player is always findable by colour.
- **Two tones per material, light from the top left.** A base and a shadow;
  one highlight px where it helps (a helmet glint). Back limbs and the far
  side of a body use the shadow tone automatically.
- **No gradients.** Where a sky or water needs a change of tone, use bands, or
  a 2 x 2 checker dither between two `PAL` colours (`dither`).
- **Dimmed is not translucent either.** Something inactive (a leaderboard row
  without a result yet, an away player) uses `mist` or `lavender` text, a
  `navy` panel instead of `indigo`, and its head drawn with `ghost: true`.
- **Ghosts are dithered, not translucent.** Alpha blending mixes a rival's
  colour with the ground (a red kit over grass turns olive), so a pixel game
  draws another player with `ghost: true`: every other pixel of the figure,
  in a checkerboard fixed to the sprite (it does not shimmer as the figure
  moves), in true colours, with the 1 px `ink` outline kept solid so a
  ghost in white kit still shows on snow. **At most six ghost figures at once**: a game
  shows the six that matter (nearest, or most recent), and every other rival
  as a marker: a 3 x 3 block in their team `mid` with an `ink` outline, or a
  name tag, where the figure would be. `ghost: 'crowd'` (one pixel in four)
  turned out to be speckle on grass and nets, so it is not used for figures.
  Keep busy patterns (nets, crowds) out from behind ghosts: a net is drawn
  in one dark tone, not white lines. The only real translucency is the shadow ellipse (`ALPHA.shadow`);
  `ALPHA.ghost` and `ALPHA.crowd` remain for the old logical-unit games.

## Outlines, shading, shape

- **Characters and props** get a 1 px `ink` outline all round (added
  automatically by the rig, outside the silhouette). Inside, no outlines
  between parts: colour changes do the work. One exception: where a front
  arm or leg crosses a body part of the same colour (a pink sleeve over a pink
  jersey), the rig draws the limb's edge pixels in that colour's shadow tone,
  so the limb never vanishes into the body.
- **Scenery** has no outline. Edges read by value: a lighter top edge
  (1 px), a darker bottom edge.
- **UI panels and buttons** have a 1 px `ink` outline, a 1 px `slate` top
  highlight and a 2 px `ink` bottom edge (the chunky edge the current theme
  has, now in px). Corners are cut by one px (no round corners).
- Shapes are big and simple. Read at 1x on a 180-wide phone first: if a
  detail is not readable at 1 CSS px per px, delete it.
- Only whole-px positions. Moving things snap to whole px when drawn (the
  simulation can be fractional).

## Animation timing

- **Everything that moves is a function of game time** (`Frame.t`, `kit.t`,
  `ctx.now()`, or `serverNow()` on the stage and shell). Never count frames,
  never start a timer when a message arrives. Two phones at the same game time
  show the same frame.
- **Character animation is stepped**: keyframes, each held for a fixed time,
  no tweening between them. Typical: run 6 frames x 80 ms, idle 2 x 500 ms,
  sprint 4 x 60 ms, swings and throws 3 to 5 frames of 60 to 120 ms with the
  contact frame held longest, waves 900 to 1400 ms in total.
- **UI motion is stepped too**: blinking 500 on / 500 off, pops in 2 or 3
  steps of 60 ms, counting numbers change at most every 50 ms.
- Positions can move every display frame (snapped to whole px); it is the
  poses and UI states that step.

## Type

One bitmap font, drawn in code (`src/minigames/pixel/font.ts`): **5 x 7
glyphs in a 6 x 9 cell** (descenders use the last two rows), upper and lower
case, digits, the punctuation the games and shell use (`. , ! ? : ' - + / % # ( ) x`),
and a few icons (arrow, tick, cross, star, crown, heart, timer).
Drawn at whole-number scales only: 1x for labels, 2x for headlines and names
on the stage, 3x to 6x for countdown numbers and the room code.

- Canvas: `text()` from the pixel kit. DOM: the `<PixelText>` component, which
  draws the same font into a canvas (with an `aria-label`).
- The one exception is text a person types (the name field): editable text
  cannot be canvas, so the shell uses **Press Start 2P**
  (`@fontsource/press-start-2p`, OFL-1.1, a dev dependency bundled by Vite,
  latin subset only, about 10 KB woff2), at a font size that is a multiple of
  8 CSS px so its pixels are whole. No runtime CDN, no other font.
- Text sits on a solid background or gets an `ink` shadow below it, offset by
  the text scale (1 px at 1x, 2 px at 2x, k px at kx).
  Headlines are `white` or `yellow`; dim text is `mist`.
- 1x text is 30 characters across the phone arena. Write short.

## UI pieces

All in the kit (canvas) and mirrored in CSS for the shell (`--px` based):

- **Panel**: `navy` fill, `ink` outline, cut corners, and a 1 px bevel all
  round inside the outline so it reads on `night`: top and left in `slate`,
  bottom and right in `indigo`. Raised variant: `indigo` fill, bottom and right
  bevel in `navy`.
- **Button**: like a panel in `yellow` (main action) or `indigo` (secondary),
  `ink` text, 2 px bottom edge that shrinks to 0 when pressed (the button
  moves down 2 px).
- **Bar**: `ink` track, fill in the player's `mid` with a 1 px `light` top row;
  fills in whole px.
- **Tag**: a 1x label on a solid colour block (`OUT` on `bad`, `IN` on
  `navy`, `HOST` on `teal`, a role on its colour), 1 px padding, cut corners.
- **Name tag**: the player's name at 1x in `white` on their team `dark`, with
  a 1 px `mid` underline, over a character's head.
- **Shadow**: a 2 px tall ellipse at `ALPHA.shadow` under every standing figure.

## Characters and the rig

Thirty-six characters: twelve animals and the kitchen's twelve (below), and twelve athletes, one per sport, each in its own unmistakable kit and
silhouette. The player's colour is the team colour of the kit. Ids are in
`src/shared/characters.ts`; the art in `src/minigames/pixel/characters/`.

| Id | Sport | Kit and silhouette | Signature wave |
|---|---|---|---|
| `swimmer` | Swimming | Team swim cap, yellow goggles, team racer suit, bare arms and legs, barefoot | Freestyle: leans forward and windmills the arms, head turning to breathe |
| `hockey` | Ice hockey | Helmet with silver cage, bulky team jersey with white sleeve stripes, black padded pants, skates, stick | Slapshot: stick back over the shoulder, swing through, puck flies off |
| `curler` | Curling | Team toque with pompom, team jacket, black trousers, broom | Sweeps hard in front of the feet, broom head blurring side to side |
| `skier` | Skiing | White helmet, big orange goggles, bulky team ski jacket, dark pants, skis, two poles | Hop turn: jumps the skis left and right, poles planting |
| `rugby` | Rugby | Black scrum cap, broad build, team and white hooped jersey, white shorts, hooped socks, oval ball | Spin pass: swings the ball across the body and lets it fly, it spins back |
| `footballer` | Football | Ponytail, team jersey with a number, black shorts, team socks with shin pads, round ball | Keepy-uppy: knee, foot, knee, the ball bobbing above |
| `archer` | Archery | Visor, team polo, arm guard, quiver at the hip, recurve bow | Draws, holds, looses: the arrow streaks off |
| `batter` | Baseball | Team cap with bill, white pinstripe jersey with team stripes, white pants, team socks, bat | Full bat swing with follow-through |
| `cyclist` | Cycling | Team aero helmet, dark glasses, team skinsuit with white side stripe, on a bike | Finish-line salute: sits up and throws both arms up while the legs pedal |
| `sprinter` | Sprinting | Headband, team singlet with a white race bib, short shorts, spikes; bounces on the toes when idle | Drops into the set position, then explodes into high knees |
| `tennis` | Tennis | White visor, white polo with team trim, wristbands, racket | Tosses the ball and serves |
| `hoops` | Basketball | Tall, headband, team tank top with number, long baggy shorts, high socks, high-tops, ball | Dribbles twice and rises into a jump shot |

The animals (`characters/animals.ts`, all made by `animal()`) use the same skeleton, so they do every pose and play every
game. Three fields of `CharacterDef` are theirs: `fur` (hands and arms in the coat's colour), `tall` (ears above the
head) and `tail` (a bitmap behind the hips, with its own place in the back view). They have to be told apart by ears and
head shape alone. The phone's picker shows twelve at a time under three tabs (`CHARACTER_PAGES`).

The kitchen (`characters/kitchen.ts`): two chefs (`gus`, `rosa`) in white jackets, a `waiter` and a `waitress` in long aprons,
and eight foods. A food is made by the animals' `animal()` from one picture of its head without a face; `food()` puts the
eyes and mouth on by view, so side, front and back always match. Its limbs are its own colour, its jersey the team's.

Skin tones and builds vary across the athletes (see each character file), and
the cast is mixed.

### How the rig works

A pose is authored **once**, as joint positions in a 32 x 32 frame (figure
facing right, feet on y = 30), and drawn for every character
(`src/minigames/pixel/rig/types.ts` is the contract):

1. Limbs and torso are **strips**: the renderer fills, pixel by pixel, the
   band between two joints, its width set by the character's build, its colour
   sampled from the character's strip texture along and across the band. So a
   sleeve ends at the same place on the arm at any angle, and a hooped jersey
   keeps its hoops when the rugby player dives.
2. Draw order: back arm, back leg (both in shadow tones), torso, back gear,
   front leg, feet, head (the character's 10 x 10 head sprite with its
   headgear, plus extras like a ponytail or pompom), front arm, props.
3. Props (stick, broom, poles, bat, racket, bow, balls, stone) are drawn by
   the renderer from the pose's prop placements, attached to a hand with a
   direction in 16 steps. Skis and the bike are fixed to the feet.
4. The 1 px `ink` outline is added round the whole figure, and the result is
   cached per character, frame, colour and facing.

A character file is data only: head, skin, build, five strip textures, feet,
gear, signature prop, signature wave (an `Anim` made from the shared poses with
the own prop), and optionally its own idle.

### Resting animations

`rest` is what a character does while it waits: on the character screen, in the
lobby (phone and TV) and in the parade on the TV's title screen. Each has its own
(`rig/rests.ts`), a loop of 2.5 to 6.5 s: a quiet spell, then one bit of business.
The lengths all differ, so a screen of twelve never falls into step, and nothing
leaves the 32 x 32 frame. In games they stand in the plain `idle`.

| Athletes | | Animals | |
|---|---|---|---|
| `swimmer` | Settles the goggles, shakes the arms loose | `dog` | Pants and wags |
| `hockey` | Dribbles the puck side to side | `cat` | Licks a paw and washes its face |
| `curler` | Leans on the broom, foot tapping, then a quick brush | `rabbit` | Nibbles a carrot down to the greens |
| `skier` | Slides the skis, adjusts the goggles | `fox` | Looks over its shoulder and creeps |
| `rugby` | Tosses the ball end over end | `bear` | Scratches its belly and yawns |
| `footballer` | Rolls the ball under a boot | `panda` | Sits and eats bamboo |
| `archer` | Plucks the bowstring, looks along the bow | `pig` | Snuffles about, tail wriggling |
| `batter` | Taps the plate, twirls the bat | `frog` | Catches a fly |
| `cyclist` | Has a drink | `duck` | Preens, then shakes its tail |
| `sprinter` | Stretches a thigh | `penguin` | Waddles on the spot |
| `tennis` | Bounces a ball | `raccoon` | Rubs its paws together |
| `hoops` | Spins the ball on a finger | `monkey` | Scratches its head and its side |

| Kitchen | | | |
|---|---|---|---|
| `gus` | Tastes the soup, thumbs up | `carrot` | Reaches up, touches its toes |
| `rosa` | Salt from on high | `broccoli` | Shows its muscles |
| `waiter` | Saves a sliding glass | `pineapple` | A slow hula |
| `waitress` | Writes an order down | `egg` | Hops on the hot pan |
| `burger` | Tips its bun | `doughnut` | Sheds sprinkles |
| `pizza` | Drips cheese | `strawberry` | Blows a kiss |

They use five optional fields of a side-view `Pose`: `headFlip` (looks back), `shut`
(eyes shut, animals and food), `ears` and `tail` (px of movement) and `bits` (small
drawings hung from the head or a hand: a carrot, a drinks bottle, a tongue).

### Views: side, back and front

Joints are 2D points, so the same rig draws a figure seen from the side, from
behind or from the front; only the pose set and a few character parts change.

- **Side** (facing right, mirrored for left): every pose in the list below.
- **Back** (seen from behind; drawn flat, no foreshortening, so "a little
  above" is the game's ground and shadows, not a squashed sprite): the
  player's own character and ghosts. Each character has a back head (the back
  of its headgear: cap, cage, toque and pompom, ponytail, helmet), and its
  torso is drawn 2 px wider with the number or hoops on the back. Feet are
  heels.
- **Front**: the generic opponent, `character: 'npc'` (charcoal kit, steel
  trim, a plain face; not selectable, never on the wire), and every player
  character where a game shows them face-on (the Penalty Save stage, where
  the goal is seen from the penalty spot). Each character has a front head
  (face: two 1 px eyes, no mouth, its headgear) and a front torso (number,
  bib or crest on the chest). Front poses are the back poses with the front
  head and torso, mirrored (a keeper diving to their left from behind dives
  to screen right from the front); the NPC adds its own action poses.

Some actions are side-on to a camera behind the player, and are drawn in
**side view** in a back-view game, because that is what the camera sees: the
batter at the plate (Home Run Derby) stands side-on, and curling sweepers walk
beside the stone. Back view is for figures facing away from the camera
(running, skiing, the curling delivery, the keeper).

The camera for back and front views is fixed and orthographic: figures stand
upright on the ground at one size whatever their distance, and "slightly
above" is shown by the ground, the shadows and the order figures overlap in
(lower on screen is nearer, drawn later), never by squashing or scaling a
figure.

Back and front poses are separate keyframes (`view` in the pose set), not
side poses turned round. A whole figure is never rotated except in whole
quarter turns of the head; dives and falls are poses with rotated joints
(`rotatePose`), drawn fresh, so pixels stay square.

### Sizes

A figure is about 30 px tall, feet to the top of the head, in its 32 x 32 frame (60 logical units; a `tall` character up to 32). Sizes
are whole steps only; there is no continuous zoom of a character.

| Size | Frame | Figure | Use |
|---|---|---|---|
| `far` | 16 x 16 | about 15 px (30 u) | far-off opponents, crowds of ghosts, 12 lanes |
| `normal` | 32 x 32 | about 30 px (60 u) | the player's own figure, near rivals |
| `scale: 2` | 64 x 64 | about 60 px | stage close-ups, the winner, intro cards; never inside a phone game scene, where its 2 x 2 pixels would sit beside 1 px scenery |

`far` is drawn from the same poses at half joint positions, 1 px limbs, a 6 x 6
head icon: identity is colour and headgear, not detail. With the fixed
orthographic camera (above) a figure does not change size with distance; a
game that wants a far-off figure smaller uses `far` for it the whole time,
and nothing ever grows smoothly.

### Pose list

Every character (and the NPC, in its views) can do these (`AnimName`). Side
view unless marked. The second wave of poses (marked +) is for the eight
sports games.

| Group | Side | Back (player) | Front (NPC) |
|---|---|---|---|
| Basics | `idle`, `run`, `cheer`, `slump`, `fall`, `catch`, `carry`, `pass` | `idle`, `run`, `cheer`, `slump`, `fall` + | `idle`, `run` + |
| Sprinting | `sprintMarks` +, `sprintSet`, `sprintStart`, `dip` +, `stumble` + | `run`, `dip`, `stumble` + | |
| Rugby | `carryRun` + | `carryIdle`, `carryRun`, `sidestepLeft`/`Right` (plant), `tackled` (falls, then lies), `getUp`, `tryDive` (then lies) + | `defendSet`, `run`, `tackleLunge` (then lies) + |
| Football | `kick` | `keeperSet`, `keeperDiveLow`, `keeperDiveMid`, `keeperDiveHigh` (to the left; mirrored for right), `keeperJump` (straight up), `keeperDown` (lying after a dive) + | NPC: `idle`, `kickRunUp`, `kick`. Players: the keeper poses, front-on + |
| Baseball | `batStance` +, `batSwing`, `pitch`, `pitchWindup` + | (the batter is side view) | `pitchWindup`, `pitch`; `catcherCrouch` (back view) + |
| Archery | `bowDraw`, `bowHold` (full-draw anchor), `bowRelease` (follow-through) | | |
| Skiing | `skiTuck`, `skiLeanLeft`/`Right`, `skiPushOff` + | `skiTuck`, `skiLeanLeft`/`Right`, `skiPushOff`, `skiFall` +: a hand-drawn body set (below) | |
| Cycling | `pedal`, `pedalSprint` (out of the saddle) +, `bikeArmsUp` +, `bikeSlump` + | | |
| Curling | `curlDeliver`, `sweep` | `curlDeliver` + (sweeping is side view) | |
| Other sports | `throw`, `serve`, `dribble`, `jumpShot`, `swim`, `skate` | | |
| Signature | `wave` (the character's own) | | |
| Waiting | `rest` (the character's own, below) | | |

A game gives everyone the same tool by passing `prop` (`'bow'` in Archery);
without it the character holds its own prop where the pose has a hand prop.

A held prop that is not in use is carried the way its sport carries it,
never pointed forward like a lance: in `run`, `carry`, `cheer`, `slump` and
`idle` the renderer uses each prop's rest placement (bat on the shoulder,
stick and broom low across the body in both hands, poles trailing, bow upright
in the back hand, racket head down, balls under the arm or in the hand).
The skier stands on skis and the cyclist sits on the bike in `idle`, `cheer`,
`slump` and `wave`: without them neither reads as its sport.

Two figures touching (a tackle) are two figures drawn overlapping (the
defender's `tackleLunge` over the runner's `tackled`), never one combined
sprite. A dive is two stepped frames (take-off, full stretch) and then the
lying frame, chosen from the dive poses by the nearest direction to the target,
while the game moves the figure; `handAt(anim, frame, view)` gives the glove
position in the frame so the game can put the gloves on the tapped point.
Keeper poses wear gloves (`prop: 'gloves'`: 3 x 3 hands in `snow` with a
team-colour cuff).

**Back-view skiing is a hand-drawn set**, not the rig: a skier from behind
is a narrow tuck over two parallel skis, and joints cannot draw that well.
Five body bitmaps (tuck, lean left, lean right as its mirror, push-off, fall)
with the team ramp keys and a skin key, and the character's back head drawn
on top, so each character still shows its own headgear. `drawCharacter` uses
the set when `view: 'back'` and the anim is a ski pose; games see no
difference.

**Do not use the back-view skier in a game.** After four passes it still does
not read as a skier at 1x on a phone (the head covers most of a 16 px body,
and the skis are a few pixels under it), so it failed the art director's
test ("someone who has not seen it says: a skier"). Slalom draws its skier in
side view, where `skiTuck`, `skiLeanLeft`/`Right` and `skiPushOff` read. The
set stays in `rig/skiset.ts` and in the gallery (`?scene=slalom`) as a record.

The back-view `curlDeliver` holds no stone: the game draws the stone on the
ice (from above, `drawProp`) at `handAt`, because in a camera behind the
curler the stone on the ice ahead and the curler's head would overlap.

The curling stone seen from above comes in 6, 8, 10 and 12 px across
(`drawProp(c, x, y, { kind: 'curlingStone', view: 'top', size })`), the
handle in the team colour, so a game can size it to its house.

A ball coming at the camera grows in steps, never smoothly: the football has
sprites 3, 5, 7 and 9 px across (`drawProp(c, x, y, { kind: 'football', size })`),
and its ground shadow 1 px tall at matching widths.

### The hand

A pixel hand for how-to-play demonstrations: a white glove with an `ink`
outline (neutral for every skin tone), 16 x 16, pointing up-left. It
demonstrates the eight gestures of `docs/sports.md` (R2): `pull-release`,
`hold-sides`, `drag`, `tap-spot`, `hold-drag-release`, `tap-timing`,
`hold-modulate`, `tap-rhythm`. A press squashes the glove 1 px and shows a
3-step ring; a hold keeps a filled ring that pulses; a drag leaves 2 px dots.
Each demo is a loop of 1600 to 2400 ms on game time. Canvas:
`drawGestureHint(c, gesture, x, y, t, caption?)`; DOM: `<GestureHint>`.

### Props: shared or per game

The art team draws the props a character holds or that move with a figure,
so they match the rig: hockey stick, broom (curling brush), ski poles, skis,
bat, racket, bow, arrow, quiver, keeper gloves, the balls (rugby, football,
baseball, tennis, basketball), the puck, the curling stone (side view and from
above, the handle in the team colour), the track bike, the derny with its
rider, starting blocks.

Each game's builder draws its venue and fixtures with the pixel kit, by this
bible: ice sheet, house rings, hack, slalom gates, start hut, finish banners
and lines, netting, snow and trees, posts and pitch markings, touch flags,
goal frame and net (with its ripple), penalty spot, target face and stand,
wind flag, plate, mound, fence and distance boards, track and banking, bell,
lanes and numbers, photo-finish strip, starter's flash. Scenery has no
outline; anything a player must judge (a gate gap, a target ring, the house)
gets the strongest value contrast on screen.

## Battery

Redrawing is what costs a phone. On the test machine a quiz question that did not move took 58 % of a processor core, as
much as a sprint; it takes 11 % since (a game in motion: 56 to 60 % before, 15 to 17 % now). What keeps it so:

- The canvas is the size of the art (above).
- `src/client/frames.ts` sets the pace: a game is drawn at most 60 times a second even on a 120 Hz screen. A game where
  little moves passes `calm: true` to `mountGame` and is drawn 30 times a second, but at the full rate while touched.
- The menus' characters, the time bar and the countdown share one slow clock (`onShellFrame`): no
  `requestAnimationFrame` loops of their own.

The screen itself has to stay on for the whole party (`keepScreenAwake`), so a phone still uses some.

## The pixel kit

`src/minigames/pixel/` is the pixel kit: pure drawing, no game lifecycle. The
existing kit (`src/minigames/kit/`) keeps the lifecycle (fixed steps, input,
the game channel, ghosts) and gains a pixel mode that hands a game's `draw` a
180 x 320 buffer. The shell and the stage use the pixel kit directly. Import
from `src/minigames/pixel` (the index), never from its files.

```ts
// Lifecycle (existing kit), pixel mode
mountGame(container, ctx, build, { pixel: true })
//   game.draw(c, f): c draws in px on a 180 x 320 buffer, smoothing off.
//   Input and ghosts stay in logical units (360 x 640); toPx() converts.

// Grid
PX_W, PX_H                 // 180, 320
toPx(logical): number      // Math.round(logical / 2)
createPixelCanvas(container, w, h): { canvas, c, toPx(e) }  // outside mountGame (stage views)

// Shapes (all round to whole px)
rect(c, x, y, w, h, colour)
line(c, x0, y0, x1, y1, colour)
circle(c, cx, cy, r, colour, filled?)
dither(c, x, y, w, h, colourA, colourB)
shadow(c, cx, y, w)

// Sprites as data
sprite(bitmap: Bitmap): Sprite              // rows of characters + keys -> cached image
drawSprite(c, s, x, y, { flip?, ramp?, alpha? })
//   ramp: teamRamp(colour) fills the A/B/C keys (the palette swap)

// Text
text(c, str, x, y, { colour?, scale?, align?: 'left'|'center'|'right', shadow? })
textWidth(str, scale?)

// UI
panel(c, x, y, w, h, { raised? })
button(c, x, y, w, h, label, { pressed?, main? })
bar(c, x, y, w, h, fraction, colour)
tag(c, x, y, label, colour)
nameTag(c, cx, y, name, colour)

// Characters
drawCharacter(c, x, y, {
  character, colour,        // from MinigamePlayer (or player: MinigamePlayer); character 'npc' = the opponent
  anim: AnimName | Anim,
  t,                        // ms since this animation started, in game time
  view?: 'side' | 'back' | 'front',  // default 'side'
  facing?: 'right' | 'left',
  prop?: PropKind,          // give everyone the game's tool
  ghost?: true | 'crowd',   // another player: checker dither (crowd: 1 pixel in 4)
  size?: 'far' | 'normal',  // default 'normal'
  scale?,                   // whole numbers only
})                          // x, y = the figure's feet (bottom centre)
drawHead(c, x, y, { character, colour, scale? })  // 10 x 10 icon for lists and leaderboards
drawProp(c, x, y, { kind, dir?, colour?, size? })  // a shared prop on its own (a ball in flight, a stone)
handAt(anim, frame, view?): { front: XY, back: XY } // hand positions in the frame (put the gloves on a target)
drawGestureHint(c, gesture, x, y, t, caption?)    // the demonstrating hand
animLength(anim, character?): number              // ms, for one-shot anims
frameAt(anim, t): number                          // the frame index (stepped)
```

What a game may rely on: these sizes, views and poses, `teamRamp` on the kit,
frames from game time. What it must not rely on: a character scaled by a
fraction, rotated by an angle, seen at any other view (three-quarter, top-down
figures), per-character poses other than `wave` and `idle`, or more than about
twelve full figures moving on the phone at once (use `far` for the rest).

`MinigamePlayer` (and `StageContext.players`) carry `character`, so a game
has everything it needs from `ctx.me` and `ctx.players`.

### Example: a runner on a track

```ts
import { mountGame, type MinigameModule } from '../kit';
import { PAL, PX_W, rect, dither, text, drawCharacter, toPx } from '../pixel';

export const mount: MinigameModule['mount'] = (container, ctx) =>
  mountGame(container, ctx, (kit) => {
    let x = 40; // logical units
    kit.input({ tap: () => { x += 6; } });
    return {
      update() {},
      score: () => Math.round(x),
      draw(c, f) {
        rect(c, 0, 0, PX_W, 200, PAL.night);
        dither(c, 0, 200, PX_W, 4, PAL.track, PAL.trackD);
        rect(c, 0, 204, PX_W, 116, PAL.track);
        drawCharacter(c, toPx(x), 230, {
          character: ctx.me.character, colour: ctx.me.colour,
          anim: f.phase === 'playing' ? 'run' : 'idle', t: f.t,
        });
        text(c, `${Math.round(x)} m`, PX_W - 4, 4, { align: 'right', shadow: true });
      },
    };
  }, { pixel: true });
```

### Checking your work

`npm run dev:web`, then `/dev-gallery.html`: every character in every pose,
the palette, the type and the UI pieces. Look at a game at 1 CSS px per px
(`?zoom=1` on the dev pages) before calling it readable.
