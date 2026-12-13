import json,glob,collections,sys
for f in sorted(glob.glob('/home/user/runs/gh/*/*.json')):
  if f.endswith('.gz'): continue
  r=json.load(open(f)); R=r['rows']; L=R[-1]; fl=r['forgeLog']
  gr=collections.Counter(['shoddy','sound','good','fine','master'][x['grade']] for x in fl if x.get('grade') is not None)
  deals=sum(x['deals'] for x in R); fw=sum(sum(x['fairWorth'].values()) for x in R)
  print(f.split('/')[-1][3:-5].ljust(22),'liv',L['living'],'hh',L['households'],'tools50',L['toolsP50'],'<=w',L['belowWooden'],'iron',L['iron'],'forges',len(fl),dict(gr),'skill@forge50',sorted(x['skill'] for x in fl)[len(fl)//2] if fl else '-','smax',L['smithMax'],'hungry',L['hungry'],'fairs/yr',round(sum(x['fairs'] for x in R)/len(R),1),'deals',deals,'worth',fw,'chain',max(x['maxChain'] for x in R),'starts',L['fairStarts'],'hosts',L['hosts'])
