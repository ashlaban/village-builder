// @sys page/ui2life: the line's life events as cards over the map that pause the game, and as an info alert (Kim, 5 Dec)
// ======== life-event cards (Kim, 5 Dec 2026; docs/future/life-events) ========
// The line's own life events are read from the record as they are written: a child born to the played pawn, a marriage of the played
// pawn or of its child, a child moving out (not by marriage, which its marriage tells), and a death in the played household. Each
// pauses the game with a card over the map (Kim: a birth pauses too); the events of one game day share one card (Kim). The played
// pawn's own death shows two cards stacked, its death and the succession (page/play lineNews), and pauses (Kim, 5 Dec 22:57). Every
// kind can be turned off in Options (Kim: a setting per kind): off, it shows no card and does not pause, and its alert stays. Every
// event is also an info alert in the top bar (Kim: they also appear as alerts), which stays until the player dismisses it (Kim, 6 Dec).
// The page only reads st.
const LIFE_OFF_KEY = 'vb.lifeOff';
// The kinds, in the order Options lists them: label and icon.
const LIFE_KINDS = {
  birth: { label: 'Births', icon: () => goodIcon('child') },
  marriage: { label: 'Marriages', icon: () => goodIcon('married') },
  move: { label: 'Moving out', icon: () => actIcon('walk') },
  death: { label: 'Deaths in your household', icon: () => goodIcon('grieving') },
  succession: { label: 'Your death and who comes after', icon: () => goodIcon('holder') },
};
let lifeOff = new Set();
try {
  const kept = JSON.parse(localStorage.getItem(LIFE_OFF_KEY) || '[]');
  if (Array.isArray(kept)) lifeOff = new Set(kept.filter((k) => LIFE_KINDS[k]));
} catch (e) {
  /* no storage: every kind on */
}
/** @typedef {{kind: string, ev: any, faces: number[], title: string, dead?: boolean, self?: boolean, arrow?: boolean,
 *   note?: string, chips?: string[], words?: string[]}} LifeRow */
/** @typedef {{day: number, rows: LifeRow[], stack?: boolean, under?: LifeCard}} LifeCard */
/** @type {{st: object | null, from: number, seen: WeakSet<object>, cards: LifeCard[], open: LifeCard | null, resume: number, recent: LifeRow[]}} */
const life = { st: null, from: 0, seen: new WeakSet(), cards: [], open: null, resume: 0, recent: [] };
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
  if (
    ((k === 'joined' && ev.fromFarm !== undefined && ev.reason !== 'marriage') || k === 'left') &&
    lifeChildOf(ev.pawn, me)
  ) {
    const to = ev.farm !== undefined ? st.farmsteads[ev.farm].name : '';
    return { kind: 'move', ev, faces: [ev.pawn], title: `${lifeGiven(ev.pawn)} moves out${to ? ` to ${to}` : ''}` };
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
  return null;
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
  if (!UI2 || !st || !st.player) return;
  if (life.st !== st) {
    // a new game or a load: only what happens from now on is told
    Object.assign(life, { st, from: st.t, seen: new WeakSet(), cards: [], open: null, recent: [] });
    lifeClose(false);
    return;
  }
  const dead = lineNews && lineNews.t >= life.from ? lineNews.dead : -1,
    me = played();
  const fresh = [];
  for (let i = st.record.length - 1; i >= 0; i--) {
    const ev = st.record[i];
    if (!ev || typeof ev !== 'object' || ev.t < life.from - Sim.DAY) break;
    if (ev.t < life.from || life.seen.has(ev)) continue;
    life.seen.add(ev);
    fresh.unshift(ev);
  }
  if (!fresh.length) return;
  const hhs = new Set();
  for (const id of [me, dead]) if (id >= 0 && st.pawns[id].household !== null) hhs.add(st.pawns[id].household);
  for (const ev of fresh) {
    const row =
      (dead >= 0 && ev.kind === 'died' && ev.pawn === dead ? lifeRow(ev, dead, hhs) : null) ||
      (me >= 0 ? lifeRow(ev, me, hhs) : null) ||
      (dead >= 0 && ev.kind !== 'died' && ev.t <= lineNews.t + Sim.DAY ? lifeRow(ev, dead, hhs) : null);
    if (!row) continue;
    life.recent.push(row);
    if (row.self && lineNews && lineNews.dead === row.ev.pawn) {
      // the played pawn's death: its card and the succession's, stacked, each its own kind's switch
      life.cards.push({ day: -1, rows: [row], stack: true });
      life.cards.push({ day: -1, rows: [lifeSuccessionRow(row.ev)], stack: true });
      continue;
    }
    const day = Math.floor(row.ev.t / Sim.DAY),
      card = [life.open, ...life.cards].find((c) => c && c.day === day && !c.stack);
    if (card) card.rows.push(row);
    else life.cards.push({ day, rows: [row] });
  }
  life.cards = life.cards.filter((c) => c.rows.some((r) => !lifeOff.has(r.kind)));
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
function lifeCardHTML(c, cls) {
  const rows = c.rows.filter((r) => !lifeOff.has(r.kind));
  const r0 = rows[0],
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
      const words = r.words || lifeWords(r);
      return (
        `<div class="u2-liferow" data-life="${r.kind}"><div class="u2-lifefaces">${faces}</div><b class="u2-lifet">${esc(r.title)}</b>` +
        (chips.length
          ? `<div class="u2-lifechips">${chips.map((x) => `<span class="u2-lifechip">${x}</span>`).join('')}</div>`
          : '') +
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
    (cls ? '' : `<button type="button" class="u2-lifeok" data-life-ok>OK</button>`) +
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
      if (e.target instanceof Element && e.target.closest('[data-life-ok]')) lifeClose(true);
    });
    document.body.appendChild(el);
  }
  const under = life.open.under && life.open.under.rows.some((r) => !lifeOff.has(r.kind)),
    top = life.open.rows.some((r) => !lifeOff.has(r.kind));
  // the stacked pair: the death's card under the succession's, offset, both read at once (Kim: stacked on top of each other)
  el.innerHTML =
    (top && under ? lifeCardHTML(life.open, ' under') + lifeCardHTML(life.open.under, '') : '') ||
    (top ? lifeCardHTML(life.open, '') : lifeCardHTML(life.open.under, ''));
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
// The alert: the line's events since it was last dismissed, the newest's icon, their count, their titles behind a tap, and Dismiss.
ALERT_RULES.push(() => {
  if (!st || life.st !== st) return null;
  const list = life.recent;
  if (!list.length) return null;
  const last = list[list.length - 1],
    home = farmOf(st.pawns[st.player.pawn]);
  return {
    k: 'life',
    level: 0,
    icon: LIFE_KINDS[last.kind].icon(),
    n: list.length > 1 ? String(list.length) : '',
    line: list.map((r) => r.title).join('; '),
    go: home ? { tile: home.house, chain: null } : null,
    dismiss: true,
  };
});
UI_CLICKS.dismissAlert = (d) => {
  if (d.k === 'life') life.recent = [];
  ui.yinfo = null;
};
// Options: a switch a kind (Kim: every kind can be turned off), kept in this browser as the theme is.
function drawLifeOptions() {
  const box = $('lifeKinds');
  if (!box) return;
  box.innerHTML = Object.entries(LIFE_KINDS)
    .map(
      ([k, d]) =>
        `<label class="life-kind"><input type="checkbox" data-life-kind="${k}"${lifeOff.has(k) ? '' : ' checked'}>` +
        `<span class="life-ico" aria-hidden="true">${d.icon()}</span><span>${esc(d.label)}</span></label>`,
    )
    .join('');
}
if ($('lifeKinds')) {
  $('lifeKinds').addEventListener('change', (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-life-kind]') : null;
    if (!(b instanceof HTMLInputElement) || !b.dataset.lifeKind) return;
    if (b.checked) lifeOff.delete(b.dataset.lifeKind);
    else lifeOff.add(b.dataset.lifeKind);
    try {
      localStorage.setItem(LIFE_OFF_KEY, JSON.stringify([...lifeOff]));
    } catch (err) {
      /* no storage: the choice holds until the page is closed */
    }
  });
  $('landOptions').addEventListener('click', drawLifeOptions);
}
