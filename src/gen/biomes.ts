// @sys gen/biomes [kernel]: land cover thresholds (the biomes' codes and names are world/biomes', their pigments draw/pigments')

// ---- land cover: which biome a land tile gets, from its July mean (world/climate: its latitude and height), its slope (metres a metre
// to its steepest neighbour, water at sea level; a hex is 150 m across), its height rank p (0 the lowest land tile, 1 the highest; in
// the provinces model its height on that scale, gen/relief MARKS) and its moisture m (0 dry to 1 wet, a little wetter on the coast and
// drier with height). Read in this order, the first that holds:
//   tundra: a July mean below tundraJuly degrees (the warmest month under 10: no tree grows; none at the game's latitudes and heights,
//   Kim, 17 Dec 2026: fine for now); bare rock: slope above `rock` (the sides of the High Coast's hills, where no soil stays);
//   shore: a coast tile with p below it is marsh where m is above shoreMarsh, else rocky shore, or sandy shore where a slow noise of
//   the ground's sand (an esker's or an outwash's) is above `sand` (the skerries' shores are rock, sand rare; Kim, 17 Dec 2026);
//   hills: slope above `hills` and m below hillsDry (open rocky hillside);
//   then by moisture: heath below `heath`, meadow below `meadow`, broadleaf forest below `forest` (above `upland` both of these are pine
//   instead: the conifers of thin upland soil, open meadow being lowland; and north of the oak line, where the tile's growing
//   degree-days (world/climate w.gdd) are below oakGdd, the broadleaf is pine: Kim, 19 Dec 2026, the same rule as a wood's forest type
//   in play, world/terrain forestType), and wetter than that pine forest, or marsh where m is above marshWet, at any height (Kim, 20 Dec
//   2026: water standing in a hollow wets it, gen/climate poolWet, so marsh gathers in the hollows).
// The noise height model (120 m at most, no steep ground) keeps bands of height rank for the high ground instead: mountain above
// `mountain`, and above `upland` pine where m is above uplandPine, else hills.
// Forest grows up to the hilltops; only steep ground is bare (Kim, 17 Dec 2026, from the biome reality check). The lowland's shares move
// with three numbers: lowering `heath` and `meadow` gives their land to the broadleaf forest. The island is forested (design.md, The
// journey scale; Kim, 15 Nov: about half the land; VB-444's plan, section 4; VB-780): heath 0.07 and meadow 0.2 (`node tools/cover.js`
// prints the shares). ----
const COVER = {
  tundraJuly: 10,
  rock: 0.3,
  hills: 0.18,
  hillsDry: 0.5,
  mountain: 0.9,
  uplandPine: 0.5,
  shore: 0.16,
  shoreMarsh: 0.76,
  sand: 0.25,
  upland: 0.76,
  heath: 0.07,
  meadow: 0.2,
  forest: 0.7,
  oakGdd: 1300,
  marshWet: 0.8,
};
export { COVER };
