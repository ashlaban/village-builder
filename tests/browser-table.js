// @suite extended
// The bargaining table (Kim, 26 Dec 2026; page/ui2table): Decide on "Ask for the hand" unfolds it in place of the list, custom's goods on
// it; a good is changed on the slider and one added, the bar following; Ask makes the offer with those terms and the asker's yes. A head
// who falls short names other terms: the match comes back in the alert column, its table shows them beside the old ones, Change and
// Offer name others, and Yes betroths the two.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__e = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__e'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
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
    await page.waitForFunction(() => !document.getElementById('u2Decwrap').hidden);
    const ev = (code) => page.evaluate((c) => window.__e(c), code);
    await page.addStyleTag({ content: '#u2Life { display: none !important; }' }); // the life events, over the page
    await ev('setSpeed(0)');
    // the head of a house with a son to marry, whose bride has a head of her own
    const found = await ev(`(() => {
      for (let q = 0; q < 200; q++) {
        if (q) Sim.advance(st, 24);
        for (const h of st.liveHouseholds) {
          const hh = st.households[h];
          if (hh.holder === null || hh.farmstead === null) continue;
          for (const d of Sim.decisions(st, hh.holder)) {
            if (d.key !== 'ask' || d.args.for === hh.holder || st.pawns[d.args.for].sex !== 'm') continue;
            const T = Sim.askTable(st, hh.holder, d.args);
            if (!T || T.them === d.args.partner || T.lean < 0.5 || !(T.goods.gift.cow > 0 || T.goods.gift.grain > 0)) continue;
            hh.grain.barley += 1500; // the means for a couple
            Sim.inhabit(st, hh.holder);
            alertsStale();
            redraw('all');
            return decId(Sim.decisions(st, hh.holder).find((x) => x.key === 'ask' && x.args.for === d.args.for && x.args.partner === d.args.partner));
          }
        }
      }
      return null;
    })()`);
    assert(found, 'a head with a son to marry');
    await page.waitForTimeout(300);
    await page.click('#u2Dec');
    await page.locator('[data-dec="take"]').evaluateAll((L, id) => L.find((b) => b.dataset.id === id).click(), found);
    await page.waitForSelector('.u2-table .u2-tmeter');
    assert.strictEqual(await page.locator('.u2-drow').count(), 0, 'the table in place of the list');
    assert.strictEqual(
      await page
        .locator('.u2-tacts button')
        .allTextContents()
        .then((x) => x.join()),
      'Close,Ask',
    );
    // who would move, and where (Kim, 28 Dec 2026): the bride, to the farm the couple live at
    const mover = page.locator('.u2-textra [data-say*=" would move to "]');
    assert.strictEqual(await mover.count(), 1, 'the one who would move is told');
    if (process.env.SHOTS) {
      await mover.click();
      await page.screenshot({ path: path.join(process.env.SHOTS, 'table-movers.png'), scale: 'device' });
    }
    // custom's goods, each a tap from the slider; the bar follows
    const lean = () => ev('tableRead().lean'),
      at = await lean();
    await page.locator('.u2-tcols .r [data-table="lot"]').first().click();
    const slide = page.locator('.u2-tslide input');
    await slide.fill('0');
    const none = await lean();
    assert(none < at, `nothing given, less willing: ${at} to ${none}`);
    await slide.fill(await slide.getAttribute('max'));
    assert((await lean()) > none, 'more given, more willing');
    await page.locator('.u2-tcols .r .add').click();
    await page.locator('.u2-tcols .r [data-table="new"]').first().click();
    assert((await page.locator('.u2-tcols .r [data-table="lot"]').count()) >= 2, 'a good added');
    // a hanging of each house's (sim/heirlooms): named by its picture, with what it shows, and told to be hers
    await ev(`(() => {
      const T = tableRead(), give = (id, grade) =>
        VB['sim/stores'].put(st, st.households[st.pawns[id].household], 'hanging', 1, { kind: 'plot', grade });
      for (const [id, grade] of [[T.them, 1], [T.them, 3], [played(), 2]]) give(id, grade);
      drawTable();
    })()`);
    await page.locator('.u2-tcols > div:not(.r) .add').click();
    await page.locator('.u2-tcols [data-table="new"][data-good="hanging/3"]').click();
    assert.strictEqual(
      await page.locator('.u2-lot[data-good="hanging/3"]').getAttribute('title'),
      '1 hanging with riders and ships',
    );
    assert.strictEqual(await page.locator('.u2-textra [data-say*="goes to her daughters"]').count(), 1);
    if (process.env.SHOTS) {
      await page.locator('.u2-textra [data-say*="goes to her daughters"]').click();
      await page.screenshot({ path: path.join(process.env.SHOTS, 'table-hanging.png'), scale: 'device' });
    }
    await ev(`(() => {
      for (const id of [tableRead().them, played()]) {
        const hh = st.households[st.pawns[id].household];
        VB['sim/stores'].take(st, hh, 'hanging', VB['sim/stores'].heldOf(hh, 'hanging'), 'away');
      }
    })()`);
    // close and open again: custom's terms; then the match a little short, asked with them
    await page.click('[data-table="close"]');
    await page.waitForSelector('.u2-drow');
    await page.locator('[data-dec="take"]').evaluateAll((L, id) => L.find((b) => b.dataset.id === id).click(), found);
    await page.waitForSelector('.u2-table .u2-tmeter');
    await ev(`(() => {
      const T = tableRead(), w = st.pawns[T.woman], m = st.pawns[T.man], older = w.born < m.born ? w : m;
      // the older of the two older still, until her head is half a point short
      for (let i = 0; i < 60 && tableRead() && tableRead().lean > -0.5; i++) older.born -= 24 * 12;
      drawTable();
    })()`);
    assert.strictEqual(await page.locator('.u2-tans.near').count(), 1, 'near, not yet a yes');
    // one more of what he gives, asked with it
    await page.locator('.u2-tcols .r [data-table="lot"]').first().click();
    const more = await slide.evaluate((e) => String(Math.min(+e.max, +e.value + 1)));
    await slide.fill(more);
    await page.click('[data-table="ask"]');
    const offer = JSON.parse(
      await ev(`JSON.stringify(st.offers.findLast((o) => o.basis === 'match' && o.from === played()))`),
    );
    assert.strictEqual(
      offer.answers.find((a) => a.key === 'manSide').yes,
      true,
      'the asker has said yes in the asking',
    );
    assert(
      offer.terms.goods && Object.values(offer.terms.goods.gift).includes(+more),
      'asked with the goods on the table',
    );
    assert(await page.locator('#u2Decp').isHidden(), 'the table folds away');
    // the answer, on its day: other terms, in the alert column
    const back = await ev(`(() => {
      for (let i = 0; i < 12; i++) {
        Sim.advance(st, 24);
        if (Sim.offersTo(st, played()).some((o) => o.id === ${offer.id})) break;
      }
      ui.slip = null;
      alertsStale();
      redraw('all');
      const o = st.offers.find((x) => x.id === ${offer.id});
      return o ? o.rounds : -1;
    })()`);
    assert.strictEqual(back, 1, 'her head names other terms');
    const entry = page.locator(`.u2-yalert[data-hud="openTable"][data-id="${offer.id}"]`);
    await entry.waitFor();
    assert(/names other terms/.test(await entry.getAttribute('title')), 'its line says so');
    await entry.evaluate((b) => b.click()); // a crowded column lays its entries over each other
    await page.waitForSelector('.u2-tans.yes');
    assert((await page.locator('.u2-lot.new').count()) >= 1, 'the changed goods marked');
    assert.strictEqual(
      await page
        .locator('.u2-tacts button')
        .allTextContents()
        .then((x) => x.join()),
      'No,Change,Yes',
    );
    await page.click('[data-table="edit"]');
    assert.strictEqual(
      await page
        .locator('.u2-tacts button')
        .allTextContents()
        .then((x) => x.join()),
      'Back,Offer',
    );
    await page.click('[data-table="back"]');
    // Change and Offer: other terms go back to her head, who names the last ones; then Yes
    await page.click('[data-table="edit"]');
    await page.locator('.u2-tcols .r [data-table="lot"]').first().click();
    await slide.fill('0');
    await page.click('[data-table="send"]');
    assert.strictEqual(
      await ev(`st.offers.find((o) => o.id === ${offer.id}).answers.find((a) => a.key === 'womanSide').yes`),
      null,
      'hers to answer',
    );
    await ev(`(() => {
      Sim.advance(st, 48);
      openTable({ offer: ${offer.id} });
    })()`);
    await page.waitForSelector('.u2-tans.yes');
    await page.click('[data-table="yes"]');
    await page.waitForTimeout(200);
    const wed = await ev(`(() => {
      Sim.advance(st, 48);
      return (st.betrothals || []).some((b) => b.man === ${offer.gives.man}) || VB['sim/records'].spouseOf(st, ${offer.gives.man}) === ${offer.wants.woman};
    })()`);
    assert(wed, 'the two are betrothed or wed');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser table ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
