// Runs inside the page's scope (eval), with `id` set. The swap at the fair, the ring open on the village green. Goods and worths mocked.
{
const me=played(), P=st.pawns[me], hh=st.households[P.household];
const others=st.living.map(i=>st.pawns[i]).filter(p=>p.household!==P.household&&p.age>=16).slice(0,3);
const fc=(p,cls='')=>`<span class="pm-face ${cls}">${faceImg(p.id,'face')}</span>`;
document.querySelectorAll('.u2-anch.place').forEach(e=>e.style.display='none');
const walk=document.querySelector('.u2-ract');
const sw=walk.cloneNode(true); sw.classList.add('open','pm-mock');
sw.querySelector(':scope > span').textContent='Swap';
sw.querySelector('i').innerHTML=actIcon('offer');
sw.style.left='calc(var(--R) * 1)'; sw.style.top='calc(var(--R) * 0)';
walk.parentElement.appendChild(sw);
const g=(k,n,on)=>`<span class="pm-gd${on?' on':''}">${goodIcon(k)}<b>${n}</b></span>`;
const step=(n)=>`<span class="pm-step"><button>${actIcon('minus')}</button><b>${n}</b><button>${actIcon('plus')}</button></span>`;
const even=id==='s1-swap';
const h=`<style>.pm-gd{display:inline-flex;align-items:center;gap:2px;border:1.5px solid #1f2a26;border-radius:14px;padding:2px 7px 2px 4px;background:#fff;font:600 13px var(--body,sans-serif);margin-right:4px}.pm-gd svg{width:20px;height:20px}.pm-gd.on{box-shadow:0 0 0 2.5px #2f6b4f}
.pm-bal{display:flex;align-items:center;gap:6px;margin:4px 0}.pm-bal i{height:10px;border-radius:5px;display:block}.pm-side{font:700 15px var(--body,sans-serif);min-width:30px;text-align:right}</style>
<div class="pm-card pm-mock" style="top:150px">
<h2>${actIcon('offer')} Swap</h2>
<div class="pm-row"><span class="pm-lbl">${actIcon('me')}</span><span class="pm-faces">${others.map((p,i)=>fc(p,i===0?'on':'')).join('')}</span></div>
<div class="pm-sep"></div>
<div class="pm-row">${fc(P)}<span>${g('grain',6,true)}${g('butter',2)}</span><span style="margin-left:auto">${step(even?2:3)}</span></div>
<div class="pm-row">${fc(others[0])}<span>${g('wool',4)}${g('salt',1,true)}</span><span style="margin-left:auto">${step(1)}</span></div>
<div class="pm-sep"></div>
<div class="pm-bal"><span class="pm-lbl">${goodIcon('grain')}</span><span class="pm-side">${even?'4.0':'6.0'}</span><i style="width:${even?80:120}px;background:#2f6b4f"></i></div>
<div class="pm-bal"><span class="pm-lbl">${goodIcon('salt')}</span><span class="pm-side">4.0</span><i style="width:80px;background:#b88a1b"></i>
 ${even?'':`<span class="pm-chip g" style="margin-left:auto">+2.0 ${goodIcon('standing')}</span>`}</div>
<div class="pm-buttons"><button class="pm-btn go">${actIcon('offer')} Offer</button></div>
</div>`;
document.body.insertAdjacentHTML('beforeend',h);
const caps={'s1-swap':'Swap B1. At the fair, tap the green: Swap on the ring. Pick a dealer by face, one good from each load (±1 lot), worth in rations as two bars.',
 's2-goodwill':'Swap B2. Uneven: the difference is booked as goodwill they owe you (chip). Words (why refused, floor) only after a tap.'};
document.body.insertAdjacentHTML('beforeend',`<div class="pm-cap">${caps[id]}</div>`);
}
