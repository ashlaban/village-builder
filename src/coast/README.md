# The finer coast (a trial)

Kim, 25 December 2026: a part kept well apart from the game, to be tried on one map and easy to delete.

In Play a Scenario, set **Coast** to **Natural (trial)**; or in the archipelago editor, under Islands, then Regenerate and Play. No other map changes. A saved game keeps
the choice with the land's other options.

- `shape.ts`: which of a tile's 49 small hexes are land and which are water. Nothing is stored; it is worked out from the land.
- `paint.ts`: where a point of the map lies on that coast, and the tiles' outlines, for the map's drawing.

A tile stays land or water and every rule reads that, so only drawing and the paths inside a tile see the finer coast.

## Taking it out

Revert the commit that added it. If other changes stand in the way, delete `src/coast/` and `tests/coast.js`, then the lines that name the coast in the files listed in `HOOKS` of `tests/coast.js`, and run
`node tools/modules.js --load`. A save made on such a map still loads, with today's coast.
