# Launch plan

How Pixel Party could go from a family game to something strangers pay for, and when to stop trying.
Written 2026-12-24. **A proposal: the owner has not agreed it yet**, except the market: English speakers everywhere (their
call, 2026-12-24). The decisions still to make are in section 12. Money is in US dollars. Where the owner lives has been assumed
to be the UK and not confirmed; it decides the tax and company rules, not who the game is for.

It was argued over three rounds by a board of five simulated directors (AI agents briefed as commercial, growth,
technology, product, and legal and safety). They checked claims against this repository and the web, but they are not
real executives and have no launches behind them. Section 11 records what they changed. Figures marked *(estimate)* are
judgement. Prices of other products come from web searches and will date.

## 1. The short version

- **Hosting is not the cost.** A party costs about one US cent an hour to run. What needs paying for is the owner's time.
- **2027 is a test, not an income.** The base case is about $33: 500 households hosting, 1% paying.
- **The host pays, guests never do.** Four games free; $4.99 for a week of everything, or $14.99 once.
- **Free rivals are the biggest threat.** Iron Thumbs offers 70+ games in a browser for nothing. If households do not clearly
  prefer this game to that one, there is nothing to sell.
- **Sell the drawing games.** They have the strongest evidence so far, though it is one family's. Stop making new games for now.
- **Web only in 2027, and the US last.** Its children's privacy law needs a lawyer's opinion first. One of Google TV or Steam in 2028, only if two gates are passed.
- **Two gates decide it:** do strangers play again without being asked (July 2027), and do enough find it and pay (January 2028)?
- **The likeliest result is to miss the second gate**, on reach and on price. More than half the visitors needed for the second gate have no known source.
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
| [Iron Thumbs](https://ironthumbs.com/) (2026) | 70+ games in the TV's browser, phones join by QR code. It says it is free: no packs, no subscription | **The most direct rival.** Same promise, more games, no price. It has drawing games too, so having them is not a difference; ours must be better. Its site could not be opened from here: play it |
| [GameBash](https://playgamebash.com/tv-party-games), [Sofa Showdown](https://sofashowdown.com/), Party TV and others | Free browser party games on a TV | The idea is common. It is not a selling point |
| [Jackbox Partyverse](https://www.jackboxgames.com/the-jackbox-partyverse) (December 2026) | Samsung TVs: four free games with ads, or $5.99 a month for 50+ | In beta in the US, which is one of our markets later |
| Jackbox Party Packs | $29.99, often discounted | The price people compare with |
| [Netflix party games](https://www.whats-on-netflix.com/news/netflix-games/full-list-mobile-cloud-games-on-netflix/) | Phone-controlled, included with membership | "Free" to millions of homes |
| AirConsole; Gartic Phone, skribbl.io, Kahoot | Passes and subscription; free in a browser | Drawing and quiz alone are not enough to charge for |

We cannot win on catalogue, price, reach or "no app needed". What might win is how it plays: **the game happens on every
phone at the same moment**, not on the TV with phones as pads, with little to read and a TV show around it. That is a claim to test
against Iron Thumbs, not a fact.

**First audience:** someone hosting a mixed-age get-together of four to eight, anywhere English is spoken: the US, Canada, the UK,
Ireland, Australia and New Zealand. Line to test: *"Everyone plays at the same time. Grandparents, kids, everyone, on their own phones."* Say
"3 to 12 players" and "laptop plus HDMI". Do not say "any TV" until it has been tried. Not bars, students or schools.

**One English for everyone.** The game leans British today: about 40 of Quick Fire's 366 questions need British knowledge, as
do several of Bagsy's lists, and "Bagsy" and "Sunday Roast" mean little elsewhere. Fix what strangers meet first, and swap the rest for things known everywhere.
Do not make a version per country. The British announcer can stay: an accent is character, a question nobody can answer is not.

### The name

"Pixel Party" should go. Several small games on itch.io have it (one is
[a party game of minigames](https://techgp101.itch.io/pixel-party)), Steam has Pixel Party Program, and it describes the art, not the fun.
Web searches on 2026-12-24:

| Name | Found | View |
|---|---|---|
| **Everybody In** | No game. "Everybody Up!", for board and card games, was a US application reported abandoned in 2016 | **First choice:** warm, clear in every country, says who plays. Hard to search for: try finding it by typing and by voice. `everybodyin.com` is taken; `everybodyingame.com` and `playeverybodyin.com` are not registered |
| **Everybody Go** | No game; near Nintendo's "Everybody 1-2-Switch!" | Second: more energy, less meaning. `everybodygo.com` is taken; `everybodygogame.com` and `playeverybodygo.com` are not registered |
| **All At Once** | No game, but `allatoncegame.com` was registered in May 2026, so one may be coming | Third: says how it plays, but a common phrase, hard to search for or protect |
| Big Little Games | No exact match; near BIG Games, a large Roblox studio | Weak |
| Whole Room | Rivals already use "for the whole room" as a slogan | No |
| Roomful | A phone party-game project with an Imposter game | No |
| Rumpus | Two Steam titles, one a local multiplayer game | No |

"Nothing found" is not clearance. Trademark registers (US, UK, EU, Canada, Australia; classes 9, 28 and 41), and app stores have not been searched; only `.com` addresses were looked up (Verisign's registry, 2026-12-24).
Try the top three on ten people in at least two countries before choosing.

## 4. What is sold

| | US price | UK price | We keep |
|---|---|---|---|
| **Free to play** | $0 | £0 | Sneak Peek, Quick Fire, one sport, one animal game. No ads, no party limit |
| **Everything** (shown first) | $14.99 | £12.99 | $13.74 US, about $12.40 UK. On Steam $10.49 US, about $9.60 UK |
| **One week** | $4.99 | £3.99 | $4.24 US, about $3.45 UK |

*Merchant of record at 5% + 50 cents, Steam's 30%, UK VAT, $1.27 to the pound. US sales tax is added on top; UK, Australian and similar taxes
are inside the price. The merchant of record handles tax and other currencies. Confirm fees at sign-up.*

- "Everything" is one payment, no renewal: all current games, 10 to 12 at launch. That is both drawing games, the three quizzes, Imposter if it holds up,
  and the best five or six sports and animals, picked by the owner after watching households. Later packs are sold separately.
- The week's price comes off "Everything" within 30 days, by a code in the receipt.
- Beside the price, not only in the terms: *"Online service guaranteed for at least 24 months from purchase."* Never "own",
  "lifetime" or "for ever", including about the free games.
- **Why would anyone pay, with free rivals?** Only if this is clearly the better evening: the drawing games, the show, everyone playing at once. If people
  who have tried both do not choose it, it stays free. A lower price would not beat free.
- **Why not a subscription?** Families gather a few times a year, and a small catalogue cannot match 50 games at $5.99 a month.
- **Why not ads?** Tiny audience, children present, and tracking duties not worth having, least of all in the US.
- **Why not one free party a day?** It cannot be enforced without accounts and would never bind, so nobody would need to pay.

## 5. The money, honestly

Average kept per payer is about $6.60 if 70% buy the week, 30% buy everything, and half of buyers pay tax-inclusive prices *(estimate)*.

| Households that host | at 1% | at 3% | at 5% |
|---|---|---|---|
| 500 (base) | **$33** | $99 | $165 |
| 1,500 (stretch) | $99 | $297 | $495 |
| 5,000 (needs a creator hit) | $330 | $990 | $1,650 |

1% is the base because a near-identical rival is free *(estimate)*, or nearer $31 while the US is closed; 3% is the hopeful case. A wider market does not raise the number of
households: what limits it is how many people hear about the game.

- Ten hours a week for a year at $19 an hour is about $9,500. That takes about 1,440 payers: 144,000 households at 1%, or 48,000 at 3%.
- A new hosting household is worth about **7 cents** at 1%, and 20 cents at 3%. Paid advertising cannot work. Guests becoming hosts has to.
- **Spending limits:** $300 until Gate A, $1,900 in total until Gate B, plus $480 set aside to keep the service running for buyers if it stops.
- **At 1%, Gate B fails.** Passing it needs about 4%.
- **Side test after Gate A, no code:** offer five workplaces a $59 event licence. Two sales justify a closer look.

## 6. The timetable

Assumes about 10 hours a week *(not confirmed)*. More hours shorten the building, but not the waiting for households.

| When | Phase | Ends with |
|---|---|---|
| Jan to Mar 2027 | **0. Safe for strangers** (section 7) | A link that can be handed to anyone |
| Late Mar to Apr | **1. Watch six households** play, in silence, in person or on a call. First **the test against Iron Thumbs**; on a later day, every candidate game | Fixes; the launch menu; is it better than free? |
| Apr to Jun | **2. Thirty households, no help.** They see the real offer: four games open, the rest locked. All start by mid-May, 42 days each | **Gate A**, early July |
| Jul to Sep | **3. Payments**, and the US legal opinion by 30 September. First, offer those households "Everything" by payment link | Paid version working |
| Oct to Dec | **4. Sell on the web** for Christmas, in the open countries. If the US is open by 1 November, for Thanksgiving (25 November) too | No deploys 20 Nov to 28 Nov, or 20 Dec to 2 Jan |
| 31 Jan 2028 | | **Gate B** |
| 2028 | **5. One platform**, only if Gate B is passed | |

### Before Gate A: is it better than free?

Before they have seen this game, each of the six households plays 30 minutes of this game and 30 of Iron Thumbs. Three start with ours, three with theirs. Do not say who made
either. Then: "Twenty minutes left. Play whichever you like." Write down the choice and the reason, and last of all ask: "Would you pay $14.99 for ours, with the
other one free?" A yes costs nothing to say, so treat it as weak evidence.

**Go on only if four or more of the six pick ours.** Otherwise stop and rethink. Six is too few to prove a preference: if people had none, four would still pick ours about a third of the time.

### Gate A: do strangers come back?

Of 30 households, how many have a second party on another day within 42 days, unprompted? Report it by country, but do not
judge one country alone: the numbers are too small.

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
| 400+, 17 or more payers, **and** a quarter of hosts came through a guest or an unpaid share | Build one platform, at most 60 hours and $400 |

Seventeen payers is about $110. Passing buys a test of reach; it does not show a profit.

## 7. Technical plan

Days are eight-hour *(estimates)*. Recent progress with AI help suggests the coding could take half as long; legal text,
payment approval and real phones will not. Treat any gain as slack.

### Phase 0: before any stranger plays (16.75 days, against about 16)

| Work | Days | Why |
|---|---|---|
| Host can remove a player and lock the room | 1.5 | Neither exists. A stranger's name or drawing could reach a family's TV |
| Six-letter codes; kinder address limits that count wrong codes; deploy grace period, and every deploy keeps the previous phones working; paid plan; error alerts; a daily scripted party | 1.5 | With 1,000 rooms live, one address could find a room by guessing about every 80 seconds. Many homes on one mobile network can share an address |
| One-tap "First party" | 1 | A stranger cannot choose well from a menu of unknown games. **Changes the owner's rule that nothing is picked** |
| Take British-only content out of every candidate game; rename Bagsy and Sunday Roast; change words that mean something else abroad ("chips", "jelly", "torch", "jumper", "trolley") | 1.5 | Section 3. Change titles, never ids (`bagsy`, `roast`): saved rooms and playlists use them. Lower the tests' minimum counts to match. Deleting needs no new voice recordings; new titles, rules and questions do. Replacements by phase 4. A pause between games waits until households ask for it |
| No rooms for visitors from the US until the legal opinion is in: "coming soon" | 0.5 | Refuse on Cloudflare's country for the US and its territories, on create and join, before a name is sent. Joins need a new "region closed" error, or phones retry for ever. Only the production deploy sets the list. A VPN gets through |
| Keep the big screen awake; a "connect to your TV" page | 0.75 | Only phones ask to stay awake today (`src/play/storage.ts`) |
| Paid games shown as locked on test households' menus | 0.5 | Phase 2 must show the real offer. The menu only: `?playlist=` still gets round it until phase 3 |
| Measurement, as below | 1 | Neither gate can be read without it |
| Remember questions between evenings | 1 | That memory dies with the room (`director.ts`). At three rounds of one quiz game an evening, 15 to 21% of its questions are repeats by the third evening |
| Privacy notice, risk assessments, terms, contact address | 3 | Section 9 |
| Guests' finale card, "Host your own, free", and a landing page | 1.5 | Guests now see only "Waiting for ... to play again" (`src/play/screens.tsx`), and the site is hidden from search |
| New name | 1.5 | Before the phase 2 link goes out |
| Real phones, a real TV | 1.5 | See "Not yet verified" in `CLAUDE.md` |

Locked menus, the guest card and the public measurement may finish during phase 1, before the phase 2 link goes out. Safety and legal
work may not.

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
  clubs, at least 12 of them outside the owner's country and from two or more others: the UK, Ireland, Canada, Australia or New Zealand. None in the US yet. No more than ten from one source, none who know the owner, all of whom had people round twice in the last two months.
- Thank them for the survey, never for a second party. If 45 cannot be found in six weeks, that is itself a warning.

**Thanksgiving and Christmas 2027: two bets only**
1. Two short videos a week of real rooms, starting with drawing reveals. Adults only, or written consent from parents. After 8 clips, if they
   have brought fewer than 30 finished parties, move the hours to creators. Stop at 24 clips if they have brought fewer than 100.
2. Thirty small family and board-game creators, 20 in one lead country and 10 in one other, chosen by where test households came back and were easiest to find, whose audiences are mostly in open countries; approached from September, each given a free hosted party.

At 5% of visitors finishing a party *(estimate)*, 400 households needs about 7,000 to 8,000 visits. Creators might bring 3,000. **The rest
is not secured, and it is the weakest part of this plan.** At most $190 on adverts, only to learn which clip works.

## 9. Legal and safety

Not legal advice. Ofcom's site could not be opened from here, so its points rest on search extracts:
**read Ofcom's and the ICO's own guidance before any stranger plays.**

**Before strangers play**
- Assume the Online Safety Act applies: players see each other's names, drawings and words. Run Ofcom's checker; write the short
  illegal-content and children's assessments, terms, and a way to complain.
- The Children's Code applies too: a one-page privacy notice, a short impact assessment, check the ICO fee and the consent rules for the measurement above. Ask only the adult host for an email.
- No public gallery, chat or matchmaking. The guest card shares only that guest's own result, as text.

**Before taking money**
- An hour or two with a solicitor ($400 to $800, *estimate*) on refunds, the 24-month promise and passes. This is why the first sale waits for Gate A.
- Clear consent to immediate supply, a confirmation email, a 14-day no-quibble refund, income records, an insurance quote.
- The first buyers get a private link within 24 hours and a code when payments ship, or all their money back if they do not.

**The US: closed until a lawyer says otherwise**
- Its children's privacy law (COPPA) covers services aimed at children under 13, and a family game with cartoon animals may count. The amended rule has applied in full
  [since 22 April 2026](https://www.dwt.com/blogs/privacy--security-law-blog/2025/05/coppa-rule-ftc-amended-childrens-privacy), and the regulator
  [sent new warning letters this month](https://www.ftc.gov/news-events/news/press-releases/2026/12/ftc-warns-four-companies-about-compliance-childrens-privacy-law).
- What helps: no accounts, ads, photos or voices, and rooms that wipe themselves. What needs an answer: nicknames a child types, the seat token kept on each
  phone, free-text answers and drawings, and whether an age question is needed first.
- No US households in phases 1 or 2. After Gate A, get a quote, then an opinion by 30 September on COPPA and state law. The US opens only if it is favourable and
  its changes are made. If the quote breaks the $1,900 limit, the owner decides.

**Other countries**
- Before inviting households, check Canada's Children's Privacy Code guidance and Australia's and New Zealand's privacy law.
- Australia's Children's Online Privacy Code is reported to apply from 10 December 2027, in the middle of the Christmas launch. Confirm by September whether it covers a
  business this small, or close Australia by that date.

**Later:** a company before any store contract; trademark filing.

**Ownership:** maps are public domain and the font is openly licensed: ship the notices. Purely AI-written code may have weak
copyright, so keep evidence of the owner's design work. Keep brand names out of titles and adverts.

## 10. If it stops

Sales end that day. Buyers keep playing to the end of their 24 months, on another host if need be, or get a pro-rata refund.
The family still has its game.

## 11. What the board changed

The first version was for the UK. When the owner chose English speakers everywhere, and a search turned up Iron Thumbs, the board voted again.

| First draft | Now | Who objected |
|---|---|---|
| "It isn't free to run", so charge | Hosting is trivial; time is the cost | Chair, technology |
| Free party a day, £19.99 a year, Steam £14.99 for good | Four free games, two prices that agree | Commercial |
| 5,000 households, £2,000 | 500 households, about $33 | Commercial, growth |
| £1,000 of adverts | $190, to learn only | Commercial |
| Gate: 40% of 20 households *say* they would play again | 14 of 30 *do*, within 42 days | Product, commercial |
| Sell 19 games | Sell the drawing games, menu of 10 to 12 | Product |
| TV apps, Steam and web in one year | Web, then one platform | Technology, commercial, product |
| UK first | Everywhere English is spoken, the US last | The owner; legal |
| A UK-only price, 3% paying | US and UK prices, 1% paying | Commercial |
| No comparison with free rivals | A side-by-side test against Iron Thumbs, before Gate A | Commercial, growth, product |
| Safety not mentioned | Remove, lock and longer codes come first | Legal, technology |

**Settled by the chair**
- *Steam page in 2027:* growth wanted it by June; there is no proof to sell by then. Growth conceded.
- *Sharing drawings:* product and growth wanted a gallery; publishing children's drawings changes the legal position. A guest saving their own drawing to their own phone can be looked at later.
- *Room lock:* product would drop it to save time, legal would not. It stays; pause goes first.
- *Name:* growth wanted it changed before any test, product after. It must be settled before phase 2.
- *First sale:* moved to after Gate A. The board had it before, which broke its own spending limit.

**The vote:** all five signed this version, and their corrections are included. What still worries them:
- *Commercial and growth:* a wider market does not solve reach, and Gate B will probably fail.
- *Product:* Gate A shows whether people return to a free game, not whether the locked ones are worth $14.99.
- *Technology:* phase 0 has no slack, and nothing has been proven on a real TV or with strangers.
- *Legal:* the safety position rests on extracts, not the full guidance, and the largest market stays untested until after Gate A.

**Still unknown, and only strangers can settle it:** whether anyone comes back, whether guests become hosts, whether $14.99 is right against free rivals, and where the other 4,000 to 5,000 visits come from.

## 12. For the owner to decide

1. **Is a year that probably earns under $100 worth it?** If the aim is income, the honest answer today is not to do this.
2. **Hours and money:** are 10 hours a week, and at most $1,900 plus $480 held back, right?
3. **Stop making new games** until Gate A?
4. **"First party" button:** may a stranger's first party be chosen for them?
5. **A new name:** Everybody In, Everybody Go or All At Once?
6. **Play Iron Thumbs with the family first.** Is this game clearly better? This costs an evening and could settle the rest.
7. **Where do you live?** It decides tax, company and insurance advice. If it is the US, the order of countries has to change.
