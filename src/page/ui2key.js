// @sys page/ui2key: the key of the overlay shown (Kim, 9 Dec 2026, option A of the mocks): while a lens is on, a slim strip of its
//   colours with short marks (numbers, times) sits over the lens corner; a tap unfolds the whole key, the overlay's own (o.keyEl,
//   page/overlays), taken into the new interface. Words only after the tap (Kim's icons first rule).
const KEY_SWATCHES = 12; // at most this many colours on the strip; the rest are in the unfolded key
// The short mark under a colour, from its row of the key: a number or a time, never words.
function keyMark(text) {
  const t = text.trim();
  let m;
  if ((m = t.match(/^(\d+):/))) return m[1];
  if ((m = t.match(/^From (\d+) crossing/))) return m[1];
  if ((m = t.match(/^Within (.+?)(:|$)/))) {
    const s = m[1];
    if (s === 'a quarter of an hour') return '¼h';
    if (s === 'half an hour') return '½h';
    if (s === 'an hour') return '1h';
    if ((m = s.match(/^([\d.]+) ?(hours?|h)$/))) return m[1] + 'h';
    if ((m = s.match(/^(\d+) ?min$/))) return m[1] + 'm';
    return '';
  }
  if (/^Further/.test(t)) return '+';
  if (/^None/.test(t)) return '–';
  return '';
}
// The strip's colours: the key's rows that carry a swatch, each with its mark; with many, only the first, middle and last are marked.
function keySwatches(el) {
  const rows = [...el.querySelectorAll('li')].filter((li) => li.querySelector('i')).slice(0, KEY_SWATCHES),
    marks = rows.map((li) => keyMark(li.textContent)),
    many = rows.length > 7 && marks.some((m) => m.length > 2), // long marks (120, 4h+) crowd: only a few
    mid = rows.length >> 1;
  return rows.map((li, k) => {
    const i = li.querySelector('i'),
      word = li.dataset.word, // a word for the colour (Kim, 16 Dec 2026: "strong", "lee"), set upright on the strip
      mark = word || (!many || k === 0 || k === rows.length - 1 || k === mid ? marks[k] : '');
    return `<span class="u2-ksw"><i class="${i.className}" style="${i.style.cssText}"></i><small${word ? ' class="word"' : ''}>${mark}</small></span>`;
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
  u2.keybtn.hidden = !o || !u2.lenses.hidden;
  if (!o) {
    if (open) u2Fold(null);
    return;
  }
  const L = U2_LENSES.find((l) => l.k === o.id),
    icon = L ? (L.svg ? L.svg() : ICON[L.icon]) : '',
    body = o.keyEl.innerHTML;
  if (!needsDraw('lenskey', `${o.id}|${body.length}|${body.slice(-200)}`)) return;
  const sw = keySwatches(o.keyEl);
  u2.keybtn.innerHTML = `<b>${icon}</b>${sw.join('')}${sw.length ? '' : keyRamp(o.keyEl)}`;
  u2.keybtn.setAttribute('aria-label', `The key: ${o.name}`);
  u2.keyhead.innerHTML = `<b>${icon}</b><h2>${L ? L.name : o.name}</h2>`;
}
// the overlays' keys move into the unfolded key; page/overlays shows the one on and hides the rest, as before
for (const o of OVERLAYS) {
  o.keyEl.classList.remove('panel');
  u2.keyp.appendChild(o.keyEl);
}
u2.keybtn.addEventListener('click', () => u2Fold(u2.keyp.hidden ? 'key' : null));
