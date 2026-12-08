// Runs inside the page's scope (eval), with `id` set. Fair panel v2: the real anchored panel of the green (page/ui2anchor), its body
// swapped for the fair's: chips (people, on the way, time left, dealers), thin lists, and the swap unfolded from a dealer's row as the
// stores' reckoning is. Real fair (Sim.fairSides, Sim.swapTerms); only the body is mocked.
{
const me=played(), g=window.__g, sides=Sim.fairSides(st,me)||{mine:[],dealers:[]}, v=st.villages[g.village];
const ids=[];for(let i=0;i<st.agents.length;i++){const a=st.agents[i];if(a&&a.occasion===g.id&&st.pawns[i].alive)ids.push(i);}
const far=(i)=>{const a=st.agents[i];return Math.hypot(a.x-g.x,a.y-g.y)>80;};
const there=ids.filter(i=>!far(i)).sort((a,b)=>(b===me)-(a===me)), coming=ids.filter(far);
const hrs=Math.max(1,Math.round((g.end-st.t)/(Sim.DAY/24)));
const NEW={salt:'<path d="M4 19h16l-4-7H8z"/><path d="M10 12l2-4 2 4"/>',hide:'<path d="M7 4c3 1.5 7 1.5 10 0l1.5 4-2 2.5.8 8.5c-3.5 1.2-7.1 1.2-10.6 0l.8-8.5-2-2.5z"/>'};
const GI=(x)=>{const m={'dried fish':'fish','salt herring':'fish','salt meat':'meat','cattle/cow':'beast'}[x]; if(m) return goodIcon(m); if(NEW[x]) return svgIcon(24,24,NEW[x],ICON_STROKE); return goodIcon(x);};
const face=(i)=>`<img class="u2-aface" src="${faceOf(i)}" alt="">`;
const goods=(list,pick)=>list.map(x=>`<span class="pmf-g${x.good===pick?' on':''}">${GI(x.good)}<b>${x.n}</b></span>`).join('');
const dealer=sides.dealers[1]||sides.dealers[0], mineG=sides.mine[0], theirG=dealer.goods[0];
const n=id==='v2-4-uneven'?3:1, t=Sim.swapTerms(st,me,dealer.id,{good:mineG.good,n},{good:theirG.good,n:1}), r=Math.round(t.residual*10)/10;
const swapOpen=id==='v2-3-swap'||id==='v2-4-uneven';
const stepper=(k)=>`<span class="pmf-step"><button class="u2-chip">${actIcon('minus')}</button><b>${k}</b><button class="u2-chip">${actIcon('plus')}</button></span>`;
const swapPanel=`<div class="u2-abody down u2-arecp pmf-swap"><div class="u2-arecs">
 <div><span>${face(me)}${goods(sides.mine,mineG.good)}</span>${stepper(n)}</div>
 <div><span>${face(dealer.id)}${goods(dealer.goods,theirG.good)}</span>${stepper(1)}</div>
 <div class="sum"><span>${GI(mineG.good)} ${n} → ${GI(theirG.good)} 1</span><b>${t.give.toFixed(1)} : ${t.get.toFixed(1)}</b></div>
 ${Math.abs(r)>=0.05?`<div class="sum v2"><span>${goodIcon('standing')}</span><b class="${r>0?'o1':'o-1'}">${r>0?'+':''}${r}</b></div>`:''}
 </div><button class="u2-act pmf-go">${actIcon('offer')}<span>Offer</span></button></div>`;
const dealers=`<ul class="u2-alist pmf-deal">${sides.dealers.map(d=>`<li>${face(d.id)}<span>${esc(st.pawns[d.id].given)}</span><span class="pmf-gs">${goods(d.goods)}</span>`+
 (swapOpen&&d.id===dealer.id?swapPanel:'')+`</li>`).join('')}</ul>`;
window.__fairBody=()=>({title:'The fair',facts:[
 {k:'people',icon:goodIcon('people'),n:String(there.length),label:'There',list:anchorPeople(there.map(i=>st.pawns[i]))},
 {k:'coming',icon:actIcon('walk'),n:String(coming.length),label:'On the way',why:`${coming.length} on their way to the fair.`},
 {k:'time',icon:actIcon('clock'),n:`${hrs}h`,label:'Time left',why:`The fair goes on ${hrs} hours more, until ${clockOf(g.end)}.`},
 {k:'deal',icon:actIcon('offer'),n:String(sides.dealers.length),label:'Dealers',list:dealers}]});
anchorGreen=function(){return window.__fairBody();};
ui.panel={kind:'green',tile:v.center,over:null,id:v.id}; ui.at=-1;
ui.ainfo={'v2-1-chips':null,'v2-2-people':'people','v2-3-swap':'deal','v2-4-uneven':'deal','v2-2b-dealers':'deal'}[id];
redraw('marks','all');
if(!document.getElementById('pmf-css')){const s=document.createElement('style');s.id='pmf-css';s.textContent=`
.u2-anch.green>.u2-abody{outline:2px dashed #b5651d;outline-offset:3px}
.pmf-deal li{display:grid;grid-template-columns:26px 1fr auto;gap:8px;align-items:center;position:relative}
.pmf-gs{display:flex;gap:4px}
.pmf-g{display:inline-flex;align-items:center;gap:1px;font:800 12px var(--body)}.pmf-g svg{width:18px;height:18px}
.pmf-g b{min-width:0!important;padding:0!important}
.pmf-g.on{outline:2px solid var(--pine);border-radius:8px;padding:0 3px}
.pmf-swap{grid-column:1/-1;position:relative!important;margin:4px 0 6px}
.pmf-swap .u2-arecs>div>span{display:flex;align-items:center;gap:6px}
.pmf-step{display:flex;align-items:center;gap:4px}.pmf-step .u2-chip{min-height:28px;width:28px;padding:0;display:grid;place-items:center}.pmf-step .u2-chip svg{width:16px;height:16px}
.pmf-go{margin:6px 0 0 auto;display:flex}
.u2-aface{width:26px;height:26px;border-radius:50%}`;document.head.appendChild(s);}
const caps={'v2-1-chips':'v2 · 1. Tap the fair\'s mark: the green\'s own panel, as the fair. Chips: people there, on the way, hours left, dealers.',
'v2-2-people':'v2 · 2. People chip: the household panel\'s thin list (portrait, name, age, bond, opinion of you).',
'v2-2b-dealers':'v2 · 3. Dealers chip (only with a load): a thin list, each dealer\'s goods as icon + number.',
'v2-3-swap':'v2 · 4. Tap a dealer: the swap unfolds from the row, as the stores\' reckoning does. Pick a good each side, ± amount, worths, Offer.',
'v2-4-uneven':'v2 · 5. Uneven: goodwill as the reckoning\'s last line (+ they owe you).'};
document.querySelectorAll('.pm-cap').forEach(e=>e.remove());
document.body.insertAdjacentHTML('beforeend',`<div class="pm-cap">${caps[id]}</div>`);
}
