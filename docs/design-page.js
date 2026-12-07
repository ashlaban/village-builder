// Decorates the design's pages on the site (design.md and docs/design/*.md as rendered by Pages; Kim, 4 Dec 2026). The Markdown stays as it
// is for agents and GitHub's own view, which drops this script. Three things:
// 1. Status at a glance: each label of a table's Status column is coloured, and a bar at the top shows or hides rows by their first label.
// 2. Contents: under each section's heading, a list of its subsections.
// 3. References as links: "section 7", "section 7, The levy and own hours", a principle's name and "(The day's work, above)" become links,
//    from docs/design/index.json (tools/design-index.js, made by the Pages build); a link to another page carries #find=Name, which the
//    page it opens looks up by the heading's, row's or bullet's name.
(() => {
  const script = document.currentScript,
    here = new URL('.', script ? script.src : location.href), // docs/
    root = new URL('..', here);
  const LABELS = ['Under revision', 'Decided', 'Built', 'Agreed', 'Proposed', 'Open'];
  const COLOURS = {
    'Under revision': '#b45309',
    Decided: '#15803d',
    Built: '#0e7490',
    Agreed: '#a16207',
    Proposed: '#6d28d9',
    Open: '#b91c1c',
  };
  const slug = (s) => s.toLowerCase().replace(/\s+/g, '-');
  const style = document.createElement('style');
  style.textContent =
    LABELS.map((l) => `.dp-${slug(l)}{color:${COLOURS[l]};font-weight:600}`).join('\n') +
    `
.dp-bar{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid #ddd;padding:.4em 0;display:flex;flex-wrap:wrap;gap:.3em;
  align-items:center;font-size:.85em}
.dp-bar button{border:1px solid #ccc;border-radius:1em;background:#fff;padding:.15em .7em;cursor:pointer}
.dp-bar button[aria-pressed=false]{opacity:.4;text-decoration:line-through}
.dp-toc{font-size:.9em;margin:.3em 0 1em}
.dp-toc ul{margin:.2em 0 .2em 1.2em;padding:0}
.dp-ref{text-decoration:underline dotted}
.dp-found{outline:3px solid #facc15;outline-offset:2px;transition:outline-color 2s}`;
  document.head.appendChild(style);

  // kramdown sets quotes typographically (pawn's -> pawn’s): one apostrophe for matching
  const bare = (t) =>
    t
      .replace(/[‘’]/g, "'")
      .replace(/[`*_]/g, '')
      .replace(/^\d+(\.\d+)*\.?\s+/, '')
      .replace(/\s*\([^)]*\)\s*$/, '')
      .trim()
      .toLowerCase();
  const content = document.querySelector('main, .markdown-body, #main-content, body');

  // ---- 1. status at a glance ----
  const rows = [];
  for (const table of content.querySelectorAll('table')) {
    const ths = [...table.querySelectorAll('thead th')];
    const at = ths.findIndex((th) => th.textContent.trim() === 'Status');
    if (at < 0) continue;
    for (const tr of table.querySelectorAll('tbody tr')) {
      const td = tr.cells[at];
      if (!td) continue;
      const text = td.textContent,
        first = LABELS.map((l) => [l, text.indexOf(l)])
          .filter(([, i]) => i >= 0)
          .sort((a, b) => a[1] - b[1])[0];
      tr.dataset.status = first ? first[0] : 'none';
      rows.push(tr);
      const pattern = new RegExp(`\\b(${LABELS.join('|')})\\b`, 'g');
      const walk = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
      const nodes = [];
      while (walk.nextNode()) nodes.push(walk.currentNode);
      for (const node of nodes) {
        if (!pattern.test(node.data)) continue;
        pattern.lastIndex = 0;
        const frag = document.createDocumentFragment();
        let last = 0;
        for (const m of node.data.matchAll(pattern)) {
          frag.append(node.data.slice(last, m.index));
          const span = document.createElement('span');
          span.className = 'dp-' + slug(m[1]);
          span.textContent = m[1];
          frag.append(span);
          last = m.index + m[1].length;
        }
        frag.append(node.data.slice(last));
        node.replaceWith(frag);
      }
    }
  }
  if (rows.length) {
    const bar = document.createElement('div');
    bar.className = 'dp-bar';
    bar.append('Show rows: ');
    const shown = new Set([...LABELS, 'none']);
    const apply = () => rows.forEach((tr) => (tr.hidden = !shown.has(tr.dataset.status)));
    for (const l of [...LABELS, 'none']) {
      const n = rows.filter((tr) => tr.dataset.status === l).length;
      if (!n) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-pressed', 'true');
      b.dataset.label = l;
      b.innerHTML = l === 'none' ? `no label ${n}` : `<span class="dp-${slug(l)}">${l}</span> ${n}`;
      b.onclick = () => {
        const on = !shown.has(l);
        on ? shown.add(l) : shown.delete(l);
        b.setAttribute('aria-pressed', String(on));
        apply();
      };
      bar.append(b);
    }
    const only = document.createElement('button');
    only.type = 'button';
    only.textContent = 'Decided only';
    only.onclick = () => {
      shown.clear();
      shown.add('Decided');
      bar
        .querySelectorAll('button[data-label]')
        .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.label === 'Decided')));
      apply();
    };
    const all = document.createElement('button');
    all.type = 'button';
    all.textContent = 'All';
    all.onclick = () => {
      [...LABELS, 'none'].forEach((l) => shown.add(l));
      bar.querySelectorAll('button[data-label]').forEach((b) => b.setAttribute('aria-pressed', 'true'));
      apply();
    };
    bar.append(only, all);
    const h = content.querySelector('h2');
    (h ? h.parentNode : content).insertBefore(bar, h || content.firstChild);
  }

  // ---- 2. contents under each section's heading ----
  const heads = [...content.querySelectorAll('h2, h3, h4')];
  heads.forEach((h2, k) => {
    if (h2.tagName !== 'H2') return;
    const subs = [];
    for (const h of heads.slice(k + 1)) {
      if (h.tagName === 'H2') break;
      if (h.id) subs.push(h);
    }
    if (subs.length < 2) return;
    const box = document.createElement('details');
    box.className = 'dp-toc';
    box.open = window.innerWidth > 700;
    box.innerHTML = '<summary>Contents</summary>';
    const top = document.createElement('ul');
    let list = top;
    for (const h of subs) {
      const li = document.createElement('li'),
        a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent;
      li.append(a);
      if (h.tagName === 'H3' || !top.lastElementChild) {
        top.append(li);
        list = null;
      } else {
        if (!list) {
          list = document.createElement('ul');
          top.lastElementChild.append(list);
        }
        list.append(li);
      }
    }
    box.append(top);
    h2.after(box);
  });

  // ---- #find=Name: a link from another page names what it points at ----
  function findHere(name) {
    const n = bare(name);
    const hit =
      heads.find((h) => bare(h.textContent) === n) ||
      [...content.querySelectorAll('tbody tr')].find(
        (tr) => tr.cells[0] && bare(tr.cells[0].textContent).startsWith(n),
      ) ||
      [...content.querySelectorAll('li > strong:first-child, li > p > strong:first-child')].find((s) =>
        bare(s.textContent.replace(/\.$/, '')).startsWith(n),
      );
    return hit ? hit.closest('tr, li, h2, h3, h4') || hit : null;
  }
  function go() {
    const m = location.hash.match(/^#find=(.+)$/);
    if (!m) return;
    const el = findHere(decodeURIComponent(m[1]));
    if (!el) return;
    const tr = el.closest('tr');
    if (tr) tr.hidden = false;
    el.scrollIntoView({ block: 'start' });
    el.classList.add('dp-found');
    setTimeout(() => el.classList.remove('dp-found'), 2500);
  }

  // ---- 3. references as links ----
  const page = location.pathname.split('/').slice(-3).join('/');
  function link(index) {
    const parts = index.parts,
      bySection = new Map(parts.map((p) => [p.n, p])),
      mine =
        parts.find((p) => page.endsWith(p.page)) ||
        parts.find((p) => location.pathname.endsWith(p.page.split('/').pop()));
    const known = (p, name) => {
      const n = bare(name);
      return p && (p.heads.some((h) => bare(h) === n) || p.rows.some((r) => bare(r) === n));
    };
    const href = (p, name) =>
      p === mine && name
        ? '#find=' + encodeURIComponent(name)
        : new URL(p.page, root).href + (name ? '#find=' + encodeURIComponent(name) : '');
    const names = index.principles.slice().sort((a, b) => b.length - a.length);
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’]");
    const pattern = new RegExp(
      [
        `section (1[0-7]|[1-9])(?:, ((?:The |A |An |One |Two )?[A-Z][^,;.()]{2,60}?)(?=[,;.)]))?`,
        `\\(((?:The |A |An )?[A-Z][^,;.()]{2,60}?), (?:above|below)\\)`,
        ...names.map(esc),
      ].join('|'),
      'g',
    );
    const walk = document.createTreeWalker(content, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement.closest('a, code, pre, h1, h2, h3, h4, script, style, .dp-bar, .dp-toc, strong')
          ? NodeFilter.FILTER_REJECT
          : NodeFilter.FILTER_ACCEPT,
    });
    const nodes = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const node of nodes) {
      pattern.lastIndex = 0;
      if (!pattern.test(node.data)) continue;
      pattern.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0,
        made = 0;
      for (const m of node.data.matchAll(pattern)) {
        let url = null,
          text = m[0],
          start = m.index;
        if (m[1]) {
          const p = bySection.get(+m[1]);
          if (!p) continue;
          url = m[2] && known(p, m[2]) ? href(p, m[2]) : p === mine ? null : href(p, null);
          if (m[2] && !known(p, m[2])) text = 'section ' + m[1];
        } else if (m[3]) {
          if (!known(mine, m[3])) continue;
          url = href(mine, m[3]);
          text = m[3];
          start = m.index + 1;
        } else url = href(parts[0], m[0].replace(/’/g, "'"));
        if (!url) continue;
        frag.append(node.data.slice(last, start));
        const a = document.createElement('a');
        a.className = 'dp-ref';
        a.href = url;
        a.textContent = text;
        frag.append(a);
        last = start + text.length;
        made++;
      }
      if (!made) continue;
      frag.append(node.data.slice(last));
      node.replaceWith(frag);
    }
  }
  window.addEventListener('hashchange', go);
  const ready =
    typeof fetch === 'function'
      ? fetch(new URL('design/index.json', here)).then((r) => (r.ok ? r.json() : null))
      : Promise.resolve(null);
  window.designPage = ready
    .then((index) => index && link(index))
    .catch(() => null)
    .then(go);
})();
