# The quiz pack

A quiz where the way of answering changes from round to round. **A game is a way of answering; a theme is a
deck of questions** that feeds all the games. Questions show on the phone and on the TV, everyone answers at
once, and a question ends as soon as everyone is in.

Play it: tick Quiz on the host's menu. Naming the pack starts it ticked:

```
npm run party:tunnel -- --pack quiz
```

## The games

| Game | A round | You | Score |
|---|---|---|---|
| Quick Fire (`quickfire`) | 10 questions, 12 s each | tap one of four | 1000 for right, up to 100 for speed: quickness never makes up for a wrong one |
| Bagsy (`bagsy`) | 3 lists, 15 s each | take one item; each can be had by one player only | 100 for the top of the list down to 10 for the bottom |
| Pin Drop (`pindrop`) | 4 places, 20 s each | touch the map, slide, lock | 1000 on the spot, about a third left for every 30 map px off |

- **The rules are read out** as each game starts (`rules` in the meta), and the intro waits for them.
- **Bagsy**: every item is right. The server's order of taps decides who was first, and whoever was beaten goes
  again at once. The room size sets how many items show (players + 3, from 6 to 14).
- **Bagsy's reveal** (the owner: "a little more time showing the result"): the board holds still for 1.2 s, then
  the ranking turns over from the bottom, 0.65 s an item and 1.1 s before each of the top three, and the finished
  list stays for 5.5 s (16.5 s at most; `turnAt` in `logic.ts` is the one clock). On the TV the taken items then
  change from their figure to who took each and for how many points.
- **Losing an item** (the owner: "make it more obvious"): the phone's cell flashes red with the taker's face and
  name, a red band says `SAM GOT IT! PICK AGAIN!` for 1.2 s over the question (the list stays clear and a tap
  counts at once), and the phone buzzes. An item someone else has stays pressed in and dark. On the TV an item
  jumps out with its taker's name as it is bagsied.
- **Pin Drop**: the pin counts where it stands when time is up, locked or not. A big place (`within`, km) is a
  full score anywhere inside it.

## Themes

Geography, History, Film and TV, Animals: 90 or more questions, 20 ranked lists and 38 places each. A hand takes the
themes in turn, so every round is mixed. The Director deals rounds from one deck (`dealt`), so nothing is
asked twice in eight rounds of a game.

Every round mixes the themes, by the owner's choice (2026-12-23), so the host cannot pick them. If that is wanted
later: `dealHand` already takes a list of themes, and `PartySetup` (`docs/flow.md`) would need to carry it to
the phones and the stage.

## Writing questions

- It is a party game: nothing grim. No bombs, wars or battles, killing, death, disasters, executions or
  illness, in a question, a right answer or a wrong one. `test/minigames/quiz-tone.test.ts` catches the
  obvious words in Quick Fire and Pin Drop; the rest is for whoever writes them.

- One right answer that nobody at the table can argue with. Nothing that changes from month to month; a figure
  with a date carries `asOf`.
- A ranked list has 14 items with clear gaps. Leave out what is disputed (the USA's area, the longest river's
  rivals).
- Check each fact, and each wrong answer, against a source. What went wrong the first time: a wrong option that is
  also right (a Komodo dragon is a monitor), neighbours in a list that swap with how they are measured (land or total
  area, longest cut of a film, UK or US launch), and animals whose usual ranges overlap.
- Lists are cheerful: no wars, disasters, deaths or weapons (the owner, after the atomic bomb question).
- Mixed ages, leaning to the UK. Level 1 is for anyone, 3 is hard; a round runs from easy to hard.
- Only characters the pixel font has: no accents, `&` or currency signs.
- `test/minigames/quiz-bank.test.ts` checks length, glyphs, order, ties, and that a place is on its map.

## The files

`src/minigames/quiz/`: `show.ts` (the rules they share), `themes.ts`, `bank-quick.ts`, `bank-lists.ts`,
`bank-pins.ts`, `maps.ts` with `map-data.ts` (made by `scripts/make-maps.mjs` from Natural Earth, public domain),
`phone.ts`, `stage-kit.ts`, `draw.ts`. Each game has `logic.ts`, `index.ts` and `stage.ts` in its own folder.

## Next, once these have been played

Ballpark (slide to a number), In Order (drag four into order), Sharpen (a blocky picture clears), then Spot On (tap
a picture), Minefield (tap all the right ones, one wrong ends it) and Read the Room (match the majority).
