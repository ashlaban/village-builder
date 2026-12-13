// A test's write of a pawn's age (sim/ages reads it from pawn.born at the clock's hour; pawn.age is the day's copy): both, consistent.
const { YEAR, DAY } = require('../../src/load.js')['sim/rules'];
module.exports = (st, p, years) => {
  p.born = st.t - years * YEAR - DAY;
  p.age = years;
};
