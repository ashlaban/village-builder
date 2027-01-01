// @suite extended
// The work on a tile told in its panel, on a phone (Kim, 30 Dec 2026: "clicking a tile where there is work should show info about the
// work"; page/ui2tilework): a tap on a tile where a neighbour works says what the work is, how far it is, who is at it and whose it is; a
// field of the played household's plan is told by the plan's name with the strip's own share; a tile with no work says nothing of it.
const { builtPage, setPace, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const pixi = fs.readFileSync(path.join(__dirname, '../node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n  speed = 1,\n  selPawn = -1;';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    HOOK +
      ' window.__tw = { get st() { return st; }, Sim: () => Sim, house: () => playedHouse(), at: () => ui.at, shut: () => closePlace(), open: (i) => { closePlace(); ui.at = i; redraw("marks"); }, fresh: () => redraw("all"), share: (i) => { const t = planNow().tasks.find((x) => x.site === i); return { name: kindName(t.kind), e: taskEntry(agendaNow(), t), n: Math.round(ui.lanePins.map.get(lanePinId(t)).frac * 100) }; }, ' +
      'view: (i, z) => { stopIntro(); cam.x = w.hx[i]; cam.y = w.hy[i] - 90; cam.z = zt = z; vel.x = vel.y = 0; } };',
  ),
);
assert(html.includes('window.__tw'), 'page hook exists');
const SHOTS = process.env.VB_SHOTS; // a folder: the screens as pictures
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 699 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      }),
      errors = [];
    page.setDefaultTimeout(25000);
    page.on('pageerror', (e) => errors.push(e.message));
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
    await page.selectOption('#genSize', 's');
    await page.fill('#genSeed', '7');
    await page.locator('#genForm').evaluate((f) => f.dispatchEvent(new Event('submit', { cancelable: true })));
    await page.waitForFunction(() => document.getElementById('loader').classList.contains('done'), null, {
      timeout: 120000,
    });
    await page.click('#choosePlay');
    await setPace(page, 0);
    const shot = (k) => SHOTS && page.screenshot({ path: path.join(SHOTS, `${k}.png`) });
    // the fields and woods round the farm once work is under way on them
    const T = await page.evaluate(() => {
      const { st, Sim, house, view, fresh } = window.__tw,
        S = Sim(),
        { f, hh } = house(),
        me = st.player.pawn,
        { bfs } = VB['sim/hex'];
      let mine = -1;
      for (const [j, d] of bfs(st.w, f.house, 8, () => true).dist)
        if (mine < 0 && d >= 1 && VB['sim/crops'].farmable(st.w, j) && S.plan(st, me, 'add', { plant: j }) === true)
          mine = j;
      const houses = new Set(st.farmsteads.map((x) => x.house)),
        at = (j) => j.claims.some((p) => VB['sim/pose'].atWork(st.agents[p])),
        other = () =>
          [...st.jobs.values()].find(
            (j) =>
              j.site >= 0 &&
              !houses.has(j.site) &&
              j.owner.type === 'household' &&
              j.owner.id !== hh.id &&
              at(j) &&
              (j.kind === 'clear' || j.kind === 'break'),
          ),
        own = () => [...st.jobs.values()].find((j) => j.site === mine && at(j) && j.done > 0);
      // the game starts in winter: no field is cleared before the ground thaws (Kim, 30 Dec 2026), some 12 days on
      for (let n = 0; n < 24 * 16 * 2 && !(own() && other()); n++) S.advance(st, 0.5);
      const o = other(),
        used = new Set([...st.jobs.values()].map((j) => j.site)),
        idle = [...bfs(st.w, f.house, 12, () => true).dist]
          .map(([j]) => j)
          .find((j) => !st.w.water[j] && !used.has(j) && !houses.has(j) && j !== mine);
      view(mine, 1.3);
      fresh();
      return {
        mine,
        own: !!own(),
        other: o && { site: o.site, farm: st.farmsteads[st.households[o.owner.id].farmstead].name },
        idle,
      };
    });
    assert(T.own && T.other, `work under way, one's own and another's: ${JSON.stringify(T)}`);
    await page.waitForTimeout(1200);
    const open = async (i, k) => {
      await page.evaluate((i) => (window.__tw.view(i, 1.3), window.__tw.shut()), i);
      await page.waitForTimeout(1200);
      const [x, y] = await page.evaluate(() => [innerWidth / 2, innerHeight / 2 + 90 * 1.3]);
      await page.touchscreen.tap(x, y);
      await page.waitForTimeout(700);
      const tapped = await page.evaluate(() => window.__tw.at());
      if (tapped !== i) await page.evaluate((i) => window.__tw.open(i), i); // its pin took the tap: the strip's card is open
      await page.waitForTimeout(900);
      await shot(k);
      const text = await page.evaluate(() => {
        const s = document.querySelector('#u2Pins [data-seg="work"]');
        return s && [...s.querySelectorAll('li')].map((l) => l.innerText.replace(/\s+/g, ' ').trim()).join(' | ');
      });
      console.log(k, tapped === i ? 'tapped' : 'pin', text);
      return text;
    };
    const theirs = await open(T.other.site, '1-neighbour');
    assert(
      /(Clear a new field|Break new ground) \d+%/.test(theirs) && /Time left/.test(theirs) && /At work/.test(theirs),
      theirs,
    );
    assert(theirs.includes(T.other.farm), `whose work it is: ${theirs}`);
    const mine = await open(T.mine, '2-own');
    assert(/^Break new ground \d+%|^Clear a new field \d+%/.test(mine) && /At work/.test(mine), mine);
    // with the plan strip on screen: the plan's name for the task, the strip's own share of it, and the step it is at
    await page.click('#u2PlanBtn');
    await page.waitForTimeout(800);
    const planned = await open(T.mine, '3-with-strip'),
      share = await page.evaluate((i) => window.__tw.share(i), T.mine);
    assert(
      planned.startsWith(share.n ? `${share.name} ${share.n}% |` : `${share.name} |`),
      `${planned} against ${JSON.stringify(share)}`,
    );
    assert(/(Break new ground|Clear a new field) \d+% \|/.test(planned), planned);
    await page.click('#u2PlanBtn');
    // a farmstead whose people work at home says so too
    const home = await page.evaluate(() => {
      const { st, Sim } = window.__tw,
        at = () =>
          st.farmsteads.find((x) =>
            [...st.jobs.values()].some(
              (j) => j.site === x.house && j.claims.some((p) => VB['sim/pose'].atWork(st.agents[p])),
            ),
          );
      for (let n = 0; n < 24 * 8 && !at(); n++) Sim().advance(st, 0.5);
      return at() ? at().house : -1;
    });
    assert(home >= 0, 'someone works at home');
    assert(/At work/.test(await open(home, '5-home')), 'the work at a farmstead');
    assert.strictEqual(await open(T.idle, '4-none'), null, 'no work, nothing said of it');
    assert.deepStrictEqual(errors, []);
    console.log('ok: a tile where there is work says what it is, how far it is and who is at it');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
