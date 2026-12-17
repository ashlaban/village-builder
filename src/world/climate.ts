// @sys world/climate [kernel]: the climate's normal, the January and July means by latitude and height: what the generator's cover reads
// (gen.ts: tundra where July is cold) and what the run's climate (sim/climate) builds its year and its winter's dates on

// @tunable NORMAL (read through sim/climate CLIMATE, which holds them too): degPerRow, how much further north a row is than the row below
//   it (a compression of 200 rows to 3 degrees, as the distances are compressed); janAt56, the January mean at 56 north at sea level,
//   falling janPerDeg a degree further north; julAt56 and julPerDeg the July mean's (degrees C); lapseKm, the degrees colder a kilometre
//   up (the standard atmosphere's 6.5; the land's top is 350 m in the provinces model, 120 m in the noise model).
const NORMAL = Object.freeze({
  degPerRow: 0.015,
  janAt56: 0.5,
  janPerDeg: -1.25,
  julAt56: 17,
  julPerDeg: -0.15,
  lapseKm: 6.5,
});

// The curve at a latitude, at sea level: its yearly mean and half its range (the January and July means), in degrees.
function curve(lat: number) {
  const jan = NORMAL.janAt56 + NORMAL.janPerDeg * (lat - 56),
    jul = NORMAL.julAt56 + NORMAL.julPerDeg * (lat - 56);
  return { mean: (jan + jul) / 2, amp: (jul - jan) / 2 };
}
// The latitude of a row (0 the northmost) of a map of `rows` rows whose middle row lies at `lat`.
const rowLat = (lat: number, rows: number, row: number) => lat + (rows / 2 - row - 0.5) * NORMAL.degPerRow;
// The degrees colder `metres` above the sea.
const lapse = (metres: number) => (NORMAL.lapseKm * Math.max(0, metres)) / 1000;
// The July mean at a latitude, `metres` above the sea.
function julyAt(lat: number, metres: number) {
  const { mean, amp } = curve(lat);
  return mean + amp - lapse(metres);
}

export { NORMAL, curve, rowLat, lapse, julyAt };
