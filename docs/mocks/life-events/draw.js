// Runs in the page: new Function('id','chron', this). Draws one mock over the paused ui2 page.
const K=window.__k, st=K.st(), g=(k)=>K.goodIcon(k), ic=(p)=>K.svgIcon(24,24,p);
// icons drawn for the mock (the game has none of these yet)
const BOOK=ic('<path d="M4 5c3-1 6-1 8 1v14c-2-2-5-2-8-1z"/><path d="M20 5c-3-1-6-1-8 1v14c2-2 5-2 8-1z"/>');
const ARROW=ic('<path d="M4 12h15"/><path d="M14 7l5 5-5 5"/>');
const CROSS=ic('<path d="M12 3v18"/><path d="M7 8h10"/>');
const SEASON=ic('<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>');
const STONE=ic('<path d="M7 21V8a5 5 0 0 1 10 0v13z"/><path d="M4 21h16"/>');
const PAUSE=ic('<path d="M9 6v12M15 6v12"/>');
const me=K.played(), P=st.pawns[me], hh=st.households[P.household];
const mem=hh.members.map(i=>st.pawns[i]).filter(p=>p.died===null);
const spouse=mem.find(p=>p.id!==me && p.age>=16 && Math.abs(p.age-P.age)<15 && p.sex!==P.sex) || mem.find(p=>p.id!==me);
const kids=mem.filter(p=>p.id!==me && p!==spouse).sort((a,b)=>b.age-a.age);
const others=st.living.map(i=>st.pawns[i]).filter(p=>p.household!==P.household);
const pick=(f)=>others.find(f)||others[0];
const face=(p)=>K.faceImg(p.id,'face');
const given=(p)=>p.given;
const fn=(p,cls='',lab='')=>`<div class="le-face ${cls}">${face(p)}${lab?`<span>${lab}</span>`:''}</div>`;
const chip=(icon,n,cls='')=>`<span class="le-chip ${cls}">${icon}${n}</span>`;
const add=(h)=>document.body.insertAdjacentHTML('beforeend',h);
const cap=(t)=>add(`<div class="le-cap">${t}</div>`);
const scrim=()=>add(`<div class="le-scrim"></div><div class="le-pause">${PAUSE.replace('<svg','<svg style="width:14px;height:14px;stroke:#f7f0df"')} Paused</div>`);
const card=(o)=>{scrim();add(`<div class="le-card" style="top:${o.top||170}px"><span class="le-kind ${o.grief?'grief':''}">${o.kind}</span>
 <div class="le-faces">${o.faces}</div><div class="le-title">${o.title}</div>
 <div class="le-when">${SEASON}${o.when}</div><div class="le-chips">${o.chips.join('')}</div>
 ${o.why?`<div class="le-why open">${o.why}</div>`:`<div class="le-why">▸ ${o.more||'more'}</div>`}
 <div class="le-foot"><span class="le-book">${BOOK}</span><button class="le-ok">OK</button></div></div>`);};
const kid=kids[0]||pick(p=>p.age<10), kid2=kids[1]||pick(p=>p.age<14&&p.id!==kid.id);
const bride=pick(p=>p.sex!==kid.sex&&p.age>15&&p.age<30)||pick(p=>p.age>15);
const elder=pick(p=>p.age>55)||pick(p=>p.age>40);
if(id==='e1-birth'){
 const baby=others.slice().sort((a,b)=>a.age-b.age)[0];
 card({kind:g('child'),top:200,faces:fn(spouse.sex==='f'?spouse:P,'small')+fn(baby,'new','')+fn(spouse.sex==='f'?P:spouse,'small'),
  title:`A ${baby.sex==='m'?'son':'daughter'}: ${given(baby)}`,when:'Spring II · year 4',
  chips:[chip(g('heir'),'3rd','mock'),chip(g('people'),mem.length+1),chip(`${face(pick(p=>p.age>30))}${face(pick(p=>p.age>25&&p.sex==='f'))}`,'','mock')],
  more:'godparents, the christening ale'});
 cap('E1. A child born to you: small card, the child in the middle');
}
if(id==='e2-wedding'||id==='e2b-wedding-why'){
 const open=id==='e2b-wedding-why';
 card({kind:g('married'),top:open?120:180,faces:fn(kid,'',given(kid))+`<span class="le-join">${g('married')}</span>`+fn(bride,'',given(bride)),
  title:`${given(kid)} weds ${given(bride)}`,when:'Autumn I · year 9',
  chips:[chip(g('holder'),'Åsby','mock'),chip(g('ale'),'−8','neg mock'),chip(g('people'),'24','mock'),chip(g('standing'),'+3','mock')],
  why:open?`<p>${given(bride)} comes to Åsby. ${given(kid)} is next to hold it.</p><p>Two days of feasting: 24 guests, 8 casks of ale.</p><p>Her portion: 2 cows, a chest. His morning gift: a heifer.</p><p class="q">"To honour and to housewife, to half the bed, to lock and keys."</p>`:null,more:'who moves, the feast, the gifts'});
 cap(open?'E2b. A tap on ▸ unfolds the words (text only after a click)':'E2. A wedding in the line: both faces, what it cost and brought');
}
if(id==='e3-move'){
 card({kind:ARROW.replace('<svg','<svg style="stroke:#fff"'),top:190,faces:fn(kid2,'',given(kid2)),
  title:`${given(kid2)} moves out`,when:'Spring I · year 14',
  chips:[chip(g('holder'),'Åsby','mock'),chip(ARROW,''),chip(g('field'),'Erikstorp','mock'),chip(g('grain'),'−6','neg mock'),chip(g('beast'),'−1','neg mock')],
  more:'the torp, the portion, the days owed'});
 cap('E3. A child leaves to its own place: from → to, what it took');
}
if(id==='e4-death'){
 card({kind:g('grieving'),grief:true,top:190,faces:fn(spouse,'dead',`${Math.round(spouse.age)} winters`),
  title:`${given(spouse)} has died`,when:'Winter II · year 11',
  chips:[chip(g('health'),'fever','mock'),chip(g('mood'),'−20','neg mock'),chip(g('ale'),'−5','neg mock'),chip(CROSS,'','mock')],
  more:'the burial, the funeral ale, who mourns'});
 cap('E4. A death in your household: grey face, cause, the grief and the ale');
}
if(id==='e5-succession'){
 const al=document.querySelector('#u2Alert');const r=al?al.getBoundingClientRect():{left:150,bottom:56,width:60};
 add(`<div class="le-note" style="top:${r.bottom+10}px"><span class="le-ptr" style="left:${Math.max(16,r.left+r.width/2-20)}px"></span>
  <div style="display:flex;align-items:center;justify-content:center;gap:8px">${fn(P,'dead',given(P))}<span class="le-join">${ARROW}</span>${fn(kid,'new',given(kid))}</div>
  <div class="le-title" style="text-align:center">You are ${given(kid)} now</div>
  <div class="le-chips">${chip(g('holder'),'Åsby','mock')}${chip(g('heir'),given(kid2),'mock')}${chip(g('people'),mem.length-1)}</div>
  <div class="le-why">▸ the arvöl, the shares, who stands after you</div></div>`);
 cap('E5. Your death: the line\'s notice as today (no pause, no choice), richer');
}
// ---- the chronicle ----
const C = chron || {farm:'Åsby',now:30,gens:[]};
const faces=[elder,pick(p=>p.age>45&&p.id!==elder.id),P,kid,kid2];
const span=(G)=>G.remembered?'before the start: remembered by name':`year ${G.from} – ${G.to===null?'now':'year '+G.to}`;
const evs=(G)=>[
 G.held?`<i class="hi">${g('holder')}${G.held}</i>`:'',
 G.kids?`<i>${g('child')}${G.kids}</i>`:'', G.young?`<i class="lo">${g('grieving')}${G.young}</i>`:'',
 G.wed?`<i>${g('married')}${G.wed}</i>`:'', G.moved?`<i>${ARROW}${G.moved}</i>`:'', G.hunger?`<i class="lo">${g('hunger')}</i>`:''].join('');
function chronicle(tab){
 add(`<div class="ch"><div class="ch-head">${BOOK}<b>${C.farm}</b><div class="ch-tabs"><span class="${tab==='ladder'?'on':''}">${g('people')}</span><span class="${tab==='strip'?'on':''}">${SEASON}</span></div></div><div class="ch-body" id="chb"></div></div>`);
 return document.getElementById('chb');
}
if(id==='c1-chronicle-ladder'||id==='c4-chronicle-fading'){
 const fade=id==='c4-chronicle-fading';
 const b=chronicle('ladder');
 b.innerHTML='<div class="ch-rail"></div>'+C.gens.map((G,i)=>{
  const f=faces[i%faces.length], sp=G.spouse?faces[(i+3)%faces.length]:null;
  const faded=fade && C.gens.length-1-i>=3 && !G.keep;
  if(G.remembered&&!fade&&G.unknown) return '';
  return `<div class="ch-gen ${G.to!==null?'dead':''} ${G.to===null?'now':''} ${faded?'faded':''}"><div class="ch-faces">${K.faceImg(f.id,'face')}${sp?K.faceImg(sp.id,'face').replace('<img','<img class="sp"'):''}</div>
  <div class="ch-txt"><div class="ch-name" style="${G.remembered?'font-style:italic':''}">${faded||G.unknown?'?':G.name}</div><div class="ch-yrs">${SEASON}${span(G)}${G.age?` · ${G.age} winters`:''}</div><div class="ch-ev">${evs(G)}</div>
  ${fade&&G.keep?`<div class="ch-keep">${G.keep==='stone'?STONE:CROSS}${G.keep==='stone'?'stone at the green':'gift to the church'}</div>`:''}</div></div>`;}).join('');
 if(!fade){ const L=C.lanes[C.lanes.length-1]; const W={birth:'born',child_death:'died young',grown_child_death:'died',spouse_death:'died',own_marriage:'married',child_marriage:'married',child_moves_out:'moved out',child_leaves_service:'into service',child_other_move:'moved'};
  b.insertAdjacentHTML('beforeend','<div style="margin:2px 0 0 64px;font-size:13.5px">'+[{y:L.heldFrom,k:'holder',who:C.gens[C.gens.length-1].name,kind:'holds'}].concat(L.ev).map(e=>`<div style="display:flex;gap:6px;align-items:center;padding:3px 0;border-top:1px solid rgba(31,42,38,.1)"><span style="width:44px;color:#55605a;font-size:12px">year ${Math.floor(e.y)}</span><span style="width:20px;height:20px;display:inline-flex">${e.k==='moved'?ARROW:g(e.k)}</span><span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${e.who.split(' ')[0]} <span style="color:#55605a">${e.kind==='holds'?'holds':W[e.kind]||''}</span></span></div>`).join('')+'</div>'); }
 cap(fade?'C4 (idea). Memory fades after 3 generations unless something keeps it':'C1. The chronicle as a ladder of the line\'s holders, newest at the foot');
}
if(id==='c2-chronicle-strip'){
 const b=chronicle('strip'); const W=b.clientWidth-16, x0=40, yrs=[C.t0,C.now], X=(y)=>x0+(y-yrs[0])/(yrs[1]-yrs[0])*(W-x0);
 let h='<div class="st-axis">'; for(let y=Math.ceil(yrs[0]/10)*10;y<=yrs[1];y+=10) h+=`<span style="left:${X(y)}px">${y}</span>`; h+='</div>';
 h+=`<div class="st-lane" style="height:24px">${(C.world||[]).map(w=>`<span class="st-world" style="left:${X(w.y)}px">${g(w.icon)}${w.label||''}</span>`).join('')}</div>`;
 C.lanes.forEach((L,i)=>{
  const f=faces[i%faces.length];
  h+=`<div class="st-lane">${K.faceImg(f.id,'face')}<span class="st-life" style="left:${X(Math.max(yrs[0],L.from))}px;width:${X(L.to===null?yrs[1]:L.to)-X(Math.max(yrs[0],L.from))}px"></span>`+
   (L.heldFrom!=null?`<span class="st-held" style="left:${X(L.heldFrom)}px;width:${X(L.heldTo===null?yrs[1]:L.heldTo)-X(L.heldFrom)}px"></span>`:'')+
   L.ev.map(e=>`<span class="st-tick ${e.big?'big':''}" style="left:${X(e.y)}px">${e.k==='moved'?ARROW:g(e.k)}</span>`).join('')+'</div>';
 });
 h+=`<div class="st-now" style="left:${X(yrs[1])+8}px"></div>`;
 b.innerHTML=h;
 cap('C2. The chronicle as a strip: one lane a life, green while holding, years across');
}
if(id==='c3-chronicle-entry'){
 const b=chronicle('ladder');
 b.innerHTML='<div class="ch-rail"></div>'+C.gens.map((G,i)=>`<div class="ch-gen ${G.to===null?'now':'dead'}"><div class="ch-faces">${K.faceImg(faces[i%faces.length].id,'face')}</div><div class="ch-txt"><div class="ch-name">${G.name}</div><div class="ch-yrs">${SEASON}${span(G)}</div><div class="ch-ev">${evs(G)}</div></div></div>`).join('');
 const E=C.entry;
 add(`<div class="le-note" style="top:300px;left:20px;right:20px;font-size:14.5px;line-height:1.4"><div style="display:flex;gap:8px;align-items:center;margin-bottom:4px"><span class="le-book" style="width:34px;height:34px">${g('holder')}</span><b style="font-size:16px">${E.title}</b></div>
 ${E.lines.map(l=>`<p style="margin:4px 0">${l}</p>`).join('')}<p class="q" style="margin:6px 0 0;font-style:italic;color:#3d4a44">${E.told}</p></div>`);
 cap('C3. A tap on a row: the entry told as it would be remembered');
}
