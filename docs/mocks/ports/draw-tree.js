// Runs inside the page's scope (eval), with `id` set. The family tree in the new interface: C1 a Dynasty tab of the pawn's panel,
// C2 the whole tree opened from it, full screen. Real people of the played pawn's kin (Sim.childrenOf, spouseOf); layout mocked.
{
const me=played(), P=st.pawns[me];
const TREE=svgIcon(24,24,ICON_STEN.family,ICON_STROKE);
const kids=Sim.childrenOf(st,me).map(i=>st.pawns[i]);
const sp=Sim.spouseOf(st,me), S=sp!=null?st.pawns[sp]:null;
const par=[P.father,P.mother].filter(x=>x!==null).map(i=>st.pawns[i]);
const node=(p,cls='',small=false)=>`<div class="tn ${cls}${p.died!==null?' dead':''}${small?' sm':''}"><span class="pm-face">${faceImg(p.id,'face')}</span><b>${esc(p.given)}</b><small>${p.died!==null?'†':Math.floor(p.age)}</small></div>`;
const css=`<style>
.tn{display:flex;flex-direction:column;align-items:center;gap:1px;width:62px;font:600 12px var(--body,sans-serif);color:#1f2a26;position:relative}
.tn .pm-face{width:44px;height:44px}.tn .pm-face img,.tn .pm-face canvas{width:44px;height:44px}
.tn.me .pm-face{box-shadow:0 0 0 3px #2f6b4f}.tn.dead .pm-face{filter:grayscale(1);opacity:.6}
.tn small{color:#55605a;font-weight:500}.tn .key{position:absolute;top:-4px;right:4px;width:18px;height:18px;border-radius:50%;background:#b88a1b;display:flex;align-items:center;justify-content:center}
.tn .key svg{width:13px;height:13px;stroke:#fff}
.tg{display:flex;justify-content:center;gap:4px;position:relative}
.tl{height:16px;position:relative}.tl::before{content:'';position:absolute;left:50%;top:0;bottom:0;border-left:1.5px solid #55605a}
.tbar{border-top:1.5px solid #55605a;margin:0 40px}
.wed{align-self:center;width:18px;border-top:1.5px solid #55605a;margin:0 -4px 22px}
.tfull{position:fixed;inset:0;z-index:100003;background:#f2ead6;padding:12px}
.tfull header{display:flex;align-items:center;gap:8px;font:700 19px var(--display,serif)}
.tfull header svg{width:24px;height:24px}.tfull .x{margin-left:auto}
.tchips{display:flex;gap:6px;margin:8px 0}.tchips .pm-btn{height:30px}.tchips .pm-btn.on{background:#1f2a26;color:#fff}.tchips .pm-btn.on svg{stroke:#fff}
</style>`;
const heir=kids.find(k=>k.died===null)||null;
const kidsHTML=kids.length?kids.map(k=>node(k,'',true).replace('</div>',k===heir?`<span class="key">${goodIcon('heir')||actIcon('lock')}</span></div>`:'</div>')).join(''):'<i style="color:#55605a">no children</i>';
const tree=`${par.length?`<div class="tg">${par.map(p=>node(p,'',true)).join('<span class="wed"></span>')}</div><div class="tl"></div>`:''}
<div class="tg">${node(P,'me')}${S?'<span class="wed"></span>'+node(S):''}</div><div class="tl"></div><div class="tbar"></div>
<div class="tg" style="margin-top:6px;flex-wrap:wrap">${kidsHTML}</div>`;
document.body.insertAdjacentHTML('beforeend',css);
if(id==='t1-dynasty-tab'){
 const nav=document.querySelector('.u2-ftabs');
 nav.querySelectorAll('.u2-ftab').forEach(b=>b.setAttribute('aria-selected','false'));
 nav.insertAdjacentHTML('beforeend',`<button type="button" class="u2-ftab pm-mock" aria-selected="true">${TREE}</button>`);
 const body=document.querySelector('.u2-fbody');
 body.innerHTML=`<div class="pm-mock" style="padding:6px 0">${tree}<div class="pm-buttons"><button class="pm-btn">${TREE} Whole tree</button></div></div>`;
}
if(id==='t2-whole-tree'){
 // the classic tree's modes as icon chips: household, village, ancestors (line), path between two, everyone
 const big=`<div style="margin-top:30px;transform:scale(1.05);transform-origin:top center">${tree}</div>`;
 document.body.insertAdjacentHTML('beforeend',`<div class="tfull pm-mock"><header>${TREE} ${esc(Sim.fullName(P))}<button class="pm-btn x">${actIcon('no')}</button></header>
 <div class="tchips"><button class="pm-btn">${actIcon('home')}</button><button class="pm-btn on">${actIcon('village')}</button><button class="pm-btn">${actIcon('back')} Line</button><button class="pm-btn">${actIcon('walk')} Path</button><button class="pm-btn">${goodIcon('people')}</button></div>
 ${big}<p style="text-align:center;color:#55605a;font-size:13px;margin-top:24px">drag and pinch to move · tap a face: their panel</p></div>`);
}
const caps={'t1-dynasty-tab':'Tree C1. A tree tab (7th) on the pawn panel: parents, the pawn and spouse, the children; key = heir. Tap a face: the panel becomes theirs.',
 't2-whole-tree':'Tree C2. "Whole tree" opens the classic tree full screen in the new style; its views as icon chips: household, village, line, path, everyone.'};
document.body.insertAdjacentHTML('beforeend',`<div class="pm-cap">${caps[id]}</div>`);
}
