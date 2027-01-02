// @sys page/ui2kid: a child of the played pawn: its heir, sent away, called home, its portion (Kim, 1 and 2 Jan 2027), and the junior branch
// ======== the Decisions on a child, where the child is (sim/heirname, sim/fostering, sim/terms endow) ========
// Each is a button in the child's own panel (page/ui2torp kidActs); naming the heir and calling a child home stand in the parent's Dynasty tab
// too, beside the child (page/ui2dynasty). A tap unfolds what it would bring, with the button that takes it. The branch is the played
// pawn's own, in its Dynasty tab. Page state: ui.kidAct (the one unfolded, by kind and child), ui.kidSaid ({id, text}: what the last came to).
const KID_DECS = {
  heir: { icon: () => goodIcon('heir'), label: () => 'Name heir', go: (q) => `Name ${q.given} as heir` },
  callHome: { icon: () => actIcon('home'), label: () => 'Call home', go: (q) => `Call ${q.given} home` },
  endow: { icon: () => goodIcon('grain'), label: () => 'Give a portion', go: (q) => `Give it to ${q.given}` },
};
const kidKey = (key, k) => `${key}-${k}`;
// The open Decisions of kind `key` on child k that the played pawn `me` may take now
const kidDecs = (me, key, k) =>
  decisionsNow(me).filter((d) => d.key === key && d.args.to === k && (d.band === 'any' || d.band === 'ready'));
// Whether k is the child of the played pawn who follows it, where there is another who could
const kidFollows = (me, k) => {
  if (!decisionsNow(me).some((d) => d.key === 'heir' && d.band === 'any')) return false;
  const next = askOnce(`follows${me}`, () => Sim.successor(st, me));
  return !!next && next.id === k;
};
// The button that takes Decision d, its words `label`
const kidTake = (d, label, more = '') =>
  `<button type="button" class="u2-dgo" data-hud="kidtake" data-id="${esc(decId(d))}"${more}>${esc(label)}</button>`;
// What Decision d would bring, unfolded, and its button
const kidUnfold = (d, k) =>
  `<div class="u2-kidmore">${(d.preview || []).map(decEffect).join('')}${kidTake(d, KID_DECS[d.key].go(st.pawns[k]))}</div>`;
// The places child k may be sent to: each the house's head, what it would learn there or the values it grows toward, and the button
function kidPlaces(ds) {
  return `<div class="u2-kidasks">${ds
    .map((d) => {
      const o = st.households[d.args.house],
        q = st.pawns[o.holder],
        E = d.preview || [],
        taught = E.find((e) => e.k === 'taught'),
        raised = E.find((e) => e.k === 'raised'),
        pays = E.find((e) => e.k === 'pays'),
        words = taught ? `${cap(taught.craft)}: ${taught.word} by ${taught.until}` : 'To grow up there';
      return (
        `<div class="u2-kidask"><button type="button" class="u2-kidwho" data-hud="faceof" data-pawn="${q.id}" ` +
        `aria-label="${esc(Sim.fullName(q))}">${faceImg(q.id, 'face') || actIcon('me')}<span>${esc(q.given)}</span></button>` +
        `<span class="u2-kidplace">${esc(words)}` +
        (pays ? `<small title="Grain to pay each year">${goodIcon('grain')}−${pays.n} a year</small>` : '') +
        (raised && raised.marks.length
          ? `<small title="Grows toward: ${esc(raised.marks.map((t) => t.word).join(', '))}">${raised.marks.map(traitMark).join('')}</small>`
          : '') +
        `</span>${kidTake(d, 'Ask', ` aria-label="Ask ${esc(Sim.fullName(q))} to take in ${esc(st.pawns[d.args.to].given)}"`)}</div>`
      );
    })
    .join('')}</div>`;
}
// The choices on child k of played pawn me, for its panel: {chips, more (the one unfolded), says}
function kidChoices(k, me) {
  const out = { chips: '', more: '', says: '' },
    chip = (key, icon, label) => {
      const on = ui.kidAct === kidKey(key, k);
      out.chips +=
        `<button type="button" class="u2-chip" data-hud="kidact" data-k="${kidKey(key, k)}" data-pawn="${k}" ` +
        `aria-expanded="${on}">${icon} ${esc(label)}</button>`;
      return on;
    },
    say = (icon, words) => (out.says += `<p class="u2-kidsay">${icon}<span>${esc(words)}</span></p>`);
  for (const key of Object.keys(KID_DECS)) {
    const d = kidDecs(me, key, k)[0];
    if (d && chip(key, KID_DECS[key].icon(), KID_DECS[key].label())) out.more += kidUnfold(d, k);
  }
  const places = kidDecs(me, 'send', k);
  if (places.length && chip('send', goodIcon('people'), 'Send away')) out.more += kidPlaces(places);
  if (kidFollows(me, k)) say(goodIcon('heir'), 'Your heir');
  const away = Sim.fosterOf(st, k);
  if (away && st.households[away.house].holder !== null)
    say(goodIcon('people'), `Away with ${Sim.fullName(st.pawns[away.teacher ?? st.households[away.house].holder])}`);
  const asked = st.offers.find((o) => o.basis === 'foster' && o.from === me && o.gives.child === k);
  if (asked) {
    const days = Math.max(1, Math.ceil((asked.due - st.t) / Sim.DAY));
    say(
      goodIcon('people'),
      `Asked ${st.pawns[asked.to].given} to take ${st.pawns[k].given} in: an answer within ${plural(days, 'day')}`,
    );
  } else if (!away && ui.kidSaid && ui.kidSaid.id === k) say(goodIcon('people'), ui.kidSaid.text);
  return out;
}
// ---- in the Dynasty tab ----
// A child's keys at the end of its row: the heir's, and the way home of one away
function kidKeys(k, me) {
  const btn = (key, cls = '') => {
    const d = kidDecs(me, key, k)[0];
    return d
      ? `<button type="button" class="u2-heir${cls}" data-hud="kidact" data-k="${kidKey(key, k)}" aria-expanded="${ui.kidAct === kidKey(key, k)}" ` +
          `aria-label="${esc(d.title)}" title="${esc(d.title)}">${KID_DECS[key].icon()}</button>`
      : '';
  };
  return (
    btn('callHome', ' u2-callhome') +
    (kidFollows(me, k)
      ? `<span class="u2-heir on" role="img" aria-label="Heir" title="Heir">${goodIcon('heir')}</span>`
      : btn('heir'))
  );
}
// What the key pressed would bring, under the child's row
function kidKeyOpen(k, me) {
  const key = ['heir', 'callHome'].find((x) => ui.kidAct === kidKey(x, k)),
    d = key && kidDecs(me, key, k)[0];
  return d ? kidUnfold(d, k) : '';
}
// The junior branch of the played pawn (sim/dynasty): its button while it may be founded, else, unfolded, what is missing
function branchAct(me) {
  const d = decisionsNow(me).find((x) => x.key === 'branch');
  if (!d) return '';
  const on = ui.kidAct === 'branch',
    missing = d.prereqs.filter((p) => !p.met);
  return (
    `<div class="u2-row2"><button type="button" class="u2-chip" data-hud="kidact" data-k="branch" aria-expanded="${on}">` +
    `${goodIcon('legacy')} Found a junior branch</button></div>` +
    (!on
      ? ''
      : missing.length
        ? missing.map((p) => `<p class="u2-dwords">${esc(decWords(p))}.</p>`).join('')
        : `<div class="u2-kidmore">${(d.preview || []).map(decEffect).join('')}${kidTake(d, 'Found it')}</div>`)
  );
}
Object.assign(UI_CLICKS, {
  kidtake: (d, b, me) => {
    const x = decNow(d.id),
      r = x
        ? Sim.command(st, { actor: me, verb: 'choose', args: { key: x.key, args: x.args }, source: 'player' })
        : 'it is no longer open',
      text = r === true ? decTaken(me) : cap(plainWords(String(r)));
    ui.kidAct = null;
    ui.kidSaid = x && x.args.to !== undefined && text ? { id: x.args.to, text: text.replace(/\.$/, '') } : null;
    sayResult(r, text);
    redraw('facep');
  },
});
