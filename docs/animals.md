# The animals pack

Pack `animals`: Sunday Roast (`roast`), Good Boy (`goodboy`), Poodle Parlour (`poodle`), Feeding Time
(`bowls`) and Head Count (`headcount`). Unparked at the owner's request (2026-12-23), so on the host's menu. The numbers below are starting points, checked by
simulation and scripted players only.

```
npm run party:tunnel -- --pack animals
```

One phone is enough for all but Feeding Time, which needs three players (bots can fill the room).
What the announcer reads out is each game's `rules` in `meta.ts`. Each game is `logic.ts` (rules, no DOM, also run by the bots), `index.ts` (phone), `stage.ts` (TV) and `draw.ts` (what both
draw; Head Count's is the TV's scenes). `src/minigames/animals/show.ts` is what the five TV views share.

## Sunday Roast (hold)

A race to the roast: hold to creep up the kitchen, let go to freeze, first one there wins. The cook whistles while he
works (notes in the air); they stop, a `?` appears, and then he looks round. Move while he looks and you run
back a quarter of the way.

- It was as many bites as you could take in 40 s; the owner asked for one trip, fastest wins (2026-12-23).
- 30 s at most, over as soon as everyone is there. In simulation care takes 14 to 17 s, never stopping 20 to 30 s. Being
  seen has to cost about that much: with 400 units instead of 500, never letting go sometimes won.
- The cook's schedule comes from the seed: a first tell of 0.9 s, later 0.38 to 0.7 s, plus 0.22 s of grace once he has
  turned (for a slow finger, or a TV that lags). About a third of the later tells are false.
- Holding speeds up over 1.3 s, so long holds pay and tempt.
- The score is the time in ms; whoever never gets there comes after, nearest first. The cook is on the phone and the TV.

## Good Boy (swipe)

Catch what's thrown. Your animal sits in the middle; a bone flies in from the left, the right or above. Swipe towards
it and your animal leaps and catches it. A cucumber is let past.

The owner said twice that it was not clear what to do (2026-12-23, then after the first family play-through: "the idea
is good but the execution isn't ... rethink what's on the screen"). Offered three pictures, they chose this one: no
hand, no tricks to decode. The old game (a hand moving a treat; lie down, beg, roll over) is gone.

- 40 s. Left, right, above, then the first cucumber; never two cucumbers running, and one has the air to itself. From
  the eleventh throw some bones come in pairs, half a second apart from different sides, and the beat varies.
- A bone takes 1.1 s to reach the animal at the start, 0.75 s at the end, then 0.35 s more to the floor. It is in reach
  from 0.22 s after it appears until it lands. One go at each.
- 100 points up to 0.4 s, down to 40 from 0.9 s. The wrong way or no swipe: nothing. A cucumber let past: 40. Bitten:
  -150 and 0.55 s without leaping. Swiping away from a cucumber costs only its 40.
- A swipe goes to the bone in reach on that side, else to the oldest thing in the air.
- A cucumber turns the room red, is long, dark and tumbling, and the animals shake their heads.
- Simulated over 200 sets of throws: good 2577, clumsy 1953, swiping at everything 1493, always left 531, idle 229.
- The TV shows every animal with the same throw coming at all of them at once, two rows from five players up.

## Poodle Parlour (drag)

The owner first called it "great as is" (2026-12-23); the family play-through (2026-12-24) found that the way to win was to
stay well clear of the white and leave loads of grey. In simulation it was: hanging back 924, going in close by hand 906.

A haircut buried in fluff. Clip the grey, leave the white; a cut into the white is a bald patch, pink for the rest of
the round. The clippers sit above the finger so the cut can be seen. Six haircuts (`variants`).

- 26 s of clipping, then the TV parades every poodle, worst first, and names the best in show.
- Score: the share of the grey that is gone, less 1.4 times the share of the white. The grey within 8 cells of the haircut
  counts four times, and the outer two cells of the white can be nicked for nothing, so going in close wins: hanging back
  about 500, close with a shaky hand about 900, right along the line about 980. Only a real bite shows as a pink patch.
- The cuts go to the TV as text (`['c', offset, text]`) and every screen runs them over the same grid. A part that
  does not come back is sent again, and a reloaded phone gets its cuts back.

## Feeding Time (tap)

Bowls of different sizes. Everyone picks one in secret, then they all run. Alone at a bowl you eat
the lot; share it and you fight, and nobody eats. Six meals, three or more players.

- A meal closes 0.9 s after the last player has picked, 7 s at most; a pick can be changed until then.
- The biggest bowl is always 10. In half the meals the others are much smaller, in half nearly as good.
- The phone holds back the outcome 0.5 s so the TV shows it first.

## Head Count (plus and minus)

The owner called it "perfect" (2026-12-23), then after the first family play: "needs more variety. In the Mario Party game
sometimes they are on top of each other or partially obscured - round 1 and 2 are too similar". The clicker, the call, the
count-out and the scoring are as they were; the herds changed.

The TV names an animal and a herd passes. The phone is a clicker, as in Mario Party (the owner's ask, 2026-12-23): a big
plus and a smaller minus, found without looking, with one buzz for plus and two for minus. Then the TV lines up the
ones that counted, counts them out, and turns over everyone's answer.

- Three herds, each a different kind of scene, dealt from the seed: the first is run, drop or popups; the other two are
  later in this list than the first, in this order.
  - `run`: lanes running across. Only ever the first herd.
  - `drop`: drifting down under umbrellas and parachutes.
  - `popups`: up out of burrows for about a second, then hop out and run off (so none can be read as the same one again).
  - `hedges`: lanes past a hedge (ears show), washing (feet show) and a tree (gone for a blink).
  - `stacks`: towers of two to four on trolleys.
  - `stampede`: bunches at different depths, running over one another.
- 5 to 8 of the animal among a few others; 7 to 11 among more, with lookalikes (`ALIKE`); 9 to 14, faster, with
  lookalikes. Popups have about a third fewer others.
- Spot on 100, one out 50, two out 20. A clicker nobody touched is no answer.
- Clicks count from the call until 2.2 s after the herd has gone. Nobody's count is shown before the reveal.
- Fairness: every animal to be counted shows at least 70% of its head for at least 600 ms in all (`headShows` in
  `logic.ts`; a herd that fails is placed again, with the same animals). The boxes it judges by are the ones `draw.ts`
  fills for scenery, and generous ones for animals.
- `navigator.vibrate` does the buzz: Android only. On an iPhone the button's drop and the number's jump stand in.

## The characters

Twelve animals beside the twelve athletes (`docs/art.md`), in every party. Any character can play any game.

## Worth asking after the first play

- Sunday Roast and Good Boy: does the TV lag behind the phone enough to feel unfair?
- Good Boy: are the last ten seconds too fast, and is a side throw (a short way on a phone) long enough to see?
- Feeding Time: with a small group, is there enough reason not to take the biggest bowl?
