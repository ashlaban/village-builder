// Runs inside the page's scope (eval), with `id` set. Draws the gift mock over the paused ui2 page, the ring open at a neighbour's house.
{
const me=played(), P=st.pawns[me], hh=st.households[P.household], f=st.farmsteads[hh.farmstead];
const to=st.farmsteads.find(g=>g!==f&&g.village===f.village&&g.household!==null&&!st.households[g.household].dissolved);
const toH=st.households[to.household];
const carriers=Sim.giftCarriers(st,hh,toH.id).slice(0,3);
const fc=(p,cls='')=>`<span class="pm-face ${cls}">${faceImg(p,'face')}</span>`;
const max=Math.max(0,Math.floor(Sim.grainOf(hh)-Sim.seedReserve(st,hh)));
const O=Sim.supplyOutlook(st,hh.id), food=O&&O.food?anchorAhead(O,O.food):4;
const n= id==='g2-floor'? Math.min(max,Math.round(max*0.8)) : 10;
const after = id==='g2-floor'? 1 : food;
const chip=(v,c,mock)=>`<span class="pm-chip ${c}${mock?' pm-mock':''}"><b>${anchorSeasons(v)}</b>${SEASONS_ICON}</span>`;
const tone=(v)=>v>=4?'g':v>=2?'y':'r';
// the place panel's own body: the farm, its holder
document.querySelectorAll('.u2-anch.place').forEach(e=>e.style.display='none');
// a Give act on the ring, open
const walk=document.querySelector('.u2-ract');
const give=walk.cloneNode(true); give.classList.add('open','pm-mock');
give.querySelector(':scope > span').textContent='Give';
give.querySelector('i').innerHTML=actIcon('gift')+(id==='g2-floor'?'<span class="pm-mark">!</span>':'');
give.style.left='calc(var(--R) * 1)'; give.style.top='calc(var(--R) * 0)';
walk.parentElement.appendChild(give);
const holder=toH.holder!==null?st.pawns[toH.holder]:null;
let h=`<div class="pm-card" style="top:120px">
<h2>${actIcon('gift')} ${esc(to.name)} ${holder?fc(holder.id):''}</h2>
<div class="pm-row"><span class="pm-lbl">${goodIcon('grain')}</span>
 <span class="pm-step"><button>${actIcon('minus')}</button><b>${n}</b><button>${actIcon('plus')}</button></span>
 <span style="color:#55605a;font-size:13px">/ ${max}</span></div>
<div class="pm-row"><span class="pm-lbl">${actIcon('walk')}</span><span class="pm-faces">${carriers.map((c,i)=>fc(c,i===0?'on':'')).join('')}
 <span class="pm-face" title="They fetch it">${actIcon('home')}</span></span></div>
<div class="pm-sep"></div>
<div class="pm-row"><span class="pm-lbl">${goodIcon('meals')}</span>${chip(food,tone(food))}<span class="pm-arrow">${actIcon('next')}</span>${chip(after,tone(after),id==='g2-floor')}</div>
${id==='g2-floor'?`<div class="pm-why">⚠ Leaves ${esc(f.name)} short of its floor: the youngest are served last.</div>`:''}
<div class="pm-buttons"><button class="pm-btn">${actIcon('offer')} Ask</button><button class="pm-btn go">${actIcon('gift')} ${id==='g2-floor'?'Give anyway':'Give'}</button></div>
</div>`;
document.body.insertAdjacentHTML('beforeend',h);
const caps={'g1-gift':'Gift A1. Tap a neighbour\'s house: Give on the ring. Grain ±5, who carries it (or their house: they fetch), your food in seasons now → after.',
 'g2-floor':'Gift A2. Below the floor: problem mark on Give, the red seasons chip; the words come only after the tap on Give.'};
document.body.insertAdjacentHTML('beforeend',`<div class="pm-cap">${caps[id]}</div>`);
}
