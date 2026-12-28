// @suite integration
// VB-2247: the worn tools are carried to the smithy (sim/mending; Kim, 24 Dec 2026: nothing teleports, all is paid in full). On a tiny world of
// two villages a head whose tools go to a neighbour's forge sends one of the household there with all that are worn and the iron it has for
// them, when their wear costs more than the way; they lie there while the smith mends them, and their work at home goes at a wooden
// tool's pace, wearing nothing; mended, they are fetched with the grain that pays. With no smith to take them they come home as they went.
// A played head decides itself. Invariants hold.
const assert = require('assert');
const VB = require('../src/load.js'),
  Sim = VB.sim;
const { tinyWorld, tinyState } = require('./lib/tiny.js');
const { checkState } = require('./lib/invariants.js');
const { setTools, setHours, layTools, SPREAD } = require('./lib/tools.js');
const { YEAR, DAY, TICKS, cal } = VB['sim/rules'];
const I = VB['sim/ironwork'],
  M = VB['sim/mending'],
  T = VB['sim/toolset'],
  Stores = VB['sim/stores'],
  Norms = VB['sim/norms'],
  Records = VB['sim/facilityrecords'],
  { KINDS } = VB['sim/kinds'],
  { journeyOf } = VB['sim/journeyplan'],
  { attach, command } = VB['sim/controller'];
const near = (a, b) => Math.abs(a - b) < 1e-6,
  IRON = 'metal/iron',
  WORN = ['spade', 'axe'];

// The world anew in winter (`season`): a smith's household and a client with a worn spade and axe, `iron` blooms, grain and a year of
// tooled work behind it
function setting({ iron = 0, season = 3, grain = 400 } = {}) {
  const st = tinyState(
    tinyWorld(Array.from({ length: 14 }, () => '.'.repeat(70))),
    [
      { at: [10, 8], farms: 1, sizes: [6] },
      { at: [34, 8], farms: 1, sizes: [5] },
    ],
    { seed: 4 },
  );
  st.t = YEAR + (season * YEAR) / 4 + DAY + 5; // lint-allow: owner a test sets the clock
  st.tick = Math.round(st.t * TICKS); // lint-allow: owner a test sets the clock
  const [smith, client] = st.households,
    forge = st.farmsteads[smith.farmstead];
  Records.seedOn(st, forge, 'smithy');
  Stores.put(st, smith, 'charcoal', 10, 'charburn');
  for (const h of [smith, client]) {
    setTools(h, 1, 1);
    Stores.take(st, h, IRON, Stores.heldOf(h, IRON), 'plot');
    Stores.take(st, h, 'grain', Stores.grainOf(h), { kind: 'plot' });
  }
  Stores.put(st, smith, IRON, 2, 'plot');
  Stores.put(st, smith, 'grain', 400, { kind: 'plot' }, { barley: 400 });
  if (grain) Stores.put(st, client, 'grain', grain, { kind: 'plot' }, { barley: grain });
  if (iron) Stores.put(st, client, IRON, iron, 'plot');
  for (const t of WORN) T.setCondition(client, t, 0.6);
  setHours(client, 400, 0, 1);
  for (const h of [smith, client]) attach(st, h.holder).auto = false; // only what the test asks of them
  VB.resetCounts();
  return { st, smith, client, forge };
}
const steady = (st) => {
  Sim.refreshRoles(st);
  assert.deepStrictEqual(checkState(st).slice(0, 3), [], 'invariants');
};
const until = (st, ok, hours, why) => {
  for (let i = 0; i < hours && !ok(); i++) Sim.advance(st, 1);
  assert(ok(), why);
};
const send = (st, hh, target = hh.holder) =>
  command(st, { actor: hh.holder, verb: 'toSmith', target, source: 'player' });
const mends = (st, smith) => {
  const out = [];
  KINDS.mendtools.available(st, smith, st.farmsteads[smith.farmstead], cal(st.t), (key, site, x) => {
    if (x.client !== undefined) out.push([x.client, x.tool]);
  });
  return out;
};

// there with the worn tools and the iron, mended while they lie there, and home again with the price paid at the forge
for (const iron of [1, 0]) {
  const { st, smith, client, forge } = setting({ iron });
  assert.deepStrictEqual(mends(st, smith), [], 'at home, the worn tools are not yet the smith’s to mend');
  assert.strictEqual(send(st, client), true, 'the head sends one of the household');
  assert(journeyOf(st, client.id, 'smith'), 'a journey of the plan');
  const his = Stores.heldOf(smith, IRON);
  until(st, () => client.mending, 24, 'on the way the next morning');
  const took = st.away.find((x) => x.smith).smith.iron;
  assert.deepStrictEqual(client.mending.tools, WORN, 'with every tool that is worn, and none that is sound');
  const need = WORN.reduce((n, t) => n + I.mendIronOf(client, t, true), 0);
  assert(near(took, iron ? need : 0), 'and the iron it has for them');
  assert(near(Stores.heldOf(client, IRON), iron - took), 'out of its store');
  assert.strictEqual(client.mending.lies, null, 'the tools are on the road');
  steady(st);
  until(st, () => client.mending.lies !== null, 12, 'laid down at the smithy');
  assert(near(Stores.heldOf(smith, IRON) - his, took), 'the iron with the smith');
  assert.deepStrictEqual(
    mends(st, smith),
    WORN.map((t) => [client.id, t]),
    'now the smith has them to mend, all of them',
  );
  assert(
    st.away.some((x) => x.smith && x.back),
    'its bearer still on the way home',
  );
  steady(st);

  // meanwhile its work goes at a wooden tool's pace, and wears nothing
  const fell = { kind: 'wood', owner: { type: 'household', id: client.id } },
    share = T.shareOf(client, 'axe');
  assert(near(T.rate(st, fell), 1 - share + share * T.WEAR.wooden), 'felling as with a wooden tool');
  T.wear(st, fell, 10);
  assert.strictEqual(T.condition(client, 'axe'), 0.6, 'and the axe at the forge wears nothing');
  assert(!I.wantsNew(st, client, 'axe'), 'nor is it ordered new');
  until(st, () => st.away.length === 0, 24, 'its bearer home');
  assert(client.mending, 'without the tools');
  assert(!M.ready(st, client), 'not to be fetched yet');

  // the smith mends them: the price is owed on them, with the metal where the smith gave it
  let jobs = 0;
  while (mends(st, smith).length)
    for (const [, tool] of mends(st, smith)) {
      KINDS.mendtools.done(st, { client: client.id, tool }, smith);
      jobs++;
    }
  assert(WORN.every((t) => T.condition(client, t) > 0.9 - 1e-9) && jobs >= 2, 'mended');
  const lent = iron ? 0 : his - Stores.heldOf(smith, IRON),
    left = client.mending.iron;
  assert(near(client.mending.due, WORN.reduce((n, t) => n + (jobs / 2) * I.mendPrice(t), lent * Norms.norm('worth', IRON))), 'its hours and the metal owed'); // prettier-ignore
  assert(M.ready(st, client), 'to be fetched');
  const due = Math.max(0, client.mending.due - left * Norms.norm('worth', IRON)),
    grain = Stores.grainOf(smith);
  assert.strictEqual(send(st, client), true, 'sent for');
  until(st, () => client.mending.called, 24, 'one on the way for them');
  const back = st.away.find((x) => x.smith);
  assert(back.smith.fetch && near(back.smith.grain, due), `with the grain that pays: ${due}`);
  assert.deepStrictEqual(mends(st, smith), [], 'the smith works them no more');
  steady(st);
  until(st, () => client.mending.lies === null, 12, 'taken up at the forge');
  assert(Stores.grainOf(smith) > grain, 'and paid for there');
  assert(near(T.rate(st, fell), 1 - share + share * T.WEAR.wooden), 'not yet in use');
  until(st, () => !client.mending, 24, 'home');
  assert(T.rate(st, fell) > 1 - share + share * 0.89, 'and in use again');
  assert(forge.household === smith.id && VB.count.smithTrips === 2 && VB.count.toolsCarried === 2, 'two ways');
  steady(st);
}

// the bearer dead on the way home from the smithy: what was laid down lies there still, with its iron
{
  const { st, client } = setting({ iron: 1 });
  send(st, client);
  until(st, () => client.mending && client.mending.lies !== null, 48, 'laid down');
  const laid = { ...client.mending };
  assert(laid.iron > 0, 'with iron');
  VB['sim/lifecycle'].killPawn(st, st.away.find((x) => x.smith).pawn, 'illness');
  assert.deepStrictEqual(client.mending, laid, 'the lot at the smithy is as it was');
  steady(st);
}

// one who cannot pay in grain owes the rest: a debt, or goodwill
{
  const { st, smith, client, forge } = setting({ grain: 0 });
  layTools(st, client, forge, WORN);
  for (const t of WORN) I.mended(st, client, t);
  const due = client.mending.due;
  client.mending.lies -= M.MENDING.wait * DAY; // lint-allow: owner a test lets them lie a season
  assert(M.ready(st, client), 'after a season they are fetched as they are');
  Stores.put(st, client, 'grain/rye', 0.5, { kind: 'plot' });
  send(st, client);
  until(st, () => client.mending.called, 24, 'on the way for them');
  const lent = VB['sim/obligations']
      .due(st, { type: 'household', id: client.id }, 'debtor', 'loan')
      .reduce((n, o) => n + o.lent, 0),
    goodwill = VB['sim/relations'].goodwillOf(st, smith.holder).reduce((n, x) => n + x.balance, 0);
  assert(near(lent + goodwill + st.away.find((x) => x.smith).smith.grain, due), 'paid in full all the same');
  steady(st);
}

// the smithy gone meanwhile: the tools and the iron come home as they went
{
  const { st, client, forge } = setting({ iron: 1 });
  send(st, client);
  until(st, () => client.mending, 24, 'on the way');
  Records.raze(st, forge, 'smithy');
  until(st, () => !client.mending, 24, 'home again');
  assert(near(Stores.heldOf(client, IRON), 1) && T.condition(client, 'axe') === 0.6, 'as they went');
  steady(st);
}

// the bearer dies on the way: his household has its tools and its iron
{
  const { st, client } = setting({ iron: 1 }),
    who = client.members.find((id) => id !== client.holder && VB['sim/ages'].atLeast(st, st.pawns[id], 'youth'));
  assert.strictEqual(send(st, client, who), true, 'another of the household sent');
  until(st, () => client.mending, 24, 'on the way');
  VB['sim/lifecycle'].killPawn(st, who, 'illness');
  assert(!client.mending, 'the tools in use at home');
  assert(near(Stores.heldOf(client, IRON), 1), 'and the iron');
  steady(st);
}

// the year's hours its head reckons by: last year's, or this year's so far where that is more; none of a tally left from before that
{
  const { st, client } = setting(), // in year 1
    of = (year, now, last) => {
      setHours(client, last, now, year);
      return Math.round(T.toolYear(st, client, 'axe') / SPREAD.axe);
    };
  assert.deepStrictEqual([of(1, 10, 40), of(1, 40, 10)], [40, 40], 'this year begun');
  assert.strictEqual(of(0, 10, 40), 10, "before this year's first work, last year's");
  assert.strictEqual(of(-1, 10, 40), 0, 'two years without work: none');
}
// a head on its own: it goes when the year's wear costs more hours than the way takes, and a tool whose work stands waiting stays
{
  const { st, client } = setting();
  attach(st, client.holder).auto = true;
  setHours(client, 0, 0, 1);
  M.review(st, client);
  assert.strictEqual(journeyOf(st, client.id, 'smith'), null, 'tools hardly used are not worth the way');
  setHours(client, 1200, 0, 1);
  const forge = M.smithyOf(st, client).id;
  assert(M.worthTheWay(st, client, forge, WORN), 'much used, they are');
  assert(!M.worthTheWay(st, client, forge, []), 'nothing worn, no way');
  M.review(st, client);
  assert(journeyOf(st, client.id, 'smith'), 'planned');
  assert.strictEqual(M.smithView(st, client.id).planned, true, 'and shown so');
}
{
  const { st, client } = setting();
  assert.strictEqual(M.smithWhy(st, client), null, 'worn tools and a smith');
  M.review(st, client);
  assert.strictEqual(journeyOf(st, client.id, 'smith'), null, 'a head on its own commands decides itself');
  assert.deepStrictEqual(M.smithView(st, client.id).tools, WORN, 'and is shown what is worn');
  setTools(client, 1);
  assert.match(String(send(st, client)), /no tool needs the smith/, 'nothing to take');
}
console.log('mending ok: the worn tools to the smithy and home again, paid for in full');
