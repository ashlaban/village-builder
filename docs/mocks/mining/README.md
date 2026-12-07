# Mock: a mining village (5 December 2026)

A throwaway prototype, not game code (thread "Prototype a mining village"): a bergsman village, Järnbo, placed by hand on seed 11
with a farming village beside it for contrast, drawn with the farm art's brushes, and an abstract economic model in Python.
Research, shots and model results are in the project files, `mining-village/`.

    node docs/mocks/mining/mine.js                  # summer shots in img/ (desk and phone); --winter adds the sledges; --tags labels
    python3 docs/mocks/mining/sim.py --out DIR      # the model: results.json and sim.png (needs numpy, matplotlib)

- `mine.js`: the town mock's runner (docs/mocks/town/town.js) with the mining art spliced in after the town art, a `fields` cap per
  village (a bergsman's few fields) and a summer date (`plan.summer`).
- `art.js`: furnace (hytta) with wheel and bellows house, mine pit with windlass, charcoal stacks (burning, being built, opened),
  ore / slag / rock heaps, roasting pit, billet piles, charcoal shed, sledges, stumps.
- `plan.js`: where everything stands, and why.
- `sim.py`: four real seasons a year, labour budgets, furnace water, forest stock, iron for grain at the town.
