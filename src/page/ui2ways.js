// @sys page/ui2ways: the faith's panel and the culture's (Kim, 28 Dec 2026), in the pawn panel's look, behind one button beside the portrait
// ======== what the people believe, and how they live (Kim) ========
// One button opens one panel in the place of the pawn's (page/ui2pawn), and its header turns it from the faith to the culture and back.
// Both are read where the played pawn lives: its parish's teaching (sim/faith), its village's customs (sim/customs). ui.ways: the one
// shown; ui.wtab: each one's open tab; ui.finfo: the value whose reckoning is open, as on the pawn's panel, of which one is open at a time.
/** @type {Record<string, {say: string, icon: () => string, title: (v: number) => string, sub: (v: number) => string,
 *   tabs: [string, () => string, string, (v: number, id: number) => string][]}>} */
const WAYS = {
  faith: {
    say: 'Faith',
    icon: () => actIcon('church'),
    title: () => st.faiths?.[st.pawns[played()].faith ?? 0]?.name ?? 'The common faith',
    sub: (v) => waysPlace(actIcon('church'), `Parish of ${waysName(waysSeat(v))}`),
    tabs: [
      ['beliefs', () => goodIcon('story'), 'Beliefs', waysBeliefs],
      ['meet', () => actIcon('clock'), 'Gatherings', waysMeet],
      ['parishes', () => goodIcon('people'), 'Parishes', waysParishes],
    ],
  },
  culture: {
    say: 'Culture',
    icon: () => ICON.customs,
    title: (v) => `${VB['sim/customs'].cultureAt(st, v)?.name ?? 'No'} culture`,
    sub: (v) => waysPlace(actIcon('village'), waysName(v)),
    tabs: [
      ['customs', () => ICON.customs, 'Customs', waysCustoms],
      ['villages', () => actIcon('village'), 'Villages', waysVillages],
    ],
  },
};
const waysName = (v) => esc(st.villages[v].name);
const waysPlace = (icon, name) => `<span class="u2-abond">${icon}<small>${name}</small></span>`;
const waysPct = (x) => `${Math.round(100 * x)}%`;
// The village whose people keep the rites of village v's parish; its own before the first season has settled any
const waysSeat = (v) => st.villages[v].seat ?? v;
const waysLabel = (name, words) => `<b>${name}</b><small>${words}</small>`;
const waysNote = (text) => `<p class="u2-wnote">${text}</p>`;
// The faith's beliefs: what the parish teaches of each and how strictly, beside what the played pawn holds and the other parishes teach
function waysBeliefs(v, id) {
  const F = VB['sim/faith'],
    taught = F.teachings(st, v);
  if (!taught.length) return waysNote('The parish settles what it teaches as the season turns.');
  const all = waysAllParishes()
      .filter((p) => p.faith === waysFaith(v))
      .map((p) => p.teaching),
    [loose, strict] = F.FAITH.strict,
    rows = taught.map((b, k) =>
      faceRow(
        traitIcon(b.bent),
        waysLabel(b.label, b.word),
        faceBar(100 * b.x, ''),
        faceVal(`way-${b.key}`, waysPct(b.x), '', [
          [actIcon('church'), 'Your parish', waysPct(b.x), 'sum'],
          [actIcon('me'), 'You', waysPct(st.pawns[id].creed?.[k] ?? b.x)],
          [
            goodIcon('people'),
            st.faiths.length > 1 ? 'All of its faith' : 'All parishes',
            waysPct(all.reduce((s, t) => s + t[k], 0) / all.length),
          ],
        ]),
      ),
    ),
    preachers = Sim.preachersAt(st, v).map((p) =>
      faceRow(
        decFace(p.id),
        waysLabel(esc(Sim.fullName(st.pawns[p.id])), `Preaches: ${esc(p.word.toLowerCase())}`),
        '<span></span>',
        `<b>${Math.ceil(p.left / Sim.DAY)}d</b>`,
      ),
    ),
    open = taught.find((b) => ui.finfo === `way-${b.key}`);
  return (
    faceList([...rows, ...preachers], 'ways') +
    (open ? waysNote(`${open.about} Loosely held under ${waysPct(loose)}, strictly from ${waysPct(strict)}.`) : '')
  );
}
// The faith the people of village v keep (sim/faith)
const waysFaith = (v) => VB['sim/faith'].faithAt(st, v);
// The parishes, each by the village whose people keep its rites: the villages in it and what it teaches
const waysAllParishes = () => {
  const by = new Map();
  for (const v of st.villages) {
    if (!v.teaching) continue;
    const seat = waysSeat(v.id);
    if (!by.has(seat)) {
      const { teaching = v.teaching, apart = 0 } = st.villages[seat];
      by.set(seat, { seat, faith: waysFaith(seat), teaching, apart, villages: [] });
    }
    by.get(seat).villages.push(v.id);
  }
  return [...by.values()];
};
function waysTable(heads, rows) {
  return (
    `<table class="u2-isletab u2-wtab"><tr><th></th>${heads.map((h) => `<th>${h}</th>`).join('')}</tr>` +
    `${rows.map((cells) => `<tr>${cells.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`
  );
}
// a village's or a parish's name in a table, the played pawn's own marked and first
const waysWho = (v, mine, more = '') =>
  `${waysName(v)}${mine ? yoursMark() : ''}${more ? `<small>${more}</small>` : ''}`;
function waysParishes(v) {
  const mine = waysSeat(v),
    faith = waysFaith(v),
    all = waysAllParishes().sort(
      (a, b) =>
        +(b.seat === mine) - +(a.seat === mine) ||
        +(b.faith === faith) - +(a.faith === faith) ||
        a.faith - b.faith ||
        b.villages.length - a.villages.length,
    ),
    own = st.faiths?.[faith],
    // a parish's other villages; where there is more than one faith, whose it is; and that it is drifting from its own
    more = (p) =>
      [
        p.villages
          .filter((x) => x !== p.seat)
          .map(waysName)
          .join(', '),
        st.faiths.length > 1 ? esc(st.faiths[p.faith].name) : '',
        p.apart ? 'drifting away' : '',
      ]
        .filter(Boolean)
        .join(' · ');
  if (!all.length) return waysNote('The parishes settle what they teach as the season turns.');
  const led = own?.by === undefined ? '' : `, led by ${esc(Sim.fullName(st.pawns[own.by]))}`,
    parted =
      own && own.from !== null
        ? waysNote(
            `Parted from ${esc(st.faiths[own.from].name.replace(/^The/, 'the'))} in year ${Sim.cal(own.since).year}${led}.`,
          )
        : '';
  return (
    parted +
    waysTable(
      VB['sim/faith'].BELIEFS.map((b) => `<span title="${b.label}">${traitIcon(b.bent)}</span>`),
      all.map((p) => [waysWho(p.seat, p.seat === mine, more(p)), ...p.teaching.map(waysPct)]),
    )
  );
}
// Where and when the village next gathers: the week's evening, and the season's rite where its parish keeps it
function waysMeet(v) {
  const rows = VB['sim/venues']
      .gatheringsAhead(st, v)
      .map((g) =>
        faceRow(
          g.church ? actIcon(g.church) : actIcon('village'),
          waysLabel(
            g.kind === 'rite' ? 'The season’s rite' : 'The village evening',
            `${g.church ? 'At the church of' : 'On the green of'} ${waysName(g.village)}${g.rest ? '; work rests' : ''}`,
          ),
          '<span></span>',
          `<b>${g.days === 0 ? 'today' : `${g.days}d`}</b>`,
        ),
      ),
    { hh } = playedHouse(),
    hours = hh ? Math.round(VB['sim/holytime'].setAside(st, hh.id)) : 0;
  if (hours > 0)
    rows.push(
      faceRow(
        actIcon('queue'),
        waysLabel('Your household’s hours', 'Set aside in its plan, to the season’s end'),
        '<span></span>',
        `<b>${hours}h</b>`,
      ),
    );
  const C = VB['sim/customs'],
    bound = C.churchRule(st, v) === 'bound';
  rows.push(
    faceRow(
      actIcon('vok'),
      waysLabel(
        bound ? 'Going is a duty' : 'Going is free',
        bound ? 'Who keeps everyone home is thought less of' : 'Each comes as it wishes',
      ),
      '<span></span>',
      waysPropose(v, bound ? 'free' : 'bound'),
    ),
  );
  return faceList(rows, 'ways');
}
// The played head's word to the yearly meeting on going to the rite: its proposal of the year, or the button to make it
function waysPropose(v, rule) {
  const id = played(),
    plan = st.plans.villages.get(v),
    mine = plan?.proposed?.find((x) => x.by === id && x.year === Sim.cal(st.t).year);
  if (mine) return mine.what === 'churchgoing' ? '<b>proposed</b>' : '';
  if (VB['sim/commands'].refusal(st, waysAsk(v, rule))) return '';
  const say = rule === 'bound' ? 'Propose a duty' : 'Propose to free it';
  return `<button type="button" class="u2-btn u2-wask" data-hud="waysask" data-v="${v}" data-rule="${rule}">${say}</button>`;
}
const waysAsk = (v, rule) => ({
  actor: played(),
  verb: 'propose',
  target: v,
  args: { what: 'churchgoing', rule },
  source: 'player',
});
// The customs in force in the village, those the fewest of its grown people would choose first: they are the nearest to changing. A tap
// on the share unfolds what each option has; the village's own custom, unlike the culture's, is marked.
function waysCustoms(v, id) {
  const C = VB['sim/customs'],
    culture = C.cultureAt(st, v),
    grown = VB['sim/records'].membersOf(st, v).filter((p) => p.att && VB['sim/ages'].ofAge(st, p)),
    first = (p, k) => {
      let best = 0;
      for (let j = 1; j < C.DIMS[k].opts.length; j++) if (p.att[C.OFF[k] + j] > p.att[C.OFF[k] + best]) best = j;
      return best;
    };
  if (!culture || !grown.length) return '';
  const rows = C.DIMS.map((d, k) => {
    const n = d.opts.map(() => 0);
    for (const p of grown) n[first(p, k)]++;
    const law = C.inForceAt(st, k, v),
      own = law !== culture.customs[k],
      share = n[law] / grown.length,
      mine = st.pawns[id].att ? first(st.pawns[id], k) : -1;
    return {
      share,
      html: faceRow(
        actIcon(own ? 'village' : 'vok'),
        waysLabel(esc(d.label), esc(d.opts[law][1]) + (own ? ' (this village’s own)' : '')),
        '<span></span>',
        faceVal(
          `way-${d.key}`,
          waysPct(share),
          share >= 0.6 ? 'v0' : share >= 0.4 ? 'v1' : 'v2',
          d.opts.map((o, j) => [
            j === mine ? actIcon('me') : '',
            esc(o[1]),
            waysPct(n[j] / grown.length),
            j === law ? 'sum' : '',
          ]),
        ),
      ),
    };
  }).sort((a, b) => a.share - b.share);
  return (
    waysNote(`How many of ${waysName(v)}’s ${grown.length} grown people would choose the custom they live by.`) +
    faceList(
      rows.map((r) => r.html),
      'ways tail',
    )
  );
}
// The culture's villages: how strongly each is tied to its centre, and how many customs of its own it keeps
function waysVillages(v) {
  const C = VB['sim/customs'],
    mine = C.cultureAt(st, v),
    all = st.villages
      .filter((x) => C.cultureAt(st, x.id) === mine)
      .map((x) => ({ id: x.id, hold: Sim.holdOf(st, x.id) }))
      .sort((a, b) => +(b.id === v) - +(a.id === v) || b.hold.tie - a.hold.tie);
  return waysTable(
    ['tie', 'own customs'],
    all.map(({ id, hold }) => [
      waysWho(id, id === v, id === hold.centre ? 'the centre' : hold.parting ? 'parting' : ''),
      id === hold.centre ? '' : `<span class="${hold.weak ? 'v2' : ''}">${waysPct(hold.tie)}</span>`,
      hold.differs.length || '',
    ]),
  );
}
// ---- the panel ----
function waysRender(me) {
  if (needsDraw('waysbtn', 'ways')) u2.ways.innerHTML = WAYS.faith.icon();
  if (u2.waysp.hidden) return;
  const v = Sim.settlementIdOf(st, st.pawns[me]);
  if (v === null) return u2Fold(null); // of no village: neither a parish nor a custom to show
  const W = WAYS[ui.ways],
    tab = W.tabs.find((t) => t[0] === ui.wtab[ui.ways]) || W.tabs[0];
  if (!needsDraw('waysp', `${me}|${v}|${ui.ways}|${tab[0]}|${ui.finfo}|${u2Epoch}|${Math.floor(st.t / Sim.DAY)}`))
    return;
  const at = u2.waysp.scrollTop;
  u2.waysp.innerHTML =
    '<header>' +
    `<button type="button" class="u2-fpt u2-wface" data-hud="ways" aria-label="Fold">${W.icon()}</button>` +
    `<div class="u2-fname"><h2>${esc(W.title(v))}</h2><div class="u2-fsub">${W.sub(v)}</div></div>` +
    `<div class="u2-wturn" role="group" aria-label="Which is shown">${Object.entries(WAYS)
      .map(
        ([k, x]) =>
          `<button type="button" data-hud="waysof" data-k="${k}" aria-pressed="${k === ui.ways}" aria-label="${x.say}" ` +
          `title="${x.say}">${x.icon()}</button>`,
      )
      .join('')}</div></header>` +
    `<nav class="u2-ftabs u2-wtabs" role="tablist">${W.tabs
      .map(
        ([k, icon, label]) =>
          `<button type="button" role="tab" class="u2-ftab" data-hud="wtab" data-k="${k}" aria-selected="${k === tab[0]}" ` +
          `aria-label="${label}" title="${label}">${icon()}${k === tab[0] ? `<span>${label}</span>` : ''}</button>`,
      )
      .join('')}</nav>` +
    `<div class="u2-fbody">${tab[3](v, me)}</div>`;
  u2.waysp.scrollTop = at; // a value unfolded far down the list stays under the finger
}
Object.assign(UI_CLICKS, {
  waysask: (d) => sayResult(Sim.command(st, waysAsk(+d.v, d.rule)), 'It will be put to the yearly meeting.'),
  ways: () => {
    ui.finfo = null;
    u2Fold(u2.waysp.hidden ? 'ways' : null);
  },
  waysof: (d) => {
    ui.ways = d.k;
    ui.finfo = null;
    u2.waysp.scrollTop = 0;
  },
  wtab: (d) => {
    ui.wtab[ui.ways] = d.k;
    ui.finfo = null;
    u2.waysp.scrollTop = 0;
  },
});
