// @sys page/ui2anchor: info panels anchored in the world (a prototype; Kim, 29 Nov 2026), unfolded from the stores, the farmstead or a green
// ======== panels anchored in the world ========
// The first step towards panels that live on the map rather than in sheets (Kim, 29 Nov: sheets are not the main way to convey info).
// hud.panel = {kind: 'stores' | 'farm' | 'green', tile, over (the id of the mark it unfolds from, or null: from the hex itself), id
// (the village's, for a green)}, or null. Page state only, never saved. Its contents are icons with a number; each chip's words are a
// tap on it away (slot hud.ainfo, page/ui2land factChips). page/ui2 u2Place puts it above its anchor, unclamped: it moves with the map
// and leaves the screen with its anchor.
// What a tap on the map opens here, or null: the stores' gauges (a mark), the farmstead's hex, a village green's hex.
function anchorTarget(pin, i, f) {
  if (pin && pin.mark === 'house') return { kind: 'stores', tile: f.house, over: 'house', down: true }; // under the gauges, off the farmstead (Kim, 29 Nov)
  if (pin) return null; // another mark: its tile's callout, as before
  if (i === f.house) return { kind: 'farm', tile: i, over: null };
  const v = st.villages.find((x) => x.green && x.center === i);
  return v ? { kind: 'green', tile: i, over: null, id: v.id } : null;
}
// A tap on the map, before the callout's (page/ui2land hudTap): true when it was the panels' (one opened, switched or shut).
function anchorTap(pin, i, f) {
  const t = anchorTarget(pin, i, f),
    cur = hud.panel;
  if (!t && !cur) return false;
  hud.panel = !t || (cur && cur.kind === t.kind && cur.tile === t.tile) ? null : t; // the same again, or elsewhere: shut
  hud.ainfo = null;
  hud.at = -1; // one thing open on the map at a time
  hud.band = null;
  hud.tapAt = performance.now();
  hud.markKey = '';
  return true;
}
// The panel as a mark for u2Marks (page/ui2land hudMarks), or null.
// ---- the one frame of a panel (an anchored one, a tile's, the portrait's) ----
/**
 * A panel's inside: its header (the title, and `aside` beside it), and its chips with the words a tapped chip unfolds, by its origin
 * (Kim, 29 Nov: chips at the bottom): a panel above its anchor grows upward, so its `body`, the words and a refusal (`msg`) go above the
 * chips and the chip stays under the finger; one below it (`down`) keeps the chips at the top. `words` replaces the chips' words (a
 * list a chip opens). The panel closes by a tap on what it unfolded from: no close button.
 * @param {{title: string, aside?: string, body?: string, facts?: object[], slot?: string, words?: string, msg?: string,
 *   down?: boolean}} P
 * @returns {string} HTML
 */
function panelInner({ title, aside = '', body = '', facts = [], slot = 'cinfo', words, msg = '', down = false }) {
  const chips = facts.some((x) => x.chip !== false) ? `<div class="u2-facts">${factChips(facts, slot)}</div>` : '',
    said = words === undefined ? factWords(facts, slot) : words;
  return (
    `<header><h2>${esc(title)}</h2>${aside}</header>` + (down ? chips + said + body + msg : body + said + msg + chips)
  );
}
// The same inside in its frame (`cls`: the frame's own classes beside u2-abody).
const panelHTML = (P, cls = '') =>
  `<div class="u2-abody${P.down ? ' down' : ''}${cls ? ` ${cls}` : ''}">${panelInner(P)}</div>`;
/**
 * A reckoning, a panel of its own unfolded down from the number it explains: lines of an icon, a label and a value, the sum lines
 * marked by their class ('sum', 'sum short').
 * @param {[string, string, string, string?][]} lines [icon, label, value, class]
 * @returns {string} HTML
 */
const reckonHTML = (lines) =>
  '<div class="u2-abody down u2-arecp"><div class="u2-arecs">' +
  lines
    .map(([icon, label, v, cls = '']) => `<div class="${cls}"><span>${icon}${label}</span><b>${v}</b></div>`)
    .join('') +
  '</div></div>';
function anchorMark(hh, f) {
  const P = hud.panel;
  if (!P) return null;
  const body =
    P.kind === 'stores' ? anchorStores(hh) : P.kind === 'farm' ? anchorFarm(hh, f) : anchorGreen(st.villages[P.id]);
  if (!body) {
    hud.panel = null;
    return null;
  }
  const listed = (body.facts || []).find((x) => x.list && x.k === hud.ainfo); // a chip whose tap opens a list, not a sentence
  const html = body.html
    ? panelHTML({ title: body.title, body: body.html, down: P.down, words: '' })
    : panelHTML({
        title: body.title,
        facts: body.facts || [],
        slot: 'ainfo',
        words: listed ? listed.list : undefined,
        down: P.down,
      });
  return {
    id: `panel-${P.kind}-${P.tile}`,
    tile: P.tile,
    cls: `u2-anch ${P.kind}${P.down ? ' down' : ''}`,
    anchor: { over: P.over, down: !!P.down },
    html,
  };
}
// The household's stores, one table for every view of them (the stores panel, the house's words): the good's key in Sim.supplyOutlook,
// its icon, its name, its unit's icon (Kim, 29 Nov: units as small icons) and the unit's name for the screen reader and the words.
const STORE_GOODS = [
  { k: 'food', icon: 'grain', name: 'Food', unitIcon: () => goodIcon('meals'), unit: 'rations' },
  { k: 'fuel', icon: 'wood', name: 'Firewood', unitIcon: () => goodIcon('wood'), unit: 'measures' }, // a load home is Sim.ECON.woodPerTrip
  { k: 'hay', icon: 'hay', name: 'Hay', unitIcon: () => goodIcon('cart'), unit: 'loads' },
];
// The year's four seasons as one icon: a wheel in quarters, the unit a store's chip counts in.
const SEASONS_ICON =
  '<svg class="u2-seasons" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">' +
  '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17M3.5 12h17"/><path d="M12 3.5A8.5 8.5 0 0 1 20.5 12H12z" fill="currentColor" stroke="none"/></svg>';
// The stores as a thin list (Kim, 29 Nov): a row a good, its icon, its name, how much is held (the unit an icon), and a chip of the seasons
// the store alone lasts from today, spoilage taken off (the head's reckoning, Sim.supplyOutlook: `own`, in seasons from the start of
// this one, at most a year): green when it lasts a year on the store alone, gold when the store and the plan's intakes do (`with`), else
// red. A tap on the chip unfolds the reckoning from it.
function anchorStores(hh) {
  const O = Sim.supplyOutlook(st, hh.id);
  if (!O) return null;
  const gone = anchorGone(O); // the share of this season already past
  let rows = '';
  for (const { k: key, icon, name, unitIcon, unit } of STORE_GOODS) {
    const s = O[key];
    if (!s || s.state === 'none') continue;
    // hay's reading is its stall's season and the share of the stall's need met (sim/outlook), read here as seasons like the rest
    const own = s.own,
      plan = s.with,
      ahead = anchorAhead(O, s), // seasons from today
      aheadPlan = plan >= 4 ? 4 : Math.max(0, plan - gone),
      tone = anchorTone(s),
      words =
        own >= 4
          ? 'Lasts a year or more on the store alone'
          : `Lasts ${anchorSeasons(ahead)} ${ahead === 1 ? 'season' : 'seasons'} on the store alone` +
            (plan >= 4 ? '; a year or more with the plan' : `; ${anchorSeasons(aheadPlan)} with the plan`),
      open = hud.ainfo === key;
    rows +=
      `<li><span class="u2-aico">${goodIcon(icon)}</span><span>${name}</span>` +
      anchorAmount(hh, s, O, key, unit, unitIcon) +
      `<span class="u2-adaywrap"><button type="button" class="u2-aday ${tone}" data-hud="pinfo" data-slot="ainfo" data-k="${key}" ` +
      `aria-pressed="${open}" aria-label="${esc(words)}" title="${esc(words)}"><b>${anchorSeasons(ahead)}</b>${SEASONS_ICON}</button>` +
      // the reckoning a panel of its own, unfolded from the seasons (Kim, 29 Nov: explicitly another unfolding panel)
      (open ? anchorReckoning(s, O, unitIcon, ahead, aheadPlan) : '') +
      '</span></li>';
  }
  return { title: 'Stores', html: `<ul class="u2-alist u2-astore">${rows}</ul>` };
}
// A good's amount a button (Kim, 30 Nov): a tap unfolds what it is now and what it is to become. Now: what is in store, food kind by kind
// as the outlook counts it (sim/outlook food: the grain above the seed, flour, meals, sheaves, the larder; the rest of its count fresh
// food in the pot). To come: what the tasks of the plan bring in, season by season, then what is not counted for want of a task of the
// plan (parts.left, VB-1661: a household planning by hand), dashed, not in the sum.
const FOOD_LARDER = [
  ['salt meat', 'Salt meat', 'meat'],
  ['smoked meat', 'Smoked meat', 'meat'],
  ['meat', 'Fresh meat', 'meat'],
  ['butter', 'Butter', 'butter'],
  ['milk', 'Milk', 'milk'],
  ['dried fish', 'Dried fish', 'fish'],
];
const STORE_LEFT = {
  harvest: ['field', 'On the field'],
  mown: ['hay', 'Lying mown'],
  meadow: ['meadow', 'Not mown'],
  timber: ['timber', 'Timber at home'],
  fell: ['tree', 'To fell'],
  cutting: ['wood', 'The year ahead'], // the firewood of the year ahead, felled and cut by no task of the plan
};
function foodKinds(hh, store) {
  const rows = [
    ['grain', 'Grain', Math.max(0, Sim.grainOf(hh) - Sim.seedReserve(st, hh))],
    ['flour', 'Flour', hh.flour],
    ['meals', 'Meals', hh.meals],
    ['sheaves', 'Sheaves', (hh.unthreshed || []).reduce((t, x) => t + (+x || 0), 0)],
    ...FOOD_LARDER.map(([kind, label, icon]) => [icon, label, Sim.larderOf(hh, kind)]),
  ].filter((r) => Math.round(r[2] || 0) >= 1);
  const fresh = store - rows.reduce((t, r) => t + (r[2] || 0), 0);
  if (Math.round(fresh) >= 1) rows.push(['meals', 'Fresh food', fresh]);
  return rows;
}
function anchorAmount(hh, s, O, key, unit, unitIcon) {
  const P = s.parts,
    n = Math.round(P.store),
    k = `${key}-amount`,
    open = hud.ainfo === k,
    btn =
      `<button type="button" class="u2-anum u2-aname" data-hud="pinfo" data-slot="ainfo" data-k="${k}" aria-pressed="${open}" ` +
      `title="${n} ${unit}" aria-label="${n} ${unit}: now and to come">${n}<i class="u2-unit">${unitIcon()}</i></button>`;
  if (!open) return `<span class="u2-adaywrap">${btn}</span>`;
  const u = `<i class="u2-unit">${unitIcon()}</i>`,
    r = (x) => Math.round(x || 0),
    sea = (q) => (O.season + q) % 4,
    now = key === 'food' ? foodKinds(hh, P.store) : [],
    plan = (P.intakes || []).filter((x) => x.n > 0),
    planned = plan.reduce((t, x) => t + x.n, 0),
    left = (P.left || []).map((x) => {
      const [icon, label] = STORE_LEFT[x.what] || ['plan', 'Not counted'],
        wood = x.what === 'timber' || x.what === 'fell';
      return [
        goodIcon(icon),
        x.crop ? cap(x.crop) : label,
        `(${r(x.n)}${wood ? `<i class="u2-unit">${goodIcon('timber')}</i>` : u})`,
        'left',
      ];
    });
  const lines = [
    [actIcon('sack'), '<b>Now</b>', '', 'head'],
    ...(now.length > 1
      ? now.map(([icon, label, x]) => [goodIcon(icon), label, `${r(x)}${u}`])
      : [[actIcon('sack'), 'In store', `${n}${u}`]]),
    ...(now.length > 1 ? [['<i class="u2-sigma">Σ</i>', '', `${n}${u}`, 'sum']] : []),
  ];
  if (plan.length || left.length) {
    lines.push([goodIcon('plan'), '<b>To come</b>', '', 'head']);
    for (const x of plan)
      lines.push([
        `${goodIcon('plan')}${seasonIcon(sea(x.season))}`,
        Sim.SEASONS[sea(x.season)],
        `+${r(x.n)}${u}`,
        'plan',
      ]);
    if (plan.length) lines.push(['<i class="u2-sigma">Σ</i>', '', `${r(P.store + planned)}${u}`, 'sum']);
    lines.push(...left);
  }
  return `<span class="u2-adaywrap">${btn}${reckonHTML(lines)}</span>`;
}
// The reckoning, unfolded from the chip (a panel of its own, its ^ at the chip): what is held, the need season by season, what spoils,
// what the plan brings in, and the seasons it comes to, alone and with the plan.
function anchorReckoning(s, O, unitIcon, ahead, aheadPlan) {
  const P = s.parts,
    u = `<i class="u2-unit">${unitIcon()}</i>`,
    sea = (k) => (O.season + k) % 4,
    need = P.need
      .map((x, k) => [seasonIcon(sea(k)), Sim.SEASONS[sea(k)], `−${Math.round(x)}${u}`])
      .filter((_, k) => P.need[k] > 0),
    plan = (P.intakes || [])
      .filter((x) => x.n > 0)
      .map((x) => [
        `${goodIcon('plan')}${seasonIcon(sea(x.season))}`,
        Sim.SEASONS[sea(x.season)],
        `+${Math.round(x.n)}${u}`,
        'plan',
      ]);
  // the sums (Kim, 29 Nov: a Σ, and what is left in store): the store less the need and what spoils, then with the plan's intakes
  const sum = Math.round(P.store - P.need.reduce((t, x) => t + x, 0) - (P.spoilt || 0)),
    sumPlan = sum + Math.round((P.intakes || []).reduce((t, x) => t + x.n, 0)),
    net = (n) => `${n < 0 ? '−' : ''}${Math.abs(n)}${u}`,
    sigma = (n) => ['<i class="u2-sigma">Σ</i>', '', net(n), n < 0 ? 'sum short' : 'sum'];
  return reckonHTML([
    [actIcon('sack'), 'In store', `${Math.round(P.store)}${u}`],
    ...need,
    ...(P.spoilt > 0 ? [[actIcon('minus'), 'Spoils', `−${Math.round(P.spoilt)}${u}`]] : []),
    sigma(sum),
    ...plan,
    ...(plan.length ? [sigma(sumPlan)] : []),
  ]);
}
function anchorFarm(hh, f) {
  const alive = hh.members.map((id) => st.pawns[id]).filter((p) => p && p.died === null),
    meadows = (f.meadows || []).length,
    camp = hudCamp(f),
    FV = camp ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null),
    rung = camp ? (camp === 'camp' ? 'A camp' : 'Staked') : FV ? ladderOf(FV.rung).name : '';
  const facts = [
    // the household's people as one chip, its icon only; a tap lists them with their opinion of the settler (Kim, 29 Nov)
    { k: 'people', icon: goodIcon('people'), n: '', label: 'The household', list: anchorPeople(alive) },
    rung
      ? {
          k: 'house',
          icon: actIcon(camp ? 'shelter' : 'home'),
          n: '',
          label: rung,
          why: `The farmstead: ${rung.toLowerCase()}.`,
        }
      : null,
    {
      k: 'fields',
      icon: goodIcon('field'),
      n: String(f.fields.length),
      label: plural(f.fields.length, 'field'),
      why: `${plural(f.fields.length, 'field')} of the farm.`,
    },
    {
      k: 'meadows',
      icon: goodIcon('meadow'),
      n: String(meadows),
      label: plural(meadows, 'meadow'),
      why: `${meadows} hay ${meadows === 1 ? 'meadow' : 'meadows'} of the farm.`,
    },
  ].filter(Boolean);
  return { title: f.name, facts };
}
// A thin list of people (Kim, 29 Nov): each one's portrait, name, age, bond to the settler played (its icon and word) and opinion of it,
// -100 to +100, coloured by it (o-2 to o2); the settler itself marked as you.
function anchorPeople(list) {
  const me = played();
  return `<ul class="u2-alist u2-apeople">${list
    .map((p) => {
      const url = faceOf(p.id),
        face = url ? `<img class="u2-aface" src="${url}" alt="">` : '<span class="u2-aface"></span>',
        age = `<span class="u2-anum">${Math.floor(p.age)}</span>`;
      if (p.id === me)
        return (
          `<li data-hud="faceof" data-pawn="${p.id}">${face}<span>${esc(p.given)}</span>${age}` +
          `<span class="u2-abond"></span><b class="you">${actIcon('me')}</b></li>`
        );
      const o = me >= 0 ? Math.round(100 * Sim.opinionOf(st, p.id, me)) : 0,
        band = o >= 50 ? 2 : o >= 15 ? 1 : o > -15 ? 0 : o > -50 ? -1 : -2,
        k = me >= 0 ? Sim.bond(st, me, p.id) : null,
        word = k ? Sim.bondWord(st, me, p.id) : '';
      return (
        `<li data-hud="faceof" data-pawn="${p.id}">${face}<span>${esc(p.given)}</span>${age}` +
        `<span class="u2-abond" title="${esc(word || '')}">${k ? `${bondIcon(k)}<small>${esc(word)}</small>` : ''}</span>` +
        `<b class="o${band}" title="${esc(`Opinion of you: ${o > 0 ? '+' : ''}${o}`)}">${o > 0 ? '+' : ''}${o}</b></li>`
      );
    })
    .join('')}</ul>`;
}
function anchorGreen(v) {
  if (!v) return null;
  let farms = 0,
    people = 0;
  for (const fid of v.farmsteads) {
    const fs = st.farmsteads[fid],
      h = fs && fs.household !== null && fs.household !== undefined ? st.households[fs.household] : null;
    if (!h || h.dissolved) continue;
    farms++;
    people += h.members.filter((id) => st.pawns[id] && st.pawns[id].died === null).length;
  }
  const facts = [
    {
      k: 'farms',
      icon: actIcon('home'),
      n: String(farms),
      label: plural(farms, 'farm'),
      why: `${plural(farms, 'farm')} lived in.`,
    },
    {
      k: 'people',
      icon: goodIcon('people'),
      n: String(people),
      label: `${people} people`,
      why: `${plural(people, 'person lives', 'people live')} in ${v.name}.`,
    },
    Number.isInteger(v.well) && v.well >= 0
      ? { k: 'well', icon: actIcon('water'), n: '', label: 'A well', why: 'The green has its well.' }
      : null,
  ].filter(Boolean);
  return { title: v.name, facts };
}
// ======== the portrait under the calendar (Kim, 29 Nov) ========
// A pawn moves, so its panel cannot stand on it: the portrait sits fixed under the calendar button, the played pawn's by default, and
// its panel unfolds under it. A tap on a person's row in a list (anchorPeople) makes the portrait theirs; folded, it is the played
// pawn's again. hud.face: the pawn shown (null: the played one); hud.finfo: the chip whose words are open.
const FACE_VERDICT = (v, good, risk) => (v >= good ? 'v0' : v >= risk ? 'v1' : 'v2');
function faceFacts(id) {
  const p = st.pawns[id],
    a = st.agents[id],
    doing = Sim.describe(st, id),
    why = Sim.reasonLine(st, id),
    kind = a && a.job ? a.job.kind : a && a.mind && a.mind[0] ? a.mind[0].kind : null,
    M = Sim.moodOf(st, id),
    facts = [
      {
        k: 'doing',
        icon: kind ? actIcon(KIND_ICON[kind] || 'hoe') : actIcon(a && a.path ? 'walk' : 'idle'),
        n: '',
        label: doing,
        why: `${doing}.${why ? ` ${why}` : ''}`,
      },
      {
        k: 'health',
        icon: goodIcon('health'),
        n: String(Math.round(p.health)),
        cls: FACE_VERDICT(p.health, 70, 40),
        label: `Health ${Math.round(p.health)}`,
        why: `Health ${Math.round(p.health)} of 100.`,
      },
    ];
  if (M)
    facts.push({
      k: 'mood',
      icon: goodIcon('mood'),
      n: String(Math.round(M.mood)),
      cls: FACE_VERDICT(M.mood, 40, 20),
      label: `Mood ${Math.round(M.mood)}: ${Sim.moodWord(M.mood)}`,
      why:
        `Mood ${Math.round(M.mood)} of 100: ${Sim.moodWord(M.mood)}.` +
        M.mods.map((x) => ` ${x.label}: ${x.value > 0 ? '+' : '−'}${Math.abs(x.value)}.`).join(''),
    });
  if (id === played()) {
    const S = Sim.sleepOf(st);
    if (S && S.owed >= 1)
      facts.push({
        k: 'sleep',
        icon: actIcon('clock'),
        n: String(Math.round(S.owed)),
        cls: 'v1',
        label: 'Sleep owed',
        why: `Owes ${plural(Math.round(S.owed), 'hour')} of sleep.`,
      });
    for (const [icon, words] of hudAils())
      facts.push({ k: `ail-${icon}`, icon: goodIcon(icon), n: '', cls: 'v2', label: words, why: words });
  }
  return facts;
}
function faceRender(me) {
  let id = hud.face === null || hud.face === undefined ? me : hud.face;
  if (!st.pawns[id] || st.pawns[id].died !== null) {
    hud.face = null; // a pawn gone: back to the played one
    id = me;
  }
  const p = st.pawns[id],
    url = faceOf(id),
    bkey = `${id}|${url ? 1 : 0}`;
  if (u2.face.dataset.key !== bkey) {
    u2.face.dataset.key = bkey;
    u2.face.innerHTML = url ? `<img class="u2-faceimg" src="${url}" alt="">` : actIcon('me');
    u2.face.setAttribute('aria-label', `${p.given}: what they are doing and how they are`);
    u2.face.classList.toggle('other', id !== me);
  }
  if (u2.facep.hidden) return;
  const facts = faceFacts(id),
    key = `${id}|${Math.floor(st.t)}|${hud.finfo}|${followPlayed}|${facts.map((f) => `${f.k}${f.n}${f.cls || ''}`).join(',')}`;
  if (u2.facep.dataset.key === key) return;
  u2.facep.dataset.key = key;
  u2.facep.innerHTML = panelInner({
    title: Sim.fullName(p),
    aside: `<span class="u2-anum">${Math.floor(p.age)}</span>`,
    facts,
    slot: 'finfo',
    down: true,
    // the camera keeps the played pawn in view (Kim, 30 Nov: Follow on the pawn's panel)
    body:
      id === me
        ? `<div class="u2-row2"><button type="button" class="u2-chip" data-hud="follow" aria-pressed="${followPlayed}">` +
          `${actIcon('target')} Follow</button></div>`
        : '',
  });
}
