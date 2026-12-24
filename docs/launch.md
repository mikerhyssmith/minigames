# Launch plan

How Pixel Party could go from a family game to something strangers pay for, and when to stop trying.
Written 2026-12-24. **A proposal: the owner has not agreed it yet.** The decisions they need to make are in section 12.

It was argued over three rounds by a board of five simulated directors (AI agents briefed as commercial, growth,
technology, product, and legal and safety). They checked claims against this repository and the web, but they are not
real executives and have no launches behind them. Section 11 records what they changed. Figures marked *(estimate)* are
judgement. Prices of other products come from web searches and will date.

## 1. The short version

- **Hosting is not the cost.** A party costs about one US cent an hour to run. What needs paying for is the owner's time.
- **2027 is a test, not an income.** The likely takings are about £90, on 500 households hosting and 3% paying.
- **The host pays, guests never do.** Four games free; £4.99 for a week of everything, or £14.99 once.
- **Sell the drawing games.** They have the strongest evidence so far, though it is one family's. Stop making new games for now.
- **Web only in 2027.** One of Google TV or Steam in 2028, only if two gates are passed.
- **Two gates decide it:** do strangers play again without being asked (July 2027), and do enough find it and pay (January 2028)?
- **The likeliest result is a miss on reach.** More than half the visitors needed for the second gate have no known source.
  Expect "leave it on sale, build nothing more" unless that changes.
- **First job:** make it safe for strangers. Today a host cannot remove an intruder or lock the room.

## 2. What it costs to run

Cloudflare's published prices, checked 2026-12-24
([Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/),
[Workers](https://developers.cloudflare.com/workers/platform/pricing/)):

| | |
|---|---|
| One room for an hour | $0.006 to $0.009, depending on the games |
| Files, including the 30 MB of voice clips | free, unlimited |
| 1,000 parties of 1.5 hours a month | $19 to $21 |
| 10,000 parties a month | $105 to $131 |
| 100,000 parties a month | $990 to $1,260 |

The free plan stops working at roughly 6 to 28 room-hours a day, depending on the games, and then **rooms fail**. One good
Christmas Day would do it, so the $5 a month paid plan comes first. These are calculations, not a bill.

## 3. The market

| Rival | Offer | What it means |
|---|---|---|
| Jackbox Party Packs | £24.99 / $29.99, often discounted | The price people compare with |
| [Jackbox Partyverse](https://www.jackboxgames.com/the-jackbox-partyverse) (December 2026) | Samsung TVs: four free games with ads, or $5.99 a month for 50+ | US only in beta, so the UK has a window, probably not a long one |
| [Netflix party games](https://www.whats-on-netflix.com/news/netflix-games/full-list-mobile-cloud-games-on-netflix/) | Phone-controlled, included with membership | "Free" to millions of homes |
| AirConsole | Phones as pads, browser and TV apps, passes and subscription | The closest in form |
| Gartic Phone, skribbl.io, Kahoot | Free in a browser | Drawing and quiz alone are not enough to charge for |

We cannot win on catalogue, price or reach. The difference is in how it plays: **everyone plays at the same time, on
their own phone, with little to read**, so a grandparent and an eight-year-old are in the same game.

**First audience:** a UK parent hosting a mixed-age get-together of four to eight. Line to test: *"Everyone plays at the
same time. Gran, kids, everyone, on their own phones."* Say "3 to 12 players" and "laptop plus HDMI". Do not say "any TV"
until it has been tried. Not pubs, students or schools: different content, licences and buyers.

**The name should change.** Several small games on itch.io are already called "Pixel Party" (one is
[a party game of minigames](https://techgp101.itch.io/pixel-party)), and Steam has a party game called Pixel Party Program. It also describes the art and not the fun. Check trademarks (UK, EU, US; classes 9 and 41), Steam, app stores and domains.

## 4. What is sold

| | Price | We keep, after VAT and fees |
|---|---|---|
| **Free to play** | Sneak Peek, Quick Fire, one sport, one animal game. No ads, no party limit | |
| **Everything** (shown first) | £14.99, one payment, no renewal | £11.35 on the web, £8.74 on Steam |
| **One week** | £4.99 for 7 days; taken off £14.99 within 30 days by a code in the receipt | £3.52 |

*Assumes UK VAT, a merchant of record at 5% + 50 cents, Steam's 30%, and $1.27 to the pound. Confirm fees at sign-up.*

- "Everything" is all current games, 10 to 12 at launch: both drawing games, the three quizzes, Imposter if it holds up,
  and the best five or six sports and animals, picked by the owner after watching households. Later packs are sold separately.
- Beside the price, not only in the terms: *"Online service guaranteed for at least 24 months from purchase."* Never "own",
  "lifetime" or "for ever", including about the free games.
- **Why not a subscription?** Families gather a few times a year, and a small catalogue cannot match 50 games at $5.99 a month.
  "No subscription" is a selling point.
- **Why not ads?** Tiny audience, children present, and tracking duties not worth having.
- **Why not one free party a day?** It cannot be enforced without accounts and would never bind, so nobody would need to pay.

## 5. The money, honestly

Average kept per payer is about £5.87 if 70% buy the week and 30% buy everything *(estimate)*.

| Households that host | at 1% | at 3% | at 5% |
|---|---|---|---|
| 500 (base) | £29 | **£88** | £147 |
| 1,500 (stretch) | £88 | £264 | £440 |
| 5,000 (needs a creator hit) | £293 | £880 | £1,467 |

- Ten hours a week for a year at £15 an hour is about £7,500. That takes about 1,280 payers, or 43,000 households at 3%.
- At 3%, a new hosting household is worth about **18p**. Paid advertising cannot work. Guests becoming hosts has to.
- **Spending limits:** £250 until Gate A, £1,500 in total until Gate B, plus £380 set aside to keep the service running for buyers if it stops.
- **Side test after Gate A, no code:** offer five workplaces a £49 event licence. Two sales justify a closer look.

## 6. The timetable

Assumes about 10 hours a week *(not confirmed)*. More hours shorten the building, but not the waiting for households.

| When | Phase | Ends with |
|---|---|---|
| Jan to Mar 2027 | **0. Safe for strangers** (section 7) | A link that can be handed to anyone |
| Late Mar to Apr | **1. Watch six households** play, in silence, around Easter (28 March). They try every candidate game | Fixes; the launch menu |
| Apr to Jun | **2. Thirty households, no help.** They see the real offer: four games open, the rest locked. All start by mid-May, 42 days each | **Gate A**, early July |
| Jul to Sep | **3. Payments.** First, offer those households £14.99 by payment link | Paid version working |
| Oct to Dec | **4. Sell on the web** for Christmas | No deploys 20 Dec to 2 Jan |
| 31 Jan 2028 | | **Gate B** |
| 2028 | **5. One platform**, only if Gate B is passed | |

### Gate A: do strangers come back?

Of 30 households, how many have a second party on another day within 42 days, unprompted?

| Result | Do |
|---|---|
| 14 or more | Go on |
| 8 to 13 | Fix, then one new cohort. That probably misses Christmas 2027; do not rush to save it |
| 7 or fewer | Stop, and keep it as a family game |

If only a quarter of such households would really come back, this passes by luck about 1% of the time; if half would, it passes
71% of the time. The households are chosen for having people round often, so the result flatters the game.

### Gate B: do people find it, and pay?

| Households that hosted, Oct to Jan | Do |
|---|---|
| Under 200 | Finding customers has failed. Stop building |
| 200 to 399 | Leave it running and on sale. No platform, no extension |
| 400+, 7 or fewer payers | Stop building |
| 400+, 8 to 16 payers | Change the offer once |
| 400+, 17 or more payers, **and** a quarter of hosts came through a guest or an unpaid share | Build one platform, at most 60 hours and £300 |

Seventeen payers is about £100. Passing buys a test of reach; it does not show a profit.

## 7. Technical plan

Days are eight-hour *(estimates)*. Recent progress with AI help suggests the coding could take half as long; legal text,
payment approval and real phones will not. Treat any gain as slack.

### Phase 0: before any stranger plays (about 16 days, which is all there is)

| Work | Days | Why |
|---|---|---|
| Host can remove a player and lock the room | 1.5 | Neither exists. A stranger's name or drawing could reach a family's TV |
| Six-letter codes; kinder address limits that count wrong codes; deploy grace period, and every deploy keeps the previous phones working; paid plan; error alerts; a daily scripted party | 1.5 | With 1,000 rooms live, one address could find a room by guessing about every 80 seconds. Many homes on one mobile network can share an address |
| One-tap "First party" | 1 | A stranger cannot choose well from a menu of unknown games. **Changes the owner's rule that nothing is picked** |
| Pause between games | 1 | First to drop if time is short |
| Keep the big screen awake; a "connect to your TV" page | 0.75 | Only phones ask to stay awake today (`src/play/storage.ts`) |
| Paid games shown as locked on test households' menus | 0.5 | Phase 2 must show the real offer. The menu only: `?playlist=` still gets round it until phase 3 |
| Measurement, as below | 1 | Neither gate can be read without it |
| Remember questions between evenings | 1 | That memory dies with the room (`director.ts`). At three rounds of one quiz game an evening, 15 to 21% of its questions are repeats by the third evening |
| Privacy notice, risk assessments, terms, contact address | 3 | Section 9 |
| Guests' finale card, "Host your own, free", and a landing page | 1.5 | Guests now see only "Waiting for ... to play again" (`src/play/screens.tsx`), and the site is hidden from search |
| New name | 1.5 | Before the phase 2 link goes out |
| Real phones, a real TV | 1.5 | See "Not yet verified" in `CLAUDE.md` |

**Measurement without following people**
- Test households agree to a personal link. Its code is stored with their parties' dates, player counts and whether they
  finished, and deleted 90 days after Gate A, with the link between code and email. They can withdraw sooner.
- The public game sends only 1, 2 or 3+ party days, counted in the host's browser. No identifier; explained in the privacy notice, with an off switch.
- The guest card's link carries a random code, so a room opened from it can be counted. It undercounts, so ask test households too.
- Never names, drawings or answers.

### Phase 3: payments (about 14 days)

- **No accounts.** A merchant of record takes the money and handles VAT. Its webhook writes a licence code, expiry and
  revoked flag to a small database (Cloudflare D1). The buyer opens a link or types the code; the receipt is the way to recover it.
- **The server decides.** `startParty` in `src/server/director.ts` checks the final list of games, because hiding them on the phone
  protects nothing: `?playlist=` already starts any game. Checking only at the start means a pass never runs out mid-party.
- Access belongs to the room, not the player, because the host can change. It is saved as an *optional* snapshot field: raising
  `SNAPSHOT_VERSION` throws away live parties. Game code stays downloadable, which is acceptable.
- **Hold the host's seat during checkout.** A phone away for 15 seconds in the lobby loses its place.
- Refunds and chargebacks switch a code off. A person can answer "I paid and it's locked" on Christmas Day.
- Staging copy, load test, weekly export of licences, and the new announcer voice the owner has already chosen.

### Getting on to a TV

| Route | Days | Catch |
|---|---|---|
| Laptop and HDMI | 0 | Works now; friction |
| The TV's own browser | 2 to 4 | Older TVs run old browser engines. Only if phase 1 or 2 shows the laptop is what stops people |
| Google TV app | 5 to 8 | Store review and billing rules |
| Steam | 6 to 10 | Steam's own payments, 30%, AI voice must be disclosed |
| Fire TV, after Google TV | 4 to 6 more | Newer sticks need a different kind of app |
| Samsung, LG | 8 to 15 each | Certification |

If Steam is chosen, a game enters Next Fest once, and needs its page up months before.

## 8. Finding players

**Test households**
- Six for phase 1: friends of friends the owner has never hosted, at most two per introducer.
- Thirty for phase 2: recruit 45 to allow for dropouts, from parent and community groups (with permission) and board-game
  clubs. No more than ten from one source, none who know the owner, all of whom had people round twice in the last two months.
- Thank them for the survey, never for a second party. If 45 cannot be found in six weeks, that is itself a warning.

**Christmas 2027: two bets only**
1. Two short videos a week of real rooms, starting with drawing reveals. Adults only, or written consent from parents. After 8 clips, if they
   have brought fewer than 30 finished parties, move the hours to creators. Stop at 24 clips if they have brought fewer than 100.
2. Thirty small UK family and board-game creators, approached from September, each given a free hosted party.

At 5% of visitors finishing a party *(estimate)*, 400 households needs about 7,000 to 8,000 visits. Creators might bring 3,000. **The rest
is not secured, and it is the weakest part of this plan.** At most £150 on adverts, only to learn which clip works.

## 9. Legal and safety

Not legal advice. Ofcom's site could not be opened from here, so its points rest on search extracts:
**read Ofcom's and the ICO's own guidance before any stranger plays.**

**Before strangers play**
- Assume the Online Safety Act applies: players see each other's names, drawings and words. Run Ofcom's checker; write the short
  illegal-content and children's assessments, terms, and a way to complain.
- The Children's Code applies too: a one-page privacy notice, a short impact assessment, check the ICO fee and the consent rules for the measurement above. Ask only the adult host for an email.
- No public gallery, chat or matchmaking. The guest card shares only that guest's own result, as text.

**Before taking money**
- An hour or two with a solicitor (£300 to £600, *estimate*) on refunds, the 24-month promise and passes. This is why the first sale waits for Gate A.
- Clear consent to immediate supply, a confirmation email, a 14-day no-quibble refund, income records, an insurance quote.
- The first buyers get a private link within 24 hours and a code when payments ship, or all their money back if they do not.

**Later:** a company before any store contract; trademark filing. Do not target the US until its children's privacy rules have been checked.

**Ownership:** maps are public domain and the font is openly licensed: ship the notices. Purely AI-written code may have weak
copyright, so keep evidence of the owner's design work. Keep brand names out of titles and adverts.

## 10. If it stops

Sales end that day. Buyers keep playing to the end of their 24 months, on another host if need be, or get a pro-rata refund.
The family still has its game.

## 11. What the board changed

| First draft | Now | Who objected |
|---|---|---|
| "It isn't free to run", so charge | Hosting is trivial; time is the cost | Chair, technology |
| Free party a day, £19.99 a year, Steam £14.99 for good | Four free games, two prices that agree | Commercial |
| 5,000 households, £2,000 | 500 households, about £90 | Commercial, growth |
| £1,000 of adverts | £150, to learn only | Commercial |
| Gate: 40% of 20 households *say* they would play again | 14 of 30 *do*, within 42 days | Product, commercial |
| Sell 19 games | Sell the drawing games, menu of 10 to 12 | Product |
| TV apps, Steam and web in one year | Web, then one platform | Technology, commercial, product |
| Safety not mentioned | Remove, lock and longer codes come first | Legal, technology |

**Settled by the chair**
- *Steam page in 2027:* growth wanted it by June; there is no proof to sell by then. Growth conceded.
- *Sharing drawings:* product and growth wanted a gallery; publishing children's drawings changes the legal position. A guest saving their own drawing to their own phone can be looked at later.
- *Room lock:* product would drop it to save time, legal would not. It stays; pause goes first.
- *Name:* growth wanted it changed before any test, product after. It must be settled before phase 2.
- *First sale:* moved to after Gate A. The board had it before, which broke its own £250 limit.

**The vote:** all five signed, and their corrections are included. What still worries them:
- *Commercial and growth:* Gate B will probably fail on reach before it says anything about price.
- *Product:* Gate A shows whether people return to a free game, not whether the locked ones are worth £14.99.
- *Technology:* phase 0 has no slack, and nothing has been proven on a real TV or with strangers.
- *Legal:* the safety position rests on extracts, not the full guidance.

**Still unknown, and only strangers can settle it:** whether anyone comes back, whether guests become hosts, whether £14.99 is right, and where the other 4,000 to 5,000 visits come from.

## 12. For the owner to decide

1. **Is a year that probably earns under £300 worth it?** If the aim is income, the honest answer today is not to do this.
2. **Hours and money:** are 10 hours a week, and at most £1,500 plus £380 held back, right?
3. **Stop making new games** until Gate A?
4. **"First party" button:** may a stranger's first party be chosen for them?
5. **A new name:** open to it?
