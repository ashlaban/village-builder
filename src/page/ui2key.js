// @sys page/ui2key: the key of the overlay shown (Kim, 9 Dec 2026, option A of the mocks): while a lens is on, a slim strip of its
//   colours with short marks (numbers, times) sits over the lens corner; a tap unfolds the whole key, the overlay's own (o.keyEl,
//   page/overlays), taken into the new interface. Every mark stands above its colour, centred (Kim, 16-17 Dec 2026): a qualitative
//   key's rows carry a short word each (li data-word: "strong", "lee", "granite"), set upright; a number or a time (li data-mark, or
//   read from the row) stays level, unless the strip is crowded, when all go upright. A row with data-group and no colour heads the
//   colours after it (the woodland's "broadleaf", "pine"). A lens of several views (Fertility and Soil) switches between them on the
//   strip itself, in one tap; an overlay with a choice of its own (`picks`: the Fertility's crop) has it there too (Kim, 30 Dec 2026).
const KEY_SWATCHES = 16; // at most this many colours on the strip; all are in the unfolded key
// The short mark under a colour, from its row of the key: a number or a time, ">" beyond the last, "∞" for none.
function keyMark(text) {
  const t = text.trim();
  let m;
  if ((m = t.match(/^(\d+):/))) return m[1];
  if ((m = t.match(/^([−+-]?\d+)°?$/))) return m[1]; // a bare number: a height, a pressure, a temperature (no degree sign: room)
  if ((m = t.match(/^From (\d+) (crossing|cow-hour)/))) return m[1];
  if ((m = t.match(/^Within (.+?)(:|$)/))) {
    const s = m[1];
    if (s === 'a quarter of an hour') return '15m';
    if (s === 'half an hour') return '30m';
    if (s === 'an hour') return '1h';
    if ((m = s.match(/^([\d.]+) ?(hours?|h)$/))) return m[1] + 'h';
    if ((m = s.match(/^(\d+) ?min$/))) return m[1] + 'm';
    return '';
  }
  if (/^Further/.test(t)) return '>'; // a key that names its last bound gives ">4h" itself (data-mark)
  if (/^None/.test(t)) return '∞'; // none to reach: an endless walk (Kim, 20 Dec 2026)
  return '';
}
// The strip's colours: the key's rows that carry a swatch (or head a group), each with its mark above it. Words stand upright; numbers
// and times stay level, unless long ones would crowd (more than 7 colours and a mark over 2 characters, or two long ones side by side),
// when they stand upright too.
function keySwatches(el) {
  const all = [...el.querySelectorAll('li')].filter((li) => li.querySelector('i') || li.dataset.group),
    // more than fit: some of the middle left out, evenly, so that both ends of the scale show (the fertility's "<42" among them)
    n = Math.min(all.length, KEY_SWATCHES),
    rows = Array.from({ length: n }, (_, k) => all[n < 2 ? k : Math.round((k * (all.length - 1)) / (n - 1))]),
    marks = rows.map((li) => esc(li.dataset.group || li.dataset.word || li.dataset.mark || keyMark(li.textContent))),
    // the marks of rows k that are level, their lengths; two long ones side by side ("200", "800") would run together
    level = rows.map((li, k) => (li.dataset.word ? 0 : marks[k].length)),
    crowd =
      (rows.length > 7 && level.some((n) => n > 2)) ||
      level.some((n, k) => k && n && level[k - 1] && n + level[k - 1] > 5);
  return rows.map((li, k) => {
    if (li.dataset.group) return `<span class="u2-ksw up grp"><small class="word">${marks[k]}</small></span>`;
    const i = li.querySelector('i'),
      word = !!li.dataset.word || crowd; // upright, as the wind's "strong" and "lee" (Kim, 16 Dec 2026); ∞ too (Kim, 20 Dec)
    // a dot or a line in a swatch's square, so that the marks above stand level
    return (
      `<span class="u2-ksw up"><span class="u2-kbox"><i class="${i.className}" style="${i.style.cssText}"></i></span>` +
      `<small${word ? ' class="word"' : ''}>${marks[k]}</small></span>`
    );
  });
}
// A ramp (page/walks): the bar itself, with its first and last marks.
function keyRamp(el) {
  const r = el.querySelector('[style*="gradient"]');
  if (!r) return '';
  const m = [...(r.nextElementSibling || r).querySelectorAll('span')].map((s) => s.textContent);
  return (
    `<span class="u2-kramp"><i style="background:${r.style.background}"></i>` +
    `<small><span>${m[0] || ''}</span><span>${m.length > 1 ? m[m.length - 1] : ''}</span></small></span>`
  );
}
// Every frame (from renderModes): the strip and the unfolded key follow the overlay shown.
function renderKey() {
  const o = overlayOn,
    open = !u2.keyp.hidden;
  u2.keystrip.hidden = !o || !u2.lenses.hidden; // its one place is over the corner's button, where the list unfolds (Kim, 23 Dec 2026)
  if (!o) {
    if (open) u2Fold(null);
    return;
  }
  const L = U2_LENSES.find((l) => l.k === o.id),
    icon = L ? u2LensIcon(L) : '',
    top = L ? u2LensTop(L.k) : null,
    views = top ? u2LensViews(top) : [],
    body = o.keyEl.innerHTML;
  if (
    !needsDraw(
      'lenskey',
      `${o.id}|${icon.length}|${o.id === 'wanted' ? wantIcon() : ''}|${body.length}|${body.slice(-200)}|${u2Editing}|${o.picks ? o.picks.on() : ''}`,
    )
  )
    return;
  const sw = keySwatches(o.keyEl);
  u2.keybtn.innerHTML = `<b>${icon}</b>${sw.join('')}${sw.length ? '' : keyRamp(o.keyEl)}`;
  u2.keybtn.setAttribute('aria-label', `The key: ${o.name}`);
  u2.keyhead.innerHTML = `<b>${icon}</b><h2>${L ? L.name : o.name}</h2>`;
  // a lens of several views (Paths: wear and walks; Wind: wind and air pressure; Fertility: fertility and soil; Kim, 20 Dec 2026)
  u2.keyviews.hidden = views.length < 2;
  u2.keyviews.innerHTML = u2.keyviews.hidden
    ? ''
    : views
        .map(
          (v) =>
            `<button type="button" class="u2-fact" data-u2view="${v.k}" aria-pressed="${v.k === o.id}">${v.name}</button>`,
        )
        .join('');
  u2.keypicks.hidden = !o.picks;
  if (o.picks) u2.keypicks.setAttribute('aria-label', o.picks.name);
  u2.keypicks.innerHTML = o.picks
    ? o.picks
        .list()
        .map(
          (p) =>
            `<button type="button" class="u2-fact" data-u2pick="${p.k}" aria-pressed="${p.k === o.picks.on()}" ` +
            `aria-label="${p.name}" title="${p.name}">${p.icon}</button>`,
        )
        .join('')
    : '';
}
// the overlays' keys move into the unfolded key; page/overlays shows the one on and hides the rest, as before
for (const o of OVERLAYS) {
  o.keyEl.classList.remove('panel');
  u2.keyp.appendChild(o.keyEl);
}
u2.keybtn.addEventListener('click', () => u2Fold(u2.keyp.hidden ? 'key' : null));
u2.keyviews.addEventListener('click', (e) => {
  const v = e.target.closest('[data-u2view]');
  if (!v || (overlayOn && overlayOn.id === v.dataset.u2view)) return;
  chooseOverlay(null);
  chooseOverlay(v.dataset.u2view);
  redraw('modes'); // the unfolded key stays as it was, open or shut
});
u2.keypicks.addEventListener('click', (e) => {
  const p = e.target.closest('[data-u2pick]');
  if (!p || !overlayOn || !overlayOn.picks) return;
  overlayOn.picks.pick(p.dataset.u2pick);
  redraw('modes');
  if (st && played() >= 0) renderHud(); // an open tile's panel says the crop chosen
});
// An overlay's own row of buttons (the goods of Wanted, what ties the Villages) stands at the left of the strip, and may be the taller: the
// unfolded key, wide on a phone, stands over it as over the strip, never on it. Laid when the key or a row shows or changes its size.
function liftKey() {
  if (u2.keyp.hidden) return;
  const strip = u2.keystrip.getBoundingClientRect(),
    left = u2.keyp.getBoundingClientRect().left,
    tops = [u2.wantgoods, u2.isleviews]
      .filter((el) => !el.hidden)
      .map((el) => el.getBoundingClientRect())
      .filter((r) => r.right > left)
      .map((r) => r.top);
  u2.keyp.style.marginBottom = `${Math.max(0, strip.top - Math.min(strip.top, ...tops))}px`;
}
if (typeof ResizeObserver === 'function') {
  const seen = new ResizeObserver(liftKey);
  for (const el of [u2.keyp, u2.keystrip, u2.wantgoods, u2.isleviews]) seen.observe(el);
}
