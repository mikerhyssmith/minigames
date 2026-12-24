# The drawing pack

Pack `drawing`: Foldover (`doodle`) and Sneak Peek (`sneak`). They share the paper, the ink and each player's own
clock (`doodle/drawing.ts`), the marker and fill (`doodle/raster.ts`) and the phone's drawing screen
(`doodle/pad.ts`): a change to any of those changes both.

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

1. Draw: 25 s each, on your own clock. It starts with your first line, or 7 s after the sheet is ready
   if you have not drawn one. The turn ends when the last player is out of time or has tapped Done;
   drawing again takes your Done back. A new sheet takes 1.5 s to slide in.
2. Reveal, on the stage: close up on each section for 1.4 s, then 3.2 s of the whole picture with its
   prompt and the artists' names.
3. Vote: up to 25 s, or 1.5 s after the last vote. A ballot can be changed until then.
4. Results: 7 s. Then each phone hands in its score.

Scores run from 0 to 1000. A picture's share is how near the top its voters put it (1 = everyone's first
choice), and a player scores the average of the pictures they worked on, so artists of one picture share
its points. In a room of three it is the votes your sections got out of the most they could get.

### The drawing screen

The owner found the first version fiddly (a strip a quarter of the screen high, a thin pen, and a prompt,
a section and a hint to read against the clock). So:

- The paper takes half the screen (176 x 160 art px), under one phrase: THE HEAD OF / a pirate in a tutu.
  The hint waits behind the ? button.
- A faint body (`guideOf` in `raster.ts`) lies under the ink: a head, a torso with arms, legs, a horizon. Its
  neck and waist meet at the folds, so the pieces do too. Only the phone that is drawing shows it, never
  the stage or the vote.
- The marker is 8 px wide. White is the paper's colour, so it rubs out.
- FILL: a tap colours in a shape closed by ink. If the shape is open, the faint body holds the colour in,
  so a tap on a bare torso gives a whole torso and a tap beside it the background. A finger that draws
  while FILL is on draws a line and puts the pen back.

### Writing a prompt

People draw with a fingertip, in 25 seconds. Two rounds of the owner's notes ("a monkey
flying a plane" makes no sense in a vertical drawing; hints were "too nuanced for a human finger") set these:

- A character you would know from its outline, plus one big silly thing: a pirate in a tutu.
- One figure standing up. No vehicles, riding, sitting, lying down or swimming.
- A hint names one or two things a child could draw as simple shapes: a hat, a hook, a heart. No moods,
  actions, materials or small detail ("burnt coat, green potion" was one of the bad ones).
- The joke is in the head, body or legs: most pictures have no floor.

### How it is built

- `logic.ts`: the rules with no DOM. Every phone and the stage run `Show` over the game channel's ordered
  stream, and the phases follow from the messages' server times, so all agree. The Director knows nothing
  about phases: the round is one `live` beat of at most 163 s that ends when every phone has handed in.
- Ink is a string of 3-character tokens per player and turn, sent in chunks with their offset about six
  times a second. A chunk lost to a dropped socket is sent again.
- The ink of other players does reach every phone during the round (the channel relays everything); the
  game just does not show it.
- `raster.ts`: the marker, the fill and the faint body as whole pixels in an array, with no canvas, so every
  phone and the stage get the same picture from the same ink. `ink.ts` puts it on a canvas.
- `prompts.ts`: 138 prompts (the owner: "just need more different examples"), each with a hint per section.
  Animals and people in odd clothes, and also food and things come to life, plants, monsters, storybook and
  history characters, sport, household people, festive ones and body swaps. No two share a main character, and
  no one silly thing comes up more than three times. The limits on their length are in
  `test/minigames/doodle.test.ts`. Rounds are dealt from one deck (`dealt` in the meta), so a room sees no
  prompt twice in eight rounds.
- `ownClock` in the meta hides the shell's and the stage's round timer: the game shows its own.

## Sneak Peek (`sneak`)

Everyone draws a different secret word at once. The stage then uncovers the drawings one at a time while
the phones race to name each from four. The owner picked it (as "Replay") and asked for something better
than drawing it again line by line, "like peel or something". It takes 3 to 12 players.

1. Draw: Foldover's screen with no faint body, one word in big letters. Two drawings each up to four
   players, one from five up. White is put back to black on a new sheet.
2. Each drawing, up to 9 s (7 s from nine players up): the stage uncovers it and everyone but its artist
   taps one of four words, once. It ends 0.6 s after the last guess. Then the answer, 2.8 s. Blank paper is
   skipped.
3. The gallery, 6 s: every drawing with its word and artist.

A right guess is worth 100 at the start, down to 50 at the end. The artist gets the average of what the
others got, so it pays to be recognised quickly.

The reveals (`reveals.ts`) are drawn from scratch for a moment 0 to 1, so a reloaded stage shows the same:
`peel` (a sticker lifted from the corner, always first), `spot` (a wandering torch), `pixels` (blocks that get
smaller), `rub` (a scratch card), `tiles` (turning over one by one) and `zoom` (far too close, then back). All
six are used before one comes back. The drawing's own part of the paper fills the frame, so a small drawing
in a corner reveals as well as a big one.

Words are in `words.ts`: 78 rows of four things that look alike half drawn (312 words; the owner: "many more
examples"). No two words anywhere in the bank may be the same drawing (cup and mug), or a wrong answer would be
right. The number of rows is even, as a round's answers come from one half and its red herrings from the other. The four answers are the word, one
from its row, and two from another row, so a glimpse of ears is not enough and no answer stands out. A
round never shows a word twice, and no answer comes back in eight rounds (`dealt`).
