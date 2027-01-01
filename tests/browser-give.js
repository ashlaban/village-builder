// @suite extended
// The player's gift in the new interface (Kim, 6 Dec 2026): another farm's house is named by its farm and offers Give on its ring; its
// first tap unfolds the walk there with the number of rations beside it, a pull on it up or down sets the amount, and its second tap adds the gift
// to the plan as an ordinary task (sim/giftplan).
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__give = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__give'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
      }),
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
    const name = await page.evaluate(() =>
      window.__give(`setSpeed(0); {
        const f = st.farmsteads[st.households[st.pawns[played()].household].farmstead],
          g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null);
        stopIntro(); ui.at = g.house; cam.z = zt = 1.6; cam.x = w.hx[g.house]; cam.y = w.hy[g.house] + 40; vel.x = vel.y = 0;
          redraw('all'); g.name; }`),
    );
    await page.waitForTimeout(500);
    const head = await page.locator('.u2-anch.place h2').innerText();
    assert.strictEqual(head, name, `another farm's house is named by its farm: ${head}`);
    const give = page.locator('.u2-ract', { hasText: 'Give' }).first();
    assert.match(await give.textContent(), /Give 10/, 'Give offers 10 rations first');
    await give.click();
    await page.waitForSelector('.u2-pull[data-of="give"]');
    // the unfolded act says what the gift adds to one's standing (Kim, 25 Dec 2026)
    const adds = () =>
      page.evaluate(() => {
        const m = /Standing \+([\d.]+)/.exec(document.getElementById('u2').innerHTML);
        return m ? Number(m[1]) : null;
      });
    const small = await adds();
    assert.ok(small > 0, `what 10 rations add to the status: ${small}`);
    await dismissLife(page); // a life-event card would take the drag (page/ui2life)
    await page.waitForTimeout(300); // the number laid out before it is read
    // a finger on the number: pulled up it grows and down it falls, though each step draws it anew; the act and its number agree
    const num = page.locator('.u2-pull'),
      given = async () => {
        const r = await page.locator('.u2-ract.open').innerText();
        assert.match(r, new RegExp(`Give ${await num.locator('b').innerText()}\\b`), 'the act says the number');
        return Number(/Give (\d+)/.exec(r)[1]);
      },
      last = Number(await num.getAttribute('aria-valuemax')),
      cdp = await page.context().newCDPSession(page),
      touch = (type, x, y) =>
        cdp.send('Input.dispatchTouchEvent', { type, touchPoints: /End|Cancel/.test(type) ? [] : [{ x, y }] }),
      pull = async (dy, off = 0, end = 'touchEnd') => {
        const r = await num.boundingBox(),
          x = r.x + r.width / 2,
          y = r.y + r.height / 2 + off;
        await touch('touchStart', x, y);
        for (let k = 1; dy && k <= 8; k++) await touch('touchMove', x, y + (dy * k) / 8);
        await touch(end);
        await page.waitForTimeout(100);
      };
    await pull(-40);
    const more = await given();
    assert.ok(more > 11 && more < last, `pulled up a little, a little more: ${more} of ${last}`);
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'give-pull.png') });
    await pull(20);
    assert.ok((await given()) < more, 'pulled down, less');
    const was = await given();
    await pull(0, -12);
    assert.strictEqual(await given(), was + 1, 'a tap on its upper half adds one');
    await pull(0, 12);
    assert.strictEqual(await given(), was, 'and on its lower half takes one');
    for (const dy of [0, -60]) {
      await pull(dy, 0, 'touchCancel');
      assert.strictEqual(await given(), was, 'a touch the phone took leaves the number as it was (page/away)');
    }
    await num.press('ArrowUp');
    assert.strictEqual(await given(), was + 1, 'and an arrow key does as well');
    await pull(-330);
    assert.strictEqual(await given(), last, 'pulled far, the most one carrier takes');
    assert.ok((await adds()) > small, `more rations add more: ${small} to ${await adds()}`);
    await page.locator('.u2-ract', { hasText: 'Give' }).first().click();
    const tasks = await page.evaluate(() =>
      window.__give(`JSON.stringify((planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'give'))`),
    );
    const T = JSON.parse(tasks);
    assert.strictEqual(T.length, 1, `the gift is a task of the plan: ${tasks}`);
    assert.strictEqual(T[0].n, last, `of the rations chosen: ${tasks}`);
    // the portrait's standing (Kim, 25 Dec 2026): the crown's chip, and a tap on it unfolds the parts and the place among the farms
    await page.click('#u2Face');
    await page.waitForSelector('#u2Facep [data-k="status"]');
    await page.waitForTimeout(500); // a panel just opened takes no tap (page/ui2hud)
    await page.click('#u2Facep [data-k="status"]');
    await page.waitForSelector('#u2Facep .u2-stand li');
    assert.match(
      await page.locator('#u2Facep .u2-srank').innerText(),
      /In the village[\s\S]*Of all farms/,
      'the place',
    );
    // and beside it the renown (Kim, 26 Dec 2026), its words behind a tap
    await page.click('#u2Facep [data-k="renown"]');
    assert.match(await page.locator('#u2Facep .u2-pinfo').innerText(), /Renown \d+, built up over the years/);
    // the house's Ale evening (Kim, 25 Dec 2026): with barrels in store and none called in the village, two taps call it; its chip then
    // says how many said yes, or the panel that nobody can come
    await page.evaluate(() =>
      window.__give(`{
        const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead];
        VB['sim/stores'].put(st, hh, 'ale', 3, 'brew');
        VB['sim/stores'].put(st, hh, 'hanging', 1, { kind: 'plot', grade: 2 });
        st.occasions = st.occasions.filter((o) => o.kind !== 'ale');
        st.rng.occasions.fix = 0; // every chance comes up
        u2.facep.hidden = true; ui.at = f.house; centreOn(f.house); u2Epoch++; redraw('all'); }`),
    );
    const ale = page.locator('[data-hud="aleevening"]').first();
    await page.waitForTimeout(500);
    if (!(await ale.isVisible())) await page.locator('[data-hud="ringgrp"][aria-label^="Home"]').click();
    await ale.click();
    await page.waitForTimeout(500);
    // its hangings are up for the guests: told before, and on the card of what came of it (VB-2288)
    const up = page.locator('[data-k="alehang"]');
    assert.match(await up.innerText(), /\+\d/, 'what the hangings are worth to the guests');
    await ale.click();
    await page.waitForSelector('[data-k="aletonight"]');
    await page.evaluate(() =>
      window.__give(`{
        const hh = st.households[st.pawns[played()].household], f = st.farmsteads[hh.farmstead];
        st.record.push({ t: st.t, kind: 'aleEvening', pawn: hh.holder, n: 6, farm: f.id, village: f.village, text: '',
          gains: { barrels: 1, guests: 6, liked: 6, goodwill: 7, status: 0.03, treasures: VB['sim/finery'].seen(st, hh) } });
        u2Epoch++; redraw('all'); }`),
    );
    const BOOK = '#u2Acol [data-k="alert-life"]';
    await page.waitForSelector(BOOK);
    if ((await page.getAttribute(BOOK, 'aria-pressed')) === 'false') await page.click(BOOK);
    await page.locator('#u2Acol [data-life-badge]').last().click();
    const done = page.locator('#u2Life .u2-lifecard').first();
    await done.locator('details summary').first().click();
    assert.match(
      await done.innerText(),
      /The ale evening is over[^]*hangings were up: each guest thinks about \d+ better/,
    );
    if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, 'ale-over.png') });
    await dismissLife(page);
    // the wish to marry, on the portrait of one the played pawn may marry: set by a tap, taken back by the next
    const mate = await page.evaluate(() =>
      window.__give(`{
        const single = (id) => st.living.find((x) => x !== id && Sim.wishView(st, id, x)),
          me = st.living.find((id) => st.pawns[id].household !== null && single(id) !== undefined);
        Sim.inhabit(st, me); ui.at = -1; u2.facep.hidden = false; ui.face = single(me); u2Epoch++; redraw('all'); ui.face; }`),
    );
    const wish = () => page.evaluate(() => window.__give(`Sim.wishesOf(st, played()).match`));
    const chip = page.locator('#u2Facep [data-hud="wishmatch"]');
    await dismissLife(page);
    await page.waitForTimeout(500);
    await chip.click();
    assert.strictEqual(await wish(), mate, 'the wish is set');
    await page.waitForSelector('#u2Facep [data-hud="wishmatch"][aria-pressed="true"]');
    await page.waitForTimeout(500);
    await chip.click();
    assert.strictEqual(await wish(), null, 'and taken back');
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    console.log(`browser-give: Give at ${name}, ${last} rations by its number, planned as a task`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
