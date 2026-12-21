# The drawing pack

Pack `drawing`. One game so far.

## Foldover (`doodle`)

The folded-paper drawing game: each player draws one section of a picture without seeing the rest, the
stage unfolds them, and everyone votes on which came closest to its prompt. It takes 3 to 12 players.

### Who draws what

Everyone draws at the same time, on every turn. A picture has three sections (head, body, legs) or four
(and the floor). Small rooms take more turns, so there are always 3 or 4 pictures to compare:

| Players | Turns each | Pictures | Vote |
|---|---|---|---|
| 3 | 3 | 3 | the best single section, not your own |
| 4 | 3 | 4 | pictures in order |
| 5 | 2 | 3 | pictures in order |
| 6, 7, 8 | 2 | 4 | pictures in order |
| 9, 10, 11 | 1 | 3 | pictures in order, without your own |
| 12 | 1 | 4 | pictures in order, without your own |

`makePlan` deals it from the seed. Nobody works on a picture twice or draws the same kind of section
twice. In a room of three everyone works on every picture, so ranking pictures would always tie: that is
why the vote is for a section. An explicit playlist can start the game with one or two players; it runs,
but it is only good for trying the pen.

### The round

1. Draw: 25 s a turn (1.5 s more when a new sheet slides in). A turn ends early when everyone has
   tapped Done; drawing again takes your Done back.
2. Reveal, on the stage: 1.2 s a section, then 3.2 s with the prompt and the artists' names.
3. Vote: up to 25 s, or 1.5 s after the last vote. A ballot can be changed until then.
4. Results: 7 s. Then each phone hands in its score.

Scores run from 0 to 1000. A picture's share is how near the top its voters put it (1 = everyone's first
choice), and a player scores the average of the pictures they worked on, so artists of one picture share
its points. In a room of three it is the votes your sections got out of the most they could get.

### Writing a prompt

The picture is one figure standing up, cut into head, body and legs. The owner's note on the first set was
that "a monkey flying a plane" makes no sense in a vertical drawing, so:

- No vehicles, riding, sitting, lying down or swimming. A scene does not cut into those sections, and the
  people drawing cannot agree on it unseen.
- The twist shows in what the figure wears or holds, or what has happened to it, in the head, the body and
  the legs alike. Most pictures have no floor, so the joke may not depend on that section.

### How it is built

- `logic.ts`: the rules with no DOM. Every phone and the stage run `Show` over the game channel's ordered
  stream, and the phases follow from the messages' server times, so all agree. The Director knows nothing
  about phases: the round is one `live` beat of at most 140 s that ends when every phone has handed in.
- Ink is a string of 3-character tokens per player and turn, sent in chunks with their offset about six
  times a second. A chunk lost to a dropped socket is sent again.
- The ink of other players does reach every phone during the round (the channel relays everything); the
  game just does not show it.
- `prompts.ts`: 40 prompts, each with a hint per section. The limits on their length are in
  `test/minigames/doodle.test.ts`. Rounds are dealt from one deck (`dealt` in the meta), so a room sees no
  prompt twice in eight rounds.
- `ownClock` in the meta hides the shell's and the stage's round timer: the game shows its own.
