import json,glob,statistics as S
rows={}
for f in glob.glob(''+(__import__('sys').argv[1] if len(__import__('sys').argv)>1 else 'runs')+'/*/sm-*.json'):
  r=json.load(open(f))
  if 'fairsByYear' not in r: continue
  name=f.split('/')[-1][3:-5]; arm,mp,seed=name.rsplit('-',2)
  if arm not in('base','spread'): continue
  fy=r['fairsByYear']; ys=[y for y in fy if 4<=int(y)<=15]
  R=r['rows']
  rows[(arm,mp[0]+seed[1:])]=dict(fairs=S.mean(fy[y]['fairs'] for y in ys), dealers=S.mean(fy[y]['dealers'] for y in ys), deals=S.mean(fy[y]['deals'] for y in ys), worth=S.mean(fy[y]['worth'] for y in ys), chain=S.mean(x['maxChain'] for x in R[4:]), starts=S.mean(x['fairStarts'] for x in R[4:]), hosts=S.mean(x['hosts'] for x in R[4:]), hungry=R[-1]['hungry'], living=R[-1]['living'])
seeds=sorted({k[1] for k in rows})
print('seed  ' + '  '.join(f'{m:>15s}' for m in ['fairs','dealers','deals','worth','chain','start days','living','hungry']))
for s in seeds:
  b=rows.get(('base',s)); p=rows.get(('spread',s))
  if not b or not p: print(s,'missing'); continue
  print(s.ljust(5), '  '.join(f"{b[k]:7.1f}->{p[k]:<7.1f}" for k in ['fairs','dealers','deals','worth','chain','starts','living','hungry']))
tot=lambda arm,k: sum(rows[(arm,s)][k] for s in seeds if ('base',s) in rows and ('spread',s) in rows)
for k in ['dealers','deals','worth','living','hungry']: print(k, round(tot('base',k)), round(tot('spread',k)), f"{100*(tot('spread',k)/tot('base',k)-1):+.0f}%")
