// The weddings whose day is named (sim/betrothal), or pawn `id`'s alone, held today: their day made today, and come.
const VB = require('../../src/load.js');
module.exports = (st, id) => {
  for (const b of st.betrothals || [])
    if (b.wed !== undefined && (id === undefined || b.man === id || b.woman === id))
      VB['sim/marriage'].nameDay(b, Math.floor(st.t / VB['sim/rules'].DAY));
  VB['sim/betrothal'].betrothalDay(st);
};
