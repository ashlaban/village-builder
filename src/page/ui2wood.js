// @sys page/ui2wood: the new interface's wood (VB-1653): felling on a forest tile, firewood cut at the house, and the fire's warning there;
// and fishing on a water tile (Kim, 11 Dec 2026: an act on the water, "fish 3 trips", with the same number as Fell)
// ---- wood in two steps: timber felled at the forest tile and carried home, cut into firewood at the farmstead ----
// Kim (24 Nov): "Fell timber at the forest tile, and then cut firewood in the home. But this should be clear (warning at the home tile, no
// firewood. Tapping the warning gives you text 'No firewood' and a path to resolve it, 'Fell timber, then cut to firewood at the
// farmstead')." All of it reads Sim.fireView and acts through Sim.plan.
const WOOD_PATH = 'Fell timber, then cut to firewood at the farmstead.';
// A load on screen is one unit (Kim, 14 Dec 2026: what an adult carries); the trips that carry them are counted apart, a tree a trip
const woodLoads = (u) => Math.max(1, Math.ceil(u / Sim.ECON.woodPerTrip - 1e-9));
const woodTimber = (u) => (u <= 0 ? 'no timber' : `${Math.round(u)} timber (${plural(woodLoads(u), 'trip')})`);
// The fire, when it wants seeing to: short of the season's goal, or the house cold; else null.
const fireWarn = () => {
  const F = Sim.fireView ? Sim.fireView(st, st.player.pawn) : null;
  return F && (F.short || F.cold) ? F : null;
};
// In seasons, as the stores' chip counts it (anchorAhead); in nights only before the first reckoning.
function fireSeasons() {
  const p = st.player ? st.pawns[st.player.pawn] : null,
    O = p && p.household !== null ? Sim.supplyOutlook(st, p.household) : null;
  return O && O.fuel && O.fuel.state !== 'none' ? anchorAhead(O, O.fuel) : null;
}
function fireTitle(F) {
  if (F.wood < 1) return 'No firewood';
  const a = fireSeasons();
  if (a === null) return `Firewood for ${plural(F.nights, 'night')}`;
  return a >= 4 ? 'Firewood for a year or more' : `Firewood for ${anchorSeasons(a)} ${a === 1 ? 'season' : 'seasons'}`;
}
// The warning's words, the band of the house's callout when its mark is tapped.
// the same verdict as the stores' (fireView reads the outlook's fuel: VB-1661)
const fireVerdict = (F) =>
  F.state === 'safe' || F.season === null
    ? 'enough for the year'
    : `it runs ${F.state === 'bad' ? 'badly ' : ''}short in ${Sim.SEASONS[(Sim.cal(st.t).season + F.season) % 4]}`;
const fireWords = (F) =>
  `${fireTitle(F)}: ${fireVerdict(F)}${F.cold ? ', and the house was cold last night' : ''}. ${WOOD_PATH}`;
// Why forest tile i will not be felled by the played household, or null (sim/territory's woodWhy, the rule the fell task checks).
function woodWhy(i, f) {
  if (!(w.trees[i] > 0)) return 'no trees stand here';
  return VB['sim/territory'].woodWhy(st, st.villages[f.village], i);
}
// The nearest tile the household may fell on, from the house (once an hour), or -1.
function woodNear(f) {
  const key = `${Math.floor(st.t)}|${f.house}`;
  if (ui.woodNear && ui.woodNear.key === key) return ui.woodNear;
  let best = { key, tile: -1, d: Infinity };
  for (const [j, d] of VB['sim/hex'].bfs(w, f.house, 8, VB['sim/walking'].walkable(w)).dist)
    if (d < best.d && w.trees[j] > 0 && woodWhy(j, f) === null) best = { key, tile: j, d };
  return (ui.woodNear = best);
}
// Whether task t of the plan as the page reads it (planNow) is work at a tile, and not a job named by its key: a tile's says its next step
const ofTile = (t) => t.step !== undefined;
const fellTask = (i) =>
  (planNow() || { tasks: [] }).tasks.find((t) => ofTile(t) && t.kind === 'wood' && t.site === i) || null;
// The most trees one fell task at tile i may take: the trees standing, and no more than a task plans (sim/wood FELL_MAX).
const fellMax = (i) => Math.max(1, Math.min(VB['sim/wood'].FELL_MAX, Math.floor(w.trees[i])));
// The amount of trees to fell at tile i: the one chosen on its number (ui.fellAt), else `n`; never past `max`.
const fellAmount = (i, max, n) => Math.max(1, Math.min(max, ui.fellAt && ui.fellAt.tile === i ? ui.fellAt.n : n));
// Fell n trees at tile i (of max standing): the act, its recipe (the forest tile; a tree's timber, ECON.woodPerTrip units, a trip a
// tree; the felling's hours) and its number.
const fellAct = (i, n, max, say) =>
  act({ hud: 'fell', tile: i, n }, actIcon('chop'), `Fell ${n}`, {
    group: 'wood',
    say,
    go: true,
    plan: true,
    recipe: actRecipe('wood', { timber: n * Sim.ECON.woodPerTrip }, n * Sim.KINDS.wood.hours, tripLegs(i, n)), // a trip a tree, carried home
    amount: { tile: i, max },
  });
// The most timber a cutting planned now may ask: what is home to cut, else what the planned fellings bring; and the amount on its number,
// all of it until the player pulls it (ui.cutN). The amount is reserved for the cutting (Kim, 30 Dec 2026).
function cutMost(F) {
  if (F.cuttable > 0) return Math.max(1, Math.round(F.cuttable));
  const fells = (planNow() || { tasks: [] }).tasks.filter((t) => ofTile(t) && t.kind === 'wood');
  return Math.max(1, Math.round(fells.reduce((u, t) => u + (t.n - t.got), 0) * Sim.ECON.woodPerTrip));
}
const cutAmount = (F) => Math.min(cutMost(F), ui.cutN || Infinity);
// Cutting timber at home into firewood: the timber it takes, the firewood it gives, its hours (a load at a time), and its number.
function cutAct(F, say, go = {}) {
  const n = cutAmount(F);
  return act({ hud: 'cutwood', n }, goodIcon('wood'), 'Cut firewood', {
    say,
    group: 'home', // under Home (Kim, 2 Dec)
    ...go,
    plan: true,
    recipe: actRecipe('firewood', { timber: n, firewood: n }, woodLoads(n) * Sim.KINDS.firewood.hours),
    amount: { tile: playedHouse().f.house, max: cutMost(F), of: 'cut' },
  });
}
// The act of a forest tile (page/ui2place Act): fell here, one load or more; or null, and why not or the task already planned here
// among the tile's facts (page/ui2land placeView).
function woodActs(i, f, facts) {
  if (!(w.trees[i] > 0) || !planNow()) return null;
  const t = fellTask(i);
  if (t) {
    const left = Math.max(0, t.n - Math.floor(t.got + 1e-6)); // loads home are counted to the part of a load (sim/steps)
    facts.push({
      k: 'fell',
      icon: actIcon('chop') + actIcon('queue'),
      n: `${left}`,
      label: 'Felling is in the plan',
      why: `Felling is in the plan here: ${plural(left, 'load')} still to bring home.`,
    });
    return null;
  }
  const why = woodWhy(i, f);
  if (why) {
    facts.push({
      k: 'fell',
      icon: actIcon('no') + actIcon('chop'),
      n: '',
      label: 'Not for felling',
      why: `Not for felling: ${plainWords(why)}.`,
    });
    return null;
  }
  const one = 'A tree felled and its timber carried home, a load a tree. One task of the plan.',
    max = fellMax(i),
    n = fellAmount(i, max, ui.fellN || 1); // the amount on its number, else the one last chosen
  facts.push(recipeFact('wood', 'fellr'));
  facts.push({
    k: 'fellhow',
    chip: false,
    icon: actIcon('chop'),
    why: `Fell timber here. ${one} Hold Fell to choose how many.`,
  });
  return fellAct(i, n, max, `Fell ${plural(n, 'tree')} here`);
}
// The first act that mends the fire (fireView's mend), or null and a chip that it is planned; its words to the tile's facts.
function fireAct(F, f, facts) {
  const k = F.mend[0];
  if (!k) return null;
  if (F.planned[k]) {
    const what = k === 'fell' ? 'Felling' : 'Cutting firewood';
    facts.push({
      k: 'mend',
      icon: actIcon(k === 'fell' ? 'chop' : 'build') + actIcon('queue'),
      n: '',
      label: `${what} is in the plan`,
      why: `${what} is in the plan.`,
    });
    return null;
  }
  if (k === 'firewood') {
    const why = `Cut firewood: ${woodTimber(F.cuttable)} at home, cut at the house.`;
    facts.push(recipeFact('firewood', 'mendr'));
    facts.push({ k: 'mend', chip: false, icon: goodIcon('wood'), why });
    return cutAct(F, why, { go: true });
  }
  const near = woodNear(f),
    want = Math.min(20, woodLoads(Math.max(1, F.goal - F.free - F.timber)));
  if (near.tile < 0) {
    facts.push({
      k: 'mend',
      icon: actIcon('no') + actIcon('chop'),
      n: '',
      cls: 'v2',
      why: 'No wood to fell within a day’s reach.',
    });
    return null;
  }
  const why =
    `Fell timber: ${plural(want, 'load')} at the nearest wood, ${plural(near.d, 'tile')} off, ` +
    'carried home as timber. Or tap any forest tile.';
  facts.push({ k: 'mend', chip: false, icon: actIcon('chop'), why });
  const max = fellMax(near.tile),
    n = fellAmount(near.tile, max, want); // what the fire wants, unless its number says otherwise
  return fellAct(near.tile, n, max, why);
}
// The house's wood: a chip of what lies at home ({fact}), and cutting it ({act}, or null while a cutting is planned).
function houseWood(F) {
  if (!F) return { fact: null, act: null };
  const a = fireSeasons(),
    O = a === null ? null : Sim.supplyOutlook(st, st.pawns[st.player.pawn].household);
  const fact = {
    k: 'wood',
    icon: goodIcon('wood'),
    n: a === null ? String(F.nights) : anchorSeasons(a),
    cls: O ? anchorTone(O.fuel) : F.short ? (F.wood < 1 ? 'v2' : 'v1') : '', // the stores' colour, as its number
    label: fireTitle(F),
    why: `${fireTitle(F)}; ${woodTimber(F.timber)} at home to cut.`,
  };
  // Cut on offer whenever timber no building holds back is home (or a felling planned brings it), whatever the pile (VB-1932)
  if (F.planned.firewood) return { fact, act: null };
  // none home and none on its way: the trees are picked on the map, and the felling and the cutting planned together (Kim, 30 Dec 2026)
  if (!(F.cuttable > 0 || F.planned.fell))
    return {
      fact,
      act: act({ hud: 'cutpick' }, goodIcon('wood'), 'Cut firewood', {
        say: 'Cut firewood: pick the trees to fell',
        group: 'home',
        plan: true,
      }),
    };
  return { fact, act: cutAct(F, 'Cut firewood') };
}
// ---- fishing, hunting and digging: an act on a water tile, on a forest edge with deer near or on a deposit, n trips (sim/drying's fishing, sim/deer's hunting
// goal; Kim, 11 Dec 2026), with the same number as Fell ----
const TRIPS = {
  fish: {
    goal: 'fishing',
    icon: 'fish',
    max: () => VB['sim/drying'].FISHING_MAX,
    place: (i) => !!(w.water[i] || w.river[i]),
    noun: 'Fishing',
    unit: 'trip',
    verb: 'Fish',
    words: 'a trip from the nearest bank, its catch carried home',
  },
  hunt: {
    goal: 'hunting',
    icon: 'hunt',
    max: () => VB['sim/deer'].HUNTING_MAX,
    place: (i) => VB['sim/deer'].edgeTile(w, i),
    noun: 'Hunting',
    unit: 'trip',
    verb: 'Hunt',
    words: 'a trip to the edge of the wood, home with a deer or none (in autumn and winter)',
  },
  // Kim, 14 Dec 2026: an act on any tile with clay, bog iron or peat (sim/dig's digging goal)
  dig: {
    goal: 'digging',
    icon: 'spade',
    max: () => VB['sim/dig'].DIGGING_MAX,
    place: (i) => !!VB['sim/dig'].goodOf(w, i),
    noun: 'Digging',
    unit: 'load',
    verb: 'Dig',
    words: 'a load dug and carried home',
  },
  // Kim, 28 Dec 2026: stone in batches, as timber (sim/building's goal stones): picked off a meadow or broken from rock
  stone: {
    goal: 'stones',
    icon: 'stone',
    max: () => VB['sim/building'].STONES_MAX,
    place: (i) => !!VB['sim/building'].stoneKind(w, i) && VB['sim/building'].stoneLies(w, i) > 0,
    noun: 'Gathering stone',
    unit: 'load',
    verb: 'Pick',
    verbs: { quarry: 'Quarry' },
    words: 'a load of stone gathered and carried home, here and then at the next nearest place with more',
    kind: (i) => VB['sim/building'].stoneKind(w, i),
  },
  brew: {
    goal: 'brewing',
    icon: 'ale',
    max: () => VB['sim/chores'].BREWING_MAX,
    place: (i) => i === playedHouse().f.house,
    noun: 'Brewing',
    unit: 'barrel',
    verb: 'Brew',
    words: 'a barrel of ale from the grain spare at home',
  },
};
const tripTask = (of, i) =>
  (planNow() || { tasks: [] }).tasks.find((t) => t.kind === TRIPS[of].goal && t.site === i) || null;
// The trips chosen on tile i's number of act `of` (ui.tripAt), else the ones last chosen, else 3.
const tripAmount = (of, i) => {
  const max = TRIPS[of].max(),
    n = ui.tripAt && ui.tripAt.of === of && ui.tripAt.tile === i ? ui.tripAt.n : (ui.tripN && ui.tripN[of]) || 3;
  return Math.max(1, Math.min(max, n));
};
// The act `of` (fish, hunt, brew) of tile i: n trips (barrels) there; or null, and why not or the task already planned here among the tile's facts.
function tripActs(of, i, facts) {
  const T = TRIPS[of];
  if (!planNow()) return null;
  const t = tripTask(of, i),
    kind = T.kind ? T.kind(i) : of,
    icon = actIcon(T.icon);
  if (t) {
    facts.push({
      k: T.goal,
      icon: icon + actIcon('queue'),
      n: `${t.n - t.got}`, // as a felling's: what is left (Kim: never "x of y")
      label: `${T.noun} is in the plan`,
      why: `${T.noun} is in the plan here: ${plural(t.n - t.got, T.unit)} still to do.`,
    });
    return null;
  }
  if (!T.place(i)) return null;
  const why = VB['sim/kinds'].goalWhy(st, st.player.pawn, T.goal, i);
  if (why) {
    facts.push({
      k: T.goal,
      icon: actIcon('no') + icon,
      n: '',
      label: `No ${T.noun.toLowerCase()} here`,
      why: `No ${T.noun.toLowerCase()} here: ${plainWords(why)}.`,
    });
    return null;
  }
  const n = tripAmount(of, i),
    name = (T.verbs && T.verbs[kind]) || T.verb;
  facts.push({
    k: `${of}how`,
    chip: false,
    icon,
    why: `${name} here: ${T.words}. One task of the plan. Hold ${name} to choose how many.`,
  });
  return act({ hud: 'trips', of, tile: i, n }, icon, `${name} ${n}`, {
    group: 'land',
    say: `${name} ${plural(n, T.unit)} here`,
    go: true,
    plan: true,
    recipe: actRecipe(kind, {}, n * Sim.KINDS[kind].hours),
    amount: { tile: i, max: T.max(), of },
  });
}
