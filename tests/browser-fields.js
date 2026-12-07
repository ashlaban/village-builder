// @suite extended
// VB-1146: a field's card in the page: the crop, its course, what is sown next and the grain held; for the head of the farm the rotation
// buttons (an allowed one changes the field's rotation and answers "Done", a refused one answers the verb's reason and changes nothing),
// and none for a pawn that is not the head; and the field sprites take the crop's texture (rye under snow in winter).
const { classicPage } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const rawHTML = classicPage().replace(
  HOOK,
  HOOK +
    ' window.__fieldTest = { get st() { return st; }, open(i) { sel = i; showTile(i); }, ' +
    'look: (fd) => fieldLook(fd), hasTex: (k) => !!fieldTex[k], season: () => { refreshSeason(); return { shown: [...seasonShown], ' +
    'stale: [...chunks.values()].filter((c) => c.stale).length, key: !$("iceKey").hidden && $("iceKey").textContent }; } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__fieldTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }),
      errors = [];
    page.setDefaultTimeout(60000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    await page.goto('https://village.test/');
    await page.waitForFunction(() => !document.getElementById('landing').hidden);
    await page.click('#landNew');
    await page.click('[data-sc="founders"]');
    await page.selectOption('#genSize', 't');
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((form) => form.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay');
    await page.click('[data-speed="0"]');
    // the played head's field, and a field of another household
    const t = await page.evaluate(async () => {
      const st = window.__fieldTest.st,
        me = st.player.pawn,
        held = () =>
          st.farmsteads.some(
            (f) => f.household !== null && st.households[f.household].holder === me && f.fields.length,
          );
      for (let k = 0; k < 4 * 365 && !held(); k++) {
        Sim.advance(st, 24);
        if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      const mine = st.farmsteads.find(
        (f) => f.household !== null && st.households[f.household].holder === me && f.fields.length,
      );
      const other = st.farmsteads.find(
        (f) => f.household !== null && st.households[f.household].holder !== me && f.fields.length,
      );
      return { mine: mine ? mine.fields[0].tile : null, other: other ? other.fields[0].tile : null };
    });
    assert(t.mine !== null, 'the played pawn holds a farm with a field: ' + JSON.stringify(t));
    const card = () =>
      page.evaluate(() => ({
        text: document.getElementById('tile').textContent,
        btns: [...document.querySelectorAll('#tileList button[data-field]')].map((b) => ({
          f: b.dataset.field,
          key: b.dataset.key || null,
          off: b.classList.contains('off'),
          on: b.classList.contains('on'),
        })),
        msg: (document.querySelector('#tileList .plan-msg') || {}).textContent || '',
      }));
    const rotOf = () =>
      page.evaluate((i) => {
        const f = window.__fieldTest.st.farmsteads.find((q) => q.fields.some((x) => x.tile === i));
        return f.fields.find((x) => x.tile === i).rotation;
      }, t.mine);
    await page.evaluate((i) => window.__fieldTest.open(i), t.mine);
    let c = await card();
    assert(/Crop|Resting/.test(c.text), 'the crop');
    for (const w of ['Course', 'Sown next', 'held']) assert(c.text.includes(w), `the card shows ${w}: ${c.text}`);
    const rots = c.btns.filter((b) => b.f === 'rotation' && b.key);
    const allowed = rots.find((b) => !b.off && !b.on),
      refused = rots.find((b) => b.off);
    assert(allowed, 'a rotation the verb allows');
    const before = await rotOf();
    await page.locator(`#tileList button[data-field="rotation"][data-key="${allowed.key}"]`).evaluate((b) => b.click());
    c = await card();
    assert(/^Done/.test(c.msg), `Done: ${c.msg}`);
    assert.strictEqual(await rotOf(), allowed.key);
    assert.notStrictEqual(before, allowed.key);
    if (refused) {
      const was = await rotOf();
      await page
        .locator(`#tileList button[data-field="rotation"][data-key="${refused.key}"]`)
        .evaluate((b) => b.click());
      c = await card();
      assert(c.msg && !/^Done/.test(c.msg), `the verb's reason: ${c.msg}`);
      assert.strictEqual(await rotOf(), was, 'a refused choice changes nothing');
    }
    // not the head: no buttons
    if (t.other !== null) {
      await page.evaluate((i) => window.__fieldTest.open(i), t.other);
      c = await card();
      assert(/Course/.test(c.text) && c.btns.length === 0, "another household's field shows its stats and no buttons");
    }
    // tilth (VB-719): the row is shown at 0 with the meter empty, and at 0.12 as 12
    const tilthRow = (x) =>
      page.evaluate(
        ([i, v]) => {
          const st = window.__fieldTest.st,
            fd = st.farmsteads.flatMap((f) => f.fields).find((q) => q.tile === i);
          fd.tilth = v;
          fd.tilthAt = st.t;
          window.__fieldTest.open(i);
          const row = [...document.querySelectorAll('#tile .stat')].find((e) =>
            /Tilth/.test(e.querySelector('.stat-name').textContent),
          );
          return row
            ? {
                val: row.querySelector('.stat-val').textContent,
                now: +row.querySelector('.meter').getAttribute('aria-valuenow'),
              }
            : null;
        },
        [t.mine, x],
      );
    const t0 = await tilthRow(0),
      t12 = await tilthRow(0.12);
    assert(t0 && t0.val === '0' && t0.now === 0, `tilth 0: the row, its meter empty: ${JSON.stringify(t0)}`);
    assert(t12 && t12.val === '12' && t12.now === 12, `tilth 0.12 reads 12: ${JSON.stringify(t12)}`);
    // winter rye wears the snow, from the north band's frost as the map shows it (VB-083: a band at a time, a frame each)
    const look = await page.evaluate(async () => {
      const T = window.__fieldTest,
        st = T.st;
      while (!['lakeBears', 'soundShut', 'soundBears'].includes(st.climate && st.climate.bands[0].state))
        Sim.advance(st, 6);
      const seen = [];
      for (let k = 0; k < 4; k++) seen.push(T.season());
      const sown = Math.floor(st.t / Sim.DAY) - 60;
      return {
        snow: T.look({ crop: 'rye', stage: 'growing', sown, tile: 0 }),
        bare: T.look({ crop: 'barley', stage: 'stubble', sown, tile: 0 }),
        tex: T.hasTex('rye-snow') && T.hasTex('snow') && T.hasTex('meadow-snow'),
        seen,
      };
    });
    assert.strictEqual(look.snow, 'rye-snow');
    assert.strictEqual(look.bare, 'snow');
    assert(look.tex, 'the snow textures exist');
    const last = look.seen[look.seen.length - 1];
    assert(last.key && /Ice that bears/.test(last.key), `the ice's key beside the calendar: ${JSON.stringify(last)}`);
    const vis = () =>
      page.evaluate(() => {
        const k = document.getElementById('iceKey');
        return { sw: k.querySelectorAll('i').length, text: k.innerText.trim() };
      });
    const closed = await vis();
    assert(closed.sw === 2 && closed.text === '', `the key shows two swatches and no words: ${JSON.stringify(closed)}`);
    await page.locator('#iceKey').evaluate((k) => k.click());
    const opened = await vis();
    assert(
      /Ice that bears/.test(opened.text) && /does not bear/.test(opened.text),
      `a tap shows the words: ${JSON.stringify(opened)}`,
    );
    await page.locator('#iceKey').evaluate((k) => k.click());
    assert.strictEqual((await vis()).text, '', 'a second tap hides them');
    assert(look.seen[0].stale > 0, `the band's chunks marked to be painted again: ${JSON.stringify(look.seen)}`);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-fields: the card, ${allowed.key} chosen (Done), ${refused ? 'a refusal answered' : 'no refusal on this seed'}, no buttons for another's field, the tilth row at 0 and 12, rye-snow and snow in winter, the ice's key`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
