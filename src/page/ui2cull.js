// @sys page/ui2cull: the Cull act on the house's ring (Kim, 12 Dec 2026): which animals go to slaughter, at any time of the year, with the hay they eat
// ======== the cull: the head chooses the animals that go, and plans their slaughter ========
// Cull stands in the Animals group of the house's ring for the head of a household with animals. Its tap turns the house's panel into
// the cull's: a row a kind of animal (its icon, how many, the hay one eats a winter, how many go), and the chips of the hay in store,
// the hay the herd kept eats this winter (red when the store is short), the young the kept cows and ewes bring in spring, and the hay
// the herd eats next winter with them. "Plan the cull" is the head's verb cull with the animals chosen (sim/byre), and the task cull at
// the house, whose steps are their slaughters. Kim, 12 Dec: culling is allowed any time; the hay alert warns before the winter.
// The kinds of animal by row, in the order shown: the icon, the label.
const CULL_KINDS = {
  cow: ['cow', 'Cows'],
  heifer: ['cow', 'Heifers'],
  ox: ['cow', 'Oxen'],
  bull: ['cow', 'Bulls'],
  steer: ['cow', 'Steers'],
  calf: ['calf', 'Calves'],
  ewe: ['sheep', 'Ewes'],
  ram: ['sheep', 'Rams'],
  lamb: ['lamb', 'Lambs'],
};
// The household's animals by kind: [{kind, n (all of them), lean (marked by the short hay, which cannot be kept), marked (marked
// otherwise), hay (one's a stall day), refs (the cattle, least valuable first)}], in CULL_KINDS' order.
function cullRows(hh) {
  const all = VB['sim/byre'].animals(st, hh, true),
    by = new Map();
  for (const a of all) {
    const k = a.head ? a.head.kind : a.sheep;
    if (!by.has(k)) by.set(k, { kind: k, n: 0, lean: 0, marked: 0, hay: a.hay, refs: [] });
    const r = by.get(k);
    r.n += a.n;
    if (a.head) r.refs.push({ herd: a.herd.id, head: a.head.id });
  }
  for (const id of hh.herds) {
    const herd = st.herds[id];
    for (const e of herd.cull) {
      const k = herd.species === 'cattle' ? (herd.head.find((h) => h.id === e.head) || {}).kind : e.sheep,
        r = by.get(k);
      if (r) r[e.lean ? 'lean' : 'marked'] += 'sheep' in e ? e.lot : 1;
    }
  }
  return Object.keys(CULL_KINDS)
    .filter((k) => by.has(k))
    .map((k) => by.get(k));
}
// Whether the played pawn chooses the cull of its household: its head, with animals.
const cullable = (hh) => !!hh && hh.holder === st.player.pawn && hh.herds.length > 0 && cullRows(hh).length > 0;
// How many of a row go: the player's choice while the panel is open, else what is marked now; never fewer than the short hay sends.
const cullCut = (r) =>
  Math.max(r.lean, Math.min(r.n, ui.cull && r.kind in ui.cull.cut ? ui.cull.cut[r.kind] : r.lean + r.marked));
// The stall days of the winter to come, or of this one still to come while the herd is in the byre.
function cullStallDays() {
  const H = VB['sim/rules'].HERD,
    doy = Sim.cal(st.t).doy,
    [from, until] = H.stall;
  return doy >= from ? Sim.YEAR_DAYS - 1 - doy + until : doy < until ? until - 1 - doy : H.stallDays;
}
// The Cull act of the house's ring, or null.
function cullAct(hh) {
  if (!cullable(hh)) return null;
  return act({ hud: 'cull' }, actIcon(KIND_ICON.slaughter || 'sack'), 'Cull', {
    group: 'beasts',
    say: 'Cull: choose the animals that go to slaughter',
  });
}
// The house's panel as the cull's while it is open: {name, body, facts}, or null.
function cullView(hh) {
  if (!ui.cull || !cullable(hh)) return null;
  const H = VB['sim/rules'].HERD,
    rows = cullRows(hh),
    days = cullStallDays(),
    kept = (k) => rows.filter((r) => r.kind === k).reduce((t, r) => t + r.n - cullCut(r), 0),
    need = rows.reduce((t, r) => t + (r.n - cullCut(r)) * r.hay, 0),
    calves = kept('cow') * H.calve * (1 - H.calfDeath),
    lambs = kept('ewe') * H.lamb * (1 + H.twins) * (1 - H.lambDeath),
    next = need * H.stallDays + calves * H.hay.calf * H.stallDays + lambs * H.hay.lamb * H.stallDays,
    store = Math.round(Sim.supplyOutlook(st, hh.id).hay.parts.store),
    winter = Math.round(need * days),
    cut = rows.reduce((t, r) => t + cullCut(r), 0),
    now = rows.reduce((t, r) => t + r.lean + r.marked, 0),
    changed = rows.some((r) => cullCut(r) !== r.lean + r.marked),
    planned = (planNow() || { tasks: [] }).tasks.some((t) => t.kind === 'cull');
  let li = '';
  for (const r of rows) {
    const [icon, label] = CULL_KINDS[r.kind],
      c = cullCut(r),
      hay = Math.round(r.hay * days * 10) / 10,
      step = (d, sign, off) =>
        `<button type="button" class="u2-chip u2-cstep" data-hud="cullstep" data-kind="${r.kind}" data-d="${d}"` +
        `${off ? ' disabled' : ''} aria-label="${d > 0 ? 'One more goes' : 'One fewer goes'}: ${label.toLowerCase()}">${sign}</button>`,
      ctl =
        r.n > 1
          ? `${step(-1, '−', c <= r.lean)}<b class="${c ? 'o-1' : 'o0'}">${c}</b>${step(1, '+', c >= r.n)}`
          : `<button type="button" class="u2-chip u2-ckeep${c ? ' gone' : ''}" data-hud="cullstep" data-kind="${r.kind}" ` +
            `data-d="${c ? -1 : 1}"${r.lean ? ' disabled' : ''} aria-pressed="${c > 0}">${c ? 'Cull' : 'Keep'}</button>`;
    li +=
      `<li class="${c && c === r.n ? 'gone' : ''}"><span class="u2-aico">${goodIcon(icon)}</span>` +
      `<span>${label}<small> \xd7${r.n}</small></span>` +
      `<span class="u2-anum" title="Hay one eats a winter">${hay}${goodIcon('hay')}</span><span class="u2-cctl">${ctl}</span></li>`;
  }
  const facts = [
    {
      k: 'store',
      icon: goodIcon('hay'),
      n: String(store),
      label: 'Hay in store',
      why: `${store} hay in store.`,
    },
    {
      k: 'winter',
      icon: goodIcon('cold') + goodIcon('hay'),
      n: String(winter),
      cls: winter > store ? 'v2' : '',
      label: 'Hay the herd kept eats this winter',
      why:
        `The animals kept eat ${winter} hay this winter, ${plural(Math.round(days), 'day')} in the byre` +
        (winter > store ? `: ${winter - store} more than is in store.` : '.'),
    },
    {
      k: 'young',
      icon: goodIcon('child') + goodIcon('calf'),
      n: `+${Math.round(calves + lambs)}`,
      label: 'Young in spring',
      why:
        `In spring the cows kept bring about ${plural(Math.round(calves), 'calf', 'calves')} and the ewes about ` +
        `${plural(Math.round(lambs), 'lamb')}; next winter they eat ${Math.round(next - need * H.stallDays)} hay more.`,
    },
    {
      k: 'next',
      icon: actIcon('wait') + goodIcon('hay'),
      n: String(Math.round(next)),
      label: 'Hay the herd eats next winter, with the young',
      why: `Next winter the herd kept and its young eat about ${Math.round(next)} hay.`,
    },
  ];
  const go =
    changed || (cut > 0 && !planned)
      ? `<div class="u2-row2"><button type="button" class="u2-chip go" data-hud="cullplan">${actIcon('plus')}` +
        `${cut ? `Plan the cull <b>${cut}</b>` : 'Keep all'}</button></div>`
      : now && planned
        ? `<div class="u2-row2"><span class="u2-fact" title="The cull is in the plan">${actIcon('queue')}<b>${now}</b></span></div>`
        : '';
  return { name: 'Cull', body: `<ul class="u2-alist u2-astore u2-cull">${li}</ul>${go}`, facts };
}
// A tap of + or − (or Keep / Cull) on a row: one more or one fewer of the kind goes.
function cullStep(kind, d) {
  const { hh } = playedHouse(),
    r = hh && cullRows(hh).find((x) => x.kind === kind);
  if (!r || !ui.cull) return;
  ui.cull.cut[kind] = Math.max(r.lean, Math.min(r.n, cullCut(r) + d));
}
// "Plan the cull": the head's verb cull with the animals chosen beyond those the short hay sends (the least valuable of a kind of
// cattle first, as the count takes them), then the task cull at the house while anything is marked and none is planned.
function cullPlan() {
  const { hh, f } = playedHouse();
  if (!hh || !ui.cull) return;
  const animals = [];
  for (const r of cullRows(hh)) {
    let k = cullCut(r) - r.lean;
    if (k <= 0) continue;
    if (r.refs.length) {
      const lean = new Set(),
        herds = hh.herds.map((id) => st.herds[id]);
      for (const herd of herds) for (const e of herd.cull) if (e.lean && e.head !== undefined) lean.add(e.head);
      for (const ref of r.refs) if (k > 0 && !lean.has(ref.head)) (animals.push(ref), k--);
    } else {
      const herd = hh.herds.map((id) => st.herds[id]).find((x) => x.species === 'sheep');
      for (; k > 0; k--) animals.push({ herd: herd.id, sheep: r.kind });
    }
  }
  const r = Sim.command(st, {
    actor: st.player.pawn,
    verb: 'cull',
    target: hh.id,
    args: { animals },
    source: 'player',
  });
  if (r !== true) return sayResult(r, '');
  ui.cull.cut = {};
  const P = planNow();
  if (animals.length && P && !P.tasks.some((t) => t.kind === 'cull'))
    return sayResult(
      playerPlan('add', { cull: f.house }),
      `Added to the plan: the cull, ${plural(animals.length, 'animal')}.`,
    );
  sayResult(
    true,
    animals.length ? `The cull is chosen: ${plural(animals.length, 'animal')}.` : 'Every animal is kept.',
  );
}
