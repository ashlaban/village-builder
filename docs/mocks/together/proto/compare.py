"""Compare the prototype runs (run.js outputs): python3 compare.py DIR [DIR ...]  -> a table and compare.json beside the first DIR."""
import glob, json, os, sys
rows = []
for d in sys.argv[1:]:
    for f in sorted(glob.glob(os.path.join(d, "**", "*.json"), recursive=True)):
        if f.endswith("compare.json"): continue
        r = json.load(open(f)); R = r["rows"]
        live = [x["living"] for x in R]
        peak, drop = 0, 0.0
        for v in live:
            peak = max(peak, v); drop = max(drop, (peak - v) / peak if peak else 0)
        deaths = sum(sum(x["deaths"].values()) for x in R) or 1
        last5 = R[-5:]
        rows.append(dict(file=os.path.basename(f), scenario=r["scenario"], seed=r["seed"], map=r["map"], years=r["years"],
                         arm=("boat" if r.get("boatwood") else "iron" if r.get("irongift") else "main"),
                         living=live[-1], peak=max(live), worst_drop=round(drop, 3), cold=sum(x["cold"] for x in R),
                         cold_share=round(sum(x["cold"] for x in R) / deaths, 3), starvation=sum(x["starvation"] for x in R),
                         unmet=sum(x["unmet"] for x in R), boat_trips=sum(x["boatTrips"] for x in R), boat_units=round(sum(x["unitsByBoat"] for x in R)),
                         sold_on_foot=sum(x["soldOnFoot"] for x in R), tools=R[-1].get("toolsP50"),
                         hungry5=round(sum(x.get("hungryDays", 0) for x in last5) / len(last5), 1),
                         grain5=round(sum(x.get("grain", 0) for x in last5) / len(last5), 1), households=R[-1]["households"]))
keys = ["scenario", "map", "seed", "arm", "living", "peak", "worst_drop", "cold", "cold_share", "starvation", "unmet", "boat_trips", "boat_units", "sold_on_foot", "tools", "hungry5", "grain5"]
print("\t".join(keys))
for r in sorted(rows, key=lambda r: (r["scenario"], r["map"], r["seed"], r["arm"])):
    print("\t".join(str(r[k]) for k in keys))
json.dump(rows, open(os.path.join(sys.argv[1], "compare.json"), "w"), indent=1)
