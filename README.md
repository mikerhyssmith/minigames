# Pixel Party


Everyone at a party plays short minigames on their own phone at the same moment, while a big-screen "stage" runs the show around them (countdowns, live race bars, results, standings, finale). A room server, the "director", sequences the timed beats and owns the scores. The idea and the intended architecture are in [docs/design.md](docs/design.md).

It is one npm package: the phone client and the stage are web pages (Preact and canvas), and the server is one Cloudflare Worker with a Durable Object per room.

## Requirements

- Node 22 or newer (developed on 22.23) and npm.
- `npm install`. Everything else (Vite, Wrangler, Vitest, TypeScript) is a dev dependency.
- The e2e test additionally needs Playwright with Chromium installed globally (it is not a dependency of this project, see below).

## Running locally for development

Two servers, in two terminals:

```
npm run dev:api     # wrangler dev: Worker + Durable Object on :8787
npm run dev:web     # Vite on :5173, proxies /api (including WebSockets) to the API
```

- Phone: http://localhost:5173/
- Stage: http://localhost:5173/stage.html (in Vite dev it is `stage.html`; the built Worker serves it at `/stage`)

Vite allows only one dev server per project at a time in practice: a second `npm run dev:web` takes the next free port and then proxies to the same API. To run two copies side by side, give each its own `PORT` (Vite), `API_PORT` and `INSPECTOR_PORT` (wrangler), for example `API_PORT=8801 INSPECTOR_PORT=9301 npm run dev:api` and `API_PORT=8801 PORT=5174 npm run dev:web`.

## Trying a game out on your own

Open `/practice` on any running copy of the site (the deployed one, `npm run party`, or `/practice.html` under Vite dev), on a phone or a laptop. It lists every game; one tap plays it against bots, with the phone's screen and the TV's on one page. Restart, Next and Skip intro save the waiting, Note keeps feedback per game for copying out, and `/practice?game=skiing` opens one game. No room is made on the server. How it works: `docs/flow.md`, "Trying games out".

## Running a party with real phones (no deploy)

```
npm run party:tunnel
```

This builds, starts the Worker on this machine and opens a Cloudflare quick tunnel to it, then prints a temporary public address. No Cloudflare account is needed. It uses `cloudflared` if it is installed, otherwise `npx cloudflared`.

1. On the laptop connected to the TV, open the printed `https://….trycloudflare.com/stage` address and press the start button.
2. Phones scan the QR code (or open the address and type the room code), enter a name and join. The first person to join is the host and starts the game from their phone.

The address changes on every run, and the laptop must stay on and online. Because phones load an ordinary `https://` page, they need no local-network permission and can keep their screens awake. A full party has been played on a real Android phone this way.

### Trying the team games with one phone

Fuse, Crossfire and Power Struggle need at least two players. With one phone, let the bots fill the room:

1. `npm run party:tunnel -- --playlist fuse,crossfire,power`; open the printed `/stage` address on the laptop and press the start button.
2. Join on the phone. It is the first player, so it is the host.
3. In a second terminal: `node scripts/bots.mjs --url http://localhost:8787 --room CODE --count 3`, with the room code shown on the stage (no `--create`, no `--host`).
4. Press Start on the phone. The three bots play each game alongside it; the phone can sit idle or play.

This was checked with a scripted phone (Playwright, 390x844 touch) against the built Worker, not with a real phone: the party ran all three games to the finale with the scripted phone as a real participant, and the stage showed no errors.

## Running a party on a home network (not recommended for phones)

The Worker serves the built pages itself, so one process is enough.

```
npm run party
```

This builds, starts `wrangler dev` bound to all interfaces on port 8787 (`PORT=9000 npm run party` to change it) and prints the address to open. By hand that is `npm run build` then `npx wrangler dev --ip 0.0.0.0 --port 8787`.

1. On the laptop connected to the TV, open `http://<laptop-ip>:8787/stage`, using the address `npm run party` printed. Do not use `localhost`: the QR code on the stage is built from the address of the page, so it would point phones at `localhost`.
2. Press the start button on the stage. It shows a QR code and a four-letter room code.
3. Phones on the same wifi scan the QR code (or open the address and type the code), enter a name and join. The first person to join is the host and starts the game from their phone.

Insecure-context limits (the page is plain `http://` on a LAN address, which browsers do not treat as a secure context). Checked in headless Chromium by the e2e test run with `--lan`: joining, the default party (five games, including a canvas survival game and a canvas race), reveal, standings, finale and the return to the lobby work with no console or page errors. What is missing in that mode:

- `navigator.wakeLock` does not exist, so a phone may dim or lock its screen mid-game. The code tolerates this; keep the screen on by touching it, or raise the phone's auto-lock time.
- `crypto.randomUUID` and `navigator.clipboard` do not exist. Nothing in the client uses them (the server, which runs in Workers, uses `randomUUID`).
- Not verified: how real phone browsers treat plain-http pages beyond that, such as iOS "not secure" warnings or Android data-saver and "private DNS" setups. Speech and Web Audio are available in Chromium in that mode; whether a TV browser unlocks audio without a click is unverified (the stage has a sound button).
- Recent Android: Chrome on one Android phone refused to load the laptop's address and asked for local-network access, even with the "Nearby devices" permission set to Allow. Use `npm run party:tunnel` instead.
- Phones and laptop must be on the same network, and "client isolation" on some guest wifi or routers blocks phone-to-laptop traffic.

## Deploying to Cloudflare

The free plan should be enough: the Durable Object uses the SQLite migration (`new_sqlite_classes`) in `wrangler.jsonc`, the only kind the free plan allows. A deployed Worker is https, so phones get a secure context and the wake lock works. A deploy restarts the server; a party in progress carries on, and replays the round it was in. It has been deployed from GitHub (first on 2026-12-23), as the Worker `minigames`; the laptop route has not been tried.

### From GitHub (no laptop needed)

`.github/workflows/deploy.yml` runs only by hand. It typechecks, runs the unit tests, builds and deploys `main`; it does not run the e2e test.

Once:

1. In the Cloudflare dashboard, open Workers & Pages and check the account has a `workers.dev` subdomain. A first deploy fails without one.
2. Create an API token from the "Edit Cloudflare Workers" template, limited to your account, and copy the account ID.
3. In the GitHub repository, under Settings > Secrets and variables > Actions, add the secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.
4. GitHub shows the Run workflow button only for a workflow on the repository's default branch, so make `main` the default (Settings > General).

Then, for each deploy: Actions > Deploy > Run workflow. The run's summary gives the stage's address.

### From a laptop

```
npx wrangler login
npm run deploy      # vite build && wrangler deploy
```

## Tests

```
npm run typecheck   # app and server tsconfigs
npm test            # Vitest: director, scoring, game logic, helpers 
npm run e2e         # whole party in a real browser, see below
```

### End-to-end test

`npm run e2e` builds the clients, starts `wrangler dev` on a free port serving the built assets, and drives headless Chromium: one stage page (1280x720) and three phone pages in separate contexts (390x844, touch). The phones join through the room code and URL the stage shows, and the first phone (the host) starts a party with an explicit playlist (the `?playlist=` testing aid, see below). The default party is `masher`, `timing`, `memory`, `tiles` (a survival game that ends before time-up) and `rail` (lower wins, with "Did not finish"); `--all` follows it with a second party in the same room: `beam`, `slide`, `stack`, `maze`, `vault`, `charge`, and a third: `fuse`, `crossfire`, `power`, the games that talk to each other. After the last party a bare start must pick five distinct known games that were not in the party just played (read from server state, not played).

The three original games are played through their DOM at three skill levels. In every new game's round the three phones behave differently, and the test checks the outcome: Mum plays well, Dad plays badly but legitimately, Gran does nothing. The players are in `scripts/e2e-bots.mjs`: they run inside the page, read the game's debug object and press with pointer events at whatever element is under the touch point (so overlays that block touches would show up). The test asserts:

- every phone starts each game within a small tolerance of the same server time (measured spread is a few ms, limit 100 ms);
- each phone sends exactly one result per round, and the Done card appears about 1.2 s after a game that ended early, showing the same score;
- the scores rank in the right order for the game's scoring direction, and the server's places agree with the scores;
- "Did not finish" appears on the phone's reveal screen and on the stage for unfinished runs in the lower-wins races, and nowhere else;
- in a survival game the game itself reports OUT for exactly the players whose result was sent before time-up, and the stage's live view shows those players as OUT (and nobody as OUT in other games);
- the game channel works through the real server: in Last Tile and Rail Rush every phone shows the other two players as ghosts (and in Rail Rush they are where the other carts are); in Last Tile the stage shows the game's own view with all three avatars, marks the fallen player OUT, and when the stage page is reloaded in the middle of the round the view comes back by itself with the fallen player still out;
- the third party's games are checked against their own rules, `src/minigames/<id>/logic.ts` run by the test itself (`scripts/game-logic.mjs`, no build and no copy of the rules) over the game-channel stream the spare stage socket recorded (`scripts/e2e-wave2.mjs`). Their scripted players behave by the seed's roles, not by the phone: with three players the seed decides who is the gunner and which team a player is on, so a test that gave the idle phone a role that must act would have nothing to check on some runs. Fuse: every phone and the stage agree on who held the bomb as each one appeared and who took each hit, the hits total 5, each phone's score is the rules' score over the stream, the idle player takes more hits than the others, the header counts the bombs down, and the stage view survives a reload in the middle of the round. Crossfire: every phone, the rules and the stage's roster (exactly one GUNNER tag) agree on the gunner; the first dodger stands still and goes out, the second runs from every circle until 12 s and is then caught, and with every dodger out the round ends early; a dodger's score is the ms in its out message, the gunner's is the round minus the dodgers' mean, strikes keep the cooldown and none counts before 2 s, the stage shows OUT, the header counts the dodgers in, and the roster is right after a reload of the stage. Power Struggle: the phones, the stage and the rules agree on the teams, team A taps 5 times a second against team B's 2 so the round ends early, winners score 1000 and more and losers less (each exactly the rules' score; a draw, 500 and more, is covered by the unit tests only), the stage's winner is the phones', and the stage's counts match the stream after a reload;
- the stage reveal, standings and finale show the same scores, places and totals as the server's state (read over a spare stage socket), the QR code encodes the join URL, and no page logs errors; then "Lobby" returns to a lobby with everyone on 0 points.

Exit code 0 means pass; otherwise it prints what failed and exits 1.

**Newer games plug in from a file each.** `scripts/e2e.mjs` loads every `scripts/e2e-players/<id>.mjs` at start and merges it into `GAMES`; the older games keep their entries in the script until they are retired. A file exports:

- `game`: the same shape as a `GAMES` entry (`ms`, `dir`, `mid`, `order`, `dnf`, `survival`, ...), plus `sports: { debug: '__<id>', stage: '__<id>Stage' }` (the phone's debug object and the stage view's object) and optionally `stub: true`;
- `scoreText(score)`: what the pages print, mirroring `formatScore` in `src/minigames/meta.ts`;
- `play({ role })`: an in-page function (role `good`, `poor` or `idle`) that plays the round and resolves when the game leaves the screen, or with `{ error }`. Playwright serialises it as it does `botMain`, so it must be self-contained. It may use `window.__e2eTouch`, which the test injects into every phone page: `canvas()`, `client(x, y)` (360 x 640 logical units to client pixels), `down(id, x, y)`, `move(id, x, y)`, `up(id, x, y)`, `started()` (the countdown is over), `sleep(ms)` and `gone()` (the game left the screen). The three helpers that press are the very code `botMain` uses (`installTouch` in `scripts/e2e-bots.mjs`).

For a game with `sports` and without `stub` the test adds generic checks: at the game's `mid` time every phone's `window[debug].rivals()` lists every other player in the round (an array of ids, or of objects with an `id`); throughout the live beat the stage page's `window[stage].standings()` (an array of `{ id, score }`) is sampled and, at the end of the round, gives the server's score for every player id; and the stage's `window[stage].status()` returns non-empty text at some point in the round. A stub (`stub: true`: every player scores 0, `order: [['good', 'poor', 'idle']]`) skips these. Games that `meta.ts` marks `parked` are left out of the test's bare-start expectations, so a parked game can be played only with `--games`.

Options: `--all` (the second and third party; the whole run takes about 12 minutes, the default about 4), `--games a,b,c` (one party of just those games, to look at one game; `--games fuse,crossfire,power` is the third party alone, about 3 minutes), `--lan` (use the machine's non-loopback IP, wrangler bound to all interfaces, so the pages run in an insecure context), `--shots DIR` (save a screenshot of the stage and each phone, plus a side-by-side picture, at every beat and, for the new games, mid-play, just after a game ends and under the Done card), `--phone 320x568` (phone viewport), `--trace` (say how long the end of each round took), `--port N`. A watchdog ends the run with a failure after 20 minutes (35 with `--all`).

Playwright is taken from the global install (`createRequire(import.meta.url)('playwright')`) and is deliberately not in package.json; you need a global Playwright with Chromium available. The spread across phones is measured on one machine with one clock, so it shows the shared start logic works, not how phones with different clocks and network delay would behave. For canvas games the start is the shell's `navigator.vibrate(60)` call that follows `start()`.

Debug objects the games expose for scripted play: `window.__tiles` (Last Tile), `__beam`, `__rail`, `__mazeDebug`, `__vaultDebug`, and `__dbg` for Slide, Stack and Overcharge (one at a time, each only while its game is mounted). `__tiles` and `__rail` also have `ghosts()`, the ghosts the phone is drawing. The games that talk to each other have `window.__fuse` (the rules' `state(t)` and every avatar's position), `window.__crossfire[playerId]` (one per player id, because several copies can share a page: `role`, `round`, `me`, `outAt()`, `ghosts()`) and `window.__power`; on the stage page `window.__fuseStage` and `window.__powerStage` give the state the view draws (and Power's `status()`). A stage view built with the kit's arena helper sets `window.__stageView` (`avatars()`, `roster()`, `messages()`) on the stage page.

### Bots

Fake players for trying the server and stage without phones:

```
node scripts/bots.mjs --url http://localhost:8787 --create --count 4 --host --stage
```

`--create` makes a room (or `--room CODE` joins one), `--count` is the number of bots, `--host` makes the first bot start the game, `--playlist a,b,c` makes it start those games (see below), `--stage` also attaches a stage socket and counts what it receives, `--emote`, `--stay`, `--timeout SECONDS`. Bots give plausible scores for every game, and in survival games they submit when they go out, so the stage's OUT view can be watched. Bots also talk on the game channel (`SENDERS` in the script): in Last Tile they wander the grid sending ghost positions and say `['out']` when they fall, in Rail Rush they send cart positions, so a bot party shows the Last Tile stage view alive. A game with no entry in `SENDERS` sends nothing. Newer games plug in from a file each, `scripts/bot-players/<id>.mjs` (see "Adding a minigame"), which `planRound` and `SENDERS` consult first. In Fuse, Crossfire and Power Struggle the bots play the game: the sender keeps the game's state by running the rules (`src/minigames/<id>/logic.ts`, loaded by `scripts/game-logic.mjs`, which needs Node 22.18 or newer to strip the types) over the stream the server relays, and the bot's result is what those rules say. A Fuse bot throws the bomb at a random rival after holding it for its own 0.7 to 3 s (one in ten freezes); a Crossfire gunner strikes where a dodger is heading with some error, a dodger wanders, runs from circles it notices (most do, after a short reaction) and says `['o', ms]` when one catches it; a Power Struggle bot taps at its team's pace, which is drawn from the seed so that the teams differ, and finishes as soon as the meter reaches an end. At the end the script prints how many game-channel bytes the stage and the first bot received. Bots reconnect with their token if a socket drops. Open the stage in a browser and give the bots the room code to watch a bot party.

### Art gallery

Under Vite dev, http://localhost:5173/dev-gallery.html shows the palette, the type, the UI pieces, the animated hand and every character in every pose and view. It reads `?scale=N`, `?char=<id>`, `?only=<anim>` and `?silhouette=1` for the characters, `?zoom=N` and `?freeze=MS` for the rest, and `?scene=breakaway|save|slalom|props` for mock game scenes at phone size. The look itself (grid, palette, type, the characters, the pixel kit's API) is in [docs/art.md](docs/art.md).

### Minigame dev harness

Under Vite dev, http://localhost:5173/dev-games.html?game=masher&seed=123 runs one game on its own with controls and a score readout. The game picker lists every game in `MINIGAMES` (parked ones too); `countdown=3`, `bare=1` and `players=N` are optional.

**Step mode.** `dev-games.html?game=<id>&step=1` (optionally `&seed=N`, `&players=N`, `&bare=1`; not with `split=1`, which shows an error) is for playing a game from screenshots, as the gameplay critic does. A virtual clock starts at 0 and moves only when told, by `await window.__devStep.advance(ms)`. The sequence on that clock is the room's: the intro card for 6000 ms (title, instruction, `howTo` and the gesture's animated hand from the pixel kit, a plain stand-in for the cards the phone shell draws), then the game mounted in its ready state under the 3, 2, 1 countdown for 4000 ms, then `start()`, play until the game calls `finish` or time is up (`end()`), then done. `window.__devStep` is set once the game's module has loaded, so wait for it:

```
window.__devStep = {
  advance(ms): Promise<void>,   // moves the clock in chunks of at most 1000/60 ms, running a game frame for each; resolves after two real animation frames, so a screenshot taken next shows the new state
  t(): number,                  // ms since go (negative before go)
  phase(): 'intro' | 'countdown' | 'playing' | 'done',
  score(): number | null,       // null until done
}
```

Everything time-based reads that clock: the kit (`setKitClock` in `src/minigames/kit/game.ts`: the session, the channel clock and the afterglow), `ctx.now()` and the dev relay. `requestAnimationFrame` is replaced by a virtual one that the clock drives, and pointer events are given the virtual time as their `timeStamp`, so the kit judges holds and taps on it however fast a script dispatches them. Dispatch `PointerEvent`s on the page's `canvas` (`pointerType: 'touch'`, `isPrimary: true`, `bubbles: true`) or use Playwright's mouse; they are judged at the stepped time. Two runs with the same seed, the same calls to `advance` and the same events at the same virtual times give the same score. Only the dev page turns this on; `setKitClock(null)` (the default) is `performance.now`, so the shell and the phones are untouched.

For games that use the game channel there is a split-screen mode: `dev-games.html?game=tiles&players=3&split=1` mounts one copy of the game per player side by side, each with its own pointer input, joined by an in-page relay (see "Games that talk to each other" below). `&stage=1` adds the game's stage view in a box under the phones, `&lag=80` delays every delivery by 80 ms, `&countdown=0` starts at once. It does not need a server: only `npm run dev:web`. `window.__split` has the players, their instances and scores, and the relay's counts. The debug handles of the games (`window.__tiles`, ...) belong to the last copy mounted, so for scripted checks read the others through the page's own pointers.

## Characters

Each player is one of 36 characters, twelve athletes, twelve animals and the kitchen's twelve (`src/shared/characters.ts`), picked from three tabs in the phone lobby. The server owns the choice: a new player gets the character their phone remembers if it is free, otherwise the first free one, and a pick in the lobby is first come, first served (a taken or unknown id is ignored). The room holds 12 players and there are 36 characters, so nobody is ever without one. A rejoining player keeps theirs. The stage plays a player's signature wave when they press Wave, and each character has a resting animation of its own on the character screen, in the lobby and on the title screen ([docs/art.md](docs/art.md#resting-animations)). Bots take `--character ID`.

## How a party is chosen

A party is drawn at random from the room's setup (`RoomState.setup`: the games it may use and how many rounds it plays), which the host changes from the lobby on their phone: rounds, whole packs, or single games ([docs/flow.md](docs/flow.md)). A new room has nothing chosen, and a party cannot start until the host has picked at least one game; the menu opens on `PARTY_LENGTH` (5, in `src/shared/constants.ts`) rounds. The setup stays for the room's life.

The menu shows packs (`pack` in the game's meta) that have a game not marked `parked`, and only those games: today `sports` (eight games), `animals` (five, [docs/animals.md](docs/animals.md)), `drawing` (Foldover and Sneak Peek, [docs/drawing.md](docs/drawing.md)) `imposter` (Imposter, [docs/minigames.md](docs/minigames.md#imposter-pack)) and `quiz` (Quick Fire, Bagsy and Pin Drop, [docs/quiz.md](docs/quiz.md)) and `cooking` (six, [docs/cooking.md](docs/cooking.md)); `drawing` and `imposter` need three or more players. Every pack that is on gets at least one round, if there are rounds enough and players enough. A room opened with only one pack named (`?pack=drawing`) starts on that pack's own number of rounds, if it has one in `PACK_ROUNDS` (`meta.ts`). The fourteen older games (the `classic` pack) are all parked, so they appear only when the address names the pack: `npm run party:tunnel -- --pack sports,classic`, or `?pack=sports,classic` on the stage or phone. New games start parked and are unparked when they have been reviewed. The Director only considers games whose `minPlayers` is at most the number of connected players, prefers games that were not in the room's previous party, and repeats games, evenly and never twice running, only when there are more rounds than games. The lobby's `playlist` is empty until the host starts.

Two testing aids pick the games by hand. Neither has any UI:

- Stage: open it with `?playlist=a,b,c` (`/stage?playlist=tiles,beam`) and the QR code carries the playlist to the phones. `npm run party:tunnel -- --playlist tiles,beam` prints that address.
- Phone: open the address with `?playlist=a,b,c` (for example `/?room=ABCD&playlist=timing,masher`) and the host's Start button sends that playlist.
- Bots: `node scripts/bots.mjs --url http://localhost:8787 --create --count 4 --host --playlist tiles,rail,beam`.

The server accepts 1 to 12 known game ids (repeats allowed) and answers anything else with `bad-message`.

## Project layout

```
src/shared/      wire protocol, constants, seeded RNG, theme.css, gamerelay.ts
src/minigames/   meta.ts (titles, durations, formatScore), types.ts, index.ts (loaders),
                 stage-views.ts (lazy registry of stage views), kit/ (canvas kit, ghosts, stage helper),
                 pixel/ (the pixel kit: palette, font, shapes, UI pieces, the hand, rig/ and characters/),
                 one folder per game (index.ts, logic.ts, optional stage.ts, style.css), dev harness
src/server/      Worker + Room Durable Object (index.ts), pure Director (director.ts), scoring.ts
src/client/      connection.ts: WebSocket with reconnect and server clock sync;
                 gamechannel.ts: one round's game channel on a phone or the stage
src/ui/          Preact pieces of the pixel kit: PixelText, CharacterSprite, GestureHint
src/play/        phone client, served at /
src/stage/       big-screen stage, served at /stage (stage.html in Vite dev)
public/          icons, response headers, the announcer's recordings
scripts/         voice/ (records the announcer), e2e.mjs, e2e-bots.mjs, e2e-wave2.mjs, game-logic.mjs, bots.mjs, tunnel.mjs, party.mjs, dev-api.mjs
test/            Vitest tests (CI runs them and a browser party on every pull request)
docs/            design, flow, art, sound, netcode, and the games
```

The Director has no I/O of its own: the Durable Object adapter feeds it sockets and timers, which is why most of the server is unit-tested without a browser.

## Adding a minigame

What each game is and the shared rules are in [docs/minigames.md](docs/minigames.md). Canvas games are built on the kit in `src/minigames/kit/` (fixed timestep, the 360 x 640 arena, input, drawing helpers); look at `src/minigames/tiles/` for an example. New games draw in pixel mode (`mountGame(container, ctx, build, { pixel: true })`, a 180 x 320 buffer) with the pixel kit, `src/minigames/pixel`, and follow [docs/art.md](docs/art.md); the players' characters come from `drawCharacter` with `ctx.me` and `ctx.players`.

1. Create `src/minigames/<id>/` with `index.ts` (exports `mount(el, ctx)` returning `{ start, end, destroy }`, see `src/minigames/types.ts`), `logic.ts` (pure, testable rules; put a test in `test/minigames/`) and `style.css`.
2. Add an entry to `MINIGAMES` in `src/minigames/meta.ts`: title, one-line instruction, emoji icon, `durationMs`, `scoring` (`higher-wins` or `lower-wins`), `live` (how the stage shows the round: `race`, `survival`, or `custom` for a game that supplies its own stage view; a game with a view in `stage-views.ts` shows the view, and the bars of its `live` style (race for `custom`) while the view loads or if it fails) and `minPlayers`. Extend `formatScore` so the stage and phones can print the score. The announcer reads the instruction out as the game is introduced, and the intro lasts as long as that takes (`introMs` in `setup.ts`, at least `INTRO_MS`). Optional fields: `rules` (what the announcer reads in place of the instruction), `howTo` (the intro card's second line, at most 30 characters), `gesture` (one of `pull-release`, `hold-sides`, `drag`, `tap-spot`, `hold-drag-release`, `tap-timing`, `hold-modulate`, `tap-rhythm`: the animated hand on the card and in the ready state), `ownClock` (the game shows its own timer; the shell and the stage hide theirs), `dealt` (the seed is deck * 8 + round, for a game that must not repeat its content) and `parked` (never picked at random).
3. Add a loader to `src/minigames/index.ts`.
4. Record its rules for the announcer: `npm run voice` ([docs/sound.md](docs/sound.md)), and commit the result.
5. Teach `scripts/bots.mjs` a plausible score for it (`planRound` in `scripts/bot-brain.mjs`), and, if it uses the game channel, a sender (`SENDERS`, there too); a game whose result depends on the stream gets a sender that runs its `logic.ts` and returns the result (see Fuse's).

Nothing else lists games: the pool is `MINIGAMES`, so the new game is picked at random once its meta entry exists (unless it is `parked`). The e2e test hard-codes every older game's duration, scoring direction and score text (`GAMES` and `expectedScoreText` in `scripts/e2e.mjs`); a newer game does not touch the shared scripts: it has one file in each of two folders.

- `scripts/e2e-players/<id>.mjs`: `game`, `scoreText(score)` and the in-page `play({ role })`, loaded by `scripts/e2e.mjs` (format and the generic checks: "End-to-end test").
- `scripts/bot-players/<id>.mjs`: `plan(durationMs, { rand, randInt })` returning `{ at, score, progress }` (when the bot reports, what score, how far it got, 0..1), and optionally `sender(args)` with the signature of a `SENDERS` entry in `scripts/bot-brain.mjs`. `planRound` and the sender lookup consult this folder first.

Both folders have a stub file for every game that has a folder under `src/minigames/` and is not built yet: replace its contents (and drop `stub: true` from `game` once `play` does something). Step mode (above) is how to look at a game without a server: `dev-games.html?game=<id>&step=1`.

### Games that talk to each other

Wave-2 games need the phones to exchange messages through the room server. The server does not understand them: it orders, timestamps and relays them. The contract is in [docs/minigames.md](docs/minigames.md) ("The game channel", "Stage views", "Ghosts"); this is how to use it.

**Sending and receiving.** `ctx.send(data, { volatile? })` and `ctx.onMessage(handler)` (a canvas game uses `kit.send` and `kit.onMessage`). `data` is any JSON value of at most 200 bytes serialised; by convention an array whose first element is a short tag, so parts of a game can share the channel. At most 15 messages a second per player; extra ones vanish silently. A normal message goes to everyone including its sender, and the echo is the truth: do not apply your own message to your own state until it comes back. A volatile message goes to everyone but its sender and is not kept (use it for positions that are resent anyway). The handler gets `{ from, at, data }`: `from` is the player id, `at` is ms since go on the server's clock, so order and timing are the same on every phone. Messages that arrive before a handler is registered are held and delivered in order to the first one. Messages go out only during the live beat, for the current round, from players in that round; a phone that reloads mid-round gets the round's normal messages again, in one batch.

```ts
// src/minigames/fuse/index.ts (sketch): the holder throws the bomb to a player
export function mount(container: HTMLElement, ctx: MinigameContext): MinigameInstance {
  const instance = mountGame(container, ctx, (kit) => {
    let state = startFuse(ctx.seed, ctx.players);          // logic.ts: pure
    kit.onMessage((m) => { state = applyMessage(state, m); }); // the same ordered stream on every phone
    kit.input({ tap: (at) => {
      const target = playerAt(at, ctx.players);
      if (target) kit.send(['throw', target.id]);          // not applied until it echoes back
    } });
    return { update(dt, t) { state = advance(state, t); }, draw: (c, f) => drawFuse(c, state, f.t), score: () => scoreOf(state, ctx.me.id) };
  });
  return { start: () => instance.start(), end: () => instance.end(), destroy: () => instance.destroy() };
}
```

Register `onMessage` handlers inside the build function: the kit holds what arrives before it returns and delivers it to every handler, so none is missed. Game rules for such games are a pure function of the seed and the ordered stream (`applyMessage` above lives in `logic.ts`), so they are unit tested without a network.

**Ghosts.** `kit.ghosts` shows the other players as translucent avatars with their initial. Call `kit.ghosts.publish(x, y)` every step with your position: it sends `['g', x, y]` (whole numbers) as a volatile message at most eight times a second, and nothing before go or after the game is over. `kit.ghosts.draw(c)` draws everyone else interpolated 150 ms in the past (carried on for up to 100 ms at their last velocity when a sample is late); a ghost that has sent nothing for 1.5 s fades out over 0.4 s, and `kit.ghosts.drop(id)` removes one at once (Last Tile does that on `['out']`). `kit.ghosts.poses()` returns `{ player, x, y, alpha }` for a game that draws them its own way: Rail Rush publishes the cart's x in arena units and its distance in tenths of a row, and draws a ghost as a small cart at that row. Ghosts are a picture only: nothing in the simulation or the score may depend on them.

**Stage views.** A game can have its own picture on the stage's live screen: add `src/minigames/<id>/stage.ts` exporting `mountStage(container, ctx): { destroy() }` and register it in `src/minigames/stage-views.ts` (a lazy `import()`, so the stage bundle never contains a game; `test/stage/imports.test.ts` checks this). `ctx` is `{ seed, durationMs, players, now(), onMessage(handler) }`: `now()` is ms since go on the synced clock, `onMessage` delivers the same stream the phones get, volatile messages included, and, after a reload of the stage, the replay of the round so far. A view must draw from the seed, the clock and that stream alone, so it looks the same after a reload. The stage keeps its header; the view gets the whole area below it, and until it has loaded (or if it fails to) the stage shows the bars for the game's `live` style. The instance a view returns may also have `status(): string`: the stage's header shows it in place of the race count (`4 bombs left`, `3 dodgers in`, `Pink +2`), asking every frame as it renders the header, so it must be cheap and come from the same state as the picture; an empty string or a throw falls back to the count. A view may register several `onMessage` handlers while it mounts; every one gets the replay after a reload. For an arena game use `mountArenaStage` from `src/minigames/kit/stageview.ts`: the arena from above on the left, a roster with IN and OUT on the right, everyone's avatar from the ghost messages and a fall from a normal `['out']` message; you supply the board (and, for a player who is neither IN nor OUT, `roles`, which tags that row: Crossfire's gunner):

```ts
// src/minigames/tiles/stage.ts
export function mountStage(container: HTMLElement, ctx: StageContext): StageViewInstance {
  const board = buildBoard(ctx.seed);
  return mountArenaStage(container, ctx, {
    focus: { x: 2, y: 90, w: 356, h: 496 },           // the part of the 360 x 640 arena worth showing
    drawBoard: (c, t) => drawBoard(c, board, t),      // t: ms since go, already shifted like the avatars
  });
}
```

**Trying it.** `dev-games.html?game=<id>&players=3&split=1&stage=1` (see "Minigame dev harness") runs one copy per player and the stage view, with the same relay rules as the server: the page uses the very `GameRelay` the Director uses (`src/shared/gamerelay.ts`), so limits, batching, timestamps, echo and volatile behave as on the wire. For the server's side, `test/server/game.test.ts`; for a bot party that exercises it end to end, add a sender for the game to `SENDERS` in `scripts/bot-brain.mjs`.

## Known limits

- Phones need iOS 16+ or a 2022+ browser (the games use CSS container queries); older ones get a "browser too old" message.
- Scores are self-reported: each phone computes its own score and sends it, so a determined player can cheat. The server only clamps the number to a sane range.
- If the server restarts (a deploy, a crash), the party carries on: everyone is reconnected to their own seat and score, and a round that was in play starts again from its intro. A new version that changes the saved shape (`SNAPSHOT_VERSION` in `director.ts`) or drops a game the party was going to play starts the room empty instead.
- A room with nobody connected is freed after 10 minutes, and a lobby or finale nobody has touched for 30 minutes closes itself even with a stage or phones still open (`ROOM_IDLE_CLOSE_MS`), so a forgotten TV does not use up the free plan's quota.
- The announcer can say about 1,350 first names; anyone else is named on the screen only ([docs/sound.md](docs/sound.md)).
- Real devices so far: Android phones through the tunnel, with a laptop as the stage. iPhones, a TV's own browser and a room full of phones have not been tried.
- Nobody is known to have played a party on the deployed site yet.
