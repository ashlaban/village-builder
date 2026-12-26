// @sys page/ui2table: the bargaining table (Kim, 26 Dec 2026): two heads, the goods each gives for a match, and how near the other is to yes
// ======== the table (docs/design, Marriage as a negotiation: Terms) ========
// It stands where the Decisions' list unfolds (page/ui2dec renderDec), so the map never moves for it: from Decide on "Ask for the hand",
// and from a match that waits in the alert column (page/ui2offer). A tap on a good selects it for the slider, + adds one; the bar is the
// other head's reckoning, green what the match is worth to them, brown the goods, the line their yes (sim/table, sim/bargain). It reads
// Sim.askTable and Sim.bargainTable, and acts through the verbs choose, bargain and answer.
/** what the open table shows, never saved: the ask's Decision or the offer's id, the terms changed, the good on the slider, the side
 * whose goods to add are shown, whether an offer's terms are being changed, the fact whose words are shown, and why the last act failed
 * @type {{ask?: any, offer?: number, set: any, sel: {k: string, good: string} | null, add: string | null, edit: boolean,
 *   say: string | null, msg: string | null} | null} */
let bargain = null;
const TABLE_LINE = 72, // where yes stands on the bar, in percent of its width
  TABLE_POINT = 24, // the width of one point of the reckoning, in percent
  TABLE_PART = { ages: 'clock', near: 'walk', fancy: 'courting', met: 'round', liking: 'friend', heads: 'people' },
  TABLE_WORDS = {
    ages: ['Their ages suit', 'Too far apart in age'],
    near: ['The farms are near', 'The farms are far apart'],
    fancy: ['The two would suit', 'No spark is told of'],
    met: ['The two have met', 'The two have not met'],
    liking: ['The two like each other', 'The two do not get on'],
    heads: ['Thinks well of you', 'Thinks ill of you'],
  };
// a good's icon: the young beasts and the ewe by the nearest drawn
const TABLE_GOOD = { heifer: 'calf', steer: 'beast', ewe: 'sheep' };
const lotIcon = (g) => goodIcon(TABLE_GOOD[g] || g);
const tableIcon = (k) => (GOOD_PATHS[k] ? goodIcon(k) : ACT_PATHS[k] ? actIcon(k) : goodIcon('people'));
const tableRead = () =>
  bargain.ask
    ? Sim.askTable(st, played(), bargain.ask.args, bargain.set)
    : Sim.bargainTable(st, played(), bargain.offer, bargain.set);
// Open on the ask of Decision d, or on the match offer `id`; the fold of the Decisions holds it
function openTable(on) {
  bargain = { set: null, sel: null, add: null, edit: !!on.ask, say: null, msg: null, ...on };
  ui.yinfo = null;
  if (u2.decp.hidden) u2Fold('dec');
  drawTable();
}
// Draw the table now; gone, or closed, the list of Decisions stands again
function drawTable() {
  if (bargain && !u2.decp.hidden && renderTable()) return;
  bargain = null;
  redraw('dec');
  renderDec();
}
// The terms each side gives, by what the pawn at the table gives and gets
const tableKeys = (T) => (T.side === 'man' ? { they: 'dowry', you: 'gift' } : { they: 'gift', you: 'dowry' });
const tableWord = (good, n) => `${n} ${good === 'grain' ? 'grain' : plural(n, good).replace(/^\S+ /, '')}`;
function tableLots(T, k, edit) {
  const now = T.goods[k],
    was = T.before ? T.before[k] : now,
    goods = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(
      (g) => now[g] > 0 || was[g] > 0 || (bargain.sel && bargain.sel.k === k && bargain.sel.good === g),
    ),
    chips = goods.map((g) => {
      const n = now[g] || 0,
        old = was[g] || 0,
        sel = !!bargain.sel && bargain.sel.k === k && bargain.sel.good === g,
        inner =
          lotIcon(g) + (old && old !== n ? `<s aria-label="${esc(`before ${old}`)}">${old}</s>` : '') + `<b>${n}</b>`;
      return (
        `<button type="button" class="u2-lot${sel ? ' sel' : ''}${old !== n ? ' new' : ''}" data-table="lot" data-k="${k}" data-good="${g}" ` +
        `aria-pressed="${sel}" aria-label="${esc(tableWord(g, n))}" title="${esc(tableWord(g, n))}">${inner}</button>`
      );
    }),
    more = Object.keys(T.spare[k]).filter((g) => !goods.includes(g)),
    add = more.length
      ? `<button type="button" class="u2-lot add" data-table="add" data-k="${k}" ` +
        `aria-expanded="${bargain.add === k}" aria-label="Add goods" title="Add goods">+</button>`
      : '';
  if (edit && bargain.add === k)
    return more
      .map(
        (g) =>
          `<button type="button" class="u2-lot add" data-table="new" data-k="${k}" data-good="${g}" ` +
          `aria-label="Add ${esc(g)}" title="Add ${esc(g)}">${lotIcon(g)}</button>`,
      )
      .join('');
  return (chips.join('') || (edit ? '' : '<span class="u2-lnone">nothing</span>')) + (edit ? add : '');
}
// The other head's reckoning: the bar, and what counts against the match as marks with a minus
function tableBar(T) {
  const goods = T.parts.find((p) => p.k === 'goods').n,
    match = T.lean - goods,
    at = (x) => Math.max(0, Math.min(100, TABLE_LINE + x * TABLE_POINT)),
    green = Math.min(at(match), at(T.lean)),
    brown = Math.max(0, at(T.lean) - at(match)),
    lost = Math.max(0, at(match) - at(T.lean)),
    parts = T.parts.filter((p) => p.k !== 'goods' && p.k !== 'floor'),
    plus = parts.filter((p) => p.n > 0.02).sort((a, b) => b.n - a.n),
    minus = parts.filter((p) => p.n < -0.02).sort((a, b) => a.n - b.n),
    mood = T.no.length ? 'no' : T.lean >= -1e-9 ? 'yes' : T.lean > -1 ? 'near' : 'no',
    word = `${st.pawns[T.them].given} would say ${mood === 'yes' ? 'yes' : mood === 'near' ? 'no, but it is near' : 'no'}`;
  const marks = plus.slice(0, Math.floor(green / 14)).map((p) => tableIcon(TABLE_PART[p.k])),
    fact = (p, bad) =>
      `<button type="button" class="u2-tfact${bad ? ' bad' : ''}" data-table="say" data-say="${esc(TABLE_WORDS[p.k][bad ? 1 : 0])}" ` +
      `aria-label="${esc(TABLE_WORDS[p.k][bad ? 1 : 0])}">${bad ? '−' : '+'}${tableIcon(TABLE_PART[p.k])}</button>`;
  return (
    `<div class="u2-tans ${mood}"><div class="u2-tmood">${faceImg(T.them, 'face')}<i>${mood === 'yes' ? '✓' : mood === 'near' ? '~' : '✕'}</i></div>` +
    `<div class="u2-tmeter" role="img" aria-label="${esc(word)}" title="${esc(word)}">` +
    `<span style="width:${green.toFixed(1)}%">${marks.join('')}</span>` +
    (brown > 0.3
      ? `<span class="g" style="width:${brown.toFixed(1)}%">${brown > 8 ? goodIcon('grain') : ''}</span>`
      : '') +
    (lost > 0.3 ? `<span class="l" style="width:${lost.toFixed(1)}%"></span>` : '') +
    `<u style="left:${TABLE_LINE}%"></u></div></div>` +
    `<div class="u2-tfacts">${plus.map((p) => fact(p, false)).join('')}${minus.map((p) => fact(p, true)).join('')}</div>`
  );
}
// What goes with the goods: the dowry counted against her share, the morning gift hers if widowed, the home, and who says no whatever is given
function tableExtra(T) {
  const she = st.pawns[T.woman],
    he = st.pawns[T.man],
    farm = st.farmsteads[st.households[T.home].farmstead].name,
    x = [];
  const fact = (inner, words, bad = false) =>
    x.push(
      `<button type="button" class="u2-tfact${bad ? ' bad' : ''}" data-table="say" data-say="${esc(words)}" aria-label="${esc(words)}">${inner}</button>`,
    );
  if (T.terms.dowry > 0)
    fact(
      `${faceImg(T.woman, 'mini')}${goodIcon('heir')}−${T.terms.dowry}`,
      `The dowry counts against ${she.given}'s inheritance: ${T.terms.dowry} rations`,
    );
  if (T.terms.gift > 0)
    fact(
      `${faceImg(T.woman, 'mini')}${goodIcon('grieving')}${T.terms.gift}`,
      `The morning gift stays at the farm, and is ${she.given}'s own if ${he.given} dies first`,
    );
  fact(`${goodIcon('wedmove')}${esc(farm)}`, `They will live at ${farm}`);
  for (const k of T.no)
    if (k === 'means') fact(goodIcon('grain') + '✕', `${farm} has not the means for a couple yet`, true);
    else if (k === 'head') fact(goodIcon('people') + '✕', `The head of ${farm} would not have them`, true);
    else {
      const p = k === 'man' ? he : she;
      fact(`${faceImg(p.id, 'mini')}✕`, `${p.given} does not want this match, whatever is given`, true);
    }
  return x.join('');
}
// The most of `good` that can be named as term k: what can be spared, or what stands
const tableMost = (T, k, good) => Math.max(T.spare[k][good] || 0, T.goods[k][good] || 0, 1);
function tableHTML(T) {
  const me = played(),
    K = tableKeys(T),
    edit = bargain.edit,
    changed = !!bargain.set,
    o = bargain.ask ? null : st.offers.find((x) => x.id === bargain.offer),
    them = st.pawns[T.them],
    btn = (what, word, cls = '') => `<button type="button" class="u2-ygo ${cls}" data-table="${what}">${word}</button>`;
  const sel = edit && bargain.sel ? bargain.sel : null,
    wait = o ? `<small>${actIcon('wait')}${esc(offerTime(o))}</small>` : '<small></small>';
  return {
    top:
      `<div class="u2-thd">${faceImg(T.them, 'face')}<b>${esc(them.given)}</b></div>` +
      `<div class="u2-tpair" title="${esc(`${st.pawns[T.man].given} and ${st.pawns[T.woman].given}`)}">` +
      `${faceImg(T.man, 'face')}${goodIcon('married')}${faceImg(T.woman, 'face')}</div>` +
      `<div class="u2-thd r"><b>You</b>${faceImg(me, 'face')}</div>`,
    cols:
      `<div><h4>They give</h4><div class="u2-lots">${tableLots(T, K.they, edit)}</div></div>` +
      `<div class="r"><h4>You give</h4><div class="u2-lots">${tableLots(T, K.you, edit)}</div></div>`,
    slide: sel
      ? `${lotIcon(sel.good)}<input type="range" min="0" max="${tableMost(tableStood(T), sel.k, sel.good)}" step="1" ` +
        `value="${T.goods[sel.k][sel.good] || 0}" data-table="amount" aria-label="${esc(cap(sel.good))}">`
      : '',
    extra: tableExtra(T),
    bar: tableBar(T),
    say: bargain.msg
      ? `<p class="u2-msg">${esc(bargain.msg)}</p>`
      : bargain.say
        ? `<p class="u2-dwords">${esc(bargain.say)}.</p>`
        : '',
    acts: bargain.ask
      ? '<small></small>' + btn('close', 'Close') + btn('ask', 'Ask', 'u2-oyes')
      : edit
        ? wait + btn('back', 'Back') + btn('send', 'Offer', `u2-oyes${changed ? '' : ' off'}`)
        : wait + btn('no', 'No') + btn('edit', 'Change') + btn('yes', 'Yes', 'u2-oyes'),
  };
}
// The table as it stands without the changes: what bounds the slider (custom may ask more than there is)
const tableStood = (T) => {
  if (!bargain.set) return T;
  const set = bargain.set;
  bargain.set = null;
  const S = tableRead() || T;
  bargain.set = set;
  return S;
};
const tableWas = {}; // each region's html as drawn, so that the slider under the finger is never replaced
// Draw the open table in the Decisions' panel, each region only where it changed; false when it is gone (the offer closed, the ask barred)
function renderTable() {
  const T = tableRead();
  if (!T || (bargain.offer !== undefined && !T.answer)) return false;
  if (!u2.decp.querySelector('.u2-table')) {
    for (const k of Object.keys(tableWas)) delete tableWas[k];
    const parts = ['top', 'cols', 'slide', 'extra', 'bar', 'say', 'acts'].map(
      (k) => `<div class="u2-t${k}" data-r="${k}"></div>`,
    );
    u2.decp.innerHTML = `<div class="u2-dlist u2-table">${parts.join('')}</div>`;
  }
  const parts = tableHTML(T),
    dragged = document.activeElement && document.activeElement.matches('.u2-tslide input');
  for (const [k, html] of Object.entries(parts)) {
    const key = k === 'slide' ? html.replace(/ value="\d+"/, '') : html;
    if (tableWas[k] === key && !(k === 'slide' && !dragged)) continue;
    tableWas[k] = key;
    u2.decp.querySelector(`[data-r="${k}"]`).innerHTML = html;
  }
  return true;
}
// Term k's goods changed: n of `good`, beside what stands
function tableSet(k, good, n) {
  const T = tableRead();
  if (!T) return;
  const lots = { ...T.goods[k], [good]: n };
  for (const g of Object.keys(lots)) if (!(lots[g] > 0)) delete lots[g];
  bargain.set = { ...bargain.set, [k]: lots };
  bargain.msg = null;
}
const tableTold = (r, said) => {
  if (r !== true) {
    bargain.msg = `${cap(plainWords(String(r)))}.`;
    return;
  }
  bargain = null;
  u2Fold(null);
  ui.slip = { k: 'offer-said', until: performance.now() + OFFER_SLIP, said };
  alertsStale();
  redraw('year');
};
/** @type {Record<string, (d: any) => void>} */
const TABLE_CLICKS = {
  lot: (d) => {
    if (!bargain.edit) bargain.edit = true;
    bargain.sel = { k: d.k, good: d.good };
    bargain.add = null;
  },
  add: (d) => {
    bargain.add = bargain.add === d.k ? null : d.k;
    bargain.sel = null;
  },
  new: (d) => {
    const T = tableRead();
    bargain.add = null;
    bargain.sel = { k: d.k, good: d.good };
    if (T) tableSet(d.k, d.good, d.good === 'grain' ? Math.min(10, tableMost(T, d.k, d.good)) : 1);
  },
  say: (d) => {
    bargain.say = bargain.say === d.say ? null : d.say;
  },
  close: () => {
    bargain = null;
  },
  edit: () => {
    bargain.edit = true;
  },
  back: () => {
    Object.assign(bargain, { edit: false, set: null, sel: null, add: null, msg: null });
  },
  ask: () => {
    const T = tableRead(),
      d = bargain.ask;
    if (!T) return;
    if (T.barred) {
      bargain.msg = `${cap(plainWords(T.barred))}.`;
      return;
    }
    const args = bargain.set ? { ...d.args, terms: bargain.set } : d.args;
    tableTold(
      Sim.command(st, { actor: played(), verb: 'choose', args: { key: d.key, args }, source: 'player' }),
      `You asked ${st.pawns[T.them].given}: the answer comes within days`,
    );
  },
  send: () => {
    const T = tableRead();
    if (!T || !bargain.set) return;
    tableTold(
      Sim.command(st, {
        actor: played(),
        verb: 'bargain',
        target: bargain.offer,
        args: { terms: bargain.set },
        source: 'player',
      }),
      `You named other terms: ${st.pawns[T.them].given} answers within a day or so`,
    );
  },
  yes: () => tableAnswer(true),
  no: () => tableAnswer(false),
};
const tableAnswer = (yes) => {
  const id = String(bargain.offer);
  bargain = null;
  u2Fold(null);
  UI_CLICKS.offerAnswer({ id, yes: yes ? '1' : '0' });
};
// A tap in the table; true when it was one
function tableClick(e) {
  const b = bargain && e.target.closest('[data-table]');
  if (!b) return false;
  if (b.dataset.table !== 'amount') {
    TABLE_CLICKS[b.dataset.table](b.dataset);
    if (bargain || !u2.decp.hidden) drawTable();
  }
  return true;
}
function tableInput(e) {
  if (!bargain || !bargain.sel || !e.target.matches('[data-table="amount"]')) return;
  tableSet(bargain.sel.k, bargain.sel.good, +e.target.value);
  drawTable();
}
UI_CLICKS.openTable = (d) => openTable({ offer: +d.id });
