<!-- design.md, section 6: read with the rest by  node tools/doc.js design.md "Land, ecology and rights"  (the core and docs/design/ are one document) -->
<script defer src="../design-page.js"></script>
[Design index](../../design.md#sections-2-to-17) · ← [5. Inheritance, expansion and other bodies](05-inheritance-expansion-and-other-bodies.md) · [7. Work: opportunities, plans and tasks](07-work-opportunities-plans-and-tasks.md) →

## 6. Land, ecology and rights

### Land and ecology

Tiles carry their own state (trees, stones, grazing), and work, grazing or neglect moves them from one kind of land to another.

| Aspect | Design | Status |
| --- | --- | --- |
| Trees per tile | Each wooded tile holds a sensible number of trees, at full cover about 60 broadleaf or 80 pine (±20% per tile); cutting fells them one by one, one per firewood trip, on a tile drawn at random from the village's wood (below). A partly felled tile grows back to full in about 30 game years, by one growth model for all trees | Decided; Decided, 10 Nov (the random tile) |
| Showing trees | Not every tree is drawn: a tile shows stages for about 100%, 75%, 50% and 25% of its trees remaining | Decided |
| Cleared woodland | At 0% trees the tile becomes meadow; regrowth applies only to tiles that still have trees | Decided |
| The village's wood | A village cuts in an allotted area of wooded tiles, not on one tile: cut on one tile, a household's 22 trees a year outrun the tile's regrowth of 2 to 3, and the tile goes bare and to meadow for good (in 40 years of populous small, a quarter of the island's forest tiles, plots included). The area is sized to the village's hearths so that its regrowth meets their cutting, 11 tiles a household, at least 6 and at most 400 (5 and 150 until 11 Dec, when a hearth burnt half as much); the nearest wooded tiles within 12 walking steps of the centre (1.5 hours each way on meadow, so a trip fits the working day), in the village's own land first, then forest no other village holds or claims; reckoned at the autumn meeting. A trip's tile is drawn evenly among those with more than a quarter of their trees, so the wood thins and is seldom cut bare. A village whose reach holds less forest than its hearths need takes the rest further out, nearest first, as far as a day allows (27 steps: the walk out and back and the cutting fit the working day; backlog VB-421, 13 Nov, decided without Kim); a village with no forest within that has no wood, and its houses are cold (Goods and the farming year, Fuel); generated villages stand within reach of one (backlog VB-326) | Decided, 10 Nov (an area, larger; a random tile of it); Agreed, 10 Nov (the numbers, generated villages) |
| Wood beyond the day's walk | A village with no forest left within a day's walk (27 steps) fells on the nearest free forest beyond it, up to 45 steps, rather than freeze; another village's wood stays closed; the longer walk costs its hours | Decided, Kim, 11 Dec |
| Hearths the wood carries | A village founds a new hearth (an heir's torp, a plot, settlers joining it, a split heir's house, an empty farm taken up) only while its wood carries one more: two thirds of the yearly regrowth of the woodland it could cut within a day's walk (its own land, and free forest nearer its green than another village's), over one hearth's yearly burn; the third left over is a margin for clearing and building timber. A daughter village on new land reckons its own wood. The marriage gate is unchanged; a place to live stops being free | Decided, Kim, 11 Dec |
| Timber | Building takes wood as burning does: a cottage's walls take 18 loads (six trees), from its plot's felled tiles or felled in the village's wood; what a felled plot leaves over fills the woodpiles of the new household and of those who worked it; a new household's first wood comes from the homes its members leave. A boat, a bridge and a barrel of tar fell their trees in the same wood (backlog VB-328, VB-300, VB-301, VB-115) | Agreed, 10 Nov (a cottage's 18 loads, the plot's wood, the first wood) |
| One timber pile | Felling is one act whatever it is for: its timber goes on the household's timber pile at home, and a building at the farm (the shelter, the cottage's walls, a barn, a cart, an outbuilding) takes what it lacks from that pile; cutting turns into firewood only what no building holds back. Building sites away from the farm (a boat at its shore, a booth at a staked site, a plot's cottage) are still fed by trips to the site. The pile is the household's, to burn, build with or sell (Goods and the farming year) | Decided, Kim, 11 Dec |
| Stone | The stones cleared from fields and meadows lie on the household's heap and are built with: a cheap house is timber on the bare ground, and a household may later raise it onto a stone foundation, which lifts what a well-kept house gives in standing (Goods of place, A well-kept house). Stone also comes from picking on stony meadows and from quarrying in hills and mountains, a load a trip (backlog VB-332) | Decided, 11 Nov (stone is used, for the better house at least; the cheap house can be upgraded; picked or quarried); Agreed, 11 Nov (a foundation takes 12 loads and 40 hours; on stone the wear is 0.08 a year; picking 2 hours a load within 12 steps, quarrying 4; the well takes 6 loads) |
| Stones | Meadow tiles track their stone content: every untouched meadow tile has some, and tiles near hills have more, the extra fading to nothing within about 2 tiles | Decided |
| Meadow to field | Breaking ground takes long where stones are many; the stones cleared become building material | Decided |
| Abandoned fields | A field nobody holds goes back to its ground (Kim, 23 Nov). A field let go lies as developed ground, walked as a field, for 8 years untended (`LAPSE.years`: when scrub would stand on open land beside a wood); then it is wild ground of its terrain again, hills as hills, heath as heath, marsh as marsh, and a meadow's field, or one broken from a wood, as meadow that the forest takes where a wood seeds it (Forest spread). Its stones do not come back. Taken into use again before then, nothing reverts; after, it is ground never farmed to whoever breaks it next (Fresh land: a long fallow). Reverting is a natural property of the ground, not tied to a pawn or a household (Kim, 23 Nov): a field of any farm, held or empty, that has not been used (sown, reaped, lain a fallow course, reclaimed) for the same 8 years leaves its farm on the year's last day and is wild ground at once; a farm under restoration keeps its fields. A village's common fields do not lapse yet (VB-1527) | Decided; Decided, 23 Nov (Kim: to its terrain; by non-use, whatever the farm); Proposed (8 years, fresh again) |
| Fresh land | Ground never farmed yields more for its first crops: a new field there starts with soil 1.4 and wears to manure's cap in about 3 crops (see Inheritance and expansion, Moving to new land) | Decided, 1 Nov (the bonus); Agreed, 2 Nov (soil 1.4); Proposed (wear) |
| Forest spread | Forest turns nearby meadow, and fields by way of meadow, into scrub and then woodland, unless grazing or farming keeps the land open. Built after grazing pressure: open land next to forest reaches scrub in 8 years and forest in 30; a field in use, a house, a green, a meadow mown that year, work in the last year or enough grazing keep it open; heath closes like meadow (backlog VB-091) | Decided; Agreed (rates), 30 Oct |
| Grazing | Herds of wild and domestic animals graze, and grazing pressure shapes the land (see Animals) | Decided |
| Worn paths | Where pawns walk often, trodden paths show in the world; a path speeds up walking, so routes prefer existing paths and pawns come to share them | Decided, 30 Oct |
| One owner of land | One owner of land (sim/land) takes a tile into use, releases it, and marks its ground (wild, worked, the green, a house); every use goes through it (fields, meadows, houses, greens, plots, settlers' sites, common fields), so the records of use never drift apart. It answers what a holder holds (a household its house, fields and meadows; a village its green, common fields and plots), and it gives the one answer why a tile may not be taken for a use (its ground, then claimed, built on, in use, outside the farm's block), the same for a head's search and the player's verb; each use names what its ground must be (fields, meadows so far; the rest as their sites are scored). A site for each use is then scored on one scale, days of survival per hour of making and walking, by the generator and heads alike: meadows first (their hay a year in the food it brings through the herds, against the mowing, the making over five years and the walks; reached out by the house's gate and by land all year, as fields; the values Proposed), then houses, the torp and common fields, new village sites. Generated villages may look different once they use these scores | Decided, Kim, 13 Dec |

#### Making a hay meadow

A hay meadow is built land: it has to be found, claimed and prepared before it yields hay, and it can be private or common. (Decided; the steps are Agreed)

1. **Find a suitable tile:** open grass, a shore, or damp ground where hay grows well; northern Swedish farms also mowed mires and lakeshores.
2. **Claim it** as a tile claim, for the household or for the village.
3. **Clear it** of scrub and the worst stones, which takes longer on stony ground.
4. **Fence it into the infield** where animals graze nearby.

A meadow is not raked in spring (no *fagning*; Kim, 30 Nov).

After mowing, herds may graze the regrowth (*efterbete*). A meadow left unmown and ungrazed falls under the forest-spread rule.

#### Grass and hay (Decided, Kim, 2 Dec)

- **Grass is a stock on each tile,** counted in cow-days (a cow's day of fodder). It grows through spring and summer, about 1.8 times what a tile can hold over the year, but stays capped until it is grazed or mown. The herds eat it down, and a herd moves on when its pasture no longer holds a day's grass. Milk follows the grass the herds ate.
- **Hay is the standing grass, mown.** It grows again after mowing, so a tile can be mown twice in a year, or grazed.
- **More grass** grows on wet ground (by a river or open water) and on cleared land: clearing a meadow raises its hay.
- **Where:** hay can be made on any meadow or heath (heath gives less). A household mows its own hay tiles, unclaimed land and its village's outland, first come first served: one farm at a time on a tile, and another may mow it once it has grown again.
- **A hay tile is closed to grazing** from spring until it is mown.
- **When to mow:** haymaking opens once the grass stands full, on summer day 2.

#### Grazing at low cost (Agreed, see Animals)

- **Herds, not individuals:** animals live as herds with a species, a count and a home range.
- **One number per tile:** grazing pressure, updated once a game day from the herds whose ranges cover the tile; about 56,000 values, a negligible cost.
- **Pressure feeds forest spread:** it decides whether meadow near woodland stays open, and heavy grazing thins it.
- **Pressure costs milk:** a pasture grazed beyond what one herd's week leaves on it gives the cows less (Animals, Customs of the animals; Decided, 16 Nov).
- **Near the camera:** each herd shows a handful of animal sprites wandering inside its range; the same few stand for the whole herd.
- **Farther out:** grazing shows only in the painted ground as shorter, browner grass, repainted for an area only when its pressure has changed enough.
- **Individuals where the story needs them:** a herd's cattle, by name (Agreed, 31 Oct); hunting and herding act on the herd.
- **Pressure where herds graze:** a herd adds pressure only on the tile it grazes with its herder, which fades by half each year as worn paths do; cheaper than updating every tile of a home range, and it shows where herds have been (Agreed, 31 Oct; backlog VB-136).

### Claims, ownership and territory

Ownership and claims are tracked on tiles: every tile has an owner, and any entity may hold a claim on it that is realised (in force) or unrealised (wanted). (Decided)

| Aspect | Design | Status |
| --- | --- | --- |
| Ownership | Each tile records its owner (none, a household or a village); the village commons belong to the village, and an empty farm's tiles pass to its village | Decided |
| Claims | Entities can claim tiles they do not own: realised, or unrealised, such as a pawn who wants to turn a commons tile into a field | Decided |
| Who may claim | Households, villages and pawns | Agreed, 30 Oct |
| Expiry | An unrealised claim decays linearly after 3 years without work on the tile, and can be renewed | Decided, 30 Oct |
| Disputes | Two claims on one tile are settled by a custom, “Disputed claims” (see Custom dimensions) | Decided, 30 Oct |
| Fields and meadows | Claimed tile by tile before they are made, for a household (private) or the village (common) | Decided |
| Overlay | Ownership and claims, realised and unrealised, can be shown as a map overlay; a simple first version tints tiles by owner | Decided |
| Filters | As for resource stores and family trees: any level and dimension of entity can be chosen (pawn, family, household, village, city, culture and more). The first version filters by household and village, with the selected entity highlighted; culture later | Decided (Agreed: first version, 30 Oct) |
| Challenge | The overlay and filter systems must be both modular and performant | Open challenge |

A household making a new field first claims its meadow tile (Decided). Claims on empty farms would become tile claims under this model too (Proposed).

#### Infield, outland and wilderness (claims review, 1 Nov)

Land lies in three rings, as in the medieval village: the infield of houses, fields and meadows (*inägor*), held by households, with the green and plots held by the village; the village's outland (*utmark*), its common pasture, wood and land to take in, held by the village; and wilderness, held by nobody. Review and sources: `docs/review-claims.md`. (Decided by Kim, 1 Nov: the parts and their effects; numbers Proposed)

| Aspect | Design | Status |
| --- | --- | --- |
| Outland | Claimed by need at each autumn meeting: free tiles nearest the green, within 8 walking steps, until the village holds about 8 tiles of outland a farm; the nearest forest first when it holds none | Decided (by need), Proposed (numbers), 1 Nov |
| A year and a day | An outland claim that stands unopposed until the next meeting becomes village land; the village claims a tile another village wants only when it lies nearer its own green | Decided, 1 Nov |
| Borders | Two villages claiming one tile: villages of one gathering wait for it, and the dispute is heard on its last day by the present holders of the other villages, by the Disputed claims custom most of the district's villages hold, a tie going to the older claim (see The gathering); villages with no gathering settle it at the meeting by the custom both hold (if they differ, the culture's). The border is marked with cairns (*rå och rör*), drawn on the map and told in the log | Decided, 1 Nov; gathering, 29 Nov |
| Border pressure | A village still short of outland once no free land is left in its reach may claim the outland of a neighbour that holds more a farm (at most 4 tiles a meeting); the holder's right is the oldest claim, so under "the first claim stands" the holder keeps it and under "the meeting decides" the village with more voices takes it; a village with no occupied farm cannot defend its land; a cairn keeps the loser off a tile for 3 years | Decided (pressure), 2 Nov; Proposed (rule and numbers) |
| Border grudges | The losing village's holders remember the winners' holders ("Won the border from us"), fading over 3 years; its households lean towards the rules that would have let it win | Decided, 1 Nov |
| Taking in land | Households and plots take in land only from their own village's outland or from wilderness, never from another village's land or claims | Decided, 1 Nov |
| Grazing the outland | A village's outland is its common pasture: its own households graze it by the custom "Grazing on the commons", and another village's herds only where that custom is "open" (Animals, Customs of the animals) | Decided, 16 Nov |
| Settlers | New villages are founded in wilderness only | Decided, 1 Nov |
| The commons wood | Chosen in the village's own land when it holds forest. From VB-326 an area of tiles (Land and ecology, The village's wood): those in the village's own land first, and its outland claim counts the rest as need | Decided, 1 Nov; Decided, 10 Nov (an area) |
| Stakes | A field or meadow project stakes an unrealised claim; breaking the ground makes it the household's; a household with no free tile within reach may contest a neighbour's claim weakened below half (about 18 months unworked); the custom decides and the loser remembers it ("Took our claim") | Decided, 1 Nov |
| Birthright | When a farm empties, its last holder's family keeps a birthright claim on it (*bördsrätt*) for 20 years, which puts them first under "kin first" (VB-033) | Decided, 1 Nov |
| Land and tax | The land each household and village holds, by ring and kind, is counted in one place, as the base for a land tax and for landholding elites later | Decided (as a base), 1 Nov |

#### The player's domain (Kim, 20 December 2026)

The played pawn's household gathers land and dependents into a domain, shown in a lens of its own and counted on the top bar beside its
standing. Explored in the project thread "Explore land claims and the player's domain" (mock: a real island, populous seed 7 at year 25).

| Aspect | Design | Status |
| --- | --- | --- |
| Staking, first | Three ways, each with a brake: **stake** free land (wilderness or the own village's outland) as a tile act, a trip to raise a cairn or blaze a tree, an unrealised claim that fades as any does (Claims, Expiry); **claim by use** (*hävd*): mowing, grazing, cutting or fishing on unheld land starts or renews the household's claim there; **challenge** a neighbour's stake weakened below half (Stakes, above), settled by "Disputed claims", the loser remembering it | Decided, 20 Dec |
| Pressing rights, later | Claims on land another holds, by kin right (Birthright), by a debt or by office, pressed at the meeting, wait on land sale and the debt work | Decided (as later), 20 Dec |
| Whose domain | The played pawn's household's | Decided, 20 Dec |
| Rings of dependents | A household tied to the domain's by a live due, in rings: **yours** (the household and the land it owns); **bound** by duty (torp days, tenancy rent, servants' wages); **leaning** (grain and credit loans, debt days, patronage days); **the village**, for an alderman (its other farms, green and commons; the keep is this ring). A craft order makes no dependent | Decided, 20 Dec |
| The alderman's village | By the custom "What the alderman holds" (Customs and culture): **direct**, the village shown and counted as the alderman's holding; **indirect**, as his sway only. For now it changes only how the domain is counted and shown; what it does in play is open | Decided, 20 Dec |
| Counted | Both ways: in land, the tiles weighted by ring (own 1, a bound household's ½, a leaning one's ¼, the village's ¼ direct or 1/10 indirect), and in people, the living in each ring | Decided (both), 20 Dec; the weights Proposed |
| Standing apart | Standing is reported beside the domain, never added to it | Decided, 20 Dec |
| Shown | A Domain lens of its own beside the Land lens (The player, commands and views), never always on: every tile shaded, the domain in the house's colour by ring (own solid, bound light, leaning hatched, the village filled under direct and a dashed border under indirect, claims a dashed inner ring), the rest greyed; each household's house labelled with its ring's icon and its people. The domain and standing stand on the top bar | Decided, 20 Dec |

#### One scope model for overlays, stores and trees (Agreed, 30 Oct)

- **A scope** is an entity level, the entities chosen, and a dimension (owns, claims, uses, works, is kin of). The same scope drives the ownership overlay, the store views and the family tree.
- **A membership graph** links the entities: pawn to household, household to village, village to culture; families cut across households. Each view asks the graph for the tiles, stores or people in scope.
- **Compact tile data:** one owner per tile, and claims as a short list per tile, since most tiles have none.
- **Cached overlay:** drawn per map chunk; when ownership or claims change, only the chunks they touch are redrawn.
- **Cheap filtering:** changing the filter recolours from the cached data; nothing is recomputed from the simulation.

### Land and rights (slice 5, 11 November)

Proposed by slice 5's plan (backlog VB-184, 11 November 2026). The Decided rows of Claims, ownership and territory stand: every tile
still records its owner. What slice 5 adds is that the one who owns a holding and the one who works it may differ.

| Aspect | Design | Status |
| --- | --- | --- |
| A bundle of rights | Land is held as a bundle of rights per holding (own, use, occupy, develop, graze, gather, fell, fish, pass), after Honoré (1961). A right may hang off another (a tenancy off the owner's right), so ownership can pass while tenancies stand; foreclosure usually changes who is owed, not who farms | Proposed (target-v2, section 4.3) |
| Slice 5's rights | Only `own` and `use` are held apart. Grazing rights are the row Grazing on the commons, below (VB-141's plan), `develop` with the mill (slice 6), `pass` with built ways (slice 10). A holding is a farm (its house and yard), a field or a meadow; most holdings have one holder of both rights, and only those held apart are recorded, so the cost follows tenancies, not tiles | Proposed, 11 Nov |
| Owner and user | Each tile records the household or village that works it (the user, which every rule of work reads, as the owner is read today) and, where another owns it, its owner, the tenancy's start and its rent. The Land overlay shows both: the owner's tint, the user's edge | Proposed, 11 Nov |
| Tenancy | Land worked by a household that does not own it, for rent: a fixed rent in kind (*avrad*), delivered on one day at the year's reckoning, which the owner may forgive in a bad year as a Decision, for 6 years, renewed as a Decision (Kim, 7 Dec; A big man's estate). The avrad is 0.3 of the holding's harvest in a median year (its rotation's courses by turns, at its soil when let), set when it is let and owed whatever the year brings; no days of labour besides it. The lease runs 6 years from its letting or its renewal; as it runs out the owner's head decides: renew it (the avrad set anew at the holding's soil) or give notice, and the tenancy ends (Moving out through Decisions, A refused tenancy); until it decides, the old terms hold. A rent its tenant could not pay at the reckoning the owner's head may forgive, booked as goodwill. A head not played weighs both by its opinion of the tenant's holder, its generosity, and whether the tenant is short of grain or owes it rent (starting values, Proposed). Within its term a tenancy passes with its household at the handover if the owner's holder agrees (it does unless its opinion of the heir is below 0); it ends when the tenant household dissolves or leaves, and the owner then works the land itself or lets it again, a farm to a landless couple of its village as an empty farm is claimed. A vacant tenancy is a home: under "with the land" a landless couple may marry onto it | Decided, 7 Dec (Kim: the avrad as the only rent, forgiving it a Decision, a term of 6 years renewed as a Decision); 13 Dec (Kim: the avrad 0.3 of a median year, a starting value; the labour days dropped, for now); the rest Proposed, 11 Nov |
| Proposing a tenancy | An owner lets land by proposing a tenancy to a household, as an offer it may refuse; no tenant is ever forced. The owner picks whom to propose to, for instance a household with many hands and little land; after giving notice it chooses the next tenant the same way, or works the land itself | Decided, 14 Dec (Kim) |
| Spare land is let | A household with more land than its hands can work proposes a tenancy for the spare field instead of giving it back to the village for nothing | Decided, 14 Dec (Kim) |
| The rent's size | The rent leaves the tenant a little over sustenance from the field: what the field brings, less its seed and the tenant's keep for the work, less a small margin, is the owner's. The avrad's 0.3 of a median year is the starting value until the rule is measured | Decided, 14 Dec (Kim: the rule); Proposed (its margin) |
| Foreclosure | A ruling of land (Exchange, Loans, obligations and cases) splits a field off the debtor's farm, the field of least worth first: `own` passes to the creditor's household, `use` stays with the debtor's, now its tenant. The house and yard go last, with the last field; the old family is then the tenant of all of it. Repeated, a household comes to own several farms, each worked by its old family (target-v2, trace 7.1) | Proposed, 11 Nov |
| Splitting between heirs | Under "land split between heirs" the same split gives a sibling fields (VB-034); until the sibling's house stands, the old household works them and owes their avrad: a tenancy's relation, under one rent rule (Kim, 13 Dec). A farm held in trust (VB-309) is the same relation with the whole harvest | Agreed, 30 Oct (the rule); Proposed (as a split of rights), 11 Nov |
| Land is bartered and sold | Land may be bartered and sold, and is dear. "Land is not sold" (Proposed, 11 Nov: it changed hands by inheritance, claims, splits and foreclosure only) was a stand-in to let development go on, and no longer stands. Land changes hands by those and by sale or barter between two households, as one offer (the offer's one shape) answered by the holder and the buyer. It is dear by mechanism, never by a price rule (Mechanisms, not prescriptions), as the rows below say | Decided, 25 Nov (Kim) |
| Land's worth | Years of what it yields its holder above the work it takes. `SHARES.perField` (120 rations), the worth of heirs' shares and of the debt remedy, is the starting worth; the design pass checks it against a field's net yield on the reference runs and states how many years of yield a field costs | Proposed, 25 Nov |
| Why a holder sells | A judgement (A judgement is never a die): what it is given against what the land gives it, its heirs' places (a child loses the rung of heir to the farm), the means to marry, and its class by land. So a household sells mostly in need, and land passes in a dearth as it does by debt, sooner (Hunger presses, the feast binds) | Proposed, 25 Nov |
| The kin's right | A custom, differing between villages (Customs may prescribe): inherited land offered for sale is offered first to the seller's kin, who may also redeem it from an outsider within a term; land the holder bought is free of it. After medieval Swedish law (*bördsrätt*, the offer to kin, *lagbjudning*; inherited land, *arv*, against land acquired, *avlinge*; from the standard literature, not checked). It keeps land in lines and is, beside debtors' politics, the brake on concentration that a market in land needs | Proposed, 25 Nov |
| A public act | A sale or barter of land is witnessed at the village's meeting, or before its alderman between meetings, so the village knows who holds what; title moves at once, the price's goods by a journey | Proposed, 25 Nov |
| Payment | In goods of the worth table (beasts, grain in whole quanta, later things of worth and coin), and in part as an obligation over years owed by the buyer's household | Proposed, 25 Nov |
| Watched | Land concentration, a balance property (Balance loops and targets), moves sooner with a market than by the debt road. Slice 5's band reports it, with the share of land that changed hands by sale, and the wrap-up names the brake that held | Proposed, 25 Nov |
| A field sold to a neighbour | Built (`sim/landsale`). At its village's autumn meeting a household whose loans and rents past due pass what it can pay offers its poorest field, its last only with the farm. The households within a day's walk bid from the grain they can spare: a field is worth 14 years of its rent to the least ambitious head, 20 to the most. The price is what the second would give, never less than 14 years' rent, so poor fields sell for less than good ones, and with no neighbour able to pay none is sold. Near kin able to pay come first. What the seller owes the buyer is met first, the rest is grain fetched from the buyer's house, and the seller farms the field on as its tenant | Decided, 27 Dec (Kim: built, each field priced by its rent); Proposed (the numbers, `LANDSALE`) |
| Land sold by and to the player | A played head is asked first when a neighbour sells, at what the best other would give; at its no or its silence the field goes to that one. Its own fields are never sold for it: it sells any of them when it likes, to the neighbour and at the price the same rule finds. Not built: asking a neighbour for land it has not offered, barter for goods other than grain, payment over years, and the kin's right to redeem | Decided, 27 Dec (Kim: buying and selling for the player too); Proposed (the form) |
| Grazing on the commons | The right `graze` on a village's outland is the village's, granted to each of its households for a year by the custom "Grazing on the commons", as a stint in cow-equivalents (Animals, Customs of the animals). On a let holding the stint follows `use`: it is the tenant's. Hunting gets a kind of its own, `hunt`, beside `gather` and `fish` (Proposed) | Decided, 16 Nov (VB-141; built after VB-311, by VB-710) |
| Passage | The village grants passage for its own land; every other holder must agree, the Crown included. A practice says whether one may cross another's meadow and pasture or keep to ways; fields and yards are never crossed | Decided, 3 Nov (passage); Proposed (the practice) |

[Design index](../../design.md#sections-2-to-17) · ← [5. Inheritance, expansion and other bodies](05-inheritance-expansion-and-other-bodies.md) · [7. Work: opportunities, plans and tasks](07-work-opportunities-plans-and-tasks.md) →
