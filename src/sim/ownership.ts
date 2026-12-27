// @sys sim/ownership [material]: who holds each tile: its user (st.owner, the household or village that works it, which every rule of work reads) and,
// where another party owns it, the title (st.titles: own and use held apart, VB-311); and which farms are held in trust (read only; VB-309)
import type { Farmstead, Field, Meadow, Party, State, Title, Trust } from '../types.ts';
import { emit } from './events.ts';
import { otherHalf } from '../world/yards.ts';

// The data of the events this module emits (sim/events), declared beside their emits (a field's type is the subscribers' contract).
declare module './events.ts' {
  interface EventData {
    titleEnded: { key: number }; // a title ended (end): the holding is one with its farm again
  }
}

// @state st.owner @cache: Int32Array, one per tile, its user (who works it); 0 = nobody, n > 0 = household n - 1, n < 0 = village -n - 1. The
//   user's cache: a farm's tiles are its household's (its village's when it stands empty) unless a title gives a holding another user.
const party = (n: number): Party | null =>
  n === 0 ? null : n > 0 ? { type: 'household', id: n - 1 } : { type: 'village', id: -n - 1 };
// a pawn owns land only under a title (VB-034: fields split off to an heir with no household yet), and has no code: 0, nobody's
const code = (p: Party | null) => (!p || p.type === 'pawn' ? 0 : p.type === 'household' ? p.id + 1 : -p.id - 1);
const userOf = (st: State, tile: number): Party | null => {
  if (!st.owner) throw new Error('userOf: st.owner is not seeded (seedOwners has not run)');
  return party(st.owner[tile]);
};
// owner is {type: 'household'|'village', id} or null; the tile is marked for the Land overlay (st.landDirty, sim/claims)
const setOwner = (st: State, tile: number, owner: Party | null) => {
  if (!st.owner) throw new Error('setOwner: st.owner is not seeded (seedOwners has not run)');
  st.owner[tile] = code(owner);
  if (st.landDirty) st.landDirty.add(tile);
};
// The tiles farm f's yard lies on: its house's, and its court's where it has one (sim/court).
const yardOf = (st: State, f: Farmstead) => [f.house, otherHalf(st.w, f.house)].filter((t) => t >= 0);
// Seeding: house and fields belong to the household, or to the village when the farm stands empty; the centre (unless it is a house)
// belongs to the village. Its wood is claimed as outland (sim/territory, VB-326).
function seedOwners(st: State) {
  st.owner = new Int32Array(st.w.N);
  for (const v of st.villages) {
    setOwner(st, v.center, { type: 'village', id: v.id });
  }
  for (const f of st.farmsteads) {
    const o: Party = f.household === null ? { type: 'village', id: f.village } : { type: 'household', id: f.household };
    for (const t of yardOf(st, f)) setOwner(st, t, o);
    for (const fd of f.fields) setOwner(st, fd.tile, o);
  }
}
// Farm f is worked by party o from now (a household founded on it, sim/membership; its village when it stands empty): its house, fields
// and meadows, and the use of each holding split off it that its old user worked (VB-034: a field owned by an heir whose house is not
// yet built), its title kept. A holding split off and worked by another party stays theirs.
function farmTo(st: State, f: Farmstead, o: Party) {
  const was = userOf(st, f.house),
    T = titlesOf(st);
  const ft = T && T.get(f.house);
  if (ft && ft.kind === 'farm') ft.user = { type: o.type, id: o.id }; // the farm's own title follows its user (its tiles are set below)
  for (const t of yardOf(st, f)) setOwner(st, t, o);
  for (const x of [...f.fields, ...(f.meadows || [])]) {
    const t = T && T.get(x.tile);
    if (t && t.kind !== 'farm' && !same(t.user, was)) continue;
    if (t && t.kind !== 'farm') t.user = { type: o.type, id: o.id };
    setOwner(st, x.tile, o);
  }
}
// ---- farms held in trust (VB-309; st.trusts and st.liveTrusts, written by sim/trust) ----
// A farm held in trust is worked by a kin household that does not own it: the owner stays the household that holds it. Read here, by the
// systems loaded before sim/trust (the job board, the plans, the clock); a few live trusts at most, so a walk over them allocates nothing.
const NONE: never[] = [];
// The live trust of the farm of household hhId, or null.
function trustOf(st: State, hhId: number | null): Trust | null {
  const live = st.liveTrusts || NONE;
  if (live.length && !st.trusts) throw new Error('trustOf: st.liveTrusts names trusts, but st.trusts is missing');
  const trusts: Trust[] = st.trusts || NONE;
  for (let i = 0; i < live.length; i++) if (trusts[live[i]].household === hhId) return trusts[live[i]];
  return null;
}
// The kin household that holds the farm of household hhId in trust, by id, or null
const kinHolding = (st: State, hhId: number): number | null => trustOf(st, hhId)?.trustee ?? null;
// Whether nobody lives on the farm of household hhId: its people live with the kin who hold it in trust, or it has none
const standsEmpty = (st: State, hhId: number) =>
  trustOf(st, hhId) !== null || !st.households[hhId].members.some((id) => st.pawns[id].alive);
// The live trust whose farm pawn `id` holds (it lives with the trustee), or null.
function trustOfHolder(st: State, id: number): Trust | null {
  const live = st.liveTrusts || NONE;
  if (live.length && !st.trusts) throw new Error('trustOfHolder: st.liveTrusts names trusts, but st.trusts is missing');
  const trusts: Trust[] = st.trusts || NONE;
  for (let i = 0; i < live.length; i++)
    if (st.households[trusts[live[i]].household].holder === id) return trusts[live[i]];
  return null;
}
// The farms household hhId holds in trust for kin, in the order of the trusts (none: a shared empty list).
function heldFarms(st: State, hhId: number | null): Farmstead[] {
  const live = st.liveTrusts || NONE;
  if (live.length && !st.trusts) throw new Error('heldFarms: st.liveTrusts names trusts, but st.trusts is missing');
  const trusts: Trust[] = st.trusts || NONE;
  let out: Farmstead[] = NONE;
  for (let i = 0; i < live.length; i++) {
    const t = trusts[live[i]];
    if (t.trustee !== hhId) continue;
    if (out === NONE) out = [];
    out.push(st.farmsteads[st.households[t.household].farmstead]);
  }
  return out;
}
// ---- titles: own and use held apart (VB-311; design.md, Land and rights) ----
// @state st.titles: Map of holding to title, only for the holdings split off their farm or whose own and use lie with different parties;
//   absent until the first. A holding is named by its tile: a farm by its house (with its fields and meadows not split off), a field or a
//   meadow by its own. A title: {kind 'farm'|'field'|'meadow', farm (farmstead id), owner, user ({type, id}; the owner may be a pawn,
//   type 'pawn': an heir's fields before its household, VB-034), since (hour), basis, rent (its avrad: rations a year owed the owner, sim/soil AVRAD),
//   why}. st.owner[t] is the title's user on each of its holding's tiles.
// The titles for other modules to read: an empty map until the first.
const NO_TITLES: ReadonlyMap<number, Title> = new Map();
const titles = (st: State): ReadonlyMap<number, Title> => st.titles ?? NO_TITLES;
const titlesOf = (st: State): Map<number, Title> | null => (st.titles && st.titles.size ? st.titles : null);
// The tiles of holding `key` under title t: a field or meadow its own; a farm its house and the fields and meadows not split off.
function tilesOf(st: State, key: number, t: Title): number[] {
  if (t.kind !== 'farm') return [key];
  const f = st.farmsteads[t.farm],
    out = yardOf(st, f);
  if (!st.titles) throw new Error(`tilesOf: farm title of ${key} with no st.titles`);
  for (const x of [...f.fields, ...(f.meadows || [])]) if (!st.titles.has(x.tile)) out.push(x.tile);
  return out;
}
// The title over tile `tile` (its own holding's, else its farm's), or null; a walk over the titles, tens at most.
function titleAt(st: State, tile: number): Title | null {
  const T = titlesOf(st);
  if (!T) return null;
  const t = T.get(tile);
  if (t) return t;
  for (const [key, u] of T) if (u.kind === 'farm' && tilesOf(st, key, u).includes(tile)) return u;
  return null;
}
// Who owns tile: the title's owner, else its user ({type, id} or null).
const ownerOf = (st: State, tile: number): Party | null => {
  const t = titleAt(st, tile);
  return t ? { ...t.owner } : userOf(st, tile);
};
// The owner's code (st.owner's coding) of every tile under a title, for a reader that walks the tiles: null when there is none.
function ownedCodes(st: State) {
  const T = titlesOf(st);
  if (!T) return null;
  const m = new Map();
  for (const [key, t] of T) for (const tile of tilesOf(st, key, t)) m.set(tile, code(t.owner));
  return m;
}
const same = (a: Party | null, b: Party | null) => !!a && !!b && a.type === b.type && a.id === b.id;
// The holdings (their keys) whose `right` ('own' or 'use') lies with party {type, id}: the farms, by farmstead, then the holdings split off.
function holdingsOf(st: State, who: Party, right: 'own' | 'use'): number[] {
  if (right !== 'own' && right !== 'use') throw new Error(`holdingsOf: no right ${right}`);
  const T: Map<number, Title> = st.titles || new Map<number, Title>(),
    out: number[] = [];
  for (const f of st.farmsteads) {
    const t = T.get(f.house),
      p = right === 'own' && t ? t.owner : userOf(st, f.house);
    if (same(p, who)) out.push(f.house);
  }
  for (const [key, t] of T) if (t.kind !== 'farm' && same(right === 'own' ? t.owner : t.user, who)) out.push(key);
  return out;
}
// The fields household hhId owns (the share rule counts them, SHARES.perField): its farm's, with the titles' gains and losses.
function fieldsOwned(st: State, hhId: number) {
  const own = st.farmsteads[st.households[hhId].farmstead],
    T = titlesOf(st);
  if (!T) return own.fields.length;
  const farms = new Set([own.id]);
  for (const t of T.values()) if (t.owner.type === 'household' && t.owner.id === hhId) farms.add(t.farm);
  let n = 0;
  for (const id of farms) for (const fd of st.farmsteads[id].fields) if (code(ownerOf(st, fd.tile)) === hhId + 1) n++;
  return n;
}
const mark = (st: State, key: number, t: Title) => {
  if (st.landDirty) for (const tile of tilesOf(st, key, t)) st.landDirty.add(tile);
};
// The title of holding `key`, made (own and use with today's holders) if it has none: a farm by its house, or a holding split off.
function titleFor(st: State, key: number, why: string): Title {
  if (!st.titles) st.titles = new Map<number, Title>();
  let t = st.titles.get(key);
  if (t) return t;
  const f = st.farmsteads.find((x) => x.house === key);
  if (!f) throw new Error(`no holding at ${key}: a field is split off its farm first`);
  const owner = ownerOf(st, key),
    user = userOf(st, key);
  if (!owner || !user) throw new Error(`titleFor: holding ${key} has no owner or user to title`);
  t = {
    kind: 'farm',
    farm: f.id,
    owner,
    user,
    since: st.t,
    basis: null,
    rent: 0,
    why,
  };
  st.titles.set(key, t);
  return t;
}
// Field (or meadow) record fd of farm f becomes a holding of its own, held as its farm was; returns its key (its tile).
function split(st: State, f: Farmstead, fd: Field | Meadow, why: string): number {
  const fields: (Field | Meadow)[] = f.fields,
    meadows: (Field | Meadow)[] = f.meadows || [];
  const kind = fields.includes(fd) ? 'field' : meadows.includes(fd) ? 'meadow' : null;
  if (!kind) throw new Error(`split: tile ${fd.tile} is not a field or meadow of ${f.name}`);
  if (!st.titles) st.titles = new Map<number, Title>();
  if (!st.titles.has(fd.tile)) {
    const owner = ownerOf(st, fd.tile),
      user = userOf(st, fd.tile);
    if (!owner || !user) throw new Error(`split: tile ${fd.tile} has no owner or user to split off`);
    const t: Title = {
      kind,
      farm: f.id,
      owner,
      user,
      since: st.t,
      basis: 'split',
      rent: 0,
      why,
    };
    st.titles.set(fd.tile, t);
    mark(st, fd.tile, t);
  }
  return fd.tile;
}
// The holding's own passes to party `to` on `basis` (a ruling, an inheritance); its user works it as before.
function transfer(st: State, key: number, right: 'own' | 'use', to: Party, basis: string, why: string): Title {
  if (right !== 'own') throw new Error(`transfer: only own passes (${right})`);
  const t = titleFor(st, key, why);
  Object.assign(t, { owner: { type: to.type, id: to.id }, since: st.t, basis, why });
  mark(st, key, t);
  return t;
}
// The holding's use is granted to party `to` for `rent`, its owner unchanged: its tiles are worked by `to` (st.owner).
// `counted`: the fields a farm's rent counts, where one cleared later is to add its own (countField).
function grant(
  st: State,
  key: number,
  right: 'own' | 'use',
  to: Party,
  rent: number,
  why: string,
  counted: number[] | null = null,
): Title {
  if (right !== 'use') throw new Error(`grant: only use is granted (${right})`);
  const t = titleFor(st, key, why);
  Object.assign(t, { user: { type: to.type, id: to.id }, since: st.t, rent, why });
  if (counted) t.counted = [...counted];
  else delete t.counted;
  for (const tile of tilesOf(st, key, t)) setOwner(st, tile, t.user);
  return t;
}
// Field `tile`, cleared by the tenants of farm holding `key`, adds `rent` a year to the farm's from now.
function countField(st: State, key: number, tile: number, rent: number) {
  const t = st.titles && st.titles.get(key);
  if (!t || !t.counted) throw new Error(`countField: the rent of holding ${key} counts no fields`);
  t.counted = [...t.counted, tile];
  t.rent += rent;
}
// The title ends: the holding is one with its farm again, owned and worked as the farm is (a farm: by its household, or its village when it
// stands empty). Returns whether there was one.
function end(st: State, key: number, why: string): boolean {
  const t = st.titles && st.titles.get(key);
  if (!t || !st.titles) return false;
  const tiles = tilesOf(st, key, t);
  st.titles.delete(key);
  const f = st.farmsteads[t.farm],
    back: Party | null =
      t.kind !== 'farm'
        ? userOf(st, f.house)
        : f.household === null
          ? { type: 'village', id: f.village }
          : { type: 'household', id: f.household };
  for (const tile of tiles) setOwner(st, tile, back);
  emit(st, 'titleEnded', { key }); // what is kept of the title elsewhere goes with it (sim/tenancy's end to come)
  void why;
  return true;
}
const X_PAGE = ['ownerOf', 'setOwner'] as const;
export {
  X_PAGE as PAGE,
  ownerOf,
  setOwner,
  seedOwners,
  farmTo,
  trustOf,
  kinHolding,
  standsEmpty,
  trustOfHolder,
  heldFarms,
  titleAt,
  titles,
  ownedCodes,
  holdingsOf,
  fieldsOwned,
  split,
  transfer,
  grant,
  countField,
  end,
};
