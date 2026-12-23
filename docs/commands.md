# Commands: the full reference

Moved here from `AGENTS.md` on 15 November 2026, unchanged, so that a task loads only the commands it needs; `AGENTS.md`, Commands, keeps
the short list. Read one entry with `node tools/doc.js docs/commands.md QUERY`, or a tool's own `--help`.

Every tool run from `tools/` answers `--help` with its options, without running: read that, not its source (a new tool starts with `tools/help.js`).

- Backlog: `node tools/backlog.js next|list|show ID [--brief]` to read; `done ID...`, `set ID key=value...`, `new key=value...`,
  `collect split|design|teleport|act where= what= [from=VB-NNN]` (a line in the kind's open collecting task, opened if none is; `tools/lib/collect.js`),
  `close-arch KEY`, and `sync` after a task file's header is edited by hand, to change it. Each rewrites the tables and runs `tests/backlog.js`.
- Lanes: `node tools/lanes.js [N] [--size S|M|L] [--unattended]` picks the ready tasks that may run side by side, by the functions of their
  `Touches:` lines against each other, the inbox's running tasks and claims, and the branches pushed and not merged; `--check ID` for one
  task; `--measure ID BASE..TIP [--inbox]` after a merge, the declared footprint against the edits (VB-1678).
- Renumbering: `node tools/renumber.js --onto origin/main [--dry]` before merging main: the branch's new task IDs that main took move above
  every ID in sight, with their files and references, in a commit of their own; an inbox in progress follows (VB-1680).
- Merge drivers: `node tools/merge.js --install` (run by `npm install`) sets the drivers `.gitattributes` names; git then runs
  `tools/merge.js MODE ...` itself at a merge. The backlog's tables merge by task row, the JSON lists by key and element, a module's imports and exports and the tables
  marked `// @merge union` by name (VB-1679); `.git/vb-merge.log` lists what was merged so.
- A task's brief: `node tools/brief.js VB-NNN [--refs N]` prints, in one call, the task up to its criteria (its notes by size only, a
  `Flag:` line kept), its open questions, each section of `design.md` its Design ref names (whole up to N KB, default 4; a longer one
  by its subsections), the tasks that wait for it, and the rules for its kind (a change of behaviour, a refactor, the page, a plan, a wrap-up).
- Inbox, in an orchestrated run (`docs/agents/worker.md`): `node tools/inbox.js start|claim|note|result` for a sub-agent, `init|status|
apply|report|results` for the orchestrator. A local SQLite file shared by the checkout's worktrees, never committed: reserved task
  IDs, who edits which file, and the notes (new tasks, questions, tuning rows, principle candidates, teleports, close calls) that
  `apply` writes into the backlog, `QUESTIONS.md` and `docs/tuning.md`, once.
- Questions: `node tools/questions.js list|show VB-NNN|answer QUERY N TEXT|archive QUERY`. Documents: `node tools/doc.js [FILE] [--toc] [QUERY]`.
- Format: `src/` is formatted by Prettier (`.prettierrc.json`: width 120, single quotes; VB-380): `npm run format` after editing a
  source, before the build; `tests/format.js` (fast) fails an unformatted file. `git config blame.ignoreRevsFile .git-blame-ignore-revs`
  keeps the sweep out of `git blame`. `tests/` and `tools/` are not formatted yet.
- Build: `node build.js` inlines `src/` into `index.html`, a derived file that is not kept in the repository (VB-450); `--check` fails if it is stale, `--stdout` prints the
  page and writes nothing (`tests/lib/page.js`). `tests/build.js` (fast) checks that the page builds.
- Tests, three tiers, each test's declared by its `// @suite` line (`docs/testing.md` has what each covers, the timeouts and the measured times):
  - Fast: `npm install && npm test`, about 10 seconds (budget 30): the build, lint, ownership, dependencies, backlog and rule checks on
    deliberate small states. A passing run prints its slowest five and its summary (`node tests/run.js test --list` prints each script's line).
  - Verify: `npm run verify` runs fast and then the integration tier, rule checks on small constructed states and the small tools,
    about 35 seconds in all (budget a minute); `node tests/run.js integration` runs that tier alone, and `--verbose` also prints the
    reported numbers. A script of either tier takes under 5 seconds; the runner names one over (`over 5 s: ...`), without failing.
  - Extended, at night and never part of a task: `node tests/run.js extended` makes the small fixtures and runs everything long:
    generated islands and runs of years, the page in jsdom and real Chromium, demography, daily invariants, fixtures, history,
    bands, the player's line. `npm run nightly` makes all four fixtures, runs extended, then the bench and the bands, whether or not
    extended passed; a failed check fails it at the end (the Extended checks workflow, which runs it with `--no-bench --no-bands` and
    the bench and the bands as jobs of their own beside it). A task that changes `src/page/` also runs `node tests/smoke.js` and the `tests/browser*.js` it touches, by
    name, until verify has a page check of its own (VB-409).
  - One script alone: `node tests/NAME.js`. A new check is built on a small constructed state (`tests/tiny.js`, `tests/lib/probe.js`)
    and goes into fast or integration, by its `// @suite` line; only what needs a whole island or years goes to extended.
- Fixtures, late saves (`small-y5`, `small-y40`, `medium-y5`, `medium-ref`): a local cache, never published or fetched (VB-272). They
  lie in the gitignored `tests/fixtures/<key>/`, the key a hash of the modules of `src/`, so a fixture is made for the
  sources as they are and is never stale: `node tools/fixtures.js status|make|clean`. One run a map saves both of its fixtures (small
  about 2 minutes, medium 1.5, side by side); `medium-ref` is saved at the first year's end with 1,000 living (by year 60), and its
  stamp names the year. `npm test` and `npm run verify` load none (they run at night); the extended tier makes the small pair first when the sources
  lack it; in a test or a tool, `require('./lib/fixtures.js').loadFixture(name)` gives `{st, stamp}`, making a missing one first;
  `npm run nightly` makes what is missing and runs the bench (minutes).
- Bands (`tests/lib/bands.js`, one table; Kim's decision 9): `node tests/bands.js` (extended) checks each band's reduced run, populous on
  the tiny map at four seeds for 8 years; `node tools/bands.js` makes the full runs (populous small at four seeds, founders small at
  sixteen, heirs at two), prints each band and appends to `docs/bench/bands.jsonl`, never failing (`npm run nightly` runs it for a new
  commit). Growth is a target over a scenario's seeds; a household's hunger is described, with no target (principle "Hunger presses, the feast binds"; principle "The island grows without the player").
  The marriage valve and the pace of growth (VB-633) are described bands of every full run: growth by 20 years and before and after land
  grows scarce, the year 1,000 is reached (or worked out, marked "arithmetic"), the swing between decades, the age at first marriage, the
  never married at 45 and who waits by cause. Its two runs on the medium map are weekly, not nightly (a populous medium run is 13 minutes
  of CPU): `node tools/bands.js --runs populous-medium,founders-medium`, by hand only (taken out of the night on 29 Nov: Kim, a night run takes 20 to 30 minutes at most).
- No golden file (retired by VB-408, Kim, 12 November): where an older task or document asks for `tests/golden.js` or a re-recorded
  `tests/golden.json`, `docs/testing.md` stands instead. A refactor shows its behaviour unchanged with `node tools/same.js --base REF` (`--added KEY` for a key of the state the work adds), REF the commit it started
  from: the same runs from both trees, the world and the state compared leaf by leaf, nothing recorded. Its line goes into the PR.
- Map pixels (VB-1500): a refactor of the map's drawing (the bake, the marks, the rivers' or the paths' drawing) shows it unchanged with
  `node tools/samepixels.js --base REF`: the sea, the overview and the chunks round each village baked headless by both trees at seeds 7
  and 42, small, founders, years 0 and 2, and a cover set by hand and restored, their hashes compared; about 6 seconds; nothing recorded.
  Its drawing functions are found by one adapter (`drawing` in the tool), which a task that moves them keeps working at both commits.
- Targets: `node tools/targets.js [--name PATTERN] [--since DATE]` prints each target's latest value, residual and last five
  (`docs/bench/targets.jsonl`, written by `--record` on the checks that are targets, the bench, the bands and the nightly; `docs/bench/targets.md`).
- Roadmap: `node tools/roadmap.js [--out FILE] [--today DATE] [--json]` writes `docs/roadmap.html` (derived, never committed; the Pages
  workflow makes it): tasks created and done by day from the backlog and its git history, each arch day by day in the order of work, and
  the estimate of when the rest is done (the tool's, from the backlog's pace and growth). Kim's decisions on its axis are a list in the tool.
  Needs the full history (`git fetch --unshallow`). Its model is checked on a constructed backlog by `tests/roadmap-tool.js`.
- Work counters: `node tests/counters.js` (`--update` records an intended change; list the changed counters in the PR);
  `node tools/sim.js --years 1 --report counts [--json]` reports work per game day and living pawn-day; `node tests/perf.js --counter-cost`; `node tests/perf.js --engine` times two engine workarounds against their plain forms (VB-246; the night's bench job).
- Cost growth: `node tests/scaling.js` (verify; population exponent at most 1.15) and `node tests/history.js` (extended, from `small-y5` and
  `small-y40`; work per living pawn-day at year 40 over year 5, target 1.25). Both report each counter's ratio, target and residual
  as targets and never fail.
- Baselines that only fall: `node tests/lint.js --update` (`tests/lint-baseline.json`) and `node tests/ownership.js --update` (fixed sites).
- Inspect a run: `node tools/sim.js --scenario founders --seed 7 --map small --years 10` prints a line a year; `--report NAME [--json]`
  adds a report (households, pawns, jobs, events, hunger, perf, counts and more), `--household N`, `--pawn N`; `--save FILE` and
  `--load FILE`, so a bug report can carry the run. The scenarios: `founders`, `solo` (one young settler alone on a one-farm village),
  `heirs`, `populous` and `market` (a test bed).
- Review tools (VB-337): `node tools/sim.js --report hours [--from Y] [--fields N] [--team] [--household N] [--json]` (pawn-hours a
  household-year by job kind, work and walking, against its hands' and workers' working hours, and the farming year's days, and by season the
  fields' work, all jobs and idle (VB-356); `tools/hours.js`);
  `node tools/carry.js [--seed N] [--map M] [--years N] [--from Y] [--json]` (sim/carry: each household's estimate at a year's start of the
  hours a person a year its food takes, beside the hours its field work and fishing took and what they brought);
  `node tools/stocks.js [--json]` (each stored quantity's adders, takers and readers, and what happens at none; marks those read by nothing).
  `node tools/modules.js [--layer NAME] [--json]` (VB-1941): the module map, by layer in load order, from the modules' `// @sys key [layer]:` lines.
  `node tools/contact.js [--seed 7,11,13] [--years 40] [--json]` (VB-834): by village and year, distinct people its adults met at venues against the drift of its attitudes; read-only.
  `node tools/sim.js --report waiting [--json]` (VB-633, `tools/waiting.js`): who waits to marry and why, at the moving round's day, by 20
  years (too hungry, nobody free, kin, no home, the score, the means, free), with the age at first marriage by sex, the share never married
  at 45, marriages a year per 1,000, those put off for the means and the share of adults waiting for land. VB-660 adds the fate of those free: at the round's end, of those still unmarried, put off, refused, lapsed, taken, open or unmatched.
  `node tools/foresight-hunger.js [--seeds 3,7,11,42,5,13,21,29] [--years 30] [--jobs 4] [--root DIR] [--save FILE] [--json]` and `--compare A.json
B.json` (VB-571; one seed: `node tools/sim.js --report foresight-hunger`): hunger by household-year, which one household cannot swing as it
  swings the hungry household-days: the share of household-years with any hunger, the hungry days a household-year, and both by the head's
  skill third, over the seeds with their spread; `--root` runs another checkout (a `git worktree` of an older commit) with this measure;
  `--compare` gives B less A seed by seed and whether it is outside twice its standard error. Read-only; about 25 minutes for eight seeds.
  `node tools/sim.js --report soil [--period year|decade] [--json]` (VB-720, `tools/soil.js`): by period and farm class (no cattle, 1-2 head, 3 or
  more): fields, mean soil and tilth, loads of dung spread to the cap and beyond it a field-year, loads rotted on the heap, grain a field reaped;
  by village: meadow tiles to field tiles, cattle a field, mean tilth, and the correlation of the two. Read from the fields a day at a time, kept
  outside `st`; a description, no target. Its band is `tilth-gain` (`tests/lib/bands.js`).
  `node tools/sim.js --report outlook [--village N] [--json]` (VB-666, `tools/outlook.js`): each household of a village, its supply outlook
  (food, fuel, hay: the season it expects to go short in, or safe) beside the season it did first go short in over the frame, which runs
  on past `--years`; a description with no target.
  `node tools/sim.js --report estates [--json]` (VB-2222, `tools/estates.js`): the households landed by their own land, the elite by the
  alderman's office and by lending apart, the rent paid in the last reckoned year and its largest receivers; at any year (`--load`).
  `node tools/sim.js --report gathering [--json]` (VB-294, `tools/gathering.js`): by year, the gatherings settled at the autumn meetings
  (host, its villages, how many villages named each host in their choice) and the villages with none; then gatherings a year, how often a
  village's host changed from the year before, and the share of village-years with no gathering.
  `node tools/sim.js --report ground [--reach 12,30] [--seeds 3,7,11] [--json]` (VB-735, `tools/ground.js`): by village, each rock (any tile, and a quarry tile) and deposit within the reach of its green, hidden ores found or not, the rock under the green, and a summary by kind (villages, and maps with several seeds), with the pairs copper and tin and any iron; at any year (`--years`, `--at`, `--load`).
- The head's estimate: `node tools/estimates.js [--scenario populous] [--map small] [--seeds 3,7,11,42] [--years 30] [--honest Y]` (VB-476): hungry
  household-days and crops lost to frost a household-year by thirds of the head's skill, and over the first Y years the share of tasks whose
  person-hours ended inside the head's range, below and above, by thirds and by kind; one process a seed (30 years, 4 seeds: about 10 minutes).
- Food balance: `node tools/balance.js --scenario populous --seeds 3,7,11,42 --map small --years 15`: rations by source against need.
  `node tools/crops.js [--runs populous,founders,heirs] [--years N] [--seeds LIST] [--out FILE|--load FILE] [--json]` (VB-356, the crops'
  wrap-up): the bands' full runs, one per core (about 20 minutes on 4 cores): rations by crop and source against need, fields, fallow and soil
  by rotation, the share of farms by rotation over time, the crops each village holds and when one crosses, crops lost, the correlation of the
  crops' yields and the hunger of one-crop against two-crop farms. Its bands are `crops-lost` and `mixed-farms` (`tests/lib/bands.js`).
- The household year: `node tools/year.js [--roots DIR,DIR] [--seeds LIST] [--years N] [--out FILE|--load FILE] [--json]` (VB-108, slice 3's
  wrap-up): populous small on one or more copies of the game (an older commit's worktree beside this one, for before and after), one process a
  run: idle share by season, sowings on time and their outcomes, frost, hungry household-days (mean, worst), wood and hay run out, projects by
  kind, each by the head's skill in thirds (8 runs of 30 years on 4 cores: about 13 minutes). Its bands are `sown-on-time` and `reaped-share`.
  `node tools/sim.js --report accounts [--json]` (VB-403, `tools/accounts.js`; or `--load FILE`): a game year's accounts, village by village
  and in all: food produced by source, received, its outlets and the change in stores, closed to an `unexplained` line; people (births,
  deaths by cause, marriages and who waits, moves, households; growth, births a woman, deaths before 1 and 15, age at first marriage,
  never married at 45); the spread between households; goodwill; labour by season; the balance properties of `docs/balance/cards.md`;
  and every good's own account, island-wide, a year's and the run's (VB-1684): in and out by reason against the change in stock.
  `node tools/store-flows.js --scenario populous --seeds 7 --years 15 [--rule NAME]`: the village stores' yearly flows (VB-406).
  `node tools/gate.js [--out FILE] [--base FILE] [--json]` (VB-1774; `docs/testing.md`, The gate): the six runs of a gated task (founders and populous, small, seeds 7, 11, 42, 10 years, side by side, some 10 to 15 minutes), a line a run, and the comparison with `docs/gate/base.json`; exits non-zero when the gate fails.
- Also: `node tools/gossip.js` (VB-187's experiment: stories against opinion averaging in a reduced scenario; `docs/gossip-experiment.md`), `node
tools/rules.js` (rule owners; a pawn's death hazard), `node tools/customs.js` (each custom's readers in `src/sim`, by the door or by `practice()`; VB-231), `node tools/writes.js` (each field's writers and readers; dependencies and cycles), `node
tests/dependencies.js` (no lookups into later modules but command dispatch), `npm run calibrate` (customs; `node tests/calibrate.js natural 2 50` is
  quick), `npm run format` (Prettier over `src/`, `tests/` and `tools/`), `node tools/shot.js` (screenshots of the page), `node
tools/village-shot.js` (one generated village on a really tiny island, to judge villages and roads), `node tools/bench.js` (the budget's lines at
  `medium-y5` and `medium-ref`).
- Statistics page: `node tools/stats.js --runs DIR [--out OUTDIR] [--source TEXT]` describes a run set (seed-N-yK.json.gz saves and seed-N-years.json or logs, one run a seed) with painted maps, timelines and distributions, and a probe year run after each save (accounts and hours, kept beside the saves). `docs/stats/` is committed (the main menu's Stats); remake it from a new run set, which runs on GitHub (long runs).
- Land cover: `node tools/cover.js [--map M] [--seeds 7,11,42]` prints each biome's share of a generated island's land; the thresholds are `COVER` in `src/gen.ts`.
- Token use: `node tools/usage-page.js [--dir DIR] [--threads FILE] [--out FILE] [--changes FILE] [--json]` writes `docs/usage.html` (derived, never committed; the Pages
  workflow makes it): each project thread's totals from `docs/agents/threads.json`, with its PRs and tasks; the weighted cost of each task from the runs in `docs/agents/usage`, by size and model, by kind of token, by turns (model calls) and turns against cost, and the
  sessions that belong to no one task (orchestrators, and work outside a task) apart; the cost of tasks over time with the rows of
  `docs/agents/changes.md` marked, and their periods compared (VB-1615). Its model is checked by `tests/usage-page.js`.
- Token use per thread: `node tools/thread-usage.js [--json]` lists the threads, costliest first; `--put` adds or replaces rows of
  `docs/agents/threads.json`. The numbers can only be read inside a Claude session (`get_session`), so a session brings the file up to
  date by hand, by the steps in the tool's `--help`. Checked by `tests/thread-usage.js`.
- Skills and agents: `node tools/agents-page.js [--dir DIR] [--out FILE] [--json]` writes `docs/agents.html` (derived, never committed; the
  Pages workflow makes it; the main menu links it): each skill of `.claude/skills/` and agent of `.claude/agents/`, how it is started (its
  `argument-hint` or `prompt-hint`) and its parameters, the first bullet list under its arguments or parameters heading, or else after its
  `Arguments:` line. A new skill or agent
  gives both, or `tests/agents-page.js` fails.
- Agent usage: `node tools/agent-usage.js [--task VB-NNN] [--results FILE]` (this session's calls, tokens and tool results, and each sub-agent's, from
  their transcripts: weighted cost a done task by size, the orchestrator's share, the median boot, the share done; `--history docs/agents/usage`).
  Each run also records the context at every 5th call, repeated reads and commands, test runs and failures, whether it continues a task
  (with its handover's bytes and reconstruction) and compactions (VB-1615). `--history docs/agents/usage --periods docs/agents/changes.md
[--from DATE] [--to DATE]` compares the periods that the log of changes starts, by run kind, size and model, with the quality proxies
  (`tools/lib/periods.js`); `--history docs/agents/usage --estimate [--from DATE]` gives what a voluntary context reset at T could save
  against the 120-call ceiling alone (`tools/lib/reset-estimate.js`; an upper bound). A change to how agents work adds its row to
  `docs/agents/changes.md` in the same commit. `node tools/inbox.js calls` prints a run's calls, context and weighted cost, in a sub-agent
  against the ceiling and in a session of its own without it; past the reset's threshold (`tools/lib/ceiling.js`, 160k) it says to hand
  over at the next boundary, and when a test has failed three times running or three reads come again in 20 calls, that the run may be
  stuck (VB-1616). A handover: `node tools/inbox.js note ID handover --body -` (`docs/agents/handover.md`; at most 60 lines, 4 KB), read
  back by `node tools/inbox.js handover ID`; `result ID status=continue reason=ceiling|boundary|stuck` refuses a voluntary reset under the
  threshold, before a run's 30th call, without a commit of the run, or a second one a task. `--periods ... --eligible` keeps the tasks
  whose peak context reached the threshold, `--ineligible` the others (VB-1617 compares them).
- Play locally: `node build.js`, then open `index.html` in a browser.
