// @suite extended
// The pawn panel's Dynasty tab (VB-2157; Kim, 6 Dec 2026): the compact tree at its top, the played pawn among its parents and children;
// a tap on a child's face makes the panel the child's, the tab kept.
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__dyn = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__dyn'), 'page hook exists');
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
    await page.evaluate(() => window.__dyn('setSpeed(0)'));
    await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="dyn"]');
    await page.waitForSelector('.u2-dpart[data-part="tree"] .u2-tree');
    const me = await page.locator('.u2-tnode.me span').innerText(),
      want = await page.evaluate(() => window.__dyn('st.pawns[played()].given'));
    assert.strictEqual(me, want, `the tree is the played pawn's: ${me}`);
    const kids = await page.locator('.u2-trow.kids button.u2-tnode').count(),
      n = await page.evaluate(() =>
        window.__dyn('Sim.childrenOf(st, played()).filter((k) => st.pawns[k].died === null).length'),
      );
    assert.strictEqual(kids, n, `a face for each living child: ${kids} of ${n}`);
    // the dynasty (Kim, 26 Dec 2026): nothing for one of none; founded as the household is landed, its name, its legacy and its words behind a tap
    assert.strictEqual(await page.locator('.u2-dpart[data-part="legacy"]').count(), 0, 'no dynasty yet');
    await page.evaluate(() =>
      window.__dyn(`{
        const hh = st.households[st.pawns[played()].household];
        hh.livelihood = { elite: 0, landed: 3, rent: 0, keep: 0, interest: 0, hours: 0, wages: 0, last: null };
        VB['sim/events'].emit(st, 'livelihood', { households: [hh] });
        st.dynasties[0].legacy = 0.24; u2Epoch++; redraw('all'); }`),
    );
    await page.waitForSelector('.u2-dpart[data-part="legacy"] [data-k="legacy"]');
    await page.waitForTimeout(500); // a panel just drawn takes no tap (page/ui2hud)
    await page.click('.u2-dpart[data-part="legacy"] [data-k="legacy"]');
    assert.match(
      await page.locator('.u2-dpart[data-part="legacy"]').innerText(),
      /Dynasty of [\s\S]*Legacy 24, gathered from the renown of its living kin/i,
    );
    // the family likeness (VB-2250): a child known for what its father is known for is marked, and a tap says so
    if (n) {
      const kid = await page.evaluate(() =>
        window.__dyn(`(() => {
          const k = Sim.childrenOf(st, played()).find((x) => st.pawns[x].died === null), i = VB['sim/traits'].IDX.wits;
          st.pawns[k].traits[i] = st.pawns[played()].traits[i] = 0.9;
          ui.finfo = 'like-' + k + '-wits';
          return k;
        })()`),
      );
      const mark = page.locator(`.u2-like [data-k="like-${kid}-wits"]`);
      await page.waitForFunction(
        (k) => /sharp, like /.test(document.querySelector(`[data-k="like-${k}-wits"]`)?.textContent),
        kid,
      );
      assert(/\blike\b/.test(await mark.getAttribute('class')), 'a shared trait is marked');
      await page.screenshot({ path: process.env.SHOT_LIKE || '/tmp/dyn-like.png' });
      await mark.click();
      await page.waitForFunction((k) => !document.querySelector(`[data-k="like-${k}-wits"] small`), kid);
    }
    // whom an Ask is for: the partner's face, age and traits in the Decisions row, the words once it is open
    const ask = await page.evaluate(() =>
      window.__dyn(`(() => {
        const p = st.living.find((k) => Sim.knownFor(st, k).length), d = { key: 'ask', args: { for: played(), partner: p }, label: 'Ask', prereqs: [], band: 'ready' },
          shut = decRow(d);
        decUI.row = decId(d);
        const open = decRow(d);
        decUI.row = null;
        return { shut, open, word: esc(Sim.knownFor(st, p)[0].word) };
      })()`),
    );
    assert(/u2-dtraits/.test(ask.shut) && !/u2-ftag"/.test(ask.shut), 'the partner’s traits as icons');
    assert(ask.open.includes(`</span>${ask.word}</span>`), `their words in the open row: ${ask.word}`);
    let other = '';
    if (kids) {
      other = await page.locator('.u2-trow.kids button.u2-tnode span').first().innerText();
      await page.locator('.u2-trow.kids button.u2-tnode').first().click();
      // a child of the played head opens at its Summary, where its farm and its match are arranged (Kim, 27 Dec 2026); else the tab stays
      const own = await page.evaluate(() => window.__dyn(`kidActs(ui.face, played()) !== ''`));
      await page.locator(`.u2-ftab[data-k="${own ? 'sum' : 'dyn'}"][aria-selected="true"]`).waitFor();
      if (own) await page.click('.u2-ftab[data-k="dyn"]');
      await page.waitForFunction((g) => document.querySelector('.u2-tnode.me span')?.innerText === g, other);
    }
    // the whole tree, full screen, with the three views Kim kept
    await page.click('.u2-twhole');
    await page.waitForSelector('#tree:not([hidden])');
    const views = await page
      .locator('#treeModes [data-mode]:visible')
      .evaluateAll((bs) => bs.map((b) => b.dataset.mode));
    assert.deepStrictEqual(views, ['household', 'village', 'line'], `the whole tree's views: ${views}`);
    await page.click('#treeClose');
    await page.waitForSelector('#tree[hidden]', { state: 'attached' });
    // naming the heir (VB-2251): a key by each child who could follow the played head unfolds what it would bring, with the button that names it (page/ui2kid)
    const head = await page.evaluate(() =>
      window.__dyn(`(() => {
        const q = st.living.find((k) => Sim.decisions(st, k).some((d) => d.key === 'heir' && d.band === 'any'));
        VB['sim/player'].inhabit(st, q);
        ui.face = q;
        redraw('all');
        return q;
      })()`),
    );
    if (!(await page.locator('.u2-ftab[data-k="dyn"]').isVisible())) await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="dyn"]');
    await page.waitForSelector('button.u2-heir');
    assert.strictEqual(await page.locator('.u2-heir.on').count(), 1, 'the child who follows bears the key');
    const said = await page.locator('button.u2-heir').first().getAttribute('title');
    await page.locator('button.u2-heir').first().click();
    await page.waitForSelector('.u2-kidmore .u2-dgo');
    const row = await page.locator('.u2-kidmore').innerText();
    assert(row.includes(said) && /follows you at the farm/.test(row), `it says what it brings: ${row}`);
    await page.locator('.u2-kidmore .u2-dgo').click();
    const now = await page.evaluate((h) => window.__dyn(`st.pawns[Sim.successor(st, ${h}).id].given`), head);
    assert(said.includes(now), `${said}: ${now} follows`);
    const shut = async () => {
      await page.waitForTimeout(400);
      if (await page.locator('[data-life-ok]').count()) await page.locator('[data-life-ok]').first().click(); // the Decision's own card
    };
    await shut();
    // a child sent away (VB-2259): the Decision's row shows both faces; the tab marks the child and calls it home
    const sent = await page.evaluate(() =>
      window.__dyn(`(() => {
        for (const q of st.living) {
          const d = Sim.decisions(st, q).find((x) => x.key === 'send' && x.band === 'any');
          if (!d) continue;
          st.pawns[st.households[d.args.house].holder].rel.clear();
          VB['sim/player'].inhabit(st, q);
          ui.face = q;
          redraw('all');
          return { to: d.args.to, id: decId(d), title: d.title };
        }
        return null;
      })()`),
    );
    assert(sent, 'some head may send a child');
    if (!(await page.locator('#u2Decp').isVisible())) await page.click('#u2Dec');
    if (await page.locator('[data-dec="any"][aria-expanded="false"]').count()) await page.click('[data-dec="any"]');
    const line = page.locator('.u2-drow', { hasText: sent.title }).first();
    assert.strictEqual(await line.locator('.u2-dwho img').count(), 2, 'the child and whom it goes to');
    await line.locator('.u2-dgo').click();
    const told = await page.locator('#u2Decp .u2-msg').innerText();
    await shut();
    assert(/^Sent /.test(told), told);
    await page.click('#u2Dec');
    if (!(await page.locator('.u2-ftab[data-k="dyn"]').isVisible())) await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="dyn"]');
    await page.waitForSelector('.u2-taway');
    await page.locator('.u2-callhome').first().click();
    await page.locator('.u2-kidmore .u2-dgo').click();
    assert.strictEqual(
      await page.evaluate((k) => window.__dyn(`Sim.fosterOf(st, ${k})`), sent.to),
      null,
      'called home',
    );
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    console.log(`browser-dynasty: ${me}'s tree, ${kids} living children${other ? `; tapped ${other}` : ''}`);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
