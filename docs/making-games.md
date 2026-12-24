# Making a minigame the owner will keep

Read this before designing, building or changing a minigame. It is what the
sports pack taught, at the cost of about ten rounds of rework per game, and what
the animals pack added about games played on the TV. The
platform's own rules (seeded randomness, the kit, the pixel library, the game
channel) are in `CLAUDE.md`, `README.md` and `docs/minigames.md`; this file is
about getting to a game the owner likes in two or three rounds, not ten.

The owner plays every build with a finger on a real phone and reacts in a
sentence. That reaction is the only review that counts. Everything below is
there to make the first build closer and each round after it land.

## 1. Design rules

Each rule is followed by what happened when it was broken.

1. **One input, one idea.** A stranger must get it from the title, one line
   and the hand. If the design needs a second mechanic, a meter to read, or a
   phase, cut it. A race is one trip and the fastest wins, not laps to collect
   (*Sunday Roast counted bites; the owner cut it to "you get there once"*).
   *Keirin (surges, drafting, hold windows), a batting game
   with pitch types, and archery with wind and sway were all called "way too
   complicated" and rebuilt as tap, tap, and pull-and-release.*

2. **Make it real, not dressed.** If the game is about speed, the thing must
   actually cover ground faster: real speed in the rules, and a picture that
   is directly proportional to it (ground passing under the player, the
   player moving up the screen). Speed lines, blur, shake, after-images and
   zoom are seasoning on top and never a substitute. *Cycling and running
   each took three rounds of added effects before the real problem was fixed:
   the ground passed at 140 px a second and the rules capped speed so that
   tapping harder bought nothing.*

3. **Effort buys something across the whole human range.** People tap from 3
   to 10 times a second and swipe from gentle to wild. Check the numbers: is
   8 taps a second really faster than 4? If a cap or a plateau sits inside
   that range, the player pays and gets nothing.

4. **Every failure has a cause you can see, where you see it.** A crash
   happens where the drawn wheel meets the drawn obstacle. A save is given
   only when the drawn ball touches the drawn keeper. Decide the outcome and
   draw the picture from the same function, and write a test that fires a few
   hundred cases and checks the word against the shape. *"Random red bits
   that make you crash for no visual reason" and "the keeper clearly saved it
   but it said goal" both came from logic and drawing that could disagree.*

5. **Timing games need a note falling to a line.** The thing to time moves at
   a steady speed along a clear lane to a marked spot, and nothing is drawn
   over that lane. The first one is always slow. *The batting game failed
   three times with a ball that grew towards the camera behind the batter; it
   worked once the ball slid down an empty lane into a box.*

6. **No dead time and no turns.** The player acts whenever they like. No
   pause between goes, no "wait for your turn", no cooldown longer than the
   animation. If a round needs a limit, make it a time limit. A moment the
   whole room watches together on the TV is not waiting, if it is short and is
   the payoff (*Head Count lines the animals up and counts them out*).

7. **Almost no text.** During play: one small readout, the kit's rival strip,
   and at most one short word at a time. No par, labels, legends, chips or
   instructions over the playfield. If the control needs showing, show it on
   the object itself (the hand on the bowstring) until the first success,
   then never again.

8. **Easy to do, hard to master.** A first-timer should succeed most of the
   time in the first ten seconds. Put the difficulty in a ramp the player
   earns (the target speeds up with the score), not in the first go. *"It's
   extremely hard" was said of games whose scripted players scored fine.*

9. **Gentle physics.** Momentum builds over the whole round and bleeds off
   slowly; a mistake costs a second, not the race. No sliding out, no losing
   everything at once. A curve that keeps climbing to the end beats one that
   plateaus early.

10. **Controls are the obvious gesture.** A swipe is a flick: its own
    direction and length, from anywhere on the screen. Every `pointerdown`
    counts, including a second finger. Show a small aim line while the finger
    is down if aim matters.

11. **Keep the look plain and in proportion.** The player's character at 2x,
    rivals smaller, the same in every game. No ghost copies of the player, no
    whirls, nothing that makes the sprite busy. Fill dead space with the
    place (a crowd, a stand), not with interface.

12. **Rivals in the picture.** Other players are visible in the game as
    dithered figures in their true order. If the scale would push them off
    screen, compress their gaps or show an edge marker; never drop them. The
    exception is an answer others could copy: hide it until the reveal, then
    show everyone's at once.

13. **Pick the view that shows the key motion literally.** The thing the game
    is about should travel along the screen's long axis in plain sight.
    Change the view before adding cues to explain a bad one.

14. **Endings land.** A finish, a beat to see it, then the card. Remember a
    one-phone room: "everyone has finished" is true the instant you finish.

15. **Each game in a pack feels different.** Check the new game against its
    neighbours: two tap-fast games or two drag-to-steer games is one too many.
    Check the kind of fun as well as the gesture: tension, speed, making
    something, outguessing friends. *The first four animal ideas were all
    "watch, then react"; Poodle Parlour was added to break that up.*

16. **"Go" and "don't" look nothing alike.** Change the whole screen, on the
    phone and the TV, not just the object, and show a "don't" in the demo before
    go. *Good Boy's bone and cucumber were two small things in the same hand,
    both with arrows; even with the room turning red a family could not tell what
    to do. Now the thing itself flies at you: swipe towards a bone, let a tumbling
    cucumber go past.*

17. **When the action is on the TV, the phone is a controller.** Buttons big
    enough to find without looking, and every press answered by a buzz and a
    movement (`navigator.vibrate`; a different buzz for a different button).
    iPhones do not let a page vibrate, so the game must work without it. Give a
    little grace for a TV that lags, and never let the phone show a result
    before the TV does.

18. **Try to beat it lazily.** Simulate never letting go, doing nothing and
    always picking the same thing against careful play, over many seeds. If one
    comes close, the penalty is too small. *In the first Sunday Roast, never
    letting go scored almost as well as playing it properly.*

19. **Start from a game that is known to be fun, and keep the reason.** Name the
    feeling first, then fit the theme. *A treat under a cup suited the animals
    but turned the dread of Bowser's Big Blast into watching a cup.* Borrow the
    mechanic, never the names, characters or art.

## 2. Hearing the owner

- **Talk before building.** An idea, or "could we", gets a straight view on
  whether it would be fun by the rules above, with better versions where it
  would not. Build when the owner says to.
- **Write down the ideas set aside**, in the pack's doc, and say which were not
  built. *The counting game was suggested, not picked and forgotten until the
  owner asked where it was; it became Head Count.*
- **Take the words literally first.** "Make them move faster" meant move
  faster. Do the plain thing asked before any clever reading of it.
- **Find the cause in the code before changing the picture.** Read the game's
  constants and work out what a real player gets (speed at 4 and 8 taps a
  second, time on screen, pixels per second). Most "it doesn't feel right"
  notes had a number behind them.
- **Fix only what was said.** Do not resize, restyle or add while you are in
  there. If a fix forces a side effect, say so in the report. *A "look
  faster" pass tripled the runner's size and added after-images; both came
  straight back as complaints.*
- **Liked means frozen**, until a room of people plays it. *Poodle Parlour was
  "great as is" alone; with a family, hanging back won and nobody shaved close.*
- **On the third miss, stop and ask.** If a game has failed twice on the same
  note, or the note could mean two different designs, ask one question with
  two to four concrete options and a recommendation. One question is cheaper
  than a wrong rebuild.
- **Say plainly what you did not see.** Nothing here runs on a real phone.
  Report what was checked in a screenshot, what only by tests, and what the
  owner should watch for.

## 3. How to run the work

- **Get to the phone fast.** One builder pass per game, then hand over the
  play command. Do not run directors, critics or scripted "cold play" reviews:
  they cost a great deal and did not predict one of the owner's reactions.
  Scripted players prove the game is not broken (good beats clumsy beats
  idle), nothing more.
- **One fresh builder per game per round**, on the cheaper model, in its own
  worktree, in parallel. Never resume a long-lived agent: its whole history is
  re-read every turn.
- **A brief is short and concrete:** the owner's words quoted, your diagnosis
  with the numbers, the design to build (not a question), target numbers, what
  must not change, the files it owns, its ports, and what to report. Keep the
  shared rules in one file every brief points to.
- **Do small things yourself.** A constant retune, a removed effect or a
  scale change is ten minutes with a simulation and a screenshot. A builder
  round for it is slower and loses the point in the retelling. Simulate
  curves in a few lines of Python before touching the game.
- **Look at one frame of every change before reporting it.** Builders
  describe their own work kindly. Open a screenshot; if it shows a tiny white
  block where a hand should be, fix it before the owner sees it.
- **End each round with the command that plays only what changed**
  (`npm run party:tunnel -- --playlist a,b`), then what changed, then what is
  unverified.

## 4. Traps that cost time

- **Worktrees can start from an old commit.** Every builder's first command
  is `git merge --ff-only <sha of the work branch>`, and it confirms the head.
  A builder that skipped this rebuilt a game on stale rules and the merge
  conflicted across eight files.
- **Do not edit the tree while an end-to-end run is using it.** The local
  server reloads and the run is void ("Reloading local server" in the log).
  Give every builder its own e2e and Vite ports. Two end-to-end runs in one
  folder break each other too (both rebuild `dist`): run the second from a copy.
- **A rebuild makes old tests false.** Restate them for the new rules in the
  same change; do not leave tests describing the previous game.
- **Players and meta move with the rules.** A rules change means the game's
  `scripts/e2e-players/<id>.mjs`, `scripts/bot-players/<id>.mjs`, and its meta
  entry (`scoreRange` above all: a faster game can fall outside it and be
  clamped).
- **Shared code is shared.** The kit and pixel library are changed by one
  person, with an optional, default-off addition, and the change is reported.
- **Builders must not work round a refusal.** If the permission system says
  no, the builder stops and reports, and nobody does it for them.
- **Pushing to `main` is the owner's call each time.**

## 5. Before the owner sees a game

- [ ] The intro card is the title, one line and the hand, and is enough. The
      announcer's `rules` line fits the ten seconds (`setup.test.ts` checks) and
      is not there to excuse an unclear game.
- [ ] One input. Every `pointerdown` counts.
- [ ] Nothing to read during play beyond the readout, the strip and one word.
- [ ] A first-timer succeeds in the first ten seconds; a careless one still
      finishes.
- [ ] Trying harder is visibly and really better, across 3 to 10 taps a
      second or gentle to hard swipes.
- [ ] No lazy way of playing comes close to playing properly, in a simulation.
- [ ] "Go" and "don't" cannot be mixed up at a glance.
- [ ] A game on the TV can be played without looking at the phone.
- [ ] Every failure can be pointed at on the screen. Outcome and picture come
      from the same function, with a test.
- [ ] The key motion is literal: measured in pixels a second, not implied.
- [ ] Rivals are visible, unless seeing them gives the answer away. The character is the usual size.
- [ ] Typecheck, the game's unit tests, and its end-to-end run (good, clumsy,
      idle in order) pass.
- [ ] You opened a screenshot of play and it matches what you are about to
      tell the owner.
