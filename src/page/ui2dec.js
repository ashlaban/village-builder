// @sys page/ui2dec: the Decisions button in the top row, right after the calendar, and the list it unfolds (Kim, 6 Dec, mock E1; VB-2177)
// ======== the Decisions (docs/plans/decisions.md section 3) ========
// The button is always there while a pawn is played, its count the Decisions ready now; a tap unfolds the list under it, in three
// bands: Ready (each with Decide), Close (its prerequisites as icons, met filled, unmet hollow, each a tap from its words), and Later
// and Any time, folded. A tap on a row shows what it would bring (its kind's preview, when it gives one) and its prerequisites in words. All of it
// reads Sim.decisions (sim/decisions) and acts through Sim.command, the verb `choose`, as any pawn's head would.
const DEC_BANDS = [
  ['ready', 'Ready'],
  ['close', 'Close'],
  ['later', 'Later'],
  ['any', 'Any time'], // the standing kinds, open with no occasion of their own (the heir named): never counted nor told
];
// the page's own state of the list, never saved: the row open (its key and options), the prerequisite whose words are shown, Later and
// Any time unfolded, and the answer to the last Decide
const decUI = { row: null, pre: null, later: false, any: false, msg: null };
// a prerequisite's icon: its own good's if the page draws one, else its sort's
const DEC_SORT_ICON = { material: 'timber', place: 'field', social: 'people', position: 'heir' };
const decPreIcon = (p) => goodIcon(GOOD_PATHS[p.k] ? p.k : DEC_SORT_ICON[p.sort] || 'tile');
const decIcon = (k) => (GOOD_PATHS[k] ? goodIcon(k) : ICON[k] || (ACT_PATHS[k] ? actIcon(k) : goodIcon('tile')));
const decId = (d) => `${d.key}:${JSON.stringify(d.args)}`;
const decWords = (p) =>
  `${cap(p.k)}: ${p.met ? 'met' : 'not yet'}${p.need > 1 || p.unit ? `, ${p.have} of ${p.need}${p.unit ? ` ${p.unit}` : ''}` : ''}`;
// What a Decision taken would bring (sim/decisions Effect), in the page's words: one line an effect, its good's icon before it
function decEffect(e) {
  const who = Sim.fullName(st.pawns[e.pawn]);
  const [icon, words] =
    e.k === 'granted'
      ? ['land', `${who} is granted the ${e.place}, held under the home farm`]
      : e.k === 'given'
        ? [
            e.good,
            `${who} is given ${e.n} ${e.good}${e.due ? ` of ${e.due} due (what cannot be spared is not owed)` : ''}`,
          ]
        : e.k === 'counted'
          ? [
              'grain',
              `${e.n} counted against ${who}'s share${e.plus === 'herd' ? ', and the animals led away at the move' : ''}`,
            ]
          : e.k === 'follows'
            ? ['heir', `${who} follows you at the farm`]
            : e.k === 'resents'
              ? ['people', `${who} stood first, and will hold it against you for years`]
              : e.k === 'branches'
                ? [
                    'legacy',
                    `${who} leads a dynasty of its own${e.n ? `, with ${plural(e.n, 'descendant')}` : ''}. ` +
                      `It begins with ${statusN(e.legacy)} legacy, and the old one loses none`,
                  ]
                : e.k === 'raised'
                  ? ['people', `${who} grows up with ${Sim.fullName(st.pawns[e.by])} until ${e.until}`]
                  : e.k === 'taught'
                    ? [
                        'people',
                        `${who} learns ${e.craft} from ${Sim.fullName(st.pawns[e.by])}, and could be ${e.word} by ${e.until}`,
                      ]
                    : e.k === 'pays'
                      ? [
                          'grain',
                          `${who} ${e.once ? `is owed ${e.n} more ${e.good} for the year begun` : `is owed ${e.n} ${e.good} a year`}`,
                        ]
                      : e.k === 'trip'
                        ? [null, ''] // told in icons under the title, before Decide (decTrip)
                        : e.k === 'preaches'
                          ? [
                              'church',
                              `${who} speaks for it at every gathering for ${e.years} years, and lives by it. ` +
                                'Those who hear it come nearer to it, and a parish won over may part',
                            ]
                          : e.k === 'frowned'
                            ? ['people', `${e.n} in the village hold by the custom, and will think less of you`]
                            : [null, ''];
  return words ? `<p class="u2-dwords u2-deff">${decIcon(icon)}<span>${esc(words)}.</span></p>` : '';
}
// Whom a Decision is about, as faces: an Ask's partner with its age and the traits it is known for as icons, their words once the row is
// open; a child sent away and the one it goes to, with what it could come home with: the craft's word, the values it grows toward (Kim,
// 25 Dec 2026)
// A face in a row: a tap opens that pawn's own panel (Kim, 27 Dec 2026)
const decFace = (id) =>
  `<button type="button" class="u2-dface" data-hud="faceof" data-pawn="${id}" aria-label="${esc(Sim.fullName(st.pawns[id]))}">` +
  `${faceImg(id, 'face') || actIcon('me')}</button>`;
function decPartner(d, open) {
  const p = d.key === 'ask' ? st.pawns[d.args.partner] : null;
  if (d.key === 'send' || d.key === 'callHome') return decChild(d, open);
  if (d.key === 'grant' || d.key === 'keepHome')
    return decWho(
      d,
      `${decFace(d.args.to)}<span class="u2-anum">${Math.floor(st.pawns[d.args.to].age)}</span>`,
      [],
      open,
    );
  if (!p) return '';
  // for a child of the house, the child first and the one asked for after it
  const child = d.args.for === played() ? '' : `${decFace(d.args.for)}${goodIcon('courting')}`;
  return decWho(
    d,
    `${child}${decFace(p.id)}<span class="u2-anum">${Math.floor(p.age)}</span>`,
    Sim.knownFor(st, p.id),
    open,
  );
}
const decWho = (d, faces, marks, open) => {
  const words = marks.map((t) => t.word).join(', '),
    shut =
      `<span class="u2-dtraits" role="img" aria-label="${esc(words)}" title="${esc(words)}">` +
      `${marks.map(traitMark).join('')}</span>`,
    tags = `<div class="u2-ftags">${faceTags(marks.map((t) => [traitMark(t), t.word, '']))}</div>`;
  return (
    `<div class="u2-dwho" data-dec="row" data-id="${esc(decId(d))}">${faces}` +
    (marks.length ? (open ? tags : shut) : '') +
    '</div>'
  );
};
function decChild(d, open) {
  const k = d.args.to,
    e = (d.preview || []).find((x) => x.k === 'taught'),
    raised = (d.preview || []).find((x) => x.k === 'raised'),
    away = Sim.fosterOf(st, k),
    by = e ? e.by : raised ? raised.by : away ? (away.teacher ?? st.households[away.house].holder) : null;
  return decWho(
    d,
    `${decFace(k)}<span class="u2-anum">${Math.floor(st.pawns[k].age)}</span>` +
      (by === null ? '' : `<span class="u2-dto">${d.key === 'send' ? '→' : '←'}</span>${decFace(by)}`) +
      (e ? `<span class="u2-anum">${esc(e.word)}</span>` : ''),
    raised ? raised.marks : [],
    open,
  );
}
// What a Decision's journey costs, seen before it is taken: the walk there and back, the food eaten on the way, the grain paid, and what
// it brings
function decTrip(d) {
  const T = (d.preview || []).find((e) => e.k === 'trip');
  if (!T) return '';
  const got = d.preview.find((e) => e.k === 'given'),
    fact = (icon, val, say) => `<span title="${esc(say)}" aria-label="${esc(say)}">${icon}${val}</span>`,
    walk = fmtWork(Math.max(1, Math.round(T.hours)), 'short');
  return (
    '<div class="u2-sellcost u2-dtrip">' +
    fact(actIcon('clock'), walk, `${walk} of walking, there and back`) +
    fact(goodIcon('meals'), `−${Math.round(T.food)}`, `${Math.round(T.food)} rations eaten on the way`) +
    fact(goodIcon('grain'), `−${Math.round(T.pay)}`, `${Math.round(T.pay)} rations of grain to pay`) +
    (got ? fact(goodIcon(got.good), `+${got.n}`, `Brings ${got.n} of ${got.good.split('/').pop()}`) : '') +
    '</div>'
  );
}
function decRow(d) {
  const id = decId(d),
    open = decUI.row === id,
    // a standing kind's row says nothing of its conditions: they hold, or it is not under Any time
    pres = (d.band === 'any' ? [] : d.prereqs)
      .map(
        (p, i) =>
          `<button type="button" class="u2-dpre${p.met ? '' : ' no'}" data-dec="pre" data-id="${esc(id)}" data-i="${i}" ` +
          `aria-pressed="${open && decUI.pre === i}" aria-label="${esc(decWords(p))}" title="${esc(decWords(p))}">` +
          `${decPreIcon(p)}</button>`,
      )
      .join('');
  const pre =
      open && decUI.pre !== null && d.prereqs[decUI.pre]
        ? `<p class="u2-dwords">${esc(decWords(d.prereqs[decUI.pre]))}.</p>`
        : '',
    preview = open && Array.isArray(d.preview) ? d.preview.map(decEffect).join('') : '';
  return (
    `<div class="u2-drow${open ? ' open' : ''}"><button type="button" class="u2-dic${d.band === 'ready' ? ' ready' : ''}" ` +
    `data-dec="row" data-id="${esc(id)}" aria-expanded="${open}" aria-label="${esc(d.title || d.label)}">${decIcon(d.icon)}</button>` +
    `<div class="u2-dtxt"><b data-dec="row" data-id="${esc(id)}">${esc(d.title || d.label)}</b>` +
    `${decPartner(d, open)}${decTrip(d)}<div class="u2-dpres">${pres}</div>${pre}${preview}</div>` +
    (d.band === 'ready' || d.band === 'any'
      ? `<button type="button" class="u2-dgo" data-dec="take" data-id="${esc(id)}">Decide</button>`
      : '') +
    '</div>'
  );
}
function decListHTML(list) {
  if (!list.length) return `<p class="u2-dnone">${goodIcon('people')}<span>No Decisions open</span></p>`;
  let h = decUI.msg ? `<p class="u2-msg${decUI.msg.bad ? '' : ' ok'}">${esc(decUI.msg.text)}</p>` : '';
  for (const [band, name] of DEC_BANDS) {
    const rows = list.filter((d) => d.band === band);
    if (!rows.length) continue;
    if (band === 'later' || band === 'any') {
      const shown = decUI[band] || rows.some((d) => decId(d) === decUI.row); // one opened from elsewhere is shown
      h +=
        `<button type="button" class="u2-dfold" data-dec="${band}" aria-expanded="${shown}">${shown ? '▾' : '▸'} ${name} ` +
        `<span class="u2-dn">${rows.length}</span></button>` +
        (shown ? rows.map(decRow).join('') : '');
    } else h += `<h4>${name}</h4>` + rows.map(decRow).join('');
  }
  return h;
}
// While a pawn is played: the count on the button, and the list while it is unfolded; read again per quarter game hour or player act
// (page/ui2kit needsRead), written only when they change.
function renderDec() {
  const id = played();
  u2.decwrap.hidden = id < 0;
  if (bargain && u2.decp.hidden) {
    bargain = null; // folded away: the table is closed (page/ui2table)
    redraw('dec');
  }
  if (id < 0 || !needsRead('dec', u2.decp.hidden)) return;
  if (bargain) return void drawTable(); // the bargaining table stands where the list would
  const list = decisionsNow(id),
    ready = list.filter((d) => d.band === 'ready').length,
    key = `${ready}|${!u2.decp.hidden}|${JSON.stringify(decUI)}|${JSON.stringify(list.map((d) => [d.key, d.args, d.band, d.prereqs.map((p) => p.have)]))}`;
  if (!needsDraw('dec', key)) return;
  u2.dec.innerHTML = ICON.signpost + (ready ? `<span class="u2-dcount">${ready}</span>` : '');
  u2.dec.setAttribute('aria-label', ready ? `Decisions: ${ready} ready` : 'Decisions');
  u2.dec.title = 'Decisions';
  if (u2.decp.hidden) return;
  for (const d of list) if (d.band === 'ready') ui.decSeen.add(decId(d)); // one look clears their alerts (Kim, 10 Dec)
  const at = u2.decp.firstElementChild?.scrollTop ?? 0;
  writeHTML(u2.decp, `<div class="u2-dlist">${decListHTML(list)}</div>`);
  u2.decp.firstElementChild.scrollTop = at; // the list stays where it was scrolled to
  // the panel spans the screen's width under the top row; its pointer at the button
  const b = u2.dec.getBoundingClientRect();
  u2.decp.style.setProperty('--px', `${Math.round(b.left + b.width / 2 - u2.decp.getBoundingClientRect().left)}px`);
}
// The words of the Decision the pawn has just taken, as its life keeps them ("Asked Olof to take in Signe"), or ''.
function decTaken(id) {
  const ev = st.record.findLast((e) => e && e.kind === 'decided' && e.pawn === id);
  return ev && ev.t === st.t && ev.text ? `${ev.text}.` : '';
}
// A tap in the list: a row opens or shuts, a prerequisite says its words, Later unfolds, Decide takes it.
function decClick(e) {
  if (st && tableClick(e)) return;
  if (e.target.closest('[data-hud]')) return; // a face: its pawn's panel (page/ui2hud faceof)
  const b = e.target.closest('[data-dec]');
  if (!b || !st) return;
  const what = b.dataset.dec,
    id = b.dataset.id;
  if (what === 'row') {
    decUI.row = decUI.row === id ? null : id;
    decUI.pre = null;
  } else if (what === 'pre') {
    const i = +b.dataset.i;
    decUI.pre = decUI.row === id && decUI.pre === i ? null : i;
    decUI.row = id;
  } else if (what === 'later' || what === 'any') {
    const open = b.getAttribute('aria-expanded') !== 'true';
    decUI[what] = open;
    if (!open) decUI.row = null;
  } else if (what === 'take') {
    const d = Sim.decisions(st, played()).find((x) => decId(x) === id);
    if (d && d.key === 'ask' && Sim.askTable(st, played(), d.args)) return void openTable({ ask: d });
    const r = d
      ? Sim.command(st, { actor: played(), verb: 'choose', args: { key: d.key, args: d.args }, source: 'player' })
      : 'it is no longer open';
    decUI.msg =
      r === true
        ? { text: decTaken(played()) || `${d.label}: done.` }
        : { text: cap(plainWords(String(r))), bad: true };
    decUI.row = null;
  }
  renderDec();
}
