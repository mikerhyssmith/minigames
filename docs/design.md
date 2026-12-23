# Pixel Party: the original design

The concept as first written, kept for its reasoning. The game that was built differs in places: no Phaser,
one package instead of a monorepo, a web page instead of a TV app. The README and the other documents
describe what exists.

## Summary

A party game for families and friends. Everyone plays short skill minigames
on their own phone at the same time, and a big screen runs the show around
them: introductions, countdowns, commentary, results and awards.

It borrows its way of joining from Jackbox (a shared screen, phones join with
a code, nothing to install) and its style of play from arcade minigame
collections such as Konami's Bishi Bashi: games that last a few seconds, are
explained in one line and are won by speed, timing or memory.

Three decisions shape everything else:

1. **Games run on the phones.** Input is local, so network delay never affects
   how a game feels.
2. **The big screen is the show, not a scoreboard.** It keeps the moments
   between games entertaining, and it never runs a minigame itself.
3. **Getting started must be trivial.** The big screen is an app from the TV's
   own app store. Phones join by scanning a QR code.

## Goals and non-goals

Goals:

- A family can go from "let's play" to the first game in under a minute, on
  Christmas day, with relatives of any age and any phone.
- No accounts and no personal data. A player is a nickname in a room that
  expires.
- A new minigame is a self-contained module that plugs into an existing loop.
- One codebase covers most TV platforms and the phones.

Non-goals:

- A board game or other long meta-game. The session is a playlist of
  minigames with a winner at the end.
- Shared-arena games where players directly collide with each other. These
  would need real-time netcode between phones.
- Recreating any existing game. All minigames, characters, art and audio are
  original.
- Public leaderboards or ranked play. Scores are reported by each phone and
  are only trusted within a room of friends.

## Terms

| Term | Meaning |
|---|---|
| Player | A phone that has joined a room. |
| Stage | The big screen that runs the show. Usually a TV, but any screen works. |
| Room | One party's session, identified by a four-letter code. |
| Director | The server-side logic that runs a room's show. |
| Beat | One timed step of the show, such as an intro or a results reveal. |

## The experience

### Starting a game

1. Someone opens the game's app on the TV.
2. The stage shows a large QR code and a four-letter room code. Nobody types
   anything on the TV.
3. Everyone points their phone camera at the TV and taps the banner. They
   enter a nickname and appear in the lobby.
4. The first player to join is the host and starts the game from their phone.
   Latecomers scan the same code at any time.

### A session

A session is a playlist of minigames. Each round follows the same loop, and
the stage has a job at every step.

```mermaid
stateDiagram-v2
    [*] --> Lobby
    Lobby --> Intro: host starts
    Intro --> Countdown
    Countdown --> Live
    Live --> Reveal: all results in, or time up
    Reveal --> Standings
    Standings --> Interlude: more games to play
    Interlude --> Intro
    Standings --> Finale: playlist finished
    Finale --> Lobby: play again
```

| Beat | On the stage | On the phones |
|---|---|---|
| Lobby | Names and avatars pop in as people join. Characters react when their player taps. | Nickname entry, then a "tap to wave" toy while waiting. |
| Intro | Title card and a five-second "how to play" demo. | The same one-line instruction and the controls. |
| Countdown | A countdown synced with every phone. | The same countdown. |
| Live | Music, an announcer and a glanceable live race view for spectators. | The minigame. |
| Reveal | A staged results reveal with photo finishes and highlights. | The player's own result, then "look at the TV". |
| Standings | The leaderboard reshuffles and awards are handed out. | The player's rank and points. |
| Interlude | Rivalries called out, a vote on the next game. | The vote. |
| Finale | Podium and awards ceremony. | A result card to keep or share. |

During the Live beat everyone is looking at their phone, so the stage leans
on audio and on visuals that can be read at a glance.

## Minigames

### Format

- 10 to 30 seconds each, explained in one line.
- Every player gets the same challenge at the same moment.
- Each game produces one score per player. The director converts scores to
  placement points.

### Styles that fit

Each player works in their own lane, and results are compared:

- Mashing and alternating taps.
- Timing: stop the meter, release at the right moment.
- Reaction: first to tap when the signal appears.
- Colour and shape matching.
- Memory and sequence repetition.
- Sorting, counting and quick arithmetic.
- Tracing and drawing.
- Tilt and shake, using the phone's motion sensors.
- Survival: last as long as possible against a seeded obstacle pattern.

Because players look at their phones, games can use the whole touch screen.
They are not limited to a few large buttons.

### Styles that do not fit

- Shared-arena games where players push or block each other in real time.
- Anything that needs beat-accurate sync with the stage's audio, because TVs
  and soundbars add an unpredictable delay.

Interaction between players is still possible indirectly, for example by
sending an obstacle to a rival's screen when you do well.

### Fairness

| Requirement | Mechanism |
|---|---|
| Same challenge for everyone | The director sends one random seed per round. Games use a seeded random number generator. |
| Same start time | Phones sync their clock with the server. The round starts at a server timestamp, not on message arrival. |
| Same difficulty across devices | Games run on a fixed timestep in a normalised play area, so refresh rate and screen size do not change the outcome. |

Scores are reported by each phone and can be faked by a determined player.
That is acceptable among friends. The server applies simple range checks and
nothing more.

### The minigame contract

A minigame does two things: it runs on the phone, and it feeds the show. This
sketch shows the intended shape and is not final.

```ts
interface MinigameDefinition {
  id: string;
  title: string;
  instruction: string;            // one line, shown on the intro card
  durationMs: number;
  scoring: 'higher-wins' | 'lower-wins';
  demo: DemoAsset;                // looping "how to play" clip for the stage
  awards?: AwardRule[];           // e.g. "fastest thumbs", "closest call"
  create(ctx: MinigameContext): MinigameInstance;   // runs on the phone
}

interface MinigameContext {
  seed: number;
  startAt: number;                          // server time
  reportProgress(fraction: number): void;   // 0..1, throttled, drives the live view
  reportHighlight(event: Highlight): void;  // e.g. near miss, streak, overtake
  finish(score: number): void;
}
```

Highlights are shown on the stage as stylised recaps. A true replay would
mean running the minigame on the stage, which this design avoids.

### Reference

The closest existing reference for the style of play is Konami's Bishi Bashi
arcade series: three coloured buttons plus a finish button per player, and
dozens of games built on mashing, colour matching and timing. It was
distributed in Korean arcades by Uniana. It is a reference for pacing and
mechanics only.

## Architecture

```mermaid
flowchart LR
    P1[Phone: player] <-->|WebSocket| R[Room server<br/>one instance per room]
    P2[Phone: player] <-->|WebSocket| R
    P3[Phone: player] <-->|WebSocket| R
    S[Stage: TV or any big screen] <-->|WebSocket| R
```

### Who owns what

| Component | Owns | Does not own |
|---|---|---|
| Phone | The minigame simulation and the player's own score. | Room state. |
| Room server | The player list, the playlist, the current beat, scores and standings. | Any game simulation. |
| Stage | Presentation only. It renders the beats it is sent. | Any state. It can be refreshed or replaced at any time. |

### The director

Each room is one server instance running a small state machine, the director.
It moves the room through the beats shown above. Every beat is broadcast with
a server timestamp for when it starts, so the stage and all phones stay in
step.

The director also turns results into the content of the show: placement
points, standings, awards and the highlights worth calling out.

### Messages

Plain WebSockets carrying JSON. Volume is low: a few progress updates per
player per second during a round, and almost nothing otherwise.

| Direction | Message | Purpose |
|---|---|---|
| Phone to server | `join` | Nickname and a rejoin token. |
| Phone to server | `progress` | Live progress during a round, 0 to 1. |
| Phone to server | `highlight` | A notable moment for the stage to call out. |
| Phone to server | `result` | Final score for the round. |
| Phone to server | `vote`, `emote` | Between-round interaction. |
| Server to all | `beat` | The next beat, its start time and its data. |
| Server to all | `roster` | Who is in the room. |
| Server to stage | `telemetry` | Batched progress and highlights for the live view. |
| Both ways | `sync` | Clock offset measurement. |

### Clock sync

Each client exchanges a few timestamped pings with the server when it
connects and estimates its clock offset from the round trips. Countdowns and
round starts are then scheduled against server time.

### Reconnecting

- Phones sleep, switch apps and lose signal. Each phone keeps a rejoin token
  and reconnects to the same player slot.
- A phone that drops during a round keeps playing locally and submits its
  result when it reconnects, within a grace period.
- The room persists its state, so a server restart or a stage refresh does
  not lose the session.
- The phone client requests a screen wake lock during a session.

### Playing without a TV

Any screen can be the stage: a tablet propped on a table or a laptop running
the stage in a browser gets the full show. With no spare screen at all, the
host starts a room from their phone and each phone shows a cut-down version
of the reveals and standings.

## Tech stack

| Layer | Choice | Notes |
|---|---|---|
| Language and tooling | TypeScript, pnpm workspaces, Vite | One language across phone, stage and server. |
| Phone client | Preact shell, Phaser for minigames | Each minigame is loaded on demand to keep the first load small. |
| Stage | Preact, authored animation and Web Audio | Presentation-led. No game engine on the stage. |
| Protocol | Shared package of message types, validated with Zod | Used by all three parts. |
| Room server | Cloudflare Workers with Durable Objects, via PartyServer | One Durable Object per room. Scales to zero. |
| Static hosting | Cloudflare | Serves the phone and stage clients. |
| CI and deploy | GitHub Actions running `wrangler deploy` | Preview deployments per branch. |
| Store packaging | Capacitor for phones, WebView wrapper for Android-based TVs, native packaging for Samsung and LG | See Distribution. |

A conventional alternative for the server is a single Node process running
Colyseus on Fly.io. It is simpler to reason about, but tied to one region.

### Repository layout

```
apps/
  play/        phone client
  stage/       big-screen show
  server/      Worker and the room Durable Object (the director)
packages/
  protocol/    message types and schemas
  kit/         fixed-timestep loop, seeded RNG, input helpers, minigame contract
  minigames/   one folder per minigame
docs/
  design.md    this document
```

## Distribution

### Phones

Phones join through the browser by scanning the QR code. There is nothing to
install.

Requiring an app on every phone was considered and rejected. Each guest would
need a store password, free storage and a download before play could start,
and children's phones often need a parent's approval. A QR join works on any
phone in seconds.

The same phone code is also published as a store app using Capacitor. It is
optional: it gives keen players haptics and more reliable audio, and it lets
people find the game by searching the store.

Instant, install-free native apps are not a general alternative. Google shut
down Android Instant Apps in December 2025. Apple's App Clips remain, but are
limited to 15 MB when opened from a QR code and only cover iPhones.

### The stage

The stage ships as an app in each TV platform's store, in this order:

| Order | Platform | How it ships | Notes |
|---|---|---|---|
| 1 | Fire TV, Google TV and Android TV | One Android app wrapping the stage | Cheap sticks are weak. Test on one early. |
| 2 | Samsung (Tizen) and LG (webOS) | Packaged HTML and JavaScript | Set a minimum model year. Older sets have old browser engines. Certification is slow. |
| 3 | Apple TV | Native build of the show | tvOS has no web view. Deferred; AirPlay covers it meanwhile. |
| 4 | Roku | Separate build in Roku's own language | Last. |
| Later | Consoles and Steam | Native or wrapped builds | Only if the game takes off. |

Fallbacks for a TV with no app: open the stage in a browser on a laptop or
tablet, then use HDMI, casting or AirPlay.

Each store needs a developer account and a review. TV certification can take
weeks, so submissions for a seasonal launch need to go in well ahead.

## Risks

| Risk | Mitigation |
|---|---|
| Content is most of the work. The fun depends on the number and polish of minigames and on the show's writing, audio and pacing. | Build the loop once, keep the minigame contract small, and start with five games. |
| The stage is a second product, and weak TV hardware limits it. | Presentation-led stage with no simulation. Test on a cheap stick and an older smart TV from the first milestone. |
| Mobile browser quirks: sleep, dropped sockets, audio that needs a tap to start, no vibration on iPhone, a permission prompt for motion sensors. | Rejoin tokens and wake lock from day one. Put music and the announcer on the stage. Ask for motion permission in the lobby. |
| Apple may reject a store app that is only a wrapped website. | The store app adds haptics and offline handling. The QR join does not depend on it. |
| Children will play. | No accounts, no personal data, nicknames only, rooms that expire. |
| First load on mobile data is slow. | Small shell, minigames loaded on demand, assets cached after the first round. |

## Open questions

1. **Name.** The game has no name yet. Store listings and the join address
   need one.
2. **Player count.** The working assumption is 2 to 12 players per room.
   Nothing technical caps it, but the stage layout needs a target.
3. **Phaser or PixiJS on the phone.** Phaser is the default. Measure bundle
   size and load time on a mid-range phone in milestone 1 and switch if it is
   too heavy.
4. **Stage animation tooling.** Hand-written CSS animation, or an authored
   animation format with its own runtime. Decide when the first show loop is
   built.
5. **Avatars.** Preset characters, drawn on the phone, or selfies. Selfies
   are popular but raise privacy questions when children play.
6. **Business model.** Free, paid stage app, or paid game packs. This affects
   which store features are needed.
7. **To verify.** That tvOS still offers no web view, and the current
   submission rules for wrapped web apps on Fire TV and Google TV. Both are
   from memory and were not checked against current documentation.

## Milestones

1. **Scaffold.** Monorepo, shared protocol package, room server deployed, and
   a deploy pipeline.
2. **The loop.** QR join and lobby, clock sync, one seeded minigame, and the
   full show around it in a browser: intro, countdown, live view, reveal and
   standings. Every later minigame plugs into this.
3. **A party.** Five minigames, a playlist, awards, a finale, and reconnect
   handling tested on real phones and a Fire TV stick.
4. **Getting it onto TVs.** Fire TV and Google TV app, the no-TV mode, and
   the optional phone store app.
5. **Reach.** Samsung and LG apps, more minigames, and a decision on Apple TV.

## Prior art

- **Jackbox Games:** the model for joining and for a show-led big screen. Its
  games are turn-based and played through text and drawing.
- **AirConsole:** phones as gamepads for games running on the big screen.
- **Kahoot:** everyone answers on their own phone with a shared results
  screen.
- **Bishi Bashi (Konami):** the reference for minigame style and pacing.
- **[derrick-flo/workshop-bishibashi](https://github.com/derrick-flo/workshop-bishibashi):**
  described as a phone-based minigame party game for company workshops, built
  on Cloudflare Workers. Not yet reviewed.

## Sources

- [Bishi Bashi (Wikipedia)](https://en.wikipedia.org/wiki/Bishi_Bashi)
- [Uniana's page for The★BishiBashi](https://www.uniana.com/games/?mode=detail&prd=22)
- [The★BishiBashi game list (NamuWiki, Korean)](https://namu.wiki/w/%EB%8D%94%E2%98%85%EB%B9%84%EC%8B%9C%EB%B0%94%EC%8B%9C/%EA%B2%8C%EC%9E%84%20%EB%AA%A9%EB%A1%9D)
- [Hyper Bishi Bashi Champ game list (NamuWiki, Korean)](https://namu.wiki/w/%ED%95%98%EC%9D%B4%ED%8D%BC%20%EB%B9%84%EC%8B%9C%EB%B0%94%EC%8B%9C%20%EC%B1%94%ED%94%84/%EA%B2%8C%EC%9E%84%20%EB%AA%A9%EB%A1%9D)
- [Android Instant Apps deprecation (Android Developers)](https://developer.android.com/topic/instant-apps)
- [App Clip size limits (Apple, WWDC22)](https://developer.apple.com/wwdc22/10097/)
- [Tizen web applications overview](https://docs.tizen.org/application/web/guides/applications/overview)
