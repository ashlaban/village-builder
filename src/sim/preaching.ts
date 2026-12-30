// @sys sim/preaching [social]: the Decision to preach a cause: who may take one up, what is weighed, and that it is told
import type { State } from '../types.ts';
import * as VB from '../vb.ts';
import * as M_sim_eventkinds from './eventkinds.ts';
import { declareDecision } from './decisions.ts';
import { fullName, log, settlementIdOf } from './records.ts';
import { ofAge } from './ages.ts';
import { YEAR } from './rules.ts';
import { regard } from './regard.ts';
import * as Faith from './faith.ts';
import * as Traits from './traits.ts';
// ===== A preacher with a cause (Kim, 30 Dec 2026): now and then someone devout and respected preaches for stricter or looser ways, the player's
// own pawn too. For some years it speaks at every gathering it is at, and those who hear it move towards its cause (sim/faith preach); a
// parish won over may part from its faith. Design: docs/design 10, Religion. =====

// @tunable PREACH (Proposed): `piety`: how devout one must be; `respect`: the share of its parish's other grown people it must stand above, by its
// standing and its renown; `weigh`: how readily a head not played takes one up (taken from DECIDE.take, 0.5)
const PREACH = { piety: 0.6, respect: 0.75, weigh: 1 };
VB.counter('preachersRisen', 'Causes taken up by a preacher (sim/preaching)');
M_sim_eventkinds.eventKinds('sim/preaching', {
  preaching: { keep: 'generation', group: 'custom' }, // someone has begun to preach for stricter or looser ways
});
type Args = { belief: Faith.Cause['belief']; to: 0 | 1 };
const beliefOf = (key: string) => Faith.BELIEFS.find((b) => b.key === key)!;
const wordOf = (a: Args) => beliefOf(a.belief).words[a.to ? 2 : 0];
// The parish pawn id lives in, or null
function parishOf(st: State, id: number) {
  const v = settlementIdOf(st, st.pawns[id]);
  return v === null ? null : (Faith.settled(st).find((P) => P.villages.some((x) => x.id === v)) ?? null);
}
declareDecision('preach', {
  label: 'Preach a cause',
  icon: 'church',
  standing: true,
  who: (st, id) => {
    const p = st.pawns[id];
    return (
      ofAge(st, p) && !Faith.hadCause(p) && Traits.of(st, id, 'piety') >= PREACH.piety && parishOf(st, id) !== null
    );
  },
  options: () => Faith.BELIEFS.flatMap((b) => ([1, 0] as const).map((to): Args => ({ belief: b.key, to }))),
  title: (_st, _id, a) => `Preach: ${wordOf(a as Args).toLowerCase()}`,
  prereqs: (st, id) => {
    const P = parishOf(st, id),
      me = st.pawns[id],
      others = P ? Faith.grownOf(st, P).filter((p) => p.id !== id) : [],
      under = others.filter((p) => regard(p, 'rite') < regard(me, 'rite')).length,
      have = others.length ? under / others.length : 0,
      other = others.some((p) => Faith.causeOf(st, p));
    return [
      {
        k: 'better regarded than most of the parish',
        sort: 'social',
        have: Math.floor(100 * have),
        need: 100 * PREACH.respect,
        unit: '%',
        met: have >= PREACH.respect,
      },
      { k: 'nobody else preaching in the parish', sort: 'position', have: +!other, need: 1, unit: '', met: !other },
    ];
  },
  preview: (st, id, a) => [{ k: 'preaches', pawn: id, word: wordOf(a as Args), years: Faith.FAITH.cause.years }],
  // the more devout, and the further its character lies to the side of the cause, the likelier
  weigh: (st, id, a) => {
    const { belief, to } = a as Args,
      x = Traits.of(st, id, beliefOf(belief).bent);
    return PREACH.weigh * Traits.of(st, id, 'piety') * Math.max(0, to ? 2 * x - 1 : 1 - 2 * x);
  },
  take: (st, id, a) => {
    const { belief, to } = a as Args,
      word = wordOf(a as Args).toLowerCase();
    Faith.takeUp(st, id, belief, to);
    VB.count.preachersRisen++;
    log(st, `${fullName(st.pawns[id])} has begun to preach: ${word}.`, {
      kind: 'preaching',
      pawn: id,
      village: settlementIdOf(st, st.pawns[id]),
    });
    return `Took up a cause, and preaches: ${word}`;
  },
});
// Who preaches in the parish of village v now, for the page: the pawn, the word of its cause and the hours it will go on
function preachersAt(st: State, v: number) {
  const P = Faith.settled(st).find((x) => x.villages.some((y) => y.id === v));
  if (!P) return [];
  return Faith.grownOf(st, P).flatMap((p) => {
    const c = Faith.causeOf(st, p);
    return c ? [{ id: p.id, word: wordOf(c), left: c.since + Faith.FAITH.cause.years * YEAR - st.t }] : [];
  });
}
const PAGE = ['preachersAt'] as const;
export { PREACH, preachersAt, PAGE };
