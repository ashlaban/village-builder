// @sys page/words: words: how pawns, households, farms and villages are described in the panels
// ---- words ----
const isWidow = (p) =>
  p.sex === 'f' &&
  Sim.spouseOf(st, p.id) === null &&
  st.unions.some((u) => (u.a === p.id || u.b === p.id) && u.end !== null);
// Widowed, man or woman: unmarried now, with a marriage that ended (isWidow is the woman's, for her role's word)
const isWidowed = (p) =>
  Sim.spouseOf(st, p.id) === null && st.unions.some((u) => (u.a === p.id || u.b === p.id) && u.end !== null);
// A person's state in its family where no other person's chip can say it (VB-1035): [[state icon key, words]], each of unmarried or
// Whether p lives in the house of a child of its who holds the farm
function headsParent(p) {
  const h = p.household === null || p.household === undefined ? null : st.households[p.household].holder;
  return h !== null && h !== undefined && (st.pawns[h].father === p.id || st.pawns[h].mother === p.id);
}
// widowed, expecting, nursing; the old card's marks and the new pawn panel's chips (page/ui2pawn).
function pawnStates(id) {
  const p = st.pawns[id],
    nursing =
      p.pregnantUntil === null &&
      p.nursingUntil !== null &&
      st.t < p.nursingUntil &&
      (p.nursling === null || st.pawns[p.nursling].alive);
  return /** @type {[string, string][]} */ (
    [
      Sim.spouseOf(st, id) !== null
        ? null
        : isWidowed(p)
          ? ['widowed', 'Widowed']
          : p.age >= 14
            ? ['unmarried', 'Unmarried']
            : null,
      p.pregnantUntil !== null ? ['expecting', 'Expecting a child'] : null,
      nursing ? ['nursing', p.nursling !== null ? `Nursing ${st.pawns[p.nursling].given}` : 'Nursing a baby'] : null,
    ].filter(Boolean)
  );
}
const roleLine = (p) => {
  if (headsParent(p) && (p.role === 'son' || p.role === 'daughter'))
    return p.sex === 'f' ? 'Mother of the holder' : 'Father of the holder';
  if (p.role === 'farmer' && p.sex === 'f')
    return isWidow(p) ? 'Widow holding the farm (änka)' : 'Holds the farm (bonde)';
  const r = Sim.ROLES[p.role];
  // the Swedish word is left out where it reads as an English one: a child's 'barn' beside the barn a farm may build (VB-664)
  return r.sv === 'barn' ? r.title : `${r.title} (${r.sv})`;
};
// One rule for how a person's place is labelled wherever they are listed: the role where there is one, "a child" only for the role the
// simulation gives a small child ('child'); whether that person may be played is the page's play rule, never read from this label.
const placeLine = (p) => `${p.age}, ${p.role === 'child' ? 'a child' : roleLine(p)}`;
const esc = (s) =>
  String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
const farmOf = (p) =>
  p.household !== null && st.households[p.household] ? st.farmsteads[st.households[p.household].farmstead] : null;
const heirTo = (id) =>
  st.households.filter((h) => !h.dissolved && Sim.heirRanking(st, h)[0] === id).map((h) => st.farmsteads[h.farmstead]);
const hungerWord = (hh) =>
  hh.hunger <= 0 ? 'Fed' : hh.hunger < 0.25 ? 'Short of food' : hh.hunger < 0.6 ? 'Hungry' : 'Starving';
function focusPawn(id) {
  const p = st.pawns[id];
  if (p.died !== null) {
    treeSel = id;
    openTree();
    return;
  }
  const a = st.agents[id],
    f = farmOf(p);
  const [x, y] = Sim.placeOf(st, a); // a walker's place from its leg (VB-473)
  flyTo(a.inside ? w.hx[f.house] : x, a.inside ? w.hy[f.house] : y);
  selectPawn(id);
}
function selectPawn(id, pinned = true) {
  selectionPinned = pinned;
  selPawn = id;
  sel = -1;
  hoverDirty = true;
}
// A pawn's largest goodwill balances (VB-218; design.md, The gift: What the player sees), in whole rations; on a holder's panel, what
// it would give each counterpart's household, with the parts of its allowance on hover.
const rations = (n) => `${n} ${n === 1 ? 'ration' : 'rations'}`;
const part = (v) => {
  const r = Math.round(v);
  return r === 0 ? '0' : `${r < 0 ? '−' : '+'}${Math.abs(r)}`;
};
function pawnAt(x, y) {
  if (!st || cam.z < PAWN_Z) return -1;
  let best = -1,
    bd = 1e9;
  for (const a of st.agents) {
    if (a.inside || st.pawns[a.id].died !== null) continue;
    const [ax, ay] = Sim.placeOf(st, a), // a walker's place from its leg (VB-473)
      dx = x - ax,
      dy = y - (ay - 9);
    if (
      Math.abs(dx) < (coarse ? Math.max(6, 22 / cam.z) : 6) &&
      Math.abs(dy) < (coarse ? Math.max(10, 22 / cam.z) : 10)
    ) {
      const d = dx * dx + dy * dy;
      if (d < bd) {
        bd = d;
        best = a.id;
      }
    }
  }
  return best;
}
