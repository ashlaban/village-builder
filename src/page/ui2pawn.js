// @sys page/ui2pawn: the pawn's panel under the portrait (Kim): the portrait inside it, seven tabs, each a thin list whose values unfold their reckoning
// ======== the portrait under the calendar (Kim) ========
// A pawn moves, so its panel cannot stand on it: the portrait sits fixed under the calendar button, the played pawn's by default, and
// its panel unfolds under it, the portrait taken into the panel's corner (a tap on it folds the panel). A tap on a person's row in a
// list (anchorPeople, the Relationships tab) makes the panel theirs; folded, it is the played pawn's again. The panel is the same for
// every pawn (Kim). ui.face: the pawn shown (null: the played one); ui.ftab: the tab open; ui.finfo: the chip or value whose words or
// reckoning are open. The rows are the stores panel's thin list (Kim): an icon, a label, a bar or pips, and a value whose tap unfolds
// what it is made of as a panel of its own (reckonHTML).
const FACE_VERDICT = (v, good, risk) => (v >= good ? 'v0' : v >= risk ? 'v1' : 'v2');
// the tabs, in order: Summary is the main one, where the panel opens (Kim)
const FACE_TABS = [
  ['sum', () => actIcon('me'), 'Summary'],
  ['rel', () => goodIcon('friend'), 'Relationships'],
  ['needs', () => goodIcon('health'), 'Needs and health'],
  ['skills', () => actIcon('hoe'), 'Skills'],
  ['att', () => actIcon('mind'), 'Attitudes'],
  ['stories', () => goodIcon('story'), 'Stories'],
  ['debts', () => actIcon('scales'), 'Debts and obligations'], // what the household owes and is owed (Kim, 14 Dec 2026, 1 Jan 2027)
  ['dyn', () => ICON.family, 'Dynasty'], // page/ui2dynasty (VB-2157)
];
// a type of work's icon (sim/skills SKILL.types): the act or kind it is mostly done by
const FACE_WORK = {
  workday: 'village',
  duty: 'cause',
  tilling: 'plow',
  tending: 'weed',
  harvest: 'reap',
  wood: 'fell',
  upkeep: 'mend',
  household: 'pot',
  husbandry: 'pail',
  foraging: 'gather',
  herding: 'beast',
};
const faceWorkIcon = (k) => (k === 'herding' ? goodIcon('beast') : actIcon(KIND_ICON[FACE_WORK[k]] || FACE_WORK[k]));
const faceCap = (s) => s[0].toUpperCase() + s.slice(1);
const faceSigned = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}`;
// A row's value: a button whose tap unfolds `rec` (reckonHTML's lines) under it; none, a plain number.
function faceVal(k, txt, tone, rec) {
  if (!rec) return `<b class="${tone}">${txt}</b>`;
  const open = ui.finfo === k;
  return (
    `<span class="u2-adaywrap"><button type="button" class="u2-aday ${tone}" data-hud="pinfo" data-slot="finfo" data-k="${k}" ` +
    `aria-pressed="${open}">${txt}</button>${open ? reckonHTML(rec) : ''}</span>`
  );
}
const faceBar = (n, tone) =>
  `<span class="u2-fbar ${tone}"><u style="width:${Math.max(0, Math.min(100, Math.round(n)))}%"></u></span>`;
// A skill as four pips, two of the named levels to each (SKILLS.words): a half pip for the first, a whole one for the second.
const facePips = (v) => {
  const n = Math.max(1, Math.min(8, Math.floor(v * 8 + 1e-9) + 1));
  return `<span class="u2-fpips" aria-label="${n} of 8">${[1, 3, 5, 7]
    .map((k) => `<i${n > k ? ' class="f"' : n === k ? ' class="h"' : ''}></i>`)
    .join('')}</span>`;
};
const faceRow = (icon, label, mid, value, cls = '') =>
  `<li${cls ? ` class="${cls}"` : ''}><span class="u2-aico">${icon}</span><span>${label}</span>${mid}${value}</li>`;
const faceList = (rows, cls = '') => `<ul class="u2-alist u2-astore u2-fpawn ${cls}">${rows.join('')}</ul>`;
function faceFacts(id) {
  const p = st.pawns[id],
    a = st.agents[id],
    doing = Sim.describe(st, id),
    why = Sim.reasonLine(st, id),
    kind = a && a.job ? a.job.kind : null,
    M = Sim.moodOf(st, id),
    facts = [
      {
        k: 'doing',
        icon: kind ? actIcon(KIND_ICON[kind] || 'hoe') : actIcon(a && a.path ? 'walk' : 'idle'),
        n: '',
        label: doing,
        why: `${doing}.${why ? ` ${why}` : ''}`,
      },
      {
        k: 'health',
        icon: goodIcon('health'),
        n: String(Math.round(p.health)),
        cls: FACE_VERDICT(p.health, 70, 40),
        label: `Health ${Math.round(p.health)}`,
        why: `Health ${Math.round(p.health)} of 100.`,
      },
    ];
  if (M)
    facts.push({
      k: 'mood',
      icon: goodIcon('mood'),
      n: String(Math.round(M.mood)),
      cls: FACE_VERDICT(M.mood, 40, 20),
      label: `Mood ${Math.round(M.mood)}: ${Sim.moodWord(M.mood)}`,
      why:
        `Mood ${Math.round(M.mood)} of 100: ${Sim.moodWord(M.mood)}.` +
        M.mods.map((x) => ` ${x.label}: ${x.value > 0 ? '+' : '−'}${Math.abs(x.value)}.`).join(''),
    });
  const owed = VB['sim/sleep'].owedBy(st, id); // every pawn's sleep owed (sim/sleepers), the played one's as any
  if (owed >= 1)
    facts.push({
      k: 'sleep',
      icon: goodIcon('tired'),
      n: String(Math.round(owed)),
      cls: 'v1',
      label: 'Sleep owed',
      why: `Owes ${plural(Math.round(owed), 'hour')} of sleep.`,
    });
  if (id === played()) {
    // what took of its health last night: kept for the played pawn only (st.player.days)
    for (const [icon, words] of ailsNow())
      facts.push({ k: `ail-${icon}`, icon: goodIcon(icon), n: '', cls: 'v2', label: words, why: words });
  }
  return facts;
}
// ---- the tabs ----
// Standing (Kim, 25 Dec 2026): the crown chip; a tap unfolds the place among the farms of the village and of the whole map, and what the
// standing comes from, each with how much of it there is to have. Beside it the renown (Kim, 26 Dec 2026), the long term of the two, whose
// words tell what a season adds and what a child begins with. Shown in hundredths.
const STATUS_ROWS = {
  farm: ['Farm and age', () => actIcon('field')],
  followers: ['Followers', () => goodIcon('people')],
  house: ['House', () => actIcon('home')],
  stones: ['Memorial stones', () => goodIcon('memorial')],
  works: ['Bridges and churches', () => actIcon('build')],
  gifts: ['Gifts', () => actIcon('gift')],
  office: ['Alderman', () => goodIcon('standing')],
  ale: ['Ale poured', () => goodIcon('ale')],
  others: ['Lives on others', () => goodIcon('rent')],
  fine: ['Fine things', () => goodIcon('crockery')],
  treasures: ['House treasures', () => goodIcon('hanging')],
  craft: ['Craft', () => actIcon('anvil')],
  days: ['Work days', () => actIcon('hoe')],
  shame: ['Shame', () => actIcon('no')],
};
const statusN = (v) => String(Math.round(100 * v)).replace('-', '−');
function faceStatus(id, S) {
  const rows = S.from
    .filter((x) => x.v || (x.most !== null && S.village))
    .map((x) => {
      const [label, icon] = STATUS_ROWS[x.k],
        part = x.most === null ? 0 : x.v / x.most,
        mid =
          x.k === 'followers'
            ? `<span class="u2-sfol">${VB['sim/followers']
                .followers(st, id)
                .slice(0, 5)
                .map((f) => faceImg(f.id, 'u2-aface'))
                .join('')}</span>`
            : x.most === null
              ? '<span></span>'
              : faceBar(100 * part, FACE_VERDICT(part, 0.85, 0.01));
      return faceRow(
        icon(),
        label,
        mid,
        `<b>${statusN(x.v)}${x.most === null ? '' : `<small>/${statusN(x.most)}</small>`}</b>`,
        x.v < 0 ? 'differs' : '',
      );
    });
  return (S.village ? facePlaces(S) : '') + `<ul class="u2-alist u2-astore u2-fpawn u2-stand">${rows.join('')}</ul>`;
}
// Wealth (Kim, 26 Dec 2026), a head's only: the purse chip, in rations; a tap unfolds the place among the farms of the village and of the
// whole map, what the wealth is made of, and what the year has brought and cost so far (sim/wealth).
const WEALTH_ROWS = {
  food: ['Food', () => goodIcon('grain')],
  animals: ['Animals', () => goodIcon('cow')],
  goods: ['Goods', () => goodIcon('cart')],
  tools: ['Tools', () => actIcon('anvil')],
  lent: ['Owed to you', () => actIcon('scales')],
  owes: ['Debts', () => actIcon('no')],
};
const wealthN = (v) => Math.round(v).toLocaleString('en').replace('-', '−');
const wealthSigned = (v) => (Math.round(v) > 0 ? '+' : '') + wealthN(v);
const facePlaces = (P) => {
  const place = (words, [n, of]) => `<span>${words} <b>${n}</b><small>/${of}</small></span>`;
  return `<div class="u2-srank">${place('In the village', P.village)}${place('Of all farms', P.all)}</div>`;
};
function faceWealth(id, W) {
  const most = Math.max(1, ...W.from.map((x) => x.v)),
    line = (icon, label, v, cls = '', mid = '<span></span>') => faceRow(icon, label, mid, `<b>${v}</b>`, cls),
    list = (rows) => `<ul class="u2-alist u2-astore u2-fpawn u2-stand">${rows.join('')}</ul>`,
    parts = W.from
      .filter((x) => Math.abs(x.v) >= 0.5)
      .map((x) => {
        const [label, icon] = WEALTH_ROWS[x.k];
        return line(
          icon(),
          label,
          wealthN(x.v),
          x.v < 0 ? 'differs' : '',
          x.v < 0 ? undefined : faceBar((100 * x.v) / most),
        );
      });
  if (W.late >= 0.5) parts.push(line(actIcon('scales'), 'Late, not counted', wealthN(W.late), 'none'));
  const Y = W.year;
  return (
    facePlaces(Sim.wealthPlace(st, id)) +
    list(parts) +
    (Y
      ? `<h4 class="u2-wyear">This year <b>${wealthSigned(Y.change)}</b></h4>` +
        list([
          line(actIcon('purse'), 'Grain from sales', wealthSigned(Y.sold)),
          line(goodIcon('grain'), 'Spoiled', wealthSigned(-Y.spoiled), Y.spoiled >= 0.5 ? 'differs' : ''),
        ])
      : '')
  );
}
// A wish for a match (Kim, 25 Dec 2026; the verb wish, sim/player): on the portrait of one the played pawn may marry, the wish to marry
// them, pressed while it holds, with what still bars the offer; on its own portrait, to marry nobody for now, or whom it wishes for.
const wishChip = (data, icon, label, on) =>
  `<button type="button" class="u2-chip" data-hud="wishmatch"${data} aria-pressed="${on}">${icon} ${label}</button>`;
function faceWish(id, me) {
  const V = Sim.wishView(st, me, id);
  if (!V) return '';
  const on = Sim.wishesOf(st, me).match === id;
  return (
    `<div class="u2-row2">${wishChip(` data-pawn="${id}"`, goodIcon('courting'), 'Wish to marry', on)}</div>` +
    (on && V.why ? `<p class="u2-dwords">${esc(`Not yet: ${plainWords(V.why)}.`)}</p>` : '')
  );
}
function faceStay(me) {
  if (!VB['sim/unwed'].freeToWed(st, st.pawns[me])) return '';
  const w = Sim.wishesOf(st, me).match,
    q = typeof w === 'number' ? st.pawns[w] : null;
  return q
    ? `<button type="button" class="u2-chip" data-hud="faceof" data-pawn="${q.id}">${goodIcon('courting')} ${esc(q.given)}</button>`
    : wishChip('', actIcon('no'), 'Marry nobody now', w === false);
}
// The renown's chip, and its words.
function renownFact({ now, gain }) {
  const { RISE } = VB['sim/society'],
    season = Math.round(1000 * gain) / 10;
  return {
    k: 'renown',
    icon: goodIcon('renown'),
    n: statusN(now),
    label: `Renown ${statusN(now)}`,
    why:
      `Renown ${statusN(now)}, built up over the years. Each season standing ` +
      (season < 0 ? `takes ${-season} from it` : `adds ${season}`) +
      `. It halves in ${RISE.half} years, and a grown child begins with ${Math.round(100 * RISE.child)}% of it.`,
  };
}
// Summary (Kim: the main tab, to be filled out later): the chips, each one's words a tap away, and Follow for the played pawn.
function faceSummary(id, p, me) {
  const facts = faceFacts(id),
    S = VB['sim/ages'].ofAge(st, p) ? Sim.statusOf(st, id) : null,
    crown = S && {
      k: 'status',
      icon: goodIcon('standing'),
      n: statusN(S.total),
      label: `Standing ${statusN(S.total)}`,
    },
    known = S && renownFact(S.renown),
    W = Sim.wealthOf(st, id),
    purse = W && { k: 'wealth', icon: actIcon('purse'), n: wealthN(W.total), label: `Wealth ${wealthN(W.total)}` };
  return (
    `<div class="u2-facts">${factChips([...facts, crown, known, purse], 'finfo')}</div>${factWords([...facts, known], 'finfo')}` +
    (S && ui.finfo === 'status' ? faceStatus(id, S) : '') +
    (W && ui.finfo === 'wealth' ? faceWealth(id, W) : '') +
    (id !== me && me >= 0 ? kidActs(id, me) + letActs(id, me) + handActs(id, me) + faceWish(id, me) : '') +
    (id === me
      ? `<div class="u2-row2"><button type="button" class="u2-chip" data-hud="follow" aria-pressed="${followPlayed}">` +
        `${actIcon('target')} Follow</button>${faceStay(me)}</div>`
      : '')
  );
}
// The header's row under the age (Kim, 10 Dec 2026): its state in its family (VB-1035: unmarried or widowed, expecting, nursing), small
// icons whose words show beside them on a tap, and whom it courts (VB-036), that one's portrait with the courting mark, a tap opening
// their panel as a row of the people lists does.
function faceMarks(p) {
  const marks = pawnStates(p.id).map(([k, words]) => {
    const open = ui.finfo === `state-${k}`;
    return (
      `<button type="button" class="u2-fst" data-hud="pinfo" data-slot="finfo" data-k="state-${k}" aria-pressed="${open}" ` +
      `aria-label="${esc(words)}" title="${esc(words)}">${stateIcon(k)}${open ? `<small>${esc(words)}</small>` : ''}</button>`
    );
  });
  const q = Number.isInteger(p.courting) ? st.pawns[p.courting] : null;
  if (q) {
    const url = faceOf(q.id),
      words = `Courts ${Sim.fullName(q)}`;
    marks.push(
      `<button type="button" class="u2-fst u2-fcourt" data-hud="faceof" data-pawn="${q.id}" aria-label="${esc(words)}" ` +
        `title="${esc(words)}">${goodIcon('courting')}${url ? `<img class="u2-aface" src="${url}" alt="">` : ''}</button>`,
    );
  }
  return marks.length ? `<div class="u2-fstates">${marks.join('')}</div>` : '';
}
// Relationships: everyone the pawn knows, the closest first (Sim.relationsOf), with the kin bond and its opinion of them, coloured as
// in the household's list; a tap on the row makes the panel theirs, a tap on the opinion unfolds what it is made of (Sim.reasonsOf).
function faceRelations(id) {
  const rows = Sim.relationsOf(st, id)
    .slice(0, 12)
    .map((r) => {
      const o = Math.round(100 * r.opinion),
        band = o >= 50 ? 2 : o >= 15 ? 1 : o > -15 ? 0 : o > -50 ? -1 : -2,
        rec = Sim.reasonsOf(st, id, r.id).map((x) => ['', esc(x.label), faceSigned(Math.round(100 * x.value))]),
        url = faceOf(r.id),
        word = r.bond ? Sim.bondWord(st, id, r.id) : '';
      rec.push(['', 'Opinion', faceSigned(o), 'sum']);
      return (
        `<li class="u2-fperson"><button type="button" class="u2-fwho" data-hud="faceof" data-pawn="${r.id}">` +
        `${url ? `<img class="u2-aface" src="${url}" alt="">` : '<span class="u2-aface"></span>'}` +
        `<span>${esc(st.pawns[r.id].given)}</span></button>` +
        `<span class="u2-abond">${r.bond ? `${bondIcon(r.bond)}<small>${esc(word)}</small>` : ''}</span>` +
        faceVal(`rel-${r.id}`, faceSigned(o), `o${band}`, rec) +
        '</li>'
      );
    });
  return rows.length ? faceList(rows) : '';
}
// What wears on a pawn's health now, as the sim has it: hunger, sleep owed past a night, rags, an illness; the played pawn's
// last night as its own ailments (page/ui2land ailsNow).
// First where it settles, living as it does (sim/living): what each lack takes off 100.
const LIVING_ICON = {
  fare: () => goodIcon('meals'),
  short: () => goodIcon('hunger'),
  water: () => actIcon('water'),
  crowd: () => actIcon('home'),
  rags: () => goodIcon('cloth'),
  cold: () => goodIcon('chill'),
};
function faceHealthParts(id, p) {
  const L = VB['sim/living'].livingView(st, id),
    out = L
      ? [
          ...L.parts
            .filter((x) => x.points >= 0.5)
            .map((x) => [LIVING_ICON[x.key](), esc(x.label), faceSigned(-Math.round(x.points))]),
          ['', 'Settles at', String(Math.round(L.settles)), 'sum'],
        ]
      : [];
  if (p.hunger > 0) out.push(['', 'Hungry', `${Math.round(100 * p.hunger)}%`]);
  if (VB['sim/sleep'].owedBy(st, id) >= VB['sim/sleep'].SLEEP.health.over) out.push(['', 'A night of sleep owed', '']);
  if (!L && VB['sim/dress'].rags(st, p)) out.push(['', 'In rags', '']);
  if (p.ill) out.push(['', 'Ill', '']);
  if (id === played()) for (const [, words] of ailsNow()) out.push(['', esc(words), '']);
  if (!out.length) out.push(['', 'Nothing wears on it', '']);
  out.push(['', 'Health now', String(Math.round(p.health)), 'sum']);
  return out;
}
// Needs and health (Kim): six bars, full when the need is met, empty when not; each value unfolds what affects it. Discomfort is a
// placeholder, grey, until the sim has it. Then the pawn's state (with child, nursing, ill, in rags) and its named traits.
function faceNeeds(id, p) {
  const M = Sim.moodOf(st, id),
    mood = M ? Math.round(M.mood) : 50,
    owed = VB['sim/sleep'].owedBy(st, id),
    SLEEP = VB['sim/sleep'].SLEEP,
    hh = p.household !== null ? st.households[p.household] : null,
    fed = Math.round(100 * (1 - Math.min(1, p.hunger || 0))),
    water = hh && hh.farmstead !== null ? VB['sim/water'].waterOf(st, st.farmsteads[hh.farmstead]) : null,
    good = water ? Math.round(100 * water.good) : 0,
    rested = Math.round(100 * (1 - Math.min(1, owed / SLEEP.cap))),
    health = Math.round(p.health);
  const bars = [
    ['health', goodIcon('health'), 'Health', health, FACE_VERDICT(health, 70, 40), faceHealthParts(id, p)],
    ['mood', goodIcon('mood'), 'Mood', mood, FACE_VERDICT(mood, 40, 20)],
    ['hunger', goodIcon('hunger'), 'Hunger', fed, FACE_VERDICT(fed, 75, 50)],
    ['water', actIcon('water'), 'Water', good, FACE_VERDICT(good, 50, 1)],
    ['tired', goodIcon('tired'), 'Tiredness', rested, FACE_VERDICT(owed <= SLEEP.mood.over ? 100 : rested, 50, 25)],
  ];
  bars[1].push([
    ['', 'Base', '50'],
    ...(M ? M.mods : []).map((x) => ['', esc(x.label), faceSigned(x.value)]),
    ['', 'Mood', String(mood), 'sum'],
  ]);
  bars[2].push([
    ['', 'Hunger', `${Math.round(100 * (p.hunger || 0))}%`],
    ['', 'Household', hh ? esc(hungerWord(hh)) : '–'],
  ]);
  bars[3].push([
    [
      '',
      water && !water.none ? esc(cap(water.name)) : 'No fresh water near',
      water && !water.none ? walkWords(water.walk) : '–',
    ],
    ...(water && water.silt >= 0.005 ? [['', 'Silted', `${Math.round(100 * water.silt)}%`]] : []),
    ['', 'Illnesses', `−${Math.round(100 * VB['sim/water'].WATER.ill * (water ? water.good : 0))}%`, 'sum'],
  ]);
  bars[4].push([
    ['', 'Sleep owed', `${Math.round(owed)}h`],
    ['', 'Tired from', `${SLEEP.mood.over}h`],
  ]);
  const rows = bars.map(([k, icon, label, n, tone, rec]) =>
    faceRow(icon, label, faceBar(n, tone), faceVal(`need-${k}`, String(n), tone, rec)),
  );
  // a placeholder (Kim): grey, no value, until the sim reckons discomfort (cold, damp, a crowded house)
  rows.push(faceRow(goodIcon('chill'), 'Discomfort', faceBar(0, 'none'), '<b class="none">–</b>', 'none'));
  return faceList(rows) + faceStates(p) + faceTraits(id);
}
function faceStates(p) {
  const tags = [
    p.pregnantUntil !== null && p.pregnantUntil > st.t ? [goodIcon('child'), 'With child', 'v1'] : null,
    p.nursingUntil !== null && p.nursingUntil > st.t ? [goodIcon('child'), 'Nursing', ''] : null,
    p.ill ? [goodIcon('ill'), 'Ill', 'v2'] : null,
    VB['sim/dress'].rags(st, p) ? [goodIcon('dress'), 'In rags', 'v2'] : null,
  ].filter(Boolean);
  return tags.length ? `<div class="u2-fcap">State</div><div class="u2-ftags">${faceTags(tags)}</div>` : '';
}
const faceTags = (tags) =>
  tags
    .map(([icon, word, tone]) => `<span class="u2-ftag${tone ? ` ${tone}` : ''}">${icon}${esc(word)}</span>`)
    .join('');
// the traits the sim names (those beyond the reference's 15th and 85th percentiles, Sim.knownFor), each with its glyph
const traitTags = (id) => faceTags(Sim.knownFor(st, id).map((t) => [traitMark(t), t.word, '']));
function faceTraits(id) {
  const tags = traitTags(id);
  return tags ? `<div class="u2-fcap">Traits</div><div class="u2-ftags">${tags}</div>` : '';
}
// A known trait's glyph, with a small arrow for which way it stands out: strong and frail share a picture.
const traitMark = (t) => `<span class="u2-trait">${traitIcon(t.trait)}<i>${t.high ? '▴' : '▾'}</i></span>`;
// Skills: the types of work, the best first, its practice as pips (facePips), the value the pace a hand works at
// (its trait and bent, times its practice, without a mishap); above them the crafts, as the sim lists them (craftsOf). A tap says what each
// rests on; a craft's, the pace it works at, how often a piece of it is fine or a masterwork (for the crafts whose goods are graded), and how
// far it has been taught it, which eases the way to master.
function faceSkills(id) {
  const S = VB['sim/skills'],
    W = VB['sim/workmanship'],
    P = VB['sim/pottery'],
    hh = st.pawns[id].household,
    liftAt = (craft) => (craft === 'pottery' && hh !== null ? P.liftOf(st, st.households[hh]) : 0), // the wheel's, at home
    [lo, hi] = S.SKILL.rate,
    rows = S.SKILL.types
      .map((k, i) => {
        const own = lo + (hi - lo) * S.skillOf(st, id, k);
        return { k, own, v: own * S.learntRate(st, id, k), from: S.SKILL.trait[i] };
      })
      .filter(({ k }) => k !== 'crafts') // the smith's work is learnt as its craft, below
      .sort((x, y) => y.v - x.v)
      .map(({ k, own, v, from }) => {
        const l = S.practiceOf(st, id, k);
        return faceRow(
          faceWorkIcon(k),
          faceCap(k),
          facePips(l),
          faceVal(`skill-${k}`, `${Math.round(100 * v)}%`, '', [
            ['', 'Pace at this work', `${Math.round(100 * v)}%`],
            ['', 'Practice', S.wordOf(l)],
            [traitIcon(from), `Gift (${from})`, `${Math.round(100 * own)}%`],
          ]),
        );
      }),
    crafts = S.craftsOf(st, id).map((c) =>
      faceRow(
        actIcon('build'),
        faceCap(c.craft),
        facePips(c.level),
        faceVal(`craft-${c.craft}`, esc(c.word), '', [
          ['', 'Pace at this craft', `${Math.round(100 * S.craftRate(c.level))}%`],
          ...(W.GRADED.includes(c.craft)
            ? [['', 'Fine or better', `${Math.round(100 * W.fineShare(st, id, c.craft, liftAt(c.craft)))}%`]]
            : []),
          [traitIcon(c.trait), 'Rests on', faceCap(c.trait)],
          ['', 'Taught', `${Math.round(100 * c.taught)}%`],
        ]),
      ),
    );
  // the crafts first: a list whose last rows unfold upwards (`tail`), inside the panel, has no room for it when it is short
  const all = faceList(rows, 'tail');
  return crafts.length
    ? `<div class="u2-fcap">Crafts</div>${faceList(crafts)}<div class="u2-fcap">Work</div>${all}`
    : all;
}
// Attitudes: each custom, whether the pawn's own preference is the custom in force where it lives (a tick, or a cross in red), and how
// strongly it holds that preference; a tap unfolds every option's share, the one in force marked.
function faceAttitudes(id, p) {
  const C = VB['sim/customs'],
    at = Sim.settlementIdOf(st, p);
  if (!p.att) return '';
  const rows = C.DIMS.map((d, k) => {
    const xs = d.opts.map((_, j) => p.att[C.OFF[k] + j]),
      sum = xs.reduce((s, x) => s + x, 0) || 1,
      best = xs.indexOf(Math.max(...xs)),
      law = C.inForceAt(st, k, at),
      agree = best === law,
      rec = d.opts.map((o, j) => [
        j === law ? actIcon('village') : '',
        esc(o[1]),
        `${Math.round((100 * xs[j]) / sum)}%`,
        j === best ? 'sum' : '',
      ]);
    return faceRow(
      actIcon(agree ? 'vok' : 'no'),
      esc(d.label),
      '<span></span>',
      faceVal(`att-${k}`, `${Math.round((100 * xs[best]) / sum)}%`, agree ? 'v0' : 'v2', rec),
      agree ? '' : 'differs',
    );
  });
  return faceList(rows);
}
// Stories: what the pawn has heard or seen, the strongest first (Sim.heard): whom about, what, good or bad; a tap unfolds whom from,
// through how many mouths, and how well it is remembered. Nothing says whether a story is true.
function faceStories(id) {
  const rows = Sim.heard(st, id)
    .slice(0, 12)
    .map((x) => {
      const url = faceOf(x.about),
        rec = [
          ['', x.fromName ? `From ${esc(x.fromName)}` : 'Seen with its own eyes', ''],
          ['', 'Mouths', String(x.mouths)],
          ['', 'Remembered', esc(x.remembered)],
        ];
      return (
        `<li class="u2-fperson"><button type="button" class="u2-fwho" data-hud="faceof" data-pawn="${x.about}">` +
        `${url ? `<img class="u2-aface" src="${url}" alt="">` : '<span class="u2-aface"></span>'}` +
        `<span>${esc(x.name.split(' ')[0])} ${esc(x.what)}</span></button><span></span>` +
        faceVal(`story-${x.story}`, x.good ? '+' : '−', x.good ? 'o1' : 'o-1', rec) +
        '</li>'
      );
    });
  return rows.length ? faceList(rows) : '';
}
// Obligations (Kim, 14 Dec 2026: debts repaid from an "Obligations" tab of the pawn menu): what the pawn's household owes, then a wage,
// a share or a keep it is owed, each a row of whom, how much is left and its state, its due a tap away; then its tenants and debtors, a
// household a row (owedList; Kim, 24 Dec 2026); a loan, a rent, a share or a wage it owes carries Pay
// for its head, played, with what it can pay now above its floor, less in steps of a sack (payments may be partial; Kim, 24 Dec 2026).
const DEBT_WORDS = {
    loan: 'Loan',
    rent: 'Rent',
    days: 'Days of work',
    keep: 'Keep',
    share: 'Share',
    wage: 'Wage',
    placed: 'Animals kept',
  },
  DEBT_TONE = { open: 'v0', part: 'v0', overdue: 'v1', defaulted: 'v2' },
  DEBT_STATE = { open: 'Due', part: 'Part paid', overdue: 'Overdue', defaulted: 'Unpaid after two harvests' };
// An amount to pay in words: to a tenth, up, as what is owed is shown rounded up
const payWords = (n) => Math.ceil(n * 10 - 1e-9) / 10;
const debtName = (x) => (x.kind === 'loan' && x.source === 'credit' ? 'Credit' : DEBT_WORDS[x.kind] || x.kind);
// The played pawn's panel opened at its Obligations tab (from an alert, page/ui2conds, or a life event's card, page/ui2life)
// The panel's pawn is now id; the tab stays, but a child the played head can settle opens at its Summary, where its match
// and the grant are (Kim, 27 Dec 2026)
function faceShow(id) {
  const me = played();
  ui.face = id === me ? null : id;
  ui.finfo = ui.kidAct = ui.kidSaid = null;
  if (id !== me && me >= 0 && kidActs(id, me)) ui.ftab = 'sum';
}
// A person's portrait panel, opened from outside the panels (a guest in a card, page/ui2life)
function openFace(id) {
  faceShow(id);
  u2Fold('face');
  redraw('facep');
  renderHud();
}
// `who`: the household whose row is unfolded, a tenant or a debtor
function openDebts(who = null) {
  ui.face = null;
  u2Fold('face');
  ui.ftab = 'debts';
  if (who !== null) ui.finfo = `owes-${who}`;
  redraw('facep');
}
function faceDebts(id, p, me) {
  const hid = p.household,
    hh = hid === null ? null : st.households[hid];
  if (!hh) return '';
  const head = id === me && hh.holder === id,
    gathered = VB['sim/debtors'].GATHERED,
    alone = (x) => x.as === 'debtor' || x.household === null || !gathered.includes(x.kind),
    rows = Sim.debtsOf(st, hh)
      .filter(alone)
      .map((x) => {
        const owe = x.as === 'debtor',
          goods = x.unit !== 'rations' && x.unit !== 'days' && x.unit !== 'hours',
          unit =
            x.unit === 'rations'
              ? goodIcon('grain')
              : goods
                ? goodIcon(x.unit.startsWith('cattle/') ? 'cow' : x.unit)
                : actIcon('day'),
          step = goods ? 1 : Sim.LOAN.sack,
          n = Math.ceil(x.left - 1e-9),
          what = debtName(x),
          rec = [
            ['', owe ? `Owed to ${esc(x.with)}` : `${esc(x.with)} owes it`, ''],
            ['', DEBT_STATE[x.status] || x.status, x.due === null ? '' : whenWords(x.due)],
            ...(x.placed // animals kept (sim/placed): the rent, and the debt they become
              ? [
                  ['', 'Rent a year', payWords(x.placed.rent) + goodIcon('grain')],
                  ['', 'Then owed', Math.round(x.placed.worth) + goodIcon('grain')],
                ]
              : []),
          ];
        let pay = '';
        // whole units, but the most clears the debt, its last part of a unit too, where the household can pay it all
        const most = x.pay >= x.left ? x.pay : Math.floor(x.pay);
        if (head && owe && most > 0) {
          const at = ui.repay && ui.repay.id === x.id ? Math.min(most, Math.max(1, ui.repay.n)) : most;
          pay =
            `<li class="u2-row2"><button type="button" class="u2-chip" data-hud="repaystep" data-k="${x.id}" data-n="${Math.ceil(at - step)}" ` +
            `data-most="${most}"${at <= 1 ? ' disabled' : ''}>${actIcon('minus')}</button>` +
            `<button type="button" class="u2-chip" data-hud="repay" data-k="${x.id}" data-n="${at}"` +
            `${goods ? ` data-good="${esc(x.unit)}"` : ''}${x.fetched ? ' data-f="1"' : ''}>` +
            `${actIcon('purse')} Pay ${payWords(at)}</button>` +
            `<button type="button" class="u2-chip" data-hud="repaystep" data-k="${x.id}" data-n="${at + step}" ` +
            `data-most="${most}"${at >= most ? ' disabled' : ''}>${actIcon('plus')}</button></li>`;
        }
        // a sibling's share in animals too, one at a time, at its customary worth
        if (head && x.animals.length)
          pay +=
            '<li class="u2-row2">' +
            x.animals
              .map(
                (a) =>
                  `<button type="button" class="u2-chip" data-hud="repay" data-k="${x.id}" data-n="${a.worth}" data-a="${a.kind}">` +
                  `${goodIcon(a.kind === 'ewe' ? 'sheep' : 'cattle')} Pay ${a.kind} (${a.worth})</button>`,
              )
              .join('') +
            '</li>';
        // a rent or a wage in goods that suit both, butter for one (sim/tender)
        if (head && x.goods.length) {
          const worth = x.goods.reduce((s, g) => s + g.worth, 0),
            icons = x.goods.map((g) => `${g.n}${goodIcon(g.good)}`).join(' ');
          pay +=
            `<li class="u2-row2"><button type="button" class="u2-chip" data-hud="repay" data-k="${x.id}" data-n="${x.left}" ` +
            `data-good="${x.goods.map((g) => esc(g.good)).join(' and ')}" data-w="1" aria-label="Pay in goods worth ${worth}">` +
            `${actIcon('purse')} ${icons} for ${worth}${goodIcon('grain')}</button></li>`;
        }
        // a loan of goods lacked: all it can of it in grain at the good's worth and the premium (sim/loans grainEach)
        if (head && owe && goods && x.payGrain > 0) {
          const k = x.payGrain,
            g = Math.ceil(k * x.each - 1e-9);
          pay +=
            `<li class="u2-row2"><button type="button" class="u2-chip" data-hud="repay" data-k="${x.id}" data-n="${k}" data-g="${g}">` +
            `${actIcon('purse')} ${Math.round(k * 10) / 10}${goodIcon(x.unit)} for ${g}${goodIcon('grain')}</button></li>`;
        }
        return (
          faceRow(
            owe ? actIcon('back') : actIcon('next'),
            `${what}: ${esc(x.with)}`,
            '<span></span>',
            faceVal(`debt-${x.id}`, `${unit}${owe ? '−' : '+'}${n}`, DEBT_TONE[x.status] || 'v0', rec),
          ) + pay
        );
      });
  // Borrow and Lend (Kim, 14 Dec 2026): shortcuts to the loans to be had or made, a list of who with, how much and what comes back; a
  // line goes to that household's tile with its act (page/ui2hud loango)
  const top = head ? loanButtons(hh) : '';
  return top + (rows.length ? faceList(rows) : '') + rentedList(hh) + owedList(hh, head) + (head ? landToSell(hh) : '');
}
// The fields the played head may sell (Sim.landLots; Kim, 26 Dec 2026): a field a row, the rent it would owe a year once sold; a tap unfolds
// the neighbour who would have it and the price, with Show and Sell; Sell asks once more, for it is not taken back.
function landToSell(hh) {
  const open = /^sell-/.test(ui.finfo || '') ? +ui.finfo.slice(5) : null,
    all = Sim.landLots(st, hh, open),
    said =
      ui.oweSaid && ui.oweSaid.r === 'land'
        ? `<li class="u2-owemore"><p class="u2-owesaid">${esc(ui.oweSaid.text)}</p></li>`
        : '';
  if (!all.length && !said) return '';
  return (
    `<ul class="u2-alist u2-owes one"><li class="u2-owehead"><span>Your own fields ${all.length}</span>` +
    `<span title="Rent a year, once sold">${goodIcon('rent')}</span></li>${said}` +
    `${all.map((x) => lotRow(hh, x, open === x.tile)).join('')}</ul>`
  );
}
function lotRow(hh, x, open) {
  const fd = st.farmsteads[hh.farmstead].fields.find((q) => q.tile === x.tile),
    q = x.quote,
    to = q && q.to,
    row =
      `<li><button type="button" class="u2-owerow" data-hud="pinfo" data-slot="finfo" data-k="sell-${x.tile}" aria-expanded="${open}">` +
      `<span class="u2-letico">${goodIcon('field')}</span><span class="u2-owewho">${esc(fieldName(fd))}</span>` +
      `<b>${fmtRations(x.rent)}</b></button></li>`;
  if (!open) return row;
  const show = `<button type="button" class="u2-chip" data-hud="oweshow" data-tile="${x.tile}">${actIcon('target')} Show</button>`;
  if (!q)
    return `${row}<li class="u2-owemore"><p class="u2-owesaid">No neighbour can pay for it now.</p><div class="u2-row2">${show}</div></li>`;
  const who = st.pawns[to.holder].given,
    farm = st.farmsteads[to.farmstead].name,
    asks = ui.oweAsk && ui.oweAsk.act === 'sell' && ui.oweAsk.r === x.tile;
  return (
    `${row}<li class="u2-owemore"><div class="u2-lotbuyer"><span>${faceImg(to.holder, 'u2-aface')}</span>` +
    `<span class="u2-owewho">${esc(farm)}<small>${esc(who)}${q.kin ? ', your kin' : ''}</small></span>` +
    `<b title="The price">${goodIcon('grain')}${fmtRations(q.price)}</b></div>` +
    (asks
      ? `<div class="u2-oweask"><p>Sell ${x.last ? 'your last field and the farm' : 'it'} for good? ` +
        `You farm on as tenant, for ${fmtRations(x.rent)} grain a year.</p>` +
        '<div class="u2-row2"><button type="button" class="u2-chip" data-hud="oweask">Keep</button>' +
        `<button type="button" class="u2-chip" data-hud="sellfield" data-tile="${x.tile}" data-to="${to.holder}" data-n="${q.price}">` +
        `${actIcon('purse')} Sell for ${fmtRations(q.price)}</button></div></div>`
      : '') +
    `<div class="u2-row2">${show}` +
    (asks
      ? ''
      : `<button type="button" class="u2-chip" data-hud="oweask" data-act="sell" data-r="${x.tile}" data-at="all">${actIcon('purse')} Sell</button>`) +
    '</div></li>'
  );
}
// The tenants and debtors of household hh (Sim.debtorsOf; Kim, 24 Dec 2026: "One list, tenants first"): a household a row, its head's
// face, its farm and village, the fields it rents, the rent a year and what it owes in all, coloured as a debt's row (DEBT_TONE: gold
// overdue, red unpaid after two harvests), the sums over them; those who rent nothing below, with only what they owe. A tap on a row
// unfolds its lease and what the debt is made of, with Show (its farm on the map) and, for the head played, the acts on each debt and on
// all of them together (Kim, 24 Dec 2026), as the meeting hears one creditor's debts together (sim/enforcement).
function owedList(hh, head) {
  const all = Sim.debtorsOf(st, hh),
    owed = (r) => r.rentOwed + r.loansOwed,
    sum = (rows, f) => fmtRations(rows.reduce((n, r) => n + f(r), 0)),
    part = (label, rows, cols) =>
      rows.length
        ? `<ul class="u2-alist u2-owes${cols.length === 1 ? ' one' : ''}"><li class="u2-owehead"><span>${label} ${rows.length}</span>` +
          cols.map(([icon, say, f]) => `<span title="${say}">${icon}<b>${sum(rows, f)}</b></span>`).join('') +
          `</li>${rows.map((r) => owedRow(r, head)).join('')}</ul>`
        : '',
    debt = [goodIcon('grain'), 'Owed to you', owed];
  return (
    part(
      'Tenants',
      all.filter((r) => r.tenant),
      [[goodIcon('field'), 'Fields', (r) => r.fields], [goodIcon('rent'), 'Rent a year', (r) => r.rent], debt],
    ) +
    emptyFarms(hh, head) +
    part(
      'Debtors',
      all.filter((r) => !r.tenant),
      [debt],
    )
  );
}
// The land household hh rents (Sim.landlordsOf; Kim, 25 Dec 2026): an owner a row, its face and farm, or its village's name, the fields,
// the rent a year and the rent unpaid; a tap unfolds a line a lease, its rent and when it ends, with its field on the map.
function rentedList(hh) {
  const all = Sim.landlordsOf(st, hh),
    sum = (f) => fmtRations(all.reduce((n, l) => n + f(l), 0)),
    owed = sum((l) => l.owed);
  if (!all.length) return '';
  return (
    `<ul class="u2-alist u2-owes"><li class="u2-owehead"><span>Rented from ${all.length}</span>` +
    `<span title="Fields">${goodIcon('field')}<b>${sum((l) => l.fields)}</b></span>` +
    `<span title="Rent a year">${goodIcon('rent')}<b>${sum((l) => l.rent)}</b></span>` +
    `<span title="Rent unpaid">${goodIcon('grain')}<b>${owed === '0' ? '' : owed}</b></span></li>` +
    all.map(rentedRow).join('') +
    '</ul>'
  );
}
function rentedRow(l) {
  const { type, id } = l.owner,
    h = type === 'household' ? st.households[id] : null,
    f = h && h.farmstead !== null ? st.farmsteads[h.farmstead] : null,
    who = h ? h.holder : type === 'pawn' ? id : null,
    v = type === 'village' ? st.villages[id] : f && st.villages[f.village],
    name = f ? f.name : type === 'pawn' ? st.pawns[id].given : v ? v.name : '',
    k = `rents-${type}-${id}`,
    open = ui.finfo === k,
    tone = DEBT_TONE[l.defaulted > 0 ? 'defaulted' : l.overdue > 0 ? 'overdue' : 'open'],
    row =
      `<li><button type="button" class="u2-owerow" data-hud="pinfo" data-slot="finfo" data-k="${k}" aria-expanded="${open}">` +
      `<span${who === null ? ' class="u2-letico"' : ''}>${who === null ? actIcon('home') : faceImg(who, 'u2-aface')}</span>` +
      `<span class="u2-owewho">${esc(name)}<small>${type === 'village' ? 'The village' : v ? esc(v.name) : ''}</small></span>` +
      `<b>${l.fields}</b><b>${fmtRations(l.rent)}</b><b class="${tone}">${l.owed > 0 ? fmtRations(l.owed) : ''}</b></button></li>`;
  if (!open) return row;
  const ends = (x) =>
    x.notice
      ? 'Notice given: ends at the autumn moving day'
      : x.ends === null
        ? 'No end set'
        : x.ends <= st.t
          ? 'Lease run out'
          : `Lease ends ${whenWords(x.ends)}`;
  return (
    row +
    '<li class="u2-owemore">' +
    l.leases
      .map(
        (x) =>
          `<div class="u2-owedebt"><i>${goodIcon('field')}</i><b>${fmtRations(x.rent)}</b><small>${ends(x)}</small>` +
          `<span><button type="button" class="u2-chip" data-hud="oweshow" data-tile="${x.tile}" aria-label="Show" title="Show">` +
          `${actIcon('target')}</button></span></div>`,
      )
      .join('') +
    '</li>'
  );
}
// The empty farms household hh owns (Sim.emptyFarms; Kim, 25 Dec 2026): a farm a row, its fields and the rent they would bring; a tap
// unfolds the landless adults near who may be offered it, a couple as one, with their ages, their village and what they think of the
// played head, and Offer. One that would refuse is marked so, below the others.
function emptyFarms(hh, head) {
  const open = /^let-/.test(ui.finfo || '') ? +ui.finfo.slice(4) : null,
    farms = Sim.emptyFarms(st, hh, head ? open : null);
  if (!farms.length) return '';
  return (
    `<ul class="u2-alist u2-owes"><li class="u2-owehead"><span>Empty farms ${farms.length}</span>` +
    `<span title="Fields">${goodIcon('field')}</span><span title="Rent a year">${goodIcon('rent')}</span><span></span></li>` +
    farms.map((e) => emptyFarm(e, open === e.farm, head)).join('') +
    '</ul>'
  );
}
function emptyFarm(e, open, head) {
  const f = st.farmsteads[e.farm],
    k = `let-${e.farm}`,
    row =
      `<li><button type="button" class="u2-owerow" data-hud="pinfo" data-slot="finfo" data-k="${k}" aria-expanded="${open}">` +
      `<span class="u2-letico">${actIcon('home')}</span>` +
      `<span class="u2-owewho">${esc(f.name)}<small>${esc(st.villages[f.village].name)}</small></span>` +
      `<b>${e.fields}</b><b>${e.rent ? fmtRations(e.rent) : '–'}</b><b></b></button></li>`;
  if (!open) return row;
  const some = ui.letAll ? e.tenants : e.tenants.slice(0, 5),
    more = e.tenants.length - some.length,
    said = ui.oweSaid && ui.oweSaid.r === k ? `<p class="u2-owesaid">${esc(ui.oweSaid.text)}</p>` : '',
    none =
      e.by !== null
        ? `${esc(st.pawns[e.by].given)} is mending it to move in.`
        : e.why
          ? `${esc(e.why)}.`
          : e.tenants.length
            ? ''
            : 'No landless adult lives within a day’s walk.';
  return (
    row +
    `<li class="u2-owemore"><p><i>${actIcon('home')}</i><span>House</span><b>${Math.round(100 * e.condition)}%</b></p>` +
    (e.wood && !none ? `<p class="u2-letwood"><i>${goodIcon('wood')}</i><span>${esc(e.wood)}</span></p>` : '') +
    said +
    (none && !said ? `<p class="u2-owesaid">${none}</p>` : '') +
    some.map((x) => letRow(e, x, head)).join('') +
    (more > 0 ? `<button type="button" class="u2-chip u2-oweeach" data-hud="letall">▸ ${more} more</button>` : '') +
    '<div class="u2-row2"><button type="button" class="u2-chip" data-hud="oweshow" ' +
    `data-tile="${f.house}">${actIcon('target')} Show</button></div></li>`
  );
}
function letRow(e, x, head) {
  const two = x.spouse !== null,
    p = st.pawns[x.id],
    years = (id) => Math.floor(st.pawns[id].age),
    op = Math.round(100 * x.opinion),
    v = st.villages[Sim.settlementIdOf(st, p)],
    home = v && v.name,
    names = `${esc(p.given)}${two ? ` &amp; ${esc(st.pawns[x.spouse].given)}` : ''}`;
  return (
    `<div class="u2-letrow"><span class="u2-letfaces">${faceImg(x.id, 'u2-aface')}${two ? faceImg(x.spouse, 'u2-aface') : ''}</span>` +
    `<span class="u2-owewho">${names}<small>${years(x.id)}${two ? ` &amp; ${years(x.spouse)}` : ''}${home ? ` · ${esc(home)}` : ''}</small></span>` +
    `<span class="u2-loanop ${op > 0 ? 'o1' : op < 0 ? 'o-1' : 'o0'}" title="What they think of you">${goodIcon('friend')}${op > 0 ? '+' : ''}${op}</span>` +
    (x.refuses
      ? `<span class="u2-letno" title="Would refuse">${actIcon('no')}</span>`
      : head
        ? `<button type="button" class="u2-chip" data-hud="offerfarm" data-farm="${e.farm}" data-to="${x.id}">${goodIcon('lease')} Offer</button>`
        : '<span></span>') +
    '</div>'
  );
}
const fmtRations = (n) => (Math.ceil(n - 1e-9) || 0).toLocaleString('en');
function owedRow(r, head) {
  const h = st.households[r.id],
    f = h.farmstead === null ? null : st.farmsteads[h.farmstead],
    v = f && st.villages[f.village],
    k = `owes-${r.id}`,
    open = ui.finfo === k,
    n = r.rentOwed + r.loansOwed,
    tone = DEBT_TONE[r.defaulted > 0 ? 'defaulted' : r.overdue > 0 ? 'overdue' : 'open'],
    due = n > 0 ? fmtRations(n) : !r.tenant && r.days > 0 ? `${actIcon('day')}${fmtRations(r.days)}` : '',
    row =
      `<li><button type="button" class="u2-owerow" data-hud="pinfo" data-slot="finfo" data-k="${k}" aria-expanded="${open}">` +
      `<span>${h.holder === null ? '' : faceImg(h.holder, 'u2-aface')}</span>` +
      `<span class="u2-owewho">${f ? esc(f.name) : 'A household'}${v ? `<small>${esc(v.name)}</small>` : ''}</span>` +
      (r.tenant ? `<b>${r.fields}</b><b>${fmtRations(r.rent)}</b>` : '') +
      `<b class="${tone}">${due}</b></button></li>`;
  return open ? row + owedMore(r, head, f) : row;
}
// The row unfolded: the lease, what is owed by its state, what the next meeting would give for the debts pressed and those that can be
// (r.wins: fields, days of work), the debts one by one (ui.oweEach), and the acts on all of them; Forgive and Give notice ask once more
// (ui.oweAsk), for neither is taken back.
function owedMore(r, head, f) {
  const line = (icon, label, val) => `<p><i>${icon}</i><span>${label}</span><b>${val}</b></p>`,
    out = r.leaseEnds <= st.t,
    ends = r.notice ? 'at the autumn moving day' : out ? 'run out' : whenWords(r.leaseEnds),
    wins = [r.wins.fields && plural(r.wins.fields, 'field'), r.wins.days && plural(r.wins.days, 'day')].filter(Boolean),
    each = ui.oweEach === r.id;
  return (
    '<li class="u2-owemore">' +
    (r.tenant ? line(goodIcon('lease'), r.notice ? 'Notice given: ends' : out ? 'Lease' : 'Lease ends', ends) : '') +
    (r.rentOwed ? line(goodIcon('rent'), 'Rent unpaid', fmtRations(r.rentOwed)) : '') +
    (r.loans ? line(goodIcon('grain'), plural(r.loans, 'loan'), fmtRations(r.loansOwed)) : '') +
    (r.overdue ? line('', DEBT_STATE.overdue, fmtRations(r.overdue)) : '') +
    (r.defaulted ? line('', DEBT_STATE.defaulted, fmtRations(r.defaulted)) : '') +
    (r.atMeeting ? line(actIcon('scales'), 'At the next meeting', fmtRations(r.atMeeting)) : '') +
    (wins.length
      ? line(r.wins.fields ? goodIcon('field') : actIcon('day'), 'If the meeting agrees', wins.join(', '))
      : '') +
    (r.days ? line(actIcon('day'), 'Days of work it owes', fmtRations(r.days)) : '') +
    (r.debts.length > 1
      ? `<button type="button" class="u2-chip u2-oweeach" data-hud="oweeach" data-k="${r.id}" aria-expanded="${each}">` +
        `${each ? '▾' : '▸'} Each debt</button>${each ? r.debts.map((x) => owedDebt(r, x, head)).join('') : ''}`
      : '') +
    (ui.oweSaid && ui.oweSaid.r === r.id ? `<p class="u2-owesaid">${esc(ui.oweSaid.text)}</p>` : '') +
    owedAsk(r, 'all') +
    '<div class="u2-row2">' +
    (f
      ? `<button type="button" class="u2-chip" data-hud="oweshow" data-tile="${f.house}">${actIcon('target')} Show</button>`
      : '') +
    (head ? leaseActs(r) + fieldAsk(r) + debtActs(r, r.debts, 'all') : '') +
    '</div></li>'
  );
}
// One debt of the list: what it is, what is left, its state, and the acts on it alone, as icons
function owedDebt(r, x, head) {
  const state =
      x.at === 'meeting'
        ? 'At the next meeting'
        : x.at === 'working'
          ? 'Being worked off'
          : x.status === 'open' || x.status === 'part'
            ? `Due ${whenWords(x.due)}`
            : DEBT_STATE[x.status],
    icon = goodIcon(x.kind === 'rent' ? 'rent' : 'grain');
  return (
    `<div class="u2-owedebt"><i>${icon}</i><b class="${DEBT_TONE[x.status] || 'v0'}">${fmtRations(x.left)}</b><small>${state}</small>` +
    `<span>${head ? debtActs(r, [x], x.id) : ''}</span></div>${owedAsk(r, x.id)}`
  );
}
// The acts on debts `xs` of line r that can be done now: `at`, 'all' or the one debt's id. For all, the button's word stands beside its icon.
function debtActs(r, xs, at) {
  const all = at === 'all',
    many = xs.length > 1 ? ' all' : '',
    ids = (ys) => ys.map((x) => x.id).join(' '),
    press = xs.filter((x) => x.press),
    forgive = xs.filter((x) => x.forgive),
    chip = (hud, icon, word, data) =>
      `<button type="button" class="u2-chip" data-hud="${hud}" ${data} aria-label="${word}" title="${word}">${icon}${all ? ` ${word}` : ''}</button>`;
  return (
    (press.length
      ? chip('press', actIcon('scales'), `Press${many}`, `data-k="${ids(press)}"`) +
        chip('extend', actIcon('day'), 'A year more', `data-k="${ids(press)}"`)
      : '') +
    (forgive.length
      ? chip('oweask', goodIcon('friend'), `Forgive${many}`, `data-act="forgive" data-r="${r.id}" data-at="${at}"`)
      : '')
  );
}
// Renew and Give notice, where a lease of the tenant's has run out (the Decisions renewLease and endLease): the rent asked anew beside Renew
function leaseActs(r) {
  if (!r.leasesOut.length) return '';
  const keys = r.leasesOut.join(' ');
  return (
    `<button type="button" class="u2-chip" data-hud="renew" data-k="${keys}">${goodIcon('lease')} Renew, ${fmtRations(r.rentAnew)} a year</button>` +
    `<button type="button" class="u2-chip" data-hud="oweask" data-act="notice" data-r="${r.id}" data-at="all">${actIcon('no')} Give notice</button>`
  );
}
// A field asked of the household for as many of its debts as one field meets (sim/fieldasked), named by Kim, 25 Dec 2026: its head may refuse
function fieldAsk(r) {
  const a = r.ask;
  return a
    ? `<button type="button" class="u2-chip" data-hud="askfield" data-k="${r.id}" data-debt="${a.debt}">${goodIcon('field')} ` +
        `Demand tenancy${a.last ? ' of the farm' : ''}, ${fmtRations(a.worth)}</button>`
    : '';
}
// The question before an act that is not taken back
function owedAsk(r, at) {
  const q = ui.oweAsk;
  if (!q || q.r !== r.id || q.at !== String(at)) return '';
  const xs = r.debts.filter((x) => x.forgive && (q.at === 'all' || String(x.id) === q.at)),
    notice = q.act === 'notice';
  if (notice ? !r.leasesOut.length : !xs.length) return '';
  const n = fmtRations(xs.reduce((sum, x) => sum + x.left, 0)),
    yes = notice
      ? `data-hud="notice" data-k="${r.leasesOut.join(' ')}">${actIcon('no')} Give notice`
      : `data-hud="forgive" data-k="${xs.map((x) => `${x.forgive}:${x.id}`).join(' ')}">${goodIcon('friend')} Forgive ${n}`;
  return (
    `<div class="u2-oweask"><p>${notice ? 'The tenancy ends at the autumn moving day, for good.' : `Give up ${n}? They owe you goodwill instead.`}</p>` +
    '<div class="u2-row2"><button type="button" class="u2-chip" data-hud="oweask">Keep</button>' +
    `<button type="button" class="u2-chip" ${yes}</button></div></div>`
  );
}
const LOAN_SIDES = [
  ['borrow', 'purse', 'Borrow', 'Nobody near spares what your household lacks.'],
  ['lend', 'give', 'Lend', 'Nobody near lacks what your household spares.'],
];
function loanButtons(hh) {
  const side = ui.loanList,
    bar =
      '<div class="u2-pick u2-loanbar" role="group" aria-label="Loans">' +
      LOAN_SIDES.map(
        ([k, icon, label]) =>
          `<button type="button" data-hud="loanlist" data-k="${k}" aria-pressed="${side === k}">` +
          `${actIcon(icon)} ${label}</button>`,
      ).join('') +
      '</div>';
  if (!side) return bar;
  const rows = Sim.loanChances(st, hh, side),
    none = LOAN_SIDES.find((x) => x[0] === side)[3];
  if (!rows.length) return bar + `<p class="u2-fnone">${none}</p>`;
  return (
    bar +
    '<ul class="u2-loans">' +
    rows
      .map((x) => {
        const g = goodIcon(x.good),
          n = Math.round(x.n),
          back = Math.round(x.back * 10) / 10,
          op = Math.round(x.opinion),
          face = `${goodIcon('friend')}${op > 0 ? `+${op}` : op}`,
          tone = op > 0 ? 'o1' : op < 0 ? 'o-1' : 'o0',
          no = x.refuses ? ` ${actIcon('no')}` : '',
          say =
            x.side === 'borrow'
              ? `Borrow ${n} ${x.good} of ${x.with}, repaid with ${back} at the harvest`
              : `Lend ${n} ${x.good} to ${x.with}, repaid with ${back} at the harvest`;
        return (
          `<li><button type="button" class="u2-loanrow" data-hud="loango" data-side="${x.side}" data-tile="${x.tile}" ` +
          `data-good="${esc(x.good)}" data-n="${n}" aria-label="${esc(say)}" title="${esc(say)}">` +
          `<span>${g}<b>${n}</b></span><span class="u2-loanwho">${esc(x.with)}${no}</span>` +
          `<span>${actIcon('back')}${g}<b>${back}</b></span><span class="u2-loanop ${tone}">${face}</span></button></li>`
        );
      })
      .join('') +
    '</ul>'
  );
}
const FACE_BODY = {
  sum: faceSummary,
  rel: faceRelations,
  needs: faceNeeds,
  skills: faceSkills,
  att: faceAttitudes,
  stories: faceStories,
  debts: faceDebts,
  dyn: faceDynasty,
};
// ---- the panel ----
function faceRender(me) {
  let id = ui.face === null || ui.face === undefined ? me : ui.face;
  if (!st.pawns[id] || st.pawns[id].died !== null) {
    ui.face = null; // a pawn gone: back to the played one
    id = me;
  }
  const p = st.pawns[id],
    url = faceOf(id),
    img = url ? `<img class="u2-faceimg" src="${url}" alt="">` : actIcon('me'),
    bkey = `${id}|${url || ''}`; // the picture itself: it changes with the season (the winter hood) and with age
  if (needsDraw('face', bkey)) {
    u2.face.innerHTML = img;
    u2.face.setAttribute('aria-label', `${p.given}: what they are doing and how they are`);
    u2.face.classList.toggle('other', id !== me);
  }
  if (u2.facep.hidden) return;
  const tab = FACE_BODY[ui.ftab] ? ui.ftab : 'sum',
    repay = ui.repay ? `${ui.repay.id}:${ui.repay.n}` : '',
    owes = `${ui.letAll}|${ui.oweEach}|${ui.oweActs}|${ui.oweAsk ? Object.values(ui.oweAsk).join() : ''}`, // the tenants' and debtors' list
    wish = me >= 0 ? Sim.wishesOf(st, me).match : '',
    hid = me >= 0 ? st.pawns[me].household : null,
    kid = `${wish}|${ui.kidAct}|${ui.kidSaid ? ui.kidSaid.text : ''}|${hid === null ? '' : st.households[hid].goal}`,
    key = `${id}|${Math.floor(st.t)}|${tab}|${ui.finfo}|${followPlayed}|${repay}|${ui.loanList || ''}|${(st.cases || []).length}|${owes}|${kid}`;
  if (!needsDraw('facep', key)) return;
  const occ = VB['sim/occupations'].occupationName(st, p),
    kin = id !== me && me >= 0 ? Sim.bond(st, me, id) : null;
  // patched: an hour turns five times a second at 10x, and written whole it dropped the taps on it. A tab's body is its own: scrolled anew
  patchHTML(
    u2.facep,
    '<header>' +
      `<button type="button" class="u2-fpt${id !== me ? ' other' : ''}" data-hud="face" aria-label="Fold">${img}</button>` +
      `<div class="u2-fname"><h2>${esc(Sim.fullName(p))}</h2>` +
      `<div class="u2-fsub"><span class="u2-anum">${Math.floor(p.age)}</span>${occ ? `<span>${esc(faceCap(occ))}</span>` : ''}` +
      (kin ? `<span class="u2-abond">${bondIcon(kin)}<small>${esc(Sim.bondWord(st, me, id))}</small></span>` : '') +
      `</div>${faceMarks(p)}</div>${lifeSetButton('u2-fbell')}</header>` +
      `<nav class="u2-ftabs" role="tablist">${FACE_TABS.map(
        ([k, icon, label]) =>
          `<button type="button" role="tab" class="u2-ftab" data-hud="ftab" data-k="${k}" aria-selected="${k === tab}" ` +
          `aria-label="${label}" title="${label}">${icon()}</button>`,
      ).join('')}</nav>` +
      `<div class="u2-fbody" data-key="${id}-${tab}"><h3 class="u2-ftitle">${FACE_TABS.find(([k]) => k === tab)[2]}</h3>` +
      `${FACE_BODY[tab](id, p, me) || '<span class="u2-fnone">–</span>'}</div>`,
  );
}
