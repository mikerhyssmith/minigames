# Minigame designs

The build spec for the minigame pool. `docs/design.md` covers the product;
this file covers what each game is and the contract it is built on.

## Tone

All-ages, not for kids. Games are mechanics first, set in clean arcade
arenas: platforms, hazards, machines. No jokey premises. The humour comes
from failing and from rivalry. A game is 20 to 35 seconds, has one rule that
is understood at a glance, and has room to get better at it.

Players are simple avatars in their own colour. The announcer is a confident
sports commentator.

## Shared rules for every game

- **Same challenge for everyone.** All randomness comes from
  `createRng(ctx.seed)`. Everything that moves by itself is a function of
  game time, not of frame count.
- **Fixed timestep.** Simulation advances in 1/60 s steps derived from
  elapsed time since go. A phone that stalls catches up; it never falls
  behind the others' game clock.
- **Same view for everyone.** Arena games draw into a 360 x 640 logical
  canvas (portrait, y down), scaled to fit and letterboxed, so no phone sees
  more of the arena than another. On a phone the canvas fills the game box
  below the shell's time bar; a tall phone gets an empty strip above and below
  the arena, a 16:9 phone none.
- **Presses are judged at the touch.** The kit gives input handlers the game
  time of the touch (`kit.t` is the game time now), so a drop or a release is
  judged against what the player saw when they pressed, not against the next
  1/60 s step.
- **One input scheme per game**, usable with one thumb, with no dependence on
  touch sampling rate (no flick-velocity inputs).
- **Integer scores.** A game either calls `finish(score)` once when the
  player is done, or returns the score from `end()` at time-up.
- **The last message carries the score handed in.** A kit game may define
  `handIn(score)`: the kit calls it once with the score it is about to give
  the server, after `finish(score)` or at time-up with what `score()` gave.
  Send the round's last message from there (`kit.send`, not volatile). It is
  relayed at once, so the stage has the same number before the reveal, and a
  game has no reason to stop early to let the stage catch up.
- **The countdown is a demonstration, and it moves.** A kit game's `draw` is
  called every animation frame while the game waits in its ready state, with
  `f.readyMs` (wall ms since it was mounted; 0 from go). Use it to loop the
  gesture demo and to take turns between two countdown lines; a game does not
  run a repaint loop of its own.
- **Did not finish.** In lower-wins races, a player who runs out of time
  scores `durationMs` plus a penalty for the distance left, so unfinished
  players still rank by how far they got.

## Contract changes

`MinigameContext` gains the players, so games can draw avatars:

```ts
interface MinigamePlayer { id: string; name: string; colour: string }

interface MinigameContext {
  seed: number;
  durationMs: number;
  me: MinigamePlayer;
  players: MinigamePlayer[];  // everyone in this round, same order on every phone
  now(): number;              // ms since go on the synced server clock (see "Reloading mid-round")
  reportProgress(value: number): void;
  finish(score: number): void;
}
```

`MinigameMeta` gains:

- `live: 'race' | 'survival' | 'custom'`: how the stage shows the round.
  `race` is the bar per player with a tick on finish. `survival` uses the same
  bars but marks a player OUT when their result arrives before time-up.
  `custom` means the game supplies its own stage view (wave 2). Use
  `survival` for any game where an early result means the player failed (Last
  Tile, Beam Jump, Stack) and `race` where it means they finished.
- `minPlayers: number`: the game is only picked when at least this many
  players are connected.
- `howTo?: string`: the second line of the intro card, at most 30 characters.
- `goWord?: string`: the word the countdown ends on, on the phones and the
  stage, in place of `GO!`: for a game whose play opens with a wait, where
  `GO!` would be a lie. Three to six characters, drawn in white with a beep,
  not the go sound; `''` shows no word at all (100 Metres, which draws its own
  `ON YOUR MARKS` three seconds before the gun). The countdown itself
  (`Ready?`, 3, 2, 1) is unchanged.
- `gesture?`: one of `pull-release`, `hold-sides`, `drag`, `tap-spot`,
  `hold-drag-release`, `tap-timing`, `hold-modulate`, `tap-rhythm` (the exported
  type `Gesture`): the animated hand shown on the intro card and, with
  `drawGestureHint`, in the game's ready state.
- There is no par: no game has one, and a stray `par:` in a meta entry is a type
  error.
- `parked?: boolean`: the Director never picks the game at random; an explicit
  playlist (and the dev page) may still name it. New games start parked.
- `points?: Record<number, number>`: party points by the game's own score, in
  place of points by finishing place.
- `variants?: number`: the game picks its content with `seed % variants`; the
  Director chooses seeds so a room sees every variant once before any repeats.
- `ownClock?: boolean`: the game shows its own clock and `durationMs` is only
  the longest it can last. The shell hides its time bar and the stage its
  countdown and last-seconds ticks.
- `ownHeader?: boolean`: the stage view has the whole screen; the stage's title
  and count are left out too.
- `presence?: boolean`: the server posts `['@away']` and `['@back']` into the
  game channel, as the player concerned, when a phone drops or returns, so a
  game that waits for everyone need not wait for someone who has gone. A phone
  cannot send these itself.

The phone shell shows the game under a 3-2-1 that sits at the top, small, so
the game's ready state (hints, targets) stays readable. When a game ends
before time-up, the shell waits 1.2 s (the kit's afterglow) before covering it
with the Done card, so the player sees how it ended; the result has already
gone to the server.

A party is `PARTY_LENGTH` (5) games picked at random from the pool, avoiding
the games of the room's previous party where possible. `start` may carry an
explicit `playlist` for tests.

## Wave 1: games that run entirely on the phone

Controls and numbers are the starting point; tune by play.

### Last Tile (`tiles`)

- Survival, 30 s, higher wins. Score: milliseconds survived (30000 if alive at
  the end). Shown as `12.4s`.
- A 5 x 7 grid of tiles fills the arena. Drag anywhere to move the avatar:
  relative drag (the avatar moves by the finger's delta, so the finger never
  covers it), capped at 260 u/s.
- Tiles fall one at a time in a seeded order. A tile flashes for a warning
  period, then drops. The order is chosen so the remaining tiles always stay
  connected (4-neighbour), so nobody is stranded by luck.
- Interval between drops shrinks linearly from 1.3 s to 0.45 s; warning
  shrinks from 1.0 s to 0.7 s. Two tiles remain at the end.
- Everyone starts on the centre tile. It is always the 2nd to 5th tile to drop
  (seeded), so standing still never lasts: left to chance it outlived the round
  one time in six.
- Out when the avatar's centre is over a dropped tile. Call `finish`.
- Progress: elapsed / duration while alive.

### Beam Jump (`beam`)

- Survival, 30 s, higher wins. Score: milliseconds survived. Shown as `12.4s`.
- Side view. The avatar stands on a platform. Beams sweep in from the right:
  low beams must be jumped, high beams must be ducked.
- The left half of the screen is JUMP (instant on press; about 550 ms
  airtime; a press just before landing is buffered) and the right half is
  DUCK (while held). Two labelled buttons mark the halves.
- Seeded sequence: low, then high, then random. Gap between beams shrinks from
  1300 ms to 550 ms and beam speed rises from 300 to 560 u/s through the
  round. From the halfway point, 45% of beams are a pair (low then high, 520
  ms apart).
- One hit and the player is out. Call `finish`.
- Progress: elapsed / duration while alive.

### Rail Rush (`rail`)

- Race, 35 s limit, lower wins. Score: finish time in ms. Shown as `23.41s`.
- A cart runs up a three-track line. Barriers block one or two tracks per row
  in a seeded pattern; there is always an open track reachable from the
  previous row's open track.
- Tap the left or right half of the screen to switch one track.
- 60 rows. Speed rises from 2.1 to 3.3 rows/s through the course; a clean run
  takes 24.0 s.
- Hitting a barrier stalls the cart for 1.2 s, then it continues.
- Did not finish: `durationMs + rowsLeft * 200`.
- Progress: rows passed / 60.

### Slide (`slide`)

- Precision, 32 s, higher wins. Score: total points over three shots, 0 to
  300. Shown as `214 pts`.
- A lane with a bullseye. Pull back from the puck and release (slingshot):
  drag length sets power (full power at 130 u), drag direction sets aim. While
  aiming the screen shows only a short straight direction line (90 u) from the
  puck and a power gauge (ring and percentage). It does not show the path or
  where the puck will stop: judging power is the skill.
- The bullseye moves to a seeded position for each shot. Constant friction
  (250 u/s^2, launch speed 4 u/s per unit of pull); the puck rebounds off the
  side walls and is lost off the far end (0 points).
- Points per shot: 100 at the centre, falling linearly to 0 at 150 u away.
- 6.5 s to take each shot; an untaken shot scores 0. After the third, `finish`.
- Progress: shots taken / 3.

### Stack (`stack`)

- Timing, 30 s, higher wins. Score: `blocks * 100 + width`, where width is the
  top block's width as a percentage (0 to 99) of the first block, as a
  tie-break. Shown as `14 blocks`.
- The tower's base is 150 u wide. A block slides side to side above the tower.
  Tap anywhere to drop it, on the press; the drop is judged where the block was
  at the moment of the touch. Whatever overhangs the block below is sliced off,
  and the next block is that narrower width. Within 3 u counts as perfect: no
  slice.
- Slide speed starts at 135 u/s and rises 9 u/s per block up to 380 u/s, with a
  seeded variation of +-10% per block and a seeded starting side.
- Missing the tower completely ends the game. Call `finish`. The stage shows
  Stack as survival: a miss is OUT, playing on to time-up is IN.
- Progress: min(1, blocks / 25).

### Blind Maze (`maze`)

- Memory, 30 s, lower wins. Score: ms from the walls hiding to reaching the
  exit. Shown as `11.20s`.
- A seeded 5 x 7 perfect maze (one route between any two cells). Start bottom
  left, exit top right.
- The whole maze is visible for 5 s after go, then the walls hide. It is also
  on screen, with the exit and start marked, during the 4 s countdown.
- A four-button d-pad moves one cell per press. Walking into a hidden wall
  reveals that wall for the rest of the round and stuns for 0.5 s.
- Did not finish: `durationMs + cellsLeftOnShortestPath * 500`.
- Progress: 1 - (shortest path left / shortest path from the start), best so
  far.

### Crack the Vault (`vault`)

- Skill, 25 s, lower wins. Score: ms to open all four tumblers. Shown as
  `14.82s`.
- A combination dial numbered 0 to 39. Four target numbers, seeded, with the
  required turn direction alternating (right, left, right, left).
- Drag around the dial to turn it: the dial follows the angle of the finger
  around its centre (the finger can be anywhere, except within 28 u of the
  centre). Only movement in the required direction
  turns the dial, so overshooting means going all the way round again.
- A tumbler opens when the pointer rests on the target (within half a tick)
  for 300 ms.
- Did not finish: `durationMs + tumblersLeft * 5000`.
- Progress: tumblers open / 4.

### Overcharge (`charge`)

- Push your luck, 26 s, higher wins. Score: total charge banked over three
  attempts. Shown as `187 charge`.
- Hold to charge the cell; release to bank what is on the meter. Charge climbs
  from 0 to 100 in 6 s, accelerating.
- Each attempt has a hidden blow limit between 35 and 97, seeded, the same
  for everyone. Still holding at the limit: the cell blows and banks 0.
- The cell gives a tell: it starts to flicker 15 points below the limit, more
  violently as it nears. Reading the tell is the skill. The limit can be low
  enough that no fixed release point is safe: always letting go at 34 banks
  102 (35 would blow on a limit of 35), well under what reading the tell earns.
- 7 s per attempt, with a short pause between. After the third, `finish`.
- Progress: attempts done / 3.

## Wave 2: games where phones talk to each other

These need a relay through the room server. The server does not understand
the messages; it orders them, timestamps them and passes them on.

### The game channel

- Phone to server: `{ type: 'game', round, data, volatile? }`. `data` is any
  JSON value up to 200 bytes when serialised. At most 15 messages per second
  per player (a token bucket holding 15); extra ones are dropped silently.
  Accepted only during `live`, for the current round, from that round's
  players, whether or not they have sent a result.
- Server to every round player and every stage:
  `{ type: 'game', round, items: [{ from, at, data }] }`, in arrival order. A
  normal message goes out the moment it arrives, together with any volatile
  ones waiting before it; volatile messages alone wait at most 50 ms for a
  batch (`docs/netcode.md` has the measurements behind this). `at` is the
  server's receive time and never goes backwards. A batch is sent only if the
  recipient has something in it (a player's own volatile messages do not
  count), and whatever is waiting when the round ends is flushed first, so the
  last messages are not lost.
- A normal message goes to everyone including its sender, who treats the echo
  as the truth. All phones apply the same ordered, timestamped stream, so they
  agree on the outcome without the server knowing the rules.
- A volatile message (positions) goes to everyone except its sender and is
  not kept.
- The server keeps the round's normal messages (up to 4000; later ones are
  still relayed but not kept) and replays them, in one `game` message sent
  right after the welcome (marked `replay: true`), to a round player or stage
  that connects during `live`. A phone whose socket dropped and came back, with
  its game still mounted, gets the replay too, so the client skips the messages
  it already has (`GameChannel` compares them by sender, time and content). A message is kept when it is sent. The log is cleared at the start and
  at the end of every round. The rules live in `src/shared/gamerelay.ts`, which
  the Director and the dev page share.
- `MinigameContext` gains `send(data, opts?: { volatile?: boolean })` and
  `onMessage(handler)`. The handler receives `{ from, at, data }` with `at` in
  ms since go. Messages that arrive before a handler is registered are held
  and delivered in order when it is. The kit passes both through as
  `kit.send` and `kit.onMessage`.
- By convention `data` is an array whose first element is a short string tag
  (`['g', x, y]`), so several parts of a game can share the channel.
- Game logic for these games is a pure function of the seed and the ordered
  stream, in `logic.ts`, so it is unit tested without a network.

### Reloading mid-round

A phone that reloads in the middle of a round rejoins by its token, gets the
live beat, mounts the round's game again and calls `start()` at once, with go
long past. A kit game starts its clock `ctx.now()` ms in (the missed steps run
at once, as after a stall), so its time is the shared one again. The
round's normal messages come back in one replayed batch before the game
starts, so everything that is a function of the stream is rebuilt: Fuse's bomb
and hits, Power Struggle's meter (and the phone carries on counting from the
stream's count for the player, `tapsFromStream`), a Crossfire gunner's strikes.
What is not rebuilt: volatile messages are not replayed, so a Crossfire dodger
comes back at its seeded start position (not where it was) and the other
dodgers' ghosts reappear as their next positions arrive. A strike that went off
more than a second before the phone heard of it is not judged, so a reloaded
dodger is not put out by a circle from earlier in the round. A phone whose
result had already gone out comes back on the "Done!" card without its score
line (the reveal shows the score). The
game-clock offset depends on the phone's clock estimate being good by then (it
is refined from the first syncs); a few tens of ms of error is the same as a
phone that started late.

### Stage views

A game can supply its own picture for the stage's live beat:
`src/minigames/<id>/stage.ts` exports
`mountStage(container, ctx): { destroy() }`, where `ctx` is
`{ seed, durationMs, players, now(), onMessage(handler) }`: `now()` is ms
since go on the synced clock and `onMessage` delivers the same stream the
phones get (including volatile messages, and the replay after a reload, to
every handler the view registers while it mounts). A
stage view depends on nothing else, so it draws the same picture after a
reload as before it.

The stage keeps its header (title, time left, count) and gives the view the
whole area below it. The instance a view returns may have an optional
`status(): string`. While the view is up the header shows its text in place of
the race count ("2 of 3 finished", "4 still in"): the stage calls `status()`
every frame as it renders the header, so it must be cheap and must come from
the same state as the picture (the clock and the stream, like everything else
in a view). An empty string, or a throw, falls back to the count. A game
without a view, and a view without `status()` (Last Tile), keep the count. Views are loaded lazily from a registry beside the
minigame registry (`src/minigames/stage-views.ts`), starting at the intro beat.
A game without a stage view gets the bars for its `live` style, and so does a
game whose view has not loaded yet or fails to. Last Tile keeps `live:
'survival'` for exactly that fallback. The kit has a helper for arena games
(`mountArenaStage`): the arena from above on the left (all of the 360 x 640, or
a `focus` rectangle of it), and a roster with IN and OUT on the right, in the
bars' style: IN is quiet until time-up, OUT is loud, and fallen players move
to the bottom, the last to fall highest. A game whose roster has a player who
is neither (Crossfire's gunner) passes `roles` (player id to a tag label and an
optional colour): that row sits on top, wears the tag instead of IN or OUT, and
is never marked OUT.

### Ghosts

Arena games broadcast the avatar's position eight times a second as volatile
messages (`['g', x, y]`, whole logical units) and draw the other players as
translucent avatars with their initial, interpolated 150 ms behind, with no
collisions. When the next sample is late, a ghost carries on at its last
velocity for up to 100 ms past the newest one and then holds, instead of
freezing (`docs/netcode.md`, iteration 2). A ghost that has sent nothing for 1.5 s fades out (over 0.4 s), and
a game can drop one at once (`kit.ghosts.drop`). The kit owns this
(`kit.ghosts`: `publish(x, y)` every step, which sends at most eight a second;
`draw(c)`; `poses()` for games that draw them their own way). Used by Last
Tile, Rail Rush and Crossfire. In Rail Rush a ghost is another cart: the
message carries the cart's x in arena units and its distance in tenths of a
row, and the ghost is drawn as a small translucent cart on its track at its
row, when that row is on screen.

Last Tile also sends a normal `['out']` when the player falls (just before it
reports its result, because the last result ends the round), and has a stage
view: the board from above, tiles flashing and dropping on the seeded schedule,
every avatar moving, and the roster. The stage draws all of it, board and
avatars alike, 150 ms in the past, so a player is on a tile that is still
there when it sinks; a fall shows at the `at` of its message.

### Trying multiplayer games without a server

The dev page (`dev-games.html`) can mount several players' copies of a game
side by side in one page (`?players=3&split=1`), joined by an in-page relay
that follows the channel rules above (it runs the same `GameRelay` as the
server), and can add the game's stage view (`&stage=1`) and a delay on every
delivery (`&lag=80`).

### Fuse (`fuse`), 2+ players

- Tension, 40 s, lower wins. Score: `hits * 10000 + holdTime` (hold time in
  hundredths of a second). Shown as `1 hit, held 6.3s`.
- Every player's avatar sits in a ring. One bomb. The holder taps another
  player's avatar to throw it: `['t', targetId]`. The bomb moves when the echo
  arrives. A throw counts only if, at the message's timestamp, a bomb is live,
  the sender holds it, has held it for at least 600 ms (exactly 600 counts) and
  the target is another round player. A tap up to 220 ms before the hold is
  long enough is kept and sent the moment it is; the phone sends at most one
  throw every 200 ms.
- Five bombs on a seeded timeline. The first appears at 1.0 s with a seeded
  holder. Fuse lengths are seeded, about 4.5 to 9 s (the longest and the
  shortest differ by at least 2 s), and sum so the last explosion is at 39.0
  s. When a fuse ends the holder takes a hit; 1.5 s later the next bomb
  appears with a seeded player (not the one just hit, with three or more
  players). The bomb glows for the last 1.5 s of a fuse.
- Tie-break at a fuse's end: a fuse that ends at or before a throw's timestamp
  has already gone off. A throw stamped at the very millisecond of the
  explosion is too late and the holder takes the hit; one stamped a
  millisecond earlier counts. Messages are judged by the server's timestamp,
  never by a phone's own clock.
- Hold time is the time a player has held a bomb, summed over their spells; a
  spell ends at a counted throw or at the explosion (so the holder's last
  spell counts in full). Hits dominate: one hit outweighs any amount of
  holding. Nobody is eliminated; everyone plays the full 40 s.

### Crossfire (`crossfire`), 2+ players

- One against the rest, 25 s, higher wins. One seeded player is the gunner; the
  rest are dodgers. Shown as `14.2s`.
- The floor is an open rectangle of 320 x 420 u at (20, 108) in the 360 x 640
  arena; a dodger's avatar (radius 14) stays inside it. Dodgers drag to move
  (relative drag, as Last Tile: the avatar follows the finger's delta, at most
  220 u/s, with the finger at most 60 u ahead) and see each other as ghosts. They
  start at seeded positions spread across the floor.
- The gunner sees the dodgers' ghosts and taps the floor to call a strike:
  `['s', x, y]`. A warning circle of radius 75 u appears on every phone and
  detonates 800 ms after the message's timestamp. No strike counts in the
  opening 2 s (`GRACE_MS`; a strike whose timestamp is before 2000 ms is
  ignored, and does not start the cooldown), so a dodger has time to find
  their avatar and the first circle cannot go off before 2.8 s. Until then the
  gunner's cooldown bar reads `GET READY` and fills toward 2 s, and taps are
  not sent. After that a strike counts only if it is at least a cooldown after the last one that counted (a strike that did
  not count does not restart it), and the cooldown depends on how many dodgers
  there are, because one gunner cannot threaten a crowd at the pace that suits
  two: 550 ms for up to 4 dodgers, 420 ms for 5 to 7, 320 ms for 8 or more
  (`cooldownMs(dodgers)` and `strikeReadyAt` in `logic.ts`: the rules, the
  gunner's cooldown bar, the bots and the tests all use them).
- Judging: a dodger is judged on their own phone, from where their avatar was
  at the detonation (at the moment the message arrived, if that was later,
  which is what a laggy phone sees; a replayed strike that went off long before
  the phone was back is not judged at all). Inside a circle (the edge counts)
  means out: the phone sends `['o', ms]`, then its result, and its ghost
  disappears at once from the others.
- Dodger score: ms survived (the whole 25 000 if never hit). Gunner score:
  duration minus the mean survival of the dodgers it heard from. A dodger
  that is still in counts as the full duration; one that has not been heard
  from for the last 1.5 s of the round counts until it was last heard. When
  every dodger it has heard from is out the gunner finishes and the round ends
  early.

### Power Struggle (`power`), 2+ players

- Teams, 20 s, higher wins. Teams are a seeded shuffle of the round players,
  cut in two (with an odd number the seed also says which team gets the extra
  player), in fixed team colours: A is teal, B is pink. Every phone and the
  stage know both teams from the seed alone.
- Everyone mashes the pad (two thumbs work). Phones send their cumulative tap
  count five times a second as normal messages, `['c', count]`, and once more
  just before time-up. A count counts only if it is higher than the sender's
  last one, is not above 20 taps a second since go (plus 3 taps of slack for the
  first instants), and its timestamp is not after time-up. The meter is
  `K * (mean taps of A - mean taps of B)`, clamped to -1..1, from each player's
  latest count in the stream, so uneven teams are fair and every phone agrees.
  `K` is 1/20: a mean lead of 20 taps wins outright (the check is done in
  integers, so exactly 20 is the end of the meter).
- A team wins the moment the meter reaches its end (the phones finish on that
  same message and the round ends early; counts after it do not matter), or
  holds the lead at time-up. A level meter at time-up is a draw: nobody wins.
- Score: a win `1000 + taps`, a draw `500 + taps`, a loss `taps` (taps as the
  stream counted them, capped at 400, which is the rate limit over the round),
  so winners rank above a draw and a draw above losers, and each team ranks by
  effort. Shown as `Won, 84 taps`, `Draw, 84 taps` or `Lost, 31 taps` (1000 or
  more, 500 to 999, below 500). A drawn round's result panel says DRAW over
  `Level at time-up`.

### Stage views for these games

Fuse shows the ring of players with the bomb moving between them; its header
says how many bombs are left (`4 bombs left`). Crossfire shows the arena from
above with every dodger and every strike, and a roster with the gunner tagged
GUNNER on top; its header says how many dodgers are still in (`3 dodgers in`,
counted as the roster draws it). Power Struggle shows the meter and both teams;
its header says who leads (`Pink +2`, the lead in mean taps and never 0 for a
team that leads), `Level`, and when it is decided `Teal wins!` or `Draw`.

## Sports helpers

For the sports games (`docs/sports.md`). All in the kit (`src/minigames/kit`).

**Pose codes on ghosts.** `kit.ghosts.publish(x, y, s?)`: with a small
non-negative integer `s` the volatile message is `['g', x, y, s]`; without it
exactly `['g', x, y]`. `kit.ghosts.poses()` returns `s` from the newest sample at
or before the shown time (codes are never interpolated; `undefined` if the
sender never gave one). The game maps codes to rig anim names in its own table.
The arena stage helper ignores `s`.

**Results.** `ResultBook(players, spec)` is pure and is fed the whole stream by
phones and stage alike (`push(m)`; ghost messages are skipped). The game's
`spec.fold(prev, m)` turns a normal message (`['r', attempt, value, ...]` per
attempt, `['f', ms]` at a finish) into that player's `{ score, text, attempts?,
done? }`; `spec.direction` is `'higher-wins'` or `'lower-wins'`. `standings()`
lists best first, ties share a place (1, 1, 3), players without a result last
with `place: null`, in player order. Races rank by live position from ghosts,
so the drawing helpers take plain `RivalRow`s (`id, name, colour, character?,
score | null, text, tentative?`) that a game builds from the book or from ghost
distances (`tentative: true` marks a projection, which the stage board draws in
mist until it is a result);
`rankRows(rows, direction)` sorts them and `ordinal(n)` writes 1st, 12th, 21st.

**Rival strip (phone).** In a game's `draw`, under the HUD row:

```ts
drawRivalStrip(c, 0, 18, rows, ctx.me.id, { direction: 'higher-wins' });
// 3RD  DAD 176  MUM LEADS 188  |  1ST  +12 ON DAD  |  NO SCORES YET  |  YOU 143
```

It is `STRIP_H` (12) px tall, `w` wide (default: the buffer less the same margin
each side), names in their team colour. `rivalStripText(rows, meId, opts)` is the
same text as a string (at most `maxChars`, 30). A gap in other units than score
points: `gapText(diff)`. When the line is too long the player above you is
dropped before names are cut below three characters.

**Stage view.** `mountSportsStage(container, ctx, { world: { w, h }, drawWorld(c,
t), rows(), direction, status?(), banner?() })` draws the 320 x 180 stage grid:
your world at the left (clipped, origin at its top-left, `t = ctx.now()`), a live
leaderboard on the right (up to twelve rows: place, head, name, score text; the
leader on `indigo`; no result dimmed; a row is drawn in its slot at once, never
between two, so rows do not cross or cover each other; a row whose place changes
has a 1 px edge and its place number in `good` on the way up or `bad` on the way
down for 400 ms; rows that share a place keep the order the board already shows,
so a pack on one projection does not shuffle). `status()` is passed through to the stage header; `banner()`
draws `FINAL STONE` and the like at 2x over the world. While mounted,
`window.__sportsStage = { rows(), status() }`. The returned instance also has
`rows()`. Rows with the same score share a place, written `=1`. When the score
text shows less than the score holds, pass `tieWithin`: `'text'` where every row
shows a result (times to a tenth), so rows that read the same share a place and
rows that read differently never do; a number of score units where rows show
gaps to the leader (50 for gaps in ms shown to a tenth). `drawRivalStrip` takes
the same `tieWithin`, so the phone and the stage give the same places. Beside a 212 px world a row has nine characters for its name and
score together, and the name comes first: where a name would get fewer than six
letters (`minNameChars`), a gap (text starting `+` or `-`) or a projection
(`tentative`) drops decimals, rounded, until the name fits (`+10.56`, `+10.6`,
`+11`), and every other gap or projection on the board then drops as many, so
`35.6` never sits beside `36`. A result is never trimmed; its name is cut instead. Two names that would
then read the same get the start, an apostrophe and the first letter that
differs (`Gr'a`, `Gr'm`); they do not take decimals to tell them apart, since
one clash would cost every row its decimals. A game whose decimals carry the
race passes a smaller `minNameChars` (Slalom 4, 100 Metres 5). So a game writes its score text at full precision and does
not size its world for the board. `header` is one line of column titles over
the score column, right-aligned like the scores (`TRIES  M` over `3  192m`), for
a score text that would otherwise need its unit words; twelve rows still fit
under it. When the view is taken down (the reveal), the board's last rows are
left in `window.__sportsStageLast` (`[{ id, score }]`), and the e2e test
compares those with the server's results.

```ts
export function mountStage(container: HTMLElement, ctx: StageContext) {
  const book = new ResultBook(ctx.players, spec);
  ctx.onMessage((m) => book.push(m));
  return mountSportsStage(container, ctx, {
    world: { w: 212, h: 166 }, direction: spec.direction,
    drawWorld: (c, t) => drawSheet(c, t, book),
    rows: () => book.standings().map((s) => ({ id: s.player.id, name: s.player.name, colour: s.player.colour,
      character: s.player.character, score: s.result?.score ?? null, text: s.result?.text ?? '' })),
    status: () => `Stone ${stone(ctx.now())} of 4`,
  });
}
```

## Imposter pack

### Imposter (`imposter`), 3+ players

A secret word. A topic card of twelve words is dealt; everyone's phone shows the
card with the same word lit, except one player's, which says they are the
imposter. The imposter is drawn at random every round (so it can be the same
person twice). A round is one game, so several rounds is a party that plays it
several times.

It replaced pairs of near-alike questions, which the owner's family found too
alike for anyone to be caught or to argue about.

1. **Clue** (45 s, or once everyone has). One word, at most 14 letters. No word
   on the card, nor a form of one ("toaster", "cupcake"): every card word is
   refused, not only the secret one, so a refusal tells an imposter nothing. The
   TV shows the topic, the card and who is in; the clues are turned over together.
2. **Discuss** (90 s). The TV shows every clue beside the card. Voting is open
   throughout and a vote can be changed; two seconds after the last vote is in,
   the round moves on.
3. **Last call** (15 s) for whoever has not voted when the time is up.
4. **Verdict**: the votes, a pause, then the imposter's face.
5. **Steal** (15 s, only if caught): the imposter's phone shows the twelve words
   and they tap the one they think is secret.
6. **Reveal**: the secret word. Neither the TV nor the announcer gives it before this.

The imposter is caught only if they have more votes than anyone else; a tie or
no votes lets them off.

| Outcome | Imposter | Everyone else |
|---|---|---|
| Got away | 10 | 0 |
| Caught, then named the word | 5 | 2 |
| Caught, and did not | 0 | 5 |

The cards are in `src/minigames/imposter/cards.ts`. Words on a card should be
close enough that one careful clue fits three or four of them, so a bluff can
pass and a vague clue looks suspicious, yet each different enough to have clues
of its own. `logic.ts` folds the seed and the ordered channel into the whole
round, on phones, stage and bots alike. The secret is only as safe as the honour
system: the seed and the clues are on every phone.

Set aside, not built: keeping the question format with more different questions
(the owner chose the secret word over it).
