// @suite extended
// VB-1031, VB-1032: a gathering while it is on. Its event mark (page/ui2occ) stands on the map over the spot while it is on, a tap on it
// unfolds its panel (who is there, the hours left), and both go when it is over. Its notice, an entry of the alert column, unfolds the
// same panel.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const rawHTML = builtPage().replace(
  HOOK,
  HOOK +
    ' window.__gatherTest = { get st() { return st; }, marks: () => [...u2Anchor.keys()].filter((k) => k.startsWith("occ")).map((k) => +k.slice(3)), ' +
    'closePanel() { ui.panel = null; redraw("marks"); }, markRect(id) { const a = u2Anchor.get("occ" + id), q = a && a.el.getBoundingClientRect(); return q ? [q.left + q.width / 2, q.top + q.height / 2] : null; }, ' +
    'marked(v, id, more) { const o = st.occasions.find((x) => x.id === id), was = [speed, o.end]; speed = v; o.end += more; const on = occMarked().some((x) => x.id === id); [speed, o.end] = was; return on; }, ' +
    'farOut(id) { const was = [cam.z, ui.panel], has = () => occMarked().some((x) => x.id === id); cam.z = 0.2; const open = has(); ui.panel = null; const shut = has(); [cam.z, ui.panel] = was; return open && !shut; }, ' +
    'view(x, y, z) { stopIntro(); cam.x = x; cam.y = y; cam.z = zt = z; vel.x = vel.y = 0; } };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__gatherTest'), 'page hook exists');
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
    await routeAssets(page);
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
    await page.selectOption('#genIsles', ''); // the seed's land as this test knows it
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((form) => form.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay'); // the suggested pawn: a holder of the first village
    await setPace(page, 0);
    // on to the first gathering of its village as it begins (its rite or its meeting, which concern every pawn of the village: within 56 game days, as a run starts 8 days before spring, VB-2120; the first may be a household's ale evening, which concerns its guests)
    await page.evaluate(async () => {
      const st = window.__gatherTest.st,
        v = Sim.settlementIdOf(st, st.pawns[st.player.pawn]);
      for (
        let k = 0;
        k < 10 * 24 * 56 &&
        !st.occasions.some((x) => x.village === v && st.t >= x.start && (x.kind === 'rite' || x.kind === 'meeting'));
        k++
      ) {
        Sim.advance(st, 0.1);
        if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    });
    // and on until people stand at it
    const o = await page.evaluate(async () => {
      const st = window.__gatherTest.st,
        me = st.player.pawn,
        v = Sim.settlementIdOf(st, st.pawns[me]);
      for (let k = 0; k < 10 * 240 * 4; k++) {
        Sim.advance(st, 0.1);
        const o = st.occasions.find(
          (x) =>
            x.village === v &&
            st.t >= x.start &&
            st.t < x.end - 0.3 &&
            st.agents.some((a) => a.occasion === x.id && !a.path),
        );
        if (o)
          return {
            id: o.id,
            kind: o.kind,
            x: o.x,
            y: o.y,
            end: o.end,
            there: st.agents.filter((a) => a.occasion === o.id).map((a) => a.id),
            me,
          };
        if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      return null;
    });
    assert(o, "a gathering in the played pawn's village within a year");
    await page.evaluate(([x, y]) => window.__gatherTest.view(x, y, 2), [o.x, o.y]);
    await page.waitForFunction((id) => window.__gatherTest.marks().includes(id), o.id);
    // at a speed where it is over in a blink it has no mark, which would only flash (Kim, 1 Jan 2027); days long, as the fair, it has
    const marked = (v, more = 0) =>
      page.evaluate(([v, id, more]) => window.__gatherTest.marked(v, id, more), [v, o.id, more]);
    assert.deepStrictEqual(
      [await marked(0), await marked(1), await marked(10), await marked(10, 72)],
      [true, true, false, true],
      'a short gathering has its mark paused and at 1x, not at 10x; a long one at 10x too',
    );
    await page.evaluate(([x, y]) => window.__gatherTest.view(x, y + 120, 1), [o.x, o.y]);
    await page.waitForTimeout(300);
    // its notice: an entry of the alert column, whose Show unfolds the gathering's panel
    const entry = page.locator(`#u2Acol [data-k="alert-occ-${o.id}"]`);
    await entry.waitFor({ state: 'attached' });
    await entry.dispatchEvent('click');
    await page.locator('[data-hud="jumpToOcc"]').dispatchEvent('click');
    await page.waitForSelector('.u2-anch.occ', { state: 'attached' });
    await page.evaluate(() => window.__gatherTest.closePanel());
    await page.waitForFunction(() => !document.querySelector('.u2-anch.occ'));
    await page.evaluate(([x, y]) => window.__gatherTest.view(x, y + 120, 1), [o.x, o.y]);
    await page.waitForTimeout(300);
    const at = await page.evaluate((id) => window.__gatherTest.markRect(id), o.id);
    assert(at, 'the mark is on the page');
    await page.mouse.click(at[0], at[1]);
    await page.waitForSelector('.u2-anch.occ');
    // zoomed out it has none, unless its panel is open (Kim, 1 Jan 2027)
    assert(await page.evaluate((id) => window.__gatherTest.farOut(id), o.id), 'no mark of its own zoomed out');
    assert(await marked(10), 'its mark stays at 10x while its panel is open');
    const head = await page.locator('.u2-anch.occ h2').textContent();
    assert(head.length > 0, 'the panel has its title');
    await page.waitForTimeout(500); // a second tap that soon after the one that opened the panel presses nothing in it (page/ui2hud)
    await page.locator('.u2-anch.occ [data-k="people"]').click();
    await page.waitForSelector('.u2-anch.occ .u2-apeople', { state: 'attached' });
    await page.evaluate((end) => {
      const st = window.__gatherTest.st;
      while (st.t < end + 0.2) Sim.advance(st, 0.1);
    }, o.end);
    await page.waitForFunction((id) => !window.__gatherTest.marks().includes(id), o.id);
    await page.waitForFunction(() => !document.querySelector('.u2-anch.occ'));
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-gathering: a gathering (${o.kind}), ${o.there.length} there: its mark and panel while it is on, both gone when over`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
