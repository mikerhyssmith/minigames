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

- Art is drawn into a low-resolution buffer at the grid size (180 x 320 for a
  game) and copied to the screen canvas with `imageSmoothingEnabled = false`.
  This is what keeps every game at one pixel density: a game cannot draw a
  half-px line even by accident.
- The copy uses the largest **whole number of device pixels** per px that
  fits. A 390 x 844 phone at DPR 3 gets 6 device px per px (2 CSS px); a
  320 x 568 phone at DPR 2 gets 3 device px per px (1.5 CSS px). The rest is
  letterbox in `night`.
- Only if a whole-number scale would leave the arena under 85% of the size
  that fits does the copy use a fractional scale (still nearest-neighbour, so
  some px are one device pixel wider than others; never blurred).
- DOM pieces (the shell, the stage) follow the same rule through `--px`, and
  any `<canvas>` or `<img>` of art carries `image-rendering: pixelated`, has a
  CSS size that is a whole multiple of its pixel size, and is never resized by
  `transform: scale()` with a fraction. CSS animation of art moves by whole
  `--px` steps (`steps()` timing), not smoothly.
- Never: `filter: blur`, CSS gradients, `border-radius` on art, box shadows
  with blur, smooth canvas `arc`/`ellipse` (use the kit's `circle`), canvas
  text with a system font, `globalAlpha` other than the two in `ALPHA`.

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
- Translucency only for ghosts (`ALPHA.ghost`) and the shadow ellipse under a
  figure (`ALPHA.shadow`).

## Outlines, shading, shape

- **Characters and props** get a 1 px `ink` outline all round (added
  automatically by the rig, outside the silhouette). Inside, no outlines
  between parts: colour changes do the work.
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
- Text sits on a solid background or gets a 1 px `ink` shadow below it.
  Headlines are `white` or `yellow`; dim text is `mist`.
- 1x text is 30 characters across the phone arena. Write short.

## UI pieces

All in the kit (canvas) and mirrored in CSS for the shell (`--px` based):

- **Panel**: `navy` fill, `indigo` 1 px bevel, `ink` outline, cut corners.
  Raised variant in `indigo`.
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

Twelve characters, one per sport, each in its own unmistakable kit and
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

Skin tones and builds vary across the twelve (see each character file), and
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

### Pose list

Every character can do every one of these (`AnimName`):

| Group | Poses |
|---|---|
| Basics | `idle`, `run`, `cheer`, `slump`, `fall`, `catch`, `carry`, `pass` |
| Sprinting | `sprintSet`, `sprintStart` (then `run`) |
| Throwing and hitting | `throw`, `pitch`, `batSwing`, `kick`, `serve`, `dribble`, `jumpShot` |
| Archery | `bowDraw`, `bowHold`, `bowRelease` |
| Skiing | `skiTuck`, `skiLeanLeft`, `skiLeanRight` |
| Cycling | `pedal` (on the bike) |
| Curling | `curlDeliver` (the sliding lunge, stone in front), `sweep` |
| Water and ice | `swim`, `skate` |
| Signature | `wave` (the character's own) |

A game gives everyone the same tool by passing `prop` (`'bow'` in Archery);
without it the character holds its own prop where the pose has a hand prop.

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
createPixelCanvas(container, w, h): { canvas, c, present(), toPx(e) }  // outside mountGame (stage views)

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
  character, colour,        // from MinigamePlayer
  anim: AnimName | Anim,
  t,                        // ms since this animation started, in game time
  facing?: 'right' | 'left',
  prop?: PropKind,          // give everyone the game's tool
  alpha?,                   // ALPHA.ghost for other players
  scale?,                   // whole numbers only
})                          // x, y = the figure's feet (bottom centre)
drawHead(c, x, y, { character, colour, scale? })  // 10 x 10 icon for lists
animLength(anim, character?): number              // ms, for one-shot anims
frameAt(anim, t): number                          // the frame index (stepped)
```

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
