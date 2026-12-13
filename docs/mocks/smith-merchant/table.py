import json,glob,collections,statistics as S
arms=collections.defaultdict(dict)
for f in glob.glob('/home/user/runs/gh/*/*.json'):
  if f.endswith('.gz'): continue
  r=json.load(open(f)); name=f.split('/')[-1][3:-5]; arm,mp,seed=name.rsplit('-',2)
  L=r['rows'][-1]; R=r['rows']
  arms[arm][mp[0]+seed[1:]]=dict(living=L['living'],hh=L['households'],tools=L['toolsP50'],wood=L['belowWooden']/L['households'],iron=L['iron'],smax=L['smithMax'],hungry=L['hungry'],
     forged=sum(v for k,v in L['grades'].items() if k!='unforged'), good=sum(v for k,v in L['grades'].items() if k in('good','fine','masterwork')), shoddy=L['grades'].get('shoddy',0),
     deals=sum(x['deals'] for x in R), fairs=r.get('fairsByYear'), chain=S.mean(x['maxChain'] for x in R[5:]), starts=S.mean(x['fairStarts'] for x in R[5:]))
for arm in sorted(arms):
  d=arms[arm]; ks=sorted(d)
  def rng(k,fmt='{:.2f}'):
    v=[d[s][k] for s in ks]; return fmt.format(min(v))+'..'+fmt.format(max(v))
  print(f"{arm:14s} n={len(ks)} {','.join(ks)}  tools {rng('tools')}  <=wooden {rng('wood')}  smax {rng('smax')}  sets {rng('forged','{:.0f}')} good+ {rng('good','{:.0f}')} shoddy {rng('shoddy','{:.0f}')}  living {rng('living','{:.0f}')} hungry {rng('hungry','{:.0f}')} iron {rng('iron','{:.0f}')} chain {rng('chain','{:.1f}')}")
print()
for k in ['tools','wood','forged','good','shoddy','living','hungry','iron','smax']:
  line=k.ljust(7)
  for arm in ['base','gift','smith','smithgift','smithyear','smithyeargift']:
    d=arms.get(arm,{})
    line+=f" {arm}:"+",".join(f"{s}={d[s][k]:.2f}" if isinstance(d[s][k],float) else f"{s}={d[s][k]}" for s in sorted(d))
  print(line); print()
