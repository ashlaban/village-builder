// @sys page/ui2hud: the new interface in play: the year's ribbon with its windows and the nearest deadline, the settler's card and the stores, and the clicks
// ======== the played settler's year, day and stores ========
// All of it reads st and acts through Sim: the head's verbs (Sim.head: project, target, order), the queue (Sim.queue, unqueue,
// setAuto). ui is the page's own state of the new interface, never saved; every field is declared here, null when nothing is open.
// The `…info` fields are the open chip of a surface (its words unfolded, page/ui2land factChips): one each, so that a tap on one surface
// does not fold another's.
const ui = {
  // ---- what is open ----
  /** @type {string | null} the tab chosen in the mode list (page/ui2modes) */
  tab: null,
  /** @type {{text: string, bad?: boolean, goal?: string} | null} the answer to the last act, or why it was refused */
  msg: null,
  /** the tile whose panel and ring are open, or -1 */
  at: -1,
  /** @type {string | null} the reckoning open in the farmstead's tabs (page/ui2anchor rkNum): the number's key */
  rk: null,
  /** a tile's panel shows the engine's data of the tile behind a bug in its bar (the debug menu's tick; page/ui2place engineFact) */
  engine: false,
  /** @type {{kind: 'stores' | 'farm' | 'green' | 'occ' | 'market' | 'want' | 'isle' | 'note' | 'hall' | 'crop', tile: number, over: string | null,
   *   down?: boolean, sided?: boolean, id?: number, good?: string | null, more?: number, rows?: number} | null}
   * the panel anchored in the world (page/ui2anchor); the market's lists show `rows` goods at a time (0: as many as it may), `more` the taps for the next */
  panel: null,
  /** @type {string | null} the good the Wanted lens shows (page/ui2want), null until one is chosen */
  want: null,
  /** @type {number | null} the pawn the portrait shows (null: the played one) */
  face: null,
  /** @type {string | null} what is being placed on the map (page/ui2build) */
  place: null,
  // ---- the crop planning mode (page/ui2cropplan) ----
  /** @type {{year: number, total: boolean, brush: string | null, open: boolean, sel: number, sure: boolean, past: CropsPast[], at: number,
   *   season: number | null, say: {text: string, until: number} | null, hit: number} | null} on: the year shown (or the farm's total), the crop held, its crops
   *   unfolded, the field picked (and its bin tapped once), what an undo lays again, the shown year that is of, what is said, the field just painted;
   *   season: the one new fields are cleared in (page/ui2cropplan cropSeasons), null until picked */
  crops: null,
  // ---- who goes where (page/ui2who) ----
  /** @type {{held: number, sel: string | null, off: number, at: number, week: number, day: number,
   *   past: {tasks?: object[], pieces?: any[], pick?: number, kind?: string, site?: number}[][],
   *   say: {text: string, until: number} | null, drag: {k: string, m: number, el: HTMLElement, id: number, x: number, y: number, on: boolean} | null,
   *   let: boolean} | null} on: the person held, the work picked (its task) and off whose row, the tile whose works are listed, the week and
   *   the day shown, what an undo lays again (a list an act), what is said, the bar held, and one just let go */
  who: null,
  // ---- the animal planning mode (page/ui2herd) ----
  /** @type {{view: string, year: number, total: boolean, tool: boolean, sel: number, past: HerdPast[], at: number,
   *   say: {text: string, until: number} | null, hit: number, swipe: HerdSwipe | null} | null} on: the view, hay or grass; as the crops' (the tool: the
   *   scythe held), and the cells of the herd a finger goes over */
  herd: null,
  // ---- the build menu (page/ui2tray) ----
  bmode: false, // the build mode on
  /** @type {string | null} the part of the tray shown, null when it is folded */
  tray: 'main',
  /** @type {string | null} what is chosen in it, its card open */
  tpick: null,
  site: -1, // the hex tapped for it
  thex: -1, // the hex tapped with nothing chosen: the tray shows what can be built there
  /** @type {string | null} */ tinfo: null, // the card's open chip
  twho: false, // the card's list of who does it, unfolded
  /** @type {'back' | 'front'} where new work goes in the queue */
  bq: 'back',
  /** @type {number[] | null} who is to do it (null: the played pawn) */
  bwho: null,
  /** @type {string | null} the role the plan strip's lanes are for */
  brole: null,
  /** @type {number | null} the child a farmstead is for, or null for anyone (page/ui2torp) */
  torpFor: null,
  /** @type {string | null} the overlay on before its sites were chosen */
  torpLens: null,
  /** @type {{tile: number, chain: string} | null} the window's act opened this tile's panel (yearGo), its chain shown first */
  goAt: null,
  /** @type {{mark: string, tile: number} | null} the mark tapped for the open panel (a pin, the gauges) */
  band: null,
  // ---- the ring of acts round the open tile (page/ui2place) ----
  /** @type {string | null} the unfolded group of acts (its key, page/ui2place RING_GROUPS) */
  ring: null,
  /** @type {string | null} the act unfolded by a first tap (its strip of walk, takes, gives, carry) */
  ract: null,
  carryOpen: false, // the shortcuts of where a load goes
  /** @type {string | null} where a load goes: 'home' only, for now */
  carryTo: null,
  rcalc: false, // the unfolded act's reckoning by hand, cart and ox cart
  /** @type {{tile: number, keys: string[]} | null} the open ring's order, kept while its tile stays open (ringSteady) */
  ringOrder: null,
  /** @type {{tile: number, n: number} | null} the amount on a forest's Fell */
  fellAt: null,
  /** @type {number | null} the amount Fell offers next, the one last chosen */
  fellN: null,
  /** @type {number | null} the timber chosen on Cut firewood's number; null: all there is to cut */
  cutN: null,
  /** @type {{of: string, tile: number, n: number} | null} the trips chosen on a Fish or Hunt number (page/ui2wood) */
  tripAt: null,
  /** @type {Record<string, number>} the trips Fish and Hunt offer next, the ones last chosen */
  tripN: {},
  /** @type {{tile: number, n: number} | null} the rations on Give's number at another farm's house (page/ui2give) */
  giveAt: null,
  borrowAt: null, // the rations Borrow asks at a tile: {tile, n} (page/ui2give borrowView)
  lendAt: null, // the units Lend offers at a tile: {tile, n} (page/ui2give goodLoanView)
  loanList: null, // the Obligations tab's list open: 'borrow' or 'lend' (page/ui2pawn loanButtons)
  loanPick: null, // a line of that list taken: {side, tile, good, n}, the act its tile's ring offers (page/ui2give borrowView, lendView)
  /** @type {{cut: Record<string, number>} | null} the cull's panel open on the house, how many of each kind go (page/ui2cull) */
  cull: null,
  /** @type {{what: string, n: number, who: number | null, melt?: boolean, crew?: boolean} | null} the forge's panel open on the house (page/ui2forge) */
  forge: null,
  /** @type {{tile: number, side: string, pick: string | null, n: number, rent: number, years: number} | null}
   *  the trade in animals placed out, open at another farm (page/ui2keeper) */
  keeper: null,
  /** the Trade tab and its round (page/ui2sell)
   * @type {{view: string, good: string | null, buyer: number | null, first: number | null, pay: Record<string, string>,
   *   who: number | null, said: boolean, fit: number}} */
  sell: { view: 'orders', good: null, buyer: null, first: null, pay: {}, who: null, said: false, fit: 0 },
  board: 'work', // the notice board's tab open: 'work', 'buy' or 'sell' (page/ui2notice)
  // ---- the plan bar (page/ui2plan, ui2day) ----
  /** @type {string | null} the open card of the plan bar */
  pc: null,
  /** @type {{from: number, to: number, worse: object[], lay?: object[]} | null} a move of a task that made others late, shown before it is
   *  kept (lay: a crop's fields moved together, page/ui2crop) */
  pmove: null,
  /** @type {string | null} the field picked in the card of a crop's bar in the strip, by its pin's id (page/ui2crop) */
  lfield: null,
  /** @type {{h: number | null, snip: number | null, at: number | null} | null} the card of a crop's bar in Edit (page/ui2edit) */
  ledit: null,
  /** @type {{id: string, field: boolean} | null} the task whose bar the strip's card goes on to at the next draw (page/ui2crop laneFound) */
  lseek: null,
  /** @type {{from: number, until: number} | null} the sleeping hours last set, to switch them back on */
  sleepWas: null,
  /** the Projects panel (page/ui2proj): open or not, the row unfolded, the project shown on the map with the panel folded, the rows' order
   *  since it was opened, and what the next draw scrolls to: 'now' as it opens, 'row' the row just unfolded;
   *  the bar held, what a move did (page/ui2projdrag), and whether the last touch let a bar go;
   *  what can be added shown, and the work whose place is being chosen, with the tiles that take it (page/ui2projadd)
   * @type {{on: boolean, sel: string | null, shown: {key: string, tiles: number[]} | null, order: string[] | null, to: 'now' | 'row' | null,
   *   held: ProjHeld | null, said: ProjSaid | null, let: boolean, adding: boolean, pick: {k: string, tiles: Set<number>, map?: boolean} | null}} */
  proj: {
    on: false,
    sel: null,
    shown: null,
    order: null,
    to: null,
    held: null,
    said: null,
    let: false,
    adding: false,
    pick: null,
  },
  // ---- the open chip of each surface ----
  /** @type {string | null} */ cinfo: null, // a tile's panel
  /** @type {string | null} */ dinfo: null, // the Yield overlay's ditch hint unfolded: its tile (page/yields)
  /** @type {string | null} */ ainfo: null, // the anchored panel
  /** @type {string | null} */ finfo: null, // the portrait's panel
  repay: null, // the Obligations tab's repayment being chosen: {id (the loan), n} (page/ui2pawn faceDebts)
  oweAsk: null, // the Obligations tab's act asked once more: {act ('forgive' or 'notice'), r (the household), at ('all' or a debt)}
  oweEach: null, // the household whose debts are listed one by one there (page/ui2pawn owedMore)
  /** @type {{ r: number | string, text: string } | null} */ oweSaid: null, // the answer there of the household asked for a field, or of
  // the one offered an empty farm (r its row: the household, or 'let-' and the farm)
  letAll: false, // every landless adult listed under an empty farm there, not the first few
  oweActs: 0, // the acts done on that list, so that it is drawn anew while the game is paused
  ftab: 'sum', // the tab open on the portrait's panel (page/ui2pawn): Summary, where it opens
  /** @type {'faith' | 'culture'} the one shown on the panel beside it (page/ui2ways) */
  ways: 'faith',
  wtab: { faith: 'beliefs', culture: 'customs' }, // and the open tab of each
  /** @type {string | null} */ pinfo: null, // the plan bar
  /** @type {string | null} */ yinfo: null, // the season's line, or an alert of the column ('alert-' and its key)
  /** @type {Map<string, number>} when each alert now shown first showed, in order (page/ui2alerts alertOrder) */
  alertSeen: new Map(),
  alertSeq: 0,
  /** @type {{k: string, until: number, said: string} | null} what came of an answer to a proposal, while its line is out (page/ui2offer) */
  slip: null,
  /** @type {Map<string, number>} an event alert's ms of running play on screen (page/ui2alerts alertTick, ALERT_SHOW) */
  alertAge: new Map(),
  /** @type {Set<string>} the event alerts dismissed */
  alertGone: new Set(),
  /** @type {Set<string>} the Decisions seen ready (the list opened while they were: page/ui2dec), whose alert has left */
  decSeen: new Set(),
  torpSeen: new Set(), // the torps' alerts answered (page/ui2conds): a finished one's plan, `kid` and the child for one of 14
  // ---- read off the state and kept between frames ----
  buildCall: false, // something can be built that is called for: the mode button's mark (page/ui2modes)
  // the marks on the land, for a tap (task: a plan pin's task, its index in the plan)
  /** @type {{mark: string, tile: number, cls: string, html: string, why: string, task?: number}[] | null} */
  pins: null,
  tapAt: 0, // when the last tap opened something: a second tap that soon presses nothing in it
  /** @type {string | null} the pin whose badge is explained, above it (page/ui2land badgeMark) */
  badge: null,
  /** @type {{t: number, k: 'tile' | 'grp' | 'unf'} | null} what last opened on a tile's ring, and when: it animates in (page/ui2place) */
  pop: null,
  /** @type {{st: object, key: string, tile: number} | null} the nearest site for a field or a meadow (page/ui2land nearestSite) */
  near: null,
  /** @type {object | null} the household's sites, reckoned once an hour (farmSites) */
  sites: null,
  /** @type {{key: string, set: Set<number>} | null} the tiles that can take what is being placed (page/ui2build) */
  placeTiles: null,
  /** no hex in view takes what is placed (page/ui2build markPlaces) */
  placeNone: false,
  /** @type {{key: string, tile: number, d: number} | null} the wood nearest the farm, kept by its key (page/ui2wood) */
  woodNear: null,
  /** @type {Map<number, number> | null} tile -> the most its stooks held this year (harvestNews) */
  sheaves: null,
  /** @type {string | null} */ aheadHTML: null, // the lane ahead as last written
};
const playedHouse = () => {
  const id = played(),
    hh = id >= 0 && st.pawns[id].household !== null ? st.households[st.pawns[id].household] : null,
    f = hh && hh.farmstead !== null ? st.farmsteads[hh.farmstead] : null;
  return { id, hh, f };
};
// The year's windows for this farm, in days of the year: sowing (the spring crops it holds seed of), haymaking, and each sown field's
// ripening; and the nearest deadline in words, with how pressing it is (0 calm, 1 soon, 2 now).
function seasonView(hh, f) {
  const CROPS = VB['sim/crops'].CROPS,
    c = Sim.cal(st.t),
    S = Sim.SEASON_DAYS,
    spring = Object.keys(hh.grain || {}).filter(
      (k) => CROPS[k] && CROPS[k].sow && CROPS[k].sow[0] === 0 && !CROPS[k].fallow,
    ),
    sow = spring.length ? [0, Math.max(...spring.map((k) => CROPS[k].sow[2]))] : null,
    hay = [S, 2 * S + 2],
    fields = f ? f.fields : [],
    sown = fields.filter((x) => ['sown', 'growing', 'ripe', 'stooks'].includes(x.stage)).length,
    ripe = fields
      .filter((x) => x.stage === 'sown' || x.stage === 'growing')
      .map((x) => VB['sim/weather'].ripeExpected(st.w, x) % Sim.YEAR_DAYS); // by its tile's degree-days (sim/weather)
  // the line's words, behind a tap; its first view the window's glyph and the game days left (chips: page/ui2land factChips)
  let line,
    press,
    win = null,
    chips = [];
  const left = (icon, n, label) => ({ icon, n: String(n), label, unit: n === 1 ? 'day' : 'days' }); // game days, the label says
  const news = f ? harvestNews(f) : null;
  if (news) {
    line = news.line;
    press = news.lost ? 2 : 1;
    chips = [{ icon: news.icon, n: news.n, label: news.line }];
  } else if (buildCalls(f)) {
    line = 'Nothing is built yet: the build button places your farmstead';
    press = 1;
    chips = [{ icon: actIcon('build'), n: '!', label: 'Build the farmstead' }];
  } else if (sow && c.doy <= sow[1] && sown < Math.max(1, fields.length)) {
    // the days left as a field's pin counts them (Kim: the two disagreed): the nearest sowing a field waits for unplanned,
    // else the last spring sowing's end, today included
    const gap = planGapsShown().find((g) => g.goal === 'plant'),
      n = gap ? gap.days : sow[1] - c.doy + 1,
      by = gap ? Sim.cal(gap.deadline.t).sday + 1 : sow[1] + 1;
    line = fields.length
      ? `Sow by spring day ${by}: ${fmtDays(n)} left, ${sown} of ${plural(fields.length, 'field')} sown`
      : `Sowing closes after spring day ${sow[1] + 1}: ${fmtDays(n)} left, and no field is broken yet`;
    press = n <= 3 ? 2 : 1;
    win = 'plant';
    chips = [
      left(actIcon('sow'), n, `Sowing: ${fmtDays(n)} left`),
      fields.length
        ? { icon: goodIcon('field'), n: `${sown}/${fields.length}`, label: `${sown} of ${fields.length} sown` }
        : { icon: `<span class="gap">${goodIcon('field')}</span>`, n: '', label: 'No field yet' },
    ];
  } else if (c.doy < hay[0]) {
    line = `Haymaking opens in ${fmtDays(hay[0] - c.doy)}`;
    press = 0;
    chips = [left(actIcon('wait') + actIcon('hay'), hay[0] - c.doy, line)];
  } else if (c.doy <= hay[1]) {
    const n = hay[1] - c.doy + 1;
    line = `Haymaking: ${fmtDays(n)} left to mow`;
    press = n <= 3 ? 2 : 1;
    win = 'hay';
    chips = [left(actIcon('hay'), n, line)];
  } else if (c.season < 3) {
    const out = fields.some((x) => ['sown', 'growing', 'ripe', 'stooks'].includes(x.stage)); // a crop still on its field
    line = `Winter in ${fmtDays(3 * S - c.doy)}${out ? ': bring in the harvest and the wood' : ''}`;
    press = 3 * S - c.doy <= 4 ? 1 : 0;
    win = 'harvest';
    chips = [left(goodIcon('cold'), 3 * S - c.doy, `Winter in ${fmtDays(3 * S - c.doy)}`)];
  } else {
    line = `Winter: ${fmtDays(4 * S - c.doy)} to spring`;
    press = 0;
    chips = [left(seasonIcon(0), 4 * S - c.doy, line)];
  }
  const go = win && f ? yearGo(win, hh, f) : null;
  return { c, sow, hay, ripe, line, press: go ? Math.max(1, press) : press, chips, go }; // a window with an act to take is at least soon
}
// What the year's crop came to, for HARVEST_NEWS game days after (the playtest of 30 Nov: grain fell after a harvest and nothing said
// why): the played pawn's harvest task just ended with its sheaves in, and how much came home (the most the field's stooks held, watched
// here: page state, never st). {line, icon, n, lost}, or null. A crop lost is the top bar's problem alert (page/ui2alerts).
const HARVEST_NEWS = 3;
function harvestNews(f) {
  const seen = ui.sheaves || (ui.sheaves = new Map()),
    since = st.t - HARVEST_NEWS * Sim.DAY;
  for (const fd of f.fields)
    if (fd.stage === 'stooks') seen.set(fd.tile, Math.max(seen.get(fd.tile) || 0, fd.held || 0));
  // a crop lost is the top bar's problem alert now (page/ui2alerts), not the season line's news
  const P = Sim.planView(st, st.player.pawn),
    last = P && P.last;
  if (!last || last.kind !== 'harvest' || last.t < since || last.which !== 'in') return null;
  const n = Math.round(seen.get(last.site) || 0);
  return {
    line: n > 0 ? `Harvest in: ${n} rations of grain home` : 'Harvest in',
    icon: goodIcon('grain'),
    n: n > 0 ? `+${n}` : '✓',
    lost: false,
  };
}
// The window's act (the playtest of 27 Nov: a window with no way to it): the tile the window's work is best begun at, for a chain of
// work the plan does not hold yet: a pressing gap of the plan (Sim.planGaps), else the farm's own field or meadow, else the tile the
// head marked for the next one, else the nearest the head's own check takes. {chain, tile}, or null with the work already planned or
// nowhere to do it. A tap flies there and opens the tile's card, where the chain's button adds it.
function yearGo(chain, hh, f) {
  const P = planNow();
  if (!P || P.tasks.some((t) => t.kind === chain)) return null;
  const g = planGapsShown().find((x) => x.goal === chain);
  if (g) return { chain, tile: g.tile };
  if (chain === 'harvest') return null;
  // a meadow still standing in grass, not one mown already (the playtest of 2 Dec: Make hay flew to a mown meadow)
  const own =
    chain === 'plant' ? f.fields.find((x) => x.stage === 'stubble') : f.meadows.find((m) => m.stage === 'grass');
  if (own) return { chain, tile: own.tile };
  const V = Sim.headView(st, hh.id),
    marked = chain === 'plant' ? V.tiles.field : V.tiles.meadow;
  if (Number.isInteger(marked) && marked >= 0) return { chain, tile: marked };
  const near = nearestSite(chain === 'plant' ? 'field' : 'meadow', hh);
  return near < 0 ? null : { chain, tile: near };
}
const YEAR_GO = { plant: 'Plant', hay: 'Make hay', harvest: 'Harvest', carryhome: 'Carry home' };
// The alert column's height: from under the portrait to above the plan strip (or the bottom corners), in steps of 10 px
function alertRoom() {
  const top = u2.facewrap.getBoundingClientRect().top + 62,
    d = u2.dock.getBoundingClientRect(),
    foot = !u2.dock.hidden && d.height > 0 ? d.top : u2.bottom.getBoundingClientRect().top;
  return Math.max(0, Math.floor((foot - 10 - top) / 10) * 10);
}
function renderYear() {
  const { hh, f } = playedHouse();
  if (!hh || !needsRead('year')) return;
  const Y = seasonView(hh, f),
    A = alertsShown(hh, f), // the alerts at three levels and the life events' badges (page/ui2alerts)
    room = alertRoom(),
    slip = ui.slip ? ui.slip.said : '',
    key =
      `${room}|` +
      `${Y.c.year}|${Y.c.doy}|${Y.line}|${Y.ripe.join()}|${ui.yinfo}|${slip}|${Y.go ? `${Y.go.chain}${Y.go.tile}` : ''}|` +
      A.map((a) => `${a.k}${a.level}${a.n}${a.line}${a.offer ? Math.round(offerLeft(a.offer) * 20) : ''}`).join();
  if (!needsDraw('year', key)) return;
  // the season's pressing window is the calendar button's right part (Kim, 6 Dec, mock E1: the top bar's middle band goes): the
  // window's glyph and the game days left, coloured by how pressing it is; a tap says it in words (Kim) and unfolds the window's act
  u2.season.className = `u2-season ${toneCls(Y.press)}`;
  // (patched, as the column is: written whole, what stands unfolded unfolded anew at each change, four times a second at 10x, and a tap
  // was lost when its button was replaced under the finger; Kim, 29 Dec)
  patchHTML(
    u2.season,
    `<button type="button" class="u2-yline" data-hud="pinfo" data-slot="yinfo" data-k="year" aria-pressed="${ui.yinfo === 'year'}" ` +
      `aria-label="${esc(Y.line)}" title="${esc(Y.line)}">${Y.chips
        .map(
          (x) =>
            `<span class="u2-ychip" aria-hidden="true">${x.icon}${x.n ? `<b>${esc(x.n)}</b>` : ''}` +
            `${x.unit ? unitIcon('day', x.unit) : ''}</span>`, // the unit an icon (Kim)
        )
        .join('')}</button>` +
      // a tap on the season unfolds its panel under it: the words, and the window's act (Kim: the act's button no longer in the bar)
      (ui.yinfo === 'year'
        ? `<div class="u2-abody u2-ypanel down"><p class="u2-ywords">${esc(Y.line)}.</p>` +
          (Y.go
            ? `<button type="button" class="u2-ygo" data-hud="jumpToAlert" data-tile="${Y.go.tile}" data-chain="${Y.go.chain}" ` +
              `aria-label="${esc(`${TILE_CHAINS[Y.go.chain].name}: jump there`)}" ` +
              `title="${esc(TILE_CHAINS[Y.go.chain].name)}">${actIcon('target')}${TILE_CHAINS[Y.go.chain].icon()}<span>${YEAR_GO[Y.go.chain]}</span></button>`
            : '') +
          '</div>'
        : ''),
  );
  // the alerts: the column at the left edge, under the portrait, down to the plan strip (Kim, 6 Dec; VB-2176)
  patchHTML(u2.acol, alertColumn(A, room));
  u2.acol.hidden = !A.length;
}
// ---- the tabs ----
// Centre tile i in the land between the bars, at once: no glide, the zoom kept (Kim, 2 Dec: the map moves only when the player drags
// or zooms, or asks to be taken there; an alert's Jump centres on its tile). `always` false leaves a tile already in sight where it is
// (a task card's Show).
function centreOn(i, always = true) {
  if (!(i >= 0)) return;
  const r = stage.getBoundingClientRect(),
    top = r.top + 90, // under the top bar and the panel's header
    bot = r.bottom - 130, // above the plan strip and the corners
    x = r.left + r.width / 2 + (w.hx[i] - cam.x) * cam.z,
    y = r.top + r.height / 2 + (w.hy[i] - cam.y) * cam.z;
  if (!always && x > r.left + 40 && x < r.right - 40 && y > top && y < bot) return;
  stopIntro();
  vel.x = vel.y = 0;
  cam.x = w.hx[i];
  cam.y = w.hy[i] - ((top + bot) / 2 - (r.top + r.height / 2)) / cam.z;
}
// The map on a farm's house, the panel folded and its tile's ring open (page/ui2pawn: a loan to be had, a tenant or debtor)
function goToFarm(tile) {
  centreOn(tile);
  u2Fold(null);
  ui.face = ui.finfo = ui.tab = ui.msg = ui.yinfo = null;
  ui.at = tile;
  ui.tapAt = performance.now();
}
const owedCommand = (actor, verb, k) => Sim.command(st, { actor, verb, target: +k, args: {}, source: 'player' });
const owedChoice = (actor, key, args) =>
  Sim.command(st, { actor, verb: 'choose', args: { key, args }, source: 'player' });
// An act done on each of the space-parted `keys`: the first refusal said, or `done`
function sayEach(keys, act, done) {
  const said = keys.split(' ').map(act);
  ui.oweActs++;
  sayResult(said.find((r) => r !== true) ?? true, done);
}
function sayResult(r, done) {
  ui.msg = r === true ? { text: done } : { text: cap(plainWords(String(r))), bad: true };
}
const renderHud = () => askingOnce(drawHud); // the game asked once for what several parts show (page/ui2kit)
function drawHud() {
  const { id, hh, f } = playedHouse();
  if (id < 0 || !hh || !f) return;
  alertTick(hh, f); // the events' time on screen (page/ui2alerts)
  perfPiece('alerts');
  u2DrawAt = performance.now(); // the alerts have had their share: the parts after them have theirs
  renderYear();
  perfPiece('season line');
  renderDec(); // the Decisions button and its list (page/ui2dec)
  perfPiece('decisions');
  faceRender(id);
  waysRender(id); // the faith's and the culture's panel (page/ui2ways)
  perfPiece('portrait');
  renderMarket(); // the catchment of the gathering whose market is open (page/ui2market)
  renderWant(); // the goods of the Wanted lens (page/ui2want)
  renderIsles(); // the views of the Villages lens (page/ui2isles)
  renderSell(hh, f); // the status icon of the orders (page/ui2sell)
  // the season shows in the calendar button all year, a calm one too (Kim: a calm line hidden read as the top bar gone, and every
  // game opens in a calm winter); a tab over it or placing a building empties it, and the button keeps its size
  const empty = (!!ui.tab && !U2_SOON[ui.tab]) || !!ui.place;
  u2.season.hidden = false;
  u2.season.classList.toggle('empty', empty);
  u2.acol.classList.toggle('empty', empty);
  renderBuild(f);
  renderTray();
  renderCrops();
  renderWho();
  renderHerd();
  perfPiece('market, orders, build');
  landMarks(id, hh, f);
  perfPiece('marks on the land');
  renderPlan();
  perfPiece('plan strip');
  renderModes();
}
// The pawn and the household are panels, not sheets (Kim): their tab opens the portrait's panel or the stores' under the
// gauges, and a second tap on the stores' shuts it. True when `tab` was one of them.
function panelTab(tab) {
  if (tab === 'me') {
    ui.face = ui.finfo = null;
    ui.ftab = 'sum';
    u2Fold('face');
  } else if (tab === 'stores') {
    const { f } = playedHouse(),
      open = ui.panel && ui.panel.kind === 'stores';
    ui.panel = open || !f ? null : { kind: 'stores', tile: f.house, over: 'house', down: true };
    if (ui.panel) centreOn(f.house, false); // asked for off the map: gone to only where the farm is out of sight
    ui.ainfo = null;
    ui.at = -1;
  } else return false;
  ui.tab = null;
  redraw('marks');
  return true;
}
function openTab(tab) {
  if (panelTab(tab)) return;
  if (tab === 'build') return buildMode(); // Build is a mode of the map, with no sheet (Kim, 1 Dec; page/ui2bmode)
  const open = ui.tab === tab ? null : tab;
  ui.tab = open;
  ui.msg = null;
}
// Closes the topmost thing open over the map, and says whether there was one: Esc's rule (page/input), so that it opens the main menu
// only over a bare map. A new panel, card or mode adds its row here. What is being placed has its own Esc (page/ui2build), before this.
const onScreen = (id) => !!$(id) && !$(id).hidden;
const OPEN_THINGS = [
  [() => onScreen('u2LifeSet'), () => lifeSetClose()],
  [() => onScreen('u2Life'), () => lifeClose(life.open === null || life.open.view === undefined)], // as its OK
  [() => onScreen('u2Chron'), () => ($('u2Chron').hidden = true)],
  [() => u2Folds().some(([, fold]) => !fold.hidden), () => u2Fold(null)],
  [() => ui.at >= 0 || !!ui.panel || !!ui.badge, () => closePlace()],
  [
    () => !!ui.lpop || !!ui.pc,
    () => ((ui.lpop = ui.lstep = ui.lfield = ui.ledit = ui.pc = null), (ui.aheadHTML = ''), redraw('plan', 'marks')),
  ],
  [() => !!ui.tpick, () => trayPick(null)],
  [() => ui.bmode && ui.thex >= 0, () => trayHex(-1)],
  [() => !!ui.crops && ui.crops.open, () => UI_CLICKS.cropbrushes()],
  [() => !!ui.crops && ui.crops.sel >= 0, () => ((ui.crops.sel = -1), redraw('crops', 'marks'))],
  [() => !!ui.crops, () => cropsMode(false)],
  [
    () => !!ui.who && (ui.who.sel !== null || ui.who.held >= 0 || ui.who.at >= 0),
    () => (Object.assign(ui.who, { sel: null, held: -1, at: -1, off: -1 }), redraw('who', 'marks')),
  ],
  [() => !!ui.who, () => whoMode(false)],
  [() => !!ui.herd && ui.herd.sel >= 0, () => ((ui.herd.sel = -1), redraw('herd', 'marks'))],
  [() => !!ui.herd, () => herdMode(false)],
  [() => !!ui.tab || ui.bmode, () => u2Open(null)],
];
function closeTop() {
  const open = u2 && u2Live() && OPEN_THINGS.find(([is]) => is());
  if (open) open[1]();
  return !!open;
}
// What a tap on a button marked data-hud does, by its data-hud: each takes the button's data-* (d), the button (b) and the played pawn
// (id). The plan's acts answer through sayResult: the refusal, or the words of what was done.
function playerPlan(verb, args) {
  const r = Sim.plan(st, st.player.pawn, verb, args);
  if (r === true) laneForget();
  return r;
}
const UI_CLICKS = {
  rcalc: () => (ui.rcalc = !ui.rcalc), // an unfolded act's reckoning (page/ui2place haulCalc)
  carryto: () => (ui.carryOpen = !ui.carryOpen), // the shortcuts of where a load goes (page/ui2place carryTo)
  carrypick: (d) => {
    if (d.to === 'home') ui.carryTo = 'home'; // home only, for now
    ui.carryOpen = null;
  },
  ringgrp: (d) => {
    ui.ring = ui.ring === d.slot ? null : d.slot; // a group of acts on the ring unfolds or folds (its key)
    ui.ract = null; // an act picked before is let go
    if (ui.ring) ui.pop = { t: performance.now(), k: 'grp' };
  },
  face: () => {
    // the portrait: its panel unfolds under it, or folds away; folded, the portrait is the played pawn's again
    const open = u2.facep.hidden;
    u2Fold(open ? 'face' : null);
    if (!open) ui.face = null;
    ui.finfo = null;
    ui.ftab = 'sum'; // the panel opens on its main tab (Kim)
  },
  ftab: (d) => {
    ui.ftab = d.k; // a tab of the pawn's panel (page/ui2pawn)
    ui.finfo = null;
  },
  lifeset: () => lifeSetOpen(), // the bell: which life events are told (page/ui2life)
  wholetree: (d) => openWholeTree(+d.pawn), // the family records' tree, full screen (page/ui2dynasty)
  faceof: (d) => {
    // a person's row in a list: the portrait becomes theirs, its panel open (Kim: one panel, reused for every pawn)
    faceShow(+d.pawn);
    u2Fold('face');
  },
  // openPc, openDec, jumpToAlert, jumpToOcc: the alerts' button targets, each a row of page/ui2alerts ALERT_GO
  alertGone: (d) => {
    ui.alertGone.add(d.k); // an event dismissed from the column (page/ui2alerts)
    ui.yinfo = null;
  },
  // a crosshair in a list (the farmstead's fields, page/ui2anchor farmLandRows): the map centred on the tile, its panel open; `still`: only
  // where the tile is out of sight (page/ui2sell selljob)
  gotile: (d) => {
    const t = +d.tile;
    centreOn(t, !d.still);
    ui.panel = null;
    ui.at = t;
    ui.band = null;
    ui.cinfo = ui.ring = ui.ract = ui.carryOpen = ui.rcalc = ui.cull = ui.forge = ui.keeper = ui.rk = null;
    ui.msg = null;
    ui.tapAt = performance.now();
    sel = t;
    hoverDirty = true;
  },
  pinfo: (d) => {
    const k = d.slot || 'pinfo'; // a chip's words, or all of them under "i" (page/ui2kit factChips)
    ui[k] = ui[k] === d.k ? null : d.k;
    if (k === 'finfo') ui.oweAsk = ui.oweEach = ui.oweSaid = null;
    if (k === 'finfo') ui.letAll = false;
    if (k !== 'ainfo' || !ui.panel || ui.panel.kind !== 'market') return;
    ui.panel.rows = ui.panel.more = 0; // another of its lists, as long as there is room for: page/ui2sell sellFit
    ui.sell.fit = performance.now();
  },
  hirehands: (d) =>
    sayResult(
      Sim.head(st, st.player.pawn, d.daily ? 'hireDaywork' : 'hireBuilders', { on: d.on === '1' }),
      d.on !== '1'
        ? `No hands are hired ${d.daily ? 'for the daily work' : 'to build'}.`
        : d.daily
          ? 'Neighbours are hired each morning for the daily work.'
          : 'Hands are hired each morning while you build.',
    ),
  fitiron: (d) =>
    sayResult(
      Sim.head(st, st.player.pawn, 'fitIronware', { on: d.on === '1' }),
      d.on === '1' ? 'Your buildings get ironware as it comes.' : 'You build without ironware.',
    ),
  takehire: takeHire, // a job off the notice board (page/ui2notice)
  leavehire: leaveHire,
  boardtab: (d) => {
    ui.board = d.k;
    ui.panel.more = 0;
  },
  boardmore: () => {
    ui.panel.more = (ui.panel.more || 0) + 1; // the next rows of its tab
  },
  buygood: buyGood,
  sellwanted: sellWanted,
  borrow: (d) => {
    const good = d.good || 'grain',
      r = playerPlan('add', { borrow: +d.tile, n: +d.n, ...(good === 'grain' ? {} : { what: good }) });
    if (r === true) ui.loanPick = null;
    sayResult(
      r,
      `Added to the plan: ask ${borrowName(+d.tile)} for a loan of ${good === 'grain' ? `${plural(+d.n, 'ration')} of grain` : `${d.n} ${good}`}.`,
    );
  },
  lend: (d) => {
    const good = d.good || 'grain',
      r = playerPlan('add', { lend: +d.tile, n: +d.n, ...(good === 'grain' ? {} : { what: good }) });
    if (r === true) ui.loanPick = null;
    sayResult(r, `Added to the plan: offer ${borrowName(+d.tile)} a loan of ${d.n} ${good}.`);
  },
  give: (d) =>
    sayResult(
      playerPlan('add', { give: +d.tile, n: +d.n }),
      `Added to the plan: ${plural(+d.n, 'ration')} of grain to ${giveName(+d.tile)}.`,
    ),
  cull: () => {
    ui.forge = null;
    ui.cull = ui.cull ? null : { cut: {} }; // the house's panel turns into the cull's, or back (page/ui2cull)
    ui.cinfo = null;
  },
  cullstep: (d) => cullStep(d.kind, +d.d),
  // the Obligations tab (page/ui2pawn faceDebts): how much to pay, a sack at a time, and the payment, the holder's verb repay
  loanlist: (d) => (ui.loanList = ui.loanList === d.k ? null : d.k),
  // a line of Borrow's or Lend's list (Kim, 14 Dec 2026): the map centred on that household's tile, its card open with the act
  loango: (d) => {
    ui.loanPick = { side: d.side, tile: +d.tile, good: d.good, n: +d.n };
    ui.borrowAt = null;
    goToFarm(+d.tile);
  },
  oweshow: (d) => goToFarm(+d.tile), // a tenant's or debtor's farm (page/ui2pawn owedRow)
  repaystep: (d) => (ui.repay = { id: +d.k, n: Math.min(+d.most, Math.max(1, +d.n)) }),
  // a share may be paid in an animal (data-a, its kind); a loan of goods is repaid in its good, or (data-g, the grain it costs) in grain at
  // the good's worth and the premium
  repay: (d, b, id) => {
    const args = {
        n: +d.n,
        ...(d.g ? { grain: true } : {}),
        ...(d.a ? { animals: [d.a] } : {}),
        ...(d.w ? { goods: true } : {}),
      },
      r = Sim.queue(st, st.player.pawn, { actor: id, verb: 'repay', target: +d.k, args });
    ui.repay = null;
    if (d.a) return sayResult(r, `Paid with a ${d.a}: it waits here to be led home.`);
    if (d.w) return sayResult(r, `Paid in ${d.good}: it waits here to be fetched.`);
    const what = d.g
      ? `${plural(+d.g, 'ration')} of grain`
      : d.good
        ? `${payWords(+d.n)} ${d.good}`
        : `${plural(payWords(+d.n), 'ration')} of grain`;
    sayResult(
      r,
      `Paid ${what}: ${d.f || d.g ? 'it is set down at the house to be fetched.' : 'put to their savings, here in the store.'}`,
    );
  },
  cullplan: () => cullPlan(),
  fell: (d) =>
    sayResult(playerPlan('add', { wood: +d.tile, n: +d.n }), `Added to the plan: felling, ${plural(+d.n, 'tree')}.`),
  trips: (d) =>
    sayResult(
      playerPlan('add', { [TRIPS[d.of].goal]: +d.tile, n: +d.n }),
      `Added to the plan: ${TRIPS[d.of].noun.toLowerCase()}, ${plural(+d.n, TRIPS[d.of].unit)}.`,
    ),
  cutwood: (d) => {
    const n = d.n ? +d.n : cutMost(Sim.fireView(st, played())); // from a goal's step (page/ui2goal): all there is to cut
    ui.cutN = null;
    sayResult(
      playerPlan('add', { firewood: playedHouse().f.house, n }),
      `Added to the plan: cutting firewood, ${n} timber reserved.`,
    );
  },
  planadd: (d) => sayResult(playerPlan('add', { key: d.target }), 'Added to the plan.'),
  // the house's Ale evening (page/ui2land aleAct): called for tonight; nobody may wish to come, and then none is held
  aleevening: (d, b, id) => {
    const V = Sim.aleView(st, id);
    if (V.why) return sayResult(V.why);
    const r = Sim.command(st, { actor: id, verb: 'callAle', source: 'player' }),
      n = Sim.aleGuests(st, st.households[st.pawns[id].household].farmstead);
    sayResult(
      r === true && n === null ? 'nobody can come tonight: the ale is kept' : r,
      `An ale evening tonight: ${plural(n, 'guest')} said yes.`,
    );
  },
  // the wish for a match, set or taken back on a portrait (page/ui2pawn faceWish): a partner, or none for now
  wishmatch: (d, b, id) => {
    const now = Sim.wishesOf(st, id).match,
      want = d.pawn === undefined ? false : +d.pawn,
      off = now === want;
    sayResult(
      Sim.wish(st, id, 'match', off ? null : want),
      off
        ? 'The wish is taken back.'
        : want === false
          ? 'You marry nobody for now.'
          : `You wish to marry ${st.pawns[want].given}: the offer is made as soon as it can be.`,
    );
  },
  // a workshop (page/ui2smith): the head's project of the making `target`
  workshop: (d) => shopBegin(d.target),
  // the acts on a household's debts to the played one, on one or on all (page/ui2pawn debtActs): one command a debt
  press: (d, b, id) =>
    sayEach(d.k, (k) => owedCommand(id, 'press', k), 'Pressed: heard at the next meeting of its village.'),
  extend: (d, b, id) => sayEach(d.k, (k) => owedCommand(id, 'extend', k), 'A year more to pay.'),
  forgive: (d, b, id) => {
    ui.oweAsk = null;
    // a rent not yet unpaid for two harvests is forgiven by its Decision (sim/enforcement forgiveRent)
    const act = (x) => {
      const [how, k] = x.split(':');
      return how === 'forgiveRent' ? owedChoice(id, how, { rent: +k }) : owedCommand(id, 'forgive', k);
    };
    sayEach(d.k, act, 'Forgiven: they owe you goodwill.');
  },
  renew: (d, b, id) => sayEach(d.k, (k) => owedChoice(id, 'renewLease', { key: +k }), 'The lease is renewed.'),
  notice: (d, b, id) => {
    ui.oweAsk = null;
    sayEach(
      d.k,
      (k) => owedChoice(id, 'endLease', { key: +k }),
      'Notice given: the tenancy ends at the autumn moving day.',
    );
  },
  askfield: (d, b, id) => {
    const to = st.households[+d.k].holder,
      r = Sim.command(st, { actor: id, verb: 'offer', target: to, args: { basis: 'fieldForDebt' }, source: 'player' }),
      met = VB['sim/obligations'].isLive(st.obligations[+d.debt]) !== true;
    const name = st.pawns[to].given;
    ui.oweActs++;
    ui.oweSaid = {
      r: +d.k,
      text:
        r !== true
          ? cap(plainWords(String(r)))
          : met
            ? `${name} agrees, and is your tenant.`
            : `${name} refuses. The debts stand.`,
    };
  },
  sellfield: (d, b, id) => {
    const n = +d.n,
      args = { basis: 'fieldSale', gives: { field: +d.tile }, wants: { good: 'grain', n } },
      r = Sim.command(st, { actor: id, verb: 'offer', target: +d.to, args, source: 'player' }),
      name = st.pawns[+d.to].given,
      sold = !Sim.landLots(st, playedHouse().hh).some((x) => x.tile === +d.tile);
    ui.oweAsk = null;
    ui.oweActs++;
    ui.oweSaid = {
      r: 'land',
      text:
        r !== true
          ? cap(plainWords(String(r)))
          : sold
            ? `Sold to ${name} for ${fmtRations(n)}. What you owed ${name} is taken off; the rest is grain to fetch.`
            : `${name} refuses.`,
    };
  },
  offerfarm: (d, b, id) => {
    const farm = st.farmsteads[+d.farm],
      args = { basis: 'farmTenancy', gives: { farm: farm.id } },
      r = Sim.command(st, { actor: id, verb: 'offer', target: +d.to, args, source: 'player' }),
      name = st.pawns[+d.to].given,
      took = Sim.emptyFarms(st, playedHouse().hh).some((e) => e.farm === farm.id && e.by === +d.to);
    ui.oweActs++;
    ui.oweSaid = {
      r: `let-${farm.id}`,
      text:
        r !== true
          ? cap(plainWords(String(r)))
          : took
            ? `${name} takes it, and mends the house to move in.`
            : `${name} refuses.`,
    };
  },
  letall: () => (ui.letAll = true),
  oweask: (d) => (ui.oweAsk = d.act ? { act: d.act, r: +d.r, at: d.at } : null), // page/ui2pawn owedAsk
  oweeach: (d) => {
    ui.oweEach = ui.oweEach === +d.k ? null : +d.k;
    ui.oweAsk = null;
  },
  premove: (d) => {
    sayResult(playerPlan('remove', { i: +d.i }), 'Taken out of the plan.');
    ui.pc = ui.lpop = null;
  },
  pmove: (d) => {
    // the knock-on first (page/ui2ahead): a move that makes another task tight or late waits for the player's word
    const worse = d.sure ? [] : laneKnock('move', { from: +d.from, to: +d.to }),
      lay = d.sure && ui.pmove ? ui.pmove.lay : null; // a crop's fields moved together (page/ui2crop laneCropDrop)
    ui.pmove = worse.length ? { from: +d.from, to: +d.to, worse } : null;
    ui.msg = ui.pinfo = null;
    if (!worse.length) {
      const r = lay ? playerPlan('lay', { tasks: lay }) : playerPlan('move', { from: +d.from, to: +d.to });
      sayResult(r, 'The order is changed.');
      if (r === true) ui.pc = `t:${d.to}`;
    }
  },
  pmovecancel: () => {
    ui.pmove = ui.pinfo = null;
    sayResult(true, 'The order is kept.');
  },
  psleep: (d) =>
    sayResult(
      playerPlan('sleep', d.off ? null : { from: ((+d.from % 24) + 24) % 24, until: ((+d.until % 24) + 24) % 24 }),
      d.off ? 'No hours for sleep now.' : 'The sleeping hours are changed.',
    ),
  walk: (d, b, id) =>
    sayResult(Sim.queue(st, st.player.pawn, { actor: id, verb: 'walkTo', target: ui.at }), 'Queued: walk here.'),
  chain: (d) =>
    sayResult(
      playerPlan('add', { [d.chain]: d.tile !== undefined ? +d.tile : ui.at }),
      `Added to the plan: ${TILE_CHAINS[d.chain].done}.`,
    ),
  fly: (d) => centreOn(+d.tile, false),
  follow: (d, b, id) => {
    followPlayed = !followPlayed;
    if (followPlayed) flyToFarmOf(id);
  },
  unqueue: (d) => {
    sayResult(Sim.unqueue(st, st.player.pawn, +d.i), 'Taken off.');
    ui.pc = null;
  },
  job: (d, b, id) =>
    sayResult(
      Sim.queue(st, st.player.pawn, { actor: id, verb: 'work', target: d.target }),
      `Queued: ${(d.name || b.textContent.trim()).toLowerCase()}.`,
    ),
  drop: (d) => sayResult(Sim.head(st, st.player.pawn, 'dropProject', { id: +d.id }), 'Given up.'),
  // a field's crop this year, out of its turn, and its Plant task into the plan in the same tap (page/ui2land cropChoices; Kim, 15 Dec)
  sowturn: (d) => sowTurn(+d.tile, d.what, d.plant === '1'),
  // what the head's own rule would do with the fields, taken by the player (sim/plans plan.idea; page/ui2land cropChoices)
  idea: () => {
    const hh = st.households[st.pawns[st.player.pawn].household],
      idea = hh && st.plans.households.get(hh.id)?.idea;
    if (!idea) return;
    if (idea.verb === 'sowOutOfTurn') return sowTurn(idea.args.tile, idea.args.crop, true);
    sayResult(Sim.head(st, st.player.pawn, idea.verb, { ...idea.args }), 'Done as suggested.');
    unplantRested();
  },
};
// The Plant tasks of the household's fields set to rest are taken out of the plan, the last first (each by its place in the plan).
function unplantRested() {
  const { f } = playedHouse(),
    rests = new Set(f.fields.filter((q) => VB['sim/crops'].CROPS[q.crop].fallow).map((q) => q.tile)),
    tasks = planNow().tasks;
  for (let i = tasks.length - 1; i >= 0; i--)
    if (tasks[i].kind === 'plant' && rests.has(tasks[i].site)) playerPlan('remove', { i });
}
// Field `tile` takes `crop` (out of turn, or back to its turn), and with plant its Plant task goes into the plan: sown at its next sowing.
// The choices fold, so that the crop's row shows what was set; a field set to rest has its Plant task taken out of the plan.
function sowTurn(tile, crop, plant) {
  const fallow = VB['sim/crops'].CROPS[crop].fallow,
    r = Sim.head(st, st.player.pawn, 'sowOutOfTurn', { tile, crop });
  if (r === true) {
    ui.cinfo = null;
    unplantRested();
  }
  if (r !== true || fallow || !plant)
    return sayResult(r, fallow ? 'The field rests a year.' : `The field is to bear ${crop}: sown at its next sowing.`);
  sayResult(playerPlan('add', { plant: tile }), `Added to the plan: ${crop} sown here at its next sowing.`);
}
function uiClick(b) {
  const act = UI_CLICKS[b.dataset.hud];
  if (act) act(b.dataset, b, played());
  redraw('marks', 'plan');
}
u2.u2.addEventListener('click', (e) => {
  // the tap that opened a callout presses nothing in it: what appears under the finger is not what was aimed at
  // nor a tap while the camera still flies to it (the window's act, Show): the card moves until the flight ends
  if (e.target.closest('.u2-anch, .u2-ring') && (performance.now() - (ui.tapAt || 0) < 450 || intro)) return;
  // the chronicle in the Dynasty tab (page/ui2chron, page/ui2dynasty): its rungs and entries unfold in place
  if (e.target.closest('.u2-dpart[data-part="chron"]') && chronTap(e)) {
    redraw('facep');
    return renderHud();
  }
  const t = e.target.closest('[data-tab]'),
    b = e.target.closest('[data-hud]'),
    pc = e.target.closest('[data-pc]');
  if (pc && st && played() >= 0) {
    ui.pc = ui.pc === pc.dataset.pc ? null : pc.dataset.pc;
    // the strip's small panel gives way to the card: never two over the map (playtest round 5; Kim, 28 Dec 2026)
    ui.lpop = ui.lstep = ui.lfield = ui.ledit = null;
    ui.msg = ui.pmove = ui.pinfo = null;
    redraw('plan');
    return renderHud(); // the map stays where it is: a task's card has "Show" for its place
  }
  // an act with a recipe on a tile's ring: the first tap unfolds it, the second does it; any other tap folds it
  const u = e.target.closest('[data-unfold]');
  if (u && ui.ract !== u.dataset.unfold && st && played() >= 0) {
    ui.ract = u.dataset.unfold;
    if (ui.msg && ui.msg.bad) ui.msg = null; // the last act's refusal is not this one's
    ui.pop = { t: performance.now(), k: 'unf' };
    redraw('marks');
    return renderHud();
  }
  // (but for a chip of the tile's panel, whose words may be of what the act brings)
  if (ui.ract && (t || b) && !(b && (/^(carry|rcalc)/.test(b.dataset.hud) || b.matches('.place [data-hud="pinfo"]')))) {
    ui.ract = ui.carryOpen = null;
    redraw('marks');
  }
  if (t && st && played() >= 0) {
    openTab(t.dataset.tab);
    redraw('marks');
  } else if (b && st && played() >= 0) uiClick(b);
  else return;
  renderHud();
});
