// @sys page/ui2dynasty: the pawn panel's Dynasty tab (VB-2157; Kim, 6 Dec 2026: the family tree at its top, to try): its parts in order, the compact tree first
// ======== the Dynasty tab ========
// The tab is a list of parts drawn in order, each a function of the pawn shown (id, its pawn p, the played pawn me) giving its HTML or
// '' for none. A part is declared here by its key; the chronicle of the line comes after the tree (page/ui2chron, to come).
/** @type {[string, (id: number, p: object, me: number) => string][]} */
// @merge union
const DYNASTY_PARTS = [
  ['tree', (id) => treeCompact(id)], // the compact tree, first
  ['like', (id) => familyLikeness(id)], // what its children are known for, and whom they take after
  ['chron', (id) => chronicleLadder(id)], // the chronicle of the line (page/ui2chron)
];
function faceDynasty(id, p, me) {
  return DYNASTY_PARTS.map(([k, part]) => {
    const h = part(id, p, me);
    return h ? `<section class="u2-dpart" data-part="${k}">${h}</section>` : '';
  }).join('');
}
// ---- the compact tree: three generations round the pawn shown ----
// Its parents above (as the record knows them), the pawn and its spouse, its children below, each a face, a name and an age (a cross for
// the dead, greyed); a key on the one who comes after the pawn (Sim.successor). A tap on a living face makes the panel theirs (faceof).
function treeNode(k, me, heir = -1) {
  const q = st.pawns[k],
    dead = q.died !== null,
    tag = dead ? 'span' : 'button',
    act = dead ? '' : ` type="button" data-hud="faceof" data-pawn="${k}"`,
    say = `${Sim.fullName(q)}${dead ? ', dead' : `, ${Math.floor(q.age)}`}${k === heir ? ': comes after' : ''}`;
  return (
    `<${tag} class="u2-tnode${dead ? ' dead' : ''}${k === me ? ' me' : ''}"${act} aria-label="${esc(say)}" title="${esc(say)}">` +
    `<i>${faceImg(k, 'face') || actIcon('me')}${k === heir ? `<b class="u2-their">${actIcon('lock')}</b>` : ''}</i>` +
    `<span>${esc(q.given)}</span><small>${dead ? '†' : Math.floor(q.age)}</small></${tag}>`
  );
}
function treeCompact(id) {
  const p = st.pawns[id],
    parents = [p.father, p.mother].filter((k) => k !== null && st.pawns[k]),
    sp = Sim.spouseOf(st, id),
    kids = Sim.childrenOf(st, id)
      .filter((k) => st.pawns[k])
      .sort((a, b) => st.pawns[a].born - st.pawns[b].born),
    next = Sim.successor(st, id),
    heir = next ? next.id : -1,
    row = (ids, cls = '') => `<div class="u2-trow${cls}">${ids.map((k) => treeNode(k, id, heir)).join('')}</div>`;
  let h = '';
  if (parents.length) h += row(parents, ' wed') + '<i class="u2-tdown"></i>';
  h += row(sp !== null && sp !== undefined && st.pawns[sp] ? [id, sp] : [id], ' wed');
  if (kids.length) h += '<i class="u2-tdown"></i>' + row(kids, ' kids');
  return (
    `<div class="u2-tree">${h}</div>` +
    `<button type="button" class="u2-chip u2-twhole" data-hud="wholetree" data-pawn="${id}">` +
    `${svgIcon(24, 24, ICON_STEN.family, ICON_STROKE)}Whole tree</button>`
  );
}
// ---- the family likeness (Kim, 25 Dec 2026) ----
// Each living child, the eldest first: its face and the traits it is known for as icons; a trait a parent is known for too is ringed. A
// tap on an icon says its word and whom it takes after; a tap on the face makes the panel the child's. For the played head the child who
// follows it bears the heir's key, and each other who could follow has a button to it: the Decision "Name the heir" in the list
// (page/ui2dec), where its cost is read before it is taken (sim/heirname; Kim, 25 Dec 2026).
function familyLikeness(id) {
  const names = id === played() ? Sim.decisions(st, id).filter((d) => d.key === 'heir' && d.band === 'any') : [],
    next = names.length ? Sim.successor(st, id) : null;
  const heirKey = (k) => {
    if (next && next.id === k)
      return `<span class="u2-heir on" role="img" aria-label="Heir" title="Heir">${goodIcon('heir')}</span>`;
    const d = names.find((x) => x.args.to === k);
    return d
      ? `<button type="button" class="u2-heir" data-hud="openDec" data-id="${esc(decId(d))}" aria-label="${esc(d.title)}" ` +
          `title="${esc(d.title)}">${goodIcon('heir')}</button>`
      : '';
  };
  const rows = Sim.childrenOf(st, id)
    .filter((k) => st.pawns[k] && st.pawns[k].died === null)
    .sort((a, b) => st.pawns[a].born - st.pawns[b].born)
    .map((k) => {
      const q = st.pawns[k],
        marks = Sim.knownFor(st, k).map((t) => {
          const key = `like-${k}-${t.trait}`,
            open = ui.finfo === key,
            words = t.word + (t.like.length ? `, like ${t.like.map((x) => st.pawns[x].given).join(' and ')}` : '');
          return (
            `<button type="button" class="u2-fst${t.like.length ? ' like' : ''}" data-hud="pinfo" data-slot="finfo" data-k="${key}" ` +
            `aria-pressed="${open}" aria-label="${esc(words)}" title="${esc(words)}">${traitMark(t)}` +
            `${open ? `<small>${esc(words)}</small>` : ''}</button>`
          );
        });
      const key = heirKey(k);
      return marks.length || key
        ? `<div class="u2-like"><button type="button" class="u2-likewho" data-hud="faceof" data-pawn="${k}">` +
            `${faceImg(k, 'face') || actIcon('me')}<span>${esc(q.given)}</span></button><div class="u2-fstates">${marks.join('')}</div>${key}</div>`
        : '';
    })
    .join('');
  return rows ? `<div class="u2-fcap">Takes after</div>${rows}` : '';
}
// ---- the whole tree (Kim, 6 Dec 2026: its views household, village and line) ----
// The family records' tree (page/family, page/treelayout) over the new interface, opened on the pawn shown in the last of the three views
// chosen (the village's at first, as the records open); the views beyond the three are not offered there (ui2.css).
function openWholeTree(id) {
  treeSel = id;
  if (!['household', 'village', 'line'].includes(treeMode)) treeMode = 'household';
  refocusTree(id);
  openTree();
}
