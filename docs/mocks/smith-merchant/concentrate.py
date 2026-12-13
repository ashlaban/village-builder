# What one smith a village / district / island would become, fed the smithing hours the run's households worked themselves
# (pawn.hours, last 3 game years), by the game's skill rule (sim/skills: half 400 h, fade 0.1/yr, aptitude 0.75-1.25) and grade odds.
import json,sys
ODDS={'n':[60,35,5,0,0],'p':[15,45,33,6,1],'m':[2,23,50,20,5]}
LIFE=[0.7,1,1.1,1.25,1.5]; WORK=[0.85,1,1.05,1.12,1.25]
def odds(s):
  s=max(0,min(1,s))
  if s<=0.5: return [(ODDS['n'][g]+(ODDS['p'][g]-ODDS['n'][g])*2*s)/100 for g in range(5)]
  return [(ODDS['p'][g]+(ODDS['m'][g]-ODDS['p'][g])*(2*s-1))/100 for g in range(5)]
def ss(H,apt=1.0,years=25):
  L=0
  for y in range(years):
    L=1-(1-L)*0.5**(H*apt/400); L*=0.9
  return L
def mean(s,row): return sum(o*r for o,r in zip(odds(s),row))
for f in sys.argv[1:]:
  for r in json.load(open(f)):
    print(r['save'])
    for scope in ['village','district','island']:
      H=r['hoursBy'][scope]  # list of yearly smithing hours per unit
      if not H: continue
      sk=[ss(h) for h in H]
      import statistics as S
      print(f"  {scope:8s} n={len(H):3d} hours/yr p50={S.median(H):6.0f} max={max(H):6.0f}  skill p50={S.median(sk):.2f} max={max(sk):.2f}  life x{S.median([mean(s,LIFE) for s in sk]):.2f} work x{S.median([mean(s,WORK) for s in sk]):.2f}  shoddy {S.median([odds(s)[0] for s in sk])*100:.0f}%")
