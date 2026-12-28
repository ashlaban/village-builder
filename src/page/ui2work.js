// @sys page/ui2work: giving a bridge or a church to the village (Kim, 27 Dec 2026): choosing it at the farm, its place on the land, and its own tile
// ======== the gifts to the village (sim/works, sim/publicwork) ========
// The build menu's tray holds them under Village (trayGifts; page/ui2tray): a new site's hexes are marked and one is tapped, and what goes on
// a church or a mill that stands has its hex already. A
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
// The standing a gift gives its giver, on tile i where it is known
function giftUp(what, i = -1) {
  const up = VB['sim/works'].standingOf(what, VB['sim/facilityrecords'].at(st, i));
  return {
    k: 'gup',
    icon: goodIcon('standing'),
    n: `+${up}`,
    cls: 'v0',
    label: `${up} more standing`,
    why: `Well kept, it gives its giver ${up} more standing.`,
  };
}
// The walking a bridge at tile i would save the village
function giftSaves(i, f) {
  const h = Math.round(bridgeSaves(i, f) || 0);
  return {
    k: 'gsave',
    icon: actIcon('walk'),
    n: h ? `−${fmtWork(h, 'short')}` : '0',
    cls: h ? 'v0' : 'v1',
    label: h ? `Saves the village ${fmtWork(h)} of walking a year` : 'Saves the village no walking',
    why: h
      ? `Your village would walk about ${fmtWork(h)} less in a year.`
      : 'Your village would walk no less for a bridge here.',
  };
}
// What the gift at tile i takes and gives, as facts
function giftFacts(what, i, f) {
  const G = giftOf(what);
  return [
    { k: 'gline', chip: false, icon: G.icon(), why: G.line },
    giftUp(what, i),
    ...buildNeedFacts(giftNeeds(playedHouse().hh, i, what), 'g-'),
    ...(G === GIFTS.bridge ? [giftSaves(i, f)] : []),
  ];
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
// Whether tile j would take the gift, or the village's church, being placed
function giftTakes(what, j) {
  if (byVillage(what)) return churchCallWhy(what, j) === null;
  const { hh, id } = playedHouse(),
    g = giftAt(j, id, hh, what);
  return giftOf(g.what) === GIFTS[what] && g.why === null;
}
// ---- the gifts in the build menu (page/ui2tray) ----
// The gift `key` of GIFTS as a building of the tray: `at`, the one hex it goes on (a church's yard, the mill), or none, and its hex is chosen
/** @returns {TrayItem} */
function trayGift(key, f, at) {
  const { hh, id } = playedHouse(),
    W = VB['sim/works'],
    G = GIFTS[key],
    what = millGift(key) || key,
    walls = W.onStanding(what),
    recordAt = (i) => VB['sim/facilityrecords'].at(st, i),
    mine = VB['sim/projects']
      .projectsOf(st, 'household', hh.id)
      .find((p) => (walls ? p.what === what : p.what === 'work' && giftOf(st.facilities[p.facility]?.kind) === G)),
    // one of the household's own left half built is gone on with where it stands
    half = st.facilities.find(
      (x) =>
        x &&
        x.built === null &&
        giftOf(x.kind) === G &&
        x.owner?.type === 'household' &&
        x.owner.id === hh.id &&
        recordAt(x.tile) === x,
    ),
    tile = at ?? (half && !walls ? half.tile : undefined),
    planned = ((planNow() || { tasks: [] }).tasks || []).some((t) => t.kind === 'publicwork' && giftOf(t.what) === G),
    why = !holdsRole('household')
      ? 'only the head of the household gives it'
      : half && !walls
        ? null
        : walls
          ? VB['sim/makings'].makingOf(what).why(st, hh, f, { tile })
          : key === 'bridge'
            ? null
            : W.placeWhy(st, f, what);
  const up = giftUp(what, tile);
  return {
    k: key,
    name: G.name,
    icon: G.icon,
    line: G.line,
    s: mine ? 'build' : planned ? 'plan' : why ? 'no' : 'can',
    why: why || '',
    needs: giftNeeds(hh, tile ?? -1, what),
    left: mine ? projectLeft(mine) : 0,
    gives: [up],
    kind: 'gift',
    what,
    place: key,
    at: tile,
    site: (i) => {
      const g = giftAt(i, id, hh, key);
      if (giftOf(g.what) === G && !g.why)
        return {
          ok: true,
          facts: G === GIFTS.bridge ? [giftSaves(i, f)] : suitOf(key) && tile === undefined ? [suitFact(key, i)] : [],
          ...(half
            ? { go: { label: 'Build on', icon: actIcon('build'), say: `Go on building the ${G.name.toLowerCase()}` } }
            : tile !== undefined && VB['sim/works'].isChurch(key)
              ? {
                  go: {
                    label: 'Build up',
                    icon: actIcon('build'),
                    say: `Build the church up to a ${G.name.toLowerCase()}`,
                  },
                }
              : {}),
        };
      return {
        ok: false,
        why: plainWords(
          giftOf(g.what) === G
            ? g.why
            : key === 'bridge'
              ? 'a bridge stands over a river'
              : g.why || 'it cannot stand there',
        ),
        facts: [],
      };
    },
    hire: true,
  };
}
// ---- a church by the village (Kim, 28 Dec 2026: "Alderman plans a church"; sim/parish callWhy) ----
// A church, and the walls of one in stone, are given by a farm or raised by the village together, by its alderman's order: who does it is a
// choice on the card, his alone (churchBy). ui.tby: 'farm' or 'village' as he chose, or null: the farm where it can, else the village.
const CHURCHLY = ['chapel', 'church/small', 'church', 'stonechurch'];
const heldVillage = () => st.villages[playedHouse().f.village];
const churchCallWhy = (what, tile) => VB['sim/parish'].callWhy(st, heldVillage(), what, tile);
const farmGives = (what) => VB['sim/works'].placeWhy(st, playedHouse().f, what) === null;
const byVillage = (what) =>
  CHURCHLY.includes(what) &&
  holdsRole('village') &&
  (ui.tby ? ui.tby === 'village' : what !== 'stonechurch' && !farmGives(what) && churchCallWhy(what) === null);
/** Church `key` as the village's own work, on hex `at` where it has but one @returns {TrayItem} */
function trayChurch(key, v, at) {
  const G = GIFTS[key],
    walls = key === 'stonechurch',
    plan = VB['sim/works'].churchPlan(st, v),
    mine = plan && (walls ? plan.what === key : plan.what === 'facility' && st.facilities[plan.facility].kind === key),
    why = !holdsRole('village') ? 'only the alderman has the village raise it' : churchCallWhy(key),
    up = giftUp(key, at);
  return {
    k: key,
    name: G.name,
    icon: G.icon,
    line: walls
      ? 'The church in stone, laid by the village together. It wears half as fast and stands three times as long.'
      : 'Raised by the village together: its people fell the timber and build it. All who work on it share the standing.',
    s: mine ? 'build' : why ? 'no' : 'can',
    why: why || '',
    needs: giftNeeds(playedHouse().hh, at ?? -1, key),
    left: mine ? projectLeft(plan) : 0,
    gives: [{ ...up, why: `Well kept, it gives ${up.label}, shared by all who worked on it.` }],
    place: key,
    at,
    site: (i) => {
      const no = churchCallWhy(key, i);
      return no
        ? { ok: false, why: plainWords(no), facts: [] }
        : { ok: true, facts: at === undefined ? [suitFact(key, i)] : [] };
    },
    begin: (i) => {
      const r = Sim.command(st, {
        actor: st.player.pawn,
        verb: 'layOut',
        target: v.id,
        args: { what: 'church', kind: key, ...(walls ? {} : { tile: i }) },
        source: 'player',
      });
      sayResult(r, walls ? 'The village lays its church in stone.' : `The village raises a ${G.name.toLowerCase()}.`);
      return r;
    },
    free: true,
    cut: true, // its timber and stone are fetched by the village
  };
}
// Church `key` as the farm's gift or the village's work: what is under way, whoever does it, else as chosen
function trayChurchBy(key, f, v, at) {
  const ours = trayChurch(key, v, at);
  return ours.s === 'build' || byVillage(key) ? ours : trayGift(key, f, at);
}
// Who raises the church whose card is open: a row of two, for the alderman, who can have either
function churchBy(x) {
  if (!CHURCHLY.includes(x.k) || !holdsRole('village') || !['can', 'no'].includes(x.s)) return '';
  const now = byVillage(x.k) ? 'village' : 'farm',
    one = (k, icon, label, say) =>
      `<button type="button" data-hud="trayby" data-k="${k}" aria-pressed="${k === now}" aria-label="${esc(say)}">${icon}<b>${label}</b></button>`;
  return (
    '<div class="u2-tsizes u2-tby" role="group" aria-label="Who builds it">' +
    one('farm', goodIcon('torp'), 'Your farm', 'Your farm gives it to the village') +
    one('village', goodIcon('people'), 'The village', 'The village raises it together') +
    '</div>'
  );
}
UI_CLICKS.trayby = (d) => {
  const site = ui.site,
    k = ui.tpick;
  ui.tby = d.k;
  ui.placeTiles = null; // the hexes are others: near the farm, or near the green
  trayPick(null);
  trayPick(k);
  if (ui.site < 0 && site >= 0 && ui.place && giftTakes(ui.place, site)) ui.site = site;
};
// All the gifts to village v: a church and a mill that stand are what their walls, their porch and a larger church are given to; with none,
// each takes a hex of its own. Of the two mills the one its land has a place for.
function trayGifts(f, v) {
  const W = VB['sim/works'],
    M = VB['sim/mill'],
    church = W.churchOf(st, v.id),
    stood = church && church.built !== null ? church : null,
    mill = M.ownMill(st, v),
    grinds = mill && mill.built !== null ? mill : null,
    has = (fac) => {
      const G = giftOf(fac.kind);
      return { k: fac.kind, name: G.name, icon: G.icon, line: G.line, s: 'has', on: fac.tile, gives: [] };
    },
    inStone = (fac, walls) =>
      fac.walls === 'stone'
        ? null
        : {
            ...(CHURCHLY.includes(walls) ? trayChurchBy(walls, f, v, fac.tile) : trayGift(walls, f, fac.tile)),
            name: `${giftOf(fac.kind).name} in stone`,
          },
    parts = [];
  if (stood) {
    parts.push(inStone(stood, 'stonechurch'));
    if (
      stood.kind === 'church' &&
      !stood.enlarged &&
      stood.owner?.type === 'household' &&
      stood.owner.id === f.household
    )
      parts.push(trayGift('enlarge', f, stood.tile));
  }
  return {
    churches: W.CHURCHES.map((k) => ({
      ...(stood && stood.kind === k ? has(stood) : trayChurchBy(k, f, v, stood ? stood.tile : undefined)),
      size: { chapel: 'Chapel', 'church/small': 'Small', church: 'Big' }[k],
    })),
    small: [
      grinds
        ? { ...has(grinds), more: inStone(grinds, 'millwalls') || undefined }
        : trayGift(M.siteFor(st, v) === null ? 'windmill' : 'mill', f),
      trayGift('bridge', f),
    ],
    parts: parts.filter(Boolean),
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
