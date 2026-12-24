# The cooking pack

Pack `cooking`: Order Up (`orderup`), Chop Chop (`chop`), Spud Bash (`spud`), Full Tray (`tray`), Fair Shares (`halves`)
and Hot Pot (`hotpot`). The owner asked for the pack and chose all six (2026-12-24). On the host's menu at their word the same day,
before anyone had played them.
The numbers are starting points.

```
npm run party:tunnel -- --pack cooking
```

Each game is `logic.ts` (rules, no DOM, also run by the bots), `index.ts` (phone), `stage.ts` (TV) and, where both draw the
same things, `draw.ts`. The room is `src/minigames/cooking/kitchen.ts`; the TV views use `src/minigames/animals/show.ts`.

## Order Up (tap): memory against speed

A customer's order is a picture of a burger. Look for as long as you like, but the ticket flips over the moment you add
the first layer. Eight ingredients, always in the same places. Tap them from the bottom up.

- 45 s, everyone the same orders in the same sequence, taken from the seed. Layers: 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, then 8.
  The bun's bottom is on the plate already and the top lands by itself on the last right layer, which serves the burger;
  the next order is up at once (no wait; the finished burger slides away while the next is on show).
- A wrong layer slides off, nothing can be added for 0.7 s, and the ticket turns face up again. What was right stays. The next
  right layer flips the ticket again.
- 100 a burger, plus the right layers on the one being built.
- Mashing must come nowhere near playing.
- Simulated (300 seeds, burgers times 100): a careful reader (looks 0.25 s plus 0.18 s a layer, taps every 0.33 s,
  3 % slips) 13.2 burgers; a clumsy one (0.5 s plus 0.35 s, every 0.55 s, 15 %) 7.3; mashing 8 times a second 2.7,
  cycling through the buttons 0.4, idle none. No person has played it.

## Chop Chop (tap): rhythm

Vegetables slide down the board to a knife, with dotted lines across them. Tap as a line reaches the blade.

- 40 s. The beat is the TV's tune (`dash`, 148 beats a minute, which `cues.ts` plays for this game): lines fall only on its
  beats and half beats, and the speed they come at never changes (120 art px a second); the patterns get fuller: four slow
  single chops, one a beat, pairs, runs of three. About 97 lines, the first at 1.7 s, the last at 38.6 s. Never more than
  three half beats running.
- The vegetables move down the screen's long axis at a steady speed, in a lane with nothing drawn over it. On the TV each
  cook's board runs across, the vegetables coming from the right.
- Each line is worth the same, in full within 25 ms, down to nothing at 140 ms ("PERFECT" within 45). A chop with no line
  that near costs three quarters of a line. The score is the share of the total, out of 1000.
- Each cut is drawn where it was really made, so a late chop leaves a fat slice and a thin one; a missed line leaves two
  slices in one.
- Simulated over 200 seeds (timing errors are guesses): good (25 ms) 963, ordinary (55 ms, 20 late) 742, clumsy (110 ms)
  405; mashing at 3 to 12 a second under 250 (5 and up: 0), tapping every beat without looking 517, every half beat 237,
  idle 0.

## Spud Bash (swipe): effort

Swipe strips of skin off a potato. When it is nearly bare the last scraps fly off and the next one drops in.

- 30 s, no waiting between potatoes. A good strip is as wide as the peeler, along the finger's real path. Nothing to avoid.
- A potato takes four to six honest swipes and is done at 88 % bare: nobody hunts for the last speck. Lumpier and different
  every time, from the seed, and the same for everyone.
- Faster swiping peels more across 3 to 10 swipes a second. One finger peels at a time (the newest). A tap nicks only
  its own spot, and a finger must travel 6 px to cut, so trembling in one place peels nothing more.
- 100 a potato, plus how far through the one in hand (0 to 99).
- Simulated (potatoes in 30 s): swiping at the skin that is left, 20 / 33 / 47 / 66 at 3 / 5 / 7 / 10 a second; straight
  swipes without looking, 13 / 22 / 30 / 43, and 5 at one a second; slow tidy lanes at 2 a second, 14; tapping, under 1;
  rubbing small circles or the same line over and over, under half a potato; nothing, 0. No person has tried it.

## Full Tray (slide): balance

Your character carries a tray of plates through the restaurant, and more plates keep landing on the pile.

- 35 s, a plate about every 0.9 s on top of two, 40 in all. The pile leans, and leans faster the more it leans: slide
  the tray under it (the drag is relative, and moving under the lean takes it out there and then, with no momentum to
  catch). One swipe cannot take the tray far ahead of the waiter.
- Lean too far and the top three plates go and smash where they fall; the rest stands up again. Never the whole pile.
- Taller is harder, gently. The first ten seconds are easy: a short pile rights itself. A plate's nudge leans back
  towards the middle of the screen when the tray is far to one side. The plates standing at the end are the score.
- Doing nothing, and shaking the tray about, must come nowhere near balancing. Simulated over 200 seeds: a good player
  (0.22 s behind) about 32 plates, a clumsy one (0.38 s, unsteady) about 16, doing nothing about 7, shaking 0 to 6.

## Fair Shares (one swipe): precision

Five foods, one swipe each: cut it exactly in half. A pizza first, then awkward ones.

- Everyone cuts in secret; a food closes 0.7 s after the last cut, 8 s at most. A swipe that misses the food does not count.
  There is one go.
- The TV then shows everybody's halves with the split ("52 / 48"), closest last. The phone holds its result back until then.
- 100 for an exact half, down 5 a point off (52 / 48 is 90), nothing from 70 / 30.
- The foods are lopsided and turned, so a cut through the middle of the screen is never the answer after the pizza.
- The area is counted over the same cells that are drawn (a square of 80, 2 art px a cell). The share is taken to the
  whole per cent the TV shows, so the points always agree with the split.
- The pizza is round and in the middle. The other four come from nine (croissant, fish, gerbil cake, pear, watermelon,
  gingerbread man, banana, drumstick, jelly), each off the middle of the plate in directions 45 degrees apart.
- The round is at most 65.5 s (8 s a food, 4.5 s a reveal).
- Simulated over 200 seeds, out of 500: aiming at the true half with 1 cell of error 460, with 2 cells 423, with 4 cells
  342; always through the middle of the screen at one angle about 225 (100 of it the pizza); a random line 83; idle 0.

## Hot Pot (secret pick, 3 or more): greed

Five pots. Everyone adds 0 to 5 chillies in secret. You score what you put in; but if the pot has more than it can take it
boils over, and whoever added the most (all of them, if they tie) gets nothing. The others keep theirs.

- The pot shows how many it can take: from 1 a player to 4.5, one pot from each fifth of that range, in any order. The
  planned 2 to 3.2 let "always 3" win at every table size (about 2.2 times a fair share of wins against a mixed table).
- A pot closes 0.9 s after the last player's first pick, 7 s at most; a pick can be changed until then. No pick is no
  chillies.
- The TV drops the chillies in one at a time while the pot reddens towards its line, then shows who added what. The phone
  says nothing before the TV has.
- Simulated over 3 to 12 players: sensible players (their share, give or take one) boil a pot 45 % of the time, and
  63 % with a quarter of them leaning greedy. Among three, against a mixed table, no fixed number beats judging the pot;
  always 5 earns under half as much at every size, nothing earns nothing. In a big mixed room (6 and up) "always 4"
  still does best, because with someone always adding 5 a 4 is never the greediest: that is the rule, not the limits.

## Set aside

Suggested on 2026-12-24 and not built: *Who Had the Fish?* (diners order on the TV, swap seats, match dish to diner: a good
second memory game), *Flip Out* (flick a pancake: more spins, more points, too hard and it sticks to the ceiling), icing a
cake (too close to Poodle Parlour), a pie fight (two games in one), grilling a steak just right (too close to Overcharge).
