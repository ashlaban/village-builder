// The statistics page's HTML (tools/stats.js): sections of cards, each a chart from tools/lib/stats-charts.js, over the measured runs.
const { esc, median, fmt, lines, hbars, hist, pyramid, stacks, scatter, CSS, JS } = require('./stats-charts.js');

// Food made, by source (tools/accounts.js's produced; grain net of the seed sown, as the balance counts it)
const FOODS = ['grain', 'milk', 'meat', 'fish', 'gathered'];
// Job kinds (tools/hours.js) in groups: the first rule that matches
const JOB_GROUPS = [
  [
    'fields',
    /^(plow|reap|thresh|sow|break|manure|harrow|hoe|clear|grub|workclear|reclaim|blaze|meadow|leftGrain|stook)/,
  ],
  ['hay & herds', /^(mow|hay|fodder|milk|shear|lead|drove|slaughter|leftHay|herd|graze|butter)/],
  ['fish, hunt, gather', /^(fish|rackfish|gather|hunt|dry|salt|seal|net)/],
  ['house', /^(cook|water|grind|wood|firewood|brew|drink|boilaway|fire|millgrain)/],
  [
    'building',
    /(walls|roof|base|foundation|raise|frame|timber|poles|haul|cobble|fence|quarry|dig|well|repair|mend|rebuild|restore|cart|booth|fell)/i,
  ],
  ['crafts', /./],
];
const JOBS = [...JOB_GROUPS.map((g) => g[0]), 'idle'];
const groupOfJob = (k) => (k === '(idle)' ? 'idle' : JOB_GROUPS.find(([, re]) => re.test(k))[0]);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const pct = (v) => Math.round(v * 1000) / 10;

function page(runs, title, source = '', links = []) {
  const n = runs.length,
    r0 = runs[0],
    endYear = Math.max(...runs.map((r) => r.endYear)),
    // a run cut short (the game stopped on an error): its last logged year, shown on its map
    stopped = (r) => (r.endYear < endYear ? (r.lines.length ? r.lines[r.lines.length - 1].year : r.endYear) : null);
  const endMed = (k) => median(runs.map((r) => r.end[k]));
  const span = (vals) => {
    const v = vals.filter((x) => x != null);
    return v.length && Math.min(...v) !== Math.max(...v) ? fmt(Math.min(...v)) + '–' + fmt(Math.max(...v)) : '';
  };
  const tile = (icon, label, big, small) =>
    `<div class="tile"><div class="ic">${icon}</div><div class="big">${big}</div><div class="lab">${label}</div><div class="rng">${small}</div></div>`;
  const endTile = (icon, label, k) => tile(icon, label, fmt(endMed(k)), span(runs.map((r) => r.end[k])));
  const msAll = runs.map((r) => median(r.lines.map((l) => l.ms)));
  const tiles =
    endTile('👥', 'people', 'pop') +
    endTile('🏠', 'households', 'households') +
    endTile('🌾', 'farms', 'farms') +
    endTile('🏘️', 'villages', 'villages') +
    endTile('👶', 'born', 'born') +
    endTile('✝️', 'died', 'died') +
    tile('⏱️', 'ms a game day', fmt(median(msAll)), span(msAll));
  const maps = runs
    .map(
      (r) =>
        `<figure class="map" id="seed-${r.seed}"><img loading="lazy" src="${esc(r.img)}" alt="seed ${r.seed}"><figcaption><b>seed ${r.seed}</b><span>👥 ${r.end.pop}</span><span>🌾 ${r.end.farms}</span><span>🏘️ ${r.end.villages}</span><span>✝️ ${r.end.died}</span>${stopped(r) ? `<span class="cut">⚠️ stopped in year ${stopped(r) + 1}</span>` : ''}</figcaption></figure>`,
    )
    .join('');
  const tl = (f) => runs.map((r) => ({ seed: r.seed, pts: f(r) }));
  const perYear = (k) => tl((r) => r[k].map((v, y) => [y, v]).filter((p) => p[0] >= 1));
  const snap = (f) => tl((r) => r.snaps.map((s) => [s.year, f(s)]).filter((p) => p[1] != null));
  const probe = (f) => tl((r) => r.snaps.map((s) => [s.year + 1, f(s)]).filter((p) => p[1] != null)); // a save's probe is the year after
  const all = (k) => runs.flatMap((r) => r[k]);
  const card = (icon, t, svg, why) =>
    `<section class="card"><h3><span class="ic">${icon}</span>${t}</h3>${svg}${why ? `<details><summary>what is this?</summary><p>${why}</p></details>` : ''}</section>`;
  // deaths by cause
  const causes = [...new Set(runs.flatMap((r) => Object.keys(r.causes)))];
  const causeRows = causes
    .map((c) => ({ label: c, v: sum(runs.map((r) => r.causes[c] || 0)) / n, dots: runs.map((r) => r.causes[c] || 0) }))
    .sort((a, b) => b.v - a.v);
  // food and jobs, all seeds pooled, a row a probe year
  const years = [...new Set(runs.flatMap((r) => r.snaps.map((s) => s.year)))].sort((a, b) => a - b);
  const pooled = (key, groupOf) =>
    years
      .map((y) => {
        const parts = {};
        for (const r of runs) {
          const s = r.snaps.find((x) => x.year === y);
          for (const [k, v] of Object.entries((s && s[key]) || {})) parts[groupOf(k)] = (parts[groupOf(k)] || 0) + v;
        }
        return { label: `y${y + 1}`, parts };
      })
      .filter((r) => Object.keys(r.parts).length);
  const foodRows = pooled('food', (k) => k),
    jobRows = pooled('jobs', groupOfJob);
  // the job kinds of the last probe year, as shares of each seed's hours
  const lastJobs = runs.map((r) => r.snaps[r.snaps.length - 1].jobs).filter(Boolean);
  const kinds = [...new Set(lastJobs.flatMap((j) => Object.keys(j)))].filter((k) => k !== '(idle)');
  const kindRows = kinds
    .map((k) => {
      const dots = lastJobs.map((j) => pct((j[k] || 0) / (sum(Object.values(j)) || 1)));
      return { label: k, v: sum(dots) / (dots.length || 1), dots };
    })
    .sort((a, b) => b.v - a.v)
    .slice(0, 15);
  // villages: people at the first save against the last
  const vPts = runs.flatMap((r) =>
    [...r.villagePeople.entries()]
      .filter(([, a]) => a.length > 1)
      .map(([name, a]) => [a[0].n, a[a.length - 1].n, `${name} (seed ${r.seed}): ${a.map((x) => x.n).join(' → ')}`]),
  );
  const grew = vPts.filter((p) => p[1] > p[0]).length,
    shrank = vPts.filter((p) => p[1] < p[0]).length,
    y0 = r0.saves[0].year;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="claude:search" content="Statistics of generated island archipelagos from a village-building simulation: a painted map of each seed with fields, roads and village land, summary tiles, timelines of people, births, deaths, herds and trade, and distributions of ages, households, jobs, food and wealth. A data report page that reads on a phone."><style>${CSS}</style></head><body><main class="viz-root">
<header><h1>${esc(title)}</h1><p class="sub">${esc(r0.scenario)} · ${r0.cols}×${r0.rows} map · ${n} seeds · ${endYear} years</p>${runs.some(stopped) ? `<p class="note">⚠️ ${runs.filter(stopped).length} of the ${n} runs stopped early on a game error; their numbers at the end are from their last save.</p>` : ''}</header>
${links.length ? `<nav class="jump others">📚 ${links.map((l) => `<a href="${esc(l.href)}">${esc(l.text)}</a>`).join('')}</nav>` : ''}
<nav class="jump"><a href="#maps">🗺️ Maps</a><a href="#years">📈 Years</a><a href="#villages">🏘️ Villages</a><a href="#food">🥣 Food</a><a href="#jobs">🔨 Jobs</a><a href="#wealth">⚖️ Wealth</a><a href="#people">👥 People</a></nav>
<div class="tiles">${tiles}</div>
<p class="note">Big number: the middle seed at the end. Small: lowest–highest seed.</p>
<h2 id="maps">🗺️ The archipelagos</h2>
<p class="legend"><i class="k f"></i>field <i class="k m"></i>meadow <i class="k h"></i>farmstead <i class="k v"></i>village land · tap a map to zoom</p>
<div class="maps">${maps}</div>
<h2 id="years">📈 Over the years</h2>
<p class="note">Gray: one line a seed. <b class="medk">Blue</b>: the middle seed. Touch a chart to read a year.</p>
<div class="grid">
${card('👥', 'People', lines(tl((r) => r.lines.map((l) => [l.year, l.pop]))), 'Living people at the end of each year, from the run log.')}
${card('👶', 'Born a year', lines(perYear('births')), 'Children born in the archipelago each year (arrivals from outside not counted).')}
${card('✝️', 'Died a year', lines(perYear('deaths')))}
${card('💍', 'Weddings a year', lines(perYear('marriages')))}
${card('🏠', 'Households', lines(snap((s) => s.households)), 'Counted at each save, so the line joins a few points.')}
${card('🐄', 'Cattle', lines(snap((s) => s.cattle)), 'Head of cattle (oxen, cows, calves) at each save.')}
${card('🐑', 'Sheep', lines(snap((s) => s.sheep)), 'Ewes, rams and lambs at each save.')}
${card('🔁', 'Swaps a year', lines(perYear('swaps')), 'Trades between households (the swap events of the record), each year.')}
${card('🎁', 'Gifts a year', lines(perYear('gifts')), 'Gifts of food or goods between households, each year.')}
${card('⏱️', 'Speed: ms a game day', lines(tl((r) => r.lines.map((l) => [l.year, l.ms]))), 'Milliseconds of computer time to play one game day, each year. The budget is 200. The seeds may have run on different machines, which alone can differ by about a third.')}
${card('⏱️', 'ms a game day per 1,000 people', lines(tl((r) => r.lines.filter((l) => l.pop).map((l) => [l.year, (l.ms * 1000) / l.pop]))), 'The speed above over the number of people: flat if the cost grows only with the people, rising if it grows with history or with pairs.')}
</div>
<h2 id="villages">🏘️ Villages growing and shrinking</h2>
<div class="tiles">${tile('📈', 'grew', grew, '')}${tile('📉', 'shrank', shrank, '')}${tile('➖', 'same', vPts.length - grew - shrank, '')}</div>
<div class="grid">
${card('🏘️', 'People in each village: first count → the end', scatter(vPts, { xlabel: 'first count', ylabel: 'at the end' }), `A dot a village, all seeds: across, its people at the first save it was there (year ${y0} for the oldest); up, at the end. Above the dashed line (green) it grew; below (red) it shrank. Touch a dot for its name and its count at each save.`)}
${card('🏘️', 'Farms a village', hist(all('farmsPerVillage'), 2, { xlabel: 'farms' }), 'Farmsteads in each village at the end.')}
</div>
<h2 id="food">🥣 Food</h2>
<div class="grid">
${card('🥣', 'Food made, by source', stacks(foodRows, FOODS), 'All seeds together, in the year after each save: grain harvested less the seed sown, milk, meat, fish and gathered food (tools/accounts.js, as the balance counts it).')}
${card('⚖️', 'Food made over need', lines(probe((s) => s.overNeed)), 'All food made in the archipelago over what its people need to eat, in the year after each save. 1 is just enough.')}
</div>
<h2 id="jobs">🔨 Jobs</h2>
<div class="grid">
${card('🔨', 'Hours by kind of work', stacks(jobRows, JOBS), 'Working hours of everyone of 7 and over, all seeds together, in the year after each save, by the kind of job; idle is a working hour with no job (tools/hours.js).')}
${card('🔨', 'The 15 biggest jobs, % of hours', hbars(kindRows, { unit: '%' }), 'In the last measured year. Bar: the mean over the seeds; dots: each seed.')}
</div>
<h2 id="wealth">⚖️ Wealth</h2>
<div class="grid">
${card('🌾', 'Land inequality (Gini of fields)', lines(probe((s) => s.spread && s.spread.giniFields)), '0: every household holds as many fields; 1: one holds them all. The year after each save.')}
${card('🌾', 'Grain inequality (Gini of grain)', lines(probe((s) => s.spread && s.spread.giniGrain)), 'As above, for the grain households hold.')}
${card('🧺', 'Grain a person', hist(all('grainPerPerson'), 50, { xlabel: 'rations', max: 1000 }), 'Grain held per member of each household at the end. A person eats about one ration a game day.')}
${card('🐄', 'Herd a household', hist(all('headsPerHousehold'), 2, { xlabel: 'head', max: 30 }), 'Cattle and sheep of each household at the end.')}
${card('🌾', 'Fields a farm', hist(all('fieldsPerFarm'), 1, { xlabel: 'fields' }), 'Fields held by each farm at the end.')}
</div>
<h2 id="people">👥 People</h2>
<div class="grid">
${card('🧓', 'Ages at the end', pyramid(all('ages'), n), 'People alive at the end, in 5-year age bands, averaged over the seeds.')}
${card('🏠', 'Household size', hist(all('hhSizes'), 1, { xlabel: 'people', max: 14 }), 'People in each household at the end, all seeds together.')}
${card('✝️', 'Deaths by cause', hbars(causeRows), 'Bar: deaths a seed over the whole run (mean). Dots: each seed.')}
${card('⚰️', 'Age at death', hist(all('deathAges'), 5, { xlabel: 'years', max: 80 }), 'Everyone who died during the runs, by age.')}
${card('👶', 'Children a woman', lines(probe((s) => s.people && s.people.birthsAWoman)), "Total fertility in the year after each save: the children a woman would have at that year's rates.")}
${card('🍼', 'Died before 15', lines(probe((s) => s.people && s.people.diedBefore15)), "Share of children who would die before 15 at that year's rates.")}
</div>
<footer>Made by tools/stats.js from the runs' saves and logs, and a probe year after each save.${source ? ' Runs: ' + esc(source) + '.' : ''}</footer>
</main><div id="tip"></div><script>${JS}</script></body></html>`;
}

module.exports = { page, FOODS, JOBS, groupOfJob };
