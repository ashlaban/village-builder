// @sys sim/soil [material]: a field's soil and tilth: worn by a crop, mended by manure, the heap's loads carted to the field that wants them (VB-137, VB-717,
import { worn, wearOf } from './belongings.ts';
import type { Field, Household, State, Farmstead } from '../types.ts';
import type { Cal } from './rules.ts';
import * as VB from '../vb.ts';
import { YEAR, FIELDS } from './rules.ts';
import { CROPS, SOIL, ROTATIONS, coursesOf, isBare, wetLoss, landFactor, soilFactor, warmthOf } from './crops.ts';
import { isOpen } from './landyear.ts';
//   VB-718)

// @tunable TILTH: tilth (VB-717; docs/review-yields.md, 4): a field's slow soil, built by dung and fading over decades. Estimates, with no medieval
// Nordic source. `perLoad`: what one load of manure adds to a field's tilth (on top of its soil); `years`: the time constant of its
// fading, in game years (e^-1 left after that long without dung); `max`: a bound for the invariant, which play should never reach;
// `surplus` (VB-718): the most loads a field takes in a year beyond what its soil asks, for its tilth only.
// A harvest is multiplied by 1 + tilth ----
const TILTH = { perLoad: 0.0011, years: 70, max: 0.4, surplus: 2 };
// A reaped crop wears the field's soil.
const wearSoil = (fd: Field) => {
  const C = CROPS[fd.crop];
  if (C.fallow)
    throw new Error(`wearSoil: ${fd.crop} is a fallow course and bears no crop to wear the soil (sim/fields reaped)`);
  fd.nutrients = C.gain
    ? Math.max(fd.nutrients, Math.min(SOIL.start, fd.nutrients + C.gain))
    : Math.max(SOIL.floor, fd.nutrients - C.wear); // peas mend it (VB-349)
};
// A fallow year's rest mends the soil (VB-348): CROPS.fallow.mend times the field's mark, to at most SOIL.start (a field manured above
// it keeps its soil). Credited on the year's last day (sim/fields' rest).
const rested = (fd: Field) => {
  if (fd.rest === undefined)
    throw new Error('rested: fd.rest is not set (sim/fields, a fallow field credited at the year end)');
  fd.nutrients = Math.max(fd.nutrients, Math.min(SOIL.start, fd.nutrients + CROPS.fallow.mend * fd.rest));
};
// @asks farmstead.fields[].nutrients, household.manure: for who reckons ahead what dung and crops would do (sim/croplook)
// A field's soil as it is now, and the loads on a household's heap.
const soilNow = (fd: Field) => fd.nutrients;
const heapNow = (hh: Household) => hh.manure;
// The loads a field has taken this year beyond its soil's need (VB-718): read as 0 when the year is not this one, so nothing resets it.
// @state farmstead.fields[].nutrients, farmstead.fields[].tilthAt, farmstead.fields[].surplusYear, farmstead.fields[].ditchAt: see farmstead.fields[].tilth
// @state farmstead.fields[].surplus: loads of surplus dung taken in year surplusYear (absent: none); written only at manuring.
const surplusOf = (st: State, fd: Field): number =>
  fd.surplusYear === Math.floor(st.t / YEAR) ? (fd.surplus ?? 0) : 0;
// Whether field fd may take dung on day c: dung is a step of its ploughing (Kim, 30 Dec 2026), so while its crop is sown (CROPS sow, whatever
// the thaw) and its ground is free; never a fallow, nor a field its head leaves without.
function dungTime(fd: Field, c: Cal) {
  const C = CROPS[fd.crop];
  return !C.fallow && c.season === C.sow[0] && c.sday >= C.sow[1] && c.sday <= C.sow[2] && isOpen(fd) && !isBare(fd);
}
// What the heap gives each field now being ploughed: [field, loads, surplus], the poorest soil first, as many as its soil asks while they
// last. When no field wants dung for its soil, the heap's loads go for tilth to the field with the least, up to TILTH.surplus a field-year.
function dungWanted(st: State, f: Farmstead, hh: Household, c: Cal): [Field, number, boolean][] {
  if (!(hh.manure >= 1)) return [];
  const free = f.fields.filter((fd) => dungTime(fd, c)),
    out: [Field, number, boolean][] = [];
  let left = hh.manure;
  for (const fd of free.filter((x) => x.nutrients < SOIL.cap - 1e-9).sort((a, b) => a.nutrients - b.nutrients)) {
    if (left < 1 && out.length) break; // less than a load is not carted for another field
    const n = Math.min(left, (SOIL.cap - fd.nutrients) / SOIL.perLoad);
    out.push([fd, n, false]);
    left -= n;
  }
  if (out.length) return out;
  let low = null,
    lowT = Infinity,
    room = 0;
  for (const fd of free) {
    const more = TILTH.surplus - surplusOf(st, fd);
    if (more < 1 - 1e-9) continue;
    const t = tilthOf(st, fd);
    if (t < lowT) {
      low = fd;
      lowT = t;
      room = more;
    }
  }
  return low ? [[low, Math.min(Math.floor(hh.manure + 1e-9), Math.floor(room + 1e-9)), true]] : [];
}
// Whether field fd's ploughing waits for its dung: the heap has some that its soil asks (sim/fieldwork KINDS.plow).
const dungDue = (st: State, f: Farmstead, hh: Household, fd: Field, c: Cal) =>
  dungTime(fd, c) && dungWanted(st, f, hh, c).some(([x, , spare]) => x === fd && !spare);
// The manure is spread: each load the job carried raises the soil, as far as the heap still holds it; never below a fresh field's soil.
function manureDone(st: State, fd: Field, hh: Household, loads: number | undefined) {
  const n = Math.max(0, Math.min(loads ?? 0, hh.manure)); // a job with no loads spreads none, as before
  if (!(n > 0)) return; // an empty heap spreads nothing, and reads no tilth
  hh.manure -= n;
  const extra = Math.max(0, n - Math.max(0, (SOIL.cap - fd.nutrients) / SOIL.perLoad)); // loads beyond the soil's need (VB-718)
  if (extra > 1e-9) {
    fd.surplus = surplusOf(st, fd) + extra;
    fd.surplusYear = Math.floor(st.t / YEAR);
  }
  fd.nutrients = Math.max(fd.nutrients, Math.min(SOIL.cap, fd.nutrients + n * SOIL.perLoad));
  fd.tilth = tilthOf(st, fd) + n * TILTH.perLoad; // the ground's slow soil, whatever the soil (VB-717)
  fd.tilthAt = st.t;
}
VB.counter('tilthRead', "Reads of a field's tilth, at manuring and reaping only (sim/fields tilthOf, VB-717)");
// @state farmstead.fields[].tilth: the field's tilth when last set (0 or more); tilthAt: the tick it was set; it fades as e^-(t/TILTH.years),
//   read in closed form by tilthOf, and written only at manuring (VB-717). A field starts at 0 in every scenario.
function tilthOf(st: State, fd: Field) {
  VB.count.tilthRead++;
  return fd.tilth * Math.exp(-(st.t - fd.tilthAt) / (TILTH.years * YEAR));
}
// @tunable DITCH: a wet field's ditches (VB-721; Kim, 16 Nov: drainage is a land improvement a head decides on). Estimates with no
// source (docs/review-yields.md, 2.5: open ditches and ridging are medieval; the gain on wet clay "a quarter or more", unverified; rows of
// docs/tuning.md). `share`: the share of the wetness's loss (sim/crops' wetLoss) a new ditch takes away; `years`: its silting, in game years from
// dug to full in a line (sim/belongings' drain row, VB-2137: one linear wear model; 12.5, so that it is dug again after some five years as
// before), so the gain fades unless the ditch is dug again; `hours`:
// the work of ditching a field from nothing (about 120 m of open ditch along a field of 1.95 ha, some 20 m a day); a silted
// ditch is dug again for the share of it silted. ----
const DITCH = { share: 0.75, years: 1 / wearOf('drain'), hours: 60 };
// @state farmstead.fields[].ditch: the ditch's state when last dug (0 to 1, absent: none); ditchAt: the tick it was dug. It silts in a line
//   over DITCH.years, read in closed form by ditchOf; written only when ditching is done (ditchDug, VB-721).
const ditchOf = (st: State, fd: Field) => (fd.ditch ? worn(fd.ditch, fd.ditchAt ?? 0, st.t, DITCH.years) : 0);
// The share of field fd's fertility its wetness takes now, as a crop reads it (sim/crops landFactor): 0 on dry ground; on wet ground the
// loss less the share its ditch takes away. Allocates nothing.
const wetNow = (st: State, fd: Field) => {
  const loss = wetLoss(st.w, fd.tile);
  return loss > 0 ? loss * (1 - DITCH.share * ditchOf(st, fd)) : 0;
};
// The ditches of field fd dug (sim/drain): as new, from now.
function ditchDug(st: State, fd: Field) {
  fd.ditch = 1;
  fd.ditchAt = st.t;
}
// PAGE: what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944)
const X_PAGE = ['ditchOf'] as const;
// @tunable AVRAD: the rent of a let holding (Kim, 7 Dec 2026: a fixed rent in kind, the only rent; 13 Dec: `share` 0.3 of its harvest in
// a median year, a starting value): set when the holding is let, owed once a year at the reckoning whatever the year brings.
const AVRAD = { share: 0.3 };
// A median year's harvest of field fd, in rations, as a head reckons it (FIELDS.expect of the crop's yield): its rotation's courses by
// turns (a fallow none), each by the field's fertility, wetness, warmth and soil as they are now, at the normal weather (factor 1).
function medianHarvest(st: State, fd: Field) {
  // @reads farmstead.fields[].rotation: its courses, as sim/hunger reads them for seed; sim/rotations loads after this module
  const courses = ROTATIONS[fd.rotation] ? coursesOf(fd) : [fd.crop];
  let sum = 0;
  for (const c of courses) {
    const C = CROPS[c];
    if (!C || C.fallow) continue;
    sum += (C.yield ?? 0) * landFactor(c, fd.inherent, wetNow(st, fd)) * soilFactor(c, fd.nutrients);
  }
  return (FIELDS.expect * sum * warmthOf(st.w, fd.tile)) / courses.length;
}
// The avrad of a holding of fields fds: AVRAD.share of their median year's harvest, in whole rations, at least 1; or another `share` of
// it (a creditor's security, sim/credit).
const avradOf = (st: State, fds: Field[], share = AVRAD.share) =>
  Math.max(1, Math.round(share * fds.reduce((t, fd) => t + medianHarvest(st, fd), 0)));
export {
  AVRAD,
  avradOf,
  TILTH,
  DITCH,
  soilNow,
  heapNow,
  wearSoil,
  rested,
  surplusOf,
  dungWanted,
  dungDue,
  manureDone,
  tilthOf,
  ditchOf,
  wetNow,
  ditchDug,
  X_PAGE as PAGE,
};
