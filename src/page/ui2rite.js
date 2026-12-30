// @sys page/ui2rite: the card of a rite the played household went to (Kim, 30 Dec 2026; VB-2181): who came, whom it read out, what was told,
// whom one met. An info alert, dismissable: the game is not paused by it
const RITE_CARD_DAYS = 4; // days after the rite its card may still be opened (Proposed: a game week)
const riteFace = (id, cls = '') => {
  const name = Sim.fullName(st.pawns[id]);
  return `<span class="u2-rface ${cls}" title="${esc(name)}" aria-label="${esc(name)}">${faceImg(id)}<small>${esc(st.pawns[id].given)}</small></span>`;
};
// One row of the card: its mark, its word, what it shows
const riteRow = (icon, label, body) => `<dt>${icon}<span>${label}</span></dt><dd>${body}</dd>`;
// How many came of each village, the most first
function riteVillages(r) {
  const by = new Map();
  for (const id of r.came) {
    const v = Sim.settlementIdOf(st, st.pawns[id]);
    if (v !== null) by.set(v, (by.get(v) ?? 0) + 1);
  }
  return [...by].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
}
// The faces of household hh at rite r: those who came, then its grown ones who stayed away, faded
function riteHouse(hh, r) {
  const grown = hh.members.filter((m) => st.pawns[m].died === null && VB['sim/ages'].ofAge(st, st.pawns[m])),
    came = hh.members.filter((m) => r.came.includes(m)),
    not = grown.filter((m) => !came.includes(m));
  return came.map((m) => riteFace(m)).join('') + not.map((m) => riteFace(m, 'away')).join('');
}
// The story told: whom it was about; what it did only after a tap (icons first)
function riteTold(s) {
  const open = ui.finfo === 'rite-told';
  return (
    `<button type="button" class="u2-rtold" data-hud="pinfo" data-slot="finfo" data-k="rite-told" aria-pressed="${open}" ` +
    `aria-label="${esc(`What was told of ${Sim.fullName(st.pawns[s.about])}`)}">${riteFace(s.about)}</button>` +
    (open ? `<p class="u2-ywords">${esc(`${st.pawns[s.about].given} ${s.what}`)}.</p>` : '')
  );
}
// Whom those of household hh met there for the first time: each of theirs beside each of the others
const riteMet = (hh, r) =>
  r.met.flatMap(([a, b]) => {
    const mine = hh.members.includes(a),
      theirs = hh.members.includes(b);
    return mine === theirs ? [] : [mine ? [a, b] : [b, a]];
  });
function riteCard({ hh, v, r }, key) {
  const met = riteMet(hh, r),
    pair = ([a, b], icon) => `<span class="u2-rpair">${riteFace(a)}${icon}${riteFace(b)}</span>`,
    place = r.church ? `${r.church === 'chapel' ? 'At the chapel' : 'At the church'}` : 'On the green';
  return (
    `<div class="u2-abody u2-ypanel side a0 u2-goal u2-rite"><header><h2>${actIcon('church')} The rite in ${esc(st.villages[v].name)}</h2></header>` +
    `<p class="u2-ywords">${place}, led by ${esc(Sim.fullName(st.pawns[r.by]))}</p><dl>` +
    riteRow(
      goodIcon('people'),
      `Came <b>${r.came.length}</b>`,
      `<div class="u2-rvill">${riteVillages(r)
        .map(([id, n]) => `<span>${esc(st.villages[id].name)} <b>${n}</b></span>`)
        .join('')}</div>`,
    ) +
    riteRow(actIcon('home'), 'Yours', riteHouse(hh, r)) +
    (r.read.length
      ? riteRow(goodIcon('married'), 'To marry', r.read.map((p) => pair(p, goodIcon('married'))).join(''))
      : '') +
    (r.said.length ? riteRow(goodIcon('story'), 'Told of', r.said.map(riteTold).join('')) : '') +
    (met.length ? riteRow(goodIcon('friend'), 'Met', met.map((p) => pair(p, '')).join('')) : '') +
    `</dl><button type="button" class="u2-ygo" data-hud="alertGone" data-k="${esc(key)}" aria-label="Dismiss">Dismiss</button></div>`
  );
}
const riteKey = ({ v, r }) => `${v}-${Math.floor(r.t / Sim.DAY)}`;
conditionAlert('rite', {
  level: 'info',
  dismissable: true,
  // the last rite one of the played household was at, wherever it was held
  check: () => {
    const { hh } = playedHouse();
    if (!hh) return null;
    const at = st.villages
      .filter((v) => v.lastRite && st.t - v.lastRite.t < RITE_CARD_DAYS * Sim.DAY)
      .filter((v) => hh.members.some((m) => v.lastRite.came.includes(m)))
      .sort((a, b) => b.lastRite.t - a.lastRite.t)[0];
    return at ? { hh, v: at.id, r: at.lastRite } : null;
  },
  key: riteKey,
  look: (x) => ({
    icon: actIcon('church'),
    n: '',
    line: `The rite in ${st.villages[x.v].name}: ${plural(x.r.came.length, 'person', 'people')} came`,
    panel: riteCard(x, `rite-${riteKey(x)}`),
  }),
});
