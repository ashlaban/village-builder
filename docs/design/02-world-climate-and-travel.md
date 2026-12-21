<!-- design.md, section 2: read with the rest by  node tools/doc.js design.md "World, climate and travel"  (the core and docs/design/ are one document) -->
<script defer src="../design-page.js"></script>
[Design index](../../design.md#sections-2-to-17) · [3. Time and calendar](03-time-and-calendar.md) →

## 2. World, climate and travel

### World and scale

One finite, seeded archipelago of 280 × 200 hex tiles, each about 10–12 m across, so a house is one tile; distances, farmland and time are compressed rather than tiles mixed in size. The one grid is read at two scales, a site and land (Two readings of one grid, below).

| Aspect | Design | Status |
| --- | --- | --- |
| Map | One finite archipelago per seed, regenerable | Decided |
| Tiles | Pointy-top hexes | Decided |
| Terrain | Deep sea, sea, shallows, lakes, sandy shore, meadow, heath, broadleaf forest, pine forest, marsh, hills, mountains, tundra. The island is forested: forest and pine are about half of the land at the median seed, a target, with open meadow under a tenth (The journey scale, below) | Agreed; the forest's share Decided, 15 Nov (Kim), its values Proposed (written by VB-444's plan, 16 Nov; built by VB-780, 23 Nov) |
| Ground | Under the terrain, a layer a tile, for Sweden of 1100 to 1500, borrowing freely from other periods and from the continent. Bedrock on all land: granite (the common ground), limestone, sandstone and slate in provinces, with lenses of marble and soapstone. Deposits on few tiles, as veins: clay in low, damp ground; bog iron in marsh and on lake shores; iron, copper and lead with silver (one ore) in the uplands; tin in granite uplands and granite hills, twice as likely as first laid (Kim, 16 Nov: so that bronze by land trade is possible on most maps; VB-734); gold in the high mountains; peat in marsh; flint in low limestone and on its shores; amber, rare, on sandy shores; a single salt spring in the whole archipelago, a small local source, inland on limestone or sandstone, which flows on. Each island draws which kinds it has, but salt, by tuned chance: an island with everything is uncommon, and islands commonly differ. Salt is one spring in the whole archipelago, on the island the seed picks (VB-1925); a saved world keeps the springs it has. Deposits are finite, counted in loads, and a few sources do not run out (to be weighed when play is balanced). Nothing digs yet (backlog VB-357) | Decided, 11 Nov (the kinds, the layer, chance by island, finite); Decided, 16 Nov (tin); Decided, 27 Nov (Kim: the period; one salt spring in the archipelago); Proposed (the shares and amounts) |
| Mountains | Multi-tile rock relief; no peak glyphs | Decided |
| Rivers | The world has rivers | Decided, 30 Oct |
| River courses | Rivers rise in hills, mountains and marshes and run downhill to a lake or the sea, a few on each large island; brooks are narrow, larger rivers a tile wide; they carry fresh water and fish, drive water mills, and wet the ground along their banks, where hay grows well. Crossing is at fords and, later, bridges | Proposed |
| One drainage | The world has one drainage model, on the generator's fine height grid: erosion, lakes, the valleys' wetness and the rivers all follow it, and a tile drains by the lowest water level among its cells (its valley floor). Water runs as a river from a catchment of 20 tiles of land at the mean rain (about 0.4 km2); a brook (under 40) is waded anywhere, while a stream or a river is crossed at a ford or a bridge. A course that comes beside another river joins it | Decided, Kim, 19 Dec 2026 |
| Tile scale | About 10–12 m per hex, a building plot; one house holds a family | Built |
| Mixed scale | By compression: distance about 15×, farmland about 200× in area, which is the same 15× in length, time compressed (see Time). One grid, two readings: a site about 10 m across, land about 150 m across (Two readings of one grid) | Agreed; the two readings Agreed, 11 Nov (VB-345); land at 150 m Decided, 12 Nov (Kim) |
| Map size | Four sizes: Tiny 120 × 85, Small 180 × 130, Medium 280 × 200 (56,000 tiles, about 20,000 of them land), Large 380 × 270 | Decided |
| Generation screen | The game opens on a screen to set map size, seed and starting scenario, then generates the map; the same seed, size and scenario always give the same world | Decided |
| Regions | Hexagonal patches of radius 7 (169 tiles, centres 13 tiles apart) | Built |
| Walking and terrain | Routes and walking cost by terrain, each ground its own: meadow and fields 1, shore 1.15, heath 1.5, pine forest and hills 3, broadleaf forest 4, marsh 5, mountains 6, tundra closed: rough ground is dear where no way crosses it (Kim, 15 Nov; the values Proposed, twice what each ground cost above meadow on 13 Nov), in the current route search (backlog VB-096). A worn way takes away a share of what the ground costs above meadow (a quarter trodden, three quarters a path, four fifths a lane) and is walked 3%, 10% and 15% faster: a road, which is a path or a lane, through thick forest costs 1.59 or 1.39, so a path is a bad road, half again as slow as open meadow and two and a half times as fast as the wood beside it, and a road over meadow 0.91 or 0.87 (The journey scale, below; VB-439; `TERRAIN` and `PATHS` in `src/sim/rules.js`). A step is also slowed by its slope, by Tobler's hiking function (Tobler 1993) made symmetric around the flat: its terrain cost is multiplied by exp(3.5 × S), S the slope, 2 for each unit of elevation between its two tiles (elevation runs 0 to 1 over the land; the heightmap is far steeper than ground, so the scale was set where the median step cost what it did, 1.5, and then raised a little, VB-439), at most 6, the same up and down, so routes keep to flat ground, a slope on hard ground costs in proportion and a ramp is cheaper than a cliff; a worn path does not flatten a slope (VB-271, VB-438; the three numbers are `SLOPE` in `src/sim/rules.js`, to be tuned with the balance). The route is chosen by its time weighed with discomfort (Worn paths, Sharing paths; VB-448), and walked in its time. Routes over regions (HPA\*) only if routes then cost too much (VB-097) | Agreed, 30 Oct; slopes Decided, 10 Nov, by Tobler's function 13 Nov (Kim); each ground's cost, roads and the steeper slope Decided, 13 Nov (Kim); rough ground dear and a path a bad road Decided, 15 Nov (Kim), the costs Proposed (written by VB-444's plan, 16 Nov; built by VB-780, 23 Nov); discomfort in the choice Decided, 16 Nov (Kim), its values Proposed; switched on at weight 1, 29 Nov (Kim) |
| Uses of regions | Overview, territory, simplified simulation off screen, hierarchical pathfinding for 1,000 pawns (HPA\*, Botea, Müller and Schaeffer 2004) | Agreed |

#### Compression

- **Distance:** villages sit 13–15 tiles apart instead of a realistic 100–250 tiles of 10 m (1–3 km); at the land's 150 m they are 2.0–2.3 km apart.
- **Farmland:** a farm has 2–4 field tiles, each standing for about 2 hectares of sown land, about 200 hexes of 10 m (Two readings of one grid), so a farm sows 4 to 8 ha. A medieval household's about 12 ha counted its fallow, meadow and pasture too, which the game holds as other tiles.
- **Rejected alternative:** a separate world map with local maps to enter (as in RimWorld or Dwarf Fortress). It only pays off with hundreds of settlements and breaks continuous scrolling.

#### Two readings of one grid (Agreed, 11 November; VB-345)

A tile is read at one of two scales by what stands on it, and nothing is drawn finer than a hex.

- **A site** is about 10–12 m across: a house, a well, a pawn walking.
- **Land** is about 150 m across, about 1.95 ha a hex: a field, a meadow, a stretch of forest, the way between two villages. It is the 15× of distance applied to area. (Decided, 12 Nov, Kim. Of 100, 150 and 200 m, 150 leaves no quantity off by more than about 2.5 times: the farm's sown land and the villages' spacing fit, and the yield and the hours a hectare run low.)
- **Today's yields against it.** A field nets 75 rations after seed. A game day stands for about a week (7.6 days), so that is about 570 days of an adult's food; at 0.75 to 1 kg of grain a day, 430 to 570 kg net and 570 to 760 kg gross, or about 290 to 390 kg a hectare on 1.95 ha. Medieval grain is usually put at some hundreds of kilograms to a tonne a hectare (the order of magnitude only, from memory: no source was checked for it), so the game's field yields at the low end. Ploughing a field takes 20 hours, where an acre a day would make 1.95 ha about 48: work a hectare runs about 2.4 times fast.
- **Distances agree:** villages 13–15 tiles apart are 2.0–2.3 km apart at the land's scale, inside the realistic 1–3 km. Walking is 8 tiles an hour on meadow, 1.2 km an hour at this scale (Decided, 15 Nov, Kim; `SPEED`): the neighbouring village is 2.5 to 3 hours away, a field beside the house up to half an hour, the village's wood an hour and a half as the crow flies and two and a half by its path (The journey scale, below). The figures that follow were measured at 12: On a farm of 3 to 6 fields walking and carrying fell from about 42% of the hours on jobs to about 17% (founders and populous small, seed 7).
- **Time is the third compression:** a game day stands for a real week, and a game week (4 game days) for a real month (section 3, Two scales of time).
- **Food is the fourth scale:** a ration is one adult's food for a game day, so with time compressed it stands for a real week's food (Units and scales, below).
- **Where a pawn stands (Decided, 30 Nov, Kim):** a pawn is on one tile, and the rules read that tile. At its work it stands at a spot on the work's tile, shifted a little so that a crowd does not stack (`WORK_SPOTS` in `src/world/grid.ts`); a spot never leaves its tile, and going to another tile is a walk. A fisher stands on the bank at its edge, not on the water (`tests/spots.js`).

#### Units and scales (7 December 2026)

The game compresses four things, each its own way, and its units are read through them. A game year is a real year, so whatever is counted a year (food eaten, a harvest, hay for a winter, firewood, births) is checked straight against history; what is counted a game day, a game hour or a trip is read through the rules below. Every value here is a revision, not the final number (Kim, 7 Dec); the rules are Decided where marked, the values Proposed. Sources are listed at the end; figures marked unchecked rest on memory or an estimate, not a source read.

| Scale | Game | Stands for | Status |
| --- | --- | --- | --- |
| The year | 48 game days | 1 real year | Decided (section 3, Two scales of time) |
| Time within the year | 1 game day; its 12 working hours; a pawn's 576 working hours a year | 1 real week; a real week's work, about 50 hours, so **1 game hour of work is about 4 to 4.5 real hours** (a farm adult's year was some 2,400 to 2,600 hours, 260 to 270 days less the holy days) | Decided (the day); the hours Proposed |
| Land | 1 hex, about 150 m, 1.95 ha | a field of about 2 ha; villages 2 to 2.3 km apart | Decided, 12 Nov |
| Walking | 8 hexes an hour on meadow, 1.2 km a game hour | slowed on purpose (The journey scale): a real walker laden goes about 3.5 km an hour, so in the 4 to 4.5 real hours of a game hour about 12 times as far | Decided, 15 Nov |
| Food | 1 ration, one adult's food for a game day | a real week's food, about 20,000 kcal (2,700 kcal a real day × 365 / 48) | Decided (the ration), the kcal Proposed |
| Weight | 1 weight, what a ration of grain weighs | about 6 kg | Decided, 7 Dec (Kim: one unit for every good); the kg Proposed |

**A trip is the work of its hours (Kim, 7 Dec: Decided).** A trip in the game stands for the real carrying done in the hours it takes, not for one real trip. Since the walk is slowed and the hour compressed, a game trip of any length holds about (real hours a game hour) × (real pace / game pace) real trips over the same ground: about 14 on the back (4.3 × 3.5 / 1.08 km an hour), 13 with a hand cart, 18 beside oxen. Read strictly, a trip would carry 14 backs of about 30 kg (about 420 kg, 70 weights), 13 hand carts of about 100 kg (220 weights) and 18 ox carts of about 500 kg (1,500 weights), The loads follow the rule at 14 real trips, one figure for every way of carrying (Kim, 7 Dec: Decided): 70 weights on the back (`TRAVEL.load`, about 420 kg), 230 on a hand cart (`TRAVEL.hand`, 14 of about 100 kg) and 1,170 on an ox cart (`TRAVEL.cart`, 14 of about 500 kg); they were 30, 90 and 300. Measured over eight seeds (below), carrying was a small share of the hours before and stays one.

**One weight unit (Kim, 7 Dec: Decided).** Every good has a weight in weights (the goods registry's `weight`; a back load, `TRAVEL.load`, is 30 of any good). Read so today:

| Unit | In weights today | Real today | Against history |
| --- | --- | --- | --- |
| 1 grain (a ration as flour; a sack is 10) | 1 | about 6 kg (about 3,300 kcal a kg) | the mill's history row puts a real week's 700 kg at about 150 grain (4.7 kg): read at 6 kg it is about 120 |
| 1 hay (a cow's fodder for a stall day) | 8 (`TRAVEL.hay` 1/8; Kim, 7 Dec: heavier; it was 3) | about 48 kg, 7 kg a real day; 21 stall days, about 1,000 kg a winter | about 5 kg a real day for a 200 kg cow (hay with straw and leaves) over 6.5 to 8 real months (200 to 240 days): about 1,000 kg a winter (unchecked: Myrdal 2012 is the source to read). The weight is history's; the stall period is shorter and a day's fodder heavier than history's |
| 1 wood (`ECON.woodPerTrip` 3 to a back) | 23 (a back's 70 over 3) | about 140 kg; a household burns about 66 a year, about 9 t (Kim, 9 Dec: twice what it burnt before, each load felled and cut in half the hours, 1.5 a load) | 2 to 3.5 solid m³ a person a year in rural Sweden around 1900 (Värmland 1920–21: 13 to 21 a household), about 0.5 t a solid m³: some 10 t a farm. The hours agree: the game's 33 hours a year are about 140 real hours, and cutting 10 t at about 1.3 solid m³ a day is about 160 (the day's rate unchecked: hand-cutters' estimates run from half a cord to two cords a day) |
| 1 measure of salt | 1 (sim/saltpan) | about 6 kg | see salt, below |
| 1 bloom of iron | 5 | about 30 kg | a bloomery's bloom is some kilograms to some tens (unchecked) |

**Field work against history** (a field of about 2 ha; real hours at 4.3 a game hour; history from Shukurov et al. 2015, who compile ard trials and ethnography):

| Work | Game hours | As real hours | History for 2 ha |
| --- | --- | --- | --- |
| Tilling ("hoeing") | 20 | about 85 | an ard and oxen, a pass and a cross-pass, about 150 person-hours; by hoe or spade 500 to 1,300 |
| Sowing | 2 | about 9 | broadcast, 4 to 8 (unchecked) |
| Reaping | 15 | about 65 | sickle and binding, about 240 (10 to 30 person-days a ha in Greek ethnography; 5.7 in Columella) |
| Threshing | 20 | about 85 | a gross 600 kg by flail at 60 to 185 kg a day (Clark): 35 to 100 |
| The field's year | 57 | about 245 | about 460 with the ard |

So tilling and reaping run 2 to 4 times fast and threshing and sowing about right; the earlier reading in Today's yields against it (above), which set game hours beside real hours one to one, is replaced by this one.

**Food in real goods (Proposed).**

| Game unit | Real | Grounds |
| --- | --- | --- |
| 1 ration of grain | about 6 kg of barley or rye | about 3,300 kcal a kg |
| 1 ration of fish | about 18 kg of Baltic herring fillet, about 30 kg of whole fish | strömming 108 kcal a 100 g raw (Swedish Food Agency) |
| 1 ration of meat | about 10 kg of meat and fat | a 200 to 250 kg cow gives about 100 kg, about 9 to 10 rations (docs/review-balance.md); the game's carcass is 10 (8 Dec; was 15) |
| 1 ration of butter | about 2.8 kg | about 7,200 kcal a kg |

**Salt against history.** Herring was salted at about 0.3 kg of salt a kg of fish (0.25 to 0.5; a Hanseatic barrel of salt to 3 or 4 of herring, unchecked; 48 to 51 kg of salt a barrel in 18th-century Britain, Adam Smith); meat dry-salted at about 0.1; butter at about 0.08 in 1305 (Winchester, through Kurlansky). At a measure of 6 kg, a ration takes:

| Food | Real salt a ration | In measures | Game (Kim, 7 Dec) |
| --- | --- | --- | --- |
| Herring (30 kg whole) | about 9 kg | about 1.5 | 1.5 (`FISH.saltPerHerring`; it was 0.12) |
| Meat (10 kg) | about 1 kg | about 0.17 | 0.17 (`HERD.saltPerRation`; it was 0.1) |
| Butter (2.8 kg) | about 0.22 kg | about 0.04 | 0.04 (`HERD.saltPerButter`; it was 0.05) |

A person eating 8% of food as salt herring (about 3 rations a year) then uses about 27 kg of salt a year, near the 33 to 46 kg estimated for 1500s Sweden; the game used about 1.4 kg before.

**Measured against it** (populous small, year 10, seeds 3 and 7, 7 Dec):

- **Consistent:** about 38 rations eaten a person a year (36 to 48 for a mix of adults and children); about 200 kg of grain a person, ale included (Sweden of the 1890s ate 175 to 185 kg of wheat and rye a head); a pawn's working year.
- **Revised (Kim, 7 Dec):** the loads, hay's weight and the salt of herring, meat and butter, as above; seed in sight before hoeing and partial sowing (section 8, Seed); a cow's carcass 10 rations, an ox's 12, a sheep's 2 (8 Dec, Proposed).
- **Still off:** tilling and reaping fast. Doubling the field work (with yields and seed doubled, kin first for loans and hired hands paid from grain that would rot) was tried on a branch and left out: over eight seeds it cost about 44 people in 400 at year 10 and four times the hunger, the poorest tenth of households growing a fifth of their need (`claude/units-tuning-exp`).
- **Fish (Decided, 9 Dec, Kim):** after the field-work rework fish is about 7.5% of what is eaten (ale, journey food and feasts counted; four seeds, ten years), near the 8% of Fish in the diet, so the catch stays at 2 rations a trip (`FISH.trip`).

Sources read: Shukurov et al. 2015, [arXiv 1505.05121](https://arxiv.org/pdf/1505.05121) (ard, hoe, sickle and scythe rates); Lindmark and Andersson 2010, Journal of Northern Studies ([article](https://journals.ub.umu.se/index.php/jns/article/view/639)) (firewood); G. Clark, [threshing and work days](https://faculty.econ.ucdavis.edu/faculty/gclark/ecn110a/readings/chapter12); Allen and Weisdorf 2010, [working year](https://www.econ.ku.dk/english/research/publications/wp/dp_2010/1014.pdf/); Swedish Food Agency, Baltic herring; Adam Smith, Wealth of Nations, appendix (salt a barrel); [Salt and cloth in Swedish economic history](https://www.tandfonline.com/doi/pdf/10.1080/03585522.1954.10407618) (salt a person); [Sweden 1914](https://runeberg.org/sweden14/1/0201.html) (grain a head).

#### Sizing at 1,000 pawns

| Unit | Size | People |
| --- | --- | --- |
| Farm | 3–5 tiles: a house and 2–4 fields | One household, 4–5 people |
| Village of 5 farms | 20–30 tiles, with green, well and lanes | About 25 |
| Town | A place seen on the map, made of the same plots, houses and workshops as a village: about 60 built tiles (32 houses, 8 workshops, yards, the green, lanes and the landing) and 40 field tiles for a town of 150; about 145 built (75 houses, 20 workshops) and 80 field tiles for one of 350 | About 350 at the ship's harbour, or two of about 150; about 150 before the ship (Settlements, Towns and regions, The town's size) |
| Whole population | About 1,000 built tiles plus 4,000–5,000 of woodlots, pasture, quarries and fishing | About 1,000 in 220 households: it starts with 1 or 2 villages and grows to many villages and 1 to 2 towns |

Hay meadows (see Animals) add 2–3 tiles to a farm that keeps animals, private or shared; the figures above predate them and need revising (Open).

The town's row is a size for the eye. Its streets and market are no layout rule: plots are grown as village houses are. Its density is crowding's: one house in about two tiles over the core (Settlements, Towns and regions, The town's size).

#### The journey scale (Kim, 15 November; the plan of VB-444, 16 November)

A game day stands for a real week, yet travel felt fast and nobody on the island was a stranger. Kim chose geography over a pace that depends on the trip: a slower walk, a forested island, and rough ground that is dear where no way crosses it. The three work together: forest and dear ground each move the hours between villages by under an hour alone. The plan and its measures are `docs/plans/VB-444.md`; the values are starting values, entered in `docs/tuning.md`, and no tuning run was made.

| Aspect | Design | Status |
| --- | --- | --- |
| The walk | 8 tiles an hour on meadow (`SPEED`) | Decided, 15 Nov (Kim) |
| The forested island | Forest and pine together are about half of the land at the median seed, as a target: `COVER.heath` 0.07 and `COVER.meadow` 0.2 give 52% at the median of six medium islands and 48 to 58% over ten islands, with meadow 5 to 9% and heath 3 to 6%. Kim's range by seed is 30 to 60%: the top is met and nothing reaches down to 30%, a target out that only the generator can mend, since every island shares the thresholds. Meadow is the generator's second driest low ground, not the low wet ground history gives it. Both are left to a task of the generator's own, which Kim starts | Decided, 15 Nov (Kim: about half, 30 to 60% by seed); the values Proposed; the spread and the wet meadow set aside, 16 Nov (Kim: the generator is not changed by this plan) |
| Dear ground | Heath 1.5, pine forest and hills 3, broadleaf forest 4, marsh 5, mountains 6 (Walking and terrain, above). By the formula that stands, trodden ground, a path and a lane cost: pine and hills 2.43, 1.36, 1.22; broadleaf forest 3.16, 1.59, 1.39; marsh 3.88, 1.82, 1.57; mountains 4.61, 2.05, 1.74; heath 1.33, 1.02, 0.96. An hour through pathless forest is 2 tiles; on a path, 5: where a way goes decides the journey, and a way must be a path before it carries anyone far | Decided, 15 Nov (Kim: dear ground, a path a bad road); the values Proposed |
| What it makes of the island | Populous medium at year 0, seeds 3, 7, 11 and 42, at 12 tiles an hour and at the journey scale: a village's nearest neighbour 1.4 to 1.9 hours and 2.6 to 2.9 at the median village, 5 to 14 and 13 to 27 for the worst placed; the median pair 5.5 to 14.5 hours and 14 to 37; the farthest pair by land 20 to 38 and 44 to 92; the walkable land within 12 hours of a green 32 to 40% and 27 to 29%. On the small map nothing is out of reach and the farthest pair is 55 to 60 hours at three seeds of four. These are the hours before anyone has walked the route: villages start with their own ways worn in and none between them. As built (VB-780, 23 Nov), at the journey scale: the nearest neighbour 2.4 to 2.9 hours at the median village and 11 to 27 for the worst placed, the median pair 13.6 to 33.1, the farthest pair 44 to 90; seeds 3, 11 and 42 as the plan measured, seed 7 with 28 villages where the plan's copy had 30 | Measured, 16 Nov; as built, 23 Nov |
| Seating | Populous is a test bed of villages only, not the main scenario (which grows to 1 or 2 towns as well); it seats 800 on medium as a target and seats fewer where the island holds fewer (Kim, 15 and 16 Nov): 775 at seed 7, the island with least meadow, and 831 to 844 at seeds 3, 11 and 42. The scenario clears no forest. The same people sit in 22 to 28 villages where they sat in 19 to 23 (as built, VB-780; the plan's copy measured 30 at seed 7), a village being the size of its patch of meadow | Decided, 16 Nov (Kim) |
| Reaches of daily work | The reaches written in steps (the wood 12 and 27, fishing 6, foraging 5, the hunt 6, the herds' pasture 8, breeding 12, a farm's fields 4, the stone 12, the green 4, the common meadow 3, outland 8, a new village 10 to 30 from home) keep their steps and are read as what they are, distances; each is half again as long in hours as at 12. They are to become the household head's judgement, part of its plan: a tile is worked if the head judges the walk worth it (principle "The future is someone's estimate": the hours are the head's estimate). Until that is built the steps stand. The judgement is planned in section 7, The walk weighed (VB-781, 24 Nov): one rule, a trip (out, the work, home at its load's pace) that fits the day and brings most for its hours; which of these reaches stay distances is said there | Decided, 16 Nov (Kim); the judgement Proposed, 24 Nov (VB-781) |
| The route search's reach | 67 hours, kept in hours (`ROUTE.hours`), so 536 meadow steps at 8; at 200 steps the villages' table would hold 65 to 127 of 155 to 435 pairs by land on medium. Cost (Rules for cost 8 and 9): a village's row at most about 13 ms and the table at most 230 ms a year, spread a row a step, measured at year 0 on populous medium; in running years route searches expand under 5% more tiles; a cached route is at most 616 tiles and the cache keeps its 8,000 entries. As built (VB-780, 23 Nov): a row at most 12.9 ms and the table 104 to 214 ms at year 0; over two years of populous seed 7, route searches a pawn-day fell 7% on small and 11% on medium and tiles expanded 13% and 33%, with nothing evicted. On `medium-ref`: owed to the night | Decided, 15 Nov (Kim: it may be raised); the bound Proposed |
| Years | From the session of 15 November, eight years on the small map, at 12 tiles an hour and at the journey scale; people at year 8, hungry-days over the run, mean grain of the last three years. Populous seed 7: 397, 40, 594 and 421, 34, 495. Populous seed 42: 414, 11, 566 and 408, 82, 528. Founders seed 7: 18, 1, 582 and 17, 18, 540. Two seeds and one map, a pointer: the tasks that build the scale report growth over the scenarios' seeds (Principles, The island grows without the player). As built (VB-780, 23 Nov), ten years on the small map, populous at seeds 3, 7, 11 and 42: growth 0.8 to 1.7% a year, every seed growing; hungry household-days 165 to 1,309 over the run (10 to 954), mean grain of the last three years 238 to 328 (342 to 452); walking 17% of the hours on jobs (11 to 13%), 44 to 48% of the wood's (30 to 38%). Founders at the same seeds: 12 to 22 people at year 10 (11 to 20) | Measured, 15 Nov; as built, 23 Nov |

### Weather, seasons and daylight

The map has a day and night cycle, seasons with a temperature, and simple weather with wind and rain patterns. (Decided, 30 Oct.) How they show on the map and act on the simulation is Proposed.

| Aspect | Design | Status |
| --- | --- | --- |
| Day and night | Light changes over the day: dawn, full day, dusk and night are visible on the map | Decided, 30 Oct |
| Weather | Simple weather with wind and rain patterns | Decided, 30 Oct |
| Seasons | Seasons with temperature | Decided, 30 Oct |
| Seasons on the map | Seasons show on the map: spring green, autumn colour, snow and ice in winter; on fixed dates first, then following temperature (see Settlements and look; backlog VB-083) | Agreed, 30 Oct; rewritten by slice 10's plan (16 Nov; Proposed): the snow, the ice and the season's colours follow the band's dates (Climate and travel beyond walking), not fixed dates (VB-083) |
| Determinism | Weather comes from the world's seed, so the same seed gives the same weather | Proposed |

#### Daylight (Decided, 30 Oct; the look at night Proposed)

- **Night is short:** dark from 22:00 to 4:00 at the equinoxes, with 2 hours of dusk and dawn (see Time and calendar).
- **The seasons move it a little:** the dark part runs from about 4 hours at midsummer to 8 at midwinter, a mild echo of Sweden's light summer nights and long winter dark that keeps winter nights short.
- **At night** the land darkens and cools in tone but stays readable; hearths glow through doorways and smoke holes, and the few pawns still out carry their own light.

#### Temperature (Proposed)

- **One curve for the year,** cold in winter and warm in summer, plus spells of a few days warmer or colder than usual; high ground is colder. The curve by latitude, its three bands a map and the winter's dates are in Climate and travel beyond walking (slice 10's plan, 16 Nov): a winter is hard or mild as a whole, and the spells of a few days are not built.
- **Below freezing,** snow lies on land and lakes ice over; the snow and the season's colours on the map follow temperature, not fixed dates.
- **Firewood use** follows the temperature instead of a fixed winter-to-summer ratio (Decided, 19 Dec, Kim): a hearth burns a cook's 0.6 loads a day and, for each degree its tile's day falls below 10, a share set so that a normal year on the middle world at sea level, inland and in the open burns what the old table did (66 loads); a tile in the lee of a rise is spared up to 15% of the heating; a day burns its season's mean in that year's winter. A head plans by the normal winter at its hearth (sim/climate FIRE, fireUse).
- **Spring work** waits for thawed ground, and growth starts with the warmth; a late frost or an early one in autumn is the frost risk of the farming year (see Goods and the farming year).

#### Wind and rain (Proposed)

- **Wind** has a direction and a strength for the whole archipelago that change slowly, mostly from the south-west and west, as in Scandinavia.
- **Rain** comes in fronts: large soft areas, a few regions wide, that drift across the map with the wind, so it can rain on one island and be dry on the next.
- **Rain stops** haymaking and the carrying in of sheaves, which need dry weather, and slows field work; hay rained on while drying loses value.
- **Wind** turns the windmill only above a set strength, carries smoke and moves the trees.
- **The year's weather factor** (see Goods and the farming year) comes from the season's actual weather instead of a separate draw: a wet harvest or a dry early summer makes a poor year. What a crop asks of the weather, and what answers until this is built, is in Goods and the farming year, Crops and the weather (11 Nov).
- **A game day stands for a real week,** so a day's weather reads as a week's weather.

### Worn paths

Paths are not built; they are worn into the land by people and animals walking. (Decided, 30 Oct; the speeds Decided; the counts, stages, fading and snow Agreed, 30 Oct; the rest Proposed.) Built in two steps: drawn first (backlog VB-094), then the faster walking and routes that prefer paths (VB-110), after terrain costs (VB-096).

1. **Each crossing counts:** every tile keeps a count of the pawns and animals that cross it, halving each game year so unused paths fade.
2. **Three stages:** trodden ground at a count of 50, a path at 200, a lane at 800, about 1, 4 and 16 crossings a day kept up.
3. **Faster walking:** walking is 3% faster on trodden ground, 10% on a path and 15% on a lane than on meadow, and the wear takes away a quarter, three quarters and four fifths of what harder ground costs above meadow, so a road (a path or a lane) is walked almost alike through any ground: paths draw routes without lanes ruling all travel.
4. **Sharing paths:** route-finding counts the faster walking, so a pawn takes a path when it is quicker even if it is longer; routes merge, and the merged path wears deeper. Lanes form between farms, the well, the fields and the commons wood, as desire paths do. A route is chosen by its walking time weighed with discomfort, what a walker minds though it costs little time (Kim, 16 Nov; `docs/path-effort.md`, VB-448): the search minimises time × (1 + weight × discomfort), the discomfort a named allowance a tile for its footing (uneven or overgrown ground, by its kind, which wear takes away as it does the ground's cost), its wet (a ford, marsh; wear does not drain it) and, made worse by what is carried, in two classes, on the back and with a cart. Discomfort only steers the choice: a walk takes its time alone and tires no one (fatigue is a system of its own), so the clock, the hours between villages and the Reach overlay's hours are those of the route taken. A ford's crossing is minded as twice its time: from bank to bank a walker goes round to a bridge up to twice the time of wading, and no further. One weight for everyone until slice 7, when a trait may move it; it is 1 (Kim, 29 Nov: switched on). A hex of standing crop or hay crossed off a way counts as 3 hexes of meadow walking more (D = 3, 22.5 minutes), flat and times the load, half on entering and half on leaving, at any weight; a worn path or lane over the field cancels it, and ties go round (Kim, 29 Nov). Herds keep off standing crops (Kim, 29 Nov: as cattle went by fenced lanes).
5. **Land kept open:** grass does not grow back on a path, and forest does not spread onto one while it is used.
6. **Under snow,** lanes stay visible as trodden snow; paths and trodden ground are covered.
7. **Entrances:** a building has an entrance, one side of its hex, and walks enter and leave it by that side alone: no route steps into or out of it across another side (Kim, 27 Nov: Decided, a hard rule). A side that opens onto land no walk may cross (water, a closed field) bars nobody, so such a house is open on every side. A farmstead's yard is fenced on its other sides, the gate the one opening (Kim, 28 Nov: Decided). A house placed by the simulation faces the nearest worn way within 6 steps, else its village's centre (Kim, 27 Nov: Decided). A gate or a small construction is easily moved, and so turned: the player, or any head, may turn a farmstead's gate to another open side as a small job of the household, half a game day's work (Kim, 27 and 28 Nov: Decided that it may be turned; the hours Proposed). A large building (a house, a church) is turned only while its plan is placed, before it is built, or by taking it down and placing it again (Kim, 28 Nov: Decided). A field's distance from its house is walked out through the gate, the same for the generator and for a head (Kim, 27 Nov: Decided).

Villages had a village street (*bygata*) and fenced cattle lanes (*fägator*) that led the herds through the infield to the outland pastures; in the game such lanes are worn by use, not laid out.

### Carts (12 November)

A household's carts are items: built at the house, worn by use, mended, and at last worn out. (Decided, 12 Nov, Kim, in the distance review: carts as items a household builds, several of them, hand carts and ox carts apart, that wear; the loads; the head sees that there are enough. The numbers are starting values, from memory and unchecked. Built: `src/sim/carts.js`.)

| Aspect | Design | Status |
| --- | --- | --- |
| Loads | 70 weights on the back, 230 on a hand cart, 1,170 on an ox cart: a trip stands for about 14 real trips (Units and scales; one real back load is 25 to 45 kg, a hand cart's about 100 kg, an ox cart's about 500 kg) | Decided, 12 Nov; the values Decided, 7 Dec (Kim) |
| Pace | A laden pawn walks slower than its pace, more slowly with a hand cart and slowest beside the oxen (starting values: [tuning.md](../tuning.md#starting-values-from-the-design)) | Agreed, 12 Nov |
| Taking a cart | A pawn taking a load takes the household's best free cart: the ox cart if the team is free (at no plough, with no other cart), else a hand cart, else the back. The cart is out until the pawn is home. A pawn released away from its farm with a cart out (a death, its household dissolving, a call from its work) leaves the cart standing where it was, with its load and its team, until a hand of the household fetches it home; one nobody fetches by the autumn frost is lost, and the record names it (Proposed, VB-649, VB-993, 17 Nov) | Decided, 12 Nov |
| What is carted | Sheaves and hay by the load (a hay unit weighs 8 weights: a meadow's 30 units are four trips on the back, two with a hand cart, one with an ox cart). Firewood: a trip's cutting is a back load, and with a cart the cutter stays and cuts further loads while the pile is short of its goal and the working day lasts. Dung is carted 1.5 times as fast with a hand cart and 2.5 times with an ox cart. Timber, stone and water are carried as before | Proposed (built) |
| Wear | Each trip wears a cart by 2%; below half it is mended, 3 hours at the house; at nothing it is gone, and the log tells it | Decided (it wears), Proposed (numbers) |
| How many | The head counts the loads that went on the back while more waited and no cart was free. At the winter's start, with 6 or more in the year and no project under way, the household builds another: an ox cart if it keeps a team and has none, else a hand cart. A cart that is not missed is not replaced when it wears out | Decided (the head sees to it), Proposed (the count) |
| Building | A project at the house, as the fishing boat's at the shore: 12 hours and 3 loads of timber for a hand cart, 30 hours and 6 loads for an ox cart, the timber felled in the village's wood | Proposed |
| At the start | A farm that has stood for years starts with a hand cart, and with an ox cart if it keeps a team; the founders land with the team's cart only and build their hand carts in their first years | Proposed |
| Measured | Founders small, seed 7: 6 hand carts built in 12 years, none worn out, mean condition about 0.75. Populous small, seed 7: 32 built in 6 years, 1 of 71 households without a cart. At 12 tiles an hour carts save little walking: on a farm of 4 fields, 179 hours a year of walking and carrying become 171 | 13 Nov |
| Underfoot | A cart goes where wheels can go: a hand cart on open ground, a path or a lane (a blazed trail only once use has worn it to a path), an ox cart on open ground, a lane or a built way, neither up a steep step; today a cart crosses any ground a walker does. Sledges take the carts' place while snow lies (Climate and travel beyond walking, Modes and vehicles; VB-810, VB-811) | Proposed (slice 10's plan, 16 Nov) |
| Not yet | Carts are not lent, sold or inherited apart from the household; iron for the wheels (slice 6) | Open |

### Climate and travel beyond walking (slice 10, 16 November)

Ways of travel beyond walking, and the climate that opens and shuts them. Written by the plan of VB-190 (`docs/plans/VB-190.md`, with its measures and reasons) in an unattended run: Kim's two decisions of 3 November stand as Decided (frozen water opens travel where it is cold enough, colder further north; the village grants passage for its land and every other holder must agree), and everything else here is **Proposed**, built on the plan's proposed answers to the questions it left for Kim (`QUESTIONS.md`, VB-190). Nothing is built; the tasks are VB-807 to VB-818, with VB-083, VB-115 and VB-721. Every number is a starting value, and the climate's figures are from memory and unchecked.

Water is the road and winter the season of travel and heavy carrying: a boat joins the villages that have a landing, ice joins everyone for some weeks where it is cold enough, and between the two lie the freeze-up and the break-up, when neither a boat nor a foot crosses water.

#### Climate (Proposed, 16 November)

| Aspect | Design | Status |
| --- | --- | --- |
| A world's latitude | Chosen when the world is made, beside size, seed and scenario: southern (57 degrees north), middle (59, the default), northern (62), far north (65). It is not drawn from the seed, so a seed's island is the same in every climate. The reference scenarios stay on the middle world, where the thaw and the first frost fall where they do today; other climates are reported with no target (Principles, References) | Proposed (the climate set at generation by latitude: target-v2, section 4.2) |
| North is colder | The map's north is colder than its south by 0.015 degrees of latitude a row, 3 degrees over the medium map, as compressed as its distances; read in three bands, thirds of the map, each at its middle row, so that a change of the ground takes a third of the map at once | Decided, 3 Nov (colder further north); the bands and the span Proposed |
| Temperature per tile | Each tile keeps its normal January and July means, made with the world: its row's latitude, colder with height (6.5 degrees a km), and milder in January (up to 2 degrees) and cooler in July (up to 1) near the open sea, the sea's hold falling to 1/e over 20 tiles. The map, its overlay, its tile panel, the fire, the crops and the winter's dates read it | Decided, 19 Dec (Kim: a stored per-tile field; the sea's reach of 20 tiles to start); the sea's degrees Proposed |
| Frost hollows and sunny slopes | Each land tile's normal also reads its ground: a slope facing south is warmer, about 1 degree in July and 0.3 in January for a 10 degree slope (more sun), a north slope as much colder, read up to 20 degrees; a tile lying under the mean ground within three tiles of it is a frost hollow, cold air pooling on calm nights, a full one 30 m down or more, 2 degrees colder in January and 0.8 in July. Growing warmth, frost and the winter's dates follow from the normal, so fields on a south slope ripen sooner and a hollow frosts first. About 1% of land is a full hollow; the coldest 5% of land loses some 100 growing degree-days | Decided, 20 Dec (Kim: frost hollows and south slopes go into the per-tile normal); the numbers Proposed |
| Warmth for the crops | A field's yield goes in proportion to its tile's growing degree-days (above 5 degrees, real days) over the middle world's at sea level inland; the year's own warmth stays the weather's (Crops and the weather) | Decided, 19 Dec (Kim: proportional) |
| The oak line | Broadleaf woods grow only where a tile has 1,300 growing degree-days or more; below it a wood is pine, in the generator and in play alike | Decided, 19 Dec (Kim: yes, and the same in both); the 1,300 Proposed |
| The year's curve | One curve of temperature a band: a January mean of 0.5 degrees at 56 north falling 1.25 a degree of latitude, a July mean of 17 falling 0.15, coldest on winter day 7; a hard or a mild winter moves the cold half of the year by up to 3 degrees, from the season's weather (Crops and the weather). High ground is colder by 8 degrees over the land's height, for a field's thaw and frost only: water lies at sea level | Proposed |
| The winter's dates | Each tile's own, on its own curve, by game day (Kim, 19 Dec: the bands replaced): worked out on autumn day 1 for the winter's warmth and falling a day at a time, the first fall of each date told with the third of the map it came in. **Frost:** snow lies, the ground and the marsh bear, lakes and rivers close to boats. **Lake ice bears** (60 degree-days of frost, a game day counting 7.6). **The sound shuts** to boats (150) and **sound ice bears** (300). **The thaw:** no ice bears, snow goes, the ground is soft (20 degree-days of thaw; 10 for a sound). **Open water** and firm ground (60) | Per tile by game day Decided, 19 Dec (Kim); the degree-days Proposed |
| The days' spread in winter | A real day's mean scatters about the curve by some 4.5 degrees, so a game day whose mean is 0 still holds frosty days: each game day adds the frost its real days bring on average and takes back 0.3 of their thaw (ice melts slower than it forms), never below none. Snow lies once the mean falls below -1 or that frost reaches 20 degree-days. Middle world at sea level inland: about 550, 290 and 90 degree-days of frost in a hard, normal and mild winter (489, 208 and 5 before), so lake ice bears in a mild winter too, briefly; the outer skerries 360, 145 and 6, so their lakes bear in a normal winter and stay open in a mild one. A southern world (57) has a short normal winter, no sound ice | Decided, 20 Dec (Kim: a mild winter with no ice at sea level is not intended); the numbers Proposed |
| The sea's ice | Each sea tile shuts and bears by its own degree-days of frost: the water cools through first, 4 degree-days a metre of depth down to 40 m (the winter's mixing), then the ice thickens to bear in 50 more, about a lake's; waves slow both, times 1 + fetch x wind speed / 15, the fetch the open water the wind runs over to the tile (half from the prevailing side, half from all sides), the speed the airflow's. A current keeps water open too, both times 1 + (current / 0.25 m/s)^2, so a sound with a current freezes and bears last. Sheltered shallow bays freeze first, open water with a long fetch stays open. Middle world: some 450 sea tiles bear in a normal winter, some 4,100 in a hard one (seed 1, medium); the northern world freezes whole sheltered basins | Decided, 19 Dec (Kim: the temperature and the wind model the sea's freezing, replacing ice within 3 tiles of land); the current read by sea ice Decided, 20 Dec (Kim); the numbers Proposed |
| The water's current | One prevailing current per world, made with it (`gen/currents`, `w.current`): the wind over the relief drives the upper 20 m of water against a linear bed friction, the water piled against a shore runs back down the slope of its surface, and none is made or lost between tiles; rivers pour in at their mouths. The earth's turn bends the wind's push to the right, by atan(f h / friction) up to 45 degrees. Open sea drifts at some 2% of the wind (3 to 6 cm/s), narrow sounds at 40 to 140 cm/s. Shown on the Water current overlay; sea ice reads it | Decided, 20 Dec (Kim: static, overlay first, rivers feed it, the earth's turn in it); the numbers Proposed |
| Shelter from woods | A wood breaks the wind in and behind it, made with the world from the generated cover: under its trees a tile keeps 0.7 of shelter; downwind, the windbreak rule of a rise with trees 15 m high, read from the wood's near edge (about 0.66 a tile off, 0.26 two tiles off, 0.07 at three, none beyond). What the woods leave of the wind multiplies what the relief leaves. Shelter spares up to 15% of a hearth's heating. Land shelter rises from about 0.2 to 0.65 on average (two thirds of land is wood); open land from about 0.32 to 0.44 | Decided, 20 Dec (Kim: the generated woods shelter now; clearing them exposes the land later, in play); the numbers Proposed |
| What a normal winter gives | Southern world: no snow, no ice; lake ice for 10 game days in a hard winter. Middle world (bands at 58, 59, 60): snow for 10 to 15 days, lake ice for 7 to 12, from about winter day 4 to 8 until spring day 3 or 4; sound ice in its north band for 4 days, and for 8 over more of it in a hard winter. Northern world: snow for 18, lake ice for 16, sound ice for 10. Far north: 21, 19 and 15, with open water only from spring day 9 to autumn day 10 | Proposed (`node docs/plans/VB-190-ice.js`) |
| The freeze-up and the break-up | Between the frost and bearing ice lie 2 to 4 game days, and between the thaw and open water 1 or 2: boats are laid up and no ice bears. A village joined to its neighbours only by water is alone then | Proposed |
| The wetness of a place | A tile's moisture from the rain the seed's wind brings and the water of its valley (`w.hm`, VB-342): it exists, and draining a wet field reads it (VB-721) | Proposed |
| The normal stands still | No slow cooling over centuries: in this curve a degree colder is a game day or two off a growing season of 27, and it would move every target slowly. If wanted later it is one term of the curve, as a scenario's setting | Proposed (a question for Kim) |
| Seed and its climate | Not built: seed does not carry the band it was grown in (VB-722, closed by the plan; the finding goes to the ship's plan, where seed from abroad arrives) | Proposed |

#### The ground by season (Proposed, 16 November)

The cost of crossing a tile is compiled into an array and changes on the winter's dates, a band at a time, never daily.

| From | The ground | Boats |
| --- | --- | --- |
| Frost | Snow lies: a tile with no lane trodden on it costs 1.3 times its cost; marsh bears and costs 1.5 (it is 5 in summer); sledges run and carts are laid up | Lakes and rivers are closed |
| Lake ice bears | A lake tile and every river tile is crossed on foot at 1, with no slope: a river needs no ford | |
| The sound shuts | | That sea tile is closed |
| Sound ice bears | That sea tile is crossed on foot at 1 | |
| The thaw | No ice bears; snow goes; soft ground costs 1.3 where no lane is; sledges stop and carts stay laid up | Still closed |
| Open water, firm ground | As in summer | Open |

- **Winter ways are not summer ways:** a winter way runs straight over mire and lake where the summer way goes round. Lanes stay trodden under snow (Worn paths), and a way trodden over the ice is worn as any tile is.
- **Nobody sleeps on the ice:** a journey's leg stops at the shore if it cannot cross before the day ends, and a date takes effect at 4:00, when nobody is out.
- **The table of hours between villages** (Inheritance, Between villages) gains a winter table, what people know of the ways of a normal winter of their climate, bounded at 24 hours; the journey itself reads the day's ground, and a traveller who finds the ice not bearing goes round or waits (Principles: the future is someone's estimate).

#### Modes and vehicles (Proposed, 16 November)

| Vehicle | Load, in rations | Pace laden | What it needs underfoot |
| --- | --- | --- | --- |
| The back | 70 (Kim, 7 Dec: a trip is the work of its hours, Units and scales; it was 30) | 0.9 | Anywhere a walker goes |
| Hand cart | 230 (Kim, 7 Dec; it was 90) | 0.8 | Meadow, field, stubble, shore, heath, a green, a ford, a bridge; other ground only on a path, a lane or a built way; no step whose slope costs more than 2 times |
| Ox cart | 1,170 (Kim, 7 Dec; it was 300) | 0.6 | Meadow, field, stubble, shore, a green, a ford of a brook or stream, a bridge; other ground only on a lane or a built way; no step whose slope costs more than 1.6 times; marsh only on a causeway |
| Hand sledge | 230, as the hand cart: a person pulls about as much on runners as on wheels (Kim, 7 Dec) | 0.95 on a trodden lane or way or on ice that bears, 0.85 elsewhere (Kim, 7 Dec): the winter way's gain is its shorter, flatter line and its pace, not a larger load | Where snow lies or ice bears, any ground a walker crosses |
| Ox sledge | 1,750 (Proposed, the cart's 1,170 by the old 450 to 300): a sledge on snow carries more than a cart | 0.7 | The same; no step whose slope costs more than 2 times |
| Small boat (the fishing boat) | 150 beyond its rower, a passenger counting 40 | 0.5 a tile of water, and 3 to put out | The sea within 3 tiles of land, a lake; a river of the widest kind, 0.5 a tile down and 0.75 up, a ford a portage of 3 |
| Large boat | 900, or 12 people, beyond its crew of 4 | 0.35 a tile, and 3 to put out | The sea within 8 tiles of land, a lake |
| The ship | Slice 8 | | Wider water |

- **A cart's route** is searched on its own ground. Where it has none, or one half again as long as the walker's, the load goes by the next best (the hand cart, then the back), and the head counts it as a way that was lacking, not a cart. A cart wears a tile as three walkers do, so a carted way deepens into the lane an ox cart needs.
- **Sledges** are items as carts are, built, worn and mended alike. A carter takes the household's best vehicle for the day's ground. The head holds heavy hauling (timber, stone, firewood from the far wood) for the snow when it reckons the sledge's trips cost fewer hours and the work can wait; where no snow comes, nobody waits.
- **A boat lies where it was left.** A village's landing is the shore tile cheapest by land from its green, within 2 hours; a household's boat lies on the shore tile it was built on. A journey by water is a walk to the boat, a leg by water and a walk on, with people and goods aboard; the boat stays at the far shore until it is rowed back, and is not fished from meanwhile. Someone who moves across water (a bride, a servant) is rowed by a member of either household, who rows home again.
- **The large boat** is begun by a head whose loads waited for a boat, and puts out only with four who chose to row.
- **Not yet:** a ferry kept at a crossing for anyone's use, and what is given for a crossing (a standing deal between households); sails and the wind; boats lent, sold or inherited apart from the household; a horse.

#### Reach by mode and season (Proposed, 16 November)

| Aspect | Design | Status |
| --- | --- | --- |
| Three tables | Hours between two villages are known three ways: by land (as today), over the ways of a normal winter, and by boat, which is the walk to the landing, the putting out, the water from landing to landing and the walk on. The table by boat is searched once, when a village is founded: the water does not change | Proposed |
| Over the sea | An act between villages (a marriage, a visit, service, a guardian or kin home, kin help, a rite, the gathering, a goer to a green) needs a way by land, or a boat that one of the two households has, or ice that bears; it reads the hours of its own season and of its household's means. This replaces "no route by land" in Between villages, Over the sea (Decided, 10 Nov, as closed until this slice) when VB-813 is built | Proposed |
| A day there and back | The bound stays 6 hours each way; a boat changes who is inside it, and is away for the day | Proposed |
| The gathering on a cold island | Winter days 1 to 3 fall in the freeze-up. The gathering's day becomes a custom of the culture with two options: after the harvest (winter days 1 to 3, as Decided on 10 November, the start of every culture of today) and midwinter (winter days 8 to 10, when the ice bears: the winter fairs), which the cultures of a northern or far north world start with | Proposed: it moves a Decided date for those cultures (a question for Kim) |
| Regions and market potential | Reports still (Settlements, Towns and regions), shown three ways, on foot, by boat and in a normal winter, at 3, 6 and 12 hours; a household's estimate of a green names the mode it reckoned with | Proposed |
| What it makes of the island | Populous medium at year 0, seeds 3, 7, 11 and 42, at the journey scale, by a scratch search: 0 to 132 of 231 to 435 pairs of villages have no route by land; 10 to 20 of 22 to 30 villages have a landing; pairs within 12 hours are 35 to 61 on foot, 42 to 109 by boat from the landing, 46 to 77 with lakes, rivers and marsh frozen and 63 to 101 with sounds frozen too; the people within 3 hours of the median village are 38 to 58 on foot and by boat, and 38 to 75 over ice. A boat widens the long circle, not the short one, and nothing here gathers a town | Measured, 16 Nov (`docs/plans/VB-190.md`, section 2) |

#### Built ways, passage and upkeep (Proposed, 16 November; passage Decided, 3 November)

| Aspect | Design | Status |
| --- | --- | --- |
| Built ways | Facilities, with stretches of tiles and a condition a stretch (Goods, recipes and facilities). Three kinds: a **track** (stumps and stones out: 8 hours a tile through pine or over hills, 12 through broadleaf forest, 3 over heath; the tile then costs what a lane costs and carries an ox cart), a **causeway** (logs over marsh: 16 hours and 2 loads of timber a tile; the tile costs 1.2 and carries carts) and a **bridge** (6 loads of timber and 40 hours, twice that over a river: Kim, 12 Nov). A made road and a street wait for a town; a blazed trail is the rung below the track (VB-447) | Proposed; the bridge's cost Decided, 12 Nov |
| Where a way is built | Only along a worn way, or to join two: the worn way is the desire line and the survey, and nobody lays out a road. Once a year the alderman reckons what a stretch would save in a year, from the crossings counted on its tiles and the loads that went on the back for want of a way (for a bridge, the detour by the nearest ford), and puts to the meeting the stretch whose saving over 5 years most exceeds its building hours, if any does. The meeting votes and the alderman carries it out, as village work with timber from the village's wood; one way a village at a time. A head may build a track on its own holding by the same reckoning. It is a pawn's estimate and is logged with its figures | Proposed (it generalises Kim's answer of 12 November on where a bridge is built, under the principles of 16 November) |
| Wear and upkeep | A track loses 10% of its condition a year, a causeway 8%, a bridge 5% (Kim, 12 Nov); below a half a track no longer carries an ox cart, a bridge is closed below a fifth, and at nothing a track is the worn way under it. Who mends is a custom, `wayDuty`: the village on its work days (the start of every culture), each farm a lot in proportion to its fields (the road lots of the Swedish farms), or the builder. A neglected stretch is named at the meeting; a fine waits for the cases (Loans, obligations and cases) | Proposed; the bridge's decay Decided, 12 Nov |
| Passage on foot | Read where a tile lies, so that one ground serves every walker. Fields and meadows are crossed by all, their holders included; while a crop or hay stands on one, crossing it is a discomfort (Worn paths, 4), measured as the detour it is worth (its size: open). The practice `passage` of the village whose land it is sets the discomfort of standing hay (`free`, the start of every culture, or `ways`, more). A yard is entered only by its gate, and a house only by its entrance (Worn paths, 7) | Decided, 29 Nov (Kim: fields and meadows passable, at a discomfort; yards and houses closed); the discomfort's size Open |
| The right of way | A built way holds a `pass` right for every tile of its stretch before it is begun: from the meeting for the village's commons and outland, from a household's head for its field, meadow or yard, from the other village's meeting for its land. It is asked as an offer and answered by that head's own estimate of what the way saves and costs its household, and by what it owes the asker; a refusal bends the way or stops it, and the record says who refused | Decided, 3 Nov (Kim's decision 22); the asking Proposed |
| Later | A toll as a standing deal; standing from a public work (the bridges magnates built and marked with rune stones); the Crown's roads | Open |

#### Cost (Proposed, 16 November)

Named before building (Rules for cost, 9), at about 1,000 living on medium, in tiles settled by a search. The winter's dates: 18 due entries a year at most. The ground: three compiled arrays (walker, hand cart, ox cart) of a number a tile, 0.7 MB, a band's rows rewritten on a date; the route cache keeps its one bound of 8,000 entries and is emptied on a date as on any day a tile changes cost. The winter table: a row a village once a year, 5,000 to 8,200 tiles a row where lakes freeze and 15,300 to 17,000 where sounds do, a third to seven tenths of the land table's cost on the middle world and the whole of it or more in the far north. The table by boat: 5,100 to 6,900 tiles of water a village with a landing, once. The reaches of daily work stay on foot and on land. No search mixes modes, so routes over regions (VB-097) are not needed by this design; the wrap-up measures their trigger once more. The slice claims 4 ms a game day at `medium-ref` on the middle world, a year's mean, 3 of them the winter table's (its bound falls to 12 hours if the night shows it over); the far north is reported beside it. The wrap-up (VB-818) measures it.

[Design index](../../design.md#sections-2-to-17) · [3. Time and calendar](03-time-and-calendar.md) →
