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
  const html =
    `<div class="u2-abody${P.down ? ' down' : ''}"><header><h2>${esc(body.title)}</h2></header>` + // closed by a tap on what it unfolded from (Kim, 29 Nov)
    (body.html ||
      `<div class="u2-facts">${factChips(body.facts, 'ainfo')}</div>${listed ? listed.list : factWords(body.facts, 'ainfo')}`) +
    '</div>';
  return {
    id: `panel-${P.kind}-${P.tile}`,
    tile: P.tile,
    cls: `u2-anch ${P.kind}${P.down ? ' down' : ''}`,
    anchor: { over: P.over, down: !!P.down },
    html,
  };
}
const ANCHOR_STORES = [
  ['food', 'grain', 'Grain', 'rations'],
  ['fuel', 'wood', 'Firewood', 'measures'],
  ['hay', 'hay', 'Hay', 'loads'],
];
const ANCHOR_STATE = { safe: ['v0', 'lasts the year'], short: ['v1', 'runs short'], bad: ['v2', 'runs badly short'] };
// The stores as a thin list (Kim, 29 Nov): a row a good, its icon, its name, how much is held, and the day it lasts to on the store alone,
// spoilage taken off (the head's reckoning, Sim.supplyOutlook: `own`, in seasons from the start of this one, at most a year); a tap on
// the day opens the reckoning under its row.
function anchorStores(hh) {
  const O = Sim.supplyOutlook(st, hh.id);
  if (!O) return null;
  const S = Sim.SEASON_DAYS,
    start = O.day - Sim.cal(O.day * Sim.DAY).sday; // the first day of the season the reckoning starts from
  let rows = '';
  for (const [key, icon, name, unit] of ANCHOR_STORES) {
    const s = O[key];
    if (!s || s.state === 'none') continue;
    const n = Math.round(s.parts.store),
      // hay's reading is the share of the winter's stall covered, not a time: its day is the stall's need eaten from its first day
      lasts = key === 'hay' && s.own < 4 ? anchorHayLasts(s) : s.own,
      year = lasts >= 4,
      end = Sim.cal((start + lasts * S) * Sim.DAY),
      left = Math.max(0, Math.round(start + lasts * S - O.day)), // game days from today
      tone = year ? 'v0' : left < S ? 'v2' : 'v1',
      day = year ? `${actIcon('vok')}<b>1 yr+</b>` : `${seasonIcon(end.season)}<b>${end.sday + 1}</b>`,
      words = year ? 'Lasts a year or more' : `Lasts to ${Sim.SEASONS[end.season]} day ${end.sday + 1}`,
      open = hud.ainfo === key;
    rows +=
      `<li><span class="u2-aico">${goodIcon(icon)}</span><span>${name}</span><span class="u2-anum">${n} <small>${unit}</small></span>` +
      `<button type="button" class="u2-aday ${tone}" data-hud="pinfo" data-slot="ainfo" data-k="${key}" aria-pressed="${open}" ` +
      `aria-label="${esc(words)}" title="${esc(words)}">${day}</button></li>` +
      (open ? `<li class="u2-arec">${anchorReckoning(s, O, unit, words)}</li>` : '');
  }
  return { title: 'Stores', html: `<ul class="u2-alist u2-astore">${rows}</ul>` };
}
// Hay's day, in seasons from the start of this one: the store, less what spoils, eaten at the stall's need spread evenly over the winter.
function anchorHayLasts(s) {
  const k = s.parts.need.findIndex((x) => x > 0),
    W = k >= 0 ? s.parts.need[k] : 0;
  if (!(W > 0)) return 4;
  return k + Math.max(0, Math.min(1, (s.parts.store - s.parts.spoilt) / W));
}
// How the day was reckoned: what is held, the need season by season, what spoils, and what the plan brings in that is not counted.
function anchorReckoning(s, O, unit, words) {
  const P = s.parts,
    line = (icon, label, v) => `<div><span>${icon}${label}</span><b>${v}</b></div>`,
    need = P.need
      .map((x, k) =>
        x > 0 ? line(seasonIcon((O.season + k) % 4), Sim.SEASONS[(O.season + k) % 4], `−${Math.round(x)}`) : '',
      )
      .join(''),
    coming = (P.intakes || []).reduce((t, x) => t + x.n, 0);
  return (
    `<div class="u2-arecs">${line(actIcon('sack'), 'In store', `${Math.round(P.store)} ${unit}`)}${need}` +
    (P.spoilt > 0 ? line(actIcon('minus'), 'Spoils', `−${Math.round(P.spoilt)}`) : '') +
    `</div><p>${esc(words)}, by the store alone and the need above, spoilage taken off.` +
    (coming > 0 ? ` Not counted: ${Math.round(coming)} ${unit} the plan brings in.` : '') +
    '</p>'
  );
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
      label: `${f.fields.length} ${f.fields.length === 1 ? 'field' : 'fields'}`,
      why: `${f.fields.length} ${f.fields.length === 1 ? 'field' : 'fields'} of the farm.`,
    },
    {
      k: 'meadows',
      icon: goodIcon('meadow'),
      n: String(meadows),
      label: `${meadows} ${meadows === 1 ? 'meadow' : 'meadows'}`,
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
        return `<li>${face}<span>${esc(p.given)}</span>${age}<span class="u2-abond"></span><b class="you">${actIcon('me')}</b></li>`;
      const o = me >= 0 ? Math.round(100 * Sim.opinionOf(st, p.id, me)) : 0,
        band = o >= 50 ? 2 : o >= 15 ? 1 : o > -15 ? 0 : o > -50 ? -1 : -2,
        k = me >= 0 ? Sim.bond(st, me, p.id) : null,
        word = k ? Sim.bondWord(st, me, p.id) : '';
      return (
        `<li>${face}<span>${esc(p.given)}</span>${age}` +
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
      label: `${farms} ${farms === 1 ? 'farm' : 'farms'}`,
      why: `${farms} ${farms === 1 ? 'farm' : 'farms'} lived in.`,
    },
    {
      k: 'people',
      icon: goodIcon('people'),
      n: String(people),
      label: `${people} people`,
      why: `${people} ${people === 1 ? 'person lives' : 'people live'} in ${v.name}.`,
    },
    Number.isInteger(v.well) && v.well >= 0
      ? { k: 'well', icon: actIcon('water'), n: '', label: 'A well', why: 'The green has its well.' }
      : null,
  ].filter(Boolean);
  return { title: v.name, facts };
}
