# Party minigames (validation prototype)

Everyone at a party plays short minigames on their own phone at the same moment, while a big-screen "stage" runs the show around them (countdowns, live race bars, results, standings, finale). A room server, the "director", sequences the timed beats and owns the scores. The idea and the intended architecture are in [docs/design.md](docs/design.md).

This is a validation prototype and deliberately differs from the design doc's stack: it is a single npm package (no monorepo, no Phaser), the stage is a web page opened in a browser rather than a TV app, and the server is one Cloudflare Worker with a Durable Object per room.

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

## Running a party with real phones (no deploy)

```
npm run party:tunnel
```

This builds, starts the Worker on this machine and opens a Cloudflare quick tunnel to it, then prints a temporary public address. No Cloudflare account is needed. It uses `cloudflared` if it is installed, otherwise `npx cloudflared`.

1. On the laptop connected to the TV, open the printed `https://….trycloudflare.com/stage` address and press the start button.
2. Phones scan the QR code (or open the address and type the room code), enter a name and join. The first person to join is the host and starts the game from their phone.

The address changes on every run, and the laptop must stay on and online. Because phones load an ordinary `https://` page, they need no local-network permission and can keep their screens awake. A full party has been played on a real Android phone this way.

## Running a party on a home network (not recommended for phones)

The Worker serves the built pages itself, so one process is enough.

```
npm run party
```

This builds, starts `wrangler dev` bound to all interfaces on port 8787 (`PORT=9000 npm run party` to change it) and prints the address to open. By hand that is `npm run build` then `npx wrangler dev --ip 0.0.0.0 --port 8787`.

1. On the laptop connected to the TV, open `http://<laptop-ip>:8787/stage`, using the address `npm run party` printed. Do not use `localhost`: the QR code on the stage is built from the address of the page, so it would point phones at `localhost`.
2. Press the start button on the stage. It shows a QR code and a four-letter room code.
3. Phones on the same wifi scan the QR code (or open the address and type the code), enter a name and join. The first person to join is the host and starts the game from their phone.

Insecure-context limits (the page is plain `http://` on a LAN address, which browsers do not treat as a secure context). Checked in headless Chromium by the e2e test run with `--lan`: joining, all three games, reveal, standings, finale and "Play again" work with no console or page errors. What is missing in that mode:

- `navigator.wakeLock` does not exist, so a phone may dim or lock its screen mid-game. The code tolerates this; keep the screen on by touching it, or raise the phone's auto-lock time.
- `crypto.randomUUID` and `navigator.clipboard` do not exist. Nothing in the client uses them (the server, which runs in Workers, uses `randomUUID`).
- Not verified: how real phone browsers treat plain-http pages beyond that, such as iOS "not secure" warnings or Android data-saver and "private DNS" setups. Speech and Web Audio are available in Chromium in that mode; whether a TV browser unlocks audio without a click is unverified (the stage has a sound button).
- Recent Android: Chrome on one Android phone refused to load the laptop's address and asked for local-network access, even with the "Nearby devices" permission set to Allow. Use `npm run party:tunnel` instead.
- Phones and laptop must be on the same network, and "client isolation" on some guest wifi or routers blocks phone-to-laptop traffic.

## Deploying to Cloudflare

```
npx wrangler login
npm run deploy      # vite build && wrangler deploy
```

The free plan should work because the Durable Object uses the SQLite migration (`new_sqlite_classes`) already in `wrangler.jsonc`. This deploy path has NOT been run. A deployed Worker is https, so phones get a secure context and the wake lock works.

## Tests

```
npm run typecheck   # app and server tsconfigs
npm test            # Vitest: director, scoring, game logic, helpers 
npm run e2e         # whole party in a real browser, see below
```

### End-to-end test

`npm run e2e` builds the clients, starts `wrangler dev` on a free port serving the built assets, and drives headless Chromium: one stage page (1280x720) and three phone pages in separate contexts (390x844, touch). The phones join through the room code and URL the stage shows, the first phone starts the game, and all three rounds are played with scripted input at three skill levels. (It still assumes the original three games, `masher`, `timing` and `memory`, and needs updating to start them with an explicit playlist.) It asserts, through reveal, standings, finale and "Play again", that every phone starts each game within a small tolerance of the same server time (measured spread is about 1 ms, limit 100 ms), each phone sends exactly one result per round, the stage and phones show the same scores, places and totals as the server's state (read over a spare stage socket), the QR code encodes the join URL, and no page logs errors. Then it stops the server. Exit code 0 means pass; otherwise it prints what failed and exits 1.

Options: `--lan` (use the machine's non-loopback IP, wrangler bound to all interfaces, so the pages run in an insecure context), `--shots DIR` (save a screenshot of the stage and each phone, plus a side-by-side picture, at every beat), `--port N`.

Playwright is taken from the global install (`createRequire(import.meta.url)('playwright')`) and is deliberately not in package.json; you need a global Playwright with Chromium available. The spread across phones is measured on one machine with one clock, so it shows the shared start logic works, not how phones with different clocks and network delay would behave.

### Bots

Fake players for trying the server and stage without phones:

```
node scripts/bots.mjs --url http://localhost:8787 --create --count 4 --host --stage
```

`--create` makes a room (or `--room CODE` joins one), `--count` is the number of bots, `--host` makes the first bot start the game, `--playlist a,b,c` makes it start those games (see below), `--stage` also attaches a stage socket and counts what it receives, `--emote`, `--stay`, `--timeout SECONDS`. Bots give plausible scores for every game, and in survival games they submit when they go out, so the stage's OUT view can be watched. Bots reconnect with their token if a socket drops. Open the stage in a browser and give the bots the room code to watch a bot party.

### Minigame dev harness

Under Vite dev, http://localhost:5173/dev-games.html?game=masher&seed=123 runs one game on its own with controls and a score readout. The game picker lists every game in `MINIGAMES`; `countdown=3`, `bare=1` and `players=N` are optional.

## How a party is chosen

A party is `PARTY_LENGTH` (5, in `src/shared/constants.ts`) games picked at random from the pool in `MINIGAMES`. The Director only considers games whose `minPlayers` is at most the number of connected players, and prefers games that were not in the room's previous party, repeating one only when the pool is too small. The lobby's `playlist` is empty until the host starts.

Two testing aids pick the games by hand. Neither has any UI:

- Phone: open the address with `?playlist=a,b,c` (for example `/?room=ABCD&playlist=timing,masher`) and the host's Start button sends that playlist.
- Bots: `node scripts/bots.mjs --url http://localhost:8787 --create --count 4 --host --playlist tiles,rail,beam`.

The server accepts 1 to 12 known game ids (repeats allowed) and answers anything else with `bad-message`.

## Project layout

```
src/shared/      wire protocol, constants, seeded RNG, theme.css
src/minigames/   meta.ts (titles, durations, formatScore), types.ts, index.ts (loaders),
                 one folder per game (index.ts, logic.ts, style.css), dev harness
src/server/      Worker + Room Durable Object (index.ts), pure Director (director.ts), scoring.ts
src/client/      connection.ts: WebSocket with reconnect and server clock sync
src/play/        phone client, served at /
src/stage/       big-screen stage, served at /stage (stage.html in Vite dev)
scripts/         e2e.mjs, bots.mjs, tunnel.mjs, party.mjs, dev-api.mjs
test/            Vitest tests
docs/design.md   the design doc
```

The Director has no I/O of its own: the Durable Object adapter feeds it sockets and timers, which is why most of the server is unit-tested without a browser.

## Adding a minigame

What each game is and the shared rules are in [docs/minigames.md](docs/minigames.md). Canvas games are built on the kit in `src/minigames/kit/` (fixed timestep, the 360 x 640 arena, input, drawing helpers); look at `src/minigames/tiles/` for an example.

1. Create `src/minigames/<id>/` with `index.ts` (exports `mount(el, ctx)` returning `{ start, end, destroy }`, see `src/minigames/types.ts`), `logic.ts` (pure, testable rules; put a test in `test/minigames/`) and `style.css`.
2. Add an entry to `MINIGAMES` in `src/minigames/meta.ts`: title, one-line instruction, emoji icon, `durationMs`, `scoring` (`higher-wins` or `lower-wins`), `live` (how the stage shows the round: `race`, `survival`, or `custom`, which falls back to the race view for now) and `minPlayers`. Extend `formatScore` so the stage and phones can print the score.
3. Add a loader to `src/minigames/index.ts`.
4. Teach `scripts/bots.mjs` a plausible score for it (`planRound`).

Nothing else lists games: the pool is `MINIGAMES`, so the new game is picked at random once its meta entry exists. The e2e test hard-codes the three original games and their score text (`expectedScoreText`).

## Known limits

- Phones need iOS 16+ or a 2022+ browser (the games use CSS container queries); older ones get a "browser too old" message.
- Scores are self-reported: each phone computes its own score and sends it, so a determined player can cheat. The server only clamps the number to a sane range.
- Rooms live in memory. If the server (or the Durable Object) restarts, the party is lost; the room code stays reserved but is empty. Rooms with nobody connected are freed after 10 minutes.
- Music and the announcer (Web Audio and speech synthesis) played on the stage during one real party. They have not been tried in a TV's own browser.
- Barely tested on real devices: one full party has been played on one Android phone through the tunnel route. Everything else is headless Chromium (desktop, emulated touch and phone viewport), so iPhones, a real TV, real-device timing, multi-touch and wifi behaviour are unknown.
- The deploy to Cloudflare has not been run.
