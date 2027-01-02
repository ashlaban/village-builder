# Village builder: game design snapshot v0.4

<script defer src="docs/design-page.js"></script>

Nov 3, 2026 · @Kim

## Status of this snapshot

Version 0.4 begins on 3 November 2026, when `docs/architecture/target-v2.md` became the architecture reference and Kim chose to grow the game
in vertical slices (`docs/slices.md`). It is a skeleton: every point of version 0.3 is carried over with its status, in a new order of
sections, and Kim's decisions of 3 November are added. Points those decisions change are marked **Under revision**, with the slice whose
plan task rewrites them; until then they stand as written. Sections marked "to be written" are filled in by that slice's plan. It is a
reference for later work, not the truth: where it and the game differ, either may be wrong, and any point can be reopened.

**25 November 2026.** Kim's decisions on how work is planned are in sections 7, 9 and 15 (`docs/plans/four-scales/README.md`); the arch `plans` builds them, and `docs/plans/four-scales/as-built-notes.md` keeps what the code does until each lands.

Each version is its own document and is left unchanged once a newer one exists: version 0.3 is `docs/design-v0.3.md`.

Implementation details (rendering, code structure, performance) are left out: the architecture is target-v2, and the budget and the rules
for cost are in `docs/cost.md` and `AGENTS.md`. Numbers are design targets or starting values to tune, not fixed values.

| Label | Meaning |
| --- | --- |
| Decided | Stated by Kim |
| Agreed | Proposed in planning and accepted, or adopted without objection |
| Proposed | Suggested, not yet accepted |
| Open | Not decided |
| Under revision | Decided or Agreed, but changed by a later decision; it stands as written until the named slice's plan rewrites it |
| Built | Describes the game as built, accepted without Kim's word; not a decision, and open to one |

**Where version 0.3's sections went.**

| v0.3 | v0.4 |
| --- | --- |
| Vision and scope | 1, with the player role replaced and four rows added; and The game, in Kim's terms |
| World and scale; Weather, seasons and daylight | 2, as subsections |
| Time and calendar | 3 |
| People, households and family records | 4 |
| Economy and jobs: its opening line, Jobs, owners and roles | 7 |
| Economy and jobs: Goods and the farming year, Long work and processing, Known gaps | 8 |
| Land and ecology | 6, except Worn paths, which is in 2 |
| Animals | 8, as a subsection |
| Settlements and look | 11 |
| Customs and culture | 10 |
| Inheritance and expansion | 5 |
| Claims, ownership and territory | 6, as a subsection |
| Starting scenarios | 14 |
| Commands, time steps and views | 15 |
| Open questions and proposals | 16 |
| Change log | `docs/design-changelog.md` |

New in v0.4: section 9 (Exchange, goodwill and obligations), 12 (Institutions and the world beyond), 13 (Balance loops and targets), and
the subsections "to be written" in 2, 4, 5, 6, 8, 10 and 11.

## 1. Vision and scope

A village builder on a generated hex archipelago, played at the level of individual pawns with family histories, for about 1,000 living pawns on a medium map.

| Aspect | Design | Status |
| --- | --- | --- |
| Genre | Village builder and colony simulation; pawns plan their own work | Decided |
| Population | About 1,000 living pawns on a medium map is the reference for the late game and its budget; a large map may reach about 2,000, at half the speed. Every pawn is individually represented; balance loops, not a cap, hold the number (see Balance loops and targets) | Decided, 3 Nov |
| Setting | Medieval Nordic peasant society, with inspiration from medieval Sweden. Swedish and continental customs may be mixed: history is the source of systems and of their plausibility, and where the two part, engaging play decides. The founders scenario is a frontier settlement, growing faster than a settled medieval society would; other starting scenarios begin elsewhere. The period is Sweden 1100 to 1500, borrowing freely from other periods and from the continent (Game mechanics) | Decided; mixing, and the frontier, Decided 9 Nov (Kim, gameplay review); the period, Decided 27 Nov (Kim) |
| Look | Naturalistic, painterly hex terrain; medieval Swedish farmsteads | Decided |
| Society | Families, inheritance and customs that shift over generations | Decided |
| Pace | A game about incremental progress; one run lasts 40–80 hours | Decided |
| Start | Several starting scenarios; by default the founders arrive to almost unprepared land and spend the first year making fields and meadows | Decided |
| Player role | The player inhabits one pawn as its source of commands (Commands, direct control) and lives a life the game does not prescribe: works and marries, inherits or leaves, takes service, clears land, argues at the meeting with the pawn's standing, and later learns a craft, trades at the fair, joins the Church or moves to a town. The pawn keeps its needs and the rules every pawn has, and the world goes on without the player. The player is the line, not the person or the farm (Kim, 17 and 18 Nov, VB-1121): when its pawn dies, and only then, the player goes on as the pawn's successor by its village's inheritance customs (Which pawn); with none the game ends. There is no fixed score: the player picks ambitions (hold three farms, change a custom, found a village, become a master household, leave service and hold land), and the chronicle shows their progress; the line's standing over time is one of them. The player should be able to influence the world a lot, through all the systems. The player steers what its pawn does, and through the pawn's position whatever that position commands: as head of a household it directs the household itself (where the next field is made, what the season's work is, whom its children marry), as any holder does but by the player's choice (see The player and what they see). Slice 2 (backlog VB-079) plans it | Decided, 3 Nov; its ambitions postponed, 7 Nov, and un-postponed as its pawn's aims, 25 Nov (see Ambitions); steering by position, 9 Nov |
| Which pawn | At the start, any living pawn, a child too, chosen on the game itself once the land is raised (Starting a game, in The player, commands and views); each scenario suggests one (a holder in founders and heirs). One rule of who may be played, wherever the player takes a pawn. In life nothing changes whom the player plays: a pawn whose farm passes on in its lifetime is played on, retired. At its death the player goes on as its successor: the first of its line by its village's inheritance customs (who can inherit, which child, a daughter's place), worked out beforehand and shown on the played pawn's sheet, not chosen from a list; for any pawn, landed or not. The line, not the holding: the widow's right to the farm does not make her the successor, and a successor's own farm, its refusal of the inheritance or its being passed over for the holding do not unmake it. A child successor is played as a child. The line reaches as far as a farm's ranking does (descendants to four generations, siblings and theirs, the parents' siblings and theirs); with no one of it alive the game ends, the break is recorded and the end-game summary is shown | Decided, 17 and 18 Nov (Kim; VB-1121; was, 3 Nov: the player chose among kin, household and close ties, the heir first, else any adult) |
| Ambitions | Read from the state and the record of events; they grant nothing. Postponed (Kim, 7 Nov): the idea came from an agent and is tentative; it is designed late, since nothing else depends on it, and slice 2 builds none. **Un-postponed, 25 Nov (Kim):** a player's ambitions are its pawn's aims, one structure for every pawn (Every act is a pawn's). An aim is a step of the year in the pawn's plan, with a `by` that may lie years ahead and, where it saves, a reserve that the feast, the gift's allowance and a lender's spare leave alone as they leave the seed. The kinds of aim and how they become work are section 7, Aims and personal goods; a broader alternative set, with the land market and the handover, is kept in `docs/ideas/aims2/` (`docs/review-growth-2026-11-25.md`, priority 3) | Decided, 3 Nov; postponed, 7 Nov; un-postponed as pawns' aims, Decided, 25 Nov (Kim); the set and the reserve Proposed; designed, not scheduled |
| A generation | A house may rise over two or three generations and lose it in one, as the free farmers' houses did. What a farm gains passes with it to the heir (land bought or cleared, the herd, things of worth, claims on others, a name) and is held back each generation by what the handover pays out (the siblings' shares counted on all of the farm's wealth, a daughter's dowry), by a poor heir, by dearth forcing sales and by the kin's right to land (Land and rights). Standing, goodwill and skill keep their decay, and the office stays a life's: an heir follows only where a village's practice of choosing says so. The farm, not the family, is what persists: the heir keeps it, the younger children go to service, a plot or new land, and the player, following the successor, rides the farm's line. How closely an heir's wealth rank follows its parent's at the same age is reported by village and culture beside the elite band, with no target (An elite is what the rules leave over). Reasoning: `docs/review-growth-2026-11-25.md`, section 8 | Decided, 25 Nov (Kim: a house rises over generations, held back each generation); the brakes as listed, Proposed |
| Scale of society | A society at five scales: the pawn, the household, the settlement (village, market place, town), the region of the archipelago, and the world beyond it, which stays abstract (ships, the Church, the Crown, migrants, news) until its people arrive and become pawns. Towns, institutions and markets grow out of the villages along the phases of the cities review (`docs/review-cities.md`) | Decided, 3 Nov |
| What a pawn knows | All is known to all for now, fathers included. Those who decide read through an actor view, a seam that filters nothing until stories arrive (slice 7); knowledge with a source is Open (see Open questions) | Decided, 30 Oct; kept 3 Nov |

### The game, in Kim's terms (3 November 2026)

Kim's description of the game in the architecture conversation of 3 November (`docs/architecture/target-v2.md`); Decided as aims. The
slices of `docs/slices.md` build towards them, and the sections below say how far each is designed.

- **Society and economy.** Several strata: an agricultural base supports town life and a specialised economy, with a land-owning elite on
  top. Many systems balance themselves, and tuning the game means tuning their balance points (peasant fertility held in check by taxation and
  by higher death rates in crowded towns). Social hierarchy grows from a few founding homesteads; homesteads, families and households are
  distinct. An alderman can gather wealth and standing, collect a debt in land, pay for a mill, and become the first level of landed elite.
- **Exchange.** Goods are exchanged for goods and decaying goodwill; elites and merchants use currency once it exists. Markets arise between
  villages and can grow into towns; a region holds a town or city and its villages, about two cities a map; alehouses mix villages.
- **Culture.** Values are held by individuals, by institutions (the Church) and by social bodies (a village, a city, a court). Inheritance
  (patri-, matri- or mixed) and marriage rules differ between villages.
- **World and work.** An island world, where terrain and water separate cultures; boats are few early (fishermen) and more common later
  (merchants). Late in the game there is limited contact with an abstract outside world: a port draws merchant ships that sell exotic goods
  and buy in bulk; diplomats and a few immigrants arrive. Resources come in subtypes (granite and marble are both stone; cow's and sheep's
  milk), extracted and refined through work; pawns plan simply, and specialised roles such as miller and baker emerge. Pawns track relations,
  stats and skills.
- **Inspiration.** The acoup blog (Bret Devereaux), especially "Bread, How Did They Make It?", "Clothing, How Did They Make It?" and "Life,
  Work, Death and the Peasant".

### The core loop (Kim, 26 November 2026)

Decided (Kim, 27 November). It says what the planning is about; the sections below and the page are read against it.

**The day is short and the work is long.** A game day stands for a real week and passes in under a minute at 1×. A field takes
several days to break, a harvest several more to reap, a cottage most of a season. Every evening the pawn walks home,
eats and sleeps; every morning it walks out again. So a day's end is a stitch in the work, not a seam: work is cut and taken up
as a matter of course (Progress lives in the world), and where a pawn stands when the light goes hardly matters.

What the player weighs is therefore not the path through a day but the share of the days: which work gets the household's few
days, in what order, by whose hands, so that each is done before its window closes: the sowing before the season turns, the hay
before the rain, firewood and a roof before the frost. The game is a steward's, not a dispatcher's. Its currency is days and
hands against windows, read through a pawn's uncertain estimate (The future is someone's estimate), and its skill is knowing what
to leave undone.

The numbers behind it: 12 game days a season, in three game weeks of 4 (section 3, Two scales of time); work from 6:00 to 18:00, home by evening; a walk of 8 tiles an hour on meadow, so a
field a few tiles off costs minutes of the day; a new field 60 work hours to break before 120 of tilling by hand or 24 with oxen, barley 60 to reap,
a cottage 120. What follows for the page: the days ahead are the main planning surface, each piece of work in days
against its window; today is what is happening and why, not where planning is done; no paths are drawn on the land, a walk being
part of its work; a cut is ordinary and marked only when something is lost by it; and leaving work undone is an act like adding
it, with its cost shown.

### The level of abstraction (Kim, 2 January 2027)

Decided (Kim, 2 January). One **game-day** is a typical day that stands for one **real-week**. The game follows every person and measures
their life in real-weeks. Anything new is read against these rules:

- **Everyday things** (a meal, the walk to the field) are shown once a game-day and stand for all of their kind in that real-week: right in
  amount over a game-year, not in number.
- **A repeated event** is held once and stands for its whole group: the rite, held once in a game-season, stands for the weekly rites of that
  real-season. Whoever misses it misses the group, for now: a matter of difficulty, to be tuned.
- **Short things** are gathered so that the real time adds up. An example, not a decision about colds: if people had five colds of three
  real-days in a real-year, that would be one cold of two game-days in a game-year. What comes to less than a game-day in a game-year is
  gathered over several game-years.
- **Long or rare events** keep their real frequency and their real length, one real-week to a game-day: a broken leg of eight real-weeks
  lasts eight game-days, and is as rare as in real life.
- **The smallest thing planned** is one person's game-day, and the smallest body is the person: no body parts.

### Principles for decisions (Kim, 12 and 14 November 2026; extended 24 November)

Decided, in a discussion of the open questions and a revision two days later. They say how a question is answered when the sections
below do not; `AGENTS.md`, Deciding without Kim, sets the escalation and reporting procedure. The principles review of 24 November
added the first principle, as an umbrella over five of the others, and four more, and resolved where the principles disagreed
(`QUESTION_ARCHIVE.md`, Archived 24 November 2026; `docs/review-principles-2026-11-24/synthesis.md`). A principle is cited by its
name (`docs/principles-concordance.md`).

- **The simulation has no hand of its own** (Kim, 24 November). The simulation supplies nature and chance: weather, growth, birth,
  death, spoilage, a find. It never moves a thing, does an act, knows ahead, judges or aims: each of those is some pawn's, with what
  that pawn has and can know. Five principles below are its cases: Nothing teleports (it moves nothing), Every act is a pawn's (it
  does no act), The future is someone's estimate (it knows nothing ahead), A wait is the thing waited for (it judges nothing), and
  Mechanisms, not prescriptions with An elite is what the rules leave over (it aims at nothing). Of a new line of code, ask whose
  hand it is: a pawn's, nature's or chance's.

- **Nothing teleports.** The one hard rule. Goods, animals and people change place only by being carried, carted, led, shipped or
  walked, by someone who makes the journey, and nothing appears or vanishes but by a process that makes or uses it: water is fetched
  from the well, hay from the meadow. A farmstead is one place; a pawn working away from it carries its meal. Rights and knowledge are
  exempt, since following every fact through the world is not computable: ownership, obligations, goodwill and news move at once, so a
  gift, a share or a loan changes owner where it lies and waits to be fetched. The world a scenario starts with is placed, not
  carried. Where the sections below still move goods or animals at once (help in hunger, shares, handing on, a new household's start),
  the rule stands over them. No task adds a teleport, however small or temporary; one found in the code is recorded under the
  collection procedure in `AGENTS.md`, Surfacing. **Title moves at once; custody moves by a journey** (Kim, 24 November): whoever
  uses a good must have it in reach, not merely own it. A stake or a share is title to goods in a named store; it stays there when
  its holder moves or dies, and passes at once to whoever inherits it.
- **Nothing is left to no one** (Kim, 24 November). A party (a pawn, a household, a village, a plan) ends only as the last step of a
  process that passes on or ends each thing in its keeping, each right it holds and each obligation it owes or is owed. A body exists
  from its first holding, obligation or agent to its last: a household that has died out stands as an estate, with no members,
  until its goods have gone by a process (inherited, fetched, rotted where they lie), and what remains passes with the farm to
  whoever takes it.
- **Hunger presses, the feast binds.** Shortage drives help, loans and land passing, and through them the landed class; help still
  books goodwill. What drives the goodwill economy is plenty: at a feast a household turns its surplus into goodwill and standing. A
  household may fail; the design does not aim for every household to be fed.
- **The island grows without the player.** The island as a whole must grow reliably with nobody steering it: at least 1% a year in the
  median seed (annualized over the run). At least three quarters of seeds end above their start and at most one eighth below half. A shrinking median is a collapse. Apply these targets to populous while land is free. See Balance loops and targets, Growth.
- **Parameters, not patches.** What balance depends on is a named parameter with a meaning in the physical world or in a gameplay
  system. The first value is seldom the best: a task may experiment a little to find a good parameterisation, of new parameters and
  existing ones. The game as a whole is tuned in runs Kim starts, over many parameters together, for gameplay balance. A collapse may be tuned away.
- **Mechanisms, not prescriptions.** History is preferred, within reason, and the game must be fun; where history and play part, play
  decides. A historical pattern is reached by modelling what produced it, never by setting it: women's age at marriage held
  population in check, so the design models what makes a couple wait (a holding to marry onto, years in service, a portion to save),
  not the age allowed. Hard limits are for physical facts.
- **Customs may prescribe.** Customs and their defaults are grounded in history. A custom may set a rule (a culture's least age to
  marry): it is a rule the pawns hold, which differs between villages and can change, not a rule of the simulation. Customs may be
  added freely for now; a later review will look for a smaller set with the same effects.
- **Place matters.** The game favours settlements that specialise where the land suits it (a mining village, a farming one, a fishing
  one) and trade between them: over land, by river, and late in the game by sea. The cost of carrying is what makes a route worth
  having. It is enough that the mechanics reward this; an island with no player is not held to a target for it.
- **Detail where it is a decision.** Quantities and logistics are grounded in history, and the kinds modelled are those that give the
  head or the player a decision: key kinds, not every kind, as with the crops (Crops and rotations).
- **The future is someone's estimate** (Kim, 15 November). What the player is shown of what will happen (when a task ends, whether a
  store will last, what help a neighbour wants) is the estimate of a pawn, by that pawn's judgement, never the simulation's own
  knowledge; what has happened is shown as it was (section 7, The estimate and The timetable). Decisions too (Kim, 24 November): no
  decision reads a draw before it falls or a quantity not yet realised (the year's frost); all of the present and the past is known
  to all, for now, and nothing of the future is.
- **Like is shown alike, and pictures before words** (Kim, 16 November). Every thing of one kind (a level, a store, a trait, a
  person's row, a link) has one presentation, used wherever it appears, with any exception justified in the task. Design for mobile first; the desktop has an interface of its own, based on it (Kim, 4 December). Presentation favours
  clear, indicative icons, and images and graphs where they apply, before text; a level is shown on a meter, the same meter
  everywhere (its scales are under review with Kim: VB-665). Traits are not hidden information: they are shown as icons.
- **Practice before institution** (Kim, 16 November). A venue, an office or a good the design names before the institution that
  keeps it exists is built as the practice that produced it, which the institution later takes over: the ale evening before the
  town's alehouse, the rite before the Church's service.
- **A wait is the thing waited for** (Kim, 16 November). No rule holds a pawn back by a chance or a count of years alone: what
  makes it wait is modelled (a holding to marry onto, a portion to save), and the wait is what that takes. A judgement is never a
  die (Kim, 24 November): chance is for what nobody decides (weather, a birth, a death, a find); a pawn's yes or no is a threshold
  on what it weighs, never a draw and never a count of years.
- **A label is read, never a switch** (Kim, 16 November). A place's or a person's name for what it is (market place, town, smith,
  landed) is read from what people do and feeds no rule; a label gets a cut point only where a measure falls into two groups, else
  the measure is shown and no word is put on it. A rule reads the measure, never the name (Kim, 24 November): class too is shown, with
  hysteresis, and feeds no rule; a rule that wants what the name stood for reads the measure behind it (income from others against
  need, not "elite"). Practice before institution is the same rule in time.
- **What does not wear needs a way out** (Kim, 16 November). A good that does not wear leaves play by a process: given, buried,
  lost with its keeper's knowledge.
- **A made good is graded, a built thing is not** (Kim, 16 November; with the grades of workmanship, section 8, The metals and
  the stones).
- **An elite is what the rules leave over, not a quota.** No road, office or class is given a share or a count to reach. A plan
    sizes each claim (a rent, a keep, a due) against a household's need, and the wrap-up reports who became elite and by what. The
    split of 600 farming, 325 town and craft and 75 elite in 1,000 (Balance loops and targets) is a band, observed and reported, never
    steered toward and never asserted by a hard check (Kim, 24 November).
- **Every act is a pawn's** (Kim, 16 November). An act is done by a pawn who chose it, through a verb whose check holds for any
    pawn alike. A household, a village or the calendar never acts: a household's head does; a village's meeting first elects an
    alderman, who carries out what the meeting decided. The player has what its pawn has, no more and no less: the same verbs and the
    same checks for every pawn, and a new verb widens the game for both; a pawn's own chooser may weigh fewer of them to keep its cost
    down (Kim, 24 November). State too: whatever state the played pawn has, every pawn has, and `st.player` holds only the frame (who
    is played, the view). The unplayed head chooses as well as its cost allows: the player's edge is foresight and attention, not a
    head made weaker on purpose (Kim, 24 November). Natural processes need no pawn (birth, death, growth, spoilage, an animal
    eating); debug verbs are the world's, not a pawn's.
- **Acts are on offer; goals are the planner's** (Kim, 27 November). A verb is never withheld because a store meets a goal or a
  season's target: felling may be planned on any tile whose trees the household may fell, and cutting firewood whenever timber that no
  project has reserved is at hand, in any season. What limits an act is the world and its rights (no trees, out of reach, another's,
  reserved), never a goal. Keeping the household through the winter is its head's planning, the player's or an unplayed head's own
  rule, made with the same acts (Every act is a pawn's).
- **Whoever cannot keep itself is someone's charge** (Kim, 24 November). A child too young to keep itself, or a pawn bedridden, has a
  named living minder: an obligation, which passes at once like any right and, at the minder's death, by Nothing is left to no one.
  A minder may still leave; leaving costs what it costs the dependant, and the minder weighs that. No verb's check forbids it.
- **One quantity, one reckoning** (Kim, 24 November). A quantity has one unit, one scale and one function that reckons it; a bound
  is kept in the unit it was argued in. An estimate is reckoned by the same function as the doing, from what the estimator knows,
  so the two differ only by what it cannot know. Target-v2's principles 2, 12 and 13 are its cases in the code, and Like is shown
  alike its case on the page.
- **What can be undone costs something to undo** (Kim, 24 November). A choice a pawn can reverse (keep a field or let it go, hold a
  custom or return, move or stay) is held by the cost of reversing it, which the chooser weighs. Only where the world charges no such
  cost is a named dead band added.
- **No pawn decides entirely for itself** (Kim, 25 November). A pawn's hours are held in layers by the bodies it belongs to (its
  household, its village, a creditor, later an estate), each by a levy, a concrete claim on its labour (section 7, The levy and own
  hours; section 9, Outer levies); what is left are its own hours, and its own plans run in them. Either side may break a levy, at a
  cost the society charges (goodwill now, cases later); a pawn that wants more of its hours asks, earns or breaks, and is answered.
- **References.** Founders is the reference for the early game, populous for the late game (many pawns). Report heirs without a target.

## Sections 2 to 17

Sections 2 to 17 are in `docs/design/`, a file a section, unchanged in their headings; with this file they are one document. Read a section with `node tools/doc.js design.md "Section"`, which reads them all together (Kim, 4 December 2026: a lean core).

Principles and section 1 are above in this file. [Change log](docs/design-changelog.md).

- 2. World, climate and travel: [`docs/design/02-world-climate-and-travel.md`](docs/design/02-world-climate-and-travel.md)
- 3. Time and calendar: [`docs/design/03-time-and-calendar.md`](docs/design/03-time-and-calendar.md)
- 4. People, households and family records: [`docs/design/04-people-households-and-family-records.md`](docs/design/04-people-households-and-family-records.md)
- 5. Inheritance, expansion and other bodies: [`docs/design/05-inheritance-expansion-and-other-bodies.md`](docs/design/05-inheritance-expansion-and-other-bodies.md)
- 6. Land, ecology and rights: [`docs/design/06-land-ecology-and-rights.md`](docs/design/06-land-ecology-and-rights.md)
- 7. Work: opportunities, plans and tasks: [`docs/design/07-work-opportunities-plans-and-tasks.md`](docs/design/07-work-opportunities-plans-and-tasks.md)
- 8. Goods, production and animals: [`docs/design/08-goods-production-and-animals.md`](docs/design/08-goods-production-and-animals.md)
- 9. Exchange, goodwill and obligations: [`docs/design/09-exchange-goodwill-and-obligations.md`](docs/design/09-exchange-goodwill-and-obligations.md)
- 10. Customs and culture: [`docs/design/10-customs-and-culture.md`](docs/design/10-customs-and-culture.md)
- 11. Settlements, towns and regions: [`docs/design/11-settlements-towns-and-regions.md`](docs/design/11-settlements-towns-and-regions.md)
- 12. Institutions and the world beyond: [`docs/design/12-institutions-and-the-world-beyond.md`](docs/design/12-institutions-and-the-world-beyond.md)
- 13. Balance loops and targets: [`docs/design/13-balance-loops-and-targets.md`](docs/design/13-balance-loops-and-targets.md)
- 14. Starting scenarios: [`docs/design/14-starting-scenarios.md`](docs/design/14-starting-scenarios.md)
- 15. The player, commands and views: [`docs/design/15-the-player-commands-and-views.md`](docs/design/15-the-player-commands-and-views.md)
- 16. Open questions and proposals: [`docs/design/16-open-questions-and-proposals.md`](docs/design/16-open-questions-and-proposals.md)
- 17. Game mechanics: [`docs/design/17-game-mechanics.md`](docs/design/17-game-mechanics.md)

## Change log

In `docs/design-changelog.md` (moved 15 November 2026): a change to this document adds its row at the top of the table there.
