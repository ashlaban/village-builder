# Open questions for Kim

Only what Kim alone can answer: a question that moves a Decided point of `design.md`, or lets the player do something no existing
system covers, or that Kim has kept. Everything else an agent decides by `AGENTS.md`, Deciding without Kim, and writes in its task
file. Each question has a proposed answer (**P:**). Answer inline ("yes", "P", or your own answer); the task files are then updated
and set to `ready`, and the question moves, unchanged, to `QUESTION_ARCHIVE.md`. Agents record an answer with
`node tools/questions.js answer` and move it with `archive`; `list` and `show VB-NNN` read this file without reading it whole.

Not here: a shortfall that waits for a tuning run is in `docs/tuning.md`; a question for a later slice is in that slice's plan task
(`backlog/VB-188.md`, `backlog/VB-189.md`).

## Priority 1

## Priority 2

### VB-1785, VB-1792: the household's aims home and portion, brought back (raised 25 November 2026; back 4 December 2026)
Kim, 4 Dec (dynasty review): the aims home and portion come back to the backlog (VB-1781, VB-1782, VB-1784, VB-1785, VB-1788, VB-1792,
VB-1793); the craft and the rest stay in `docs/ideas/aims/`. These two of the set-aside questions are theirs; each task is built with the
proposed answer standing.
1. **The farm for the heir leaves the surplus menu** (revises How a holder chooses: projects, Decided 10 Nov; VB-1785). Before: offered once a
   year at a surplus, one project at a time, for a member of 18, a sole heir offered one. After: the means of the household aim `home`, formed
   when a member who will need a place turns 16, courts or is betrothed, with no surplus asked, beside other projects; a sole heir, who inherits
   the home farm, is not offered one. **P:** yes: it is the house planned ahead that answer 21 asks for, and the marriage then waits for the house.
2. **May a head take a member's goods unasked, as a breach?** (the verb `take`, a new act for a played head; VB-1792.) **P:** yes, symmetric with
   a demand of hours: the worth booked as goodwill the head owes; its default author takes only in hunger after a refused ask.

### VB-2155: the house view, its land and its place (raised 4 December 2026)
Kim's answers in the dynasty review (4 Dec): the house view, yes, with farms held, the living of the line and standing; "and maybe some
controlled territory?". design.md section 4, The house view.
1. **What land counts as the line's?** **P:** the tiles owned by the households the line's living members head (fields, meadows, house
   and yard, outland claims), counted and shown on the map as an overlay that shades them (one overlay rule: a shade and a small label per
   tile, the household's initial); land a line's household rents out counts, land it works as a tenant does not, held in trust neither.
2. **Where does the view live?** **P:** a seventh tab of the pawn panel, "House", shown for any pawn (the same panel for every pawn, Kim),
   opening on the played pawn's line; no sheet.

### VB-356: crops and rotations, after the wrap-up (raised 22 November 2026)
The long runs (`node tools/crops.js`: populous small 4 seeds 30 years, founders small 15 seeds 50 years, heirs 2 seeds 30 years; numbers in
`backlog/VB-356.md`). None of the peas' numbers nor the crops' readings of the weather has a source (design.md, The first crops, Crops and the
weather); the shortfalls are rows of `docs/tuning.md` (Crops, VB-356).
1. Crops do not follow new farms: farms in three courses fall from 50% to 29% of populous farms over 30 years and barley alone rises from 21%
   to 50% (founders: 40% to 70% over 50 years); of the 246 barley-only farms at populous' end, 189 were founded after year 1 and 101 lie in a
   village that holds rye seed. A new farm takes a rotation only with a field's seed of each crop, and a start in life carries grain in the
   giver's proportion, rarely a field's seed of rye. Should a start in life (a settler's grain, a restored farm's, a cottage's) carry a field's
   seed of each crop of the farm it comes from? **P:** yes, the seed counted inside the grain it brings, not added to it, so no food appears;
   a task under the crops' arch, measured by the share of farms by rotation (band `mixed-farms`).
2. The peas fade: 469 pea fields sown in populous against 30,487 of barley, below a field's seed on 3 of 4 seeds at the end, lost to the
   island in founders seed 15 (an emptied island) and heirs seed 42; the backup farm kept them on 14 of 15 founders seeds. Their numbers
   (60 a field, 20 of seed, 3:1) are guesses. **P:** keep them until VB-048 retunes a farm's food; a tuning run may try 70 and 3.5:1, the band
   `crops-lost` its measure.
3. The hedge is real but small in hunger: barley's yield a sown field correlates with rye's at 0.15 (populous), -0.03 (founders), -0.13
   (heirs), and with the peas' at 0.10 and 0.00; in the same village-years, farms sowing one crop were hungry in 0.06% of years against 0.04%
   (populous), 0.43% against 0 (founders). Across all years barley-only farms are hungrier (0.96% against 0.03%; 1.31% against 0), since they
   are the new, small farms. **P:** no change: the mix is worth having and the weather's readings stand as starting values until slice 10.
4. Barley loses a field to the frost on 24% of populous farm-years and 38% of founders' (rye and peas never), with VB-354's timing. **P:** the
   tuning row "The seasons' timing" (VB-354) settles it; no threshing for winter (design.md, What crops touch): the autumn is not crowded by
   it (the harvest is the peak of the fields' hours, summer of all hours).

### VB-1554: The day's allotment is the largest part of the jobs line: may a task newly due be slotted in, not the day weighed anew? (raised 23 November 2026)
The measure (VB-1554, populous small, seed 7, 2 years): the allotment is 31% of the jobs line and its largest part; a household's day is allotted 4.4 times a day (the morning 1, the milking's opening at 6:00 0.55, the cooking's at 14:00 0.8, the village's review 0.7, its own review 0.4, a member's look 0.5, others 0.5), each time every member against every task. Within the Decided rule ("when its tasks change, every member is weighed for every task") only the village's review could go: dayPair 21.4 to 19.3 a pawn-day, a tenth, not the third the task asked.
1. May a task the due-queue opens (the milking, the cooking, fodder) be weighed alone, each member for that task, and slotted into the lists as they stand, the whole day weighed anew only at the morning, the review and a look? About 30% of the pairs weighed. **P:** yes: the head knows in the morning that the milking and the meal come; the lists otherwise stand, and the call for a task with a deadline stays.
   **A (Kim, 23 Nov):** Yes: a task newly due is slotted in (design.md section 7, The day's work; VB-1558).
2. Or may the morning's allotment move from 5:00 to the start of work at 6:00, after the due-queue has opened the morning's tasks (nobody takes a task before 6:00; the help asked for the day would be asked at 6:00)? About 12%. **P:** no, if 1 is yes: 1 covers it; alone it is too little.
   **A (Kim, 23 Nov):** No, as proposed: the slotting covers it.

### VB-834: Should a busy place drift faster: a term in attitude.malleability? (raised 19 November 2026)
tools/contact.js (populous small, seeds 7, 11, 13, 40 years): villages in the top fifth by distinct people met at venues drift 0.0079 a key a year against 0.0096 for the rest (correlation -0.28); gathering hosts 0.0082 against 0.0095. Contact alone gives no faster drift.
Proposed answers: (a) leave it to contact: no term; (b) add a term to attitude.malleability reading those met at venues, with a range (e.g. 1 to 1.5 times), so a busy place drifts faster by mechanism.

## Priority 3

### VB-1406: Two lists only Kim reads or records: docs/tuning.md and tests/counters.json (VB-1406) (raised 27 November 2026)
1. `docs/tuning.md`: 17 of the 18 tasks that touched it appended a row to "Parameters waiting". Kim reads the file to start tuning runs. Should it become one entry a task, a file each as `backlog/` is, gathered by a tool into the table you read?
   **P:** one entry a task, gathered by a tool into the same table; until then the orchestrator writes the rows once a run from the inbox's `tuning` notes, as now.
2. `tests/counters.json` is a recorded baseline of the work counters, and 15 tasks rewrote it (one commit only re-recorded it after a merge). Should it be recorded at merge, at night, or in each task as now?
   **P:** at night: the nightly bench records it once, on the merged result, and a task reports its counters' change in its PR without writing the file.
