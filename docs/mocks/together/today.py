"""Today's game, measured: the balance accounts of the Together run (populous, 20 game years, 4 small and 4 medium islands).
python3 today.py 'GLOB of accounts-*.json' OUT.json  -> per island, the means of game years 16-20 and run totals."""
import glob, json, sys
import numpy as np
def tot(x):
    if isinstance(x, dict): return sum(tot(v) for v in x.values())
    return x if isinstance(x, (int, float)) else 0
def line(g, good, side, reason):
    return g.get(good, {}).get('lines', {}).get(side, {}).get(reason, 0) if good in g else 0
out = {}
for f in sorted(glob.glob(sys.argv[1])):
    d = json.load(open(f)); ys = d['years']; name = f.split('/')[-1].replace('accounts-', '').replace('.json', '')
    if not name.startswith('medium'): name = 'small-' + name
    last = [y for y in ys if y['year'] >= 16]
    m = lambda fn: float(np.mean([fn(y) for y in last]))
    def prod(y, k): return tot(y['food']['all']['lines']['produced'].get(k, 0))
    def allprod(y): return tot(y['food']['all']['lines']['produced'])
    run = d['goods']
    rl = lambda good, side, reason: run.get(good, {}).get('lines', {}).get(side, {}).get(reason, 0)
    out[name] = dict(
        living=ys[-1]['people']['living'][1], living0=ys[0]['people']['living'][0], households=ys[-1]['spread']['households'],
        growth=m(lambda y: y['people']['growth']), pon50=m(lambda y: y['spread']['producedOverNeed']['p50']),
        under1=m(lambda y: y['spread']['producedOverNeed']['under1']), need_hh=m(lambda y: y['spread']['need'] / y['spread']['households']),
        idle={s: m(lambda y: y['labour'][s]['idle']) for s in ('spring', 'summer', 'autumn', 'winter')},
        fish_share=m(lambda y: prod(y, 'fish') / max(1, allprod(y))),
        salt_boiled=m(lambda y: line(y['goods'], 'salt', 'in', 'saltboil')), salt_fair=m(lambda y: line(y['goods'], 'salt', 'in', 'fair')),
        salt_used=m(lambda y: line(y['goods'], 'salt', 'out', 'salting')), salt_held=ys[-1]['goods'].get('salt', {}).get('closing', 0),
        iron_smelted_run=rl('iron', 'in', 'smelt'), iron_mended_run=rl('iron', 'out', 'mendtools'), bog_dug_run=rl('bogOre', 'in', 'dig'),
        wood_burn_hh=m(lambda y: line(y['goods'], 'wood', 'out', 'burn') / y['spread']['households']),
        wood_sold=m(lambda y: line(y['goods'], 'wood', 'out', 'sale')), salt_herring=m(lambda y: line(y['goods'], 'salt herring', 'in', 'salting')),
        deaths_starv=sum(y['people']['deaths'].get('starvation', 0) for y in ys), deaths_cold=sum(y['people']['deaths'].get('cold', 0) for y in ys),
        series=dict(living=[y['people']['living'][1] for y in ys], salt_boiled=[line(y['goods'], 'salt', 'in', 'saltboil') for y in ys],
                    salt_held=[y['goods'].get('salt', {}).get('closing', 0) for y in ys]))
json.dump(out, open(sys.argv[2], 'w'), indent=1)
for k, v in out.items():
    print(k, {a: (round(b, 3) if isinstance(b, float) else b) for a, b in v.items() if a not in ('series',)})
