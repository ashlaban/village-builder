// @sys sim/customs [kernel]: the catalogue of customs and practices, and the one door every layer reads the customs in force through
// ===== The customs in force, read (VB-231; target-v2, principle 12 and 3.1): the catalogue (DIMS, ARCHETYPES, PRACTICES) and the door =====
// A kernel module: it imports nothing, and culture (loaded after it) is the only writer of customs, attitudes and drift. Outside culture
// and this module no module under src/sim indexes a settlement's practice or a culture's customs (tests/lint.js holds it).
import type { Culture, CultureEnv, State } from '../types.ts';

// m: the malleability, 1 changes most easily. A row's place is its index in saves and in the attitudes' arrays, so a new custom goes
// last, never between (sim/attitudes grownCustoms).
const DIMS = [
  {
    key: 'claims',
    label: 'Claims on empty farms',
    m: 1.0,
    opts: [
      ['kin', 'Kin of the old family first'],
      ['villagers', 'Villagers first'],
      ['anyone', 'Anyone may claim'],
      ['assembly', 'The meeting assigns'],
    ],
  },
  {
    key: 'newLand',
    label: 'Cleared land belongs to',
    m: 0.9,
    opts: [
      ['village', 'The village allots it'],
      ['labour', 'Whoever worked most'],
      ['intended', 'Whoever it was cleared for'],
    ],
  },
  {
    key: 'handover',
    label: 'When the heir takes over',
    m: 0.8,
    opts: [
      ['death', 'At the holder’s death'],
      ['marriage', 'When the heir marries'],
      ['age60', 'When the holder turns 60'],
    ],
  },
  {
    key: 'daughterShare',
    label: 'A daughter’s share',
    m: 0.65,
    opts: [
      ['equal', 'Equal to a son’s'],
      ['half', 'Half a son’s'],
    ],
  },
  {
    key: 'heirCount',
    label: 'How many heirs',
    m: 0.55,
    opts: [
      ['one', 'One heir takes all'],
      ['buyout', 'One heir buys out the rest'],
      ['split', 'Land split between heirs'],
    ],
  },
  {
    key: 'widow',
    label: 'The widow',
    m: 0.45,
    opts: [
      ['life', 'Keeps the farm for life'],
      ['keep', 'Keeps a right to her keep'],
      ['outright', 'Inherits outright'],
    ],
  },
  {
    key: 'heirSex',
    label: 'Who can inherit',
    m: 0.35,
    opts: [
      ['sons', 'Sons only'],
      ['sonsFirst', 'Sons first'],
      ['any', 'Any child'],
      ['daughtersFirst', 'Daughters first'],
    ],
  },
  {
    key: 'voice',
    label: 'Who speaks at the meeting',
    m: 0.3,
    opts: [
      ['landholders', 'Landholders'],
      ['heads', 'All household heads'],
      ['adults', 'All adults'],
    ],
  },
  {
    key: 'birthOrder',
    label: 'Which child inherits',
    m: 0.25,
    opts: [
      ['eldest', 'The eldest'],
      ['youngest', 'The youngest'],
      ['chosen', 'Chosen by the parent'],
    ],
  },
  {
    key: 'residence',
    label: 'Where a married couple lives',
    m: 0.2,
    opts: [
      ['land', 'With whoever holds land'],
      ['husband', 'At the husband’s home'],
      ['wife', 'At the wife’s home'],
    ],
  },
  {
    key: 'kinLimit',
    label: 'Closest kin who may marry',
    m: 0.12,
    opts: [
      ['second', 'Third cousins or further'],
      ['first', 'Second cousins or further'],
      ['close', 'First cousins or further'],
      ['uncle', 'Uncle–niece or further'],
    ],
  },
  {
    key: 'feedOrder',
    label: 'Who eats first when food is short',
    m: 0.5,
    opts: [
      ['equal', 'Equal shares'],
      ['children', 'Children first'],
      ['workers', 'Those who work first'],
    ],
  },
  {
    key: 'ownHeir',
    label: 'Heir to their own parents’ farm',
    m: 0.6,
    opts: [
      ['behind', 'Steps behind other relatives'],
      ['keeps', 'Keeps their place'],
    ],
  },
  {
    key: 'dispute',
    label: 'Disputed claims',
    m: 0.7,
    opts: [
      ['first', 'The first claim stands'],
      ['strongest', 'The strongest claim stands'],
      ['kin', 'Kin of the last holder first'],
      ['meeting', 'The meeting decides'],
    ],
  },
  // VB-100 (Kim, 10 Nov): how the village's common fields rank beside a household's own work (sim/commons; COMMONS.lean)
  {
    key: 'commons',
    label: 'Work on the common fields',
    m: 0.5,
    opts: [
      ['own', 'After the household’s own work'],
      ['fair', 'As the village’s other duties'],
      ['first', 'Before the household’s own work'],
    ],
  },
  {
    key: 'affinity',
    label: 'Kin by marriage who may marry',
    m: 0.12,
    opts: [
      ['fourth', 'None within the fourth degree of affinity'],
      ['line', 'None in the direct line (step-parent, parent-in-law)'],
      ['free', 'No bar'],
    ],
  },
  // VB-711 (Kim, 16 Nov): how hard a household stocks for winter: the margin its autumn count keeps (sim/byre, HERD.margins)
  {
    key: 'stocking',
    label: 'Stocking for winter',
    m: 0.6,
    opts: [
      ['hay', 'To the hay'],
      ['herd', 'Keep the herd'],
    ],
  },
  // VB-826 (design.md, Marriage as a negotiation, 9 Nov): whose voice counts in a match, read where it is offered and answered
  // (sim/records spokesmanOf, sim/asking, sim/marriage); both who marry consent under every option
  {
    key: 'matchBy',
    label: 'Who makes a match',
    m: 0.4,
    opts: [
      ['heads', 'The heads'],
      ['consent', 'The heads, with consent'],
      ['couple', 'The couple'],
    ],
  },
  // VB-463 (Kim, 15 Nov): what the alderman is kept with (sim/keep; OFFICE.keepDays, OFFICE.keepShare)
  {
    key: 'keep',
    label: 'What the alderman is kept with',
    m: 0.4,
    opts: [
      ['days', 'Days of work'],
      ['share', 'A share of the surplus'],
      ['nothing', 'Nothing'],
    ],
  },
  // VB-555 (Kim, 30 Oct; design.md, Custom dimensions): how a child born outside marriage inherits, read where children are ranked
  // (sim/heirranking); a child whose parents have married each other since is born in marriage
  {
    key: 'outside',
    label: 'Children born outside marriage',
    m: 0.5,
    opts: [
      ['equal', 'Inherit like other children'],
      ['after', 'Inherit after children born in marriage'],
      ['none', 'Do not inherit'],
    ],
  },
  // VB-816 (design.md, Built ways, passage and upkeep: Passage on foot, Decided 3 Nov): whether a herd is driven over a meadow while its
  // hay stands, or only along a path or a lane over it; read where the tile lies, by the village whose land it is (sim/passage). Walkers
  // cross any field or meadow (Kim, 29 Nov 2026), and no herd a field in crop, whatever the custom.
  {
    key: 'passage',
    label: 'Passage over standing hay',
    m: 0.5,
    opts: [
      ['free', 'Anyone may cross a meadow'],
      ['ways', 'Herds cross a meadow in grass only along its ways'],
    ],
  },
  // VB-312 (design.md, Loans, obligations and cases: Interest and due; Slice 5's practices): what a grain loan is repaid with at the
  // harvest, read where the loan is made, by the borrower's village (sim/loans)
  {
    key: 'loans',
    label: 'Loans of grain are repaid',
    m: 0.4,
    opts: [
      ['quarter', 'With a quarter more'],
      ['asLent', 'As lent'],
    ],
  },
  // VB-315 (design.md, Loans, obligations and cases: Cases at the meeting; Remedies; Slice 5's practices): who rules on a debt pressed,
  // whether its parties' households vote on it, and what an upheld debt is paid with, read by the debtor's village at its meeting
  // (sim/enforcement)
  {
    key: 'judges',
    label: 'Who judges a case',
    m: 0.3,
    opts: [
      ['voices', 'The meeting’s voices'],
      ['alderman', 'The alderman'],
    ],
  },
  {
    key: 'ownCause',
    label: 'One’s own cause',
    m: 0.35,
    opts: [
      ['aside', 'The parties stand aside'],
      ['vote', 'The parties vote'],
    ],
  },
  {
    key: 'debtsPaid',
    label: 'Debts are paid with',
    m: 0.5,
    opts: [
      ['labour', 'Labour'],
      ['labourLand', 'Labour, then land'],
      ['land', 'Land'],
    ],
  },
  // Kim, 8 Dec 2026: when a child's lot (its share of the estate, by heirCount and daughterShare) is paid: what a child is given as it
  // leaves (a dowry, a portion, a torp) is an advance on it (sim/terms, sim/torpgrant)
  {
    key: 'lotPaid',
    label: 'When a child’s lot is paid',
    m: 0.5,
    late: true, // added after worlds were seeded: its attitudes draw apart (sim/attitudes seedAttitude)
    opts: [
      ['death', 'At the parents’ death'],
      ['part', 'Part as the child leaves, the rest at the death'],
      ['full', 'In full as the child leaves'],
    ],
  },
];
const OFF: number[] = [],
  NOPT: number[] = [],
  IDX: Record<string, number> = {};
let TOTAL = 0;
DIMS.forEach((d, k) => {
  OFF.push(TOTAL);
  NOPT.push(d.opts.length);
  TOTAL += d.opts.length;
  IDX[d.key] = k;
});
const optIndex = (dim: string, key: string) => DIMS[IDX[dim]].opts.findIndex((o) => o[0] === key);

const ARCHETYPES: Record<string, Record<string, string>> = {
  oldNordic: {
    claims: 'kin',
    newLand: 'village',
    handover: 'marriage',
    daughterShare: 'half',
    heirCount: 'buyout',
    lotPaid: 'part',
    widow: 'life',
    heirSex: 'sonsFirst',
    voice: 'landholders',
    birthOrder: 'eldest',
    residence: 'land',
    kinLimit: 'first',
    affinity: 'line',
    feedOrder: 'equal',
    ownHeir: 'behind',
    dispute: 'first',
    stocking: 'hay',
    matchBy: 'consent',
    keep: 'days',
    outside: 'after',
    passage: 'free',
    loans: 'quarter',
    judges: 'voices',
    ownCause: 'aside',
    debtsPaid: 'labourLand',
    commons: 'fair', // its claims favour kin, not the village (`first` where an archetype's claims are the village's: villagers, assembly)
  },
};

// A culture's practices that are not customs (VB-257; design.md section 7, Village routines): a rule the culture holds, declared here
// with the customs, before the first seed, each with its options and the one every culture starts with; not voted on, not drifting,
// and a culture that splits off keeps its parent's. noDecision: what follows when a village's meeting does not decide its routines (no
// quorum, or a tie): no village work that year, or last year's work again.
const PRACTICES = Object.freeze({
  noDecision: Object.freeze({
    label: 'When the meeting does not decide',
    opts: Object.freeze([
      ['nothing', 'No village work that year'],
      ['asLastYear', 'The work of last year'],
    ]),
    base: 'nothing',
  }),
  // How the alderman is chosen (VB-314; design.md, The alderman): at the autumn meeting, when the office is vacant. A practice a culture
  // holds, not a custom: its malleability (0.3) is how readily a culture changes it, kept with its declaration. VB-465 (Kim, 15 Nov):
  // the heir follows (the holder of the old alderman's farm takes the office, else elected), and elected for a term (OFFICE.term years),
  // the way every culture starts with (Kim, 25 Dec 2026; until then elected for life).
  alderman: Object.freeze({
    label: 'How the alderman is chosen',
    opts: Object.freeze([
      ['elected', 'Elected by the meeting, for life'],
      ['byTurns', 'By turns among the farms, a year each'],
      ['heir', 'The heir follows'],
      ['term', 'Elected for a term of years'],
    ]),
    base: 'term',
    malleability: 0.3,
  }),
  // Whose line a child is of (Kim, 26 Dec 2026: patrilineal the father's, matrilineal the mother's): the dynasty it is born to (sim/dynasty).
  // It moves neither the farm (heirSex) nor the home (residence), which are customs of their own.
  descent: Object.freeze({
    label: 'The family line follows',
    opts: Object.freeze([
      ['father', 'The father'],
      ['mother', 'The mother'],
    ]),
    base: 'father',
    malleability: 0.2,
  }),
  // On which days a village keeps its rites (VB-775; design.md, The season's rite): its own, drawn at its founding, as a parish kept its
  // feast day, or the same everywhere (VB-522 as built). A custom cultures may come to differ in, not a dimension: nothing yet gives
  // a pawn a stake in it.
  riteDays: Object.freeze({
    label: 'The days of the rite',
    opts: Object.freeze([
      ['own', 'Each village its own days'],
      ['common', 'The same days everywhere'],
    ]),
    base: 'own',
  }),
  // Whose work spinning and weaving are (VB-362; design.md, The mill and the loom: Who spins, Decided 11 Nov): it sets their ranks
  // (sim/textile SPINNERS), and so whose winter is idle.
  spinning: Object.freeze({
    label: 'Spinning and weaving are',
    opts: Object.freeze([
      ['women', 'Women’s work'],
      ['everyone', 'Everyone’s indoor work'],
    ]),
    base: 'women',
    malleability: 0.4,
  }),
  // How a village's levy is split into its households' lots (VB-1768; design.md section 9, Outer levies: Lots): by the fields each
  // household holds (the default, as `wayDuty`'s road lots), by its adults, or the same to each; read where the alderman lays a
  // routine's lots at a season's turn (sim/routines). The meeting arguing it, as a custom is, is not built.
  lots: Object.freeze({
    label: 'Levy lots are split',
    opts: Object.freeze([
      ['fields', 'By the fields each household holds'],
      ['adults', 'By its adults'],
      ['equal', 'Equally among the households'],
    ]),
    base: 'fields',
    malleability: 0.4,
  }),
  // Whether a village's adults must come to the season's rite (VB-2179; Kim, 6 and 28 Dec 2026): each by its own wish, or a duty the
  // village's meeting has voted, which costs a household that keeps everyone home (sim/venues). A village's own once its meeting has
  // changed it (churchRule).
  churchgoing: Object.freeze({
    label: 'Going to the season’s rite',
    opts: Object.freeze([
      ['free', 'Each as it wishes'],
      ['bound', 'A duty of every household'],
    ]),
    base: 'free',
    malleability: 0.4,
  }),
  // Who may hunt where (VB-713; design.md, Customs of the animals): anyone (as built), on the village's own land only, or only a household
  // the village's alderman has given leave for the year (a `hunt` right, sim/meetings grantHunt), and only on that land. A rule of the
  // culture first, not voted on; what would make villages differ is a second game animal and claims between villages (backlog/VB-713).
  hunting: Object.freeze({
    label: 'Who may hunt',
    opts: Object.freeze([
      ['free', 'Anyone may hunt'],
      ['landed', 'On the village’s own land'],
      ['leave', 'By the village’s leave'],
    ]),
    base: 'free',
  }),
  // What a torp owes the farm it stands under (sim/torp; Kim, 14-15 Dec 2026, "One way to a new farm" step 5): its days of work a year,
  // a yearly rent of the days' worth in grain, or the days with leave to pay any of them in grain at a premium in their stead.
  torpOwes: Object.freeze({
    label: 'What a torp owes its home farm',
    opts: Object.freeze([
      ['days', 'Days of work a year'],
      ['rent', 'A yearly rent in grain'],
      ['grain', 'Days of work, or grain at a premium in their stead'],
    ]),
    base: 'days',
  }),
  // What a farm the village cleared owes the village's store (sim/torp; Kim, 15 Dec 2026: "village plots can owe rent to the village
  // store"): nothing, or a yearly rent in grain.
  plotOwes: Object.freeze({
    label: 'What a village plot owes the village',
    opts: Object.freeze([
      ['nothing', 'Nothing'],
      ['rent', 'A yearly rent in grain to the village store'],
    ]),
    base: 'rent',
  }),
});
// The culture's practice of key k: its own, or the one every culture starts with (a save made before VB-257).
const practiceOf = (c: Culture | null | undefined, k: keyof typeof PRACTICES) =>
  c && c.practices && c.practices[k] !== undefined ? c.practices[k] : PRACTICES[k].base;
// The Culture environment (st.cenv), for what runs only once the cultures are seeded; before that it is an error
function cultureEnv(st: State): CultureEnv {
  if (!st.cenv) throw new Error('no culture is seeded (st.cenv)');
  return st.cenv;
}
// @asks cenv.cultures, settlement.culture: the cultures are written by culture and sim/society, which load after most who ask
// The cultures there are; none before they are seeded
const NO_CULTURES: Culture[] = [];
const culturesOf = (st: State) => (st.cenv ? st.cenv.cultures : NO_CULTURES);
// The culture of village vid, or null: before the cultures are seeded, or for no village, or one that is no settlement of them
function cultureAt(st: State, vid: number | null): Culture | null {
  const s = vid !== null && st.cenv ? st.cenv.settlements[vid] : null;
  return s ? culturesOf(st)[s.culture] : null;
}

// Whether going to the rite is a duty in village vid: what its meeting voted (plan.churchRule), else its culture's practice.
function churchRule(st: State, vid: number) {
  const plan = st.plans && st.plans.villages.get(vid);
  return plan && plan.churchRule ? plan.churchRule : practiceOf(cultureAt(st, vid), 'churchgoing');
}
// Village vid's meeting has voted on it (sim/meetings).
function setChurchRule(st: State, vid: number, rule: string) {
  const plan = st.plans.villages.get(vid);
  if (plan) plan.churchRule = rule;
}
// A village's custom of lots (VB-1770): the option its meeting chose (plan.lotsRule), else its culture's practice.
function lotsRule(st: State, vid: number) {
  const plan = st.plans && st.plans.villages.get(vid);
  return plan && plan.lotsRule ? plan.lotsRule : practiceOf(cultureAt(st, vid), 'lots');
}

// ---- the door: the option of a custom in force ----
// `at` is a settlement id (a village id). With no culture seeded, no such settlement, or a practice array
// shorter than the catalogue (a save made before the custom was added), the option is the one of the archetype every
// culture starts from (oldNordic), as each reader had it. Allocates nothing: the option key is the catalogue's own string.
// inForceAt gives the option's index for custom index k, for the readers that compare indexes (a cause, the meeting's check).
const BASE = DIMS.map((d) => d.opts.findIndex((o) => o[0] === ARCHETYPES.oldNordic[d.key]));
const inForceAt = (st: State, k: number, at: number | null | undefined) => {
  const s = st.cenv && at !== null && at !== undefined ? st.cenv.settlements[at] : undefined;
  return s && s.practice[k] !== undefined ? s.practice[k] : BASE[k];
};
const inForce = (st: State, key: string, at: number | null) => {
  const k = IDX[key];
  return DIMS[k].opts[inForceAt(st, k, at)][0];
};
// The culture-wide option of custom key (a culture's customs, changed at its yearly reckoning): what villages of one culture that differ
// in their practice fall back on (sim/territory, borderRule).
const customOf = (st: State, key: string, culture: number) => {
  const k = IDX[key];
  return DIMS[k].opts[cultureEnv(st).cultures[culture].customs[k]][0];
};

// ---- a custom's norm: the household's levy on a member (VB-1760; design.md section 7, The levy and own hours) ----
// @tunable LEVY: the custom's hours a day a member owes its household, by season (spring, summer, autumn, winter), of the working day's 12
// Grounded in docs/plans/four-scales/levy-custom.md (the Sundays and holy days are the member's, the rest the household's), to be set by
// Kim's measurement (docs/tuning.md). adult: any adult member whatever its position (Kim, 25 November); child: one of 7 to 13, times
// its hands by age; servant: the adult row, by its contract (its free day at the term is a dated grant, VB-1763); lodger: no hours a
// day, and `days` adult-days of 8 hours a season (summer and autumn; no way in of a lodger is built yet, VB-1803); elder: one under a
// retirement contract, which names no hours. The head pair is not levied: the household's plan is theirs. One table for every culture
// until a culture's customs differ in it.
const LEVY = Object.freeze({
  adult: Object.freeze([9.5, 10, 10.5, 9.5]),
  child: Object.freeze([6, 10, 7, 3]),
  servant: Object.freeze([9.5, 10, 10.5, 9.5]),
  lodger: Object.freeze([0, 0, 0, 0]),
  elder: Object.freeze([0, 0, 0, 0]),
  lodgerDays: Object.freeze([0, 1, 1, 0]), // a lodger's adult-days of the season, not hours a day (VB-1803 names them)
});
// The door for a custom's norm (one table today): levyNorm(st, row, season, at), the hours a day a member of `row` owes in `season`
// (0 to 3) in settlement `at` (the row lodgerDays: a lodger's adult-days of the season). Pure: allocates nothing.
const levyNorm = (st: State, row: keyof typeof LEVY, season: number, at: number) => LEVY[row][season];

// An archetype's customs, an option index a custom (in the order of DIMS).
function fromArchetype(name: string) {
  const a = ARCHETYPES[name];
  return DIMS.map((d) => optIndex(d.key, a[d.key]));
}

export {
  DIMS,
  OFF,
  NOPT,
  TOTAL,
  IDX,
  optIndex,
  ARCHETYPES,
  PRACTICES,
  practiceOf,
  cultureEnv,
  culturesOf,
  cultureAt,
  lotsRule,
  churchRule,
  setChurchRule,
  fromArchetype,
  inForce,
  inForceAt,
  customOf,
  levyNorm,
};
