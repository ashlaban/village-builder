// @suite extended
// The pawn panel's Obligations tab (Kim, 14 Dec 2026: debts repaid from an "Obligations" tab of the pawn menu): what the played household
// owes, a row each, and its tenants and debtors, a household a row; a loan, a rent, a share or a wage it owes carries Pay with what it can pay above its floor, a sack less at
// a time; Pay pays it in part by the holder's verb.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..');
const pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(builtPage().replace(HOOK, 'window.__dbt = (s) => eval(s);\n' + HOOK));
assert(html.includes('window.__dbt'), 'page hook exists');
const shot = process.env.VB_SHOT; // a folder: the tab's picture for Kim
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: shot ? 2 : 1,
      }),
      errors = [];
    page.setDefaultTimeout(90000);
    page.on('pageerror', (e) => errors.push(e.message + (process.env.VB_STACK ? e.stack : '')));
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
    // a loan of 60 the played household owes a neighbour, defaulted, and 25 a neighbour owes it; grain 35 above its floor
    const ids = await page.evaluate(() =>
      window.__dbt(`(() => {
        setSpeed(0);
        const O = VB['sim/obligations'], me = st.households[st.pawns[played()].household],
          v = st.farmsteads[me.farmstead].village,
          other = st.households.find((h) => !h.dissolved && h.id !== me.id && h.holder !== null && h.farmstead !== null);
        const a = O.create(st, { kind: 'loan', debtor: { type: 'household', id: me.id }, creditor: { type: 'household', id: other.id },
          enforcer: { type: 'village', id: v }, owes: { rations: 60 }, lent: 48, due: st.t + 1 });
        st.obligations[a].status = 'defaulted';
        const b = O.create(st, { kind: 'loan', debtor: { type: 'household', id: other.id }, creditor: { type: 'household', id: me.id },
          enforcer: { type: 'village', id: v }, owes: { rations: 25 }, lent: 20, due: st.t + 24 * Sim.DAY });
        me.grain = { barley: VB['sim/hunger'].floorOf(st, me) + 35 };
        return [a, b];
      })()`),
    );
    await page.click('#u2Face');
    await page.click('.u2-ftab[data-k="debts"]');
    await page.waitForSelector('.u2-fpawn li');
    const rows = await page.locator('.u2-fpawn li:not(.u2-row2)').allInnerTexts();
    assert.strictEqual(rows.length, 1, `a row for what it owes: ${JSON.stringify(rows)}`);
    assert(/Loan/.test(rows[0]) && /60/.test(rows[0]), `what it owes first: ${rows[0]}`);
    // then who owes it, a household a row (Kim, 24 Dec 2026), unfolded by a tap
    const owing = page.locator('.u2-owerow:not([data-k^="sell-"])');
    assert.strictEqual(await owing.count(), 1, 'one household owes it');
    assert.match(await owing.innerText(), /25$/, 'what it owes in all');
    await owing.click();
    await page.waitForSelector('.u2-owemore');
    assert.match(await page.locator('.u2-owemore').innerText(), /1 loan\s+25/, 'made of one loan');
    assert.strictEqual(await page.locator('[data-hud="press"]').count(), 0, 'no Press before it is defaulted');
    const btn = page.locator('[data-hud="repay"]');
    assert.strictEqual(await btn.count(), 1, 'Pay only on the loan it owes');
    assert.strictEqual(await btn.getAttribute('data-n'), '35', 'what it can pay above its floor');
    await page.click('[data-hud="repaystep"][data-n="25"]');
    await page.waitForSelector('[data-hud="repay"][data-n="25"]');
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-tab.png') });
    // what a neighbour owes it, defaulted: Press brings it to the meeting (the verb press; tenant playtest, Kim 21 Dec 2026), once
    await page.evaluate(
      (b) => window.__dbt(`st.obligations[${b}].status = 'defaulted'; ui.face = ui.face; redraw('all')`),
      ids[1],
    );
    await page.click('.u2-ftab[data-k="debts"]');
    if (!(await page.locator('.u2-owemore').count())) await owing.click(); // the tab opened anew has its rows folded
    await page.waitForSelector('[data-hud="press"]');
    assert.strictEqual(
      await page.locator('[data-hud="press"]').count(),
      1,
      'Press only on the defaulted loan it is owed',
    );
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-press.png') });
    await page.click('[data-hud="press"]');
    const pressed = await page.evaluate((b) => window.__dbt(`(st.cases || []).some((c) => c.loan === ${b})`), ids[1]);
    assert(pressed, 'pressed: a case for the meeting');
    await page.waitForFunction(() => !document.querySelector('[data-hud="press"]'));
    assert.match(await page.locator('.u2-owemore').innerText(), /At the next meeting\s+25/, 'and says so');
    // a second loan of the same household defaulted: one row still; a field of its farm let to it: a tenant, first, with its rent
    await page.evaluate(
      (b) =>
        window.__dbt(`(() => {
          const O = VB['sim/obligations'], Own = VB['sim/ownership'], b = st.obligations[${b}], by = st.households[b.debtor.id],
            f = st.farmsteads[by.farmstead], tile = Own.split(st, f, f.fields[0], 'test');
          O.create(st, { kind: 'loan', debtor: b.debtor, creditor: b.creditor, enforcer: b.enforcer, owes: { rations: 15 }, lent: 12,
            due: st.t + 24 * Sim.DAY });
          Own.transfer(st, tile, 'own', b.creditor, 'let', 'test');
          Own.grant(st, tile, 'use', b.debtor, 21, 'test');
          redraw('all'); })()`),
      ids[1],
    );
    await page.waitForFunction(() => /Tenants 1/.test(document.querySelector('.u2-owehead')?.textContent || ''));
    assert.match((await owing.innerText()).replace(/\s+/g, ' '), / 1 21 40$/, 'one field, 21 a year, 40 owed');
    assert.match(await page.locator('.u2-owemore').innerText(), /Lease ends/, 'and its lease');
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-tenant.png') });
    // the debts one by one, the acts on each and on all (Kim, 24 Dec 2026); Forgive asks once more, and gives up only the one asked
    await page.evaluate(() => {
      window.__dbt(`(() => { const o = Object.values(st.obligations).find((x) => x.kind === 'loan' && x.owes.rations === 15);
        o.status = 'defaulted'; ui.oweActs++; redraw('all'); })()`);
    });
    await page.waitForSelector('.u2-owemore > .u2-row2 [data-hud="extend"]');
    await page.click('[data-hud="oweeach"]');
    await page.waitForSelector('.u2-owedebt');
    assert.strictEqual(await page.locator('.u2-owedebt').count(), 2, 'a line a debt');
    assert.strictEqual(
      await page.locator('.u2-owedebt [data-hud="press"]').count(),
      1,
      'the pressed one is not pressed again',
    );
    const one = page.locator('.u2-owedebt', { hasText: '15' });
    await one.locator('[data-act="forgive"]').click();
    await page.waitForSelector('.u2-oweask');
    assert.match(await owing.innerText(), /40$/, 'nothing given up before the answer');
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-forgive.png') });
    await page.click('[data-hud="forgive"]');
    await page.waitForFunction(() => /25$/.test(document.querySelector('.u2-owerow').innerText.trim()));
    // a field asked for the debts unpaid after two harvests (Kim, 24 Dec 2026): refused by one that can pay, given by one that cannot
    await page.evaluate(() =>
      window.__dbt(`(() => { const me = st.pawns[played()].household,
        o = Object.values(st.obligations).find((x) => x.kind === 'loan' && x.creditor.id === me && x.status === 'defaulted'),
        by = st.households[o.debtor.id], O = VB['sim/obligations'];
        const id = O.create(st, { kind: 'loan', debtor: o.debtor, creditor: o.creditor, enforcer: o.enforcer, owes: { rations: 110 },
          lent: 110, due: st.t + 24 });
        st.obligations[id].status = 'defaulted'; by.grain = { barley: 9999 }; ui.oweActs++; redraw('all'); })()`),
    );
    assert.match(
      await page.locator('[data-hud="askfield"]').innerText(),
      /Demand tenancy, 110/,
      'by its name, with the debt it meets',
    );
    await page.click('[data-hud="askfield"]');
    await page.waitForFunction(() => /refuses/.test(document.querySelector('.u2-owesaid')?.textContent || ''));
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-refused.png') });
    await page.evaluate(() =>
      window.__dbt(`(() => { const o = Object.values(st.obligations).find((x) => x.owes.rations === 110);
        st.households[o.debtor.id].grain = {}; })()`),
    );
    await page.click('[data-hud="askfield"]');
    await page.waitForFunction(() => /agrees/.test(document.querySelector('.u2-owesaid')?.textContent || ''));
    assert.match((await owing.innerText()).replace(/\s+/g, ' '), / 2 \d+ 25$/, 'a second field, and that debt met');
    // the card of the farm that becomes a tenant, told in a frame after it, lies over the list
    await page.waitForFunction(() => document.getElementById('u2Life')?.hidden === false);
    await dismissLife(page);
    // its lease run out: Renew
    await page.evaluate(() =>
      window.__dbt(`(() => { for (const t of st.titles.values()) if (t.basis === 'let') t.since -= 7 * VB['sim/rules'].YEAR;
        ui.oweActs++; redraw('all'); })()`),
    );
    // its alert says so once, though it may be renewed or ended, and opens the tenant's row (Kim, 1 Jan 2027)
    const told = JSON.parse(
      await page.evaluate(() =>
        window.__dbt(`(() => { u2Epoch++; redraw('all');
          const mine = decisionsNow(played()).filter((d) => d.band === 'ready' && decTenant(d) !== null),
            renew = mine.find((d) => d.key === 'renewLease');
          const A = alertsNow(playedHouse().hh, playedHouse().f).filter((x) => x.go && x.go.owes !== undefined);
          ui.finfo = null; ui.ftab = 'sum'; u2Fold(null);
          UI_CLICKS.openDebts({ k: String(decGo(renew).owes) }); redraw('all');
          return JSON.stringify([A.map((x) => x.line), ui.ftab, ui.finfo, decTenant(renew)]); })()`),
      ),
    );
    assert.strictEqual(
      told[0].filter((x) => /^The lease of .* has run out/.test(x)).length,
      1,
      `told once: ${told[0]}`,
    );
    assert.deepStrictEqual(told.slice(1, 3), ['debts', `owes-${told[3]}`], 'the row of the tenant unfolded');
    await page.waitForTimeout(600); // a panel just drawn takes no tap (page/ui2hud)
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-lease.png') });
    await page.click('[data-hud="renew"]');
    await page.waitForFunction(() => !document.querySelector('[data-hud="renew"]'));
    assert.match(await page.locator('.u2-owemore').innerText(), /Lease ends\s+in/, 'the lease renewed');
    await page.waitForFunction(() => !document.getElementById('u2Life')?.hidden); // the Decision's card, as from the Decisions list
    await dismissLife(page);
    const wide = await page.evaluate(() => {
      const e = document.querySelector('.u2-owes');
      return e.scrollWidth - e.clientWidth;
    });
    assert(wide <= 0, `the list fits the phone: ${wide} px over`);
    await page.click('[data-hud="repay"]');
    await page.evaluate(() => window.__dbt('Sim.advance(st, 0.2)'));
    const left = await page.evaluate((a) => window.__dbt(`VB['sim/obligations'].left(st.obligations[${a}])`), ids[0]);
    assert.strictEqual(left, 35, `repaid in part: ${left} left`);
    // a loan of a part of a ration (custom adds a quarter of a sack): the most it can pay clears it, a step below stands on whole
    // rations, and short of the whole debt it pays whole rations
    const odd = await page.evaluate(
        (a) =>
          window.__dbt(`(() => {
          const O = VB['sim/obligations'], me = st.households[st.pawns[played()].household], b = st.obligations[${a}];
          me.grain = { barley: VB['sim/hunger'].floorOf(st, me) + 12.25 };
          const k = O.create(st, { kind: 'loan', debtor: b.debtor, creditor: b.creditor, enforcer: b.enforcer, owes: { rations: 12.5 },
            lent: 10, due: st.t + 24 * Sim.DAY });
          redraw('all'); return k; })()`),
        ids[0],
      ),
      oddPay = page.locator(`[data-hud="repay"][data-k="${odd}"]`),
      oddStep = page.locator(`[data-hud="repaystep"][data-k="${odd}"]`),
      shows = (n) => page.waitForSelector(`[data-hud="repay"][data-k="${odd}"][data-n="${n}"]`);
    await shows(12);
    await page.evaluate(() =>
      window.__dbt(`(() => { const me = st.households[st.pawns[played()].household];
        me.grain = { barley: VB['sim/hunger'].floorOf(st, me) + 20 }; redraw('all'); })()`),
    );
    await shows(12.5);
    assert.match(await oddPay.innerText(), /Pay 12\.5$/, 'the whole debt, its half shown');
    await oddStep.first().click();
    await shows(3);
    await oddStep.last().click();
    await shows(12.5);
    await oddPay.click();
    await page.evaluate(() => window.__dbt('Sim.advance(st, 0.2)'));
    const oddLeft = await page.evaluate((k) => window.__dbt(`VB['sim/obligations'].left(st.obligations[${k}])`), odd);
    assert.strictEqual(oddLeft, 0, 'the loan is cleared');
    // a wage, a share and a rent it owes: Pay on each (Kim, 24 Dec 2026), the share in animals too; the wage of one who lives there goes to
    // its savings
    const dues = await page.evaluate(() =>
      window.__dbt(`(() => {
        const O = VB['sim/obligations'], me = st.households[st.pawns[played()].household],
          other = st.households.find((h) => !h.dissolved && h.id !== me.id && h.holder !== null && h.farmstead !== null),
          kin = me.members.find((m) => m !== me.holder), pawn = (id) => ({ type: 'pawn', id }),
          owe = (kind, creditor, n) => O.create(st, { kind, debtor: { type: 'household', id: me.id }, creditor, owes: { rations: n } });
        me.grain = { barley: VB['sim/hunger'].floorOf(st, me) + 25 };
        me.goods.butter = 4; // and butter for the rent, whose taker has food to the harvest (Kim, 27 Dec 2026)
        other.grain = { barley: 3000 };
        const ids = [owe('wage', pawn(kin), 12), owe('share', pawn(other.holder), 80), owe('rent', { type: 'household', id: other.id }, 30)];
        redraw('all');
        return { ids, kin, stake: st.pawns[kin].stake || 0 };
      })()`),
    );
    for (const k of dues.ids)
      await page.waitForSelector(`[data-hud="repay"][data-k="${k}"]:not([data-a])`, { state: 'attached' });
    const beasts = await page.locator('[data-hud="repay"][data-a]').evaluateAll((l) => l.map((b) => +b.dataset.k));
    assert(
      beasts.every((k) => k === dues.ids[1]),
      `animals for the share only: ${beasts}`,
    );
    const inButter = page.locator('[data-hud="repay"][data-w]');
    assert.strictEqual(await inButter.count(), 1, 'the rent in butter too, not the share, nor a wage put to savings');
    assert.strictEqual(+(await inButter.getAttribute('data-k')), dues.ids[2]);
    assert.match((await inButter.innerText()).replace(/\s+/g, ' ').trim(), /^4 for 6$/);
    if (shot) await inButter.scrollIntoViewIfNeeded();
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-butter.png') });
    await page.locator(`[data-hud="repay"][data-k="${dues.ids[0]}"]`).scrollIntoViewIfNeeded();
    if (shot) await page.screenshot({ path: path.join(shot, 'obligations-dues.png') });
    await page.click(`[data-hud="repay"][data-k="${dues.ids[0]}"]`);
    await page.evaluate(() => window.__dbt('Sim.advance(st, 0.2)'));
    const got = await page.evaluate((k) => window.__dbt(`st.pawns[${k}].stake || 0`), dues.kin);
    assert.strictEqual(got - dues.stake, 12, 'the wage paid into its savings');
    // the alert of what it owes: each level by what is owed, one entry with the count, its button opening the tab; dismissed, back when a
    // debt gets worse
    const alertNow = (body) =>
      page.evaluate(
        (b) =>
          window.__dbt(`(() => { ${b}; alertsStale(); redraw('all'); const { hh, f } = playedHouse();
            const a = alertsShown(hh, f).find((x) => x.k.startsWith('debt-')); return a ? { k: a.k, level: a.level, n: a.n, line: a.line } : null; })()`),
        body,
      );
    const [wage, share, rent] = dues.ids,
      O = "const O = VB['sim/obligations'], me = playedHouse().hh";
    const only = (n) =>
      `${O}; for (const o of O.due(st, { type: 'household', id: me.id }, 'debtor')) if (o.id !== ${n}) O.lapse(st, o.id, 'test')`;
    assert.strictEqual((await alertNow('')).level, 2, 'the defaulted loan, a problem');
    let a = await alertNow(
      `${O}; O.lapse(st, ${ids[0]}, 'test'); st.obligations[${rent}].due = st.t + 60; st.obligations[${rent}].status = 'overdue'`,
    );
    assert(a.level === 1 && a.n === '2' && /^Rent to .* is overdue \(and 1 more\)$/.test(a.line), JSON.stringify(a));
    await page.evaluate(() => window.__dbt(`u2Fold(null); redraw('all')`)); // the panel folded: the column is behind it
    await page.click(`[data-hud="pinfo"][data-k="alert-${a.k}"]`);
    if (shot) await page.screenshot({ path: path.join(shot, 'alert-debt.png') });
    await page.click('[data-hud="openDebts"]');
    await page.waitForSelector(`[data-hud="repay"][data-k="${rent}"]`);
    a = await alertNow(`ui.alertGone.add('${a.k}')`);
    assert.strictEqual(a, null, 'dismissed');
    a = await alertNow(`st.obligations[${rent}].status = 'open'; st.obligations[${rent}].due = st.t + 3 * Sim.DAY`);
    assert(a === null, 'the same debts at the same level stay dismissed');
    a = await alertNow(`st.obligations[${rent}].due = st.t + 9 * Sim.DAY`);
    assert(
      a && a.level === 0 && /^Share to /.test(a.line),
      `a rent far off is no alert, the share an info: ${JSON.stringify(a)}`,
    );
    a = await alertNow(only(-1));
    assert.strictEqual(a, null, `nothing owed, no alert (${wage}, ${share})`);
    // Borrow on the ring at another farm's house: the household made short of the harvest, one sack-step less than it lacks asked
    const name = await page.evaluate(() =>
      window.__dbt(`(() => {
        const me = st.households[st.pawns[played()].household], f = st.farmsteads[me.farmstead];
        me.grain = { barley: VB['sim/hunger'].floorOf(st, me) };
        const g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null);
        u2Fold(null); ui.at = g.house; centreOn(g.house); redraw('all'); return g.name; })()`),
    );
    await page.waitForTimeout(500);
    const lend = page.locator('.u2-ract', { hasText: 'Borrow' }).first();
    assert.match(await lend.textContent(), /Borrow \d+/, 'Borrow on the ring at another farm');
    // its words, and Lend's: asked at once, what is lent fetched after; nobody walks there to ask (Kim, 25 Dec 2026)
    const words = JSON.parse(
      await page.evaluate(() =>
        window.__dbt(`JSON.stringify((() => { const facts = [], me = played(), hh = st.households[st.pawns[me].household], i = ui.at;
          borrowView(i, 'Theirs', me, hh, facts, 'Olof');
          goodLoanView('borrow', i, 'Theirs', me, facts, 'Olof', 'tar', 2);
          const a = goodLoanView('lend', i, 'Theirs', me, facts, 'Olof', 'tar', 2);
          return { how: facts.filter((x) => /how$/.test(x.k)).map((x) => x.why), walk: a.recipe.walk }; })())`),
      ),
    );
    assert.strictEqual(words.how.length, 3, JSON.stringify(words));
    for (const w of words.how) assert(/at once, .* then fetches/.test(w) && !/walks/.test(w), w);
    assert.strictEqual(words.walk, undefined, 'no walk of yours to lend');
    await lend.click();
    await page.waitForSelector('.u2-pull[data-of="borrow"]');
    if (shot) await page.screenshot({ path: path.join(shot, 'borrow-ring.png') });
    await page.locator('.u2-ract', { hasText: 'Borrow' }).first().click();
    const T = JSON.parse(
      await page.evaluate(() =>
        window.__dbt(`JSON.stringify((planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'borrow'))`),
      ),
    );
    assert.strictEqual(T.length, 1, `the loan asked is a task of the plan: ${JSON.stringify(T)}`);
    assert(T[0].n >= 10 && T[0].n % 10 === 0, `whole sacks: ${T[0].n} (${name})`);
    // the green's panel: Borrow of the village store
    const green = await page.evaluate(() =>
      window.__dbt(
        `greenBorrow(st.villages[st.farmsteads[st.households[st.pawns[played()].household].farmstead].village])`,
      ),
    );
    assert(
      /data-hud="borrow"|alderman|in the plan/.test(green) || green === '',
      `the green offers Borrow or says why not: ${green}`,
    );
    // Borrow and Lend on the Obligations tab (Kim, 14 Dec 2026): a list of loans to be had; a line goes to that farm with its act
    const tile = await page.evaluate(() =>
      window.__dbt(`(() => {
        const me = st.households[st.pawns[played()].household], f = st.farmsteads[me.farmstead], T = VB['sim/targets'],
          S = VB['sim/stores'];
        const g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null),
          other = st.households[g.household];
        const set = (hh, n) => { const h = S.heldOf(hh, 'tar'); if (n > h) S.put(st, hh, 'tar', n - h, { kind: 'gift' });
          else if (n < h) S.take(st, hh, 'tar', h - n, { kind: 'gift' }); };
        set(me, 0); set(other, T.need(st, other, 'tar') + 3);
        ui.at = -1; ui.loanPick = null; u2Fold('face'); ui.ftab = 'debts'; ui.loanList = null; redraw('all');
        return g.house; })()`),
    );
    await page.waitForSelector('[data-hud="loanlist"][data-k="borrow"]');
    await page.click('[data-hud="loanlist"][data-k="borrow"]');
    const line = page.locator(`.u2-loanrow[data-good="tar"][data-tile="${tile}"]`);
    await line.waitFor();
    await page.waitForTimeout(600);
    if (shot) await page.screenshot({ path: path.join(shot, 'borrow-list.png') });
    await line.click();
    await page.waitForTimeout(500);
    if (shot) await page.screenshot({ path: path.join(shot, 'borrow-after-tap.png') });
    const tarAct = page.locator('.u2-ract', { hasText: 'Borrow' }).first();
    assert.match(await tarAct.textContent(), /Borrow \d+/, 'the line opened that farm with Borrow');
    await tarAct.click();
    await page.waitForSelector('.u2-pull[data-of="borrow"]');
    if (shot) await page.screenshot({ path: path.join(shot, 'borrow-tar-ring.png') });
    await page.locator('.u2-ract', { hasText: 'Borrow' }).first().click();
    const B = JSON.parse(
      await page.evaluate(() =>
        window.__dbt(
          `JSON.stringify((planNow() || { tasks: [] }).tasks.filter((t) => t.kind === 'borrow' && t.what === 'tar'))`,
        ),
      ),
    );
    assert.strictEqual(B.length, 1, `a loan of tar is a task of the plan: ${JSON.stringify(B)}`);
    // Lend: the neighbour short of tar, the played household sparing it
    await page.evaluate(() =>
      window.__dbt(`(() => {
        const me = st.households[st.pawns[played()].household], f = st.farmsteads[me.farmstead], T = VB['sim/targets'],
          S = VB['sim/stores'];
        const g = st.farmsteads.find((x) => x !== f && x.village === f.village && x.household !== null),
          other = st.households[g.household];
        const set = (hh, n) => { const h = S.heldOf(hh, 'tar'); if (n > h) S.put(st, hh, 'tar', n - h, { kind: 'gift' });
          else if (n < h) S.take(st, hh, 'tar', h - n, { kind: 'gift' }); };
        set(other, 0); set(me, T.need(st, me, 'tar') + 4);
        ui.at = -1; ui.loanPick = null; u2Fold('face'); ui.ftab = 'debts'; ui.loanList = 'lend'; redraw('all'); })()`),
    );
    const lline = page.locator(`.u2-loanrow[data-side="lend"][data-good="tar"][data-tile="${tile}"]`);
    await lline.waitFor();
    await page.waitForTimeout(600);
    if (shot) await page.screenshot({ path: path.join(shot, 'lend-list.png') });
    await lline.click();
    await page.waitForTimeout(500);
    const lendAct = page.locator('.u2-ract', { hasText: 'Lend' }).first();
    assert.match(await lendAct.textContent(), /Lend \d+/, 'the line opened that farm with Lend');
    await lendAct.click();
    await page.waitForSelector('.u2-pull[data-of="lend"]');
    if (shot) await page.screenshot({ path: path.join(shot, 'lend-tar-ring.png') });
    // a field it rents itself, a row an owner, unfolding to the lease and its field on the map (Kim, 25 Dec 2026)
    await page.evaluate(() =>
      window.__dbt(`(() => { const me = st.households[st.pawns[played()].household], Own = VB['sim/ownership'], f = st.farmsteads[me.farmstead],
        o = st.households.find((h) => !h.dissolved && h.id !== me.id), fd = f.fields.find((x) => !st.titles.has(x.tile));
        Own.split(st, f, fd, 'test'); Own.transfer(st, fd.tile, 'own', { type: 'household', id: o.id }, 'let', 'test');
        Own.grant(st, fd.tile, 'use', { type: 'household', id: me.id }, 23, 'test');
        ui.loanList = null; ui.at = -1; u2Fold('face'); ui.ftab = 'debts'; ui.finfo = 'rents-household-' + o.id; redraw('all'); })()`),
    );
    await page.waitForSelector('[data-k^="rents-"]');
    assert.match(
      (await page.locator('[data-k^="rents-"]').innerText()).replace(/\s+/g, ' '),
      / 1 23$/,
      'one field for 23',
    );
    assert.match(await page.locator('.u2-owemore').innerText(), /Lease ends in/, 'and its lease');
    // an empty farm it owns, its tenants dead: listed, unfolding to those who may be offered it (Kim, 25 Dec 2026)
    await page.evaluate(() =>
      window.__dbt(`(() => { const me = st.households[st.pawns[played()].household], Own = VB['sim/ownership'],
        g = st.farmsteads.find((x) => x.household !== null && x.household !== me.id), a = st.households[g.household];
        Own.transfer(st, g.house, 'own', { type: 'household', id: me.id }, 'foreclosed', 'test');
        for (const m of [...a.members]) VB['sim/lifecycle'].killPawn(st, m);
        Sim.advance(st, 0.1); VB['sim/tenancy'].endTenancies(st);
        for (const id of st.living) st.pawns[id].wish = { rank: ['match', 'farm', 'plot', 'party', 'service', 'stay', 'heir'], farm: null,
          partner: null };
        ui.loanList = null; ui.at = -1; u2Fold('face'); ui.ftab = 'debts'; ui.finfo = 'let-' + g.id; redraw('all'); })()`),
    );
    await dismissLife(page);
    await page.waitForSelector('.u2-letico');
    const who = await page.locator('.u2-owemore').innerText();
    assert.match(who, /House/, 'the empty farm unfolded');
    if (shot) await page.screenshot({ path: path.join(shot, 'empty-farm.png') });
    if (await page.locator('[data-hud="offerfarm"]').count()) {
      await dismissLife(page); // the tenancy's end may be told only after the panel is drawn
      await page.locator('[data-hud="offerfarm"]').first().click();
      await page.waitForFunction(() => /takes it/.test(document.querySelector('.u2-owesaid')?.textContent || ''));
    } else assert.match(who, /No landless adult/, 'or why nobody is listed');
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-debts ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
