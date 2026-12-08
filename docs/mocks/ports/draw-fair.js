// Runs inside the page's scope (eval), with `id` set: the fair's panel, opened by a tap on the fair's mark over the green (Kim, 6 Dec).
// Real fair: who is there, the dealers and their goods (Sim.fairSides), worths by Sim.swapTerms. Layout mocked.
{
const me=played(), g=window.__g, sides=Sim.fairSides(st,me)||{mine:[],dealers:[]};
const ids=[];for(let i=0;i<st.agents.length;i++){const a=st.agents[i];if(a&&a.occasion===g.id&&st.pawns[i].alive)ids.push(i);}
const moving=(i)=>{const a=st.agents[i];return Math.hypot(a.x-g.x,a.y-g.y)>80;};
const there=ids.filter(i=>!moving(i)).sort((a,b)=>(b===me)-(a===me)), coming=ids.filter(moving);
const k=occScale(), mx=(g.x-cam.x)*cam.z+app.screen.width/2, my=(g.y-OCC_LIFT-OCC_R*k-cam.y)*cam.z+app.screen.height/2;
const fc=(i,cls='')=>`<span class="pm-face ${cls}">${faceImg(i,'face')}</span>`;
const NEW={salt:'<path d="M4 19h16l-4-7H8z"/><path d="M10 12l2-4 2 4"/>',hide:'<path d="M7 4c3 1.5 7 1.5 10 0l1.5 4-2 2.5.8 8.5c-3.5 1.2-7.1 1.2-10.6 0l.8-8.5-2-2.5z"/>'};
const GI=(x)=>{const m={'dried fish':'fish','salt herring':'fish','salt meat':'meat','cattle/cow':'beast'}[x]; if(m) return goodIcon(m)+(x.startsWith('salt ')?'<i class="pm-salt"></i>':''); if(NEW[x]) return svgIcon(24,24,NEW[x],ICON_STROKE); return goodIcon(x);};
const gd=(x,n,on)=>`<span class="pm-gd${on?' on':''}">${GI(x)}<b>${n}</b></span>`;
const step=(n)=>`<span class="pm-step"><button>${actIcon('minus')}</button><b>${n}</b><button>${actIcon('plus')}</button></span>`;
const hrs=Math.max(1,Math.round((g.end-st.t)/(Sim.DAY/24)));
const left=hrs>=24?`${Math.floor(hrs/24)}d ${hrs%24}h`:`${hrs}h`;
const dealer=sides.dealers[1]||sides.dealers[0];
const mineG=sides.mine[0], theirG=dealer&&dealer.goods[0];
const uneven=id==='f3-uneven', deal=id==='f2-deal'||uneven, onlook=id==='f4-onlooker';
let h=`<style class="pm-mock" style="outline:0">.pm-gd{display:inline-flex;align-items:center;gap:2px;border:1.5px solid #1f2a26;border-radius:14px;padding:2px 7px 2px 4px;background:#fff;font:600 13px var(--body,sans-serif)}.pm-gd svg{width:20px;height:20px}.pm-gd.on{box-shadow:0 0 0 2.5px #2f6b4f}.pm-bal{display:flex;align-items:center;gap:6px;margin:4px 0}.pm-bal i{height:10px;border-radius:5px;display:block}.pm-side{font:700 15px var(--body,sans-serif);min-width:34px;text-align:right}.pm-card h2 .pm-chip{font-size:14px}.pm-faces .pm-face{flex:none}.pm-gd{position:relative}.pm-salt{position:absolute;left:15px;top:0;width:7px;height:7px;border-radius:50%;background:#fff;border:1.5px solid #1f2a26}</style><div class="pm-card pm-mock" style="top:${Math.max(70,my-(deal?480:onlook?220:230))}px;bottom:auto">
<h2>${occasionIcon('gathering')} The fair <span class="pm-chip" style="background:#55605a;margin-left:auto">${actIcon('clock')} ${left}</span>${coming.length?`<span class="pm-chip" style="background:#55605a">${actIcon('walk')} ${coming.length}</span>`:''}</h2>
<div class="pm-row"><span class="pm-faces">${there.slice(0,6).map(i=>fc(i,i===me?'on':'')).join('')}</span>${there.length>6?`<b>+${there.length-6}</b>`:''}</div>`;
if(onlook) h+=`<div class="pm-sep"></div><div class="pm-row" style="opacity:.55"><span class="pm-lbl">${actIcon('offer')}</span><span class="pm-lbl">${goodIcon('sack')||''}</span><span style="font-size:13px">Stand here with a load to swap</span></div>`;
else if(!deal) h+=`<div class="pm-sep"></div><div class="pm-row"><span class="pm-lbl">${actIcon('offer')}</span><span class="pm-faces" style="overflow:hidden">${sides.dealers.slice(0,6).map(d=>fc(d.id)).join('')}</span>${sides.dealers.length>6?`<b>+${sides.dealers.length-6}</b>`:''}</div>`;
else {
  const gives={good:mineG.good,n:uneven?3:1}, wants={good:theirG.good,n:1}, t=Sim.swapTerms(st,me,dealer.id,gives,wants);
  const max=Math.max(t.give,t.get), W=150, r=Math.round(t.residual*10)/10;
  h+=`<div class="pm-sep"></div>
<div class="pm-row"><span class="pm-lbl">${actIcon('offer')}</span><span class="pm-faces" style="overflow:hidden">${sides.dealers.slice(0,6).map(d=>fc(d.id,d.id===dealer.id?'on':'')).join('')}</span></div>
<div class="pm-row">${fc(me)}<span style="display:flex;flex-wrap:wrap;gap:3px">${sides.mine.map(x=>gd(x.good,x.n,x.good===mineG.good)).join('')}</span><span style="margin-left:auto">${step(gives.n)}</span></div>
<div class="pm-row">${fc(dealer.id)}<span style="display:flex;flex-wrap:wrap;gap:3px">${dealer.goods.map(x=>gd(x.good,x.n,x.good===theirG.good)).join('')}</span><span style="margin-left:auto">${step(wants.n)}</span></div>
<div class="pm-sep"></div>
<div class="pm-bal"><span class="pm-lbl">${GI(mineG.good)}</span><span class="pm-side">${t.give.toFixed(1)}</span><i style="width:${W*t.give/max}px;background:#2f6b4f"></i></div>
<div class="pm-bal"><span class="pm-lbl">${GI(theirG.good)}</span><span class="pm-side">${t.get.toFixed(1)}</span><i style="width:${W*t.get/max}px;background:#b88a1b"></i></div>
<div class="pm-buttons">${Math.abs(r)>=0.05?`<span class="pm-chip ${r>0?'g':'y'}" style="margin-right:auto">${r>0?'+':''}${r} ${goodIcon('standing')}</span>`:''}${t.warning?`<span class="pm-chip r">!</span>`:''}<button class="pm-btn go">${actIcon('offer')} Offer</button></div>`;
}
h+=`</div><svg class="pm-mock" style="position:fixed;z-index:100003;left:${mx-9}px;top:${my-34}px;width:18px;height:12px;outline:0"><path d="M0 0 L9 11 L18 0" fill="#f7f0df" stroke="#1f2a26" stroke-width="1.5"/></svg>`;
document.body.insertAdjacentHTML('beforeend',h);
const caps={'f1-fair':'Fair 1. Tap the fair\'s mark: who is there (you ringed), time left, people on the way. Your load lets you deal: the dealers\' faces.',
 'f2-deal':'Fair 2. Tap a dealer: your load and theirs as goods chips. Tap one of each, ± the amount; worth as two bars; Offer.',
 'f3-uneven':'Fair 3. Uneven: the difference is booked as goodwill (chip; + they owe you). Under your floor: a red mark first.',
 'f4-onlooker':'Fair 4. Not dealing (no load, or not at the fair): the same panel, who is there; the swap row greyed.'};
document.body.insertAdjacentHTML('beforeend',`<div class="pm-cap">${caps[id]}</div>`);
}
