// @sys page/ui2comers: a farmhand or a maid offered a place: the list to pick from, and the terms on the bargaining table (Kim, 30 Dec 2026)
// ======== a place in service ========
// The People list of the played head's farm has the button. The list and the table stand where the marriage's does (page/ui2table, whose
// `bargain` holds which is shown); it reads Sim.comers and Sim.placeTable (sim/placetable), and acts through the verbs offer and bargain.
const COMER_NO = {
  wish: 'wants no service',
  enemy: 'dislikes you',
  home: 'cannot leave home',
  asked: 'has another offer',
};
// The row on the People list, for the farm's own head alone
function comersRow(hh) {
  const { id, hh: mine } = playedHouse() || {};
  if (!mine || mine.id !== hh.id || hh.holder !== id) return '';
  return placeRow(
    actIcon('home'),
    'To live here',
    `<button type="button" class="u2-chip" data-hud="comers">${actIcon('offer')} Offer a place</button>`,
  );
}
UI_CLICKS.comers = () => openTable({ comers: true });
function comerRow(c) {
  const p = st.pawns[c.id],
    farm = st.farmsteads[st.households[p.household].farmstead].name,
    end =
      c.offer !== null
        ? `<b title="Your offer waits for an answer">${actIcon('wait')}</b>`
        : c.no
          ? `<small>${COMER_NO[c.no]}</small>`
          : `<b>${goodIcon('grain')}${c.asks}/y</b>`,
    shut = c.offer !== null || c.no !== null;
  return (
    `<li><button type="button" class="u2-comer${shut ? ' off' : ''}" data-table="pick" data-pawn="${c.id}"${shut ? ' disabled' : ''}>` +
    `${faceImg(c.id, 'mini')}<span><b>${esc(p.given)}</b> ${Math.floor(p.age)}<small>${esc(farm)}` +
    `${c.hours > 0 ? `, ${fmtWork(c.hours, 'short')} away` : ''}</small></span>${end}</button></li>`
  );
}
let comersWas = '';
// The list, in the table's place; false when the played pawn holds no farm
function renderComers() {
  const list = Sim.comers(st, played()),
    html =
      `<h3>${goodIcon('people')} Who would come</h3>` +
      (list.length
        ? `<p class="u2-dwords">The grain a year each would ask to live and work with you.</p><ul>${list.map(comerRow).join('')}</ul>`
        : '<p class="u2-dwords">Nobody unmarried lives within a day’s walk.</p>') +
      '<div class="u2-tacts"><small></small><button type="button" class="u2-ygo" data-table="close">Close</button></div>';
  if (comersWas === html && u2.decp.querySelector('.u2-comers')) return true;
  comersWas = html;
  u2.decp.innerHTML = `<div class="u2-dlist u2-comers">${html}</div>`;
  return true;
}
TABLE_CLICKS.pick = (d) => {
  bargain = { place: +d.pawn, set: null, sel: { k: 'you', good: 'wage' }, add: null, edit: true, say: null, msg: null };
};
TABLE_CLICKS.comers = () => {
  bargain = { comers: true, set: null, sel: null, add: null, edit: false, say: null, msg: null };
};
// ---- the table ----
const placeWork = () => `<span class="u2-lot">${actIcon('home')}<b>works here</b></span>`;
// The terms as laid out: the goods the table names, the wage apart
function placeTerms() {
  if (!bargain.set) return null;
  const { wage = 0, ...lots } = bargain.set.you;
  return { wage, lots };
}
function placeRead() {
  const T = Sim.placeTable(st, played(), bargain.place, bargain.offer ?? null, placeTerms());
  return T && { ...T, side: 'you' };
}
const PLACE_WORDS = {
  custom: ['scales', 'What custom gives for a year'],
  home: ['home', 'Their home would be left short of hands'],
  hunger: ['hunger', 'Your house has less to eat than theirs'],
  heads: ['people', 'What they think of you'],
};
// How much of what it asks the terms come to: the wage, then the goods given once
function placeBar(T) {
  const each = TABLE_LINE / T.asked,
    wage = Math.min(100, T.wage * each),
    gift = Math.min(100 - wage, T.gift * each),
    given = T.wage + T.gift;
  return (
    tableMeter(T.them, T.no ? 'no' : T.yes ? 'yes' : given >= 0.8 * T.asked ? 'near' : 'no', [
      ['', wage, goodIcon('grain')],
      ['g', gift, actIcon('give')],
    ]) +
    `<div class="u2-tfacts">${T.parts
      .filter((p) => Math.abs(p.n) >= 0.5)
      .map((p) => {
        const [icon, words] = PLACE_WORDS[p.k],
          n = Math.round(p.n),
          say = `${words}: ${n > 0 ? '+' : '−'}${Math.abs(n)} grain a year`;
        return (
          `<button type="button" class="u2-tfact${n > 0 && p.k !== 'custom' ? ' bad' : ''}" data-table="say" data-say="${esc(say)}" ` +
          `aria-label="${esc(say)}">${tableIcon(icon)}${n > 0 ? '+' : '−'}${Math.abs(n)}</button>`
        );
      })
      .join('')}</div>`
  );
}
function placeExtra(T) {
  const them = st.pawns[T.them].given,
    say = T.no
      ? `${them} ${COMER_NO[T.no]}, whatever is given`
      : T.gift > 0
        ? `The goods go to ${T.home}, the home ${them} leaves`
        : `The wage is paid each autumn, beside board`;
  return `<button type="button" class="u2-tfact${T.no ? ' bad' : ''}" data-table="say" data-say="${esc(say)}">${esc(say)}</button>`;
}
// The place is offered, or other terms named for one that is
function placeOffer() {
  const T = placeRead();
  if (!T || (bargain.offer !== undefined && !bargain.set)) return;
  const them = st.pawns[T.them].given,
    open = bargain.offer !== undefined,
    { hh } = playedHouse();
  tableTold(
    Sim.command(st, {
      actor: played(),
      verb: open ? 'bargain' : 'offer',
      target: open ? bargain.offer : T.them,
      args: open
        ? { terms: T.terms }
        : {
            basis: 'place',
            gives: { household: hh.id },
            terms: T.terms,
            due: st.t + VB['sim/placeterms'].PLACE.reply * Sim.DAY,
          },
      source: 'player',
    }),
    `You offered ${them} a place: the answer comes within a day`,
  );
}
