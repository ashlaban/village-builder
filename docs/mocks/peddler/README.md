# Mock: peddling as a player role (5 December 2026)

Throwaway, not game code (thread "Design peddling as a player role"). The report is `docs/future/peddler/index.html`.

    node docs/mocks/peddler/mock.js info docs/mocks/peddler/info.json        # villages and walking hours (land, winter ice) of seed 7, small
    cd docs/mocks/peddler && python3 peddler_sim.py > results.md              # the model's tables
    cd docs/mocks/peddler && python3 gen_spec.py && node mock.js shots spec.json out   # the shots over the game's own map

- `peddler_sim.py`: the abstract model, standard library only; every assumption is a parameter in `ASSUME`. `results.md` is its output.
- `mock.js`: drives the built page as `tools/shot.js` does, then lays the mock (DOM and SVG) over the canvas; `gen_spec.py` writes what it draws.
