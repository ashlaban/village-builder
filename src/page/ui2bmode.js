// @sys page/ui2bmode: the build mode (Kim, 1 Dec): no build panel; mode settings on the lower edge; a tile tap opens its construction ring
// ======== the build mode (Kim's playtest of solo, 1 Dec 2026) ========
// Build is a mode of the map, not a sheet. While it is on, the lower edge between the two corners holds the mode's settings, square
// buttons: where new work goes in the queue (its front or its back), the role the player acts in (pawn, head of the household, head of
// the village: only the roles the played pawn holds), and who is to do it (a short list of pawns with checkboxes; the ones who cannot
// greyed). A tap on a tile opens its construction ring, the act ring's shape (page/ui2place) with the buildings that can stand there as
// its acts, each with its days of work on it at once; the first tap unfolds what it takes and gives, the second puts it in the plan.
// Page state only, never saved: ui.bmode (the mode on), ui.bq ('back' | 'front'), ui.brole, ui.bwho (pawn ids), ui.bfold (the
// setting unfolded: 'role' | 'who' | null).
// The role decides what can be built (Kim, 1 Dec): the household's buildings (the farmstead, the yard) as its head; nothing yet as a pawn
// alone; the village's green as the village's head (in a village of two or more households, Kim 2 Dec). Who: a pawn acting alone does
// its own work; the head names the hands for it, all ticked (sim/controller's `hand`, VB-2090), who work it together.
function buildMode() {
  buildPick(null);
  ui.bmode = true;
  ui.tab = null;
  ui.msg = ui.binfo = ui.yard = null;
  ui.at = -1;
  ui.panel = null;
  if (!ui.bq) ui.bq = 'back';
  redraw('sheet', 'marks', 'modes');
}
const BROLES = [
  { k: 'pawn', name: 'Pawn', icon: () => actIcon('me') },
  { k: 'household', name: 'Head of household', icon: () => actIcon('home') },
  { k: 'village', name: 'Head of village', icon: () => actIcon('village') },
];
// The roles the played pawn holds: always its own; the household's head when it holds it; the village's when it is its alderman.
function bRoles() {
  const { id, hh, f } = playedHouse(),
    v = f && f.village !== undefined && f.village !== null ? st.villages[f.village] : null;
  return BROLES.filter(
    (r) =>
      r.k === 'pawn' ||
      (r.k === 'household' && hh && hh.holder === id) ||
      (r.k === 'village' && v && v.alderman === id),
  );
}
// Who may be given the work: the household's living members; one cannot when the role is the pawn's own (a pawn plans its own work)
// or when a child. [{id, ok}]
// The role acted in: the one chosen, else the household's head where it is held (the solo settler's), else the pawn's own.
function bRole() {
  const roles = bRoles();
  return (roles.find((r) => r.k === ui.brole) || roles.find((r) => r.k === 'household') || roles[0]).k;
}
function bPawns() {
  const { id, hh } = playedHouse(),
    role = bRole(),
    workAge = VB['sim/ages'].AGES.youth,
    ids = hh ? (hh.members || []).filter((m) => st.pawns[m] && st.pawns[m].alive) : [id];
  if (!ids.includes(id)) ids.unshift(id);
  return ids.map((m) => ({ id: m, ok: m === id || (role === 'household' && st.pawns[m].age >= workAge) }));
}
function bWho() {
  const ok = new Set(
      bPawns()
        .filter((p) => p.ok)
        .map((p) => p.id),
    ),
    who = (ui.bwho || [played()]).filter((m) => ok.has(m));
  return who.length ? who : [played()];
}
function renderMsets() {
  const on = u2ModeNow() === 'build' && !ui.place;
  u2.msets.hidden = !on;
  if (!on) return;
  const roles = bRoles(),
    role = roles.find((r) => r.k === bRole()),
    pawns = bPawns(),
    who = bWho(),
    front = ui.bq === 'front',
    news = role.k === 'household' && !campOf(playedHouse().f),
    hall = news && courtNext(),
    key = `${front}|${role.k}|${roles.length}|${who.join()}|${pawns.map((p) => p.id + (p.ok ? '' : 'x')).join()}|${ui.bfold}|${news}|${hall}`;
  if (u2.msets.dataset.key === key) return;
  u2.msets.dataset.key = key;
  const sq = (k, icon, say, more = '') =>
    `<button type="button" class="u2-corner u2-mset" data-bset="${k}" aria-label="${esc(say)}" title="${esc(say)}"${more}>${icon}</button>`;
  let h = sq(
    'queue',
    actIcon(front ? 'qfront' : 'qback'),
    front ? 'New work: to the front of the queue' : 'New work: to the back of the queue',
  );
  // the role: its icon; the roles held unfold above it, one only when there is a choice
  h +=
    '<div class="u2-cornerwrap">' +
    sq('role', role.icon(), `Acting as: ${role.name.toLowerCase()}`, ` aria-expanded="${ui.bfold === 'role'}"`);
  if (ui.bfold === 'role')
    h +=
      '<div class="u2-fold up u2-bfold" role="group" aria-label="Acting as">' +
      roles
        .map(
          (r) =>
            `<button type="button" data-brole="${r.k}" aria-pressed="${r.k === role.k}"><span>${esc(r.name)}</span><b>${r.icon()}</b></button>`,
        )
        .join('') +
      '</div>';
  h += '</div>';
  // who: the people icon and how many are given it; the pawns unfold above it with their checkboxes
  h +=
    '<div class="u2-cornerwrap">' +
    sq(
      'who',
      `${ICON.people}<span class="u2-badge n">${who.length}</span>`,
      `Done by: ${who.map((m) => st.pawns[m].given).join(', ')}`,
      ` aria-expanded="${ui.bfold === 'who'}"`,
    );
  if (ui.bfold === 'who')
    h +=
      '<div class="u2-abody u2-bwho" role="group" aria-label="Done by"><ul>' +
      pawns
        .map((p) => {
          const P = st.pawns[p.id],
            on = who.includes(p.id);
          return (
            `<li><button type="button" data-bwho="${p.id}" role="checkbox" aria-checked="${on}"${p.ok ? '' : ' disabled'}>` +
            `<i class="u2-check">${on ? actIcon('vok') : ''}</i><b>${esc(P.given)}</b><small>${P.age}</small></button></li>`
          );
        })
        .join('') +
      '</ul></div>';
  h += '</div>';
  // what is built on a hex of its own, the household head's to choose: a new farm site for a child (page/ui2torp), and a great house once
  // a farmhouse stands (page/ui2court); the two under one button, so that the row keeps its size on a phone
  if (news && !hall) h += sq('torp', goodIcon('torp'), 'New farm site for a child (torp)');
  else if (news)
    h +=
      '<div class="u2-cornerwrap">' +
      sq('new', actIcon('plus'), 'Build on new land', ` aria-expanded="${ui.bfold === 'new'}"`) +
      (ui.bfold === 'new'
        ? '<div class="u2-fold up u2-bfold end" role="group" aria-label="Build on new land">' +
          `<button type="button" data-bset="hall"><span>${COURT_PICK.name}</span><b>${COURT_PICK.icon()}</b></button>` +
          `<button type="button" data-bset="torp"><span>Farm for a child</span><b>${goodIcon('torp')}</b></button></div>`
        : '') +
      '</div>';
  u2.msets.innerHTML = h;
}
// ---- the construction ring: what can be built at tile i (page/ui2place PlaceView) ----
function buildView(i, hh, f) {
  const pawn = st.player.pawn,
    acts = [],
    facts = [],
    days = (h) => (h ? fmtWork(h, 'short') : '');
  const title = i === f.house ? f.name : VB['world/biomes'].BIOMES[w.biome[i]].name;
  const head = bRole() === 'household'; // the household's buildings are its head's to order
  // the farmstead, while there is a camp: on any tile that takes it
  const E = Sim.buildMenu(st, pawn).find((e) => e.what === 'farmstead');
  if (head && E && E.ok && Sim.placeWhy(st, pawn, 'farmstead', i) === null) {
    const h = Math.max(E.work || 0, E.hours || 0);
    acts.push(
      act({ hud: 'bput', what: 'farmstead', tile: i }, BUILD_WHAT.farmstead.icon(), 'Farmstead', {
        say: BUILD_WHAT.farmstead.here,
        go: true,
        plan: true,
        days: days(h),
        recipe: { ...buildRecipe({ hours: h, timber: E.timber }, BUILD_WHAT.farmstead.icon()), ...tripLegs(i) },
      }),
    );
  }
  // at the farmstead once it stands: the yard's buildings that can be built now (the house's next size, its foundation, outbuildings)
  const FV = head && i === f.house && !campOf(f) ? Sim.farmView(st, f.id, pawn) : null;
  if (FV)
    for (const x of yardEntries(FV)) {
      const s = yardState(x);
      if (s !== 'can') continue;
      const L = ladderOf(x.what);
      acts.push(
        act({ hud: 'bup', kind: x.kind, what: x.what }, L.icon(), L.name, {
          say: `Build the ${L.name.toLowerCase()}`,
          go: !acts.length,
          plan: true,
          days: days(x.e.needs && x.e.needs.hours),
          recipe: buildRecipe(x.e.needs, L.icon()),
        }),
      );
    }
  // a bridge or a church for the village (page/ui2work): chosen at the farm and placed on the land, or here if this tile would take one
  if (FV) acts.push(...giftPicks(f));
  const gift = head && i !== f.house && !campOf(f) ? giftAt(i, pawn, hh) : null;
  if (gift && gift.what && gift.why === null) {
    const may = VB['sim/works'].worksAt(st, hh, i);
    for (const what of may) acts.push(giftAct(what, i, hh, !acts.length));
    if (may.length === 1) facts.push(...giftFacts(gift.what, i, f));
  }
  // a great house, on a hex beside the yard (page/ui2court)
  if (head && courtNext() && courtChoices().has(i)) {
    const c = courtView(i);
    acts.push(...c.acts);
    facts.push(...c.facts);
  }
  // the village's green, as its head (Kim, 2 Dec): on a tile where it may lie, in a village of two or more households with none yet
  if (bRole() === 'village' && Sim.greenWhy(st, pawn, i) === null)
    acts.push(
      act({ hud: 'bgreen', tile: i }, actIcon('green'), 'Village green', {
        say: 'Clear the village green here',
        go: !acts.length,
        days: days(VB['sim/rules'].BUILD.greenHours),
      }),
    );
  // its well, ordered on the green by the village's head once the green is cleared (Kim, 2 Dec: digWell; nothing automatic for a player)
  const v = bRole() === 'village' ? st.villages[playedHouse().f.village] : null;
  if (v && v.center === i && Sim.wellWhy(st, pawn) === null)
    acts.push(
      act({ hud: 'bwell' }, actIcon('water'), 'Village well', {
        say: 'Dig the village well on the green',
        go: !acts.length,
      }),
    );
  if (!acts.length)
    facts.push({
      k: 'none',
      icon: actIcon('no'),
      n: '',
      cls: 'v2',
      label: 'Nothing to build here',
      why: gift && gift.what ? `No ${giftOf(gift.what).name.toLowerCase()} here: ${plainWords(gift.why)}.` : '',
    });
  return { name: title, body: '', facts, acts };
}
// What the build mode's settings add to a plan's task: its place in the queue, and the hands the head names: every pawn ticked, who work
// it together (Kim, 2 Dec).
function bAt() {
  const who = bWho(),
    hand = bRole() === 'household' ? { hand: who.length === 1 ? who[0] : who } : {};
  return { ...(ui.bq === 'front' ? { at: 0 } : {}), ...hand };
}
Object.assign(UI_CLICKS, {
  bwell: () => {
    const { f } = playedHouse(),
      r = Sim.command(st, { actor: st.player.pawn, verb: 'digWell', target: f.village, args: {}, source: 'player' });
    sayResult(r, 'The village well is ordered.');
    if (r === true) ui.at = -1;
  },
  bgreen: (d) => {
    const { f } = playedHouse(),
      r = Sim.command(st, {
        actor: st.player.pawn,
        verb: 'layOut',
        target: f.village,
        args: { what: 'found', tile: +d.tile },
        source: 'player',
      });
    sayResult(r, 'The village green is laid out.');
    if (r === true) ui.at = -1;
  },
  bput: (d) => {
    const r = Sim.plan(st, st.player.pawn, 'add', { [d.what]: +d.tile, ...bAt() });
    sayResult(r, `Added to the plan: the ${BUILD_WHAT[d.what].name.toLowerCase()}.`);
    if (r === true) ui.at = -1;
  },
  bup: (d) => {
    const { f } = playedHouse(),
      args = buildArgs(d.kind, d.what, f.house),
      r = Sim.plan(st, st.player.pawn, 'add', { ...args, ...bAt() });
    sayResult(r, `Added to the plan: the ${ladderOf(d.what).name.toLowerCase()}.`);
    if (r === true) ui.at = -1;
  },
});
u2.msets.addEventListener('click', (e) => {
  const s = e.target.closest('[data-bset]'),
    r = e.target.closest('[data-brole]'),
    p = e.target.closest('[data-bwho]');
  if (s && s.dataset.bset === 'torp') return void torpPick();
  if (s && s.dataset.bset === 'hall') {
    ui.bfold = null;
    buildPick('court');
    return void redraw('all');
  }
  if (s && s.dataset.bset === 'queue') ui.bq = ui.bq === 'front' ? 'back' : 'front';
  else if (s) ui.bfold = ui.bfold === s.dataset.bset ? null : s.dataset.bset;
  else if (r) {
    ui.brole = r.dataset.brole;
    ui.bfold = null;
  } else if (p) {
    const id = +p.dataset.bwho,
      who = bWho();
    ui.bwho = who.includes(id) ? who.filter((m) => m !== id) : [...who, id];
  } else return;
  u2.msets.dataset.key = '';
  renderMsets();
});
