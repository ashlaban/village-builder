// Adds the farm name, the told entry and hunger-year marks to line_measure.js output for the mock: node adapt.js chron.json line-SEED.json out.json
// adds the farm's name, the told entry and world marks to a chronicle JSON for the mock
const fs=require('fs');const given0=(n)=>n.split(' ')[0];const [,,cf,df,outf]=process.argv;const c=JSON.parse(fs.readFileSync(cf));const d=JSON.parse(fs.readFileSync(df));
const t=d.rec.find(e=>e.farm===c.farm&&e.text&&/ at ([A-ZÅÄÖ][a-zåäö]+)/.test(e.text));c.farm=t?t.text.match(/ at ([A-ZÅÄÖ][a-zåäö]+)/)[1]:'the farm';
const Y=d.YEAR,T0=d.t0;
// world marks: years with many deaths from hunger in the run (the record's died with hunger causes)
const hungry={};for(const e of d.rec) if(e.kind==='died'&&e.t>=T0&&/hunger|starv|cold|thirst/.test(e.text||'')) {const y=Math.floor((e.t-T0)/Y)+1;hungry[y]=(hungry[y]||0)+1;}
c.world=Object.entries(hungry).filter(([,n])=>n>=3).map(([y])=>({y:+y,icon:'hunger',label:''}));
for(const g of c.gens) g.keep=null;
const m=c.gens[0].name.match(/ (\S+?)(sson|son|sdotter|dotter)$/);
if(m){c.gens.unshift({name:m[1]+' (father of '+given0(c.gens[0].name)+')',remembered:true,spouse:false,held:0,kids:0,keep:'stone'});c.gens.unshift({name:'?',remembered:true,unknown:true,spouse:false,held:0,kids:0});}
c.t0=-10;
const E=c.entryOf||{heir:'the heir',dead:'the holder',y:5};
const given=(n)=>n.split(' ')[0];
c.entry={title:`${given(E.heir)} holds ${c.farm}`,lines:[`Year ${E.y}: ${E.dead} died; ${E.heir} took the seat at the funeral ale.`,`The shares: the farm to ${given(E.heir)}, the others bought out (mocked).`,'Witnessed by 12 men of the village (mocked).'],
 told:`"In the winter after ${given(E.dead)} died, ${given(E.heir)} sat in the high seat at ${c.farm}, and twelve men saw it." (constructed)`};
fs.writeFileSync(outf,JSON.stringify(c));console.log(c.farm,c.world,c.gens.map(g=>g.name));
