// @sys page/ui2tray: the build menu (Kim, 28 Dec 2026): a tray over the map with all that can be built, and the card of the one chosen
// ======== the build menu ========
// What a household's spare time and goods can become, in two parts that never mix (Kim, 28 Dec 2026): Expand, what goes on a hex already
// built on, and New site, what takes a hex of its own. The part is chosen by a wide button on the lower edge; its buildings lie in a low
// tray above it, side by side, the map in view over them: each its icon in a ring, its name and its days of work. One that stands is
// ticked, one being built has a dashed ring, and one that cannot be built yet is dimmed, with the icon of what it waits for. A tap opens
// its card, one for every building: what it takes and gives, who does it and where in the queue it goes, and Build. A building of New site
// needs its hex first: those that take it are marked on the map, and a tap on one says on the card what it would be like there.
// With nothing chosen, a tap on any hex narrows the tray to what can be built there, of both parts; the same hex, or a part, widens it.
// Page state only, never saved: ui.tray, ui.tpick, ui.site, ui.thex, ui.tinfo, ui.twho, with ui.bq and ui.bwho (page/ui2bmode) and ui.torpFor.
/**
 * A hex read as a site: whether the building can stand there or why not, and what it is like there as facts (page/ui2kit); `go`: the
 * card's button in place of Build.
 * @typedef {{ok: boolean, why?: string, facts: any[], go?: {label: string, icon: string, say: string}}} TraySite
 */
/**
 * A building of the tray: its key, name, icon and line of words; `s` how it stands (page/ui2build yardState), `why` it cannot be built
 * yet; its work (`needs`: hours, timber, stone, tiles), the hours `left` of one being built; what it gives, as facts; `kind` and `what`
 * for the plan's words (buildArgs), or `place`, what ui.place is while its hex is chosen, with `at`, the one hex it can stand on, where
 * there is but one, and `site`, a hex read for it; `begin`: how it is begun on a hex, where that is no task of the plan at the house;
 * `hire`: neighbours may be hired for it; `free`: begun as a project, by no hand named; `cut`: its timber is felled for it on the spot;
 * `more`: the walls of stone a standing building may have, as a building; `on`, the hex one that stands is on, where that is not the farm's.
 * @typedef {{k: string, name: string, icon: () => string, line: string, s: string, why?: string, needs?: any, left?: number,
 *   gives: any[], kind?: string, what?: string, place?: string, at?: number, site?: (i: number) => TraySite,
 *   begin?: (i: number) => any, hire?: boolean, free?: boolean, cut?: boolean, on?: number, more?: TrayItem}} TrayItem
 */
const TRAY_PARTS = [
  { k: 'expand', name: 'Expand', icon: () => actIcon('home') },
  { k: 'site', name: 'New site', icon: () => goodIcon('tile') },
];
// What the player reads first: what can be built, then what is under way, what cannot yet, and what stands
const TRAY_ORDER = ['can', 'build', 'plan', 'no', 'has'];
const SLOW_WEAR = {
  k: 'slow',
  icon: actIcon('roof'),
  n: 'Wears slower',
  cls: 'v0',
  why: 'The house wears slower, and needs less mending.',
};
// ---- what the tray holds ----
const trayGive = (g) => (g ? [{ k: 'gives', cls: 'v0', ...g }] : []);
/** A building of the farm's yard (page/ui2build yardEntries) as the tray's @returns {TrayItem} */
function trayYard(x) {
  const L = ladderOf(x.what),
    head = holdsRole('household'),
    s = yardState(x),
    life = x.what === 'roof' ? roofLeft(x.e, '') : null,
    slow = ['foundation', 'roof', 'walls'].includes(x.what);
  return {
    k: x.what,
    name: L.name,
    icon: L.icon,
    line: L.line,
    s: s === 'can' && !head ? 'no' : s,
    why: head ? x.e.why : 'only the head of the household has it built',
    needs: x.e.needs,
    left: x.e.building ? x.e.building.hoursLeft : 0,
    gives: [...trayGive(yardGives(x.what, x.e)), ...(slow ? [SLOW_WEAR] : []), ...(life ? [life] : [])],
    kind: x.kind,
    what: x.what,
    hire: x.kind !== 'stonewalls',
    more: x.built && x.walls && !x.walls.stone ? trayWalls(x) : undefined,
  };
}
// The walls of stone building x of the yard may have
const trayWalls = (x) => ({
  ...trayYard({ what: 'walls', e: x.walls, built: false, kind: 'stonewalls' }),
  name: `${ladderOf(x.what).name} in stone`,
  what: x.what,
});
// The house: what it can be next and its parts, with the house that stands; the yard: its outbuildings
function trayExpand(f) {
  const V = Sim.farmView(st, f.id, st.player.pawn),
    X = yardEntries(V).filter((x) => x.what !== 'hall' && x.kind),
    L = ladderOf(V.rung);
  return [
    {
      name: 'House',
      items: [
        ...X.filter((x) => x.part).map(trayYard),
        { k: V.rung, name: L.name, icon: L.icon, line: L.line, s: 'has', gives: trayGive(yardGives(V.rung)) },
      ],
    },
    { name: 'Yard', items: X.filter((x) => !x.part).map(trayYard) },
    { name: 'Workshops', items: trayShops(f) },
    { name: 'Village', items: trayVillage(f).stands },
  ];
}
// The household's own new sites: a farmstead (the first of a camp, else one more to grant or let: page/ui2torp) and the great house
function traySites(f) {
  const camp = campOf(f),
    items = [camp ? trayCamp() : trayTorp(), ...(camp ? [] : [trayHall(f)])];
  return [
    { name: 'Ours', items: items.filter(Boolean) },
    { name: 'Village', items: camp ? [] : trayVillage(f).sites },
  ];
}
/** @returns {TrayItem | null} */
function trayCamp() {
  const E = /** @type {any} */ (Sim.buildMenu(st, st.player.pawn).find((e) => e.what === 'farmstead')),
    B = BUILD_WHAT.farmstead;
  if (!E) return null;
  return {
    k: 'farmstead',
    name: B.name,
    icon: B.icon,
    line: B.line,
    s: E.ok ? 'can' : buildTasked() ? 'plan' : 'no',
    why: E.why,
    needs: { hours: Math.max(E.work || 0, E.hours || 0), timber: E.timber },
    gives: [],
    place: 'farmstead',
    site: campSite,
  };
}
/** @returns {TrayItem} */
function trayTorp() {
  const { hh } = playedHouse(),
    why = holdsRole('household')
      ? VB['sim/projectmenu'].heirWhy(st, hh, undefined)
      : 'only the head of the household has it built',
    at = ui.site >= 0 ? ui.site : playedHouse().f.house,
    { RUNGS } = VB['sim/ladder'];
  return {
    k: 'torp',
    name: 'Farmstead',
    icon: () => goodIcon('torp'),
    line: 'A cottage on land cleared for it: a farm of its own, for you to grant to a child or let to a couple.',
    s: why ? 'no' : 'can',
    why: why || '',
    needs: torpNeeds(at),
    gives: trayGive(yardGives('cottage')).map((g) => ({ ...g, why: `Room for ${RUNGS.cottage.gives.sleeps} people.` })),
    place: 'torp',
    site: torpSite,
    begin: torpBegin,
    free: true,
    cut: true,
  };
}
/** @returns {TrayItem} */
function trayHall(f) {
  const V = Sim.farmView(st, f.id, st.player.pawn),
    L = ladderOf('hall'),
    x = V.next.find((e) => e.what === 'hall'),
    b = V.building && V.building.what === 'hall' ? V.building : null,
    { needs, gives } = VB['sim/ladder'].RUNGS.hall,
    why = !holdsRole('household')
      ? 'only the head of the household has it built'
      : f.rung !== 'timber'
        ? 'it takes a farmhouse first'
        : courtNext()
          ? courtWhy()
          : (x && x.why) || 'one is under way';
  return {
    k: 'hall',
    name: L.name,
    icon: L.icon,
    line: L.line,
    s: V.rung === 'hall' ? 'has' : b ? 'build' : x && x.planned ? 'plan' : why ? 'no' : 'can',
    why,
    needs,
    left: b ? b.hoursLeft : 0,
    gives: [
      {
        k: 'room',
        icon: goodIcon('people'),
        n: String(gives.sleeps),
        cls: 'v0',
        why: `Room for ${gives.sleeps} people.`,
      },
      ...trayGive(yardGives('hall')),
    ],
    place: 'court',
    site: courtSite,
    begin: (i) => (courtSite(i).go ? courtAsk : courtBuild)(i),
    hire: true,
  };
}
// The village's own: what its head has done on its green, and the gifts a head of a household may give it (page/ui2work): `sites`, what
// takes a hex of its own, and `stands`, what goes on one built on
function trayVillage(f) {
  const v = f.village === undefined || f.village === null ? null : st.villages[f.village];
  if (!v) return { sites: [], stands: [] };
  const gifts = trayGifts(f, v);
  return {
    sites: [...(v.green ? [] : [trayGreen(v)]), ...gifts.sites],
    stands: [...(v.green ? [trayWell(v)] : []), ...gifts.stands],
  };
}
// A work of the village's own, ordered by its head: `order` puts it in hand; its people do it
function trayOrder(v, x) {
  const why = holdsRole('village') ? x.why : 'only the alderman of the village has it done',
    p = VB['sim/projects'].projectsOf(st, 'village', v.id).find((q) => q.what === x.project);
  return {
    gives: [],
    free: true,
    ...x,
    s: x.has ? 'has' : p ? 'build' : why ? 'no' : 'can',
    why: why || '',
    left: p ? projectLeft(p) : 0,
  };
}
// The hours left of project plan p, of its steps from the open one on
const projectLeft = (p) =>
  Math.max(0, p.steps.slice(p.open || 0).reduce((n, s) => n + (s.hours || 0), 0) - (p.steps[p.open || 0]?.done || 0));
/** @returns {TrayItem} */
function trayGreen(v) {
  const pawn = st.player.pawn,
    farms = v.farmsteads.filter((id) => st.farmsteads[id].household !== null).length;
  return trayOrder(v, {
    k: 'green',
    name: 'Village green',
    icon: () => actIcon('green'),
    line: 'Open ground in the middle of the village, where its people meet. Its well is dug there next.',
    project: 'green',
    why: farms < 2 ? 'a green is for a village of two farms or more' : null,
    needs: { hours: VB['sim/rules'].BUILD.greenHours },
    place: 'green',
    site: (i) =>
      Sim.greenWhy(st, pawn, i) === null
        ? { ok: true, facts: [] }
        : { ok: false, why: 'A green lies on open ground by the farms', facts: [] },
    begin: (i) => {
      const r = Sim.command(st, {
        actor: pawn,
        verb: 'layOut',
        target: v.id,
        args: { what: 'found', tile: i },
        source: 'player',
      });
      sayResult(r, 'The village green is laid out.');
      return r;
    },
  });
}
/** @returns {TrayItem} */
function trayWell(v) {
  const pawn = st.player.pawn,
    next = VB['sim/green'].wellProject(st, v),
    has = !next && v.well !== null;
  return trayOrder(v, {
    k: 'well',
    name: 'Village well',
    icon: () => actIcon('water'),
    line: 'A well on the green, for every farm of the village.',
    project: 'villagewell',
    has,
    on: v.center,
    why: next ? null : 'the ground of the green has no water to dig for',
    needs: next && {
      hours: next.steps.reduce((n, s) => n + s.hours, 0),
      stone: Math.ceil(next.steps.reduce((n, s) => n + (s.stone || 0), 0)),
    },
    cut: true, // its stone comes from every farm's heap
    begin: () => {
      const r = Sim.command(st, { actor: pawn, verb: 'digWell', target: v.id, args: {}, source: 'player' });
      sayResult(r, 'The village well is ordered.');
      return r;
    },
  });
}
// What can be built on hex i: on the farm's own hex its buildings; on another what goes on the building there, or the new sites it takes
function trayHere(f, i) {
  if (campOf(f)) return hereSites(f, i);
  const own = i === f.house || i === f.court;
  return [
    ...trayExpand(f).map((s) =>
      s.name === 'Village'
        ? { ...s, items: s.items.filter((x) => (x.at ?? x.on) === i) }
        : { ...s, items: own ? s.items : [] },
    ),
    ...(own ? [] : hereSites(f, i)),
  ];
}
function hereSites(f, i) {
  const built = VB['sim/facilityrecords'].at(st, i), // a building there: only itself, half built, is gone on with
    fits = (x) => x.s === 'can' && x.site && (!built || x.at === i) && x.site(i).ok;
  return traySites(f).map((s) => ({ ...s, items: s.items.filter(fits) }));
}
// The sections of the part shown, each with its buildings in reading order
function traySections() {
  const { f } = playedHouse(),
    S = ui.thex >= 0 ? trayHere(f, ui.thex) : ui.tray === 'site' ? traySites(f) : trayExpand(f),
    at = (x) => TRAY_ORDER.indexOf(x.s);
  return S.map((s) => ({ ...s, items: [...s.items].sort((a, b) => at(a) - at(b)) })).filter((s) => s.items.length);
}
// The building chosen, and what its card is about: itself, or, of one that stands, the walls of stone it may have
const trayNow = (S = traySections()) => S.flatMap((s) => s.items).find((x) => x.k === ui.tpick) || null;
const trayOf = (x) => (x && x.s === 'has' && x.more ? x.more : x);
const traySite = (x) => (ui.site < 0 || !x.site ? null : x.site(ui.site));
// ---- how it looks ----
function trayTile(x) {
  const on = ui.tpick === x.k,
    walls = x.s === 'has' && x.more && ['build', 'plan'].includes(x.more.s) ? x.more : x, // its stone walls under way
    s = walls.s,
    hours = s === 'build' ? walls.left : s === 'has' ? 0 : walls.needs && walls.needs.hours,
    mark = { has: actIcon('vok'), plan: actIcon('queue'), build: actIcon('build'), no: yardWhyIcon(x.why) }[s];
  return (
    `<button type="button" class="u2-ttile ${s}" data-hud="traypick" data-k="${esc(x.k)}" aria-pressed="${on}" ` +
    `aria-label="${esc(`${x.name}: ${YARD_SAY[s].toLowerCase()}`)}"><span class="u2-tring">${x.icon()}` +
    `${mark ? `<s>${mark}</s>` : ''}</span><b>${esc(x.name)}</b>` +
    `<em>${hours ? `${actIcon('clock')}${fmtWork(hours, 'short')}` : ''}</em></button>`
  );
}
// What it takes, each good with what the household has of it
function trayTakes(x) {
  const { hh } = playedHouse(),
    held = { t: 'timber', s: 'stone', r: 'rooftile' },
    loads = (x.needs && x.needs.loads) || {}, // a workshop's, each with what of it is free for one
    chips = Object.keys(loads).map((good) => ({
      k: good,
      icon: goodIcon(good),
      n: String(loads[good].need),
      why: `${plural(loads[good].need, 'load')} of ${sellName(good).toLowerCase()}.`,
    }));
  return [...chips, ...buildNeedFacts({ ...x.needs, hours: 0 }, '')].map((c) => {
    if (x.cut) return c;
    const have = Math.floor(loads[c.k] ? loads[c.k].have : VB['sim/stores'].heldOf(hh, held[c.k])),
      need = +c.n;
    return {
      ...c,
      n: `${Math.min(have, need)}/${need}`,
      cls: have >= need ? 'v0' : 'v1',
      why: `${c.why} You have ${have}.`,
    };
  });
}
// Who does it, and where in the queue it goes: both as they are most often wanted, each changed by a tap
function trayWho(x) {
  const who = bWho(),
    front = ui.bq === 'front',
    { hh } = playedHouse(),
    names = who.map((m) => st.pawns[m].given).join(', ');
  return (
    `<button type="button" class="u2-twho" data-hud="traywho" aria-expanded="${ui.twho}" aria-label="${esc(`Done by: ${names}`)}">` +
    who
      .slice(0, 3)
      .map((m) => faceImg(m, 'face') || actIcon('me'))
      .join('') +
    `${who.length > 3 ? `<small>+${who.length - 3}</small>` : ''}</button>` +
    `<button type="button" class="u2-tq" data-hud="trayqueue" aria-label="${front ? 'First in the queue' : 'Last in the queue'}">` +
    `${actIcon(front ? 'qfront' : 'qback')}${front ? 'First' : 'Last'}</button>` +
    (x.hire
      ? `<button type="button" class="u2-tq" data-hud="hirehands" data-on="${hh.hiring ? '' : '1'}" aria-pressed="${!!hh.hiring}" ` +
        `aria-label="Hire hands each morning">${goodIcon('people')}Hire</button>`
      : '')
  );
}
function trayWhoList() {
  const who = bWho();
  return (
    '<div class="u2-abody u2-bwho" role="group" aria-label="Done by"><ul>' +
    bPawns()
      .map((p) => {
        const P = st.pawns[p.id],
          on = who.includes(p.id);
        return (
          `<li><button type="button" data-hud="traydoer" data-pawn="${p.id}" role="checkbox" aria-checked="${on}"${p.ok ? '' : ' disabled'}>` +
          `<i class="u2-check">${on ? actIcon('vok') : ''}</i><b>${esc(P.given)}</b><small>${P.age}</small></button></li>`
        );
      })
      .join('') +
    '</ul></div>'
  );
}
// The card's button: Build, or in its place what is missing
function trayGo(x, site) {
  const off = (say) => `<button type="button" class="u2-tgo" disabled>${say}</button>`;
  if (x.s === 'no') return off('Not yet');
  if (x.place && !site)
    return off(ui.placeNone ? 'No place in view' : x.place === 'torp' ? 'Tap an outlined hex' : 'Tap a gold hex');
  if (site && !site.ok) return off('Not here');
  const go = (site && site.go) || { label: 'Build', icon: actIcon('plus'), say: `Build: ${x.name}` };
  return `<button type="button" class="u2-tgo" data-hud="traybuild" aria-label="${esc(go.say)}">${go.icon}${esc(go.label)}</button>`;
}
const traySay = (icon, text, cls = '') => `<p class="u2-tsay ${cls}">${icon}<span>${esc(text)}</span></p>`;
function trayCard(item) {
  const { hh } = playedHouse();
  const x = trayOf(item),
    site = x.s === 'can' ? traySite(x) : null,
    takes = x.s === 'can' || x.s === 'no' ? trayTakes(x) : [],
    facts = [
      { k: 'line', chip: false, icon: x.icon(), why: x.line },
      ...takes,
      ...x.gives,
      ...(site ? site.facts : []),
      ...(x.hire && x.s !== 'has' && holdsRole('household') ? hireFact(x, '').map((c) => ({ ...c, chip: false })) : []),
    ],
    hours = x.s === 'build' ? x.left : x.s === 'has' ? 0 : x.needs && x.needs.hours,
    state = { plan: ['queue', 'In the plan'], build: ['build', 'Being built'], has: ['vok', 'It stands'] }[x.s],
    foot = x.s === 'can' || x.s === 'no',
    // a workshop that lacks something may be made the goal (page/ui2goal): its flag beside Not yet, and the way to it once it is
    aim = x.s === 'no' && WORKSHOPS[x.k] && holdsRole('household');
  return (
    `<div class="u2-tcard" role="group" aria-label="${esc(x.name)}"><header>${x.icon()}<b>${esc(x.name)}</b>${factI('tinfo')}` +
    `${hours ? `<span>${actIcon('clock')}${fmtWork(hours, 'short')}${x.s === 'build' ? ' left' : ''}</span>` : ''}</header>` +
    `<div class="u2-facts">${factChips(takes, 'tinfo')}` +
    `${takes.length && x.gives.length ? `<i class="u2-tarrow">${actIcon('next')}</i>` : ''}${factChips(x.gives, 'tinfo')}</div>` +
    (site && site.facts.length ? `<div class="u2-facts u2-tsite">${factChips(site.facts, 'tinfo')}</div>` : '') +
    factWords(facts, 'tinfo') +
    (x.s === 'no' ? traySay(yardWhyIcon(x.why), `${cap(plainWords(x.why))}.`, 'bad') : '') +
    (aim && Sim.goalOf(st, hh) === x.k ? goalWay(hh, x.k) : '') +
    (site && !site.ok ? traySay(actIcon('no'), `${cap(site.why)}.`, 'bad') : '') +
    (state ? traySay(actIcon(state[0]), state[1]) : '') +
    (ui.msg && ui.msg.bad ? traySay(actIcon('no'), ui.msg.text, 'bad') : '') +
    (x.place === 'torp' && x.s === 'can' ? torpForRow() : '') +
    (foot
      ? `<footer>${aim ? goalFlag(hh, x.k) : x.free || x.s === 'no' ? '' : trayWho(x)}${trayGo(x, site)}</footer>`
      : '') +
    `${ui.twho && foot ? trayWhoList() : ''}<i class="u2-tpoint"></i></div>`
  );
}
// Each frame in play (renderHud): the tray and its card while the build mode is on
function renderTray() {
  const on = u2ModeNow() === 'build';
  u2.tray.hidden = u2.msets.hidden = !on;
  if (!on || !needsRead('tray')) return;
  const S = traySections(),
    x = trayNow(S);
  patchHTML(
    u2.msets,
    TRAY_PARTS.map(
      (p) =>
        `<button type="button" class="u2-tpart" data-hud="traypart" data-k="${p.k}" aria-pressed="${ui.thex < 0 && p.k === ui.tray}">` +
        `${p.icon()}<span>${p.name}</span></button>`,
    ).join(''),
  );
  patchHTML(
    u2.tray,
    `<div class="u2-tcardbox">${x ? trayCard(x) : ''}</div><div class="u2-tray"><div class="u2-tsecs">` +
      (S.length ? '' : traySay(actIcon('no'), 'Nothing can be built on this hex.')) +
      S.map((s) => `<section><h6>${s.name}</h6><div>${s.items.map(trayTile).join('')}</div></section>`).join('') +
      '</div></div>',
  );
  trayPoint();
}
// The card's point stands over the tile it is of, wherever the tray is drawn to
function trayPoint() {
  const card = u2.tray.querySelector('.u2-tcard'),
    tile = u2.tray.querySelector('.u2-ttile[aria-pressed="true"]');
  if (!card || !tile) return;
  const c = card.getBoundingClientRect(),
    t = tile.getBoundingClientRect(),
    x = Math.max(18, Math.min(c.width - 18, t.left + t.width / 2 - c.left));
  card.querySelector('.u2-tpoint').style.left = `${x}px`;
}
u2.tray.addEventListener('scroll', trayPoint, true);
// ---- what a tap does ----
// Building k chosen, or let go (null, or the one chosen): its hexes are marked, for a farmstead on the House sites overlay
function trayPick(k) {
  const was = ui.place;
  ui.tpick = k === ui.tpick ? null : k;
  ui.site = -1;
  ui.torpFor = null;
  ui.tinfo = null;
  ui.twho = false;
  const x = trayNow();
  buildPick(x && x.s === 'can' && x.place ? x.place : null);
  const o = trayOf(x);
  if (o && o.s === 'can' && o.at !== undefined)
    [ui.place, ui.site] = [o.place, o.at]; // its hex is known: nothing to choose
  else if (ui.place && ui.thex >= 0) ui.site = ui.thex; // tapped before it
  if (was !== ui.place && (was === 'torp' || ui.place === 'torp')) torpLens(ui.place === 'torp');
  redraw('marks', 'tray', 'placing');
}
// A tap on the map while a card is open: the hex for what is placed, or the card shut
function trayTap(i) {
  if (!ui.place) trayPick(null);
  else {
    if (ui.thex >= 0) [ui.thex, ui.tray] = [-1, trayNow()?.at === undefined ? 'site' : 'expand']; // another hex: the whole part again
    ui.site = i === ui.site || i < 0 ? -1 : i;
    ui.msg = ui.tinfo = null;
    redraw('tray');
  }
  return true;
}
// Hex i tapped with nothing chosen: the tray shows what can be built there; the same hex again, or none, shows the part again
function trayHex(i) {
  ui.thex = i === ui.thex || i < 0 ? -1 : i;
  ui.msg = null;
  redraw('tray', 'placing');
  return true;
}
function trayBuild() {
  const { f } = playedHouse(),
    x = trayOf(trayNow()),
    tile = ui.site;
  if (!x) return;
  const plan = (args) => {
    const r = Sim.plan(st, st.player.pawn, 'add', { ...args, ...bAt() });
    sayResult(r, `Added to the plan: ${x.name.toLowerCase()}.`);
    return r;
  };
  const r = x.begin
    ? x.begin(tile)
    : plan(
        x.kind === 'gift'
          ? { [VB['sim/publicwork'].NAME]: tile, what: x.what }
          : x.place
            ? { [x.place]: tile }
            : buildArgs(x.kind, x.what, f.house),
      );
  if (r !== true) return;
  trayPick(null);
  ui.thex = -1;
  if (x.place === 'torp') ui.at = tile; // its own panel now: the land is being cleared
}
Object.assign(UI_CLICKS, {
  traypart: (d) => {
    if (ui.tpick) trayPick(null);
    ui.thex = -1;
    ui.tray = d.k;
    redraw('placing');
  },
  traypick: (d) => trayPick(d.k),
  traywho: () => (ui.twho = !ui.twho),
  traydoer: (d) => {
    const id = +d.pawn,
      who = bWho();
    ui.bwho = who.includes(id) ? who.filter((m) => m !== id) : [...who, id];
  },
  trayqueue: () => (ui.bq = ui.bq === 'front' ? 'back' : 'front'),
  traybuild: () => trayBuild(),
});
