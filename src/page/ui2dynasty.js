// @sys page/ui2dynasty: the pawn panel's Dynasty tab (VB-2157; Kim, 6 Dec 2026: the family tree at its top, to try): its parts in order, the compact tree first
// ======== the Dynasty tab ========
// The tab is a list of parts drawn in order, each a function of the pawn shown (id, its pawn p, the played pawn me) giving its HTML or
// '' for none. A part is declared here by its key; the chronicle of the line comes after the tree (page/ui2chron, to come).
/** @type {[string, (id: number, p: object, me: number) => string][]} */
// @merge union
const DYNASTY_PARTS = [
  ['tree', (id) => treeCompact(id)], // the compact tree, first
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
  return `<div class="u2-tree">${h}</div>`;
}
