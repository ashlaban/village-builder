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
 ];
 for(const v of variants.filter(v=>!process.env.ONLY||v.id.startsWith(process.env.ONLY))){ await shoot({id:v.id,draw:v.draw}, v.pre, v.cap); console.log('ok',v.id); }
 await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
