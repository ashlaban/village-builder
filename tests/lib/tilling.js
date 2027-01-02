// Every field tilled by hand as fast as with oxen and an ard, for a scene whose few hands need their spring for more than the spade: called
// before the scene is made.
module.exports = (VB) => {
  for (const C of Object.values(VB['sim/crops'].CROPS)) C.hours.plow /= 3;
};
