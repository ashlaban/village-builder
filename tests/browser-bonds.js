// @suite extended
// VB-1026, VB-1033, VB-1029: a portrait drawn in relation to someone carries its bonds as badges; a portrait drawn for nobody carries none;
// a face ages. In the new interface (page/ui2pawn) the played pawn's panel lists whom it knows with the bond's icon and word, and a
// row's tap makes the panel that person's, its header naming the bond to the played pawn. Its header carries the state in the family
// as small icons under the age (unmarried, widowed, expecting, nursing; VB-1035), and whom it courts as that one's portrait, a tap opening their panel (VB-036).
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
    ' window.__bondTest = { get st() { return st; }, play(id) { stopIntro(); return playAs(id); }, ' +
    'face: (id, cls, of) => faceImg(id, cls, of), kinds: () => Object.keys(BOND_PATHS), ' +
    'aged: (id, age) => agedLook(lookOf(st.pawns[id]), age), look: (id) => lookOf(st.pawns[id]), faceAt(id, age) { const p = st.pawns[id], was = p.age; p.age = age; clearPortraits(); ' +
    'const url = faceOf(id); p.age = was; clearPortraits(); return url; }, rigSig(id, age) { const p = st.pawns[id], was = p.age, R = makeRig(p, false); p.age = age; ' +
    'ageRig(R, p); p.age = was; return R.look.aged; }, ' +
    'show(id) { ui.face = id === played() ? null : id; ui.ftab = "sum"; ui.finfo = null; redraw("face", "facep"); }, shown: () => ui.face, states: (id) => pawnStates(id) };',
);
const html = browserHTML(rawHTML);
assert(html.includes('window.__bondTest'), 'page hook exists');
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
    await page.click('#chooseWatch');
    await setPace(page, 0);
    // a married founder: the first holder with a living spouse
    const pair = await page.evaluate(() => {
      const st = window.__bondTest.st;
      for (const hh of st.households) {
        const sp = hh.holder !== null ? Sim.spouseOf(st, hh.holder) : null;
        if (sp !== null) return [hh.holder, sp];
      }
      return null;
    });
    assert(pair, 'a founding couple');
    const [man, wife] = pair;
    // he is played; his panel's Relationships name her his wife, and her row opens her panel, whose header says so too
    assert.strictEqual(await page.evaluate((id) => window.__bondTest.play(id), man), true, 'he can be played');
    await setPace(page, 0);
    await page.click('#u2Face');
    await page.click('#u2Facep .u2-ftab[data-k="rel"]');
    const rows = await page.$$eval('#u2Facep .u2-fperson', (ls) =>
      ls.map((l) => ({
        pawn: +l.querySelector('[data-pawn]').dataset.pawn,
        word: (l.querySelector('.u2-abond small') || {}).textContent || '',
        icon: !!l.querySelector('.u2-abond svg'),
      })),
    );
    const row = rows.find((r) => r.pawn === wife);
    assert(row && row.word === 'wife' && row.icon, `her row says wife, with its icon: ${JSON.stringify(rows)}`);
    await page.click(`#u2Facep .u2-fperson [data-pawn="${wife}"]`);
    await page.waitForFunction(() =>
      /wife/.test((document.querySelector('#u2Facep .u2-fsub .u2-abond') || {}).textContent || ''),
    );
    // the Summary's state chips and the courted one's portrait (VB-1035, VB-036): an unmarried grown founder, made to court for the check
    const [single, other] = await page.evaluate(() => {
      const st = window.__bondTest.st,
        live = st.pawns.filter((p) => p.alive && p.died === null),
        s = live.find((p) => window.__bondTest.states(p.id).some((x) => x[0] === 'unmarried'));
      return s ? [s.id, live.find((p) => p.id !== s.id && p.sex !== s.sex).id] : [-1, -1];
    });
    assert(single >= 0, 'an unmarried pawn of 14 or more');
    await page.evaluate(
      ([a, b]) => {
        window.__bondTest.st.pawns[a].courting = b; // taken back below
        window.__bondTest.show(a);
      },
      [single, other],
    );
    await page.waitForSelector('#u2Facep [data-k="state-unmarried"] svg');
    await page.waitForTimeout(500); // a tap just after the panel opens is ignored (ui.tapAt)
    await page.click('#u2Facep [data-k="state-unmarried"]');
    await page.waitForFunction(() =>
      /Unmarried/.test(
        (document.querySelector('#u2Facep header [data-k="state-unmarried"] small') || {}).textContent || '',
      ),
    );
    await page.click(`#u2Facep .u2-fcourt[data-pawn="${other}"]`);
    await page.waitForFunction((b) => window.__bondTest.shown() === b, other);
    await page.evaluate((a) => (window.__bondTest.st.pawns[a].courting = null), single);
    // the function itself: every bond has an icon; kin both ways in the pawn's own word; nobody's portrait is bare; the opinion's tone
    const fn = await page.evaluate(
      ([m, f]) => {
        const T = window.__bondTest,
          st = T.st,
          P = VB['sim/ties'].SOCIAL,
          has = (h, w) => h.includes(`aria-label="${w}"`);
        const bare = T.face(f, 'mini'),
          self = T.face(m, 'mini', m),
          hers = T.face(m, 'mini', f);
        const rel = st.pawns[m].rel,
          old = rel.get(f); // a memory made for the check, and taken back: the page writes nothing itself
        const mem = (v) => rel.set(f, { mem: { [Object.keys(P.memories)[0]]: { v, t: st.t } } });
        mem(2);
        const warm = T.face(f, 'mini', m);
        mem(-2);
        const cold = T.face(f, 'mini', m);
        if (old) rel.set(f, old);
        else rel.delete(f);
        return {
          kinds: T.kinds(),
          bare: bare.includes('bond'),
          self: self.includes('bond'),
          husband: has(hers, 'husband'),
          warm: has(warm, 'close friend') && warm.includes('bond op good'),
          cold: has(cold, 'enemy') && cold.includes('bond op bad'),
        };
      },
      [man, wife],
    );
    assert.deepStrictEqual(
      fn.kinds.sort(),
      ['child', 'close friend', 'dislikes', 'enemy', 'friend', 'housemate', 'parent', 'sibling', 'spouse'],
      'one icon a bond',
    );
    assert(!fn.bare && !fn.self, 'a portrait for nobody, or of oneself, has no badge');
    assert(fn.husband, 'he is her husband');
    assert(fn.warm && fn.cold, `the opinion badge and its tone: ${JSON.stringify(fn)}`);
    // VB-1029: a face ages. Hair greys in steps from the pawn's own age for it, a beard comes at 18, on the map's figure as in the portrait;
    // the old have lines in the face, so a married woman's portrait, her hair under the headcloth, ages too
    const age = await page.evaluate(
      ([m, f]) => {
        const T = window.__bondTest,
          from = T.aged(m, 0).grey === 0 && T.look(m).greyFrom;
        return {
          from,
          young: T.aged(m, 20),
          old: T.aged(m, 90),
          boy: T.aged(m, 12).beard,
          man: T.aged(m, 30).beard === T.look(m).beard,
          steps: [0, 1, 7, 13, 30].map((d) => T.aged(m, Math.ceil(from) + d - (d ? 0 : 2)).grey),
          rig: [T.rigSig(m, 20), T.rigSig(m, 90)],
          wife: [T.faceAt(f, 30), T.faceAt(f, 90), T.faceAt(f, 30)].map((u) => u.length + ':' + u.slice(-40)),
        };
      },
      [man, wife],
    );
    assert(age.from >= 38 && age.from <= 52, `hair begins to grey between 38 and 52: ${age.from}`);
    assert.deepStrictEqual(age.steps, [0, 1, 2, 3, 3], 'grey in three steps of six years');
    assert(
      age.young.grey === 0 && age.old.grey === 3 && age.old.hair.join() !== age.young.hair.join(),
      'the hair of the old is another colour',
    );
    assert(age.boy === false && age.man, 'no beard on a boy; a man keeps the beard of his look');
    assert(age.rig[0] !== age.rig[1], 'the map figure is aged as the portrait');
    assert(
      age.wife[0] !== age.wife[1] && age.wife[0] === age.wife[2],
      "a married woman's portrait ages, by its lines, and is the same again at the same age",
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `browser-bonds: ${rows.length} rows of whom he knows carry their bonds, her panel names her his wife; 9 icons; faces age`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
