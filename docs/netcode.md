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
