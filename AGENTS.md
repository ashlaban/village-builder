# Village builder: guide for agents

A village builder proof of concept on a generated hex archipelago: one `index.html` (PixiJS 8), built from `src/`; it loads PixiJS
(jsDelivr) and the fonts (Google Fonts), so it needs a network connection.

Documents. Read the section you need, not the whole file: `node tools/doc.js FILE "Heading"`, or `--toc` for the contents with sizes.
- `design.md`: the design, snapshot v0.4, a lean core (status, labels, section 1 with the principles) whose sections 2 to 17 are a file each in `docs/design/`, one document with it (read any section by `node tools/doc.js design.md "Section"`); a skeleton each slice's plan fills in (v0.3 is `docs/design-v0.3.md`; refs written before
  3 November point there; its change log is `docs/design-changelog.md`). Read-only but for design and review tasks; a point marked "Under revision" stands until its slice's plan rewrites it.
- `BACKLOG.md`: open tasks, one file each in `backlog/`, done ones in `BACKLOG_ARCHIVE.md`; its last section, "How this backlog works",
  holds the task rules (statuses, archs and phases, the refactor rules). Read and change it with `tools/backlog.js`, not through its tables.
- `QUESTIONS.md`: the questions only Kim can answer (Deciding without Kim), answered ones in `QUESTION_ARCHIVE.md`; read, answer and move
  them with `tools/questions.js`. `docs/tuning.md`: the parameters and measured shortfalls that wait for a tuning run Kim starts.
- `docs/slices.md`: the slices (vertical slices, each an arch of the backlog), what each brings, and their order; `docs/cost.md`: the
  late-game budget, the ten rules for cost and cheap measurement; `docs/roadmap.html` (made by `tools/roadmap.js`, not committed): the
  timeline of what was built when, and the estimate of when the rest is done.
- `docs/principles-concordance.md`: cite a principle by name, never a bare number; its table resolves the old numbers (1 to 21) that
  task files, plans and PRs of 12 to 20 November cite.
- `docs/architecture/target-v2.md`: where the code is going (five layers and presentation; principles in section 2; Kim's decisions in section 8). A target,
  not design: where it changes a Decided point of `design.md`, a design pass comes first (its section 11).
- `docs/architecture/modules.md`: where each system lives; `docs/architecture/ownership.md`: who writes each piece of state.
- `REVIEW.md`: the latest review of design against code; earlier reviews are `docs/review-*.md`.
- `docs/balance/`: the balance map (what holds the game in balance at the macro scale): `README.md` for where it stands, `cards.md` for the
  mechanisms, `findings.md` for the experiments of 12 November; its `mocks/` are throwaway research scripts, not game code.

## Taking a task

1. Take the first ready task from `node tools/backlog.js next`. Run `node tools/brief.js ID` for its criteria, design sections and task-specific rules.
2. Resolve open decisions using **Deciding without Kim** below. Record each decision and reason.
3. Work in small commits and run `npm test` after each change. For a refactor, run focused checks and, where needed, compare against the starting commit with `node tools/same.js`.
4. Before the last commit run `npm run format` and `npm run verify`. For page changes also run `node tests/smoke.js` and the affected browser tests. Hard failures block merging. See `docs/testing.md` for coverage. A nightly failure gets its own repair task.
5. Review, with no orchestrator (VB-1619): commit; `node tools/review.js eligible ID`. For `review`, start a fresh `vb-review` sub-agent
   (Sonnet for S, Opus for M and L, the strongest for a plan) with only `Review ID; base <merge-base>; head <sha>`. On `revise`, revise once,
   in at most 30 calls: each blocking finding mended with a test that fails at the reviewed commit, or rebutted in the findings file; each
   advisory mended or declined; then `review.js confirm ID --reviewed SHA`. No second review. The PR's Review section: arm, verdict, outcomes.
6. Tick the criteria met. For an outstanding measurement or missed target, leave its criterion unticked, give the reason and report the available evidence at PR closeout. Mark complete work with `node tools/backlog.js done ID`. Work left undone does not hold the task: a criterion that waits on another task, or that this session could not build, stays unticked naming the task that carries it (opened now if none does), and the task is `done`. `needs-review` is for a question only Kim can answer, with its proposed answer in `QUESTIONS.md` (Kim, 25 November). Limit task notes to ten lines of decisions, reasons and outstanding work. A session that worked on one task alone measures itself last, `node tools/agent-usage.js --label worker --task ID --review work/review/ID.json --out docs/agents/usage` (not reviewed: `--arm control` or `ineligible`), and commits the file (the token use page, `tools/usage-page.js`, reads it); in an orchestrated run the orchestrator measures.
7. Open the PR. For size M or a new module or state field, lead with its reads, writes, new coupling and the reason for any new abstraction or special case. For behaviour changes, report whether households were better off. Under **Targets**, give before, after, residual and cause for each target moved or intended to move, then count the other outstanding targets. Only Kim changes targets or starts a tuning run. Keep lint and ownership baselines as ratchets.

Measure behaviour before and after once on the final PR result, or at nightly wrap-up on the merged branch. Measure within a task when its criterion names a number to move or when tuning. A refactor reports what became simpler and lists each intentional behaviour change.

A chain of one-task sessions (`/task`) run one after another by a coordinator is `/chain SIZE [N]`; a night of sub-agents side by side, a PR a task, is `/night [N]` (`.claude/skills/`). In an orchestrated run, follow `.claude/agents/vb-task.md`. Send closeout details through the inbox. The orchestrator updates shared records and opens the PR. Hand over at 120 model calls, or past the context threshold at a boundary (`vb-task.md`, step 8).

### Spending turns
Every model call re-reads the whole context, so a task's cost grows faster than its calls (the token use page, `docs/usage.html`).
- Send independent reads and searches together, in one message: several greps, file sections or `doc.js` headings at once, not one a call.
- Read a function or a section whole, once, not in windows of a few lines.
- Make a file's edits in one call, and check the result in the same call (the diff, or the focused test), not in a call of its own.
- Run `node tools/inbox.js calls` with each `npm test`. Past its context threshold, a session hands the rest of its task to a fresh `vb-task` sub-agent at the next boundary (`docs/agents/handover.md`).

## Deciding without Kim

Ask Kim when a change revises a Decided design mechanism or gives the player a capability outside existing systems. Set the task to `needs-review` and record the question with a proposed answer. Extending an existing crop system to another crop is an ordinary implementation decision. For other choices, apply the design principles in `design.md`, record your reason and continue. Surface close calls below. Enforcing a Decided rule needs no approval. A measured defect may justify adjusting a named bound while preserving its mechanism. Record the bound in the design and report its before-and-after effect. Agents decide tooling under target-v2. Kim decides when changes that hold up other tasks go ahead.

For local parameter experiments, try at most five short runs. Record seeds, map, values and results. Report a formula fix before and after, and record out-of-scope balance shortfalls in `docs/tuning.md`.

### Surfacing
What Kim should see is surfaced, never waited for. A task notes, in its task file and in the inbox (`node tools/inbox.js note`; with
no orchestrator, in its PR):
- **A principle candidate**, when a decision had no principle to rest on, when two principles pulled apart, or when it is the third
  decision of one kind: one line of the rule proposed, and the decisions behind it (`candidate`).
- **A teleport found**, or an act with no pawn: one line, where and what (`teleport`, `act`). It gets no task of its own:
  `inbox.js apply` adds it to its kind's open collecting task ("Teleports found, collected", "Acts with no pawn, collected"; with no
  orchestrator, `node tools/backlog.js collect teleport|act where= what= from=<its ID>`), which a slice's wrap-up sweeps.
- **A rule built that `design.md` does not say** (a worker never edits it): one line, its section and the rule with its numbers
  (`design`). It is collected like a teleport, `node tools/backlog.js collect design where=<section> what=<rule> from=<its ID>`, for a
  design pass with Kim (Kim, 25 November).
- **A close call**: a decision another agent could as well have made the other way (`decision`).

The orchestrator gathers these at the head of the night's PR, under "For Kim" (`node tools/inbox.js report`): the candidates first,
then the teleports and the close calls, one line each. Kim accepts a candidate into the design principles or strikes it; until then the decision made stands.

## Commands
Every tool under `tools/` answers `--help` with its options, without running: read that, not its source (a new tool starts with
`tools/help.js`). The full reference, with each tool's cadence, fixtures and measures, is `docs/commands.md`: grep it for a name.
- Writing a task, wherever it is written, its `Touches:` line included: `docs/agents/tasks.md`. Which tasks may run side by side, by the
  functions they edit and the branches in flight: `node tools/lanes.js [N]`; what one task would meet: `node tools/lanes.js --check ID`.
- A task's brief: `node tools/brief.js ID`. Backlog: `node tools/backlog.js next|list|show ID [--brief]`; `done`, `set`, `new`, `collect`,
  `close-arch`, `sync` change it.
- Before merging main into a branch: `git fetch origin main && node tools/renumber.js --onto origin/main`, which moves the branch's new task
  IDs that main took meanwhile (VB-1680); the merge drivers (`tools/merge.js`, set by `npm install`) then merge the backlog and lists.
- Inbox, in an orchestrated run: `node tools/inbox.js start|claim|note|calls|result` (a sub-agent), `init|status|apply|report|results`.
- Questions: `node tools/questions.js list|show VB-NNN|answer|archive`. Documents: `node tools/doc.js [FILE] [--toc] [QUERY]`.
- Format: `npm run format` after editing `src/` (Prettier). `index.html` is derived and not in the repository (VB-450): never commit it. The
  page's tests and tools build their own copy, and the Pages workflow builds the site's; `node build.js` writes one to open by hand.
- Tests (`// @suite` headers read by `tests/lib/tiers.js`, `docs/testing.md`): `npm test`, fast, 10 seconds; `npm run verify`, fast and integration, 40 seconds; one
  script, `node tests/NAME.js`. The extended tier, the fixtures, the bench and the bands run at night, never in a task. A new check is
  built on a small constructed state (`tests/tiny.js`, `tests/lib/probe.js`) and opens with a `// @suite TIER` line.
- No golden file: a refactor that claims its behaviour unchanged shows it with `node tools/same.js --base REF`, REF the commit it started from.
- Inspect a run: `node tools/sim.js --scenario founders --seed 7 --map small --years 10 [--report NAME] [--save FILE|--load FILE]`.
- Numbers before and after: `node tools/balance.js` (food by source against need), `node tests/counters.js` (work counters; `--update`
  records an intended change), `node tools/targets.js` (each target's latest value and residual), `node tools/sim.js --report accounts
  [--json]` (VB-403: the year's food account closed to `unexplained`, people, spread, goodwill, labour and the balance properties).
- Baselines that only fall: `node tests/lint.js --update`, `node tests/ownership.js --update`, `node tests/types.js --update` (type errors per file of `src/` under `tsc` with `strict`; every file is at zero since 2 Dec, VB-384, and a new file starts at zero).
- In `docs/commands.md` only: fixtures, bands, cost growth, the review tools (`hours`, `stocks`, `store-flows`), `gossip`, `rules`,
  `writes`, `calibrate`, `shot`, `village-shot`, `cover`, `bench`, `agent-usage`.

## Finding things
- Find a thing by the grep of its declaration, not by a list file (VB-1406): module map `grep -rn "^// @sys" src`; state schema and
  owners `grep -rn "@state" src`, the fields' types `src/types.ts` (a new field gets a line there, `tests/state-types.js`); tunables `grep -rn "@tunable" src`, beside the tables of `src/sim/rules.ts` that several domains read
  (VB-419); verbs `grep -rn "register('" src`; work counters `grep -rn "VB.counter('" src`; job kinds `grep -rn "const KINDS = " src`. A module needs no list: `src/load.js` is
  generated by `node tools/modules.js --load` and the modules run in the order of their imports (VB-2123); a layer is the `[layer]` tag of the
  `@sys` line, VB-1941 (`docs/architecture/modules.md`, Adding things).
- Source is read through `readSource(file)` (`tools/lib/source.js`), never `readFileSync`, so that `.ts` is read as JavaScript.
- The terrain's codes, names and grid (`B`, the biomes' names, `treeStage`, `ROCK`, `DEPOSIT`, `hexLocator`, `csample`, a river's kind)
  are `src/world/*` (VB-1501): read them there, not through the `gen` facade, which is the generator and the bake.
- A module and its users: grep its file in imports, `from './hex.ts'` or `/hex.ts'`, and `VB['<key>']` in the tests, tools and page (VB-378).
- The simulation's modules are TypeScript files that Node runs as they are, by stripping their types (VB-380): Node 22.18 or later (`engines` in `package.json`). Imports name the `.ts` extension, and only erasable syntax is allowed (no `enum`, `namespace` or parameter properties; `tsconfig.json`). The page (`src/page/`), `src/load.js`, the tests and the tools stay JavaScript. Definitions are `function name(` or `const name = (`; sections are `// ----` headers.
- The page script is `src/page/*.js`, in the order of `src/page.json`; `build.js` splices them, without their `@sys` line, into the one closure
  in `src/body.html`. They are not `VB` modules: they share the closure's variables (grep `src/page` for a name), and run in order.
- The map's drawing is `src/draw/*` (`draw/bake`, `draw/marks`, `draw/paths`, `draw/rivers`), the presentation layer, listed after `sim.js`:
  the page reads it by key; no generator or simulation module may name it (`tests/dependencies.js`). `ArchGen` is the generator only.

## Conventions
- **Time has two scales** (design.md section 3, Two scales of time): a game day stands for a real week, a game week (4 game days) for a
  real month, a game season (3 game weeks, 12 game days) for a real season, a game year (48 game days) for a real year. There is no game
  month. Name every unit of time with its scale ("game week", "real month"); a bare "day" is a game day; never write a bare "week" or "month".
- Ask the owner, do not read its state (Kim, 10 December 2026; `docs/testing.md`, Reads of another module's state): a field fewer than
  ten modules read is its owner's, and a new read of it goes through a question the owner exports (`Stores.heldOf(hh, 'salt')`,
  `foodSum`, `Standing.goingHome(a)`). A hot loop may read the field itself with `// @reads FIELD: why` beside it; where the writer loads
  after its readers a small early module holds the questions and says `// @asks FIELD: why` (`sim/standing`, `sim/pose`).
  `tests/reads.js` counts the direct reads a module, and the counts may only fall. Fields every system reads (a pawn's household, a
  household's members) are shared vocabulary and read freely.
- A module declares what it owns beside its code (Kim, 12 December 2026): a verb's arguments and a field of `Household`, `Pawn`,
  `Farmstead`, `Agent` or `Village` that one module alone writes go in that module's `declare module '../types.ts' { interface ... }`
  block, not in `src/types.ts`, which keeps what several modules write.
- A test of one mechanism builds a still world, reads tunables from their tables, and reports an outcome of the living village as a
  target, not a gate (`docs/testing.md`, Three rules; `tests/lib/tiny.js` `still`, `tests/table-rows.js`, `tests/lib/targets.js`).
- Interfaces are deep (Kim, 13 December 2026; `docs/architecture/stress-tests.md`, Principle 16): a module exports a few questions
  and acts that each hide a lot, in the caller's terms (`foodSum` gives days of food; the caller does not add grain, flour and
  sheaves). Do not export one getter a field, a pass-through, or a function whose caller must know the order of steps inside.
- Write through the owner: the module whose `@state` line names the field (VB-1942, `tools/lib/stateowners.js`:
  `@cache` marks a cache, which follows the same rule; `@of MODULE` a line kept outside its owner; `@open` a field no module owns yet).
  `src/owners.json` keeps the creators, the exempt, the page flags (signals) and the id-typed fields.
  `tests/ownership.js` checks this; `// lint-allow: owner <reason>` exempts one line. Its schema validates owners against the modules of `src/` and
  `plannedOwners`; remove a planned name when its module lands.
- `st` is plain data: no functions, and no state kept aside in module closures, or a loaded run drifts (`tests/plaindata.js`, `tests/saves.js`).
  A world field the simulation writes goes into the `WORLD` list of `src/sim/saves.ts`.
- A new act a pawn or the moving round chooses gets a verb, registered at load by the module that carries the act out
  (`register(verb, {check, run})` of `sim/commands`, VB-228) and reached by `issue(st, {actor, verb, target, args, source})`; a verb checks
  the act is possible and returns why not; `tests/commands.js` checks that only the verbs call the acts they wrap. `sim/commands` imports no domain.
- A job kind's record is declared as `KINDS` by the module whose state its work changes, beside the rules it calls; `sim/kinds` is the
  registry (the join in a fixed order, the fetch kinds, the roles' ranks, the asking order `ASK`) and holds no domain's rule (VB-418; how
  to add one: `docs/architecture/modules.md`, Adding things).
- Events are written by `log(st, text, event)` and `personEvent(...)` (`src/sim/records.ts`); a log line names its event's kind, pawn and
  place (`atHousehold`, `atFarm`); `tests/record.js` checks every call. The village log and the History tabs are views of the record
  (`Sim.villageLog`, `Sim.chronicle`, `src/sim/notable.ts`): there is no `st.events`.
- Food moves through `src/sim/stores.ts` operations, each with a good and a reason.
- A rule of `VB['sim/registry']` is declared or contributed to before the first seed or load, which seals the registry; rules never enter saved state.
- The page script draws and only reads `st`. It writes to `st` through the `Sim` API and three flags, `visualDirty`, `naturalDeaths`, `driftMul`,
  and clears `rigDirty`, `farmDirty`, `villageDirty`, `treeDirty`, `biomeDirty`, `pathDirty` and `landDirty` after redrawing; the lint enforces this.
- A new loop over a growing collection, or over pairs, adds a work counter, declared at load by its module beside the loop it counts:
  `VB.counter(name, meaning)` (`src/vb.ts`, VB-1934); `VB.COUNTERS` is the joined list, and `src/vb.ts` is not edited for it.
- A table whose entries may come in any order (icons, a tool's reports, the test lists) is marked `// @merge union` on the line before it,
  an entry on lines of its own: entries added on two branches then merge by name (`tools/merge.js`, VB-1679). Not a table whose order is
  saved state or determinism (`KINDS`, rule contributions, event subscribers).
- Determinism: all randomness comes from seeded streams (`src/sim/rng.ts`): each system draws from its own, `rnd(st.rng.<system>)`, and a
  new system adds its name to `SYSTEMS` there; tests force chances with `fix` on a stream. No `Math.random`, `Date` or `performance.now` in
  the modules (the page script may use them); the lint enforces it, and `// lint-allow: clock <reason>` exempts a line.
- Time is in game hours: `DAY`, `SEASON_DAYS`, `YEAR_DAYS` and `YEAR` are defined once, in `src/sim/rules.ts`.
- Ids are array indexes (`pawns`, `households`, `farmsteads`, fences) and are never reused.
- Tunables, a new job kind and a new custom: `docs/architecture/modules.md`, Adding things.
- A module's length is not capped and not checked (Kim, 13 Dec 2026: the 700-line split rule is removed). Code goes where its
  concern lives, formatted by Prettier. Over 15 exports the lint asks for an open line that splits the module (VB-414): splits are
  collected, a line a module, in one open L task, "Refactor: module splits, collected" (Kim, 25 November). The task that takes a
  module over the line adds its line, `node tools/backlog.js collect split where=<key> what="<n> exports, over 15" from=<its ID>`
  (the collector is opened if none is), names it in its PR and goes on. Never place code elsewhere to make room.
  A split is where to think hardest (Kim, 18 November): the session that takes a line of the collector says, before any code moves,
  which responsibilities the module holds and where each belongs; the split follows those, not the line count, and the line is ticked.
  Before that, it names the lists in the module that every feature appends to (a table, an export block, an `if` a field), and turns
  those into declarations by their owners, joined in a declared order (target-v2, principle 20; VB-1406); it splits by concern only
  what is left, and its PR names, for each part, the tasks of the last 50 merged PRs that would have touched it. A split that only
  moves such a list leaves the parent as hot as before (`docs/plans/VB-1406-overlap.md`, section 4).
- What a feature adds to a shared list is declared by its owner, beside its code; a registry or a tool joins it in a declared order,
  never by load order (target-v2, principle 20). Where each kind of thing is declared: `docs/architecture/modules.md`, Adding things.
  The seven modules the sweep left over the line are in `tests/lint-baseline.json` at their lengths, which only fall.
  Width the same way (VB-415): a module over 15 exports (`tests/width-baseline.json` holds today's 21 at their counts) may add one only
  with such a line open; the `sim` facade is not counted, nor an export read only by registries (`REGISTRIES` in `tests/lint.js`: `sim/kinds`, `sim/clock`; VB-454).
  A function is at most 60 formatted lines (VB-381): today's 57 longer ones are in `tests/function-baseline.json` at their lengths, which
  only fall; split a long one into named steps, never pack lines.

## Architecture work
- Read target-v2's principles (section 2) before adding a module, an owner or a call between modules. Before giving new state an owner, find
  its current owner in target-v2 section 4: both of its reflections found tensions where one thing had been given two owners.
- Words: `own` is land ownership, `rank` legal standing, `estate` the body that holds a ranked person's lands. "Claims" already means land
  claims, so debts and dues are "obligations".
- Interface sketches in design documents are TypeScript-style types: shape and ownership, not code to build.
- Hot paths to watch: the household's membership caches, the per-tile travel cost (compile it), the death roll; the rules registry's `value()`
  must not allocate. A categorical derived view (class, a place's label) is shown with hysteresis and feeds no rule: a rule reads the measure behind it (`design.md`, A label is read, never a switch).
- Late-game cost: cost grows with history and with pairs before it grows with people (docs/cost.md, section 1). Measure a change that adds a
  loop on a late save (`node tools/sim.js --load FILE --years 1 --report perf`), not only on populous at year 2.

For a slice wrap-up, add its loop bands to `tests/lib/bands.js` and assert those demonstrable in a reduced run. Update `@sys` and `@state` when responsibilities change. Add invariants for new state and a `tools/stocks.js` entry for a stored quantity. At the third special case, propose a general rule.

Before adding recurring work, estimate entities × cadence × work per call. Measure early and on a late save. See `docs/cost.md` for budgets and system rules.
