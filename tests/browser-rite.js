// @suite extended
// The card of a rite the played household went to (Kim, 30 Dec 2026; page/ui2rite): who came, the couples read out, the story told behind a tap,
// whom one met; dismissed, it is gone.
const { builtPage, routeAssets, dismissLife } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__rite = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__rite'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }),
      errors = [],
      at = (s) => page.evaluate((x) => window.__rite(x), s);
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
    // a rite one of the played household was at, a couple read out, a story told, and one met there for the first time
    const want = await at(`{
      setSpeed(0); stopIntro();
      const id = played(), v = Sim.settlementIdOf(st, st.pawns[id]), hh = st.households[st.pawns[id].household],
        others = st.pawns.filter((p) => p.died === null && VB['sim/ages'].ofAge(st, p) && p.household !== hh.id && p.household !== null),
        [a, b, c, d] = others.map((p) => p.id);
      st.villages[v].lastRite = { t: st.t, by: a, church: 'church', came: [id, a, b, c, d], said: [{ about: d, what: 'quarrelled with someone' }],
        read: [[b, c]], met: [[a, id], [b, c]] };
      alertsStale(); redraw('all');
      ({ village: st.villages[v].name, me: st.pawns[id].given, a: st.pawns[a].given, b: st.pawns[b].given, c: st.pawns[c].given,
        d: st.pawns[d].given, grown: hh.members.filter((m) => st.pawns[m].died === null && VB['sim/ages'].ofAge(st, st.pawns[m])).length }) }`);
    await dismissLife(page);
    const entry = page.locator('.u2-yalert[data-k^="alert-rite-"]'),
      card = page.locator('.u2-rite');
    await entry.click();
    const words = await card.innerText();
    assert.ok(words.includes(`The rite in ${want.village}`) && /At the church, led by/.test(words), words);
    assert.match(words, /Came\s*5/);
    assert.strictEqual(await card.locator('.u2-rface.away').count(), want.grown - 1, 'who stayed at home is faded');
    const pairs = await card.locator('.u2-rpair').allInnerTexts();
    assert.strictEqual(pairs.length, 2, 'the couple, and the one pair of the played household');
    assert.ok(pairs[0].includes(want.b) && pairs[0].includes(want.c), pairs[0]);
    assert.ok(pairs[1].includes(want.me) && pairs[1].includes(want.a), pairs[1]);
    assert.ok(!words.includes('quarrelled'), 'what was told only after a tap');
    await card.locator('.u2-rtold').click();
    await page.waitForFunction(() => /quarrelled with someone/.test(document.querySelector('.u2-rite').textContent));
    if (process.env.VB_SHOT) await page.screenshot({ path: process.env.VB_SHOT });
    await card.locator('[data-hud="alertGone"]').click();
    await entry.waitFor({ state: 'detached' });
    assert.deepStrictEqual(errors, []);
    console.log('browser-rite ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
