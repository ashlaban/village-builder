// @suite extended
// The Decisions button and its list (VB-2177; Kim, 6 Dec, mock E1): the button stands in the top row right after the calendar, always
// while a pawn is played, with the count of ready Decisions; a tap unfolds the list under it in three bands, Ready with Decide, Close
// with its prerequisites as icons (met filled, unmet hollow, each a tap from its words), and Later folded; Decide takes it through the
// verb `choose` (sim/decisions). Three test kinds, declared before the first seed, in place of the game's own (taken out of the registry,
// so that the counts and the rows are the test's whatever the world offers).
const { builtPage, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const KINDS = `(() => {
  const C = VB['sim/decisions'];
  for (const k of Object.keys(C.KINDS)) delete C.KINDS[k];
  const head = (st, id) => st.pawns[id].household !== null && st.households[st.pawns[id].household].holder === id,
    pre = (k, sort, met) => ({ k, sort, have: met ? 1 : 0, need: 1, unit: '', met });
  C.declareDecision('testgrant', { label: 'Grant the torp to Erik', icon: 'holder', who: head, options: () => [{}],
    prereqs: () => [pre('field', 'place', true), pre('timber', 'material', true), pre('people', 'social', true)],
    preview: (st, id) => [{ k: 'granted', pawn: id, place: 'torp' }, { k: 'counted', pawn: id, n: 240, plus: 'herd' }], take: () => 'granted the torp to Erik',
    lapses: (st) => (window.__decLapse ? st.t + 2 * 24 : null) });
  C.declareDecision('testmove', { label: 'Marry and move: Per and Karin', icon: 'married', who: head, options: () => [{}],
    prereqs: () => [pre('courting', 'social', true), pre('people', 'social', true), pre('timber', 'material', false)],
    take: () => 'married' });
  C.declareDecision('testlater', { label: 'Give the portion: Sigrid', icon: 'grain', who: head, options: () => [{}],
    prereqs: () => [pre('grain', 'material', false), pre('people', 'social', false)], take: () => 'gave' });
})();
`;
const html = browserHTML(
  builtPage().replace(
    HOOK,
    KINDS +
      'window.__decTest = { get st() { return st; }, played: () => played(), pause: () => setSpeed(0), stale: () => alertsStale() };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__decTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 664 },
        isMobile: true,
        hasTouch: true,
        reducedMotion: 'reduce',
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
    await page.waitForFunction(
      () => !document.getElementById('u2Decwrap').hidden && document.querySelector('#u2Dec svg'),
    );
    await page.evaluate(() => window.__decTest.pause());
    await page.waitForTimeout(300);
    // the button: in the top row, right after the calendar, with the count of the one ready Decision
    const btn = await page.evaluate(() => {
      const c = document.getElementById('u2Calx').getBoundingClientRect(),
        d = document.getElementById('u2Dec').getBoundingClientRect();
      return {
        gap: Math.round(d.left - c.right),
        top: Math.round(d.top - c.top),
        n: document.querySelector('#u2Dec .u2-dcount')?.textContent,
      };
    });
    assert(
      btn.gap >= 0 && btn.gap <= 12 && Math.abs(btn.top) <= 1 && btn.n === '1',
      `the button after the calendar: ${JSON.stringify(btn)}`,
    );
    // the ready Decision's alert in the left column (Kim, 10 Dec): an info entry, a warning in its last 3 days; its Open opens the list at
    // its row, and one look at the list clears it
    const alertSel = '#u2Acol [data-k="alert-dec-testgrant"]';
    await page.waitForSelector(alertSel);
    const info = await page.evaluate((s) => document.querySelector(s).className, alertSel);
    assert(/\ba0\b/.test(info), `an info alert: ${info}`);
    await page.evaluate(() => ((window.__decLapse = true), window.__decTest.stale())); // a stub's change, no player act: the alerts marked out of date
    await page.waitForFunction((s) => /\ba1\b/.test(document.querySelector(s)?.className || ''), alertSel);
    await page.evaluate((s) => document.querySelector(s).click(), alertSel);
    await page.waitForSelector('#u2Acol .u2-ygo[data-hud="openDec"]');
    await page.screenshot({ path: process.env.SHOT_ALERT || '/tmp/dec-alert.png' });
    await page.evaluate(() => document.querySelector('#u2Acol .u2-ygo[data-hud="openDec"]').click());
    await page.waitForFunction(
      () =>
        !document.getElementById('u2Decp').hidden &&
        /Erik/.test(document.querySelector('#u2Decp .u2-drow.open')?.textContent || ''),
    );
    await page.waitForFunction((s) => !document.querySelector(s), alertSel);
    await page.evaluate(() => document.getElementById('u2Dec').click()); // shut: the steps below open it afresh
    await page.waitForFunction(() => document.getElementById('u2Decp').hidden);
    await page.evaluate(() => (window.__decLapse = false));
    // a tap unfolds the list: Ready with Decide, Close with its prerequisites, Later folded with its count
    await page.evaluate(() => document.getElementById('u2Dec').click());
    await page.waitForFunction(
      () => !document.getElementById('u2Decp').hidden && document.querySelector('#u2Decp .u2-drow'),
    );
    const list = await page.evaluate(() => ({
      bands: [...document.querySelectorAll('#u2Decp h4')].map((h) => h.textContent),
      rows: [...document.querySelectorAll('#u2Decp .u2-drow')].map((r) => [
        r.querySelector('b').textContent,
        r.querySelectorAll('.u2-dpre').length,
        r.querySelectorAll('.u2-dpre.no').length,
        !!r.querySelector('.u2-dgo'),
      ]),
      later: document.querySelector('#u2Decp .u2-dfold')?.textContent.trim(),
    }));
    assert.deepStrictEqual(
      list,
      {
        bands: ['Ready', 'Close'],
        rows: [
          ['Grant the torp to Erik', 3, 0, true],
          ['Marry and move: Per and Karin', 3, 1, false],
        ],
        later: '▸ Later 1',
      },
      `the list in its bands: ${JSON.stringify(list)}`,
    );
    await page.screenshot({ path: process.env.SHOT || '/tmp/dec-open.png' });
    // an unmet prerequisite is a tap from its words; a row's tap shows its preview
    await page.evaluate(() => document.querySelectorAll('#u2Decp .u2-drow')[1].querySelector('.u2-dpre.no').click());
    await page.waitForFunction(() => document.querySelector('#u2Decp .u2-drow.open .u2-dwords'));
    const words = await page.evaluate(() => document.querySelector('#u2Decp .u2-drow.open .u2-dwords').textContent);
    assert(/timber: not yet/i.test(words), `the prerequisite's words: "${words}"`);
    await page.evaluate(() => document.querySelector('#u2Decp .u2-drow b').click());
    await page.waitForFunction(() =>
      /is granted the torp.*240 counted against .*'s share/.test(
        document.querySelector('#u2Decp .u2-drow.open')?.textContent || '',
      ),
    );
    // Later unfolds
    await page.evaluate(() => document.querySelector('#u2Decp .u2-dfold').click());
    await page.waitForFunction(() => document.querySelectorAll('#u2Decp .u2-drow').length === 3);
    // Decide takes it through the verb: the played pawn's life event on the record
    const n0 = await page.evaluate(() => window.__decTest.st.record.length);
    await page.evaluate(() => document.querySelector('#u2Decp .u2-dgo').click());
    await page.waitForFunction(() => document.querySelector('#u2Decp .u2-msg.ok'));
    const ev = await page.evaluate((n0) => window.__decTest.st.record.slice(n0).find((e) => e.kind === 'decided'), n0);
    const me = await page.evaluate(() => window.__decTest.played());
    assert(
      ev && ev.pawn === me && ev.reason === 'testgrant',
      `the Decision taken, on the record: ${JSON.stringify(ev)}`,
    );
    // a second tap on the button shuts the list
    await page.evaluate(() => document.getElementById('u2Dec').click());
    await page.waitForFunction(() => document.getElementById('u2Decp').hidden);
    assert.deepStrictEqual(errors, [], `no page errors: ${errors.join('; ')}`);
    console.log(
      'browser-decisions: the button after the calendar with its count; the list in bands; words, preview, Later; Decide takes it',
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
