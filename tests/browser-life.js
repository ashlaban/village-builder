// @suite extended
// The line's life events (page/ui2life; Kim, 5 Dec 2026): a death in the played household pauses the game with a card over the map and
// shows an info alert in the top bar; OK closes the card and the game goes on at the speed it had; a kind turned off (the bell on a card, and in the pawn's panel) shows no
// card and does not pause, and its alert stays; the played pawn's own death shows its card and the succession's, stacked, and pauses;
// the badge stays until dismissed (Kim, 6 Dec), and a tap on it opens its card again (Kim, 7 Dec); a quarrel is a badge alone and a
// match offered a card that pauses (Kim, 7 Dec); the successor's card offers a stone for the dead (Kim, 26 Dec).
// SHOTS=DIR writes phone screenshots of the cards.
const { builtPage, dismissLife, routeAssets } = require('./lib/page');
const assert = require('assert'),
  fs = require('fs'),
  path = require('path');
const { chromium } = require('playwright');
const { browserHTML } = require('./lib/browser');
const root = path.join(__dirname, '..'),
  pixi = fs.readFileSync(path.join(root, 'node_modules/pixi.js/dist/pixi.min.js'));
const HOOK = 'let st = null,\n';
const html = browserHTML(
  builtPage().replace(
    HOOK,
    "VB['sim/decisions'].declareDecision('testdecide', { label: 'Test the card', icon: 'land', who: (st, id) => st.pawns[id].alive, " +
      "options: () => [{}], prereqs: () => [], take: () => 'Granted the torp to the test' });\n" +
      'window.__lifeTest = { get st() { return st; }, get Sim() { return Sim; }, get speed() { return speed; }, ' +
      'setSpeed: (v) => setSpeed(v), played: () => played(), off: (k) => { lifeOff.add(k); }, on: (k) => { lifeOff.delete(k); } };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__lifeTest'), 'page hook exists');
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.VB_CHROMIUM || undefined });
  try {
    const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: process.env.SHOTS ? 2 : 1,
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
    const shot = async (name) => {
      if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
    };
    // populous, tiny, seed 7: a farmer of Sandsta played from the first day
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(() => !document.getElementById('u2').hidden && __lifeTest.played() !== null);
    await page.evaluate(() => __lifeTest.setSpeed(2));
    await page.waitForTimeout(500);
    // the column's one entry for the life events, a book with their number whose name lists them; a tap unfolds their badges (Kim, 22 Dec)
    const BOOK = '#u2Acol [data-k="alert-life"]',
      unfold = async () => {
        await page.waitForSelector(BOOK);
        if ((await page.getAttribute(BOOK, 'aria-pressed')) === 'false') await page.click(BOOK);
        await page.waitForSelector('#u2Acol .u2-lifefold [data-life-badge]');
      };
    // a member of the played household dies: a card, paused, an alert
    const kill = (pick) =>
      page.evaluate((pick) => {
        const T = __lifeTest,
          st = T.st,
          me = T.played(),
          hh = st.households[st.pawns[me].household],
          others = hh.members.filter((id) => id !== me && st.pawns[id].died === null),
          id = pick === 'me' ? me : others[pick];
        T.Sim.killPawn(st, id, 'illness');
        return id;
      }, pick);
    const dead1 = await kill(0);
    await page.waitForSelector('#u2Life:not([hidden]) .u2-lifecard');
    const card = await page.evaluate(() => ({
      text: document.querySelector('#u2Life').textContent,
      speed: __lifeTest.speed,
      alert: !!document.querySelector('#u2Acol [data-k="alert-life"]'),
    }));
    const name1 = await page.evaluate((id) => __lifeTest.st.pawns[id].given, dead1);
    assert.ok(card.text.includes(`${name1} has died`), `the card tells the death: ${card.text}`);
    assert.strictEqual(card.speed, 0, 'the card pauses the game');
    assert.ok(card.alert, 'the death is a badge in the alert column too');
    await shot('life-death');
    await page.locator('#u2Life details summary').first().click();
    await shot('life-death-why');
    await page.locator('[data-life-ok]').click();
    await page.waitForFunction(() => document.getElementById('u2Life').hidden);
    assert.strictEqual(await page.evaluate(() => __lifeTest.speed), 2, 'OK: the game goes on at the speed it had');
    // deaths turned off in the game: a badge's card has a bell, which opens the panel of which events are told (Kim, 22 Dec); the card
    // under it stays as it was, and the choice is kept
    await unfold();
    await page.locator('#u2Acol [data-life-badge]').first().click();
    await page.locator('#u2Life [data-hud="lifeset"]').click();
    const box = page.locator('#u2LifeSet [data-life-kind="death"]'),
      keptOff = () => page.evaluate(() => localStorage.getItem('vb.lifeOff'));
    assert.ok(await box.isChecked(), 'deaths are on at first');
    await box.click();
    await shot('life-set');
    assert.strictEqual(await keptOff(), '["death"]', 'the choice is kept');
    await page.locator('[data-lifeset-close]').click();
    assert.ok(
      (await page.locator('#u2LifeSet').evaluate((e) => e.hidden)) &&
        /has died/.test(await page.locator('#u2Life').textContent()),
      'the panel closes back to the card',
    );
    await page.locator('[data-life-ok]').click();
    // its badge's card still opens, though its kind is off
    await unfold();
    await page.locator('#u2Acol [data-life-badge]').first().click();
    assert.ok(/has died/.test(await page.locator('#u2Life').textContent()), 'a badge of a kind turned off opens');
    await page.locator('[data-life-ok]').click();
    await page.click(BOOK); // folded again
    // then no card, no pause, the alert stays
    const dead2 = await kill(0);
    await page.waitForTimeout(1500);
    const off = await page.evaluate(() => ({
      shown: !document.getElementById('u2Life').hidden,
      speed: __lifeTest.speed,
      alert: document.querySelector('#u2Acol [data-k="alert-life"]')?.getAttribute('aria-label') || '',
    }));
    const name2 = await page.evaluate((id) => __lifeTest.st.pawns[id].given, dead2);
    assert.ok(!off.shown && off.speed === 2, 'a kind turned off shows no card and does not pause');
    assert.ok(off.alert.includes(`${name2} has died`), `its alert stays: ${off.alert}`);
    // on again, by the bell at the top right of the pawn's panel, always at hand
    await page.locator('#u2Face').click();
    await page.locator('#u2Facep header [data-hud="lifeset"]').click();
    await shot('life-set-pawn');
    await box.click();
    assert.strictEqual(await keptOff(), '[]', 'on again');
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#u2LifeSet').evaluate((e) => e.hidden), 'Esc closes the panel');
    assert.ok(await page.locator('#u2Facep').isVisible(), 'back to the panel of the pawn');
    await page.locator('#u2Facep .u2-fpt').click();
    // the groups added on 7 Dec (Kim): a quarrel of the played pawn is a badge alone; so is a match, whose face
    // in the column asks for the answer (Kim, 26 Dec 2026; tests/browser-offers)
    const other = await page.evaluate(() => {
      const T = __lifeTest,
        st = T.st,
        me = T.played(),
        v = st.farmsteads[st.households[st.pawns[me].household].farmstead].village,
        o = st.pawns.find(
          (q) => q.died === null && q.household !== st.pawns[me].household && q.sex !== st.pawns[me].sex,
        );
      st.record.push({
        t: st.t,
        kind: 'quarrel',
        pawn: me,
        other: o.id,
        village: v,
        text: `Quarrelled with ${o.given}`,
      });
      return o.id;
    });
    await page.waitForTimeout(1200);
    const quarrel = await page.evaluate(() => ({
      shown: !document.getElementById('u2Life').hidden,
      speed: __lifeTest.speed,
      badges: document.querySelector('#u2Acol [data-k="alert-life"]')?.getAttribute('aria-label') || '',
    }));
    assert.ok(!quarrel.shown && quarrel.speed === 2, 'a quarrel does not pause');
    assert.ok(/A quarrel with/.test(quarrel.badges), `a quarrel is a badge: ${quarrel.badges}`);
    await page.evaluate((o) => {
      const T = __lifeTest,
        st = T.st,
        me = T.played();
      st.record.push({
        t: st.t,
        kind: 'offered',
        pawn: me,
        other: o,
        text: `A match is offered: ${st.pawns[me].given} and ${st.pawns[o].given}.`,
      });
    }, other);
    await page.waitForTimeout(1200);
    const match = await page.evaluate(() => ({
      shown: !document.getElementById('u2Life').hidden,
      speed: __lifeTest.speed,
    }));
    assert.ok(!match.shown && match.speed === 2, 'a match offered does not pause');
    // the played pawn dies: its card and the succession's, stacked, and paused
    await page.evaluate(() => {
      // of standing, so that a stone may be raised for it (sim/memorial)
      __lifeTest.st.pawns[__lifeTest.played()].standing = 99;
    });
    const me = await kill('me');
    await page.waitForSelector('#u2Life:not([hidden]) .u2-lifecard.under');
    const both = await page.evaluate(() => ({
      n: document.querySelectorAll('#u2Life .u2-lifecard').length,
      text: document.querySelector('#u2Life').textContent,
      speed: __lifeTest.speed,
      now: __lifeTest.played(),
      auto: __lifeTest.Sim.controlOf(__lifeTest.st, __lifeTest.played()).auto,
    }));
    const meName = await page.evaluate((id) => __lifeTest.st.pawns[id].given, me);
    assert.strictEqual(both.n, 2, 'two cards, stacked');
    assert.ok(
      both.text.includes(`${meName} has died`) && /You are \S+ now/.test(both.text),
      `death and succession: ${both.text}`,
    );
    assert.strictEqual(both.speed, 0, "the played pawn's death pauses");
    assert.notStrictEqual(both.now, me, 'the player goes on as the successor');
    assert.strictEqual(both.auto, false, 'the successor is planned by hand (Kim, 28 Dec 2026)');
    await shot('life-succession');
    // the successor may raise a stone for it (Kim, 26 Dec 2026): what it takes and brings, and a button that puts it into the plan
    const stone = page.locator('#u2Life .u2-lifecard:not(.under) [data-life-stone]');
    assert.ok(/Raise a stone/.test(await stone.textContent()), 'the card offers the stone');
    await stone.click();
    await page.waitForSelector('#u2Life [data-stone="planned"]');
    assert.ok(
      await page.evaluate(() => {
        const { st, Sim } = __lifeTest;
        return Sim.planView(st, __lifeTest.played()).tasks.some((t) => t.kind === 'raiseStone');
      }),
      'and the plan holds it',
    );
    // the book on the card opens the chronicle of the line (Kim, 5 Dec: a ladder, the one played now at the foot and unfolded; the
    // remembered wording a tap away)
    await page.locator('#u2Life .u2-lifecard:not(.under) [data-life-chron]').click();
    await page.waitForSelector('#u2Chron:not([hidden]) .u2-chladder');
    const lad = await page.evaluate(() => ({
      rungs: document.querySelectorAll('#u2Chron .u2-chrung:not(.before)').length,
      foot: document.querySelector('#u2Chron .u2-chrung:last-child .u2-chname b').textContent,
      open: document.querySelector('#u2Chron .u2-chrung.open .u2-chname b').textContent,
      now: __lifeTest.Sim.fullName(__lifeTest.st.pawns[__lifeTest.played()]),
    }));
    assert.ok(lad.rungs >= 2, `the ladder holds the dead pawn and its successor: ${lad.rungs}`);
    assert.strictEqual(lad.foot, lad.now, 'the one played now is at the foot');
    assert.strictEqual(lad.open, lad.now, 'and unfolded');
    await page.locator('#u2Chron .u2-chrung:not(.before) [data-chron-rung]').first().click();
    await page.locator('#u2Chron .u2-chrung.open [data-chron-entry]').last().click();
    await page.waitForSelector('#u2Chron .u2-chtold .told');
    assert.ok(
      /^"In the /.test(await page.locator('#u2Chron .u2-chtold .told').textContent()),
      'an entry told as remembered',
    );
    await shot('life-chronicle');
    await page.locator('#u2Chron [data-chron-close]').click();
    await page.waitForFunction(() => document.getElementById('u2Chron').hidden);
    await page.locator('[data-life-ok]').click();
    await page.waitForFunction(() => document.getElementById('u2Life').hidden);
    // the badge stays until dismissed (Kim, 6 Dec): still there 5 game days on; its panel lists the events and Dismiss takes it away
    await page.evaluate(() => {
      __lifeTest.setSpeed(0);
      __lifeTest.Sim.advance(__lifeTest.st, 5 * __lifeTest.Sim.DAY);
    });
    await page.waitForTimeout(1500);
    // a card born of those days (a match offered, say) lies over the page: put away first, as a player would
    await dismissLife(page);
    await page.waitForTimeout(300);
    await shot('life-badge');
    assert.strictEqual(await page.locator('#u2Acol [data-life-badge]').count(), 0, 'the badges are folded in the book');
    await unfold();
    const badges = page.locator('#u2Acol [data-life-badge]'),
      n = await badges.count();
    assert.strictEqual(await page.textContent(`${BOOK} b`), String(n), 'the book says how many');
    assert.ok(n >= 4, `the badges stay after 5 game days, one an event: ${n}`);
    await page.locator('#u2Acol [data-life-badge][aria-label^="You are"]').click();
    await page.waitForSelector('#u2Life:not([hidden]) [data-life-dismiss]');
    assert.ok(
      /You are \S+ now/.test(await page.locator('#u2Life').textContent()),
      'a tap on the badge opens its card again',
    );
    assert.strictEqual(await page.evaluate(() => __lifeTest.speed), 0, 'paused as it was');
    assert.ok(
      await page.locator('#u2Life .u2-lifeok:not(.u2-lifedis)[data-life-dismiss]').count(),
      'Dismiss is the default button, Keep the other',
    );
    await shot('life-badge-open');
    await page.locator('#u2Life [data-life-dismiss]').click();
    await page.waitForFunction(() => document.getElementById('u2Life').hidden);
    await page.waitForTimeout(800);
    await unfold();
    assert.strictEqual(await badges.count(), n - 1, 'Dismiss takes its badge away');
    await badges.first().click({ button: 'right' });
    await page.waitForTimeout(500);
    assert.strictEqual(await badges.count(), n - 2, 'a right-click dismisses a badge');
    assert.ok(await page.locator('#u2Life').evaluate((e) => e.hidden), 'without opening its card');
    // a Decision the played pawn takes: a card that pauses (Kim, 11 Dec)
    await page.evaluate(() => __lifeTest.setSpeed(2));
    await page.evaluate(() =>
      __lifeTest.Sim.command(__lifeTest.st, {
        actor: __lifeTest.played(),
        verb: 'choose',
        args: { key: 'testdecide', args: {} },
        source: 'player',
      }),
    );
    await page.waitForSelector('#u2Life:not([hidden]) .u2-lifecard');
    const dec = await page.evaluate(() => ({
      text: document.querySelector('#u2Life').textContent,
      speed: __lifeTest.speed,
    }));
    assert.ok(dec.text.includes('Granted the torp to the test'), `the Decision's card: ${dec.text}`);
    assert.strictEqual(dec.speed, 0, "the Decision's card pauses");
    await shot('life-decision');
    await page.locator('[data-life-ok]').click();
    await page.waitForFunction(() => document.getElementById('u2Life').hidden);
    // the old toasts' news (VB-2190): two holders of other households of the played village die on one day: one badge, counted
    const village = await page.evaluate(() => {
      const T = __lifeTest,
        st = T.st,
        me = T.played(),
        mine = st.pawns[me].household,
        v = st.farmsteads[st.households[mine].farmstead].village,
        heads = st.households
          .filter((h) => !h.dissolved && h.id !== mine && h.holder !== null && st.farmsteads[h.farmstead].village === v)
          .map((h) => h.holder)
          .slice(0, 2);
      for (const id of heads) T.Sim.killPawn(st, id, 'illness');
      return { name: st.villages[v].name, n: heads.length };
    });
    assert.ok(village.n === 2, `two holders to die: ${JSON.stringify(village)}`);
    await page.waitForFunction(
      (name) =>
        (document.querySelector('#u2Acol [data-k="alert-life"]')?.getAttribute('aria-label') || '').includes(
          `2 deaths in ${name}`,
        ),
      village.name,
    );
    assert.ok(!(await page.locator('#u2Life').evaluate((e) => !e.hidden)), 'news is a badge alone: no card');
    await shot('life-news');
    // automatic planning ticked in the debug panel stays on past a death
    const now = await page.evaluate(() => {
      document.getElementById('u2Dbg').click();
      document.getElementById('dbgAuto').click();
      return __lifeTest.played();
    });
    await kill('me');
    await page.waitForFunction((id) => __lifeTest.played() >= 0 && __lifeTest.played() !== id, now);
    assert.strictEqual(
      await page.evaluate(() => __lifeTest.Sim.controlOf(__lifeTest.st, __lifeTest.played()).auto),
      true,
      'the debug tick is kept by the successor',
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log('browser-life: ok');
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
