// @suite extended
// A child's say on the phone screen (design.md section 5; Kim, 28 Dec 2026; sim/childask): where a head adds work to the plan, a played
// child asks its head: the ring marks it "?", the answer is said at once, and the build menu's button asks by name.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__work = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__work'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    const at = (js) => page.evaluate((s) => window.__work(s), js),
      tap = (sel) => page.locator(sel).first().click();
    // the played head's eldest child at home, 12 years old and close to its parent, is played instead
    const kid = await at(`{ setSpeed(0); const { id } = playedHouse(), k = kidsHome(id)[0];
      if (k !== undefined) { st.pawns[k].born = st.t - 12 * 1152 - 1; st.pawns[k].age = 12;
        for (const m of ['ale', 'treasures', 'bull']) for (let n = 0; n < 3; n++) VB['sim/relations'].remember(st, id, k, m);
        Sim.uninhabit(st); Sim.inhabit(st, k); Sim.setAuto(st, k, false); }
      stopIntro(); redraw('all'); k; }`);
    assert.ok(Number.isInteger(kid), 'a child at home');
    await dismissLife(page);
    const head = await at('askedOf()');
    assert.ok(Number.isInteger(head) && head !== kid, 'the child asks its head');
    // a free tile offers the sowing with a question mark, and its second tap asks: the head's plan takes it
    const tile = await at(`{ const { hh, f } = playedHouse(), i = VB['sim/fieldplans'].pickField(st, f, hh);
      centreOn(i, false); ui.at = i; redraw('all'); i; }`);
    const plant = page.locator('.u2-ract[data-hud="chain"][data-chain="plant"]');
    await plant.waitFor();
    assert.strictEqual(await plant.locator('i s').textContent(), '?', 'marked as an ask');
    await plant.evaluate((b) => b.click());
    await page.locator('.u2-ract[data-chain="plant"][aria-expanded="true"]').evaluate((b) => b.click());
    await page.waitForFunction(() => window.__work('!!ui.msg'));
    assert.match(await at('ui.msg.text'), /says (yes|no): /, 'answered at once');
    const planned = await at(`Sim.planView(st, ${head}).tasks.some((t) => t.kind === 'plant' && t.site === ${tile})`);
    assert.strictEqual(planned, /says yes/.test(await at('ui.msg.text')), 'in the plan by a yes alone');
    // the build menu's button asks by name
    await at(`ui.at = -1; ui.msg = null; buildMode(); redraw('all');`);
    const name = await at(`st.pawns[${head}].given`);
    await at(`{ const { f } = playedHouse(), x = trayPart(f, 'out').concat(trayPart(f, 'main')).flatMap((q) => q.items).flatMap(traySizes)
      .find((y) => y.s === 'can' && y.kind && y.kind !== 'gift'); ui.tray = 'out'; trayPick(x.k); redraw('all'); }`);
    const go = page.locator('[data-hud="traybuild"]').first();
    await go.waitFor();
    assert.strictEqual((await go.textContent()).trim(), `Ask ${name}`, 'the button asks by name');
    await at(`VB['sim/childask'].CHILDASK.base = 5; 0`); // a head that says yes to anything: the card stays and says so
    await go.evaluate((b) => b.click());
    await page.locator('.u2-tcard', { hasText: `${name} says yes: ` }).waitFor();
    // the great house is asked for too: refused for what it lacks, never for who asks
    const whys =
      await at(`{ const { f } = playedHouse(), S = ['main', 'small', 'out'].flatMap((k) => trayPart(f, k)).flatMap((q) => q.items);
      JSON.stringify(S.flatMap(traySizes).filter((x) => x.k === 'hall').map((x) => x.why || '')); }`);
    assert.ok(JSON.parse(whys).length > 0, 'the great house is listed');
    assert.ok(!/only the head/.test(whys), whys);
    // a job at a tile goes into the child's own plan, whatever its head's plan holds; once there it is not offered again
    const jobs =
      await at(`{ const { id, hh, f } = playedHouse(), adds = (i) => placeView(i, id, hh, f).acts.filter((a) => a.data.hud === 'planadd');
      ui.bmode = false; let out = 'none';
      Sim.advance(st, 24 * 20 + ((34 - (st.t % 24)) % 24)); // summer, at ten in the morning, with work on the tiles about
      for (let i = 0; i < st.w.N && out === 'none'; i++) { if (!Sim.opportunities(st, id).some((o) => o.site === i && o.verb === 'work' && o.why === null)) continue;
        const a = adds(i)[0]; if (!a) continue; const key = a.data.target;
        const was = Sim.plan(st, ${head}, 'add', { key }); const still = adds(i).some((x) => x.data.target === key);
        const r = Sim.plan(st, id, 'add', { key }); out = JSON.stringify({ was, still, r, again: adds(i).some((x) => x.data.target === key) }); }
      out; }`);
    assert.strictEqual(
      jobs,
      '{"was":true,"still":true,"r":true,"again":false}',
      'a job is offered until it is in its own plan',
    );
    assert.deepStrictEqual(errors, []);
    console.log('browser-childask ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
