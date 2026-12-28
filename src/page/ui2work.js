// @sys page/ui2work: giving a bridge or a church to the village (Kim, 27 Dec 2026): choosing it at the farm, its place on the land, and its own tile
// ======== the gifts to the village (sim/works, sim/publicwork) ========
// In the build mode the head's farm offers a bridge and the sizes of church its village may take; one chosen (ui.place), the tiles that would take
// it are marked, and a tap
// on one says what it takes and gives, with the one act, Give. In the build mode a tile that would take one offers it at once too. A
// church or a bridge has its own place panel: who gave it, how it stands, and for an heir of its giver the act that enlarges it.
const GIFTS = {
  bridge: {
    name: 'Bridge',
    icon: () => actIcon('bridge'),
    line: 'A bridge over a river, for everyone. While it stands it gives its giver standing, and then the heirs who keep the farm.',
  },
  chapel: {
    name: 'Chapel',
    icon: () => actIcon('chapel'),
    line: 'A chapel of one room, where a larger church can stand later. It gives its giver standing, then the heirs who keep the farm.',
  },
  'church/small': {
    name: 'Small church',
    icon: () => actIcon('churchsmall'),
    line: 'A small church of upright planks, where a big one can stand later. It gives its giver standing, then the heirs who keep the farm.',
  },
  church: {
    name: 'Big church',
    icon: () => actIcon('church'),
    line: 'A log church of 15 metres, for a rich village. It gives its giver standing, then the heirs who keep the farm.',
  },
  mill: {
    name: 'Water mill',
    icon: () => actIcon('mill'),
    line: 'A mill on a brook near the green, turning in spring and autumn. The village uses it and keeps it up; you have the name of it, then your heirs.',
  },
  windmill: {
    name: 'Windmill',
    icon: () => actIcon('mill'),
    line: 'A mill for a village with no brook, turning all year. The village uses it and keeps it up; you have the name of it, then your heirs.',
  },
  millwalls: {
    name: 'Stone mill',
    icon: () => actIcon('mill'),
    line: 'Walls of stone for the village’s mill, which then wears half as fast. You have the name of them, then your heirs on the farm.',
  },
  enlarge: {
    name: 'Porch and bells',
    icon: () => actIcon('church'),
    line: 'A porch, shingled walls and a bell frame: a gift of your own to the church of your forebear.',
  },
  stonechurch: {
    name: 'Stone walls',
    icon: () => goodIcon('stone'),
    line: 'The church in stone, laid in clay. It wears half as fast, stands three times as long, and is a gift of your own.',
  },
};
const giftOf = (what) => GIFTS[what === 'bridge/wide' ? 'bridge' : (what || '').replace('/given', '')] || null;
// The gift of GIFTS as sim/millgift names it, or null for a bridge or a church
const millGift = (key) => Object.keys(VB['sim/works'].GIVEN).find((k) => giftOf(k) === GIFTS[key]) || null;
// A gift's task in the plan by what it gives: its name, and as the subject of a sentence; null for any other task
const giftName = (t) => (t.kind === 'publicwork' && giftOf(t.what) ? giftOf(t.what).name : null);
const giftNoun = (t) => (giftName(t) ? `The ${giftName(t).toLowerCase()}` : null);
// Which of them would stand at tile i for household hh (a kind of sim/works, or 'enlarge'): the one of GIFTS' `want`, else the first that
// may; and why it may not, or null
function giftAt(i, id, hh, want = null) {
  const W = VB['sim/works'],
    all = W.worksAt(st, hh, i),
    what = want ? all.find((x) => giftOf(x) === GIFTS[want]) : all[0],
    P = planNow();
  if (!what && all.length && W.isChurch(want) && !w.river[i])
    return { what: want, why: W.placeWhy(st, st.farmsteads[hh.farmstead], want, i) || 'nothing can be given there' };
  if (!what && want && millGift(want))
    return {
      what: millGift(want),
      why: W.placeWhy(st, st.farmsteads[hh.farmstead], millGift(want), i) || 'nothing can be given there',
    };
  if (!what) return { what: null, why: 'nothing can be given there' };
  const why = P && P.tasks.some((t) => t.kind === 'publicwork' && t.site === i) ? 'it is in the plan already' : null;
  return { what, why: why || VB['sim/kinds'].goalWhy(st, id, 'publicwork', i) };
}
// The hours a year a bridge at tile i would save the village on foot, read once a game day; null for none
const savedMemo = { key: '', hours: null };
function bridgeSaves(i, f) {
  const key = `${i}|${Math.floor(st.t / Sim.DAY)}|${f.village}`;
  if (savedMemo.key !== key)
    Object.assign(savedMemo, { key, hours: VB['sim/works'].savingOf(st, st.villages[f.village])(i) });
  return savedMemo.hours;
}
// What the gift at tile i takes and gives, as facts
function giftFacts(what, i, f) {
  const G = giftOf(what),
    up = VB['sim/works'].standingOf(what, VB['sim/facilityrecords'].at(st, i)),
    { hh } = playedHouse();
  /** @type {object[]} */
  const facts = [
    { k: 'gline', chip: false, icon: G.icon(), why: G.line },
    {
      k: 'gup',
      icon: goodIcon('standing'),
      n: `+${up}`,
      cls: 'v0',
      label: `${up} more standing`,
      why: `Well kept, it gives its giver ${up} more standing.`,
    },
    ...buildNeedFacts(giftNeeds(hh, i, what), 'g-'),
  ];
  if (G === GIFTS.bridge) {
    const h = Math.round(bridgeSaves(i, f) || 0);
    facts.push({
      k: 'gsave',
      icon: actIcon('walk'),
      n: h ? `−${fmtWork(h, 'short')}` : '0',
      cls: h ? 'v0' : 'v1',
      label: h ? `Saves the village ${fmtWork(h)} of walking a year` : 'Saves the village no walking',
      why: h
        ? `Your village would walk about ${fmtWork(h)} less in a year.`
        : 'Your village would walk no less for a bridge here.',
    });
  }
  return facts;
}
const giftNeeds = (hh, i, what) => {
  const steps = VB['sim/works'].workSteps(st, i, what);
  return {
    hours: steps.reduce((n, s) => n + s.hours, 0),
    timber: steps.reduce((n, s) => n + (s.timber || 0), 0),
    stone: steps.reduce((n, s) => n + Math.max(0, (s.stone || 0) - (s.brought || 0)), 0),
  };
};
// The act that puts the gift at tile i into the plan
function giftAct(what, i, hh, go = true) {
  const G = giftOf(what),
    needs = giftNeeds(hh, i, what),
    there = VB['sim/facilityrecords'].at(st, i),
    begun = !!there && there.kind === what && there.built === null,
    label = begun ? 'Build on' : what === 'enlarge' ? 'Enlarge' : G.name;
  return act({ hud: 'giftput', tile: i, what }, G.icon(), label, {
    say: begun
      ? `Go on building the ${G.name.toLowerCase()}`
      : what === 'enlarge'
        ? 'Enlarge the church: a gift of your own'
        : what === 'millwalls'
          ? 'Give the mill walls of stone'
          : what === 'stonechurch'
            ? 'Give the church walls of stone: a gift of your own'
            : `Give the village a ${G.name.toLowerCase()} here`,
    go,
    group: 'gift',
    plan: true,
    days: fmtWork(needs.hours, 'short'),
    recipe: { ...buildRecipe(needs, G.icon()), ...tripLegs(i) },
  });
}
// At the farm in the build mode: the gifts that may be begun, each to be placed on the land
function giftPicks(f) {
  const out = [
    act({ hud: 'buildpick', what: 'bridge' }, GIFTS.bridge.icon(), 'Bridge', {
      say: 'Give a bridge: choose its place',
      group: 'gift',
    }),
  ];
  const W = VB['sim/works'];
  for (const what of W.CHURCHES)
    if (!W.placeWhy(st, f, what))
      out.push(
        act({ hud: 'buildpick', what }, GIFTS[what].icon(), GIFTS[what].name, {
          say: `Give a ${GIFTS[what].name.toLowerCase()}: choose its place`,
          group: 'gift',
        }),
      );
  for (const what in W.GIVEN) {
    const key = what.replace('/given', '');
    if (W.placeWhy(st, f, what) === null)
      out.push(
        act({ hud: 'buildpick', what: key }, GIFTS[key].icon(), GIFTS[key].name, {
          say:
            key === 'millwalls'
              ? 'Give the mill walls of stone: tap the mill'
              : `Give a ${GIFTS[key].name.toLowerCase()}: choose its place`,
          group: 'gift',
        }),
      );
  }
  return out;
}
// Whether tile j would take the gift being placed
function giftTakes(what, j) {
  const { hh, id } = playedHouse(),
    g = giftAt(j, id, hh, what);
  return giftOf(g.what) === GIFTS[what] && g.why === null;
}
// A tile while a gift is placed (page/ui2place PlaceView)
function giftView(i) {
  const { hh, f, id } = playedHouse(),
    G = GIFTS[ui.place],
    g = giftAt(i, id, hh, ui.place),
    fits = giftOf(g.what) === G,
    why = fits ? g.why : ui.place === 'bridge' ? 'a bridge stands over a river' : 'a church stands on dry land',
    ok = !why;
  return {
    name: VB['world/biomes'].BIOMES[w.biome[i]].name + (w.river[i] > 0 ? ' (river)' : ''),
    body: '',
    facts: [
      {
        k: 'can',
        icon: actIcon(ok ? 'vok' : 'no'),
        n: '',
        cls: ok ? 'v0' : 'v2',
        label: ok ? 'Can stand here' : 'Cannot stand here',
        why: ok ? `The ${G.name.toLowerCase()} can stand here.` : `Not here: ${plainWords(why)}.`,
      },
      ...(ok ? giftFacts(g.what, i, f) : []),
    ],
    acts: ok ? [giftAct(g.what, i, hh)] : [],
  };
}
// The given work on tile i in its own panel, or null: its name, its facts, the switch for hired hands while the household builds it, and
// for the head who may the act that goes on with it or enlarges it
function workView(i, id, hh, f) {
  const fac = VB['sim/facilityrecords'].at(st, i),
    W = VB['sim/works'];
  if (!fac || !(W.isWork(fac.kind) || VB['sim/mill'].isMill(fac))) return null;
  const G = giftOf(fac.kind),
    who = (p) => `${st.pawns[p].given}${p === id ? ' (you)' : ''}`,
    facts = [],
    acts = [],
    g = hh.holder === id ? giftAt(i, id, hh) : { what: null, why: '' };
  if (fac.giver !== undefined)
    facts.push({
      k: 'giver',
      icon: actIcon('gift'),
      n: st.pawns[fac.giver].given,
      label: `Given by ${who(fac.giver)}`,
      why: `Given by ${who(fac.giver)}.`,
    });
  if (fac.walledBy)
    facts.push({
      k: 'walled',
      icon: actIcon('gift'),
      n: st.pawns[fac.walledBy.by].given,
      label: `Walls of stone given by ${who(fac.walledBy.by)}`,
      why: `Its walls of stone were given by ${who(fac.walledBy.by)}.`,
    });
  const hands = fac.hands ? Object.keys(fac.hands).length : 0;
  if (hands)
    facts.push({
      k: 'hands',
      icon: actIcon('gift'),
      n: st.villages[W.parishOf(st, fac)].name,
      label: `Raised by ${hands} people of ${st.villages[W.parishOf(st, fac)].name}`,
      why: `${hands} people of ${st.villages[W.parishOf(st, fac)].name} raised it together, and share the standing it gives.`,
    });
  if (fac.enlarged)
    facts.push({
      k: 'larger',
      icon: actIcon('build'),
      n: st.pawns[fac.enlarged.by].given,
      label: `Enlarged by ${who(fac.enlarged.by)}`,
      why: `Enlarged by ${who(fac.enlarged.by)}.`,
    });
  if (fac.walls === 'stone')
    facts.push({
      k: 'walls',
      icon: goodIcon('stone'),
      n: fac.walled ? st.pawns[fac.walled.by].given : 'Stone',
      label: fac.walled ? `Walls of stone, given by ${who(fac.walled.by)}` : 'Walls of stone, laid by the village',
      why: fac.walled
        ? `Its walls are of stone, given by ${who(fac.walled.by)}.`
        : 'Its walls are of stone. Those of the village who laid them share the standing they give.',
    });
  else if (fac.stones)
    facts.push({
      k: 'stones',
      icon: goodIcon('stone'),
      n: String(fac.stones),
      label: `${fac.stones} loads of stone lie here`,
      why: `${fac.stones} loads of stone lie here for its walls.`,
    });
  const state = VB['sim/facilities'].stateOf(st, fac);
  if (state === 'fallen')
    facts.push({
      k: 'stage',
      icon: actIcon('build'),
      n: '',
      cls: 'v2',
      label: 'Fallen in',
      why: 'It has fallen in, and nobody is building it again.',
    });
  else if (state !== 'standing') {
    const S = VB['sim/facilityrecords'].FACILITY[fac.kind].stages,
      left = S.slice(fac.stage).reduce((n, s) => n + s.hours, 0) - fac.done,
      where = state === 'left' ? 'Given up, and nobody is building it: it stopped at' : 'Being built,';
    facts.push({
      k: 'stage',
      icon: actIcon('clock'),
      n: fmtWork(left, 'short'),
      cls: state === 'left' ? 'v2' : 'v1',
      label: `${state === 'left' ? 'Given up' : 'Being built'}: ${fmtWork(left)} of work left`,
      why: `${where} stage ${fac.stage + 1} of ${S.length}: ${S[fac.stage].name || 'raising it'}. About ${fmtWork(left)} of work left.`,
    });
  } else {
    const c = Math.round(VB['sim/facilities'].conditionOf(st, fac) * 100);
    facts.push({
      k: 'cond',
      icon: actIcon('build'),
      n: `${c}%`,
      cls: c >= 60 ? 'v0' : c >= 30 ? 'v1' : 'v2',
      label: `${c}% whole`,
      why: `It is ${c}% whole. The ${fac.owner && fac.owner.type === 'village' ? 'village' : 'farm it was given from'} keeps it up.`,
    });
  }
  // what is taught at a church that stands, by the parish that keeps its rites there or, in a chapel of a larger parish, elsewhere
  if (fac.built !== null && W.isChurch(fac.kind))
    for (const b of VB['sim/faith'].teachings(st, W.parishOf(st, fac)))
      facts.push({
        k: b.key,
        icon: traitIcon(b.bent),
        n: b.label,
        label: `${b.label}: ${b.word.toLowerCase()}`,
        why: `Its parish teaches: ${b.word.toLowerCase()}. ${b.about}`,
      });
  const mine = fac.owner && fac.owner.type === 'household' && fac.owner.id === hh.id && hh.holder === id;
  if (g.what === 'enlarge' && g.why === null) facts.push(...giftFacts('enlarge', i, f));
  else if (g.what === 'enlarge' && g.why && !fac.enlarged)
    facts.push({
      k: 'nolarger',
      chip: false,
      icon: actIcon('no'),
      why: `It cannot be enlarged now: ${plainWords(g.why)}.`,
    });
  if (g.what === 'millwalls' && g.why === null) facts.push(...giftFacts('millwalls', i, f));
  // the church enlarged, the work gone on with, or a larger church in the place of this one, of each size that may
  if (g.what && g.why === null) for (const x of W.worksAt(st, hh, i)) acts.push(giftAct(x, i, hh, !acts.length));
  const own = (what) =>
      hh.holder === id &&
      VB['sim/projects'].projectsOf(st, 'household', hh.id).some((p) => p.what === what && p.facility === fac.id),
    working = (mine && state === 'building') || own('enlarge') || own('stonechurch') || own('millwalls');
  if (working) facts.push(...hireFact({ what: 'gift' }, 'g'));
  return {
    title: fac.walls === 'stone' && VB['sim/mill'].isMill(fac) ? `Stone ${G.name.toLowerCase()}` : G.name,
    facts,
    acts,
    body: working ? `<div class="u2-facts">${hireSwitch()}</div>` : '',
  };
}
Object.assign(UI_CLICKS, {
  giftput: (d) => {
    const larger = d.what === 'enlarge',
      /** @type {object} */
      args = { [VB['sim/publicwork'].NAME]: +d.tile, what: d.what, ...(ui.bmode ? bAt() : {}) },
      r = Sim.plan(st, st.player.pawn, 'add', args);
    sayResult(
      r,
      larger
        ? 'Added to the plan: a porch and bells for the church.'
        : d.what === 'millwalls'
          ? 'Added to the plan: walls of stone for the mill.'
          : `Added to the plan: the ${giftOf(d.what).name.toLowerCase()}${d.what === 'stonechurch' ? ' of the church' : ''}.`,
    );
    if (r !== true) return;
    ui.place = null;
    ui.at = -1;
  },
});
