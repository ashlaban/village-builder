// @sys page/ui2notice: the notice board on a village green: paid work today, goods for sale and goods wanted (Kim, 27 Dec 2026)
// ======== the notice board ========
// A chip of the green's panel (page/ui2anchor anchorGreen), its list in three tabs (ui.board): paid work, goods for sale, goods
// wanted. At the green of its own village it lists the paid work the settler played could
// take today wherever its household deals, at another's that village's alone: a row an offer, the work's icon, the farm, the hours of work and of
// walking, the wage for them, and Take. Hired already, it shows where, how far on it is, and Leave. What is offered, and at what wage, is the
// hiring farm's own rule (sim/notices).
const NOTICE_ROWS = 5; // the rows a tab shows at a time
const noticeH = (h) => `${Math.round(h * 10) / 10}h`;
const noticeFarm = (hid) => st.farmsteads[st.households[hid].farmstead];
// The hours worked and walked, each behind its icon
const noticeHours = (n) =>
  `${actIcon('clock')}${noticeH(n.hours)}` + (n.walk > 0 ? ` ${actIcon('walk')}${noticeH(n.walk)}` : '');
function noticeRow(n) {
  const farm = noticeFarm(n.household).name,
    kinds = n.kinds.map((k) => kindName(k).toLowerCase()).join(', '),
    say = `${farm}: ${kinds}. ${noticeH(n.hours)} of work, ${noticeH(n.walk)} of walking, ${plural(n.wage, 'ration')}`;
  return (
    `<li title="${esc(say)}"><span class="u2-aico">${actIcon(KIND_ICON[n.kinds[0]] || 'hoe')}</span>` +
    `<span>${esc(farm)}<small>${noticeHours(n)}</small></span>` +
    `<b>${n.wage}${goodIcon('grain')}</b>` +
    `<button type="button" class="u2-chip go" data-hud="takehire" data-hh="${n.household}" data-work="${n.work}" ` +
    `aria-label="${esc(`Take the work. ${say}`)}">Take</button></li>`
  );
}
// ---- the goods on the board: what the settler's household could buy, and who wants what it has (sim/trading) ----
const noticeGood = (good) => `<span class="u2-aico">${goodIcon(good)}</span>`;
const boardAct = (hud, hh, good, word, say, off = false) =>
  `<button type="button" class="u2-chip go"${off ? ' disabled' : ''} data-hud="${hud}" data-hh="${hh}" data-good="${esc(good)}" ` +
  `aria-label="${esc(`${word}. ${say}`)}">${word}</button>`;
// What grain is paid with: goods and days of work
const noticePays = (p) =>
  p.lots.map((x) => `${sellN(x.n / VB['sim/goods'].goodOf(x.good).quantum)}${goodIcon(x.good)}`).join(' ') +
  (p.days ? ` ${p.days}d${actIcon('hoe')}` : '');
const paysWords = (p) =>
  [
    ...p.lots.map((x) => `${sellN(x.n / VB['sim/goods'].goodOf(x.good).quantum)} ${sellName(x.good).toLowerCase()}`),
    ...(p.days ? [`${plural(p.days, 'day')} of work`] : []),
  ].join(', ');
const priceIn = (x) => (x.pays ? noticePays(x.pays) : `${sellN(x.price)}${goodIcon('grain')}`);
const priceWords = (x) => (x.pays ? paysWords(x.pays) : plural(Math.round(x.price), 'ration'));
function boardBuy(x, ordered) {
  const farm = noticeFarm(x.from).name,
    say = `${sellN(x.n)} ${sellName(x.good).toLowerCase()} of ${farm}, for ${priceWords(x)}, ${noticeH(x.walk)} of walking`;
  return (
    `<li title="${esc(say)}">${noticeGood(x.good)}<span>${sellN(x.n)} ${esc(sellName(x.good))}` +
    `<small>${esc(farm)} ${actIcon('walk')}${noticeH(x.walk)}</small></span><b>${priceIn(x)}</b>` +
    `${boardAct('buygood', x.from, x.good, 'Buy', say, ordered && !x.pays)}</li>`
  );
}
// A good wanted: how many farms want it, and Sell where the settler's household has some to spare for one of them
function boardWant(x) {
  const s = x.sale,
    n = s ? `${sellN(s.n)} ` : '',
    say =
      `${sellName(x.good)}: wanted by ${plural(x.farms, 'farm')}` +
      (s ? `. ${sellN(s.n)} to ${noticeFarm(s.to).name}, for ${priceWords(s)}` : ', and you have none to spare');
  return (
    `<li title="${esc(say)}"${s ? '' : ' class="none"'}>${noticeGood(x.good)}<span>${n}${esc(sellName(x.good))}` +
    `<small>${actIcon('home')}${x.farms}</small></span><b>${s ? priceIn(s) : ''}</b>` +
    `${s ? boardAct('sellwanted', s.to, x.good, 'Sell', say) : ''}</li>`
  );
}
// The household's own order, not home yet
function orderedRow(hh) {
  const b = VB['sim/woodsale'].purchaseOf(st, hh);
  return b
    ? [
        `<li>${noticeGood(b.good)}<span>${sellN(b.n)} ${esc(sellName(b.good))}` +
          `<small>${actIcon('walk')}ordered of ${esc(noticeFarm(b.from).name)}</small></span></li>`,
      ]
    : [];
}
// ---- the board ----
// A tab's rows, a few at a time, and one that shows the next in their place, after the last the first again; '' for none
function noticeList(rows) {
  if (!rows.length) return '';
  const pages = rows.length <= NOTICE_ROWS + 1 ? 1 : Math.ceil(rows.length / NOTICE_ROWS),
    at = pages > 1 ? ((ui.panel && ui.panel.more) || 0) % pages : 0,
    left = rows.length - (at + 1) * NOTICE_ROWS,
    shown = pages > 1 ? rows.slice(at * NOTICE_ROWS, (at + 1) * NOTICE_ROWS) : rows,
    more = `<li class="more"><button type="button" data-hud="boardmore">${left > 0 ? `${left} more` : 'The first again'}</button></li>`;
  return `<ul class="u2-alist u2-notices">${shown.join('')}${pages > 1 ? more : ''}</ul>`;
}
const noticeNone = (words) => `<p class="u2-anote">${esc(words)}</p>`;
// The paid work: where the settler is hired and how far on it is, else what it could take
function workTab(v, id, hh, now) {
  if (now) {
    const j = st.agents[id].job; // on its way there, or between two tasks, none yet
    return noticeList([
      `<li><span class="u2-aico">${actIcon((j && KIND_ICON[j.kind]) || 'walk')}</span>` +
        `<span>${esc(noticeFarm(now.household).name)}<small>${actIcon('clock')}${Math.floor(now.worked)} of ${now.given}h</small></span>` +
        `<b>${now.wage}${goodIcon('grain')}</b>` +
        `<button type="button" class="u2-chip" data-hud="leavehire">Leave</button></li>`,
    ]);
  }
  const why = Sim.lookWhy(st, id),
    all = noticesAt(v, id, hh);
  return all.length
    ? noticeList(all.map(noticeRow))
    : noticeNone(
        why ? `${cap(plainWords(why))}.` : 'No farm in reach pays for hands now. They look for them in the morning.',
      );
}
const noticesAt = (v, id, hh) =>
  Sim.notices(st, id).filter(
    (n) => st.farmsteads[hh.farmstead].village === v.id || noticeFarm(n.household).village === v.id,
  );
const BOARD = ['work', 'buy', 'sell'];
// The board's three parts, a tab each: its icon and how many notices it has
function boardTabs(at, n) {
  const T = {
    work: [actIcon('hoe'), 'Paid work'],
    buy: [goodIcon('cart'), 'For sale'],
    sell: [actIcon('purse'), 'Wanted'],
  };
  return (
    '<div class="u2-pick u2-boardtabs" role="group" aria-label="The board">' +
    BOARD.map(
      (k) =>
        `<button type="button" data-hud="boardtab" data-k="${k}" aria-pressed="${k === at}" ` +
        `aria-label="${T[k][1]}: ${n[k]}">${T[k][0]}<span>${T[k][1]}</span><b>${n[k]}</b></button>`,
    ).join('') +
    '</div>'
  );
}
// The chip of village v's green for the settler played, or null when it is not one of a farm. The goods are its household's to trade, so
// only the head of one sees them, and the same at every green.
function noticeFact(v) {
  const { id, hh } = playedHouse();
  if (id < 0 || !hh || hh.farmstead === null) return null;
  const now = Sim.hireOf(st, id),
    jobs = now ? [] : noticesAt(v, id, hh),
    fact = {
      k: 'notices',
      icon: actIcon('notice'),
      n: now ? `${Math.floor(now.worked)}/${now.given}h` : String(jobs.length),
      cls: now ? 'v0' : '',
      label: now
        ? `At work for ${noticeFarm(now.household).name}`
        : `The notice board: ${jobs.length ? `${plural(jobs.length, 'job')} for pay today` : 'no work for pay now'}`,
    };
  if (ui.ainfo !== 'notices') return { ...fact, list: ' ' }; // folded: the goods are not looked up
  const head = hh.holder === id,
    at = head ? ui.board || 'work' : 'work',
    buy = head ? Sim.forSale(st, id) : [],
    want = head ? Sim.wantedNear(st, id) : [];
  const rows = {
    work: () => workTab(v, id, hh, now),
    buy: () =>
      noticeList([...orderedRow(hh), ...buy.map((x) => boardBuy(x, orderedRow(hh).length > 0))]) ||
      noticeNone('No farm within a day of walking has goods to sell now.'),
    sell: () => noticeList(want.map(boardWant)) || noticeNone('No farm within a day of walking wants for anything.'),
  };
  return {
    ...fact,
    list: (head ? boardTabs(at, { work: now ? 1 : jobs.length, buy: buy.length, sell: want.length }) : '') + rows[at](),
  };
}
const boardTrade = (verb, d, ok) =>
  sayResult(Sim.command(st, { actor: played(), verb, target: +d.hh, args: { good: d.good }, source: 'player' }), ok);
function buyGood(d) {
  boardTrade('buyGood', d, `Ordered of ${noticeFarm(+d.hh).name}.`);
}
function sellWanted(d) {
  boardTrade('sellWanted', d, `Sold to ${noticeFarm(+d.hh).name}, who fetches it.`);
}
function takeHire(d) {
  const farm = noticeFarm(+d.hh).name;
  sayResult(
    Sim.command(st, { actor: played(), verb: 'takeHire', target: +d.hh, args: { work: d.work }, source: 'player' }),
    `Off to work for ${farm} today.`,
  );
}
function leaveHire() {
  sayResult(
    Sim.command(st, { actor: played(), verb: 'leaveHire', target: null, args: {}, source: 'player' }),
    'Going home, paid for the hours worked.',
  );
}
