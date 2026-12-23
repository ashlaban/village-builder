// @sys page/ui2key: the key of the overlay shown (Kim, 9 Dec 2026, option A of the mocks): while a lens is on, a slim strip of its
//   colours with short marks (numbers, times) sits over the lens corner; a tap unfolds the whole key, the overlay's own (o.keyEl,
//   page/overlays), taken into the new interface. Every mark stands above its colour, centred (Kim, 16-17 Dec 2026): a qualitative
//   key's rows carry a short word each (li data-word: "strong", "lee", "granite"), set upright; a number or a time (li data-mark, or
//   read from the row) stays level, unless the strip is crowded, when all go upright. A row with data-group and no colour heads the
//   colours after it (the woodland's "broadleaf", "pine").
const KEY_SWATCHES = 16; // at most this many colours on the strip; the rest are in the unfolded key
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
// and times stay level, unless many long ones would crowd (more than 7 colours, a mark over 2 characters), when they stand upright too.
function keySwatches(el) {
  const rows = [...el.querySelectorAll('li')]
      .filter((li) => li.querySelector('i') || li.dataset.group)
      .slice(0, KEY_SWATCHES),
    marks = rows.map((li) => esc(li.dataset.group || li.dataset.word || li.dataset.mark || keyMark(li.textContent))),
    crowd = rows.length > 7 && rows.some((li, k) => !li.dataset.word && marks[k].length > 2);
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
// Where the strip sits: over the corner's button, or, while the lenses are unfolded, over their list, so that no button moves as lenses are
// tried (Kim, 23 Dec 2026); beside the list on a screen too low for that, and away on one too narrow as well. Measured only on a change.
const KEY_FOOT = 60, // the list's and the strip's foot over the corner (src/ui2.css .u2-fold.up, .u2-keystrip)
  KEY_TOP = 66; // the top bar's room
function placeKey() {
  const o = overlayOn,
    open = !u2.lenses.hidden;
  if (!o) return;
  const at = [o.id, open, u2LensGroup, innerWidth, innerHeight, u2.keybtn.textContent].join('|');
  if (!needsDraw('keyplace', at)) return;
  const s = u2.keybtn.style;
  s.bottom = s.right = s.visibility = '';
  if (!open) return;
  const list = u2.lenses.getBoundingClientRect(),
    strip = u2.keybtn.getBoundingClientRect();
  if (list.top - strip.height - 4 >= KEY_TOP) s.bottom = `${KEY_FOOT + list.height}px`;
  else if (list.left - strip.width - 8 >= 0) s.right = `${list.width + 4}px`;
  else s.visibility = 'hidden';
}
// Every frame (from renderModes): the strip and the unfolded key follow the overlay shown.
function renderKey() {
  const o = overlayOn,
    open = !u2.keyp.hidden;
  u2.keybtn.hidden = !o;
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
      `${o.id}|${icon.length}|${o.id === 'wanted' ? wantIcon() : ''}|${body.length}|${body.slice(-200)}|${u2Editing}`,
    )
  )
    return;
  const sw = keySwatches(o.keyEl);
  u2.keybtn.innerHTML = `<b>${icon}</b>${sw.join('')}${sw.length ? '' : keyRamp(o.keyEl)}`;
  u2.keybtn.setAttribute('aria-label', `The key: ${o.name}`);
  // a lens of several views (Paths: wear and walks; Wind: wind and air pressure; Soil: soil and fertility) names the lens and switches
  // between its views under the name (Kim, 20 Dec 2026)
  u2.keyhead.innerHTML =
    `<b>${icon}</b><h2>${top ? top.name : o.name}</h2>` +
    (views.length > 1
      ? `<div class="u2-kviews" role="group" aria-label="Views">` +
        views
          .map((v) => `<button type="button" data-u2view="${v.k}" aria-pressed="${v.k === o.id}">${v.name}</button>`)
          .join('') +
        '</div>'
      : '');
}
// the overlays' keys move into the unfolded key; page/overlays shows the one on and hides the rest, as before
for (const o of OVERLAYS) {
  o.keyEl.classList.remove('panel');
  u2.keyp.appendChild(o.keyEl);
}
u2.keybtn.addEventListener('click', () => u2Fold(u2.keyp.hidden ? 'key' : null));
u2.keyhead.addEventListener('click', (e) => {
  const v = e.target.closest('[data-u2view]');
  if (!v || (overlayOn && overlayOn.id === v.dataset.u2view)) return;
  chooseOverlay(null);
  chooseOverlay(v.dataset.u2view);
  u2Fold('key'); // the key stays open on the view chosen
  redraw('modes');
});
