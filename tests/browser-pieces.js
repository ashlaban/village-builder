// @suite extended
// A crop's work in pieces (page/ui2edit; Kim, 29 and 30 Dec 2026), in real Chromium by touch on a phone's screen. Behind the card's Edit: the
// scissors stand in the middle of the work, slide to any patch and step by one, and cut where they stand; the border between two pieces is
// slid, and joined by a tap; a piece dragged to another member is theirs, and pieces once cut stay apart until they are joined. A second
// face ticked on the card puts that member at the same bar (Kim, 30 Dec: "They stay on one bar together"), ticked off it is off it, and the
// card stays open; a piece, or a field picked, is shared alone. The bars stay where they stood through it all.
// `node tests/browser-pieces.js OUTDIR` leaves screenshots.
const assert = require('assert');
const { onPhone, SPRING } = require('./lib/phone');
const card = (hud, more = '') => `.u2-lpop [data-hud="${hud}"]${more}`,
  own = (m) => `.u2-lane[data-m="${m}"] .u2-lbar.mine[aria-label*="Plough"]`;

onPhone('browser-pieces', process.argv[2] || null, async (page, { at, plan, tap, drag, slide, frames, shot }) => {
  const G = JSON.parse(await at(SPRING));
  await frames();
  // the eldest child is of age
  const third = await at(
      `{ const m = playedHouse().hh.members.find((x) => ![played(), ${G.other}].includes(x)); st.pawns[m].born -= 15 * 48 * Sim.DAY; st.pawns[m].age += 15; redraw('all'); bPawns().some((p) => p.ok && p.id === m) ? m : null; }`,
    ),
    crop = async () => (await plan()).filter((t) => t[0] === 'plant'),
    // the pieces as Edit shows them: [their patches]; the sums on both sides of what is held
    row = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('.u2-lpiece')].map((b) => +b.getAttribute('aria-label').split(' ')[0]),
      ),
    sums = async () => (await page.locator(card('ldo')).textContent()).match(/\d+/g)?.join() ?? '',
    acts = async () => (await page.locator(card('ldo')).locator('b').allTextContents()).map(Number),
    of = async (m) => (await crop()).filter((t) => t[3].includes(m)).reduce((n, t) => n + (t[4] ?? 49), 0),
    go = async (sel) => (await tap(sel), await frames()),
    grip = async (sel, patches, hold) => {
      const r = await page.locator('.u2-lpieces').boundingBox(),
        b = await page.locator(sel).first().boundingBox();
      await slide(b.x + 16, b.y + 16, (patches * r.width) / 147, 0, hold);
    },
    left = async (sel) => (await page.locator(sel).first().boundingBox()).x;
  assert.ok(third !== null, 'three hands');

  // ---- cut ----
  const x0 = await left(own(G.me)),
    bar = await page.locator(own(G.me)).boundingBox();
  // a finger's tap slides a little, and opens the card all the same; the card stands before the alerts, which reach down to it
  await slide(bar.x + 30, bar.y + 14, 11, 6);
  assert.strictEqual(await page.locator(card('ledit')).count(), 1, 'a tap that slid opens the card');
  assert.strictEqual((await crop())[0][2], null, 'and moves nothing');
  const over = await page.evaluate(() => {
    const [c, ...alerts] = ['#u2Lpop', '#u2Acol > *'].flatMap((q) => [...document.querySelectorAll(q)]),
      r = c.getBoundingClientRect(),
      on = alerts.map((x) => x.getBoundingClientRect()).filter((b) => b.right > r.left + 8 && b.bottom > r.top + 8);
    return on.every((b) =>
      c.contains(document.elementFromPoint((Math.max(b.left, r.left) + b.right) / 2, b.bottom - 4)),
    );
  });
  assert.ok(over, 'the card before the alerts');
  await go(card('ledit'));
  assert.deepStrictEqual(await row(), [147]);
  assert.deepStrictEqual(await acts(), [73, 74], 'the scissors in the middle');
  await shot('edit.png');
  await grip('.u2-lgrip.snip', -33);
  assert.ok(Math.abs((await acts())[0] - 40) <= 1, `slid to any patch, ${await sums()}`);
  assert.strictEqual((await crop()).length, 3, 'nothing is cut yet');
  await grip('.u2-lgrip.snip', 49 - (await acts())[0] + 2);
  assert.deepStrictEqual(await acts(), [49, 98], 'the end of a field catches them');
  await go(card('lnudge', '[data-by="1"]'));
  assert.deepStrictEqual(await acts(), [50, 97], 'one more');
  await go('.u2-lgrip.snip');
  assert.deepStrictEqual(await row(), [50, 97], 'cut there');
  assert.strictEqual(await page.locator(own(G.me)).count(), 2, 'two bars on the lane');
  assert.strictEqual(await of(G.me), 147, 'both are still the one who had it');
  assert.ok(Math.abs((await left(own(G.me))) - x0) < 1, 'the first stands where the bar stood');
  assert.strictEqual(await page.locator('.u2-ahead .u2-lover').count(), 0, 'the second right behind it');
  await shot('cut.png');

  // ---- the border slid, and joined ----
  await grip('.u2-lgrip.link', 30, 'slid.png');
  const [a, b] = await row();
  assert.ok(Math.abs(a - 80) <= 1 && a + b === 147, `the border moved: ${a} and ${b}`);
  await go(card('lnudge', '[data-by="-1"]'));
  assert.deepStrictEqual(await row(), [a - 1, b + 1], 'the arrows move the border held');
  await go('.u2-lgrip.link');
  assert.deepStrictEqual(await row(), [147], 'joined');
  assert.ok(
    (await crop()).every((t) => t[4] === null),
    'whole fields again',
  );
  assert.strictEqual(await page.locator(own(G.me)).count(), 1);

  // ---- a piece dragged to another ----
  await go('.u2-lgrip.snip');
  await go(card('ledit'));
  assert.strictEqual(await page.locator('.u2-ledit').count(), 0, 'Done');
  const [mine] = [73];
  await drag(`${own(G.me)} >> nth=1`, G.other, 1.1);
  assert.deepStrictEqual([await of(G.me), await of(G.other)], [mine, 147 - mine]);
  await go(own(G.other));
  await go(card('ledit'));
  await shot('given.png');
  assert.deepStrictEqual(await row(), [73, 74], 'both pieces are shown, whosever they are');
  await grip('.u2-lgrip.link', -23);
  assert.ok(Math.abs((await of(G.other)) - 97) <= 1 && (await of(G.me)) + (await of(G.other)) === 147, 'the one more');
  await go(card('ledit'));
  await drag(own(G.other), G.me, 2.6);
  assert.strictEqual(await page.locator(own(G.me)).count(), 2, 'given back it is a piece still, till it is joined');
  await drag(`${own(G.me)} >> nth=1`, G.me, 0.6);
  assert.strictEqual(await page.locator(own(G.me)).count(), 2, 'before the other too');
  await go(own(G.me));
  await go(card('ledit'));
  await go('.u2-lgrip.link');
  assert.deepStrictEqual(await row(), [147]);
  await go(card('ledit'));

  // ---- shared by the faces ----
  await at(
    `playerPlan('lay', { tasks: [{ task: { plant: VB['sim/steps'].taskPlan(st, played()).tasks.find((t) => t.kind === 'plant').site }, start: null }] })`,
  );
  await frames();
  const face = (m) => card('lhand', m === null ? ':not([data-hand])' : `[data-hand="${m}"]`),
    parts = async () => Promise.all([G.me, G.other, third].map(of)),
    pressed = () => page.locator(card('lhand', '[aria-pressed="true"]')).count();
  const people = async () => (await crop()).map((t) => t[3]),
    ghost = (m) => page.locator(`${own(m)}.ghost`).count(),
    all = (who) => [who, who, who];
  assert.strictEqual(await pressed(), 1);
  await go(face(G.other));
  assert.deepStrictEqual(await people(), all([G.me, G.other]), 'both at all of it: one bar');
  assert.strictEqual(await pressed(), 2, 'the card is open still, both faces ticked');
  assert.deepStrictEqual([await page.locator(own(G.me)).count(), await ghost(G.me), await ghost(G.other)], [1, 0, 1]);
  const [his, hers] = await Promise.all([own(G.me), own(G.other)].map((x) => page.locator(x).first().boundingBox()));
  assert.ok(
    hers.x > his.x - 1 && hers.x < his.x + 30 && Math.abs(hers.x + hers.width - his.x - his.width) < 1,
    'the same bar on the lane of each, on hers from when the rite is over',
  );
  await shot('shared.png');
  await go(face(third));
  assert.deepStrictEqual(await people(), all([G.me, G.other, third]));
  await go(face(third));
  await go(face(G.me));
  assert.deepStrictEqual(await people(), all([G.other]), 'the first taken off');
  assert.strictEqual(await pressed(), 1, 'the card is open still, on the lane of who is left');
  await go(face(null));
  assert.deepStrictEqual(await people(), all([]), 'whoever is free');
  assert.strictEqual(await page.locator(own('u')).count(), 1);
  await go(face(G.me));
  assert.deepStrictEqual(await people(), all([G.me]), 'given to one');
  assert.ok(Math.abs((await left(own(G.me))) - x0) < 1, 'behind the felling its lane holds');
  // a piece of it alone, its border tuned while two are at it
  await go(card('ledit'));
  await go('.u2-lgrip.snip');
  await go(card('ledit'));
  await go(face(G.other));
  assert.deepStrictEqual(await parts(), [147, 73, 0], 'the first piece is for both, the second for the one');
  await go(card('ledit'));
  assert.strictEqual(await page.locator('.u2-lpiece.on .u2-lface').count(), 2, 'the faces of both on their piece');
  await grip('.u2-lgrip.link', 25);
  assert.ok(Math.abs((await of(G.other)) - 98) <= 1 && (await of(G.me)) === 147, 'the border moved');
  const ends = (await Promise.all([0, 1].map((k) => page.locator(own(G.me)).nth(k).boundingBox()))).map((b) => [
    b.x,
    b.x + b.width,
  ]);
  assert.ok(ends[0][1] <= ends[1][0] + 6, `the second still behind it: ${ends}`); // its outline while its card is open
  await shot('shared-piece.png');
  await go(card('ledit'));
  await go(face(G.other));
  await go(card('ledit'));
  await go('.u2-lgrip.link');
  await go(card('ledit'));
  assert.deepStrictEqual(await parts(), [147, 0, 0]);
  assert.strictEqual((await crop()).length, 3, 'whole fields again');
  // the field picked alone
  await go(card('lfield') + ' >> nth=1');
  await go(face(G.other));
  assert.deepStrictEqual(await people(), [[G.me], [G.me, G.other], [G.me]], 'that field alone');

  // ---- worked: the bars hold their place, each its share done ----
  const was = await left(own(G.me));
  for (let k = 0; k < 9; k++) await at(`Sim.advance(st, 6); redraw('all'); 1`);
  await frames();
  await shot('worked.png');
  const pins = JSON.parse(
    await at(
      `JSON.stringify(VB['sim/steps'].taskPlan(st, played()).tasks.filter((t) => t.kind === 'plant').map((t) => ui.lanePins.map.get(lanePinId(t))?.frac ?? null))`,
    ),
  );
  assert.ok(pins.every((f) => f !== null && f >= 0 && f <= 1) && pins.some((f) => f > 0), `their shares done: ${pins}`);
  assert.ok((await left(own(G.me))) <= was + 1);

  // ---- reaped, its sheaves drying: the line begins with the next field, which is reaped meanwhile ----
  await at(`{ const { f } = playedHouse(), L = () => VB['sim/steps'].taskPlan(st, played()).tasks;
    for (let i = L().length; i--; ) playerPlan('remove', { i });
    while (Sim.cal(st.t).season !== 2) Sim.advance(st, Sim.DAY);
    for (const x of f.fields) Object.assign(x, { crop: 'barley', stage: 'ripe', part: 1 }); // sown whole
    for (const x of f.fields) playerPlan('add', { harvest: x.tile });
    for (const i of [0, 1, 2]) playerPlan('hand', { i, hand: [played()] });
    const r = playerPlan('cut', { ids: st.plans.households.get(playedHouse().hh.id).ahead.filter((s) => s.what.goal.kind === 'harvest').map((s) => s.id),
      pieces: [{ n: 8, hand: [played()], start: null }, { n: 139, hand: [played()], start: null }] });
    ui.lpop = null; redraw('all'); if (r !== true) throw r; 1; }`);
  let dry = false;
  for (let k = 0; k < 12 && !dry; k++) {
    await at(`Sim.advance(st, 6); redraw('all'); 1`);
    dry = await at(`(() => { const [a, b] = agendaNow().plan, t = VB['sim/steps'].taskPlan(st, played()).tasks[0];
      return Sim.cal(st.t).hour < 12 && t.got >= t.n && a.starts > st.t + 12 && b.starts < st.t + 6; })()`);
  }
  assert.ok(dry, 'eight patches reaped and waiting to be carried, the rest under way');
  await frames();
  await shot('drying.png');
  const [now, first] = await Promise.all([left('.u2-lnow'), left(`.u2-lane[data-m="${G.me}"] .u2-lbar.mine`)]);
  assert.ok(first < now + 20, `the first bar begins now, not when the sheaves are dry: ${first}, now ${now}`);

  // a piece taken off the plan: the field is not wholly planned, so its alert has the fix again
  const whole = (tile) => at(`alertPlanned('harvest', ${tile})`),
    [cut] = (await plan()).map((t) => t[1]);
  assert.strictEqual(await whole(cut), true);
  await at(`playerPlan('remove', { i: 1 })`);
  assert.strictEqual(await whole(cut), false);

  // ---- a household that plans for itself has no Edit ----
  await at(`Sim.setAuto(st, played(), true); ui.lpop = null; redraw('all'); 1`);
  await frames();
  assert.strictEqual(
    await at(`Object.values(LANE_POPS).some((x) => x.work && laneEditButton(x)) && !!laneOwn()`),
    false,
  );
}).catch((e) => {
  console.error(e);
  process.exit(1);
});
