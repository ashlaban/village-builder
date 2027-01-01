// @suite extended
// The new interface's top bar on a phone (Kim, 30 Nov): the calendar, the season's line, the speed and the menu all stand in it from the
// first frame of play, a calm winter included (the line had been hidden while nothing pressed, and every game opens in winter, so the bar
// read as gone). The season is the calendar button's right part (Kim, 6 Dec, mock E1; VB-2175): no middle band, and a tap on the season
// unfolds its words under it. And a field's pins have a set size on the landscape: in proportion to a hex at any zoom, gone when too small to read.
// The alerts (Kim, 2 Dec; page/ui2alerts): a ripe field is an info chip and the frost two days off a warning chip, both in the bar's
// band beside the line; a tap on one unfolds its words under the bar.
const { builtPage, routeAssets } = require('./lib/page');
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
    'window.__topTest = { zoom(z) { cam.z = zt = z; vel.x = vel.y = 0; }, get z() { return cam.z; }, get R() { return w.R; }, ' +
      'get st() { return st; }, calRows: () => u2CalRows({ grain: {} }), age: (ms) => lifeAge(ms), get SHOW() { return ALERT_SHOW; }, get Sim() { return Sim; }, col: (list, room) => alertColumn(list, room), ' +
      ' chips(list) { const real = seasonView; seasonView = (hh, f) => ({ ...real(hh, f), line: JSON.stringify(list), ' +
      'chips: list.map(([icons, n, unit]) => ({ icon: icons.map((k) => (k === "gap" ? `<span class="gap">${goodIcon("field")}</span>` : ICON[k] || goodIcon(k))).join(""), n, unit })) }); ' +
      'redraw("all"); renderYear(); seasonView = real; },' +
      ' season() { redraw("all"); renderYear(); }, pause: () => setSpeed(0), stale: () => alertsStale(), farm: () => playedHouse().f, frostRisk: (due, ends) => frostRisk(due, ends), open: (i) => { ui.at = i; redraw("marks"); } };\n' +
      HOOK,
  ),
);
assert(html.includes('window.__topTest'), 'page hook exists');
// what of the top bar shows: each of its parts by id, and whether it has a size on the screen and lies in the bar's band
const BAR = () =>
  Object.fromEntries(
    ['u2Cal', 'u2Season', 'u2Pace', 'u2Menu'].map((id) => {
      const el = document.getElementById(id),
        r = el.getBoundingClientRect();
      return [id, !!el && !el.closest('[hidden]') && r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom < 90];
    }),
  );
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
    // populous, tiny, seed 7: a farmer of Sandsta played from the first day, in winter with nothing pressing
    await page.goto('https://village.test/#pt7');
    await page.waitForSelector('#choose:not([hidden])');
    await page.locator('button', { hasText: 'Play as' }).first().click();
    await page.waitForFunction(
      () => !document.getElementById('u2').hidden && document.querySelector('#u2Calx #u2Season .u2-yline'),
    );
    await page.waitForTimeout(500);
    const bar = await page.evaluate(BAR);
    assert.deepStrictEqual(
      bar,
      { u2Cal: true, u2Season: true, u2Pace: true, u2Menu: true },
      `the top bar shows its calendar with the season, the speed and the menu: ${JSON.stringify(bar)}`,
    );
    // the paces' arrows keep their size (another rule of the same class name had squeezed them to 5 px; Kim, 30 Dec 2026)
    const paces = await page.evaluate(() => {
      const fold = document.getElementById('u2Paces');
      fold.hidden = false;
      const seen = [...fold.querySelectorAll('.u2-pacechev path')].map((e) => e.getBoundingClientRect().height),
        size = [...fold.querySelectorAll('b')].map((e) => e.getBoundingClientRect().height);
      fold.hidden = true;
      return { arrows: Math.min(...seen), size: Math.min(...size) };
    });
    assert(paces.arrows > 10 && paces.size >= 56, `the speed's buttons are large: ${JSON.stringify(paces)}`);
    // on a phone on its side they unfold downwards too, all on the screen (Kim, 30 Dec 2026)
    await page.setViewportSize({ width: 750, height: 330 });
    const side = await page.evaluate(() => {
      const fold = document.getElementById('u2Paces');
      fold.hidden = false;
      const at = [...fold.querySelectorAll('b')].map((e) => e.getBoundingClientRect());
      fold.hidden = true;
      return {
        down: at.every((r, k) => !k || (r.top >= at[k - 1].bottom && r.left === at[0].left)),
        end: at.at(-1).bottom,
      };
    });
    assert(side.down && side.end <= 330, `the speeds unfold downwards within a low screen: ${JSON.stringify(side)}`);
    await page.setViewportSize({ width: 390, height: 664 });
    const calm = await page.evaluate(() => document.querySelector('#u2Season .u2-yline').title);
    assert(/winter/i.test(calm), `the game opens in a calm winter, and the line says so: "${calm}"`);
    // the calendar's harvest bars: a spring crop's ends at the frost expected, not at the year's end (sim/windows lastDay)
    const bars = await page.evaluate(() => window.__topTest.calRows()),
      closes = bars.find((r) => r.k === 'frost').segs.find((g) => g.kind === 'frost').a,
      cut = bars.find((r) => r.k === 'barley').segs.filter((g) => g.kind === 'cut');
    assert.deepStrictEqual(
      cut.map((g) => g.b),
      [closes],
      `barley's harvest is one bar to the frost: ${JSON.stringify(cut)}`,
    );
    // no middle band: the season sits inside the calendar button, and with no alert nothing stands between it and the speed (VB-2175)
    const row = () =>
      page.evaluate(() => {
        const box = (id) => document.getElementById(id).getBoundingClientRect(),
          c = box('u2Calx'),
          y = box('u2Season');
        return {
          inside: y.left >= c.left && y.right <= c.right + 1 && y.width > 0,
          band: !!document.getElementById('u2Alert'),
          sameRow: Math.abs(c.top - box('u2Speed').top) < 2,
        };
      });
    const calmRow = await row();
    assert.deepStrictEqual(
      calmRow,
      { inside: true, band: false, sameRow: true },
      `the season in the calendar button: ${JSON.stringify(calmRow)}`,
    );
    // whatever the season says, all of it stands inside its part of the button, on narrow phones too (Kim, 1 Jan 2027: the field not yet
    // broken was cut off at the button's edge)
    for (const width of [320, 360, 390, 430]) {
      await page.setViewportSize({ width, height: 664 });
      for (const chips of [
        [
          [['field'], '2', 'days'],
          [['gap'], ''],
        ],
        [
          [['field'], '12', 'days'],
          [['field'], '10/12'],
        ],
        [
          [['hay', 'hay'], ''],
          [[], '11', 'days'],
        ],
        [[['grain'], '+240']],
      ]) {
        const out = await page.evaluate((chips) => {
          window.__topTest.chips(chips);
          const s = document.getElementById('u2Season').getBoundingClientRect(),
            parts = [...document.querySelectorAll('#u2Season .u2-yline :is(svg, b, .gap)')].map((e) =>
              e.getBoundingClientRect(),
            );
          return {
            n: parts.length,
            out: parts.filter((r) => r.left < s.left || r.right > s.right || r.top < s.top || r.bottom > s.bottom)
              .length,
            clipped: getComputedStyle(document.querySelector('#u2Season .u2-yline')).overflow !== 'visible',
            menu: document.getElementById('u2Menu').getBoundingClientRect().right <= innerWidth,
          };
        }, chips);
        assert(
          out.n > 1 && !out.out && !out.clipped && out.menu,
          `${JSON.stringify(chips)} fits at ${width} px: ${JSON.stringify(out)}`,
        );
      }
    }
    await page.setViewportSize({ width: 390, height: 664 });
    await page.evaluate(() => window.__topTest.season());
    // a tap on the season part unfolds its words under it, as the line's tap did; a second shuts it
    await page.evaluate(() => document.querySelector('#u2Season .u2-yline').click());
    await page.waitForFunction(() => document.querySelector('#u2Season .u2-ypanel .u2-ywords'));
    const words = await page.evaluate(() => document.querySelector('#u2Season .u2-ywords').textContent);
    assert(/winter/i.test(words), `the season's words: "${words}"`);
    assert(
      await page.evaluate(() => document.getElementById('u2Calp').hidden),
      'a tap on the season does not unfold the calendar',
    );
    await page.evaluate(() => document.querySelector('#u2Season .u2-yline').click());
    await page.waitForFunction(() => !document.querySelector('#u2Season .u2-ypanel'));
    // a tap in the debug panel is the panel's own: the season and the alerts stay (Kim, 1 Jan 2027: after "Copy for Claude" the season's
    // part was blank, as the tap was also taken for one on a tab over the top bar)
    await page.tap('#u2Dbg');
    await page.tap('#drawer [data-act="perf"]');
    if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, 'debug.png') });
    await page.tap('#u2Dbg');
    await page.waitForFunction(() => document.getElementById('drawer').hidden);
    await page.waitForTimeout(300);
    if (process.env.VB_SHOTS) await page.screenshot({ path: path.join(process.env.VB_SHOTS, 'after.png') });
    const shown = await page.evaluate(() => ({
      season: getComputedStyle(document.querySelector('#u2Season .u2-yline')).visibility,
      alerts: document.getElementById('u2Acol').classList.contains('empty') ? 'blank' : 'shown',
    }));
    assert.deepStrictEqual(shown, { season: 'visible', alerts: 'shown' }, `after a report: ${JSON.stringify(shown)}`);
    // the corner buttons at the foot are all as solid, the plan's too while the plan is put away (Kim, 1 Jan 2027)
    const solid = await page.evaluate(() =>
      ['u2Mode', 'u2PlanBtn', 'u2ProjBtn', 'u2LensBtn'].map((id) => {
        const el = document.getElementById(id);
        return [el.getAttribute('aria-pressed') !== 'true', getComputedStyle(el).opacity].join();
      }),
    );
    assert.deepStrictEqual(solid, Array(4).fill('true,1'), `the foot's buttons are solid, unpressed: ${solid}`);
    // a tap on a field of the farm (a pin's tile) opens its ring; the calendar and its season stay
    await page.evaluate(() => {
      const r = document.querySelector('#u2Pins > .u2-mark.u2-round').getBoundingClientRect();
      window.__tapAt = [r.left + r.width / 2, r.top + r.height / 2];
    });
    const [tx, ty] = await page.evaluate(() => window.__tapAt);
    await page.touchscreen.tap(tx, ty);
    await page.waitForTimeout(500);
    const open = await page.evaluate(BAR);
    assert(open.u2Cal && open.u2Season, `with a tile open the calendar and the season stay: ${JSON.stringify(open)}`);
    await page.touchscreen.tap(tx, ty); // the same tile again shuts it
    await page.waitForTimeout(300);
    // the pins: their size a set share of a hex's at two zooms, and none drawn zoomed far out (where the notes
    // by group, page/ui2notes, and a gathering's mark stand instead, readable at any zoom)
    const at = async (z) => {
      await page.evaluate((z) => window.__topTest.zoom(z), z);
      await page.waitForTimeout(400);
      return page.evaluate(() => ({
        hex: window.__topTest.R * window.__topTest.z, // a hex's radius on the screen
        pins: [...document.querySelectorAll('#u2Pins > .u2-mark.u2-round:not(.market, .note, .occ)')].map(
          (el) => el.getBoundingClientRect().width,
        ),
      }));
    };
    const near = await at(1.3),
      nearer = await at(2.2),
      far = await at(0.5);
    assert(near.pins.length > 0, 'the played farm shows pins on its land');
    const share = (v) => v.pins[0] / v.hex;
    assert(
      Math.abs(share(near) - share(nearer)) < 0.02,
      `a pin keeps its size against a hex as the map zooms in: ${share(near).toFixed(3)} vs ${share(nearer).toFixed(3)}`,
    );
    assert(
      far.pins.every((x) => x === 0),
      `zoomed out to a hex of ${far.hex.toFixed(0)} px the pins are not drawn: ${far.pins}`,
    );
    // the alerts: a field of the farm ripe, autumn day 6 (the frost may come from day 8), the game paused
    await page.evaluate(() => {
      const T = window.__topTest,
        st = T.st,
        f = T.farm();
      T.pause();
      f.fields[0].stage = 'ripe';
      st.t = Math.floor(st.t / VB.sim.YEAR) * VB.sim.YEAR + (2 * VB.sim.SEASON_DAYS + 5) * VB.sim.DAY + 9;
      T.stale(); // the state changed by hand, not by a player's act: the alerts marked out of date
    });
    // (a Decision ready has its own alerts, #790, and a store short its own, #834: they are left out here, the column's order of the
    // field's two is what is checked)
    // (the life events have one of their own, page/ui2life)
    // (a plan's task running late has its own too, alert-late: on a slower machine the plan may fall behind before this is read)
    // (planned by hand, as a game starts, no firewood is planned yet and fields are missing: alert-fire, alert-fields, page/ui2conds)
    // (the household's ware has its own, page/ui2cookpot: tests/browser-pots.js)
    const FIELD =
      '#u2Acol .u2-yalert' +
      [
        "^='alert-dec-'",
        "^='alert-store-'",
        "='alert-late'",
        "='alert-fire'",
        "='alert-fields'",
        "='alert-cookpot'",
        "='alert-crockery'",
        "='alert-pottery'",
        "='alert-life'",
      ]
        .map((k) => `:not([data-k${k}])`)
        .join('');
    await page.waitForFunction((q) => document.querySelectorAll(q).length >= 2, FIELD);
    const chips = await page.evaluate(
      (q) =>
        [...document.querySelectorAll(q)].map((b) => {
          const r = b.getBoundingClientRect();
          const face = document.getElementById('u2Face').getBoundingClientRect();
          return {
            cls: b.className,
            k: b.dataset.k,
            inCol: r.left < 70 && r.top > face.bottom && r.width > 0,
            y: r.top,
          };
        }),
      FIELD,
    );
    // top to foot: the ripe field's info, then the frost's warning at the foot (Kim, 6 Dec: problems, warnings, info from the foot up)
    assert(chips.length === 2 && chips[0].y < chips[1].y, `the column's order: ${JSON.stringify(chips)}`);
    assert.deepStrictEqual(
      chips.map((c) => [c.k, c.cls.includes(c.k === 'alert-frost' ? 'a1' : 'a0'), c.inCol]),
      [
        ['alert-ripe', true, true],
        ['alert-frost', true, true],
      ],
      `a warning for the frost, then the ripe field's info, in the column: ${JSON.stringify(chips)}`,
    );
    await page.evaluate(() => document.querySelector('#u2Acol .u2-yalert.a1[data-k="alert-frost"]').click());
    await page.waitForFunction(() => document.querySelector('#u2Acol .u2-ypanel.a1 .u2-ygo'));
    const said = await page.evaluate(() => document.querySelector('#u2Acol .u2-ypanel.a1 .u2-ywords').textContent);
    assert(/frost may come in 2 days/i.test(said), `the warning's words: "${said}"`);
    // drawn again with other alerts round it (at 10x, four times a second), the open alert and its words are the same elements: they do
    // not unfold anew, and a tap that began on them ends on them (Kim, 29 Dec: the bubble flashed)
    const kept = await page.evaluate(async () => {
      const T = window.__topTest,
        q = (s) => document.querySelector('#u2Acol ' + s),
        n = () => document.querySelectorAll('#u2Acol .u2-acell').length,
        was = [q('.u2-ypanel.a1'), q('[data-k="alert-frost"]')],
        before = n(),
        field = T.farm().fields[0];
      field.stage = 'growing'; // the ripe field's alert goes, and comes again
      T.stale();
      await new Promise((r) => setTimeout(r, 600));
      const without = n();
      field.stage = 'ripe';
      T.stale();
      await new Promise((r) => setTimeout(r, 600));
      return {
        drawn: without !== before || n() !== without,
        same: was[0] === q('.u2-ypanel.a1') && was[1] === q('[data-k="alert-frost"]'),
      };
    });
    assert.deepStrictEqual(kept, { drawn: true, same: true }, `the open alert is kept: ${JSON.stringify(kept)}`);
    // many alerts (Kim, 6 Dec, mock E3): one stack; the problem at the foot, the newest nearest it within a level; when they do not fit
    // every entry overlaps the one above by the same step (Kim, 7 Dec: all compressed equally), past the least step a +N
    const many = await page.evaluate(() => {
      const a = (k, level) => ({ k, level, icon: '', line: k });
      const list = [
        a('i1', 0),
        a('i2', 0),
        a('w1', 1),
        a('p1', 2),
        a('i3', 0),
        a('i4', 0),
        a('i5', 0),
        a('i6', 0),
        a('i7', 0),
        a('w2', 1),
      ];
      const at = (room) => {
        const box = document.createElement('div');
        box.innerHTML = window.__topTest.col(list, room);
        return {
          keys: [...box.querySelectorAll('.u2-yalert')].map((b) => b.dataset.k.slice(6)).join(),
          steps: [...new Set([...box.querySelectorAll('.u2-acell')].map((c) => c.style.marginBottom))].join(),
          more: (box.querySelector('.u2-amore') || {}).textContent || '',
        };
      };
      return [at(200), at(120)];
    });
    assert.deepStrictEqual(
      many,
      [
        { keys: 'i1,i2,i3,i4,i5,i6,i7,w1,w2,p1', steps: '-40px,', more: '' },
        { keys: 'i7,w1,w2,p1', steps: '-42px,', more: '+6' },
      ],
      `a long column overlaps every entry equally and counts the rest: ${JSON.stringify(many)}`,
    );
    // many alerts overlap on a tall screen too, with room for all of them whole (Kim, 1 Jan); four stand whole
    const tall = await page.evaluate(() =>
      [4, 5, 8, 15].map((n) => {
        const box = document.createElement('div'),
          list = Array.from({ length: n }, (_, i) => ({ k: `t${i}`, level: i % 3, icon: '', line: 't' }));
        box.innerHTML = window.__topTest.col(list, 2000);
        const cells = [...box.querySelectorAll('.u2-acell')];
        return [cells.length, [...new Set(cells.slice(0, -1).map((c) => c.style.marginBottom))].join()];
      }),
    );
    assert.deepStrictEqual(
      tall,
      [
        [4, ''],
        [5, '-14px'],
        [8, '-32px'],
        [15, '-32px'],
      ],
      `many alerts overlap by one step whatever the room: ${JSON.stringify(tall)}`,
    );
    // the fix marked where the player acts (Kim, 2 Dec): the ripe field's tile carries the warning's "!", its ring the harvest act
    // with it; the house's ring marks Cut firewood with the fire's problem once the woodpile is gone
    const tile0 = await page.evaluate(() => window.__topTest.farm().fields[0].tile);
    await page.evaluate(() => window.__topTest.open(-1)); // no tile open: the pin shows (on the open tile, its ring does)
    await page.waitForFunction((t) => document.querySelector('.u2-fixpin.a1'), tile0);
    await page.evaluate((t) => window.__topTest.open(t), tile0);
    await page.waitForFunction(() => document.querySelector('#u2Pins .u2-ring .u2-afix'));
    const fixed = await page.evaluate(() =>
      [...document.querySelectorAll('#u2Pins .u2-ring .u2-afix')].map((b) => [
        b.closest('button').dataset.chain || b.closest('button').dataset.hud,
        b.className,
      ]),
    );
    assert(
      fixed.some(([what, cls]) => /harvest|ringgrp/.test(what) && cls.includes('a1')),
      `the harvest act (or its group) marked as the frost's warning: ${JSON.stringify(fixed)}`,
    );
    const fire = await page.evaluate(() => {
      const T = window.__topTest,
        f = T.farm(),
        hh = T.st.households[T.st.pawns[T.st.player.pawn].household];
      f.camp = false;
      hh.goods.timber = (hh.goods.timber || 0) + 30;
      hh.goods.wood = 0.5;
      // nothing of the fire planned yet (the household's plan may hold its cutting already): the alert then offers its fix
      const hp = T.st.plans.households.get(hh.id);
      if (hp)
        hp.ahead = hp.ahead.filter(
          (s) => !(s.what.goal && s.what.goal.key === undefined && ['wood', 'firewood'].includes(s.what.goal.kind)),
        );
      T.stale();
      T.open(f.house);
      return f.house;
    });
    await page.waitForFunction(() => document.querySelector('#u2Acol .u2-yalert.a2[data-k="alert-fire"]'));
    await page.waitForFunction(() => document.querySelector('#u2Pins .u2-ring .u2-afix.a2'));
    // in the Home group with other acts: the group marked, and opened, the act in it
    const fireFix = await page.evaluate(async () => {
      const marked = () =>
        [...document.querySelectorAll('#u2Pins .u2-ring .u2-afix.a2')].map((b) => b.closest('button'));
      const grp = marked().find((b) => b.dataset.hud === 'ringgrp');
      if (grp) {
        grp.click();
        await new Promise((r) => setTimeout(r, 400));
      }
      return marked().map((b) => b.dataset.hud);
    });
    assert(
      fireFix.includes('cutwood'),
      `Cut firewood marked with the fire's problem at the house (${fire}): ${fireFix}`,
    );
    // a task due by the frost's likeliest day (autumn day 12) that ends after its earliest (day 8) shows the risk; one done before, not
    const frost = await page.evaluate(() => {
      const Y = Math.floor(window.__topTest.st.t / VB.sim.YEAR) * VB.sim.YEAR,
        at = (d) => Y + (2 * VB.sim.SEASON_DAYS + d - 1) * VB.sim.DAY + 12,
        risk = (end) => window.__topTest.frostRisk({ what: 'the frost', t: at(12) }, at(end));
      return [risk(9), risk(7)];
    });
    assert.deepStrictEqual(frost, [true, false], `the frost risk: after the earliest frost, before it: ${frost}`);
    // the played pawn's death (Kim, 4 Dec): the player goes on as its successor by the custom at once, with no pause, and the change is
    // among the life events of the alert column (page/ui2life, VB-2176); the old interface's succession box stays hidden
    const line = await page.evaluate(async () => {
      const { st, Sim } = window.__topTest,
        dead = st.player.pawn,
        heir = Sim.successor(st, dead);
      Sim.command(st, { actor: dead, verb: 'kill', source: 'debug' });
      await new Promise((r) => setTimeout(r, 1500));
      const chip = document.querySelector('#u2Acol [data-k="alert-life"]');
      return {
        heir: heir && heir.id,
        pawn: st.player.pawn,
        chip: chip ? chip.getAttribute('aria-label') : null,
        box: document.getElementById('succession').hidden,
      };
    });
    assert(line.heir !== null && line.pawn === line.heir, `the successor is played at once: ${JSON.stringify(line)}`);
    assert(
      /You are .+ now/.test(line.chip || ''),
      `the change is among the column's life events: ${JSON.stringify(line)}`,
    );
    assert(line.box, 'the succession box stays hidden while the line goes on');
    // an event stays 5 minutes of running play (Kim, 6 Dec; ALERT_SHOW), then leaves the column
    const left = await page.evaluate(async () => {
      const T = window.__topTest,
        n = () => document.querySelectorAll('#u2Acol [data-k="alert-life"]').length;
      // the death's cards are closed first: a badge whose card is open stays while it is
      for (let k = 0; k < 4 && document.querySelector('[data-life-ok]'); k++) {
        document.querySelector('[data-life-ok]').click();
        await new Promise((r) => setTimeout(r, 200));
      }
      const before = n();
      T.age(T.SHOW - 1000);
      await new Promise((r) => setTimeout(r, 300));
      const still = n();
      T.age(1000);
      await new Promise((r) => setTimeout(r, 300));
      return { before, still, after: n(), show: T.SHOW };
    });
    assert(
      left.show === 300000 && left.before > 0 && left.still === left.before && left.after === 0,
      `the life badges leave after 5 minutes of running play: ${JSON.stringify(left)}`,
    );
    assert.deepStrictEqual(errors, [], 'no page errors');
    console.log(
      `top bar OK (line: "${calm}"); pins ${share(near).toFixed(2)} of a hex's radius at both zooms, gone at a hex of ${far.hex.toFixed(0)} px; alerts ${chips.map((c) => c.k).join(', ')}`,
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
