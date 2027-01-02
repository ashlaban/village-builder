// @sys page/ui2torp: a farmstead on a new site (a torp; Kim, 27 and 28 Dec 2026): placed from the build menu, its own tile, and the head's acts on a child
// ======== a farmstead on a new site (sim/torp) ========
// The build menu's Farmstead (page/ui2tray) turns on the House sites overlay (page/sitescore) and outlines the land where a farm may be
// cleared; a tap on a tile there says on the card which village it would join, how far off it is and how it feeds a household. The overlay's
// gold line parts the land where a new farm joins a village from the land where it founds one. It is for anyone, to grant or let once it
// stands, unless a child's portrait is chosen on the card (Kim, 28 Dec 2026). A torp's tile has its own panel, with its holder's portrait
// once granted; and a child's own panel gives its parent, the head of its household, the acts that set it up: a match, the grant (a farm
// site is a construction, begun in the build menu alone; Kim, 27 Dec 2026). Page state, never saved: ui.torpFor (the child chosen, or
// null), ui.torpLens (the overlay on before), ui.kidAct (the act unfolded on a child's panel).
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
// The build menu's Farmstead (page/ui2tray): for child `kid` (its alert's button), else for nobody named yet (Kim, 28 Dec 2026: it may be
// let as well)
function torpPick(kid) {
  const { id, hh } = playedHouse(),
    can = kidsHome(id).filter((k) => kidSiteWhy(hh, k) === null);
  for (const k of can) ui.torpSeen.add(`kid${k}`); // the chooser opened: their coming of 14 has been answered (page/ui2conds)
  ui.bmode = true;
  ui.tray = 'main';
  ui.thex = -1;
  if (ui.tpick !== 'torp') trayPick('torp');
  ui.torpFor = kid !== undefined && can.includes(kid) ? kid : null;
  redraw('all');
}
// The House sites overlay, on while its place is chosen, and the overlay on before it put back
function torpLens(on) {
  const now = overlayOn ? overlayOn.id : null;
  if (on) {
    ui.torpLens = now;
    if (now !== 'sitescore') chooseOverlay('sitescore');
  } else if (now === 'sitescore' && ui.torpLens !== 'sitescore') chooseOverlay(ui.torpLens || null);
}
// Whom it is for: anyone, chosen first, or a child at home with no farm yet; '' with no such child
function torpForRow() {
  const { id, hh } = playedHouse(),
    can = kidsHome(id).filter((k) => kidSiteWhy(hh, k) === null);
  if (!can.length) return '';
  const pick = (k, label, inner) =>
    `<button type="button" class="u2-torpfor${k === '' ? ' any' : ''}" data-hud="torpfor" data-pawn="${k}" ` +
    `aria-pressed="${k === (ui.torpFor ?? '')}" aria-label="${esc(label)}" title="${esc(label)}">${inner}</button>`;
  return (
    '<div class="u2-torpfors"><span>For</span>' +
    pick('', 'For anyone: grant it or let it later', 'Anyone') +
    can.map((k) => pick(k, `For ${st.pawns[k].given}`, faceImg(k, 'face') || actIcon('me'))).join('') +
    '</div>'
  );
}
// The edge of `land`, the hexes where a farm may be, drawn round them so that the overlay's shades stay clear (page/ui2build placeG)
function farmOutline(land) {
  for (const i of land) for (let d = 0; d < 6; d++) if (!land.has(w.nb[i * 6 + d])) edge(placeG, i, d, 0.94);
  placeG.stroke({ width: Math.max(1.5, 2 / cam.z), color: 0xfff7ec, alpha: 0.95 });
}
// The work of clearing and building a torp at tile i, starting as a cottage or, `rung` 'timber', as a farmhouse
function torpNeeds(i, rung) {
  const { BUILD } = VB['sim/rules'],
    timber = rung ? BUILD.timberHouse.timber : BUILD.timber,
    { stepsFor, stepHours: clearing } = VB['sim/expansion'],
    steps = stepsFor(w, i, 'house'),
    clear = steps.map((kind, n) => ({ kind, hours: clearing(st, { tile: i, kind: 'house', steps, i: n }) })),
    house = VB['sim/cottageplan'].cottageSteps(i, rung).map((s) => (s.kind === 'walls' ? { ...s, timber } : s));
  return { hours: stepHours([...clear, ...house], true), timber };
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
/** Tile i as a farmstead's site, as the card says it (page/ui2tray TraySite) @returns {TraySite} */
function torpSite(i) {
  const { hh } = playedHouse(),
    at = torpPlaces(hh).places.get(i);
  if (at) return { ok: true, facts: torpFacts(i, at) };
  return { ok: false, why: plainWords(String(w.water[i] ? 'the site is water' : torpPlaces(hh).read(i))), facts: [] };
}
// ---- the torp's own tile ----
const TORP_STAGE = { foundation: 'the foundation', walls: 'the walls', hearth: 'the hearth', roof: 'the roof' };
// What a roofed torp waits for before child k may move in, in a few words
function torpWaits(p) {
  const k = torpChild(p),
    q = k === null || k === undefined ? null : st.pawns[k];
  if (p.granted !== undefined) return `${q.given} moves in soon`;
  if (k === null || k === undefined) return 'Ready for you to grant or let';
  if (!q || q.died !== null || VB['sim/holding'].landed(st, k))
    return 'Its child has no need of it: grant it to another';
  if (!VB['sim/ages'].ofAge(st, q)) return `Waits until ${q.given} is ${AGES_OF().adult}`;
  if (!VB['sim/unwed'].spokenFor(st, k)) return `Waits until ${q.given} is betrothed`;
  return `Ready for you to grant to ${q.given}`;
}
// What the torp's own panel says of a roofed one: nobody's until its head grants it (Kim, 27 Dec 2026)
const torpStands = (p) => (p.granted !== undefined ? torpWaits(p) : 'Finished and empty');
// Who may have a finished torp, chosen at the torp itself (Kim, 2 Jan 2027): its button unfolds them, each with what the grant counts for
function torpGrants(open) {
  if (!open.length) return '';
  const mine = Sim.childrenOf(st, played()),
    kin = (d) => mine.includes(d.args.to),
    label = open.every(kin) ? 'Grant' : open.some(kin) ? 'Grant or let' : 'Let',
    on = ui.kidAct === 'torp';
  return (
    `<div class="u2-row2"><button type="button" class="u2-chip go" data-hud="kidact" data-k="torp" aria-expanded="${on}">` +
    `${goodIcon('torp')} ${label}</button></div>` +
    (on
      ? `<div class="u2-kidasks">${open
          .map((d) => {
            const q = st.pawns[d.args.to],
              word = kin(d) ? 'Grant' : 'Let';
            return (
              `<div class="u2-kidask"><button type="button" class="u2-kidwho" data-hud="faceof" data-pawn="${q.id}" ` +
              `aria-label="${esc(Sim.fullName(q))}">${faceImg(q.id, 'face') || actIcon('me')}` +
              `<span>${esc(q.given)} <small>${Math.floor(q.age)}</small></span></button>` +
              `<button type="button" class="u2-dgo" data-hud="kidgrant" data-id="${esc(decId(d))}" ` +
              `aria-label="${word} it to ${esc(Sim.fullName(q))}">${word}</button></div>` +
              (d.preview || [])
                .filter((e) => e.k !== 'granted')
                .map(decEffect)
                .join('')
            );
          })
          .join('')}</div>`
      : '')
  );
}
// ---- the played pawn's own new home (Kim, 2 Jan 2027: moved into by a button at the house; sim/moving) ----
// Each home it may move to, with the tile of its house
const homesNow = () =>
  decisionsNow(played())
    .filter((d) => d.key === 'move')
    .map((d) => ({ d, tile: VB['sim/moving'].houseOf(st, d.args) }))
    .filter((x) => x.tile !== null);
// The one at tile i, as its panel tells it: {title, body}, or null; the button once it can be moved into, until then what is missing
function homeView(i) {
  const x = homesNow().find((h) => h.tile === i);
  if (!x) return null;
  const { d } = x,
    farm = st.farmsteads.find((g) => g.house === i),
    missing = d.prereqs.filter((p) => !p.met),
    along = VB['sim/holding'].goesWith(st, played()).filter((k) => k !== played()),
    service = d.args.way === 'service';
  return {
    title: farm ? farm.name : 'Your new home',
    body:
      `<p class="u2-kidsay">${actIcon('home')}<span>${service ? 'You are promised a place here' : 'Your new home'}</span></p>` +
      (along.length && !service
        ? `<div class="u2-torpwho"><span>With you</span>${along.map((k) => faceButton(k)).join('')}</div>`
        : '') +
      (missing.length
        ? missing.map((p) => `<p class="u2-dwords">${esc(decWords(p))}.</p>`).join('')
        : `<div class="u2-row2"><button type="button" class="u2-chip go" data-hud="movein" data-id="${esc(decId(d))}">` +
          `${actIcon('home')} Move in</button></div>`),
  };
}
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
          : `Building ${TORP_STAGE[s.kind] || 'the house'}, stage ${p.open} of ${stages - 1}`,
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
      torpGrants(open),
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
// Where child id and the one asked for would live, a chip with its words on a tap; one that takes it away from home, but not to a farm of its
// own, is marked
function kidLives(id, args) {
  const x = VB['sim/childgoal'].matchHome(st, id, args);
  if (!x) return '';
  const farm = st.households[x.home].farmstead,
    name = x.torp !== null ? 'New farm' : Number.isInteger(farm) ? st.farmsteads[farm].name : '',
    words =
      x.torp !== null
        ? `They will live on the new farm promised to ${st.pawns[x.torp].given}`
        : x.stays
          ? `They will live here, at ${name}`
          : `${st.pawns[id].given} will leave home and live at ${name}`;
  return (
    `<span class="u2-kidlives${x.stays ? '' : ' away'}" title="${esc(words)}" aria-label="${esc(words)}">` +
    `${x.torp !== null ? goodIcon('torp') : actIcon('home')}<span>${esc(name)}</span></span>`
  );
}
// Its farm: the torp under way, or the grant; its match: the ones to ask for, or why none can be. One unfolds at a time.
function kidActs(id, me) {
  const hh = st.pawns[me] && st.households[st.pawns[me].household],
    p = st.pawns[id];
  if (!hh) return '';
  const own = kidChoices(id, me), // its heir, sent away, called home, its portion (page/ui2kid): of a child away or moved out too
    drawn = (chips, more, says) =>
      chips || says
        ? `<div class="u2-kid">${chips ? `<div class="u2-row2">${chips}</div>` : ''}${more}${says}</div>`
        : '';
  if (hh.holder !== me || p.household !== hh.id || !Sim.childrenOf(st, me).includes(id))
    return drawn(own.chips, own.more, own.says);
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
    // a farm it is still mending: no day set yet (sim/moving)
    const days = keep.lapses === null ? 0 : Math.max(1, Math.ceil((keep.lapses - st.t) / Sim.DAY)),
      when = days ? `in ${days} ${days === 1 ? 'day' : 'days'}` : 'once it is mended';
    says += row(
      actIcon('home'),
      `${p.given} means to move to ${VB['sim/moving'].leavesFor(st, id)} ${when}, unless you say no`,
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
            const q = st.pawns[d.args.partner];
            return (
              `<div class="u2-kidask"><button type="button" class="u2-kidwho" data-hud="faceof" data-pawn="${q.id}" ` +
              `aria-label="${esc(Sim.fullName(q))}">${faceImg(q.id, 'face') || actIcon('me')}` +
              `<span>${esc(q.given)} <small>${Math.floor(q.age)}</small></span></button>${kidLives(id, d.args)}` +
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
  // the goal: a farm of its own (page/ui2goal shows the way there in the alert column)
  if (!VB['sim/goal'].goalWhy(st, hh, st.farmsteads[hh.farmstead], `child/${id}`))
    chips += goalFlag(hh, `child/${id}`, 'Goal: a farm');
  return drawn(chips + own.chips, more + own.more, own.says + says);
}
// A pawn of another household whom a finished torp of the played head may be let to: offered in that one's own panel too (Kim, 2 Jan 2027)
function letActs(id, me) {
  if (Sim.childrenOf(st, me).includes(id)) return ''; // a child's panel has its grant (kidActs)
  const ds = decisionsNow(me).filter((d) => d.key === 'grant' && d.band === 'ready' && d.args.to === id);
  return ds.length
    ? `<div class="u2-kid"><div class="u2-row2"><button type="button" class="u2-chip" data-hud="kidgrant" data-id="${esc(decId(ds[0]))}">` +
        `${goodIcon('torp')} Let your new farm to ${esc(st.pawns[id].given)}</button></div></div>`
    : '';
}
// Another farm's unmarried pawn: the played one may ask for its hand, for itself or one it decides for (Kim, 1 Jan 2027; sim/table handsFor);
// the button unfolds whom for, each with where the two would live; an ask made says how long its answer may take.
function handActs(id, me) {
  const rows = askOnce(`hands${id}`, () => Sim.handsFor(st, me, id)),
    open = rows.filter((r) => !r.offer && r.no === null),
    name = (x) => (x === me ? 'yourself' : st.pawns[x].given),
    say = (words) => `<p class="u2-kidsay">${goodIcon('courting')}<span>${esc(words)}</span></p>`;
  if (!rows.length) return '';
  const says = rows
    .filter((r) => r.offer)
    .map((r) => {
      const days = Math.max(1, Math.ceil((r.offer.due - st.t) / Sim.DAY)),
        mine = r.offer.answers.some((a) => a.by === me && a.yes === null);
      return say(
        `Asked for ${name(r.for)}: ${mine ? 'your' : 'an'} answer within ${days} ${days === 1 ? 'day' : 'days'}`,
      );
    })
    .join('');
  if (!open.length) {
    const why = rows.some((r) => r.no === 'fed')
      ? 'Too hungry at home to ask for a hand now'
      : 'No match can be asked for now';
    return `<div class="u2-kid">${says || say(why)}</div>`;
  }
  const on = ui.kidAct === 'hand';
  return (
    `<div class="u2-kid"><div class="u2-row2"><button type="button" class="u2-chip" data-hud="kidact" data-k="hand" data-pawn="${id}" ` +
    `aria-expanded="${on}">${goodIcon('courting')} Ask for the hand</button></div>` +
    (on
      ? '<div class="u2-kidasks">' +
        open
          .map((r) => {
            const p = st.pawns[r.for];
            return (
              `<div class="u2-kidask"><button type="button" class="u2-kidwho" data-hud="faceof" data-pawn="${p.id}" ` +
              `aria-label="${esc(Sim.fullName(p))}">${faceImg(p.id, 'face') || actIcon('me')}` +
              `<span>For ${esc(name(p.id))} <small>${Math.floor(p.age)}</small></span></button>` +
              `${kidLives(p.id, { for: p.id, partner: id })}` +
              `<button type="button" class="u2-dgo" data-hud="handask" data-for="${p.id}" data-pawn="${id}" ` +
              `aria-label="Ask for ${esc(name(p.id))}">Ask</button></div>`
            );
          })
          .join('') +
        '</div>'
      : '') +
    `${says}</div>`
  );
}
// A farmstead begun on tile `site`, for whom the card names, if any; `rung` 'timber': it starts as a farmhouse
function torpBegin(site, rung) {
  const id = played(),
    r = Sim.command(st, {
      actor: id,
      verb: 'project',
      target: st.pawns[id].household,
      args: { what: 'heirFarm', site, ...(ui.torpFor === null ? {} : { heir: ui.torpFor }), ...(rung ? { rung } : {}) },
      source: 'player',
    });
  sayResult(r, 'The farmstead is begun.');
  return r;
}
const decNow = (key) => Sim.decisions(st, played()).find((d) => decId(d) === key);
Object.assign(UI_CLICKS, {
  torpfor: (d) => {
    ui.torpFor = d.pawn === '' ? null : +d.pawn;
  },
  torpshow: (d) => {
    u2Fold(null);
    ui.at = +d.tile;
    centreOn(ui.at);
    redraw('all');
  },
  torpsite: (d) => {
    u2Fold(null);
    torpPick(d.pawn === '' ? undefined : +d.pawn);
  },
  kidact: (d) => {
    ui.kidAct = ui.kidAct === d.k ? null : d.k;
    redraw('facep', 'marks');
  },
  movein: (d, b, id) => {
    const x = decNow(d.id),
      r = x
        ? Sim.command(st, { actor: id, verb: 'choose', args: { key: x.key, args: x.args }, source: 'player' })
        : 'it is no longer open';
    sayResult(r, 'You have moved in.');
    redraw('all');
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
    redraw('facep', 'marks');
  },
  // the table opened on an ask the Decisions' list need not show: page/ui2table takes its key and arguments alone
  handask: (d, b, me) => {
    const args = { for: +d.for, partner: +d.pawn };
    if (!Sim.askTable(st, me, args)) return sayResult('it is no longer open', '');
    ui.kidAct = null;
    openTable({ ask: { key: 'ask', args } });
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
