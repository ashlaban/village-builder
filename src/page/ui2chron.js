// @sys page/ui2chron: the chronicle of the played line as a ladder (Kim, 5 Dec 2026; docs/future/life-events, batch 2)
// ======== the chronicle of the line ========
// A ladder of the line's people, oldest at the top and the one played now at the foot (Kim: a ladder, no strip; nothing fades): each
// rung a face (the spouse's beside it), the name, the years it was played and its age in winters, and icon counts of what came of it
// (farms held, children born, children lost, children wed, children moved out). The one played now is unfolded into its events; a tap
// on another rung unfolds it. A tap on an event shows it as it would be remembered, and the record's own words under it (Kim: the
// remembered wording a tap away). Opened from the book on every life card (page/ui2life), and later a part of the Dynasty tab.
// The page only reads st.
const CHRON_BOOK = svgIcon(
  24,
  24,
  '<path d="M3 5.5c3-1.6 6-1.6 9 0v14c-3-1.6-6-1.6-9 0z"/><path d="M12 5.5c3-1.6 6-1.6 9 0v14c-3-1.6-6-1.6-9 0z"/>',
  ICON_STROKE,
);
/** @typedef {{t: number, kind: string, icon: string, line: string, told: string, words: string, own: boolean}} ChronEvent */
/** @typedef {{id: number, from: number, to: number | null, before?: boolean, events: ChronEvent[]}} ChronRung */
/** @type {{open: number, entry: string}} */
const chron = { open: -1, entry: '' };
const chronWhen = (t) => {
  const c = Sim.cal(t);
  return { season: Sim.SEASONS[c.season], year: u2Year(c) };
};
const chronWinters = (p, t) => Math.max(0, Math.floor((t - p.born) / Sim.YEAR));
const chronGiven = (id) => st.pawns[id].given;
// The line: every pawn the player has played, in the order it was first played (the record's `player` events), and before the first
// its father and his father, when the game knows them (remembered by name).
function chronLine() {
  /** @type {number[]} */
  const ids = [];
  for (const ev of st.record)
    if (ev && typeof ev === 'object' && ev.kind === 'player' && /^Played/.test(ev.text || '') && !ids.includes(ev.pawn))
      ids.push(ev.pawn);
  if (st.player && !ids.includes(st.player.pawn)) ids.push(st.player.pawn);
  const before = [];
  for (let p = ids.length ? st.pawns[ids[0]] : null, n = 0; p && p.father !== null && n < 2; n++) {
    p = st.pawns[p.father];
    if (p) before.unshift(p.id);
  }
  return { ids, before };
}
// The events of a rung's pawn, oldest first: its marriages, farms taken, its children born, wed, moved out and lost, and its death.
function chronEvents(id) {
  const P = st.pawns,
    p = P[id],
    child = (x) => x !== undefined && x !== null && x >= 0 && (P[x].father === id || P[x].mother === id),
    farm = (f) => (f !== undefined && f !== null && st.farmsteads[f] ? st.farmsteads[f].name : '');
  /** @type {ChronEvent[]} */
  const out = [];
  const add = (ev, kind, line, told, own = false) => {
    const w = chronWhen(ev.t);
    out.push({
      t: ev.t,
      kind,
      icon: LIFE_KINDS[kind] ? LIFE_KINDS[kind].icon() : goodIcon('holder'),
      line,
      told: `In the ${w.season} of year ${w.year}, ${told}`,
      words: String(Sim.eventLine(st, ev) || ev.text || ''),
      own,
    });
  };
  for (const ev of st.record) {
    if (!ev || typeof ev !== 'object' || ev.self) continue;
    const k = ev.kind;
    if (k === 'born' && child(ev.pawn)) {
      const c = P[ev.pawn];
      add(
        ev,
        'birth',
        `${c.given} born`,
        `a ${c.sex === 'm' ? 'son' : 'daughter'} was born to ${p.given} and named ${c.given}.`,
      );
    } else if (k === 'married' && ev.other !== undefined && (ev.pawn === id || ev.other === id)) {
      const o = ev.pawn === id ? ev.other : ev.pawn;
      add(ev, 'marriage', `${p.given} wed ${chronGiven(o)}`, `${p.given} and ${chronGiven(o)} were wed.`, true);
    } else if (k === 'married' && ev.other !== undefined && (child(ev.pawn) || child(ev.other))) {
      add(
        ev,
        'marriage',
        `${chronGiven(ev.pawn)} wed ${chronGiven(ev.other)}`,
        `${chronGiven(ev.pawn)} and ${chronGiven(ev.other)} were wed.`,
      );
    } else if (k === 'joined' && ev.fromFarm !== undefined && ev.reason !== 'marriage' && child(ev.pawn)) {
      const to = farm(ev.farm);
      add(
        ev,
        'move',
        `${chronGiven(ev.pawn)} moved out`,
        `${chronGiven(ev.pawn)} left ${farm(ev.fromFarm)}${to ? ` for ${to}` : ''}.`,
      );
    } else if ((k === 'inherited' || k === 'claim' || k === 'holds') && ev.pawn === id && ev.farm !== undefined) {
      add(ev, 'succession', `${p.given} holds ${farm(ev.farm)}`, `${p.given} took the high seat at ${farm(ev.farm)}.`);
    } else if (k === 'memorial' && ev.pawn === id) {
      const n = chronGiven(ev.other);
      add(ev, 'stone', `A stone for ${n}`, `${p.given} raised a ${ev.stone} stone for ${n} at ${farm(ev.farm)}.`);
    } else if (k === 'died' && (ev.pawn === id || child(ev.pawn))) {
      const d = P[ev.pawn],
        n = chronWinters(d, ev.t);
      add(
        ev,
        'death',
        `${d.given} died${n < 15 ? ' young' : ''}`,
        `${d.given} died, ${n} winters old.`,
        ev.pawn === id,
      );
    }
  }
  return out;
}
// The counts a rung shows: farms held, children born, children lost, children wed, children moved out (its own marriage and death
// are told in its events, not counted).
function chronCounts(events) {
  const n = (k) => events.filter((e) => e.kind === k && !e.own).length;
  return [
    ['succession', n('succession')],
    ['birth', n('birth')],
    ['death', n('death')],
    ['marriage', n('marriage')],
    ['move', n('move')],
    ['stone', n('stone')],
  ].filter(([, c]) => c > 0);
}
// The ladder, as HTML: `id` is the pawn whose line it is (the played pawn, or the one the Dynasty tab shows).
function chronicleLadder(id) {
  if (id === undefined || id < 0 || !st.pawns[id]) return '';
  const { ids, before } = chronLine();
  if (!ids.includes(id)) ids.push(id);
  const home = farmOf(st.pawns[id]);
  /** @type {ChronRung[]} */
  const rungs = [
    ...before.map((b) => ({ id: b, from: st.pawns[b].born, to: st.pawns[b].died, before: true, events: [] })),
    ...ids.map((x) => {
      const at = st.record.find((ev) => ev && typeof ev === 'object' && ev.kind === 'player' && ev.pawn === x);
      return { id: x, from: at ? at.t : st.t, to: st.pawns[x].died, events: chronEvents(x) };
    }),
  ];
  const open = chron.open >= 0 && rungs.some((r) => r.id === chron.open) ? chron.open : id;
  const rows = rungs
    .map((r) => {
      const p = st.pawns[r.id],
        sp = Sim.spouseOf(st, r.id, r.to !== null ? r.to - 0.01 : st.t), // the spouse it had at its end, or has now
        y0 = chronWhen(r.from).year,
        y1 = r.to !== null ? chronWhen(r.to).year : null,
        age = chronWinters(p, r.to !== null ? r.to : st.t);
      const span = r.before
        ? 'before the start: remembered by name'
        : `year ${y0} – ${y1 !== null ? `year ${y1}` : 'now'} · ${age} winters`;
      const counts = r.before
        ? ''
        : `<div class="u2-chcounts">${chronCounts(r.events)
            .map(
              ([k, c]) =>
                `<span class="u2-chcount${k === 'succession' ? ' held' : ''}">${LIFE_KINDS[k].icon()}<b>${c}</b></span>`,
            )
            .join('')}</div>`;
      const unfolded =
        !r.before && r.id === open
          ? `<ol class="u2-chevents">${r.events
              .map((e, i) => {
                const key = `${r.id}:${i}`;
                return (
                  `<li><button type="button" class="u2-chev${chron.entry === key ? ' on' : ''}" data-chron-entry="${key}">` +
                  `<span class="u2-chy">year ${chronWhen(e.t).year}</span>${e.icon}<span>${esc(e.line)}</span></button>` +
                  (chron.entry === key
                    ? `<div class="u2-chtold"><p class="told">"${esc(e.told)}"</p>${e.words ? `<p>${esc(e.words)}</p>` : ''}</div>`
                    : '') +
                  '</li>'
                );
              })
              .join('')}</ol>`
          : '';
      const name = r.before
        ? `${p.given} (${p.sex === 'm' ? 'father' : 'mother'} of ${st.pawns[rungs[rungs.indexOf(r) + 1].id].given})`
        : Sim.fullName(p);
      return (
        `<li class="u2-chrung${r.id === open ? ' open' : ''}${r.before ? ' before' : ''}${p.died !== null ? ' gone' : ''}">` +
        `<button type="button" class="u2-chhead" data-chron-rung="${r.id}"${r.before ? ' disabled' : ''}>` +
        `<span class="u2-chfaces">${faceImg(r.id, 'face')}${sp !== null && sp !== undefined && sp >= 0 ? faceImg(sp, 'face sp') : ''}</span>` +
        `<span class="u2-chname"><b>${esc(name)}</b>` +
        `<span class="u2-chspan">${esc(span)}</span>${counts}</span></button>${unfolded}</li>`
      );
    })
    .join('');
  return (
    `<div class="u2-chron" data-chron-of="${id}"><div class="u2-chtop">${CHRON_BOOK}` +
    `<b>${esc(home ? home.name : Sim.fullName(st.pawns[id]))}</b></div>` +
    `<ol class="u2-chladder">${rows}</ol></div>`
  );
}
// A tap: a rung unfolds (another folds), an event shows its remembered wording (a second tap hides it).
function chronTap(e) {
  const t = e.target instanceof Element ? e.target : null,
    rung = t && t.closest('[data-chron-rung]'),
    entry = t && t.closest('[data-chron-entry]');
  if (entry instanceof HTMLElement) {
    chron.entry = chron.entry === entry.dataset.chronEntry ? '' : entry.dataset.chronEntry || '';
    return true;
  }
  if (rung instanceof HTMLElement) {
    chron.open = +(rung.dataset.chronRung || -1);
    chron.entry = '';
    return true;
  }
  return false;
}
// The chronicle over the map, opened from a life card's book (until the Dynasty tab holds it); ✕ closes it.
function chronOpen() {
  let el = $('u2Chron');
  if (!el) {
    el = document.createElement('div');
    el.id = 'u2Chron';
    el.className = 'u2-chronlay';
    el.addEventListener('click', (e) => {
      const t = e.target instanceof Element ? e.target : null;
      if (t && (t.closest('[data-chron-close]') || t === el)) {
        el.hidden = true;
        return;
      }
      if (chronTap(e)) chronDraw();
    });
    document.body.appendChild(el);
  }
  chron.open = -1;
  chron.entry = '';
  chronDraw();
  el.hidden = false;
}
function chronDraw() {
  const el = $('u2Chron');
  if (!el || !st) return;
  const me = played() >= 0 ? played() : lineNews ? lineNews.pawn : -1,
    keep = el.querySelector('.u2-chladder'),
    top = keep ? keep.scrollTop : -1;
  el.innerHTML =
    `<div class="u2-chpanel" role="dialog" aria-label="Chronicle"><button type="button" class="u2-chclose" data-chron-close aria-label="Close">` +
    `${ICON.close}</button>${chronicleLadder(me)}</div>`;
  const lad = el.querySelector('.u2-chladder');
  if (lad) lad.scrollTop = top >= 0 ? top : lad.scrollHeight; // the one played now is at the foot
}
