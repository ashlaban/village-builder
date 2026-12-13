import json,glob,re,collections,sys
D=collections.defaultdict(dict)
for f in glob.glob('/home/user/runs/gp/gp-*/*.json'):
    d=json.load(open(f)); arm=re.search(r'gp-(\w+?)-(small|medium)-s(\d+)',f); D[arm.group(1)][arm.group(2)[0]+arm.group(3)]=d['rows']
rows=[json.loads(l.split(' ',3)[3]) for l in open('/home/user/runs/gp/e05r1-s42.log')]
D['e05r1']['s42']=rows
cases=sorted(set.intersection(*[set(v) for v in D.values()]))
print('cases',cases)
for arm in ['base','e05r1','e05r3','e1r3']:
    R=[D[arm][c] for c in cases]
    last=[r[-1] for r in R]
    S=lambda k: sum(x[k] for x in last)
    tot=lambda f: sum(f(r) for rr in R for r in rr)
    fairw=tot(lambda r: sum(r['worth'].values())); grainw=tot(lambda r: r['worth'].get('grain',0))
    door=tot(lambda r: sum(r['door'].values()))
    hung=sum(rr[-1]['hungry'] for rr in R)
    pr=[ (r['priceMin'],r['priceMid'],r['priceMax']) for rr in R for r in rr[4:]]
    print(f"{arm:6} living {S('living')} hh {S('households')} hungry(cum) {hung} deals {tot(lambda r:r['deals'])} dealers {tot(lambda r:r['dealers'])} fairworth {fairw} grain {grainw} door {door} grainYears y15 {sum(x['grainYears'] for x in last)/len(last):.2f} price min/mid/max med {sorted(p[0] for p in pr)[len(pr)//2]}/{sorted(p[1] for p in pr)[len(pr)//2]}/{sorted(p[2] for p in pr)[len(pr)//2]}")
