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
  const html =
    `<div class="u2-abody${P.down ? ' down' : ''}"><header><h2>${esc(body.title)}</h2></header>` + // closed by a tap on what it unfolded from (Kim, 29 Nov)
    `<div class="u2-facts">${factChips(body.facts, 'ainfo')}</div>${factWords(body.facts, 'ainfo')}${body.acts || ''}</div>`;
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
function anchorStores(hh) {
  const O = Sim.supplyOutlook(st, hh.id);
  if (!O) return null;
  const facts = [];
  for (const [key, icon, name, unit] of ANCHOR_STORES) {
    const s = O[key];
    if (!s || s.state === 'none') continue;
    const n = Math.round(s.parts.store),
      [cls, words] = ANCHOR_STATE[s.state] || ['', ''];
    facts.push({
      k: key,
      icon: goodIcon(icon),
      n: String(n),
      cls,
      label: `${name}: ${n} ${unit}`,
      why: `${name}: ${n} ${unit} in store; ${words}.`,
    });
  }
  return { title: 'Stores', facts };
}
function anchorFarm(hh, f) {
  const alive = hh.members.map((id) => st.pawns[id]).filter((p) => p && p.died === null),
    adults = alive.filter((p) => p.age >= 18).length,
    kids = alive.length - adults,
    meadows = (f.meadows || []).length,
    camp = hudCamp(f),
    FV = camp ? null : Sim.farmView(st, f.id, st.player ? st.player.pawn : null),
    rung = camp ? (camp === 'camp' ? 'A camp' : 'Staked') : FV ? ladderOf(FV.rung).name : '';
  const facts = [
    {
      k: 'people',
      icon: goodIcon('people'),
      n: String(adults),
      label: `${adults} grown`,
      why: `${adults} grown ${adults === 1 ? 'person' : 'people'} in the household.`,
    },
    kids
      ? {
          k: 'kids',
          icon: goodIcon('child'),
          n: String(kids),
          label: `${kids} ${kids === 1 ? 'child' : 'children'}`,
          why: `${kids} ${kids === 1 ? 'child' : 'children'} in the household.`,
        }
      : null,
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
  // the ways on from the farmstead (a trial, Kim 29 Nov: "show me"): its stores, as the panel under the gauges; the settler's card
  const id = played(),
    acts =
      `<div class="u2-aacts"><button type="button" class="u2-chip" data-hud="astores">${goodIcon('grain')} Stores</button>` +
      (id >= 0
        ? `<button type="button" class="u2-chip" data-tab="me">${actIcon('me')} ${esc(st.pawns[id].given)}</button>`
        : '') +
      '</div>';
  return { title: f.name, facts, acts };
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
