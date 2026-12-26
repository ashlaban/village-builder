// @suite integration
// Names (VB-026, VB-399, VB-400): a village by its site, the largest of a map as its old centre, a daughter by its founder or its mother;
// farms of a village by six generators in an order drawn by weight, numbered only when every generator fails; a lone farm's village
// bears its farm's name, unique on the island, so the map's labels (a village of two or more farms by its name, a lone farm by its
// farm's) repeat no name; each culture keeps its order of preference and a split culture inherits it. On 60 by 44 islands (tests/lib/probe.js,
// VB-856; populous on the medium map and a 120 by 85 one before), where the biggest village has 8 farms or more (12 on the medium map).
const VB = require('../src/load.js'),
  Sim = VB.sim,
  N = VB['sim/names'],
  Culture = VB['culture'];
let failed = 0;
const check = (ok, m) => {
  if (!ok) {
    failed++;
    console.error('NAMES FAIL:', m);
  }
};
const { island } = require('./lib/probe.js'),
  world = (seed) => island(seed, { cols: 60, rows: 44 });
const labels = (st) =>
  st.villages.flatMap((v) =>
    v.green || v.farmsteads.length >= 2 ? [v.name] : v.farmsteads.map((id) => st.farmsteads[id].name),
  );
const dupes = (xs) => xs.filter((x, i) => xs.indexOf(x) !== i);
const out = [];
// 1. Seeding: populous at seeds 14 and 2 (5 until lakes stood at their own level, 20 Dec 2026: its biggest at 7; 4 until the one drainage, 19 Dec 2026; 5 until houses and fields could clear a wood, Kim 16 Dec 2026: its biggest at 6; 42 until VB-1951 laid its biggest village at 5 farms; 7 and 13 until house sites were scored
// from their surroundings, Kim 14 Dec 2026: their biggest at 5; 2 until they were scored by what they carry: its biggest at 7)
for (const seed of [14, 2]) {
  const st = Sim.seed(world(seed), seed, 'populous'),
    tag = `populous seed ${seed}`;
  let biggest = null;
  for (const v of st.villages) {
    const nm = v.farmsteads.map((id) => st.farmsteads[id].name);
    if (!biggest || nm.length > biggest.length) biggest = nm;
    check(!dupes(nm).length, `${tag}: ${v.name} has two farms named ${dupes(nm)[0]}`);
    check(
      nm.every((x) => !/ \d+$/.test(x)),
      `${tag}: ${v.name} numbers a farm (${nm.join(', ')})`,
    );
    if (nm.length === 1) check(v.name === nm[0], `${tag}: the lone farm ${nm[0]} and its village ${v.name} differ`);
  }
  check(biggest.length >= 8, `${tag}: the biggest village has ${biggest.length} farms`);
  check(
    !dupes(st.villages.map((v) => v.name)).length,
    `${tag}: two villages named ${dupes(st.villages.map((v) => v.name))[0]}`,
  );
  check(!dupes(labels(st)).length, `${tag}: map labels repeat ${dupes(labels(st)).join(', ')}`);
  check(
    st.cenv.cultures.every((c) => c.namePrefs.farm.join() === Culture.NAME_PREFS.farm.join()),
    `${tag}: a culture's name preference`,
  );
  out.push(
    `seed ${seed}: ${st.villages.length} villages, biggest ${biggest.length} farms (${biggest.slice(-3).join(', ')})`,
  );
  // a culture that splits off keeps its parent's preference, as a copy
  const s = st.cenv.settlements[st.villages.length - 1],
    parent = st.cenv.cultures[s.culture];
  parent.namePrefs.farm = ['owner', 'compass', 'landmark'];
  const nc = Culture.split(st.cenv, Sim.hooks(st), [s.id], 'test');
  check(
    nc.namePrefs.farm.join() === 'owner,compass,landmark' && nc.namePrefs.farm !== parent.namePrefs.farm,
    `${tag}: a split culture's preference`,
  );
}
// 2. The farm generators (VB-026, VB-401): each by itself, a given order, and the order drawn by weight; the farm's own stream (tileRand)
// gives the same name every time
{
  const st = Sim.seed(world(7), 7, 'populous'),
    v = st.villages.find((u) => u.farmsteads.length >= 3);
  const farms = v.farmsteads.map((id) => st.farmsteads[id]),
    f = farms[1],
    olof = { given: 'Olof', sex: 'm' },
    hans = { given: 'Hans', sex: 'm' };
  const ctx = { w: st.w, f, village: v, owner: olof, farms },
    rand = () => N.tileRand(f.house),
    strict = ['compass', 'landmark', 'owner'];
  const compass = N.compass(ctx),
    land = N.landmark(ctx, rand());
  check(
    compass.length === 1 && /^(Norr|Söder|Öster|Väster)gården$/.test(compass[0]),
    `compass names (${compass.join(', ')})`,
  );
  check(
    land.length > 60 && !dupes(land).length,
    `landmark offers ${land.length} names, ${dupes(land).length} repeated`,
  );
  // a first part is not joined to its own word: Vall + vallen, Myr + myra
  check(
    !land.some((nm) => /^(.{3,})\1/i.test(nm)),
    `doubled: ${land.filter((nm) => /^(.{3,})\1/i.test(nm)).join(', ')}`,
  );
  check(
    !land.some((nm) => /Bråten|Bryggan|Hult$|^Ros/.test(nm)) &&
      (N.landKind(st.w, f.house) === 'hills') === land.includes('Berga'),
    'the landmark words',
  );
  check(N.farmName(ctx, new Set(), rand(), strict) === compass[0], 'compass first, in that order');
  check(N.farmName(ctx, new Set(compass), rand(), strict) === land[0], 'landmark when compass names are taken');
  const all = new Set([...compass, ...land]);
  check(
    N.farmName(ctx, all, rand(), strict) === 'Olofsgården',
    `the owner's name (${N.farmName(ctx, all, rand(), strict)})`,
  );
  check(
    N.farmName({ ...ctx, owner: hans }, all, rand(), strict) === 'Hansgården',
    'a given name ending in s takes no other',
  );
  check(N.owner({ ...ctx, owner: { given: 'Ingrid', sex: 'f' } })[0] === 'Ingridgården', "a woman's name is bare");
  check(
    N.farmName(ctx, new Set([...all, 'Olofsgården']), rand(), strict) === `${compass[0]} 2`,
    'a number only when all fail',
  );
  check(
    N.farmName(ctx, new Set(compass), rand()) === N.farmName(ctx, new Set(compass), rand()),
    'the same stream gives the same name',
  );
  // position, feature, age
  const POS = {
    height: ['Övergården', 'Uppgården', 'Nedergården'],
    near: ['Mellangården', 'Hemgården', 'Innergården'],
    out: ['Yttergården', 'Bortgården'],
  };
  for (const g of farms) {
    const c = { ...ctx, f: g },
      pos = N.position(c, N.tileRand(g.house)),
      d = VB['sim/hex'].hexSteps(st.w, v.center, g.house);
    const dh = st.w.he[g.house] - st.w.he[v.center];
    check(
      pos.every((nm) => Object.values(POS).flat().includes(nm)) && !dupes(pos).length,
      `${g.name}: position names (${pos})`,
    );
    check(
      pos.includes('Mellangården') === (d >= 1 && d <= N.FARMS.near) &&
        pos.includes('Yttergården') === d >= N.FARMS.out,
      `${g.name}: ${d} steps out (${pos})`,
    );
    check(
      pos.includes('Övergården') === (d >= 1 && dh >= N.FARMS.rise) &&
        pos.includes('Nedergården') === (d >= 1 && dh <= -N.FARMS.rise),
      `${g.name}: height (${pos})`,
    );
    const feat = N.feature(c);
    check(
      feat.length >= 1 && feat.every((nm) => /gården$/.test(nm)) && !dupes(feat).length,
      `${g.name}: feature names (${feat})`,
    );
    check(
      feat.includes('Strandgården') === [0, 1, 2, 3, 4, 5].some((k) => st.w.water[st.w.nb[g.house * 6 + k]]),
      `${g.name}: the shore at the house`,
    );
  }
  check(N.age({ ...ctx, fresh: true })[0] === 'Nygården', 'a farm built in play is the new farm');
  const big = { fields: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    small = { fields: [] },
    mid = { fields: [1, 2] };
  check(N.age({ f: big, farms: [big, small, mid] }).join() === 'Storgården,Gammelgården', 'the farm of most fields');
  check(
    N.age({ f: small, farms: [big, small, mid] }).join() === 'Lillgården,Gammelgården' &&
      N.age({ f: mid, farms: [big, small, mid] }).join() === 'Gammelgården',
    'the farm of fewest fields, and one between',
  );
  // the order by weight: every culture's preference names every generator, and the first of six leads 6 times in 21
  check(
    Culture.NAME_PREFS.farm.slice().sort().join() === Object.keys(N.FARM).sort().join(),
    'the preference names every farm generator',
  );
  let lead = 0,
    last = 0;
  const prefs = Culture.NAME_PREFS.farm;
  for (let k = 0; k < 2100; k++) {
    const o = N.farmOrder(prefs, N.tileRand(k, 7));
    if (o[0] === prefs[0]) lead++;
    if (o[0] === prefs[5]) last++;
  }
  check(
    lead > 520 && lead < 680 && last > 60 && last < 140,
    `of 2100 orders the first preference leads ${lead} (600) and the last ${last} (100)`,
  );
  // a village's farms mix the kinds: no village of 6 farms or more is named by one generator alone
  const kindOf = (nm) =>
    compass[0] && /^(Norr|Söder|Öster|Väster)gården$/.test(nm)
      ? 'compass'
      : Object.values(POS).flat().includes(nm)
        ? 'position'
        : /gården$/.test(nm)
          ? 'other'
          : 'landmark';
  for (const u of st.villages) {
    const nm = u.farmsteads.map((id) => st.farmsteads[id].name);
    if (nm.length >= 6) check(new Set(nm.map(kindOf)).size >= 2, `${u.name}: farms of one kind of name (${nm})`);
  }
  out.push(`farms of ${v.name}: ${farms.map((g) => g.name).join(', ')}`);
}
// 3. Village names (VB-399): one function by the site, from a stream of the centre tile's own (seed 14; 2 until house sites were scored
// by what they carry, where two villages came to 7 farms)
{
  const st = Sim.seed(world(14), 14, 'populous'),
    many = st.villages.filter((v) => v.farmsteads.length >= 2);
  const vctx = (v) => ({ w: st.w, site: v.center, founder: null, mother: null });
  // joining: the link -e-, no vowel against a vowel, no part joined to itself, three of a letter made two
  check(
    N.join('Ek', 'by') === 'Ekeby' && N.join('Ek', 'vik') === 'Ekvik' && N.join('Al', 'by') === 'Alby',
    'the link -e- of some trees before -by',
  );
  check(
    N.join('Furu', 'ö') === null && N.join('Grå', 'åker') === null && N.join('Sand', 'ö') === 'Sandö',
    'a vowel against a vowel',
  );
  check(N.join('Berg', 'berga') === null && N.join('Lund', 'lunda') === null, 'a part joined to itself');
  check(N.join('Hall', 'lunda') === 'Hallunda' && N.join('Sten', 'näs') === 'Stennäs', 'three of a letter');
  // every ending takes kinds that exist, and every pair that joins gives a name of one capital and letters only
  const all = new Set();
  for (const x of N.END)
    for (const t of x.takes) {
      check(!!N.FIRST[t], `-${x.e} takes ${t}, which is no kind of first part`);
      for (const a of N.FIRST[t] || []) {
        const nm = N.join(a, x.e);
        if (nm) {
          all.add(nm);
          check(/^[A-ZÅÄÖ][a-zåäö]+$/.test(nm), `the name ${nm}`);
        }
      }
    }
  check(all.size >= 250, `the old layer makes ${all.size} names`);
  for (const bad of ['nes', 'säter', 'tuna', 'hult'])
    check(![...all].some((nm) => nm.endsWith(bad)), `an old village ends in -${bad}`);
  // the site: an ending only where the ground suits it
  for (const v of many) {
    const g = N.ground(st.w, v.center),
      offers = N.site(vctx(v), N.tileRand(v.center, 1));
    check(
      offers.length >= 12 && !dupes(offers).length,
      `${v.name}: ${offers.length} names offered, ${dupes(offers).length} repeated`,
    );
    for (const nm of offers) {
      if (/(vik|näs)$/.test(nm)) check(g.water > 0, `${nm} offered with no water within ${N.VILLAGE.reach} steps`);
      if (/berga$/.test(nm)) check(g.hills >= N.VILLAGE.hill, `${nm} offered with ${g.hills} hill tiles`);
      if (/ö$/.test(nm)) check(g.isle, `${nm} offered on the main land`);
    }
  }
  // the same site gives the same name; taken names are passed over, and a number comes only when all are taken
  const v = many[1],
    name = (taken, order) => N.villageName(vctx(v), taken, N.tileRand(v.center, 1), order);
  const first = name(new Set()),
    offers = N.site(vctx(v), N.tileRand(v.center, 1));
  check(first === name(new Set()) && first === offers[0], 'the same stream gives the same village name');
  check(name(new Set([first])) === offers[1], 'a taken village name is passed over');
  check(name(new Set(offers)) === `${first} 2`, 'a number only when every offer is taken');
  // the old centre: one village of the map, its largest, and no other bears such a name
  const holy = /(tuna|vi)$/,
    big = many.reduce((a, b) => (b.farmsteads.length > a.farmsteads.length ? b : a));
  check(
    N.PLACE.central(vctx(v), N.tileRand(v.center, 1)).every((nm) => holy.test(nm) || nm === 'Tuna'),
    "the centre's names",
  );
  check(
    holy.test(big.name) && st.villages.filter((u) => holy.test(u.name)).length === 1,
    `one old centre, the largest (${big.name})`,
  );
  // a daughter village (VB-400): by its founder or its mother village, the founder's the likelier; then by its site
  const m = many[0],
    at = many[2].center,
    dctx = (given, sex) => ({ w: st.w, site: at, founder: given ? { given, sex } : null, mother: m });
  const stream = () => N.tileRand(at, 2),
    ends = new RegExp(`(${N.NEW_END.map((x) => x.e).join('|')})$`);
  const erik = N.founder(dctx('Erik', 'm'), stream()),
    hans = N.founder(dctx('Hans', 'm'), stream()),
    ingrid = N.founder(dctx('Ingrid', 'f'), stream());
  check(
    erik.length >= 2 &&
      erik.every((nm) => /^Eriks/.test(nm) && ends.test(nm)) &&
      erik.some((nm) => /(torp|böle)$/.test(nm)),
    `Erik's (${erik})`,
  );
  check(
    hans.join() === erik.map((nm) => nm.replace('Eriks', 'Hans')).join(),
    `a name ending in s takes no other (${hans})`,
  );
  check(ingrid.join() === erik.map((nm) => nm.replace('Eriks', 'Ingrid')).join(), `a woman's name is bare (${ingrid})`);
  check(
    N.founder({ ...dctx('Anna', 'f') }, stream()).every((nm) => !/aö$/.test(nm)),
    "no vowel against a vowel in a founder's name",
  );
  const mo = N.mother(dctx(null), stream());
  check(
    /^(Norrby|Sörby|Väsby|Ösby)$/.test(mo[0]) && mo[1] === 'Nyby' && mo.includes('Lill' + m.name.toLowerCase()),
    `the mother's (${mo})`,
  );
  check(
    !N.founder({ ...dctx('Erik', 'm'), founder: null }, stream()).length &&
      !N.mother({ ...dctx(null), mother: null }).length,
    'no founder, no mother',
  );
  let byFounder = 0;
  for (let k = 0; k < 400; k++)
    if (/^Eriks/.test(N.villageName(dctx('Erik', 'm'), new Set(), N.tileRand(at, 100 + k)))) byFounder++;
  check(byFounder > 260 && byFounder < 340, `the founder's name ${byFounder} times in 400 (3 in 4)`);
  const some = new Set([...erik, ...mo]);
  const last = N.villageName(dctx('Erik', 'm'), some, stream());
  check(!some.has(last) && !/ \d+$/.test(last), `a daughter's name by its site when the others are taken (${last})`);
  out.push(`a daughter of ${m.name}: ${erik[0]}, ${ingrid[0]}, ${mo[0]}`);
  out.push(
    `villages of seed 14: ${many
      .slice(0, 6)
      .map((u) => u.name)
      .join(', ')}; ${all.size} names in the old layer`,
  );
}
if (failed) process.exit(1);
console.log(`names ok: ${out.join('; ')}`);
