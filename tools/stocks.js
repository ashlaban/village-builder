// The stocks map (VB-337): for each stored quantity of a household, a farm, a village and a tile, the modules that add to it, those that take
// from it, and those that read it without writing it; and, written by hand, what happens when there is none.
// node tools/stocks.js            a table a quantity, then the quantities read by nothing and those only shown
// node tools/stocks.js --json     the same as JSON
// Built on the writes map (tools/writes.js): its fields' write sites and read sites, by module and line, and the calls of sim/stores' operations
// (put, take, takeSpare, move, cook, harvest, spoil, dug, start, brew, pour, spoilAle, villageDay) with their good and reason, found in the
// modules' syntax (acorn). A line is placed in its function (the innermost named one; a job kind's property as `kind.property`).
// - adds and takes: a store operation (by its good; a grain call is the village's when its holder or reason names a village), or a direct
//   write: `+=`, `++` and push add; `-=`, `--`, filter, splice, shift and pop take; `=` and `*=` set. A take is a use unless its reason
//   is a loss (spoilage, burn) or a transfer between holders (gift, share, handingOn, provisions, start, moving), or, for a direct write, its
//   function is one of the line's `losses`.
// - reads: a read site in the simulation (not sim/stores, sim/saves or the generator) in a function that does not change the quantity;
//   reads in its own job kinds' `available` and `urgency` are not counted (they only refill it).
// - marked `read by nothing`: no read and no use in the simulation; `shown only`: besides, its own job kinds do not read it either and the
//   page shows it.
// The table QUANTITIES below is written by hand, a line a quantity with what its lack costs (`none`); every field of the `@state` lines of
// households, farms, villages and tiles is either in a line or tagged `// @notstock FIELD: why` beside its @state line (VB-1941), which
// tests/review-tools.js checks (npm test). A new stored quantity adds its line here, with its `none`; a new field that is none, its tag.
require('./help.js')(__filename);
const fs = require('fs'),
  path = require('path'),
  acorn = require('acorn'),
  Writes = require('./writes.js');
const { readSource } = require('./lib/source.js');
const ROOT = path.join(__dirname, '..');

// ---- the table, by hand: a line a stored quantity ----
// fields: the writes map's fields it is (entity.field); covers: other @state fields it stands for; good, holder: its sim/stores good and holder,
// when it moves through the stores; kinds: the job kinds that fill it; losses: functions ('module:function') whose direct takes lose it.
const QUANTITIES = [
  {
    id: 'grain',
    of: 'household',
    name: 'grain',
    unit: 'rations',
    fields: ['household.grain'],
    good: 'grain',
    holder: 'household',
    kinds: ['haul'],
    none:
      'meals and the larder feed the household; then the seed is eaten and fields go unsown; then its members go hungry, slow and lose ' +
      'health (sim/hunger), and it asks kin and the village for food (sim/help)',
  },
  {
    id: 'meals',
    of: 'household',
    name: 'meals',
    unit: 'rations',
    fields: ['household.goods.meals'],
    good: 'meals',
    holder: 'household',
    kinds: [],
    covers: ['household.goods'], // the goods' one record, its rows by good below
    none: 'the household eats its gathered food as it is, then its grain uncooked, a ration of it feeding ECON.uncooked (0.75; sim/hunger, VB-119, VB-327)',
  },
  {
    id: 'flour',
    of: 'household',
    name: 'flour',
    unit: 'rations',
    fields: ['household.goods.flour'],
    good: 'flour',
    holder: 'household',
    kinds: ['grind'],
    covers: ['household.quern'],
    none:
      'the cook puts grain in the pot unground, ECON.unground (1.25) grain a ration (sim/pot); a household with a working quern grinds more ' +
      'while it has grain above its seed reserve (sim/quern, VB-009)',
  },
  {
    id: 'fresh',
    of: 'household',
    name: 'fresh food (fish, gathered food)',
    unit: 'rations',
    fields: ['household.fresh'],
    kinds: ['fish', 'gather'],
    none:
      'the pot is of grain and dried fish alone, a pot of one source in summer, fishing for the pot is posted (it waits while fresh fish ' +
      'covers 2 days, VB-388), and fishing and gathering are more urgent (sim/pot, VB-119)',
  },
  {
    id: 'larder',
    of: 'household',
    name: 'the larder (meat, salt meat, milk, butter, dried fish)',
    unit: 'rations',
    fields: ['household.larder'],
    kinds: ['slaughter', 'salt', 'milk', 'dry'],
    none: 'meals and grain feed the household alone',
  },
  {
    id: 'rack',
    of: 'household',
    name: 'fish by the drying rack',
    unit: 'rations',
    fields: ['household.goods.rackFish'],
    good: 'rackFish',
    holder: 'household',
    kinds: ['rackfish', 'fish'], // fish: the catch for the pot beyond what is eaten before it spoils (sim/drying, VB-388)
    none: 'nothing to split and hang: the drying job is not posted, and another catch for the rack may be (sim/drying, VB-300)',
  },
  {
    id: 'wood',
    of: 'household',
    name: 'the woodpile',
    unit: 'loads',
    fields: ['household.goods.wood'],
    good: 'wood',
    holder: 'household',
    kinds: ['firewood'],
    none: "the day's fire takes what there is and the house is cold (hh.cold, sim/hunger): health falls, no meal is cooked, and the firewood job comes first (VB-327)",
  },
  {
    id: 'timber',
    of: 'household',
    name: 'timber home, not yet cut',
    unit: 'loads',
    fields: ['household.goods.timber'],
    good: 'timber',
    holder: 'household',
    kinds: ['wood', 'firewood'],
    none: 'nothing to cut at the house: the firewood job is not posted, and the felling of the woods is (sim/wood, VB-1653)',
  },
  {
    id: 'stone',
    of: 'household',
    name: 'the stone heap',
    unit: 'loads',
    fields: ['household.stone'],
    good: 'stone',
    holder: 'household',
    kinds: ['pick', 'quarry'],
    none:
      "the house is not raised onto a stone foundation; stone is picked or quarried for it (sim/building, VB-332); the village's well, " +
      'when its village digs one, waits until a heap holds a load to carry to the green (sim/green, VB-058)',
  },
  {
    id: 'memorials',
    of: 'farm',
    name: "memorial stones set on the farm's tile",
    unit: 'stones',
    fields: ['farmstead.memorials'],
    kinds: ['raiseStone'],
    covers: ['pawn.inherited'],
    none: 'no stone is raised for the dead; the heir has none of its standing (a term read in closed form, at most 3 records a farm; sim/memorial, VB-745)',
  },
  {
    id: 'whetstones',
    of: 'household',
    name: 'spare whetstones (by kind)',
    unit: 'whetstones',
    fields: ['household.whetstones'],
    good: 'whetstone',
    holder: 'household',
    kinds: ['whet'],
    covers: ['household.whetstone', 'household.grindstone'],
    none: 'the tools wear at their full rate; a household with slate or sandstone to hand cuts whetstones, one without asks the fair (sim/whetstone, VB-743)',
  },
  {
    id: 'clay',
    of: 'household',
    name: 'clay',
    unit: 'loads',
    fields: ['household.goods.clay'],
    good: 'clay',
    holder: 'household',
    kinds: ['dig'],
    covers: ['household.digAt'],
    none: 'no pots are fired: the store crocks break and are not replaced (sim/pottery)',
  },
  {
    id: 'ore',
    of: 'household',
    name: 'ore (by kind)',
    unit: 'loads',
    fields: ['household.ore'],
    good: 'ore',
    holder: 'household',
    kinds: ['dig', 'smelt'],
    none: 'no bloom is smelted at home: the tools wear to the wooden ceiling unless iron is bought (sim/ironwork; VB-359, VB-736)',
  },
  {
    id: 'charcoal',
    of: 'household',
    name: 'charcoal',
    unit: 'sacks',
    fields: ['household.goods.charcoal'],
    good: 'charcoal',
    holder: 'household',
    kinds: ['charburn', 'smelt', 'smeltcopper', 'mendtools', 'forge', 'melt', 'beatkettle', 'beatpot'],
    none: 'nothing is smelted, and a forge does no iron work until a burning is carried home (sim/charcoal, sim/ironwork, VB-2246)',
  },
  {
    id: 'peat',
    of: 'household',
    name: 'the peat stack',
    unit: 'units',
    fields: ['household.goods.peat', 'household.peatCut'],
    good: 'peat',
    holder: 'household',
    kinds: ['dig'],
    none: "the day's fire burns wood alone, and the household cuts more of it, and in summer more peat (sim/hunger, sim/dig, VB-367)",
  },
  {
    id: 'tar',
    of: 'household',
    name: 'tar',
    unit: 'barrels',
    fields: ['household.goods.tar'],
    good: 'tar',
    holder: 'household',
    kinds: ['tarburn'],
    none:
      'the house is not tarred and wears at the plain rate, and a boat due a barrel leaks, fishes at half and after BOAT.lostYears is lost; ' +
      "the pit's household burns more in early summer (sim/tar, sim/drying, VB-301)",
  },
  {
    id: 'ale',
    of: 'household',
    name: 'ale',
    unit: 'barrels',
    fields: ['household.goods.ale'],
    good: 'ale',
    holder: 'household',
    kinds: ['brew'],
    covers: ['household.poured', 'household.aleSour'],
    none: 'no barrel is poured at an occasion, and the host gains no standing by it (sim/society)',
  },
  {
    id: 'hay',
    of: 'household',
    name: 'hay in the barn',
    unit: 'units',
    fields: ['household.goods.hay'],
    kinds: ['hay'],
    losses: ['sim/byre:spoilHay'],
    covers: ['household.haySpoilt'],
    none: 'stalled animals go unfed: they grow lean and, after HERD.starveDays, the weakest die (sim/byre); the autumn count culls to the hay (sim/byre)',
  },
  {
    id: 'pasturemilk',
    of: 'household',
    name: 'the milk at the pasture, and on its way home',
    unit: 'rations',
    fields: ['household.grazing'],
    kinds: ['herd'],
    none: 'no milk comes home with the herder: the household eats its other food (sim/hunger)',
  },
  {
    id: 'manure',
    of: 'household',
    name: 'the manure heap',
    unit: 'loads',
    fields: ['household.manure'],
    kinds: ['manure'],
    none: 'fields are not manured: neither their soil nor their tilth is raised; with the soil at its cap, up to TILTH.surplus loads a field-year go to tilth alone (sim/fields)',
  },
  {
    id: 'salt',
    of: 'household',
    name: 'salt',
    unit: 'measures',
    fields: ['household.goods.salt'],
    good: 'salt',
    holder: 'household',
    kinds: ['saltboil'],
    covers: ['household.saltAt'],
    none: 'the meat is smoked, not salted, and keeps worse (HERD.smokeLoss; sim/byre saltDone, VB-700)',
  },
  {
    id: 'pots',
    of: 'household',
    name: 'pots',
    unit: 'pots',
    fields: ['household.goods.pot'],
    good: 'pot',
    holder: 'household',
    kinds: ['fire', 'breakpots'],
    none: 'the grain store loses its whole share to damp and mice, not POTS.save less of it by the part the pots cover (sim/pottery, sim/hunger, VB-366)',
  },
  {
    id: 'metal',
    of: 'household',
    name: 'metal (by kind: iron blooms, copper bars; tin, lead and bronze bars, none made yet)',
    unit: 'blooms or bars',
    fields: ['household.metal'],
    good: 'metal',
    holder: 'household',
    kinds: ['smelt', 'mendtools', 'forge', 'melt', 'smeltcopper', 'beatkettle', 'beatpot'],
    covers: ['household.tools'],
    none: 'the tools are mended only to WEAR.wooden: ploughing, reaping, mowing and felling go at 1 - WEAR.share × (1 - WEAR.wooden) of the rate at best (sim/toolset, VB-701, VB-121)',
  },
  {
    id: 'spareTools',
    of: 'household',
    name: 'spare tools (ploughshares, spades, sickles, scythes, axes, by grade)',
    unit: 'tools',
    fields: ['household.spareTools'],
    good: 'tool',
    holder: 'household',
    kinds: ['forge', 'melt'],
    none: 'the tool in use is mended or a new one forged when it is worn; its work goes slower by up to WEAR.share meanwhile (sim/toolset, VB-2243)',
  },
  {
    id: 'poles',
    of: 'household',
    name: 'fence poles',
    unit: 'poles',
    fields: ['household.goods.poles'],
    kinds: ['poles', 'mend'],
    none: 'a fence stretch is patched to POLES.patch, not mended whole, and wears below its mending mark again sooner (sim/ironwork mendTo, VB-121)',
  },
  {
    id: 'hides',
    of: 'household',
    name: 'hides',
    unit: 'hides',
    fields: ['household.goods.hide'],
    good: 'hide',
    holder: 'household',
    kinds: ['hunt', 'slaughter'],
    none: "no shoes are made and the harness is not mended; a household lacking a year's hides values one at its worth, and takes one at the fair or as a gift (sim/leather, VB-424, VB-911)",
  },
  {
    id: 'shoes',
    of: 'household',
    name: 'shoes',
    unit: 'pairs (by the wear left)',
    fields: ['household.goods.shoes'],
    good: 'shoes',
    holder: 'household',
    kinds: ['cobble', 'wear'],
    none: 'its walkers go barefoot: nothing is barred or slowed by it yet (sim/leather, VB-911)',
  },
  {
    id: 'harness',
    of: 'household',
    name: "the team's harness",
    unit: '0..1',
    fields: ['household.harness'],
    kinds: ['harness'],
    none: 'a worn harness: nothing is barred or slowed by it yet (sim/leather, VB-911)',
  },
  {
    id: 'wool',
    of: 'household',
    name: 'fleeces',
    unit: 'fleeces',
    fields: ['household.goods.wool'],
    kinds: ['shear', 'spin'],
    none: 'nothing is spun: the yarn and the cloth are not made (sim/textile, VB-362)',
  },
  {
    id: 'yarn',
    of: 'household',
    name: 'yarn',
    unit: 'hanks',
    fields: ['household.goods.yarn'],
    good: 'yarn',
    holder: 'household',
    kinds: ['spin', 'weave'],
    none: 'nothing is woven; spinning goes on while there are fleeces, up to the yarn target, TEXTILE.yarnStock hanks by default (sim/textile, VB-362)',
  },
  {
    id: 'cookpot',
    of: 'household',
    name: 'spare cooking pots',
    unit: 'pots, by grade',
    fields: ['household.cookpots'],
    good: 'cookpot',
    holder: 'household',
    kinds: ['fire', 'breakpots', 'fair'],
    none: 'no spare: once the pot in use breaks the household cooks improvised (sim/pottery, VB-2216)',
  },
  {
    id: 'crockery',
    of: 'household',
    name: 'spare clay crockery',
    unit: 'sets, by grade',
    fields: ['household.claysets'],
    good: 'crockery/clay',
    holder: 'household',
    kinds: ['fireware', 'breakware', 'fair'],
    none: 'no spare: once the clay set in use breaks the household eats from wood, with no variety (sim/crockery, VB-2226)',
  },
  {
    id: 'kettle',
    of: 'household',
    name: 'copper kettles',
    unit: 'kettles, by grade',
    fields: ['household.kettles'],
    good: 'kettle',
    holder: 'household',
    kinds: ['beatkettle', 'wornthrough', 'fair'],
    covers: ['household.kettle'],
    none: 'a brewing gives a barrel for BREW.hours, not KETTLE.barrels for KETTLE.brewHours (sim/copper, VB-739)',
  },
  {
    id: 'hanging',
    of: 'household',
    name: 'embroidered hangings',
    unit: 'hangings, by grade',
    fields: ['household.hangings'],
    good: 'hanging',
    holder: 'household',
    kinds: ['stitch', 'wornthrough', 'fair'],
    none: 'no house treasures: none of their standing (sim/hangings, VB-2280)',
  },
  {
    id: 'rooftile',
    of: 'household',
    name: 'roof tiles',
    unit: 'loads',
    fields: ['household.goods.rooftile'],
    good: 'rooftile',
    holder: 'household',
    kinds: ['tilefire', 'layroof', 'fair'],
    covers: [],
    none: 'the house keeps its turf roof (sim/roof, VB-369)',
  },
  {
    id: 'ironware',
    of: 'household',
    name: 'ironware',
    unit: 'lots',
    fields: ['household.goods.ironware'],
    good: 'ironware',
    holder: 'household',
    kinds: ['ironware', 'melt', 'build', 'wornthrough', 'fair'],
    covers: ['household.ironset'],
    none: 'it burns a tenth more firewood and builds with wooden pegs (sim/ironware, VB-2417)',
  },
  {
    id: 'cookpot/iron',
    of: 'household',
    name: 'iron cooking pots',
    unit: 'pots, by grade',
    fields: ['household.ironpots'],
    good: 'cookpot/iron',
    holder: 'household',
    kinds: ['beatpot', 'wornthrough', 'fair'],
    covers: ['household.ironpot'],
    none: 'the household cooks in clay pots, or improvised with none (sim/ironpot, VB-2229)',
  },
  {
    id: 'cloth',
    of: 'household',
    name: 'cloth',
    unit: 'lengths, by grade',
    fields: ['household.cloth'],
    good: 'cloth',
    holder: 'household',
    kinds: ['weave', 'dress'],
    none: 'nothing yet: people go in rags once their dress wears out (sim/dress, VB-363)',
  },
  {
    id: 'loom',
    of: 'household',
    name: 'the loom',
    unit: 'built or not',
    fields: ['household.loom'],
    kinds: ['loom'],
    none: 'no weaving: the yarn waits at its target, TEXTILE.yarnStock hanks by default (sim/textile, VB-362)',
  },
  {
    id: 'ard',
    of: 'household',
    name: 'the ard',
    unit: 'built or not',
    fields: ['household.ard'],
    kinds: ['ard'],
    none: 'the oxen draw no plough: the fields are tilled by spade (sim/ard)',
  },
  {
    id: 'house',
    of: 'farm',
    name: 'house condition',
    unit: '0..1',
    fields: ['farmstead.condition'],
    kinds: ['repair', 'restore'],
    covers: ['farmstead.condAt', 'farmstead.tarredUntil'],
    none:
      'a worn house gives less standing (houseTerm, sim/house); an empty farm wears to a ruin under 0.15 and takes its claimant ' +
      'more hours to restore (sim/farmclaims)',
  },
  {
    id: 'fence',
    of: 'farm',
    name: 'fence condition',
    unit: '0..1 a stretch',
    fields: ['fence.cond'],
    kinds: ['mend'],
    covers: ['farmstead.fence', 'village.fence'],
    none: 'nothing but the mending job: a broken fence keeps no animal out or in',
  },
  {
    id: 'villageGrain',
    of: 'village',
    name: "the village store's grain",
    unit: 'rations',
    fields: ['village.grain'],
    good: 'grain',
    holder: 'village',
    kinds: ['haul'],
    none: 'a household short of food gets nothing from the village when its kin cannot help (sim/help), and a common field is not sown (VB-100)',
  },
  {
    id: 'millLoads',
    of: 'village',
    name: "the loads laid by for the village's mill (stone, timber, iron; VB-093)",
    unit: 'loads, blooms',
    fields: ['village.mill'],
    kinds: [],
    none: "the village founds no mill until its households' stores have given them all at its moving rounds (sim/mill)",
  },
  {
    id: 'stake',
    of: 'pawn',
    name: "a pawn's stake: grain of its own, shares paid out (VB-032) and a servant's wages (VB-637), lying where it lives",
    unit: 'rations',
    fields: ['pawn.stake'],
    kinds: [],
    none:
      "nothing is lost: a party for new land takes its provisions from its old households' grain (sim/settle, sim/farmclaims), the means to " +
      "marry are the home's store alone (sim/matching meansOf), and a new household starts on what its old one gives (sim/cottage)",
  },
  {
    id: 'keepOwn',
    of: 'keep',
    name: "the retired's own (VB-2097): a keep's `saved`, grain set aside as its pawn's in its household's store, at most a year's keep",
    unit: 'rations',
    fields: ['st.obligations'],
    kinds: [],
    none:
      'the retired has nothing of its own to give: kin of its in another household short of food are helped only by their own asks ' +
      '(sim/help); the household eats it as its seed when its meal would fall short (sim/hunger)',
  },
  {
    id: 'pack',
    of: 'stay',
    name: 'the pack: the food a pawn away from home carries, on a journey or lodging',
    unit: 'rations',
    fields: ['st.away'],
    covers: ['st.awaySeq', 'agent.away'],
    kinds: [],
    none:
      'the pawn on the road goes hungry (its hunger log), slow and loses health, until it arrives and eats at its new home (VB-287); a lodger ' +
      "comes home when its pack is down to the walk home's ration, and a household with nothing to spare sends nobody (sim/journeys, VB-783)",
  },
  {
    id: 'booth',
    of: 'tile',
    name: "a booth's condition: poles, bark and turf, worn by closed form from when it was raised",
    unit: '0..1',
    fields: ['booth.cond'],
    covers: ['booth.condAt', 'st.boothSeq'],
    kinds: [],
    none: 'the booth is gone and its tile as it was; a stay that slept there is under the open sky (sim/building, VB-784)',
  },
  {
    id: 'facility',
    of: 'tile',
    name: "a facility's condition: worn by closed form by its kind's wear from when it was built or last mended",
    unit: '0..1',
    fields: ['facility.condition'],
    covers: ['facility.condAt', 'facility.done'],
    kinds: ['mendfacility'],
    none: "nothing yet reads it: each craft's task says what its facility does worn (sim/facilities, VB-361)",
  },
  {
    id: 'shelter',
    of: 'farm',
    name: "a farm's shelter on its house tile, the ladder's first rung: the timber brought to raise it, then its condition, worn by closed form as a booth's",
    unit: 'loads, then 0..1',
    fields: ['farmstead.shelter'],
    kinds: ['timber', 'shelter'],
    none: 'its household sleeps under the open sky (sim/building roofless) and its cottage waits; one worn to nothing is raised again where it stood (sim/building, VB-1666)',
  },
  {
    id: 'giftGrain',
    of: 'stay',
    name: "a gift's grain on its way: on a carrier's back, or set aside where it lies until it is fetched",
    unit: 'rations',
    fields: ['st.away'],
    kinds: [],
    none: "nothing is on its way: the gift has come in, or what was left lying went back to its giver's store when its fetcher died or left the household (sim/journeys, VB-291, VB-461)",
  },
  {
    id: 'lying',
    of: 'tile',
    name: "a load lying where its carrier fell, a pile with title: also the goods made where the work is done (VB-1748: the catch, game, gathered food, dug clay, ore and peat, salt, a basket of stone), a cut trip's yield, and the estate of a household that died out (VB-1697: its stores' other goods, taken up by the farm's next household)",
    unit: "its kind's loads (rations of sheaves, fish, meat and wild food, hay loads, firewood, baskets of stone and of dug earth, measures of salt)",
    fields: ['st.lying'],
    covers: ['st.lyingSeq'],
    kinds: [],
    losses: ['sim/lying:frost'],
    none:
      "nothing lies on the road: every load is in hand or home; one left lying is fetched by its owner's next hand (the fetch kinds; a felled tree's timber as timber left lying, firewood) " +
      'or rots at the autumn frost (sim/lying, VB-611); a cart left standing with its load (household.carts[].at, VB-649) is fetched home with its team ' +
      'by a hand of its household, or is lost at the frost and named (cartGone)',
  },
  {
    id: 'trees',
    of: 'tile',
    name: "a tile's trees",
    unit: 'trees',
    fields: ['w.trees'],
    kinds: ['fell', 'grub'],
    covers: ['w.treesMax'],
    none:
      "a tile cut bare: firewood is cut on another tile of the village's wood; with none left, no firewood job is posted (sim/territory); " +
      'the bare tile is meadow, and the forest spreads back into it where it borders forest and nothing keeps it open (sim/spread, VB-091)',
  },
  {
    id: 'stones',
    of: 'tile',
    name: "a tile's stones",
    unit: 'stones',
    fields: ['w.stones'],
    kinds: ['pick', 'clear'],
    none: 'nothing is lost: a tile without stones gives none to picking or clearing, and is cleared quicker and chosen sooner for a field or a meadow',
  },
  {
    id: 'grass',
    of: 'tile',
    name: "a tile's grass",
    unit: 'cow-days',
    fields: ['w.grass'],
    covers: ['w.grassAt'],
    kinds: ['herd', 'mow'],
    none:
      'a pasture eaten down: the herds move to another with a day of grass for them, and the milk falls with what they ate, never below ' +
      'HERD.herding.floor; a meadow mown with little grass grown gives little hay (sim/grazing, Kim 2 Dec)',
  },
  {
    id: 'fish',
    of: 'tile',
    name: "a water tile's fish",
    unit: '0..1',
    fields: ['w.fish'],
    kinds: ['fish'],
    covers: ['w.fishDay'],
    none: 'the catch falls with the stock, down to nothing, and recovers (sim/fish)',
  },
  {
    id: 'forage',
    of: 'tile',
    name: "a tile's wild food",
    unit: '0..1',
    fields: ['w.forage'],
    kinds: ['gather'],
    covers: ['w.forageYear'],
    none: "gathering yields less, down to nothing, until the year's regrowth (sim/forage)",
  },
  {
    id: 'deposit',
    of: 'tile',
    name: "a tile's deposit",
    unit: 'loads',
    fields: ['w.depositLeft'],
    kinds: ['dig'],
    covers: ['w.depositFull', 'w.dugDay'],
    none: 'nothing more is dug there; the household looks for other ground (sim/dig)',
  },
  {
    id: 'graze',
    of: 'tile',
    name: "a tile's grazing pressure",
    unit: 'cow-hours, halving a year',
    fields: ['w.graze'],
    kinds: ['herd'],
    none:
      'ungrazed open land beside the forest is not kept open and goes to scrub, and its trees are not thinned (sim/spread, VB-091); ' +
      'a tile with less is the better pasture, so herds move on to it (sim/grazing)',
  },
  {
    id: 'deer',
    of: 'region',
    name: "a region's roe deer",
    unit: 'deer',
    fields: ['st.deer'],
    kinds: ['hunt'],
    none:
      "no hunting ground there (below DEER.hunt.least), no kill, no crop browsed; the deer grow back towards the capacity of the region's forest " +
      'edges, from any left (sim/deer)',
  },
];

// ---- the @state lines: the fields of households, farms, villages and tiles they name ----
const ENTITY = { household: 'household', farmstead: 'farmstead', village: 'village', w: 'w' };
const BLOCK = { 'st.households[]': 'household', 'st.farmsteads[]': 'farmstead', 'st.villages[]': 'village' };
// A header (`@state household.clay, household.bogOre:`, `@state w.trees,treesMax:`) names its fields; a record's block (`@state st.households[]:
// {...}` and its indented lines) names them in its text outside parentheses, kept where the code has such a field (the writes map).
// The writes map, built once a process (both stateFields and build read it; it takes seconds to build).
let writesMap = null;
const writes = () => writesMap || (writesMap = Writes.build());
function stateFields(known = null) {
  const manifest = require('./lib/modules.js').loadOrder();
  known = known || new Set(writes().fields.map((f) => f.field));
  const out = new Map();
  for (const f of manifest) {
    const lines = readSource('src/' + f).split('\n');
    lines.forEach((line, i) => {
      const m = line.match(/\/\/ @state (\S[^:]*?):/);
      if (!m) return;
      const head = m[1].trim(),
        where = `src/${f}:${i + 1}`;
      if (BLOCK[head]) {
        const entity = BLOCK[head];
        let text = line.slice(line.indexOf(head) + head.length);
        for (let k = i + 1; k < lines.length && /^\s*\/\/\s{3}/.test(lines[k]) && !lines[k].includes('@state'); k++)
          text += ' ' + lines[k];
        for (let k = 0; k < 4; k++) text = text.replace(/\([^()]*\)/g, ' '); // parentheses are prose
        for (const word of new Set(text.match(/\b[a-z][A-Za-z0-9]*\b/g) || []))
          if (known.has(`${entity}.${word}`)) out.set(`${entity}.${word}`, where);
        return;
      }
      let entity = null;
      for (const part of head.split(',').map((x) => x.trim())) {
        const dotted = part.match(/^([a-z]+)\.([A-Za-z_]\w*)/),
          bare = part.match(/^([A-Za-z_]\w*)/);
        if (dotted) {
          entity = ENTITY[dotted[1]] || null;
          if (entity) out.set(`${entity}.${dotted[2]}`, where);
        } else if (entity && bare) out.set(`${entity}.${bare[1]}`, where);
      }
    });
  }
  return out;
}

// ---- the scan ----
const OPS = {
  put: 'add',
  take: 'take',
  takeSpare: 'take',
  move: 'move',
  cook: 'cook',
  harvest: 'add',
  spoil: 'take',
  dug: 'add',
  start: 'start',
  brew: 'brew',
  pour: 'take',
  spoilAle: 'take',
  villageDay: 'take',
  dry: 'take',
  cookLarder: 'add',
};
const OP_GOODS = { dug: ['clay', 'ore', 'peat'] };
const LOSS = new Set(['spoilage', 'burn']),
  TRANSFER = new Set(['gift', 'loan', 'share', 'wage', 'handingOn', 'provisions', 'start', 'moving']);
const SKIP = new Set(['sim/stores', 'sim/saves']); // the stores' own operations, and saving
// A module's named functions, innermost by line: [{name, from, to}], a job kind's properties as `kind.property`
function functionsOf(src) {
  const ast = acorn.parse(src, {
      ecmaVersion: 'latest',
      locations: true,
      sourceType: /^\s*(import|export)\b/m.test(src) ? 'module' : 'script',
    }),
    out = [];
  const add = (name, node) =>
    out.push({ name, from: node.loc.start.line, to: node.loc.end.line, size: node.end - node.start });
  const isFn = (n) => n && /Function/.test(n.type);
  (function walk(node, owner) {
    if (!node || typeof node.type !== 'string') return;
    if (node.type === 'FunctionDeclaration' && node.id) add(node.id.name, node);
    if (node.type === 'VariableDeclarator' && node.id.type === 'Identifier' && isFn(node.init))
      add(node.id.name, node.init);
    if (node.type === 'Property' && node.key && isFn(node.value))
      add(owner ? `${owner}.${node.key.name || node.key.value}` : String(node.key.name || node.key.value), node.value);
    if (node.type === 'MethodDefinition') add(node.key.name, node.value);
    for (const [k, v] of Object.entries(node)) {
      if (k === 'loc') continue;
      const next =
        node.type === 'Property' && node.value && node.value.type === 'ObjectExpression' && k === 'value'
          ? node.key.name || node.key.value
          : node.type === 'Property'
            ? owner
            : owner;
      if (Array.isArray(v)) for (const x of v) walk(x, next);
      else if (v && typeof v === 'object') walk(v, next);
    }
  })(ast, null);
  const at = (line) => out.filter((f) => f.from <= line && line <= f.to).sort((a, b) => a.size - b.size)[0] || null;
  return { ast, at };
}
// sim/stores calls: [{mod, line, fn, op, goods [{good, sign, why}], village}]
function storeCalls(mod, src, fns) {
  const calls = [];
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    if (
      node.type === 'CallExpression' &&
      node.callee.type === 'MemberExpression' &&
      node.callee.object.name === 'Stores' &&
      OPS[node.callee.property.name]
    ) {
      const op = node.callee.property.name,
        a = node.arguments,
        lit = (n) => (n && n.type === 'Literal' ? n.value : null);
      const reason = (n) =>
        !n
          ? null
          : n.type === 'Literal'
            ? n.value
            : n.type === 'ObjectExpression'
              ? lit((n.properties.find((p) => p.key && p.key.name === 'kind') || {}).value)
              : src.slice(n.start, n.end); // a name: its text
      const text = src.slice(node.start, node.end),
        village = /vill|\bv\b/.test(text),
        line = node.loc.start.line,
        fn = fns.at(line);
      const g = (good, sign, why) => ({ good, goods: good === null ? OP_GOODS[op] || [] : [good], sign, why }); // a good by name: those the op may move
      // a crop's grain ('grain/barley', or Stores.grainGood(crop); VB-347) is grain
      const good = (n) => {
        const l = lit(n);
        // a good by its kind ('stone/granite', or 'stone/' + rock; VB-733) is the good
        if (typeof l === 'string' && l.startsWith('stone/')) return 'stone';
        if (n && n.type === 'BinaryExpression' && typeof lit(n.left) === 'string' && lit(n.left).endsWith('/'))
          return lit(n.left).slice(0, -1);
        return (typeof l === 'string' && l.startsWith('grain/')) ||
          (l === null && n && /grainGood/.test(src.slice(n.start, n.end)))
          ? 'grain'
          : l;
      };
      let goods = [];
      if (op === 'put') goods = [g(good(a[2]), +1, reason(a[4]))];
      else if (op === 'take') goods = [g(good(a[2]), -1, reason(a[4]))];
      else if (op === 'takeSpare') goods = [g('grain', -1, reason(a[3]))];
      else if (op === 'move') goods = [g(good(a[3]), 0, reason(a[5]))];
      else if (op === 'cook') goods = [g(lit(a[2]), -1, 'cooking'), g('meals', +1, 'cooking')];
      else if (op === 'harvest') goods = [g('grain', +1, 'harvest')];
      else if (op === 'spoil') goods = [g('grain', -1, 'spoilage')];
      else if (op === 'dug') goods = [g(lit(a[2]), +1, 'dig')];
      else if (op === 'start') goods = [g('grain', +1, 'provisions'), g('meals', +1, 'provisions')];
      else if (op === 'brew') goods = [g('grain', -1, 'brew'), g('ale', +1, 'brew')];
      else if (op === 'pour') goods = [g('ale', -1, 'pour')];
      else if (op === 'dry') goods = [g('fish', -1, 'drying')];
      else if (op === 'cookLarder') goods = [g('meals', +1, 'cooking')];
      else if (op === 'spoilAle') goods = [g('ale', -1, 'spoilage')];
      else if (op === 'villageDay') goods = [g('grain', -1, 'spoilage')];
      calls.push({
        mod,
        line,
        fn: fn ? fn.name : '(module)',
        fnRange: fn,
        op,
        goods,
        village: village || op === 'villageDay',
      });
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'loc') continue;
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') walk(v);
    }
  })(fns.ast);
  return calls;
}
// Reads of grain through Stores.grainOf (VB-347: the one reader of a store's grain): a village's when its argument names a village.
function grainReads(ast, src) {
  const out = [];
  (function walk(node) {
    if (!node || typeof node.type !== 'string') return;
    const c = node.callee;
    if (
      node.type === 'CallExpression' &&
      c &&
      (c.name === 'grainOf' || (c.type === 'MemberExpression' && c.property.name === 'grainOf')) &&
      node.arguments[0]
    ) {
      const a = node.arguments[0],
        text = src.slice(a.start, a.end);
      out.push({
        field: /vill|^v$|^o\.from$/.test(text) && !/hh|household/.test(text) ? 'village.grain' : 'household.grain',
        line: node.loc.start.line,
      });
      if (text === 'o.from') out.push({ field: 'household.grain', line: node.loc.start.line }); // a gift's giver: either
    }
    // a household's goods (household.goods, by name) read as household.goods.<good>: through sim/stores' questions (heldOf/freeOf(…,
    // 'good'), fuelFree the wood and the peat) or by name (hh.goods.wood)
    const fn = node.type === 'CallExpression' && c ? (c.type === 'MemberExpression' ? c.property.name : c.name) : null,
      at = node.loc && node.loc.start.line,
      read = (g) => out.push({ field: 'household.goods.' + g, line: at });
    if (fn === 'heldOf' || fn === 'freeOf') {
      const g = node.arguments[fn === 'heldOf' ? 1 : 2];
      if (g && g.type === 'Literal' && typeof g.value === 'string') read(g.value);
    } else if (fn === 'fuelFree') ['wood', 'peat'].forEach(read);
    else if (
      node.type === 'MemberExpression' &&
      !node.computed &&
      node.object.type === 'MemberExpression' &&
      !node.object.computed &&
      node.object.property.name === 'goods'
    )
      read(node.property.name);
    for (const [k, v] of Object.entries(node)) {
      if (k === 'loc') continue;
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') walk(v);
    }
  })(ast);
  return out;
}
const ADD = new Set(['+=', '++', 'push', 'unshift']),
  TAKE = new Set(['-=', '--', 'filter', 'splice', 'shift', 'pop']);
function build() {
  const manifest = require('./lib/modules.js')
    .loadOrder()
    .filter((f) => f !== 'vb.ts');
  const keyOf = (f) => f.replace(/\.[jt]s$/, ''),
    map = writes(),
    byField = new Map(map.fields.map((f) => [f.field, f]));
  // read sites by module, as the writes map finds them (its two passes: the functions' returns, then the reads)
  const sources = manifest.map((f) => ({ f, mod: keyOf(f), src: readSource('src/' + f) }));
  const returns = {};
  for (const s of sources)
    for (const [n, p] of Object.entries(Writes.scan('src/' + s.f, s.mod, {}).rets)) returns[s.mod + ':' + n] = p;
  const mods = new Map();
  for (const s of sources) {
    if (s.mod === 'gen' || s.mod.startsWith('gen/') || s.mod.startsWith('draw/')) continue;
    const fns = functionsOf(s.src),
      scan = Writes.scan('src/' + s.f, s.mod, returns);
    mods.set(s.mod, {
      ...s,
      fns,
      reads: [
        ...scan.reads.map((r) => ({ field: Writes.fieldOf(r.path), line: r.line })),
        ...grainReads(fns.ast, s.src),
      ],
      calls: storeCalls(s.mod, s.src, fns),
    });
  }
  const rows = [];
  for (const q of QUANTITIES) {
    const goods = q.goods || (q.good ? [q.good] : []),
      mine = (c, x) =>
        x.goods.some((g) => goods.includes(g)) && (x.good !== 'grain' || c.village === (q.holder === 'village'));
    const adds = [],
      takes = [],
      sets = [],
      reads = [],
      changing = new Set(); // changing: functions ('mod:from') that change it
    const site = (mod, fn, extra) => ({ module: mod, fn: fn ? fn.name : '(module)', ...extra });
    for (const m of mods.values())
      for (const c of m.calls)
        for (const x of c.goods)
          if (mine(c, x)) {
            changing.add(`${m.mod}:${c.fnRange ? c.fnRange.from : 0}`);
            const why = x.why || '?',
              use = !LOSS.has(why) && !TRANSFER.has(why);
            if (x.sign > 0) adds.push(site(m.mod, c.fnRange, { line: c.line, why }));
            else if (x.sign < 0)
              takes.push(
                site(m.mod, c.fnRange, {
                  line: c.line,
                  why,
                  as: LOSS.has(why) ? 'loss' : TRANSFER.has(why) ? 'transfer' : 'use',
                }),
              );
            else {
              adds.push(site(m.mod, c.fnRange, { line: c.line, why }));
              takes.push(site(m.mod, c.fnRange, { line: c.line, why, as: use ? 'use' : 'transfer' }));
            }
          }
    for (const field of q.fields) {
      const f = byField.get(field);
      for (const w of f ? f.writes : []) {
        if (SKIP.has(w.mod) || !mods.has(w.mod)) continue;
        const fn = mods.get(w.mod).fns.at(w.line),
          name = `${w.mod}:${fn ? fn.name : '(module)'}`;
        changing.add(`${w.mod}:${fn ? fn.from : 0}`);
        if (ADD.has(w.how)) adds.push(site(w.mod, fn, { line: w.line, how: w.how }));
        else if (TAKE.has(w.how))
          takes.push(
            site(w.mod, fn, { line: w.line, how: w.how, as: (q.losses || []).includes(name) ? 'loss' : 'use' }),
          );
        else sets.push(site(w.mod, fn, { line: w.line, how: w.how }));
      }
    }
    for (const m of mods.values()) {
      if (SKIP.has(m.mod)) continue;
      for (const r of m.reads)
        if (q.fields.includes(r.field)) {
          const fn = m.fns.at(r.line);
          if (changing.has(`${m.mod}:${fn ? fn.from : 0}`)) continue;
          const own = fn && /\.(available|urgency)$/.test(fn.name) && (q.kinds || []).includes(fn.name.split('.')[0]);
          reads.push(site(m.mod, fn, { line: r.line, own }));
        }
    }
    const shown = q.fields.some((field) => (byField.get(field) || { readers: [] }).readers.includes('page'));
    const used = reads.some((r) => !r.own) || takes.some((t) => t.as === 'use');
    const mark = used ? 'used' : reads.some((r) => r.own) || !shown ? 'read by nothing' : 'shown only';
    rows.push({ id: q.id, of: q.of, name: q.name, unit: q.unit, mark, shown, none: q.none, adds, takes, sets, reads });
  }
  return rows;
}
// one line a module: its functions, with the reasons of their store calls
function byModule(sites, withWhy) {
  const m = new Map();
  for (const s of sites) {
    const k = s.module.replace(/^sim\//, ''),
      label = `${s.fn}${withWhy && s.why ? ` (${s.why}${s.as && s.as !== 'use' ? `, ${s.as}` : ''})` : s.as && s.as !== 'use' ? ` (${s.as})` : ''}`;
    if (!m.has(k)) m.set(k, new Set());
    m.get(k).add(label);
  }
  return [...m].map(([k, fs]) => `${k}: ${[...fs].join(', ')}`).join('; ') || '-';
}
function markdown(rows) {
  const out = [
    '# Stocks',
    '',
    'Each stored quantity: who adds to it, who takes from it (a use unless marked a loss or a transfer), who reads it without changing it,',
    "and what happens when there is none (by hand, tools/stocks.js). Reads in its own job kinds' `available` and `urgency` are marked (own); `page`:",
    'the page script reads the field itself (it may show others through a Sim function).',
    '',
  ];
  for (const r of rows) {
    out.push(
      `## ${r.name} (${r.of}, ${r.unit}): ${r.mark}`,
      '',
      `- adds: ${byModule(r.adds, true)}`,
      `- takes: ${byModule(r.takes, true)}`,
      `- sets: ${byModule(r.sets)}`,
      `- reads: ${
        [byModule(r.reads.map((x) => ({ ...x, fn: x.own ? `${x.fn} (own)` : x.fn }))), r.shown ? 'page' : '-']
          .filter((x) => x !== '-')
          .join('; ') || '-'
      }`,
      `- at none: ${r.none}`,
      '',
    );
  }
  out.push(
    `Read by nothing: ${
      rows
        .filter((r) => r.mark === 'read by nothing')
        .map((r) => r.name)
        .join(', ') || 'none'
    }.`,
  );
  out.push(
    `Shown only: ${
      rows
        .filter((r) => r.mark === 'shown only')
        .map((r) => r.name)
        .join(', ') || 'none'
    }.`,
  );
  return out.join('\n');
}
if (require.main === module) {
  const rows = build();
  console.log(process.argv.includes('--json') ? JSON.stringify(rows, null, 1) : markdown(rows));
}
// A field of the @state lines that is no stored quantity carries the tag `// @notstock FIELD, FIELD: why` beside its @state line, in the
// module that has the line (VB-1941; it was the table NOT_STOCKS here): [{field, why, where}], from every module of the manifest.
function notStocks() {
  const out = [];
  for (const f of require('./lib/modules.js').loadOrder())
    readSource('src/' + f)
      .split('\n')
      .forEach((line, i) => {
        const m = /\/\/ @notstock ([^:]+): (\S.*)$/.exec(line);
        if (m)
          for (const field of m[1]
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean))
            out.push({ field, why: m[2], where: `src/${f}:${i + 1}` });
      });
  return out;
}
// The fields of the @state lines with neither a line in QUANTITIES nor an @notstock tag; the fields these name that no @state line does;
// and the tags that stand in another file than the @state line of their field.
function unlisted(fields = stateFields(), tags = notStocks()) {
  const listed = new Set([
    ...QUANTITIES.flatMap((q) => [...q.fields, ...(q.covers || [])]),
    ...tags.map((t) => t.field),
  ]);
  const file = (where) => where.split(':')[0];
  return {
    missing: [...fields.keys()].filter((f) => !listed.has(f)).map((f) => `${f} (${fields.get(f)})`),
    // a good of household.goods (household.goods.<good>) stands under that record's @state line
    stale: [...listed].filter(
      (f) => ENTITY[f.split('.')[0]] && !fields.has(f.replace(/^household\.goods\..*/, 'household.goods')),
    ),
    apart: tags
      .filter((t) => fields.has(t.field) && file(fields.get(t.field)) !== file(t.where))
      .map((t) => `${t.field} (${t.where}; its @state at ${fields.get(t.field)})`),
  };
}
module.exports = { QUANTITIES, notStocks, stateFields, unlisted, build, markdown };
