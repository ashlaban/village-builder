// @sys page/ui2sell: selling what was ordered: the farm's Trade tab, the round's bar in the plan, its status icon and its card home
// ======== the orders made of the played household, and the round that carries them (VB-2224; Kim, 22 Dec 2026) ========
// The Trade tab of the farmstead's panel (page/ui2anchor houseTabs) shows what neighbours ordered, how much of it is ready, and the
// act that makes the rest; "Sell what is ready" turns it to the round (sim/selling): who gets what, how each pays, who goes, and what
// the round costs and brings. Planned, the round is a bar in the plan strip on the lane of the one who goes. The status icon beside the
// portrait is the whole job's: its ring is what is ready of what is ordered, or the way gone on the round; its mark the step; a tap
// opens the tab. Home again, a life-event card tells what came in (page/ui2life, the kind `sale`).
// ui.sell, page state only: {view: 'orders' | 'sell', good (the row unfolded), buyer (the one whose payment is chosen), first (the
// buyer to be served first), pay ({[household]: how it pays}), who (the pawn that goes)}.
const SELL_PAY = {
  grain: { icon: goodIcon('grain'), name: 'Grain', say: 'In grain now, what is missing on credit' },
  debt: { icon: actIcon('scales'), name: 'Debt', say: 'Later, by the end of autumn' },
  gift: { icon: goodIcon('friend'), name: 'Goodwill', say: 'A gift: goodwill' },
};
// The work that makes a good ordered: its job kinds at the house; a smith's tool, its own forging, one of which has a number after it
const SELL_WORK = {
  cookpot: ['fire', 'kilnfire'],
  'crockery/clay': ['fireware', 'kilnfire'],
  rooftile: ['tilefire'],
  cloth: ['weave'],
  'cookpot/iron': ['ironpot'],
  ironware: ['ironware'],
  kettle: ['kettle'],
  hanging: ['stitch'],
};
// The work that gives what a maker goes without (sim/targets lacks), and what it is called there
const LACK_WORK = {
  'metal/iron': ['smelt', 'Smelt iron'],
  'metal/copper': ['smeltcopper', 'Smelt copper'],
  charcoal: ['burncharcoal', 'Burn charcoal'],
  clay: ['dig', 'Dig clay'],
  wood: ['firewood', 'Cut firewood'],
  yarn: ['spin', 'Spin yarn'],
};
// The first open job of household hh of a kind, for a good where the kind serves several (digging, forging): its key, or undefined
const sellJob = (hh, kind, serves = (_job) => true) => {
  const own = `${kind}:h${hh.id}`;
  for (const [key, j] of st.jobs) if ((key === own || key.startsWith(`${own}:`)) && serves(j)) return key;
};
const sellMaking = (hh, good) =>
  good.startsWith('tool/')
    ? sellJob(hh, 'forge', (j) => j.ordered && `tool/${j.tool}` === good)
    : (SELL_WORK[good] || []).map((k) => sellJob(hh, k)).find((k) => k);
// What can be done about something a maker goes without: the work that gives it, or, for a metal, the Decision that sends for it
function sellLackAct(hh, good) {
  const [kind, name] = LACK_WORK[good] || [],
    key = kind && sellJob(hh, kind, (j) => kind !== 'dig' || j.good === good);
  if (key) return sellTask(key, name);
  const d = good.startsWith('metal/')
    ? Sim.decisions(st, played()).find((x) => x.key === 'tradeparty' && x.args.good === good && x.band === 'ready')
    : null;
  return d ? sellAct(`data-hud="openDec" data-id="${esc(decId(d))}"`, ICON.signpost, 'Send for it') : '';
}
const sellTask = (key, label) =>
  sellInPlan(key)
    ? `<span class="u2-anone">${goodIcon('plan')} In the plan</span>`
    : sellAct(`data-hud="planadd" data-target="${esc(key)}"`, actIcon(KIND_ICON.fire), label);
const sellQuantum = (good) => VB['sim/goods'].goodOf(good).quantum;
const sellName = (good) =>
  STORE_NAMES[good] || { cookpot: 'Pots', 'crockery/clay': 'Crockery' }[good] || cap(good.split('/')[0]);
const sellN = (n) => (n > 0 && n < 1 ? '<1' : String(Math.round(n)));
const sellFace = (hid, cls = '') => {
  const url = faceOf(st.households[hid].holder);
  return url ? `<img class="u2-aface${cls}" src="${url}" alt="">` : `<span class="u2-aface${cls}"></span>`;
};
const sellWho = (hid) => st.pawns[st.households[hid].holder];
const sellHouse = (hid) => st.farmsteads[st.households[hid].farmstead].house;
const sellVillage = (hid) => st.villages[st.farmsteads[st.households[hid].farmstead].village].name;
// The round as the player has it: whom to serve (the one picked first, then those with none of what they ordered, then the nearest),
// as far as the goods and one back go; seen in the order of the way. {trip (sim/selling saleTrip), left (buyers with nothing for them)}
function sellRoundNow(hh) {
  const S = ui.sell,
    near = Sim.buyersOf(st, hh),
    none = (h) =>
      VB['sim/asks']
        .ordersOf(st, hh)
        .some(
          ({ good, ask }) =>
            ask.household === h && !(VB['sim/targets'].MADE.get(good).held(st, st.households[h]) > 1e-9),
        ),
    rank = (h) => (S.first === h ? 0 : none(h) ? 1 : 2),
    turn = near.map((h, i) => [h, rank(h), i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]),
    goers = Sim.sellersOf(st, hh),
    who = goers.includes(S.who) ? S.who : goers.includes(played()) ? played() : goers[0];
  if (who === undefined) return { trip: null, left: near, who: null, goers };
  const stop = (h) => ({ household: h, pay: S.pay[h] || 'grain' }),
    reckon = (list) => Sim.saleTrip(st, hh, who, list.map(stop)),
    most = VB['sim/rules'].TRAVEL.load;
  let served = reckon(turn.map((x) => x[0]))
    .stops.filter((s) => s.lots.length)
    .map((s) => s.household);
  while (served.length > 1 && reckon(served).load > most) served = served.slice(0, -1);
  const trip = reckon(near.filter((h) => served.includes(h)));
  return { trip, left: near.filter((h) => !served.includes(h)), who, goers };
}
// The game hour a walk of `hours` that sets out at t is over: it goes on in the working hours of each day
function sellEnd(t, hours) {
  const D = Sim.DAY,
    [from, to] = Sim.WORK;
  let at = t,
    left = hours;
  for (let i = 0; i < 60 && left > 1e-9; i++) {
    const day = Math.floor(at / D) * D,
      a = Math.max(at, day + from),
      go = Math.max(0, Math.min(left, day + to - a));
    left -= go;
    at = left > 1e-9 ? day + D + from : a + go;
  }
  return at;
}
// The round of household hh planned or under way: {who, from, to, hours, out}, or null
function sellPlanned(hh) {
  const out = Sim.saleOutOf(st, hh.id),
    plan = Sim.salePlanOf(st, hh.id);
  if (out)
    return { who: out.pawn, from: out.sell.out, to: sellEnd(out.sell.out, out.sell.hours), hours: out.sell.hours, out };
  if (!plan) return null;
  const { hours } = Sim.saleTrip(st, hh, plan.pawn, plan.stops);
  return { who: plan.pawn, from: plan.due, to: sellEnd(plan.due, hours), hours, out: null };
}
const sellLeft = (h) => (h < 24 ? `${Math.max(1, Math.ceil(h))}h` : `${Math.ceil(h / 24)}d`);
// ---- the tab ----
const sellSum = (x) =>
  ['grain', 'debt', 'gift']
    .filter((k) => x[k] >= 0.5)
    .map(
      (k) =>
        `<span title="${SELL_PAY[k].name}">${k === 'grain' ? '+' : ''}${Math.round(x[k])}${SELL_PAY[k].icon}</span>`,
    )
    .join('') + (x.ware || []).map((w) => `<span title="Paid">+${sellN(w.n)}${goodIcon(w.good)}</span>`).join('');
const sellHead = (icon, name) => `<h3>${icon}<span>${name}</span></h3>`;
const sellAct = (data, icon, label, cls = '') =>
  `<button type="button" class="u2-chip${cls}" ${data}>${icon}<span>${label}</span></button>`;
const sellPay = (n) => `<em class="u2-sellpays">${Math.round(n)}${goodIcon('grain')}</em>`;
// One good ordered: its icon, who ordered it, how much of it is ready and what it pays; unfolded, each order with how long it has waited,
// what the making goes without, and the work that makes the rest
function sellRow(hh, g) {
  const open = ui.sell.good === g.good,
    name = sellName(g.good),
    n = Math.ceil(g.n - 1e-9),
    faces = g.orders.slice(0, g.orders.length > 3 ? 2 : 3).map((o) => sellFace(o.household)),
    more = g.orders.length - faces.length,
    row =
      `<li class="u2-sellrow"><button type="button" data-hud="sellgood" data-good="${esc(g.good)}" aria-expanded="${open}" ` +
      `aria-label="${esc(`${name}: ${g.ready} of ${n} ready, ${Math.round(g.pay)} rations of grain`)}"><span class="u2-aico">${goodIcon(g.good)}</span>` +
      `<span class="u2-sellfaces">${open ? esc(name) : faces.join('') + (more ? `<small>+${more}</small>` : '')}</span>` +
      `<i class="u2-sellbar"><u style="width:${Math.round((100 * g.ready) / n)}%"></u></i><b>${g.ready}/${n}</b>${sellPay(g.pay)}</button></li>`;
  if (!open) return row;
  const orders = g.orders
      .map(
        (o) =>
          `<li class="u2-sellwho">${sellFace(o.household)}<span>${esc(sellWho(o.household).given)} <small>${esc(sellVillage(o.household))}</small></span>` +
          `<small title="${esc(`Ordered ${fmtWork(Math.max(1, o.waited), 'short')} ago; called off in ${sellLeft(o.left)} if not brought`)}">` +
          `${actIcon('clock')}${sellLeft(o.waited)}</small>` +
          `<b>${sellN(o.n)}</b>${sellPay(o.pay)}<button type="button" class="u2-ago" data-hud="gotile" data-tile="${sellHouse(o.household)}" ` +
          `aria-label="${esc(`Show ${sellWho(o.household).given} on the map`)}">${actIcon('target')}</button></li>`,
      )
      .join(''),
    making = g.ready < n ? sellMaking(hh, g.good) : null,
    lacks = making
      ? ''
      : (g.lacks || [])
          .map((x) => {
            const say = `One more takes ${sellNeed(x.need)} ${sellStuff(x.good)}; you have ${sellNeed(x.have)} to spare`;
            return (
              `<li class="u2-selllack"><span class="u2-aico">${goodIcon(x.good)}</span><span title="${esc(say)}">Needs ${esc(sellStuff(x.good))} ` +
              `<b>${sellNeed(x.have)}/${sellNeed(x.need)}</b></span>${sellLackAct(hh, x.good)}</li>`
            );
          })
          .join('');
  // everything is at home: the work is laid out with the next day's
  const none =
    !making && g.lacks && !g.lacks.length
      ? '<li class="u2-sellacts"><span class="u2-anone">Nothing missing</span></li>'
      : '';
  return row + orders + lacks + none + (making ? `<li class="u2-sellacts">${sellTask(making, 'Make more')}</li>` : '');
}
// A stuff's amount, one decimal under ten (a forging takes part of a bloom); its name in a sentence
const sellNeed = (n) => String(n < 10 ? Math.round(Math.max(0, n) * 10) / 10 : Math.round(n));
const sellStuff = (good) =>
  ({ 'metal/iron': 'iron', 'metal/copper': 'copper', wood: 'firewood' })[good] || sellName(good).toLowerCase();
const sellInPlan = (key) => planNow().tasks.some((t) => t.key === key);
function sellOrdersHTML(hh, orders) {
  const P = sellPlanned(hh),
    any = orders.some((g) => g.ready > 0);
  let foot;
  if (P)
    foot =
      `<div class="u2-sellgo"><i class="u2-aface">${faceImg(P.who, 'face')}</i>${actIcon('walk')}` +
      `<span>${esc(st.pawns[P.who].given)} ${P.out ? 'is out selling' : 'sells in'}</span>` +
      `<b>${sellLeft((P.out ? P.to : P.from) - st.t)}</b>` +
      (P.out
        ? ''
        : `<button type="button" class="u2-chip" data-hud="selloff" aria-label="Call it off" title="Call it off">${actIcon('no')}</button>`) +
      '</div>';
  else if (any)
    foot = `<div class="u2-sellacts">${sellAct('data-hud="sellview" data-k="sell"', actIcon('walk'), 'Sell what is ready', ' go')}</div>`;
  else foot = '<p class="u2-anone">Nothing ready yet</p>';
  return (
    `<section class="u2-aseg" data-seg="orders">${sellHead(actIcon('purse'), 'Ordered from you')}` +
    `<ul class="u2-alist u2-sell">${orders.map((g) => sellRow(hh, g)).join('')}</ul></section>${foot}`
  );
}
// The round before it is planned: the buyers, each with what it gets and gives (a tap: how it pays; one with nothing for it: served
// first), who goes, and what it costs and brings
function sellTripHTML(hh, R) {
  const S = ui.sell,
    T = R.trip,
    pill = (h, body, cls) =>
      `<button type="button" class="u2-sellb${cls}${S.buyer === h ? ' on' : ''}" data-hud="sellbuyer" data-h="${h}" ` +
      `aria-pressed="${S.buyer === h}" aria-label="${esc(`${sellWho(h).given} of ${sellVillage(h)}`)}">` +
      `${sellFace(h)}<span>${esc(sellWho(h).given)}</span>${body}</button>`,
    pieces = (lots) => {
      const by = new Map();
      for (const x of lots) by.set(x.good, (by.get(x.good) || 0) + x.n / sellQuantum(x.good));
      return [...by].map(([g, n]) => `<em>${sellN(n)}${goodIcon(g)}</em>`).join('');
    },
    on = T.stops.find((s) => s.household === S.buyer);
  let html =
    `<section class="u2-aseg" data-seg="buyers">${sellHead(goodIcon('people'), 'Buyers')}<div class="u2-sellbs">` +
    T.stops.map((s) => pill(s.household, pieces(s.lots) + `<em>${sellSum(s)}</em>`, '')).join('') +
    R.left.map((h) => pill(h, '<em>–</em>', ' off')).join('') +
    '</div>';
  if (on) {
    const pay = S.pay[S.buyer] || 'grain',
      C = VB['sim/credit'],
      landless = C.trusts(st, hh, st.households[S.buyer]) < C.CREDIT.least; // no debt is taken from one with no land to answer for it
    html +=
      `<div class="u2-sellpay" role="group" aria-label="How ${esc(sellWho(S.buyer).given)} pays">` +
      Object.entries(SELL_PAY)
        .map(
          ([k, x]) =>
            `<button type="button" class="u2-chip" data-hud="sellpay" data-k="${k}" aria-pressed="${k === pay}" ` +
            `aria-label="${x.name}" title="${k === 'debt' && landless ? 'No land to answer for a debt' : x.say}"` +
            `${k === 'debt' && landless ? ' disabled' : ''}>${x.icon}<span>${x.name}</span></button>`,
        )
        .join('') +
      '</div>';
  }
  html += '</section>';
  const share = Math.round((100 * T.load) / VB['sim/rules'].TRAVEL.load),
    fact = (icon, val, say) => `<span title="${esc(say)}" aria-label="${esc(say)}">${icon}${val}</span>`,
    away = Number.isFinite(T.hours) ? fmtWork(Math.max(1, Math.round(T.hours)), 'short') : '–';
  // who goes, where more than one could; then what the round costs and brings, at a glance (Kim, 22 Dec 2026)
  html +=
    `<section class="u2-aseg" data-seg="trip">${sellHead(actIcon('walk'), 'The trip')}<div class="u2-selltrip">` +
    (R.goers.length > 1
      ? `<div class="u2-sellgoers" role="group" aria-label="Who goes">${R.goers
          .map(
            (id) =>
              `<button type="button" data-hud="sellwho" data-pawn="${id}" aria-pressed="${id === R.who}" ` +
              `aria-label="${esc(st.pawns[id].given)}" title="${esc(st.pawns[id].given)}"><i class="u2-aface">${faceImg(id, 'face')}</i></button>`,
          )
          .join('')}</div>`
      : '') +
    '<div class="u2-sellcost">' +
    fact(actIcon('clock'), away, `${away} of walking, home in ${sellLeft(sellEnd(0, T.hours))}`) +
    fact(goodIcon('meals'), `−${Math.round(T.food)}`, `${Math.round(T.food)} rations eaten on the way`) +
    fact(goodIcon('cart'), `${share}%`, `${share}% of what one can carry`) +
    `</div></div><div class="u2-sellcost brings"><span>Brings</span><b class="u2-sellsum">${sellSum(T) || '0'}</b></div></section>`;
  return (
    html +
    `<div class="u2-sellacts">${sellAct('data-hud="sellview" data-k="orders" aria-label="Back to the orders"', actIcon('back'), '')}` +
    `${sellAct('data-hud="sellgo"', goodIcon('plan'), 'Plan the trip', ' go')}</div>`
  );
}
// The Trade tab of the played household's farm panel, or null with nothing ordered of it and none of it out selling
function sellTab(hh, f) {
  const orders = Sim.tradeView(st, hh);
  if (!orders.length && !sellPlanned(hh)) return null;
  const n = orders.reduce((s, g) => s + Math.ceil(g.n - 1e-9), 0),
    R = ui.sell.view === 'sell' && !sellPlanned(hh) ? sellRoundNow(hh) : null;
  return {
    k: 'sell',
    icon: actIcon('purse'),
    n: String(n),
    label: `Trade: ${n} ordered from you`,
    list:
      '<div class="u2-atab">' +
      (R && R.trip && R.trip.stops.length ? sellTripHTML(hh, R) : sellOrdersHTML(hh, orders)) +
      (ui.msg && ui.sell.said ? `<p class="u2-msg${ui.msg.bad ? '' : ' ok'}">${esc(ui.msg.text)}</p>` : '') +
      '</div>',
  };
}
// ---- the plan strip: the bar of a round under way, on the lane of the one who goes (page/ui2ahead laneHTML); one planned is a task ----
function sellBar(S) {
  const { hh } = playedHouse(),
    P = hh ? sellPlanned(hh) : null;
  if (!P || !P.out || P.from >= S.end || !Number.isFinite(P.hours)) return null;
  const a = S.x(Math.max(st.t, P.from)),
    b = Math.max(a + 0.5, S.x(P.to)),
    key = 'sale';
  LANE_POPS[key] = {
    icon: actIcon('walk'),
    name: 'Out selling',
    t0: Math.max(st.t, P.from),
    t1: P.to,
    hours: P.hours,
  };
  return {
    who: P.who,
    html:
      `<button type="button" class="u2-lbar other sale${ui.lpop === key ? ' sel' : ''}" data-lp="${key}" ` +
      `style="left:min(${lanePct(a)}, 100% - 22px);width:${lanePct(b - a)}" aria-expanded="${ui.lpop === key}" ` +
      `aria-label="${esc(`${st.pawns[P.who].given}: out selling`)}" title="Out selling">${actIcon('walk')}</button>`,
  };
}
// ---- the status icon of the job, beside the portrait ----
// Its step: {icon, ready (the share of the ring in light green), gone (in dark green), mark, say, go (the mark in green: there is
// something to do)}, or null with nothing ordered and nobody out
function sellStep(hh, f) {
  const P = sellPlanned(hh);
  if (P && P.out)
    return {
      icon: actIcon('walk'),
      gone: Math.min(1, (st.t - P.from) / Math.max(1, P.to - P.from)),
      ready: 0,
      mark: sellLeft(P.to - st.t),
      say: 'out selling',
      k: 'orders',
    };
  const orders = Sim.tradeView(st, hh),
    n = orders.reduce((s, g) => s + Math.ceil(g.n - 1e-9), 0),
    ready = orders.reduce((s, g) => s + g.ready, 0);
  if (P)
    return {
      icon: actIcon('walk'),
      gone: 0,
      ready: n ? ready / n : 0,
      mark: sellLeft(P.from - st.t),
      say: 'a trip is planned',
      k: 'orders',
    };
  if (!n) return null;
  if (ready)
    return {
      icon: actIcon('purse'),
      gone: 0,
      ready: ready / n,
      mark: `${ready}${actIcon('walk')}`,
      say: `${ready} of ${n} ready to sell`,
      go: true,
      k: 'sell',
    };
  const making = orders.find((g) => {
    const key = sellMaking(hh, g.good);
    return key && sellInPlan(key);
  });
  return making
    ? { icon: goodIcon(making.good), gone: 0, ready: 0, mark: actIcon(KIND_ICON.fire), say: 'being made', k: 'orders' }
    : { icon: actIcon('purse'), gone: 0, ready: 0, mark: String(n), say: `${n} ordered from you`, k: 'orders' };
}
function renderSell(hh, f) {
  sellFit(f);
  if (ui.planAside && !(ui.at === f.house && ui.cinfo === 'sell')) planAside(false);
  if (!needsRead('sell')) return;
  const X = hh.holder === played() ? sellStep(hh, f) : null,
    pct = (v) => `${Math.round(100 * v)}%`,
    key = X ? `${X.icon}|${X.mark}|${pct(X.gone)}|${pct(X.ready)}|${X.say}` : '';
  u2.job.hidden = !X;
  if (!X || !needsDraw('sell', key)) return;
  u2.job.dataset.k = X.k;
  u2.job.style.setProperty('--gone', pct(X.gone));
  u2.job.style.setProperty('--ready', pct(Math.min(1, X.gone + X.ready)));
  u2.job.innerHTML = `<i>${X.icon}</i><b class="${X.go ? 'go' : ''}">${X.mark}</b>`;
  u2.job.setAttribute('aria-label', `Trade: ${X.say}`);
  u2.job.title = cap(X.say);
}
// The Trade tab opened, or changed by a tap: once it is laid, the map slides just enough to show the panel whole between the status icon
// and the plan strip, its foot first where it is taller than that (Kim, 22 Dec 2026: the one tap that may move the map)
const SELL_FIT_MS = 120,
  SELL_FIT_LAST = 4000, // a panel that never came is waited for no longer
  SELL_TOP = 76; // the foot of the top bar, and a little air
// A panel's box on the screen as it is laid, not as its unfolding shows it on the way: the frame round it does not unfold
function panelBox(body) {
  const frame = body.offsetParent,
    r = frame.getBoundingClientRect(),
    z = r.width / frame.offsetWidth,
    left = r.left + z * body.offsetLeft,
    top = r.top + z * body.offsetTop;
  return { left, top, right: left + z * body.offsetWidth, bottom: top + z * body.offsetHeight, z };
}
function sellFit(f) {
  const since = performance.now() - ui.sell.fit;
  if (!ui.sell.fit || since < SELL_FIT_MS) return;
  if (since > SELL_FIT_LAST) return void (ui.sell.fit = 0);
  if (u2Seen !== u2Cam() || Math.abs(zt - cam.z) > 1e-3) return; // not placed yet where the camera now stands
  const seg =
    ui.at === f.house
      ? document.querySelector('.u2-anch.place .u2-abody :is([data-seg="orders"], [data-seg="buyers"])')
      : ui.panel &&
        /^(market|want|isle|stores|green|hall)$/.test(ui.panel.kind) &&
        document.querySelector('.u2-anch:is(.market, .want, .isle, .stores, .green, .hall) .u2-abody');
  if (!seg) return; // not laid yet: a farm far off the screen takes a few frames
  ui.sell.fit = 0;
  const box = panelBox(seg.closest('.u2-abody')),
    top = u2.job.hidden ? SELL_TOP : u2.job.getBoundingClientRect().bottom + 8,
    foot = (u2.ahead.hidden ? innerHeight - 70 : u2.ahead.getBoundingClientRect().top) - (ui.at === f.house ? 12 : 40), // a mark under it
    dy = box.bottom > foot ? foot - box.bottom : Math.min(Math.max(0, top - box.top), foot - box.bottom),
    room = innerWidth - 8 - box.right,
    // beside the status icon, and the alerts under it, where it is too tall to stand under them
    alerts = u2.acol.hidden ? null : u2.acol.getBoundingClientRect(),
    side = Math.max(
      !u2.job.hidden && box.top + dy < top ? u2.job.lastElementChild.getBoundingClientRect().right + 6 : 8,
      alerts && alerts.width && box.top + dy < alerts.bottom ? alerts.right + 6 : 8,
    ),
    dx = box.left < side ? Math.max(8 - box.left, Math.min(side - box.left, room)) : Math.min(0, room);
  // the plan's strip makes room for a trip too tall to stand over it, and comes back when the panel is closed
  if (ui.at === f.house && !u2.ahead.hidden && box.bottom - box.top > foot - SELL_TOP) {
    planAside(true);
    ui.sell.fit = performance.now();
    return;
  }
  if (marketShorter((box.bottom - box.top - (foot - SELL_TOP)) / box.z)) return; // laid again with fewer rows, then fitted
  if (Math.abs(dy) < 1 && Math.abs(dx) < 1) return;
  stopIntro();
  vel.x = vel.y = 0;
  cam.x -= dx / cam.z;
  cam.y -= dy / cam.z;
}
// ---- home again: the card of what came in, a row of page/ui2life ----
function sellHomeRow(ev) {
  const R = st.households[ev.household].sold;
  if (!R) return null;
  const rows = R.done
    .map((d) => {
      const by = new Map();
      for (const x of d.lots) by.set(x.good, (by.get(x.good) || 0) + x.n / sellQuantum(x.good));
      return (
        `<li>${sellFace(d.household)}<span>${esc(sellWho(d.household)?.given || '')}</span>` +
        `<em>${[...by].map(([g, n]) => `${sellN(n)}${goodIcon(g)}`).join(' ')}</em><b class="u2-sellsum">${sellSum(d)}</b></li>`
      );
    })
    .join('');
  return {
    kind: 'sale',
    ev,
    faces: [ev.pawn],
    title: R.done.length ? 'Home from selling' : 'Home, nothing sold',
    html:
      `<ul class="u2-alist u2-sellhome">${rows}</ul>` +
      (R.done.some((d) => d.debt > 0)
        ? `<button type="button" class="u2-chip" data-life-debts>${actIcon('scales')}<span>Who owes you</span></button>`
        : ''),
    words: [],
  };
}
Object.assign(UI_CLICKS, {
  sellgood: (d) => {
    ui.sell.good = ui.sell.good === d.good ? null : d.good;
    ui.sell.fit = performance.now();
  },
  sellview: (d) => {
    Object.assign(ui.sell, { view: d.k, buyer: null, good: null, said: false, fit: performance.now() });
  },
  // a buyer with something for it: how it pays; one with nothing: it is served first
  sellbuyer: (d) => {
    const h = +d.h,
      { hh } = playedHouse(),
      R = sellRoundNow(hh);
    if (!R.trip.stops.some((s) => s.household === h)) ui.sell.first = h;
    ui.sell.buyer = ui.sell.buyer === h ? null : h;
    ui.sell.fit = performance.now();
  },
  sellpay: (d) => {
    ui.sell.pay[ui.sell.buyer] = d.k;
  },
  sellwho: (d) => {
    ui.sell.who = +d.pawn;
  },
  sellgo: () => {
    const { id, hh } = playedHouse(),
      R = sellRoundNow(hh),
      r = Sim.command(st, {
        actor: id,
        verb: 'sell',
        target: R.who,
        args: { stops: R.trip.stops.map((s) => ({ household: s.household, pay: s.pay })) },
        source: 'player',
      });
    ui.sell.said = r !== true;
    if (r === true) Object.assign(ui.sell, { view: 'orders', buyer: null, first: null, pay: {} });
    sayResult(r, 'The trip is planned.');
    ui.aheadHTML = '';
  },
  selloff: () => {
    const { id } = playedHouse();
    sayResult(
      Sim.command(st, { actor: id, verb: 'sell', target: id, args: { stops: [] }, source: 'player' }),
      'Called off.',
    );
    ui.aheadHTML = '';
  },
  // the status icon: the Trade tab at its step, on the farm, or away again
  selljob: (d) => {
    const { f } = playedHouse();
    ui.panel = null;
    if (ui.at === f.house && ui.cinfo === 'sell') {
      ui.at = -1;
      ui.cinfo = null;
      return;
    }
    u2Fold(null);
    UI_CLICKS.gotile({ tile: f.house });
    if (cam.z < U2_PANEL_Z) cam.z = zt = U2_PANEL_Z; // from the map far out: near enough to read the panel
    ui.cinfo = 'sell';
    Object.assign(ui.sell, {
      view: d.k === 'sell' ? 'sell' : 'orders',
      buyer: null,
      good: null,
      said: false,
      fit: performance.now(),
    });
  },
});
