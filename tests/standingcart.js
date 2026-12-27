// @suite integration
// A cart whose carrier dies on the road (VB-649) stands where he fell, with its load and the team that drew it, until a hand of its
// household has fetched it home; one nobody fetches stands on (Kim, 20 Dec 2026: no longer lost at the frost).
const assert = require('assert');
const VB = require('../src/load.js'),
  G = VB.gen,
  Sim = VB.sim,
  A = VB['sim/agents'],
  J = VB['sim/jobs'],
  { KINDS } = VB['sim/kinds'];
const { generated } = require('./lib/worlds.js');
const Lying = VB['sim/lying'],
  Carts = VB['sim/carts'],
  { checkState } = require('./lib/invariants.js');
// a fresh world for each part: a run writes its world (a deposit dug, VB-359), and the parts begin at the seeding, seeded at 1 on the land of seed 3 (2 until the seed's wind blew from the south-west to west (21 Dec 2026); 2 until marsh stood at any height, 20 Dec 2026; 1 until the one drainage's joined channels, 19 Dec 2026; 7 until the cover
// went by slope, 17 Dec 2026)
const world = () => {
  return generated(3, { cols: 120, rows: 85 });
};
const st = Sim.seed(world(), 1, 'populous', null, { spring: true });
const hh = st.households.find(
  (h) =>
    !h.dissolved &&
    st.farmsteads[h.farmstead].fields.length >= 1 &&
    h.members.length >= 3 &&
    VB['sim/herds'].hasTeam(st, h),
);
assert(hh, 'a household with a team');
const f = st.farmsteads[hh.farmstead],
  fd = f.fields[0];
// a morning at 08:00 with the ox cart at home (a wood trip may have it out: sim/value's wood work)
do Sim.advance(st, 0.1);
while (Math.floor(st.t + 1e-9) % 24 !== 8 || hh.carts.some((c) => c.kind === 'ox' && Carts.out(st, c)));
const grown = hh.members.filter((id) => st.pawns[id].alive && st.pawns[id].age >= 14);
const a = st.agents[grown.find((id) => id !== hh.holder) ?? grown[1]];
fd.stage = 'stooks';
fd.held = 90;
fd.sown = 0;
A.release(st, a);
A.placeAtHome(st, a);
const j = J.post(st, 'haul:cart' + st.t, 'haul', { type: 'household', id: hh.id }, fd.tile, { field: fd, farm: f });
j.claims.push(a.id);
a.job = j;
a.inside = false;
const cap = Carts.take(st, hh, a.id, true);
KINDS.haul.ops.pitch.run(st, j, null, j.site, a, cap);
assert(Carts.oxOut(st, hh) && a.hand?.n > 30, 'a laden ox cart is out');
a.x = st.w.hx[fd.tile] + 400;
a.y = st.w.hy[fd.tile];
fd.stage = 'stubble';
fd.held = 0;
const at = VB['sim/pose'].tileAt(st, a.x, a.y);
VB['sim/lifecycle'].killPawn(st, a.id, 'illness');
const cart = hh.carts.find((c) => c.kind === 'ox');
assert(cart && cart.at && cart.at.tile === at && cart.by === null, 'the cart stands where he fell');
assert(!Carts.oxOut(st, hh), 'nobody drives it: its oxen count as led home (Kim, 25 Dec 2026)');
assert(
  st.lying.some((l) => l.kind === 'leftCart') && st.lying.some((l) => l.kind === 'haul'),
  'the cart and its load lie',
);
assert.deepStrictEqual(checkState(st), [], 'invariants hold with a cart standing');
// another hand's cart let go at the death (a digger's, VB-684) stands at its own place: taken home, so that the ox cart is the one to fetch
for (const l of [...st.lying])
  if (l.kind === 'leftCart' && l.owner.id === hh.id && l.tile !== at) Lying.take(st, l.id, Infinity);
for (const c of hh.carts) if (c.at && c !== cart) delete c.at;
// a hand goes for the cart: the household's goal for it (VB-1814, no fetch kind) is posted at its tile; its hand takes it up and leads
// it home, where it is free with its team
let jc = null;
Lying.bringWork(st, hh, f, null, (key, site, extra, k, owner) => {
  if (k === 'leftCart') jc = J.post(st, key, k, owner, site, extra);
});
assert(jc && jc.site === at && !KINDS.fetchLeftCart, 'its goal is posted where the cart stands');
const b = st.agents[grown.find((id) => id !== a.id && st.pawns[id].alive)];
A.release(st, b);
A.placeAtHome(st, b);
A.start(st, b, jc);
let led = false;
for (let k = 0; k < 1500 && cart.at; k++) {
  Sim.advance(st, 0.1);
  if (b.job === jc && b.hand && cart.at) {
    led = true;
    assert(Carts.oxOut(st, hh), 'the oxen are with the cart as it is led home');
    if (k % 20 === 0) assert.deepStrictEqual(checkState(st), [], 'invariants, the cart led home');
  }
}
assert(led && !cart.at && !Carts.oxOut(st, hh), 'home: the cart and team are free');
assert(
  !st.lying ||
    !st.lying.some(
      (q) =>
        q.kind === 'leftCart' &&
        q.of.cart &&
        q.of.cart.kind === cart.kind &&
        q.of.cart.built === cart.built &&
        q.owner.id === hh.id,
    ),
  'the cart no longer lies (another trip of the day may have left its own)',
);
// not fetched: it stands through the frost (Kim, 20 Dec 2026: a cart left standing is no longer lost)
cart.at = { tile: at, x: 0, y: 0, t: st.t };
cart.by = null;
Lying.leave(
  st,
  'leftCart',
  1,
  at,
  { type: 'household', id: hh.id },
  { of: { cart: { kind: 'ox', built: cart.built } } },
);
Lying.decay(st, 48);
assert(
  hh.carts.includes(cart) && st.lying.some((l) => l.kind === 'leftCart' && l.of.cart && l.of.cart.built === cart.built),
  'the cart stands, still to be fetched',
);
// released at its work (VB-993): a dung cart's pawn, away from the farm, leaves cart and team standing there
{
  const st2 = Sim.seed(world(), 1, 'populous', null, { spring: true });
  const h2 = st2.households.find((h) => !h.dissolved && h.members.length >= 3 && VB['sim/herds'].hasTeam(st2, h));
  const f2 = st2.farmsteads[h2.farmstead];
  const p2 = st2.agents[h2.members.filter((id) => st2.pawns[id].alive && st2.pawns[id].age >= 14)[1]];
  A.release(st2, p2);
  A.placeAtHome(st2, p2);
  const j2 = J.post(st2, 'manure:cart' + st2.t, 'manure', { type: 'household', id: h2.id }, f2.fields[0].tile, {
    field: f2.fields[0],
    farm: f2,
  });
  j2.claims.push(p2.id);
  p2.job = j2;
  p2.leg = { kind: 'work', t: 0, x: p2.x, y: p2.y, seg: 0 };
  p2.hand = null;
  assert(Carts.take(st2, h2, p2.id, true) > 0, 'a cart taken');
  p2.x = st2.w.hx[f2.fields[0].tile] + 400;
  p2.y = st2.w.hy[f2.fields[0].tile];
  A.release(st2, p2);
  const c2 = h2.carts.find((c) => c.at);
  assert(c2 && c2.by === null && !Carts.oxOut(st2, h2), 'the cart stands where the pawn was');
  assert(
    st2.lying.some((l) => l.kind === 'leftCart'),
    'a hand is to fetch it',
  );
  assert.deepStrictEqual(checkState(st2), []);
}
// released at its goal's site (VB-993): the goal's next hand takes the cart up where it stands (VB-1814), not a hand sent for it
{
  const st3 = Sim.seed(world(), 1, 'populous', null, { spring: true }),
    D = VB['sim/doing'];
  const h3 = st3.households.find(
    (h) =>
      !h.dissolved && h.members.filter((id) => st3.pawns[id].age >= 14).length >= 2 && VB['sim/herds'].hasTeam(st3, h),
  );
  const f3 = st3.farmsteads[h3.farmstead],
    fd3 = f3.fields[0];
  const [p3, q3] = h3.members
    .filter((id) => st3.pawns[id].alive && st3.pawns[id].age >= 14)
    .map((id) => st3.agents[id]);
  A.release(st3, p3);
  A.placeAtHome(st3, p3);
  const j3 = J.post(st3, 'manure:site' + st3.t, 'manure', { type: 'household', id: h3.id }, fd3.tile, {
    field: fd3,
    farm: f3,
  });
  j3.claims.push(p3.id);
  p3.job = j3;
  p3.leg = { kind: 'work', t: 0, x: p3.x, y: p3.y, seg: 0 };
  p3.hand = null;
  assert(Carts.take(st3, h3, p3.id, true) > 0, 'a cart taken');
  p3.x = st3.w.hx[fd3.tile];
  p3.y = st3.w.hy[fd3.tile];
  A.release(st3, p3);
  const c3 = h3.carts.find((c) => c.at);
  h3.carts.splice(0, h3.carts.length, c3); // the household's one cart: the one at the site is the only one there is
  assert(c3 && c3.at.tile === fd3.tile && c3.by === null, 'the cart stands at the site');
  // the next hand: the cart is free to it, at the site; taken up there, out with it, and no lying cart is left for a hand to fetch
  A.release(st3, q3);
  A.placeAtHome(st3, q3);
  j3.claims.push(q3.id);
  q3.job = j3;
  const g3 = D.goalOf(st3, q3);
  assert(
    D.VIEW.free(st3, g3, q3, 'cart') && D.VIEW.place(st3, g3, q3, 'cart') === fd3.tile,
    'the cart at the site is free to the next hand, there',
  );
  const s3 = D.ask(st3, q3);
  assert(
    s3 && s3.prim === 'fetch' && D.placeOf(st3, q3, s3) === fd3.tile,
    `its first step fetches the cart at the site: ${s3 && s3.prim}`,
  );
  q3.x = st3.w.hx[fd3.tile];
  q3.y = st3.w.hy[fd3.tile];
  assert(D.takeCart(st3, q3) > 0 && c3.by === q3.id && !c3.at, 'taken up where it stands');
  assert(!(st3.lying || []).some((l) => l.kind === 'leftCart'), 'no lying cart is left for a hand to fetch');
}
// VB-1814 review F2: a cart and a pile of grain at one tile; once the cart's own goal has a hand leading it away (its lying cart in hand),
// the grain's goal's hand neither counts it free there nor takes it up: it is in one hand, not two
{
  const st4 = Sim.seed(world(), 1, 'populous', null, { spring: true }),
    D = VB['sim/doing'];
  const h4 = st4.households.find(
    (h) =>
      !h.dissolved && h.members.filter((id) => st4.pawns[id].age >= 14).length >= 2 && VB['sim/herds'].hasTeam(st4, h),
  );
  const f4 = st4.farmsteads[h4.farmstead],
    T = f4.fields[0].tile,
    own = { type: 'household', id: h4.id };
  const [p4, q4] = h4.members
    .filter((id) => st4.pawns[id].alive && st4.pawns[id].age >= 14)
    .map((id) => st4.agents[id]);
  for (const x of [p4, q4]) {
    A.release(st4, x);
    A.placeAtHome(st4, x);
  }
  const c4 = h4.carts[0];
  h4.carts.splice(1); // the household's one cart
  Object.assign(c4, { by: null, at: { tile: T, x: st4.w.hx[T], y: st4.w.hy[T], t: st4.t } });
  Lying.leave(st4, 'leftCart', 1, T, own, { of: { cart: { kind: c4.kind, built: c4.built } } });
  Lying.leave(st4, 'leftGrain', 30, T, own, { of: { parts: { barley: 30 } } });
  // the cart's goal: its hand at T takes the lying cart up and leads it away
  const jc4 = J.post(st4, 'leftCart:h' + h4.id, 'leftCart', own, T, {});
  jc4.claims.push(p4.id);
  p4.job = jc4;
  p4.x = st4.w.hx[T];
  p4.y = st4.w.hy[T];
  assert(
    D.load(st4, p4, { good: 'leftCart' }) === 1 && p4.hand.from && p4.hand.from.cart,
    "the lying cart taken up by its goal's hand",
  );
  assert(c4.at && c4.by === null, 'the cart is not free until it is home');
  // the grain's goal at T: its hand there finds no cart standing
  const jg4 = J.post(st4, 'leftGrain:h' + h4.id, 'leftGrain', own, T, {});
  jg4.claims.push(q4.id);
  q4.job = jg4;
  const g4 = D.goalOf(st4, q4);
  assert(!D.VIEW.free(st4, g4, q4, 'cart'), 'a cart led away is not free to another goal at its tile');
  q4.x = st4.w.hx[T];
  q4.y = st4.w.hy[T];
  D.takeCart(st4, q4);
  assert(c4.by === null && c4.at, 'nor taken up there by its hand');
}
console.log('standingcart ok');
