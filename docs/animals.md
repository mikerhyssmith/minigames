# The animals pack

Pack `animals`: Sunday Roast (`roast`), Good Boy (`goodboy`), Poodle Parlour (`poodle`) and Feeding Time
(`bowls`). Unparked at the owner's request (2026-12-23), so on the host's menu. The numbers below are starting points, checked by
simulation and scripted players only.

```
npm run party:tunnel -- --pack animals
```

One phone is enough for the first three; Feeding Time needs three players (bots can fill the room).
Each game is `logic.ts` (rules, no DOM, also run by the bots), `index.ts` (phone), `stage.ts` (TV) and `draw.ts` (what both
draw). `src/minigames/animals/show.ts` is what the four TV views share.

## Sunday Roast (hold)

Hold to creep up the kitchen, let go to freeze. The cook whistles while he works (notes in the air); they
stop, a `?` appears, and then he looks round. Move while he looks and you run back to the door. Reach the
counter and you have a bite, are back at the door in 0.7 s, and go again.

- 40 s. The cook's schedule comes from the seed: a tell of 0.9 s at first, later 0.38 to 0.6 s, plus 0.22 s of
  grace once he has turned (for a slow finger, or a TV that lags). About a third of the later tells are false.
- Holding speeds up over 1.3 s, so long holds pay and tempt.
- Being seen costs the whole trip, never a bite. It has to be that much: with a quarter of the trip, never letting
  go scored as well as playing with care. Now care scores about 5 bites and never letting go about 2.
- Nobody is ever out. The cook is on the phone as well as the TV, so either can be watched.

## Good Boy (swipe)

A hand moves a treat: down, up or sideways. Swipe the same way and your character lies down, begs or rolls
over. When the hand holds a cucumber, do nothing.

- 40 s, a cue every 2.0 s falling to 0.95 s. The first cucumber is the fourth cue, the first roll the sixth.
- 100 points up to 0.35 s, down to 40 at the end of the cue; the wrong way 0; a cucumber costs 60. One answer a cue.
- A swipe in the first 0.13 s of a cue answers the one before: nobody is that quick.

## Poodle Parlour (drag)

A haircut buried in fluff. Clip the grey, leave the white; a cut into the white is a bald patch, pink for the rest of
the round. The clippers sit above the finger so the cut can be seen. Six haircuts (`variants`).

- 26 s of clipping, then the TV parades every poodle, worst first, and names the best in show.
- Score: the share of the grey that is gone, less 1.7 times the share of the white. Grey within two cells of
  the haircut is not counted, because nobody clips that finely.
- The cuts go to the TV as text (`['c', offset, text]`) and every screen runs them over the same grid. A part that
  does not come back is sent again, and a reloaded phone gets its cuts back.

## Feeding Time (tap)

Bowls of different sizes. Everyone picks one in secret, then they all run. Alone at a bowl you eat
the lot; share it and you fight, and nobody eats. Six meals, three or more players.

- A meal closes 0.9 s after the last player has picked, 7 s at most; a pick can be changed until then.
- The biggest bowl is always 10. In half the meals the others are much smaller, in half nearly as good.
- The phone holds back the outcome 0.5 s so the TV shows it first.

## The characters

Twelve animals beside the twelve athletes (`docs/art.md`), in every party. Any character can play any game.

## Worth asking after the first play

- Sunday Roast and Good Boy: does the TV lag behind the phone enough to feel unfair?
- Good Boy: are the last ten seconds too fast?
- Poodle Parlour: is 26 s too long, and are the clippers the right distance from the finger?
- Feeding Time: with a small group, is there enough reason not to take the biggest bowl?
