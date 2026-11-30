// VB-1942: a field's owner is the module that carries its `@state` line. The header of a line names its fields, up to the first colon
// (or ` is `, or ` (`): `// @state st.a, st.b:`, `// @state st.a,b:` (a bare name keeps the entity before it), `// @state st.offers[]:`
// (the brackets are the field's shape, not its name). Markers after the names say what the line alone cannot:
//   @cache        the field is a cache of other state (tests/caches.js compares it); the owner is still the line's module
//   @signal       a flag the page clears (st.visualDirty): written by anyone, owned by no module
//   @of MODULE    the line documents a field outside its owner (sim/scenarios lists what a fresh state holds): MODULE owns it
//   @open         no module owns the field yet: several write it (each such write was outside the line's module when VB-1942 read the
//                 owners from the lines); the owner check skips it until a task gives it one
// Only the lines of the modules the owner check covers count (culture and src/sim; gen describes the world it makes, and the simulation
// owns what it writes after), and not those of the creators unless marked. A field named by unmarked lines of two modules, or by an unmarked line and an `@of` of another, is an error.
// src/owners.json keeps what no line can say: the creators, the exempt, plannedOwners, the id-typed fields, and in its `fields` the page
// flags (signals, which several modules document in prose) and any field a line cannot place (w.fresh: its line and its @notstock tag are
// gen/water's, and tools/stocks.js wants the tag beside the line); its entries win over the lines.
const fs = require('fs'),
  path = require('path');
const { readSource } = require('./source.js');
const ROOT = path.join(__dirname, '../..');
const inScope = (mod) => mod === 'culture' || mod.startsWith('sim/');
const SHAPE = /(\[\]|\{\}|<>)+$/;
// The fields one header names, in order, each with its markers: [{ name, cache, signal, open, of }]
function parseHeader(line) {
  const m = line.match(/\/\/\s*@state\s+(.*)$/);
  if (!m) return null;
  let head = m[1];
  const cut = head.search(/:| is | \(/);
  if (cut >= 0) head = head.slice(0, cut);
  const out = [];
  let entity = null;
  for (let part of head.split(',').map((x) => x.trim())) {
    const marks = { cache: false, signal: false, open: false, of: null };
    part = part
      .replace(/\s+@of\s+(\S+)/, (_, mod) => ((marks.of = mod), ''))
      .replace(/\s+@(cache|signal|open)\b/g, (_, k) => ((marks[k] = true), ''))
      .trim();
    const dotted = part.match(
      /^([a-z]+(?:\.[A-Za-z_]\w*(?:\[\]|\{\}|<>)*)*?)\.([A-Za-z_]\w*)((?:\[\]|\{\}|<>)*(?:\.[A-Za-z_]\w*)?)$/,
    );
    const bare = part.match(/^([A-Za-z_]\w*)(?:\[\]|\{\}|<>)*$/);
    let name = null;
    if (dotted) {
      name = `${dotted[1]}.${dotted[2]}${dotted[3]}`.replace(SHAPE, '');
      entity = name.replace(/\.[A-Za-z_]\w*$/, '');
    } else if (entity && bare) name = `${entity}.${bare[1]}`;
    if (name) out.push({ name, ...marks });
  }
  return out;
}
// { fields: {field: owner | {owner, category: 'cache'} | 'signal'}, where: {field: 'src/x.js:N'}, errors: [...] }
// skip: modules whose unmarked lines name no owner (src/owners.json's creators: sim/scenarios lists what a fresh state holds)
function stateOwners(
  manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/manifest.json'), 'utf8')),
  { skip = [] } = {},
) {
  const claims = new Map(),
    errors = [];
  for (const f of manifest) {
    const mod = f.replace(/\.(js|ts)$/, '');
    if (!inScope(mod)) continue;
    readSource('src/' + f)
      .split('\n')
      .forEach((line, i) => {
        for (const h of parseHeader(line) || []) {
          if (skip.includes(mod) && !h.of && !h.signal) continue;
          const list = claims.get(h.name) || claims.set(h.name, []).get(h.name);
          list.push({ mod, where: `src/${f}:${i + 1}`, ...h });
        }
      });
  }
  const fields = {},
    where = {};
  for (const [name, list] of claims) {
    if (list.some((c) => c.open)) continue;
    const owners = new Set(list.map((c) => (c.signal ? 'signal' : c.of || c.mod)));
    const own = list.filter((c) => !c.of && !c.signal),
      cache = list.some((c) => c.cache);
    if (owners.size > 1 || new Set(own.map((c) => c.mod)).size > 1) {
      errors.push(
        `${name}: @state lines name more than one owner (${list.map((c) => `${c.where}${c.of ? ' @of ' + c.of : ''}`).join(', ')}); ` +
          'keep the unmarked line in the owner and mark the others `@of OWNER`',
      );
      continue;
    }
    const owner = [...owners][0];
    fields[name] = owner === 'signal' ? 'signal' : cache ? { owner, category: 'cache' } : owner;
    where[name] = (own[0] || list[0]).where;
  }
  return { fields, where, errors };
}
module.exports = { stateOwners, parseHeader };
