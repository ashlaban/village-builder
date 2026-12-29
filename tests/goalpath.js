// @suite fast
// The way to a goal (sim/goalpath): from a workshop back through what it needs to the acts open now, on one farm by a small wood, with its
// stores and the ground's clay and ore set by hand.
const assert = require('assert');
const VB = require('../src/load.js'),
  { tinyWorld, tinyState, tileAt } = require('./lib/tiny.js');
const G = VB['sim/goalpath'],
  Stores = VB['sim/stores'],
  Records = VB['sim/facilityrecords'],
  Makings = VB['sim/makings'],
  { DIG } = VB['sim/dig'],
  { hexSteps } = VB['sim/hex'],
  { DEPOSIT } = VB['world/geology'];
const BLOOMERY = 'furnace/bloomery',
  IRON = 'metal/iron';
const rows = Array.from(
  { length: 24 },
  (_, r) => '.'.repeat(30) + (r > 8 && r < 14 ? 'FFFF' : '....') + '.'.repeat(26),
);
const w = tinyWorld(rows, { stones: 200 });
w.deposit = new Uint8Array(w.biome.length);
w.depositLeft = new Uint16Array(w.biome.length);
const st = tinyState(w, [{ at: [20, 11], farms: 1 }], { seed: 3, still: true });
const hh = st.households[st.liveHouseholds[0]],
  f = st.farmsteads[hh.farmstead];
const hold = (good, n) => {
  Stores.take(st, hh, good, Stores.heldOf(hh, good), 'plot');
  if (n > 0) Stores.put(st, hh, good === 'stone' ? 'stone/granite' : good, n, 'plot');
};
// The ground: no deposit but one of each kind asked for, on a free tile `steps` from the house
const free = (steps) =>
  [...w.biome.keys()].find(
    (t) => hexSteps(w, f.house, t) === steps && !st.used.has(t) && !w.water[t] && !w.treesMax[t],
  );
function ground(at) {
  w.deposit.fill(0);
  const out = {};
  for (const [kind, steps] of Object.entries(at)) {
    const t = free(steps);
    assert.ok(t !== undefined && DEPOSIT[kind]);
    w.deposit[t] = DEPOSIT[kind];
    w.depositLeft[t] = 200;
    out[kind] = t;
  }
  return out;
}
const names = (step) => G.nextActs(step).map((a) => (a.do === 'work' ? `${a.kind} ${a.good} ${a.n}` : a.do));
const need = (step, k) => step.needs.find((p) => p.k === k);
const goods = ['stone', 'clay', IRON, 'ore/bog', 'ore/iron', 'charcoal', 'wood'];
const store = (o) => goods.forEach((g) => hold(g, o[g] ?? 0));
const smithy = () => G.goalPath(st, hh.id, 'smithy');

// all it asks is there: begin it, as the making's own check says
const wants = Makings.makingOf('smithy').needs(st, hh, f);
const blooms = wants.find((p) => p.k === IRON).need;
ground({ CLAY: 8, BOG_IRON: 10 });
store({ stone: 40, [IRON]: 10 });
assert.strictEqual(smithy().state, 'now');
assert.deepStrictEqual(G.nextActs(smithy()), [{ do: 'project', what: 'smithy' }]);
assert.strictEqual(Makings.makingOf('smithy').why(st, hh, f, {}), null, 'and its check agrees');

// the plan's own case: iron short, the bloomery it is smelted in short of clay alone, so dig clay
const { CLAY } = ground({ CLAY: 8, BOG_IRON: 10 });
store({ stone: 40, clay: 1, 'ore/bog': 40, charcoal: 40 });
{
  const s = smithy();
  assert.strictEqual(s.state, 'later');
  const iron = need(s, IRON);
  assert.ok(!iron.met && iron.ways[0].act.kind === 'smelt', 'iron is smelted');
  const furnace = need(iron.ways[0], BLOOMERY);
  assert.ok(!furnace.met && need(furnace.ways[0], 'clay').ways.length === 1, 'in a bloomery, which lacks clay');
  assert.deepStrictEqual(G.nextActs(s), [{ do: 'work', kind: 'dig', good: 'clay', n: 1, tile: CLAY }]);
}
// with the clay home the bloomery may be begun; with the bloomery standing the smelting may
hold('clay', 2);
assert.deepStrictEqual(G.nextActs(smithy()), [{ do: 'project', what: BLOOMERY }]);
Records.seedOn(st, f, BLOOMERY);
assert.deepStrictEqual(names(smithy()), [`smelt ${IRON} ${Math.ceil(blooms)}`]);
// and with no ore and no charcoal, the digging and the burning, each for all the blooms
hold('ore/bog', 0);
hold('charcoal', 0);
assert.deepStrictEqual(names(smithy()).sort(), [
  `burncharcoal charcoal ${3 * Math.ceil(blooms)}`,
  `dig ore/bog ${4 * Math.ceil(blooms)}`,
]);
Records.raze(st, f, BLOOMERY);

// the same loads are not counted twice: stone enough for either is not enough for both
store({ stone: 4, clay: 2, 'ore/bog': 40, charcoal: 40 });
assert.ok(wants.find((p) => p.k === 'stone').need <= 4, 'the smithy alone has stone enough');
{
  const p = need(smithy(), 'stone');
  assert.ok(!p.met && p.need === 8 && p.have === 4, `the bloomery's stone and its own: ${p.have} of ${p.need}`);
  assert.ok(names(smithy()).includes('pick stone 4'), names(smithy()).join());
}

// clay is fetched from as far as a workshop's is, and where none lies so near the way is shut
store({ stone: 40, 'ore/bog': 40, charcoal: 40 });
ground({ CLAY: DIG.reach + 5, BOG_IRON: 10 });
assert.deepStrictEqual(names(smithy()), ['dig clay 2']);
ground({ BOG_IRON: 10 });
{
  const s = smithy();
  assert.deepStrictEqual(G.nextActs(s), [], 'nothing to be done');
  assert.strictEqual(s.state, 'never');
  assert.strictEqual(
    need(need(need(s, IRON).ways[0], BLOOMERY).ways[0], 'clay').ways[0].why,
    'there is no clay in reach',
  );
}
hold('stone', 0);
assert.deepStrictEqual(G.nextActs(smithy()), [], 'nor stone picked for what cannot be had');
ground({ CLAY: 8 });
hold('ore/bog', 0);
assert.strictEqual(need(smithy(), IRON).ways[0].why, 'there is no iron ore in reach');

// it says what the making's check says of a workshop that stands, asks nothing of a household without a farm, and changes nothing
Records.seedOn(st, f, 'smithy');
store({ stone: 40, [IRON]: 10 });
assert.deepStrictEqual([smithy().state, smithy().why], ['held', `${f.name} has a smithy`]);
Records.raze(st, f, 'smithy');
assert.strictEqual(G.goalPath(st, hh.id, 'nosuch'), null);
store({});
const before = JSON.stringify(VB.sim.save(st));
smithy();
assert.strictEqual(JSON.stringify(VB.sim.save(st)), before, 'a read');
// every workshop answers, and every good it names has a way
for (const what of VB['sim/workshops'].SHOPS.keys())
  for (const p of G.goalPath(st, hh.id, what).needs) assert.ok(p.met || G.WAYS_TO[p.k], `a way to ${p.k}`);

// --- the household's goal (sim/goal): set by its head alone; its charcoal is given out at once, projects held off or not; its stone the player
// orders by the load (tests/stones-task.js)
{
  const Sim = VB.sim,
    head = hh.holder,
    set = (what, actor = head) => Sim.command(st, { actor, verb: 'setGoal', args: { what }, source: 'player' }),
    has = (re) => [...st.jobs.keys()].some((k) => re.test(k)),
    other = hh.members.find((id) => id !== head);
  ground({ CLAY: 8, BOG_IRON: 10 });
  store({});
  Sim.inhabit(st, head);
  Sim.setAuto(st, head, false);
  Sim.advance(st, 12);
  store({});
  assert.ok(!has(/^(pick|quarry|burncharcoal):/), 'nothing asked for without a goal');
  assert.match(String(set('smithy', other)), /only the head/);
  assert.match(String(set('nosuch')), /no goal nosuch/);
  assert.strictEqual(set('smithy'), true);
  assert.strictEqual(Sim.goalOf(st, hh), 'smithy');
  assert.ok(has(/^burncharcoal:/) && !has(/^(pick|quarry):/), [...st.jobs.keys()].join());
  assert.strictEqual(VB['sim/workshops'].goalLacks(st, hh, 'stone'), 4);
  // the bloomery on the way begun: it is waited for, and nothing is dug for a second
  store({ stone: 40, clay: 2 });
  assert.strictEqual(
    Sim.command(st, { actor: head, verb: 'project', target: hh.id, args: { what: BLOOMERY }, source: 'player' }),
    true,
  );
  {
    const way = need(need(smithy(), IRON).ways[0], BLOOMERY).ways[0];
    assert.deepStrictEqual([way.state, way.needs], ['held', []]);
    assert.ok(!names(smithy()).some((n) => n.startsWith('dig clay')), names(smithy()).join());
  }
  store({});
  assert.strictEqual(set(null), true);
  assert.strictEqual(Sim.goalOf(st, hh), null, 'taken back');
  assert.strictEqual(VB['sim/workshops'].goalLacks(st, hh, 'stone'), 0);
  set('smithy');
  Records.seedOn(st, f, 'smithy');
  assert.strictEqual(Sim.goalOf(st, hh), null, 'reached');
  assert.match(String(set('smithy')), /has a smithy/);
}
// --- a neighbour that sells: buying stands beside the household's own work, and opens a way where the land gives none
{
  const st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [20, 11], farms: 2 }], { seed: 3, still: true }),
    [me, other] = st.liveHouseholds.map((id) => st.households[id]),
    Woodsale = VB['sim/woodsale'],
    path = () => G.goalPath(st, me.id, 'smithy'),
    iron = () => need(path(), IRON).ways,
    buys = () => iron().find((s) => s.act.do === 'buy');
  Stores.put(st, me, 'stone/granite', 40, 'plot');
  assert.strictEqual(path().state, 'never', 'no ore, and nobody sells iron');
  assert.strictEqual(buys(), undefined);
  Stores.put(st, other, IRON, 12, 'plot');
  VB['sim/board'].countAll(st);
  assert.strictEqual(iron()[0].state, 'never', 'its own work is shut still');
  assert.strictEqual(path().state, 'later');
  const [act] = G.nextActs(path());
  assert.deepStrictEqual([act.do, act.good, act.from], ['buy', IRON, other.id]);
  const row = VB.sim.forSale(st, me.holder).find((x) => x.good === IRON);
  assert.deepStrictEqual([row.n, row.price, row.from], [act.n, act.price, act.from], 'as the notice board has it');
  // the order made as the player makes it: the way waits for it, and no second errand is begun
  VB.sim.inhabit(st, me.holder);
  const order = { actor: me.holder, verb: 'buyGood', target: act.from, args: { good: IRON }, source: 'player' };
  assert.strictEqual(VB.sim.command(st, order), true);
  assert.ok(Woodsale.onOrder(st, me, IRON) > 0, 'on order');
  assert.deepStrictEqual([buys().state, buys().act.from, path().state], ['held', -1, 'held']);
  assert.deepStrictEqual(G.nextActs(path()), []);
}
// --- a building of the house and yard: what it waits for is another building, or land (sim/homegoals)
{
  const Sim = VB.sim,
    st = tinyState(tinyWorld(rows, { stones: 200 }), [{ at: [20, 11], farms: 2 }], { seed: 3, still: true }),
    hh = st.households[st.liveHouseholds[0]],
    f = st.farmsteads[hh.farmstead],
    path = (what) => G.goalPath(st, hh.id, `home/${what}`),
    next = (what) => G.nextActs(path(what)).map((a) => `${a.do} ${a.what}`),
    { HOMES } = VB['sim/homegoals'];
  const at = (rung, grade) => ([f.rung, f.grade] = [rung, grade]);
  at('shelter', 'ground');
  for (const what of HOMES.values())
    assert.deepStrictEqual(next(what), ['build cottage'], `${what}: at a shelter the cottage comes first`);
  at('cottage', 'ground');
  assert.deepStrictEqual(next('hall'), ['build timber', 'build foundation']);
  assert.deepStrictEqual(next('walls'), ['build foundation']);
  assert.strictEqual(path('timber').state, 'now');
  // the farmhouse put in the plan: it is waited for, and the foundation is left to do
  Sim.inhabit(st, hh.holder);
  Sim.setAuto(st, hh.holder, false);
  const set = (what) =>
    Sim.command(st, { actor: hh.holder, verb: 'setGoal', args: { what: `home/${what}` }, source: 'player' });
  assert.strictEqual(set('hall'), true);
  assert.strictEqual(Sim.goalOf(st, hh), 'home/hall');
  assert.match(String(set('barn')), /has it already/);
  assert.strictEqual(Sim.plan(st, hh.holder, 'add', { upgrade: f.house, what: 'timber' }), true);
  assert.strictEqual(need(path('hall'), 'home/timber').ways[0].why, 'it is in the plan');
  assert.deepStrictEqual(next('hall'), ['build foundation']);
  // both there: the great house itself, where there is land for it, and none where every hex beside the yard is another's
  at('timber', 'stone');
  assert.deepStrictEqual(next('hall'), ['build hall']);
  const beside = [...Array(6).keys()].map((k) => st.w.nb[f.house * 6 + k]);
  for (const t of beside) st.used.add(t);
  [f.fields, f.meadows] = [[], []]; // nor its own
  const land = () => need(path('hall'), 'home/land').ways[0];
  assert.deepStrictEqual([land().state, next('hall')], ['held', []]);
  assert.match(land().why, /more than you can pay/);
  Stores.put(st, hh, 'grain', 9000, { kind: 'plot' }, { barley: 9000 });
  assert.deepStrictEqual(G.nextActs(path('hall')), [{ do: 'land', from: land().act.from, price: land().act.price }]);
  // sheaves or hay on it: it can be bought later, and what else the goal waits for may be begun meanwhile
  for (const s of VB['sim/court'].courtSites(st, f, 'bought')) s.holding.held = 1;
  assert.match(land().why, /once its crop or hay is in/);
  at('cottage', 'ground');
  assert.deepStrictEqual(next('hall'), ['build foundation'], 'meanwhile, the farmhouse in the plan');
  at('timber', 'stone');
  st.farmsteads.forEach((g) => ([g.fields, g.meadows] = [[], []]));
  assert.deepStrictEqual([path('hall').state, next('hall')], ['never', []]);
  assert.match(land().why, /none for sale/);
  at('hall', 'stone');
  assert.strictEqual(Sim.goalOf(st, hh), null, 'reached');
  // how it ended is told until the player puts it away, past the review that lets it go
  assert.match(Sim.goalOver(st, hh).why, /has it already/);
  hh.goalOver = hh.goal;
  hh.goal = undefined;
  assert.strictEqual(Sim.goalOver(st, hh).what, 'home/hall');
  Sim.command(st, { actor: hh.holder, verb: 'setGoal', args: { what: null }, source: 'player' });
  assert.strictEqual(Sim.goalOver(st, hh), null, 'put away');
}
// --- a mill for the village (sim/millgoal): its farms and its meeting's yes, or a gift; then the loads, whoever holds them
let begun = 0;
for (const wet of [true, false]) {
  const Sim = VB.sim,
    Mill = VB['sim/mill'],
    w = tinyWorld(Array(18).fill('.'.repeat(28)), { seed: 7, stones: 200 }),
    brook = tileAt(w, 9, 3);
  if (wet) [w.river[brook], w.fresh[brook]] = [1, VB['world/water'].FRESH.BROOK];
  const st = tinyState(w, [{ at: [9, 9], farms: 3, sizes: [5, 5, 5] }], { seed: 7, herds: true }),
    v = st.villages[0],
    [hh, other] = v.farmsteads.map((id) => st.households[st.farmsteads[id].household]),
    path = () => G.goalPath(st, hh.id, 'mill'),
    acts = () => G.nextActs(path()).map((a) => (a.do === 'mill' ? `${a.act} ${a.kind}` : `${a.kind} ${a.good} ${a.n}`)),
    meets = () => need(path(), 'mill/yes').ways.find((x) => x.act.act === 'village').why,
    kind = wet ? 'mill' : 'windmill';
  v.alderman = hh.holder;
  VB['sim/graph'].single(st, 'alderman', v.id, v.alderman);
  Sim.inhabit(st, hh.holder);
  assert.strictEqual(
    Sim.command(st, { actor: hh.holder, verb: 'setGoal', args: { what: 'mill' }, source: 'player' }),
    true,
  );
  const last = v.farmsteads.pop();
  assert.ok(!need(path(), 'mill/farms').met && !acts().some((a) => a.startsWith('gift')), 'two farms: no mill yet');
  // one more farm begun is waited for, never a second one asked for; once it stands, its people are chosen
  const said = () => need(path(), 'mill/farms').ways[0].why,
    kid = hh.members.find((id) => VB['sim/records'].childrenOf(st, hh.holder).includes(id) && st.pawns[id].age >= 18),
    farm = { what: 'heirFarm', ...(kid === undefined ? {} : { heir: kid }) };
  if (Sim.command(st, { actor: hh.holder, verb: 'project', target: hh.id, args: farm, source: 'player' }) === true) {
    begun++;
    const p = VB['sim/projects'].projectsOf(st, 'household', hh.id).find((x) => x.what === 'plot');
    assert.deepStrictEqual([said(), acts()], ['the new farm is being built', []]);
    p.open = p.steps.length - 1;
    p.steps[p.open].done = p.steps[p.open].hours;
    VB['sim/cottageplan'].finishCottageStage(st, p);
    assert.match(said() ?? '', /^$|nobody can take it yet/);
    assert.deepStrictEqual(
      acts().map((a) => a.split(' ')[0]),
      said() === null ? ['let'] : [],
    );
    VB['sim/projects'].drop?.(st, p);
    st.plans.projects.household.set(hh.id, []);
  }
  v.farmsteads.push(last);
  assert.deepStrictEqual(acts(), [`gift ${kind}`], 'it may be given at once');
  // the village about to agree to it: its giving may be spared
  const [no, yea] = Mill.wants(st, v).voices ?? [0, 0];
  assert.strictEqual(G.nextActs(path())[0].spare, yea > no);
  if (!wet) {
    assert.match(meets(), /no brook/);
    continue;
  }
  for (const g of st.farmsteads) g.meadows = g.meadows.filter((m) => hexSteps(w, m.tile, brook) > 1); // none its pond would flood
  const [, yes] = /^(\d) of 3 farms/.exec(meets());
  Mill.meeting(st, v.id);
  const vote = st.record.find((e) => e.kind === 'millVote');
  assert.deepStrictEqual([vote.n, !!v.mill], [+yes, +yes > 1], 'the voices it told are the ones given');
  assert.ok(v.mill && need(path(), 'mill/yes').met, 'agreed');
  // the loads: another farm's count, and what is short is gathered
  assert.deepStrictEqual(
    path()
      .needs.slice(2)
      .map((p) => [p.k, p.need]),
    [
      ['millstones', 2],
      ['stone', 10],
      ['timber', 20],
    ],
  );
  Stores.put(st, other, 'stone/granite', 7, 'plot');
  assert.ok(need(path(), 'millstones').met, 'of a neighbour’s rock');
  assert.ok(acts().includes('pick stone 3'), acts().join());
  Stores.put(st, other, 'stone/granite', 7, 'plot');
  Stores.put(st, hh, 'timber', 20, 'plot');
  assert.deepStrictEqual([path().state, acts()], ['held', []]);
  assert.match(path().why, /hews the millstones/);
  // it ends with the mill
  Records.make(st, 'mill', brook, { type: 'village', id: v.id }, st.t);
  assert.deepStrictEqual([Sim.goalOf(st, hh), path()], [null, null], 'reached');
}
assert.ok(begun, 'a farm was begun for the mill');
console.log('goalpath ok');
