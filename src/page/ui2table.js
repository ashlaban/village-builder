// @sys page/ui2table: the bargaining table (Kim, 26 Dec 2026): two heads, the goods each gives for a match, and how near the other is to yes
// ======== the table (docs/design, Marriage as a negotiation: Terms) ========
// It stands where the Decisions' list unfolds (page/ui2dec renderDec), so the map never moves for it: from Decide on "Ask for the hand",
// and from a match that waits in the alert column (page/ui2offer). A tap on a good selects it for the slider, + adds one; the bar is the
// other head's reckoning, green what the match is worth to them, brown the goods, the line their yes (sim/table, sim/bargain). It reads
// Sim.askTable and Sim.bargainTable, and acts through the verbs choose, bargain and answer. The fair's swaps are bargained on it too:
// the last part of this file.
/** what the open table shows, never saved: the ask's Decision or the offer's id, the terms changed, the good on the slider, the side
 * whose goods to add are shown, whether an offer's terms are being changed, the fact whose words are shown, and why the last act failed;
 * swap: the dealer at the fair, for a swap;
 * place: the one offered a place in service; comers: the list it is picked from (page/ui2comers)
 * @type {{ask?: any, offer?: number, swap?: number, place?: number, comers?: boolean, set: any,
 *   sel: {k: string, good: string} | null, add: string | null, edit: boolean, say: string | null, msg: string | null} | null} */
let bargain = null;
const TABLE_LINE = 72, // where yes stands on the bar, in percent of its width
  TABLE_POINT = 24, // the width of one point of the reckoning, in percent
  TABLE_PART = {
    home: 'home',
    ages: 'clock',
    near: 'walk',
    fancy: 'courting',
    met: 'round',
    liking: 'friend',
    heads: 'people',
  },
  TABLE_WORDS = {
    home: ['The couple would live at their farm', 'The couple would live at your farm'],
    ages: ['Their ages suit', 'Too far apart in age'],
    near: ['The farms are near', 'The farms are far apart'],
    fancy: ['The two would suit', 'No spark is told of'],
    met: ['The two have met', 'The two have not met'],
    liking: ['The two like each other', 'The two do not get on'],
    heads: ['Thinks well of you', 'Thinks ill of you'],
  };
// a good's icon: the young beasts and the ewe by the nearest drawn
const TABLE_GOOD = { wage: 'grain', heifer: 'calf', steer: 'beast', ewe: 'sheep' };
const lotIcon = (g) => goodIcon(TABLE_GOOD[g] || g);
const tableIcon = (k) => (GOOD_PATHS[k] ? goodIcon(k) : ACT_PATHS[k] ? actIcon(k) : goodIcon('people'));
const tableRead = () =>
  bargain.swap !== undefined
    ? swapRead()
    : bargain.place !== undefined
      ? placeRead()
      : bargain.ask
        ? Sim.askTable(st, played(), bargain.ask.args, bargain.set)
        : Sim.bargainTable(st, played(), bargain.offer, bargain.set);
// Open on the ask of Decision d, or on the match offer `id`; the fold of the Decisions holds it
function openTable(on) {
  bargain = { set: null, sel: null, add: null, edit: on.offer === undefined, say: null, msg: null, ...on };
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
const tableKeys = (T) =>
  bargain.swap !== undefined || bargain.place !== undefined
    ? { they: 'they', you: 'you' }
    : T.side === 'man'
      ? { they: 'dowry', you: 'gift' }
      : { they: 'gift', you: 'dowry' };
const tableWord = (good, n) =>
  bargain.swap !== undefined
    ? swapWord(good, n)
    : good === 'wage'
      ? `${n} grain a year`
      : good.startsWith('hanging/')
        ? `${plural(n, 'hanging')} with ${hangingShows(good)}`
        : `${n} ${good === 'grain' ? 'grain' : plural(n, good).replace(/^\S+ /, '')}`;
const hangingShows = (g) => VB['sim/hangings'].MOTIFS[+g.split('/')[1]]; // what a hanging of this grade shows (sim/heirlooms)
const tableGood = (g) =>
  g === 'wage'
    ? 'grain every year'
    : g.startsWith('hanging/')
      ? `hanging with ${hangingShows(g)}`
      : VB['sim/goods'].wordOf(g);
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
          lotIcon(g) +
          (old && old !== n ? `<s aria-label="${esc(`before ${old}`)}">${old}</s>` : '') +
          `<b>${n}${g === 'wage' ? '/y' : ''}</b>`;
      return (
        `<button type="button" class="u2-lot${sel ? ' sel' : ''}${old !== n ? ' new' : ''}" data-table="lot" data-k="${k}" data-good="${g}" ` +
        `aria-pressed="${sel}" aria-label="${esc(tableWord(g, n))}" title="${esc(tableWord(g, n))}">${inner}</button>`
      );
    }),
    taken = bargain.swap !== undefined ? T.goods[k === 'they' ? 'you' : 'they'] : {}, // a good is not swapped for itself
    more = Object.keys(T.spare[k]).filter((g) => !goods.includes(g) && !taken[g]),
    add = more.length
      ? `<button type="button" class="u2-lot add" data-table="add" data-k="${k}" ` +
        `aria-expanded="${bargain.add === k}" aria-label="Add goods" title="Add goods">+</button>`
      : '';
  if (edit && (bargain.add === k || (bargain.swap !== undefined && !goods.length)))
    return more
      .map(
        (g) =>
          `<button type="button" class="u2-lot add" data-table="new" data-k="${k}" data-good="${g}" ` +
          `aria-label="Add ${esc(tableGood(g))}" title="Add ${esc(tableGood(g))}">${lotIcon(g)}</button>`,
      )
      .join('');
  return (chips.join('') || (edit ? '' : '<span class="u2-lnone">nothing</span>')) + (edit ? add : '');
}
// The other head's face with its answer as things stand, and the bar: its segments [class, percent, what stands in it], and the line of yes
function tableMeter(them, mood, segs) {
  const word = `${st.pawns[them].given} would say ${mood === 'yes' ? 'yes' : mood === 'near' ? 'no, but it is near' : 'no'}`;
  return (
    `<div class="u2-tans ${mood}"><div class="u2-tmood">${faceImg(them, 'face')}<i>${mood === 'yes' ? '✓' : mood === 'near' ? '~' : '✕'}</i></div>` +
    `<div class="u2-tmeter" role="img" aria-label="${esc(word)}" title="${esc(word)}">` +
    segs
      .map(([cls, n, inner]) =>
        cls && n <= 0.3
          ? ''
          : `<span class="${cls}" style="width:${n.toFixed(1)}%">${cls && n <= 8 ? '' : inner}</span>`,
      )
      .join('') +
    `<u style="left:${TABLE_LINE}%"></u></div></div>`
  );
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
    mood = T.no.length ? 'no' : T.lean >= -1e-9 ? 'yes' : T.lean > -1 ? 'near' : 'no';
  const marks = plus.slice(0, Math.floor(green / 14)).map((p) => tableIcon(TABLE_PART[p.k])),
    fact = (p, bad) =>
      `<button type="button" class="u2-tfact${bad ? ' bad' : ''}" data-table="say" data-say="${esc(TABLE_WORDS[p.k][bad ? 1 : 0])}" ` +
      `aria-label="${esc(TABLE_WORDS[p.k][bad ? 1 : 0])}">${bad ? '−' : '+'}${tableIcon(TABLE_PART[p.k])}</button>`;
  return (
    tableMeter(T.them, mood, [
      ['', green, marks.join('')],
      ['g', brown, goodIcon('grain')],
      ['l', lost, ''],
    ]) +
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
      `The morning gift is set aside as ${she.given}'s: the farm may not give, sell or pay with it, and it goes with her if ${he.given} dies first`,
    );
  const hung = ['dowry', 'gift'].flatMap((k) => Object.keys(T.goods[k]).filter((g) => g.startsWith('hanging/')));
  if (hung.length)
    fact(
      `${faceImg(T.woman, 'mini')}${lotIcon(hung[0])}`,
      `The hanging is ${she.given}'s own: it hangs at ${farm} and gives standing there, and goes to her daughters`,
    );
  if (bargain.edit && T.homes.length > 1)
    // where they live is part of the proposal (Kim, 27 Dec 2026): the farms they may live at, custom's first, one chosen
    x.push(
      `<span class="u2-thomes" role="group" aria-label="Where they will live">${goodIcon('wedmove')}` +
        T.homes
          .map((h) => {
            const name = esc(st.farmsteads[st.households[h].farmstead].name);
            return `<button type="button" class="u2-tfact" data-table="home" data-home="${h}" aria-pressed="${h === T.home}">${name}</button>`;
          })
          .join('') +
        '</span>',
    );
  else fact(`${goodIcon('wedmove')}${esc(farm)}`, `They will live at ${farm}`);
  for (const m of T.movers) {
    const given = (id) => st.pawns[id].given,
      kids = m.with.map(given),
      also = kids.length
        ? ` with ${kids.length > 1 ? `${kids.slice(0, -1).join(', ')} and ` : ''}${kids[kids.length - 1]}`
        : '',
      left = m.leaves === null ? '' : `. ${st.farmsteads[m.leaves].name} then passes to its next in line`;
    fact(
      `${[m.id, ...m.with].map((id) => faceImg(id, 'mini')).join('')}${actIcon('walk')}`,
      `${given(m.id)} would move to ${farm}${also}${left}`,
    );
  }
  if (T.heir !== null)
    fact(
      `${faceImg(T.heir, 'mini')}${goodIcon('heir')}!`,
      `${st.pawns[T.heir].given} is first in line for your farm, and would live at ${farm}`,
      true,
    );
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
    swap = bargain.swap !== undefined,
    place = bargain.place !== undefined,
    fresh = bargain.offer === undefined, // nothing offered yet
    K = tableKeys(T),
    edit = bargain.edit,
    changed = !!bargain.set,
    o = fresh ? null : st.offers.find((x) => x.id === bargain.offer),
    them = st.pawns[T.them],
    btn = (what, word, cls = '') => `<button type="button" class="u2-ygo ${cls}" data-table="${what}">${word}</button>`;
  const sel = edit && bargain.sel ? bargain.sel : null,
    wait = o ? `<small>${actIcon('wait')}${esc(offerTime(o))}</small>` : '<small></small>';
  return {
    top:
      `<div class="u2-thd">${faceImg(T.them, 'face')}<b>${esc(them.given)}</b></div>` +
      (swap || place
        ? `<div class="u2-tpair">${swap ? actIcon('scales') : actIcon('home')}</div>`
        : `<div class="u2-tpair" title="${esc(`${st.pawns[T.man].given} and ${st.pawns[T.woman].given}`)}">` +
          `${faceImg(T.man, 'face')}${goodIcon('married')}${faceImg(T.woman, 'face')}</div>`) +
      `<div class="u2-thd r"><b>You</b>${faceImg(me, 'face')}</div>`,
    cols:
      `<div><h4>They give</h4><div class="u2-lots">${place ? placeWork() : tableLots(T, K.they, edit)}</div></div>` +
      `<div class="r"><h4>You give</h4><div class="u2-lots">${tableLots(T, K.you, edit)}</div></div>`,
    slide: sel
      ? `${lotIcon(sel.good)}<input type="range" min="0" max="${tableMost(tableStood(T), sel.k, sel.good)}" step="1" ` +
        `value="${T.goods[sel.k][sel.good] || 0}" data-table="amount" aria-label="${esc(cap(tableGood(sel.good)))}">`
      : '',
    extra: swap ? swapExtra(T) : place ? placeExtra(T) : tableExtra(T),
    bar: swap ? swapBar(T) : place ? placeBar(T) : tableBar(T),
    say: bargain.msg
      ? `<p class="u2-msg">${esc(bargain.msg)}</p>`
      : bargain.say
        ? `<p class="u2-dwords">${esc(bargain.say)}.</p>`
        : '',
    acts: fresh
      ? '<small></small>' +
        (place ? btn('comers', 'Back') : btn('close', 'Close')) +
        (swap
          ? btn('send', 'Offer', `u2-oyes${swapReady(T) ? '' : ' off'}`)
          : btn(place ? 'send' : 'ask', place ? 'Offer' : 'Ask', `u2-oyes${place && (T.no || T.why) ? ' off' : ''}`))
      : edit
        ? wait + btn('back', 'Back') + btn('send', 'Offer', `u2-oyes${changed ? '' : ' off'}`)
        : wait + btn('no', 'No') + btn('edit', 'Change') + btn('yes', 'Yes', 'u2-oyes'),
  };
}
// The table as it stands without the changes: what bounds the slider (custom may ask more than there is)
const tableStood = (T) => {
  if (!bargain.set || bargain.swap !== undefined || bargain.place !== undefined) return T;
  const set = bargain.set;
  bargain.set = null;
  const S = tableRead() || T;
  bargain.set = set;
  return S;
};
const tableWas = {}; // each region's html as drawn, so that the slider under the finger is never replaced
// Draw the open table in the Decisions' panel, each region only where it changed; false when it is gone (the offer closed, the ask barred)
function renderTable() {
  if (bargain.comers) return renderComers();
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
    if (T)
      tableSet(
        d.k,
        d.good,
        d.good === 'grain' && bargain.swap === undefined ? Math.min(10, tableMost(T, d.k, d.good)) : 1,
      );
  },
  home: (d) => {
    bargain.set = { home: +d.home }; // another home begins from custom's goods for it (sim/terms changed)
    Object.assign(bargain, { sel: null, add: null, msg: null });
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
    const d = bargain.ask,
      T = Sim.askTable(st, played(), d.args, bargain.set);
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
    if (bargain.swap !== undefined) return swapOffer();
    if (bargain.place !== undefined) return placeOffer();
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
UI_CLICKS.openTable = (d) => {
  const o = st.offers.find((x) => x.id === +d.id);
  if (o)
    openTable({
      offer: o.id,
      ...(o.basis === 'swap' ? { swap: +o.from } : o.basis === 'place' ? { place: +o.servant } : {}),
    });
};
// ======== the fair's swaps on the table (Kim, 26 Dec 2026: "yes to all"; before, a ring at the fair's mark) ========
// From a dealer's row of the fair's panel (page/ui2occ), and from a swap offered (page/ui2offer). Each side's goods are those of its load;
// the bar is the days of food the goods are worth to the other's household, over what it gives up (sim/fair swapTable), green what it
// allows a friend. The offer is the verb offer on the basis swap, and the other answers at once.
UI_CLICKS.swapwith = (d) => openTable({ swap: +d.pawn });
const swapLots = (x) => Object.entries(x).map(([good, n]) => ({ good, n }));
const swapWord = (good, n) => {
  const lump = VB['sim/goods'].goodOf(good).lump,
    name = tableGood(good);
  return `${plural(n, lump)}${lump === name ? '' : ` of ${name}`}`;
};
// What the played pawn is offered in the open swap o: {you, they}, by good
const swapSides = (o) => {
  const of = (x) => Object.fromEntries((x.lots || [x]).map((l) => [l.good, l.n]));
  return { they: of(o.gives), you: of(o.wants) };
};
function swapRead() {
  const o = bargain.offer === undefined ? null : st.offers.find((x) => x.id === bargain.offer);
  if (bargain.offer !== undefined && !o) return null;
  const stood = o ? swapSides(o) : { you: {}, they: {} },
    now = { ...stood, ...bargain.set },
    T = Sim.swapTable(st, played(), bargain.swap, swapLots(now.you), swapLots(now.they));
  return (
    T && {
      ...T,
      before: o && bargain.set ? stood : null,
      answer: !!o && o.answers.some((a) => a.by === played() && a.yes === null),
    }
  );
}
const swapNamed = (T, k) => Object.keys(T.goods[k]).length > 0;
const swapReady = (T) => swapNamed(T, 'you') && swapNamed(T, 'they') && !T.why;
function swapBar(T) {
  if (!swapNamed(T, 'they')) return '';
  const each = TABLE_LINE / Math.max(T.asked, 1e-6), // percent a day of food
    worth = T.parts.reduce((n, p) => n + p.n, 0),
    held = Math.max(0, worth + Math.min(0, T.bond)), // ill will takes from what the goods are worth to it
    segs = [['', Math.max(0, T.bond) * each, goodIcon('people')]];
  for (const p of T.parts) segs.push(['g', worth > 0 ? (p.n / worth) * held * each : 0, lotIcon(p.good)]);
  segs.push(['l', (worth - held) * each, '']);
  let room = 100;
  for (const x of segs) {
    x[1] = Math.max(0, Math.min(room, x[1]));
    room -= x[1];
  }
  const near = T.floorOk && !T.why && worth + T.bond > 0.8 * T.asked;
  return tableMeter(T.them, T.yes ? 'yes' : near ? 'near' : 'no', segs);
}
// Beside the goods: the goodwill the swap would leave between the two, and what stands in its way
function swapExtra(T) {
  const them = st.pawns[T.them].given,
    r = Math.round(T.residual * 10) / 10,
    x = [];
  const fact = (inner, words, bad = false) =>
    x.push(
      `<button type="button" class="u2-tfact${bad ? ' bad' : ''}" data-table="say" data-say="${esc(words)}" aria-label="${esc(words)}">${inner}</button>`,
    );
  if (swapReady(T) && Math.abs(r) >= 0.05)
    fact(
      `${traitIcon('generosity')}${r > 0 ? '+' : '−'}${Math.abs(r)}`,
      r > 0
        ? `${them} would owe you goodwill worth ${r} rations`
        : `You would owe ${them} goodwill worth ${-r} rations`,
    );
  if (T.why) fact(`${actIcon('offer')}✕`, `Not as it stands: ${plainWords(T.why)}`, true);
  if (!T.floorOk) fact(`${goodIcon('grain')}✕`, `${them} keeps the grain the household needs`, true);
  if (T.warning)
    fact(
      `${faceImg(played(), 'mini')}${goodIcon('grain')}−${Math.ceil(T.warning.below)}`,
      `This leaves your household ${Math.ceil(T.warning.below)} rations short of what it needs`,
      true,
    );
  return x.join('');
}
// The swap as laid out is offered; terms named in place of an offer refuse that one first
function swapOffer() {
  const T = tableRead();
  if (!T || !swapReady(T) || (bargain.offer !== undefined && !bargain.set)) return;
  const them = st.pawns[T.them].given,
    n = st.record.length,
    lots = (k) => ({ lots: swapLots(T.goods[k]) });
  if (bargain.offer !== undefined) Sim.answer(st, played(), bargain.offer, false);
  const r = Sim.command(st, {
      actor: played(),
      verb: 'offer',
      target: T.them,
      args: { basis: 'swap', gives: lots('you'), wants: lots('they') },
      source: 'player',
    }),
    done = st.record.slice(n).some((e) => e && e.kind === 'swap');
  tableTold(r, done ? `Agreed with ${them}: the goods have changed hands` : `${them} said no`);
}
