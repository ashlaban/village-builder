# Mock: a fishing village (5 December 2026)

Throwaway, not game code (thread "Prototype a fishing village economy"). A village of five farmer-fishers, Skötvik, placed by hand on
the town mock's island (seed 11, 48 by 34) on the south-east point, its herring camp on the skerry, and the generated farming village
inland; and an abstract model of a household's year.

    node docs/mocks/town/town.js --plan docs/mocks/fishing/plan.js --out <dir>   # the shots, desk and phone, at high summer
    python3 docs/mocks/fishing/econ.py --out <dir>                                # the model's table, econ.json and econ.png

- `plan.js`: where everything stands. `town.js` gained `days` in a plan (a later day of the year, its water open) and `art.js` a net
  rack, a seine and `labelsMore`.
- `econ.py`: one household's year drawn 2,000 times: fields, a cow, the fishing calendar of the research (spawning run, two herring
  camps, home water; the ice seine and seals as a variant), herring luck, salt, the Crown's tenth, herring sold for grain.
- The research, the write-up and the shots: project files `fishing-village/`; write-up https://claude.ai/artifact/CFLkL8iaCjDCiRJPnNVaip
