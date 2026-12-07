// 30 populous years on the small map at one seed; dumps the record and the pawns' kin to JSON (OUTDIR/line-SEED.json) for line_measure.js.
// usage: node docs/mocks/life-events/linerun.js SEED YEARS OUTDIR
const path=require('path'),fs=require('fs');
const root=path.join(__dirname,'../../..'), outDir=process.argv[4]||'.';
const VB=require(path.join(root,'src/load.js')),Sim=VB.sim;
const seed=+(process.argv[2]||7), years=+(process.argv[3]||30);
const it=VB.gen.generate(seed,{cols:180,rows:130});let r;while(!(r=it.next()).done);
const st=Sim.seed(r.value,seed,'populous'); const t0=st.t; const T=Date.now();
for(let y=1;y<=years;y++){Sim.advance(st,Sim.YEAR);console.error(`y${y} living ${st.living.length} ${((Date.now()-T)/1000).toFixed(0)}s`);
 if(y%5===0||y===years){
 const rec=st.record.filter(e=>typeof e==='object').map(e=>({t:e.t,kind:e.kind,pawn:e.pawn,other:e.other,household:e.household,farm:e.farm,fromFarm:e.fromFarm,text:e.text,reason:e.reason}));
 const pawns=st.pawns.map(p=>({id:p.id,born:p.born,died:p.died,sex:p.sex,father:p.father,mother:p.mother,household:p.household,name:Sim.fullName(p)}));
 const hh=st.households.map(h=>({id:h.id,holder:h.holder,farmstead:h.farmstead}));
 fs.writeFileSync(path.join(outDir,`line-${seed}.json`),JSON.stringify({seed,years:y,t0,YEAR:Sim.YEAR,START:Sim.START,rec,pawns,hh}));}
}
