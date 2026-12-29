// The weddings whose day is named (sim/betrothal), or pawn `id`'s alone, held today: their day made today, and come. Those not yet read out
// (sim/betrothal wasRead: weddings wait for the rite) are first: `read` alone does that.
const VB = require('../../src/load.js');
const its = (b, id) => id === undefined || b.man === id || b.woman === id;
const read = (st, id) => {
  const { settlementIdOf } = VB['sim/records'],
    villages = (st.betrothals || [])
      .filter((b) => its(b, id))
      .map((b) => settlementIdOf(st, st.pawns[b.man]) ?? settlementIdOf(st, st.pawns[b.woman]));
  VB['sim/events'].emit(st, 'parishMet', { villages, present: [], where: 'at the rite' });
};
module.exports = (st, id) => {
  read(st, id);
  for (const b of st.betrothals || [])
    if (b.wed !== undefined && its(b, id)) VB['sim/marriage'].nameDay(b, Math.floor(st.t / VB['sim/rules'].DAY));
  VB['sim/betrothal'].betrothalDay(st);
};
module.exports.read = read;
