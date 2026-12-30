// @suite extended
// What the plan strip's bars say, by touch on a phone's screen, a household planned by hand (Kim, 30 Dec 2026): a bar keeps its length
// wherever it is put, as the played pawn stops at 18:00 like everyone else; one whose hour passes before its work begins moves to where it
// will begin, and the hours it may run over are on its card, not striped on the bar; a season's rite, a harvest's drying and a helper who
// comes later are no overlap. `node tests/browser-bars.js OUTDIR` also leaves pictures there.
const assert = require('assert');
const { onPhone, SPRING } = require('./lib/phone');
onPhone('browser-bars', process.argv[2], async (page, { at, drag, frames, shot }) => {
  const G = JSON.parse(await at(SPRING)),
    drawn = async () => (await at(`ui.aheadHTML = ''; redraw('all'); 1`), frames()),
    reds = () => page.locator('.u2-ahead .u2-lover').count(),
    // the bar of the plan's task i as drawn, its pin and the agenda's hours of it, from today's midnight
    bar = async (i = 0) =>
      JSON.parse(
        await at(`(() => { const t = VB['sim/steps'].taskPlan(st, played()).tasks[${i}], e = taskEntry(agendaNow(), t),
          p = ui.lanePins.map.get(lanePinId(t)), b = document.querySelector('.u2-ahead .u2-lbar.mine[data-i="${i}"]'), d = Math.floor(st.t / 24) * 24;
          return JSON.stringify({ now: st.t - d, px: b.offsetWidth, t0: p.t0 - d, t1: p.t1 - d, e: [e.starts - d, e.ends - d], day: d }); })()`),
      );
  await at(`{ for (let i = VB['sim/steps'].taskPlan(st, played()).tasks.length; i--; ) playerPlan('remove', { i });
    playerPlan('add', { plant: ${G.fields[0]}, hand: [played()] }); 1; }`);
  await drawn();

  // ---- one length, wherever it is put ----
  const first = await bar();
  assert.ok(
    first.px > 60 && first.t1 > 24 + 6 && first.t1 < 48,
    `a field's work, more than a day: ${JSON.stringify(first)}`,
  );
  for (const h of [0, 6, 24, 30, 48, 54]) {
    assert.strictEqual(await at(`playerPlan('start', { i: 0, start: ${first.day + 6 + h} })`), true);
    await drawn();
    const b = await bar();
    assert.strictEqual(b.t0, 6 + h);
    assert.ok(Math.abs(b.px - first.px) <= 1, `as long ${h} hours on: ${b.px} px, ${first.px} px`);
  }
  await drag('.u2-ahead .u2-lbar.mine', G.me, 1.55);
  const put = await bar();
  assert.ok(put.t0 === 24 + 12 && Math.abs(put.px - first.px) <= 1, `dropped on an afternoon: ${JSON.stringify(put)}`);
  await shot('length.png');

  // ---- its hour gone by before it is begun: it moves on, and is no longer than its work ----
  await at(`playerPlan('remove', { i: 0 }); playerPlan('add', { plant: ${G.fields[0]}, hand: [played()] }); 1`);
  await drawn();
  await at(`Sim.queue(st, played(), { actor: played(), verb: 'idle', args: { until: st.t + 51 } }); 1`);
  for (const h of [0, 6, 6, 9]) {
    await at(`Sim.advance(st, ${h}); 1`);
    await drawn();
    const b = await bar();
    assert.ok(
      b.e[0] > b.now + 12 && Math.abs(b.t0 - b.e[0]) < 0.2 && Math.abs(b.t1 - b.e[1]) < 1.5,
      `it stands where it will be done: ${JSON.stringify(b)}`,
    );
  }
  assert.ok(
    !(await at(`getComputedStyle(document.querySelector('.u2-ahead .u2-lbar.mine')).backgroundImage`)).includes(
      'repeating',
    ),
    'no stripes on a bar',
  );
  assert.deepStrictEqual(
    JSON.parse(
      await at(
        `JSON.stringify([laneHours(12, 13), laneHours(12, 23), laneHours(7, 12), laneHours(3, 4), laneHours(5)])`,
      ),
    ),
    ['1d', '1–2d', '7h–1d', '3–4h', '5h'],
    'a card says how long it takes, on to how long if it goes slowly',
  );
  await page.locator('.u2-ahead .u2-lbar.mine').first().tap();
  await frames();
  assert.match(await page.locator('.u2-lpop .u2-facts').innerText(), /^1(½|\.5)?(–\S+)?d/);
  await shot('late.png');

  // ---- no false red ----
  await at(`{ ui.lpop = null; const { f, hh } = playedHouse(), L = () => VB['sim/steps'].taskPlan(st, played()).tasks;
    for (let i = L().length; i--; ) playerPlan('remove', { i });
    Sim.advance(st, 24 * (2 + Math.ceil((st.t % 24) / 24)) - (st.t % 24) + 6);
    const o = ${G.other};
    st.holyToday = { day: Math.floor(st.t / 24), by: { [o]: { from: st.t + 6, to: st.t + 8, kind: 'rite', of: -1, village: f.village, went: false } } }; // lint-allow: owner a test calls the parish together
    playerPlan('add', { plant: ${G.fields[1]}, hand: [o] }); 1; }`);
  await drawn();
  assert.strictEqual(
    await page.locator(`.u2-lane[data-m="${G.other}"] .u2-lbar.other`).count(),
    1,
    'the rite is on her lane',
  );
  assert.strictEqual(await reds(), 0, 'her work is laid round the rite');

  // a helper who comes later: the shared work stands on her lane from when her own is done
  const clear = `st.holyToday = null; for (let i = VB['sim/steps'].taskPlan(st, played()).tasks.length; i--; ) playerPlan('remove', { i });`, // lint-allow: owner the test's rite is over
    // the nearest tile a felling can be given at, for member m
    fell = (
      m,
      n,
    ) => `{ const { f } = playedHouse(), far = (t) => Math.hypot(w.hx[t] - w.hx[f.house], w.hy[t] - w.hy[f.house]);
      [...Array(w.N).keys()].sort((a, b) => far(a) - far(b)).some((t) => playerPlan('add', { wood: t, n: ${n}, hand: [${m}] }) === true); }`,
    start = async (...hs) => {
      for (const [i, h] of hs.entries())
        assert.strictEqual(
          await at(`playerPlan('start', { i: ${i}, start: Math.floor(st.t / 24) * 24 + ${h} })`),
          true,
        );
      await drawn();
    };
  await at(
    `{ ${clear} Sim.advance(st, 30 - (st.t % 24)); ${fell(G.other, 3)} playerPlan('add', { plant: ${G.fields[2]}, hand: [played(), ${G.other}] }); 1; }`,
  );
  await start(30, 30);
  const lane = await page
    .locator(`.u2-lane[data-m="${G.other}"] .u2-lbar.mine`) // the plan's tasks: a rite may fall on the day too
    .evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect()).map((r) => [r.left, r.right]));
  assert.strictEqual(lane.length, 2, 'her felling, and the field she helps at');
  lane.sort((p, q) => p[0] - q[0]);
  assert.ok(lane[1][0] >= lane[0][1] - 1.5, `she helps once her felling is done: ${JSON.stringify(lane)}`);
  assert.strictEqual(await reds(), 0, 'no overlap');

  // hay and sheaves drying: other work the afternoon they were cut is no overlap, whichever day the task is put on
  const cut = async (what, n) => {
    await at(`{ ${clear} Sim.advance(st, 30 - (st.t % 24)); ${what} ${fell(G.me, 1)} 1; }`);
    await drawn();
    assert.strictEqual(await reds(), 0, `${n}: none as the agenda lays them`);
    for (const d of [0, 24, 48]) {
      const e = JSON.parse(
        await at(
          `{ const e = taskEntry(agendaNow(), VB['sim/steps'].taskPlan(st, played()).tasks[0]); JSON.stringify(e.steps.map((s) => s.hours.mid)); }`,
        ),
      );
      assert.ok(e.length === 2 && e[0] < 9, `${n}: cut in a morning, then carried: ${e}`);
      await start(d + 6, d + 14);
      assert.strictEqual(await reds(), 0, `${n}: none ${d} hours on`);
    }
    await start(6, 9);
    assert.ok((await reds()) > 0, `${n}: other work while it is cut is one`);
  };
  await at(`{ while (Sim.cal(st.t).season !== 1 || Sim.cal(st.t).sday < 2) Sim.advance(st, 24); 1; }`);
  await cut(
    `{ const { f } = playedHouse(), far = (t) => Math.hypot(w.hx[t] - w.hx[f.house], w.hy[t] - w.hy[f.house]);
      [...Array(w.N).keys()].sort((a, b) => far(a) - far(b)).some((t) => playerPlan('add', { hay: t, hand: [played(), ${G.other}] }) === true); }`,
    'hay',
  );
  await at(
    `{ while (Sim.cal(st.t).season !== 2) Sim.advance(st, 24); for (const x of playedHouse().f.fields) Object.assign(x, { crop: 'barley', stage: 'ripe' }); 1; }`,
  );
  await cut(`playerPlan('add', { harvest: ${G.fields[0]}, n: 4, hand: [played()] });`, 'sheaves');
  await shot('drying.png');
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
