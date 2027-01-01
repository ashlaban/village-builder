// @suite fast
// Contested pastures (sim/grassclaims; Kim, 30 Dec 2026) on a tiny village: a farm that draws its pasture over a neighbour's claims it, and both graze
// it until the autumn meeting; there each head backs the farm it likes better, its word weighing by its standing, and an even weight leaves
// the land with the farm that had it; the loser is off it, in the years planned too, remembers it, and may not claim it again for three
// years; a claim let go is no claim; and two claims on one hex are settled one after the other.
const assert = require('assert'),
  VB = require('../src/load.js');
const { DAY, YEAR_DAYS, cal } = VB['sim/rules'],
  { herdLook, herdLists } = VB['sim/herdlook'],
  C = VB['sim/grassclaims'],
  Z = VB['sim/grazing'],
  H = VB['sim/herds'],
  Ties = VB['sim/relations'],
  { issue } = VB['sim/commands'];
const { setClock } = require('./lib/clock.js');
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const at = (year, doy) => (year * YEAR_DAYS + doy) * DAY + 8;
const lay = (st, hh, land) =>
  issue(st, {
    actor: hh.holder,
    verb: 'herdPlan',
    target: hh.id,
    args: { years: herdLists(herdLook(st, hh.id)).map((y) => ({ ...y, land })) },
    source: 'player',
  });
// Five farms with a cow each, none knowing another, every head of the same standing; the second has its pasture laid out
function village() {
  const w = tinyWorld(Array.from({ length: 22 }, () => '.'.repeat(30))),
    st = tinyState(w, [{ at: [12, 10], farms: 5 }], { seed: 7 });
  setClock(st, at(1, 10));
  const farms = st.liveHouseholds.map((id) => st.households[id]);
  for (const hh of farms) {
    if (!H.herdOf(st, hh, 'cattle'))
      H.addHead(st, H.makeHerd(st, hh, 'cattle'), 'f', st.t - 5 * YEAR_DAYS * DAY, 'cow');
    hh.grazing = undefined;
  }
  for (const p of st.pawns) {
    p.rel.clear();
    Object.assign(p, { standing: 1, renown: 0, traits: p.traits.map(() => 0.5) });
  }
  const [a, b, ...rest] = farms,
    ground = [...Z.pastureGround(st, a).keys()].filter((t) => Z.pastureGround(st, b).has(t)).slice(0, 4);
  assert(ground.length === 4, 'ground both farms can graze');
  assert.strictEqual(lay(st, b, ground), true);
  return { st, a, b, rest, ground };
}
// head hh likes `whom` (v over 0), or not
const feels = (hh, whom, v, st) =>
  st.pawns[hh.holder].rel.set(whom.holder, { mem: { [v > 0 ? 'worked' : 'claim']: { v, t: st.t } } });
const sideIds = (side) => side.map((h) => h.id).sort((x, y) => x - y);

// ---- a claim made, shown and dropped ----
{
  const { st, a, b, ground } = village();
  assert.strictEqual(C.claimsNow(st).length, 0, 'the first there claims of nobody');
  const n = st.record.length;
  assert.strictEqual(lay(st, a, ground.slice(0, 2)), true);
  const [c] = C.claimsNow(st);
  assert.deepStrictEqual([c.by.id, c.claim.on, c.claim.tiles.length], [a.id, b.id, 2]);
  assert.strictEqual(c.claim.since, cal(st.t).day);
  const told = st.record.slice(n).filter((e) => e.kind === 'pastureClaimed');
  assert.deepStrictEqual([told.length, told[0].household], [1, b.id], 'told once, to the farm that has it');
  assert.strictEqual(lay(st, a, []), true);
  assert.strictEqual(lay(st, a, ground.slice(0, 2)), true);
  assert.strictEqual(st.record.slice(n).filter((e) => e.kind === 'pastureClaimed').length, 1, 'let go and drawn again');
  // the farm that has it draws again: it claims nothing
  assert.strictEqual(lay(st, b, ground.slice(0, 3)), true);
  assert.deepStrictEqual(
    C.claimsNow(st).map((x) => x.by.id),
    [a.id],
    'the holder claims nothing of its own',
  );
  assert.strictEqual(C.grassClaims(st, a.id).length, 1);
  assert.strictEqual(C.grassClaims(st, b.id).length, 1);
  assert.strictEqual(lay(st, a, []), true);
  assert.strictEqual(C.claimsNow(st).length, 0, 'let go, it is no claim');
  C.settlePastures(st);
  assert.deepStrictEqual(Z.landOf(b).length, 3, 'and the meeting leaves the farm its land');
  assert(!b.grassLost && !a.grassLost);
}
// ---- the sides, and what a head's word weighs ----
{
  const { st, a, b, rest, ground } = village();
  assert.strictEqual(lay(st, a, ground), true);
  let s = C.pastureSides(st, a, b);
  assert.deepStrictEqual(
    [sideIds(s.by), sideIds(s.on), s.none.length],
    [[a.holder], [b.holder], 3],
    'strangers take no side',
  );
  assert.strictEqual(s.won, false, 'even: the farm that had it keeps it');
  feels(rest[0], a, 0.2, st);
  feels(rest[1], b, 0.2, st);
  s = C.pastureSides(st, a, b);
  assert.deepStrictEqual(sideIds(s.by), sideIds([{ id: a.holder }, { id: rest[0].holder }]));
  assert.deepStrictEqual([s.on.length, s.none.length, s.won], [2, 1, false], 'two and two');
  st.pawns[rest[0].holder].standing = 1.5;
  assert.strictEqual(C.pastureSides(st, a, b).won, true, 'the greater standing tips it');
  feels(rest[2], b, 0.2, st);
  assert.strictEqual(C.pastureSides(st, a, b).won, false, 'three heads outweigh it');
}
// ---- the meeting gives it to the claimant; the loser is off it, remembers, and waits ----
{
  const { st, a, b, rest, ground } = village();
  assert.strictEqual(lay(st, a, ground.slice(0, 2)), true);
  for (const o of rest) feels(o, a, 0.2, st);
  setClock(st, at(1, 33));
  C.settlePastures(st);
  assert.deepStrictEqual(Z.landOf(a), ground.slice(0, 2));
  assert.deepStrictEqual(Z.landOf(b), ground.slice(2));
  assert(
    b.herdPlan.years.every((y) => !y.land.some((t) => ground.slice(0, 2).includes(t))),
    'in the years planned too',
  );
  assert.strictEqual(C.claimsNow(st).length, 0);
  assert(st.pawns[b.holder].rel.get(a.holder).mem.pasture.v < 0, 'the loser remembers it');
  assert(!st.pawns[a.holder].rel.get(b.holder)?.mem.pasture);
  assert(st.record.some((e) => e.kind === 'pastureSettled'));
  assert.match(String(lay(st, b, ground)), /autumn meeting/, 'not to be claimed again');
  assert.deepStrictEqual(C.barredTiles(st, b, ground), ground.slice(0, 2));
  assert.deepStrictEqual(
    C.barredTiles(st, b, ground, 3),
    ground.slice(0, 2),
    'the plan turns before three years are over',
  );
  assert.deepStrictEqual(C.barredTiles(st, b, ground, 4), [], 'but after them');
  assert.strictEqual(lay(st, a, []), true);
  assert.strictEqual(lay(st, b, ground), true, 'nor while nobody has it');
  assert.deepStrictEqual(checkState(st), []);
}
// ---- the claimant loses; and two claims on one hex ----
{
  const { st, a, b, rest, ground } = village(),
    c = rest[0];
  assert.strictEqual(lay(st, a, ground.slice(0, 1)), true);
  setClock(st, at(1, 12));
  assert.strictEqual(lay(st, c, ground.slice(0, 1)), true);
  assert.deepStrictEqual(
    C.claimsNow(st).map((x) => [x.by.id, x.claim.on]),
    [
      [a.id, b.id],
      [c.id, b.id],
    ],
    'both claim it of the farm that has it',
  );
  feels(rest[1], a, 0.2, st);
  feels(rest[2], a, 0.3, st);
  C.settlePastures(st);
  const holds = [a, b, c].filter((hh) => Z.landOf(hh).includes(ground[0]));
  assert.deepStrictEqual(
    holds.map((hh) => hh.id),
    [a.id],
    'one farm has it in the end',
  );
  assert(st.pawns[c.holder].rel.get(a.holder).mem.pasture, 'the second claim went on against the winner');
  assert.strictEqual(C.claimsNow(st).length, 0);
  assert.deepStrictEqual(checkState(st), []);
}
// ---- the farm it is claimed of leaves it: the oldest claimant has it, the other claims it of that one, and the meeting leaves it to one ----
{
  const { st, a, b, rest, ground } = village(),
    c = rest[0],
    hex = ground.slice(0, 1);
  assert.strictEqual(lay(st, a, hex), true);
  setClock(st, at(1, 12));
  assert.strictEqual(lay(st, c, hex), true);
  assert.strictEqual(lay(st, b, ground.slice(1)), true);
  const now = () => C.claimsNow(st).map((x) => [x.by.id, x.claim.on, x.claim.tiles.join()]);
  assert.deepStrictEqual(now(), [[c.id, a.id, hex.join()]], 'the later claim goes on against the older');
  assert.strictEqual(lay(st, a, ground.slice(0, 2)), true);
  assert(!now().some(([by, , tiles]) => by === a.id && tiles.includes(hex[0])), 'and the older claims it of nobody');
  feels(rest[1], c, 0.2, st);
  feels(rest[2], c, 0.2, st);
  C.settlePastures(st);
  assert.deepStrictEqual(
    [a, b, c].filter((hh) => Z.landOf(hh).includes(hex[0])).map((hh) => hh.id),
    [c.id],
    'one farm has it after the meeting',
  );
  assert.strictEqual(C.claimsNow(st).length, 0);
}
console.log('grassclaims: ok');
