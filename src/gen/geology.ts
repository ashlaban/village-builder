// @sys gen/geology [kernel]: what lies in the ground: each land tile's bedrock, and the deposits of clay and ores laid as patches and veins, by island
import type { World } from '../types.ts';
import { B } from '../world/biomes.ts';
import { ROCK, ROCKS, DEPOSIT, DEPOSITS, ENDLESS } from '../world/geology.ts';
import { mulberry32 as rng } from './noise.ts';
// ===== Geology: bedrock provinces, lenses of rare stone, and finite deposits of clay and ore (generation only: nothing digs yet) =====
// Listed before gen.js, which calls lay with the arrays of the world in the making.
// Measure: node tools/sim.js --scenario populous --map small --years 0 --report ground --seeds 1,2,3 [--reach 12,30]: villages with each deposit in reach.
// The codes and names of the rocks and deposits are world/geology's.

// tiles: map tiles (sea included) to a bedrock province, at least `least` provinces; ragged: how far, in tiles, noise moves a border.
const PROVINCES = { tiles: 2200, least: 3, ragged: 2.5 };
// The fields every entry of VEINS has, then a rock lens (no deposit, no amount) or a deposit (no rock; amount, rich and spring as the entry gives).
type VeinBase = { host: string; chance: number; full: number; per: number; most: number; size: [number, number] };
type RockVein = VeinBase & {
  rock: number;
  deposit?: undefined;
  amount?: undefined;
  rich?: undefined;
  spring?: undefined;
};
type DepositVein = VeinBase & {
  rock?: undefined;
  deposit: number;
  amount: [number, number];
  rich?: number;
  spring?: true;
};
type Vein = RockVein | DepositVein;
// @tunable MARSH_ORE: bog ore in the marshes (Proposed; Kim, 21 Dec 2026: iron from the marshes, so that about a quarter to a third of
// the villages have ore in reach): least, the tiles of a marsh from which it holds a vein of bog iron ore.
const MARSH_ORE = { least: 4 };
// Lenses of stone and deposits, laid island by island in this order (the rarest first: a tile holds one deposit, the first to reach it).
// An island has a kind at all with `chance`, less on an island with fewer than `full` host tiles (in proportion); then one vein for
// every `per` host tiles, at most `most`, each of size[0]..size[1] tiles grown through hosts from a random one. A deposit tile holds
// amount[0]..amount[1] loads, most of them few; with chance `rich` a vein's first tile is ENDLESS. host: where it can lie (hosts, below).
// Untuned for play: the amounts wait for the goods that use them.
const VEINS: Vein[] = [
  { rock: ROCK.MARBLE, host: 'marble', chance: 0.3, full: 25, per: 300, most: 3, size: [2, 5] },
  { rock: ROCK.SOAPSTONE, host: 'soapstone', chance: 0.25, full: 30, per: 400, most: 2, size: [1, 3] },
  {
    deposit: DEPOSIT.GOLD,
    host: 'peak',
    chance: 0.08,
    full: 30,
    per: 600,
    most: 2,
    size: [1, 2],
    amount: [10, 80],
    rich: 0,
  },
  {
    deposit: DEPOSIT.TIN,
    host: 'tin',
    chance: 0.5,
    full: 40,
    per: 500,
    most: 2,
    size: [1, 3],
    amount: [80, 400],
    rich: 0.05,
  },
  {
    deposit: DEPOSIT.LEAD_SILVER,
    host: 'upland',
    chance: 0.3,
    full: 40,
    per: 400,
    most: 3,
    size: [1, 3],
    amount: [100, 500],
    rich: 0.1,
  },
  {
    deposit: DEPOSIT.COPPER,
    host: 'upland',
    chance: 0.25,
    full: 40,
    per: 400,
    most: 3,
    size: [2, 4],
    amount: [150, 800],
    rich: 0.15,
  },
  {
    deposit: DEPOSIT.IRON, // sure on every island with high ground, however little of it (Kim, 27 Dec 2026)
    host: 'upland',
    chance: 1,
    full: 1,
    per: 250,
    most: 5,
    size: [2, 5],
    amount: [200, 1200],
    rich: 0.15,
  },
  {
    deposit: DEPOSIT.AMBER,
    host: 'shore',
    chance: 0.1,
    full: 20,
    per: 150,
    most: 2,
    size: [1, 3],
    amount: [5, 40],
    rich: 0,
  },
  {
    deposit: DEPOSIT.SALT,
    host: 'salt',
    chance: 0.1,
    full: 60,
    per: 2000,
    most: 1,
    size: [1, 1],
    amount: [0, 0],
    rich: 1,
    spring: true,
  }, // a spring flows on; exactly one to a map, laid after the islands (below)
  {
    deposit: DEPOSIT.FLINT,
    host: 'flint',
    chance: 0.5,
    full: 20,
    per: 80,
    most: 4,
    size: [2, 4],
    amount: [100, 600],
    rich: 0,
  },
  {
    deposit: DEPOSIT.BOG_IRON,
    host: 'bog',
    chance: 0.7,
    full: 12,
    per: 40,
    most: 8,
    size: [2, 5],
    amount: [60, 300],
    rich: 0,
  },
  {
    deposit: DEPOSIT.PEAT,
    host: 'peat',
    chance: 0.8,
    full: 10,
    per: 20,
    most: 10,
    size: [3, 8],
    amount: [500, 3000],
    rich: 0,
  },
  {
    deposit: DEPOSIT.CLAY,
    host: 'clay',
    chance: 0.9,
    full: 40,
    per: 80,
    most: 30,
    size: [4, 10],
    amount: [300, 1500],
    rich: 0.1,
  },
];

// ---- islands good at different things (Kim, 25 Dec 2026: "rich here, thin elsewhere"; a choice of the new game, `own`, off by default) ----
// What an island may be rich in: `ore`, the deposits it has plenty of; `clay`, whether clay is sure to lie by that ore, for a furnace is
// lined with it. (Salt is the main island's, saltSpring.)
type Gift = { name: string; ore: number[]; clay?: true };
const GIFTS: Gift[] = [
  { name: 'iron', ore: [DEPOSIT.IRON, DEPOSIT.BOG_IRON], clay: true },
  { name: 'pots', ore: [DEPOSIT.CLAY] },
  { name: 'copper', ore: [DEPOSIT.COPPER], clay: true },
];
// @tunable RICH (Proposed): from, the fewest tiles of an island with a good of its own; again, what a good counts for on an island with
// each island already rich in it; veins, how many times more veins of it a rich island has; thin, elsewhere: one vein, and one more for
// every `per` tiles of the island, of size[0]..size[1] tiles, each holding `loads` of its usual; beside, the steps from an ore's vein
// within which clay lies, and `clay`, the tiles of the patch laid where none does.
const RICH = { from: 60, again: 0.25, veins: 2, thin: { per: 3000, size: [1, 2], loads: 0.4 }, beside: 18, clay: 2 };
type Hosts = Record<string, (i: number) => unknown>;
// Each island's gift, first the one with most ground villages settle by (`lived`: meadow): the good its land suits best beside the other islands' (the share
// of it that can hold the ore, against the map's), by a little luck, and rather one no island has yet; copper only once another has iron,
// which every farm needs. None for an island too small, or with no ground for any.
function giftsOf(isles: number[][], hosts: Hosts, lived: (i: number) => boolean, draw: () => number) {
  const fits = (good: Gift, isle: number[]) =>
      good.ore.reduce((n, d) => {
        const v = VEINS.find((x) => x.deposit === d)!,
          at = isle.filter(hosts[v.host]).length;
        return n + at * Math.min(1, at / v.full);
      }, 0),
    land = isles.reduce((n, isle) => n + isle.length, 0),
    mean = GIFTS.map((good) => isles.reduce((n, isle) => n + fits(good, isle), 0) / (land || 1)),
    had = GIFTS.map(() => 0),
    out = new Map<number[], Gift>();
  const room = new Map(isles.map((isle) => [isle, isle.filter(lived).length]));
  for (const isle of [...isles].sort((a, b) => room.get(b)! - room.get(a)! || a[0] - b[0])) {
    const score = GIFTS.map((good, k) => {
        const luck = 0.7 + 0.6 * draw();
        if (good.name === 'copper' && !had[0]) return 0;
        return mean[k] ? (fits(good, isle) / isle.length / mean[k]) * luck * RICH.again ** had[k] : 0;
      }),
      k = score.indexOf(Math.max(...score));
    if (isle.length < RICH.from || !(score[k] > 0)) continue;
    had[k]++;
    out.set(isle, GIFTS[k]);
  }
  return out;
}
// Vein kind v as it is laid on an island of `tiles` tiles with gift `good`: more of its own ore, and
// a little of the goods other islands may be rich in.
const isDeposit = (v: Vein): v is DepositVein => v.deposit !== undefined;
function dealt(v: Vein, good: Gift | undefined, tiles: number): Vein {
  if (!isDeposit(v) || !GIFTS.some((g) => g.ore.includes(v.deposit))) return v;
  if (good?.ore.includes(v.deposit))
    return { ...v, chance: 1, full: 1, per: v.per / RICH.veins, most: v.most * RICH.veins };
  const { per, size, loads } = RICH.thin;
  return {
    ...v,
    chance: v.deposit === DEPOSIT.COPPER ? v.chance : 1, // iron and clay every farm needs
    most: Math.min(v.most, 1 + Math.floor(tiles / per)),
    size: [size[0], size[1]],
    amount: [v.amount[0] * loads, v.amount[1] * loads],
    rich: 0,
  };
}
// The clay of the islands that smelt, by each vein of their ore (clayBy)
function furnaceClay(
  w: Pick<World, 'nb' | 'water' | 'deposit' | 'depositLeft' | 'vein'>,
  veinKind: number[],
  gifts: Map<number[], Gift>,
  hosts: Hosts,
  soil: (i: number) => boolean,
  draw: () => number,
) {
  for (const [isle, good] of gifts) {
    if (!good.clay) continue;
    const veins = new Map<number, number[]>();
    for (const i of isle)
      if (good.ore.includes(w.deposit[i])) veins.set(w.vein[i], [...(veins.get(w.vein[i]) ?? []), i]);
    for (const ore of veins.values()) clayBy(w, veinKind, ore, hosts, soil, draw);
  }
}
// Clay by the ore of an island that smelts: a patch within RICH.beside steps of each vein's tiles `ore` that has none, on the ground
// nearest it that clay lies in, else on any soil.
function clayBy(
  w: Pick<World, 'nb' | 'water' | 'deposit' | 'depositLeft' | 'vein'>,
  veinKind: number[],
  ore: number[],
  hosts: Hosts,
  soil: (i: number) => boolean,
  draw: () => number,
) {
  const { nb, water, deposit, depositLeft, vein } = w,
    v = VEINS.find((x): x is DepositVein => x.deposit === DEPOSIT.CLAY)!,
    steps = new Map(ore.map((i) => [i, 0])),
    near = [...ore];
  for (let h = 0; h < near.length; h++)
    for (let d = 0; d < 6 && steps.get(near[h])! < RICH.beside; d++) {
      const j = nb[near[h] * 6 + d];
      if (j >= 0 && !water[j] && !steps.has(j)) {
        steps.set(j, steps.get(near[h])! + 1);
        near.push(j);
      }
    }
  if (near.some((i) => deposit[i] === DEPOSIT.CLAY)) return;
  const at = near.filter((i) => !deposit[i] && soil(i)),
    first = at.find((i) => hosts[v.host](i)) ?? at[0];
  if (first === undefined) return;
  veinKind.push(v.deposit);
  const run = [first];
  for (let h = 0; h < run.length && run.length < RICH.clay; h++)
    for (let d = 0; d < 6 && run.length < RICH.clay; d++) {
      const j = nb[run[h] * 6 + d];
      if (j >= 0 && !water[j] && !deposit[j] && soil(j) && !run.includes(j)) run.push(j);
    }
  for (const i of run) {
    const r = draw();
    vein[i] = veinKind.length - 1;
    deposit[i] = v.deposit;
    depositLeft[i] = Math.round(v.amount[0] + (v.amount[1] - v.amount[0]) * r * r);
  }
}

// g: {N, nb, hx, hy, hp, hm, water, biome, river, W, H, R, seed} of the world in the making. rng(seed), gen/noise's mulberry32: a
// seeded random source: the bedrock (0) and each kind of VEINS draw from one of their own, so a kind added later leaves the others' draws as they were.
// Returns the three layers.
type WorldInMaking = Pick<
  World,
  'N' | 'nb' | 'hx' | 'hy' | 'hp' | 'hm' | 'water' | 'biome' | 'river' | 'W' | 'H' | 'R' | 'seed'
> & { chalk?: Uint8Array | null; own?: boolean }; // own: each island is rich in a good of its own (RICH)
function lay(g: WorldInMaking) {
  const stream = (k: number) => rng(g.seed ^ 0x6e0106 ^ Math.imul(k, 0x9e3779b1));
  const { N, nb, hx, hy, hp, hm, water, biome, river } = g,
    rnd = stream(0);
  // @state w.rock: Uint8Array per tile; bedrock, a ROCK code of gen/geology (granite..soapstone on land, 0 on water)
  // @notstock w.rock: the generated world
  // @state w.deposit: Uint8Array per tile; what can be dug here, a DEPOSIT code of gen/geology (0 on most tiles)
  // @notstock w.deposit: the generated world
  // @state w.depositLeft: Uint16Array per tile; loads left of the tile's deposit, 65535 (ENDLESS) for one that does not run out; 0 with none
  // @state w.vein: Uint16Array per tile; the id (1..) of the vein the tile's deposit belongs to, 0 with none
  // @notstock w.vein: the generated world
  // @state w.veinKind: array by vein id of the vein's DEPOSIT code (index 0 unused)
  // @notstock w.veinKind: the generated world
  const rock = new Uint8Array(N),
    deposit = new Uint8Array(N),
    depositLeft = new Uint16Array(N);
  const vein = new Uint16Array(N),
    veinKind = [0];

  // ---- bedrock: provinces round scattered centres, the nearest centre's rock, with ragged borders ----
  const K = Math.max(PROVINCES.least, Math.round(N / PROVINCES.tiles)),
    px = [],
    py = [],
    pr = [];
  const total = ROCKS.reduce((s, r) => s + (r.weight || 0), 0);
  for (let k = 0; k < K; k++) {
    px.push(rnd() * g.W);
    py.push(rnd() * g.H);
    let x = rnd() * total,
      c = 1;
    while (c < ROCKS.length - 1 && ROCKS[c].weight && x >= (ROCKS[c].weight ?? 0)) {
      x -= ROCKS[c].weight ?? 0;
      c++;
    }
    pr.push(ROCKS[c].weight ? c : ROCK.GRANITE);
  }
  const rag = PROVINCES.ragged * g.R * 1.7;
  for (let i = 0; i < N; i++) {
    if (water[i]) {
      rnd();
      rnd();
      continue;
    } // the same draws on every tile, so a changed coast does not move the noise inland
    const x = hx[i] + (rnd() - 0.5) * rag,
      y = hy[i] + (rnd() - 0.5) * rag;
    let best = 0,
      bd = Infinity;
    for (let k = 0; k < K; k++) {
      const d = (x - px[k]) * (x - px[k]) + (y - py[k]) * (y - py[k]);
      if (d < bd) {
        bd = d;
        best = k;
      }
    }
    rock[i] = g.chalk && g.chalk[i] ? ROCK.LIMESTONE : pr[best]; // the downs over the sea are chalk (gen/downs)
  }

  // ---- where each kind can lie ----
  // wet: on a river, or beside a lake or a river; lakeside: beside a lake; coast: beside any water
  const wet = new Uint8Array(N),
    lakeside = new Uint8Array(N),
    coast = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (water[i]) continue;
    if (river[i]) wet[i] = 1;
    for (let d = 0; d < 6; d++) {
      const j = nb[i * 6 + d];
      if (j < 0) continue;
      if (biome[j] === B.LAKE) {
        wet[i] = 1;
        lakeside[i] = 1;
      } else if (river[j]) wet[i] = 1;
      if (water[j]) coast[i] = 1; // on the sea or a lake
    }
  }
  const upland = (i: number) => hp[i] > 0.76 && biome[i] !== B.TUNDRA; // hills, mountains and the pine woods as high
  const soil = (i: number) =>
    biome[i] === B.MEADOW ||
    biome[i] === B.FOREST ||
    biome[i] === B.PINE ||
    biome[i] === B.HEATH ||
    biome[i] === B.MARSH;
  // how many of the salt host's conditions a land tile meets (all of them: it is a host)
  const saltFit = (i: number) =>
    (soil(i) ? 1 : 0) +
    (!coast[i] ? 1 : 0) +
    (!wet[i] ? 1 : 0) +
    (hp[i] > 0.2 && hp[i] < 0.7 ? 1 : 0) +
    (rock[i] === ROCK.LIMESTONE || rock[i] === ROCK.SANDSTONE ? 1 : 0);
  const hosts: Record<string, (i: number) => unknown> = {
    marble: (i) => rock[i] === ROCK.LIMESTONE && hp[i] > 0.6 && biome[i] !== B.TUNDRA, // limestone changed by the mountain's heat
    soapstone: (i) => upland(i) && (rock[i] === ROCK.GRANITE || rock[i] === ROCK.SLATE),
    peak: (i) => hp[i] > 0.85 && biome[i] !== B.TUNDRA,
    tin: (i) => (upland(i) || biome[i] === B.HILLS) && rock[i] === ROCK.GRANITE, // granite hills as well as uplands
    upland,
    bog: (i) => biome[i] === B.MARSH || (lakeside[i] && soil(i) && hp[i] < 0.5), // marsh and the shores of lakes (myrmalm, sjömalm)
    shore: (i) => biome[i] === B.BEACH, // amber, washed up on sandy shores
    salt: (i) =>
      soil(i) &&
      !coast[i] &&
      !wet[i] &&
      hp[i] > 0.2 &&
      hp[i] < 0.7 &&
      (rock[i] === ROCK.LIMESTONE || rock[i] === ROCK.SANDSTONE),
    flint: (i) => rock[i] === ROCK.LIMESTONE && hp[i] < 0.3 && biome[i] !== B.MARSH, // nodules in the low limestone and its shores
    peat: (i) => biome[i] === B.MARSH,
    clay: (i) => soil(i) && hp[i] < 0.4 && (hm[i] > 0.55 || wet[i]), // low and damp: valleys, lake shores, the old sea floor
  };

  // ---- islands (land joined through land neighbours), each laid in turn ----
  const streams = VEINS.map((v) => stream(v.rock !== undefined ? v.rock : 16 + v.deposit));
  const isles = islesOf(N, nb, water),
    gifts = g.own ? giftsOf(isles, hosts, (i) => biome[i] === B.MEADOW, stream(65)) : null,
    free = (v: Vein, i: number) => (v.rock ? rock[i] !== v.rock : !deposit[i]);
  for (const isle of isles) {
    for (let k = 0; k < VEINS.length; k++) {
      const v = gifts ? dealt(VEINS[k], gifts.get(isle), isle.length) : VEINS[k],
        draw = streams[k];
      if (v.spring) continue; // one for the whole map, below
      const host = hosts[v.host],
        at = isle.filter((i) => host(i) && free(v, i));
      const here = draw() < v.chance * Math.min(1, at.length / v.full); // drawn even with no host, so each island's draws stay in step
      if (!here || !at.length) continue;
      const veins = Math.max(1, Math.min(v.most, Math.round(at.length / v.per)));
      for (let n = 0; n < veins; n++) {
        const first = at[(draw() * at.length) | 0],
          size = v.size[0] + ((draw() * (v.size[1] - v.size[0] + 1)) | 0),
          rich = draw() < (v.rich || 0);
        if (!free(v, first)) continue;
        const run = [first],
          edge = [first],
          inVein = new Set(run);
        if (v.deposit) veinKind.push(v.deposit);
        while (run.length < size && edge.length) {
          const e = (draw() * edge.length) | 0,
            i = edge[e],
            open = [];
          for (let d = 0; d < 6; d++) {
            const j = nb[i * 6 + d];
            if (j >= 0 && !water[j] && !inVein.has(j) && host(j) && free(v, j)) open.push(j);
          }
          if (!open.length) {
            edge[e] = edge[edge.length - 1];
            edge.pop();
            continue;
          }
          const j = open[(draw() * open.length) | 0];
          inVein.add(j);
          run.push(j);
          edge.push(j);
        }
        for (const i of run) {
          if (v.rock !== undefined) {
            rock[i] = v.rock;
            continue;
          }
          vein[i] = veinKind.length - 1;
          const r = draw();
          deposit[i] = v.deposit;
          depositLeft[i] =
            rich && i === first ? ENDLESS : Math.round(v.amount[0] + (v.amount[1] - v.amount[0]) * r * r);
        }
      }
    }
  }
  saltSpring({ N, nb, water, deposit, depositLeft, vein }, veinKind, streams, hosts, saltFit);
  // (with goods of its own to each island, only the marshes of one rich in iron are sure of ore)
  const poor = new Set<number>();
  if (gifts) for (const isle of isles) if (gifts.get(isle)?.name !== 'iron') for (const i of isle) poor.add(i);
  marshOre({ N, nb, water, biome, deposit, depositLeft, vein }, veinKind, stream(64), poor);
  if (gifts) furnaceClay({ nb, water, deposit, depositLeft, vein }, veinKind, gifts, hosts, soil, stream(66));
  return { rock, deposit, depositLeft, vein, veinKind };
}
// ---- the salt spring: one to the map, on the main island (the largest; Kim, 7 Dec), a tile of the host the seed picks there; with
// no such tile, the land tile meeting most of the host's conditions (ties to the seed's pick), and a free one before a taken one ----
function saltSpring(
  w: Pick<World, 'N' | 'nb' | 'water' | 'deposit' | 'depositLeft' | 'vein'>,
  veinKind: number[],
  streams: (() => number)[],
  hosts: Record<string, (i: number) => unknown>,
  saltFit: (i: number) => number,
) {
  const { N, nb, water, deposit, depositLeft, vein } = w;
  for (let k = 0; k < VEINS.length; k++) {
    const v = VEINS[k];
    if (!v.spring) continue;
    const draw = streams[k],
      host = hosts[v.host],
      land = mainIsland(N, nb, water);
    if (!land.length) continue;
    let at = land.filter((i) => host(i) && !deposit[i]);
    if (!at.length) {
      const score = (i: number) => (deposit[i] ? 0 : 8) + saltFit(i);
      let best = -1;
      for (const i of land) best = Math.max(best, score(i));
      at = land.filter((i) => score(i) === best);
    }
    const i = at[(draw() * at.length) | 0];
    veinKind.push(v.deposit);
    vein[i] = veinKind.length - 1;
    deposit[i] = v.deposit;
    depositLeft[i] = ENDLESS;
  }
}
// ---- bog ore in the marshes (Kim, 21 Dec 2026: iron as a good of place, so that villages by a marsh smelt and the others fetch
// it): every marsh of MARSH_ORE.least tiles or more that the veins above left without bog ore gets one vein of it, of the bog iron
// row's size and loads, on its tiles free of another deposit. Its own stream, drawn after every other, so no other draw moves. ----
function marshOre(
  w: Pick<World, 'N' | 'nb' | 'water' | 'biome' | 'deposit' | 'depositLeft' | 'vein'>,
  veinKind: number[],
  draw: () => number,
  poor: Set<number>, // the tiles of islands whose marshes hold none for sure
) {
  const { N, nb, water, biome, deposit, depositLeft, vein } = w,
    v = VEINS.find((x): x is DepositVein => x.deposit === DEPOSIT.BOG_IRON)!,
    inMarsh = new Uint8Array(N);
  for (let s = 0; s < N; s++) {
    if (water[s] || inMarsh[s] || biome[s] !== B.MARSH) continue;
    const marsh = [s];
    inMarsh[s] = 1;
    for (let h = 0; h < marsh.length; h++)
      for (let d = 0; d < 6; d++) {
        const j = nb[marsh[h] * 6 + d];
        if (j >= 0 && !water[j] && !inMarsh[j] && biome[j] === B.MARSH) {
          inMarsh[j] = 1;
          marsh.push(j);
        }
      }
    const size = v.size[0] + ((draw() * (v.size[1] - v.size[0] + 1)) | 0); // drawn for every marsh, so the marshes' draws stay in step
    if (poor.has(s) || marsh.length < MARSH_ORE.least || marsh.some((i) => deposit[i] === DEPOSIT.BOG_IRON)) continue;
    const at = marsh.filter((i) => !deposit[i]).sort((a, b) => a - b);
    if (!at.length) continue;
    const first = at[(draw() * at.length) | 0],
      run = [first],
      inVein = new Set(run);
    for (let h = 0; h < run.length && run.length < size; h++)
      for (let d = 0; d < 6 && run.length < size; d++) {
        const j = nb[run[h] * 6 + d];
        if (j >= 0 && inMarsh[j] && biome[j] === B.MARSH && !deposit[j] && !inVein.has(j)) {
          inVein.add(j);
          run.push(j);
        }
      }
    veinKind.push(v.deposit);
    for (const i of run) {
      const r = draw();
      vein[i] = veinKind.length - 1;
      deposit[i] = v.deposit;
      depositLeft[i] = Math.round(v.amount[0] + (v.amount[1] - v.amount[0]) * r * r);
    }
  }
}
// The land tiles (water[i] 0) of each island, joined through nb, the islands in the order of their first tiles.
function islesOf(N: number, nb: Int32Array, water: ArrayLike<number>) {
  const seen = new Uint8Array(N),
    out: number[][] = [];
  for (let s = 0; s < N; s++) {
    if (water[s] || seen[s]) continue;
    const isle = [s];
    seen[s] = 1;
    for (let h = 0; h < isle.length; h++)
      for (let d = 0; d < 6; d++) {
        const j = nb[isle[h] * 6 + d];
        if (j >= 0 && !water[j] && !seen[j]) {
          seen[j] = 1;
          isle.push(j);
        }
      }
    out.push(isle);
  }
  return out;
}
// The land tiles of the largest island, in tile order; the lower first tile among equals.
function mainIsland(N: number, nb: Int32Array, water: ArrayLike<number>) {
  let best: number[] = [];
  for (const isle of islesOf(N, nb, water)) if (isle.length > best.length) best = isle;
  return best.sort((a, b) => a - b);
}
// By hand (the editor; before a run is seeded on the world): a land tile's deposit, with a middling amount of its kind, or one that does
// not run out where the kind's veins hold nothing else (a salt spring); DEPOSIT.NONE takes the deposit away. Then reveins(w), once.
function setDeposit(w: World, i: number, d: number) {
  if (w.water[i]) return false;
  const v = VEINS.find((x): x is DepositVein => x.deposit === d);
  w.deposit[i] = d;
  w.depositLeft[i] = !d || !v ? 0 : v.amount[1] > 0 ? Math.round((v.amount[0] + v.amount[1]) / 2) : ENDLESS;
  return true;
}
// The veins anew from the deposits as they lie: each run of one kind joined through neighbours is a vein, numbered in tile order.
function reveins(w: World) {
  const { N, nb, deposit, vein } = w;
  vein.fill(0);
  w.veinKind.length = 1;
  for (let s = 0; s < N; s++) {
    if (!deposit[s] || vein[s]) continue;
    w.veinKind.push(deposit[s]);
    const id = w.veinKind.length - 1,
      run = [s];
    vein[s] = id;
    for (let h = 0; h < run.length; h++)
      for (let d = 0; d < 6; d++) {
        const j = nb[run[h] * 6 + d];
        if (j >= 0 && deposit[j] === deposit[s] && !vein[j]) {
          vein[j] = id;
          run.push(j);
        }
      }
  }
}

export { lay, RICH, GIFTS, setDeposit, reveins, PROVINCES, VEINS, MARSH_ORE };
