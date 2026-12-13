// GUI playtest toward a smith and a fair merchant (12 Dec 2026). Throwaway. node gui.js  (VBROOT checkout)
const root = process.env.VBROOT || process.cwd();
const { builtPage, dismissLife } = require(root + '/tests/lib/page');
const { browserHTML } = require(root + '/tests/lib/browser');
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__e = (s) => eval(s);\n' + HOOK));
const OUT = '/home/user/pt/shots/';
const log = (...a) => console.log(...a);
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.setDefaultTimeout(120000);
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route('https://village.test/', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/, (r) => /pixi(\.min)?\.js/.test(r.request().url()) ? r.fulfill({ contentType: 'application/javascript', body: pixi }) : r.fulfill({ contentType: 'text/css', body: '' }));
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button', { hasText: 'Play as' }).first().click();
  await page.waitForFunction(() => !document.getElementById('u2').hidden);
  const E = (s) => page.evaluate((s) => window.__e(s), s);
  const EA = (s) => page.evaluate((s) => window.__e(`(async () => { ${s} })()`), s);
  await EA(`setSpeed(0); stopIntro && stopIntro();`);
  const shot = async (name) => { await dismissLife(page); await page.waitForTimeout(700); await page.screenshot({ path: OUT + name + '.png' }); log('shot', name); };
  const advanceTo = (cond, maxDays = 60) => EA(`for (let k = 0; k < ${maxDays} * 240; k++) { if (${cond}) return true; Sim.advance(st, 0.1); if (k % 240 === 0) await new Promise((r) => setTimeout(r, 0)); } return false;`);
  const center = async (expr) => { await E(`{ const t = ${expr}; cam.x = w.hx[t]; cam.y = w.hy[t]; cam.z = zt = 1; redraw('all'); }`); await page.waitForTimeout(500); };
  const tapCenter = async () => { await dismissLife(page); const b = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await page.mouse.click(b[0], b[1]); await page.waitForTimeout(800); };
  const ringActs = () => E(`JSON.stringify([...document.querySelectorAll('.u2-ring [aria-label], .u2-ring .u2-ract')].map((e) => e.getAttribute('aria-label') || e.textContent.trim()).filter(Boolean))`);
  const info = JSON.parse(await E(`JSON.stringify((() => { const me = played(), hh = st.households[st.pawns[me].household], f = st.farmsteads[hh.farmstead]; return { me, hh: hh.id, house: f.house, village: f.village, tools: hh.tools ?? 1, iron: Sim.heldOf ? null : null, members: hh.members.length, cal: Sim.cal ? Sim.cal(st.t) : null }; })())`));
  log('player', info);
  // 1. the house as the player finds it in its first autumn/winter
  await advanceTo(`Sim.cal(st.t).hour >= 10`, 2);
  await center(info.house); await tapCenter();
  log('winter house ring (as found):', await ringActs());
  await shot('1-house-winter-as-found');
  // jobs the household is offered right now, by kind (what the ring chooses 3 from)
  const opp = () => E(`JSON.stringify(Sim.opportunities(st, played()).map((o) => [o.kind, o.when, o.site === ${info.house} ? 'house' : o.site]))`);
  log('opportunities now:', await opp());
  // 2. worn tools and a bloom of iron: is Forge or Mend offered?
  await E(`{ const hh = st.households[${info.hh}]; hh.tools = 0.3; Sim.Stores ? 0 : 0; VB['sim/stores'].put(st, hh, 'iron', 1, 'away'); }`);
  await advanceTo(`false`, 1);
  await center(info.house); await tapCenter();
  if (!(await E(`!!document.querySelector('.u2-ring')`))) await tapCenter();
  log('house ring with worn tools + 1 bloom:', await ringActs());
  log('opportunities with worn tools + 1 bloom:', await opp());
  await E(`{ const g = [...document.querySelectorAll('.u2-ring .grp')].find((e) => /Home/.test(e.getAttribute('aria-label') || e.textContent)); if (g) g.dispatchEvent(new MouseEvent('click', { bubbles: true })); }`);
  await page.waitForTimeout(600);
  log('home group unfolded:', await ringActs());
  await shot('2b-house-home-group');
  await shot('2-house-worn-tools-iron');
  // the stores panel: is iron listed?
  // 3. build menu: what may be built, is a bloomery among it?
  log('build menu:', await E(`JSON.stringify(Sim.buildMenu(st, played()).map((e) => [e.what, e.ok, e.why || '']))`));
  // 4. the pawn's skills: smithing level for every member; the household's best
  log('smithing skills:', await E(`JSON.stringify(st.households[${info.hh}].members.map((id) => [st.pawns[id].name, st.pawns[id].age, +VB['sim/workmanship'].skillFor(st, id, 'smithing').toFixed(3)]))`));
  // 5. play on to winter's end: did the household forge, and the grade?
  await advanceTo(`Sim.cal(st.t).season === 0`, 30);
  log('after winter:', await E(`JSON.stringify({ tools: st.households[${info.hh}].tools, grade: st.households[${info.hh}].toolGrade, forged: st.households[${info.hh}].forged, iron: VB['sim/stores'].heldOf(st.households[${info.hh}], 'iron') })`));
  log('errors', errors.slice(0, 5));
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
