// @sys page/ui2tray: the build menu (Kim, 28 Dec 2026): a tray over the map with all that can be built, and the card of the one chosen
// ======== the build menu ========
// What a household's spare time and goods can become, in three parts (Kim, 28 Dec 2026): Main building, what a hex is for, chosen with the
// size it starts with or is built up to (a farmstead, a church) or without one (a green); Small buildings, a mill and a bridge, on hexes
// of their own; and Outbuildings, all that goes on a hex already built on. The part is chosen by a button on the lower edge, an icon each,
// and named in the tray; the button of the part shown folds the menu (Kim, 30 Dec 2026). The part's
// buildings lie in a low tray above it, side by side, the map in view over them: each its icon in a ring, its name and its days of work.
// One that stands is ticked, one being built has a dashed ring, and one that cannot be built yet is dimmed, with the icon of what it waits
// for. A tap opens its card, one for every building: its sizes where it has them, what it takes and gives, who does it and where in the
// queue it goes, and Build. One that needs a hex has those that take it marked on the map, shaded by how well they suit it (page/ui2suit),
// and beside them the hex of the one that stands and can be built up; a tap on one says on the card what it would be like there.
// With nothing chosen, a tap on any hex narrows the tray to what can be built there, of every part; the same hex, or a part, widens it.
// Page state only, never saved: ui.tray, ui.tpick, ui.site, ui.thex, ui.tinfo, ui.twho, with ui.bq and ui.bwho (page/ui2bmode) and ui.torpFor.
// ui.tby, who builds a church, is page/ui2work's.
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
 *   begin?: (i: number) => any, hire?: boolean, free?: boolean, cut?: boolean, on?: number, more?: TrayItem, size?: string,
 *   stands?: boolean, up?: number, sizes?: TrayItem[]}} TrayItem
 * A kind of main building holds its `sizes`, smallest first, each a building with its `size`, a word for the row; its own `s` sums theirs
 * up. `stands`: one of this size stands, though what the item builds is another; `up`: the hex where it is built up instead.
 */
const TRAY_PARTS = [
  { k: 'main', name: 'Main building', icon: () => actIcon('home') },
  { k: 'small', name: 'Small buildings', icon: () => actIcon('mill') },
  { k: 'out', name: 'Outbuildings', icon: () => actIcon('barn') },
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
    slow = ['foundation', 'roof', 'walls'].includes(x.what),
    hours = yardHours(x);
  return {
    k: x.what,
    name: L.name,
    icon: L.icon,
    line: L.line,
    s: s === 'can' && !head ? 'no' : s,
    why: head ? x.e.why : 'only the head of the household has it built',
    needs: x.e.needs && { ...x.e.needs, hours },
    left: x.e.building ? hours : 0,
    gives: [...trayGive(yardGives(x.what, x.e)), ...(slow ? [SLOW_WEAR] : []), ...(life ? [life] : [])],
    kind: x.kind,
    what: x.what,
    hire: x.kind !== 'stonewalls',
    more: x.built && x.walls && !x.walls.stone ? trayWalls(x) : undefined,
  };
}
// The walls of stone building x of the yard may have
const trayWalls = (x) => ({
  ...trayYard({ what: 'walls', of: x.what, e: x.walls, built: false, kind: 'stonewalls' }),
  name: `${ladderOf(x.what).name} in stone`,
  what: x.what,
});
// ---- the main buildings: a hex's own, by kind and size ----
/** A kind with its sizes, summed up: under way, else planned, else what can be built, else what stands @returns {TrayItem} */
const trayKind = (k, name, icon, sizes) => ({
  k,
  name,
  icon,
  line: '',
  s: ['build', 'plan', 'can', 'has', 'no'].find((s) => sizes.some((x) => x.s === s)) || 'no',
  why: (sizes.find((x) => x.s === 'no') || {}).why,
  gives: [],
  sizes,
});
// The farmstead's sizes: a cottage and a farmhouse, each started on new land (Kim, 28 Dec 2026) or, where the house that stands is the one
// below it, built up at home; the great house, on its own hex beside the yard
const HOUSE_SIZES = ['shelter', 'cottage', 'timber']; // the rungs that are built up in place
function trayFarm(f, V, X) {
  const at = (k) => YARD_SIZES.indexOf(k),
    house = (k, before) => {
      const x = X.find((e) => e.what === k),
        L = ladderOf(k);
      return x
        ? { ...trayYard(x), place: 'house', at: f.house, site: (i) => houseSite(f, i, L.name) }
        : at(V.rung) >= at(k)
          ? { k, name: L.name, icon: L.icon, line: L.line, s: 'has', on: f.house, gives: trayGive(yardGives(k)) }
          : {
              ...trayYard({
                what: k,
                kind: 'upgrade',
                e: { why: `it takes a ${before} first`, needs: VB['sim/ladder'].RUNGS[k].needs },
              }),
            };
    };
  const larger = house('timber', 'cottage');
  return trayKind('farm', 'Farmstead', () => goodIcon('torp'), [
    {
      ...(at(V.rung) < at('cottage') ? house('cottage', 'shelter') : { ...trayTorp(), stands: V.rung === 'cottage' }),
      size: 'Cottage',
    },
    { ...(at(V.rung) < at('cottage') ? larger : trayFarmhouse(f, V, larger)), size: 'Farmhouse' },
    { ...trayHall(f), size: 'Great house' },
  ]);
}
// The farmhouse of a farm with a cottage or more: a new farm's, and at home what the cottage is built up to (`up`), which is what the item
// is once the home's hex is the one chosen, or is all it can be
function trayFarmhouse(f, V, up) {
  const torp = trayTorp('timber');
  if (up.s === 'has') return { ...torp, stands: true };
  if (up.s === 'build' || up.s === 'plan' || torp.s !== 'can') return up;
  if (up.s !== 'can') return torp;
  return ui.site === f.house ? up : { ...torp, up: f.house, site: (i) => (i === f.house ? up.site(i) : torpSite(i)) };
}
/** Hex i for a larger house: the farm's own, built up where it stands @returns {TraySite} */
const houseSite = (f, i, name) =>
  i === f.house
    ? {
        ok: true,
        facts: [],
        go: { label: 'Build up', icon: actIcon('build'), say: `Build the house up to a ${name.toLowerCase()}` },
      }
    : { ok: false, why: 'Your house is built up where it stands', facts: [] };
// Part `k` of the menu for farm f, as sections of buildings; a camp has but its farmstead to place
function trayPart(f, k) {
  const camp = campOf(f),
    one = (items) => [{ name: TRAY_PARTS.find((p) => p.k === k).name, items }];
  if (camp) return k === 'main' ? one([trayCamp()].filter(Boolean)) : [];
  const N = trayVillage(f);
  if (k === 'small') return one(N.small);
  const V = Sim.farmView(st, f.id, st.player.pawn),
    X = yardEntries(V).filter((x) => x.what !== 'hall' && x.kind);
  if (k === 'main') {
    const shelter = X.find((x) => x.what === 'shelter'),
      torp = YARD_SIZES.indexOf(V.rung) > 0 ? null : trayTorp(); // at a shelter the cottage is its own next house
    return one([
      ...(shelter ? [trayYard(shelter)] : []),
      trayFarm(f, V, X),
      ...(torp && torp.s === 'can' ? [{ ...torp, name: 'New farm' }] : []),
      ...N.main,
    ]);
  }
  return [
    { name: 'House', items: X.filter((x) => x.part && !HOUSE_SIZES.includes(x.what)).map(trayYard) },
    { name: 'Yard', items: X.filter((x) => !x.part).map(trayYard) },
    { name: 'Workshops', items: trayShops(f) },
    { name: 'Village', items: N.out },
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
/** A new farm, starting as a cottage or, `rung` 'timber', as a farmhouse @returns {TrayItem} */
function trayTorp(rung) {
  const { hh } = playedHouse(),
    why = holdsRole('household')
      ? VB['sim/projectmenu'].heirWhy(st, hh, undefined)
      : 'only the head of the household has it built',
    at = ui.site >= 0 ? ui.site : playedHouse().f.house,
    { RUNGS } = VB['sim/ladder'];
  return {
    k: rung || 'torp',
    name: rung ? ladderOf(rung).name : 'Farmstead',
    icon: rung ? ladderOf(rung).icon : () => goodIcon('torp'),
    line:
      (rung ? 'A farmhouse' : 'A cottage') +
      ' on land cleared for it: a farm of its own, for you to grant to a child or let to a couple.',
    s: why ? 'no' : 'can',
    why: why || '',
    needs: torpNeeds(at, rung),
    gives: trayGive(yardGives(rung || 'cottage')).map((g) => ({
      ...g,
      why: `Room for ${RUNGS[rung || 'cottage'].gives.sleeps} people.`,
    })),
    place: 'torp',
    site: torpSite,
    begin: (i) => torpBegin(i, rung),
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
          : (x && x.why) || 'one is under way',
    hours = yardHours({ what: 'hall', kind: 'upgrade', e: { ...x, needs, building: b } });
  return {
    k: 'hall',
    name: L.name,
    icon: L.icon,
    line: L.line,
    s: V.rung === 'hall' ? 'has' : b ? 'build' : x && x.planned ? 'plan' : why ? 'no' : 'can',
    why,
    needs: { ...needs, hours },
    left: b ? hours : 0,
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
// The village's own: what its head has done on its green, and the gifts a head of a household may give it (page/ui2work), by the menu's
// parts: `main`, its church and its green; `small`, a mill and a bridge; `out`, what goes on those that stand
function trayVillage(f) {
  const v = f.village === undefined || f.village === null ? null : st.villages[f.village];
  if (!v) return { main: [], small: [], out: [] };
  const gifts = trayGifts(f, v);
  return {
    main: [trayKind('churches', 'Church', GIFTS.church.icon, gifts.churches), ...(v.green ? [] : [trayGreen(v)])],
    small: gifts.small,
    out: [...(v.green ? [trayWell(v)] : []), ...gifts.parts],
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
// The hours left of project plan p, of its steps from the open one on, as the head reckons them (page/ui2build stepHours)
const projectLeft = (p) =>
  stepHours(
    p.steps
      .slice(p.open || 0)
      .map((s, i) => ({ kind: s.kind, hours: Math.max(0, (s.hours || 0) - (i ? 0 : s.done || 0)) })),
  );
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
    needs: { hours: stepHours([{ kind: 'green', hours: VB['sim/rules'].BUILD.greenHours }]) },
    place: 'green',
    site: (i) =>
      Sim.greenWhy(st, pawn, i) === null
        ? { ok: true, facts: [suitFact('green', i)] }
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
      hours: stepHours(next.steps.map(({ kind, hours }) => ({ kind, hours }))),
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
// What can be built on hex i, of every part: on the farm's own hexes its house's sizes and its outbuildings; on another what goes on the
// building there, or what can be begun on it
function trayHere(f, i) {
  const built = VB['sim/facilityrecords'].at(st, i), // a building there: only itself, half built, is gone on with
    own = !campOf(f) && (i === f.house || i === f.court),
    there = (x) => (x.at ?? x.on) === i || x.up === i,
    fits = (x) => x.s === 'can' && x.site && (!built || x.at === i) && x.site(i).ok,
    here = (x) => traySizes(x).some((y) => there(y) || fits(y));
  return ['main', 'small', 'out'].flatMap((k) =>
    trayPart(f, k).map((s) => ({
      ...s,
      items: s.items.filter(k !== 'out' ? here : s.name === 'Village' ? there : () => own),
    })),
  );
}
const traySizes = (x) => x.sizes || [x];
// The sections of the part shown, each with its buildings in reading order
function traySections() {
  const { f } = playedHouse(),
    S = ui.thex >= 0 ? trayHere(f, ui.thex) : trayPart(f, ui.tray),
    at = (x) => TRAY_ORDER.indexOf(x.s);
  return S.map((s) => ({ ...s, items: [...s.items].sort((a, b) => at(a) - at(b)) })).filter((s) => s.items.length);
}
// The part that holds building k, or the one shown
const trayPartOf = (k) =>
  (
    TRAY_PARTS.find((p) =>
      trayPart(playedHouse().f, p.k).some((s) => s.items.some((x) => traySizes(x).some((y) => y.k === k))),
    ) || { k: ui.tray || 'main' }
  ).k;
// The tile of the building chosen, a kind's or its own; the building; and what its card is about: itself, or, of one that stands, the
// walls of stone it may have
const trayKindNow = (S = traySections()) =>
  S.flatMap((s) => s.items).find((x) => traySizes(x).some((y) => y.k === ui.tpick)) || null;
const trayNow = (S = traySections()) => {
  const kind = trayKindNow(S);
  return kind && traySizes(kind).find((y) => y.k === ui.tpick);
};
// The hexes of the other sizes of the kind chosen that can be built up where one stands: marked beside those of the size chosen
const trayStands = () => {
  const kind = trayKindNow();
  return kind && kind.sizes
    ? [
        ...new Set(kind.sizes.filter((x) => x.s === 'can').map((x) => x.up ?? (x.k === ui.tpick ? undefined : x.at))),
      ].filter((i) => i !== undefined)
    : [];
};
// The size a kind opens with: the first that can be built (on the hex tapped, if one is), else what is under way, stands, or waits
function traySizeOf(kind) {
  const can = kind.sizes.filter((x) => x.s === 'can');
  return (
    can.find((x) => ui.thex < 0 || x.site(ui.thex).ok) ||
    can[0] ||
    ['build', 'plan', 'has', 'no'].map((s) => kind.sizes.find((x) => x.s === s)).find(Boolean)
  );
}
const trayOf = (x) => (x && x.s === 'has' && x.more ? x.more : x);
const traySite = (x) => (ui.site < 0 || !x.site ? null : x.site(ui.site));
// ---- how it looks ----
function trayTile(x) {
  const on = traySizes(x).some((y) => y.k === ui.tpick),
    walls = x.s === 'has' && x.more && ['build', 'plan'].includes(x.more.s) ? x.more : x, // its stone walls under way
    s = walls.s,
    hours = x.sizes || s === 'has' ? 0 : s === 'build' ? walls.left : walls.needs && walls.needs.hours,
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
    irons = VB['sim/ironware'].ironwareView(st, hh.id).on,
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
      : '') +
    (trayIron(x)
      ? `<button type="button" class="u2-tq" data-hud="fitiron" data-on="${irons ? '' : '1'}" aria-pressed="${irons}" ` +
        `aria-label="Build with ironware">${goodIcon('ironware')}Ironware</button>`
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
// A kind's sizes, side by side: each its icon, name and days of work; the one chosen filled, the one that stands ticked
function traySizeRow(kind) {
  if (!kind.sizes) return '';
  return (
    '<div class="u2-pick u2-tsizes" role="group" aria-label="Size">' +
    kind.sizes
      .map((x) => {
        const has = x.s === 'has' || x.stands,
          hours = x.s === 'build' ? x.left : x.s === 'has' ? 0 : x.needs && x.needs.hours,
          say = `${x.size}: ${(has ? YARD_SAY.has : YARD_SAY[x.s]).toLowerCase()}`;
        return (
          `<button type="button" class="${x.s}${has ? ' stands' : ''}" data-hud="traysize" data-k="${esc(x.k)}" ` +
          `aria-pressed="${x.k === ui.tpick}" aria-label="${esc(say)}">${x.icon()}<b>${esc(x.size)}</b>` +
          `<em>${hours ? fmtWork(hours, 'short') : ''}</em>${has ? `<s>${actIcon('vok')}</s>` : ''}</button>`
        );
      })
      .join('') +
    '</div>'
  );
}
// The card's button: Build, or in its place what is missing
function trayGo(x, site) {
  const off = (say) => `<button type="button" class="u2-tgo" disabled>${say}</button>`;
  if (x.s === 'no') return off('Not yet');
  if (x.place && !site)
    return off(
      ui.placeNone ? 'No place in view' : FARM_PLACE.includes(x.place) ? 'Tap an outlined hex' : 'Tap a gold hex',
    );
  if (site && !site.ok) return off('Not here');
  const go = (site && site.go) || { label: 'Build', icon: actIcon('plus'), say: `Build: ${x.name}` };
  return `<button type="button" class="u2-tgo" data-hud="traybuild" aria-label="${esc(go.say)}">${go.icon}${esc(go.label)}</button>`;
}
const traySay = (icon, text, cls = '') => `<p class="u2-tsay ${cls}">${icon}<span>${esc(text)}</span></p>`;
// Whether item x of the tray may be built with ironware (sim/ironware): the farm's own buildings and its workshops
const trayIron = (x) => (x.hire && FITTED_WHAT(x)) || !!WORKSHOPS[x.k];
function trayCard(item, kind = item) {
  const { hh } = playedHouse();
  const x = trayOf(item),
    site = x.s === 'can' ? traySite(x) : null,
    takes = x.s === 'can' || x.s === 'no' ? trayTakes(x) : [],
    facts = [
      { k: 'line', chip: false, icon: x.icon(), why: x.line },
      ...takes,
      ...x.gives,
      ...(site ? site.facts : []),
      ...(x.s !== 'has' && holdsRole('household')
        ? [...(x.hire ? hireFact(x, '') : []), ...(trayIron(x) ? ironFact(x, '') : [])].map((c) => ({
            ...c,
            chip: false,
          }))
        : []),
    ],
    hours = x.s === 'build' ? x.left : x.s === 'has' ? 0 : x.needs && x.needs.hours,
    state = { plan: ['queue', 'In the plan'], build: ['build', 'Being built'], has: ['vok', 'It stands'] }[x.s],
    foot = x.s === 'can' || x.s === 'no',
    // one that waits for something may be made the goal (page/ui2goal): its flag beside Not yet, and the way to it once it is
    aim = goalKey(x);
  return (
    `<div class="u2-tcard" role="group" aria-label="${esc(x.name)}"><header>${x.icon()}<b>${esc(x.name)}</b>${factI('tinfo')}` +
    `${hours ? `<span>${actIcon('clock')}${fmtWork(hours, 'short')}${x.s === 'build' ? ' left' : ''}</span>` : ''}</header>${traySizeRow(kind)}${churchBy(x)}` +
    `<div class="u2-facts">${factChips(takes, 'tinfo')}` +
    `${takes.length && x.gives.length ? `<i class="u2-tarrow">${actIcon('next')}</i>` : ''}${factChips(x.gives, 'tinfo')}</div>` +
    (site && site.facts.length ? `<div class="u2-facts u2-tsite">${factChips(site.facts, 'tinfo')}</div>` : '') +
    factWords(facts, 'tinfo') +
    (x.s === 'no' ? traySay(yardWhyIcon(x.why), `${cap(plainWords(x.why))}.`, 'bad') : '') +
    (aim && Sim.goalOf(st, hh) === aim ? goalWay(hh, aim) : '') +
    (site && !site.ok ? traySay(actIcon('no'), `${cap(site.why)}.`, 'bad') : '') +
    (state ? traySay(actIcon(state[0]), state[1]) : '') +
    (ui.msg && ui.msg.bad ? traySay(actIcon('no'), ui.msg.text, 'bad') : '') +
    (x.place === 'torp' && x.s === 'can' ? torpForRow() : '') +
    (foot
      ? `<footer>${aim ? goalFlag(hh, aim) : ''}${x.free || x.s === 'no' ? '' : trayWho(x)}${trayGo(x, site)}</footer>`
      : '') +
    `${ui.twho && foot ? trayWhoList() : ''}<i class="u2-tpoint"></i></div>`
  );
}
// Each frame in play (renderHud): the tray and its card while the build mode is on
function renderTray() {
  const on = u2ModeNow() === 'build';
  const folded = ui.tray === null && ui.thex < 0;
  u2.msets.hidden = !on;
  u2.tray.hidden = !on || folded;
  if (!on || !needsRead('tray')) return;
  const S = traySections(),
    x = trayNow(S);
  patchHTML(
    u2.msets,
    TRAY_PARTS.map(
      (p) =>
        `<button type="button" class="u2-tpart" data-hud="traypart" data-k="${p.k}" aria-pressed="${ui.thex < 0 && p.k === ui.tray}" ` +
        `aria-label="${p.name}" title="${p.name}">${p.icon()}</button>`,
    ).join(''),
  );
  if (folded) return void patchHTML(u2.tray, '');
  patchHTML(
    u2.tray,
    `<div class="u2-tcardbox">${x ? trayCard(x, trayKindNow(S)) : ''}</div><div class="u2-tray"><div class="u2-tsecs">` +
      (S.length
        ? ''
        : traySay(
            actIcon('no'),
            ui.thex >= 0
              ? 'Nothing can be built on this hex.'
              : campOf(playedHouse().f)
                ? 'The farmstead comes first.'
                : 'It takes a village first.',
          )) +
      S.map(
        (s) => `<section>${s.name ? `<h6>${s.name}</h6>` : ''}<div>${s.items.map(trayTile).join('')}</div></section>`,
      ).join('') +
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
// Building k chosen, or let go (null, or the one chosen; a kind: whichever size of it is): its hexes are marked, for a farm on the House
// sites overlay
const FARM_PLACE = ['torp', 'farmstead'];
function trayPick(k) {
  const was = ui.place,
    kind = traySections()
      .flatMap((s) => s.items)
      .find((x) => x.k === k && x.sizes),
    shut = k === ui.tpick || (kind && kind.sizes.some((x) => x.k === ui.tpick));
  ui.tpick = shut ? null : kind ? traySizeOf(kind).k : k;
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
  trayPlace(was);
  redraw('marks', 'tray', 'placing');
}
// What is placed, as the hex chosen makes it: a farmhouse is a new farm's or the home's built up. The House sites overlay is on for a farm
// alone; `was`: what was placed before.
function trayPlace(was = ui.place) {
  const x = trayOf(trayNow());
  if (x && x.s === 'can' && x.place && ui.place) ui.place = x.place;
  const farm = FARM_PLACE.includes(ui.place);
  if (farm !== FARM_PLACE.includes(was)) torpLens(farm);
}
// Another size of the kind whose card is open: whom it is for and the hex chosen are kept, unless it was only the one its size had to have
function traySize(k) {
  if (k === ui.tpick) return;
  const x = trayOf(trayNow()),
    site = x && x.at === ui.site ? -1 : ui.site,
    kid = ui.torpFor;
  trayPick(k);
  ui.torpFor = kid;
  if (ui.place && site >= 0) ui.site = site;
  trayPlace();
}
// Building k's card opened, in the part that holds it
function trayOpen(k) {
  ui.thex = -1;
  ui.tray = trayPartOf(k);
  if (ui.tpick !== k) trayPick(k);
}
// A tap on the map while a card is open: the hex for what is placed, or the card shut
function trayTap(i) {
  if (!ui.place) trayPick(null);
  else {
    if (ui.thex >= 0) [ui.tray, ui.thex] = [trayPartOf(ui.tpick), -1]; // another hex: the whole part again
    // the hex of the building that stands: the size it can be built up to
    const kind = trayKindNow(),
      up = kind && kind.sizes && kind.sizes.find((x) => x.s === 'can' && (x.at === i || x.up === i));
    if (up && up.k !== ui.tpick) (trayPick(up.k), (ui.site = i));
    else ui.site = i === ui.site || i < 0 ? -1 : i;
    trayPlace();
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
          : x.place && x.place !== 'house'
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
    ui.tray = ui.thex < 0 && ui.tray === d.k ? null : d.k; // the one shown: the menu folds (Kim, 30 Dec 2026)
    ui.thex = -1;
    redraw('placing');
  },
  traypick: (d) => trayPick(d.k),
  traysize: (d) => traySize(d.k),
  traywho: () => (ui.twho = !ui.twho),
  traydoer: (d) => {
    const id = +d.pawn,
      who = bWho();
    ui.bwho = who.includes(id) ? who.filter((m) => m !== id) : [...who, id];
  },
  trayqueue: () => (ui.bq = ui.bq === 'front' ? 'back' : 'front'),
  traybuild: () => trayBuild(),
});
