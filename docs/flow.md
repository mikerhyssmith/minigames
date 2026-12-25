# Game flow: from the TV's title screen to the next party

How a party is set up, started, played and played again, and what is built.
The show inside a party (intro, countdown, live, reveal, standings) is in
`design.md`; this file covers what surrounds it.

## The rules

1. **The host chooses, then plays.** Nothing is picked for them (the owner's
   call, 2026-12-23): a party cannot start until the host has chosen the games.
   It is the host's first screen, before they pick a character. After that,
   another party is one tap.
2. **The phone is the remote.** Nobody types or points at anything on the TV
   after the start button. The host chooses on their phone; the TV shows the choice.
3. **The server owns the choice.** The setup is part of the room's state, so it
   survives a reload, passes to the next host and is still there for the next party.
4. **Almost no text**, as in the games (`making-games.md`).

## The flow

```mermaid
flowchart TD
    T[TV: title screen] -->|Start a party| L[Lobby: QR code, players, who is choosing or what was chosen]
    J[Phone: name] -->|first in: the host| S
    J -->|everyone else| C[Phone: character] --> L
    L -->|host: change the games| S[Host's phone: Choose games<br/>rounds, packs, games]
    S -->|Next| C
    S -->|Done, when changing later| L
    L -->|Start the game, once chosen| P[Party]
    S -->|Start the game| P
    P --> F[Finale]
    F -->|Play again: same setup, new draw| P
    F -->|Lobby: change games or characters| L
```

## Phase 1: choosing the party (built)

| Screen | What it does |
|---|---|
| TV title | Twelve characters in a line (the athletes, the animals, then the kitchen), waving in turn; one button. Enter or Space presses it. |
| Phone front door | On a screen at least 700 px wide with no room in the address, a button opens the big screen instead. |
| Phone lobby (host) | Only after Choose games. Characters (tabs: Athletes, Animals, Kitchen), Start the game, and a button that says what was chosen ("5 rounds of Sports") and reopens the menu. |
| Phone lobby (others) | "Mum is choosing the games", then what was chosen. |
| Choose games (host) | 3, 5, 8 or 12 rounds and the longest that can take; each pack on or off; each game on or off. |
| TV lobby | "Mum is choosing the games", then what was chosen, updated as the host changes it. |
| Finale (host) | Play again (same setup, starts at once) or Lobby. |

How it works:

- `RoomState.setup` is `{ games, rounds }`: the games a party is drawn from and
  how many it plays. A pack is only a way of grouping games on the menu, so a
  new pack needs no server change. The host's phone sends
  `{ type: 'setup', setup }`; the server accepts it from the host, in the lobby.
- Every pack that is switched on gets at least one round (if there are rounds and
  players enough), so a pack of one game is not lost beside a pack of eight.
- The draw prefers games the last party did not play. When there are more
  rounds than games, games come round again as evenly as possible and never
  twice in a row (unless there is only one).
- The menu lists packs with at least one unparked game, and only their unparked
  games. A pack that is wholly parked appears
  only when the address names it: `?pack=sports,classic`, or
  `npm run party:tunnel -- --pack sports,classic`. The named packs start switched on.
- Start is replaced by the reason when the chosen games cannot be played
  ("Pick a game", "Needs 3 players"). A pack or game too big for the room says
  "3+ players" on the menu, and is left out of the draw until enough have joined.
- `?playlist=` still overrides everything, for testing.

## Phase 2: running the party

Built: the host's controls. During a party the host's phone has a small "..." tab
in the top left corner, just under the time bar, where no game draws. It opens a
sheet:

- **Skip this game**, from the intro until the results: the round counts for
  nothing and the next one starts. It is not replaced.
- **End the party** (a second tap confirms): straight to the finale with the
  scores so far. Results already on show count; a game still in play does not.
  With nothing scored there is no winner, so it goes back to the lobby.

The game keeps running under the open sheet, for everyone.

Still to build:

- Pause between rounds when someone drops out or the food arrives.
- Remove a player from the lobby (a phone left on the sofa holds a seat).
- Hand the host's role to someone else.

## Phase 3: between the rounds

- The vote from `design.md`: three cards on the TV, phones choose the next game.
- The last round worth double, announced as such.
- A line-up card at the start of the party showing the rounds to come.

## Phase 4: evenings, not parties

- Remember the host's last setup on their phone.
- A running tally of parties won in the room tonight.

## Trying games out: `/practice`

For one person who wants to play a game and say what is wrong with it (the owner's ask, 2026-12-25). `src/practice`:

- The page runs a whole room itself (`room.ts`): the server's own `Director`, with bots as the other players. Nothing
  goes to the server, so there is no room code, and no limit on how often a game is started.
- The phone and the TV are the real pages, in frames. `src/client/practice.ts` is how they find the page around them:
  `connection.ts` then takes its socket from there, the phone's name comes from there, and the stage starts itself.
  That is why `public/_headers` lets this site (and no other) frame its own pages.
- The bots are those of `scripts/bots.mjs`: both use `scripts/bot-brain.mjs` and `scripts/bot-players/<id>.mjs`. A bot
  file may use nothing from Node but `game-logic.mjs`, which `vite.config.ts` swaps for `src/practice/game-logic.ts`.
- The first bot is the host, so the person sees what a guest sees. A game's intro plays in full the first time and is
  left out after that. The room is kept from one game to the next, so questions and prompts do not repeat.
- `test/practice` plays every game through with bots, so a new game whose bots do not score fails there.
- The bots are for company, not a measure of difficulty: most follow a plan drawn at random and do not react to you.
