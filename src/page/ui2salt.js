// @sys page/ui2salt: salt fetched from a far spring, planned by the player (Kim, 30 Dec 2026; sim/salttrip): one of the household chosen by
// face, under the Stores list and on the spring's own tile; until then nobody leaves for it
// The trip in a few words: the salt it brings, and the hours of walking and of boiling it takes.
const saltWords = (V) =>
  `${V.salt} salt: ${fmtWork(Math.max(1, Math.round(V.walk)), 'short')} of walking and ${fmtWork(V.boil, 'short')} of boiling, with nights at the spring`;
// Under the Stores list (page/ui2anchor): the faces of those who may go, a tap sends one the next morning; that one is away or going; nothing
// where a spring lies near or none is in reach.
function saltWay(hh) {
  const V = Sim.saltView(st, hh.id);
  if (!V) return '';
  const row = (x) =>
    `<div class="u2-sellacts u2-saltway"><span class="u2-anone">${goodIcon('salt')} Fetch salt</span>${x}</div>`;
  if (V.away !== null)
    return row(`<span class="u2-anone">${actIcon('walk')} ${esc(st.pawns[V.away].given)} is away</span>`);
  if (V.planned) return row(`<span class="u2-anone">${goodIcon('plan')} In the plan</span>`);
  if (V.why !== null || !V.goers.length || !holdsRole('household')) return '';
  return row(
    V.goers
      .map((m) => {
        const say = `Send ${st.pawns[m].given} for salt tomorrow. ${saltWords(V)}`;
        return (
          `<button type="button" class="u2-chip go" data-hud="tosalt" data-pawn="${m}" title="${esc(say)}" aria-label="${esc(say)}">` +
          `<img class="u2-aface" src="${faceOf(m)}" alt=""><span>${esc(st.pawns[m].given)}</span></button>`
        );
      })
      .join(''),
  );
}
// The acts on the spring's tile i: one for each who may go
function saltActs(hh, i, facts) {
  const V = w.deposit && w.deposit[i] === VB['world/geology'].DEPOSIT.SALT ? Sim.saltView(st, hh.id) : null;
  if (!V || V.site !== i) return [];
  if (V.planned || V.away !== null || V.why !== null) {
    const words = V.planned
      ? 'Fetching salt here is in the plan'
      : V.away !== null
        ? `${st.pawns[V.away].given} is away for salt`
        : `No salt fetched now: ${plainWords(V.why)}`;
    facts.push({
      k: 'salt',
      icon: goodIcon('salt') + actIcon(V.planned ? 'queue' : V.away !== null ? 'walk' : 'no'),
      n: '',
      label: words,
      why: `${words}.`,
    });
    return [];
  }
  facts.push({ k: 'salthow', chip: false, icon: goodIcon('salt'), why: `Fetch ${saltWords(V)}.` });
  return V.goers.map((m, k) =>
    act({ hud: 'tosalt', pawn: m }, `<img class="u2-aface" src="${faceOf(m)}" alt="">`, `Send ${st.pawns[m].given}`, {
      group: 'land',
      say: `Send ${st.pawns[m].given} for salt tomorrow`,
      go: !k,
      plan: true,
    }),
  );
}
Object.assign(UI_CLICKS, {
  tosalt: (d) => {
    sayResult(
      Sim.command(st, { actor: played(), verb: 'toSalt', target: +d.pawn, source: 'player' }),
      `${st.pawns[+d.pawn].given} sets out for salt tomorrow morning.`,
    );
    ui.aheadHTML = '';
  },
});
