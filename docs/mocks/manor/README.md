# Mock: the look of an estate's manor (23 December 2026)

A throwaway mock, not game code: the seat of a big man's estate (`docs/future/big-man-estate/`) drawn in the farm art's manner on an
island the game generates and paints (seed 18, 48 by 34 tiles), on a headland whose cliffs are laid by the game's own rule.

    node docs/mocks/manor/manor.js --look A,B,C --out DIR   # near, far and an ordinary farm for the scale
    node docs/mocks/manor/manor.js --look B --winter --only near --out DIR
    python3 docs/mocks/manor/sheet.py DIR OUT               # the labelled sheets (needs the shots of both lines above)

- `plan.js`: where everything stands: three tiles in a row, two for the court (the great house, a long range down either side), one for
  the farmyard; the way in from the land in the east.
- `art.js`: the new drawings, spliced into the page after the town mock's (`docs/mocks/town/art.js`): the great house as A a timber hall
  on a stone cellar (Hultaby, c. 1280-1390), B a limewashed stone house (Gotland, 1200s to 1300s), C a brick hall with a stair turret
  (the continent, late 1400s); ranges seen from above, a great barn, a well house, a gate, hops and apple trees.
- Kim chose A first, later rebuilt as B (24 December 2026); C stays here as a drawing only.
- No towers, moats or palisades: there is no violence in the game. Everything has a winter look with snow on its roofs.
