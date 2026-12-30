<!-- design.md, section 3: read with the rest by  node tools/doc.js design.md "Time and calendar"  (the core and docs/design/ are one document) -->
<script defer src="../design-page.js"></script>
[Design index](../../design.md#sections-2-to-17) · ← [2. World, climate and travel](02-world-climate-and-travel.md) · [4. People, households and family records](04-people-households-and-family-records.md) →

## 3. Time and calendar

A game year has 4 game seasons of 12 game days, so one game day stands for a real week; at 1× a day lasts 48 seconds and a year about 38 minutes. What this compression means for play is section 1, The core loop. Its units are on two scales, the game's and the real: see Two scales of time, below.

| Aspect | Design | Status |
| --- | --- | --- |
| Calendar | 4 game seasons × 12 game days = 48 game days a game year (Two scales of time) | Built |
| The year as shown | The calendar the player sees starts at winter II, and so does a run unless the map editor sets another week. That is the fifth game day of winter: the year opens in the slack before the spring sowing | Decided, 29 Nov (Kim) |
| Game weeks | A game week is 4 game days, a third of a game season, and stands for a real month (Two scales of time, above). It is the grain at which a plan's fit is judged (The levy and own hours, The labour budget); the game day is the grain at which hours are allotted | Decided, 27 Nov (Kim) |
| Day length | 48 s at 1×, slow enough that walking reads as walking (at 8 tiles an hour a pawn crosses 4 tiles a second at 1×, a game hour lasting 2 s: brisk; Kim, 12 Nov) | Built |
| Speeds | Pause, 1×, 5×, 10×, 30×, uncapped (backlog VB-084) | Agreed (to 10×), Decided (30× and uncapped, 30 Oct; 5×, 30 Dec) |
| Uncapped speed | "Uncapped" runs the simulation as fast as the computer allows | Decided, 30 Oct |
| Running in the background | An option lets the simulation keep running while the game's tab or window is not in focus (backlog VB-084) | Decided, 30 Oct |
| Short nights | The dark part of the day is shorter than a real night, and pawns need less sleep, so more of each day is active; nights are not interesting to watch, and this speeds up play | Decided, 30 Oct |
| Daily rhythm | Work from 6:00 to 18:00, home by evening, indoors at night. Kim kept this over a fixed night with work from sunrise to sunset, when merging the two lines of design (30 Oct) | Decided, 30 Oct |
| Setting out | The households set out to work between 6:00 and 6:24, a fifth of them every 6 minutes, so that the whole archipelago does not leave home in one step. The turns go round each day: a household leaves first one day in five, and last one day in five. A played household planned by hand sets out at 6:00 | Decided, 30 Dec |
| Night and sleep | Dark for about 6 hours at the equinoxes (22:00 to 4:00), from about 4 hours at midsummer to 8 at midwinter; pawns sleep in the dark (backlog VB-105) | Decided, 30 Oct |
| Twilight | Dusk and dawn of 2 hours each; pawns sleep about 6 hours. The dark lasts 6 − 2 × cos(2π (doy − 15) / 48) hours, centred on 1:00 (backlog VB-105) | Built, 30 Oct |
| Yearly round | Sowing in spring; haymaking in summer; harvest in early autumn; village meetings and the year's reckoning on autumn day 10; the gathering of villages and its fair after the harvest (Decided, 10 Nov), on winter days 1 to 3 (see The gathering) | Built |
| Stall period | Animals stand in the byre from about autumn day 9 to spring day 5, 21 of 48 days (see Animals) | Built |
| Pace of play | A year takes about 38 minutes at 1× and about 4 at 10× | Agreed, trade-off noted |

**Growth and time conflict.** Frontier populations with open land grew close to 3% a year from births. From 10 to 1,000 takes about 150 years, 5–6 generations, or roughly 10 hours at 10×. The game is meant to be slow: 40 hours or more to reach full population is fine, with growth from births and, in a later stage, very limited immigration by boat (Decided). The target is at least 1% a year in the long term (Decided, 12 Nov; Balance loops and targets, Growth); at exactly 1%, 10 to 1,000 takes about 460 years, about 29 hours at 10×, so a run of the intended length rests on growth nearer 2 to 3%, or on a scenario that starts larger.

**Run length.** A single run should last 40–80 hours (Decided). At about 38 minutes a year, 150 years is about 95 hours at 1×, so a run would mostly play between 1× and 3×.

### Two scales of time (Kim, 27 November 2026; Decided)

The game has its own calendar, and each of its units stands for a larger real
unit. The two are easily confused, so a text that names a unit of time says which scale it means: **game day**, **game week**,
**game season**, **game year** for the game's calendar; **real week**, **real month** and so on for what they stand for. A bare
"day" in this design is a game day; a bare "week" or "month" is ambiguous and is not written.

| Game unit | Made of | Stands for (real life) |
| --- | --- | --- |
| 1 game day | 12 working hours (6:00 to 18:00) and a night; 48 seconds at 1× | 1 real week (7 real days) |
| 1 game week | 4 game days | 1 real month (4 real weeks) |
| 1 game season | 3 game weeks = 12 game days | 1 real season (3 real months) |
| 1 game year | 4 game seasons = 12 game weeks = 48 game days | 1 real year (12 real months) |

The real scale is the one used here: a week of 7 days, a month of 4 weeks, a season of 3 months, a year of 4 seasons (so 48 real
weeks; the calendar's 52 are rounded away). There is **no game month**: the game's unit between the day and the season is the game
week, which stands for a real month. Hours are the game clock's (6:00 to 18:00 on a game day) and are
not converted to the real scale. How a game hour's work, a trip's load and a ration read in real terms is in section 2, Units and scales. Examples: "spring day 7" is game day 7 of the game season spring, in its second game week; the labour budget's
breakdown is by game week (The labour budget); "six days ahead" on the page is six game days, a game week and a half.

[Design index](../../design.md#sections-2-to-17) · ← [2. World, climate and travel](02-world-climate-and-travel.md) · [4. People, households and family records](04-people-households-and-family-records.md) →
