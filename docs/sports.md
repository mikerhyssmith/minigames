# Sports collection

> **This file is history, not the spec (2026-12-21).** It is the director's plan for the first
> version of the eight games. The owner then played them on a phone over many rounds and every
> game was simplified or rebuilt. The games as they are now are listed below; each game's code and
> test file are the reference, and `docs/making-games.md` holds the rules those rounds settled.
> Nothing below the table describes a current game unless the table agrees with it.

| id | Title | What you do | Score |
|---|---|---|---|
| `curling` | Curling | Pull back and let go; 5 stones at the button. No sweeping, no curl, no waits. | points, higher wins |
| `skiing` | Slalom | Hold left or right through gates whose spacing and width vary; a clean run of gates builds speed. | time, lower wins |
| `rugby` | Breakaway | Drag to sidestep defenders who show a lane before they dive; the ball is kicked in at each restart. | tries, then metres |
| `football` | Penalty Kick | Flick the ball: the swipe's direction and length set the shot. 8 balls; a save is given only where the keeper is drawn. | goals |
| `archery` | Archery | Pull back, aim, let go. Unlimited arrows for 30 s; the target drifts faster as your score climbs. | points |
| `baseball` | Home Run Derby | One tap per pitch as the ball slides down the lane into the zone at the plate. 10 pitches, three slow then quicker. | home runs, then distance |
| `cycling` | Velodrome | Tap to pedal through one race to one finish line. Each tap fills the exhaustion bar; fill it and you are spent for 2.5 s. | time, lower wins |
| `sprint` | 100 Metres | Tap as fast as you can from the countdown's GO; speed keeps building to the line. | time, lower wins |

No game has a par. The intro card is the title, one instruction and the hand. Cycling was a keirin,
then a slot-car track, a winding road and a BMX jump game before Velodrome; football was Penalty
Save (you were the keeper) before Penalty Kick.

## After the first family play (2026-12)

### Home Run Derby

The owner: "this just isn't good at all - maybe the window is just too small to hit it or it just isn't clear".
The cause: the home run window, in finger time, ran from 93 ms before the ball reached the plate to only 27 ms after,
and a phone shows and hears a finger late.

- The judged error is the touch against the ball reaching the plate. Home run -55 to +85 ms, hit -190 to +220, foul
  -270 to +300, beyond that a miss. The longest hit is in the middle of the home run window.
- The hitting zone on screen is that window (`zoneOf` uses the same numbers; a test holds them together) and it lights
  while the ball is in it. A quicker pitch has a taller zone.
- Three pitches take 1300 ms from hand to plate, then 1200 falling to 850, give or take 50 by the seed, never under 800.
- An early or late swing holds the ball where it was for 550 ms under the one word EARLY or LATE. A home run goes off
  the top of the screen and then shows its distance. A pitch nobody swung at says MISS. 38 s.
- Simulated home runs of 10 (late by 40 ms, scatter 70 ms sd): about 6.5 for a typical finger, 4 for a clumsy one
  (80, 110), 9 for an expert (0, 40), none for mashing. Nobody has tried it with a real finger. Wider windows
  (-100 to +130) were considered and not used: they give the clumsy finger 6 and the typical one nearly 9.

### Velodrome

The owner: "It's ok but not quite right, three laps just feels off". Tapping and the exhaustion bar are unchanged.

- One race of 500 m, no laps. A well-paced rider takes about 23.5 s, a steady 4 a second 26 s, 3 a second 33 s;
  2.5 a second just gets home in the 40 s the round lasts.
- A line across the top carries everyone's face to a chequered flag. A HALF WAY arch and a LAST 100 M arch (with the
  bell) are ridden under, the finish has its own, and the crowd thickens all the way. The stage shows the same.


The design and build plan for the next pool: eight sports minigames that
replace the current fourteen. Written by the game director on 2026-12-05,
before the pixel-art kit lands. `docs/minigames.md` remains the contract every
game is built on (shared rules, the game channel, ghosts, stage views,
reloading mid-round). This file says what to build on it, how a builder
checks the work, how a critic judges it, and in what order it all happens.

The owner's verdict on the current fourteen, after playing them on a real
phone: keep Stack and Blind Maze for later, drop the rest, and focus on
sports. What they liked:

1. Seeing the other players in the game at the same time.
2. Clear instruction and guidance.
3. Pressure that is not over super quickly.

Standing taste notes: Mario Party minigames, not a frenzy and not WarioWare
speed. All ages but not childish. No jokey premises. Played straight, like a
sports broadcast.

## Contents

1. Design principles (the checklist every game is built and judged against)
2. The shape every game shares
3. The eight games
4. Characters, poses and props
5. Platform requirements (what has to exist before or during the build)
6. The critic: rubric and procedure
7. The build plan, including the retirement of the old games
8. Decisions for the owner

---

## 1. Design principles

Each principle is a rule a builder can check on their own build before
handing it over. The critic checks the same list (section 6).

### See: rivals are in the game while you play

The owner's favourite moments were Last Tile and Rail Rush with ghosts:
other people visibly doing the same thing at the same moment. Every sports
game is built around that.

- **S1. Rivals are inside the play space on the phone.** At any moment of
  play, every rival who is still playing is visible inside the game world,
  not only in a scoreboard: as a ghost on the same course or pitch (Skiing,
  Rugby, Cycling, Sprint), or as their marks landing on the same target or
  in the same house (Curling, Archery, Baseball, Football). Check: a
  screenshot of a phone at any random moment of a four-player round shows at
  least one rival in the world, or a rival's mark from the current or last
  attempt.
- **S2. Everyone does the same thing at the same moment.** Attempts run on
  a shared schedule fixed by game time, not at each player's own pace: stone
  2 starts at the same instant on every phone, every race starts on the same
  gun. That is what makes a rival's mark or ghost meaningful ("Mum just
  scored a 9 on this arrow"). Check: the attempt windows in `logic.ts` are
  constants or seeded times, never "after your last one ended".
- **S3. You always know where you stand.** The phone shows a rival strip
  under the HUD: your place, the leader, and the person directly above you
  ("3rd · Dad +12 · Mum leads 188"). It updates within one second of a
  rival's result. With one player it shows your own score and the round's
  par (see S5). Check: the strip is present and correct in the e2e
  screenshots.
- **S4. The stage shows the world, not bars.** Every game has a stage view
  (`live: 'custom'`) that draws every player inside the game world at once,
  with a live leaderboard beside it. The race bars are only the fallback while
  the view loads. Check: a stage screenshot at 50% of the round shows every
  player and lets a viewer name the leader.
- **S5. One player still has something to beat.** The owner tests with one
  phone. Every game shows a par: a target score drawn in the world (a "par"
  stone in the house, a par time ghost on the course, a par line on the
  field). The par is a constant per game (a decent newcomer's result, set
  from the skill tests), so it is the same every round and a solo player
  can feel progress. Check: with `players=1` the par is visible and the
  rival strip reads against it.
- **S6. Rivals never change your game.** Ghosts and rival marks are
  pictures. Nothing in your simulation or score depends on another player's
  messages (the docs' ghost rule). Fairness and lag-tolerance depend on it.

### Teach: someone who has never seen it works it out in the countdown

The phone shows the intro card for 6 s, then the game in its ready state for
the 4 s countdown (input ignored), then go. Treat those ten seconds as the
whole tutorial.

- **T1. The intro card names the gesture and the goal.** Title, then one
  instruction line of at most 14 words in the form *gesture → goal*, then a
  second "how" line of at most 10 words, and a gesture icon (platform
  requirement R2). Each game's three lines are given below; use them as
  written unless the critic sends them back.
- **T2. The ready state is a demonstration.** During the countdown the
  phone shows the first real challenge already in place (the first gate, the
  first pitch's pitcher, the house and your stone), the touch zones
  labelled, and an animated hand (R2) performing the gesture over the place
  it is done, with a two-to-four word caption ("PULL BACK, LET GO"). Check:
  a screenshot at countdown 2 shows the hand, the caption and the goal.
- **T3. The first two seconds cannot hurt you.** Nothing can cost a point
  or a second in the first 2 s after go, and the first attempt is the
  easiest of the round: the widest gate, a fastball down the middle, the
  slowest defender, no wind. Check: in `logic.ts`, the first attempt's
  parameters are fixed constants, not seeded.
- **T4. The prompt stays until you have done it once.** The demonstration
  hand and caption carry on into play and fade only after the player's first
  valid input (Slide's hint did this). If a player has done nothing for 3 s
  while input is expected, the hint comes back.
- **T5. Every outcome is said in words, where it happened, at once.**
  Within 300 ms of an outcome the phone shows a word label at the place of
  the action, at 2x in the pixel font (at most 14 characters a line),
  coloured good/bad: `+87`, `MISSED +2s`, `TACKLED`, `HOME RUN!` over
  `431 ft`, `SAVED`, `FALSE START` over `+0.5s`. No outcome is shown only as
  a number change in the HUD.
- **T6. No hidden rules.** Everything that affects the score is visible
  before it matters: wind as a flag with a number, curl as an arrow on the
  stone, stamina as a bar, the penalty for a missed gate on the gate itself.
- **T7. Attempts and time are always on screen.** Attempt pips (Slide's
  row of three) for attempt games, a progress or distance read-out for
  races, and a shot clock bar while an attempt is waiting for you. The last
  attempt is announced (`FINAL STONE`, `LAST ARROW`, `BELL LAP`, `FINAL`) on
  the phone and on the stage.
- **T8. Readable at arm's length.** In the 180 x 320 pixel arena
  (`docs/art.md`): prompts at 1x (at most 30 characters a line) on a solid
  panel or with the ink shadow, outcomes and announcements at 2x (at most
  14 characters a line). Your own figure at the rig's `normal` size (about
  30 px, 60 u); rival figures as in section 2 (dithered ghosts, at most six,
  markers for the rest). Anything a player must judge (a gate gap, a ring, the house,
  the ball) has the strongest value contrast on screen.

### Pressure: builds, lasts, and can still turn at the end

- **P1. Nobody is knocked out.** No elimination in this collection. A
  mistake costs time, points or ground, then you play on to the end. Every
  player is in the round for its whole length.
- **P2. A round is 38 to 45 seconds, with at least four attempts or one
  sustained contest.** Long enough to matter, short enough to stay a
  minigame.
- **P3. It gets harder through the round.** The last third is the hardest
  part (faster pitches, tighter gates, stronger wind, the bell-lap sprint).
- **P4. The finish can still turn.** The last attempt, or the last 25% of a
  race, is worth enough to change places: in the skill tests (section 7),
  the final attempt's maximum is at least 20% of a strong player's total,
  and in a race the last quarter is where most time is won or lost.
- **P5. Not a frenzy.** No game needs more than 5 inputs a second, and
  spamming never helps: an input outside its window costs something
  (a stumble, a wasted shot, a commit to the wrong dive).
- **P6. Pressure is visible.** Shot clocks, a closing defender, a rival's
  ghost pulling away. Silence while waiting is a bug.

### Fair and well-formed (the existing rules, restated)

- **F1.** One thumb, no flick velocity, no dependence on touch sampling
  rate. Presses are judged at the touch (`hold(true, at, id, t)`, not `tap`,
  for anything timed).
- **F2.** All randomness from `createRng(ctx.seed)`; all motion from game
  time in fixed steps; the same challenge on every phone.
- **F3.** Integer scores, a stated direction, ties rare (each game gives its
  tie-break), unfinished players rank by how far they got.
- **F4.** `minPlayers: 1`. Better with more, up to 12: every view is laid out
  for 12 rivals (`far` figures, label culling, lane widths).
- **F5.** The rules are a pure `logic.ts` with unit tests, as now.

---

## 2. The shape every game shares

These conventions make the eight feel like one collection and let the
helpers in section 5 do most of the shared work.

- **Characters, not discs.** The player is their chosen pixel-art character
  (`MinigamePlayer.character`) in a kit tinted with their player colour (R1).
  Opponents the game simulates (defenders, pitcher, penalty taker) are the
  generic opponent, `character: 'npc'`, in charcoal, so colour always means
  "a person in this room".
- **Rival figures: six dithered ghosts, markers for the rest** (the art
  bible's rule). Your own figure is `normal` (about 30 px, 60 u) and solid.
  A rival figure is drawn with `drawCharacter(..., { ghost: true })` (a
  checkerboard dither in true colours; never `alpha`, never `'crowd'`), at
  most six on screen at once: the six that matter (nearest, or most recent).
  Every other rival is a 3 x 3 block in their team `mid` with an ink
  outline, or a name tag, where the figure would be. A rival who is far back
  in depth (100 Metres' back lanes, Keirin's banking) may use the `far` size
  (about 15 px), dithered or solid with a name tag; `far` is never your own
  figure and never shows a rival's sport. Name tags on the nearest three.
  Objects (a rival's stone, arrow mark, landing spot) are the object in their
  colour with an ink outline (`drawProp` with `ghost: true` for one in
  motion). Busy patterns (nets, crowds) behind ghosts are drawn in one dark
  tone.
- **Nothing grows smoothly towards the camera.** (Breakaway and Penalty Save
  use a fixed orthographic camera instead: no figure changes size at all.)
  Elsewhere a figure pops between `far`,
  `normal` and `scale: 2` at distances fixed in `logic.ts` (so every phone
  pops at the same moment). Balls and other game-drawn objects step through
  whole-px sizes at fixed distances too, and always have an ink outline.
- **Calm grounds.** Snow, ice, track, grass and sky are flat tones or bands
  with sparse dither, never busy texture, so figures, gates and balls read.
- **Phone layout.** The HUD row (title, your score) at the top, the rival
  strip under it (S3), the world in the middle, the touch prompt at the
  bottom. The world never sits under the HUD or the strip.
- **Results on the channel.** Attempt games send one normal message per
  finished attempt, tagged `'r'`: `['r', attempt, value, ...extras]`. The
  phone's rival strip, the rival marks and the stage leaderboard all come from
  these (R4). Race games send ghosts (R3) and a normal `['f', ms]` when they
  finish. Every message stays well under 200 bytes and 15 a second (the
  server allows 40 a second and closes the socket over 2048 characters).
  Normal messages go out at once; ghosts are batched every 50 ms and shown
  150 ms late, extrapolated up to 100 ms past the newest sample, so a rival's
  ghost is dropped a little after their result arrives (Curling:
  `m.at + GHOST_DELAY_MS + 60`).
- **A phone that reloads keeps what it has done.** An attempt game rebuilds
  its finished attempts from its own `'r'` messages in the channel's replay
  (they hold everything the result needs), so catching up never re-sends
  them or sends a lower total. A race game cannot rebuild a race in progress
  from its results; it rebuilds finished races where it has them, and
  otherwise carries on from the catch-up.
- **Score range.** Every sports game declares `scoreRange` in its meta: the
  lowest and highest score an honest phone can report, from the rules, not
  the skill tests. The server clamps results into it (the only server-side
  guard on self-reported scores). The bounds are generous: an honest score
  must never be clamped.
- **Scores encode the ranking.** Where the score shown to a person is a count
  (saves, home runs, tries), the integer is `count * 10000 + tie-break`, and
  `formatScore` shows the count and the readable part of the tie-break (as
  Stack does).
- **Stage view.** Built on the sports stage helper (R4): the world on the
  left two-thirds, a live leaderboard on the right (character head, name,
  score text, place, sorted live, the leader's row highlighted), `status()`
  in the header with the attempt or lap ("Stone 3 of 4", "Bell lap").
- **Debug object.** Every game exposes `window.__<id>` while mounted, with at
  least `state`, `t()`, `rivals()` (what the phone is drawing) and whatever
  a scripted player needs, and the stage view exposes `window.__<id>Stage`
  with `standings()`. The e2e test and the bots read these.

### The eight at a glance

| Game | Sport moment | In the hand | Rivals on the phone | Length | Scoring |
| --- | --- | --- | --- | --- | --- |
| Curling (`curling`) | The last stones of an end | Pull back and let go; hold to sweep | Their moving stones as ghosts, their best stone in your house | 45 s, 4 stones | Higher: points by distance, 0 to 400 |
| Slalom (`skiing`) | A slalom run against the clock | Hold the left or right half to carve; let go to tuck | Ghost skiers on the same course | 45 s, one run | Lower: time plus 2 s per missed gate |
| Breakaway (`rugby`) | The break: ball in hand, beat the cover to the line | Drag to sidestep | Ghost runners heading for the same line | 40 s of attack | Higher: tries, then metres |
| Penalty Save (`football`) | In goal for a shootout | Tap where the ball is going to dive there | Their keepers diving in your goal | 40 s, 12 shots | Higher: saves, then save quality |
| Archery (`archery`) | The final end at the Olympic range | Hold to draw, slide to aim, let go to shoot | Their arrows landing on your target | 42 s, 6 arrows | Higher: ring points, then closeness |
| Home Run Derby (`baseball`) | The derby: pitch after pitch, swing for the fence | Tap to swing, on time | Their hits on your field map, same pitch | 42 s, 12 pitches | Higher: home runs, then total feet |
| Keirin (`cycling`) | Behind the pacer, then the bell-lap sprint | Hold to pedal hard, let go to ease off | Ghost riders on the same track | 44 s, 3 laps | Lower: finish time |
| 100 Metres (`sprint`) | The start, the drive, the line | Tap on the beat, every stride | Every rival in the next lanes | 43 s, 3 races | Lower: total of three times |

Eight different verbs: pull-and-release, side-hold steering, relative drag,
tapping a place, hold-steady-release, a reaction tap, hold modulation, and
rhythm. Three games involve tapping, and each in a different way (where, when,
on the beat).

---

## 3. The eight games

Numbers are starting points in the 360 x 640 arena (u = logical units, y
down) and are expected to move in tuning. Each design says what the skill
tests must show; the builder tunes until they do.

### 3.1 Curling (`curling`)

**The moment.** The last stones of an end: the skip's target, the slow
delivery, the shout to sweep, the stone curling in to the button. It works as
a minigame because each stone is its own small climax, everyone throws at the
same time, and the last stone can knock the best one out or sit on the
button. It keeps everything that made Slide good: the slingshot pull, judging
power with no path shown, the power ring and percentage, three-plus attempts,
the pop-up points.

**The numbers (owner's note, 2026-12-24: "make it clearer that you want to keep
your stones on the target for the total score").** The rules did not change;
the screen now says them. This replaces anything below that differs (the
section below also still describes sweeping, curl and four stones, which the
built game does not have: it is five straight stones).

- Every one of your stones in the house wears its current points on it, live
  while stones are moving. Plates of touching stones step apart.
- One big total above the house. A settled stone's number flies into it.
- A stone that is knocked out, or moved, pops `-60` (or `+8`) at the spot as
  everything comes to rest. The five pips take the colour of what each stone is
  worth now.
- After the fifth stone: a count-up of at most 1.8 s, stone by stone into the
  total (350 ms, then 220 ms a stone, then 350 ms), and only then does the game
  finish. At time-up there is no count: the house as it lies is the score.
- Stage: numbers rimmed in the owner's colour. Up to three players, everyone's
  every stone; with more, the leader's every stone and each other player's best
  (a number where there is room, else an initial). The leader's name and total
  stand above the house. The phone sends `['k', x, y, delta, ...]` after a
  result that changed numbers, so the stage can pop them.

**Intro card.** Title `Curling`. Instruction: `Pull back and let go. Keep them
all on the target!` How: `Every stone on it scores.` Gesture icon: pull-release.
Announcer: `Get all five on the target. They all count, so don't knock any off!`

**Control.** Exactly Slide's slingshot: press anywhere, drag back (relative,
so the finger never covers the stone), drag length is power (full at 130 u),
direction is aim, release throws, a pull under 14 u cancels. While the stone
is moving, press and hold anywhere to sweep (two sweepers brush in front of
it); let go to stop sweeping. Sweeping lowers friction and curl. No input
during the result.

**What the player sees.** A top-down sheet: the hack at the bottom, the hog
line labelled `HOG`, the house (rings and button) near the top, the back line.
Under the sheet, a side-view strip (the "delivery cam", the bottom 46 px of
the 180 x 320 pixel arena) shows your character: the delivery lunge while you
aim and release, two sweepers brushing while you hold, cheer or slump at the
result. The rig is side-view, so characters live in the strip and the sheet
shows stones only. Your stones in your colour;
the guard stone in neutral granite. Before each throw a curved arrow on your
stone and the words `CURLS LEFT` or `CURLS RIGHT`. While aiming: Slide's
90 u direction line, power ring and percentage, and the shot clock bar.
Rivals: while their stone is moving, it slides up your sheet as their stone,
dithered (`ghost: true`, at most six; markers for the rest); when it settles, each rival's best stone stays
in your house as a small coloured ring with their initial. The par (S5) is a
dotted ring round the button labelled `BEAT PAR` beside it (a stone inside it
beats the par pace of 45 a stone); the strip reads against 180. The hog line
is labelled `HOG`; the shot clock bar `THROW`. The rival strip at the top.

**How a round unfolds.** Four stones on a shared schedule of 11 s each, from
go: aim (up to 6.5 s), travel (2 to 3.5 s), result (the rest of the window).
An untaken stone scores nothing and the next window starts on time. Stone 1:
the guard sits to one side, the centre line is open, the curl is gentle.
Stones 3 and 4 have your own earlier stones in play, so you can promote one
or knock it out, and a second guard stands in front of the house on the
other side from the first (placed when stone 3's window opens): the
straight draw down the middle stays open, the curled and angled lines a
skilled player uses get narrower, so the last third is the hardest for the
player taking the hard lines and no harder for a newcomer. (A guard on the
centre line was tried and dropped: it gave a newcomer's straight draw 0 in
one round in eight and halved the weak score.) Stone 4 is announced `FINAL STONE`. Every change to the house is
said in words where it happens: the thrown stone's value, and `HOUSE +52` /
`-40` when the total moves by something else (a raise, a knock-out); during
the result `NEXT STONE IN 5` counts down.

**Physics.** (Laid out for the pixel arena: HUD and rival strip in logical
y 0 to 60, the sheet 60 to 540, the delivery cam 548 to 640.) Stone radius
12 u (the art team's stone from above, 12 px across). Hack at (180, 500); house centre (180, 176), rings 72 / 48 / 24 u,
button 8 u. Sheet x 50 to 310. Hog line y 390: a stone that stops before it
fully crosses is removed (`HOG`). Past the back line (y 96) or touching a
side line: removed (`OUT`). Constant friction 120 u/s^2, launch speed 3 u/s
per unit of pull (a draw to the button is about a 72% pull, 2.3 s of
travel). Curl: a lateral acceleration of 14 u/s^2 towards the curl side,
perpendicular to travel, about 37 u of drift on a draw. Sweeping:
friction 80 u/s^2 and curl at 40% while held. Stones collide as equal discs
(restitution 0.9) in the same fixed steps, so takeouts and promotions happen.
One guard stone per round, seeded at y 270 to 300, 40 to 70 u off centre,
side seeded. A second guard appears when stone 3's window opens, on the
other side: seeded y 300 to 330, 45 to 60 u off centre; if it would overlap
a stone, it moves away from the centre line in 4 u steps to the first free
spot (the same on every phone that has the same stones, and pictures only
for everyone else).

**Scoring.** Higher wins. When the last stone settles (or at time-up), each
of your stones whose edge touches the house scores `round(100 * (1 - d / 84))`
for its centre's distance d from the button; the score is the sum, 0 to 400.
The HUD shows what the house is worth now, after every stone. Shown as
`212 pts`. Ties are rare (continuous distances over four stones). Nobody is
unfinished: untaken stones are simply absent.

**Skill.** Power judgement (as Slide); aiming outside the line so the curl
brings it in; throwing light and sweeping it in late; drawing round the guard
or using it; promoting your own stone with the last one, or not knocking it
out.

**Stage.** The house large and top-down, every stone of the leader and each
other player's best stone, in their colours with initials (up to 12 players
the house stays readable), moving stones sliding in, sweep marks, the guard; the
leaderboard; header `Stone 3 of 4`; `FINAL STONE` banner.

**Channel.** Ghost of the moving stone (`['g', x, y]` through the kit, only
during travel). After each settle, normal `['r', stone, total, x1, y1, x2,
y2, ...]` with all of your stones still in play (whole units; removed stones
omitted), so the stage and the rivals' phones can draw your house exactly.

**One player and twelve.** Solo: you against the par stone (par 180). Twelve:
ghost stones overlap harmlessly; only each rival's best stone is drawn in
your house, and on the stage the leader's stones and everyone's best.

**Art.** Side view only: your curler in the delivery cam at `normal` size
(`curlDeliver`, `sweep` with two figures, `cheer`, `slump`); the sheet shows
stones only (the art team's stone from above, handle in team colour). Rival
stones in motion are dithered (`drawProp` with `ghost: true`). The house rings
alternate strong values (the house is what players judge). When the back view
lands, the delivery may move onto the sheet; not before.

**Starting numbers.** 45 s, 4 stones, 11 s windows, aim 6.5 s, par 180.

### 3.2 Slalom (`skiing`)

**The moment.** A slalom run: the start gate, tight alternating gates, the
clock. It is a race with ghosts, which the owner liked in Rail Rush, but the
control is analogue and the course is a line you choose.

**Intro card.** Title `Slalom`. Instruction: `Hold left or right to turn. Go
through every gate!` How: `Let go to tuck and speed up.` Gesture icon:
hold-sides.

**Control.** Press and hold anywhere on the left half to carve left, the
right half to carve right; no touch means tuck (skis straight, speeding up).
One pointer: the side is decided by where the press started. This is a
steering lean, not a position drag: the skier has momentum.

**What the player sees.** The slope in plan, from above (a fixed
orthographic camera; the course scrolls up the screen as you go down it).
Your skier sits at y 470 and is drawn **in side view**, not from behind (the
back-view skier failed the art team's test; `docs/art.md`). The figure faces
the way it is travelling across the slope (`facing: 'right'` while lateral
speed is above +30 u/s, `'left'` below -30 u/s, otherwise the last facing),
so its skis lie across the fall line, as a real skier's do at every turn.
Poses: `skiPushOff` at the start, `skiTuck` while no finger is down,
`skiLeanLeft` (sitting back on the edges) while carving, `fall` into the
nets, `cheer` at the finish (on skis). What makes the side-on figure read on
a plan view is the path behind it: two 1 px ski tracks in `mist` trail from
the boots back up the screen for the last 0.8 s, so the zig-zag line the
skier is carving is always drawn. Gates are pairs of poles, red and blue
alternating, with the gap shaded; the next gate glows and has a small arrow
over its gap. Netting at both edges, drawn in one dark tone. Left and right
halves are marked `HOLD` with turn arrows during the ready state and until
your first turn. Rivals: dithered side-view ghosts (`ghost: true`, the same
facing rule from their pose code) of the six nearest skiers on the course at
their distance, with tracks in their `mid`; the others as 3 x 3 markers; any
rival off screen as an edge marker with initial and gap in seconds. A par
ghost (S5) skis the par line. A progress rail down the right edge shows
every skier as a dot.

*Considered and rejected:* a side camera with the course running across the
screen (the side view would then be exact), because on a portrait phone it
leaves about 1 s of course visible ahead, and steering towards and away from
the camera would need holds at the top and bottom of the screen, out of
reach of one thumb.

**How a round unfolds.** A 1 s push-off from the start gate at go (the
skier accelerates by itself; holding steers already). 36 gates; the first
is 600 u below the start. Gates 1 to 4 are wide (140 u gap), gently offset
and fixed (not seeded), gates 5 to 8 wide too but offset 85 to 89 u (90 would put the gap's edge in the nets), seeded and alternating, so
skiing straight misses them and momentum is learnt on wide gates (fix 2;
polish 3: at 65 to 75 u an idle skier still passed them); offsets grow by at most
10 u a gate from gate 26 to 30; then 120 u gaps (fix 1; 100 as first designed) with seeded offsets that grow; the
last eight gates are the tightest rhythm. `FINAL GATES` at
gate 29. The finish banner; `FINISHED 31.42s`.

**Physics.** Forward speed: tucking adds 110 u/s^2 up to 520 u/s; carving
subtracts 70 u/s^2 down to 260 u/s. Lateral speed: holding pushes it
towards plus or minus 240 u/s at 1200 u/s^2 (fix 1; at 700 a reversal took
longer than a gate interval); released, it returns to 0 at 900 u/s^2. Gate spacing 300 u along the course; gate centre x = 180 +- (40 to
84 as built: at 50 to 120 even a perfect line skipped gates), alternating
sides, seeded. Course length about 11 200 u: a clean, fast
run is about 27 to 29 s, a cautious newcomer's 36 to 41 s with two or three
misses, always finishing inside the 45 s round (fix 1). A gate is missed when the skier's
boots pass its line more than 4 u outside the gap (the gap flashes green or
red at the crossing): `MISSED +2s` on the gate, and the
course goes on. Netting at x 20 and 340: hitting it zeroes lateral speed and
cuts forward speed by 40% (`NETS`).

**Scoring.** Lower wins: finish time in ms plus 2000 per missed gate. Shown
as `31.42s`. Did not finish: `200000 + units left + 2000 * missed`, shown
`Did not finish` (a finisher's score is at most 45000 + 36 * 2000, so every
finisher ranks above every non-finisher). Ties: ms resolution.

**Skill.** Starting each turn early so the momentum carries you through;
tucking between gates; taking the tight line rather than the safe wide one.
A newcomer turns late, carves too long and misses two or three gates.

**Stage.** A leader cam: the stretch of course around the leader, in the
phone's plan view, with every skier in it as their character in side view
(the phone's facing rule, with their tracks), gates, a finish clock; a course strip below
with every skier as a dot; the leaderboard with gaps (`+0.84`). A missed gate
flashes `+2` over that skier.

**Channel.** Kit ghosts: `['g', x, d]` with x in arena units and d the
distance down the course in whole units, eight a second (as Rail Rush), plus
the pose code (R3): 0 tuck facing right, 1 tuck facing left, 2 carve facing
right, 3 carve facing left, 4 push-off, 5 fallen, 6 finished (cheer). Normal
`['x', gate]` on a missed gate and `['f', ms]` at the finish.

**One player and twelve.** Solo: the par ghost (par: the weak median). Twelve: the six
nearest as dithered ghosts, name tags on the three nearest (never on your own
skier), markers for the rest; no par ghost once real rivals exist, PAR is a
marker on the progress rail (polish 3: it covered the player's own skier at
the start). A finished skier's final goes out at the finish line, and the
stage `WINNER` box shows the best final.

**Art.** Your skier in side view at `normal` (`skiPushOff`, `skiTuck`,
`skiLeanLeft`, `fall`, `cheer`, facing as above; never `scale` or rotation).
Rival skiers dithered side-view ghosts as above; the par skier the generic
opponent (`'npc'`) at `normal`, dithered, labelled `PAR` in `mist`. Snow is
flat white with sparse dither; gates are the strongest contrast on screen
(red and blue poles, the gap shaded).

**Starting numbers.** 45 s, 36 gates, 2 s per miss, par 44 000 ms (polish 3,
the weak median: a newcomer who starts each turn 300 ms after passing a gate
rides about 44.1 s with five misses; strong 30.4 s, perfect 23 s; idle 64.9 s).
The stage board passes `minNameChars: 4` so gaps keep their decimals. The HOLD boxes go 2 s
after go or when the next gate is 200 u away, so they never cover it; the
pointing `TURN` prompt carries T4 from there: it appears as the skier
crosses the previous gate (about 550 ms ahead) and is drawn beside the
skier on the side of the turn (polish 3; it was in the top corner, 300 to
450 ms ahead). The countdown cycles `TURN AS YOU PASS A GATE` and
`LET GO: YOU STILL DRIFT` every 2 s over a 1 s loop of the skier drifting on
after release. As built, the skier sits at 110 px of the
320 px buffer, so about 1050 u of course shows ahead, and labels go above
the skier, over course already skied.

### 3.3 Breakaway (`rugby`)

**The moment.** The break: ball in hand, a line of defenders coming up, the
late sidestep and the run to the line. It is a sustained contest: tackled is
not out, the ball is recycled and you go again, so 40 s is a whole passage
of play with several tries in it.

**Weaving costs speed (owner's note, 2026-12-24: "you can gamify it just by
going left to right until it just gets too hard").** Defenders aim at where the
runner has been on average over 0.5 s until they commit, so swinging from side
to side had them all aim at the middle, and sideways movement was free. Now the
sideways ground of the last moments (`swerve`: fades over 0.7 s) takes up to
70% off his forward speed: nothing under 75 u (about one step), all of it from
160 u. A single step is over at once; steady weaving keeps him slow. It shows as
the zigzag torn into the turf behind him, clods off his boots and the pitch
going by slower. Simulated, mean over seeds (tries, metres):

| player | before | after |
| --- | --- | --- |
| steps into the gap, 200 ms reactions | 3.88, 170 | 3.68, 162 |
| clumsy | 2.04, 94 | 2.02, 92 |
| zigzag, every 1.5 s, 200 u wide | 3.60, 156 | 0.43, 33 |
| zigzag, every 1.5 s, 120 u wide (the best weave left) | 3.23, 147 | 2.29, 110 |
| zigzag, every 1.5 s, 60 u wide | 2.02, 88 | 2.02, 88 |

**Intro card.** Title `Breakaway`. Instruction: `Drag to sidestep. Score
tries; metres break ties!` How: `Step late, into the gap.`
Gesture icon: drag. (The card's How line now reads `Weaving slows you. Step
late.`)

**Control.** Relative drag anywhere, sideways only: a target x moves with
the thumb's horizontal movement 1:1, and the runner moves to it at up to
450 u/s (fix 1: with the excess thrown away at 280 u/s, a normal swipe made a
quarter of a sidestep). The
runner runs forward on his own at 190 u/s.

**What the player sees.** The pitch from above and behind; your runner at y
470 carrying the ball, running up the screen; distance-to-line markings
every 10 m; the try line and posts ahead. Defenders in charcoal coming
towards you; a defender who has picked you out shows a small chevron, and
once he commits his lunge lane is a red strip on the grass (fix 3: a
chevron alone has no direction, and `STEP ON THE RED ARROW` sent players
onto it).
Touchlines at both sides. Rivals: ghost runners at their distance to the try
line (everyone runs towards the same line, whichever attack they are on), so
you see someone break past you or get stopped beside you. The rival strip:
tries and metres.

**How a round unfolds.** An attack starts 40 m out (1200 u, 1 m = 30 u;
fix 3, 50 m before, which held at most about four tries in 40 s and left
newcomer, weak and good at 2 or 3). A
tackle ends the phase: you are driven back 4 m (never past the attack's
start), the ball is recycled there and a new defensive line (seeded by
attack and phase) sets up 250 u in front of you in attacks 1 and 2 (fix 9 tried 260 to 280:
it lowered the late-over-early ratio) and 220 u from attack 3 (fix 7; 360 before fix 3), defender speeds never falling from one attack to
the next, at least
60 u from a touchline (fix 4); you run again after 1.2 s.
Without the drive-back, a player who never touches the screen gains about
185 u a phase, about two tries in 40 s, which is par. Crossing the line scores a try (`TRY!`, 1.5 s of
celebration) and a new attack starts 40 m out. Running into touch is the same
as a tackle (`TOUCH`), warned by `TOUCHLINE!` within 30 u. Attack 1 has two slow defenders; each new attack adds
one, up to six, and adds faster and better-angled defenders. `LAST 10
SECONDS` at 30 s.

**Defenders.** Each has a speed (150 to 210 u/s, seeded per phase) and a
turn-rate limit of 200 degrees a second, and chases the runner's position
0.3 s ahead. That turn limit is the whole skill: a sidestep made late, when
the defender has committed, beats him; one made early lets him adjust.
Tackle when a defender's centre is within 22 u of the runner's. A defender
commits when he is 0.45 s from the runner's row and within 160 u of him
sideways, wherever the runner is heading (fix 5; fix 4 committed on the
runner's current line, so a step sideways into a fresh defender was tackled
as little as 33 ms after his lane showed). A defender whose lane has shown
for less than 400 ms cannot tackle: contact then is a bump (`BUMPED`, the
runner's forward speed halved for 0.4 s, 1.2 s from attack 3 so the last
third still costs a good player time: fix 8), so stepping into a fresh defender
still costs, but never without warning. No defender commits in the last
0.5 s of the round. Chasing defenders keep 36 u apart. At most two
commits start in any 0.3 s. Fixes 10 and 11 (a locked lane, fans committing
together, a restart grace, standing defenders that tackle, a wider lane) were
tried and rolled back to fix 8: they cured the ambush tackles the round-4
critic met but broke the balance. Breakaway is in the pool at this build by the
user's choice, without a critic pass.
On commit he crouches into `tackleLunge`, his chevron turns red, a red lane
shows where he dives, and his turn rate drops to 120 degrees a second, so a
late step away from the lane beats him. The words teach that: the countdown
cycles `RED LINE: HE DIVES THERE` and `STEP AWAY, INTO THE GAP` over a moving
demo, and the first tackle adds `STEP AWAY FROM THE RED` once. Attack 1's first line sets up 660 u ahead with one slow
defender (no contact in the first 3 s); a new line never sets up within 90 u
of the try line, so there is no free try; once fewer than 300 u remain no
new line is set, so the last stretch after the last line is a breakaway.

**Scoring.** Higher wins: `tries * 10000 + metres` (net ground made: 40 per
try plus how far up the current attack you are, drive-backs counted, in
whole metres, under 300 in practice; `scoreRange` [0, 50300]). Shown as
`3 tries, 212 m`; on the stage board `3  192m` under `TRIES  M`. Ties: metres. Nobody is unfinished.

**Skill.** Waiting for the defender to commit before stepping; using the
width; choosing the gap between two defenders rather than running at one.

**Stage.** The pitch side-on and wide, with the try line on the right; every
runner as their character at their distance to the line (stacked a little in
depth so twelve do not overlap), defenders not drawn (each phone's defence is
its own); a try flashes `TRY` and the player's name; leaderboard with tries
and metres; header `Mum leads, 3 tries`.

**Channel.** Kit ghosts `['g', x, dLine]` (distance to the line in whole
units) with pose code. Normal `['r', tries, metres]` on every try and tackle.

**One player and twelve.** Solo: a par ghost that scores on a steady line
(par: the weak median). With real rivals no par ghost, PAR is a marker at
the edge. Rivals are placed by total ground and a rival tries ahead is
never drawn behind you (`+1 TRY`). Twelve: see Art below.

**Art.** A fixed orthographic camera: every figure is `normal` size
wherever it is; "from a little above" comes only from the ground, shadows and
draw order (lower on screen is nearer, drawn later). Your runner from behind
(back `carryIdle` before go, `carryRun`, `sidestepLeft`/`Right` while your
lateral speed is over half the cap, `tackled` then `getUp` through the 1.2 s
recycle, `tryDive`, `cheer`, `slump`). Defenders are the front-view opponent
(`defendSet` in the line, `run`, `tackleLunge`), at most six. A tackle is the
two figures overlapping: the defender's `tackleLunge` drawn over your
`tackled`; no grappling sprite. Rival runners: the nearest six as back-view
ghosts (`ghost: true`) at `normal` size, the rest as markers, name tags on the
nearest three (section 2). Ghost pose codes (R3) index this game's table of the anim
names above. Grass in two flat bands of stripes. The stage is side view
(`carryRun`, `tryDive`, `fall`, `cheer`, `idle`).

**Starting numbers.** 40 s, attack length 1200 u (fix 3), run 190 u/s, sidestep cap
450 u/s, tackle radius 22 u, recycle 1.2 s, try pause 1.5 s, par the weak
median. The drag target is clamped 12 u inside each touchline (fix 4), so an
overshot drag can no longer carry you into touch (the critic went out three
times that way); the touchline still walls off the pitch.

### 3.4 Penalty Save (`football`)

**The moment.** The goalkeeper in a shootout: one shot after another, read
it, dive, save. The keeper's side is the better minigame: every shot is a
new decision, a miss is never the end, and a dozen keepers diving at once is
a great picture on the TV. (Shooting would be a guess against a scripted
keeper.)

**Intro card.** Title `Penalty Save`. Instruction: `Tap where the ball is
going. Your keeper dives there!` How: `Dive as it leaves the boot.` Gesture
icon: tap-spot (caption `TAP WHERE IT GOES`). The game teaches the rest:
dive as it is kicked, go to the shadow's end not the ball, a ball straight
at you is saved by staying put, and quality means closer (fix 1).

**Control.** Press anywhere in the goal mouth: your keeper dives to that
point, judged at the touch. One dive per shot; after it the keeper lies down
until the shot is decided. Standing still saves a shot straight at you.

**What the player sees.** From behind your keeper, looking out at the
penalty spot: the goal frame around the bottom half of the screen, the
taker (charcoal NPC) running up, the ball. After the kick the ball grows as
it comes and its ground shadow runs to where it will cross the line. Rivals:
their keepers appear in your goal diving where and when they dived (from
their dive messages, animated by your phone): the six most recent dives as
dithered ghosts, the rest as markers on the goal line (see Art). After each shot, a row of pips under the goal: each player's
save or goal on that shot. A shot counter `Shot 4 of 12`.

**How a round unfolds.** 12 shots, one every 3.2 s on a shared schedule
starting 1.0 s after go: run-up 1.0 s, kick, flight, result. Shots 1 and 2 are slow and low to the
middle-left and middle-right (fixed, T3). From shot 3 (at most one per game within reach of a keeper who stays put)
targets are seeded over
the whole goal; flight time falls from 700 ms to 440 ms; from shot 8 some
shots bend in the last 40% of their flight (the shadow shows the true line).
`LAST PENALTY` on shot 12. The run-up angle hints at the side (seeded, true
seven times in ten): a newcomer can ignore it, a good keeper reads it for the
fast late shots, which a 250 ms reaction cannot reach from the ball alone
(`FAST NOW: READ THE RUN-UP`, and the run-up rule said in words at shot 3).
A dotted guide shows where the shadow will end: for the first 40% of the
flight on shots 1 to 4, 20% on shots 5 to 8, none from shot 9 (fix 3: two
cold critics could not read the shadow's end, above all its height). The one
stay-put shot is always low (`STRAIGHT AND LOW? STAY PUT`).

**Numbers.** Goal mouth 240 x 100 u (x 60 to 300, y 220 to 320), sized to
the keeper: about 60 u tall (the rig's `normal` figure is about 30 px), with
the reach the dives give through `handAt`. Dive time
120 ms plus distance / 900 u/s (about 260 ms to a corner; fix 3, from 150). Save if the gloves
are within 30 u of the ball as it crosses the line, or the ball is within
34 u of the keeper's centre and he has not dived (fix 1: 26 and 30 left a
decent newcomer at 4 saves). A dive before the
kick counts (a guess) and cannot be changed.

**Scoring.** Higher wins: `saves * 10000 + quality`, quality summed over
saves, 0 to 99 each (how close the gloves were to the ball). Shown as
`8 saves`. Ties: quality. Nobody is unfinished.

**Skill.** Waiting for the shadow rather than guessing; diving to the
shadow's end, not to the ball; reading the run-up on the fast late shots.

**Stage.** The goal face-on from the penalty spot, wide: every keeper
diving in their colour, the ball, the net rippling on a goal; a shootout
board below the goal with a row per player (pips for saves and goals, in
order); header `Shot 7 of 12`.

**Channel.** Normal `['d', shot, x, y, ms]` at the dive (ms = game time of
the touch, so others animate it at the right moment) and `['r', shot, saved,
quality, total]` when the shot is decided (the phone's own judgement is the
truth; `total` lets a reloaded phone rebuild its shots).

**One player and twelve.** Solo: par 6 saves. Twelve: rival keepers
at `far`, initials only; the pips wrap to two rows.

**Art.** A fixed orthographic camera: the keeper never changes size. Your
keeper from behind at `normal`, with gloves (back `keeperSet`, then one of
`keeperDiveLow`, `keeperDiveMid`, `keeperDiveHigh` to the left, mirrored for
the right, or `keeperJump` straight up, then `keeperDown`; `cheer`, `slump`).
A dive is not a free rotation: the game picks the pose of the five directions
(low, mid, high, straight up, standing) nearest to the tap, plays take-off,
full stretch, lying, and moves the figure so the gloves (`handAt`) reach the
tapped point within the dive time. Rival keepers do exactly the same from
their `['d', ...]` messages: the six most recent dives as ghosts
(`ghost: true`) at `normal` size, shown from the dive until the shot is
decided; every other rival as a 3 x 3 marker on the goal line where they
dived. The net is drawn in one dark tone. The taker is the
front-view opponent at `far` the whole time (`idle`, `kickRunUp`, `kick`):
too small for a plant foot to read, so the tell is drawn on the ground, the
run-up path as a dotted `mist` line whose angle is the cue. The ball is the
art team's football sprite in four steps (3, 5, 7, 9 px) at fixed points of
its flight, never scaled smoothly; its ground shadow carries the true line.
The stage shows the twelve keepers from the front.

**Starting numbers.** 40 s, 12 shots, 3.2 s apart, flight 700 to 440 ms,
glove reach 30 u, body 34 u, par 6 (fix 1; weak median 6, strong 10).

### 3.5 Archery (`archery`)

**The moment.** The final end at the Olympic range: draw, settle, wind,
release, and the arrow lands in the gold. Six arrows give six small
climaxes, the wind makes each one different, and arrows landing on the same
target face are the clearest possible picture of a contest.

**Intro card.** Title `Archery`. Instruction: `Hold to draw, slide onto the
gold, let go to shoot.` How: `Aim off for the wind.` Gesture icon:
hold-drag-release.

**Control.** Press and hold anywhere to draw the bow (full draw at 0.6 s).
The sight comes up where the bow is raised: away from the gold, at a seeded
point 60 to 90 u from the centre (arrow 1: fixed, 70 u straight below), the
same for everyone. While held, it sways; slide the thumb (relative drag,
1:1, offset capped at 100 u from the centre) to bring it onto the gold and
hold it there against the sway. Aiming is the skill: a sight that started on
the gold would make the slide matter only for the wind. Let go to
shoot. Releasing before full draw sends a weak arrow that drops 40 u low.

**What the player sees.** The target face large in the upper half, a wind
flag and a number with an arrow (`WIND 4 →`) beside it, your archer at the
bottom drawing the bow (side view). While drawing, the sight (a ring) moves
over the face. Each arrow's hit shows on the face with its ring number;
rivals' arrows for the same end land on your face as they shoot, in their
colours with initials. Arrow pips (6) and the shot clock.

**How a round unfolds.** Six arrows on a shared schedule of 6.8 s each:
shot clock 5.5 s, then flight (0.5 s) and the score. Arrow 1 has no wind;
wind rises after that (seeded 0 to 6, the last two arrows the strongest).
Sway grows with fatigue: the longer you hold past 2.5 s, the wider it gets.
`LAST ARROW` on arrow 6. An arrow not shot in time scores 0 (`TIME`).

**Numbers.** Target centre (180, 260), radius 120 u, ten rings of 12 u; an
inner X ring of 6 u. Sway: a seeded smooth figure (two sines per axis),
amplitude 14 u for the first 2.5 s held, then growing by 8 u/s to 40 u (the
build's 40 u from the start was a stand-in for the missing aim). Wind moves
the impact 5 u sideways per point (30 u, two and a half rings, at 6). As built
(10 ring 8 u, X 4 u, rings 9 to 1 each 12 u wide outward): a weak player
(slides roughly onto the gold, ignores the wind) scores about 43, a strong
one about 54, one who never slides about 24. Par stays 42, 7 an arrow, a
score a newcomer reaches about half the time on a first play. Stronger wind
was tried and barely moved the weak score; the aim error is what separates
players.

**Scoring.** Higher wins: `points * 1000 + closeness`, points the sum of
ring scores (0 to 60), closeness the sum over arrows of `max(0, 120 - d)`
(at most 720). Shown as `52 pts` (the reveal line adds the X count). Ties are
rare. An unshot arrow is 0.

**Skill.** Settling quickly, before the fatigue; releasing at the slow part
of the sway near the middle; aiming off for the wind by the right amount.

**Stage.** One giant target face with every arrow in colour and initials,
arrows flying in; below it the shooting line, every archer drawing and
releasing (from the draw messages); leaderboard; header `Arrow 4 of 6`.

**Channel.** Normal `['n', arrow]` when the player starts to draw (the stage
animates their archer) and `['r', arrow, ring, x, y, total]` when it lands
(x, y relative to the centre, whole units; the score is computed from the
whole-unit impact so the stage gets the same number).

**One player and twelve.** Solo: par 42. Twelve: up to 72 arrows on a face;
arrows from earlier ends fade to 40% on the phone.

**Art.** Your archer side-on at `normal` (`bowDraw`, `bowHold`,
`bowRelease`, `prop: 'bow'`). The target face: rings 12 u (6 px) wide in the
standard colour pairs (white, black, blue, red, gold), each pair separated by
value, never by a thin line; ring numbers not drawn on the face. Arrow marks
are 3 x 3 px in the shooter's colour with an ink outline; yours are larger
(5 x 5).

**Starting numbers.** 42 s, 6 arrows, 6.8 s windows, 5.5 s shot clock, par
42.

### 3.6 Home Run Derby (`baseball`)

**The moment.** The home run derby: pitch after pitch, swing for the fence,
the crowd counts the home runs. Everyone faces the same pitch at the same
moment, so "Mum hit that one 431 feet" lands while you watch your own ball
fly.

**Intro card.** Title `Home Run Derby`. Instruction: `Tap before the ball
reaches the box. Hit it over the fence!` (the swing meets the ball 120 ms
after the tap; the first changeup and the first curve are named before they
are thrown and get the timing bar, fix 4) How: `Watch for the slow ones.`
Gesture icon: tap-timing.

**Control.** Press anywhere to swing, judged at the touch (`hold(true)`).
One swing per pitch; a press before the windup ends does nothing.

**What the player sees.** From behind your batter at the plate, the pitcher
(NPC) on the mound, the strike zone drawn faint. The ball comes in growing.
On contact, a field map inset slides in: your ball's arc and landing spot,
the fence at 400 ft, and the distance. Rivals' landing spots for the same
pitch appear on the map in their colours. HR counter and pitch pips (12).

**How a round unfolds.** 12 pitches, one every 3.4 s on a shared schedule
starting 0.8 s after go: windup 1.1 s, flight, result. Pitches 1 and 2 are fixed, slower pitches down the
middle at 600 ms (so a blind fixed-delay tapper tuned to them misses the
fastballs). Then seeded types: fastball (500 ms falling to 420 ms by
the end), changeup (same windup, 780 ms), curveball (620 ms, drops 30 u sideways to its path; its drawn speed towards the plate is steady, so it never looks like a changeup early: polish 5).
More changeups and curves late. `LAST PITCH` on 12.

**Against a metronome (fixes 1 and 2).** Pitches 2 to 12 have a seeded windup of
0.9 to 1.4 s (the same for everyone), so a tap at a fixed delay after the
schedule misses; only pitch 1 is fully fixed. At least 4 changeups, one in
pitches 3 to 6. The home-run window is +-35 ms on pitches 1 to 9 and +-25 ms
on pitches 10 to 12 (at +-30 throughout, a newcomer hit 2 of 12). Every contact says early or late in
words, and the feet total is in the HUD.

**Timing.** The error e = touch time + 120 ms (the swing) minus the ball's
arrival time. |e| up to 35 ms (25 on pitches 10 to 12): a home run, 400 to 470 ft (more for smaller
|e|). beyond that to 100 ms: in play, 380 down to 150 ft. Beyond 100 ms: a miss
(`STRIKE`). Early hits are pulled, late ones go the other way (the angle is
e scaled to +-45 degrees), so the map shows where you were early or late.

**Scoring.** Higher wins: `homeRuns * 10000 + totalFeet`. Shown as
`5 HR, 2140 ft`. Ties: feet. Nobody is unfinished.

**Skill.** Timing; recognising the changeup from the ball's speed in its
first few frames; adjusting as the fastball gets quicker.

**Stage.** The stadium from above: every hit flies out as an arc in the
batter's colour, with a `HOME RUN` callout and name for each; the leaderboard
under the header `HR  FT`, rows `7 3203` (home runs, then total feet, the
tie-break), equal text ties; header `Pitch 9 of 12`. The stage world is 188 px
wide, not 212, so a row has room for a seven-letter name beside the score
(round 3: at 212 every name was cut to three letters).

**Channel.** Normal `['r', pitch, feet, angle, total]` (feet 0 for a
strike; `total` lets a reloaded phone rebuild its pitches).

**One player and twelve.** Solo: par at the weak median (fix 1 sets it). Twelve: map dots get initials
only for home runs.

**Art.** Your batter side-on at `normal` beside the plate (side view,
because a batter stands side-on to a camera behind the plate: `batStance`,
`batSwing`, `cheer`, `slump`); the pitcher is the front-view opponent at `far`
(`pitchWindup`, `pitch`), the catcher back-view `catcherCrouch`. The ball is
game-drawn white with an ink outline, stepping 3, 4, 5 px at fixed points of
its flight, and the sky and stands along its path are flat dark bands so it
never crosses detail. The field-map inset uses 3 x 3 px landing marks with
outlines.

**Starting numbers.** 42 s, 12 pitches, 3.4 s apart, HR window +-35 ms (+-25 on the last three), par
the weak median (a newcomer who reads the pitch type 60% of the time, +-50 ms).

### 3.7 Keirin (`cycling`)

**The moment.** The keirin: the riders sit behind the pacer for laps, the
pacer pulls off, and it becomes a flat-out sprint where the one who goes too
early fades. Two acts: patience, then a finish that turns.

**Intro card.** Title `Keirin`. Instruction: `Hold when the pacer speeds
up. At the bell, sprint on GO!` How: `Save your legs for the bell.` Gesture
icon: hold-modulate (caption `HOLD AND LET GO`).

**Control.** Press and hold anywhere to pedal hard; let go to ease off. That
is all: it is a throttle.

**What the player sees.** A side-on track segment that follows you, the
banking drawn behind; your rider in the middle; the pacer (an NPC on a
derny) ahead; behind the pacer a green slipstream zone. A stamina bar. In
the sprint, a "reach" marker on the track ahead: how far a full sprint would
take you from here on the stamina you have. A lap counter. Rivals: ghost
riders on the same track at their distances (on screen when close, edge
markers when not). Rival strip.

**Fix 8 redesign (supersedes the act-one rules below where they differ).**
Seven rounds showed that position behind the pacer is all or nothing: a rider
either keeps the tow (and is then as fast as anyone) or loses it (and does
not finish), and every setting between those was measured to split riders
into the two groups. So in act one position no longer decides anything; legs
do. You cannot lose the pacer: you ride in its wake for both laps. Each surge
is a timed event: hold through `PACER SPEEDS UP` and you stay sheltered at no
cost; hold late, short or not at all and you take the surge in the wind
(`IN THE WIND`, legs lost in proportion to how much of it you missed; the
first speed-up of the race is a free lesson, `IN THE WIND: 1 FREE`, and a
full miss then costs from 25 legs rising to 45 by the bell: fix 9).
Holding at any other time drains legs, holding through `PACER EASES` costs
more (`TOO CLOSE`), and easing in the wake refills slowly. Everyone reaches
the bell, with the legs they have saved, and the bell lap is unchanged: wait
for `GO`, sprint, and the legs you carried decide how far the sprint lasts.
In act two the floor is 10 m/s for every rider, holding or easing (fix 9:
a rider holding with no legs must never be slower than one who coasts), so
every rider with no legs, idle included, arrives together at the bottom and
nobody fails to finish. But a rider whose hold began with at least 30 legs and
ran dry in act two blows up (`BLOWN UP`, 6 m/s for 3 s, then the floor: fix
11), so launching before `GO` still costs, while a tired rider dabbing at
the pad never blows up. `LEGS LOW` always comes at least 1 s before a
blow-up, on either flag; after `GO` it is the one line allowed beside `GO!`, with
`LEGS GONE: EASE OFF` for a rider still holding on empty legs after a spell.
Every rider with the phone in hand finishes. Card: `Hold when the pacer speeds up. At the bell,
sprint on GO!` / `Save your legs for the bell.`

**How a round unfolds.** Act one (two laps, about 25 s): follow the pacer.
Easing in the zone you draft: stamina refills (holding in the zone gains
nothing), and you are towed: your speed follows the pacer's, its steady rise
included, so you stay where you are in the green (fix 6; before it, the
rising pacer slid an easing rider out in about 2 s and first rides emptied
their legs chasing). Only a surge moves you: on `PACER SPEEDS UP` an easing
rider drifts back, and about 1 s of holding at the tell keeps the green; that
answering of surges is act one's skill.
`CLOSING FAST: EASE NOW` warns a rider who is holding and closing on the
zone at more than 1.5 m/s, at least 1 s before contact. Too far back you lose
time and stamina refills slowly; too close (overlapping wheels) costs: the
first touch of the race 10 stamina and no wobble (`TOUCHED: 1 FREE`), every
later one a 1.2 s wobble, 20 stamina and a drop back (`TOUCHED WHEELS`). The pacer surges and eases on a seeded
pattern; a puff of exhaust and `!` over the derny 0.6 s before a surge are
the tell. Act two (from the bell, when the pacer completes its second lap,
`BELL LAP`): the pacer pulls off and the last lap is yours;
holding drains stamina, and at zero your power drops to 40% (`LEGS GONE`).
In act two easing slows you towards 11 m/s, never to a standstill, and with
`LEGS GONE` you still roll at 10 m/s; easing out of the zone refills +4/s, so
a rider dropped in act one still finishes (fix 6). In act one there is no
floor: a rider who never presses slows to a crawl and does not finish (fix 7).
From the pull-off the reach marker is a flag on the track, red with `WAIT`
until a full sprint on your stamina covers the line or 110 m remain,
whichever comes first, then yellow with `GO` (`SPRINT ON GO`, then `GO!`).
The flag is never green: green means only the zone (fix 3). A rider who
reaches the pull-off with a full bar and eases sees `GO` within about 3 s. `PROJ` before the bell projects
from your own stamina trend over the last 3 s (in or out of the zone), and its
last lap eases when the legs are gone, so a rider burning legs sees it climb;
it is never below the fastest possible (fix 5). The stage shows each phone's
own projection (a field of `'p'`), with `minNameChars: 5` so tenths show. The header says `BELL LAP`
only on each rider's own last lap. Finish line, then your time.

**Numbers.** Track lap 160 m; race 3 laps (480 m). Speeds in m/s: pacer 9
rising to 12.5 with surges of +-1.5 every 3 to 5 s (the first at 5 s +- 1.5 s,
all by seed), never easing faster than a drafting rider does, so letting go at
the zone's leading edge never touches; holding gives power that falls
with speed (`ACCEL * (1 - v / 25)`, ACCEL 10 m/s^2, fix 3) and drag grows
with speed (0.145 v, 0.112 v in the slipstream), so a steady share of holding
settles at a speed that rises with it, a full hold near 17 m/s (fix 2;
with a flat 3.0 m/s^2 up and 0.8 down, a blind 30% duty climbed to top speed
and beat the careful riders).
Slipstream zone: 0.5 to 5 m behind the pacer's wheel (fix 3; 2.5 m before,
and riders chasing back after a surge overran it into the wheel); easing in
it slows you towards the pacer's speed at 2.5 m/s^2 on top of drag, stopping
at the pacer's speed; overlap below 0.3 m.
Stamina 0 to 100: +8/s easing in the zone, 0 holding in it, +4/s out of it (fix 6)
and easing, -17/s holding out of the zone, -12.5/s holding in the sprint, and
2 for each fresh press, so mashing drains the legs (fix 3); on empty a rider
bleeds speed down to 10 m/s (fix 6), never below. Launching at the right point
matters: launching on `GO` beats launching 2 s early or late. Fix 3 measures:
fastest possible 36.8 s, strong 37.3 s, weak 41.7 s (par), blind metronomes
43.4 s and slower.

**Scoring.** Lower wins: finish time in ms. Shown as `35.21s`. Did not
finish: `44000 + 20 * metres left`. Ties: ms.

Degenerate inputs lose: holding all race at least 3 s behind a weak player,
and a blind metronome (hold 300 or 500 ms of every second) behind the weak
median.

**Skill.** Feathering the throttle to sit in the zone through the surges
(reading the tell), arriving at the bell with a full bar and close to the
pacer, launching on time.

**Stage.** The velodrome oval from above with every rider as their head
icon going round (no figures from above), the derny as a marker until it
pulls off; under it a side-view finish cam with the leading six as figures;
the bell, the order at the line; leaderboard; header `2 laps to go`, `Bell
lap`.

**Channel.** Kit ghosts `['g', 0, d]` (d = distance in decimetres) with pose
code (seated, standing, slumped), and normal `['f', ms]` at the finish.

**One player and twelve.** Solo: par ghost at 40.8 s. Twelve: rival riders at
`far` on the banking behind your line (see Art).

**Art.** Side view: your rider at `normal` (`pedal`, `pedalSprint` when
holding, `bikeArmsUp`, `bikeSlump`), the derny (art team prop) ahead. Rival
riders solid at `far` with name tags, on two depth rows of the banking behind
your line so they never cover you. The track is flat tone with lane lines; the
slipstream zone is the one bright shape on it.

**Starting numbers.** 44 s, 480 m, bell after two pacer laps (about 25 s), par
40 800 ms (fix 2: the weak median; strong 37.4 s, fastest possible 37.0 s;
a steady 30% hold settles at 10.9 m/s in the open and 12.5 in the
slipstream, 100% at 18).

### 3.8 100 Metres (`sprint`)

**The moment.** The 100 m: set, the gun, the drive from the blocks, top
speed, the line. Everyone is in the next lane, the purest picture of rivalry.
One 100 m is too short for a round, so it is three races (a heat, a semi and
a final) on a shared schedule, timed in total: a false start in the heat can
still be won back in the final.

**Intro card.** Title `100 Metres`. Instruction: `Tap on the gun, then on
the beat. Lowest total over three races wins.` How: `On the beat, not faster.`
Gesture icon: tap-rhythm.

**Control.** Press anywhere, judged at the touch. The first press after the
gun is the start. Then each press is a stride; it should land when the
stride meter's marker reaches the green zone. Only the first press in a
stride's window counts; a press outside the window, or a second press in
the same window, is a stumble. So mashing loses clearly: at any rate it is
slower than 12 s a race.

**What the player sees.** The broadcast side view, as on the stage: lanes
run left to right, stacked up the screen in shallow perspective (each lane
further back is drawn a few px higher and first, so near runners overlap far
ones); your lane is the front one, your runner large; rivals run in the lanes
behind at their positions, smaller. The camera follows you along the track,
so a rival ahead is ahead on screen (edge markers with initial when off
screen). Distance markers every 10 m, the finish line. The stride meter at the bottom: a marker sweeps towards a green zone,
with footprints alternating left and right. Before the gun: `ON YOUR MARKS`,
`SET` (characters in blocks), then the flash. Race pips (3) and your total.

**How a round unfolds.** Three race windows of 14 s from go (at 0.5, 14.5,
28.5 s). In each: marks at the window's start, set at 1.5 s, the gun 0.8 to
1.5 s after set (seeded per race, the same for everyone), the cut-off 12 s
after the gun (fix 3, in a 15 s window; the countdown says
`FINISH INSIDE 12 S`); the result shows over the next window's marks. Presses before
set are ignored. A press between set and the gun is a false start: `FALSE START +0.5s`, and your runner starts 0.5 s after
the gun. Race 1 is the forgiving one: the stride window is wider (+-80 ms).
Race 3 is announced `FINAL`.

**Stride model (one rule: gears).** The runner is in one of five gears,
each a fixed stride period and a target speed: 520, 440, 370, 310, 270 ms
(the target speeds are tuning values, never shown; as built after fix 2
10, 11.5, 12.2, 12.6 and 13 m/s from a 4 m/s start, and FLYING 17: a better
runner gains from the shorter stride period, the perfects and FLYING more
than from the low gears' speed). The speed eases towards the gear's target stride by
stride, so the drive from the blocks is gradual. Three hits in a row (good
or perfect) shift up one gear. A miss or a stumble costs speed and resets
the run of hits, but shifts down a gear only when it is the second failure
within four strides: one slip is forgiven, a newcomer is not stuck in low
gears (with a down-shift on every failure, a player who presses 70% of the
beats ran 43 s, nearly as slow as mashing). The run of perfects for FLYING
counts through the shifts. The beat holds steady within a gear, so a rhythm player
can lock on, and the drive is short (`GEAR 3` and so on shown on the meter). In top gear, six perfects in a row is `FLYING`:
target 14 m/s, period 250 ms, lost on the first stride that is not
perfect. A press within 25 ms of the beat is perfect, within 80, 70 and 60 ms
good in races 1, 2 and 3 (`SMALLER WINDOW`, drawn narrower each race). No press in a window: a miss, speed times 0.88. A press
outside the window or a second press in it: a stumble, speed times 0.85.
Targets (three-race totals, medians of 40 seeds, fix 4): all
perfect 24.2 s; a strong player (±35 ms) 26.4 s; all good 26.9 s; a 90%
player 28.4 s; a weak one (presses three beats in four, ±60 ms, a false
start one race in three) 31.1 s, finishing all three races on 36 seeds of
40; a newcomer pressing 60% of beats 34.9 s; mashing at any rate from 5
to 17 taps a second slower than 12 s. Par is the weak median, 31 000
(fix 6; 30 000 before the late tap counted once). Cut-off 12 s
after the gun. The first two strides of race 1 (polish 7: a newcomer sees one sweep before being judged), the first stride after an up-shift and the first two after a down-shift are
free (a slip on them costs nothing; `NEW BEAT`, `SLOWER BEAT`). A slip is a
beat with no tap or a tap off the beat, counted by two pips beside the gear
(fix 5), and at most one down-shift happens in any four strides, so
shifts never start a cascade. A beat already counted as a stumble
is not also a miss, and a late tap (within half a period after a missed
beat's window) is judged against that beat: one slip, `LATE`, never a second
slip on the next beat (fix 6; early and late cost the same). A free stride
shows `FREE` in yellow, never a red miss. Par is the weak median (fix 6
re-measures it). The phone shows the overall place from the same live score
as the stage (`3RD OVERALL`), the race place only after each finish; board
rows for runners still going show their projected total, so the column is
one quantity in order. `CUT-OFF IN N` only when the projected race time is
over 11 s.

**Scoring.** Lower wins: the sum of three race times (gun to line, ms, with
reaction time and false-start penalties included). A race not finished by
its cut-off counts `10500 + 150 * metres left`. Shown as `29.84s`. Ties: ms.

**Skill.** Reaction to the gun without jumping it; keeping the beat as it
speeds up; not panicking when a rival pulls ahead.

**Stage.** The broadcast side view: every lane across the TV, runners
running left to right, the clock, a photo-finish strip with places after
each race; leaderboard with the running total; header `Race 2 of 3`.

**Channel.** Kit ghosts `['g', lane, d]` (d = decimetres) with pose code
(blocks, set, run, stumble), normal `['s', race]` on a false start and
`['f', race, ms]` at each finish.

**One player and twelve.** Solo: a par runner in the lane behind yours (par
30 s total, so 10 s a race). Twelve: the back lanes compress; your lane stays
full size.

**Art.** Side view: your runner at `normal` in the front lane
(`sprintMarks`, `sprintSet`, `sprintStart`, `run`, `stumble`, `dip`); rivals
at `far` in the lanes behind, solid, with name tags (initials when more than
six). Lanes flat track tone with white lane lines 1 px only where they are
not judged.

**Starting numbers.** 43 s, three 14 s windows, beat window +-60 ms (+-80
in race 1), par 31 000 ms. The stage board passes `minNameChars: 5`
so running rows keep their tenths: in a sprint the tenths are the race.

---

## 4. Characters, poses and props

The art team is building twelve characters on one rig with: idle, run cycle,
sprint start, throw/pitch, bat swing, kick, draw a bow, ski tuck and lean,
pedal, curling delivery and sweep, catch/carry, cheer, slump, fall. Every
game also uses idle (ready state), cheer (a good result, the finish) and
slump (a bad one) on the phone and the stage.

### Views

The rig is side-view today (`docs/art.md`). The owner has decided the art
team will add a back view of the players' characters and a front-view
generic opponent. Which game needs what:

- **Side only** (buildable now): Curling (characters in the side-view
  delivery cam under the sheet), Archery, Keirin, 100 Metres (side-view lanes
  on the phone and the stage), Slalom (a side-view skier on a plan-view
  course: the back-view skier failed the art team's test), and the stages of
  Breakaway and 100 Metres.
- **Back view of the player's character**: Breakaway (the runner), Penalty
  Save (the keeper). Home Run Derby's batter stands side-on (side view).
- **Front-view opponent** (one generic character in the charcoal kit, not
  twelve): Breakaway's defenders running at you and tackling, Derby's
  pitcher, Penalty Save's taker.

The build order (section 7) puts the side-only games first.

### By game

| Game | Uses from the rig | Missing (please add) | Props |
| --- | --- | --- | --- |
| Curling | `curlDeliver`, `sweep`, `idle`, `cheer`, `slump` (side view, in the delivery cam) | none | stone (tinted handle), brush, ice sheet tile, house rings, hack, granite guard stone |
| Slalom | ski tuck, ski lean (both sides), fall (into nets), cheer | ski push-off from the start gate (poles) | skis and poles, slalom gate poles red and blue, start hut, finish banner, netting, snow and tree tiles |
| Breakaway | run cycle, catch/carry, fall (tackled), cheer | run carrying the ball (carry over the run cycle), sidestep plant, diving to ground the ball (try); NPC: front-view run, tackle lunge | rugby ball, posts, try line and pitch markings, touch flags |
| Penalty Save | catch, fall, cheer, slump; NPC: run, kick | keeper set stance (crouched, arms wide), keeper dive (left and right, high and low; one dive pose rotated is acceptable) | goal frame and net (with a ripple frame), football, gloves, penalty spot |
| Archery | draw a bow, idle, cheer, slump | full-draw anchor hold and release follow-through, if "draw a bow" is a single frame | recurve bow, arrow, quiver, target face on stand, wind flag |
| Home Run Derby | bat swing, idle, cheer, slump; NPC: throw/pitch | batting stance (bat raised, ready); NPC: pitcher windup, catcher crouch | bat, helmet, ball, home plate, mound, fence and distance markers |
| Keirin | pedal, cheer, slump | out-of-the-saddle sprint pedal, arms-up victory on the bike, slumped on the bike | track bike, helmet, derny (motorbike and NPC rider), track tiles with banking, finish line, bell |
| 100 Metres | `sprintSet`, `sprintStart`, `run`, `cheer`, `slump`, `fall` (side view) | "on your marks" (crouched in the blocks, before `sprintSet`), dip at the line, stumble | starting blocks, lane lines and numbers, finish line, photo-finish strip, starter's flash |

### Rig-wide requirements

- The kit (shirt and shorts) is a recolourable region, tinted with the
  player colour, so a character and its ghost are recognisable by colour on
  a phone at 28 u tall.
- A charcoal NPC kit variant (and a referee or official is not needed).
- Poses are frame sequences that can be driven by game time (the frame is a
  function of t, not of an animation timer), so every phone and the stage
  draw the same frame.
- A head-only crop of each character for the leaderboards and the rival
  strip.
- An animated hand for the ready-state demonstrations (R2): press, hold,
  drag, pull back and release, tap twice in rhythm.

---

## 5. Platform requirements

None of these exists today. R1, R2, R4, R6, R7 and R8 must land before the
first builder starts; R3 and R5 can land with Curling.

- **R1. Character drawing (the art team's pixel kit, `docs/art.md`).**
  `drawCharacter(c, x, y, { player | character+colour, anim, t, view, facing,
  prop, alpha, size, scale })`, `drawProp`, `drawHead`. Players choose their
  character in the lobby; it reaches games as `MinigamePlayer.character`.
- **R2. The intro card says how.** (The art team renders the intro cards in
  `src/play/` and `src/stage/`; Phase 0 adds the data and the in-game hint.)
  `MinigameMeta` gains `howTo: string` (the second line) and `gesture` (one of `pull-release`, `hold-sides`, `drag`,
  `tap-spot`, `hold-drag-release`, `tap-timing`, `hold-modulate`,
  `tap-rhythm`). The phone's and the stage's intro cards show both, the
  gesture as an animated pixel hand. The pixel kit provides
  `drawGestureHint(c, gesture, x, y, t, caption?)` for the ready state (T2).
- **R3. Ghosts carry a pose.** `kit.ghosts.publish(x, y, s?)` with a small
  integer state (pose code), sent as `['g', x, y, s]`; `poses()` returns it.
  Each game maps its codes to rig anim names in a table in its `logic.ts`.
  The arena stage helper ignores it.
- **R4. Sports stage and rival helpers.** `src/minigames/kit/sports.ts`:
  - `ResultBook`: pure; fed with the stream, it keeps each player's latest
    `'r'` message and what the game derives from it (`score`, a text);
    `standings()` sorted by the game's direction. Used by phones and stage
    alike, so they agree.
  - `drawRivalStrip(c, book, me, par)`: the S3 strip.
  - `mountSportsStage(container, ctx, { aspect, drawWorld(c, t), standings(),
    status() })`: the world canvas on the left, the leaderboard on the right
    in the stage's style, header text from `status()`. Built on the same
    pieces as `mountArenaStage`.
- **R5. Par.** Each game's meta gains `par: number` (in score units: Curling
  180, Slalom 34000, Breakaway 20000, Penalty Save 70000, Archery 42000, Derby
  40000, Keirin 40000, 100 Metres 30000), used by
  the rival strip and drawn in the world by the game.
- **R6. Parked games.** `MinigameMeta.parked?: boolean`. The Director never
  picks a parked game at random; an explicit playlist may name one. New games
  start parked and are unparked when the critic passes them; Stack and Blind
  Maze end parked. The only server change in this plan: one filter in the
  Director's random pick (`!g.parked`), with a test in
  `test/server/director.test.ts`. No wire, relay or protocol change.
- **R7. Step mode for the critic.** On the dev page, `&step=1`: the kit's
  session clock is driven by the page instead of `performance.now()`;
  `window.__devStep = { advance(ms), t() }`; the countdown and the intro card
  (title, instruction, how, gesture) are shown as on a phone. Pointer events
  dispatched at the canvas are judged at the stepped time. Only the dev page
  enables it; the shell and the server are untouched.
- **R8. One file per game for scripted players.** `scripts/e2e.mjs` and
  `scripts/bots.mjs` load a game's e2e player (`scripts/e2e-players/<id>.mjs`:
  its `GAMES` entry, score text and in-page player) and its bot
  (`scripts/bot-players/<id>.mjs`: plan and sender) from a file of its own
  when one exists. The old games keep their entries where they are until
  retirement. Then a builder never edits a shared script.

Not needed: any change to `src/shared/protocol.ts` or the relay. Every game
here fits the channel's limits (at most 8 ghosts and 1 normal message a
second per player; the largest message, Curling's house, is under 60 bytes).

---

## 6. The critic

A gameplay critic (an Opus agent) judges each game after its builder reports
it finished, cold, as a new player would meet it. Its focus, from the brief:
how playable it is for a new player seeing it for the first time under
pressure, whether there is a sense of competition, how obvious it is to
play, and whether there is a challenge.

### What the critic is told and not told

Told: the game id and how to open it (the dev page in step mode, R7; the e2e
`--shots` run), the procedure and rubric below, the owner's three likes and
taste notes, the screen size (390 x 844), and the rule that it may act only
on what its screenshots show.

Not told until the cold plays are done: this design document, the builder's
report, and the code. It must not read `src/minigames/<id>/`, the debug
objects or the bots before its first verdict on "obvious to play". After the
cold plays it may read section 3 of this file, to say whether a failure is
the design's fault or the build's.

### Procedure

1. **The card.** Open `dev-games.html?game=<id>&step=1&players=1`.
   Screenshot the intro card. Write down, from the card alone: the goal, the
   gesture, and what scores.
2. **The countdown.** Step through the 4 s countdown, a screenshot every
   second. Write down any change to what it believes, and its plan for the
   first two seconds of play. This is the "four seconds to work it out" test.
3. **The first play, under pressure.** Play the whole round in step mode
   with the human rule: take a screenshot, decide, then the input happens
   no earlier than 250 ms of game time after the screenshot it was based on
   (a human's reaction); between screenshots the game advances by at most
   200 ms. Inputs are pointer events at screen positions it chose from the
   screenshots. Record each decision in one line (what it saw, what it did,
   what happened), the score, and the first moment it understood something
   it had not understood from the card and countdown.
4. **Two more plays.** Plays two and three, same rule, new seeds, to see
   whether it gets better and whether it can tell why.
5. **The floor and the ceiling.** Run the e2e player at its three levels
   (`npm run e2e -- --games <id> --shots DIR`): good, bad, idle. Read the
   scores and the screenshots.
6. **Competition.** From the same e2e run (three phones and the stage):
   pick phone screenshots mid-play and say for each whether a rival is
   visible in the world and who is leading. From the stage screenshots: can
   a viewer across a room name the leader and see everyone? Then open
   `dev-games.html?game=<id>&players=4&split=1&stage=1` for a look at four
   copies and the stage view together.
7. **Pressure over time.** From the skill-test output (section 7) and the
   e2e logs: when is the first moment a player can lose anything, how many
   attempts there are, and how often the lead changes in the last quarter.
8. **Verdict.** Score each criterion below, give PASS or REVISE, and list at
   most five changes, most important first, each one concrete enough to
   build ("make the gap of gates 1 to 4 140 u", not "make it easier").

### Rubric

Each criterion is scored 1 to 5. PASS needs at least 4 on every one; a 2 on
any one is a REVISE regardless of the rest.

**Obvious to play.**
- 5: from the card and countdown alone, it states the goal, the gesture and
  what scores correctly, and its first input in play is a valid one.
- 4: one of the three was wrong or missing before play, and the game's own
  prompts put it right within the first attempt.
- 3: it needed two attempts to understand the control or the scoring.
- 2 or 1: it discovered a rule that changed its score only after the round,
  or never understood one.
- Also checked: every outcome had a word label at the place (T5); no hidden
  rule (T6); prompts readable at 390 x 844.

**Playable by a newcomer under pressure.**
- 5: with the 250 ms rule, its first play scores at least 40% of the good
  e2e player's score (for lower-wins, its time is at most 1.4 times the
  good player's), and it never felt rushed into a mistake by the interface
  rather than the game.
- 4: at least 30% (or 1.6 times).
- 3: it was beaten by the bad e2e player.
- 2 or 1: it was beaten by the idle player, or something could be lost in
  the first 2 s.
- Also checked: nothing ends early (P1), the first attempt is the easiest
  (T3), no more than 5 inputs a second needed (P5).

**Sense of competition.**
- 5: in every mid-play phone screenshot of the e2e run a rival is visible in
  the world (S1) and the leader can be named from the phone and from the
  stage; the stage shows everyone in the world with a live leaderboard (S4);
  the last attempt or last quarter changes the lead in at least a quarter of
  the skill-test runs between close players (P4).
- 4: all of that, except that the lead changes late less often (at least one
  run in eight).
- 3: rivals are visible only in a scoreboard on the phone, or the stage is
  only bars.
- 2 or 1: no rival visible during play.

**Challenge and room to improve.**
- 5: its third play beats its first and it can say why; the good player's
  score is at least 1.5 times the newcomer's (lower-wins: the newcomer's
  time at least 1.2 times the good player's); the good player is under 90%
  of the maximum possible; the last third is visibly harder (P3).
- 4: all of that but no clear improvement over its own three plays.
- 3: the good player maxes it or nearly, or a newcomer is as good as the
  good player.
- 2 or 1: no skill involved, or impossible.

**Taste (a note, not scored).** Played straight, all ages but not childish,
not a frenzy, feels like the sport. Any concern here goes to me, not into
the verdict.

### The loop

A REVISE goes back to the same builder with the critic's list. The critic
then re-runs only the plays and criteria the changes touch. After two
REVISE rounds on one game I decide: accept, change the design, or drop the
problem to the owner.

---

## 7. The build plan

### Phase 0: platform (before any builder starts)

Two Sonnet builders in parallel, briefed by me, after the pixel kit core has landed:
one for the pool, meta, dev page and scripts, one for the sports kit helpers.

1. R6 (parked), R8 (per-game script files), R2 (meta `howTo` and `gesture`,
   intro cards, gesture hint), R7 (step mode), R4 and R5 (sports helpers, par),
   R1 wiring if the art team has not provided it.
2. **Stubs for all eight games**, so builders never edit shared files: a
   folder per game with a compiling `index.ts` (a placeholder "coming soon"
   canvas), `logic.ts`, `stage.ts`; the meta entries (title, instruction,
   howTo, gesture, duration, scoring, `live: 'custom'`, `minPlayers: 1`, par,
   `parked: true`); `formatScore` cases; loaders in `index.ts`; entries in
   `stage-views.ts`; empty per-game e2e and bot files. Commit.

From then on the shared files have exactly one line per game in each, all
written up front. A builder who needs a shared file changed (a kit addition,
a meta number) asks me, and I make the edit.

### Build order

| Wave | Games | Why |
| --- | --- | --- |
| A | Curling | Lowest design risk (it is Slide plus), side view only, and the pathfinder: the first game in pixel mode, the first use of the characters, the results messages, the rival strip, the sports stage helper and the critic loop. I review its code before wave B copies the patterns. |
| B | Archery, 100 Metres, Keirin (in parallel) | Side view, released. Between them the other patterns: marks on a shared target (Archery), a lane race with ghosts and a synchronised start (100 Metres), a ghost race with a throttle (Keirin). |
| C | Home Run Derby, Penalty Save, Slalom (in parallel) | Released (side-view batter, back-view keeper and dives, front-view taker and pitcher; Slalom's side-view skier on the plan-view course, redesigned after the back-view skier failed). |
| D | Breakaway | The most complex simulation, so it comes with every pattern settled. |

At most three builders at once: they share the machine for typecheck,
tests, builds and e2e runs. The critic for a game runs as soon as its builder
reports, while the next wave builds.

### What a builder gets

Each builder is a Sonnet agent with this brief:

- `CLAUDE.md`, `docs/minigames.md` (the contract), sections 1, 2, 4 and its
  own game's part of section 3 of this file, and the pixel kit's API.
- The reference code to read: `src/minigames/slide/` (Curling copies its
  input and aiming code, since Slide is retired), `src/minigames/rail/`
  (ghosts on a course), `src/minigames/tiles/` (a game and its stage view),
  the kit, and Curling once it has passed.
- **What it owns:** `src/minigames/<id>/`, `test/minigames/<id>.test.ts`,
  `scripts/e2e-players/<id>.mjs`, `scripts/bot-players/<id>.mjs`. Nothing
  else. It never edits a shared file, never runs `git add .` or
  `git commit -a`, and commits only its own paths, by name.
- **Living with the others:** the checkout is shared, so another builder's
  folder may be half-done. Keep your own folder compiling at every save (Vite
  bundles every game). If typecheck fails only in someone else's folder, say
  so in the report and carry on. Run e2e on your own port
  (`--port 87xx`, given in the brief).
- **Definition of done:**
  1. The game as designed, against the section 1 checklist, with the debug
     object (section 2).
  2. Unit tests of `logic.ts`, including the **skill test**: three scripted
     players (strong, weak, idle) run on the rules over 40 seeds. It asserts
     that strong beats weak in at least 90% of seeds and weak beats idle in
     all; the strong player's median is under 90% of the maximum possible;
     the final attempt (or last quarter) is worth at least 20% of the strong
     player's total; and it prints the medians and the par it suggests.
  3. The stage view on the sports helper, with `status()`.
  4. A bot in `scripts/bot-players/<id>.mjs` that plays plausibly and sends
     the game's messages (ghosts, results), so a one-phone test with bots
     shows rivals in the world (the owner's way of testing).
  5. An e2e player at three levels (good, bad, idle) in
     `scripts/e2e-players/<id>.mjs`, with the expected score text, and checks
     that every phone draws the other two in its world (`rivals()`) and that
     the stage's `standings()` agree with the server's results.
  6. `npm run typecheck`, `npm test` and
     `npm run e2e -- --games <id> --port N --shots DIR` pass. Report with the
     skill-test medians, the screenshots folder, the deviations from the
     design and why, and what it would tune next.

### Unparking

A game that passes the critic is unparked (I flip `parked` in meta). Until
then it is playable only by explicit playlist
(`npm run party:tunnel -- --playlist curling`), so a half-built game is never
picked at random in a party the owner plays.

### Retiring the old games (after all eight have passed)

The pool becomes the eight. Stack and Blind Maze stay, parked. The other
twelve go: Thumb Sprint (`masher`), Dead Centre (`timing`), Echo (`memory`),
Last Tile (`tiles`), Beam Jump (`beam`), Rail Rush (`rail`), Slide (`slide`,
its good parts now in Curling), Crack the Vault (`vault`), Overcharge
(`charge`), Fuse (`fuse`), Crossfire (`crossfire`) and Power Struggle
(`power`). One Sonnet helper does it, in one commit, with this checklist:

1. Delete their folders in `src/minigames/`, their meta entries,
   `formatScore` cases, loaders and `stage-views.ts` entries, their
   `test/minigames/*.test.ts`, their e2e and bot player files, and
   `scripts/e2e-wave2.mjs`.
2. Tests that use those ids as examples (`test/server/director.test.ts`,
   `test/server/game.test.ts`, `test/play/logic.test.ts`,
   `test/stage/imports.test.ts`, which names `tiles`): switch them to the new
   ids or to neutral fake metas, keeping what they test.
3. Coverage that lived in a retired game moves to a sports game, so nothing
   is lost: the e2e checks of ghosts on the phones, the stage view, and a
   stage reload in the middle of a round move from Last Tile to Slalom; the
   phone-reload-mid-round checks move to Penalty Save (its state is rebuilt
   from the stream). The default e2e party becomes `curling, sprint, skiing,
   football, archery`; `--all` adds `baseball, cycling, rugby, stack, maze`.
4. Kit and script pieces that only retired games used: `mountArenaStage`
   and `stageview.css` (if no sports view uses them), `GhostBook` stays
   (ghosts), `scripts/game-logic.mjs` stays if any bot runs a game's rules.
   Remove what is unused, with its tests.
5. Docs: `docs/minigames.md` keeps the contract (shared rules, the channel,
   ghosts, stage views, reloading mid-round, examples rewritten to the new
   games) and lists Stack and Blind Maze as parked, pointing to this file for
   the eight. `README.md` and `CLAUDE.md`: the e2e description, debug
   handles, the bots, "Trying the team games with one phone" (rewritten for
   rivals in the sports games), "Not yet verified". `docs/design.md` if it
   names a retired game.
6. The gate: `git grep -nE` over `src test scripts docs README.md CLAUDE.md
   dev-games.html` for the twelve ids as quoted strings or paths
   (`'tiles'`, `tiles/`), their debug handles (`__tiles`, `__beam`,
   `__rail`, `__dbg`, `__vaultDebug`, `__fuse`, `__crossfire`, `__power`)
   and their titles finds nothing except this file's retirement list; then
   typecheck, `npm test` and `npm run e2e -- --all` pass.

---

## 8. Decisions for the owner

1. **Football is the goalkeeper.** Saving penalties makes a better minigame
   than taking them (a decision on every shot, and a dozen keepers diving
   on the TV). Say if you want to be the taker instead.
2. **No knockouts anywhere.** Every game plays to the end; mistakes cost
   points or time. This follows "pressure that isn't over super quickly",
   but it drops the sudden-death feel of Last Tile.
3. **100 Metres is three races** (heat, semi, final, times added), because
   one 100 m is over in ten seconds.
4. **Characters: chosen or assigned?** Does each player pick one of the
   twelve in the lobby, or is it given by join order with their colour?
   Picking is nicer and needs a lobby screen; assigning needs nothing.
5. **Count of games retired.** The brief says "the other eleven"; keeping
   Stack and Blind Maze out of fourteen leaves twelve, Slide included. This
   plan removes Slide too, since Curling replaces it.
6. **Par.** A solo player plays against a fixed par per game, shown in the
   world. Fine as a constant, or would you rather see your best from earlier
   parties (that needs storage on the phone)?
