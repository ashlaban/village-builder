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
const decIcon = (k) => (GOOD_PATHS[k] ? goodIcon(k) : ICON[k] || goodIcon('tile'));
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
              'sack',
              `${e.n} counted against ${who}'s share${e.plus === 'herd' ? ', and the animals led away at the move' : ''}`,
            ]
          : e.k === 'follows'
            ? ['heir', `${who} follows you at the farm`]
            : e.k === 'resents'
              ? ['people', `${who} stood first, and will hold it against you for years`]
              : e.k === 'raised'
                ? ['people', `${who} grows up with ${Sim.fullName(st.pawns[e.by])} until ${e.until}`]
                : e.k === 'taught'
                  ? [
                      'people',
                      `${who} learns ${e.craft} from ${Sim.fullName(st.pawns[e.by])}, until ${e.until} at most`,
                    ]
                  : e.k === 'pays'
                    ? ['sack', `${who} is owed ${e.n} ${e.good} a year`]
                    : e.k === 'frowned'
                      ? ['people', `${e.n} in the village hold by the custom, and will think less of you`]
                      : [null, ''];
  return words ? `<p class="u2-dwords u2-deff">${decIcon(icon)}<span>${esc(words)}.</span></p>` : '';
}
// Whom an Ask is for the hand of (its option's partner): the face, the age and the traits it is known for as icons, their words once the
// row is open (Kim, 25 Dec 2026)
function decPartner(d, open) {
  const p = d.key === 'ask' ? st.pawns[d.args.partner] : null;
  if (!p) return '';
  const known = Sim.knownFor(st, p.id),
    words = known.map((t) => t.word).join(', ');
  const shut =
    `<span class="u2-dtraits" role="img" aria-label="${esc(words)}" title="${esc(words)}">` +
    `${known.map(traitMark).join('')}</span>`;
  return (
    `<div class="u2-dwho" data-dec="row" data-id="${esc(decId(d))}">${faceImg(p.id, 'face')}<span class="u2-anum">${Math.floor(p.age)}</span>` +
    (open ? `<div class="u2-ftags">${traitTags(p.id)}</div>` : known.length ? shut : '') +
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
    `${decPartner(d, open)}<div class="u2-dpres">${pres}</div>${pre}${preview}</div>` +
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
  if (id < 0 || !needsRead('dec')) return;
  const list = Sim.decisions(st, id),
    ready = list.filter((d) => d.band === 'ready').length,
    key = `${ready}|${!u2.decp.hidden}|${JSON.stringify(decUI)}|${JSON.stringify(list.map((d) => [d.key, d.args, d.band, d.prereqs.map((p) => p.have)]))}`;
  if (!needsDraw('dec', key)) return;
  u2.dec.innerHTML = ICON.signpost + (ready ? `<span class="u2-dcount">${ready}</span>` : '');
  u2.dec.setAttribute('aria-label', ready ? `Decisions: ${ready} ready` : 'Decisions');
  u2.dec.title = 'Decisions';
  if (u2.decp.hidden) return;
  for (const d of list) if (d.band === 'ready') ui.decSeen.add(decId(d)); // one look clears their alerts (Kim, 10 Dec)
  u2.decp.innerHTML = decListHTML(list);
  // the panel spans the screen's width under the top row; its pointer at the button
  const b = u2.dec.getBoundingClientRect();
  u2.decp.style.setProperty('--px', `${Math.round(b.left + b.width / 2 - u2.decp.getBoundingClientRect().left)}px`);
}
// A tap in the list: a row opens or shuts, a prerequisite says its words, Later unfolds, Decide takes it.
function decClick(e) {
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
    const r = d
      ? Sim.command(st, { actor: played(), verb: 'choose', args: { key: d.key, args: d.args }, source: 'player' })
      : 'it is no longer open';
    decUI.msg = r === true ? { text: `${d.label}: done.` } : { text: cap(plainWords(String(r))), bad: true };
    decUI.row = null;
  }
  renderDec();
}
