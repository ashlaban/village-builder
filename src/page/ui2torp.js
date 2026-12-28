// @sys page/ui2torp: a new farm site for a child (a torp; Kim, 27 Dec 2026): placed in the build mode, its own tile, and the head's acts on the child
// ======== a new farm site (sim/torp) ========
// The build mode's button New farm site turns on the House sites overlay (page/sitescore) and marks where a farm may be cleared; a tap on a
// tile says what it would be, whose, and how far off, with the one act, Clear a farm. The overlay's gold line parts the land where a new
// farm joins a village from the land where it founds one. The child it is for is chosen by its portrait in the line of help. A torp's
// tile has its own panel, with the child's portrait; and the child's own panel gives its parent, the head of its household, the acts that
// set it up: a match, the grant (a farm site is a construction, begun in the build mode alone; Kim, 27 Dec 2026). Page state, never saved:
// ui.torpFor (the child a site is chosen for), ui.torpLens (the
// overlay on before), ui.kidAct (the act unfolded on a child's panel).
const AGES_OF = () => VB['sim/ages'].AGES;
// The children of played head `id` who live at home, the eldest first
const kidsHome = (id) =>
  Sim.childrenOf(st, id)
    .filter((k) => st.pawns[k].died === null && st.pawns[k].household === st.pawns[id].household)
    .sort((a, b) => st.pawns[a].born - st.pawns[b].born);
// Every farm under way or roofed for someone, by the tile of its house: its project plan
const torpHouse = (p) => p.steps[0].places[0].tile;
const torpPlans = (hh) => VB['sim/projects'].projectsOf(st, 'household', hh.id).filter((p) => p.what === 'plot');
const torpChild = (p) => p.to ?? p.intended;
const torpDone = (p) => VB['sim/expansion'].finished(p);
// The torp of household hh meant for child k, or null
const torpOfKid = (hh, k) => torpPlans(hh).find((p) => torpChild(p) === k) || null;
// Why child k of household hh cannot be given a farm site, in a few words, or null
function kidSiteWhy(hh, k) {
  const p = st.pawns[k];
  if (torpOfKid(hh, k)) return 'has a farm on the way';
  return VB['sim/holding'].landed(st, k) ? 'has a farm' : null;
}
// A face as a button that opens the pawn's own panel
const faceButton = (k, more = '') =>
  `<button type="button" class="u2-likewho" data-hud="faceof" data-pawn="${k}" aria-label="${esc(Sim.fullName(st.pawns[k]))}">` +
  `${faceImg(k, 'face') || actIcon('me')}<span>${esc(st.pawns[k].given)}</span>${more}</button>`;
// ---- choosing the place ----
// The tiles where household hh's torp may stand, each with its place, and why another tile is none; read again each game day and when the
// land in use changes
const torpMemo = { key: '', places: new Map(), read: (i) => /** @type {any} */ (i) };
function torpPlaces(hh) {
  const key = `${u2Epoch}|${hh.id}|${Math.floor(st.t / Sim.DAY)}|${st.used.size}`;
  if (torpMemo.key === key) return torpMemo;
  const read = VB['sim/torp'].torpReader(st, hh),
    places = new Map();
  for (let i = 0; i < w.N; i++) {
    if (w.water[i]) continue;
    const at = read(i);
    if (typeof at !== 'string') places.set(i, at);
  }
  return Object.assign(torpMemo, { key, places, read });
}
function torpPick(kid) {
  const { id, hh } = playedHouse(),
    can = kidsHome(id).filter((k) => kidSiteWhy(hh, k) === null);
  ui.torpFor = kid !== undefined ? kid : can.includes(ui.torpFor) ? ui.torpFor : (can[0] ?? null);
  for (const k of can) ui.torpSeen.add(`kid${k}`); // the chooser opened: their coming of 14 has been answered (page/ui2conds)
  ui.torpLens = overlayOn ? overlayOn.id : null;
  ui.bfold = null;
  ui.bmode = true;
  buildPick('torp');
  if (!overlayOn || overlayOn.id !== 'sitescore') chooseOverlay('sitescore');
  redraw('all');
}
// The line of help: the children a site may be chosen for as portraits, the chosen one pressed; with none, who may have one and when
function torpHelp() {
  const { id, hh } = playedHouse(),
    kids = kidsHome(id),
    can = kids.filter((k) => kidSiteWhy(hh, k) === null);
  // the chosen one first; more than fit are reached by a sideways drag
  const who = [...can]
    .sort((a, b) => Number(b === ui.torpFor) - Number(a === ui.torpFor))
    .map(
      (k) =>
        `<button type="button" class="u2-torpfor" data-hud="torpfor" data-pawn="${k}" aria-pressed="${k === ui.torpFor}" ` +
        `aria-label="A farm for ${esc(st.pawns[k].given)}" title="${esc(st.pawns[k].given)}">${faceImg(k, 'face') || actIcon('me')}</button>`,
    )
    .join('');
  return (
    `${goodIcon('torp')}${who ? `<div class="u2-torpfors">${who}</div>` : ''}<span class="u2-torptap">` +
    (can.length ? 'Tap a site' : 'No child to settle') +
    '</span><button type="button" class="u2-chip" data-hud="torpoff">Cancel</button>'
  );
}
const torpHelpKey = () => {
  const { id, hh } = playedHouse();
  return `torp|${ui.torpFor}|${kidsHome(id)
    .map((k) => `${k}${kidSiteWhy(hh, k)}`)
    .join()}`;
};
// The edge of the land where a farm may be cleared, drawn round it so that the overlay's shades stay clear (page/ui2build placeG)
function torpOutline() {
  const { places } = torpPlaces(playedHouse().hh);
  for (const i of places.keys()) for (let d = 0; d < 6; d++) if (!places.has(w.nb[i * 6 + d])) edge(placeG, i, d, 0.94);
  placeG.stroke({ width: Math.max(1.5, 2 / cam.z), color: 0xfff7ec, alpha: 0.95 });
}
// The work of clearing and building a torp at tile i
function torpNeeds(i) {
  const { COTTAGE_HOURS } = VB['sim/cottageplan'],
    clear = VB['sim/expansion'].stepsFor(w, i, 'house').reduce((n, s) => n + (s.hours || 0), 0);
  return {
    hours: clear + Object.values(COTTAGE_HOURS).reduce((a, b) => a + b, 0),
    timber: VB['sim/rules'].BUILD.timber,
  };
}
// What tile i would be as a farm: where it joins or founds a village, the walk, the soil, and what the overlay reads there
function torpFacts(i, at) {
  const s = hsSiteWorths && hsSiteWorths.get(i),
    v = at.village.name,
    soil = Math.round(100 * VB['sim/crops'].fertility(w, at.land));
  return [
    {
      k: 'tvil',
      icon: actIcon('village'),
      n: at.found ? 'New' : v,
      cls: at.found ? 'v0' : '',
      label: at.found ? 'Founds a new village' : `Joins ${v}`,
      why: at.found
        ? 'Far enough from every village: the farm founds a village of its own when the child moves in.'
        : `The farm joins ${v}. Beyond the gold line it would found a village.`,
    },
    {
      k: 'twalk',
      icon: actIcon('walk'),
      n: fmtWork(at.hours, 'short'),
      label: `${fmtWork(at.hours)} on foot from home`,
      why: `${cap(fmtWork(at.hours))} on foot from home. The household walks there to build it.`,
    },
    {
      k: 'tsoil',
      icon: goodIcon('field'),
      n: String(soil),
      cls: soil >= 110 ? 'v0' : soil < 80 ? 'v1' : '',
      label: `Fertility ${soil}`,
      why: `Fertility ${soil} on the best field beside it; ordinary meadow is 100.`,
    },
    s && s.cost !== null
      ? {
          k: 'tfeed',
          icon: goodIcon('meals'),
          n: `${Math.round(s.cost)}h`,
          label: `${Math.round(s.cost)} hours a person a year`,
          why: `It takes each person about ${Math.round(s.cost)} hours a year to live here, the start included. Fewer is better.`,
        }
      : null,
  ].filter(Boolean);
}
// A tile while a farm site is chosen (page/ui2place PlaceView)
function torpView(i) {
  const { hh } = playedHouse(),
    at = torpPlaces(hh).places.get(i),
    why = at ? null : w.water[i] ? 'the site is water' : torpPlaces(hh).read(i),
    kid = ui.torpFor;
  if (!at)
    return {
      name: VB['world/biomes'].BIOMES[w.biome[i]].name,
      body: '',
      facts: [
        {
          k: 'can',
          icon: actIcon('no'),
          n: '',
          cls: 'v2',
          label: 'No farm can be cleared here',
          why: `Not here: ${plainWords(String(why))}.`,
        },
      ],
      acts: [],
    };
  const needs = torpNeeds(i),
    name = kid === null ? '' : st.pawns[kid].given;
  return {
    name: 'New farm site',
    body: '',
    facts: [...torpFacts(i, at), ...buildNeedFacts(needs, 't-')],
    acts:
      kid === null
        ? []
        : [
            act({ hud: 'torpput', tile: i, heir: kid }, goodIcon('torp'), 'Clear a farm', {
              say: `Clear a farm here for ${name}: a cottage, theirs once you grant it`,
              go: true,
              days: fmtWork(needs.hours, 'short'),
              recipe: { ...buildRecipe(needs, goodIcon('torp')), ...tripLegs(i) },
            }),
          ],
  };
}
// ---- the torp's own tile ----
const TORP_STAGE = { foundation: 'the foundation', walls: 'the walls', hearth: 'the hearth', roof: 'the roof' };
// What a roofed torp waits for before child k may move in, in a few words
function torpWaits(p) {
  const k = torpChild(p),
    q = k === null || k === undefined ? null : st.pawns[k];
  if (p.granted !== undefined) return `${q.given} moves in soon`;
  if (!q || q.died !== null || VB['sim/holding'].landed(st, k))
    return 'Its child has no need of it: grant it to another';
  if (!VB['sim/ages'].ofAge(st, q)) return `Waits until ${q.given} is ${AGES_OF().adult}`;
  if (!VB['sim/unwed'].spokenFor(st, k)) return `Waits until ${q.given} is betrothed`;
  return `Ready for you to grant to ${q.given}`;
}
// What the torp's own panel says of a roofed one: nobody's until its head grants it (Kim, 27 Dec 2026)
const torpStands = (p) => (p.granted !== undefined ? torpWaits(p) : 'Finished and empty: yours to grant');
// The torp whose house stands or is to stand on tile i, of the played household, as its panel shows it, or null
function torpPlotView(i, hh) {
  const p = torpPlans(hh).find((x) => torpHouse(x) === i);
  if (!p) return null;
  if (torpDone(p)) ui.torpSeen.add(p.id); // its alert has been answered (page/ui2conds)
  const k = torpChild(p),
    stages = p.steps.length,
    done = torpDone(p),
    state = VB['sim/torpgrant'].plotState(p),
    s = p.steps[p.open],
    words = done
      ? torpStands(p)
      : state === 'paused'
        ? 'Work has stopped until the farm has food to spare'
        : state === 'clearing'
          ? 'The land is being cleared'
          : `Building ${TORP_STAGE[s.kind] || 'the cottage'}, stage ${p.open} of ${stages - 1}`,
    alive = k !== null && k !== undefined && st.pawns[k] && st.pawns[k].died === null,
    open =
      done && p.granted === undefined
        ? decisionsNow(played()).filter((d) => d.key === 'grant' && d.band === 'ready' && d.args.plan === p.id)
        : [],
    theirs = alive && p.granted !== undefined; // its portrait only once it is granted (Kim, 27 Dec 2026)
  return {
    title: 'New farm',
    body:
      `<div class="u2-torpwho">${theirs ? faceButton(k) : ''}<span class="u2-torpsay">${actIcon(done ? 'home' : 'build')}` +
      `${esc(words)}</span></div>` +
      (open.length
        ? `<button type="button" class="u2-chip" data-hud="openDec" data-id="${esc(decId(open[0]))}">${ICON.signpost} ` +
          `${open.some((d) => Sim.childrenOf(st, played()).includes(d.args.to)) ? 'Grant or let it' : 'Let it'}</button>`
        : ''),
    facts: [
      {
        k: 'torp',
        chip: false,
        icon: goodIcon('torp'),
        why:
          `A farm cleared by ${st.farmsteads[hh.farmstead].name}` +
          `${alive && !theirs ? `, with ${st.pawns[k].given} in mind` : ''}. ${words}.`,
      },
      ...(p.newLand !== undefined
        ? [
            {
              k: 'tvil',
              icon: actIcon('village'),
              n: 'New',
              cls: 'v0',
              label: 'Founds a new village',
              why: 'It founds a village of its own when its household moves in.',
            },
          ]
        : []),
    ],
  };
}
// ---- the head's acts on a child of its household, in the child's own panel (page/ui2pawn faceSummary) ----
// Its farm: the torp under way, or the grant; its match: the ones to ask for, or why none can be. One unfolds at a time.
function kidActs(id, me) {
  const hh = st.pawns[me] && st.households[st.pawns[me].household],
    p = st.pawns[id];
  if (!hh || hh.holder !== me || p.household !== hh.id || !Sim.childrenOf(st, me).includes(id)) return '';
  const dec = decisionsNow(me),
    plan = torpOfKid(hh, id),
    grants = dec.filter((d) => d.key === 'grant' && d.band === 'ready' && d.args.to === id),
    grant = grants.find((d) => plan && d.args.plan === plan.id) || grants[0],
    keep = dec.find((d) => d.key === 'keepHome' && d.band === 'ready' && d.args.to === id), // it asks to leave (sim/moving)
    asks = dec.filter((d) => d.key === 'ask' && d.band === 'ready' && d.args.for === id),
    b = VB['sim/unwed'].betrothedOf(st, id),
    row = (icon, words, tile) =>
      `<p class="u2-kidsay">${icon}<span>${esc(words)}</span>` +
      (tile === undefined
        ? ''
        : `<button type="button" class="u2-chip" data-hud="torpshow" data-tile="${tile}">${actIcon('target')} Show</button>`) +
      '</p>',
    chip = (k, icon, label, on) =>
      `<button type="button" class="u2-chip${on ? ' go' : ''}" data-hud="kidact" data-k="${k}" data-pawn="${id}" ` +
      `aria-expanded="${ui.kidAct === k}">${icon} ${label}</button>`;
  let chips = '',
    more = '',
    says = '';
  if (keep) {
    const days = Math.max(1, Math.ceil((keep.lapses - st.t) / Sim.DAY));
    says += row(
      actIcon('home'),
      `${p.given} means to move to ${VB['sim/moving'].leavesFor(st, id)} in ${days} ${days === 1 ? 'day' : 'days'}, unless you say no`,
    );
    chips += `<button type="button" class="u2-chip" data-hud="kidgrant" data-id="${esc(decId(keep))}">${actIcon('home')} Keep at home</button>`;
  }
  if (grant) {
    chips += chip('grant', goodIcon('torp'), 'Grant the farm', true);
    if (ui.kidAct === 'grant')
      more +=
        (grant.preview || []).map(decEffect).join('') +
        `<button type="button" class="u2-dgo" data-hud="kidgrant" data-id="${esc(decId(grant))}">Grant it to ${esc(p.given)}</button>`;
  } else if (plan)
    says += row(
      goodIcon('torp'),
      torpDone(plan) ? torpWaits(plan) : `A farm is being built for ${p.given}`,
      torpHouse(plan),
    );
  if (asks.length) {
    chips += chip('match', goodIcon('courting'), 'Arrange a marriage', !grant && !!plan && torpDone(plan));
    if (ui.kidAct === 'match')
      more +=
        '<div class="u2-kidasks">' +
        asks
          .map((d) => {
            const q = st.pawns[d.args.partner],
              farm = q.household !== null && st.households[q.household].farmstead,
              at = Number.isInteger(farm) ? st.farmsteads[farm].name : '';
            return (
              `<div class="u2-kidask">${faceButton(q.id, `<small>${Math.floor(q.age)}</small>`)}<small>${esc(at)}</small>` +
              `<button type="button" class="u2-dgo" data-hud="kidask" data-id="${esc(decId(d))}" ` +
              `aria-label="Ask for the hand of ${esc(Sim.fullName(q))}">Ask</button></div>`
            );
          })
          .join('') +
        '</div>';
  } else if (b) {
    const mate = st.pawns[b.man === id ? b.woman : b.man];
    says += row(goodIcon('courting'), `Betrothed to ${Sim.fullName(mate)}`);
  } else if (Sim.spouseOf(st, id) === null) {
    const asked = VB['sim/ages'].ofAge(st, p);
    if (asked || p.age >= AGES_OF().youth)
      says += row(
        goodIcon('courting'),
        asked ? 'No match can be asked for now' : `May marry from age ${AGES_OF().adult}`,
      );
  }
  return chips || says
    ? `<div class="u2-kid">${chips ? `<div class="u2-row2">${chips}</div>` : ''}${more}${says}</div>`
    : '';
}
function torpStop() {
  buildPick(null);
  if (overlayOn && overlayOn.id === 'sitescore' && ui.torpLens !== 'sitescore') chooseOverlay(ui.torpLens || null);
  redraw('all');
}
const decNow = (key) => Sim.decisions(st, played()).find((d) => decId(d) === key);
Object.assign(UI_CLICKS, {
  torpfor: (d) => {
    ui.torpFor = +d.pawn;
    redraw('all');
  },
  torpoff: () => torpStop(),
  torpput: (d, b, id) => {
    const r = Sim.command(st, {
      actor: id,
      verb: 'project',
      target: st.pawns[id].household,
      args: { what: 'heirFarm', heir: +d.heir, site: +d.tile },
      source: 'player',
    });
    if (r !== true) return sayResult(r, '');
    torpStop();
    ui.at = +d.tile; // its own panel now: whose it is, and that the land is being cleared
  },
  torpshow: (d) => {
    u2Fold(null);
    ui.at = +d.tile;
    centreOn(ui.at);
    redraw('all');
  },
  torpsite: (d) => {
    u2Fold(null);
    torpPick(+d.pawn);
  },
  kidact: (d) => {
    ui.kidAct = ui.kidAct === d.k ? null : d.k;
    redraw('facep');
  },
  kidgrant: (d, b, id) => {
    const x = decNow(d.id);
    sayResult(
      x
        ? Sim.command(st, { actor: id, verb: 'choose', args: { key: x.key, args: x.args }, source: 'player' })
        : 'it is no longer open',
      x
        ? x.key === 'keepHome'
          ? `${st.pawns[x.args.to].given} stays at home.`
          : `The farm is granted to ${st.pawns[x.args.to].given}.`
        : '',
    );
    ui.kidAct = null;
    redraw('facep');
  },
  kidask: (d) => {
    const x = decNow(d.id);
    if (!x) return sayResult('it is no longer open', '');
    ui.kidAct = null;
    if (Sim.askTable(st, played(), x.args)) return openTable({ ask: x });
    decUI.row = d.id;
    u2Fold('dec');
  },
});
