// @sys page/play: playing a pawn (VB-210): Play as, Follow, its map mark; after its death, whom the player may go on as (VB-213)
//   (the old interface's sheet of the played pawn and its skip buttons went, Kim 10 Dec 2026)
// ======== playing a pawn ========
// Which pawn is played, its queue and its switch are the run's (st.player, written only through Sim.inhabit, uninhabit, queue, unqueue and
// setAuto). Following it with the camera is the page's own state, never saved.
let followPlayed = false,
  succFor = -1,
  succAt = 0,
  succHTML = '';
const ADULT = 18; // a grown pawn: chosen first where the page picks one for the player
// Who may be played (VB-1121): any living pawn, a child too, the same rule wherever the player takes a pawn (Whom to play, the succession)
const mayPlay = (id) => !!st.pawns[id] && st.pawns[id].died === null;
const playMark = new PIXI.Graphics();
L.hover.addChild(playMark);
const played = () => (st && st.player && st.pawns[st.player.pawn].died === null ? st.player.pawn : -1);
// The scenario's suggestion (design.md, Which pawn): the first holder of the first household; in populous, that is a holder too.
function suggestedPawn() {
  for (const hh of st.households) {
    if (hh.dissolved || hh.holder === null) continue;
    const p = st.pawns[hh.holder];
    if (p.died === null && p.age >= ADULT) return p.id;
  }
  return -1;
}
const pad = (n) => String(n).padStart(2, '0');
const clockOf = (t) => {
  const m = Math.floor(Sim.cal(t).hour * 60 + 1e-6);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
const holderName = (o) =>
  !o ? '' : o.type === 'village' ? st.villages[o.id].name : st.farmsteads[st.households[o.id].farmstead].name;
const VERB_WORDS = {
  work: 'Work',
  walkTo: 'Walk to a tile',
  goHome: 'Go home',
  idle: 'Idle',
  drink: 'Drink',
  argue: 'Argue for a cause',
  dropCause: 'Drop the cause',
  leave: 'Move out to new land',
  claim: 'Claim an empty farm',
  serve: 'Take service',
  give: 'Give grain',
  slander: 'Speak ill of someone',
  visit: 'Visit a village',
};
// A command in words: a queued one, or an opportunity (which also has its kind and holder).
function commandWords(c) {
  if (c.verb === 'work') {
    const j = st.jobs.get(c.target),
      kind = c.kind || (j && j.kind),
      owner = c.holder || (j && j.owner);
    return `${kind ? Sim.KINDS[kind].name : 'Work'}${owner ? ` for ${holderName(owner)}` : ''}`;
  }
  if (c.verb === 'idle')
    return c.args && c.when === undefined ? `Idle until ${clockOf(c.args.until)}` : 'Idle for an hour';
  if (c.verb === 'walkTo') return c.target === null ? 'Walk here' : 'Walk to a tile';
  if (c.verb === 'argue') {
    const d = Customs.DIMS[c.args.dim];
    return `${d.label}: ${d.opts[c.args.option][1].toLowerCase()}`;
  }
  if (c.verb === 'dropCause') return `Drop the cause: ${Customs.DIMS[c.args.dim].label.toLowerCase()}`;
  if (c.verb === 'claim') return `Claim ${st.farmsteads[c.target].name}`;
  if (c.verb === 'give' && Number.isInteger(c.target))
    return `Give ${c.args.n} grain to ${st.farmsteads[st.households[c.target].farmstead].name}`;
  if (c.verb === 'callAt') return `Call at ${st.farmsteads[c.target].name}`;
  if (c.verb === 'slander' && Number.isInteger(c.target)) return `Speak ill of ${Sim.fullName(st.pawns[c.target])}`;
  if (c.verb === 'serve')
    return c.target === null ? 'Take service' : `Take service at ${holderName({ type: 'household', id: c.target })}`;
  return VERB_WORDS[c.verb] || c.verb;
}
const pc = (x) => `${Math.round(x * 100)}%`; // a share as a percentage (page/meter reads it too)
// The camera brought to pawn id's farm (VB-1027): where a player starts, whatever errand the pawn is on at that hour.
function flyToFarmOf(id) {
  const f = farmOf(st.pawns[id]);
  if (f) flyTo(w.hx[f.house], w.hy[f.house]);
}
const playAs = (id) => Sim.inhabit(st, id); // true, or why not
// Follow: the camera stays on the played pawn, or its house while it is indoors; dragging the map lets go (page/input).
function followCamera() {
  const id = played();
  if (id < 0) {
    followPlayed = false;
    return;
  }
  const a = st.agents[id],
    f = farmOf(st.pawns[id]);
  if (a.inside && !f) return;
  const [x, y] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
  cam.x = a.inside ? w.hx[f.house] : x;
  cam.y = a.inside ? w.hy[f.house] : y;
  vel.x = vel.y = 0;
}
// The played pawn's mark on the map: a gold pointer over its head, or over its house while it is indoors, the same size on screen at
// any zoom, so it can be found among the others and from afar.
function drawPlayMark() {
  playMark.clear();
  const id = played();
  if (id < 0 || document.body.classList.contains('ui-hidden')) return;
  const p = st.pawns[id],
    a = st.agents[id],
    f = farmOf(p),
    k = 1 / Math.max(cam.z, 0.12);
  if (a.inside && !f) return;
  const x = a.inside ? w.hx[f.house] : drawX[id],
    y = a.inside ? w.hy[f.house] - 16 : drawY[id] - 22 * PAWN_S * sizeAt(p.age);
  const tip = y - 3 * k,
    top = tip - 12 * k;
  playMark
    .poly([x, tip, x - 7 * k, top, x + 7 * k, top])
    .fill({ color: 0xf2c14e })
    .stroke({ width: 1.6 * k, color: 0x2c201c });
}
// After the played pawn's death (VB-213, VB-1121; Kim, 4 Dec: "only a notification of the change"): the player goes on at once as
// its successor by its village's customs (Sim.successor), with no pause and nothing to choose, and the change is told as news
// (lineNews): an info alert in the new interface's top bar (page/ui2alerts), the box below with an OK in the old one, for
// LINE_NEWS_DAYS game days. With no one of the line alive the game has ended: the page pauses and the box shows the line's summary
// (endSummary), with the way back to the main menu and to watching the island on. Called each frame (page/animate).
const LINE_NEWS_DAYS = 3;
/** @type {{t: number, dead: number, pawn: number, text: string, closed: boolean} | null} the last change of played pawn by a death */
let lineNews = null;
// Go on as dead's successor now: true when the player plays it, its news written; false when there is none or it was refused.
function succeedNow(dead) {
  const next = Sim.successor(st, dead);
  if (!next) return false;
  const q = st.pawns[next.id],
    text =
      `${Sim.fullName(st.pawns[dead])} has died. You now play ${Sim.fullName(q)}, ${heShe(dead)} ${next.why}, ` +
      `${Sim.age(st, q)}${q.age < ADULT ? `: a child, who ${childLine(next.id)}` : ''}`;
  if (Sim.succeed(st, next.id) !== true) return false;
  lineNews = { t: st.t, dead, pawn: next.id, text, closed: false };
  return true;
}
// The line's news while it is fresh and not closed: shown by the old interface's box (the new one's is the life events' succession badge).
const lineNewsOpen = () =>
  !!lineNews && !lineNews.closed && lineNews.pawn === played() && st.t < lineNews.t + LINE_NEWS_DAYS * Sim.DAY;
// The successor's position as Whom to play shows it (holds a farm, first heir to one, a child, retired), the farms an heir is heir to named.
function successorPlace(id, why) {
  const k = positionName(id),
    farms = heirTo(id).map((f) => f.name);
  return k ? (farms.length ? `${k} to ${farms.join(', ')}` : k) : why;
}
function offerSuccession() {
  const box = $('succession'),
    pl = st && st.player,
    dead = pl && st.pawns[pl.pawn].died !== null ? pl.pawn : -1;
  if (dead >= 0 && pl.ended === null && succeedNow(dead)) {
    if (!document.body.classList.contains('ui2')) focusPawn(lineNews.pawn); // the new interface moves the map only when asked (Kim)
    succAt = 0;
    return offerSuccession();
  }
  if (dead < 0) {
    succFor = -1;
    const news = !document.body.classList.contains('ui2') && lineNewsOpen(),
      h = news
        ? `<span>${esc(lineNews.text)}.</span><button type="button" class="primary" data-news="ok">OK</button>`
        : '';
    if (news && h !== succHTML) box.innerHTML = succHTML = h;
    if (box.hidden === news) box.hidden = !news;
    return;
  }
  const now = performance.now();
  if (succFor !== dead) {
    succFor = dead;
    succAt = 0;
    followPlayed = false;
    document.querySelector('[data-speed="0"]').click();
  }
  if (now - succAt < 500 && !box.hidden) return;
  succAt = now;
  const next = pl.ended === null ? Sim.successor(st, dead) : null;
  let h = `<span><b>${esc(Sim.fullName(st.pawns[dead]))} has died.</b></span>`;
  if (next) {
    const q = st.pawns[next.id];
    h += `<p>You now play ${esc(Sim.fullName(q))}, ${heShe(dead)} ${esc(next.why)}, ${Sim.age(st, q)}${
      q.age < ADULT ? `: a child, who ${esc(childLine(next.id))}` : ''
    }.</p><button type="button" class="primary" data-succeed="${next.id}">Go on as ${esc(q.given)}</button>`;
  } else h += endSummary(dead);
  if (h !== succHTML) {
    succHTML = h;
    box.innerHTML = h;
  }
  box.hidden = false;
}
const heShe = (id) => (st.pawns[id].sex === 'f' ? 'her' : 'his');
// What a child successor may do, and who holds the farm meanwhile and until when (the widow for life, kin in trust: the household's
// holder, or the trust the farm is held in), read from the state.
function childLine(id) {
  const p = st.pawns[id],
    hh = p.household !== null ? st.households[p.household] : null,
    holder = hh && hh.holder !== null && hh.holder !== id ? st.pawns[hh.holder] : null,
    grown = Math.ceil(ADULT - p.age);
  return `helps at home and may not marry, take service or claim land until grown, in ${grown} ${grown === 1 ? 'year' : 'years'}${
    holder ? `; ${Sim.fullName(holder)} holds ${farmOf(p) ? farmOf(p).name : 'the farm'} meanwhile` : ''
  }`;
}
// The end of the game (VB-1121): the line's pawns in order with their years, the farms they held, and the island's people and villages
// when the line began and now, from the record and the state; no score. Read once, when the box is drawn.
function endSummary(dead) {
  const evs = Sim.recordOf(st, { kinds: ['player'] }).filter((e) => e.text === 'Played by the player'),
    line = [];
  for (const e of evs) if (!line.includes(e.pawn)) line.push(e.pawn);
  if (!line.includes(dead)) line.push(dead);
  const t0 = evs.length ? evs[0].t : 0,
    yr = (t) => Sim.shownYear(t),
    held = new Set(line),
    farms = [
      ...new Set(
        Sim.recordOf(st, { kinds: ['inherited', 'claim'] })
          .filter((e) => held.has(e.pawn) && e.farm !== undefined)
          .map((e) => st.farmsteads[e.farm].name),
      ),
    ];
  const at = (t) => st.pawns.filter((p) => p.born <= t && (p.died === null || p.died > t)).length;
  const villages = (t) =>
    st.villages.filter((v) => (v.founded === undefined || v.founded === null ? 0 : v.founded) <= t).length;
  const rows = line.map((id) => {
    const p = st.pawns[id];
    return `<li>${esc(Sim.fullName(p))} <i>year ${yr(p.born)} to ${p.died === null ? 'now' : `year ${yr(p.died)}`}</i></li>`;
  });
  const island = `${at(t0)} people in ${villages(t0)} villages when the line began, ${st.living.length} in ${st.villages.length} now`;
  return (
    `<p>No one of the line is left: the game has ended.</p><ol>${rows.join('')}</ol>` +
    `<p>Farms held: ${farms.length ? esc(farms.join(', ')) : 'none'}.</p><p>The island: ${island}.</p>` +
    '<button type="button" data-end="menu">Main menu</button><button type="button" data-end="watch">Watch the island</button>'
  );
}
$('succession').addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('button[data-news]')) {
    if (lineNews) lineNews.closed = true;
    $('succession').hidden = true;
    return;
  }
  const end = e.target.closest('button[data-end]');
  if (end && st) {
    Sim.uninhabit(st); // the ended line is let go: the island is watched on
    if (end.dataset.end === 'menu') showLanding();
    return;
  }
  const b = e.target.closest('button[data-succeed]');
  if (!b || !st) return;
  const id = +b.dataset.succeed,
    r = Sim.succeed(st, id);
  succAt = 0;
  if (r === true) focusPawn(id); // refused only if it died meanwhile: the successor is read again at once
});
