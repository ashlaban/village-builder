// @suite extended
// The Wanted lens, by taps on a phone's screen (Kim, 22 Dec 2026; page/ui2want, VB-2224): chosen in the lens corner's Trade group, it
// shades who wants a good, a mark a village far out and a mark a house zoomed in; the row of goods changes the good; a tap on a village
// lists who wants it and who makes it, and says where no maker has room; Plain puts it all away. VB_SHOTS=folder keeps the pictures.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const shots = process.env.VB_SHOTS || '';
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__want = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__want'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shots ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(30000);
    page.on('pageerror', (e) => errors.push(e.message));
    await routeAssets(page);
    await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
    await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) =>
      /pixi(\.min)?\.js/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/javascript', body: pixi })
        : r.fulfill({ contentType: 'text/css', body: '' }),
    );
    const run = (s) => page.evaluate((x) => window.__want(x), s);
    let step = 0;
    const shot = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(1200); // the picture is drawn once a second (lib/browser)
      await page.screenshot({ path: path.join(shots, `${++step}-${name}.png`) });
    };
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden);
    // a test's write: in the first village two farms order a pot of a third, and one orders a kettle nobody has room for
    const made = JSON.parse(
      await run(`(() => {
        setSpeed(0);
        stopIntro();
        const v = st.villages.find((x) => x.farmsteads.filter((i) => st.farmsteads[i].household !== null).length >= 4),
          [m, a, b] = v.farmsteads.map((i) => st.farmsteads[i].household).filter((h) => h !== null && st.households[h].holder !== null),
          ask = (household, maker) => ({ household, n: 1, made: st.t, basis: 'swap', maker, sought: 0 });
        st.asks = { open: { cookpot: [ask(a, m), ask(b, m)], kettle: [ask(a, null)] }, tally: {} };
        for (const h of [a, b]) st.households[h].cookpot = null; // their pots broken
        // and a's tools are worn, those of b a little; the third has a smithy
        const T = VB['sim/toolset'];
        VB['sim/facilityrecords'].seedOn(st, st.farmsteads[st.households[m].farmstead], 'smithy');
        T.setCondition(st.households[a], 'ploughshare', 0.62);
        T.setCondition(st.households[a], 'axe', 0.71);
        T.setCondition(st.households[b], 'scythe', 0.8);
        st.households[a].toolHours = [0, { ploughshare: 100, axe: 90 }, {}];
        st.households[b].toolHours = [0, { scythe: 150 }, {}];
        T.setCondition(st.households[b], 'spade', 0.5);
        cam.x = w.hx[v.center];
        cam.y = w.hy[v.center];
        cam.z = zt = 0.4;
        u2Epoch++;
        redraw('all');
        return JSON.stringify({ v: v.id, name: v.name, m, a, b });
      })()`),
    );
    await dismissLife(page);
    assert(await page.locator('#u2Wantgoods').isHidden(), 'no row of goods with the lens off');
    await page.locator('#u2LensBtn').tap();
    await page.locator('[data-u2grp="trade"]').tap();
    await page.locator('#u2LensBtn').tap(); // the list stays open: folded, it leaves the map free
    const mark = `wantv${made.v}`;
    await page.waitForFunction((k) => window.__want(`u2Anchor.has('${k}')`), mark);
    await page.locator('[data-want="cookpot"]').tap();
    const sees = (sel) => run(`u2Anchor.get('${mark}').el.querySelector('${sel}')?.textContent ?? null`);
    await page.waitForFunction((k) => window.__want(`!!u2Anchor.get('${k}').el.querySelector('.maker')`), mark);
    assert.strictEqual(await sees('.maker'), '2', 'the pots ordered of the maker of the village');
    assert(await sees('.k0'), 'the village in the colour of its worst level: two go without');
    await shot('village');
    const row = await page.locator('#u2Wantgoods').boundingBox(),
      strip = await page.locator('#u2KeyBtn').boundingBox();
    assert(row.x >= 0 && row.x + row.width <= strip.x, `the row clear of the key: ${JSON.stringify([row, strip])}`);
    const tapMark = async (id) => {
      const [x, y] = await run(
        `{ const q = u2Anchor.get('${id}').el.getBoundingClientRect(); [q.left + q.width / 2, q.top + q.height / 2] }`,
      );
      await page.touchscreen.tap(x, y);
    };
    await tapMark(mark);
    const panel = page.locator('.u2-anch.want .u2-abody');
    await panel.waitFor();
    assert.match(await panel.innerText(), new RegExp(`pots, ${made.name}`), 'the good and the village');
    const faces = (hid) => run(`st.households[${hid}].holder`).then((p) => panel.locator(`[data-pawn="${p}"]`).count());
    assert.deepStrictEqual(
      [await faces(made.a), await faces(made.b)],
      [2, 2],
      'each buyer in its row and at the maker',
    );
    assert((await faces(made.m)) >= 3, 'the maker beside both buyers and in a row of its own');
    await page.waitForFunction(() => window.__want('ui.sell.fit === 0'));
    const box = await panel.boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390, `the panel on the screen: ${JSON.stringify(box)}`);
    await shot('panel');
    // another good: the panel shuts, and what no maker has room for is ringed and said
    await page.locator('[data-want="kettle"]').tap();
    await panel.waitFor({ state: 'detached' });
    assert(await sees('.unserved'), 'ringed: no maker has room');
    await tapMark(mark);
    await panel.waitFor();
    assert.match(await panel.innerText(), /no maker/, 'and the panel says so');
    await shot('no-maker');
    await run('closePlace()');
    // a smith's clients (VB-2245): the mending of tools among the goods, its key in its own words; a tap lists the clients, each with its
    // worn tools, their condition and what it can pay, and the smith it goes to
    await page.locator('[data-want="mending"]').tap();
    await page.waitForFunction(
      (k) => window.__want(`u2Anchor.get('${k}').el.querySelector('.maker')?.textContent === '3'`),
      mark,
    );
    assert.match(await run(`$('wantedKey').textContent`), /no smithy in reach/, 'the key of the mending');
    await shot('mending');
    await tapMark(mark);
    await panel.waitFor();
    const text = await panel.innerText();
    assert.match(text, /62%[\s\S]*71%/, 'the tools worn and how far');
    assert((await panel.locator('.u2-wantcli .pay').count()) >= 2, 'what each client can pay');
    assert((await faces(made.m)) >= 3, 'the smith beside both clients and in a row of its own');
    await page.waitForFunction(() => window.__want('ui.sell.fit === 0'));
    const wide = await panel.evaluate((e) => e.scrollWidth <= e.clientWidth);
    assert(wide, 'the rows fit the panel');
    await shot('clients');
    await run('closePlace()');
    await page.locator('[data-want="tool/spade"]').tap();
    await tapMark(mark);
    await panel.waitFor();
    assert.match(await panel.innerText(), /Spades[\s\S]*50%/, 'a tool worn out, among the goods');
    await shot('spades');
    await run('closePlace()');
    assert.match(await run(`$('wantedKey').textContent`), /no maker for it yet/, "a good's key again");
    // far out, marks that would lie over each other are one (Kim, 1 Jan 2027): every village's pieces still counted, a tap lists the
    // villages, a tap on one its buyers; zoomed in the mark parts and the panel stays with its village
    await page.locator('[data-want="cookpot"]').tap();
    const two = JSON.parse(
      await run(`(() => {
        const c = st.villages[${made.v}].center,
          u = st.villages.find((v) => v.id !== ${made.v} && v.farmsteads.some((i) => st.farmsteads[i].household !== null)),
          h = u.farmsteads.map((i) => st.farmsteads[i].household).find((x) => x !== null);
        u.center = Grid.hexAt(w, w.hx[c] + 200, w.hy[c]); // a test's write: its green beside the other's
        st.households[h].cookpot = null;
        st.asks.open.cookpot.push({ household: h, n: 1, made: st.t, basis: 'swap', maker: null, sought: 0 });
        want = null;
        cam.z = zt = Math.max(zMin(), 0.08); // their greens some 16 px apart
        refreshWant();
        redraw('all');
        return JSON.stringify({ u: u.id });
      })()`),
    );
    const joined = `wantPlaces().find((m) => m.villages.includes(${two.u}) && m.villages.includes(${made.v}))`;
    await page.waitForFunction((s) => window.__want(s), `!!${joined} && u2Anchor.has(${joined}.id)`);
    assert(
      await run('wantPlaces().reduce((s, m) => s + wantPieces(m.list), 0) === wantPieces(want.list)'),
      'a joined mark loses none of the pieces',
    );
    const lying = `(() => {
      const B = [...u2Anchor].filter(([k]) => k.startsWith('wantv')).map(([, a]) => a.el.getBoundingClientRect());
      return B.some((p, i) => B.slice(i + 1).some((q) => p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom));
    })()`;
    assert(!(await run(lying)), 'no mark over another');
    await shot('joined');
    await tapMark(await run(`${joined}.id`));
    await panel.waitFor();
    assert.match(await panel.innerText(), /pots, \d+ villages/, 'the villages of the mark');
    await shot('villages');
    await page.waitForTimeout(500); // the tap that opened the panel presses nothing in it
    await panel.locator(`[data-hud="wantin"][data-v="${made.v}"]`).tap();
    await page.waitForFunction(
      (n) => document.querySelector('.u2-anch.want h2')?.textContent.endsWith(n),
      `, ${made.name}`,
    );
    assert((await faces(made.a)) >= 1, "the village's buyers");
    await run(`cam.z = zt = 0.55; 0`);
    await page.waitForFunction((k) => window.__want(`ui.panel?.over === '${k}' && u2Anchor.has('${k}')`), mark);
    assert.match(await panel.innerText(), new RegExp(made.name), 'the panel stays with its village as the mark parts');
    await run('closePlace()');
    // zoomed in: a mark a house
    await page.locator('[data-want="cookpot"]').tap();
    await run('cam.z = zt = 0.9; 0');
    await page.waitForFunction((k) => window.__want(`u2Anchor.has('wanth${k}')`), made.a);
    assert(!(await run(`u2Anchor.has('${mark}')`)), 'the houses in place of the village');
    await shot('houses');
    await page.locator('#u2LensBtn').tap();
    await page.locator('[data-u2grp="trade"]').tap();
    await page.waitForFunction(() => window.__want(`![...u2Anchor.keys()].some((k) => k.startsWith('want'))`));
    assert(await page.locator('#u2Wantgoods').isHidden(), 'a second tap puts the lens away');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-want ok: villages and houses, the goods, who makes it, and where no maker has room');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
