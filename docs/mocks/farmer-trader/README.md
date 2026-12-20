# Farmer-trader: one trading party a year

Throwaway model for the thread "Review a two-tier farmer-trader system" (20 Dec 2026). Not game code.

- `party.py`: whether one party a year pays, for a household (tier 1) and a village (tier 2), on the map and off it.
  Run: `python3 docs/mocks/farmer-trader/party.py docs/mocks/fair-merchant > docs/mocks/farmer-trader/results.md`
  It reads the islands of the 7 Dec merchant model (`docs/mocks/fair-merchant/info{3,7,11}.json`).
- `results.md`: its output.
- `places.js`: what each village of a generated island has within reach on the map (shore, woods, deposits, bedrock).
  Run: `node docs/mocks/farmer-trader/places.js 3 7 11 42 > docs/mocks/farmer-trader/places.md`
- `places.md`: its output.
- `marsh.js` -> `marsh.json`: marsh, peat and bog ore within reach of the model's villages.
- `iron.py` -> `iron.md`: iron from the marshes as a good of place (a variant of `party.py`).
  Run from this folder: `python3 iron.py ../fair-merchant > iron.md`
