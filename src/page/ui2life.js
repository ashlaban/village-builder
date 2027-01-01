// @sys page/ui2life: the line's life events as cards over the map that pause the game, and as badges in the alert column (Kim, 5-7 Dec)
// ======== life-event cards (Kim, 5 Dec 2026; docs/future/life-events) ========
// The line's own life events are read from the record as they are written: a child born to the played pawn, a marriage of the played
// pawn or of its child, a child moving out (not by marriage, which its marriage tells), and a death in the played household. Each
// pauses the game with a card over the map (Kim: a birth pauses too); the events of one game day share one card (Kim). The played
// pawn's own death shows two cards stacked, its death and the succession (page/play lineNews), and pauses (Kim, 5 Dec 22:57). Every
// kind can be turned off in the game (Kim: a setting per kind; the panel at the foot of this file): off, it shows no card and does not
// pause, and its badge stays; asked when the event is read, so that a card already shown stays as it is. Every
// event is also a badge in the alert column at the left edge (Kim: they also appear as alerts, badges at the edge; page/ui2alerts).
// The page only reads st.
const LIFE_OFF_KEY = 'vb.lifeOff';
// The kinds, in the order their panel lists them: label and icon.
const LIFE_KINDS = {
  birth: { label: 'Births', icon: () => goodIcon('child') },
  marriage: { label: 'Marriages', icon: () => goodIcon('married') },
  move: { label: 'Moving out', icon: () => actIcon('walk') },
  death: { label: 'Deaths in your household', icon: () => goodIcon('grieving') },
  stone: { label: 'Memorial stones raised', icon: () => goodIcon('memorial') }, // what came of the carving (page/ui2stone)
  succession: { label: 'Your death and who comes after', icon: () => goodIcon('holder') },
  // the groups that had no card nor badge (Kim, 7 Dec, as proposed 6 Dec): a card that pauses for your own wedding or funeral ale, your
  // own farm and a courtship; a badge alone for the rest, a match proposed or refused among them. A badge-only kind turned off shows nothing.
  gathering: { label: 'Gatherings', icon: () => goodIcon('ale') },
  meeting: { label: 'Village meetings', icon: () => actIcon('green') },
  land: { label: 'Land and farms', icon: () => goodIcon('field') },
  match: { label: 'Matches and courting', icon: () => goodIcon('courting') },
  people: { label: 'People joining your household', icon: () => goodIcon('people') },
  sale: { label: 'Home from selling', icon: () => actIcon('purse') }, // a round with ordered goods is over (page/ui2sell)
  journey: { label: 'Trips called off', icon: () => actIcon('no') }, // a badge alone
  debt: { label: 'Debts and help', icon: () => goodIcon('grain') },
  bond: { label: 'Friends, quarrels and talk', icon: () => goodIcon('friend') },
  // a Decision the played pawn takes: a card that pauses (Kim, 11 Dec); and the old toasts' news (VB-2190; Kim, 11 Dec: info alerts),
  // what the record's rule of notability (sim/notable) gives for the played pawn and no row above tells, a badge alone
  decision: { label: 'Decisions you take', icon: () => ICON.signpost },
  news: { label: 'Kin and village news', icon: () => goodIcon('people') },
};
// The record's kinds of each new group.
const LIFE_GROUP = {
  meeting: ['custom', 'split', 'parted', 'meetingFailed', 'millVote', 'cause'],
  land: [
    'claim',
    'empty',
    'cottage',
    'left',
    'inherited',
    'tenancyPassed',
    'tenancyEnded',
    'foreclosed',
    'fieldGiven',
    'landSold',
  ],
  match: [
    'offered',
    'matchRefused',
    'offerLapsed',
    'offerRefused',
    'courting',
    'courtingEnded',
    'wishLapsed',
    'putOff',
    'marriedAgainst',
    'leftRefused',
  ],
  people: ['joined', 'service', 'guardian'],
  debt: ['gift', 'helped', 'loanDefaulted', 'debtPressed', 'debtForgiven', 'debtExtended', 'keepPressed'],
  bond: ['closeFriend', 'enemy', 'quarrel', 'fellOut', 'heardOfUs', 'lieExposed', 'case', 'levyBreached'],
};
// A proposal, and what came of it, never pauses (Kim, 26 Dec 2026): one that waits for an answer is its proposer's face in the column
// (page/ui2offer), and these are badges alone.
const LIFE_ASKED = new Set(['offered', 'matchRefused', 'offerLapsed', 'offerRefused']);
const LIFE_GROUP_OF = Object.fromEntries(Object.entries(LIFE_GROUP).flatMap(([g, ks]) => ks.map((k) => [k, g])));
let lifeOff = new Set();
try {
  const kept = JSON.parse(localStorage.getItem(LIFE_OFF_KEY) || '[]');
  if (Array.isArray(kept)) lifeOff = new Set(kept.filter((k) => LIFE_KINDS[k]));
} catch (e) {
  /* no storage: every kind on */
}
/** @typedef {{kind: string, ev: any, faces: number[], title: string, dead?: boolean, self?: boolean, arrow?: boolean,
 *   outcome?: boolean, farm?: number | null, html?: string, note?: string, chips?: string[], words?: string[], guests?: number[],
 *   pause?: boolean, shown?: number,
 *   n?: number, mkey?: string | null, first?: string, village?: number}} LifeRow */
/** @typedef {{day: number, rows: LifeRow[], stack?: boolean, under?: LifeCard, view?: number}} LifeCard */
/** @type {{st: object | null, from: number, read: number, cards: LifeCard[], open: LifeCard | null, resume: number,
 *   recent: LifeRow[], keys: Set<string>, gseen: number[], givers: Set<string>, shows: string}} */
const life = {
  shows: '', // what the card says, as it was last written
  st: null,
  from: 0,
  read: 0, // how much of the run's record has been looked through (lifeTick)
  cards: [],
  open: null,
  resume: 0,
  recent: [],
  keys: new Set(),
  gseen: [],
  givers: new Set(),
};
const lifeGiven = (id) => st.pawns[id].given;
const lifeChildOf = (id, of) => {
  const p = st.pawns[id];
  return p.father === of || p.mother === of;
};
// What a record event is to the line, given the played pawn `me` (or the one just dead) and its household: a row {kind, ev, ...} or null.
function lifeRow(ev, me, hhs) {
  const k = ev.kind;
  if (k === 'born' && ev.pawn !== undefined && lifeChildOf(ev.pawn, me)) {
    const p = st.pawns[ev.pawn];
    return { kind: 'birth', ev, faces: [ev.pawn], title: `A ${p.sex === 'm' ? 'son' : 'daughter'}: ${p.given}` };
  }
  if (k === 'married' && ev.other !== undefined) {
    const two = [ev.pawn, ev.other];
    if (two.some((id) => id === me || lifeChildOf(id, me)))
      return { kind: 'marriage', ev, faces: two, title: `${lifeGiven(ev.pawn)} weds ${lifeGiven(ev.other)}` };
  }
  // a child who moves out, and anyone else who leaves the played house (Kim, 28 Dec: a relative who inherits a farm goes, and is told);
  // of a marriage only the children who follow, as the wedding tells the pair
  const leaves = k === 'joined' && ev.fromFarm !== undefined,
    ours = leaves && hhs.has(st.farmsteads[ev.fromFarm].household),
    weds = leaves && ev.reason === 'marriage';
  if (
    (leaves && (weds ? ours && ev.t - st.pawns[ev.pawn].born < 18 * Sim.YEAR : ours || lifeChildOf(ev.pawn, me))) ||
    (k === 'left' && lifeChildOf(ev.pawn, me))
  ) {
    const to = ev.farm !== undefined ? st.farmsteads[ev.farm].name : '';
    const who = lifeGiven(ev.pawn);
    if (ev.reason === 'foster') return { kind: 'move', ev, faces: [ev.pawn], title: `${who} goes to live at ${to}` };
    if (ev.reason === 'home' && hhs.has(ev.household))
      return { kind: 'move', ev, faces: [ev.pawn], title: `${who} comes home`, words: [`${ev.text}.`] };
    return {
      kind: 'move',
      ev,
      faces: [ev.pawn],
      title: `${who} moves out${to ? ` to ${to}` : ''}`,
      words: ev.reason === 'heir' ? [`To the farm ${to}, which passed to a new holder in line for it.`] : [],
    };
  }
  if (
    k === 'died' &&
    ev.pawn !== undefined &&
    (ev.pawn === me || (ev.household !== undefined && hhs.has(ev.household)))
  ) {
    const p = st.pawns[ev.pawn];
    return {
      kind: 'death',
      ev,
      faces: [ev.pawn],
      dead: true,
      self: ev.pawn === me,
      title: `${p.given} has died`,
      note: `${Math.floor((ev.t - p.born) / Sim.YEAR)} winters`,
    };
  }
  if (k === 'memorial' && ev.pawn === me && !ev.self) return stoneRow(ev);
  if (k === 'sold' && hhs.has(ev.household)) return sellHomeRow(ev);
  if (ev.gains && ev.farm !== undefined && hhs.has(st.farmsteads[ev.farm].household)) return lifeOutcomeRow(ev);
  // a planned journey called off, and why (sim/journeyplan): an alert, no card
  if (k === 'journeyOff' && hhs.has(ev.household))
    return {
      kind: 'journey',
      ev,
      faces: [ev.pawn],
      title: 'A planned trip was called off',
      words: [`${ev.text}.`],
      pause: false,
    };
  if (k === 'decided' && ev.pawn === me) {
    const other = ev.other !== undefined && ev.other !== null && ev.other >= 0 ? [ev.other] : [];
    return { kind: 'decision', ev, faces: [me, ...other], title: String(ev.text || 'A Decision taken') };
  }
  return lifeGroupRow(ev, me, hhs);
}
// What came of an act of the played household (Kim, 26 Dec 2026: an ale evening or a feast, once it is over): a badge alone, whose card
// shows what it cost and what it gave as chips, the words behind ▸. For any event that carries `gains` (sim/feast Gains).
const LIFE_OUTCOME = {
  aleEvening: 'The ale evening is over',
  harvest: 'The harvest home is over',
  wedding: 'The wedding feast is over',
  funeralAle: 'The funeral ale is over',
};
const LIFE_GAIN = [
  {
    k: 'barrels',
    icon: () => goodIcon('ale'),
    short: (n) => `−${n}`,
    long: (n) => `${plural(n, 'barrel')} of ale poured`,
  },
  {
    k: 'food',
    icon: () => goodIcon('grain'),
    short: (n) => `−${n}`,
    long: (n) => `${plural(n, 'ration')} of food eaten`,
  },
  { k: 'guests', icon: () => goodIcon('people'), short: (n) => `${n}`, long: (n) => `${plural(n, 'guest')} came` },
  {
    k: 'treasures',
    icon: () => goodIcon('hanging'),
    short: (n) => `+${n}`,
    long: (n) => `the hangings were up: each guest thinks about ${n} better of you for them`,
  },
  {
    k: 'liked',
    icon: () => goodIcon('friend'),
    short: (n) => `${n}`,
    long: (n) => `${n === 1 ? '1 guest thinks' : `${n} guests think`} better of you`,
  },
  {
    k: 'goodwill',
    icon: () => traitIcon('generosity'),
    short: (n) => `+${n}`,
    long: (n) => `their households owe you ${plural(n, 'ration')} of goodwill`,
  },
  { k: 'status', icon: () => goodIcon('standing'), short: (n) => `+${n}`, long: (n) => `your standing rose by ${n}` },
];
const LIFE_POINTS = ['status', 'treasures']; // kept as shares of one, shown as points
function lifeOutcomeRow(ev) {
  const got = LIFE_GAIN.map(({ k, icon, short, long }) => {
    const v = ev.gains[k] === undefined ? 0 : LIFE_POINTS.includes(k) ? 100 * ev.gains[k] : ev.gains[k],
      n = v > 0 ? Math.max(1, Math.round(v)) : 0;
    return n ? { chip: `${icon()}<b>${short(n)}</b>`, words: long(n) } : null;
  }).filter(Boolean);
  return {
    kind: 'gathering',
    ev,
    outcome: true,
    faces: [],
    title: LIFE_OUTCOME[ev.kind] || 'It is done',
    chips: got.map((x) => x.chip),
    words: got.length ? got.map((x) => `${cap(x.words)}.`) : ['No guest came.'],
    guests: ev.gains.who || [],
    pause: false,
  };
}
// The old toasts' news (VB-2190): an event notable to the played pawn (sim/notable: kin's births, marriages and deaths, a holder's
// death, a death from hunger, a farm left empty, claimed or built, a custom changed, a cause taken up, a meeting that did not decide,
// what is said of its household) as a badge alone; the same kind in one village on one game day shares one ("3 births in Ulsäter").
function lifeNewsRow(ev, me) {
  if (me < 0) return null;
  const why = Sim.notable(st, ev, me);
  if (!why || !why.length) return null;
  const faces = [ev.pawn, ev.other].filter((id) => Number.isInteger(id) && id >= 0 && st.pawns[id]);
  return {
    kind: 'news',
    ev,
    faces,
    title: String(Sim.eventLine(st, ev) || ev.kind).replace(/\.$/, ''),
    pause: false,
    n: 1,
    first: String(Sim.eventLine(st, ev) || ev.kind).replace(/\.$/, ''),
    village: lifeVillageOf(ev),
    mkey: lifeVillageOf(ev) >= 0 ? `${ev.kind}|${lifeVillageOf(ev)}|${Math.floor(ev.t / Sim.DAY)}` : null,
  };
}
const lifeVillageOf = (ev) =>
  Number.isInteger(ev.village) ? ev.village : Number.isInteger(ev.farm) ? st.farmsteads[ev.farm].village : -1;
// A news badge's words: the event's own, or, for several of a kind in one village on one day, the count and the kind's word
function lifeNewsTitle(r) {
  const word = Sim.EVENTS[r.ev.kind]?.word,
    v = st.villages[r.village].name;
  return word ? `${r.n} ${word} in ${v}` : `${r.first}, and ${r.n - 1} more in ${v}`;
}
// A row of the groups that had none (Kim, 7 Dec): what concerns the played pawn, its household, its children or its village.
function lifeGroupRow(ev, me, hhs) {
  const k = ev.kind,
    g = LIFE_GROUP_OF[k];
  if (!g || me < 0 || (ev.self && k !== 'matchRefused')) return null; // told once: in the village's words, not again in the pawn's own
  const P = st.pawns,
    mine = (id) =>
      id !== undefined && id !== null && id >= 0 && (id === me || hhs.has(P[id].household) || lifeChildOf(id, me)),
    ours = ev.household !== undefined && hhs.has(ev.household),
    home = farmOf(P[me]),
    village = home ? home.village : -1,
    here = ev.village === village || (ev.farm !== undefined && st.farmsteads[ev.farm].village === village),
    who = ev.pawn !== undefined && ev.pawn !== null ? lifeGiven(ev.pawn) : '',
    other = ev.other !== undefined && ev.other !== null ? lifeGiven(ev.other) : '',
    farm = ev.farm !== undefined ? st.farmsteads[ev.farm].name : '',
    faces = [ev.pawn, ev.other].filter((id) => id !== undefined && id !== null && id >= 0);
  const row = (title, pause = false) => ({ kind: g, ev, faces, title, pause });
  if (g === 'meeting') {
    if (!here || (k === 'cause' && ev.reason !== 'natural')) return null;
    const t = {
      custom: 'A custom changes',
      split: 'The village parts over a custom',
      meetingFailed: 'The meeting did not decide',
    };
    return row(t[k] || (k === 'millVote' ? 'The meeting votes on a mill' : `${who} takes up a cause`));
  }
  if (g === 'land') {
    if (!here && !ours && !mine(ev.pawn)) return null;
    // the heir's own farm on the succession is told by the succession's card
    if (k === 'inherited' && lineNews && ev.pawn === lineNews.pawn && ev.t <= lineNews.t + Sim.DAY) return null;
    const own = ours || (home !== null && ev.farm === home.id) || mine(ev.pawn);
    const t = {
      claim: `${who} claims ${farm || 'a farm'}`,
      empty: 'A farm stands empty',
      cottage: /foundation/.test(ev.text || '')
        ? `A stone foundation at ${farm}`
        : /roof of tiles/.test(ev.text || '')
          ? `A tile roof at ${farm}`
          : `A new house${farm ? ` at ${farm}` : ''}`,
      left: `${who} sets out for new land`,
      inherited: `${who} holds ${farm || 'the farm'}`,
      tenancyPassed: `The tenancy of ${farm} passes to ${who}`,
      tenancyEnded: `The tenancy of ${farm || 'a farm'} ends`,
      foreclosed: `${farm || 'A farm'} is taken for its debt`,
      fieldGiven: `${farm || 'A farm'} becomes a tenant for its debt`,
      landSold: /last field/.test(ev.text || '') ? `${farm || 'A farm'} is sold` : `${farm || 'A farm'} sells a field`,
    };
    // a sale of the played head's own needs no pause: it has just said yes to it
    return row(t[k], own && !(k === 'landSold' && (ev.pawn === me || ev.other === me)));
  }
  if (g === 'match') {
    if (!mine(ev.pawn) && !mine(ev.other)) return null;
    if (
      k === 'offered' &&
      offersNow().some((o) => o.basis === 'match' && o.man.id === ev.pawn && o.woman.id === ev.other)
    )
      return null; // told by its face in the column
    if ((k === 'offerLapsed' || k === 'offerRefused') && !/match|marr/i.test(ev.text || '')) return null; // a place in service is no match
    const t = {
      offered: `A match for ${who}`,
      matchRefused: `${who} refuses a match`,
      offerLapsed: 'A match lapses',
      offerRefused: 'A match is refused',
      courting: `${who} courts ${other}`,
      courtingEnded: `${who} no longer courts ${other}`,
      wishLapsed: `${who} gives up hope of a match`,
      putOff: `${who} and ${other} put off marrying`,
      marriedAgainst: `${who} marries against the match`,
      leftRefused: `${who} may not leave`,
    };
    return row(t[k], !LIFE_ASKED.has(k));
  }
  if (g === 'people') {
    if (!ours || ev.self || ev.pawn === me || lifeChildOf(ev.pawn, me) || ev.reason === 'marriage') return null;
    return row(
      k === 'guardian'
        ? `${who} takes a ward`
        : k === 'service'
          ? `${who} comes into service`
          : `${who} joins the household`,
    );
  }
  if (g === 'debt') {
    if (k === 'gift' || k === 'helped') {
      // the first help or gift from each giver to the household
      const giver = k === 'gift' ? ev.other : ev.pawn;
      if (!ours || ev.self || mine(giver) || giver === undefined) return null;
      const key = `${ev.household}:${giver}`;
      if (life.givers.has(key)) return null;
      life.givers.add(key);
      return row(
        k === 'gift' ? `A gift from ${giver !== null ? lifeGiven(giver) : 'a neighbour'}` : `${who} helps out`,
      );
    }
    if (!ours && !mine(ev.pawn) && !mine(ev.other)) return null;
    const t = {
      loanDefaulted: 'A loan unpaid',
      debtPressed: 'A debt pressed',
      debtForgiven: 'A debt forgiven',
      debtExtended: 'A year more for a debt',
      keepPressed: 'Keep pressed',
    };
    return row(t[k]);
  }
  // bonds: the played pawn's own, and its household's cases and days owed
  if (k === 'case' || k === 'levyBreached') {
    if (!ours && !mine(ev.pawn) && !mine(ev.other)) return null;
    return row(k === 'case' ? 'A case at the meeting' : 'A day of work owed');
  }
  if (ev.pawn !== me) return null;
  const t = {
    closeFriend: `A close friend: ${other}`,
    enemy: `An enemy: ${other}`,
    quarrel: `A quarrel with ${other}`,
    fellOut: `Fell out with ${other}`,
    heardOfUs: 'Talk of your household',
    lieExposed: 'A lie found out',
  };
  return row(t[k]);
}
// A gathering that concerns the played pawn, as it begins (Sim.gatherings): a row; it pauses for its own wedding or funeral ale.
function lifeGatheringRow(g, me, hhs) {
  const o = st.occasions.find((x) => x.id === g.id),
    fors = o && Array.isArray(o.for) ? o.for.filter((id) => typeof id === 'number') : [],
    own = g.rare && fors.some((id) => id === me || hhs.has(st.pawns[id].household) || lifeChildOf(id, me));
  return {
    kind: 'gathering',
    farm: g.farm,
    ev: { t: st.t, kind: 'gatheringBegun', pawn: fors[0] },
    faces: fors.slice(0, 2),
    title:
      {
        wedding: 'A wedding',
        funeral: 'A funeral ale',
        ale: 'An ale evening',
        rite: "The season's rite",
        evening: 'The village evening',
        harvest: 'A harvest home',
      }[g.kind] || 'A gathering',
    words: [g.text],
    pause: own,
  };
}
// The record's words for a row, and its feast's (the wedding, the funeral ale) of that day and farm: shown behind ▸.
function lifeWords(row) {
  const day = Math.floor(row.ev.t / Sim.DAY),
    lines = [String(Sim.eventLine(st, row.ev) || '')];
  const feast = row.kind === 'marriage' ? 'wedding' : row.kind === 'death' ? 'funeralAle' : '';
  if (feast)
    for (let i = st.record.length - 1; i >= 0 && st.record[i].t >= day * Sim.DAY - Sim.DAY; i--) {
      const e = st.record[i];
      if (e.kind === feast && e.pawn !== undefined && (e.pawn === row.ev.pawn || e.other === row.ev.pawn) && e.text)
        lines.push(e.text);
    }
  return lines.filter(Boolean);
}
// Read the record's new events each frame: the line's rows, gathered by game day into cards (the played pawn's death and its
// succession into two cards stacked); a card whose kinds are all off is not shown, its rows go to the alert alone.
function lifeTick() {
  lifeBadges();
  if (!st || !st.player) return;
  if (life.st !== st || st.t < life.from) {
    // a new game or a load (or time set back, by a load or a test's hand): only what happens from now on is told
    Object.assign(life, {
      st,
      from: st.t,
      read: 0,
      cards: [],
      open: null,
      recent: [],
      keys: new Set(),
      gseen: st.occasions.map((o) => o.id), // those begun before are not told
      givers: new Set(),
    });
    lifeClose(false);
    return;
  }
  const dead = lineNews && lineNews.t >= life.from ? lineNews.dead : -1,
    me = played();
  const fresh = [];
  // the record only grows, so each frame goes on from where the last one ended; a folded slot is a number, of long ago
  for (; life.read < st.record.length; life.read++) {
    const ev = st.record[life.read];
    if (ev && typeof ev === 'object' && ev.t >= life.from) fresh.push(ev);
  }
  const hhs = new Set();
  for (const id of [me, dead]) if (id >= 0 && st.pawns[id].household !== null) hhs.add(st.pawns[id].household);
  const begun = me >= 0 ? Sim.gatherings(st, me, life.gseen) : []; // its own list of those seen, apart from the toasts'
  if (!fresh.length && !begun.length) return;
  redraw('year'); // their badges in the column at once, though the card pauses the game (page/ui2kit needsRead)
  for (const g of begun) {
    const row = lifeGatheringRow(g, me, hhs);
    if (lifeOff.has('gathering')) continue;
    life.recent.push(row);
    if (!row.pause) continue;
    const day = Math.floor(row.ev.t / Sim.DAY),
      card = [life.open, ...life.cards].find((c) => c && c.day === day && !c.stack);
    if (card) card.rows.push(row);
    else life.cards.push({ day, rows: [row] });
  }
  for (const ev of fresh) {
    const row =
      (dead >= 0 && ev.kind === 'died' && ev.pawn === dead ? lifeRow(ev, dead, hhs) : null) ||
      (me >= 0 ? lifeRow(ev, me, hhs) : null) ||
      (dead >= 0 && ev.kind !== 'died' && ev.t <= lineNews.t + Sim.DAY ? lifeRow(ev, dead, hhs) : null) ||
      lifeNewsRow(ev, me);
    if (!row) continue;
    const badge = row.outcome || !!LIFE_GROUP_OF[ev.kind] || row.kind === 'news' || row.kind === 'journey';
    if (badge && lifeOff.has(row.kind)) continue; // a badge-only kind turned off shows nothing
    // births, marriages, moves and deaths always pause (Kim, 5 Dec), and a Decision taken (Kim, 11 Dec)
    if (!badge) row.pause = true;
    if (row.mkey) {
      const same = life.recent.find((r) => r.mkey === row.mkey);
      if (same) {
        // one badge a kind a village a day: its count and its words grow, and it shows its time afresh
        same.n++;
        same.title = lifeNewsTitle(same);
        same.shown = 0;
        continue;
      }
    }
    // its outcome takes the place of the notice that it began
    if (row.outcome && !life.open)
      life.recent = life.recent.filter((r) => !(r.ev.kind === 'gatheringBegun' && r.farm === ev.farm));
    // one row for an event told twice (in a pawn's own voice and the village's, or from each side of a pair)
    // and a match offered or put off again for the same two is told the first time only
    const pair = [ev.pawn, ev.other].filter((id) => id !== undefined && id !== null).sort((a, b) => a - b),
      key =
        row.kind === 'match'
          ? `${ev.kind}:${pair.join('-')}`
          : row.kind === 'decision' || row.kind === 'news'
            ? `${row.kind}:${ev.t}:${ev.kind}:${ev.pawn}:${ev.text}`
            : `${row.kind}:${Math.floor(ev.t / Sim.DAY)}:${ev.kind}:${ev.pawn}`;
    if (life.keys.has(key)) continue;
    life.keys.add(key);
    if (!row.pause) {
      if (!lifeOff.has(row.kind)) life.recent.push(row); // a badge alone
      continue;
    }
    life.recent.push(row);
    if (row.self && lineNews && lineNews.dead === row.ev.pawn) {
      // the played pawn's death: its card and the succession's, stacked, each its own kind's switch
      if (!lifeOff.has('death')) life.cards.push({ day: -1, rows: [row], stack: true });
      const next = lifeSuccessionRow(row.ev);
      life.recent.push(next);
      if (!lifeOff.has('succession')) life.cards.push({ day: -1, rows: [next], stack: true });
      continue;
    }
    if (lifeOff.has(row.kind)) continue; // its badge alone
    const day = Math.floor(row.ev.t / Sim.DAY),
      card = [life.open, ...life.cards].find((c) => c && c.day === day && !c.stack);
    if (card) card.rows.push(row);
    else life.cards.push({ day, rows: [row] });
  }
  if (life.open) lifeDraw();
  else lifeNext();
}
// The succession's row, from the line's news: the dead pawn's face to its successor's, the farm, who stands next now.
function lifeSuccessionRow(ev) {
  const L = lineNews,
    q = st.pawns[L.pawn],
    f = farmOf(q),
    next = Sim.successor(st, L.pawn);
  return {
    kind: 'succession',
    ev,
    faces: [L.dead, L.pawn],
    arrow: true,
    title: `You are ${q.given} now`,
    chips: [
      f ? `${goodIcon('holder')}<span>${esc(f.name)}</span>` : '',
      next ? `${goodIcon('heir')}<span>${esc(st.pawns[next.id].given)}</span>` : '',
    ].filter(Boolean),
    words: [L.text + '.'],
  };
}
// Show the next card (with the one stacked under it), pausing the game; the speed before is taken up again when the last is closed.
function lifeNext() {
  if (life.open || !life.cards.length) return;
  life.open = life.cards.shift();
  if (life.open.stack && life.cards[0] && life.cards[0].stack) life.open.under = life.cards.shift();
  if (speed > 0) life.resume = speed;
  setSpeed(0);
  lifeDraw();
}
// Who came (Kim, 26 Dec 2026): the guests' faces in a line, and at a tap each one in the panels' thin list of people (page/ui2anchor),
// the dead left out; a tap on one opens their portrait.
const LIFE_FACES = 6;
function lifeGuests(ids) {
  const who = ids.map((id) => st.pawns[id]).filter((p) => p.died === null);
  if (!who.length) return '';
  const more = who.length - LIFE_FACES;
  return `<details class="u2-lifewho"><summary aria-label="Who came">${who
    .slice(0, LIFE_FACES)
    .map((p) => faceImg(p.id, 'face'))
    .join('')}${more > 0 ? `<b>+${more}</b>` : ''}<span>▸</span></summary>${anchorPeople(who)}</details>`;
}
function lifeCardHTML(c, cls) {
  const rows = c.rows,
    r0 = rows[0],
    cal = Sim.cal(r0.ev.t),
    when = `${seasonIcon(cal.season)}<span>${cap(Sim.SEASONS[cal.season])} ${U2_WEEK[Math.floor(cal.doy / 4) % 3]} · year ${u2Year(cal)}</span>`;
  const body = rows
    .map((r) => {
      const faces = r.faces
        .map(
          (id, i) =>
            (i && r.arrow ? `<span class="u2-lifej">${actIcon('walk')}</span>` : '') +
            `<span class="u2-lifef${r.dead || (r.arrow && !i) ? ' dead' : ''}">${faceImg(id, 'face')}</span>`,
        )
        .join(r.kind === 'marriage' ? `<span class="u2-lifej">${goodIcon('married')}</span>` : '');
      const chips = (r.chips || []).concat(r.note ? [`<span>${esc(r.note)}</span>`] : []);
      const dead = r.kind === 'succession' || (r.dead && !c.stack) ? r.faces[0] : -1, // of whom a stone may be raised
        words = (r.words || lifeWords(r)).concat(stoneWords(dead));
      return (
        `<div class="u2-liferow" data-life="${r.kind}"><div class="u2-lifefaces">${faces}</div><b class="u2-lifet">${esc(r.title)}</b>` +
        (chips.length
          ? `<div class="u2-lifechips">${chips.map((x) => `<span class="u2-lifechip">${x}</span>`).join('')}</div>`
          : '') +
        (r.html || '') +
        lifeGuests(r.guests || []) +
        stoneOfferHTML(dead) +
        (words.length
          ? `<details class="u2-lifewhy"><summary>▸ ···</summary>${words.map((w) => `<p>${esc(w)}</p>`).join('')}</details>`
          : '') +
        '</div>'
      );
    })
    .join('');
  return (
    `<div class="u2-lifecard${cls}" role="dialog" aria-label="${esc(rows.map((r) => r.title).join('; '))}">` +
    `<span class="u2-lifekind${rows.some((r) => r.dead) ? ' grief' : ''}">${LIFE_KINDS[r0.kind].icon()}</span>` +
    `${body}<div class="u2-lifewhen">${when}</div>` +
    // one kind of card, with its badge (Kim, 7 Dec): Dismiss, the default, takes the badge away; Keep leaves it at the edge
    (cls
      ? ''
      : `<button type="button" class="u2-lifebook" data-life-chron aria-label="Chronicle" title="Chronicle">${CHRON_BOOK}</button>` +
        lifeSetButton('u2-lifebook u2-lifeset') +
        `<button type="button" class="u2-lifeok u2-lifedis" data-life-ok>Keep</button> ` +
        `<button type="button" class="u2-lifeok" data-life-dismiss>Dismiss</button>`) +
    '</div>'
  );
}
function lifeDraw() {
  let el = $('u2Life');
  if (!life.open) {
    if (el) el.hidden = true;
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = 'u2Life';
    el.className = 'u2-life';
    el.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? e.target : null,
        x = t && t.closest('[data-life-dismiss]');
      if (x instanceof HTMLElement && life.open) {
        // Dismiss takes away the badges of what the card (and the one under it) showed
        const o = life.open,
          shown = [...o.rows, ...(o.under ? o.under.rows : [])];
        life.recent = life.recent.filter((r) => !shown.includes(r));
        lifeClose(o.view === undefined);
      } else if (t && t.closest('[data-life-chron]'))
        chronOpen(); // the card stays under it
      else if (t && t.closest('[data-hud="lifeset"]'))
        lifeSetOpen(); // and here
      else if (t && t.closest('.u2-lifewho [data-pawn]')) {
        // a guest: the card goes, its badge stays, and the portrait becomes theirs
        const row = t.closest('.u2-lifewho [data-pawn]');
        lifeClose(true);
        if (row instanceof HTMLElement) openFace(Number(row.dataset.pawn));
      } else if (t && t.closest('[data-life-debts]')) {
        // who owes you: the card goes, the portrait's Obligations tab opens
        lifeClose(true);
        openDebts();
      } else if (t && t.closest('[data-life-stone]')) {
        // the stone goes into the plan, and the card says so
        stonePlan(playedHouse().f.house);
        lifeDraw();
      } else if (t && t.closest('[data-life-ok]')) lifeClose(life.open === null || life.open.view === undefined);
    });
    document.body.appendChild(el);
  }
  // the stacked pair: the death's card under the succession's, offset, both read at once (Kim: stacked on top of each other)
  const html =
    (life.open.under ? lifeCardHTML(life.open, ' under') : '') + lifeCardHTML(life.open.under || life.open, '');
  // Written only when the card says something else: a card opened from its badge stands while the game runs, and anything told anywhere on
  // the islands asks for it to be drawn. Written each time, its buttons were new ones before a finger was lifted, and did nothing (Kim's
  // report of 1 Jan: three taps on one button in two seconds).
  if (el.hidden || html !== life.shows) el.innerHTML = html;
  life.shows = html;
  el.hidden = false;
}
// OK: the card goes; the next waits its turn; with none left the game goes on at the speed it had.
function lifeClose(resume) {
  life.open = null;
  lifeDraw();
  if (life.cards.length) return lifeNext();
  if (resume && life.resume > 0) setSpeed(life.resume);
  life.resume = 0;
}
// ---- the badges, entries of the alert column (VB-2176; Kim, 6-7 Dec: one column, the life badges one kind of entry in it) ----
// One a life event since it was dismissed, at the info level, newest nearest the foot (page/ui2alerts alertColumn): the kind of event
// first, a large mark on its kind's colour, and the people in it as small faces along its bottom border (Kim, 6 Dec: told apart from the
// portrait above). A tap opens its event's card again (Kim, 7 Dec); it stays 5 minutes of running play (ALERT_SHOW) or until dismissed
// on its card or by a right-click.
const LIFE_TINT = {
  birth: 'b',
  marriage: 'm',
  move: 'v',
  death: 'd',
  stone: 's',
  succession: 's',
  gathering: 'g',
  meeting: 'c',
  land: 'l',
  match: 'm',
  people: 'b',
  sale: 'l',
  debt: 'v',
  bond: 'f',
  decision: 's',
  news: 'c',
};
// The column redraws when the list changes (its key holds the entries); nothing to draw here.
function lifeBadges() {}
// The column has one entry for them all (Kim, 22 Dec 2026: a quiet map), a book with their number; a tap unfolds the badges beside it.
const lifeAlerts = () =>
  life.st === st && life.recent.length
    ? [
        {
          k: 'life',
          level: 0,
          life: life.recent.map((r, i) => ({ life: r, at: i })),
          icon: CHRON_BOOK,
          n: String(life.recent.length),
          line: `${plural(life.recent.length, 'life event')}: ${life.recent.map((r) => r.title).join('; ')}`,
        },
      ]
    : [];
const lifePanel = (a) =>
  `<div class="u2-abody u2-ypanel side a0 u2-lifefold">${a.life.map(lifeBadgeHTML).reverse().join('')}</div>`; // the newest first
// An entry's look: the kind's mark on its colour, the faces along its foot.
function lifeBadgeHTML(a) {
  const r = a.life,
    who = r.kind === 'succession' ? [r.faces[1]] : r.faces;
  return (
    `<button type="button" class="u2-yalert u2-lifebadge t${LIFE_TINT[r.kind]}" data-life-badge="${a.at}" ` +
    `aria-label="${esc(r.title)}" title="${esc(r.title)}"><span class="u2-lifebk">${LIFE_KINDS[r.kind].icon()}</span>` +
    `<span class="u2-lifebp">${who.map((id) => `<span class="${r.dead ? 'dead' : ''}">${faceImg(id, 'face')}</span>`).join('')}` +
    '</span></button>'
  );
}
// A tap on a badge opens its event's card again, without pausing; a right-click (or a long press) dismisses it without opening it.
function lifeBadgeTap(e) {
  const b = e.target instanceof Element ? e.target.closest('[data-life-badge]') : null;
  if (!(b instanceof HTMLElement) || life.open) return;
  const i = +(b.dataset.lifeBadge || 0);
  if (!life.recent[i]) return;
  life.open = { day: -1, rows: [life.recent[i]], view: i };
  lifeDraw();
}
function lifeBadgeDismiss(e) {
  const b = e.target instanceof Element ? e.target.closest('[data-life-badge]') : null;
  if (!(b instanceof HTMLElement)) return;
  e.preventDefault();
  if (life.open && life.open.view !== undefined) return;
  life.recent.splice(+(b.dataset.lifeBadge || 0), 1);
}
// The badges' time on screen (Kim, 6 Dec: an event stays 5 minutes of running play, or until dismissed): ms of running play added each
// frame the game runs (page/ui2alerts alertTick); a row past ALERT_SHOW leaves.
function lifeAge(ms) {
  if (life.st !== st) return;
  for (const r of life.recent) r.shown = (r.shown || 0) + ms;
  if (life.recent.some((r) => r.shown >= ALERT_SHOW && !(life.open && life.open.rows.includes(r)))) {
    life.recent = life.recent.filter((r) => r.shown < ALERT_SHOW || (life.open && life.open.rows.includes(r)));
    redraw('year'); // the column, which reads the game again only per quarter game hour or player act (page/ui2kit needsRead)
  }
}
// ---- which events are told: a switch a kind (Kim: every kind can be turned off), in the game (Kim, 22 Dec 2026) ----
// A bell on every life card and at the top right of the pawn's panel (page/ui2pawn; Kim, 22 Dec), so always at hand, opens the panel over
// the map. The choice is the page's, kept in this browser, never in st or a save; it holds from the next event on, and for
// the cards that still wait their turn.
const LIFE_BELL = svgIcon(
  24,
  24,
  '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0M12 5V3"/>',
  ICON_STROKE,
);
const lifeSetButton = (cls) =>
  `<button type="button" class="${cls}" data-hud="lifeset" aria-label="Which events to show" title="Which events to show">${LIFE_BELL}</button>`;
function lifeSetOpen() {
  let el = $('u2LifeSet');
  if (!el) {
    el = document.createElement('div');
    el.id = 'u2LifeSet';
    el.className = 'u2-chronlay';
    el.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t && (t.closest('[data-lifeset-close]') || t === el)) lifeSetClose();
    });
    el.addEventListener('change', (e) => {
      const b = e.target instanceof HTMLInputElement ? e.target : null;
      if (b && b.dataset.lifeKind) lifeSwitch(b.dataset.lifeKind, b.checked);
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation(); // the game's keys wait
      if (e.key === 'Escape') lifeSetClose();
    });
    document.body.appendChild(el);
  }
  el.innerHTML =
    `<div class="u2-chpanel u2-lifesetp" role="dialog" aria-modal="true" aria-labelledby="u2LifeSetT">` +
    `<button type="button" class="u2-chclose" data-lifeset-close aria-label="Close">${ICON.close}</button>` +
    `<div class="u2-chtop">${LIFE_BELL}<b id="u2LifeSetT">Life events</b></div><div class="u2-lifekinds">` +
    Object.entries(LIFE_KINDS)
      .map(
        ([k, d]) =>
          `<label>${d.icon()}<span>${esc(d.label)}</span>` +
          `<input type="checkbox" role="switch" data-life-kind="${k}"${lifeOff.has(k) ? '' : ' checked'}></label>`,
      )
      .join('') +
    '</div></div>';
  el.hidden = false;
  /** @type {HTMLElement} */ (el.querySelector('[data-lifeset-close]')).focus();
}
function lifeSetClose() {
  $('u2LifeSet').hidden = true;
}
function lifeSwitch(k, on) {
  if (on) lifeOff.delete(k);
  else lifeOff.add(k);
  life.cards = life.cards
    .map((c) => ({ ...c, rows: c.rows.filter((r) => !lifeOff.has(r.kind)) }))
    .filter((c) => c.rows.length);
  try {
    localStorage.setItem(LIFE_OFF_KEY, JSON.stringify([...lifeOff]));
  } catch (err) {
    /* no storage: the choice holds until the page is closed */
  }
}
