# Netcode: latency, cost and security

A log of measured changes to the network side of the game (the room server, the
wire protocol, the client connection and the game channel), and the security
review. Every number here comes from `scripts/netbench.mjs` on one Linux
container against a local `wrangler dev`, over a **simulated** network. None of
it has been measured on a real phone, real wifi, mobile data, or Cloudflare's
edge. "What only a real network can answer" at the end says how to get those.

## The harness

`node scripts/netbench.mjs [--profile P] [--players N] [--runs R] [--drop] [--json FILE]`

- Starts `wrangler dev` on a free port (or uses `--url`), creates a room, and
  connects a stage and N phones (default 12). Each phone is a worker thread
  running the real client code from source: `src/client/connection.ts` (socket,
  reconnect, clock sync), `src/client/gamechannel.ts`, and the kit's ghosts
  (`src/minigames/kit/ghosts.ts`). Each worker has its own `Date.now()`, skewed
  by up to ±2 s, so the clock sync has real work to do; the harness measures
  against the true clock, which is also the server's.
- The host starts a one-game party (`tiles`, 30 s live). During live every
  phone moves its avatar round a circle at about 190 arena units/s (a function
  of real time, as a finger is), publishes it through `kit.ghosts` (8 Hz,
  volatile), sends a normal probe message `['b', seq, sentAt]` every 300 to
  700 ms, and renders its rivals at 60 Hz with `kit.ghosts.poses()`. The stage
  worker renders everyone with `GhostBook`, as the stage views do.
- `--drop`: 10 s into live, the last phone's socket dies (the close is seen at
  once) and the client reconnects by itself.
- **The network is simulated** by a WebSocket wrapper in each worker, per
  message and per direction: a base one-way delay; a queueing delay that holds
  a value for about 30 ms and then draws a new one (exponential), so a burst of
  messages shares a queue and a dense stream is not penalised for being dense;
  in-order delivery (TCP); and stalls of the whole stream for about two round
  trips at random times (a lost packet that TCP retransmits: head-of-line
  blocking). Opening a socket costs three simulated round trips (TCP, TLS 1.3,
  HTTP upgrade). Profiles (one-way ms; invented to be plausible, not measured):

  | profile | up | down | jitter mean | stalls/s | meant to look like |
  |---|---|---|---|---|---|
  | lan | 0 | 0 | 0 | 0 | the floor: this machine only |
  | wifi | 25 | 25 | 8 | 0.2 | home wifi to a nearby edge or the tunnel |
  | mobile | 45 | 40 | 25 | 0.4 | 4G with cross traffic |
  | asym | 70 | 20 | 5 | 0 | slow uplink (worst case for clock sync) |
  | bad | 60 | 60 | 60 | 0.5 | congested wifi far from the router |
  | mixed | | | | | the stage on wifi; phones 6 wifi, 3 mobile, 3 bad |

  `mixed` is the default and the profile every KPI below is quoted on.

What it reports:

- **ghost lag**: for every rendered frame and every rival, how far behind the
  rival's true position (where their finger has put them now) the ghost is
  drawn, in ms of motion. Includes uplink, relay, downlink, the interpolation
  delay and both clock errors.
- **ghost frozen frames**: frames in which a rival's ghost did not move at all
  although the rival was moving (the interpolator ran out of samples).
- **relay phone->phone** and **echo**: a normal message from send on one phone
  to delivery on another, and back to its sender (the sender of a normal message
  waits for the echo before it counts: a Fuse throw, a Power count).
- **clock error**: `serverNow()` minus the true time, sampled every frame of
  live. **start spread**: the latest phone's start of the game minus the
  earliest one's, per round.
- **join**: socket created to welcome. **dropped socket**: from the drop to the
  next welcome, and to the next ghost seen.
- **bytes and messages per second** received per phone and by the stage, sent
  per phone, and in total by the server, over the measured part of live (2 s
  after go to 1 s before time-up).
- **server CPU**: workerd's process CPU time per second of live, from /proc.
  It includes the local runtime and dev tooling, so it compares changes; it is
  not what Cloudflare would bill.

Run-to-run noise: with 2 rounds of 12 phones, latency percentiles repeat within
a few ms at p50 and about ±10 % at p95/p99. Clock error and start spread
depend on a handful of sync samples per phone and vary much more (a mixed-run
start spread has been anywhere from 12 to 50 ms with the same code), so they
are quoted from more runs.

## Baseline (before any change)

`mixed`, 12 phones + stage, 2 rounds, `--drop`:

| measure | value |
|---|---|
| ghost lag on phones p50 / p95 / p99 | 235 / 436 / 562 ms |
| ghost frozen frames | 45.4 % |
| relay phone->phone p50 / p95 / p99 | 152 / 361 / 496 ms |
| echo to sender p50 / p95 / p99 | 132 / 402 / 571 ms |
| clock error p95 / max | 21.5 / 36.5 ms |
| join p50 / max | 613 / 1786 ms |
| dropped socket: welcome again | 1517 ms |
| phone receives | 6.8 KB/s, 16.8 messages/s |
| stage receives | 7.2 KB/s |
| server sends | 218 messages/s |
| workerd CPU | 52 ms per s |

`lan` (no simulated delay, 4 phones): relay 52 ms p50 (all of it the 50 ms
batch), ghost lag 151 ms (all of it the 150 ms interpolation delay).

## Iterations

### 1. Echo latency of normal messages

- **KPI**: echo to sender, p50, on `mixed`. Why first: every action in the
  games that talk to each other is a normal message whose sender waits for the
  echo before it counts on its own screen (Fuse's bomb moves on the echo, Power
  Struggle's meter moves on the echo, a Crossfire circle appears on the echo),
  so the echo is the input-to-feedback delay of those games. On `lan` the
  relay was 52 ms for a 0 ms network: all of it the batch.
- **Baseline**: 132 ms p50 (402 p95). Phone to phone 152 ms p50.
- **Options measured** (each `mixed`, 2 rounds):

  | relay policy | echo p50 / p95 | phone->phone p50 | server msgs/s | workerd CPU ms/s | phone KB/s |
  |---|---|---|---|---|---|
  | batch every 50 ms (baseline) | 132 / 402 | 152 | 218 | 52 | 6.8 |
  | everything at once | 102 / 376 | 124 | 1408 | 102 | 9.9 |
  | batch every 16 ms | 115 / 407 | 136 | 497 | 84 | 7.5 |
  | **normal at once, volatile batched 50 ms** | **101 / 364** | **122** | **400** | **74** | **7.2** |

- **Change**: `GameRelay.submit` flushes at once when a normal message
  arrives, taking the volatile messages waiting before it along, in order.
  Volatile messages alone still wait for the 50 ms batch. Order, `at`, the log
  and the replay are unchanged.
- **Result**: echo 132 -> 105 ms p50 (re-measured), phone to phone 152 -> 124
  ms p50. Everything a normal message carries arrives about 27 ms sooner.
- **Cost**: server messages out 218 -> 400 per second at 12 phones sending 2
  normal messages a second each (Power Struggle sends 5, so expect about 800
  there); workerd CPU 52 -> 74 ms per second; phone download 6.8 -> 7.2 KB/s.
  Outgoing WebSocket messages are not billed by Cloudflare, and the CPU is a
  few percent of one core per room.
- Sending everything at once gained nothing more for normal messages and cost
  3.5x the messages; volatile messages are the subject of the next iteration.

### 2. Ghosts that freeze

- **KPI**: ghost frozen frames on phones, `mixed`, keeping ghost lag no worse.
  Why: the ghosts are the one thing every arena game shows all the time, and
  nearly half the frames showed a rival standing still while they moved, then
  jumping. The cause is arithmetic: a ghost is drawn 150 ms behind the server
  time `at`, samples come every 125 ms, so the next sample must arrive within
  150 - 125 = 25 ms of its `at` or the interpolator has nothing to move
  towards. The volatile batch alone (0 to 50 ms) breaks that, before any
  downlink delay. Even on `lan` 6.8 % of frames were frozen.
- **Baseline**: 44.1 % frozen (after iteration 1); lag 233 / 433 / 549 ms.
- **Options**, first in an offline model of the same pipeline (sender, link
  model, batch, receiver; `ghostsim.mjs`, kept out of the repo), positional
  error against the true position in arena units on wifi / frozen % on wifi /
  frozen % on mobile uplink + bad downlink:

  | option | error p50 / p95 | frozen wifi | frozen mobile/bad |
  |---|---|---|---|
  | as is (batch 50, server time, 150 ms) | 27.6 / 44.2 | 34 % | 68 % |
  | volatile not batched | 26.3 / 36.9 | 8 % | 53 % |
  | sender timestamps, fixed 150 ms | 25.6 / 44.2 | 56 % | 72 % |
  | sender timestamps, 250 ms | 33.5 / 47.7 | 7 % | 61 % |
  | adaptive delay (p90 of lateness + 125 ms) | 35.5 / 52.5 | 6 % | 22 % (delay 400 ms) |
  | 15 Hz samples, adaptive delay | 30.4 / 41.3 | 6 % | 18 % (delay 400 ms) |
  | **extrapolate up to 100 ms past the newest sample** | **26.2 / 37.7** | **6 %** | **37 %** |
  | sender timestamps + extrapolation | 22.8 / 34.2 | 7 % | 61 % |

  An adaptive delay (a jitter buffer) is the textbook fix and does remove the
  freezes on bad links, but only by drawing rivals up to 400 ms late, and the
  stage's Last Tile board is drawn a fixed 150 ms back to line up with the
  avatars, so it would have to follow. Sender timestamps help a good link and
  hurt a bad one, and change the ghost message. Extrapolation is local to the
  kit, keeps the message and the delay, and wins on every link.
- Then in the harness (`mixed`, 2 rounds):

  | change | frozen | lag p50 / p95 / p99 | server msgs/s | CPU ms/s | phone KB/s |
  |---|---|---|---|---|---|
  | iteration 1 | 44.1 % | 233 / 433 / 549 | 400 | 75 | 7.2 |
  | extrapolation + volatile batch 16 ms | 12.4 % | 203 / 368 / 488 | 651 | 96 | 7.9 |
  | **extrapolation, batch stays 50 ms** | **13.5 %** | **206 / 360 / 460** | **399** | **80** | **7.0** |

- **Change**: `GhostBook.pose` carries a ghost on at its last velocity (taken
  over at least 60 ms of samples) for up to `GHOST_EXTRAPOLATE_MS` = 100 ms past
  the newest sample, then holds. The 50 ms volatile batch stays: shortening it
  to one frame cost 60 % more server messages for one point of frozen frames.
- **Result**: frozen frames 44.1 % -> 13.5 %; ghost lag p50 233 -> 206 ms, p95
  433 -> 360 ms (the extrapolated ghost is nearer the truth). The stage's
  picture gets the same (199 ms p50). What is left frozen is mostly the three
  `bad` phones, whose stalls last longer than any sensible extrapolation.
- **Cost**: none on the wire. A ghost that stops dead overshoots by at most
  100 ms of its speed (about 20 units at full drag speed, a little over one
  avatar radius) and then slides back as the next sample arrives.

### 3. Clock error and start spread

- **KPI**: start error, p95 over all phones (how far a phone's start of the
  game is from the true `goAt`), `mixed`. Why: the whole design rests on every
  phone starting at the same moment and judging time the same way; start
  spread is the fairness of a race, and the clock also places every ghost and
  every Crossfire circle. The e2e test allows 100 ms.
- **Baseline** (4 rounds, lobby 1.5 s): start error 5 / 28 / 36 ms (p50 / p95
  / max), start spread 45 ms mean, clock error p95 26.5 ms. With a 45 s lobby
  (2 rounds), the case of a real party: start error p95 32 ms, spread 48.5 ms.
  A longer lobby did not help, because every resync (every 30 s, 5 pings)
  threw the earlier samples away.
- **Change** (`src/client/connection.ts`): 8 pings 100 ms apart when the socket
  opens, then one ping every 5 s (instead of 5 every 30 s: about the same
  traffic), and the offset comes from the smallest round trip among the last 24
  samples, kept across pings and forgotten only when a new socket opens. The
  estimator is a small pure class, `ClockSync`, with unit tests.
- **Result**:

  | | start error p50 / p95 / max | start spread mean | clock error p95 |
  |---|---|---|---|
  | baseline, lobby 1.5 s (4 rounds) | 5 / 28 / 36 | 45 | 26.5 |
  | new, lobby 1.5 s (4 rounds) | 3 / 18 / 29 | 26 | 12.5 |
  | baseline, lobby 45 s (2 rounds) | 8 / 32 / 47 | 48.5 | 29 |
  | **new, lobby 45 s (2 rounds)** | **3 / 10 / 18** | **20** | **10** |

- **Cost**: none measurable (0.2 sync messages a second per phone, as before).
- **What it cannot fix**: an asymmetric link. On `asym` (70 ms up, 20 ms down)
  every phone is 25 ms early, which is (up - down) / 2 and invisible to any
  ping-based sync. It is the same for every phone with the same kind of link,
  so it moves the start more than it spreads it.

### 4. Recovering from a dead socket

- **KPI**: time from a phone losing its path to the server to that phone being
  back in the round (welcome again, rivals' ghosts again), `mixed`, the
  dropped phone on a `bad` link. Why: phones lose their connection all the time
  (wifi to mobile handover, a moment out of range, the screen locked), and the
  worst kind is the silent one: the socket still says OPEN and nothing
  arrives. Nothing in the client noticed that, so the phone sat on a frozen
  screen until the browser's TCP gave up, which can take minutes.
- **Baseline**: a socket whose close is seen (`--drop`): back in 1517 ms. A
  socket that dies silently (`--blackhole`, new in the harness): **never**
  within the round.
- **Change** (`src/client/connection.ts`):
  - Every ping expects an answer: if nothing at all arrives within 3 s of a
    ping, the socket is given up and a new one opened. Pings go every 5 s (from
    iteration 3), and at once when the page becomes visible again, so a phone
    taken out of a pocket checks its socket straight away. A socket that has
    not opened within 8 s is given up the same way.
  - The first retry after losing an open socket goes at once; the backoff
    (500 ms doubling to 5 s) starts only if that fails too.
  - Server side (`Director`, `silentPlayerMs`, 45 s in the Worker): a player
    socket that has sent nothing for 45 s is treated as disconnected and
    closed. Before, a phone that vanished without a close kept its seat and,
    if it was the host, kept the Start button from everyone else until the
    platform noticed. Stages are not swept (they only listen; the e2e probe
    never pings). `scripts/bots.mjs` now pings every 5 s like a phone.
- **Result** (2 rounds each): silent death **never -> 5.5 s** (worst of 2;
  up to 5 s to the next ping, 3 s to give up, then the reconnect); seen close
  **1517 -> 921 ms**. Other numbers unchanged (ghost lag 203 ms p50, echo 105
  ms p50).
- **Cost**: nothing on the wire beyond the pings of iteration 3. A link that
  answers nothing for 3 s after a ping is reconnected even if it would have
  recovered; the replay and `GameChannel`'s de-duplication make that harmless
  in a round. A phone whose browser freezes its timers in the background for
  over 45 s is marked away by the server and comes back when it wakes.

### 5. A shorter ghost delay (rejected)

- **KPI**: ghost lag p50 on phones, `mixed`, without frozen frames rising
  above iteration 2's level. Why: with extrapolation catching late samples,
  the fixed 150 ms interpolation delay is now the largest part of how stale a
  rival looks; on `lan` it was all of it.
- **Baseline**: 204 ms p50, 13.0 % frozen (re-measured after the security
  changes, which moved nothing: echo 108 ms p50, 396 server messages/s).
- **Tried** (`GHOST_DELAY_MS`, 2 rounds `mixed`, 1 round `wifi`):

  | delay | mixed lag p50 / p95 | mixed frozen | stage lag p50 | wifi lag p50 | wifi frozen |
  |---|---|---|---|---|---|
  | 150 (kept) | 204 / 361 | 13.0 % | 199 | 181 | 0.1 % |
  | 125 | 183 / 349 | 15.9 % | 171 | | |
  | 100 | 159 / 341 | 23.4 % | 147 | 132 | 2.2 % |

- **Decision: reverted.** 100 ms is 45 ms fresher, and on an all-wifi room it
  costs almost nothing (2.2 % frozen), but on the mixed room it nearly
  doubles the frozen frames, all on the phones with poor links, which is the
  stutter iteration 2 removed. The constant also sets how far back the Last
  Tile stage draws its board, so changing it moves a design decision of the
  game team's.
- **Next step, not taken**: a delay per ghost, between 100 and 150 ms, from
  how late that ghost's samples have been arriving (a bounded jitter buffer).
  It needs the receive time in `GhostBook.push`, and the stage views would
  have to draw each avatar at its own delay against one board time. Worth it
  only if real phones show the 150 ms as a problem.

## Architecture decisions

Taken:

- **Normal messages are sent at once, volatile ones batched** (iteration 1):
  measured against batching everything at 50 ms or 16 ms and against sending
  everything at once.
- **Extrapolate ghosts briefly instead of a longer or adaptive delay**
  (iteration 2): an adaptive jitter buffer fixes freezes only by drawing
  rivals up to 400 ms late; sender timestamps help a good link and hurt a bad
  one.
- **Clock sync keeps a window of samples and pings every 5 s** (iteration 3).
- **Liveness by application ping** on both ends (iteration 4): browsers give
  no access to WebSocket ping frames, and Workers do not expose them either.

Rejected, with the evidence:

- **A compact or binary encoding.** A phone receives about 7 KB/s in a 12
  player arena round (31 messages/s), the stage 7.6 KB/s. JSON items cost
  about 50 bytes each, of which the 13-digit `at` is a quarter; relative times
  and short keys might save 30 to 40 %. That is under 3 KB/s per phone, about
  0.4 MB over a whole party's live time: nothing on wifi or 4G, and a wire
  format change that every consumer (the phone, the stage, the dev relay, the
  bots, the e2e probe) would have to follow while two other teams are
  changing them. Not worth it.
- **Delta or quantised positions.** Positions are already whole arena units
  (3 digits); a delta saves a byte or two in a 50-byte item. No.
- **Sending volatile messages at once.** Measured twice: on its own (iteration
  1: 1408 server messages/s against 400, workerd CPU 102 against 74 ms/s) and
  with extrapolation (iteration 2: a 16 ms batch gave 12.4 % frozen against
  13.5 % with 50 ms, for 60 % more messages). Ghosts are drawn 150 ms late on
  purpose, so 25 ms of batching on average is cheap to hide.
- **WebRTC data channels between phones.** What it could win: the relay leg.
  On the `lan` profile, with no network delay at all, ghost lag is still 150
  ms (the interpolation buffer that hides 8 Hz sampling), and on `wifi` it is
  181 ms; so peer-to-peer could take at most the ~30 ms network share off a
  ghost on good wifi. What it costs: a full mesh is 66 connections for 12
  phones (11 per phone, each with its own DTLS and SCTP); signalling through
  the Durable Object; phones on mobile data are mostly behind carrier-grade
  NAT, where a direct path often fails without a TURN server (paid
  infrastructure, which is ruled out); Chrome hides LAN addresses behind mDNS
  names, which some home routers do not resolve; the stage would still need
  everything from the server; and normal messages must go through the server
  anyway, because the server's order and `at` are what make every phone agree.
  For this audience the gain is a fraction of a frame of animation and the
  risk is a game that works on one family's wifi and not the next. No.
- **Durable Object WebSocket hibernation.** During a party the object is
  never idle (timers, 30+ inbound messages a second in an arena round), so
  hibernation saves nothing there, and it would mean persisting the Director's
  state and moving its timers to alarms. Where it would matter is an idle
  room with sockets open: a non-hibernating object is billed for wall-clock
  time while any socket is open, 128 MB x 3600 s = 450 GB-s an hour against
  the free plan's 13,000 GB-s a day, so a stage left open on the TV overnight
  (12 h) uses about 40 % of a day's free quota. So a room closes itself:
  a lobby or finale that no person has touched for 30 minutes
  (`ROOM_IDLE_CLOSE_MS`; pings and reconnects do not count) sends every
  connection the error `room-closed`, closes it and frees the code. Clients
  stop there: a phone goes back to the join form, the stage to its start
  button. A forgotten stage therefore costs about 225 GB-s, under 2 % of a day.
- **Where the room lives.** Through `npm run party:tunnel` the Worker runs on
  the laptop, so every message crosses the home uplink twice (phone, Cloudflare
  edge, tunnel, laptop, and back). A deploy puts the Durable Object in a
  Cloudflare data centre near whoever created the room (the stage, at home),
  which should be both faster and steadier. This cannot be measured from here;
  see below.
- **Cold load.** The phone's first load is three requests, about 47 KB (18 KB
  gzip: page code 18 KB, Preact 23 KB, CSS 6 KB), and each game is a lazy chunk
  of 3 to 10 KB fetched at the intro beat. On a phone the cold time is round
  trips (DNS, TCP, TLS, then the page and two assets), not bytes. Nothing to
  win in the bundle.

## Security

### Threat model

The game is a family party: the people in the room are trusted to the level
of "might cheat for fun", and the room code is the invitation. The attackers
worth designing for:

- **Someone in the room with a phone**, who can read the page's code, open the
  devtools, or run a modified client: they hold the room code and their own
  token, see everything the server broadcasts, and can send any message.
- **Someone on the internet** who knows the address (a quick tunnel's URL is
  public while it runs; a deploy's is permanent): no code, no token. They can
  guess codes, flood the Worker, and point a browser at the room from another
  site.
- **A hostile web page** that a player visits in the same browser.

What is worth protecting: that a party can be played to the end (availability
of a room), that nobody can take another player's seat or speak as them, that
scores are not trivially forged, the free-tier quota of the deployment, and
that a stranger cannot sit in on a family's party unnoticed.

### Findings and fixes

Severity is for this product (a free party game, no accounts, no personal data
beyond a first name), not for a bank.

| # | severity | finding | status |
|---|---|---|---|
| 1 | high | **No inbound size limit before parsing.** A message was `JSON.parse`d whole (a WebSocket message can be 1 MiB) before any check; the game channel's 200-byte limit applied after. One phone could pin the room's single thread. | Fixed: a message over 2048 characters closes the connection unparsed (`MAX_MESSAGE_CHARS`). |
| 2 | high | **No per-connection rate limit outside the game channel.** `sync`, `progress`, malformed messages (each answered with an `error`) were unlimited: a flood was amplified back and ate the room's CPU. | Fixed: a token bucket per connection, 40 messages/s with a burst of 80 (honest peak is about 25); over the rate a message is dropped with no reply. |
| 3 | medium | **Unbounded connections per room**, and a socket that never said hello stayed forever. Anyone with the code could open thousands of stage sockets, each sent every state broadcast and every game batch. | Fixed: at most 32 sockets per room (12 players, stages, slack); a socket with no hello in 10 s is closed. |
| 4 | medium | **Half-open player sockets** held a seat, and the host's Start button, until the platform noticed (iteration 4). | Fixed: a player socket silent for 45 s is treated as gone (clients ping every 5 s). |
| 5 | medium | **Room codes can be enumerated**: 20^4 = 160,000 codes, and every guess, even malformed, woke a Durable Object (a request and a storage read on the free tier's daily quota). Room creation was unlimited (a DO and a storage write each). | Reduced: malformed codes (wrong length or letters) are answered by the Worker without touching a DO; best-effort per-address limits in the Worker's memory, 120 socket opens and 20 room creations per minute (`src/server/gate.ts`). A whole family behind one home address stays far below them. Accepted: in-memory limits are per isolate, so a distributed attacker gets more. The real wall is Cloudflare's Rate Limiting binding or a WAF rule on a custom domain; neither is on by default here because their availability on the free plan could not be checked from this container. |
| 6 | medium | **Cross-site use**: any web page could open a room socket or create rooms from a visitor's browser (no Origin check). | Fixed: a request with an `Origin` from another site is refused (403). Same host, and `localhost` / `127.0.0.1` for the Vite proxy, are allowed; requests with no `Origin` (scripts, bots) are allowed, because Origin is a browser control, not authentication. |
| 7 | medium | **Weak player tokens**: the phone made its token with `Math.random`, which is not a cryptographic generator. The token is the only proof of a seat. | Fixed: `crypto.getRandomValues` (128 bits). Existing stored tokens are kept. |
| 8 | low | **Look-alike names**: zero-width and bidi-override characters were allowed, so a player could appear as "Ann" twice or reverse the text around their name on the stage. | Fixed: control and format characters are stripped before the uniqueness check. |
| 9 | low | **Forged scores**: a phone can report any score up to ±1e6, fractional, at any time in live. | Reduced: a result that arrives before go (less 250 ms of clock slack) is ignored; scores are rounded to whole numbers; a game may declare `scoreRange: [min, max]` in its meta and the server clamps into it. Accepted: see below. |
| 10 | low | Room codes were drawn with `byte % 20`, so 16 of the 20 letters were slightly more likely. | Fixed: rejection sampling. |

Checked and found sound:

- **Seat takeover**: tokens are never sent to anyone (state carries ids,
  names, colours); a seat is taken only by presenting its token. Player ids
  (`p1`, `p2`) are public and give nothing.
- **Spoofing on the game channel**: `from` and `at` are set by the server from
  the connection, never from the message. A message can still *claim* things
  in its data (a Fuse throw names a target), and each game's `logic.ts` judges
  it by the sender's state at `at` (only the holder can throw, a count above
  20 taps a second does not count), so a forged claim is a rule violation the
  logic already rejects, not an impersonation.
- **A hostile stage**: a stage can only listen. It sees what the stage screen
  shows anyway, plus the raw game stream (positions, throws); no tokens. It is
  now subject to the socket cap and the hello timeout.
- **Resource bounds in the Durable Object**: players are capped at 12, the
  game log at 4000 messages per round, pending relay messages by each player's
  15/s game bucket, timers by players and beats, and now sockets at 32.
- **Message shapes**: every inbound message is validated by `parseMessage`
  (types, finite numbers, known game ids via `Object.hasOwn`); errors carry
  fixed text and never echo input.
- **Rendering**: names reach the DOM as text (Preact, `textContent`), never as
  HTML.

### Accepted risks

- **The room code is the only key.** Anyone who has it (a guest's guest, a
  screenshot of the TV) can join while there are free seats, and nobody can
  kick them. For a living room this is the right trade (scan and play); a host
  "lock room" and "remove player" button would close it and needs the phone
  shell, which another team owns.
- **Scores are self-reported.** The server does not know the games' rules and
  should not have to. What would be proportionate next, per game kind:
  - every game: declare `scoreRange` in its meta (the game team owns the
    metas; the mechanism and its test are in place, no game declares one yet);
  - a race scored by time (lower wins): a finish time cannot be less than the
    time since go at which it arrived, minus clock slack; the server has `at`
    and `goAt` for that check, but only the game knows whether its score is a
    time;
  - games that talk to each other: the outcome is a pure function of the
    relayed stream, so the server *could* replay `logic.ts` over the log and
    compare. It would mean the server importing every game's rules, which the
    design deliberately avoids; the cheaper equivalent is that every phone
    already computes everyone's outcome from the same stream, so a lie is
    visible to the other phones (and could be shown on the reveal).
- **Distributed abuse of the Worker** beyond the per-isolate limits, and
  quota exhaustion on the free plan by someone determined. The mitigations are
  account-level (rate limiting rules) and outside this repository.
- **A stranger watching**: a stage socket with the code sees the party. Same
  remedy as the first point.

## Summary

| # | KPI (`mixed`, simulated) | baseline | result | change |
|---|---|---|---|---|
| 1 | echo to sender p50 | 132 ms | 105 ms | normal game messages sent at once |
| 2 | ghost frozen frames | 44.1 % | 13.5 % (lag p50 233 -> 206 ms) | ghosts extrapolate up to 100 ms |
| 3 | start error p95 after a 45 s lobby | 32 ms | 10 ms (spread 48 -> 20 ms) | clock samples kept, ping every 5 s |
| 4 | back in the round after a silent socket death | never | 5.5 s (seen close 1517 -> 921 ms) | ping watchdog, immediate retry, server sweep |
| 5 | ghost lag p50 | 204 ms | rejected (159 ms at 23 % frozen) | shorter ghost delay, reverted |

## What only a real network can answer, and how to measure it

Everything above is a model. On real devices:

- **Latency and jitter of the real path.** Add a hidden debug overlay (or use
  the `sync` replies already flowing) to log each phone's round trips to the
  room over a party: the min, median and p95 RTT and their spread over time
  are exactly the numbers the profiles above invent. Do it once through the
  tunnel and once on a deploy, on home wifi and on 4G, with 4 to 12 phones.
- **Relay and echo latency.** Send the harness's probe (`['b', seq, sentAt]`)
  from real phones in a test round and log `serverNow() - sentAt` at every
  receiver; clocks are synced to ~10 ms, so one-way figures are meaningful.
- **Clock sync and start spread.** The e2e test's check (each phone's start
  against `goAt`) works on real phones too: log `serverNow()` at the kit's
  start and send it with the result. A slow-uplink phone will be early by
  half its asymmetry; that is the number to look at.
- **Ghost smoothness.** Screen-record two phones side by side with a third
  moving; count frames where a ghost stops while its owner moves. Or log, on
  each phone, how often `GhostBook.pose` extrapolates and for how long.
- **Dead sockets.** Lock a phone for 30 s, 2 min and 10 min in the lobby and
  mid-round; walk out of wifi range and back; switch wifi off so it goes to
  4G. Time until it is back on the room screen. Check that a phone frozen in
  the background for over 45 s comes back cleanly.
- **Cost.** On a deploy, the Cloudflare dashboard shows Durable Object
  requests and GB-s per day: play one party and leave a stage open for an
  hour, and read both.
- **Abuse limits.** From one home address, have 12 phones reconnect at once
  (toggle the router) and check none is turned away by the per-address limit.
