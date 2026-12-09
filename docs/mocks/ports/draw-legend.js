// Drawn in the page scope by mock-legend.js (var id = the shot). Reads the overlay's real classic key (o.keyEl) for colours and words.
(() => {
  for (const e of document.querySelectorAll('.pm-mockel')) e.remove();
  const lens = { fert: 'fertility', water: 'freshwater', ground: 'ground' }[id.split('-')[1]];
  const o = OVERLAYS.find((p) => p.id === lens);
  const rows = [...o.keyEl.querySelectorAll('li')]
    .map((li) => ({ i: li.querySelector('i'), text: li.textContent.trim() }))
    .filter((r) => r.i);
  const swatch = (r) => r.i.style.background || r.i.style.backgroundColor;
  const box = document.getElementById('u2LensBtn').getBoundingClientRect();
  const host = document.getElementById('u2');
  const add = (html, css) => {
    const d = document.createElement('div');
    d.className = 'pm-mockel';
    d.innerHTML = html;
    d.style.cssText = css;
    host.appendChild(d);
    return d;
  };
  // short marks under the swatches: numbers or icons, never sentences (text only after a tap)
  const SHORT = {
    fertility: (r, k, n) => (k === 0 || k === n - 1 || r.text.startsWith('100') ? r.text.split(':')[0] : ''),
    freshwater: (r) =>
      ({
        'Within a quarter of an hour': '¼h',
        'Within half an hour': '½h',
        'Within an hour': '1h',
        'Within 2 hours': '2h',
        'Within 4 hours': '4h',
        Further: '4h+',
        'None to walk to': '–',
      })[r.text] || '',
    ground: () => '',
  };
  const DEPOSIT = { Clay: 'clay', 'Bog iron ore': 'ore', 'Salt spring': 'salt', Peat: 'peat', Amber: 'tile' };
  let strip = rows.filter((r) => r.i.classList.contains('rock'));
  const deps = lens === 'ground' ? rows.filter((r) => DEPOSIT[r.text]) : [];
  const cell = (r, k) =>
    `<span class="pm-sw"><i style="background:${swatch(r)}"></i><small>${SHORT[lens](r, k, strip.length)}</small></span>`;
  const stripHTML =
    `<b class="pm-lic">${ICON[lens]}</b>` +
    strip.map(cell).join('') +
    (deps.length
      ? '<span class="pm-gap"></span>' +
        deps.map((r) => `<span class="pm-dep">${goodIcon(DEPOSIT[r.text])}</span>`).join('')
      : '');
  const variant = id.split('-')[0];
  if (variant === 'a')
    add(
      `<div class="pm-strip pm-mock">${stripHTML}</div>`,
      `position:fixed;z-index:30;right:${innerWidth - box.right}px;bottom:${innerHeight - box.top + 10}px;`,
    );
  else
    add(
      `<button class="pm-keybtn pm-mock">${ICON[lens]}<span class="pm-keyq">${strip
        .slice(0, 3)
        .map((r) => `<i style="background:${swatch(r)}"></i>`)
        .join('')}</span></button>`,
      `position:fixed;z-index:30;right:${innerWidth - box.right}px;bottom:${innerHeight - box.top + 10}px;`,
    );
  if (id.endsWith('open')) {
    const name = U2_LENSES.find((l) => l.k === lens).name;
    const list = rows
      .map((r) => {
        const m = r.text.match(/^(\d+): (.*)$/);
        const dep = DEPOSIT[r.text];
        const mark = dep
          ? `<span class="pm-dep">${goodIcon(dep)}</span>`
          : `<i class="pm-sq" style="background:${swatch(r)}"></i>`;
        return `<li>${mark}<span>${(m ? m[2] : r.text).replace(/ \((best|poorest)\)/, '')}</span>${m ? `<b>${m[1]}</b>` : ''}</li>`;
      })
      .join('');
    const facts = [...o.keyEl.querySelectorAll('p')].map((p) => p.textContent.trim());
    const chip = lens === 'fertility' ? ['river', '+20%'] : lens === 'freshwater' ? ['walk', 'one way'] : ['ore', ''];
    add(
      `<div class="u2-abody pm-mock" style="max-width:300px"><header><b class="pm-lic">${ICON[lens]}</b><h2>${name}</h2></header>` +
        `<ul class="u2-alist pm-keylist">${list}</ul>` +
        `<div class="pm-keyfoot">${facts.map((f) => `<p>${f}</p>`).join('')}</div></div>`,
      `position:fixed;z-index:31;right:10px;bottom:${innerHeight - box.top + 66}px;`,
    );
  }
})();
