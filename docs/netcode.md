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
