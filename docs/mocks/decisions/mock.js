// Three mocks of where the Decisions screen lives, drawn over the real new interface at phone size.
// Run: node docs/mocks/decisions/mock.js OUTDIR (writes a1..c2 .png at phone size). ONLY=b2 renders one; DSF=1 at scale 1.
const root=require('path').join(__dirname,'../../..');
const { builtPage } = require(root+'/tests/lib/page');
const { browserHTML } = require(root+'/tests/lib/browser');
const fs=require('fs'); const { chromium } = require(root+'/node_modules/playwright');
const pixi = fs.readFileSync(root+'/node_modules/pixi.js/dist/pixi.min.js');
const out=process.argv[2];
const HOOK='let st = null,\n';
const html = browserHTML(builtPage({ui2:true}).replace(HOOK,'window.__k={pause:()=>setSpeed(0),goodIcon:(k)=>goodIcon(k),svgIcon:(a,b,c)=>svgIcon(a,b,c,ICON_STROKE)};\n'+HOOK));
if(!html.includes('window.__k')) throw new Error('hook');
const CSS = `
*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
.dm-badge{position:absolute;top:-6px;right:-6px;min-width:20px;height:20px;border-radius:10px;background:#2f6b4f;color:#fff;font:700 13px/20px var(--body,sans-serif);text-align:center;padding:0 5px;border:1.5px solid #f7f0df;z-index:3}
.dm-btn{position:relative;width:52px;height:52px;display:flex;align-items:center;justify-content:center}
.dm-btn svg{width:28px;height:28px}
.dm-panel{position:fixed;z-index:30;background:rgba(247,240,223,.96);border:1.5px solid #1f2a26;border-radius:14px;box-shadow:0 2px 8px rgba(15,22,19,.35);padding:8px 10px 10px;color:#1f2a26;font-family:var(--body,sans-serif);font-size:15px}
.dm-panel h4{margin:8px 2px 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#55605a}
.dm-panel h4:first-child{margin-top:2px}
.dm-row{display:flex;align-items:center;gap:8px;padding:6px 4px;border-top:1px solid rgba(31,42,38,.15)}
.dm-row:first-of-type{border-top:0}
.dm-ic{flex:none;width:36px;height:36px;border-radius:50%;border:1.5px solid #1f2a26;background:#fff;display:flex;align-items:center;justify-content:center}
.dm-ic svg{width:22px;height:22px}
.dm-ic.ready{background:#2f6b4f;color:#fff;border-color:#2f6b4f}
.dm-ic.ready svg{stroke:#fff}
.dm-txt{flex:1;min-width:0}
.dm-txt b{display:block;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dm-pre{display:flex;gap:4px;margin-top:3px}
.dm-pre i{width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center;border:1.5px solid #2f6b4f;background:#2f6b4f}
.dm-pre i svg{width:15px;height:15px;stroke:#fff}
.dm-pre i.no{background:transparent;border:1.5px dashed #a8392b}
.dm-pre i.no svg{stroke:#a8392b}
.dm-go{flex:none;background:#2f6b4f!important;color:#fff!important;border:0;border-radius:10px;padding:8px 12px;font:600 14px var(--body,sans-serif)}
.dm-fold{display:flex;align-items:center;gap:6px;padding:6px 4px 0;color:#55605a;font-size:14px;border-top:1px solid rgba(31,42,38,.15)}
.dm-ptr{position:absolute;width:14px;height:14px;background:rgba(247,240,223,.96);transform:rotate(45deg)}
.dm-pin{position:fixed;z-index:25;width:44px;height:44px;border-radius:50%;background:#fff;border:2px solid #c08a1e;box-shadow:0 2px 6px rgba(15,22,19,.4);display:flex;align-items:center;justify-content:center}
.dm-pin svg{width:26px;height:26px}
.dm-cap{position:fixed;left:8px;right:8px;bottom:64px;z-index:40;background:#1f2a26;color:#f7f0df;border-radius:10px;padding:6px 10px;font:600 14px sans-serif;text-align:center}


.dm-col{position:fixed;left:8px;z-index:28;display:flex;flex-direction:column;align-items:center;gap:8px;width:52px}
.dm-dec{width:52px;height:52px;border-radius:14px;background:#f7f0df;border:1.5px solid #1f2a26;box-shadow:0 2px 8px rgba(15,22,19,.35);display:flex;align-items:center;justify-content:center;position:relative}
.dm-dec svg{width:28px;height:28px}
.dm-dec.on{background:#1f2a26}.dm-dec.on svg{stroke:#f7f0df}
.dm-sep{width:28px;border-top:1.5px solid rgba(31,42,38,.45)}
.dm-al{width:44px;height:44px;border-radius:50%;border:1.5px solid #1f2a26;display:flex;align-items:center;justify-content:center;position:relative;box-shadow:0 2px 6px rgba(15,22,19,.3)}
.dm-al svg{width:24px;height:24px}
.dm-al.a0{background:#dfe9e2}.dm-al.a1{background:#c08a1e}.dm-al.a2{background:#a8392b}.dm-al.a2 svg{stroke:#fff7ec}
.dm-al .n{position:absolute;bottom:-5px;right:-6px;min-width:18px;height:18px;border-radius:9px;background:#1f2a26;color:#f7f0df;font:700 12px/18px sans-serif;text-align:center;padding:0 4px}
.dm-al.new::after{content:'';position:absolute;top:-2px;right:-2px;width:11px;height:11px;border-radius:50%;background:#2f6b4f;border:1.5px solid #f7f0df}
.dm-al.old{opacity:.6}
.dm-al.sel{outline:2.5px solid #1f2a26;outline-offset:2px}
.dm-ywords{position:fixed;z-index:30;background:rgba(247,240,223,.97);border:1.5px solid #1f2a26;border-radius:14px;box-shadow:0 2px 8px rgba(15,22,19,.35);padding:10px 12px;font:15px sans-serif;color:#1f2a26;max-width:250px}
.dm-ywords p{margin:0 0 8px}
.dm-jump{display:inline-flex;gap:6px;align-items:center;border:1.5px solid #1f2a26;border-radius:10px;padding:5px 10px;background:#fff;font:600 14px sans-serif}

.dm-calx{display:flex!important;flex-direction:row!important;align-items:center;gap:10px!important}
.dm-calx .dm-season{display:flex;align-items:center;gap:4px;font:800 17px sans-serif;border-left:1.5px solid rgba(31,42,38,.3);padding-left:10px}
.dm-calx .dm-season svg{width:22px;height:22px}
#u2Alert{display:none!important}
.dm-mid{margin-right:auto}
`;
// the signpost: the Decisions screen's own icon (drawn for the mock)
const POST = '<path d="M12 22V3"/><path d="M12 5h7l2.5 2.5L19 10h-7"/><path d="M12 12H5l-2.5 2.5L5 17h7"/>';
const LIST = (g) => `
<h4>Ready</h4>
<div class="dm-row"><span class="dm-ic ready">${g('holder')}</span><div class="dm-txt"><b>Grant the torp to Erik</b>
<div class="dm-pre"><i>${g('field')}</i><i>${g('timber')}</i><i>${g('people')}</i><i>${g('heir')}</i></div></div><button class="dm-go">Decide</button></div>
<h4>Close</h4>
<div class="dm-row"><span class="dm-ic">${g('married')}</span><div class="dm-txt"><b>Marry and move: Per and Karin</b>
<div class="dm-pre"><i>${g('courting')}</i><i>${g('people')}</i><i class="no">${g('holder')}</i><i class="no">${g('timber')}</i></div></div></div>
<div class="dm-row"><span class="dm-ic">${g('grain')}</span><div class="dm-txt"><b>Give the portion: Sigrid</b>
<div class="dm-pre"><i>${g('people')}</i><i class="no">${g('grain')}</i></div></div></div>
<div class="dm-fold">▸ Later <span class="dm-badge" style="position:static;background:#55605a">2</span></div>`;
(async()=>{
 const b=await chromium.launch();
 const shoot=async(name,fn,cap)=>{
  const page=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:(process.env.DSF?+process.env.DSF:2),isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  page.setDefaultTimeout(90000);
  await page.route('https://village.test/',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route(/https:\/\/(cdn\.jsdelivr\.net|fonts\.)/,r=>/pixi(\.min)?\.js/.test(r.request().url())?r.fulfill({contentType:'application/javascript',body:pixi}):r.fulfill({contentType:'text/css',body:''}));
  await page.goto('https://village.test/#pt7');
  await page.waitForSelector('#choose:not([hidden])');
  await page.locator('button',{hasText:'Play as'}).first().click();
  await page.waitForFunction(()=>!document.getElementById('u2').hidden && document.querySelector('#u2Alert .u2-yline'));
  await page.waitForTimeout(1500);
  await fn(page);
  await page.waitForTimeout(1500);
  await page.evaluate(()=>__k.pause());
  await page.evaluate(([css,post,list,cap])=>{
   const st=document.createElement('style'); st.textContent=css; document.head.appendChild(st);
   const g=(k)=>__k.goodIcon(k), P=__k.svgIcon(24,24,post);
   window.__dm={g,P,list:list};
   if(cap){const c=document.createElement('div');c.className='dm-cap';c.textContent=cap;document.body.appendChild(c);}
  },[CSS,POST,'',cap]);
  await page.evaluate('('+name.draw+')()');
  await page.waitForTimeout(1200);
  if(name.id.startsWith('b2')) console.log(await page.evaluate(()=>document.elementsFromPoint(195,500).map(e=>e.tagName+'#'+e.id+'.'+e.className).join(' | ')));
  await page.screenshot({path:`${out}/${name.id}.png`});
  await page.close();
 };
 const L = LIST.toString();
 const COLSRC0 = 'const COL=(on,sel)=>{const {g,P}=__dm;const f=document.getElementById(\'u2Face\').getBoundingClientRect();\n   const c=document.createElement(\'div\');c.className=\'dm-col\';c.style.top=(f.bottom+10)+\'px\';\n   const A=[[\'child\',\'a0\',\'\',\'new\'],[\'cold\',\'a1\',\'2\',\'\'],[\'grain\',\'a0\',\'3\',\'\'],[\'married\',\'a0\',\'\',\'old\']];\n   c.innerHTML=\'<div class="dm-dec\'+(on?\' on\':\'\')+\'">\'+P.replace(\'<svg\',\'<svg \')+\'<span class="dm-badge">1</span></div><div class="dm-sep"></div>\'+\n     A.map(([k,l,n,x],i)=>\'<div class="dm-al \'+l+\' \'+x+(sel===i?\' sel\':\'\')+\'">\'+g(k)+(n?\'<span class="n">\'+n+\'</span>\':\'\')+\'</div>\').join(\'\');\n   document.querySelector(\'#u2\').appendChild(c);return c;};';
 const variants=[
  {id:'a1-topbar-closed', cap:'A. A Decisions button in the top bar, with the count', pre:async()=>{}, draw:`()=>{const {g,P}=__dm;
   const b=document.createElement('button');b.className='u2-corner dm-btn';b.innerHTML=P+'<span class="dm-badge">3</span>';
   document.getElementById('u2Speed').before(b);}`},
  {id:'a2-topbar-open', cap:'A. Tapped: the list unfolds under the bar', pre:async()=>{}, draw:`()=>{const {g,P}=__dm; const LIST=${L};
   const b=document.createElement('button');b.className='u2-corner dm-btn on';b.innerHTML=P+'<span class="dm-badge">3</span>';
   document.getElementById('u2Speed').before(b);
   const r=b.getBoundingClientRect();
   const p=document.createElement('div');p.className='dm-panel';p.style.cssText='left:8px;right:8px;top:'+(r.bottom+10)+'px';
   p.innerHTML='<span class="dm-ptr" style="top:-8px;left:'+(r.left+r.width/2-15)+'px;border-left:1.5px solid #1f2a26;border-top:1.5px solid #1f2a26"></span>'+LIST(g);
   document.body.appendChild(p);}`},
  {id:'b1-pawn-closed', cap:'B. A count on your portrait', pre:async()=>{}, draw:`()=>{
   const f=document.getElementById('u2Face').getBoundingClientRect();document.body.insertAdjacentHTML('beforeend','<span class="dm-badge" style="position:fixed;z-index:30;top:'+(f.top-6)+'px;left:'+(f.right-14)+'px;right:auto">3</span>');}`},
  {id:'b2-pawn-open', cap:'B. A Decisions tab in your pawn panel', pre:async(page)=>{await page.mouse.click(33,92);await page.waitForTimeout(800);}, draw:`()=>{const {g,P}=__dm; const LIST=${L};
   const nav=document.querySelector('#u2Facep .u2-ftabs');
   nav.querySelectorAll('[aria-selected]').forEach(t=>t.setAttribute('aria-selected','false'));
   const t=document.createElement('button');t.className='u2-ftab';t.setAttribute('role','tab');t.setAttribute('aria-selected','true');t.style.position='relative';
   t.innerHTML=P+'<span class="dm-badge" style="top:-4px;right:-2px">3</span>';nav.appendChild(t);
   const body=document.querySelector('#u2Facep .u2-fbody');body.innerHTML='<div style="font-size:15px">'+LIST(g)+'</div>';
   const st=document.createElement('style');st.textContent='*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}#u2Facep{background:rgba(247,240,223,.97)}#u2Facep .dm-row{padding:6px 0}#u2Facep h4{margin:8px 0 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#55605a}';document.head.appendChild(st);}`},
  {id:'c1-home-closed', cap:'C. A signpost on your home on the map', pre:async()=>{}, draw:`()=>{const {g,P}=__dm;
   const pin=document.createElement('div');pin.className='dm-pin';pin.style.cssText='left:206px;top:416px';pin.innerHTML=P+'<span class="dm-badge">3</span>';document.body.appendChild(pin);}`},
  {id:'c2-home-open', cap:'C. Tapped: the list opens over your home', pre:async()=>{}, draw:`()=>{const {g,P}=__dm; const LIST=${L};
   const pin=document.createElement('div');pin.className='dm-pin';pin.style.cssText='left:206px;top:416px;background:#c08a1e';pin.innerHTML=P.replace('<svg','<svg style="stroke:#fff"')+'<span class="dm-badge">3</span>';document.body.appendChild(pin);
   const p=document.createElement('div');p.className='dm-panel';p.style.cssText='left:8px;right:8px;bottom:'+(844-404)+'px';
   p.innerHTML=LIST(g)+'<span class="dm-ptr" style="bottom:-8px;left:221px;border-right:1.5px solid #1f2a26;border-bottom:1.5px solid #1f2a26"></span>';
   document.body.appendChild(p);}`},
  {id:'d1-column-closed', cap:'D. Left column: Decisions on top, alerts below', pre:async()=>{}, draw:`()=>{COLDEF; COL(false,-1);}`},
  {id:'d2-column-decisions', cap:'D. Tapped Decisions: the list unfolds beside it', pre:async()=>{}, draw:`()=>{COLDEF; const {g}=__dm; const LIST=LISTDEF;
   const c=COL(true,-1); const b=c.firstChild.getBoundingClientRect();
   const p=document.createElement('div');p.className='dm-panel';p.style.cssText='left:'+(b.right+12)+'px;right:8px;top:'+(b.top-4)+'px';
   p.innerHTML='<span class="dm-ptr" style="left:-8px;top:'+(b.height/2-3)+'px;border-left:1.5px solid #1f2a26;border-bottom:1.5px solid #1f2a26"></span>'+LIST(g);
   document.body.appendChild(p);}`},
  {id:'d3-column-alert', cap:'D. Tapped an alert: its words and Jump', pre:async()=>{}, draw:`()=>{COLDEF; const {g}=__dm;
   const c=COL(false,0); const a=c.children[2].getBoundingClientRect();
   const p=document.createElement('div');p.className='dm-ywords';p.style.cssText='left:'+(a.right+14)+'px;top:'+(a.top-6)+'px';
   p.innerHTML='<span class="dm-ptr" style="left:-8px;top:18px;border-left:1.5px solid #1f2a26;border-bottom:1.5px solid #1f2a26"></span><p>A son, Olof, born to Per and Karin.</p><span class="dm-jump">◎ Jump</span>';
   document.body.appendChild(p);}`},
  {id:'e1-top-decisions', cap:'E1. No bar: season in the calendar, Decisions in the top row', pre:async()=>{}, draw:`()=>{COLDEF; TOPDEF
   const b=document.createElement('button');b.className='u2-corner dm-btn dm-mid';b.innerHTML=P+'<span class=\"dm-badge\">1</span>';
   cal.style.marginRight='0'; cal.after(b); COL(false,-1,true);}`},
  {id:'e2-bottom-decisions', cap:'E2. No bar: Decisions at the bottom, in thumb reach', pre:async()=>{}, draw:`()=>{COLDEF; TOPDEF
   cal.style.marginRight='auto'; const bot=document.getElementById('u2Bottom'); const r=bot.getBoundingClientRect();
   const b=document.createElement('button');b.className='u2-corner dm-btn';b.style.cssText='position:fixed;z-index:30;left:'+(195-26)+'px;top:'+(r.bottom-52)+'px';
   b.innerHTML=P+'<span class=\"dm-badge\">1</span>'; document.getElementById('u2').appendChild(b); COL(false,-1,true);}`},
  {id:'e3-many-alerts', cap:'E3. Many alerts: the older ones overlap', pre:async()=>{}, draw:`()=>{TOPDEF
   const b=document.createElement('button');b.className='u2-corner dm-btn dm-mid';b.innerHTML=P+'<span class=\"dm-badge\">1</span>';
   cal.style.marginRight='0'; cal.after(b);
   const f=document.getElementById('u2Face').getBoundingClientRect();
   const c=document.createElement('div');c.className='dm-col';c.style.top=(f.bottom+10)+'px';c.style.gap='0';
   const A=[['child','a0','','new'],['cold','a1','2',''],['hunger','a2','!',''],['grain','a0','3',''],['married','a0','',''],['wood','a1','',''],['beast','a0','',''],['people','a0','',''],['hay','a0','','']];
   c.innerHTML=A.map(([k,l,n,x],i)=>'<div class=\"dm-al '+l+' '+x+'\" style=\"margin-top:'+(i===0?0:i<4?8:-30)+'px;z-index:'+(20-i)+(i>=4?';opacity:'+(1-(i-3)*0.1):'')+'\">'+g(k)+(n?'<span class=\"n\">'+n+'</span>':'')+'</div>').join('')+'<span style=\"margin-top:6px;font:700 12px sans-serif;background:#1f2a26;color:#f7f0df;border-radius:9px;padding:1px 6px\">+5</span>';
   document.querySelector('#u2').appendChild(c);}`},
 ];
 const TOPSRC = 'const {g,P}=__dm; const cal=document.getElementById(\'u2Cal\'); const yl=document.querySelector(\'#u2Alert .u2-yline\');\n   cal.classList.add(\'dm-calx\'); const inner=cal.innerHTML; cal.innerHTML=\'<div style=\\"display:flex;flex-direction:column;gap:4px\\">\'+inner+\'</div><span class=\\"dm-season\\">\'+(yl?yl.innerHTML:\'8\')+\'</span>\';';
 const COLSRC = COLSRC0.replace("const COL=(on,sel)=>{","const COL=(on,sel,noDec)=>{").replace("c.innerHTML='<div class=\"dm-dec'","c.innerHTML=(noDec?'':'<div class=\"dm-dec'").replace("<div class=\"dm-sep\"></div>'+","<div class=\"dm-sep\"></div>')+");
 for(const v of variants.map(v=>({...v,draw:v.draw.replace('COLDEF',COLSRC).replace('LISTDEF',L).replace('TOPDEF',TOPSRC)})).filter(v=>!process.env.ONLY||v.id.startsWith(process.env.ONLY))){ await shoot({id:v.id,draw:v.draw}, v.pre, v.cap); console.log('ok',v.id); }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
