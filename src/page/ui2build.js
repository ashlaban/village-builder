// @sys page/ui2build: the new interface's build menu (Sim.buildMenu, VB-1655), the placing of what is chosen on the land, and the camp told apart
// ---- building: the menu, not tied to any tile, and the tap on the land that places what is chosen ----
// Kim (24 Nov): solo starts with nothing built; the menu offers the Farmstead, placed by a tap on the land with the site's reading shown
// there. The page's own state, never saved: ui.place, what is being placed ('farmstead') or null.
const BUILD_WHAT = {
  farmstead: {
    name: 'Farmstead',
    icon: () => actIcon('home'),
    line: 'A shelter to begin with, to sleep under at night. It is built up in place later.',
    here: 'Build the farmstead here',
  },
};
const placeG = new PIXI.Graphics(); // the tiles that would take what is being placed
L.hover.addChild(placeG);
// The camp of farm f (farmstead.camp): 'camp' while nothing is placed, 'staked' once its shelter is staked on the house tile (VB-1666;
// an older save's booth beside it); null for a farm with no camp (its shelter raised, or a farm not landed by hand).
function campOf(f) {
  if (!f || f.camp !== true) return null;
  const { hexSteps } = VB['sim/hex'];
  if (f.shelter) return 'staked';
  return Sim.stakedBooths(st).some((t) => hexSteps(w, t, f.house) <= 1) ? 'staked' : 'camp';
}
const buildTasked = () => {
  const P = planNow();
  return !!P && P.tasks.some((t) => t.kind === 'farmstead');
};
// The build button calls for a tap while there is a camp and no farmstead in the plan: the first thing to do.
const buildCalls = (f) => campOf(f) === 'camp' && !buildTasked();
// the whole work, as the plan reckons it (`work`, VB-1658), and what it is made of: the raising, and the timber fetched before it
const buildCost = (e) =>
  e.work > e.hours
    ? `About ${fmtWork(e.work)} of work in all: ${fmtWork(e.hours)} raising it, the rest felling ${woodTimber(e.timber)} ` +
      'and carrying it from the wood'
    : `About ${fmtWork(e.hours)} of work to raise, and ${woodTimber(e.timber)} felled and carried from the wood`;
// ---- the ladder: what stands at the farmstead and what can follow (Sim.farmView, VB-1659), built up by an upgrade task (VB-1660) ----
const DECOR_LINE = 'Only a hand skilled at building can do it, your own or hired.';
const LADDER = {
  camp: { name: 'Camp', icon: () => actIcon('sack'), line: 'The goods landed, and nothing built.' },
  shelter: {
    name: 'Shelter',
    icon: () => actIcon('shelter'),
    line: 'Poles and bark on the house tile: a roof for the nights.',
  },
  booth: { name: 'Booth', icon: () => actIcon('shelter'), line: 'Poles and bark: a roof for the nights.' },
  cottage: {
    name: 'Cottage',
    icon: () => actIcon('home'),
    line: 'Log walls and a turf roof, in place of the shelter: a house to winter in.',
  },
  timber: {
    name: 'Farmhouse',
    icon: () => actIcon('bighouse'),
    line: 'Room for ten against six, and a smaller fire: it burns less wood than a cottage.',
  },
  hall: {
    name: 'Great house',
    icon: () => actIcon('bighouse'),
    line: 'A timber hall on a stone cellar: room for sixteen and much standing. It lasts a century if it is mended.',
  },
  decor1: { name: 'Carved door', icon: () => actIcon('chop'), line: `The door and the windows carved. ${DECOR_LINE}` },
  decor2: { name: 'Carved gallery', icon: () => actIcon('chop'), line: `The gallery carved. ${DECOR_LINE}` },
  decor3: {
    name: 'Painted hall',
    icon: () => actIcon('chop'),
    line: `The gallery and the gable painted, and beasts’ heads on the ridge. ${DECOR_LINE}`,
  },
  foundation: {
    name: 'Stone foundation',
    icon: () => goodIcon('stone'),
    line: 'The house raised onto stones: it wears slower, and a well-kept house on stone gives its holder standing.',
  },
  roof: {
    name: 'Tile roof',
    icon: () => goodIcon('rooftile'),
    line: 'Fired tiles in place of the turf: the house wears slower, and a well-kept house under tiles gives its holder standing.',
  },
  storehouse: {
    name: 'Storehouse',
    icon: () => actIcon('storehouse'),
    line: 'A storehouse on posts: grain spoils half as fast in it.',
  },
  barn: { name: 'Barn', icon: () => actIcon('barn'), line: 'Hay keeps in it, spoiling half as fast.' },
  byre: {
    name: 'Byre',
    icon: () => actIcon('byre'),
    line: 'Houses six animals through the winter; without one, a winter day unfed counts double.',
  },
};
LADDER.stone = LADDER.foundation;
LADDER.walls = {
  name: 'Stone walls',
  icon: () => actIcon('wall'),
  line: 'The timber walls taken down and laid anew in stone and clay: the house wears slower, stands twice as long and gives its holder much standing.',
};
LADDER.smithy = { name: 'Smithy', icon: () => actIcon('anvil'), line: 'A forge and an anvil, to make and mend tools.' };
LADDER.pottery = {
  name: 'Pottery',
  icon: () => goodIcon('crockery'),
  line: 'A wheel and a kiln, for more and better pots.',
};
// (the walls of one building being laid are 'walls:' and its name: sim/ladder)
const ladderOf = (k) =>
  LADDER[String(k).startsWith('walls:') ? 'walls' : k] || { name: cap(k), icon: () => actIcon('build'), line: '' };
// What is being built at farm f now, in words, or ''.
function ladderBuilding(V) {
  const b = V && V.building;
  if (!b || !b.step) return '';
  return `Building the ${ladderOf(b.what).name.toLowerCase()}: ${kindName(b.step).toLowerCase()} now, about ${fmtWork(b.hoursLeft)} of work left.`;
}
// What a building takes, as chips: the work (stopwatch), the timber, the stone, the tiles; pre: the row's key prefix. needs:
// {hours, timber, stone, tiles}.
function buildNeedFacts(n, pre, workWhy) {
  if (!n) return [];
  return [
    n.hours
      ? {
          k: `${pre}w`,
          icon: actIcon('clock'),
          n: fmtWork(n.hours, 'short'),
          label: `${fmtWork(n.hours)} of work`,
          why: workWhy || `About ${fmtWork(n.hours)} of work.`,
        }
      : null,
    n.timber
      ? {
          k: `${pre}t`,
          icon: goodIcon('timber'),
          n: String(Math.round(n.timber)),
          label: woodTimber(n.timber),
          why: `${cap(woodTimber(n.timber))}, felled and carried from the wood.`,
        }
      : null,
    n.stone
      ? {
          k: `${pre}s`,
          icon: goodIcon('stone'),
          n: String(n.stone),
          label: `${n.stone} stone`,
          why: `${n.stone} stone.`,
        }
      : null,
    n.tiles
      ? {
          k: `${pre}r`,
          icon: goodIcon('rooftile'),
          n: String(n.tiles),
          label: `${n.tiles} loads of tiles`,
          why: `${n.tiles} loads of roof tiles, ordered of a potter who has a tile kiln.`,
        }
      : null,
  ].filter(Boolean);
}
// ---- the yard (VB-1908; design, Settlements and look, The yard and beyond): the build menu once the farmstead stands, and the card of
// the upgrade icon. Pictures first (Kim): the house as its size (the rungs as steps) and its parts, then a tile for each
// outbuilding: its icon, a ring (full: it stands; dashed: being built), one number (what it keeps or houses, or the days of work left)
// and a mark (plus: it can be built; the icon of what is missing: not yet). A tap on a tile or a part opens its card: what it takes,
// what it gives, its stages and Build, every sentence behind the card's "i". All of it from Sim.farmView and the ladder's own tables
// (sim/ladder); the page's own state ui.yard, the building whose card is open.
const YARD_SIZES = ['shelter', 'cottage', 'timber', 'hall'];
const isDecor = (what) => /^decor\d$/.test(what);
const yardShare = (x) => ({ 0.25: '¼', 0.5: '½', 0.75: '¾' })[x] || `${Math.round(x * 100)}%`;
// A term of standing as the page shows standing: in hundredths
const standPoints = (term) => Math.round(term * 100);
// What the stone walls of a building give (Sim.farmView's walls row), as one fact's {icon, n, label, why}
const wallsGive = (e) => {
  const up = standPoints(e.gain);
  return {
    icon: goodIcon('standing'),
    n: `+${up}`,
    label: `${up} more standing`,
    why: `With walls of stone and well kept, it wears slower, stands far longer and gives its holder ${up} more standing.`,
  };
};
// What a building gives, as one fact's {icon, n, label, why}: the good it keeps (its spoilage times `loss`), the animals or the people
// it houses, the standing of a house on stone, under tiles or with stone walls (`walls`: their row); null for none.
function yardGives(what, walls) {
  const { RUNGS, FOUNDATION, OUTBUILDINGS } = VB['sim/ladder'],
    { HOUSE } = VB['sim/house'],
    o = OUTBUILDINGS[what];
  if (o && o.gives.store) {
    const good = o.gives.store,
      as = o.gives.loss === 0.5 ? 'half as fast' : `${Math.round(o.gives.loss * 100)}% as fast`;
    return {
      icon: goodIcon(good),
      n: yardShare(o.gives.loss),
      label: `${cap(good)} spoils ${as}`,
      why: `The ${good} kept in it spoils ${as}.`,
    };
  }
  if (o && o.gives.places)
    return {
      icon: goodIcon('beast'),
      n: String(o.gives.places),
      label: `Room for ${o.gives.places} animals`,
      why: `Room for ${o.gives.places} animals through the stall winter.`,
    };
  if (what === 'foundation') {
    const up = standPoints(HOUSE.gain.stone);
    return {
      icon: goodIcon('standing'),
      n: `+${up}`,
      label: `${up} more standing`,
      why:
        `On stone the house wears ${Math.round(FOUNDATION.gives.wear * 100)}% a year against ${Math.round(HOUSE.wear * 100)}% ` +
        `on the ground, and a well-kept house on stone gives its holder ${up} more standing.`,
    };
  }
  if (what === 'roof') {
    const up = standPoints(HOUSE.gain.tile);
    return {
      icon: goodIcon('standing'),
      n: `+${up}`,
      label: `${up} more standing`,
      why:
        `Under tiles the house wears ${Math.round(HOUSE.wearTile * 100)}% a year less, and a well-kept house under tiles gives ` +
        `its holder ${up} more standing.`,
    };
  }
  if (isDecor(what) || what === 'hall') {
    const up = standPoints(isDecor(what) ? HOUSE.gain.decor : HOUSE.gain.hall);
    return {
      icon: goodIcon('standing'),
      n: `+${up}`,
      label: `${up} more standing`,
      why: `Well kept, it gives its holder ${up} more standing.`,
    };
  }
  if (what === 'walls') return wallsGive(walls);
  const r = RUNGS[what];
  return r && r.gives.sleeps
    ? {
        icon: goodIcon('people'),
        n: String(r.gives.sleeps),
        label: `Room for ${r.gives.sleeps}`,
        why:
          `Room for ${r.gives.sleeps} people.` +
          (r.gives.standing ? ` A well-kept one gives its holder ${standPoints(r.gives.standing)} standing.` : ''),
      }
    : null;
}
// A building's stages, each {kind, hours}, from the tables that build it (an outbuilding's `kinds`, the farmhouse's STAGES); [] for none.
function yardStages(what) {
  const o = VB['sim/ladder'].OUTBUILDINGS[what],
    of = { timber: ['sim/timberhouse', 'timberHouse'], hall: ['sim/greathouse', 'greatHouse'] }[what],
    kinds = o ? o.kinds : of ? VB[of[0]].STAGES : null,
    B = VB['sim/rules'].BUILD[of ? of[1] : what],
    hours = B && B.hours;
  return kinds && Array.isArray(hours) && hours.length === kinds.length
    ? kinds.map((kind, i) => ({ kind, hours: hours[i] }))
    : [];
}
const yardStageIcon = (k) =>
  actIcon(/roof/.test(k) ? 'roof' : /walls|frame/.test(k) ? 'wall' : KIND_ICON[k] || 'build');
// The icon of what is missing, read from why it cannot be built now (Sim.farmView's why, in the checks' own words).
function yardWhyIcon(why) {
  const y = String(why || '');
  if (/cottage yet|still a camp|no roof|is built from|farmhouse first/.test(y)) return actIcon('home');
  if (/stand on stone/.test(y)) return goodIcon('stone');
  if (/no wood/.test(y)) return goodIcon('timber');
  if (/more loads? of stone|no rock/.test(y)) return goodIcon('stone');
  if (/more loads? of clay/.test(y)) return goodIcon('clay');
  if (/more blooms? of iron/.test(y)) return goodIcon('metal/iron');
  if (/brook|no water/.test(y)) return actIcon('water');
  if (/farms or more/.test(y)) return goodIcon('people');
  if (/under way/.test(y)) return actIcon('build');
  if (/planned already/.test(y)) return actIcon('queue');
  if (/head of the household|alderman/.test(y)) return actIcon('me');
  return actIcon('lock');
}
// The rows of the farm's buildings that stand, in stone or not (Sim.farmView's walls), whose building `test` takes
const wallsOf = (V, test) => (V.walls || []).filter((e) => test(e.what));
// Every building of the yard: the next rungs of the house and its foundation (its parts), then the outbuildings.
function yardEntries(V) {
  return [
    // a great house is no part of the farmhouse: begun in the build mode (page/ui2court), here once it is planned or under way
    ...V.next
      .filter((e) => e.what !== 'hall' || e.planned || (V.building && V.building.what === 'hall'))
      .map((e) => ({
        what: e.what,
        e: { ...e, building: V.building && V.building.what === e.what ? V.building : null },
        built: false,
        kind: 'upgrade',
        part: true,
      })),
    ...(V.foundation
      ? [{ what: 'foundation', e: V.foundation, built: V.foundation.grade === 'stone', kind: 'stonebase', part: true }]
      : []),
    ...(V.roof ? [{ what: 'roof', e: V.roof, built: V.roof.kind === 'tile', kind: 'tileroof', part: true }] : []),
    ...wallsOf(V, (k) => k === 'house').map((e) => ({
      what: 'walls',
      e,
      built: e.stone,
      kind: 'stonewalls',
      part: true,
    })),
    ...V.outbuildings.map((o) => ({
      what: o.what,
      e: o,
      built: o.built,
      kind: 'outbuilding',
      part: false,
      walls: wallsOf(V, (k) => k === o.what)[0],
    })),
    // its workshops that stand: begun on the house's ring (page/ui2smith), here for their walls
    ...wallsOf(V, (k) => k !== 'house' && !V.outbuildings.some((o) => o.what === k)).map((e) => ({
      what: e.what,
      e: {},
      built: true,
      kind: null,
      part: false,
      walls: e,
    })),
  ];
}
// How a building stands: 'has' (it stands), 'build' (being built), 'plan' (in the plan), 'can' (can be built now), 'no' (not yet).
const yardState = (x) =>
  x.built ? 'has' : x.e.building && x.e.building.step ? 'build' : x.e.planned ? 'plan' : x.e.ok ? 'can' : 'no';
const YARD_SAY = { has: 'It stands', build: 'Being built', plan: 'In the plan', can: 'Can be built', no: 'Not yet' };
function yardMark(x, s) {
  if (s === 'plan') return `<s>${actIcon('queue')}</s>`;
  if (s === 'can') return `<s class="can">${actIcon('plus')}</s>`;
  return s === 'no' ? `<s class="no">${yardWhyIcon(x.e.why)}</s>` : '';
}
// A tile: the icon in its ring, the name, one number and the mark; a part of the house: its icon and the mark.
function yardTile(x) {
  const L = ladderOf(x.what),
    s = yardState(x),
    g = yardGives(x.what, x.e),
    num =
      s === 'build'
        ? `<span class="u2-fact v1">${actIcon('clock')}<b>${fmtWork(x.e.building.hoursLeft, 'short')}</b></span>`
        : g
          ? `<span class="u2-fact">${g.icon}<b>${esc(g.n)}</b></span>`
          : '';
  const attrs =
    `type="button" data-hud="yard" data-what="${esc(x.what)}" aria-expanded="${ui.yard === x.what}" ` +
    `aria-label="${esc(`${L.name}: ${YARD_SAY[s].toLowerCase()}`)}" title="${esc(L.name)}"`;
  if (x.part) return `<button ${attrs} class="u2-part ${s}">${L.icon()}${yardMark(x, s)}</button>`;
  return (
    `<button ${attrs} class="u2-tile ${s}"><span class="u2-ring">${L.icon()}</span><b>${esc(L.name)}</b>` +
    `${num}${yardMark(x, s)}</button>`
  );
}
// How long the house's roof lasts, a fact of the roof's card: when it is to be laid anew, or that it is worn out
function roofLeft(e, pre) {
  if (e.years === null || e.years === undefined) return null;
  const y = Math.round(e.years),
    name = e.kind === 'tile' ? 'tile roof' : 'turf roof';
  return {
    k: `${pre}life`,
    icon: actIcon('roof'),
    n: y > 0 ? `${y} y` : '',
    cls: y > 2 ? 'v0' : e.years > 0 ? 'v1' : 'v2',
    label: y > 0 ? `The ${name} lasts ${y} more years` : `The ${name} is worn out`,
    why:
      (y > 0
        ? `The ${name} lasts about ${y} more years, the house kept as it is now, and is then laid anew. `
        : `The ${name} is worn out and is to be laid anew. `) + 'Under a worn-out roof the house cannot be mended.',
  };
}
// ---- walls of stone for a building that stands beside the house (VB-370; the house's own are a part of it) ----
// How it is with them, then what they give and take while they are not laid.
function wallsFacts(x, pre) {
  const e = x.walls;
  if (!e) return [];
  const s = yardState({ e, built: e.stone }),
    say = {
      has: 'Its walls are of stone',
      build: 'Stone walls being laid',
      plan: 'Stone walls in the plan',
      can: 'It can have walls of stone',
      no: 'No stone walls yet',
    }[s],
    why = {
      build: () => `${say}: about ${fmtWork(e.building.hoursLeft)} of work left.`,
      no: () => `Not yet: ${plainWords(e.why)}.`,
    }[s];
  return [
    {
      k: `${pre}sw`,
      icon: actIcon('wall'),
      n: '',
      cls: s === 'has' ? 'v0' : s === 'no' ? 'v2' : '',
      label: say,
      why: why ? why() : `${say}.`,
    },
    { k: `${pre}swg`, ...wallsGive(e), cls: 'v0' },
    ...(e.stone ? [] : buildNeedFacts(e.needs, `${pre}sw`)),
  ];
}
function wallsRow(x, slot, pre, withAct) {
  if (!x.walls) return '';
  const name = ladderOf(x.what).name.toLowerCase();
  return (
    `<div class="u2-facts">${factChips(wallsFacts(x, pre), slot)}` +
    (withAct && x.walls.ok
      ? `<button type="button" class="u2-chip go" data-hud="upgrade" data-kind="stonewalls" data-what="${esc(x.what)}" ` +
        `aria-label="${esc(`Lay the ${name}’s walls in stone`)}">${actIcon('plus')} In stone</button>`
      : '') +
    '</div>'
  );
}
// The bar of a building's stages, each as wide as its work, the one under way marked; '' for a building of no stages.
function yardBar(x) {
  const stages = yardStages(x.what),
    b = yardState(x) === 'build' ? x.e.building : null,
    at = b ? stages.findIndex((t) => t.kind === b.step) : x.built ? stages.length : -1;
  if (!stages.length) return '';
  const part = (t, i) =>
    `<span class="${i < at ? 'done' : i === at ? 'now' : ''}" style="flex:${t.hours}">` +
    `${yardStageIcon(t.kind)}<b>${esc(fmtWork(t.hours, 'short'))}</b></span>`;
  return `<div class="u2-stages">${stages.map(part).join('')}</div>`;
}
// A building's card: its name and "i", what it gives, what it takes, its stages, how it stands and Build; the words behind the "i".
// Tapping its tile again folds it. Without `withAct`, no Build here: on a tile's panel it is the ring's (yardAct).
function yardCard(x, slot, withAct = true) {
  const L = ladderOf(x.what),
    pre = `y-${x.what}-`,
    s = yardState(x),
    b = s === 'build' ? x.e.building : null,
    g = yardGives(x.what, x.e),
    stages = yardStages(x.what),
    give = g ? { k: `${pre}g`, icon: g.icon, n: g.n, cls: 'v0', label: g.label, why: g.why } : null,
    life = x.what === 'roof' ? roofLeft(x.e, pre) : null,
    takes = x.built ? [] : buildNeedFacts(x.e.needs, pre),
    state = {
      has: { icon: actIcon('vok'), cls: 'v0', why: 'It stands.' },
      build: b && {
        icon: actIcon('build'),
        n: fmtWork(b.hoursLeft, 'short'),
        cls: 'v1',
        why: `Being built: ${kindName(b.step).toLowerCase()} now, about ${fmtWork(b.hoursLeft)} of work left.`,
      },
      plan: { icon: actIcon('queue'), why: 'In the plan.' },
      can: { icon: actIcon('vok'), cls: 'v0', why: 'Can be built now: Build adds it to the plan.' },
      no: {
        icon: yardWhyIcon(x.e.why),
        cls: 'v2',
        why: `Not yet: ${plainWords(x.e.why)}.`,
      },
    }[s],
    now = { k: `${pre}ok`, n: '', label: YARD_SAY[s], ...state },
    stageWords = stages.length
      ? {
          k: `${pre}st`,
          chip: false,
          icon: actIcon('wall'),
          why:
            `Built in ${stages.length} stages: ` +
            `${stages.map((t) => `${kindName(t.kind).toLowerCase()}, about ${fmtWork(t.hours)}`).join('; ')}.`,
        }
      : null,
    head = playedHouse().hh && playedHouse().hh.holder === played(),
    hires = head && x.kind !== 'stonewalls' && (s === 'can' || s === 'plan' || s === 'build') ? hireFact(x, pre) : [],
    irons = hires.length ? ironFact(x, pre) : [],
    facts = [
      { k: `${pre}line`, chip: false, icon: L.icon(), why: L.line },
      give,
      life,
      ...takes,
      stageWords,
      now,
      ...hires,
      ...irons,
      ...wallsFacts(x, pre),
    ].filter(Boolean);
  const bar = yardBar(x);
  const build =
    withAct && s === 'can'
      ? `<button type="button" class="u2-chip go" data-hud="upgrade" data-kind="${x.kind}" data-what="${esc(x.what)}" ` +
        `aria-label="${esc(`Build the ${L.name.toLowerCase()}`)}">${actIcon('plus')} Build</button>`
      : '';
  return (
    `<div class="u2-ycard"><div class="u2-yhead">${L.icon()}<b>${esc(L.name)}</b>` +
    `${factI(slot, pre, `${L.name}: what it means`)}</div>` +
    `<div class="u2-facts">${factChips([give, life, ...takes].filter(Boolean), slot)}</div>${bar}` +
    `<div class="u2-facts">${factChips([now], slot)}${build}</div>` +
    (hires.length ? `<div class="u2-facts">${factChips(hires, slot)}${hireSwitch()}</div>` : '') +
    (irons.length ? `<div class="u2-facts">${factChips(irons, slot)}${ironSwitch()}</div>` : '') +
    wallsRow(x, slot, pre, withAct) +
    `${factWords(facts, slot, pre)}</div>`
  );
}
// The yard of farm f: the house (its size and its parts), the outbuildings as tiles, the open card; the key to it behind the slot's "i".
function ladderHTML(f, slot = 'cinfo', withAct = true) {
  const V = Sim.farmView(st, f.id, st.player ? st.player.pawn : null);
  if (!V) return '';
  const X = yardEntries(V),
    rung = YARD_SIZES.indexOf(V.rung),
    R = VB['sim/ladder'].RUNGS[V.rung],
    sleeps = R && R.gives.sleeps,
    room = sleeps
      ? {
          k: 'y-room',
          icon: goodIcon('people'),
          n: String(sleeps),
          label: `Room for ${sleeps}`,
          why: `Room for ${sleeps} people.`,
        }
      : null,
    key = [
      room,
      {
        k: 'y-k1',
        chip: false,
        icon: actIcon('vok'),
        why: 'A full ring: it stands. A dashed ring: it is being built.',
      },
      {
        k: 'y-k2',
        chip: false,
        icon: actIcon('plus'),
        why: 'A plus: it can be built now; another mark: what it waits for.',
      },
      { k: 'y-k3', chip: false, icon: actIcon('clock'), why: 'A clock: the days of work left.' },
      { k: 'y-k4', chip: false, icon: actIcon('build'), why: 'Tap a building for what it takes and gives.' },
    ].filter(Boolean);
  const sizes = YARD_SIZES.map(
    (k, i) => `<i class="${i <= rung ? 'on' : ''}" title="${esc(ladderOf(k).name)}">${ladderOf(k).icon()}</i>`,
  ).join('');
  let h =
    `<div class="u2-house"><span class="u2-ring">${ladderOf(V.rung).icon()}</span>` +
    `<span><b>${esc(ladderOf(V.rung).name)}</b><span class="u2-sizes">${sizes}${room ? factChips([room], slot) : ''}</span></span>` +
    `<span class="u2-parts">${X.filter((x) => x.part)
      .map(yardTile)
      .join('')}</span></div>` +
    `<div class="u2-tiles">${X.filter((x) => !x.part)
      .map(yardTile)
      .join('')}</div>`;
  const open = X.find((x) => x.what === ui.yard);
  if (open) h += yardCard(open, slot, withAct);
  return h + factWords(key, slot, 'y-key');
}
// A building's recipe for a ring act's unfold (page/ui2kit Recipe): the timber, stone and tiles it takes (needs: {hours, timber, stone, tiles}),
// the building it gives, and its hours of work.
const buildRecipe = (n, icon) => ({
  needs: [
    n && n.timber ? { icon: goodIcon('timber'), n: Math.round(n.timber) } : null,
    n && n.stone ? { icon: goodIcon('stone'), n: Math.round(n.stone) } : null,
    n && n.tiles ? { icon: goodIcon('rooftile'), n: n.tiles } : null,
  ].filter(Boolean),
  gives: [{ icon }],
  hours: n && n.hours ? n.hours : undefined,
});
// The ring's Build for the yard's open card, when that building can be built now (page/ui2place Act), or null.
function yardAct(V) {
  const x = yardEntries(V).find((e) => e.what === ui.yard);
  if (x && x.built && x.walls && x.walls.ok)
    return act({ hud: 'upgrade', kind: 'stonewalls', what: x.what }, actIcon('wall'), 'In stone', {
      say: `Lay the ${ladderOf(x.what).name.toLowerCase()}’s walls in stone`,
      go: true,
      plan: true,
      recipe: buildRecipe(x.walls.needs, ladderOf(x.what).icon()),
    });
  if (!x || yardState(x) !== 'can') return null;
  const L = ladderOf(x.what);
  return act({ hud: 'upgrade', kind: x.kind, what: x.what }, L.icon(), 'Build', {
    say: `Build the ${L.name.toLowerCase()}`,
    go: true,
    plan: true,
    recipe: buildRecipe(x.e.needs, L.icon()),
  });
}
// Hands hired for what is built (sim/builders, the verb hireBuilders): a switch on the card of a building that can be begun or is being
// built, on while neighbours are hired each morning; what may be paid is the grain to spare over the household's need (sim/spare).
function hireFact(x, pre) {
  const { hh } = playedHouse(),
    { spare } = VB['sim/spare'],
    show = isDecor(x.what) || x.what === 'hall',
    n = Math.floor(Math.max(0, spare(st, hh, show ? 'show' : 'hire'))),
    most = show ? VB['sim/rules'].BUILD.greatHouse.hands : VB['sim/hands'].HIRE.most,
    { level } = VB['sim/skills'],
    least = isDecor(x.what) ? VB['sim/rules'].BUILD.greatHouse.decor.level : 0,
    skilled = least
      ? hh.members.filter((id) => level(st, id, 'building') >= least).map((id) => st.pawns[id].given)
      : [];
  return [
    {
      k: `${pre}hi`,
      icon: goodIcon('grain'),
      n: String(n),
      cls: n ? 'v0' : 'v2',
      label: `${plural(n, 'ration')} to spare for wages`,
      why:
        `With hired hands on, up to ${most} neighbours are hired each morning while it is built, and paid in grain. You have ` +
        `${plural(n, 'ration')} to spare for it beyond what the house keeps back to eat and sow.`,
    },
    least
      ? {
          k: `${pre}sk`,
          icon: actIcon('chop'),
          n: String(skilled.length),
          cls: skilled.length ? 'v0' : 'v2',
          label: skilled.length ? `Skilled: ${skilled.join(', ')}` : 'Nobody skilled at home',
          why: skilled.length
            ? `Skilled at building in your house: ${skilled.join(', ')}.`
            : 'Nobody in your house is skilled at building: hire a neighbour who is.',
        }
      : null,
  ].filter(Boolean);
}
// Ironware (sim/ironware), beside the hired hands: the lots at home and those still wanted, and the switch, on while the household builds
// with it. Only for what it is built into; its numbers are the simulation's own.
const FITTED_WHAT = (x) =>
  !isDecor(x.what) && !['stonebase', 'tileroof', 'stonewalls', 'gift'].includes(x.kind || x.what);
function ironFact(x, pre) {
  const { hh } = playedHouse(),
    { IRONWARE, ironwareView } = VB['sim/ironware'],
    v = ironwareView(st, hh.id),
    slower = Math.round((1 - VB['sim/belongings'].FITTED) * 100);
  if (!FITTED_WHAT(x)) return [];
  return [
    {
      k: `${pre}iw`,
      icon: goodIcon('ironware'),
      n: v.on && v.wanted ? `${v.held}/${v.wanted}` : v.held,
      cls: v.on && v.held < v.wanted ? 'v1' : 'v0',
      label: `${plural(v.held, 'lot')} of ironware at home${v.on && v.wanted ? `, ${v.wanted} wanted` : ''}`,
      why:
        `Nails and hinges from a smith. With ironware on, a lot is ordered or forged and built in: the stages not begun take ` +
        `${Math.round(IRONWARE.quicker * 100)}% less work, and the building wears ${slower}% slower. A great house takes several lots. ` +
        `Everything can be built without it.`,
    },
  ];
}
function ironSwitch() {
  const { on } = VB['sim/ironware'].ironwareView(st, playedHouse().hh.id);
  return (
    `<button type="button" class="u2-chip${on ? ' go' : ''}" data-hud="fitiron" data-on="${on ? '' : '1'}" aria-pressed="${on}" ` +
    `aria-label="Build with ironware">${goodIcon('ironware')} Ironware${on ? ' ✓' : ''}</button>`
  );
}
// `daily`: the switch for the everyday work instead (sim/daywork, page/ui2anchor hireRows)
function hireSwitch(daily = false) {
  const { hh } = playedHouse(),
    on = !!(daily ? hh.daywork : hh.hiring);
  return (
    `<button type="button" class="u2-chip${on ? ' go' : ''}" data-hud="hirehands" data-on="${on ? '' : '1'}" ` +
    `${daily ? 'data-daily="1" ' : ''}aria-pressed="${on}" ` +
    `aria-label="Hire hands each morning">${goodIcon('people')} Hire hands${on ? ' ✓' : ''}</button>`
  );
}
// The plan's words for building `kind` at house tile `house`: the parts of the house name no rung or outbuilding (`what`).
const buildArgs = (kind, what, house) =>
  kind === 'stonebase' || kind === 'tileroof'
    ? { [kind]: house }
    : { [kind]: house, what: what === 'walls' ? 'house' : what };
// Build: the next rung (upgrade), the foundation, the tile roof, or an outbuilding, as one task of the plan at the house.
function ladderAdd(kind, what) {
  const { f } = playedHouse(),
    args = buildArgs(kind, what, f.house);
  sayResult(
    Sim.plan(st, st.player.pawn, 'add', args),
    kind === 'stonewalls' && what !== 'walls'
      ? `Added to the plan: stone walls for the ${ladderOf(what).name.toLowerCase()}.`
      : `Added to the plan: the ${ladderOf(what).name.toLowerCase()}.`,
  );
}
function buildHTML() {
  const M = Sim.buildMenu(st, st.player.pawn),
    { f } = playedHouse();
  if (!M.length) return '<p class="sub">Nothing can be built now.</p>';
  // once the farmstead stands, what can follow it, as its upgrade icon shows it (one list, two ways in)
  if (f && !campOf(f)) return `<h3>The yard</h3>${ladderHTML(f, 'binfo')}`;
  // an entry: its icon and name (the button that places it), then chips of its cost (work, timber) and an ok or no mark; words behind "i"
  return M.map((e) => {
    const B = BUILD_WHAT[e.what] || { name: cap(e.what), icon: () => actIcon('build'), line: '' },
      pre = `m-${e.what}-`,
      facts = [
        { k: `${pre}line`, chip: false, icon: B.icon(), why: B.line },
        ...buildNeedFacts({ hours: Math.max(e.work || 0, e.hours || 0), timber: e.timber }, pre, `${buildCost(e)}.`),
        e.ok
          ? {
              k: `${pre}ok`,
              icon: actIcon('vok'),
              n: '',
              cls: 'v0',
              label: 'Can be built',
              why: 'Can be built now: choose it, then tap the land where it is to stand.',
            }
          : {
              k: `${pre}ok`,
              icon: actIcon('no'),
              n: '',
              cls: 'v2',
              label: 'Not now',
              why: `Not now: ${plainWords(e.why)}.`,
            },
      ];
    return (
      `<div class="u2-build u2-rung">${B.icon()}<span><span class="u2-rhead">` +
      `<button type="button" class="u2-chip go" data-hud="buildpick" data-what="${esc(e.what)}"${e.ok ? '' : ' disabled'} ` +
      `aria-label="${esc(`${B.name}: choose it, then tap the land`)}">${actIcon('plus')} ${esc(B.name)}</button>` +
      `${factI('binfo', pre, `${B.name}: what it means`)}</span>` +
      `<span class="u2-facts">${factChips(facts, 'binfo')}</span>${factWords(facts, 'binfo', pre)}</span></div>`
    );
  }).join('');
}
function buildPick(what) {
  ui.place = what || null;
  ui.tab = null;
  ui.at = -1;
  ui.msg = null;
  sel = -1;
  hoverDirty = true;
}
// The tiles round the camp that would take what is placed (Sim.placeWhy), within the reach of the site's reading; once an hour.
// Placing is unrestricted (VB-1667; Kim: "unrestricted, but it will be more difficult to survive"): the tiles in view only are asked
// (Sim.placeWhy, cheap for any tile), again when the view or the hour changes; none when the land is too far out to tap a tile.
const PLACE_MAX = 900; // tiles in view asked at most
function placeTiles(f, what = ui.place) {
  if (what === 'court') return new Set(courtChoices().keys()); // a few hexes, which change as the player builds
  if (what === 'house') return new Set([f.house]); // the farm's own house, built up where it stands
  const [x0, y0, x1, y1] = viewRect(w.R),
    q = (v) => Math.round(v / (w.R * 4)),
    key = `${what}|${Math.floor(st.t)}|${f.house}|${q(x0)},${q(y0)},${q(x1)},${q(y1)}`;
  if (ui.placeTiles && ui.placeTiles.key === key) return ui.placeTiles.set;
  const set = new Set(),
    seen = [];
  for (let j = 0; j < w.N && seen.length <= PLACE_MAX; j++)
    if (w.hx[j] >= x0 && w.hx[j] <= x1 && w.hy[j] >= y0 && w.hy[j] <= y1 && !w.water[j]) seen.push(j);
  if (seen.length <= PLACE_MAX)
    for (const j of seen)
      if (
        what === 'torp'
          ? torpPlaces(playedHouse().hh).places.has(j)
          : GIFTS[what]
            ? giftTakes(what, j)
            : what === 'green'
              ? Sim.greenWhy(st, st.player.pawn, j) === null
              : Sim.placeWhy(st, st.player.pawn, what, j) === null
      )
        set.add(j);
  ui.placeTiles = { key, set };
  return set;
}
// The move of the farm from its landing to tile i (Sim.moveCost), in words: how far, the trips, the days, and what spoils.
function moveWords(i) {
  const M = Sim.moveCost ? Sim.moveCost(st, st.player.pawn, i) : null;
  if (!M || !M.steps) return '';
  const trips = (n) => plural(n, 'trip');
  return (
    `${plural(M.steps, 'tile')} from the landing. The goods stay at the landing and are fetched: ` +
    `${trips(M.trips.cart)} by cart (${trips(M.trips.back)} on the back without it), about ${fmtWork(M.hours)} of work, ` +
    'the animals driven over first. Grain and hay at the landing spoil a little each warm or wet day.' +
    (M.spoils >= 0.05 ? ' Some of it spoils before it is all fetched.' : '')
  );
}
// Each frame in play (renderHud): the tiles that take what is placed (page/ui2tray) marked on the map.
function renderBuild(f) {
  if (
    ui.place &&
    ui.place !== 'torp' &&
    ui.place !== 'house' &&
    !(ui.place === 'court' && courtNext()) &&
    ui.place !== 'green' &&
    !GIFTS[ui.place] &&
    !Sim.buildMenu(st, st.player.pawn).some((e) => e.what === ui.place && e.ok)
  )
    ui.place = null; // it can no longer be placed
  ui.buildCall = buildCalls(f) && !ui.place && !ui.bmode && ui.tab !== 'build'; // the mode button's mark (page/ui2modes)
  markPlaces(f);
}
// The tiles that take what is placed: a farm's land outlined, so that its overlay's shades stay clear; else each hex marked in gold, and
// shaded by how well it suits (page/ui2suit); the building that stands and can be built up instead
// marked too (page/ui2tray trayStands); the hex chosen for it (ui.site) with a heavier edge.
function markPlaces(f) {
  const mark = ui.place,
    key = mark
      ? `${mark}|${Math.floor(st.t)}|${f.court}|${cam.z.toFixed(3)}|${Math.round(cam.x / w.R)},${Math.round(cam.y / w.R)}|${ui.at}|${ui.site}`
      : ui.bmode && ui.thex >= 0
        ? `hex|${ui.thex}|${cam.z.toFixed(3)}`
        : '';
  if (!needsDraw('placing', key)) return;
  placeG.clear();
  const edge = (i) => {
    placeG.poly(hexPoly(i, 0.9)).stroke({ width: 9 / cam.z, color: 0x2c201c });
    placeG.poly(hexPoly(i, 0.9)).stroke({ width: 5 / cam.z, color: 0xf2c14e });
  };
  if (!mark) {
    suitShade(null, null);
    return key && edge(ui.thex);
  }
  const none = !placeTiles(f, mark).size;
  if (ui.placeNone !== none) redraw('tray'); // its card says so
  ui.placeNone = none;
  const suits = suitShade(mark, placeTiles(f, mark));
  if (mark === 'torp') farmOutline(torpPlaces(playedHouse().hh).places);
  else if (mark === 'farmstead') farmOutline(placeTiles(f, mark));
  else {
    const lay = () => {
        for (const j of placeTiles(f, mark)) if (j !== ui.at) placeG.poly(hexPoly(j, 0.86));
        return placeG;
      },
      color = 0xf2c14e;
    if (!suits) lay().fill({ color, alpha: 0.38 });
    lay().stroke({ width: 7 / cam.z, color: 0x2c201c, alpha: 0.75 }); // the gold strong, seen on snow and stubble alike
    lay().stroke({ width: 4 / cam.z, color });
  }
  for (const i of trayStands()) edge(i);
  if (ui.site >= 0) edge(ui.site);
}
/** Tile i for the first farmstead, as the card says it (page/ui2tray TraySite): the site's reading, as the landing screen words it @returns {TraySite} */
function campSite(i) {
  const why = Sim.placeWhy(st, st.player.pawn, 'farmstead', i);
  if (why) return { ok: false, why: plainWords(why), facts: [] };
  const r = Sim.landing.read(w, i, false),
    wd = siteWords(r),
    move = moveWords(i),
    M = move && Sim.moveCost(st, st.player.pawn, i);
  return {
    ok: true,
    facts: [
      ...['water', 'soil', 'wood'].map((k) => ({
        k: `s${k}`,
        icon: SITE_ICON[k] + sitePips(r[k].band),
        n: '',
        label: wd[k][0],
        why: `${wd[k][0]}. ${wd[k][1]}`,
      })),
      M && {
        k: 'move',
        icon: goodIcon('cart'),
        n: String(M.steps),
        cls: M.spoils >= 0.1 ? 'v2' : '',
        label: `${plural(M.steps, 'tile')} from the landing`,
        why: move,
      },
    ].filter(Boolean),
  };
}
// Esc leaves placing (before the page's own keys).
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !ui.place || !$('landing').hidden) return;
    e.stopImmediatePropagation();
    if (ui.tpick) trayPick(null);
    else buildPick(null);
  },
  true,
);
