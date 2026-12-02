// @sys vb [kernel]: module namespace and the convention for registering modules
import type { State } from './types.ts';
// ===== Modules =====
// src/<path>.js is an ES module, read as VB['<path>'] by the tests, the tools and the page (src/load.js builds VB). A module imports what
// it needs: import { bfs } from './hex.ts'; and only modules listed before it in src/manifest.json, which src/load.js imports in that
// order, so the modules run in the manifest's order (VB-378; Kim, VB-1943). Grep `from './hex.ts'` or `'sim/hex'` to find its users.
// This module: the work counters and the migrations, which the others read as `import * as VB from './vb.ts'`.
// Work measurements only: never part of st or an input to a simulation decision. A module declares each counter at load, beside
// the loop it counts: VB.counter(name, meaning) (VB-1934; `grep -rn "VB.counter('" src`). VB.COUNTERS is the joined list, name to
// meaning, in the order declared: the modules' load order (src/manifest.json), then each module's own order. Loading the modules
// again (tools/q5.js) starts from this file, so the list is made anew.
export const COUNTERS: Record<string, string> = {};
export const count: Record<string, number> = {};
export const counter = (name: string, meaning: string) => {
  if (Object.hasOwn(COUNTERS, name)) throw new Error(`counter ${name} declared twice`);
  COUNTERS[name] = meaning;
  count[name] = 0;
};
export const resetCounts = () => {
  for (const name of Object.keys(COUNTERS)) count[name] = 0;
};
resetCounts();
// What a load fills in a field an older save lacks, or makes again from the land as loaded (VB-1945): the field's owner declares it at
// load, beside its code, VB.migration(at, fn) (`grep -rn "VB.migration(" src`), here since the owners load before sim/saves; sim/saves
// runs fn(st, data) on every load once the derived fields are rebuilt, in the order of `at` (numbers with room between them, never the
// load order). Two at one place are an error.
// fn(st, data): the state loaded and the save it came from (sim/saves load)
type Migration = { at: number; fn: (st: State, data: { seed: number }) => void };
export const MIGRATIONS: Migration[] = [];
export const migration = (at: number, fn: Migration['fn']) => {
  if (MIGRATIONS.some((m) => m.at === at)) throw new Error(`migration at ${at} declared twice`);
  MIGRATIONS.push({ at, fn });
};
