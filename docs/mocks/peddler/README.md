# Prototype: peddling as a player role (5 December 2026)

Throwaway, not game code (thread "Design peddling as a player role"). It is one of seven prototypes of what may come once the
first year of farming is stable. Nothing in the game was changed.

**Result.** A peddler (gårdfarihandlare) fits the game as a winter trade. A pawn borrows stock in the town, pulls it on a sled
over the ice to the far villages, and deals at their doors by the fair's own barter. On the generated island tested (populous,
seed 7, small, 52 farms), one peddler earns about 1.7 times what winter farm work gives. A second peddler makes both lose money.
So it is a real role, but a narrow one.

    node docs/mocks/peddler/mock.js info docs/mocks/peddler/info.json      # the island's villages and walking hours, from the game
    cd docs/mocks/peddler && python3 peddler_sim.py > results.md            # the model's tables
    cd docs/mocks/peddler && python3 gen_spec.py && node mock.js shots spec.json img-new   # the shots (PNG)

- `research.md`: the historical research, with sources.
- `peddler_sim.py`: the abstract model (Python, standard library only). Every assumption is a parameter in `ASSUME`.
  `results.md` is its output.
- `mock.js`, `gen_spec.py`, `info.json`: the shots are the game's own map with the mock drawn over it, using the walking hours
  between greens from the game's own tables (by land and over a normal winter's ice).
- `img/`: the three shots.

## History in brief

In the game's period, peddling was mostly illegal but widely practised. The peddler as a known figure (the knalle, the
gårdfarihandlare) comes after 1500, so most of the role is borrowed from later periods.

| When | Rule or practice | What it means for the game |
| --- | --- | --- |
| Before about 1280 | Farmers traded themselves; Gotland farmer-merchants led northern trade | Medieval: farmers dealing far from home is in period |
| 1284 (Jönköping) | Buying or selling in the countryside: 3 marks fine and the goods lost | Medieval: the first landsköp ban, tied to a town's privilege |
| About 1350 (Magnus Eriksson's town law) | "All purchase shall be made in the town" | Medieval: the ban as town law |
| 1442 (Kristofers landslag) | Buying for your own use was legal; buying to resell was for towns only | Medieval: the line is resale, not dealing as such |
| Exceptions | Your own produce, household needs, fairs, the mines, Norrland, Gotland, Öland | Fairs and far regions are legal outlets |
| 1543 | Gustav Vasa: rural traders are as hard to root out as wolves | Enforcement was weak, so a ban is a risk, not a wall |
| 1600s to 1800s (borrowed) | Knallar of Sjuhärad: stock on credit in Borås, fixed routes and hosts, two trips a year in the off-season, cloth and small wares | The shape of the role in the mock |
| About 1900 (borrowed) | Karelian peddlers: out all winter, packs up to 60 kg, over the ice and in islanders' boats | The archipelago version |

No source gave prices, margins or distances walked in a day, so those numbers are estimates.

## The mocks

Lillåker stands in for the town, because it sits at the narrows where the routes meet. The route lines are drawn straight
between greens; in play they would follow the ways.

![The winter round](img/1-island-winter-round.jpg)

1. **The winter round.** Three loops out of the town, over 10.5 game days and 9 nights with hosts: north through Ullvi,
   Tranlunda, Åsby, Stensta and Hallvik; east over the sound's ice to Ullunda and Gråvik; south to Lindsta. Each village shows
   the peddler's standing there, how many doors buy ("6/13"), and the premium over town worth. The three villages within 10
   hours of the town carry the landsköp mark. The card shows the sled's load (59 of 90), the round's reckoning (take +41,
   road −28, net +13 rations) and the debt to the town (317 by spring).

![A door deal in Åsby](img/2-door-deal-asby.jpg)

2. **A door deal in Åsby.** The pack gives iron, cloth and small wares worth 85 at town worth, plus a premium of 15. The house
   gives 3 butter and 5 hides (75) and owes 25 until the autumn round. Standing rises, the peddler tells the news, and he sleeps
   there.

<img src="img/3-phone-town-credit.jpg" alt="Stocking up in town, on the phone" width="300">

3. **Stocking up in town, on the phone.** The town's stock: bloom 30, cloth 40, needles and knives 5, salt 20 (heavy). The sled's
   load, and the debt to Lillåker's merchant, due on spring day 1.

## The economic model

Peddling pays only in winter, only with a sled, and mostly in the far villages. The island carries one peddler.

A household needs about 27 rations' worth of town goods a year (iron, cloth, small wares). It can fetch them itself, which costs
its walk to town and back plus nights away. Or it can buy them at its door for a premium. Through haggling, the peddler keeps
half of what the household saves. So the peddler sells saved walking, gathered from many households into one round.

What a household's own trip costs in winter, in rations: Ullunda 2.9, Ullvi 3.5, Gråvik 3.8, Tranlunda 4.0, Lindsta 7.1, Åsby 9.7,
Stensta 14.2, Hallvik 15.0. The near villages pay a premium of 5 to 7%; Stensta and Hallvik pay 26 to 28%.

| One round | Doors served | Game days | Net (rations) | Net per game day |
| --- | --- | --- | --- | --- |
| Winter, back pack (30) | 18.5 | 10.5 | −4 | −0.4 |
| Winter, sled (90) | 23.5 | 10.5 | +13 | +1.3 |
| Winter, back pack, carrying salt too | 12.5 | 10.5 | −15 | −1.4 |
| Autumn, back pack | 18.5 | 13 | −3 | −0.2 |
| Summer, back pack | 18.5 | 13 | −4 | −0.3 |

The net is counted after the peddler's own time on the road is valued at the season's rate. The +1.3 a game day comes on top of
the 1.8 that a winter game day of farm work gives. With two peddlers sharing the same doors, each nets −7 a round.

Ten years of standing and landsköp (200 seeded runs; a year is a winter sled round and an autumn back-pack round; in the villages
within 10 hours of the town, the alderman seizes the pack with chance q0 × (1 − standing)):

| How the peddler deals | No ban | Ban, q0 0.15 | Ban, q0 0.4 | Standing after 10 years |
| --- | --- | --- | --- | --- |
| Fair (keeps 40% of the saving) | +24 | +5 | −36 | 0.95 |
| Haggled (50%) | +50 | +30 | −12 | 0.95 |
| Greedy (90%) | +4 | −24 | −108 | 0.04 |
| Fair, skips the banning villages | +41 | +41 | +41 | 0.95 |

Greed ruins the route. A good year is about +50 rations, roughly 28% of a household's yearly food. The stock for one round is worth
about 317 rations, so nobody peddles without credit.

## How it fits the game

Peddling is the walk to a door (VB-770, designed, not built), repeated along a route by a pawn carrying goods to resell.

- **Fair trade with haggling (PR #713).** A door deal is the fair's swap: whole quanta, haggled, the residual booked as goodwill.
  Trade partners become the route's hosts. The one misfit is valuation: the fair values a good by the taker's need, and a
  peddler does not need five hides.
- **Off-map trade goes through a town.** The peddler carries the town's imports the last miles to the far doors and brings
  butter and hides back to the town. It strengthens the town's loop instead of going round it.
- **The player is a pawn.** Peddling is a winter round any household can plan, taken by an unplayed head by its own estimate of
  the round's net against winter work. Entry stops by itself once a second peddler would lose.

| Piece of the role | Carried by |
| --- | --- |
| Dealing at a door | Walk to a door (VB-770), fair swap, haggling |
| Nights on the road | Journeys and lodging (kin, then a partner) |
| Winter route over the ice | Winter walking table (VB-808) |
| Sled load | TRAVEL.hand 90 |
| Stock on credit, customers paying later | Obligations (slice 5) |
| Standing with a village | Pawns' opinions and goodwill, read as a label |
| Landsköp | The design's "Town against country" skeleton, as a practice |
| News carried | Stories (slice 7) |

## What the game lacks for it

1. **A worth for goods held to resell**: the holder's estimate of what a good will fetch, from its own past deals. This is the
   line the 1442 law drew. Without it no pawn trades for others: peddler, boatman or merchant.
2. **The walk to a door (VB-770).**
3. **Capital through credit**: a town household lends the stock as an obligation due in spring.
4. **A round as a plan task**: stock up, a chain of stops with a night at each, and home, planned once by the head.
5. **The landsköp custom**, if wanted.

## Contrastive analysis

The peddler is the only channel that brings light town goods to far doors in the dead season.

| | Own walk to town | Fair at the gathering | Walk to a door (VB-770) | Boat-load at a landing (VB-1984) | Peddler |
| --- | --- | --- | --- | --- | --- |
| Who walks | The buyer | Both, to the green | The buyer | The boat's head, a short carry | The seller, to many buyers |
| When | Any time; cheapest in winter | Gathering days | Any day | When a boat comes | Winter (ice, sled), after harvest |
| Reach | Any distance, at the buyer's cost | Under 12 h from the host | A day there and back | Near the landing | Far villages first |
| Goods | Anything | Each household's margin | A good one cannot make | Bulk: grain, salt, fish, firewood | Light, dear goods |
| Who bears the cost | The buyer | Shared | The buyer | The buyer | Split by haggling |
| Exposure to landsköp | None | None (fairs were legal) | Some | Some | Most |
| New rule needed | None | None | VB-770 | VB-1984 | Resale worth, credit, a round |

| | Farming household | Peddler |
| --- | --- | --- |
| Rhythm | The land year | A farming year with a winter round on top |
| What the player decides | Fields, who works what | Which villages, what to carry, how hard to bargain, whom to trust with credit |
| Main risk | Weather, hunger | Debt, a seized pack, a lost reputation |
| What grows | Land, herds, heirs | A route: hosts, partners, standing, which an heir can take on |
| Where it leads | More farms, a stronger line | A shop or a merchant house in the town |

**Medieval against borrowed.** The legal frame is medieval. The figure of the peddler with a fixed route, credit and two trips a
year is from the 1600s to the 1800s. The mock puts the later figure in the medieval legal frame, so in the period a peddler would be
breaking the town's privilege, and that risk is what the game plays on.

**Player against unplayed pawn.** The mechanics are the same for both. The player may choose a greedy price and lose the route;
an unplayed head, acting on its own estimate, drifts to the haggled middle.

## Assumptions

Each is a parameter in `ASSUME` in `peddler_sim.py`; the model is good to a factor of two at best.

- Lillåker plays the town; the peddler lives in Tranlunda.
- A household's yearly town basket: iron 12, cloth 10, small wares 5 rations' worth; salt (10) reaches the villages by boat and fair.
- An hour of a farmer's time: 0.15 rations in winter, 0.25 in autumn, 0.375 in summer; a night's lodging 1 ration.
- Two visits a year; a stranger is met by half the doors; the peddler keeps half the household's saving.

## Questions for Kim

P is the suggested answer.

1. When does landsköp apply: from the start, only once a town exists as a custom of the villages near it (P), or never?
2. Should a good held to resell get its own worth, the holder's estimate of what it will fetch? (P: yes)
3. Is peddling a seasonal round any household can plan, with "peddler" a label (P), or a full-time occupation?
4. May a winter sled carry 90, the hand cart's load?
5. Should a town household lend the stock as an obligation due in spring? (P: yes)
