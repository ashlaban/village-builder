// @suite extended
// VB-1146: a field in the page. In the new interface (page/ui2place) a tap on the played household's field opens its place panel: the
// crop (or fallow) and the work it is at, where it stands in its rotation and its next sowing, and, while a crop stands, the yield expected, whose chip unfolds the reckoning (tilth among its
// factors once it is more than none); and the field sprites take the crop's texture (rye under snow in winter). The old card's rotation
// buttons (VB-1146) and the ice's key beside the calendar have no place in the new interface yet and are not checked here.
const { builtPage, setPace, dismissLife, routeAssets } = require('./lib/page');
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
    ' window.__fieldTest = { get st() { return st; }, open(i) { ui.at = sel = i; ui.cinfo = ui.ring = null; redraw("marks"); }, ring: (acts) => ringHTML(acts, 0), ' +
    'look: (fd) => fieldLook(fd), hasTex: (k) => !!fieldTex[k], summer: () => { seasonShown = seasonKey = null; for (const c of chunks.values()) c.stale = false; }, season: () => { refreshSeason(); return { shown: [...seasonShown], ' +
    'stale: [...chunks.values()].filter((c) => c.stale).length}; } };',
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
    await page.click('#choosePlay');
    await setPace(page, 0);
    // the played head's field, and a field of another household
    const t = await page.evaluate(async () => {
      const st = window.__fieldTest.st,
        me = st.player.pawn,
        held = () =>
          st.farmsteads.some(
            (f) => f.household !== null && st.households[f.household].holder === me && f.fields.length,
          );
      const others = () =>
        st.farmsteads.some((f) => f.household !== null && st.households[f.household].holder !== me && f.fields.length);
      Sim.setAuto(st, me, true); // a game starts planned by hand (Kim, 28 Dec 2026): here its own rules lay the field
      for (let k = 0; k < 4 * 365 && !(held() && others()); k++) {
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
    // the field's place panel: its crop and its work; a standing crop's yield, whose chip unfolds the reckoning, tilth in it
    const panel = () =>
      page.evaluate(
        () =>
          new Promise((r) =>
            setTimeout(() => {
              const ul = document.querySelector('.u2-afield');
              r(
                ul && {
                  rows: [...ul.querySelectorAll(':scope > li')].map((l) => l.textContent),
                  yield: !!ul.querySelector('[data-k="yield"]'),
                  reckon: ul.textContent,
                },
              );
            }, 400),
          ),
      );
    await page.evaluate((i) => window.__fieldTest.open(i), t.mine);
    let c = await panel();
    assert(c, 'a tap on the field opens its place panel');
    assert(/Rye|Barley|Oats|Wheat|Fallow|Flax|Peas|Beans|Hemp/i.test(c.rows[0]), `the crop: ${JSON.stringify(c.rows)}`);
    assert(/^Work/.test(c.rows[1]), `the work it is at: ${JSON.stringify(c.rows)}`);
    // where the field stands in its rotation (Kim, 15 Dec): the farm in three courses, the courses' row, and the next sowing
    await page.evaluate(() => {
      const st = window.__fieldTest.st,
        f = st.farmsteads.find((q) => q.household !== null && st.households[q.household].holder === st.player.pawn);
      VB['sim/courses'].restagger(f, 'three');
    });
    await page.evaluate((i) => window.__fieldTest.open(i), t.mine);
    c = await panel();
    assert(
      c.rows.some((r) => /^Three courses/.test(r)),
      `the rotation's row: ${JSON.stringify(c.rows)}`,
    );
    assert(
      c.rows.some((r) => /^Next/.test(r)),
      `the next sowing: ${JSON.stringify(c.rows)}`,
    );
    // the crop is set in one place, its row in the panel, and never on the ring (Kim, 28 Dec 2026)
    const ringCrops = await page.$$eval('.u2-ring [data-hud="sowturn"], .u2-ring [data-slot="crop"]', (l) => l.length);
    assert.strictEqual(ringCrops, 0, 'no crop is picked on the ring');
    // with no main act a group stays whole, its first act not on the ring a level above the others
    const alone = await page.evaluate(() => {
      const box = document.createElement('div'),
        one = (k, go) => ({ data: { hud: 'job', target: k }, icon: '', label: k, group: 'land', go });
      return [false, true].map((go) => {
        box.innerHTML = window.__fieldTest.ring([one('a', go), one('b'), one('c')]);
        return [...box.querySelectorAll('button')].map((b) => b.dataset.target || b.dataset.slot);
      });
    });
    assert.deepStrictEqual(alone, [['land'], ['a', 'land']], 'a group is whole but for a main act');
    const set = async (crop) => {
      await page.locator('.u2-acrop button').dispatchEvent('click');
      await page.locator(`.u2-acrops [data-what="${crop}"]`).dispatchEvent('click');
      const rows = (await panel()).rows,
        plans = await page.evaluate(
          (i) =>
            Sim.planView(window.__fieldTest.st, window.__fieldTest.st.player.pawn).tasks.filter(
              (x) => x.kind === 'plant' && x.site === i,
            ).length,
          t.mine,
        );
      return { rows, plans };
    };
    const settable = !!(await page.$('.u2-acrop'));
    if (settable) {
      const now = await page.evaluate(
          (i) => window.__fieldTest.st.farmsteads.flatMap((f) => f.fields).find((q) => q.tile === i).crop,
          t.mine,
        ),
        crop = now === 'peas' ? 'rye' : 'peas';
      let r = await set(crop);
      assert(new RegExp(crop, 'i').test(r.rows[0]), `the row shows the crop set: ${JSON.stringify(r.rows)}`);
      assert.strictEqual(r.plans, 1, 'its Plant task is in the plan');
      r = await set('fallow');
      assert(/Fallow/.test(r.rows[0]), `the field rests: ${JSON.stringify(r.rows)}`);
      assert.strictEqual(r.plans, 0, 'a resting field has no Plant task');
      await set(now === 'fallow' ? 'barley' : now);
    }
    // a neighbour's field shows the same rows (Kim, 29 Dec 2026), whose land it is beside its name, and no crop to set
    assert(t.other !== null, 'another household has a field');
    await page.evaluate((i) => window.__fieldTest.open(i), t.other);
    c = await panel();
    assert(c, "a tap on a neighbour's field shows the field");
    assert(
      /^(Rye|Barley|Oats|Wheat|Fallow|Flax|Peas|Beans|Hemp)/i.test(c.rows[0]),
      `its crop: ${JSON.stringify(c.rows)}`,
    );
    assert(/^Work/.test(c.rows[1]), `its work: ${JSON.stringify(c.rows)}`);
    assert(await page.$('.u2-anch.place .u2-owner'), 'whose land it is');
    assert.strictEqual(await page.$('.u2-acrop'), null, "a neighbour's crop is not the player's to set");
    if (process.env.SHOT) {
      await dismissLife(page);
      await page.screenshot({ path: process.env.SHOT });
    }
    // the same field on a farm that stands empty (nothing foretold), as the village's common field, and as a neighbour's meadow
    const as = async (kind) => {
      await page.evaluate(
        ({ i, kind }) => {
          const st = window.__fieldTest.st,
            f = st.farmsteads.find((q) => q.fields.some((x) => x.tile === i)),
            v = st.villages[f.village],
            fd = f.fields.find((x) => x.tile === i),
            was = { hh: f.household, fields: f.fields, meadows: f.meadows, common: v.commonFields, owner: st.owner[i] };
          window.__undo = () => {
            Object.assign(f, { household: was.hh, fields: was.fields, meadows: was.meadows });
            v.commonFields = was.common;
            st.owner[i] = was.owner;
          };
          st.owner[i] = -v.id - 1;
          if (kind === 'empty') f.household = null;
          else f.fields = f.fields.filter((x) => x !== fd);
          if (kind === 'common') v.commonFields = [fd];
          if (kind === 'meadow') f.meadows = [{ ...fd }];
          window.__fieldTest.open(i);
        },
        { i: t.other, kind },
      );
      const rows = await panel();
      await page.locator('.u2-anch.place .u2-fact[data-k="owner"]').dispatchEvent('click'); // whose land it is, in words
      await panel();
      const text = await page.$eval('.u2-anch.place', (e) => e.textContent);
      await page.evaluate(() => window.__undo());
      return { rows: rows ? rows.rows : [], text };
    };
    let o = await as('empty');
    assert(o.rows.includes('Farmed byNobody'), `nobody farms it: ${JSON.stringify(o.rows)}`);
    assert(!o.rows.some((r) => /^Next/.test(r)), `no sowing foretold on an empty farm: ${JSON.stringify(o.rows)}`);
    o = await as('common');
    assert(
      o.rows.some((r) => /^Farmed by(?!Nobody)/.test(r)),
      `a common field is the village's: ${JSON.stringify(o.rows)}`,
    );
    assert(/Common land of/.test(o.text) && !/take in/.test(o.text), 'and not offered to be taken in');
    o = await as('meadow');
    assert(/Hay meadow/.test(o.text), `a neighbour's meadow: ${o.text}`);
    // on to a standing crop, then tilth set for the check: its factor in the reckoning
    const standing = await page.evaluate(async (i) => {
      const st = window.__fieldTest.st,
        fd = () => st.farmsteads.flatMap((f) => f.fields).find((q) => q.tile === i);
      for (let k = 0; k < 365 && !(fd().crop && ['sown', 'growing', 'ripe'].includes(fd().stage)); k++) {
        Sim.advance(st, 24);
        if (k % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      const f = fd();
      if (!['sown', 'growing', 'ripe'].includes(f.stage)) return false;
      f.tilth = 0.12;
      f.tilthAt = st.t;
      return true;
    }, t.mine);
    if (standing) {
      await page.evaluate((i) => window.__fieldTest.open(i), t.mine);
      c = await panel();
      assert(c.yield, `a standing crop's expected yield: ${JSON.stringify(c.rows)}`);
      await dismissLife(page); // a life-event card born of the months run on lies over the page (page/ui2life)
      // the panel hangs from its tile in the world, and the months run on may leave the row past the window's edge on another
      // machine's fonts: the click goes to the row itself
      await page.locator('.u2-afield [data-k="yield"]').dispatchEvent('click');
      c = await panel();
      assert(/Tilth/.test(c.reckon) && /×1\.1\d/.test(c.reckon), `the reckoning has tilth: ${c.reckon}`);
    }
    // any other tile's panel holds its information in tabs, the land's open at first; a tap opens another in its place (page/ui2place placeTabs)
    const wood = await page.evaluate(() => {
      const st = window.__fieldTest.st,
        taken = new Set(st.farmsteads.flatMap((f) => [f.house, ...f.fields.map((q) => q.tile)]));
      return Array.from({ length: st.w.N }, (_, i) => i).find(
        (i) => !taken.has(i) && st.w.trees[i] >= 1 && VB['sim/crops'].farmable(st.w, i),
      );
    });
    assert(wood >= 0, 'a wood that can be cleared');
    await page.evaluate((i) => window.__fieldTest.open(i), wood);
    const tab = (k) =>
      page.waitForFunction(
        (k) => {
          const on = [...document.querySelectorAll('.u2-anch.place .u2-fact[aria-pressed="true"]')],
            seg = document.querySelector('.u2-anch.place .u2-aseg');
          return on.length === 1 && on[0].getAttribute('data-k') === k && !!seg;
        },
        k,
        { timeout: 5000 },
      );
    await tab('land');
    for (const k of ['stone', 'wild', 'land']) {
      await page.locator(`.u2-anch.place .u2-fact[data-k="${k}"]`).dispatchEvent('click');
      await tab(k);
    }
    // a landmark's own tile opens on its landmark (page/ui2place placeMark)
    const mark = await page.evaluate(() => {
      const w = window.__fieldTest.st.w;
      return w.landmark.findIndex((k, i) => k && !w.water[i]);
    });
    assert(mark >= 0, 'a landmark on the land');
    await page.evaluate((i) => window.__fieldTest.open(i), mark);
    await tab('mark');
    // winter rye wears the snow, from the north band's frost as the map shows it (VB-083: a band at a time, a frame each)
    const look = await page.evaluate(async () => {
      const T = window.__fieldTest,
        st = T.st;
      // each tile has its own winter dates (sim/climate tileState): on until the ice bears somewhere on the map
      const C = VB['sim/climate'],
        iced = () =>
          C.hasClimate(st) &&
          st.climate.day >= 0 &&
          Array.from({ length: st.w.N }, (_, i) => i).some((i) =>
            ['lakeBears', 'soundShut', 'soundBears'].includes(C.tileState(st, i)),
          );
      for (let k = 0; k < 48 * 4 && !iced(); k++) Sim.advance(st, 6);
      // a tile of the land where the winter has come so far (the first tile of the map may be open sea, bare of snow)
      const tile = Array.from({ length: st.w.N }, (_, i) => i).find(
        (i) => !st.w.water[i] && ['lakeBears', 'soundShut', 'soundBears'].includes(C.tileState(st, i)),
      );
      const seen = [];
      T.summer(); // the map as last shown before the winter, whatever the days before showed
      for (let k = 0; k < 4; k++) seen.push(T.season());
      const sown = Math.floor(st.t / Sim.DAY) - 60;
      return {
        tile,
        snow: T.look({ crop: 'rye', stage: 'growing', sown, tile }),
        bare: T.look({ crop: 'barley', stage: 'stubble', sown, tile }),
        tex: T.hasTex('rye-snow') && T.hasTex('snow') && T.hasTex('meadow-snow'),
        seen,
      };
    });
    assert(look.tile !== undefined, 'the winter has come to a tile of the land');
    assert.strictEqual(look.snow, 'rye-snow');
    assert.strictEqual(look.bare, 'snow');
    assert(look.tex, 'the snow textures exist');
    assert(look.seen[0].stale > 0, `the band's chunks marked to be painted again: ${JSON.stringify(look.seen)}`);
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-fields: the field's place panel, ${settable ? 'its crop set and rested' : 'no crop to set now'}, ${standing ? 'its yield reckoned with tilth' : 'no standing crop within a year'}, rye-snow and snow in winter`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
