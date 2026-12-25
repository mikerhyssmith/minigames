# Pixel Party

A party game: everyone plays short minigames on their own phone at the same
moment, and a big-screen "stage" runs the show around them. A room server (the
"director") sequences timed beats and owns the scores. The concept is in
`docs/design.md`; `README.md` covers running, testing and the project layout.

It is one npm package: two web pages (phones at `/`, the stage at `/stage`) and a
Cloudflare Worker with a Durable Object per room. `docs/design.md` is the original
concept, not a description of what exists.

## Before making or changing a minigame

Read `docs/making-games.md` first. It holds the design rules the owner's play
tests settled (one input, real speed not effects, visible causes, no waiting,
almost no text), how to take their notes, how to run builders cheaply, and a
checklist to pass before handing a game over.

## Testing with real phones

Use the tunnel. It is the only route confirmed to work on a real phone: a full
party has been played on an Android phone this way (2026-11-29).

```
npm run party:tunnel
```

It builds, serves on this machine and opens a Cloudflare quick tunnel (no
account needed). It opens the stage in this machine's browser once the address
is live (`--no-open` to skip; untested on a real laptop). Otherwise open the printed `https://….trycloudflare.com/stage` address
on the laptop connected to the TV; phones scan the QR code it shows. The
address changes on every run.

To choose the games instead of a random five, pass a playlist. The QR code
carries it to the phones:

```
npm run party:tunnel -- --playlist tiles,beam,rail,slide
```

Do not suggest the home-network mode (`npm run party`, `http://<laptop-ip>`)
for phone testing. On a recent Android phone, Chrome refused to load the
laptop's address and asked for local-network access, even with the "Nearby
devices" permission already set to Allow (seen 2026-11-29). Plain `http://` on
a LAN address is also not a secure context, so phones cannot hold the screen
awake.

Deploying should avoid both problems as well: by hand from GitHub (first done 2026-12-23;
Actions > Deploy, `.github/workflows/deploy.yml`, always `main`), or
from a laptop (`npx wrangler login`, then `npm run deploy`; not tried). See the README.

### Playing one game alone, against bots

`/practice` on any copy of the site, phone or laptop: every game, one tap each, phone and TV on one page, no room on the
server (`docs/flow.md`, "Trying games out"). Point the owner here first when they want to try a change. Bots are shared
with `scripts/bots.mjs` through `scripts/bot-brain.mjs`; a bot file may import only `../game-logic.mjs`, and a game added
there goes in `src/practice/game-logic.ts` too. Seen only in headless Chromium: not on a real phone, and no iPhone.

### Playing on one computer, with no phone

`npm run party`, then `http://localhost:8787/stage?playlist=sneak` for the stage and one window per
player at `http://p1.localhost:8787/?room=CODE&playlist=sneak`, `p2.localhost`, and so on. Each player
needs an address of their own: a player is remembered in localStorage, so two windows on one address are
one player. Keep the windows visible (a hidden tab stops drawing). Checked in Chromium only.

### Trying the team games with one phone

Fuse, Crossfire and Power Struggle need at least two players, so one phone alone
cannot start them. Let scripted bots fill the room:

1. `npm run party:tunnel -- --playlist fuse,crossfire,power`, then open the printed
   `/stage` address on the laptop and press the start button.
2. Join on the phone (scan the QR code). It is the first player, so it is the host.
3. In a second terminal: `node scripts/bots.mjs --url http://localhost:8787 --room CODE --count 3`,
   with the room code shown on the stage (no `--create`, no `--host`).
4. Press Start on the phone. The bots play each game alongside it; the phone can
   sit idle or play.

This was checked with a scripted phone (Playwright, 390x844 touch) against the
built Worker, not with a real phone: all three games ran through to the finale
with the scripted phone as a real participant and no errors on the stage.

## Commands

- `npm run typecheck`: two TypeScript programs, client and server.
- `npm test`: Vitest unit tests.
- `npm run e2e`: a whole party in headless Chromium against the built Worker,
  with an explicit playlist (the three original games, `tiles`, `rail`). The
  tiles round also checks the game channel (ghosts on the phones, the Last Tile
  stage view, and a reload of the stage mid-round); the rail round checks ghosts.
  Dad picks an animal on the picker's second tab (`--cast cat,rabbit` chooses for both guests).
  `npm run e2e -- --all` adds a second party with the other six new games and a
  third with `fuse`, `crossfire`, `power`, and `--games a,b` plays just those
  (`--games fuse,crossfire,power` is the third party alone). Besides `--lan`,
  `--shots DIR`, `--phone WxH`, `--port`. Needs a global Playwright; do not add
  Playwright to `package.json`. The third party's checks (`scripts/e2e-wave2.mjs`)
  run the games' own `logic.ts` (`scripts/game-logic.mjs`: Node strips the
  types) over the relayed stream; its scripted players behave by the seed's
  roles (gunner or dodger, team A or B), not by the phone.
  The run ends with a party started from the host's menu: five rounds of Sports. For the sports pack use
  `npm run e2e -- --games curling,skiing,rugby,football,archery,baseball,cycling,sprint`:
  each round must score its good, clumsy and idle players in that order. Do not
  edit files in the tree while a run is going: the local server reloads and the
  run is void.
- `npm run voice`: records the announcer. **Needed after changing any words it says**: a game's `rules`,
  `instruction` or title, a quiz question, an Imposter topic, `speech.ts`. A unit test fails until it is run, and
  `public/voice` and `src/stage/voice-manifest.json` are committed. See `docs/sound.md`.
- `npm run dev:web` then `/dev-games.html?game=tiles&players=3&split=1&stage=1`:
  several players' copies of a game side by side, joined by an in-page relay
  (no server needed). This is how to develop games that use the game channel.
- `npm run dev:api` and `npm run dev:web`: Worker on 8787 and Vite on 5173.
  In Vite dev the stage is `/stage.html`; the built Worker serves it at `/stage`.
- `node scripts/bots.mjs --url http://localhost:8787 --create --count 4 --host`:
  fake players.
- `node scripts/netbench.mjs [--profile mixed|wifi|mobile|asym|bad|lan] [--runs N] [--drop|--blackhole]`:
  12 phones and a stage (real client code in worker threads) over a simulated
  network against `wrangler dev`; latency, ghost smoothness, clock error,
  recovery, bytes and server CPU. `docs/netcode.md` is the log of what was
  measured and changed with it, and the security review.

Run typecheck, unit tests and the e2e test before calling a change done.

## Things to know before changing code

- `src/shared/protocol.ts` is the wire contract between server, phones and
  stage. Changing its shape means updating all three and their tests.
- Server code (`src/server`) may import only from `src/shared` and
  `src/minigames/meta.ts` and `setup.ts`. It is typechecked without DOM types.
- `src/server/director.ts` holds all room logic with no I/O, so it is tested
  with a fake clock in `test/server`. The Durable Object is a thin adapter.
- The look is pixel art, set out in `docs/art.md`. Drawing goes through
  `src/minigames/pixel` (import from its index). Pixel games draw on a
  180 x 320 buffer while logic, input and ghost messages stay in 360 x 640
  units. Characters come from `drawCharacter` with `ctx.me` and `ctx.players`
  (`character`, `colour`); whole-number scales only, and other players are
  dithered (`ghost: true`), never drawn with alpha. `/dev-gallery.html` shows
  every character, pose, view and UI piece.
- Each character has its own resting animation (`anim: 'rest'`, `rig/rests.ts`) on the character screen, in the
  lobby and on the TV's title screen; in games they stand in `idle`. They are listed in `docs/art.md`.
- `PlayerInfo.character`, `hello.character` and the `{ type: 'character' }`
  message are the character choice, which the server owns; the ids are in
  `src/shared/characters.ts`.
- Minigames are plain TypeScript and DOM. All randomness comes from
  `createRng(seed)` and all motion from elapsed time, so every phone gets the
  same challenge. Adding one is described in the README.
- The stage and phones render from the latest room state and the synced server
  clock (`serverNow()`), never from timers started when a message arrived.
- After the last result of a round the server waits `ROUND_END_HOLD_MS` before
  the reveal (the Director's `roundEndHoldMs`, off in unit tests), so a phone
  shows its game's ending and the Done card. With one phone, "everyone has
  finished" is the moment you finish.
- A lobby or finale nobody touches for `ROOM_IDLE_CLOSE_MS` (30 min) closes: every
  client gets the error `room-closed` and must stop there. The stage must not make a
  new room by itself on it, as it does on `room-not-found`. Pings and reconnects are
  not activity.
- The announcer reads each game's rules out over its intro, every round (the owner's call, 2026-12-23): `rules` in
  the meta, or the `instruction`. The intro lasts as long as the recording needs (`introMs` in `setup.ts`, from 6 s to
  about 8.5), so in a test use `introMs(game)`, not `INTRO_MS`.
- Sound is in `docs/sound.md`. The announcer is recorded clips, a player's name being one of them, so a stage
  view's `ctx.say` takes a `SpokenLine` (`{ say: ['Closest was...', { name }], plain: [...] }`), not a string.
- The Director hands the Durable Object a `Snapshot` whenever something worth keeping changes, and `restore`
  picks it up after a restart. New Director state that must survive a deploy goes in both; bump
  `SNAPSHOT_VERSION` if the shape changes.
- `public/_headers` sets a strict Content-Security-Policy: no inline scripts, nothing from another site.
- The phone shows a tapped character at once and the server's state confirms
  or overrules it.
- What surrounds a party (title screen, lobby, the host's menu, play again) and
  what is planned next is in `docs/flow.md`. The host's choice is
  `RoomState.setup` (`games`, `rounds`), changed by the `{ type: 'setup' }`
  message; its helpers (`packGames`, `menuPacks`, `describeSetup`) are in
  `src/minigames/setup.ts`. During a party the host can send `skip` and `end`
  (`HostControls` on the phone). Its tab sits in the top left corner of every
  game, 22 x 14 art px under the time bar: keep a game's text and touch targets out of there. `meta.ts` must import nothing: scripts load it without a bundler.
- A new room has no games chosen: the host's first screen is the menu, before the
  characters, and Start needs a choice (the owner's call); others go straight to the characters. A party is then the chosen number of rounds, drawn at random from the choice by the
  Director (README: "How a party is chosen"). Only games without `parked` in
  their meta are on the menu, among them the five animal games, the six cooking games and the eight sports games (`curling`, `skiing`, `rugby`,
  `football`, `archery`, `baseball`, `cycling`, `sprint`). `cycling` is Velodrome and
  `football` is Penalty Kick. `rugby` (Breakaway) keeps its fix-8 rules by the user's choice, but weaving now costs forward speed (their note, 2026-12-24). The fourteen older games are parked: an explicit playlist can still name them, and the e2e test
  does. Sports games are specified in `docs/sports.md`; each has a player in
  `scripts/e2e-players/<id>.mjs` and `scripts/bot-players/<id>.mjs`. `?pack=a,b` (tunnel: `--pack a,b`) puts
  those packs on the host's menu, switched on, even wholly parked ones; the bots'
  `--pack name` goes in `start` and draws from that pack instead of the setup.
  `start` can carry a `playlist`
  for tests; the phone sends one from `?playlist=a,b,c`, the bots from
  `--playlist`. There is no default playlist.
- The `drawing` pack (`docs/drawing.md`) has two games. `sneak` (Sneak Peek: draw a word,
  then race to name each drawing as the stage uncovers it) was approved and unparked by
  the owner (2026-12-23). It uses Foldover's ink, clock and drawing screen
  (`doodle/drawing.ts`, `raster.ts`, `pad.ts`): changing those changes both. Debug
  objects: `window.__sneak`, `__sneakStage`. Its first game is `doodle` (Foldover: draw your
  section, unfold, vote), approved and unparked by the owner (2026-12-22). Its party is
  `PACK_ROUNDS` (3) rounds, not `PARTY_LENGTH`. Two meta flags exist for it:
  `ownClock` (the shell and the stage hide the round timer) and `dealt` (the
  Director's seed is deck * 8 + round, so prompts do not repeat). Its marker and
  fill are worked out in `raster.ts` with no canvas, so every screen agrees. To play it:
  `npm run party:tunnel -- --pack drawing` (three or more players; with fewer, Start says so), with
  `node scripts/bots.mjs --room CODE --count 3 --timeout 1200` for company (the
  bots give up after 300 s by default, less than this party takes).
- Each game's meta has `live` (`race`, `survival`, `custom`) and `minPlayers`.
  The stage shows `survival` rounds with OUT labels; `custom` (a game with its
  own stage view) shows the race bars while the view loads or if it has none.
  A stage view may return `status()`: the text the stage's header shows in
  place of the race count.
- The game channel (phones talking through the server, `docs/minigames.md`)
  has its rules in `src/shared/gamerelay.ts`, used by the Director and by the
  dev page's relay, so they cannot drift. Its client end is
  `src/client/gamechannel.ts`. `kit.send`, `kit.onMessage` and `kit.ghosts` are
  in the kit; a stage view is `src/minigames/<id>/stage.ts` plus an entry in
  `src/minigames/stage-views.ts`. The stage bundle must not import a game
  statically (`test/stage/imports.test.ts` checks), and a stage view may use
  only its `StageContext`, so it draws the same after a reload. The channel
  gives messages held before the first listener to that listener only, so the
  stage hands a view's handlers the replay through `viewMessages`; a phone's
  kit game gets the shared game clock from `ctx.now()` when it starts late.
- The e2e test (`scripts/e2e.mjs`, players in `scripts/e2e-bots.mjs`) knows
  every game: its expected score text and a scripted player that reads the
  game's debug object (`window.__tiles`, `__beam`, `__rail`, `__dbg`,
  `__mazeDebug`, `__vaultDebug`, `__fuse`, `__crossfire[playerId]`, `__power`;
  on the stage `__stageView`, `__fuseStage`, `__powerStage`). A new game, or a change to a game's rules,
  score text or debug object, means updating both scripts and `scripts/bots.mjs`.

- The `animals` pack (`docs/animals.md`): `roast` (Sunday Roast), `goodboy` (Good Boy), `poodle` (Poodle Parlour) and
  `bowls` (Feeding Time, three or more players) and `headcount` (Head Count). Unparked by the owner (2026-12-23). After the first family party (2026-12-24) Head Count got six kinds of scene, Poodle Parlour got scoring that rewards shaving close, and Good Boy was rebuilt as catching what is thrown. To play just these:
  `npm run party:tunnel -- --pack animals`. Their TV views share `src/minigames/animals/show.ts`. Debug objects:
  `window.__roast`, `__goodboy`, `__poodle`, `__bowls`, `__headcount`, and the same with `Stage`. Its twelve animals are characters
  in every party, on the picker's second tab (`CHARACTER_PAGES`).
- `imposter` is a pack of one game: a round of Imposter is one game, so a party
  of several rounds names it several times
  (`npm run party:tunnel -- --playlist imposter,imposter,imposter`), and
  `--pack imposter` plays `PARTY_LENGTH` of them (three or more players; with
  fewer, Start says so). It is a secret-word bluff, by the owner's choice (2026-12-24): their family found the
  first version's questions too alike to catch anyone. The topic cards are in `imposter/cards.ts`. Its phone
  side is DOM with a real text field, not canvas. Rules and card-writing
  notes are in `docs/minigames.md`; debug objects are `window.__imposter` and, on
  the stage, `__imposterStage`. The meta fields it brought (`points`, `variants`,
  `ownHeader`, `presence`) are described there too.

- The `quiz` pack (`docs/quiz.md`) has `quickfire`, `bagsy` and `pindrop`, played and liked by the
  owner's family (2026-12-24), who asked for many more questions. Nothing grim in any of them (no bombs, wars or deaths): the owner's rule. Every round
  mixes the themes, by the owner's choice (2026-12-23): no theme switches unless they ask. A
  game is a way of answering; the themes are decks in `src/minigames/quiz/bank-*.ts`, shared by
  the games, as are the show (`show.ts`: phases, everyone in, dealing without repeats), the maps
  and the phone and stage frames. Debug objects: `window.__quiz` and, on the stage, `__quizStage`.
  Check every new question with `npx vitest run test/minigames/quiz`; what the tests cannot check
  is whether it is true.

- The `cooking` pack (`docs/cooking.md`): `orderup` (Order Up), `chop` (Chop Chop), `spud` (Spud Bash), `tray` (Full Tray),
  `halves` (Fair Shares) and `hotpot` (Hot Pot, three or more players). The owner asked for all six and put them on the
  menu (2026-12-24) before anyone had played them: `npm run party:tunnel -- --pack cooking`. Their room is `src/minigames/cooking/kitchen.ts`, their TV
  views share `animals/show.ts`. `chop` keeps to the beat of the tune `dash`, which `cues.ts` plays for it in every round
  (`OWN_TUNE`): change that tune's `bpm` and its lines must follow. Debug objects: `window.__<id>`, and with `Stage` on the TV.
- The kitchen (`characters/kitchen.ts`): two chefs, a waiter, a waitress and eight foods, the picker's third tab.

## Building another pack alongside this one

A pack is a themed set of games: the same `pack` value on each game's meta
entry. To build one without colliding with other work:

- Work on your own branch from `main`. Own only your new games' folders
  (`src/minigames/<id>/`), their tests (`test/minigames/<id>.test.ts`) and
  their scripted players (`scripts/e2e-players/<id>.mjs`,
  `scripts/bot-players/<id>.mjs`).
- Append, never reorder, in the three shared lists: `MINIGAMES` in
  `src/minigames/meta.ts` (with `pack: '<name>'`, and `parked: true` until the
  owner has played the game), the loaders in `src/minigames/index.ts`, and
  `src/minigames/stage-views.ts`.
- Do not edit another pack's games, `test/minigames/sports-meta.test.ts`, or
  the shared kit and pixel library (`src/minigames/kit`, `src/minigames/pixel`)
  without agreeing it first: those are the only places two teams can collide.
  New characters or hand gestures are such a change.
- Play the pack with `npm run party:tunnel -- --pack <name>` (unparked games
  only) or name games with `--playlist`.
- The owner's standing notes on games are in `docs/making-games.md`: follow it
  for every game in the pack.

## Not yet verified

- The owner's family played a whole party on their own phones on 2026-12-24, the first with a room of people. Their notes
  led to the changes below, none of which has been on a real phone or in front of people yet:
  - battery: canvases drawn at art size and capped frame rates (`docs/art.md`, "Battery"). Measured as CPU in headless
    Chromium (about 57% of a core down to 9 to 17%), not as battery on a phone.
  - Imposter as a secret word, Good Boy as catching, Slalom as tap to turn, Velodrome as one 500 m race, Home Run Derby's
    windows, Breakaway's answer to zigzagging, Curling's points on the stones, Head Count's scenes, Poodle Parlour's scoring,
    Bagsy's slower reveal. Tuned with simulated players, whose reaction times are guesses.
  - the questions, places, lists and drawing prompts added that day: read through for mistakes, but not checked against
    sources. The earlier ones were checked (2026-12-23) from web search summaries. Animal weights and lengths are typical figures.
- Head Count's buzz: browsers here only show that it was asked for, and iPhones do not let a web page vibrate.

- The TV title screen, the host's party menu, the host's tab and sheet during a party and the finale's two buttons have
  been used only in headless Chromium (320x568 and 390x844): nobody has tapped
  the menu or scrolled a long pack with a finger.
- Sneak Peek and Foldover were both "a banger" with the family (2026-12-24): leave how they play alone.
- The pixel look, the character picker and the waves have been seen only in
  headless Chromium at phone and TV sizes: never on a real phone or TV or
  under a notch, and whether the 30 px characters read across a real room is
  untested.
- The eight sports games have been played by the owner with a finger on one
  phone through the tunnel, over many rounds up to 2026-12-15, mostly alone
  with the stage on a laptop. Nothing else has run on real devices: no second
  kind of phone confirmed, no real TV, no room full of people. Their stage
  views and how rivals look in a full room are unseen by a person.
- `npm run party:tunnel` opening the browser by itself was only syntax-checked.
- The eleven canvas games (`tiles`, `beam`, `rail`, `slide`, `stack`, `maze`,
  `vault`, `charge`, `fuse`, `crossfire`, `power`) have been played only in
  headless Chromium, by scripted players that dispatch pointer events
  (`npm run e2e -- --all`), and the last three also by bots. Nobody has played
  them with a finger on a real phone: real multi-touch, drag feel, difficulty,
  and how the arena sits under a notch or home bar are untested. For `fuse`,
  `crossfire` and `power` that includes whether they are any good: the numbers
  (hold time, strike radius and cooldown, tap pace, the 20-tap lead) are the
  builders' starting points and have never met a person, and Crossfire with a
  crowd of dodgers has been seen only with 12 bots. Reloading a phone or the
  stage in the middle of a round was tried with scripted players only.
- The game channel, ghosts and the Last Tile stage view have run only against a
  local server in headless Chromium (and the in-page relay): no real network
  latency or jitter between phones, so the 150 ms ghost delay, the 100 ms
  extrapolation and the 50 ms batching of volatile messages are untested (they
  were tuned on a simulated network, `docs/netcode.md`) on wifi or mobile data, and the stage view has not
  been seen on a real TV. Bandwidth is computed (about 5.5 KB/s to a phone and
  6 KB/s to the stage with 12 players in Last Tile), not measured on a device.
- The cooking pack and the kitchen characters (2026-12-24) have been seen and played only in headless Chromium, by scripted players:
  no finger, no real TV, and nobody has heard whether Chop Chop's lines fall on the TV's beat.
- The resting animations (2026-12-23) have been seen only in headless Chromium.
- The music and the recorded announcer (2026-12-23) have been heard by nobody: they were checked by
  measurement and by speech recognition. The restart of a room was tried with a killed local server, not a
  real deploy.
