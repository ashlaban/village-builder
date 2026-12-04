# Answered questions

Questions from `QUESTIONS.md` that Kim has answered, kept as the record behind the task files and `design.md`. Each section keeps its questions, the proposed answer (**P:**) and Kim's answer (**A:**) as they stood when answered; the task files hold what was decided. A question moves here, unchanged, once it is answered; newer archives go on top. `node tools/questions.js archive` makes the move.

# Archived 4 December 2026 (VB-1785)

## VB-1785, VB-1792: the household's aims home and portion, brought back (raised 25 November 2026; back 4 December 2026)
Kim, 4 Dec (dynasty review): the aims home and portion come back to the backlog (VB-1781, VB-1782, VB-1784, VB-1785, VB-1788, VB-1792,
VB-1793); the craft and the rest stay in `docs/ideas/aims/`. These two of the set-aside questions are theirs; each task is built with the
proposed answer standing.
1. **The farm for the heir leaves the surplus menu** (revises How a holder chooses: projects, Decided 10 Nov; VB-1785). Before: offered once a
   year at a surplus, one project at a time, for a member of 18, a sole heir offered one. After: the means of the household aim `home`, formed
   when a member who will need a place turns 16, courts or is betrothed, with no surplus asked, beside other projects; a sole heir, who inherits
   the home farm, is not offered one. **P:** yes: it is the house planned ahead that answer 21 asks for, and the marriage then waits for the house.
   **A (Kim, 4 Dec):** yes, but as a "Decision": a major decision that takes a lot of resources to complete, maybe 1-2 in a lifetime, tied into pawn goals so that pawns not played work towards high-level goals; its planning may start even earlier (banking goodwill etc.).
2. **May a head take a member's goods unasked, as a breach?** (the verb `take`, a new act for a played head; VB-1792.) **P:** yes, symmetric with
   a demand of hours: the worth booked as goodwill the head owes; its default author takes only in hunger after a refused ask.
   **A (Kim, 4 Dec):** yes (P).

# Archived 4 December 2026 (VB-2157)

## VB-2157: the house view, its land and its place (raised 4 December 2026)
Kim's answers in the dynasty review (4 Dec): the house view, yes, with farms held, the living of the line and standing; "and maybe some
controlled territory?". design.md section 4, The house view.
1. **What land counts as the line's?** **P:** the tiles owned by the households the line's living members head (fields, meadows, house
   and yard, outland claims), counted and shown on the map as an overlay that shades them (one overlay rule: a shade and a small label per
   tile, the household's initial); land a line's household rents out counts, land it works as a tenant does not, held in trust neither.
   **A (Kim, 4 Dec):** yes (P).
2. **Where does the view live?** **P:** a seventh tab of the pawn panel, "House", shown for any pawn (the same panel for every pawn, Kim),
   opening on the played pawn's line; no sheet.
   **A (Kim, 4 Dec):** yes, and call it Dynasty (the tab and the view).
# Archived 4 December 2026 (VB-834)

## VB-834: Should a busy place drift faster: a term in attitude.malleability? (raised 19 November 2026)
tools/contact.js (populous small, seeds 7, 11, 13, 40 years): villages in the top fifth by distinct people met at venues drift 0.0079 a key a year against 0.0096 for the rest (correlation -0.28); gathering hosts 0.0082 against 0.0095. Contact alone gives no faster drift.
Proposed answers: (a) leave it to contact: no term; (b) add a term to attitude.malleability reading those met at venues, with a range (e.g. 1 to 1.5 times), so a busy place drifts faster by mechanism.
   **A (Kim, 4 Dec):** (a): leave it to contact; no term in attitude.malleability (principles review, 4 Dec).

# Archived 4 December 2026 (VB-1406)

## VB-1406: Two lists only Kim reads or records: docs/tuning.md and tests/counters.json (VB-1406) (raised 27 November 2026)
1. `docs/tuning.md`: 17 of the 18 tasks that touched it appended a row to "Parameters waiting". Kim reads the file to start tuning runs. Should it become one entry a task, a file each as `backlog/` is, gathered by a tool into the table you read?
   **P:** one entry a task, gathered by a tool into the same table; until then the orchestrator writes the rows once a run from the inbox's `tuning` notes, as now.
   **A (Kim, 4 Dec):** P: one entry a task, gathered by a tool into the same table.
2. `tests/counters.json` is a recorded baseline of the work counters, and 15 tasks rewrote it (one commit only re-recorded it after a merge). Should it be recorded at merge, at night, or in each task as now?
   **P:** at night: the nightly bench records it once, on the merged result, and a task reports its counters' change in its PR without writing the file.
   **A (Kim, 4 Dec):** P: at night: the nightly bench records it once; a task reports its counters' change in its PR.

# Archived 4 December 2026 (VB-1554)

## VB-1554: The day's allotment is the largest part of the jobs line: may a task newly due be slotted in, not the day weighed anew? (raised 23 November 2026)
The measure (VB-1554, populous small, seed 7, 2 years): the allotment is 31% of the jobs line and its largest part; a household's day is allotted 4.4 times a day (the morning 1, the milking's opening at 6:00 0.55, the cooking's at 14:00 0.8, the village's review 0.7, its own review 0.4, a member's look 0.5, others 0.5), each time every member against every task. Within the Decided rule ("when its tasks change, every member is weighed for every task") only the village's review could go: dayPair 21.4 to 19.3 a pawn-day, a tenth, not the third the task asked.
1. May a task the due-queue opens (the milking, the cooking, fodder) be weighed alone, each member for that task, and slotted into the lists as they stand, the whole day weighed anew only at the morning, the review and a look? About 30% of the pairs weighed. **P:** yes: the head knows in the morning that the milking and the meal come; the lists otherwise stand, and the call for a task with a deadline stays.
   **A (Kim, 23 Nov):** Yes: a task newly due is slotted in (design.md section 7, The day's work; VB-1558).
2. Or may the morning's allotment move from 5:00 to the start of work at 6:00, after the due-queue has opened the morning's tasks (nobody takes a task before 6:00; the help asked for the day would be asked at 6:00)? About 12%. **P:** no, if 1 is yes: 1 covers it; alone it is too little.
   **A (Kim, 23 Nov):** No, as proposed: the slotting covers it.

# Archived 4 December 2026 (VB-356)

## VB-356: crops and rotations, after the wrap-up (raised 22 November 2026)
The long runs (`node tools/crops.js`: populous small 4 seeds 30 years, founders small 15 seeds 50 years, heirs 2 seeds 30 years; numbers in
`backlog/VB-356.md`). None of the peas' numbers nor the crops' readings of the weather has a source (design.md, The first crops, Crops and the
weather); the shortfalls are rows of `docs/tuning.md` (Crops, VB-356).
1. Crops do not follow new farms: farms in three courses fall from 50% to 29% of populous farms over 30 years and barley alone rises from 21%
   to 50% (founders: 40% to 70% over 50 years); of the 246 barley-only farms at populous' end, 189 were founded after year 1 and 101 lie in a
   village that holds rye seed. A new farm takes a rotation only with a field's seed of each crop, and a start in life carries grain in the
   giver's proportion, rarely a field's seed of rye. Should a start in life (a settler's grain, a restored farm's, a cottage's) carry a field's
   seed of each crop of the farm it comes from? **P:** yes, the seed counted inside the grain it brings, not added to it, so no food appears;
   a task under the crops' arch, measured by the share of farms by rotation (band `mixed-farms`).
   **A (Kim, 4 Dec):** P: yes, a start in life carries a field's seed of each crop of the farm it comes from, counted inside the grain it brings.
2. The peas fade: 469 pea fields sown in populous against 30,487 of barley, below a field's seed on 3 of 4 seeds at the end, lost to the
   island in founders seed 15 (an emptied island) and heirs seed 42; the backup farm kept them on 14 of 15 founders seeds. Their numbers
   (60 a field, 20 of seed, 3:1) are guesses. **P:** keep them until VB-048 retunes a farm's food; a tuning run may try 70 and 3.5:1, the band
   `crops-lost` its measure.
   **A (Kim, 4 Dec):** P: keep the peas' numbers until VB-048 retunes a farm's food.
3. The hedge is real but small in hunger: barley's yield a sown field correlates with rye's at 0.15 (populous), -0.03 (founders), -0.13
   (heirs), and with the peas' at 0.10 and 0.00; in the same village-years, farms sowing one crop were hungry in 0.06% of years against 0.04%
   (populous), 0.43% against 0 (founders). Across all years barley-only farms are hungrier (0.96% against 0.03%; 1.31% against 0), since they
   are the new, small farms. **P:** no change: the mix is worth having and the weather's readings stand as starting values until slice 10.
   **A (Kim, 4 Dec):** P: no change.
4. Barley loses a field to the frost on 24% of populous farm-years and 38% of founders' (rye and peas never), with VB-354's timing. **P:** the
   tuning row "The seasons' timing" (VB-354) settles it; no threshing for winter (design.md, What crops touch): the autumn is not crowded by
   it (the harvest is the peak of the fields' hours, summer of all hours).
   **A (Kim, 4 Dec):** P: the tuning row "The seasons' timing" (VB-354) settles it.

# Archived 30 November 2026 (VB-108)

## VB-108: the household's year, after the wrap-up (raised 30 November 2026)
The long runs (`node tools/year.js --roots .,BEFORE`: populous small, seeds 3, 7, 11, 42, 30 years, years 3 to 30; BEFORE the commit before
VB-258, 10 Nov; numbers in `backlog/VB-108.md` and `docs/tuning.md`, Hoed fields left unsown).
1. The required check is missed: sowing on time is worse at every seed (98.7 to 99.0% before, 91.9 to 95.3% now: hoed fields left unsown
   at their window's end), and seed 11 is hungrier (0.22 to 0.92 hungry days a household-year, the worst household-year 28 to 44 days);
   the other three seeds are less hungry (mean 1.15 to 0.39, 0.42 to 0.15, 0.69 to 0.07). Sowings lost rose from under 2% to 16 to 25%,
   the frost of VB-354 (its tuning row). **P:** close VB-108 with the criterion unticked, which frees the 12 tasks waiting for it, and
   open one task for the hoed fields left unsown, measured by the band `sown-on-time`; the frost stays with VB-354's tuning row.
   **A (Kim, 30 Nov):** Yes: VB-108 closed with the criterion unticked; VB-2121 opened for the hoed fields left unsown.
2. design.md section 7's Open numbers. Foresight: a head under skill 0.33 reacts, from 0.33 it looks to the season's end, from 0.67 a
   season further (`HORIZON`), under 0.1 it may leave the template's order (`ORDER_LEAST`), a bias drawn once (sim/seasonal). The
   projects' weights: 1 an option, 2 for the heir's farm when two or more would inherit, at most 2 for an outbuilding (`AIMS`, sim/aims).
   The head's skill in thirds barely moves the outcomes (on time 92.7 / 94.3 / 94.2%, hungry 0.41 / 0.34 / 0.43 days, projects
   finished 0.71 / 0.64 / 0.66 a household-year). **P:** record these values as the first values, Proposed, and leave the question of
   whether skill should show more to the tuning run.
   **A (Kim, 30 Nov):** Yes: the code's values recorded in design.md section 7 as first values, Proposed.
3. Planning's cost: timed apart from the jobs line (tools/perf.js, "plans: reviews"), it is 30.7 ms a game day at populous small, game
   years 1 to 3 (about 330 living), against the target of 10 ms a game day at medium-y5 (about 880). The jobs line with it was 25.6 ms
   a game day at medium-y5 on 10 Nov before VB-258 and 201.9 on 28 Nov. **P:** a cost task for the review (how often it runs and what it
   walks), measured at medium-y5 by the nightly bench.
   **A (Kim, 30 Nov):** Yes: VB-2122 opened, the plan review within its 10 ms a game day.

# Archived 29 November 2026 (VB-665)

## VB-665: One scale for the simulation's meters (VB-665) (raised 29 November 2026)
1. Hunger: show it as "Fed" (100 minus hunger), so that a full bar is always good, or keep "Hunger" and colour its bad end? **P:** Fed, with the word Hunger in the title; the same for wetness.
   **A (Kim, 29 Nov):** Yes, but call it Thirst, not wetness.
2. Standing: unbounded, as a number with a meter whose scale is the village's top (at least 5) and a mark at the village mean? **P:** yes; no cap in the simulation, `meter` marks `over` past its max.
   **A (Kim, 29 Nov):** Yes.
3. Soil and field condition: soil as fertility against the best ground (0..100), condition 0..150 marked at 100 "unworn", tilth 0..40 as now? **P:** yes; folding them into one yield figure is a larger change.
   **A (Kim, 29 Nov):** Each yield factor is shown as what it is in the simulation, a multiplier on a normal crop, read as a percentage (100% normal); a factor is a base unit as well (fertility, soil, 1 + tilth, wetness, weather): the page may show their product, the expected crop. Other quantities in units as readily interpretable (proposal in the thread, 29 Nov).
   **A (Kim, 29 Nov):** Addendum (Kim, 29 Nov): factors can affect more than just crops. Other units: Fed yes; skill as a level with the progress remaining to the next level; condition, attitude, standing, opinion, traits as proposed in the thread (backlog/VB-665.md notes).
4. Traits, culture values, skills, attitudes: 0..100 (x100 of the stored thousandths), no good end except skill (full is good)? **P:** yes.
   **A (Kim, 29 Nov):** Yes.
5. A head's bias (a multiplier about 1) as a signed -100..100 lean? **P:** yes, 0 is no lean.
   **A (Kim, 29 Nov):** Not shown: the head does not know its own lean; at most its effect (e.g. stocks 12% more wood than the custom) in an info view.
6. Is the scale the page's alone (simulation keeps 0..1 and so on; about 6 page files, no saved field) or the simulation's too (about 60 sim files, a save migration, a re-tuning)? **P:** the page's alone.
   **A (Kim, 29 Nov):** Page only for now; the end goal is the simulation too: the code should make sense and be interpretable, not a random collection of variables.

# Archived 29 November 2026 (VB-1947)

## VB-1947: When do the tunables move out of src/sim/rules.js (VB-1406 step 9)? (raised 27 November 2026)
1. VB-1947 moves the tables several domains read out of `src/sim/rules.js` into files by domain, with `VB['sim/rules']` kept as the joined view so that none of its 107 readers changes. It touches what every module reads at load, so every branch in flight that edits a table conflicts with it once. When should it go ahead?
   **P:** after the slice work in flight has merged, in a quiet hour, as one task: the joined view keeps every reader as it is, and `tools/same.js` shows it.
   **A (Kim, 29 Nov):** Yes, as proposed: after the slice work in flight has merged.

# Archived 29 November 2026 (VB-1472)

## VB-1472: Is the labour budget the limit on a holder's parallel large projects? (raised 25 November 2026, moved here 27 November)
The rule that a household keeps at most one project is out of the design (Kim, 21 Nov); what takes its place is open (`backlog/VB-1472.md`). The
aims design (`docs/plans/four-scales/aims.md`, parked: designed, not scheduled) proposes an answer.
1. **Is the labour budget the limit on a holder's parallel large projects?** **P:** yes: any number, each sized to the season's spare after the
   work the household lives by, ranked by its `by`; a `home` aim's plot is not the menu's one project.
   **A (Kim, 29 Nov):** Yes, as proposed.

# Archived 28 November 2026 (VB-1943)

## VB-1943: VB-1943: the derived load order cannot equal today's manifest (raised 28 November 2026)
VB-1943 was to derive the load order from each module's load-time reads, with the `@sys` layer as the tie-break, and stop if the
result differs from `src/manifest.json`. It differs. The reads fix 68 of the 220 adjacent pairs. Of the pairs no read orders, 1,923
put a higher layer first today (sim/attitudes and culture [social] before sim/rules [kernel]; sim/people [kernel] after sim/births;
draw/* after the roots), and 3,619 are in the same layer. Sorting by reads, then layer, then name moves 217 of the 221 modules. The
order of `KINDS`, of event subscribers and of rule contributions is saved state and determinism (target-v2, principle 18).

1. Should the load order change once so that it can be derived, or should the manifest stay?
   **P:** Keep `src/manifest.json` as the declared order and close VB-1943 as not worth doing. A new module still adds one line
   there, and `tools/dependencies.js` `violations` already checks the line against the reads. To change the order instead, a later
   task would reorder once to reads, then layer, then name. It would re-record `tests/counters.json`, check old saves against the
   new `KINDS` order and show the effect with `tools/same.js`, and only then drop the manifest.
   **A (Kim, 28 Nov):** Ok: keep src/manifest.json as the declared order; VB-1943 closed.

# Archived 28 November 2026 (VB-1771)

## VB-1771: Duties of the days ahead: Q5's rise did not show; should the head's rule give duties? (raised 28 November 2026)
1. Should the head's default author give duties? (VB-1771; design.md section 7, Plans at four scales: The days ahead; docs/plans/four-scales/README.md, section 4, Q5)

   Q5 predicted that duties would raise the share of member-days that begin with yesterday's type of work from 63 to 66% to at least 72%. They do not raise it. Measured with tools/q5.js on populous small, 2 years, seeds 7 and 11, with the rule on and with it off:
   - continuity: 73.8% and 73.3% with duties, 74.3% and 74.0% without. The share is already above 72% with no duty, by this measure (the type of the first task of each member's morning list).
   - windowed work begun no later: 86.0% and 88.0%. On seed 7, 370 tasks began earlier and 399 later, so the two runs part both ways and nothing is delayed systematically.
   - vital hours unmet at the evening's end: 37 and 22 with duties, 65 and 44 without.
   - hungry household-days: 2 and 45 with duties, 7 and 42 without.
   - tests/hay.js and tests/meadows.js are green, and the gate holds with the rule on.

   Duties cover only the kinds of their type that are due each day or that a household lives by (water, meal, wood, fodder, milking). A member's day mostly begins with field work, and field work is never a duty, so duties cannot move this share by construction.

   What ships now: the rule's giving is off (SWITCH.duties in sim/day). The mechanism, the verb (assign with a duty) and the decision point `duty` are live.

   **P:** Turn the rule on. Duties delay no windowed work and roughly halve the vital hours left unmet, and Q5's figure of 72% is read as already met. The other answers: (b) drop duties, as section 4's refutation says, so that the days ahead hold dates and dated steps only and the build is removed; (c) leave duties to controllers only, given through assign, which is what ships now.
   **A (Kim, 28 Nov):** No: leave the head's giving of duties disabled (SWITCH.duties stays off).

# Archived 28 November 2026 (VB-1973)

## VB-1973: A seed loan before sowing, after a failed year (raised 28 November 2026)
1. A household that ate its seed in a failed year sows nothing the next spring (VB-1965: populous seed 7, household 0 ate 235 of seed in year 7 and sowed 0 of 12 fields in year 8, eating the gifts and grain loans it got, though idle half its working hours). design.md, Loans (slice 5), makes seed corn after a failed year the first loan and leaves open whether it is repaid in the crop lent. May the seed loan be built now, and how is it repaid?
   **P:** Build it now (VB-1973): before its spring sowing a household holding less seed than its fields to be sown want asks a seed loan through sim/loans (its village's lenders, its store, a trade partner, as a grain loan); the grain lent is set aside as seed (reserved, so the meal does not eat it before the sowing) and repaid at the end of autumn as a grain loan is (LOAN.adds by the practice), in grain whatever its crop.
   **A (Kim, 28 Nov):** Yes, borrowing seed corn sounds very reasonable. (Repayment not answered; built as proposed, repaid in grain at the end of autumn, unless Kim says otherwise.)

# Archived 27 November 2026 (VB-1779)

## VB-1779: goodwill for the head's own work past the levy (review F1) against the gate (raised 27 November 2026)
1. The review of VB-1779 (F1) asked that the head's own work past the levy, with no demand made (its allotment's rest of the list; about a quarter of levied hours until VB-1762 makes it given), be booked demanded but owe no goodwill. With F1 the gate fails: populous 11, settlement 8 falls from 16 to 7 (base 15). The cause traced: heads then owe their members far less, so their gratitude to members falls, demands grow cheap (about 4 times as many) and takes vanish; settlement 8 has no hunger and no loss of health, but its grown children marry out rather than found farmsteads at home, and in the gated run a widow marries away and her four minors go in trust to kin elsewhere. Over five reshuffled runs settlement 8 ends at 7 to 12 with F1, 9 to 19 without; the world's living are the same. design.md (What a breach costs) says hours demanded are booked as goodwill the head owes. Does F1 stand now?
   **P:** No: F1 stays reverted until VB-1762 makes that work given (design.md as it reads: every hour booked demanded owes goodwill; the gate holds); VB-1762 carries the change of goodwill and answers to its own gate. Else: F1 restored, the gate's failure accepted as a local shift of one two-household settlement, and docs/gate/base.json rebased on it.
   **A (Kim, 27 Nov):** Keep it reverted, as design.md books it (every hour demanded is goodwill the head owes).

# Archived 27 November 2026 (VB-1894)

## VB-1894: A planner's steps given back when it cannot work: for good, and for any illness (raised 27 November 2026)
1. **When the planner is well again or back, do its steps return to its own plan?** The take-back moves a step to the household's plan for good (VB-1755).
   **P:** No: they stay the household's, as at a take-back; the card says why, and the controller may author them again (a decision point at its next review).
   **A (Kim, 27 Nov):** P.
2. **Does an illness of a day or less count?** VB-1758 returns a lost holder's day-list tasks at once whatever the illness's length.
   **P:** Yes, at once, as the day's lists do: the step's author is a controller, and the default author cannot know the illness will be short (The future is someone's estimate).
   **A (Kim, 27 Nov):** P.

# Archived 27 November 2026 (VB-1893)

## VB-1893: Who may set a load down by a call, and when the called hand is off (raised 27 November 2026)
1. **Who may set a load down by saying so?** The Decided row says "a call sets a load down only when the caller says so, the cost shown first". Calls that send a carrier home today: the head's `dayCall`, a controller's queued `goHome`, an occasion's summons (`sim/occasions`), a pastime at home.
   **P:** Only a command that names `setDown`: the head's call and the pawn's own controller. The rules' summons (occasions, pastimes, drink) never set a load down: they wait for it to be brought in, as the day's end and a lent hand's hours already do (`sim/clock`, `sim/hands`).
   **A (Kim, 27 Nov):** P.
2. **Does a member called off while it brings a load in count as off from the call or from the delivery?** The hours of the walk home with the load are booked to the task's owner today (the six parts, VB-1761).
   **P:** From the delivery: the walk with the load is the task's (booked as its work), and the call takes effect when the load is in, as a levied day that ends on the road does (VB-1548).
   **A (Kim, 27 Nov):** There should be two kinds of call: an urgent one (drop everything and come now) and a non-urgent one (arrive within the hour or so).

# Archived 27 November 2026 (VB-1892)

## VB-1892: The take-back of a step first found at risk past its by (raised 27 November 2026)
1. **A step first found at risk only after its `by`: is it taken back at once, or does its author get one review to answer?** VB-1886 found that 8 of the 15 `by` misses on the deadline arm were first found at risk past their `by` (the head's estimate said on time until then), and the other 7 were never weighed between the `by` and the task's end; today the take-back also needs an earlier review to have found the step at risk, so none was taken back. The design says the author is asked, and "unanswered by the deadline" the default author takes over (answer 17: after its deadline).
   **P:** At once, at the first review past the `by`: the `by` was the author's deadline, and a controller that wants the step left marks it kept. The decision point stays open from the first at-risk finding to that review.
   **A (Kim, 27 Nov):** P.
2. **May a member's dated step bring its household's review out of turn on its `by` day and the day after?** README 3.5 allows the head's review "out of turn once a day for one cause"; today a slow head reviews every third day, so the deadline can pass two days unweighed.
   **P:** Yes, once a day, only for households with a member on its own plan (no cost in a run where none plans for itself).
   **A (Kim, 27 Nov):** P.
3. **Which side of the head's range makes a step at risk?** Today the check uses the estimate's centre (`mid`); README 3.5 makes the head's own range "the band inside which nothing is at risk".
   **P:** Leave the centre for this task (a step past its `by` is at risk whatever the band); the band is a separate change if Kim wants the hysteresis.
   **A (Kim, 27 Nov):** P.

# Archived 25 November 2026 (VB-1553)

## VB-1553: Standing duties: which gives way, the memory or the haymaking checks (raised 23 November 2026)
The mechanism of design.md section 7, Standing duties, is built and tested (`tests/duties.js`, at the proposed 1.25), and ships with `MATCH.keep` at 1: no memory, and a duty the head sets weighs nothing. On the merged branch every value above 1 turned a hard check red: `tests/hay.js` (populous 3 small: 89% of meadows mown and carried by autumn day 4 at 1.05, 1.1 and 1.2, 86% at 1.15 in a trial; 90 asked, 92% at keep 1) and `tests/meadows.js` (founders 42: a farm with animals and no meadow by its second spring, at 1.1, 1.2 and 1.25). Hands that keep to yesterday's type come later to work that opens with a season. A trial that counted every task with a window or of a project as held by all (so duties decide only among the standing chores) did not mend it (1.1: both red; 1.15: hay 86%; 1.25: meadows red), and was reverted.

1. Does the memory go live before the haymaking is retuned? **P:** No: keep stays 1 until the tuning run, which raises it to 1.25 together with the haymaking's urgency (`MATCH.urgency.mowPerDay`, `rake`) so that `tests/hay.js` holds its 90%; VB-1555 and VB-1556 are built against the mechanism at 1.25 in their tests, as `tests/duties.js` is.
   **A (Kim, 23 Nov):** The idea of standing duties is kept; this mechanism (the keep factor, the verb and its buttons) is removed (design.md section 7, Standing duties: Open).
2. Or is the bound of `tests/hay.js` (90% in by autumn day 4) the one to move, the memory being worth three points of it? **P:** No: the hay is what the animals winter on; the check stands.
   **A (Kim, 23 Nov):** The idea of standing duties is kept; this mechanism (the keep factor, the verb and its buttons) is removed (design.md section 7, Standing duties: Open).
3. While keep is 1, should the Plan tab offer the head's Set and Lift buttons, which then change the record and the card's line but no one's day? **P:** Yes, as built: the choice is kept and shown ("set by the head") and weighs from the day keep is raised; say if they should be hidden until then.
   **A (Kim, 23 Nov):** The idea of standing duties is kept; this mechanism (the keep factor, the verb and its buttons) is removed (design.md section 7, Standing duties: Open).

# Archived 24 November 2026 (principles review)

## Principles review of 24 November: the proposed principles and the inconsistencies among the principles (raised 24 November 2026)
The review is `docs/review-principles-2026-11-24/` (`tasks.md`, `prs.md`, and `synthesis.md`, whose Proposed principles and
Inconsistencies hold the full text, rationale and evidence of each question). Asked in a session with Kim and answered there.

1. **P1, The simulation has no hand of its own** (umbrella). **P:** the simulation supplies nature and chance; it never moves a thing, does
   an act, knows ahead, judges or aims: each of those is some pawn's, with what that pawn has and can know. Nothing teleports, Every act
   is a pawn's, The future is someone's estimate, A wait is the thing waited for and Mechanisms, not prescriptions stay as its named cases.
   **A (Kim, 24 Nov):** As proposed.
2. P1's extensions, each on its own. **P:** (a) no decision reads a draw before it falls or a quantity not yet realised; all of the present
   and the past is known to all (for now), nothing of the future is (VB-1551, #211, #271, #282); (b) chance is for what nobody decides; a
   pawn's yes or no is a threshold on what it weighs, never a die and never a count of years (the candidate of VB-682); (c) whatever state the
   played pawn has, every pawn has; `st.player` holds only the frame (VB-1645, VB-680, VB-1613).
   **A (Kim, 24 Nov):** All three, as proposed.
3. **P2, Nothing is left to no one.** **P:** a party (a pawn, a household, a village, a plan) ends only as the last step of a process that
   passes on or ends each thing in its keeping, each right it holds and each obligation it owes or is owed; a body exists from its first
   holding to its last. A household that has died out stands as an estate until its goods have gone; VB-650's remaining goods pass with
   the farm to whoever takes it.
   **A (Kim, 24 Nov):** As proposed, the remaining goods passing with the farm.
4. **P3, Title moves at once; custody moves by a journey.** **P:** what is owned may change owner where it lies, at once; where it lies
   changes only by a journey; whoever uses a good must have it in reach. A stake is title to grain in a named store (VB-637), inherited at
   once at death, the grain staying in its store (VB-1476); VB-672 the same.
   **A (Kim, 24 Nov):** As proposed.
5. **P4, A rule reads the measure, never the name**, and whether class may feed a rule (synthesis, c1). **P:** a name is read from what a
   person, household or place does and feeds no rule; a rule reads the measure behind it; class too. Target-v2 principle 7 and `AGENTS.md`'s
   line on categorical views are reworded to match; VB-318's two effects read the measure (income from others against need).
   **A (Kim, 24 Nov):** As proposed: class feeds no rule.
6. The split 600 farming / 325 town and craft / 75 elite (synthesis, c2). **P:** a probe's band, measured and reported, never steered toward
   (target-v2 principle 17); the elite principle's words admit a measured band and still forbid a rule that aims at it.
   **A (Kim, 24 Nov):** As proposed: a band to observe.
7. **P7, Whoever cannot keep itself is someone's charge**: a ban, a custom or a charge? **P:** a charge: every dependant has a named living
   minder, an obligation that passes at once like any right (P2 at the minder's death); leaving is allowed and costs what it costs the
   child, which the parent weighs (VB-1602, VB-1606, VB-1585, VB-1240).
   **A (Kim, 24 Nov):** A charge.
8. Parity (synthesis, c4): `design.md` ("a choice the player is given is a choice every pawn makes") against target-v2 principle 15 ("the
   player may be offered more options ...; never fewer"). **P:** the same verbs and checks for all; a pawn's own chooser may consider fewer
   of them for cost; both texts say so, and cover state (2c).
   **A (Kim, 24 Nov):** As proposed.
9. Candidate 19, "The automatic head gets by; the surplus is the player's to find" (how good the unplayed head is). **P:** none (put to Kim).
   **A (Kim, 24 Nov):** No: the automatic head chooses as well as its cost budget allows. The player's edge is foresight and attention, not a
   head made weaker on purpose.
10. **P5, One quantity, one reckoning.** **P:** a quantity has one unit, one scale and one function that reckons it; a bound is kept in the
    unit it was argued in; an estimate is reckoned by the same function as the doing, from what the estimator knows (VB-1670, VB-1621,
    VB-685, VB-444; the candidate of VB-444).
    **A (Kim, 24 Nov):** As proposed.
11. **P6, What can be undone costs something to undo.** **P:** a choice a pawn can reverse is held by the cost of reversing it, which the
    chooser weighs; a named dead band only where the world charges none (#247, #171, #199, #234).
    **A (Kim, 24 Nov):** As proposed.
12. Candidate 25, "A red check ships at the nearest passing value". **P:** strike it: it lets an outcome check set a parameter.
    **A (Kim, 24 Nov):** Struck.

# Archived 18 November 2026 (VB-190)

## VB-190: roads, boats and ice (slice 10): the plan's proposed answers, on which its design text and tasks are built (raised 16 November 2026)
The plan is `docs/plans/VB-190.md`; the design text is `design.md`, Climate and travel beyond walking, all Proposed. It was written unattended, and its tasks (VB-807 to VB-818) are built on the proposed answers: striking one means rewriting the task named with it.
1. Freeze and thaw dates by latitude. **P:** a world has a latitude, one of four climates (southern 57 degrees, middle 59, northern 62, far north 65); the map's north is 3 degrees colder than its south on medium, read in three bands; a winter has at most six dates a band (frost and snow, lake ice bears, the sound shuts to boats, sound ice bears, the thaw, open water), computed in autumn from one curve and the winter's warmth and taken from a due-queue. A normal winter: none at 57; at 59, snow winter day 2 to spring day 3 and lake ice winter day 5 to spring day 4, sound ice only in a hard winter; at 62, lake ice winter day 2 to spring day 6 and sound ice winter day 7 to spring day 5; at 65, lake ice autumn day 12 to spring day 7. Every figure is from memory (plan, section 3). (VB-807)
   **A (Kim, 18 Nov):** As proposed.
2. The capacities of cart, sledge and boat. **P:** carts as Decided (30 on the back, 90, 300); a hand sledge 90 and an ox sledge 450; the small boat (the fishing boat) 150 rations beyond its rower, a passenger counting 40; a large boat 900 or 12 people beyond its crew of 4. (VB-811, VB-812, VB-814)
   **A (Kim, 18 Nov):** As proposed.
3. What a cart needs underfoot. **P:** a hand cart crosses open ground (meadow, field, stubble, shore, heath) and other ground only on a path, a lane or a built way; an ox cart open ground but heath, and other ground only on a lane or a built way; neither takes a steep step; marsh only on a causeway. Today a cart goes wherever a walker does. (VB-810)
   **A (Kim, 18 Nov):** As proposed.
4. Upkeep duty. **P:** a custom, `wayDuty`, with three options: the village mends its ways on its work days (the start of every culture), each farm keeps a lot in proportion to its fields (the Swedish road lots), or the builder keeps what it built. A neglected stretch is named at the meeting; fines wait for the cases. (VB-815)
   **A (Kim, 18 Nov):** As proposed.
5. Desire lines. **P:** a way is built only along a worn way: once a year the alderman reckons, from the crossings counted on its tiles and the loads that went on the back for want of a way, what a stretch would save, and puts to the meeting the one whose saving over 5 years most exceeds its building hours; a cart wears a tile as three walkers do. This generalises your answer of 12 November on where a bridge is built. (VB-815, VB-115)
   **A (Kim, 18 Nov):** As proposed.
6. A boat's pace. **P:** 0.5 a tile of water for the small boat (twice a walker's pace on meadow) and 0.35 for the large boat; 3 to put out. target-v2 has 0.35 for every boat. Measured: between the two the pairs of villages within 12 hours move by a tenth to three tenths; where the boat lies matters more. (VB-812, VB-814)
   **A (Kim, 18 Nov):** As proposed.
7. A slow cooling over centuries (asked by VB-160). **P:** no. In the curve used, a degree colder is a game day or two off a growing season of 27; the cooling from the 13th to the 17th century is put at half a degree to a degree (from memory), and Swedish tithes follow summer wetness more than warmth (Ljungqvist et al. 2023, as VB-160 read it); it would move every target slowly for little play. If wanted later it is one term of the curve, as a scenario's setting.
   **A (Kim, 18 Nov):** As proposed.
8. The gathering on a cold island (this moves a Decided date). **P:** the gathering after the harvest, on winter days 1 to 3 (Decided, 10 Nov), falls in the freeze-up, when boats are laid up and no ice bears, so islands gather apart. The day becomes a custom of the culture with two options, after the harvest (every culture of today) and midwinter (winter days 8 to 10, when the ice bears, as the winter fairs were); the cultures of a northern or far north world start with midwinter. (VB-809)
   **A (Kim, 18 Nov):** As proposed.
9. Open water for a small boat. **P:** the sea within 3 tiles of land and any lake; the large boat within 8; wider water is the ship's. At 3, two of four medium islands keep 40 to 42 pairs of villages apart. (VB-812, VB-814)
   **A (Kim, 18 Nov):** As proposed.
10. The climate as a choice when a world is made. **P:** yes: four climates beside size, seed and scenario, the middle one the default and the references' (so no target moves); the other climates are reported with no target. (VB-807)
   **A (Kim, 18 Nov):** As proposed.

# Archived 18 November 2026 (VB-445)

## VB-445: Settling in steps: what the plan decided in your place (raised 16 November 2026)
The plan (`docs/plans/VB-445.md`) and its tasks are built on the proposed answers, and the design text is marked Proposed; strike what you would have otherwise.

1. A new village's distance was Decided on 1 November as 10 to 30 walking steps from home, which were 3.3 to 10 hours then, 2.5 at most at 12 tiles an hour and 3.75 at 8. May it be hours: within 6 hours' walk of the home green, counted along the trail the party blazes, and at least 12 steps from every village's centre? At the journey scale, year 0, within 3.75 hours of pathless ground 1 to 19 villages an island have no site on meadow or forest. **P:** Yes: 6 hours is there and back in a day, so the mother farm can feed the clearing and the daughter comes to the mother's gathering; the 12 steps stay a distance, as room.
   **A (Kim, 18 Nov):** As proposed.
2. A small village is joined within 30 walking steps (Decided, 1 November). The same 6 hours, by the villages' table? **P:** Yes.
   **A (Kim, 18 Nov):** As proposed.
3. The party no longer moves at the round. The site is staked then; the party's adults blaze, raise a booth, clear and build as members of their old households, which feed them; the household and the village are founded when the roof is on and a field broken. The other way was a household founded at the round with its members lodged at their old homes. **P:** Founded at the move: a household is one place.
   **A (Kim, 18 Nov):** The household and the village are founded when the farmstead is complete (not at the roof and a first field); until then the party's adults work as members of their old households, which feed them.
4. May a leader choose which of the search's five best sites to stake? A leader not played takes the first; the played pawn would choose, which is a new act for the player. **P:** Yes, as an offer of the round answered within 7 days.
   **A (Kim, 18 Nov):** As proposed.
5. (From VB-447.) May the player order a trail? **P:** Yes: `blaze` is a verb any pawn has, for a body it may act for; a party's leader to its site, and a village's trail through its meeting and alderman.
   **A (Kim, 18 Nov):** As proposed.
6. (From VB-447.) Does a trail need upkeep beyond being walked? **P:** No. It fades as any wear does, and whoever needs it blazes it again, 1 hour a tile still trodden and 3 where it is gone: that is what makes it cheap and a built road dear.
   **A (Kim, 18 Nov):** As proposed.
7. Should a night without a roof cost health as a night in an unheated house does? It makes the winter journeys the design has (the suitor's visit) dearer, and gives the booth its use. **P:** Yes, by the house's own rule and no new number, measured on the journeys that exist before anything depends on it (VB-785).
   **A (Kim, 18 Nov):** As proposed.

# Archived 18 November 2026 (VB-1123)

## VB-1123: Plan mode: what Kim's decisions of 18 November leave open (raised 18 November 2026)
The task holds the requirements, the walks and the mocks (`docs/mocks/plan-mode-l.html`). The proposed answers are what the mocks drew.

1. With the stepping of targets gone from the game, does a head still hold a level it fills a store to (Decided, `design.md` section 7), now reckoned and never set? **P:** Yes. The verb `setTarget` and the steppers go for every head; the level stays as the head's own estimate of the need, and is the threshold the mode shows.
   **A (Kim, 18 Nov):** Yes. The player does it in their head; a head not played reckons it, as a margin it prefers over what survival needs, moved by its traits and skill; 1.5 times the baseline is a good starting point.
2. Does the plan draw the next action after the last one's uncertain end, or by each head's own reading? (You, 18 November: "start when the previous actually ends, but show the conservative reading in the plan. Or maybe not.") **P:** Work begins when the last ends. The plan shows the head's own reading, cautious or not by its traits, so a poor head's plan looks tidy and then fails. This rests on the estimate as Decided on 15 November; no evidence was found that farms planned by dated schedules.
   **A (Kim, 18 Nov):** The next action is drawn at the end of the last one's uncertainty, but is started when the last is done, and the plan shifts to show what happened.
3. Giving an action to a member is a new act: today a task is manned from whoever is free (`allot`). **P:** A head's verb, for every head; the automatic head gives by the custom's roles and its estimate; what is given to no one is manned as today.
   **A (Kim, 18 Nov):** Yes, `assign` or so.
4. A bar and small work are cut at half a day in the drawing. What is the mechanism? **P:** The head plans what takes half a day or more; shorter work a pawn fits into its own day, and the head sees its sum.
   **A (Kim, 18 Nov):** That is left for future work.
5. "And more", of the surplus: what else beside a feast and crafts? **P:** Gifts, and goods for the fair, each when its slice brings it.
   **A (Kim, 18 Nov):** We need a game info panel, collecting e.g. what actions are in the game and where they apply, preconditions, what they produce etc.

# Archived 18 November 2026 (VB-1107)

## VB-1107: marriage to kin by marriage (raised 16 November 2026)
From the playtest of 16 November (founders small seed 7, 80 years in the page): the round offered a widow of 52 her late husband's son of
23, raised in her house. `kinOk` (`src/sim/matching.js`) judges kin by blood alone, and The gate (Decided, 13 Nov: "keep the gate, add
nothing") allows no other bar; so a step-parent and stepchild, or a parent-in-law and child-in-law, may be matched. Every culture the
setting draws on forbade at least the direct line: Leviticus 18, the Church's prohibited degrees of affinity (to the fourth from 1215),
and the Swedish provincial laws after them.
1. May kin by marriage bar a match, as a reading of the gate's "kin no closer than the custom's limit" and not as a fifth condition?
   **P:** yes, as a custom of its own (principle 5), "Kin by marriage who may marry": none within the Church's fourth degree, none in the
   direct line, or no bar; the Nordic default "none in the direct line". Step-siblings marry under every option. `backlog/VB-1107.md`
   holds the criteria; marriages and growth reported before and after.
   **A (Kim, 18 Nov):** Yes, as proposed: a custom of its own, "Kin by marriage who may marry" (none within the Church's fourth degree; none in the direct line; no bar), the Nordic default "none in the direct line"; step-siblings marry under every option.

# Archived 18 November 2026 (VB-1122)

## VB-1122: handing on the farm in life (raised 18 November 2026)
Kim, 18 November, deciding VB-1121 (the player succeeds only at death): "if you pass the farm on before death (should one be able
to??) you continue playing as the same pawn". As built a farm passes in life by the timing custom alone, at the round (When the heir
takes over: at the holder's death; when the heir marries; when the holder turns 60), and no holder chooses it. VB-824 (ready) makes it
the holder's offer and lets a played holder offer at any time.
1. May a holder hand on its farm before its death? **P:** yes, where the village's custom has it (the two options that hand on in life
   stay; under "at the holder's death" nobody does), since the retirement contract is the setting's way for an heir to marry while the
   old live; and it is the holder's own act (VB-824's offer), which the custom times and a holder may make earlier but not refuse past
   the custom's time without a cost in the heir's opinion.
   **A (Kim, 18 Nov):** Yes, and by choice only: there is no automatic handing over of the farm. The elder may choose to hand on; that passes the farm to the new holder and does not trigger succession (the player plays on as the same pawn; VB-1121). The player has the choice as every holder has.
2. May the played holder hold out against the custom's time, since it must then play out a retirement? **P:** as any pawn may, at that
   cost; no rule for the player alone (principle 16). VB-1122 plans a retired life worth playing.
   **A (Kim, 18 Nov):** Yes, as proposed: the played holder may hold out as any pawn may, at that cost; no rule for the player alone.

# Archived 16 November 2026 (review of design.md for Kim's questions)

## Decisions made for Kim to overturn, and principle candidates (review of 16 November 2026)
1. **Four points of `design.md` stood as the orchestrator's decision for Kim to overturn or accept**, all built: the marriage offer answered after the round, and a wished partner passing the round's rules and its lowest accepted score (Marriage as a negotiation; VB-233); Taken in before it starves (Households short of people; VB-283, VB-308); the showcase island as the scenario's picture (VB-340). **P:** accept as built; VB-682 may revisit the offer.
   **A (Kim, 16 Nov):** Accepted, all four.
2. **Five principle candidates surfaced and not yet in `AGENTS.md`:** practice before institution (VB-186); a wait is the thing waited for (VB-405); a label is read, never a switch (VB-189); what does not wear needs a way out (VB-702, D5); a made good is graded, a built thing is not (VB-702). A sixth, noted by VB-611 with no wording kept.
   **A (Kim, 16 Nov):** Accepted: `AGENTS.md`, Deciding without Kim, 18 to 21, and a clause of 17. VB-611's is dropped.

# Archived 16 November 2026 (VB-702)

## VB-702: Goods by kind (the plan of VB-702): a maker's skill and quality; granite millstones (raised 16 November 2026)
1. **Does a maker's skill make a better good, or only make it faster?** Skills are Decided (11 Nov) as rate: a novice works at 60%, a master at 130%. Principle 17 puts quality in the kind, and Kim set a single grade number aside (16 Nov). (a) Rate only: two whetstones of slate are alike, whoever cut them. (b) Skill also lengthens the life of a durable a household has one of (whetstone, grindstone, quern, kettle), by up to a fifth for a master; counted goods stay alike. (c) Every lot carries a grade. **P:** (a) now, and (b) when "the smith" should matter to those who buy from him: it costs one number on a record that exists.
   **A (Kim, 16 Nov):** Skill sets the quality of a made good as well as its speed: five grades of workmanship (shoddy, sound, good, fine, masterwork), drawn at making by odds that shift with the maker's skill, acting on everything the kind's properties do and on worth; counted, no record a piece. Moves 11 Nov (rate only). Principle 17; plan of VB-702, section 13; VB-761.
2. **May a millstone be granite, grinding slower?** Decided (11 Nov): a mill needs a pair of sandstone millstones, "so a village may have to trade before it can build". By principle 17 the quern's rule would carry over (granite, a fifth slower). (a) Sandstone only, as Decided: place decides who mills (principle 9). (b) Granite too, a fifth slower: most villages could build a mill unaided, and sandstone sells the better one. **P:** (a).
   **A (Kim, 16 Nov):** (b): granite too, a fifth slower. Moves 11 Nov (sandstone only). VB-093.

# Archived 15 November 2026 (VB-329)

## VB-329: nobody is sent over the sea (raised 13 November 2026)
VB-329 (no pawn walks where there is no route) cannot hold its count of walks with no route at 0: at the tip, populous small sends 2 (seed 7) and 11 (seed 42) pawns in 10 years to a home in a village with no route by land, and they walk straight over the water. `design.md`, Between villages, Over the sea (Decided, 10 Nov) forbids marriage, claim, service and help between such villages; the code marries island-wide (sim/matching has no rule of distance by land), founds a couple's cottage from either village, and keeps VB-290's last resorts "among all, until slice 10's boats" for a guardian (sim/service), an orphan's kin and an emptied household's members (sim/heirs `kinHomeFor`, `serviceHome`). The task's work is kept at commit `48ea188` (`backlog/VB-329.md`).
1. Is the Decided point enforced now, before the boats, for marriage too? It narrows who can marry on an island of several landmasses, and growth with it (`backlog/VB-405.md`). **P:** yes, in one task (M, behaviour): a match, a cottage, a guardian, a kin home and a service home are sought only among villages with a route by land (`hoursBetween` finite), with marriages and growth reported before and after over populous and founders small; VB-329 then lands on top as built.
   **A (Kim, 15 Nov):** Yes, as proposed, by Deciding without Kim, 11 (accepted by Kim, 15 November): the Decided point is enforced now, for marriage too, in VB-436, with marriages and growth reported before and after; VB-329 lands on top.
2. What becomes of an orphan, or of the members of a household that ends, with no household by land to go to? **P:** they stay: the eldest child holds the farm (a household may fail; Deciding without Kim, 1), and an emptied household's members stay on in their house as landless; nobody crosses until slice 10.
   **A (Kim, 15 Nov):** As proposed, decided by the agent (a household may fail; Deciding without Kim, 1), surfaced as a close call: they stay where they are; nobody crosses until slice 10.

# Archived 15 November 2026 (VB-055)

## VB-055: the move to TypeScript (raised 12 November 2026)
The first decision is whether to make the move at all, and when; say no and the fourteen tasks (VB-373 to VB-386) are closed. The
questions below matter only on a yes, and their proposals then stand unless you change one. The survey and the fourteen tasks are in `backlog/VB-055.md` and `docs/typescript-plan.md`. Behaviour, `tests/golden.json` and `tests/counters.json` do not move in any of them.
1. The formatter. **P:** Prettier at an exact version, print width 120, single quotes; one sweep in P8 over `src/` (modules and the page script), then `tests/` and `tools/`, each in a commit of its own listed in `.git-blame-ignore-revs`, with `prettier --check` in `npm test`. Measured: `src/sim`, `src/gen` and the root modules go from 11,917 lines to 19,722; 26 functions pass 60 lines, against 11 now. (13 November, VB-380's note: `src/` is formatted already, Prettier 3.10.1 at these settings, with the check in `npm test`; what is left of this question is `tests/` and `tools/`.)
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12 (accepted by Kim, 15 November); what is left is `tests/` and `tools/`.
2. The bundler. **P:** esbuild, one dev dependency at an exact version, in place of `build.py` (P2); `index.html` stays one self-contained file. It also strips types for the page, so nothing else is built: Node runs the `.ts` of the modules, tests and tools as they are (Node 22.23 does, with explicit `.ts` extensions in imports and erasable syntax only).
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12: esbuild at an exact version in place of `build.py`.
3. The hook for timing and replacing functions (ten files, P3). **P:** the build's own instrumenting (an esbuild plugin that wraps named exports in a bundle made for the tool), because `tools/perf.js` adds nothing to `src/` and production pays nothing; the fallback is a `probe(key, name, fn)` registry in the source, an identity unless a hook is installed.
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12: the build's own instrumenting, with the `probe` registry as the fallback.
4. The width measures at the start. **P:** the baseline holds today's offenders at today's numbers (18 modules over 15 exports; 26 functions over 60 formatted lines) and only falls; the `src/sim.js` facade (106 exports, which only gathers the others) is in the baseline too, not exempt, so that no one is told it is allowed to grow. The other choice: exempt it as an aggregator. (13 November, VB-415: the exports measure is in the lint already, with the facade not counted and, in place of a baseline that only falls, an open split task asked of a wide module that gains an export; what is left of this question is the functions' baseline.)
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12: the functions' baseline holds today's offenders and only falls; the exports measure stays as VB-415 built it.
5. When. **P:** P1 to P3 and P7 now, beside anything; P4 to P6 (every module is rewritten) in one window at a slice boundary, with no other task that edits `src/` open or merged between them, and P8 (the formatter and the rename) in a second window right after; P9 to P14 beside other work. The slice boundary: after slice 3's wrap-up (VB-108) if it comes soon, or at any night when the orchestrator holds the other tasks back (about three agent sessions for the first window, one for the second). A window costs the tasks held back about a day each.
   **A (Kim, 15 Nov):** Go, at a slice boundary (Kim, 15 November): P1 to P3 and P7 beside other work now; the rewrite windows after slice 3's wrap-up (VB-108), as proposed.
6. The page script and the tests. **P:** the page script (`src/page/*.js`, one closure of 623 top-level names) stays a script and is formatted but not typed; the tests and tools stay `.js` and keep reaching modules through `VB` from `src/load.js`; the follow-up (the page as modules, the tests as `.ts`) is a note at the end of P14, not part of this plan.
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12: the page script formatted but not typed; tests and tools stay `.js`.
7. `strict`. **P:** not switched on for the project; a second `tsconfig.strict.json` with a ratchet of errors by file (P12) falls to zero over P13 and P14, and only then `strict` goes into the main config. Types are written for the state first (P10) and for commands and holders (P11), which are what the code review found.
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 12: `strict` by a ratchet in a second config, into the main one only at zero.

# Archived 15 November 2026 (VB-406)

## VB-406: the village store, a sink (raised 13 November 2026)
Measured by `node tools/store-flows.js` (tables in `backlog/VB-406.md`): over 50 years on populous small (seeds 3, 7, 11) the village stores take in 390,000 to 480,000 rations, give out 1 to 3% (2 to 4 households a year, 45 to 50 rations each) and lose 83% to rot; founders 79 to 81%. The store settles at a year and a half of its village's need. The cause is the filling rule (a quarter of every surplus, every year, whatever the store holds) against asks of about 1% of it; the rate only sets how large the store stands (at 5% a year it reaches 5 years of need and rots the same in the end). The common fields (VB-100) are 13 to 18% of the inflow, ten times what is given out, and are sown every year once begun.
1. The filling rule (Decided: "filled with 25% of each household's surplus at the moving round"). **P:** a household still gives a quarter of its surplus, but only until the store holds a target, half a year of its village's need (`HELP.storeTarget` 0.5, a named tunable); the rest stays at home, where VB-407's feasts and good-year gifts can spend it. Tried on the same runs: rot falls 74% (populous seed 7, 43 years: 326,725 to 84,649 rations; seed 3: 371,059 to 105,107), as many households are helped (64 against 91 on seed 7, 90 against 81 on seed 3), hungry household-days stay at 0 to 2 a year. A share of 0.1 with no target cut rot 44%.
   **A (Kim, 15 Nov):** As proposed, decided by the agent under Deciding without Kim, 10 (accepted by Kim, 15 November): the household still gives a quarter of its surplus, but only until the store holds `HELP.storeTarget`, half a year of its village's need; numbers before and after in the task.
2. The common fields under the same target. **P:** a common field is sown only in a year its village's store is under the target, and lies fallow otherwise (grazed as the meadow it was). Without this the cap leaves the commons as the main inflow (47% of it) and 71% of the smaller inflow still rots. Not yet tried in a run.
   **A (Kim, 15 Nov):** As proposed, by Deciding without Kim, 10: a common field is sown only in a year its village's store is under the target, and lies fallow, grazed, otherwise. Not yet tried in a run: the task runs it and reports.
3. The alderman's keep (VB-404, answer 3: a quarter of what households give the store). Under the cap households give about 85 rations a village-year instead of 430, so the keep falls from about 108 to 21 rations a year, and neither feeds a household (a village needs about 1,350). **P:** leave the keep to VB-314's plan, which sets it from the surplus offered and not from what the store takes; the cap goes ahead without waiting for it.
   **A (Kim, 15 Nov):** As proposed, decided by the agent (no Decided point moves): the keep is left to VB-314's plan, set from the surplus offered; the cap does not wait for it.
4. The rate (`ECON.villageStoreLoss`, a fifth a year). **P:** keep it; it is a household's second-year loss, and the store's grain is at least that old on average.
   **A (Kim, 15 Nov):** As proposed, decided by the agent: `ECON.villageStoreLoss` stays a fifth a year.

# Archived 15 November 2026 (VB-407)

## VB-407: feasts and keeping (raised 12 November 2026)
From the balance review of 12 November (`docs/balance/cards.md`, cards 3 and 4). You agreed that feasting and good-year gifts should drive the goodwill economy, and suggested longer keeping as a late-game lever. About a fifth of the grain harvest rots today.
1. When does a household hold a feast? **P:** at an occasion (a wedding, a funeral ale, the harvest home once a year) when its stores hold more than 2 years of its need above the seed; it spends up to a quarter of what it holds beyond those 2 years, as ale and food.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
2. Whom does it ask, and what do they owe? **P:** its kin and the households its holder has the strongest ties to, up to 20 guests (ale's number); each guest household is booked goodwill to the host's credit for the customary worth of what its members ate and drank, by the gift's rule, so the feast's worth returns as help in a bad year. Standing stays ale's rule (0.05 a barrel for 3 years, at most 4).
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
3. May a household give in a good year without being asked? **P:** yes, to kin first: on its planning day after the harvest a holder with the same surplus gives a household it has a tie to and that holds under a year of need, up to its allowance; generosity (the holder's own reserve, a stand-in until traits) decides how often.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
4. Keeping. **P:** nothing changes until facilities (slice 6): a granary then halves `ECON.storeLoss` for the household that builds one, and the plan names the side effect (larger stores, more to lend). Salting and drying stay as built.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
5. Animals as stored wealth. **P:** a herd counts as an outlet of the surplus (fodder and hay into an animal that keeps), and is designed with the customs of the animals (VB-141), not here.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').

# Archived 15 November 2026 (VB-405)

## VB-405: marriage, nursing and growth (raised 12 November 2026)
From the balance review of 12 November (`docs/balance/findings.md`; `docs/balance/cards.md`, card 2). Measured on populous small: growth 1.2 to 2.2% a year, almost nobody never marries, women marry at 20 to 21, and marriages put off for want of a home rose from none to 52 to 122 a decade. A cohort mock with the game's numbers gives a ceiling of 2.4% a year; 10 to 1,000 in 150 years needs 3.1%; founders reach about 1%.
1. How should marriage answer to scarcity? Today the ages are fixed (18 and 20) and a home must hold 1.5 years of food above its seed (`MARRIAGE.means`). **P:** keep the gate and treat its means test as the valve's setpoint, tuned so that the food ratio late in the game sits where the target needs it; add nothing that sets an age. The age then rises by itself as homes grow scarce, as it already does. Add the second half of the historical valve through service: a servant does not marry while in service, so a village short of land sends more of its young into service and more of them marry late or never.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
2. An infant's death and the nursing gap. Today a mother nurses for 48 days whether the child lives or not. **P:** the child's death ends it. It replaces losses (worth about half a point of annual growth in the mock) and is the part of nursing that regulates itself; the length of nursing stays fixed until a custom of it is wanted.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
3. How does an island reach 1,000? **P:** by settling families, stated as a number: one family of another culture every 2 years until 300 are living, then one every 10; and founders arrive as four unrelated families, so the kin limit does not bar the first marriages. In the mock a family every 2 years reached about 1,000 at year 150, and the same for 60 years only reached about 850. This is more than "very limited" early and matches it late.
   **A (Kim, 13 Nov):** Not as proposed. Kim, 13 November: there is no immigration until boats from the world beyond arrive, late in the mid-game (slice 8), and no teleportation: nobody appears on the island or in a village without having travelled there. Founders may still start as four unrelated families. Until the ship, the island grows by births alone; the plan restates the pace (question 4) for that, and settling families become the ship's.
4. Is 150 years to 1,000 the pace wanted? **P:** 150 to 200 game years, reported as a band; the vision's 40 to 80 hours of play holds either way at the speeds the page offers.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
5. Which mix of brakes should hold 1,000? Every mix has a cost: by hunger alone about half of children die; by marriage at 18 alone about half never marry; marriage at 26 with a quarter never marrying costs the fewest lives; a town at 3.3 times the farms' death rate drops life expectancy to 23. **P:** late marriage and service first, the town's deaths second (at about 1.5 times the farms'), hunger a rare event of bad years, and disease designed for the town only.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
6. Should a balance held by marriage be allowed to overshoot? In the mock it overshot by 3.5 to 4% sixty to seventy years after a famine and echoed for a generation. **P:** yes: it is a visible, historical wave of a generation, small against the seed noise of 20%; it is reported in the band and not damped.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').

# Archived 15 November 2026 (VB-404)

## VB-404: where the elite comes from (raised 12 November 2026)
From the balance review of 12 November (`docs/balance/findings.md`; `docs/balance/cards.md`, card 1). Four mock models tested slice 5's road from debt to land at the food ratio the game has (1.64 to 1.86 times need, under 1% of households hungry): at most one elite household in 150 years, rent and interest at 6 to 10% of output, land won by hard lenders, and nothing until the map is full (about year 150). Office and a tithe gave 12 households (77 people) by year 150 with no rise in land concentration, and nothing opposes them. The road from hunger through gifts and goodwill to land moved 70 fields in 250 years. The numbers come from mocks that mix the game's rules with invented ones.
1. Which roads should carry the 75? **P:** three, in the order they open. First, office: a household gains standing by feasts and good-year gifts (VB-407), standing elects it to the alderman's office (VB-314), and the office has an income (question 3). This is your road from goodwill to prestige, given a destination. Second, debt and land as slice 5 designs it, kept as the late and slow road once the map is full, with its ceiling of one field a hearing. Third, rank from outside (slice 8). The band for the wrap-up names the share each carries.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
2. The class rule. Rents and stores at 1.5 times need, three year ends running, counted 45 to 100 of 200 households as landed in the mock with no rents at all. **P:** landed when what a household receives from others (rents, an office's income, fees, interest, owed labour at 3 rations a day) has covered at least 0.75 of its need at three year ends running, and no longer after three below 0.5; its own harvest and stores do not count.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
3. What an office earns. A tithe is a tenth of everything every field produces, and overfed the elite in the budget (57% over its need with no tenancy). **P:** before any Church, the alderman keeps a share of what households give the village store each year as the office's keep, a quarter to start with, and is fed at the village's feasts; the Church's tithe comes with slice 8 and goes to the Church. The plan sets the share so that one office keeps one household at about 1.5 times need in a village of 15 farms.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
4. Patronage (agreed on 12 November: where kin help falls short a rich household gives, and the goodwill is worked off as days on its farm and weighed in the debtor's vote). As worded it was negligible in the mock: the owed work is cleared in a year or two. **P:** make it a lasting tie: while a household owes a patron more than 30 days of its need, it gives 2 days at the patron's harvest each year and its holder leans to the patron's side in a vote; the tie ends when the balance decays or is repaid, so goodwill's halving in 4 years is its brake.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
5. The brakes. Debtors' politics was the steepest brake in the mock (the remedy turning to labour once debtors hold 30% of the voice left 15 estates per 200 households; at 20%, 6.6); tenants leaving did not brake at all; fully partible inheritance cut estates and pauperised. **P:** keep debtors' politics (VB-320) and one field a hearing as the ceiling; drop "tenants leave" from the list of brakes; treat inheritance as elite turnover, not as a brake, with "buys out the rest" the default.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
6. Do the refactors VB-310 (Obligations), VB-311 (own and use) and VB-313 (Decisions) go ahead before this is answered? **P:** yes: every road above needs obligations, rights held apart and the meeting's questions; VB-312 and VB-314 to VB-321 wait for this plan.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
# Archived 15 November 2026 (VB-469)

## VB-469: work as blocks, the timetable and the estimate (raised 15 November 2026)
From the plan `docs/review-blocks.md` (after `docs/review-jobs.md`, sections 10 and 11). The design text is in `design.md` section 7 (A leg, and its end, to The timetable); these two are what the plan could not decide.
1. What does the player do while its pawn works a long leg (six hours of hoeing)? With blocks nothing happens to the pawn until the leg ends or is cut. **P:** the clock runs at the chosen speed as today, and the page gains one control, "until my task ends", which runs the clock at its fastest and stops at the leg's end or at anything that concerns the household (a call, a request for help, a death, an occasion, a store crossing a target). It is a control of the page's speed, not a verb: the simulation does the same with or without it.
   **A (Kim, 15 Nov):** Yes. Later there will be more for the player to do meanwhile (plan social manoeuvres, design outfits).
2. The estimate rests on foresight (VB-254: the stand-in traits, skill as head, the biases), which is ready and not built. **P:** VB-254 is built after the first four steps of the plan (legs as blocks and the page) and before the estimate, so the engine's change and the heads' judgement are measured apart; the order is VB-467, VB-468, VB-471 to VB-474, VB-254, VB-475 onward.
   **A (Kim, 15 Nov):** Yes.

# Archived 13 November 2026 (VB-283)

## VB-283: a household nobody can come to (raised 10 November 2026)
VB-283 replayed the ten full runs of the bands (`docs/bench/lone-households.js`; tables in `backlog/VB-283.md`). At `38b920d`, after VB-282 (a hungry household may eat its seed), 56 of the 225 household-years hungry over 0.3 after year 3 are of households with at most one grown member (34 households; 35 rows hold one field). The orchestrator decided, for you to overturn, that such a household is taken in when its seasonal ask for help falls short: a free relative moves in, else a servant (VB-308, ready; `design.md`, Households short of people, Taken in before it starves). That reaches 14 or 15 of the 56. In 42, nobody could come; 33 of those had a parent's, child's or sibling's household within reach. What becomes of them moves a Decided point, so it waits for you (VB-309, blocked).
1. Who holds the farm when its people go to kin? **P:** the kin household holds it in trust: it works the fields and takes the harvest, the owner and the holder stay the same, the house stands empty and decays; the trust ends when the holder marries or takes a servant at a moving round (they move back), when a ward comes of age, or at the holder's death (succession as today). The farm stays the family's, as the task asks, and the relation is the one splitting land already has (`design.md`, Handover and shares: the old household works the sibling's fields, Agreed 30 Oct), so VB-034 can reuse it. The other way: the farm is given up and stands empty, held by the village, with the family's birthright to claim it back (the machinery of a farm that dies out; nothing new, but the owner changes and the land goes out of use).
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').
2. The orphan rule (Decided, 1 Nov: with no relative to be guardian, the children go to kin and the farm stands empty). **P:** the kin who take the children hold the farm in trust in the same way until the heir is 18, so the farm stays the family's. The other way: keep the rule as decided; VB-309 then serves lone adults only.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').

# Archived 13 November 2026 (VB-184)

## VB-184: debt and land, slice 5 (raised 11 November 2026)
One question of slice 5's plan (`backlog/VB-184.md`) is left; the others stand as answered (`QUESTION_ARCHIVE.md`, 12 November).
Kim asked to iterate on this one before deciding (target-v2, decision 3). It holds VB-043 and the scope views after it (VB-044,
VB-092, VB-095).
7. Bodies: one membership graph, or a domain per kind ("Target architecture v2: decisions waiting", question 1). Measured on 11 November, as that question proposed (populous medium, seed 7, year 12: 1,031 living, 1,288 ever born, 211 live households): today's memberships as a graph of typed edges (residence, service, holding, a household's village, unions, and the dead's ended residences outside the live index) have 2,009 edges; the graph builds in 0.55 ms, the household cache derived from it in 0.33 ms and equal to today's for every household, and 1,000 moves (an edge ended, one made, the cache kept) take 0.86 ms; VB-043's bound is 50 ms. The cost that remains is history: about 2 ended edges a pawn ever born in the save, to be folded into the record like other history (rule 9). **P:** adopt the graph as Membership's truth, with the household cache Membership's own (VB-043 as rewritten). Only VB-043 and the scope views after it (VB-044, VB-092, VB-095) wait for this; the debt chain names households and villages as today.
   **A (Kim, 13 Nov):** As proposed (Kim, by the orchestrator's question round of 13 November: 'P on all, you may adjust').

# Archived 12 November 2026 (Principles for decisions)

Answered on 12 November 2026 in Kim's discussion of principles: Kim approved each disposition; an answer of P stands by AGENTS.md, Deciding without Kim.

## VB-294: where the village's choice of gathering is made (raised 11 November 2026)
Raised by the backlog's curation of 11 November. VB-294's criterion reads "A village's choice is a routine of its meeting (VB-257), so the player's pawn argues for it by advocacy as for any cause." VB-257's routines are village work (at most four a year, each a source of tasks on the `villager` basis), set "as a decision of the meeting (a command of the meeting, as its other decisions)"; a choice among hosts posts no work. Slice 5's VB-313 builds `sim/decisions`, the one place where a body's questions, procedures and ballots are asked (the custom votes first; VB-293's offers are planned to move there), but it is slice 5 and P3, and VB-294 is slice 4 and P2.
1. Is the choice of gathering one of VB-257's routines, or a question of the meeting of its own? **P:** a question of its own, made as VB-257 makes its decisions (a command of the meeting, the player's pawn arguing by advocacy), not one of the four routines; VB-294 keeps waiting for VB-257 only, and VB-313 moves the choice into `sim/decisions` with the other questions when it lands, so slice 4 does not wait for slice 5. The other way: VB-294 waits for VB-313 as well, and the fair moves behind slice 5's refactor.
   **A (Kim, 12 Nov):** P, by the principles of 12 November (AGENTS.md, Deciding without Kim).

## VB-284: tuning the food balance (raised 11 November 2026)
VB-284 measured where rations fall short (`docs/bench/food-balance.md`; populous small, seeds 3, 7, 11, 42, 15 and 30 years, after VB-282). Nobody is short
before year 16; in years 16 to 30, 196 household-years are hungry over 0.3 of their days: households of about 4 (2.3 adults, 1.6 children) on 2.9 fields,
**without cattle**, on worn soil, in summer and autumn after the second or third poor harvest. Households without cattle are 69 % of household-seasons and
all of the growth; on 3 fields they make 0.71 of their need (with cattle 1.33). No value is changed until you answer; the answers become one tuning task,
measured with the same runs. VB-048's fourth criterion points here.
1. Fields a household wants. `fieldsWanted` (`src/sim/fields.js`) counts the gross yield: `FIELDS.want` 1.1 of the need at `FIELDS.expect` 0.75 of 100,
   75 a field, of which 25 is seed, so the plan nets 0.73 of the need. **P:** count it net of seed, `ceil(FIELDS.want × rations / (FIELDS.expect ×
   fieldYield − seedPerField))` (the same as `FIELDS.want` 1.1 to 1.65 in today's formula), still capped by 2 fields a hand. Moves: a household of 2 adults and
   2 children wants 4 fields, not 3, a lone adult 2, not 1; the rows' farms from about 0.96 to about 1.3 of need in an ordinary year; more land taken
   (villages fill sooner, `FIELDS.room`), more hours in the fields, and the work counters of field jobs rise.
   **A (Kim, 12 Nov):** P, as a fix, not tuning: VB-389.
2. The soil without manure. `SOIL.wear` 0.08 a crop to `SOIL.floor` 0.75, so a farm without cattle farms at 0.80 to 0.84 against 1.07 with them. **P:**
   `SOIL.floor` 0.75 to 0.85 (stubble grazed and a field rested keep some of their strength). Moves: an unmanured field yields up to 13 % more; households
   without cattle on 3 fields from 0.71 to about 0.78 of need; manure's worth falls by as much (cattle keep their lead at 1.07); the early game unchanged
   (soil there is 0.99 to 1.15).
   **A (Kim, 12 Nov):** Parked for a tuning run that Kim starts: docs/tuning.md. No value changes.
3. Yield. **P:** `ECON.fieldYield` stays 100. Years 4 to 15 net 73 to 84 a field reaped and no household is short, stores at 126 to 517 rations; a higher
   yield moves the early game, which needs nothing, and the rise over a game is VB-160's. It would move: every harvest by the same share, stores and
   spoilage, the deals' surplus.
   **A (Kim, 12 Nov):** P: the yield stays 100.
4. The hungry gap before harvest. The gap is summer and autumn (3.3 % and 4.4 % of need short; spring 0.5 %, winter 0.1 %), as new grain is in store only
   late in autumn; the households short are those that start a season with under 12 days of food, after two or three poor years, since grain kept a second
   year loses 20 % a year. **P:** `ECON.storeLoss` [0.05, 0.2, 0.4] to [0.05, 0.1, 0.4], after 1 and 2 are measured. Moves: a household with a year and a
   half in store keeps about 2 to 3 days of its need more a year; little on its own (1 and 2 are the levers), more grain held by the good farms.
   **A (Kim, 12 Nov):** Parked for a tuning run that Kim starts: docs/tuning.md. No value changes.
5. What the animals give. Milk (`HERD.milk` 0.5) and manure (`SOIL.perLoad` 0.04) already make a household with cattle 1.33 to 2.0 of its need; the
   shortage is in the households that have none (new farms: 0.9 meadows against 5.9). **P:** no change to the animals' yields; instead a task in the animals
   arch for the herd's spread: a new household of 2 or more hands with a meadow wants a cow in its standing plan (from kin's herd at a marriage, or by a
   deal), so the share of household-years without cattle after year 16 falls from 0.75. It would move: herds, hay and meadows taken, manure on the new
   farms' fields, and the deals in cattle.
   **A (Kim, 12 Nov):** P, a mechanism: VB-390.

## VB-212: the wishes the survey could not sort (raised 10 November 2026)
VB-212 built the player's wishes for the moving round (`st.player.wishes`: `out`, `claim`, `serve`; the survey is in `backlog/VB-212.md`). Three wants in the round need a design choice, and each is left a rule, as the task's note asks. None blocks slice 2's wrap-up.
1. Settling new land. The round draws a chance for each waiting adult of a crowded village (`SETTLE.chance` by rounds waited, `src/sim/settle.js:215`), which reads as the pawn's own willingness, and the wishes have no field for it. Today the player's pawn leads a party only by that draw; a wish to stay (`out: false`) keeps it from leading one. **P:** a fourth wish, `settle`: `true` passes the draw and `false` never leads a party, with the round's other rules (age, provisions, land within reach, the village crowded) deciding as for anyone; a small task in slice 2.
   **A (Kim, 12 Nov):** P: VB-392.
2. Following a sibling to new land. A waiting unmarried sibling follows a settler by a draw (`SETTLE.follow`, `src/sim/settle.js:53`: "who choose to follow"). **P:** the same `settle` wish answers it: `false` never follows, `true` follows when a sibling leaves, `null` draws as now.
   **A (Kim, 12 Nov):** P: VB-392.
3. A married couple. The round treats a couple as one: one of them claims for both (`src/sim/farmclaims.js`, `claimants`), a settler's spouse goes along, and each is counted in `st.demand` on its own. So a played pawn wished to stay still moves when its spouse claims a farm or leaves, and a wish for one farm does not bind the spouse. **P:** leave it until marriage as a negotiation (VB-233) says who answers for a couple; then the player's wishes speak for the couple when its pawn heads it, and otherwise the spouse's own wish stands, as now. The pawn panel says so meanwhile.
   **A (Kim, 12 Nov):** P, by the principles of 12 November (AGENTS.md, Deciding without Kim).

## VB-162, VB-163 and VB-165: the external review's new tasks (raised 2 November 2026)
From the external review (`docs/review-external.md`). The task files hold the draft criteria; the answers below make them `ready`. VB-162 and VB-165 are page features, so they wait for the feature freeze to lift; VB-163 is tooling and may run during it. Questions 1 and 2 were taken up by slice 0's plan (VB-181, 3 November): the roadmap, whose slices Kim decided, makes the floors of question 1 the first asserted bands, and Kim's decision 9 (target-v2, section 8) replaces question 2 (reduced scenarios asserted in verify, the long runs reported nightly). VB-163 is rewritten and `ready`; answer "P" to move them to the archive, or change a floor.
1. VB-163: what should the long-run test guard? **P:** a floor against collapse, not the design's targets: a scenario's population ends at or above its start; no village of 3 or more households at year 5 is empty at the end; hunger causes at most 2% of deaths after year 3; no household is hungry on more than 30% of its days in a year after year 3. Founders today stand at 25 to 28 in year 38, so a target of about 3% growth a year would fail at once; the targets belong in the wrap-ups (VB-035, VB-048).
   **A (Kim, 12 Nov):** Superseded (12 Nov): only island-wide numbers are judged: growth over a scenario's seeds and no village emptied; hunger's share of deaths and the hungry households are described, with no target (tests/lib/bands.js; design.md, Balance loops and targets).
2. VB-163: which runs? **P:** populous small at seeds 3, 7, 11, 42 for 30 years; founders small at the same seeds for 50; heirs small at seeds 7 and 42 for 30; under 60 s on its own, seeds in parallel.
   **A (Kim, 12 Nov):** P, with founders at sixteen seeds, since growth is judged over the seeds.
5. VB-163 (raised 10 November 2026, by VB-163): two floors fail today. On the reduced run (populous tiny, 8 years) some 15 die after year 3, so one hunger death is 6 to 7% (seeds 3 and 42 have one each), and a household of seed 42 is hungry on 50% of its days in year 4 (one of seed 3 on 31% in year 7). On the full runs (`docs/bench/bands.jsonl`) 17 of 50 bands are out: hunger and starvation are 2.4 to 20% of deaths after year 3 in every populous run, and 3 to 38% in three of the four founders runs and in heirs at seed 42; some household is hungry on all its days (12 or more) of some year in seven runs, and heirs at seed 42 falls from 18 to 8. **P:** keep the floors as drafted on the full runs (reported, so they show the problem rather than hide it); on the reduced run assert hunger deaths at most 10% and the worst household at most 60% of its days, as `tests/lib/bands.js` now does, until a food task (the hunger of single households) brings them back to 2% and 30%.
   **A (Kim, 12 Nov):** Superseded (12 Nov): the hunger floors are descriptions, on the reduced run as on the full ones.

## VB-219: slice 1's wrap-up, kin help booked (raised 9 November 2026)
From the wrap-up's measurements (`backlog/VB-219.md`, notes of 9 November): help as a seasonal ask over 16 runs (seeds 3, 7, 11 and 42,
populous small, 15 years, four ways of stepping the clock each), the probe of the balances, the slice's cost, and The gift against the
code. None blocks a task.
1. The slice's share of the budget. `docs/bench/budget.md` gains `kin help and goodwill` (the gift's check, the booking, handovers and
   ends: 0.06 to 0.13 ms a game day at `medium-ref` in six runs, median 0.07), and its 0.1 ms has to come from somewhere, since the shares
   of 9 November sum to 192 ms with 8 kept back. **P:** from the 8 kept back (now 7.9): slice 1 is growth among today's systems. Help's own
   daily ask (about 0.45 ms) and the gift's moves and events (about 0.07 ms), which were help's before the slice, stay in hunger and meals'
   3 ms. (The other way: take 0.1 from hunger and meals, which measured 2.5 to 2.9 ms without the ask and 3.0 to 3.5 with it.)
   **A (Kim, 12 Nov):** P.
2. Households of one under the seasonal ask. Over the 16 runs, hungry household-days hardly moved (7,547 before VB-216, 7,648 now; the
   17% VB-222 saw is one way of stepping, and the others give +26%, -32% and +1%), but deaths from hunger and starvation rose from 32 to 43,
   and those in households of one person from 0 to 14 (in 9 of the 16 runs). A lone person whose ask brings nothing (no kin with a
   surplus, the store empty) waits a whole season. **P:** an ask that brings nothing at all does not count as the season's ask, so the
   household may ask again on a later day; a task builds it as a behaviour change and measures it by the same 16 runs, and the rule is
   otherwise kept (Lumps and occasions).
   **A (Kim, 12 Nov):** P, a mechanism: VB-391.
3. The store's last grain. In a lean season the village store gives its whole remainder to the first household that asks (the lowest
   id that day). At founders 7 (small), the store held about 80 rations for two hungry households: asking for 12 days at a time, as
   before VB-222, each got 36 in the first winter and household 4 the last 7.7 in spring; asking once a season, each got 29 in winter
   and household 4 the last 21.8 in spring, and household 5's one member starved in the autumn of year 2. **P:** keep it until the
   village has an agent that decides its store's gifts (The gift, Who books); question 2's change covers the worst case.
   **A (Kim, 12 Nov):** P: hunger is an engine; VB-391 covers the worst case.
4. Goodwill at a handover: section 9 says "a share of the holder's goodwill passes to the new holder, set by custom" (Decided, 3 Nov);
   The gift and the code pass a fixed half (`GOODWILL.share`, Agreed 8 Nov). **P:** half, for every culture, until a custom of
   inheritance takes it up (customs, or slice 5's estates); the row of section 9 gains "(half for now; The gift)".
   **A (Kim, 12 Nov):** P; design.md, section 9, reworded.
5. A balance between the old holder and the heir. At a handover, the half of the old holder's balance with the heir himself has nowhere
   to go, so it is cancelled, and the old holder keeps the other half (`passGoodwill`); since kin help runs between parents, children
   and in-laws, the heir can be the counterpart. The design does not say. **P:** keep it, and write it into Who books: "a balance with
   the heir is halved".
   **A (Kim, 12 Nov):** P; written into The gift, Who books.
6. Help in hunger (section 8) says "each adult keeps a buffer of 20–60 days' food (drawn per pawn) before giving"; the code reads only
   the holder's (a household without a holder keeps 60 days), as The gift's Allowance says. **P:** reword the row: "the holder keeps a
   reserve of 20–60 days' food (drawn per pawn) before giving; a household without a holder keeps 60".
   **A (Kim, 12 Nov):** P; the row of Help in hunger reworded.

## VB-187: the gossip experiment, for the talk plan VB-186 (raised 12 November 2026)
From the experiment of target-v2 10.2 (`docs/gossip-experiment.md`; `node tools/gossip.js`, seeds 1 to 10): stories meet the spread and
lie bands, averaging only its own; forgetting is the weak band. None blocks a task; VB-186 takes them up.
1. Which model for gossip. Averaging fails the forgetting, lie and counter-story bands by construction and makes strangers judge the
   subject as harshly as the witness (-0.60 against -0.19 under stories, at a year). **P:** model B, stories, as decided; averaging
   stays for attitudes (customs).
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
2. Saturation per audience. A story from spring is stale by the winter gathering: an island joined by ice hears it in 3 of 10 seeds
   (8 of 10 when the story is six days old), because its tellers lost zeal at home. **P:** a held story keeps two zeals, for its own
   village and for others, so news is told afresh to people from elsewhere. (The other way: only what happens at the gathering crosses
   the water, and other news only while fresh.)
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
3. Forgetting as a cohort. A village that retold a story together forgets it within a few days; at a heard story's half-life of one
   game year it is mostly forgotten by year 3 in 4 of 10 seeds, at 40 days in 10 of 10. **P:** a heard story's half-life of 40 game
   days, first-hand memories three times as long, and a per-pawn factor of 0.5 to 1.5 (wits, or seeded), so forgetting is a curve.
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
4. The forgetting band's measure. **P:** "mostly forgotten within three years" is held by under half of those who held it at its peak.
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
5. Sharpening and the hop discount. Without a discount on what a heard story writes, 54% of held opinions reach the extremes, since each
   hop sharpens. **P:** both: 8% sharper a hop on the told valence, 0.8 a hop on the memory it writes; the Proposed polarisation band
   measured as extremes (|opinion| at 0.8 or more) under 0.25 of held opinions and no village with 20% on each side of 0.3, checked in
   slice 7's wrap-up on the game (one story cannot test it).
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
6. The alehouse, not the gathering, carries news to the neighbouring village (the share of goers changes nothing; halving B's alehouse
   visits drops the fair-village band to 7 of 10). **P:** tune that band on the alehouse's draw from neighbouring villages.
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.
7. Belief is the parameter everything hangs on (a base of 0.3 leaves the fair's other village unaware in 7 of 10 seeds). **P:** a base of
   0.6, moved by the tie to and opinion of the teller and by fit, as in the experiment; fitted in the wrap-up.
   **A (Kim, 12 Nov):** P, as starting values for the talk plan (VB-186) to take up.

## VB-136: herding, as built (raised 12 November 2026)
Herding is merged (children do 69% of it; the numbers are in `backlog/VB-136.md`). Three things it showed that are yours to judge; none blocks a task.
1. A household without a child of 8 seldom herds: founders herd 0 to 22 of 54 grazing days (the mistress and the maid have herding priority 0, the
   farmer 2 and he is at the wood, the hay or the fishing), so their cows give about half their milk (7.3 rations a cow a year against 13.5).
   Nobody went hungrier for it in the runs (founders small, seeds 7 and 42: hungry household-days 4 to 0 and 0 to 0). **P:** leave it for now, as
   the real cost of a household without children; if it should not be, the lever is a village herd (one herder for the village's cattle, a
   routine of VB-257's kind, which is how it was done), not the women's priority.
   **A (Kim, 12 Nov):** P: the real cost of a household without children; hunger is an engine.
2. Cattle never got into a crop in any run: fences are mended at 0.65 and break in at 0.45, so the rule is exercised only by `tests/herding.js`,
   and VB-257's "an unmended fence lets the cattle in" has shown no consequence yet (two failed meetings in 30 years at seed 11, no crop lost).
   **P:** leave the numbers; the consequence comes when a village's routines can leave the fence out (VB-058, VB-100 and VB-120 add routines
   that compete for the four places).
   **A (Kim, 12 Nov):** P.
3. With herding, gifts and close friendships fall in the heirs run of `tests/record.js` (seed 7, 3 years: gifts 21 to 7, close friends 7 to 4;
   births, deaths and marriages the same): the herders are away from the houses by day. **P:** accept it for now and let the talk plan
   (VB-186) say whether herders meet each other on the pasture, which would give some of it back.
   **A (Kim, 12 Nov):** P; VB-186 says whether herders meet on the pasture.

## VB-300: dried fish and the boat, as built (raised 12 November 2026)
Dried fish and the fishing boat are merged (`backlog/VB-300.md` has the numbers and the builder's decisions). Two things for you; none blocks a task.
1. Every eligible shore household builds a boat (about 64 and 71 households at populous small, seeds 7 and 42, in 15 years), and a boat doubles
   the catch, so those households fish less and summer idle rises (28.1 to 32.7% and 32.7 to 36.9%) where the task hoped the craft would fill
   slack hours. Hunger barely moves (shore villages 19 to 18 hungry household-days at seed 7; 0 to 2 at seed 42). **P:** make the boat rarer
   and dearer rather than change the catch: it is a holder's project chosen by its values (VB-255), needs tar to keep (VB-301), and until
   then only a household with a surplus and two free hands builds one; and let the extra catch go to the rack for the fair (VB-255's target
   in rations), which is where the hours should go.
   **A (Kim, 12 Nov):** P: VB-393 until VB-255 and VB-301 land.
2. After the first year most dried fish is eaten from the larder before it would spoil, not through the pot; in winter the cook takes it
   for a quarter of the meals, a fixed share. **P:** VB-119 (mixed meals, now ready to be applied on dried fish) replaces the fixed quarter:
   dried fish is a `fish` source of the pot after fresh batches and before grain.
   **A (Kim, 12 Nov):** P (VB-119).

## VB-333: the longer harvest loses crops to frost (raised 12 November 2026)
Reaping is 15 hours a field and threshing 20, as you decided, and it is merged: reaping and threshing are each about 4.5% of the hands' year
(1.8% before), and hunger and deaths are no worse. One thing moved the wrong way.
1. Crops lost to frost about double at populous small over 15 years (field-years: seed 7, 60 to 113; seed 42, 46 to 72; founders 3 to 2 and
   0 to 3), nearly all in households with 4 to 6 fields and few hands. The task's lever, the reaping's urgency against the frost
   (`reapFrostPerDay` 5 to 2), made it no better (135 and 73) and was reverted: the limit is hands, not urgency. **P:** keep the hours and
   treat the loss as the signal the design wants: a household sows what it can reap. Two things then follow in tasks that exist: the fields a
   household wants (`fieldsWanted`) counts its hands at the harvest (a line in VB-254, the head's foresight), and neighbours help at the
   reaping (VB-106) and hired hands at the peaks (VB-319) take the rest. If the loss should fall sooner, reaping could start a few days before
   the crop is fully ripe at a small cost in yield.
   **A (Kim, 12 Nov):** P: the loss is the signal the design wants; VB-254, VB-106 and VB-319 take it up.

## VB-335: what a load of hay is (raised 12 November 2026)
Sheaves now come home by the load, 30 rations on the back and 90 on a cart with two oxen (`TRAVEL.load`, `TRAVEL.cart`). Hay is the same
question and is not changed: `KINDS.hay` still brings a meadow's 30 units (`HAY` in `src/sim/meadows.js`) home in one job of 4 hours and one
carry. A unit of hay is a cow's stall day (`HERD.hay`: cow 1, calf 0.4, ewe 0.2), so 30 units is 30 cow-days, a bulky load for one back.
1. What is a load of hay? **P:** by weight rather than by ration: a load is a third of a meadow, 10 units on the back and 60 on a cart (two
   oxen draw twice what a sheaf cart takes, for hay is light), so a meadow of 30 is three trips on the back or one cart; the job keeps its
   hours a load (4 hours for the whole meadow becomes 1.5 a load), and the household's hands come in as they do at the sheaves. The cost is
   the same walks as VB-335's (rule 9).
   **A (Kim, 12 Nov):** P: VB-394.

## VB-158 and VB-033: stakes and empty farms, as built (raised 2 November 2026)
Measured over 20–30 years on the small map (populous seeds 7 and 42, founders at six seeds, heirs at seeds 7 and 42); the numbers are in `backlog/VB-158.md` and `backlog/VB-033.md`.
1. Contests never happen. A stake may be contested only after about 18 months unworked (below `CLAIMS.contestBelow` = 0.5), but projects are finished within days: 421 projects, no contest and no lapse. **P:** keep as built; the rule comes into play once projects can stall (a household losing its hands, winter work, larger projects), and then the custom decides as designed.
   **A (Kim, 12 Nov):** P: keep as built.
2. Empty farms go to singles. Under "with the land" a couple needs a place to marry, so landless couples are rare and nearly every claimant moves in alone (populous seed 7: 8 farms restored, all by one person; most marry there within a few years). Restored households are hungry on more days than others (populous seed 7: 7.8% of household-days against 1.0%; heirs 42: 11% against 5%). **P:** keep; a lone claimant takes a servant at the next moving round like any lone holder (VB-152), and courting (VB-036) is where spouses come from.
   **A (Kim, 12 Nov):** P: keep as built.
3. Short provisions. A claimant's start is made up from the old households' grain "as far as they can", so one moved in with 23 grain for 4 fields. **P:** keep, as settlers' families give; or, if you want a floor, a claimant whose provisions fall short of seed for one field and 30 days of food waits a year to move in, as settlers do.
   **A (Kim, 12 Nov):** P: keep as built.

## VB-121: winter crafts (job review, second pass)
1. Tools. **P:** each household's tools from 0 to 1; 0.01 lost per 10 hours of field work; field work at (0.7 + 0.3 × tools) of the rate; a 4-hour craft job restores 0.1, posted in winter below 1 and in autumn below 0.6.
   **A (Kim, 11 Nov):** P, with iron: without iron tools mend only to 0.5, with it to 1 (slice 6's plan, VB-185).
2. Fence poles. **P:** a 4-hour trip in winter brings 4 poles and fells a tree; mending a stretch uses one; posted while a household has under 8.
   **A (Kim, 12 Nov):** P.
3. Who. **P:** a new type of work, crafts: farmer 6, farmhand 7, son 7, retired 5, wife 2, maid 1, daughter 1, child 0.
   **A (Kim, 12 Nov):** P.

## VB-115: building bridges (raised with VB-112)
Rivers are crossed only at fords (VB-112); bridges need construction (Kim, 30 Oct).
1. Where and when does a village build a bridge? **P:** at the yearly meeting, a village whose members walked more than 200 extra steps in the past year because of a river (route cost with a bridge at the best site less the cost over the nearest ford, summed over trips) builds one bridge at that site, at most one at a time.
   **A (Kim, 12 Nov):** P; VB-115 waits for slice 10's plan (VB-190).
2. What does it cost? **P:** 6 loads of timber felled from the commons wood (one felling trip each, as for firewood) and 40 hours of village work, at the priority of the green and well (VB-058); a bridge over a river (not a brook or stream) costs twice that.
   **A (Kim, 12 Nov):** P; VB-115 waits for slice 10's plan (VB-190).
3. Does a bridge decay? **P:** yes, like fences: its condition falls about 5% a year and a mend job restores it; below 20% it is impassable.
   **A (Kim, 12 Nov):** P; VB-115 waits for slice 10's plan (VB-190).

## VB-095: family tree by scope (planning)
1. What does the tree open on? **P:** the selected pawn's village: its living members, 2 generations up and 1 down from them, the rest folded behind "+ n more" nodes; a control switches to household, village, culture and the selected pawn's line.
   **A (Kim, 12 Nov):** P.

## VB-180: the next ownership boundaries (raised 12 November 2026)
The wrap-up of the ownership arch reran the map (`docs/architecture/ownership.md`, sections 10 and 11): 76 fields have an owner; 38 fields are still written by two or more modules (189 sites); the ownership baseline holds 7 sites (`pawn.role`, written by `sim/heirs.refreshRoles`). Slice 5 will give `pawn.owed` an owner (VB-310) and `st.owner` a companion (VB-311).
1. The baseline's last 7 sites. **P:** a small task moves `refreshRoles` into `sim/records`, as the cache's rebuild, so the baseline is empty and stays a ratchet at zero.
   **A (Kim, 12 Nov):** P: VB-372, now ready.
2. Which of the remaining boundaries to take, and when. **P:** none as a task of its own until a slice needs it, with two exceptions. First, the land fields (7.8: `w.dev`, `w.stones`, `st.used`, `w.trees`, `st.regrow`; 18 write sites outside layout and scenarios) and the farm occupancy fields (7.7) wait for VB-311, which decides land's owners, and are done with it or just after. Second, hay, larder and manure (7.6) go to `sim/stores` with the first slice-7 or later task that touches the byre's feeding (VB-136, herding and grazing, is the next); `herd.head`, `herd.cull` and the job store (7.9) wait until a task touches them.
   **A (Kim, 12 Nov):** P.
3. The groups the rerun found that the map did not list: the pawn's vital fields (`pawn.alive`, `pawn.age`: `sim/society`, `sim/lifecycle`, `sim/births`) and projects and plots (`village.plots`: 18 sites in 5 modules; `farmstead.project`, `farmstead.meadows`). **P:** the vital fields are one small task (`sim/records` writes them, called by lifecycle and births: S); plots and projects wait for slice 5's land work (VB-311) and the expansion's next change, since `sim/expansion` is their main writer.
   **A (Kim, 12 Nov):** P: the vital fields are VB-395; plots and projects wait for VB-311.
4. The stress tests as tests. **P:** do not write them as code now; section 11 of `ownership.md` is the review. Each slice's wrap-up adds the lines of section 11 it moves (for example slice 5's wrap-up, VB-035: rent, tenancy and obligations, tests 4 and 5A and 5B) and, where a stress test can run on the simulation, one integration test then.
   **A (Kim, 12 Nov):** P.

## Towns: the bases of city formation (cities review of 1 November)
The review (`docs/review-cities.md`) names eight bases of a town; the game has the landless (1), a surplus (2) and the sites (5), and lacks a way to move the surplus (3), work only a town does (4), rules (6), a patron (7) and a town's way of life (8). It proposes a new arch `towns` in five phases. No tasks yet: the answers let its plan task be written. Folded in by slice 4's plan (VB-183, 10 November): question 2 is replaced by the gathering and its fair (`design.md`, The gathering; The fair), on winter days 1 to 3, with no rule of two years' need (need and the floor decide); question 3 is answered (barter until coin, taxes drive money; `design.md`, Money); question 1 has a proposal (a town grows from a gathering by how often it is held; `design.md`, Towns and regions) and waits with 7 for slice 9's plan (VB-189); question 4 is folded into slice 5's block ("VB-184: debt and land", questions 1 to 6, 11 November), question 8 waits for slice 8's (VB-188). Questions 5 and 6 are about the game as it is and concern the expansion wrap-up (VB-035).
1. How does a town come about? **P:** both ways, as in Sweden: a yearly fair at the site of highest market potential grows into a market place (*köping*) once 3 households there live by trade or craft; the Crown charters a market place of 5 such households as a town (*stad*), and without the Crown a market place of 10 with a church counts as one.
   **A (Kim, 12 Nov):** Carried to slice 9's plan (backlog/VB-189.md).
2. What comes first? **P:** the fair (Phase 1): once a year after threshing (autumn days 6–8), one adult from each household within a day's walk or a boat crossing brings what it can spare above its seed and buffer, or buys what it lacks; it is also an occasion (VB-126) for people of different villages. In every run the households above their need make more than those below it lack, in the same years (section 3.2). A household sells only grain above its seed and two years of its need: in the review's toy town, a town fed from grain above one year's need left the countryside a fifth the size after 100 years (290 people against 1,402 over four seeds), and one fed from what would rot left its hunger unchanged.
   **A (Kim, 12 Nov):** Replaced by the gathering and its fair (design.md, The gathering; The fair; slice 4's plan, VB-183).
3. Money. **P:** none at first: everything valued in rations at fixed rates, paid in grain, animals, labour days or on credit; prices that move, and a silver unit of account, come with goods from outside (Phase 3).
   **A (Kim, 12 Nov):** Answered by slice 4's plan: barter until coin (design.md, Money).
4. The elite. **P:** grain loans repaid with a quarter more at the next harvest; unpaid after two harvests, paid in labour days, or with a field under a new custom "Debts are paid with" (labour; land; labour, then land; default labour); land beyond a household's hands let to landless tenants (*landbor*) for a quarter of the harvest; a master household (rents and stores at least 1.5 times its need for 3 years) ranks field work 2 of 10; prestige gains a term for wealth and for feasts given. Wealth now is flat (Gini about 0.3) but sticky (rank correlation 0.9 after 10 years), so it needs mechanisms to grow, not to persist.
   **A (Kim, 12 Nov):** Answered by slice 5's plan (VB-184, questions 1 to 6).
5. Two holders who wish to marry: answered 1 November (stability review); in `QUESTION_ARCHIVE.md`, built in VB-153.
6. Households of one: answered 1 November (stability review); in `QUESTION_ARCHIVE.md`, built in VB-152.
7. The urban penalty. **P:** the death hazard times 1.8 in towns (Stockholm had 52 deaths per 1,000 a year in the 1750s). The review's arithmetic shows a town of historical size (5% of the people) absorbs only a small share of the countryside's surplus of births; the main brake must stay late marriage and celibacy, which the game barely has (0–5% of women 45–54 never married, against 10–20% in the European marriage pattern).
   **A (Kim, 12 Nov):** Carried to slice 9's plan (backlog/VB-189.md).
8. The outside world. **P:** ships, the Church and the Crown as actors with fixed rules: ships call in summer at the best shore site with prices set per decade; the Church comes at about 300 people, takes a tenth of the grain and builds a church; the Crown taxes each farm, charters towns and frees masters who serve it from tax (*frälse*).
   **A (Kim, 12 Nov):** Carried to slice 8's plan (backlog/VB-188.md).
9. Scenarios. **P:** first "No land left" (a full island, buildable now: it shows the ceiling and the two problems above), then "The fair meadow" with Phase 1; the other five (`docs/review-cities.md`, section 6) as their phases are built.
   **A (Kim, 12 Nov):** Carried to slice 9's plan (backlog/VB-189.md).

## Target architecture v2: decisions waiting (raised 3 November 2026)
From `docs/architecture/target-v2.md`, section 10.1. None blocks slice 0, 1 or 2; each is needed by the slice named. Question 3 was answered on 3 November (`QUESTION_ARCHIVE.md`).
1. Bodies: one membership graph with rules per kind (Proposed; it passed the succession probe), or a domain per kind? Kim asked to iterate first. **P:** settle it by measurement in slice 5's plan: build the household cache from the graph at populous medium, and adopt the graph if the build and the updates stay under 50 ms (VB-043's bound). Measured by slice 5's plan on 11 November: 0.55 ms to build, 0.33 ms to derive the household cache; the numbers and the proposal are question 7 of "VB-184: debt and land".
   **A (Kim, 12 Nov):** Carried as VB-184, question 7, which holds the measurement and stays open for Kim.
2. The 600 / 325 / 75 target (target-v2, section 6.3). **P:** a band for a developed island at the end game, not a quota; strata counted by relation to production, not residence, so a rural smith or miller is in the 325. Reported nightly from slice 9.
   **A (Kim, 12 Nov):** Carried to slice 9's plan (backlog/VB-189.md).
5. Who mints, and when coin is taken (needed in slice 8). **P:** only an established Crown mints, after silver has circulated by weight; whether coin is taken is a norm learned from deals (target-v2, section 5.3); a town mints only by the Crown's grant.
   **A (Kim, 12 Nov):** Carried to slice 8's plan (backlog/VB-188.md).

## VB-184: debt and land, slice 5 (raised 11 November 2026) (questions 1, 2, 3, 4, 5, 6, 8, 9 and 10)
Slice 5's plan (`backlog/VB-184.md`), written while Kim was away: `design.md`, Households and other bodies, Land and rights, Exchange's Loans, obligations and cases, and slice 5's practices (all Proposed, 11 Nov); tasks VB-310 to VB-321, with VB-034, VB-035 (now the wrap-up), VB-043 to VB-045, VB-082, VB-092, VB-095 and VB-141 confirmed or rewritten and VB-046 closed into VB-035. Where the roadmap (3.5), target-v2 or an archived answer pointed the way, the orchestrator decided in Kim's place and the tasks are ready or wait only for other tasks; each such answer is marked "decided in Kim's place" and stands until Kim overturns it. Only question 7 (bodies) holds a task (VB-043, and the scope views after it). Question 4 of "Towns" (the elite) is answered by questions 1 to 6 below. Numbers for scale: a field is worth 120 rations (`SHARES.perField`), a household of four needs about 190 rations a year, a day's work is worth 3.
1. Remedies, and the custom "Debts are paid with". **P (decided in Kim's place):** a new practice with three options: labour; labour, then land; land; default "labour, then land", malleability 0.5. Labour: a day (8 work hours) for each 3 rations owed, within a year, worked as the creditor's tasks. Land: a field passes when the debt left is at least half a field's worth (60 rations), the field of least worth first, one field a hearing (the ceiling that tunes land concentration, target-v2 6.2); its worth above the debt is booked as goodwill to the debtor's holder; the debtor's household stays on it as tenant. Under "labour, then land" land is taken only for labour owed and not given within its year. No animals and no persons are taken. The cities review proposed "labour" as the default; under it land would not move in the default culture until the custom drifted, and the slice's probes (land Gini, tenancy share) would read nothing at four seeds.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
2. Tenancy terms. **P (decided in Kim's place):** a quarter of each harvest of the holding and 2 days' labour a year at the owner's harvest (`docs/roadmap.md` 3.5); the tenancy runs for its household while the owner's holder agrees at each handover (it does unless its opinion of the heir is below 0), and ends when the household dissolves or leaves; then the owner works the land or lets it again, a farm as an empty farm is claimed. No fixed term (the Crown's six years waits for the Crown, slice 8). A vacant tenancy is a home for a landless couple under "with the land".
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
3. Interest, and when a loan is due. **P (decided in Kim's place):** a new practice "Loans of grain are repaid": with a quarter more (default) or as lent, malleability 0.4, which an established Church may later claim as doctrine (usury, slice 8). Due when the borrower's next harvest is threshed, paid from grain above its floor, in part if it must; unpaid after the second harvest, defaulted (target-v2, trace 7.1). A short household borrows only after help has gone round, first in its own village (most grain to spare first), then from its trade partners of the gathering; no lending to a household its holder holds in enmity (below −0.3), nor to one with no field and a loan unpaid.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
4. Procedures per culture. **P (decided in Kim's place):** two new practices. "Who judges a case": the meeting's voices (default, weighted as customs are voted) or the alderman alone; "One's own cause": the parties' households stand aside (default) or vote. A tie goes to the alderman's voice; with no alderman the case is extended a year. Escalation to a landed arbiter beyond the village (target-v2 4.5, the implicit Crown) waits for a body above the village.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
5. Class thresholds, and what landed changes. **P (decided in Kim's place):** target-v2's thresholds (4.6): landed after three year ends running with rents and stores at least 1.5 times the household's need, and no longer after three below 1.1; also tenant, cottager and peasant, from rights. Landed changes two things, through rule contributions: the holder's field work falls to 2 of 10, and its prestige gains 0.2. The cities review's prestige for wealth and for feasts given is left to ale's prestige (VB-305) for now.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
6. The office of alderman. **P (decided in Kim's place):** chosen at the autumn meeting when vacant, among the village's holders, by a new practice "How the alderman is chosen" (elected by the meeting, default; by turns among the farms, a year each; malleability 0.3); held until death, retirement, leaving or the turn's end; he decides ties, he is the village's agent (the village store's help and loans are booked as goodwill to him in person, target-v2 5.5), and gains 0.3 prestige while in office. No land goes with the office in slice 5: the common meadow of target-v2's trace waits for grazing rights (VB-141).
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
8. Bands for the wrap-up's probes (VB-035), populous small at year 30, four seeds. **P:** land Gini (fields owned by live households) 0.25 to 0.45 (about 0.26 today, the cities review); tenancy share (fields worked under a tenancy) 3 to 15%; landed households 5 to 20 per 1,000 living (the end game's 75 elite per 1,000 is about 12 to 15 households, and slice 5 is only its first cause); elite turnover: 30 to 70% of the households landed at a year end no longer landed 30 years later. Reported, never failing; asserted on the reduced run only for loans and defaults.
   **A (Kim, 12 Nov):** P, as reported ranges for the wrap-up (VB-035): island-wide, never failing.
9. Hired hands' wage. **P (decided in Kim's place):** 3 rations a day of 8 work hours, the worth table's day's work, paid at the day's end; hired at sowing, haymaking and harvest when a field task has waited 2 hours, from the landless adults of the village with no task of their own; a landed household hires first, and none hires below its floor.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).
10. Who owes. **P (decided in Kim's place):** a loan, rent or wage binds the household (or village) its agent dealt for, so a holder's death leaves it standing, and there is no personal estate until personal goods exist (silver, slice 8); a dissolved debtor's obligations pass to the household that takes its farm, else to the one its last holder's heir lives in, else they lapse and the creditor remembers it.
   **A (Kim, 12 Nov):** P, as decided in Kim's place: it stands, by the principles of 12 November (AGENTS.md, Deciding without Kim).

# Archived 12 November 2026 (VB-335)

## VB-335: sheaves by the load, built and held back (raised 12 November 2026)
Built as you decided (30 rations on the back, 90 on a cart) and NOT merged: on top of VB-333's longer harvest it leaves the short-handed
households clearly worse off. The work is `docs/patches/VB-335.patch` (against `942ec05`); the numbers are in `backlog/VB-335.md`.
1. Populous small, 15 years, against the branch with VB-333: hauling goes from 14 to about 40 hours a household-year and the barn is reached
   1 to 2 days later; crops lost to frost rise again (field-years: seed 7, 113 to 118; seed 42, 72 to 95; nearly all in households of 5 or 6
   fields); hungry household-days 1 to 31 (seed 7), 6 to 10 (seed 42), founders 5 to 18; deaths 147 to 161 at seed 7; and by
   `tools/balance.js` households of nine fall from 1.02 to 0.73 of their need made, the lone holder from 1.61 to 1.51. **P:** merge it
   together with what lets a household match its fields to its hands, not before: the fields a household wants counting its hands at the
   harvest (VB-254), and neighbours helping at the harvest (VB-106). Or, sooner and smaller: stooks do not rot at the first frost but lose a
   share a day after it (the frost kills a standing crop; sheaves in stooks stand some weather), which takes the cliff out of a late haul.
   **A (Kim, 12 Nov):** Merge VB-335 as built.

# Archived 12 November 2026 (VB-119)

## VB-119: fresh fish on dried fish (raised 12 November 2026)
VB-119 was rebuilt on dried fish (VB-300) as you decided on 11 November, with a cook job under way finishing after 18:00, and measured by the
same runs (populous small, 30 years, seeds 3, 7, 11, 42; `backlog/VB-119.md`, third pass). Households are still hungrier: household-years
hungry on over 0.3 of their days 0 / 0 / 0 / 0 -> 6 / 0 / 5 / 2, hungry days 30 / 19 / 17 / 14 -> 261 / 33 / 170 / 40, grain at harvest 3 to
30% lower from year 5. Households dry 35,000 to 56,000 rations of fish over 30 years, as before, while 120,000 to 200,000 rations of fresh
fish spoil (40 to 46% of the fish landed for food): a boat's trip lands about two days of a household's need, and the summer's surplus that
fed the winter as meals is lost. The hungry households are the poorest (1 or 2 fields, many children, fished-out water) after a poor
harvest, and they eat their seed uncooked, at 1.25. The branch is committed, not merged.
1. How the summer's surplus is kept. **P:** a catch the household cannot eat before it spoils is dried, not lost: the drying want grows
   from a quarter of the winter's need to the winter's fish share of the pot and its season runs to the end of autumn (VB-300's `DRY`),
   and fishing for the pot waits while the fresh fish held covers the next 2 days of the pot (its urgency counts grain today, so a
   household with grain fishes daily and the catch spoils). Measured by the same runs before merging.
   **A (Kim, 12 Nov):** Merge VB-119 as rebuilt; drying the catch a household cannot eat is a separate task (VB-388), as proposed.
2. The seed a short household eats. **P:** it is cooked like other grain: the cook cooks from the seed what the coming day's meal would take
   from it (as `feedHousehold` does), so `rawGrain` falls only on days the cook is missed (seed 3 with `rawGrain` 1: 6 -> 1 hungry
   household-years).
   **A (Kim, 12 Nov):** In the same separate task (VB-388): the cook cooks the seed a short household would eat, as proposed.

# Archived 11 November 2026 (VB-119)

## VB-119 and VB-023: two tasks built and held back (raised 11 November 2026)
Both were built in the night's run and left out of its PR, because their own numbers show households no better or worse off. Each is kept as a
patch (`docs/patches/`) with its notes in the task file; the tasks are `needs-review`.
1. VB-119, fresh food spoils. With a 3-day shelf life, the cooking order and the cap of 4 batches, about a fifth of the fish landed spoils, and
   over 30 years (populous small) seed 3 goes from 3 to 9 household-years hungry on over 0.3 of their days and grain at harvest falls 10 to 30%;
   a mixed pot (a tenth saved) is in a fifth of the pots. Spoilage is 87% of the loss. **P:** merge it only with a way to keep fish (dried fish,
   VB-300, which the fair needs anyway): build VB-300 first, then VB-119 on it, measured by the same runs.
   **A (Kim, 11 Nov):** Accepted as proposed: dried fish (VB-300) is built first, then VB-119 is merged on it from its patch and measured by the same runs.
2. VB-119, grain eaten raw costs a quarter more (`ECON.rawGrain` 1.25, the agent's value; the design gives none). It is 13% of the loss, and less
   since the cook is called from idling (applied in the night's PR: days eaten uncooked 1,738 to 517 at seed 7, 2 years). **P:** 1.25, once a
   cook job under way may finish after work ends (most of the days still uncooked are cooks walking home at 18:00).
   **A (Kim, 11 Nov):** Accepted as proposed: raw grain stays at 1.25, once a cook job under way may finish after work ends.
3. VB-023, sowing first. Hoeing waits while a hoed field is unsown, so sowing comes 0.2 to 0.4 days earlier on every seed, but crops brought in
   over years 4 to 15 fall on two seeds of four (seed 3: 3,430 to 3,280; 42: 3,242 to 3,189; 7 and 11 rise by 10 and 64), within what runs
   diverge by, and `routeRefresh` triples for a reason not found. VB-322 already brought frost losses back to 3.6 to 5.7%. **P:** close VB-023
   as not needed after VB-322, and keep only its spring order of the template (sow before plow) if a head's plan should read so (VB-253).
   **A (Kim, 11 Nov):** Accepted as proposed: VB-023 is closed as not needed after VB-322; the template's spring order (sow before plow) is VB-253's to take up if a head's plan should read so.

# Archived 11 November 2026 (VB-185)

## VB-185: slice 6, the mill and the loom, the kiln and the quarry (raised 11 November 2026)
Slice 6's plan (`backlog/VB-185.md`), asked and answered in the session of 11 November; the design is in `design.md`, The mill and the loom, the kiln and the quarry. The numbers of its tasks (VB-360 to VB-371, VB-009, VB-093, VB-121) are Proposed and wait for each task's report.
1. Where do the ground's goods go? **P:** two halves: the mill and the loom as the roadmap has it, with iron for tools and stone for querns; then the kiln and the quarry (pots, brick, lime, the better houses).
   **A (Kim, 11 Nov):** P: two halves.
2. The iron chain. **P:** two steps: smelting at a bloomery a household builds, then mending and making tools as winter craft at home; a smithy when someone specialises.
   **A (Kim, 11 Nov):** P: smelt, then forge.
3. Tools without iron. **P:** iron lifts the ceiling: tools mend to half without it (work at 85%), to full with it.
   **A (Kim, 11 Nov):** P: iron lifts the ceiling.
4. Is the quern stone a good of place? **P:** yes, for new querns: sandstone at full speed, granite a fifth slower.
   **A (Kim, 11 Nov):** Yes, and they wear: a quern lasts about 20 years and must be replaced, so the need never ends.
5. How much of the textile chain? **P:** spin, weave and wear: yarn as background work, cloth on a loom, dress that wears out in about 3 years and costs health and standing when worn out.
   **A (Kim, 11 Nov):** P: spin, weave, wear.
6. Who spins and weaves? **P:** a practice, "Spinning and weaving are": women's work (default) or everyone's indoor work.
   **A (Kim, 11 Nov):** P: a practice.
7. How strong are skills? **P:** moderate: novice 60%, master 130%, halfway in 400 hours, a tenth lost a year unused.
   **A (Kim, 11 Nov):** P: moderate.
8. Which mill first? **P:** a water mill where the village has a river in reach, else the windmill; both need millstones and iron fittings.
   **A (Kim, 11 Nov):** P: water where possible.
9. What is clay for first? **P:** pots that keep the store, then brick and tiles with a kiln.
   **A (Kim, 11 Nov):** P: pots, then brick.
10. Does the fine house need lime? **P:** yes, for mortared walls; a foundation is dry stone.
   **A (Kim, 11 Nov):** A fine timber (lumber) house has a foundation of stone, not mortared. A stone house, more prestigious, is mortared.
11. The next grade of house. **P:** one fine house of mortared stone or brick.
   **A (Kim, 11 Nov):** Two more grades: the fine timber house, then the stone house.
12. Which of peat, salt springs, flint and amber does the slice build? **P:** peat and salt.
   **A (Kim, 11 Nov):** Peat as fuel only; salt, flint and amber wait.

# Archived 11 November 2026 (VB-357)

## VB-357: the ground, what is still open (raised 11 November 2026)
The generator lays bedrock and deposits and the page shows them (`backlog/VB-357.md`; `design.md`, World and scale, Ground); nothing digs. These wait for the slices that give the kinds a use, and need no answer before then.
1. Known or found? **P:** bedrock, clay and bog iron are known to all, as today (they show at the surface); the upland ores are found: a vein is unknown until a pawn has worked or herded within 2 tiles of it for a season, or prospects it as long work, and the overlay shows only what the played pawn's village knows. Until that is built, all is shown.
   **A (Kim, 11 Nov):** P: the upland ores are found, the rest known; all is shown until that is built.
2. What each kind is for, and when. **P:** clay with slice 6 (pots that keep food, daub and a brick hearth or oven for the better house); limestone with slice 6 (burnt to lime for mortar: a stone house needs it, so a granite village must trade for it); sandstone for querns, whetstones and grindstones (slice 6, in place of "stone ground"); bog and rock iron with VB-121 (tools that wear), rock iron needing a mine as a facility; slate, marble and soapstone for standing (roof, church and carving; slice 6 or 8); copper, tin, lead, silver and gold with slice 8 (coin and the Church's bells and vessels), through ships until then.
   **A (Kim, 11 Nov):** P, as proposed.
3. Does bog iron grow back? **P:** yes, slowly, as it did: a worked bog tile regains a load a year up to what it began with, stored as a value and the year it was set (rule 3), so bog iron is the peasant's lasting source and rock iron the rich, finite one.
   **A (Kim, 11 Nov):** P: yes, slowly.
4. Does quarrying (VB-332) read the bedrock? **P:** yes: a load quarried is of the tile's rock, and the foundation takes any kind; hours by hardness (granite 4 a load as written, sandstone and limestone 3, slate 3). Picked field stone stays granite everywhere (boulders the ice left).
   **A (Kim, 11 Nov):** P: yes, by bedrock.
5. Amounts and endless sources. **P:** leave the placeholders (clay 300 to 1,500 loads a tile, iron 200 to 1,200, gold 10 to 80; one tile endless in 5 to 15% of veins) until the first good that digs names a year's use; then set them so a village's vein lasts about three generations and an endless source is worth a town.
   **A (Kim, 11 Nov):** P: tune when a good uses them.
6. Further resources to lay in the same way. **P:** salt springs (rare, inland; salt otherwise by ship, as designed), peat (in marsh: fuel where wood is short, a second good of the marsh beside bog iron), flint (in limestone by the coast: strike-a-lights) and amber (rare, on sandy shores: standing, and a good for the ships). Not now: alum, sulphur, saltpetre, calamine and coal, which wait for dyeing, gunpowder, brass and towns.
   **A (Kim, 11 Nov):** All four: salt springs, peat, flint and amber (built in VB-357's second batch). The rest wait as proposed.
# Archived 11 November 2026 (VB-345)

## VB-345: crops and rotations (raised 11 November 2026)
Raised in a discussion with Kim on 11 November on how the game should handle different crops, the scale of a hex, planting, yields and the weather; the answers shape the plan task VB-345, which makes them concrete.
1. What are crops mainly for: risk and the labour calendar, goods chains such as ale and linen, or regional flavour? **P:** risk and the labour calendar.
   **A (Kim, 11 Nov):** all of those.
2. Who decides what is sown: a village custom of rotation the head works within, or each household? **P:** a rotation a farm, its default a village custom (one-, two- or three-course), the player as head setting it through a verb of the plan.
   **A (Kim, 11 Nov):** planning from the household's head, affected by their skill level (not a village custom).
3. The scale of a hex: are two readings of one grid enough (a site about 10 m across, land about 100 m across, about 0.87 ha, which today's yields and the 10 times compression of distance already imply), or are fields drawn finer than a hex? **P:** two readings of one grid.
   **A (Kim, 11 Nov):** that's good (two readings of one grid).
4. Fallow: rest only at first (it restores soil and is not grazed; only the stubble is grazed, once the infield is reaped), or grazed fallow, and so some coordination in the village? **P:** rest only at first.
   **A (Kim, 11 Nov):** rest only first.
5. Where does the head's skill act: on choices and timing only, or on yield as well? **P:** choices and timing only, or a poor head is punished twice.
   **A (Kim, 11 Nov):** choices and timing only.
6. Is having a crop's seed in the store enough to "know" the crop, or is knowledge kept apart from seed? **P:** seed is enough; a new crop arrives as seed by gift, dowry, the fair or the ship.
   **A (Kim, 11 Nov):** having seed is enough.
7. Order: a first batch (barley, winter rye, fallow, peas) as its own arch after slice 3, with the fibre and ale crops in slice 6? **P:** yes.
   **A (Kim, 11 Nov):** yes.
8. Do the founders arrive with barley only, so that other crops are something a village acquires? **P:** yes.
   **A (Kim, 11 Nov):** there can be a mix, so different villages have different starts, with scenarios having reasonable presets (e.g. in founders the two villages both have barley and one unique crop).
9. Rye and peas as the founders' two unique crops, one a village? **P:** yes: each village then lacks something useful, a second sowing season or a soil restorer.
   **A (Kim, 11 Nov):** yes.
10. Is the discussion far enough along to record the answers and write a plan task (no code; the implement tasks only after Kim has read the plan)? **P:** yes.
   **A (Kim, 11 Nov):** yes; discuss the system and its interactions with existing and planned systems first, before creating tasks (done the same day).

## VB-345: crops and rotations, the plan's batches (raised 11 November 2026)
Asked as the plan task VB-345 wrote `design.md`, Crops and rotations, in batches the same day.
1. Founders: `design.md` says 10 founders and no word of two villages. Does founders start as two villages? **P:** as built: a village of three farms and a lone farm, a village of one.
   **A (Kim, 11 Nov):** there are two villages in founders.
2. Rye at 4:1, not the 5:1 first suggested (late medieval Scandinavian rye is put at about four for one on permanent fields), its worth in its calendar and on fresh land? **P:** yes.
   **A (Kim, 11 Nov):** yes.
3. The player may hold any rotation there is seed for, while an ordinary head follows the village's usual one: is that the difference wanted, or is the player bound as the pawns are? **P:** the player is free.
   **A (Kim, 11 Nov):** yes, the player can choose freely (NPC pawns are only limited due to computational concerns).
4. Does a rotation become the village's usual one when most farms hold it, or does the meeting decide it? **P:** when most farms hold it.
   **A (Kim, 11 Nov):** yes (most farms hold it), but updated at the meeting.

## VB-345: crops and rotations, seed (raised 11 November 2026)
Asked as the plan task VB-345 wrote `design.md`, Seed and The scenarios' crops.
1. One household holds all the island's peas in founders, so a bad first year could lose the crop for good: an acceptable story, or should a second household carry a little pea seed? **P:** either; a second household makes the start less brittle.
   **A (Kim, 11 Nov):** have a backup household carry extra.
2. The order in which a hungry household eats its seed: the crop it holds most of first, the last field's seed of each crop last? **P:** yes.
   **A (Kim, 11 Nov):** yes.

## VB-345: crops and rotations, the plan to read (raised 11 November 2026)
The plan is `design.md`, Goods and the farming year, Crops and rotations (`node tools/doc.js design.md "Crops and rotations"`), with World and scale, Two readings of one grid. What Kim decided on 11 November is marked there; these are its points still Proposed. The tasks VB-346 to VB-356 wait for this reading.
1. The first crops' numbers (The first crops): rye as barley but for its calendar; peas 60 rations and 20 of seed, soil +0.04; fallow +0.08 for one tilling of 10 hours; rest and peas mend soil only to 1.0. **P:** as written, as starting values; the peas' have no source and the wrap-up tunes them.
   **A (Kim, 11 Nov):** P (as proposed).
2. The five rotations, and a farm's fields staggered through one. **P:** as written.
   **A (Kim, 11 Nov):** P (as proposed).
3. A fallow field does not count against the fields a hand can till, so a farm in three courses holds half as many fields again. **P:** yes; without it three courses feed a farm less than today's three barley fields.
   **A (Kim, 11 Nov):** P (as proposed).
4. The heads' thresholds: the lowest and highest fifth of foresight; an ordinary head rests a field below soil 0.85; a trial as a project. **P:** as written.
   **A (Kim, 11 Nov):** P (as proposed).
5. Seed: seed is the crop's own grain, in subtypes; help and gifts carry grain in the proportion the giver holds; a start in life and settlers' provisions carry a field's seed of each crop. **P:** as written.
   **A (Kim, 11 Nov):** P (as proposed).
6. The presets beyond founders: heirs (A rye, B peas) and populous (by the ground; about a third of villages barley alone); and in founders, the three farms the rye and the lone farm the peas. **P:** as written.
   **A (Kim, 11 Nov):** P (as proposed).
7. Each crop's reading of the weather (Crops and the weather, the table), and warmth moving the ripening by up to 2 days. **P:** as written, as starting values with no source; to be fitted to the weather branch's harvest factor when it lands.
   **A (Kim, 11 Nov):** P (as proposed).
8. Threshing may wait for winter. **P:** not in this arch; the wrap-up measures the autumn's crowding first.
   **A (Kim, 11 Nov):** P (as proposed).
9. The pot: barley and rye one source, peas a second. **P:** yes.
   **A (Kim, 11 Nov):** P (as proposed).
10. The tasks' order and priority: VB-346 to VB-350 in a row, then the head's choice, seed, the scenarios, the weather and the player's verbs, all at priority 3. **P:** as written; raise the priority if crops should come before slice 4's work.
   **A (Kim, 11 Nov):** P (as proposed).

# Archived 11 November 2026 (VB-341)

## VB-341: the action bar, as built (raised 11 November 2026)
Built from the mock-up's Menu draft (`docs/mockups/action-menu.html`), with the acts the simulation has. Three choices were made in Kim's place
and stand until answered; the bar works either way.
1. `design.md`, The player and what they see, still puts "what it may do here" in the pawn panel. **P:** a design pass rewrites the row: the
   played pawn's acts are in the action bar (Myself, Household, Village, by basis), its sheet (the bar's Queue) keeps its state, its switches,
   the offers that wait for its answer and its queue.
   **A (Kim, 11 Nov):** Yes: design.md is updated (The player and what they see: the action bar, an act and its slots, the tool on the map).
2. Work open at a single place is queued from the list at once, with no tap on the map; at several places the tool marks them and stays in hand
   until Done. Walk here marks no tiles (every open tile takes it); a refused tap says why. **P:** keep this.
   **A (Kim, 11 Nov):** That is fine for now.
3. An act queued from a list leaves the list open with a line ("Queued: ..."), so several can be queued in turn; the mock-up closed it. **P:** keep
   it open; the tool's acts close it, as in the mock-up.
   **A (Kim, 11 Nov):** Let it stay open.

# Archived 11 November 2026 (VB-340)

## VB-340: the start's showcase island (raised 11 November 2026)
VB-340 builds the start of a new game with the design's Proposed "how": the showcase island behind the menu, re-seeded with the chosen scenario, gives the annotated picture and the example "Who starts". It stopped before building: the heirs scenario finds no room on the showcase island (`DEMO`, 56 by 40 tiles) at any of its ten seeds. `seedHeirs` puts its first village on a landmass of at least 1,500 tiles and the showcase averages 838 land tiles. Founders and populous fit at all ten. Measured (headless Chromium, the page's own generation, seeding, overview and swap): a re-seed takes 0.18 to 0.25 s at 56 by 40 and up to 0.5 s at 84 by 60 or 96 by 68, mostly generation, which can be kept for a seed when only the scenario changes. Numbers in `backlog/VB-340.md`.
1. Where does the heirs scenario stand for its picture? **P:** the start raises its own showcase at 84 by 60 tiles for every scenario, on the seeds of `DEMO.seeds` where all three fit (7, 15, 26, 28, 75), and the menu's backdrop keeps its 56 by 40 island and ten seeds. At 84 by 60 heirs has its two villages (18 living), founders its 10 and populous 135 to 160 in 5 to 7 villages; a re-seed costs about 0.5 s with generation, 0.1 s without. Other ways: raise heirs alone at 84 by 60 (founders and populous stay on the 56 by 40 island, a different island per card); or change `seedHeirs`'s landmass rule, which changes the simulation and its golden file.
   **A (Kim, 11 Nov):** Let heirs fit small islands: change the scenario's landmass rule, not the island. As built: seedHeirs keeps 1,500 tiles where a landmass has them and otherwise falls back to the requirement scaled to the map as founders' is, so maps where it fits today are unchanged.
2. With a game open, New archipelago now replaces the stage with the showcase. **P:** the open game (its world, run and painted overview) is kept aside while the start is shown and swapped back by Back to game; raising the land drops it, as today. Whom to play's Back returns to the start the same way, its raised game kept aside, so Back to game from the menu returns to the choosing mode.
   **A (Kim, 11 Nov):** Keep it aside, as proposed.
3. The second small view (the heirs' ruin on the far shore, the populous island whole): the stage has one camera. **P:** the inset is the same run's painted overview (the minimap's picture): the island whole for populous, and for heirs a crop round the ruin with the ruin's farm icon on it, not a second live view.
   **A (Kim, 11 Nov):** No inset. One view; a callout at the picture's edge points to what lies outside it (the ruin on the far shore) or says it in words (the number of villages).
4. "People at the chosen size" on the scenario cards: founders' and heirs' counts are fixed by the scenario and are read from the showcase run, but populous grows with the map, and the showcase is not the chosen size. **P:** the card gives populous's range at each size as measured from `Sim.seed` at the seeds of `DEMO.seeds` on that size's map, kept in a table that a test checks against the runs (the mock's 130 to 170 on Tiny and so on), so the number is read from runs and not invented; the generations on record are read from the showcase run.
   **A (Kim, 11 Nov):** Measured ranges, as proposed, checked by a test.

# Archived 11 November 2026 (Field work)

## Field work: the ox team (VB-336; raised 11 November 2026)
From the review of field work of 11 November. Kim: the team's advantage can be raised. Today the first hand at the hoe or at breaking works 2.5 times as fast with a team, which saves a farm of three fields about 30 hours a year; 7 of 53 such households kept one.
1. How much faster does a team till? **P:** 5 times (it was 2.5): an ard against a hand hoe, still well short of the real difference, and with VB-335's cart a second reason to winter two oxen. VB-336 reports what a team is then worth and how many keep one.
   **A (Kim, 11 Nov):** P

# Archived 11 November 2026 (Stocks audit)

## Stocks audit: stone (VB-332; raised 11 November 2026)
From the audit of 11 November. Kim decided the same day: stone is used at least for the prestigious house, a cheap house can be upgraded, and stone is picked from stony meadows or mined in hills and mountains (`design.md`, Land and ecology, Stone). These are the numbers VB-332 waits for. Today 25 stones make a load, a meadow tile's clearing yields a few loads, and after 15 years of populous small the median household holds none and the richest 14.
1. What does a stone foundation take? **P:** 12 loads of stone and 40 hours of the household's work at the house, done in the slack of early summer or winter; the house stays lived in meanwhile.
   **A (Kim, 11 Nov):** P
2. What does it bring? **P:** the well-kept house's prestige term is 0.20 times its condition on stone, against 0.15 on the ground, and the house wears 0.08 a year against 0.1; tar's gain (0.03 on the term, a third less wear) adds on either. Nothing else yet: no warmth, no room for more people.
   **A (Kim, 11 Nov):** P
3. How is stone got beyond clearing? **P:** picking on a stony meadow tile of the household's land or the village's outland within 12 walking steps, 2 hours a load, while the tile holds more stones than a meadow keeps (80); quarrying on a hills or mountain tile within the same reach, 4 hours a load, never exhausted. A trip carries one load home.
   **A (Kim, 11 Nov):** P
4. Does anything else take stone now? **P:** the village's well (VB-058), 6 loads from its households' heaps; fences, the green and the cottage itself nothing. A new cottage is always built on the ground and raised later.
   **A (Kim, 11 Nov):** P

# Archived 10 November 2026 (Consistency review)

## Consistency review: wood (VB-326, VB-327, VB-328; raised 10 November 2026)
From the review of the game's logic of 10 November. Kim decided the same day: the village's wood is a larger, allotted area and a tree is cut on a random hex of it; a household out of wood is cold, which lowers mood and health, and cannot cook (`design.md`, Land and ecology and Goods and the farming year). These are the numbers the three tasks wait for. Measured on populous small, seed 7, over 40 years: a household fells 10 to 11 trees a year, a tile holds 60 to 80 and regrows 2 to 2.7 a year, 623 of 2,463 forest tiles went to meadow, and one generated village of 15 households had no wood in reach from the first day.
1. How large is the allotment? **P:** 5 wooded tiles for each household of the village, at least 6 and at most 150, reckoned at the autumn meeting: the size at which regrowth meets the cutting. A 15-farm village then cuts in 75 tiles; the 220 households of the full island in about 1,100 of its wooded tiles.
   **A (Kim, 10 Nov):** P
2. How far may it reach? **P:** 12 walking steps from the centre, 4 hours each way, so that a trip with its 3 hours of cutting fits the 12 working hours. Today's reach is 24 steps, 8 hours each way, which no pawn can walk and be home by evening.
   **A (Kim, 10 Nov):** P
3. Which tile does a trip cut? **P:** drawn evenly among the allotment's tiles that keep more than a quarter of their trees, and among any with trees when none does; so tiles thin together and one is seldom cut bare. A bare tile is still meadow for good (Decided), until forest spread (VB-091).
   **A (Kim, 10 Nov):** P
4. What of a village with no forest in reach? **P:** generated villages are placed only within reach of at least 6 wooded tiles, as a settlers' site already must be; a village that later cuts out its reach has no wood, is cold (VB-327), and its landless leave as from a crowded one. Firewood as a good carried between villages waits for carts (slice 10).
   **A (Kim, 10 Nov):** P
5. How hard is the cold? **P:** 2 health a wholly cold winter day (3 for those under 5 and from 60), scaled by the season's use (a summer day counts 0.19), and the day's meal restores nothing; a winter without wood costs a fed adult 24 of 100. Hunger at its worst drains 4 a day.
   **A (Kim, 10 Nov):** P
6. What does "cannot cook" cost? **P:** no cook job while the pile is empty, and grain eaten uncooked feeds 0.75 of a ration; milk, meat and meals already cooked are unchanged. Today grain is eaten uncooked at full worth whenever no meal was cooked, so cooking changes nothing; should that 0.75 hold for every uncooked meal, with or without wood? **P:** yes.
   **A (Kim, 10 Nov):** P
7. Does the use of wood follow the size of the household? **P:** no: it stays a hearth's, the same for every household, until Temperature is built.
   **A (Kim, 10 Nov):** P
8. What does building take? **P:** 18 loads (six trees) for a cottage's walls, from the plot's felled tiles or felled in the village's wood before the walls are raised; a booth the same; fences, the well and the green nothing yet. What a felled plot leaves over fills the new household's pile and then the piles of those who worked it, to their winter goal, and the rest is burnt on the ground.
   **A (Kim, 10 Nov):** P
9. Where does a new household's first wood come from? **P:** from the piles of the homes its members leave, up to 16 loads in all and never leaving a pile under 8; settlers carry none and cut on arrival.
   **A (Kim, 10 Nov):** P

## Consistency review: pawns placed and the moving round (raised 10 November 2026)
The same review. Over 40 years of populous small, seed 7, every jump of a pawn was a change of household (`moveTo`, `src/sim/heirs.js`): 353 to another village (median 22.7 tiles, the longest 61), which VB-287 turns into journeys, and 64 within a village (median 2 tiles), which VB-287 leaves as they are. No task is written for these three until Kim answers.
1. Should a pawn who changes household within its village walk to its new home? **P:** yes, as part of VB-287: its household changes at the act and it walks home to the new door (`goHome`), keeping the load it carries; one line of VB-287's criteria changes ("Moves within a village are unchanged").
   **A (Kim, 10 Nov):** P
2. When no route exists (over the sea, or beyond 200 steps), a pawn walks in a straight line over anything (`route`, `src/sim/routes.js:124`); none did in 12 years of populous small. Should a job with no route by land be refused instead? **P:** yes: a pawn bids for no job it has no route to, and the fallback is kept only as a counted error (`st.routeFallbacks`) that an invariant holds at 0.
   **A (Kim, 10 Nov):** P
3. At the moving round a home passes the means test for a marriage in the first phase (food for 1.5 years of its members and one more), and the third phase may then take its grain as a settlers' provisions down to 42 days of food for those who stay. Should a home that took in a spouse in this round give no provisions in it? **P:** yes: the grain the marriage was allowed on is not given away the same afternoon; report how many parties then stay a year.
   **A (Kim, 10 Nov):** P
# Archived 10 November 2026 (review of 2 November)

## Review, 2 November: where to spend Kim's answers (raised 2 November 2026; revised in the second pass the same day)
VB-033 was answered with the claims review and is built; the order of work, VB-127 and VB-129 were answered in the second pass (`QUESTION_ARCHIVE.md`). Measured in `REVIEW.md`, review of 2 November, second pass.
1. Who closes finished questions? **P:** this nightly review moves a question only after you answer it inline; "keep" or "P" counts. Say "P to all" on a block to answer it whole.
   **A (Kim, 10 Nov):** P.

# Archived 10 November 2026 (architecture review)

## Architecture review: the vision and the first steps (raised 3 November 2026)
From the architecture review (`docs/review-architecture.md`; ChatGPT's three documents are in `docs/architecture/`). Kim adopted the review's vision on 3 November: the player inhabits a pawn and lives a life the game does not prescribe, in a society that grows to towns, institutions and a wider world. Questions 1 to 5 settle the text for `design.md` (the review, section 3) and VB-079; questions 6 and 7 concern the new `ownership` arch (VB-172, VB-173). Questions 1 to 4 were answered on 3 November (`QUESTION_ARCHIVE.md`): the vision's text approved as written. Questions 1 to 5 and 7 were answered on 3 November (`QUESTION_ARCHIVE.md`).
6. Reads and writes. The review asks that no module expose its collections (Rule 2). **P:** reads stay free, since `st` is plain data for saves and the page reads it every frame; every field has one owner module, which alone writes it, and other modules call its operations; a static check enforces it (VB-173). The rule goes into `AGENTS.md` with VB-173.
   **A (Kim, 10 Nov):** P.

# Archived 10 November 2026 (VB-298)

## VB-298: the gathering and Between villages, where the two designs of 10 November meet (raised at their merge)
Two designs were agreed on the same day on separate branches: Between villages (VB-281's plan: walking hours, journeys, the suitor's visit) and the gathering (VB-183's plan). Merged, they agree on most (one measure of distance, a day's walk of 12 hours, journeys on foot, nothing over the sea) and differ on two points.
1. Marriages between villages. Between villages lets the round pair villages by distance (near ones mix easily) and asks a suitor's visit beyond a day's walk. The gathering's first rule allowed a match between villages only if both pawns were at one gathering within 3 years, which would undo the easy mixing of close villages. **P:** keep Between villages as the rule, and let the gathering add to it: having been at the same gathering within 3 years counts as the visit (two villages of one gathering can be up to 24 hours apart), and adds a small term to the matcher's score; a match agreed at the gathering is concluded there. The suitor's winter visit (from winter day 1) and the gathering (winter days 1 to 3) then fall together, and a man looking for a wife goes to the gathering first.
   **A (Kim, 10 Nov):** P.
2. A load. The fair has a back load of 30 rations' worth and a cart of 90; kin help over distance carries at most 60 rations a load (VB-291). **P:** one number for what a pawn carries on a journey, 30, with a cart and two oxen 90; VB-291's gift is then a cart's load or two trips.
   **A (Kim, 10 Nov):** P.

# Archived 10 November 2026 (VB-220)

## Slice 4: two points left by its plan (VB-220 and VB-295; raised 10 November 2026)
Slice 4's plan (VB-183) is closed; these two points still need Kim, and each holds one task.
1. Opinion in allowance (VB-220). Kim decided on 9 November that opinion feeds allowance beside goodwill (target-v2, decision 30), with its size and a tight range to be written by slice 4. **P:** the giver's opinion of the receiver (−1 to 1) times 10 rations: a liked stranger gets a sack of slack, a disliked one a sack less, and nothing more; switched on with goodwill's term in VB-220 and measured with it.
   **A (Kim, 10 Nov):** 10 rations, as proposed.
2. Lodging at the gathering (VB-295). Kim asked where those who come sleep. Historically, at the things and fairs of the North guests lodged with kin and guest-friends, the hosts quartered the rest, and big assemblies raised booths (from the literature as remembered; not checked against a source). **P:** a goer sleeps at home if its village is within 2 hours' walk; else with kin in the host village; else with a pawn there it holds a goodwill balance with; else in a barn the host village gives. A host farm lodges up to 10 guests (4 in the house, 6 in the barn); a village the host cannot lodge goes to its next gathering, so a larger village can host a larger gathering. Lodging a guest who is not kin is booked as a gift of 1 ration a night. Booths on the green come with the market place (slice 9).
   **A (Kim, 10 Nov):** As proposed.

# Archived 10 November 2026 (VB-126)

## VB-126: occasions (relationships review)
No two pawns of different villages ever meet today, so courting would keep marriages inside the village.
1. Which occasions first? **P:** the village meeting (the people with a voice on the green, 10:00 to the meeting at 12:00), the wedding (the day after, 16:00–21:00 at the couple's farm, near kin of both spouses from any village within a day's walk) and the funeral ale (the day after a death, 16:00–21:00 at the farm of the dead, its household and near kin).
   **A (Kim, 10 Nov):** P (10 November, with slice 4's numbers, question 12).
2. Do occasions override work? **P:** the meeting and a funeral ale do (work stops for them); a wedding takes those who are free, as it falls in the evening.
   **A (Kim, 10 Nov):** P (10 November, with slice 4's numbers, question 12).

# Archived 10 November 2026 (VB-183)

## VB-183: the gathering, the fair and goods of place (raised 10 November 2026)
From the markets review (`docs/review-markets.md`) and Kim's answers of 10 November, now in `design.md` (section 11, The gathering; section 9, The fair; section 8, Goods of place and side crafts). Kim's points are Decided there; these are the proposals written around them. Slice 4's plan (VB-183) writes its tasks from the answers, and still owes its own questions (quanta, the worth table, need curves, loans, boats).
1. What may be exchanged for what? Today's plan gives every good a worth in rations, so anything may be offered for anything: grain for a cow, a cow for a field. The alternative keeps the one unit of account but sorts goods into three classes (food; animals, cloth and labour; land), and lets custom say which exchanges across classes are proper. **P:** classes: within a class a swap is ordinary; grain for a cow in a good year is admired; a cow taken for grain in a dearth is allowed but remembered as a hard bargain; land is not offered at a fair until slice 5's custom "Debts are paid with" allows it. It costs one small table and keeps the hungry from being stripped at their first fair.
   **A (Kim, 10 Nov):** Classes.
2. Which goods of place first? **P:** dried fish (sea shore, lake or river) and tar (pine forest), both made as side crafts with a simple facility; bog iron with tools that wear (VB-121), stone with the mill (slice 6), salt and fine cloth with the ship (slice 8).
   **A (Kim, 10 Nov):** Yes. Can we add more? What would tar be used for? The value of the goods should be grounded in a pawn's need, or prestige or the like (see questions 9 and 10).
3. Specialised work as side crafts. **P:** a household stays a farm and takes a craft in its slack hours, aimed by its holder's project at something only the fair gives; skill by hours and one facility a household make a village's fisher or tar burner without a rule naming them; a craft household and a full specialist follow only as the market is held more often (the ladder).
   **A (Kim, 10 Nov):** Side crafts are a good idea.
4. How a village comes to host. **P:** a village with a green may offer at its autumn meeting; every village chooses there the gathering it attends next year, by nearness in travel and in customs, kin there, the hosts' prestige and how last year's went; one gathering a village; fewer than three villages and it is not held.
   **A (Kim, 10 Nov):** Yes.
5. Who decides a border case at the gathering? **P:** the holders present from the villages not party to it, under the Disputed claims custom of the gathering's villages; two villages of different gatherings settle it as now.
   **A (Kim, 10 Nov):** Yes. Does this imply a disposition between villages? (see question 11)
6. Marriages between villages. **P:** the round's matcher may pair pawns of different villages only if both were at the same gathering within the last 3 years; spokesmen negotiate there.
   **A (Kim, 10 Nov):** Fine, but this system needs revamping later: marriage as a negotiation should take the dowry, for one, into account.
7. Keeping goods. **P:** butter, dried fish, tar, cloth and a sheep are accepted beyond the taker's own need, at customary worth and up to a cap, to pass on later: barter's way round "you have nothing I want", and the island's nearest thing to money before silver.
   **A (Kim, 10 Nov):** Yes.
8. The dates. **P:** autumn days 6 to 8, before the village meetings of day 10.
   **A (Kim, 10 Nov):** Days 6 to 8 feel early: that would be the middle of harvest. The gathering should be after the harvest (see question 12).
9. A third good for slice 4, grounded in standing? Kim asked on 10 November for more goods, each grounded in a need or in prestige (`design.md`, What each good is for). **P:** ale: brewed from surplus grain, poured by the host at the gathering and at weddings and funeral ales (VB-126); the guests' opinion of the host rises with what was poured, and prestige gains a small term for it. It gives the plain villages' grain a use and the host a cost. Furs wait for roe deer (VB-139), the rest for slices 6 and 8.
   **A (Kim, 10 Nov):** Ale sounds good.
10. Does tar give standing? **P:** yes, a little: a tarred farm counts toward its holder's prestige, as the first answer to the open point "what a more prestigious house brings its owner"; its main use stays the need (boats, timber).
   **A (Kim, 10 Nov):** A well-maintained house should give prestige, up to a cap. Tar makes it easier to gain prestige from that source: it raises the cap slightly and slows the decay a bit.
11. Disposition between villages. Judging a border case implies that villages stand in some relation to each other. **P:** no new stored number: it is read from the opinions and goodwill balances the holders of one village already hold toward those of another, border grudges included; it leans a judge, weighs in the choice of gathering, and moves with cases, matches and deals.
   **A (Kim, 10 Nov):** Ok.
12. The gathering's days, after the harvest. Fields ripen from autumn day 3 to 12, then are dried and threshed; the meetings are on autumn day 10 and the moving round on day 11. **P:** winter days 1 to 3: the grain is in, the slaughter done, the first snow from day 2. The gathering then follows the meetings and the round: a village chooses its gathering at its meeting a few days before, and a match agreed at the gathering is concluded there, by the same acts the round uses, so the couple does not wait a year.
   **A (Kim, 10 Nov):** Winter days 1 to 3 is fine.
13. Grain loans. **A (Kim, 2026-11-10):** move them to slice 5 (debt, VB-184); slice 4's fair is barter only.

## VB-183: slice 4's numbers (raised 10 November 2026)
The numbers the plan owes before VB-294 to VB-306 can be set ready. All are starting values to tune. For scale, from the game as it is: a year is 48 days, a household of four needs about 190 rations a year and holds 150 to 700 of grain after harvest; a holder's prestige is 1.6, a holder's spouse's 1.3, 0.2 more from 55; a pawn walks 3 tiles an hour, so a day's walk of 30 steps is 10 hours.
1. Flag: there are no boats. Fishing (VB-117) is from the bank with a rod or net, so tar's main need, tarring a boat, has nothing to act on. **P:** slice 4 adds the fishing boat as a household's facility and nothing more: built as long work from timber (20 work hours), kept on a shore tile, it lets a trip fish the sea and lakes of 20 tiles or more for 8 rations instead of 4; it needs a barrel of tar every second year, fishes at half untarred for two years and is lost after four. Nobody travels in it: travel by water stays slice 10's. It goes into VB-300 (dried fish), which grows from S to M.
   **A (Kim, 10 Nov):** P.
2. Does the gathering's reach cross water? **P:** not in slice 4: on foot only (fords and bridges as now). VB-294 reports the share of villages left with no gathering on the reference seeds; if it is over a quarter on medium, travel by boat is pulled forward from slice 10 in the wrap-up's proposals.
   **A (Kim, 10 Nov):** It is okay for islands to be separated for now.
3. Quanta and customary worth, in rations. **P:** grain, a sack of 10 rations, worth 10; salt meat, butter and dried fish, a lot of 10 rations, worth 15 (they keep, and add a source to the pot); a barrel of tar 8; a barrel of ale 14 (10 rations of grain and 4 hours' brewing; it keeps one season); a cow 40, an ox 50, a heifer or steer 20, a sheep 6. One table for every culture until norms learn from deals (slice 8). VB-140's shares use the same table (it had a cow at 30 and an ox at 40). Wool and cheese are not goods in the game yet and wait for slice 6.
   **A (Kim, 10 Nov):** P.
4. Labour days at the fair. A day's work given later is a promise, and promises are obligations, which moved to slice 5 with the loans. **P:** no labour days in slice 4's fair; the class "animals, cloth and labour" keeps its name and holds only animals for now. Hiring a servant for the year at the gathering fits service (VB-090) and can come with it.
   **A (Kim, 10 Nov):** P.
5. Need: what a good is worth to the household taking it, against its customary worth. **P:** food: 1 a ration when its stores reach the next harvest with its reserve, rising in a line to 3 at empty stores and falling to 0.5 for food beyond two years' need; a food the pot lacks counts 1.2 times, up to a fifth of the household's need. An animal: 1.5 times its worth to a household with none of its kind, 1 otherwise, and 0 if its hay will not carry it through the winter. Tar: its worth when a boat or the house is due, else only as a keeping good. Ale: its worth to a household with an occasion ahead (a wedding, a funeral ale, hosting), half otherwise.
   **A (Kim, 10 Nov):** P.
6. Loads and who deals. **P:** a back load is 30 rations' worth of weight (3 sacks or lots, or 2 barrels), a cart with two oxen 90; an animal walks. One pawn of the household deals for it (its holder or spokesman), on each of the 3 days proposing to every pawn present it holds a balance with, then to 4 others, in seeded order.
   **A (Kim, 10 Nov):** P.
7. Keeping goods' cap. **P:** a household takes keeping goods beyond its own need up to 30 rations' worth held at once: one back load.
   **A (Kim, 10 Nov):** P.
8. A village's choice of gathering, counted in hours of walking. **P:** it goes to the host with the fewest effective hours, if under 10: the walk in hours; plus up to 4 for customs that differ (hard customs count double); less half an hour for each household of kin in the villages that went there last year, at most 2; less or plus up to 2 for the disposition between the two villages; less 1 if it was held last year; less up to 1 for the ale its host poured. A host counts its own walk as 0.
   **A (Kim, 10 Nov):** P, and at most a day's walk away. They need a place to sleep: do they sleep with kin? How did this work historically? (Answered in design.md, The gathering, Lodging: with kin and partners in the host village, the rest in the host's barns; those within two hours go home at night.)
9. Encounters at the gathering. **P:** at most 6 new contacts a pawn a gathering, among those on the green; talk then goes on as it does anywhere.
   **A (Kim, 10 Nov):** P.
10. The well-kept house. **P:** condition from 0 to 1; it wears 0.1 a year, and 4 work hours of upkeep raise it 0.1, offered once it is under 0.8. Prestige gains 0.15 times the condition. Tarred (a barrel lasts 6 years): the wear is 0.067 a year and the term 0.18 times the condition. A holder's spouse gains the same.
   **A (Kim, 10 Nov):** P.
11. Ale and standing. **P:** a barrel serves 20 guests. A guest's opinion of the host gains 0.05, fading over 3 years. The host's prestige gains 0.05 a barrel poured in the last 3 years, at most 0.2; at the gathering the gain is shared among the host village's holders by what each poured.
   **A (Kim, 10 Nov):** P.
12. The older tasks. **P:** VB-126 (occasions) confirmed, with the gathering as its fourth occasion and its two questions answered as proposed there; VB-140 (livestock in shares) confirmed with question 3's table; VB-220 (goodwill acts) confirmed as written, at the head of the slice.
   **A (Kim, 10 Nov):** P.
13. Cost, named before building (budget rule 9), on medium at about 1,000 living: the choice, one reach search a village a year (25 to 30), spread over the meetings; the walk, about 220 households times 2 to 3 goers, once a year, less than the moving round; encounters, at most 6 a pawn present; deals, at most 60 dealing pawns a gathering times about 12 proposals a day for 3 days, about 2,000 a gathering and 12,000 a year, spread over the hours of the fair's days so that no 6-minute step carries more than a few hundred; side crafts, ordinary work on planning days. **P:** the slice claims 2 ms of the 200 ms a game day (a year's mean), and no step over 60 ms on `medium-ref`; the wrap-up measures both.
   **A (Kim, 10 Nov):** P.
# Archived 10 November 2026 (VB-240)

## VB-240: derived opinion, the numbers against the expectation (raised 10 November 2026)
VB-240 built opinion as Kim's formula with Kim's constants (weight 0.6, known 16, close friend 0.45). Measured per pawn of 12 and over (numbers in `backlog/VB-240.md`): at `medium-ref` after 4 years, friends median 2, disliked median 1 (37% dislike nobody), no close friend 59%, no enemy 96%; populous small at seeds 3, 7, 11, 42 after 15 years, friends 2 to 3, disliked 1, no enemy 96 to 98%. The task expected about 3 friends and 4 disliked. The formula read on the fixtures as loaded gives the same (friends 2, disliked 1 at both `medium-ref` and `small-y40`, ties read as they are now), so the gap is in the constants, not in the run. The orchestrator (Kim's delegate for this run) did not tune them.
1. Should a tie show the whole compatibility sooner? **P:** `SOCIAL.affinity.known` 8, weight 0.6 and the lines unchanged. A trial run (not committed): at `medium-ref` after 4 years, friends 3, disliked 3, no close friend 53%, no enemy 92%; at `small-y40`, friends 3, disliked 4, no enemy 89%; populous small seed 7 after 15 years, friends 3, disliked 4, no enemy 84%. Enemy events rise from 0.007 to 0.07 a living pawn-year at `small-y40`, against 2.4 friend and 1.8 fell-out events before VB-240.
   **A (Kim, 10 Nov):** Yes: SOCIAL.affinity.known is 8; the weight and the lines stay.

# Archived 10 November 2026 (VB-281)

## VB-281: reaching another village (raised 10 November 2026)
Kim decided on 10 November that distance between villages governs what passes between them: easy mixing for close villages, a long trip not cheap, the pawn physically travelling (`QUESTION_ARCHIVE.md`, "VB-242", question 2). VB-281's plan (`backlog/VB-281.md`: survey and numbers) writes `design.md`'s Between villages as Proposed rows and tasks VB-286 to VB-292. The distance is the walking hours between two greens: at `medium-ref` (29 villages) the median pair is 41 h apart, a village's nearest neighbour 3.6 to 16 h (median 5.2), and 138 of 406 pairs have no route by land; at `small-y40` (23 villages) 27 h, 3.6 to 9.6 h (median 6.2) and 60 of 253. The plan proceeds on the proposals below; only the tasks named wait for the answers.
1. Does a wife from a village beyond a day's walk need a suitor's visit first? It matters because the round's lowest accepted score (-1.5) lets almost any pair through, so a distance term in the score only ranks the women: without a cost, a man with no free woman nearby still marries two days away at no cost, and "preparing for a long trip is not cheap" has nothing to bite on. In the fixtures' last ten years 56 of 118 marriages at `medium-ref` and 41 of 70 at `small-y40` joined villages more than a day's walk apart or over the sea. **P:** yes. Women of villages within a day's walk (12 h) are in a man's pool as today, nearer ones preferred by the score; a woman further away only if he visited her village since the last round. A man who found no one at his village's round, and whose home has the means, sets out in winter (the farm's slack season, on its stored food) for the nearest village beyond a day's walk that holds a free woman: 5 days away for 13 to 24 hours of walking, 9 for 41, 13 for 67, a ration a day from his household, and his hands lost for those days (VB-289; at `medium-ref` 1 to 2 men a year would go).
   **A (Kim, 10 Nov):** Yes, beyond 12 h: a woman of a village further than a day's walk can be matched only after the man's winter visit to her village, paid in rations carried and days of work (VB-289).
2. Do demand, claims, plots, settlement and service become a village's own steps once travel exists (they stay island-wide at 18:00, 18:06 and 18:12 under VB-277)? It matters for the theme of locally supported community and for order: a village's own step would let the first village's landless claim first. **P:** no. They stay island-wide, on fixed steps after the villages' rounds; what changes is the distance they read: claims within 6 walking hours (there and back in a day, since the claimant mends the farm from home), service within a day's walk (12 h; the servant walks there), close to today's 15 hex steps (3.6 to 10.8 h measured). Every phase is within 60 ms today, and the acts are now bounded by distance anyway (VB-290).
   **A (Kim, 10 Nov):** As proposed: they stay island-wide steps and read walking hours (claims within 6 h, service within 12 h; VB-290).
3. Can the player send a pawn on a journey? It matters for parity of command (section 15, 10 Nov): the visit is an act the round gives to unmatched men. **P:** yes: the played pawn, or as head an unmarried son or daughter of the house, may set out on a visit to a village beyond a day's walk, at the same cost and in the same season; a played woman's visit puts her in that village's men's pool (VB-292, slice 2, after VB-289).
   **A (Kim, 10 Nov):** Yes: the played pawn, or as head an unmarried child of the house, may make a visit, at the same cost as anyone (VB-292).
4. What of villages with no route by land (another island; or beyond 67 hours, the route search's reach)? It matters because a pawn cannot walk over the sea, and boats and ice are slice 10's (VB-190). **P:** they do not mix until slice 10: no marriage, claim, service or help across the sea. No village is cut off by it: in both fixtures every village has a neighbour by land within 16 h. It removes 22 of 118 marriages of the last ten years at `medium-ref` and 8 of 70 at `small-y40` (VB-288 proceeds on this; a "no" changes one test in its pool).
   **A (Kim, 10 Nov):** No mixing over the sea until boats and ice (slice 10): no marriage, claim, service or help between villages with no route by land.
5. Does kin help in hunger also follow distance? It matters for food: help is the hungry household's first source, and much of it comes from far: of one year's kin gifts, 34 of 116 at `medium-ref` and 49 of 80 at `small-y40` came from beyond a day's walk or over the sea. **P:** yes: kin within a day's walk give as today; then the village store; then kin further away, whose gift one of their adults carries on a journey (at most 60 rations a load), so it arrives after the walk; kin over the sea are not asked until slice 10. VB-291 reports whether any household is worse off.
   **A (Kim, 10 Nov):** Yes: near kin give as today, then the village store, then kin further away, whose gift is carried on a journey (VB-291).

# Archived 10 November 2026 (VB-270)

## VB-270: the hunger floors, what the diagnosis found (raised 10 November 2026, by VB-270)
VB-270 replayed the ten full runs (`docs/bench/closure.md`, "The hunger floors"; the replay is `docs/bench/hunger-causes.js`). Of 141 hunger
deaths after year 3, 91 are in households whose stores still held a day's food behind the seed reserve (`seedReserve`; design.md, Seed, Agreed:
"a household keeps back seed for all its fields before it eats"), mostly a lone adult or an heir with 3 to 5 fields; 49 are real shortage.
1. May a household that cannot feed itself eat its seed? **P:** yes, as the last step of a short day: when the meal falls short, the grain
   below the seed reserve is taken for the meal too, and the fields it leaves unsown are the price (the log says so). Design.md's line
   becomes "keeps back seed before it eats, unless it would go hungry". At the recorded runs this would take at most 91 of the 141 hunger deaths
   away (the share of deaths after year 3 would read 0.022, 0.023, 0.058, 0.012 on populous, 0.000, 0.033, 0.037, 0.094 on founders and 0.000,
   0.048 on heirs: 3 of 10 runs in); the share of household-years over 0.3 hungry would fall from 0.006 to 0.085 to 0.002 to 0.057. It is
   an upper bound: a household that eats its seed sows less the next year. VB-270-a builds it and measures the true numbers. If no, the
   residual stays and the floors' hunger-deaths band is raised or dropped for the reserve's households (Kim's choice).
   **A (Kim, 10 Nov):** Yes, as the last step of a short day: grain below the seed reserve is eaten when the meal falls short, and the unsown fields are logged (VB-282).
2. Should the band "hungry-households" read the worst household? It is an extreme value: it grows with the number of households and is
   1.00 on six of the ten runs. **P:** read the share of household-years after year 3 in which a household (present 12 days or more) was
   hungry over 0.3 of its days, at most 0.05; the worst household stays in the report. Today's values read 0.006 to 0.085: 9 of 10 runs in
   (founders 42 is out at 0.085, heirs 42 in at 0.047), against none in today.
   **A (Kim, 10 Nov):** Yes: the band reads the share of household-years after year 3 (present 12 days or more) hungry on over 0.3 of their days, at most 0.05; the worst household stays in the report (VB-282 changes the band).

# Archived 10 November 2026 (VB-242)

## VB-242 and VB-280: a village a step, the order of villages and what stays island-wide (raised 10 November 2026, by VB-242)
Kim decided on 10 November that each village holds its meeting and its round in its own step, in the order of village id, with a village's own men and women from anywhere (`design.md`, Leaving home: A village's round). VB-242's survey and numbers are in `backlog/VB-242.md`. The plan proceeds on both proposals. Only VB-280 waits.
1. Should the first village turn from year to year? Measured with a static matcher on 38 states (populous small, seeds 1 to 6, years 5 to 30, plus `small-y40` and `medium-ref`), the same men asking under each order: by village id, the first third of villages' men lose the woman they score best 21% of the times they ask, against 38% today, and marry 44% of the times against 36%. The middle third lose 48% (43% today) and marry 36% (41%). So village 0 and its neighbours in id order, the oldest and largest villages, always ask first. **P:** yes, VB-280: the villages' steps of the round and of the meetings start at village `year mod villages` and go on in id order, wrapping. It is deterministic, draws nothing, and costs one modulo a step. In the study this evens the advantage out over the years. If no, VB-280 is closed, and the advantage of the first villages is part of the design.
   **A (Kim, 10 Nov):** Yes: the starting village turns by the year (start at village year mod count); VB-280 no longer waits for Kim.
2. Are demand, claims on empty farms, plots, settlement and service also a village's own? Kim's decisions name the matching and the steps, not these. They reach between villages by design: claims within `CLAIMS.farmReach` of the farm, service within `SERVICE.reach`, and settlers to another village's land. Each is within 60 ms as an island-wide step (VB-201: at most 22 to 36 ms). **P:** no. They stay island-wide, on fixed steps once every village has held its round (18:00 to 18:12 of the round's day), so a village's round is its marriages, its handovers and its kin pressure (VB-277). If yes, a later task splits them, and claims and service read the other villages' demand as each village's step leaves it.
   **A (Kim, 10 Nov):** Neither as proposed: what reaches between villages should be governed by the distance between them. Mixing is easy for villages close to each other, but preparing for a long trip is not cheap, and the pawn should physically travel. (Orchestrator's reading: a plan task, VB-281; until it lands VB-277 leaves demand, claims, settlement and service as they are today, island-wide.)

# Archived 10 November 2026 (VB-227)

## VB-227: jobs refresh and matching, short of its 30 ms (raised 10 November 2026)
The order-preserving cuts (golden file unchanged; numbers in `backlog/VB-227.md`) make the line 6 to 7% cheaper and the review 15%: on `tools/bench.js` at `medium-ref` it measures 25.4 to 32.8 ms a game day after (mean 28.7), against 25.1 to 34.7 before (mean 28.2) on a noisy machine about 15% faster than on 9 November, where the line was 35.1; on that scale it is now about 33. The rest is the review polling every holder 14 times a day and matching rebidding every idle pawn every six minutes, which only rules 4 and 5 cut, with a change of behaviour.
1. Does VB-227 land as it stands and its last 3 ms wait? **P:** yes: merge the cuts, keep VB-227 open (or close it with criteria 3 and 4 moved), and make "jobs refresh and matching at most 30 ms at `medium-ref`, paired bench runs" an acceptance criterion of VB-249, whose planning days and due-queue take the review off its hourly pass.
   **A (Kim, 10 Nov):** Close VB-227 with its residual recorded (about +3 ms); the 30 ms target, by share in paired runs, moves to VB-249.
2. Is the bench's absolute ms the right gate on this machine? **P:** gate on the line's share of the whole simulation in paired runs (here 17.0% to 16.1%) beside the ms, since the whole step varied 146 to 211 ms a day between runs of the same code.
   **A (Kim, 10 Nov):** As VB-261's question 5, accepted as proposed: timings are judged by their share of the whole step in paired, alternated runs, beside the ms.

# Archived 10 November 2026 (VB-270)

## VB-270: the hunger floors, out on every full run (raised 10 November 2026)
Slice 0's wrap-up (VB-200) ran the full bands at `7205992`: 31 in, 19 out. All 19 are the hunger floors and one population floor:
hungry-households out on all ten runs (the worst household hungry on 0.48 to 1.0 of its days after year 3, line 0.30), hunger-deaths on
eight (0.024 to 0.286, line 0.02), heirs seed 42 at 0.72 of its start. The day's earlier records read the same (17 out). No task owns them.
1. Who takes them? **P:** VB-270 first, small: name the households behind each worst share and each hunger death, and say which are food
   (then VB-048 or a slice-3 task) and which the probe (a short-lived household read as hungry on all its days; then a band change for you).
   **A (Kim, 10 Nov):** Yes: VB-270 runs now, as a diagnosis only (no balance change).
2. Until then, are they residuals to report, not a reason to stop a slice's wrap-up? **P:** yes, as `docs/gates.md` row 21 proposes for
   the reduced runs; the invariants band stays hard.
   **A (Kim, 10 Nov):** Yes: the floors are residuals to report, not a reason to stop a wrap-up; the invariants band stays hard.

# Archived 10 November 2026 (VB-275)

## VB-275: opinion in the negotiation of a marriage (raised 10 November 2026, by VB-233)
Kim (10 Nov, code review): marriage is where opinion first changes a decision, and VB-233's plan says where it enters and with what weight. In the first version (VB-293) every side without a player says yes, as Kim accepted on 9 November ("a side with no player answers yes, so a run with no player is unchanged"). So opinion can enter only in a task after it, which changes the run. The opinion meant is VB-240's derived value: kin standing, plus compatibility shown with familiarity, plus memories of what happened.
1. Where does opinion enter, and with what weight? **P:** in two places, in slice 2 after VB-240 (VB-275). Between the two young: the matcher's score gains 1.0 × the mean of their opinions of each other (strangers count 0; the same-village bonus is 2 and the noise 1.5), and a young pawn refuses an offer when its opinion of the other is at enmity (-0.5) or below. Between the spokesmen: a spokesman refuses when its opinion of the other side's spokesman is at enmity or below. A young pawn who refuses its spokesman's match costs that spokesman's opinion of it (-0.2, as for the player in VB-293), now for unplayed pawns too. Heads that look for matches themselves, weighing land, stores and standing, stay later, as agreed.
   **A (Kim, 10 Nov):** As proposed: liking weighs 1.0 in the matcher's score, and the young and the spokesmen refuse at enmity (-0.5).

# Archived 10 November 2026 (VB-261)

## VB-261: gates become targets with residuals (raised 10 November 2026)
The survey and the mechanism are in `docs/gates.md`: 30 checks, 15 proposed to stay hard (correctness), 13 to become targets reported
with their residuals, 2 process rules reworded. The follow-up tasks wait for these answers.
1. Which checks stay hard? **P:** those of correctness only: the build, the lint's rules and size baselines, ownership, dependencies, the
   backlog, determinism and plain data, the rule tests, the golden file (an unlisted change fails; a listed re-record is fine), saves,
   invariants (daily, and the invariants band), the late fixtures loading, the page's functional tests, and the counters' structure. Cost,
   balance, demography and timing become targets (`docs/gates.md`, section 1, rows 14 to 28).
   **A (Kim, 10 Nov):** Accepted as proposed.
2. Do the cost baselines stop being ratchets? **P:** yes. `tests/cost-baseline.json` is retired; `tests/scaling.js` (1.15) and
   `tests/history.js` (1.25) report each counter's ratio, its target and its residual to `docs/bench/targets.jsonl` and never fail. The lint
   and ownership baselines stay ratchets: they count a rule's sites, which only a change's own code adds.
   **A (Kim, 10 Nov):** Accepted as proposed.
3. The ceilings added on 10 November (oppAsk 1.35, planReview 1.34, cookFarm 1.39 in `history`) and recordFold, left failing at 1.56:
   **P:** all four become residuals with the rest (routeExpand, routeRefresh, walkTies, roundPairs, heirRank, roundRank), each line naming
   the task that closes it in `docs/bench/closure.md`: oppAsk, planReview and cookFarm VB-249 (planning days, a due-queue), the routes
   VB-236 or a task of their own, roundPairs, heirRank and roundRank VB-242; recordFold a new small task to find why the fold's slots grow
   faster than the living.
   **A (Kim, 10 Nov):** Accepted as proposed.
4. Do the counters of `tests/counters.json` (±10% on the tiny probe) and the reduced bands' ranges become targets? **P:** yes, both. The
   counters one-sided (more than 10% over is a residual; less is re-recorded with the golden file); the bands go back to their full-strength
   ranges (hunger deaths 2%, hungry households 30%), since a target need not be widened to pass (at `aea615a` seeds 3 and 42 would show
   residuals of 0.18 and 0.16 on the 30%); the invariants band stays hard.
   **A (Kim, 10 Nov):** Accepted as proposed.
5. How is a timing or seeded measure judged against noise? **P:** a residual within the noise is reported as `noise`, not `out`: for seeds,
   twice the standard error over the seeds (the demographic gate becomes a target this way, with its 12 seeds); for timings, a system's
   share of the whole step in the same run, and paired, alternated runs of before and after, three each, against the range of "before"
   (this answers VB-227's second question too).
   **A (Kim, 10 Nov):** Accepted as proposed.
6. Do Checks come back on pull requests? **P:** yes, failing only on the hard checks of question 1, with the targets out printed in the job
   summary; the late-game job (fixtures and history) runs as targets and never fails.
   **A (Kim, 10 Nov):** Accepted as proposed.
7. Are the acceptance criteria of open tasks that are worded as lines ("at most 30 ms", "under 0.5 s", "`npm run verify` passes")
   reworded in one pass? **P:** yes, by one small task: a cost or balance line becomes "towards the target, with the residual reported,
   and who closes what is left"; "verify passes" becomes "its hard checks pass". A target itself changes only by Kim's decision.
   **A (Kim, 10 Nov):** Accepted as proposed.

# Archived 10 November 2026 (VB-201)

## VB-201: the never-married measure of the demographic gate (raised 10 November 2026)
The spread (`0bc77a3`, restored on VB-206's meeting stages in `509d45e`, reverted in `613c108`; numbers in `backlog/VB-201.md`) leaves no step over 38 ms at `medium-ref` and none over 31 at `small-y40` in a whole year (before: 84.9 and 72.8 ms). The 12-seed gate (populous small, 30 years, seeds 1 to 12): marriages a year +1.05%, first-marriage age +0.25%, both within 5%; the never-married share of women 45 to 54 falls from 3.22% to 1.97% (-39%): 8 of 204 women before, 6 of 220 after, two women fewer over 12 seeds. On a count this small, 5% relative can only be met by an equal count, so the gate as written turns on chance.
1. How is the never-married share gated? **P:** in absolute terms, as the zero case already is: the after mean within 1 woman in 50 (2 percentage points) of the before mean, each seed's count reported. Here -1.25 points passes, and `509d45e` lands as it is: golden file re-recorded, counters ratcheted (`walkDaily` 5 to 6), `tests/record.js`'s heirs-7 anchor re-recorded (230 to 219 events: behaviour, not format), `tools/perf.js` counting `nightCulture` in daily life and births, then `npm run calibrate` and `npm run verify`.
   **A (Kim, 10 Nov):** Gate the never-married share within 2 percentage points.

# Archived 10 November 2026 (VB-039)

## VB-039 and VB-106: help as memories (relationships review)
Opinion is now the sum of timed memories (VB-060, `SOCIAL.memories`): each kind gains a value per event, up to a cap, and fades to 0 over its days. The gains Kim accepted for help become memories; their caps and durations are new.
1. A gift of food (VB-039). **P:** the receiving holder remembers "A gift of food", +0.1 per gift, cap +0.4, fading over 3 years; the giver gains nothing beyond the tie.
   *8 Nov 2026:* superseded by VB-182, question 2 (answered, archived): a gift colours opinion through goodwill's curves, not a memory; slice 4 switches them on.
2. Help with work (VB-106). **P:** the helper and each adult of the helped household remember "Worked together", +0.05 per job, cap +0.3, fading over a year, both ways (the accepted +0.05 × (1 − opinion) becomes a plain +0.05 under a cap).
   **A (Kim, 10 Nov):** as proposed (P): a memory "Worked together", +0.05 a task, cap +0.3, fading over a year, both ways.
   *10 Nov 2026 (VB-240):* work done together already grows the tie (`SOCIAL.ties.work`, 0.5 a job), and since VB-240 the tie carries the
   pair's compatibility into opinion (affinity), so working together moves opinion without a memory: talk's memories went for this reason.
   A "Worked together" memory would count the same dealing twice; for Kim to confirm it is no longer wanted.

# Archived 10 November 2026 (VB-120)

## VB-120: village work days (job review, second pass)
1. Which days, and what work? **P:** set at the autumn meeting: spring day 1, the infield fence (stretches below 0.9); summer day 2, clearing scrub at the edge of the commons wood; village jobs with unlimited hands, at priority 8 for every adult.
   **A (Kim, 10 Nov):** as proposed (P).
2. What does staying away cost? **P:** a household with no adult working 2 hours on the day loses 0.1 of its holder's prestige for the year; each adult who works gains 0.05.
   **A (Kim, 10 Nov):** prestige as proposed, and a memory: the other holders of the village remember the absent holder's staying away, a small negative memory fading over a year.

# Archived 10 November 2026 (VB-100)

## VB-100: common fields (planning)
Fields can be private or common (Decided); nothing makes a common field yet.
1. When does a village make a common field? **P:** at the moving round, a village of 3 or more occupied farms whose store holds less than 10 days of food for its members, with a free meadow tile within 3 steps of the green; at most one common field per 3 farms.
   **A (Kim, 10 Nov):** as proposed (P), as a routine the meeting may choose when the condition holds.
2. Who works it, and where does the harvest go? **P:** the village's adults, at the village-duty priorities of the green and well (VB-058); seed from the village store and the harvest into it (VB-039).
   **A (Kim, 10 Nov):** as proposed (the village's adults; seed from and harvest into the village store), but the priority of work on the commons is a custom of the culture, not a fixed number; and having been given food when hungry leans a person towards a higher priority for the commons.

# Archived 10 November 2026 (VB-119)

## VB-117 to VB-119: fishing, gathering and mixed meals (job review, second pass)
Decided on 30 Oct: fishing and gathering are always posted, by urgency; mixed meals go further (2 sources 10% less food, 3 or more 20%); fresh food spoils after 3 days; milling (VB-009) is built with them. The numbers below are proposals for the second pull request.
5. When does a source count in a meal? **P:** when it gives at least a fifth of what is eaten that day; grain and flour are one source.
   **A (Kim, 10 Nov):** changed: a ration is only the unit (one adult's food for a day); the cook makes meals from foods, and variety is judged in the pot, at cooking, by the foods that each give at least a fifth of the pot.
6. VB-009 was blocked because a missed cooking left people hungry although there was grain. **P:** the meal eats fresh food, then rations, then grain (as today), so milling makes food go further without new hungry days.
   **A (Kim, 10 Nov):** changed: the cook puts in what spoils first; people eat meals; with no meals a household eats uncooked grain at a penalty.

# Archived 10 November 2026 (VB-117 and VB-118)

## VB-117 to VB-119: fishing, gathering and mixed meals (job review, second pass) (questions 1, 2, 3 and 4)
Decided on 30 Oct: fishing and gathering are always posted, by urgency; mixed meals go further (2 sources 10% less food, 3 or more 20%); fresh food spoils after 3 days; milling (VB-009) is built with them. The numbers below are proposals for the second pull request.
1. Fishing grounds and catch. **P:** a shore tile within 6 steps of the house; a 3-hour trip brings 4 rations × the water tile's stock; a trip lowers a river or small lake tile's stock by 0.1 and it recovers 0.02 a day; the sea and lakes of 20 tiles or more never run down; no fishing in winter.
   **A (Kim, 10 Nov):** as proposed (P).
2. Gathering. **P:** forest and heath tiles within 5 steps, from summer day 6 to the end of autumn; a 3-hour trip brings 2.5 rations × the tile's stock and lowers it by 0.2; stocks refill each spring.
   **A (Kim, 10 Nov):** as proposed (P).
3. Urgency. **P:** 0.2 while grain above the seed reserve covers 24 days or more of the household's need, rising linearly to 2.0 at none; one job of each per household, two when under 12 days.
   **A (Kim, 10 Nov):** as proposed (P).
4. Who. **P:** a new type of work, foraging: farmer 3, wife 4, farmhand 6, maid 5, son 7, daughter 6, retired 3, child 5; fishing 2 for wife, maid and daughter, gathering 3 for son and farmhand.
   **A (Kim, 10 Nov):** as proposed (P).

# Archived 10 November 2026 (VB-162 and VB-165)

## VB-162, VB-163 and VB-165: the external review's new tasks (raised 2 November 2026) (questions 3 and 4)
From the external review (`docs/review-external.md`). The task files hold the draft criteria; the answers below make them `ready`. VB-162 and VB-165 are page features, so they wait for the feature freeze to lift; VB-163 is tooling and may run during it. Questions 1 and 2 were taken up by slice 0's plan (VB-181, 3 November): the roadmap, whose slices Kim decided, makes the floors of question 1 the first asserted bands, and Kim's decision 9 (target-v2, section 8) replaces question 2 (reduced scenarios asserted in verify, the long runs reported nightly). VB-163 is rewritten and `ready`; answer "P" to move them to the archive, or change a floor.
3. VB-162: what does the village overview show? **P:** as in the task file: food in store in days of need, this year's harvest against a year's need, people by age band and the change in a year, hungry households in the last 30 days, idle share of adult work hours; four warnings (food short of the next harvest, a household hungry 5 of 30 days, a holder over 60 with no heir at home, a farm short of hands), each naming its households. Social tensions (grudges, disputes) wait for VB-062 and the record of events (VB-075).
   **A (Kim, 10 Nov):** as proposed (P).
4. VB-165: keyboard and lists. **P:** a Lists panel on `L` (villages, households, people as buttons; Enter selects and centres as a click does); `[` `]` step between villages, `,` `.` between households of the selected village, `Escape` clears; the selection is announced in an `aria-live` region. Full screen-reader play of the map is not a goal; reading every panel and selecting every pawn, household and village without a pointer is.
   **A (Kim, 10 Nov):** closed: VB-165 is not built; reopen if accessibility becomes a goal.

# Archived 10 November 2026 (VB-255)

## VB-255: the barn as a project (raised 10 November 2026, by slice 3's tasks)
Kim agreed a barn on slice 3's menu of projects (VB-164, question 1). No barn exists as a building: grain, sheaves and hay are held by the farm, and "the barn" is a word in the spoilage rules. The answers take `Kim` off VB-255's `Waits for:` line.
1. What does a barn do, and what does it cost? **P:** a second store building on the farm's block, built as a cottage is (the steps of a plot's cottage, 40 timber and its hours). A farm with a barn loses half as much grain to spoilage (`ECON.storeLoss`) and half as much barn hay, so it pays for a head who keeps more than a year's need. One per farm; shown on the map beside the house.
   **A (Kim, 10 Nov):** as proposed (P): built as a cottage is, 40 timber; half the spoilage of grain and of barn hay; one per farm.
2. Base weights of the four projects, before the head's lean? **P:** 1 each, so only ambition and generosity tell them apart; the wrap-up (VB-108) reports the mix and proposes a tuning.
   **A (Kim, 10 Nov):** 1 each, but the heir's farm weighs 2 when the head has more than one potential heir (read as: two or more who could inherit, so that one would be left without the home farm).

# Archived 10 November 2026 (VB-164)

## VB-164: may slice 3's plan run before slice 2's? (raised 7 November 2026, backlog review)
The rule of 3 November says a later slice's plan waits for the plan of the slice before it (now in `BACKLOG.md`, "How this backlog works"; slices 1 and 2 run side by side). VB-164, slice 3's plan, is `ready` at priority 2, so the nightly run takes it after VB-077, VB-127 and VB-163, while slice 2's plan (VB-079) is not done; its file names no exception, as VB-127's does for running ahead of its slice.
1. Should VB-164 wait for VB-079? **P:** yes, as the rule says: set it `blocked` with `Waits for: VB-079`, so the plans run in slice order (roadmap, section 4: "0, then 1 and 2 side by side, then 3"), since slices 1 and 2 "test the pieces every later slice uses", among them "opportunities and the player". If running it early was meant, say so and its file gets a note giving the reason.
   *8 Nov 2026:* VB-079 is done (slice 2's plan), so the plans now run in slice order whatever the answer; "P" closes this.
   **A (Kim, 10 Nov):** moot: slice 2's plan (VB-079) is done, and slice 3's plan ran on 10 November.

## VB-164: the household's year, slice 3's design (raised 10 November 2026)
From `docs/review-work.md` (survey, proposed `design.md` section 7, cost, tasks). Nothing below changes the golden file: the first two implement tasks reproduce today's posting. Questions 1 to 4 and 7 are needed before the behaviour-changing tasks.
1. How does a holder choose a plan? **P:** a seasonal template from the culture (a table of season by routine, with a target for each store: woodpile, hay, seed, fields per hand), adjusted by urgency and stores at each review; the choice is among the plan's routines and steps, never an optimiser. Today's fixed numbers (`woodGoal`, `ENOUGH`, `fieldsWanted`) become the template's first values.
   **A (Kim, 10 Nov):** not the template alone, nor a needs-driven ranking: three layers. (1) The year: the culture's template, season by routine with a target per store, today's numbers its first values. (2) Foresight: the head reads an estimate of the need, not the need; wits, husbandry and years as head set how far ahead it looks (a poor head reacts when a store crosses its target, a good one projects a season ahead) and a persistent bias, drawn once at succession from a seeded stream. (3) Projects: with the year's targets met and labour and stores to spare, the head takes one project at a time from a short menu of what is open to it, weighted by its values (ambition: more land; generosity: a farm for the heir, help, village work); slice 3's menu is what needs no new system: more fields than needed, a claim on land, a farm or cottage for the heir, a barn; alderman and other offices wait for the slice that builds offices. Traits are slice 7's: slice 3 reads stand-ins, one drawn number per pawn for each trait it needs, which slice 7 replaces. Still not an optimiser: a weighted choice among at most about six projects, when one ends or once a year. Projects are the pawns' own, apart from the player's ambitions, which stay postponed.
2. Which bases of eligibility are built in slice 3? **P:** `member` (servants as `servant`), `villager`, `helper` (an adult of the village with no work of their own, for a task waiting 2 hours; a gift, kin and friends first) and `self`; `debtor` and `hired` wait for slice 5, when obligations and wages exist.
   **A (Kim, 10 Nov):** as proposed (P): member, villager, helper and self now; debtor and hired with slice 5.
3. The planning day's cadence by diligence. **P:** a diligent holder reviews daily, an average one every second day, a slack one every third; staggered by id; also at once when a window is closing or a store crosses a target. Time-of-day kinds (water, cook, milk, fodder) and the haul once the stooks are dry are opened by a due-queue, not by a review, so no task waits for a planning day.
   **A (Kim, 10 Nov):** as proposed (P).
4. The meeting's routines, and a meeting that fails to decide (also `Target architecture v2: decisions waiting`, question 4). **P:** the list is drawn from the village work available: the fence stretches, a common field, the green and well, work days; at most four a year. When the meeting does not decide (no quorum, a tie), the practice says what follows, "nothing" by default (no village work that year, and the cattle in the crops become a story), with "as last year" a practice a culture may hold.
   **A (Kim, 10 Nov):** as proposed (P): a practice says what follows, "nothing" by default, "as last year" a practice a culture may hold.
5. Which kinds are partial or background work? **P:** in slice 3 only herding is background (VB-136: the herder minds the herd while doing a partial task); fodder, milking and cooking stay full-attention; spinning and weaving (partial and background) come with slice 6.
   **A (Kim, 10 Nov):** as proposed (P): only herding is background in slice 3.
6. The idle-hour target (40 to 60% in the slack seasons). **P:** not a tuning target of this slice: today's farmers are 40 to 48% idle in spring and summer, 60 to 65% in autumn and 67 to 76% in winter (four seeds, populous small); the missing sink is textiles (slice 6). The wrap-up requires "not worse than today" and reports the share.
   **A (Kim, 10 Nov):** no hard limit. Possible work is introduced as development and design go on; at some point Kim will ask for a review, and the system is tuned then. The wrap-up reports the idle share by season and requires nothing of it.
7. What does the plan panel show, and which choices may the player make as head? **P:** the panel shows the routines and targets, the next steps, what is reserved, and who holds which task; the player may change a target (more hay, fewer fields), choose the tile of the next field or meadow, and set the order of the season's work, under the checks that bind any holder (claims, reach, the farm's block); where no choice is made the holder's rule runs. A player in a pawn that is not the holder acts on opportunities but cannot change the plan (asking the holder is a later verb).
   **A (Kim, 10 Nov):** every act a pawn may take is the player's to command, unless there is a well-motivated gameplay reason not to: the command system is how pawns and the player alike act on the world. So as head the player may take over every choice of the plan (targets, tiles, the order of the season's work, the project), under the checks that bind any holder. The player may have a richer set of options than a pawn's own logic uses, because a complex AI for 1,000 pawns is not feasible; not the reverse. Written into design.md and target-v2.
8. Reservations (Test C, a barn): **P:** a plan reserves what it will spend in the household's store, a count kept against the plan, and the household's free stock is the rest; `seedReserve` is the first reservation. A step made impossible by a lost store or a lost right triggers a review at once, and the reservation is released if the plan is dropped.
   **A (Kim, 10 Nov):** yes, as proposed (P).
9. Sowing first (VB-023): the rule is not in `plow.available` although its question says it is built. **P:** make it the order within the seasonal plan in the plan task (hoe one, sow it, hoe the next), and give the old question's "at least 1 crop in years 1 to 3 at seeds 3, 7, 11 and 42" as that task's criterion.
   **A (Kim, 10 Nov):** A now, B later. The seasonal-plan task makes sow-first the template's order (hoe one, sow it, hoe the next) with the criterion of at least 1 crop in years 1 to 3 at seeds 3, 7, 11 and 42; the foresight task then lets only the poorest heads (about the bottom tenth of the stand-in) depart from it, the criterion re-checked for average heads.
10. Order. **P:** the implement tasks as in `docs/review-work.md`, section 5, in that order: plans and cache, hidden plans explicit (both golden unchanged), windows and planning days (golden re-recorded), eligibility, attention, seasonal plans and the player as head, the panel, the village's routines, fishing and gathering, the wrap-up.
   **A (Kim, 10 Nov):** as proposed (P), with two new tasks after "seasonal plans and the player as head" and before the panel: foresight (stand-in traits, the bias and the horizon), then projects (the menu, weighted by values).

## Target architecture v2: decisions waiting (raised 3 November 2026) (question 4)
From `docs/architecture/target-v2.md`, section 10.1. None blocks slice 0, 1 or 2; each is needed by the slice named. Question 3 was answered on 3 November (`QUESTION_ARCHIVE.md`).
4. A meeting that fails to decide its yearly routines (no quorum, a tie; needed in slice 3). **P:** a practice says what follows, "nothing" or "as last year", with "nothing" the default, which keeps Kim's decision that routines are decided afresh each year: a failed meeting means no common fence work that year, and the cattle in the crops become a story.
   **A (Kim, 10 Nov):** as proposed (P); answered with VB-164's question 4.

# Archived 10 November 2026 (VB-123)

## VB-123: job steps (job review, second pass)
1. When? **P:** with the first building task (VB-032), so the steps are shaped by a real use; today's three shapes become step lists with behaviour unchanged.
   **A (Kim, 10 Nov):** with slice 3's project plans: VB-123 is rewritten as the project plan (steps, reservations, reconsideration); a job's own fetch and carry steps wait for slice 6's buildings.

# Archived 10 November 2026 (VB-023)

## VB-023: sowing a hoed field before the next (raised by the nightly run of 30 October; gathered in the review of 31 October)
The rule is built (no `plow` job while another field is hoed and its seed is in the house), but it does not bring in a crop in year 2 at seeds 7 and 11: a lone bachelor sows his first field only on spring day 4–7, after water, wood and cooking, so the stooks are lost to frost on summer day 11, and crops in year 3 fall from 3 to 0–1.
1. What should give? **P:** lower the assertion, since the lone bachelor of the founders scenario is a harsh case: at least 1 crop in years 1–3 taken together at each of seeds 3, 7, 11 and 42 (the run reports them per year); and sow before wood and water for any household with a hoed field and seed in the house (a one-line priority change in `ROLES`), as it is the one chore with a closing date.
   **A (Kim, 10 Nov):** superseded by VB-164's question 9: sowing first is the seasonal plan's order (A now), which the poorest heads may leave once foresight is built (B later); the criterion is at least 1 crop in years 1 to 3 taken together at seeds 3, 7, 11 and 42. VB-023 is rewritten.

# Archived 10 November 2026 (VB-160)

## VB-160: research the mechanism for long-term yield increase (reopened 5 November 2026)
The user asked to skip implementation: the mechanism for long-term yield increase needs better research.
The previous village-age manure cap (+0.1 per century) is reopened, and the task is `needs-review`.
1. Which historical mechanisms explain sustained yield increases in the game's medieval Nordic setting,
   and what evidence supports their magnitude and timescale (soil management, tools, practice or other changes)?
   **A (Kim, 10 Nov):** this is now VB-160's own work: the task is rewritten as a survey (no code) that answers it and returns with a model and questions.
2. Which mechanisms should the game represent, and should gains follow actual changes in farming rather than village age?
   **A (Kim, 10 Nov):** this is now VB-160's own work: the task is rewritten as a survey (no code) that answers it and returns with a model and questions.
3. After researching these questions, what model, rates and acceptance criteria should replace the current proposal?
   **A (Kim, 10 Nov):** this is now VB-160's own work: the task is rewritten as a survey (no code) that answers it and returns with a model and questions.

# Archived 10 November 2026 (VB-057)

## VB-057: motivation for panel text snapshots (raised 5 November 2026)
The user questioned whether this task is necessary; it is `needs-review` pending better motivation.
1. What concrete, consequential UI regressions have escaped the existing smoke and browser checks?
   **A (Kim, 10 Nov):** closed (Kim, in the backlog review): no escaped regression is on record; a focused assertion goes into tests/smoke.js when a real one escapes.
2. Would focused assertions cover those failures with less maintenance than whole-panel snapshots?
   **A (Kim, 10 Nov):** closed (Kim, in the backlog review): no escaped regression is on record; a focused assertion goes into tests/smoke.js when a real one escapes.
3. What benefit justifies the baseline updates and review noise from intentional wording and simulation changes?
   **A (Kim, 10 Nov):** closed (Kim, in the backlog review): no escaped regression is on record; a focused assertion goes into tests/smoke.js when a real one escapes.

# Archived 10 November 2026 (VB-201)

## VB-201: the demographic gate fails on chaos alone (raised 10 November 2026)
The spread is built and measured in `0bc77a3` (reverted in the next commit; the task file has the numbers). At `medium-ref`, a whole year: the culture's drift a settlement a 6-minute step after midnight and the moving round in four phases from noon (marriages and handovers; demand, claims, plots; settlement; service, what is owed, prestige) leave every midnight at most 48 ms and every round phase at most 36 ms; only the meetings' step (VB-206) is over 60. Nothing is saved for either. Over 30 populous-small years, marriages a year move -4.7% at seed 7 and -11.3% at seed 42 (the gate is 10%); first-marriage age and the never-married share pass. Over 8 more seeds (1 to 10 but 3 and 7) the mean does not move (5.863 before, 5.858 after; the culture's spread alone 5.863), and one seed's marriages a year vary about 5% between equivalent schedules (the round split as 0|1|2|3, 0|123, 01|23 or 012|3 phases), so the seed-42 result is the divergence of a changed run, not a bias. Choosing the schedule whose seed 42 passes would be tuning randomness to the gate.
1. Which demographic gate holds for a scheduling change? **P:** the three measures' means over 12 seeds (populous small, 30 years) within 5%, each seed's never-married count reported; seeds 7 and 42 reported, not gating. Then `0bc77a3` lands as it is, with the golden file re-recorded and the customs' drift checked by `npm run calibrate`.
   **A (Kim, 10 Nov):** as proposed (P): the means over 12 seeds within 5%; seeds 7 and 42 reported, not gating.
2. Does a split of the round by phase (each phase whole, in today's order, on its own step) meet the criterion "spread village marriages, handovers and claims across steps in village order"? The marriages fit one step (about 25 ms at `medium-ref`), so the village order and its per-man decision state were not needed. **P:** yes; the village order waits until the marriage phase alone nears 60 ms.
   **A (Kim, 10 Nov):** yes, as proposed (P): whole phases suffice; the village order waits until the marriage phase alone nears 60 ms.

# Archived 10 November 2026 (VB-199)

## VB-199: bounded history (raised 3 November 2026, the plan of slice 0)
Bounded history was brought into slice 0 in the session that ran VB-181. Rule 9 of the Rules for cost (Decided) says the record keeps notable events in full and folds routine ones into yearly counts after a generation, and that a pawn's events are an index into the record. Measured at year 40 of populous small (seed 7): 110,278 events in `st.record`, of which `friend` 52,201 and `fellOut` 36,598 (81%); each pawn carries copies of its own events (80.6 on average, 8.1 MB of a 29 MB save); writing the save takes 1.6 s and reading it 0.9 s, against a budget of 0.5 s each. The answers make VB-199 `ready`.
1. Which kinds of event are notable, kept in full? **P:** those that make up a life and a place, which are also VB-098's list: births, marriages, deaths (with their cause), inheritances and handovers, moves and leaving, farms, plots, cottages and meadows made, claimed or left, customs changed and causes argued at the meeting, and inheritance shares paid. The rest are routine and folded: `friend`, `fellOut`, `gift`, `harvest`, `hay`, `frost`, `herdBirths`, `herdDeath`, `slaughter`, `spoiled` and `putOff`.
   **A (Kim, 10 Nov):** as proposed (P).
2. When do `friend` and `fellOut` fold? Folded after a generation (25 years), they still fill the save at the late reference: year 60 would keep 35 years of them. **P:** after 2 years, since a pawn's present friends and enemies are kept in its relations anyway, and slice 7 replaces them with stories; the other routine kinds after a generation, as rule 9 says.
   **A (Kim, 10 Nov):** as proposed (P): friend and fellOut fold after 2 years, the other routine kinds after a generation.
3. If the save still takes over 0.5 s once history is bounded? **P:** VB-199 measures each part (encode, stringify, gzip; parse, decode) and proposes the next step in its PR rather than building it: pawn records in columns, or saving from a structured clone in a worker (roadmap, section 5.5).
   **A (Kim, 10 Nov):** as proposed (P); already answered on 9 November (VB-203's questions: VB-199 first, then VB-226 for what is left).

# Archived 9 November 2026 (the gameplay review)

## VB-233: marriage as a negotiation (raised 9 November 2026, gameplay review)
Kim decided on 9 November that a marriage is a negotiation between two households in which the player takes part (`design.md`, Inheritance, Marriage as a negotiation). The proposals below are that section's rows; Swedish and continental customs may be mixed where it plays better.
1. Who negotiates? **P:** each side's spokesman: the head of the household the pawn lives in as a son or daughter of the house; an adult with no such head (a holder, a widow or widower, a servant, a cottager) speaks for itself.
   **A (Kim, 9 Nov):** P.
2. Must the two who marry consent? **P:** yes, both; refusing a match one's head made costs some of the head's opinion. "Who makes a match" (the heads; the heads with consent; the couple) becomes a custom later.
   **A (Kim, 9 Nov):** P.
3. The first version, in slice 2? **P:** the round's matcher finds the pairs it finds today, each becomes an offer both sides answer, and a side with no player says yes, so a run with no player is unchanged. The player answers for its pawn, and as head for a member; it may also set a wish for a match, carried to the round like its other wishes. Heads that look for matches themselves and weigh land, stores and standing come later.
   **A (Kim, 9 Nov):** P.
4. How long does an offer wait for the player? **P:** 7 game days; the world does not wait, and unanswered the pawn answers as it would unplayed. The skip (VB-234) stops on it.
   **A (Kim, 9 Nov):** P.
5. Terms? **P:** none in the first version beyond the means to marry and the start in life. With slice 4's goods: a dowry counted against the bride's share of the inheritance, and a morning gift from the groom's side that is hers if widowed, both in customary worth.
   **A (Kim, 9 Nov):** P.
6. Courting's place (slice 7)? **P:** a courting couple's wish moves their heads to negotiate and is enough for those who speak for themselves; a courted match the heads refuse may end in a birth outside marriage or in the couple leaving for service.
   **A (Kim, 9 Nov):** P.

## VB-234: skip to the next event (raised 9 November 2026, gameplay review)
Kim decided on 9 November that the player may skip until the next event. VB-098's first question (which events notify) gives the list this starts from.
1. What stops a skip? **P:** an event of VB-098's list that concerns the played pawn, its household or its line (a birth, marriage or death; a farm inherited, emptied or claimed; hunger in the household; a change of practice in its village); a question that waits for the player's answer (an offer of marriage); a refused command; an empty queue with the automatic behaviour off; and the eve of the moving round, when wishes are read.
   **A (Kim, 9 Nov):** P.
2. Pause, or drop to 1×? **P:** pause, with the camera on what happened and a line saying why.
   **A (Kim, 9 Nov):** P.
3. A limit? **P:** the next moving round at the latest, so a skip is never longer than a year.
   **A (Kim, 9 Nov):** P.

## VB-099: a chronicle (planning)
1. **P:** a "History" tab in the pawn, household and village panels, read from the record of events (VB-075), newest first, filtered by kind; a farm's history follows the farm across households; the village log becomes a view of the same record.
   **A (Kim, 9 Nov):** P; built with slice 2, apart from ambitions.

## VB-098: notifications (planning)
1. Which events notify? **P:** a death, birth or marriage in the selected pawn's household or line; the death of a landholder; a farm emptied, claimed or newly built; a change of practice or of the culture's custom; a death from hunger. Each kind can be turned off.
   **A (Kim, 9 Nov):** P.
2. How are they shown? **P:** toasts at the bottom left for 6 s, at most 3 at once, merged by kind at high speed ("3 births in Ulsäter"); a click selects and moves the camera.
   **A (Kim, 9 Nov):** P.

# Archived 9 November 2026 (VB-127)

## VB-127: the build's three departures (asked in the session, 9 November 2026)
Asked when VB-127 was done: at `medium-ref`, talk and contacts 73 to 46 ms a game day and daily life 44 to 28; customs change about as often as before.
1. The criterion says one shared decay scale; the build gives each pawn its own, renormalised every 4 years on a day spread by id, since a
   shared one would renormalise about 150,000 ties in one midnight step at `medium-ref`. **P:** accept it. **A (Kim, 9 Nov):** as proposed (P).
2. `history.routeExpand` reads 1.257 against 1.25 and was added by hand to `tests/cost-baseline.json`, against "the baseline only falls". Year
   40's route expansions are unchanged and year 5's fell 4%, as idle pawns walk differently. **P:** accept it and recheck once the nightly run
   remakes the fixtures with this code. **A (Kim, 9 Nov):** as proposed (P).
3. "Starting ties on the same scale": the old values (household 1, kin 0.5, newborn 1, wedding 2, now only raising), or near the steady state
   (housemates about 53)? **P:** the old values. **A (Kim, 9 Nov):** as proposed (P).

# Archived 9 November 2026 (VB-203)

## VB-203: the budget's shares, window and save line (asked in the session, 9 November 2026)
Asked while taking VB-203, at `9f130e6` with fresh fixtures. A whole game year from `medium-ref` (two runs, 233 and 237 ms a game day)
by system: agents and walking 71, talk and contacts 74, daily life and births 42, jobs 36, all the rest 12. The bench's 30-day window,
from the year's turn, read 215 ms and missed the meetings, the moving round and winter. The save at `medium-ref` took 2.3 s (encode 0.73,
stringify 0.84, gzip 0.73) and load 0.44 s; by size alone, VB-204 and VB-199 should bring the save to about 0.9 s.
1. How should the 200 ms be shared among systems? **P:** cuts plus a reserve: agents and walking 60 (VB-205), talk 55 (VB-127), daily
   life 35 (VB-201, VB-127), jobs 30 (a new task), the rest 12, and 8 kept back for noise and growth. **A (Kim, 9 Nov):** as proposed (P).
2. Should the bench's window be a whole game year (48 days)? **P:** yes; the mean and the longest step then hold the meetings, the round
   and winter, and the one-call lines become that call inside the window. **A (Kim, 9 Nov):** as proposed (P).
3. What of the save line? **P:** keep 0.5 s, counting the main thread only (encode and stringify); gzip may run in a worker. VB-204 and
   VB-199 first, then a task for what is left. **A (Kim, 9 Nov):** as proposed (P).
4. May the session edit `design.md`, Performance budget: drop `medium-y60` (Kim, 8 November), write year 12, and add these answers to
   its Status? **P:** yes. **A (Kim, 9 Nov):** as proposed (P).

# Archived 8 November 2026 (VB-202)

## VB-202: the late fixtures, their remake and their storage (asked in the session, 8 November 2026)
Asked while taking VB-202. All four fixtures were made at `4df5766` (5 November); the golden file has changed since. `npm run nightly`
already remakes stale fixtures, but the scheduled nightly task has been disabled since 2 November, and the interactive sessions that
changed the golden file never ran it; the tests use a stale fixture with only a notice. A remake takes about an hour, nearly all of it
`medium-y60` (59 minutes on 5 November); the others take 1 to 16 minutes. The repository is public, so GitHub's standard runners cost no
minutes. Each publish of the orphan `fixtures` branch uploads 40 to 60 MB, and a force-pushed commit's objects may linger.
1. Which branch? **P:** the session's branch, with the PR titled "Nightly 2026-11-08". **A (Kim, 8 Nov):** as proposed (P).
2. The bench's budget column still holds the lines of 3 November (160 ms a game day, `medium-y60`'s 400 ms step allowance). Should VB-202
   carry the lines decided on 7 November into `tools/bench.js`, or leave that to VB-203? **P:** now, as numbers. **A (Kim, 8 Nov):** as proposed (P).
3. Should this session remake all five fixtures, `medium-y60` included, and publish them? **A (Kim, 8 Nov):** "Make all, but skip
   medium-y60. Can we use git lfs here? We don't need the versions." (Confirmed first, from the record of 7 November: `medium-y60` holds
   2,492 living, and the late reference became the first year populous medium reaches 1,000, the start of year 14 on `6eaa6bc`.)
4. How should the remake be made routine? **P:** the worker's nightly remakes all stale fixtures; verify says how far behind they are.
   **A (Kim, 8 Nov):** "Can a github ci worker be setup for this? Will it consume too many free minutes and mbs?" Then: "Yes, nightly
   saves, no medium-y60 at all. Use git lfs for storage".
5. Where should the fixtures live? Git LFS keeps every version and counts it against the free 10 GiB storage until the repository is
   deleted, about 750 MB a month at a nightly remake. Release assets on one release are replaced in place, the old ones deleted, with no
   total size or bandwidth limit, and are fetched over HTTPS without logging in. **P:** release assets on one `fixtures` release; the
   orphan branch retired. **A (Kim, 8 Nov):** as proposed (P).
6. Does "no medium-y60 at all" replace the decision of 7 November (VB-203's question 3: a stress fixture reported nightly at twice the
   lines)? **P:** yes: `medium-y60` leaves the fixture set, the bench and the budget table; `medium-ref` is the only late medium fixture.
   **A (Kim, 8 Nov):** as proposed (P).
7. The work has outgrown VB-202's size M. **P:** two batches: VB-202 without its publish, and a new task for the release assets and the
   nightly workflow, whose first publish runs once it is merged to `main`. **A (Kim, 8 Nov):** as proposed (P).

# Archived 8 November 2026 (VB-217)

## VB-217: goodwill's core, and help as a seasonal ask (asked in the session, 8 November 2026)
Asked while building VB-217, after `npm run verify` failed one cost check: `tests/history.js` found the seasonal pass over goodwill balances doing 6 times the work per living pawn-day from `small-y40` as from `small-y5` (limit 1.25), though the work itself was tiny (179 visits in 30 days, against 1.1 million tie updates). Measured over 40 years of populous 7, small: gifts between holders rise from 0.12 a living pawn a year at year 5 to 0.29 at year 40; a hungry household gets 2.3 to 3.1 gifts a year from 1.4 to 1.8 givers, of about 20 rations each; at year 40 the record holds 4,664 gift events (649 KB), the pawns' events 582 KB more and the ledgers 2,170 gift entries (199 KB), against 90 KB of goodwill balances.
1. What matters in goodwill? **A (Kim, 8 Nov):** a single number that can decay, and can be negative, decaying toward zero; tracking individual dealings is for the stories arch (slice 7), and this can be an early experiment for it. If there are problems, note the analysis and keep to that core. Goodwill should be coupled to disposition (opinion).
2. Shrink each balance to `{v, t}`, dropping when it opened and why? **A (Kim, 8 Nov):** why both `v` and `t`? Add the result of the gift to the pair's goodwill, and let it decay in proportion to its magnitude. (So `since` and `why` were dropped.)
3. Forgetting small balances: a seasonal pass, or when touched? **A (Kim, 8 Nov):** a seasonal decay step is fine, or weekly; it depends on performance and the effects of discretisation. The half-life must be tunable within 2 to 20 years. Large magnitudes should decay faster than small (read as decay in proportion to size).
4. The coupling to opinion: now, or at the head of slice 4 as agreed? **A (Kim, 8 Nov):** slice 4, as agreed.
5. If many small gifts are the problem, make gifts rarer and more substantial (Kim). How should help in hunger change? **P:** whole sacks from one giver. **A (Kim, 8 Nov):** a household asks once a season, now, in slice 1.
6. One seasonal ask, concretely. **P:** at most once a season, a household short of food asks for enough to reach the next harvest, at least a season's need, kin first, then the village store; if the gifts fall short, it waits for the next season. **A (Kim, 8 Nov):** as proposed (P).
7. The cost check, explained again (the first wording was unclear): how should `tests/history.js` pass? **P:** record an exception in `tests/cost-baseline.json`. **A (Kim, 8 Nov):** decay when read, with no seasonal step: each balance keeps `v` and the time it last changed, its decay is computed when read, and small balances are dropped when a pawn next deals, reaches the cap, or dies.
8. Principles for `design.md`, section 9. **A (Kim, 8 Nov):** "Lumps and occasions" and "Goodwill is one decaying number", as drafted; for the first, occasions now and whole quanta later: help in hunger is its first occasion, and quanta arrive with goods and the worth table in slice 4.

# Archived 8 November 2026 (VB-182)

## VB-182: kin help, booked as goodwill (raised 8 November 2026, the plan of slice 1)
Slice 1 re-expresses help in hunger (`src/sim/help.js`, `shareFood`) through the target's pieces: the gift as Exchange's first mechanism, moving grain through `sim/stores`, its customary worth booked as goodwill between the two holders, and accepted by the floor and `allowance`. Today a kin household gives what lies above its seed reserve and its holder's buffer (20 to 60 days of the household's need, drawn per pawn), and the two holders' ties (familiarity, not opinion) gain 0.5 each way; the village store gives the rest and books nothing. Measured over a year (fixtures at `4ee11e9`, stale but usable): 33 to 75 gifts between holders at populous small (350 to 420 living), 163 among 129 pairs at `small-y40` (729 living), 486 among 364 pairs at `medium-y60` (2,531); a gift is about 22 rations; no pawn had more than 9 counterparts over 8 years. Question 2 takes over VB-039's first question (a gift as a memory).
1. Goodwill's unit and decay. **P:** customary rations, grain worth 1 a unit (the only good given in slice 1; worth as a norm, `Culture.norm('worth')`, comes with slice 4). A signed balance per pair that has dealt, with the time it was last booked and the time it was opened; it decays with a half-life of 4 years, read in closed form; a balance under 1 ration is dropped at the seasonal pass over relationships; at most 32 counterparts a pawn, the smallest balance dropped to make room.
   **A (Kim, 8 Nov):** as proposed (P).
2. The curves coupling goodwill to opinion (the culture's; one set of values for every culture for now). Today a gift raises familiarity only. **P:** the tie gain stays. The debtor's opinion of the creditor gains gratitude, +0.15 × s / (s + 20) for a balance of s rations (a gift of 22 rations: +0.08; never above +0.15), fading linearly to 0 between 2 and 5 years after the balance opened. The creditor's opinion is untouched for 2 years, then sours by up to −0.05 × s / (s + 20) at 5 years: an old debt unpaid. These replace VB-039's proposed memory "A gift of food".
   **A (Kim, 8 Nov):** as proposed (P).
3. Does goodwill act in slice 1? The roadmap's "done when" (section 3.1) says the golden file changes for the booking only, so goodwill would be read only by the panel. **P:** as the roadmap says: booked and shown in slice 1; the curves (2) and allowance's goodwill term (5) designed now and switched on in a task of their own at the head of slice 4 (the fair, where swaps need them), with numbers before and after. The other way: a third implement task in slice 1.
   **A (Kim, 8 Nov):** as proposed (P).
4. The floor. **P:** the seed reserve and 20 days of the household's need (today's lowest buffer). The rest of today's buffer, the holder's own 0 to 40 days more, becomes allowance's `reserve` (5), a stand-in for generosity until traits (slice 7); together they give today's rule exactly. The player's pawn may go below the floor, with a warning that names who goes hungry (Kim, 3 Nov); that warning is slice 2's page work.
   **A (Kim, 8 Nov):** as proposed (P).
5. `allowance`'s contributions and their ranges: a sum in rations, clamped at 0 below, owned by `sim/relations`, from the giver's agent toward the receiver's. **P:** `slack` (`sim/hunger`): the giving household's grain above its floor, 0 or more. `reserve` (`sim/help`, until traits): minus the holder's buffer beyond 20 days, times the household's need; from −40 days of need to 0. `goodwill` (`sim/relations`, switched on when 3 says): plus what the giver owes the receiver, minus what the receiver owes beyond 30 days of its household's need. No kinship term yet, since kin are whom help asks and all kin give alike today; it comes when help reaches beyond kin (VB-106). No custom term until a custom of helping exists.
   **A (Kim, 8 Nov):** as proposed (P).
6. Whose goodwill: the village store, households without a holder, and handovers. **P:** the store's gifts and the yearly filling book nothing until the village has an agent (slices 3 and 5); a household without a holder books nothing. At a handover (retirement or a holder's death, `sim/heirs`), half of the old holder's balances pass to the new holder and a retired holder keeps the rest (Decided: a share, set by custom; one value until a custom holds it). Other deaths end the pawn's balances until slice 5's `PersonalEstate`.
   **A (Kim, 8 Nov):** as proposed (P).
7. What the pawn panel shows. **P:** under "Knows best", up to 5 balances by size: "Owes Erik Larsson 34 rations" or "Is owed 12 rations by Anna Persdotter", with the last booking's reason and year ("help in hunger, year 12"). On a holder's panel, each row also says "would give up to N rations", with `explain(allowance)`'s parts on hover.
   **A (Kim, 8 Nov):** as proposed (P).
8. Is the player's gift bound by its pawn's own allowance? (Asked in the session, after the design text.) **P:** no: the player decides for its pawn, and allowance is the pawn's own willingness, which never chooses for the player (target-v2, section 4.7); the gift is limited only by what the household holds, and below the floor the warning names who goes hungry.
   **A (Kim, 8 Nov):** as proposed (P).
9. To whom may the player's pawn give food? **P:** any household, since a gift needs no tie; the panel lists kin households and those of its village first, and another village's household is chosen from the map.
   **A (Kim, 8 Nov):** as proposed (P).

# Archived 8 November 2026 (VB-079, slice 2's plan)

Asked by VB-079 in the session Kim started on 7 November and answered there, in the app, late on 7 November and early on 8 November.
Recorded in the slice 2 tasks (VB-169, VB-208 to VB-215, VB-078), `design.md` (Vision and scope, section 15) and `docs/roadmap.md`
(section 3.2). Kim's answers are quoted as given.

## VB-079: a life, the player inhabits a pawn (raised 7 November 2026)
Measured that day on the fixtures (all stale golden hash): a save takes 1.09 s at medium-y5 (budget 0.5 s); `recordOf` for one
holder takes 1.76 ms at small-y40; at 30× a game day lasts 1.6 s.
1. When the player inhabits a pawn and gives it no command, who chooses its work? **P:** the planner chooses for it as for anyone; a
   player's command takes precedence until done; a "Hold" toggle (VB-076's control) makes the planner leave it alone until released.
   **A (Kim, 7 Nov):** "So the player input should be that they can override the pawns own agency, primarily through queueing commands
   that gets priority before the pawns own logic. But if the player-controlled pawn is left to it's own device it should fall-back to
   an appropriate automatic behaviour for its role. The player should have the option to toggle automatically behaviour off."
2. How does the inhabited pawn's answer count at the yearly meeting? **P:** a ballot: for each custom it answers, its whole weight
   (voice × prestige) on the chosen option, at that sitting only.
   **A (Kim, 7 Nov):** advocacy only.
3. Autosave at each moving round would freeze the page for about 1.1 s at medium-y5 until VB-199 and VB-204. **P:** build saves now
   (to file, from file, IndexedDB keeping the last 3, autosave when the page is hidden, a Save button); autosave at the moving round
   once a save at `medium-ref` is under 0.5 s.
   **A (Kim, 7 Nov):** P.
4. Which ambitions should the first version offer besides the line's prestige? **P:** hold three farms, change a custom, hold land
   after service, found a village.
   **A (Kim, 7 Nov):** "The ambitions system is tentative (that they should be inside the game is not my idea, but from an agent). It
   feels to me this can be postponed to late in the design (nothing else depends on it)."
5. With the automatic behaviour off and nothing queued, what does the pawn do at dark (the end of work)? **P:** it goes home, since
   needs go on for every pawn.
   **A (Kim, 8 Nov):** "Goes home unless the players commands otherwise. If there are no commands, it follows its usual automatic
   behaviour."
6. The moving round decides claims on empty farms, service and moving out. When the player queues one of these acts, when does it
   happen? **P:** kept as the player's wish and done first at the next round, if its check passes then.
   **A (Kim, 8 Nov):** "The same rules should apply to player controlled pawn as to other paws to the extent possible."
7. What say does the player have over its pawn's marriage in slice 2? **P:** none until courting (VB-036, slice 7); the round matches
   the player's pawn as anyone.
   **A (Kim, 8 Nov):** P.
8. Saves: decided on 30 October, "the whole world is saved" and "a save from another build is refused"; VB-074 regenerates the world
   from its seed and refuses only by a hand-kept format number, and saving the whole world would add 14.3 MB at medium. **P:** each
   save names its build (a hash of `src/` written by `build.py`); a save from any other build is refused, with the message and the
   button to delete it and start a new game; within one build the world regenerates exactly, so the save stays small.
   **A (Kim, 8 Nov):** P.

## VB-169: take control (raised 2 November 2026, writing the commands tasks)
Answer 3 to VB-076 says the planner leaves a controlled pawn alone until released. One detail is open.
1. Does a controlled pawn still eat and go home at dark? **P:** yes: needs go on as for any pawn (it eats, and at dark, when no command of the player's is under way, it goes home); only the choice of work and of idle walks passes to the player. Otherwise a pawn left in control overnight would stand in a field until it starves.
   **A (Kim, 8 Nov, VB-079's question 5 above):** "Goes home unless the players commands otherwise. If there are no commands, it follows its usual automatic behaviour."

# Archived 7 November 2026 (review of the work since 3 November)

Asked in the review session of 7 November and answered by Kim there. Recorded in VB-202 and VB-203, in `docs/roadmap.md` (section 5.2), `design.md` (Performance budget) and `AGENTS.md` (Rules for cost).

## The late reference and the budget's basis (raised 7 November 2026)
From the review of the 22 commits since 3 November: the `medium-y60` fixture holds 2,492 living, against the decided "about 1,000", and the mean budget of 160 ms rests on "30× at 10% of a core".
1. Should a balance loop hold populous medium near 1,000 living, or should the reference change, for example to the year populous medium reaches about 1,000?
   **A (Kim, 7 Nov):** the reference can change to the year it reaches 1,000; the balance loop is continually being worked towards.
2. Is "30× at 10% of a core" the real requirement?
   **A (Kim, 7 Nov):** not from Kim; it came from an agent, and may be changed.

## VB-203: the budget re-derived (raised 7 November 2026, review of the work since 3 November)
Kim decided on 7 November that the late reference is the first year populous medium reaches 1,000 living (VB-202), and that the budget's basis, "30× at 10% of a core", was an agent's proposal and may be changed (`QUESTION_ARCHIVE.md`). Measured that day (VB-203's file has the full table):
- at year 5 (880 living) a game day costs 176 ms;
- at 1,000 living (year 13 today) about 230 ms;
- at year 60 (2,492 living) 652 ms;
- the cost per living pawn-day rises from 0.16 ms in year 1 to about 0.26 by year 16, and is still about 0.26 at year 60.

The answers let VB-203 write the budget and its closure table.
1. What should the mean budget rest on? **P:** 30× stays smooth on a player's laptop once every slice is built. At 30× a game day lasts 1.6 s; the simulation may take at most a quarter of the page's main thread, which is 400 ms a game day at the late reference. The systems built so far may use half of that, 200 ms, and each later slice's plan claims its line from the other half (roadmap, section 2, point 5). The 400 ms ceiling of 3 November becomes the target for the finished game. It is measured in the container as today; VB-166 (frames in headless Chromium) checks the quarter once it runs.
   **A (Kim, 7 Nov):** P.
2. Where is the history ratio measured? With the late reference early in a run (year 13 today), year 60 against year 5 no longer measures it. **P:** on `small-y40` against `small-y5`, at most 1.25 times, as VB-088's history check already does for the counters; reported nightly on `medium-y60` against `medium-y5`.
   **A (Kim, 7 Nov):** P, with the rationale given in the session (recorded in VB-203's notes).
3. What becomes of `medium-y60`, now 2.5 times the reference? **P:** a stress fixture, reported nightly and never gating, whose mean line is twice the reference's (3 November: "a large map may reach about 2,000 at half the speed"). Its temporary 400 ms step allowance (VB-196) then ends: the 60 ms step limit is asserted on `medium-ref` and `small-y40`.
   **A (Kim, 7 Nov):** P.
4. Save and load? **P:** unchanged: 0.5 s each, now at `medium-ref`. VB-199 (bounded history) and VB-204 (ledgers folded) aim at it there.
   **A (Kim, 7 Nov):** P.

# Archived 3 November 2026 (the roadmap)

Answered by Kim in the session of 3 November; recorded in `docs/roadmap.md` and the slice archs of `BACKLOG.md`.

## Architecture review: the vision and the first steps (raised 3 November 2026) (questions 5 and 7)
From the architecture review (`docs/review-architecture.md`; ChatGPT's three documents are in `docs/architecture/`). Kim adopted the review's vision on 3 November: the player inhabits a pawn and lives a life the game does not prescribe, in a society that grows to towns, institutions and a wider world. Questions 1 to 5 settle the text for `design.md` (the review, section 3) and VB-079; questions 6 and 7 concern the new `ownership` arch (VB-172, VB-173). Questions 1 to 4 were answered on 3 November (`QUESTION_ARCHIVE.md`): the vision's text approved as written.
5. What a pawn knows. **P:** unchanged for now: all know all, fathers included (Decided 30 October), and an Open question in `design.md` as proposed. Knowledge with a source comes first where it changes a choice: prices at another fair, news brought by a ship.
   **A (Kim, 3 Nov):** P: omniscient for now; slice 2 builds the actor view as a seam that filters nothing until stories (slice 7); an Open question in v0.4.
7. The feature freeze. Its condition was met on 2 November, but the paragraph in `BACKLOG.md` still stands. **P:** strike it now. Its foundations are in, and the review asks only that refactors wait for Kim's review of the map, not features; until VB-173 lands, a feature task that writes household food or membership says so in its impact note. Keeping the freeze until the map is reviewed would spare the first refactor some merging, at the cost of a pause in the growth and animals tasks.
   **A (Kim, 3 Nov):** P: lifted; the slice order governs.

## Target architecture v2: decisions waiting (raised 3 November 2026) (question 3)
From `docs/architecture/target-v2.md`, section 10.1. None blocks slice 0, 1 or 2; each is needed by the slice named.
3. May the player accept a deal that takes its household below the floor that binds every pawn (needed in slice 2)? **P:** yes, with a warning that names who goes hungry; the floor is a rule of how pawns choose, not a law of the world, and the player choosing badly is no privilege.
   **A (Kim, 3 Nov):** P: yes, with a warning that names who goes hungry.

## Roadmap: vertical slices, the late game and `design.md` v0.4 (questions 3, 5 and 6)
From `docs/roadmap.md`; questions 1, 2 and 4 are below.
3. The budget (roadmap, section 5.2). **P:** at a late reference (populous medium at year 60, a saved fixture): 160 ms a game day (30× at 10% of a core), no 6-minute step over 50 ms, cost per living pawn-day at year 60 at most 1.25 times year 5, save and load under 0.5 s each.
   **A (Kim, 3 Nov):** P, as proposed.
5. Work counters (roadmap, section 6): deterministic counts of work done, kept in `VB.count` outside `st` and asserted at tiny scale in `npm test`. **P:** yes, with one lint allowance; counters never feed the simulation.
   **A (Kim, 3 Nov):** P: yes, with one lint allowance; counters never feed the simulation.
6. The ten rules for systems (roadmap, section 5.3) into `AGENTS.md`'s working rules. **P:** yes.
   **A (Kim, 3 Nov):** P: yes; they are in `AGENTS.md`, Working rules.

## Architecture review: the vision and the first steps (raised 3 November 2026) (questions 1 to 4)
From the architecture review (`docs/review-architecture.md`; ChatGPT's three documents are in `docs/architecture/`). Kim adopted the review's vision on 3 November: the player inhabits a pawn and lives a life the game does not prescribe, in a society that grows to towns, institutions and a wider world. Questions 1 to 5 settle the text for `design.md` (the review, section 3) and VB-079; questions 6 and 7 concern the new `ownership` arch (VB-172, VB-173).
1. The player role: write the text proposed in section 3 of the review into `design.md`, in place of the family line Decided on 30 October? **P:** yes, as written; VB-079 then writes the player arch's tasks from it, after VB-169 (take control) and VB-077 (saves in the page).
   **A (Kim, 3 Nov):** P: approved as written; VB-191 writes it into `design.md` v0.4, and VB-079 plans slice 2 from it.
2. Which pawn does the player inhabit? **P:** at the start, any living adult, chosen from the pawn panel; each scenario suggests one (a holder in founders and heirs). After a death, the player chooses from the pawn's kin by blood or marriage, its household and its close ties, with the heir first in the list; if none is alive, any adult, and the chronicle marks the break. The rule of 30 October ended the run there; an open life should not end with one family.
   **A (Kim, 3 Nov):** P.
3. The score. **P:** no fixed score. The player picks ambitions, each with its progress in the chronicle (VB-099): hold three farms, change a custom, found a village, become a master household, leave service and hold land; the line's prestige over time is one of them and the default. Ambitions are read from the state and the record of events and grant nothing.
   **A (Kim, 3 Nov):** P.
4. The scale of society: add the row proposed in section 3 (the pawn, the household, the settlement, the region, and the world beyond, abstract until its people arrive)? **P:** yes. The cities review's phases become the road to the vision, so its questions ("Towns", Priority 2 below) are the next design decisions worth answering.
   **A (Kim, 3 Nov):** P: yes; the row goes into v0.4's Vision and scope (VB-191).

## Roadmap: vertical slices, the late game and `design.md` v0.4 (raised 3 November 2026) (questions 1, 2 and 4)
From `docs/roadmap.md`, written when Kim made `docs/architecture/target-v2.md` the architecture reference. The answers set the order of work and let the backlog be rewritten as slices, one arch per slice.
1. The slices and their order (roadmap, sections 3 and 4): 0 the yardstick; 1 kin help, booked, beside 2 a life; then 3 the household's year, 4 the autumn fair, 5 debt and land, 6 the mill and the loom, 7 talk travels, 8 the ship, 9 the town, 10 roads, boats and ice. **P:** as proposed; slices 1 and 2 in parallel; the gossip experiment from slice 0 on.
   **A (Kim, 3 Nov):** as proposed (P).
2. The late game's size. `design.md` says "up to about 1,000 pawns simulated in full" (Decided), but populous medium starts at 807 and grows about 2% a year, so it passes 1,000 by about year 12 unless a loop holds it. **P:** about 1,000 living on medium is the budget's reference; a large map may reach 2,000 at half the speed.
   **A (Kim, 3 Nov):** P: about 1,000 living on medium is the budget's reference; a large map may reach about 2,000 at half the speed.
4. `design.md` v0.4 (roadmap, section 7). **P:** keep v0.3 unchanged as `docs/design-v0.3.md`; one skeleton pass now (the vision, the new section list, v0.3's points carried over, target-v2's changes marked "Under revision"); each slice's plan task then writes its own sections.
   **A (Kim, 3 Nov):** P: v0.4 as a skeleton now, filled in by each slice's plan; v0.3 kept unchanged.

# Archived 3 November 2026 (VB-172, the ownership map)

Answered by Kim in the session of 3 November; the tasks are VB-173 to VB-180.

## VB-172: the ownership map (raised 3 November 2026)
VB-172 has mapped who writes each piece of state, the dependencies and the candidate boundaries: `docs/architecture/ownership.md` (rerun with `node tools/writes.js`). In short: tile owners have one writer; household food has ten writer modules and leaves no record of seed, meals, spoilage, shares or provisions; household membership has five, and three places found a household with copies of the same steps; four dependency cycles run through lookups of later modules. The refactors and VB-173 wait for these answers; the plan then writes the arch's tasks.
1. Which boundaries first, and in which order? **P:** the ranking of the map, section 7: household and village food (7.1), then membership and founding (7.2), then agent movement (7.3) and ties (7.4), both small and wanted before VB-169 and VB-127, then the crop's life (7.5). The others (other stores, farm occupancy, land use, herds, the job store) wait until a task touches them. One refactor task per boundary, run one at a time and not beside the food and growth tasks, since they edit the same files.
   **A (Kim, 3 Nov):** P: food (VB-174), membership and founding (VB-175), the dependency rule (VB-176), agent movement (VB-177), ties (VB-178), the crop's life (VB-179); the rest wait for a task that touches them.
2. Who owns household and village food: a new module or an existing one? **P:** a new module, `sim/stores` (about 80 lines), loaded after `sim/records` and before `sim/hunger`. It holds the operations put, take, move, cook, sheaf and thresh, which check the amounts and say why. The rules stay where they are and call it: meals and the feed order in `sim/hunger`, gifts in `sim/help`, shares in `sim/heirs`, spoilage in `spoilGrain`. Neither hunger nor help is a natural owner, and Resources is the one domain with state and no home (the review, section 2).
   **A (Kim, 3 Nov):** P: a new module, `sim/stores`.
3. What does the first refactor leave unchanged? **P:** behaviour. `tests/golden.json` stays unchanged, the ledger records what it records today, and nothing is renamed (the refactor rules). A later task, which changes behaviour on purpose and re-records the golden file, adds a ledger entry for every movement of food (seed, meal, cooking, spoilage, share, handing on, provisions), so a household's balance can be read from its ledger (VB-092, `tools/balance.js`); it measures what the entries cost.
   **A (Kim, 3 Nov):** record every movement now, in the food task itself (VB-174), which therefore changes behaviour on purpose and re-records the golden file; only the ledgers may change in it.
4. How is an owner declared (for VB-173)? **P:** one table, `src/owners.json`, keyed by the fields as `tools/writes.js` names them (`household.grain`), with `signal` for page flags, the seeding modules as creators and the save codec exempt (the map, section 8). One `@state` line documents a whole record, so an owner per field does not fit there. VB-173's check is the scan plus a lookup in the table, with a baseline that only goes down. The alternative is one `@state ... (owner ...)` line per owned field.
   **A (Kim, 3 Nov):** P: one table, `src/owners.json` (VB-173).
5. The page flags (`st.visualDirty`, `biomeDirty`, `rigDirty`, `treeDirty`, `pathDirty`, `landDirty`; 16 writer modules). **P:** declare them as signals that any module may set and only the page clears; leave them out of the check. Nothing in the simulation decides on them.
   **A (Kim, 3 Nov):** P: signals, outside the check.
6. Dependencies. **P:** an import at load goes only to a module loaded earlier, and the only lookup into a later module is `issue` (and the verbs' own `later()`). Founding a household becomes one act reached by a command (the map, 7.2), and the round passes `startPlots` who may claim a farm; that ends the four cycles or turns them into calls through the command layer. `tools/writes.js` lists every lookup, so a check can follow once the refactors are in.
   **A (Kim, 3 Nov):** P: only `issue` (and the verbs' `later()`) reaches a later module; a check follows (VB-176).
7. The rules held in `sim/clock` (ripening, weeding, frost, decay of empty farms and fences, firewood use, the village store's spoilage). **P:** each moves out with the boundary that owns its state (crop's life to `sim/fields`, empty farms to `sim/farmclaims`, fences to `sim/kinds`, firewood and the store to `sim/stores`); no task of its own. The clock keeps the order of the day.
   **A (Kim, 3 Nov):** P: each moves out with the boundary that owns its state; no task of its own.

# Archived 2 November 2026 (review, second pass)

Answered by Kim in the session of 2 November.

## Review, 2 November, second pass: where to spend Kim's answers (question 1)
1. Which to answer first? **P:** VB-127 (talk is 37% of a game day; ties from talk, capped at 150 a pawn, is the fix); then VB-129 (close it, which unblocks the speed budget VB-088); then the tuned values of moving to new land, balance and stability, which are all "keep" (one "P to all" settles each block, and VB-130 with the balance block).
   **A (Kim, 2 Nov):** after the page split (VB-053), the foundations first (VB-072 to VB-076), then the growth path; VB-127 yes; VB-129 closed; the tuned-value blocks to be gone through one by one.

## Stability review: the tuned values (raised 1 November 2026)
The stability review (`docs/review-stability.md`) built Kim's decisions of 1 November in VB-151 to VB-154; the values below are in the code as Proposed. Numbers are means over six long runs (populous small, seeds 7 and 42, 60 years; tiny, seeds 3, 7, 11 and 42, 80 years), before and after.
1. The means to marry. At a year of food the check seldom bound (the moving round falls just after the harvest); at a year and a half, with homes of fewer than two adults exempt, deaths from hunger fell by about 45% against the baseline and women marry 2–3 years later, while households of one fell from 16–24% to 6–9%. **P:** keep `MARRIAGE.means` 1.5 and the exemption.
   **A (Kim, 2 Nov):** keep (P).
2. Service for the lone. **P:** keep `SERVICE` (unmarried adults of 18 to 50, from a household that keeps 2 working hands, from the holder's village or one within 15 steps); VB-090 adds the general rule by hands per field later.
   **A (Kim, 2 Nov):** keep (P).
3. Farms left empty by the orphan rule. With no landless relative to be guardian, the children go to kin and the farm stands empty (as decided): 11–30 farms over 60 years at tiny seeds 3 and 7, holding 3–6% of the farmable land, against 1–3 before. Nothing takes them up until claims exist, so the land in use rose (25% at year 60 against 21%) although villages lie farther apart. **P:** raise VB-033 (claiming an empty farm) to priority 1; until then, a farm emptied this way goes to the landless adult of its village who has waited longest, as a farm left by a holder who marries away does (VB-153).
   **A (Kim, 2 Nov):** overtaken: VB-033 (claiming an empty farm) was answered and built on 2 November.
4. Spacing. The nearest village is 13.5–15.9 steps away in every decade (falling from 14.5 to 7.9 before). **P:** keep `SETTLE.apart` 5, `SETTLE.centreApart` 12 and `FIELDS.room` 6.
   **A (Kim, 2 Nov):** keep (P).
5. Late marriage. Almost every woman still marries. **P:** nothing more now; service in other households (VB-090) and courting (VB-036) are where the north-west European pattern of late marriage and celibacy should come from.
   **A (Kim, 2 Nov):** nothing more now (P).
6. The design. **P:** record in `design.md` at the next design pass: one map label for a village of two or more farms, and a lone farm's village named for its farm; two people with a place may marry, and the farm left behind is handed on; the means to marry; a guardian for an orphaned heir and a servant for a lone holder; the spacing of new villages and the room of a new farm.
   **A (Kim, 2 Nov):** done in the review of 2 November (design.md, Households short of people).
7. Speed. **P:** raise VB-127 (familiarity from talk, at most 150 ties a pawn) to priority 1: the social model is most of a late game day, and ties per pawn grow with the village.
   **A (Kim, 2 Nov):** priority 2, after the page split and the foundations, with the speed budget VB-088 before it (VB-127 answered the same day).

## Balance review: the tuned values (raised 1 November 2026)
The balance review (`docs/review-balance.md`) built milk, manure and oxen and tuned the food balance; the values below are in the code as Proposed. Numbers are from `tools/balance.js` over 4 seeds.
1. Fields by labour (your rule: no fixed cap). **P:** a household wants fields for 1.1 times its rations at three quarters of the full yield, but no more than 2 a working adult (14 to 59, not retired) and 1.5 more with a team of oxen (`FIELDS` in `src/sim/rules.js`); every scenario makes fields and meadows; heath, hills or marsh only when no meadow is free.
   **A (Kim, 2 Nov):** keep (P).
2. Grain spoils in store. **P:** 5% a year of the first year's need held, 20% of the second, 40% of the rest; the village store 20% a year (`ECON.storeLoss`, `ECON.villageStoreLoss`).
   **A (Kim, 2 Nov):** keep (P); VB-130 is done.
3. Haymaking to need. **P:** rake and mow only while the barn and the hay lying mown hold less than 2 winters' need of the animals now; none without animals.
   **A (Kim, 2 Nov):** keep as built, but hay spoils too: in tiers like grain, 5%, 25% and 50% a year by winters of need held (VB-159).
4. Manure. Built: the heap loses half a year and carting goes before the hoe (urgency 1.7). With +0.04 a load, 1.5 head of cattle keep 3 fields at full strength and more cattle add nothing to the corn; +0.02 (about 3 head) makes herd size show in the harvest, as dung was scarce in history, but cost about a quarter more hungry days over 8 seeds. **P:** keep +0.04 now; revisit with herding (VB-136) and food from the wild (VB-117, VB-118), when farms have more slack.
   **A (Kim, 2 Nov):** +0.04 now (P).
5. Remarriage. **P:** a widowed partner's age gap counts half (`MARRIAGE.widowedGapWeight` 0.15).
   **A (Kim, 2 Nov):** keep (P).
6. Meat. History puts a small medieval cow's meat at about 9 rations; the game has 15. With milk in, a cow alive gives 15 to 32 rations a year (milk, a calf, and dung while the fields need it), so the carcass is worth about a year of her life either way. **P:** keep 15 (it stands in for the offal, blood, tallow and hide the game does not count).
   **A (Kim, 2 Nov):** keep 15 (P).
7. Ewes' milk and wool. Walter of Henley (13th century) counts 20 ewes on salt-marsh pasture as giving the cheese and butter of 2 cows, and the *Hosebondrie* milks ewes only until August. **P:** a later task (VB-144): ewes in milk from turn-out to summer's end at 0.05 rations a day, wool with the winter crafts (VB-121).
   **A (Kim, 2 Nov):** accept (P); VB-144 is `ready`.
8. Yields rising over a game (VB-048). **P:** the soil's cap rises with a village's years of farming, from 1.15 by 0.1 a century, so well-dunged old farms out-yield new ones by about 10% after 100 years.
   **A (Kim, 2 Nov):** accept (P); built in VB-160.

## VB-130: what grain does once a household is fed (raised in the review of 31 October)
Founders at seed 7 hold 300 grain per household in year 2 and 1,700 in year 38, with 12–14 people: a surplus has no use and no loss.
1. What is the first outlet? **P:** storage loss, which is the cheapest and historically true (damp, mice, weevils): each year 8% of the grain above a year's food for the household is lost at the autumn count (so a household keeps a buffer but a hoard shrinks), shown in the household panel as "spoilt"; a tithe and trade stay for later (Open, "Outlets for grain").
   - Balance review, 1 November: built as a daily loss by tiers instead (question 2 under "Balance review: the tuned values"): 8% above a year's need left founders' stores near 600 and rising; with 5%, 20% and 40% by years of need held they level off near 350–400. If accepted, VB-130 is done.
   **A (Kim, 2 Nov):** the tiers of the balance review (question 2 there); VB-130 is done.

## Review, 2 November, second pass (question 2)
2. Founders do not grow (25 people in year 38 at seed 7, even with empty farms claimable, against 353 to 427 in 8 years in populous). Is that wanted? **P:** yes for the first decades: a scenario of ten people on one farm should be a struggle; the courting and occasions tasks (VB-036, VB-126) are where brides come from. Check at VB-035 that it does not die out before year 80.
   **A (Kim, 2 Nov):** intended (P).

## Moving to new land: the tuned values (VB-150, expansion review of 1 November)
Built in VB-146 to VB-149 with the starting values below (`SETTLE` and `SOIL.fresh` in `src/sim/rules.js`); the measurements are in `docs/review-expansion.md`, Results. In populous small at seed 7 over 40 years, adults waiting with no room fall from 32 to 4, deaths by starvation in years 31–40 from 46 to 0, and the population at year 40 rises from 662 to 780.
1. Provisions. 36 days of the party's rations last from the moving round (autumn day 10) to the first threshing with no margin; a settler alone starts spring with about 21 days of food. Fresh land then feeds them well. **P:** 42 days (a week's margin), so a late sowing does not mean hunger.
   **A (Kim, 2 Nov):** 42.
2. Who leaves and when. 0.3, 0.6 and 0.8 by moving rounds waited in a crowded village; ages 18–45; a sibling follows with 0.5, at most 2. **P:** keep; the queue of waiting adults stays at 2–8 in 40 years.
   **A (Kim, 2 Nov):** keep.
3. Join or found. Settlers mostly join small villages (seed 7, 40 years: 25 farms joined, 8 villages founded), so hamlets of up to 4 farms grow around the generated lone farms and the first daughter villages. **P:** keep; the green and well (VB-058) make such hamlets villages.
   **A (Kim, 2 Nov):** keep.
4. Fresh land. Soil 1.4 on ground never farmed. Households of 1 and 2 (mostly settlers) are hungry in 19% and 10% of years, against 36% and 24% without it. **P:** keep 1.4.
   **A (Kim, 2 Nov):** keep 1.4.
5. Lone settlers. Many settlers leave alone and stay alone for years (seed 42, after 10 years: 4 of 16 settlers ever married): courting does not cross villages yet (no two pawns of different villages meet, VB-126), and the yearly match favours a spouse of the same village. **P:** nothing now; occasions (VB-126) and courting (VB-036) should bring brides from the mother village.
   **A (Kim, 2 Nov):** nothing now (P).
6. The founders do not grow, with or without the new rule: their village never fills, and at seeds 7 and 42 they die out by year 80–100. **P:** a question for VB-035, outside this review.
   **A (Kim, 2 Nov):** intended for the first decades; check at VB-035 that they do not die out before year 80.
   Measured after the change (populous small, seeds 3, 7 and 42, 25 years, 36 against 42 days): 1,639 against 1,682 alive, 42 against 50 deaths from hunger and starvation, 5,019 against 5,145 hungry household-days; the seeds disagree in sign, so the effect is within the noise of one shared random stream (VB-072).

## VB-127: familiarity from talk and time at home (relationships review)
Kim kept the tie model unchanged in VB-061; this is the later rework.
1. Replace counting hours near each other with talk, waking hours at home and work together? **P:** yes: +0.5 per talk, +1 per 24 waking hours under one roof, +0.5 per job worked together; the kin floor stays at 0.4.
   **A (Kim, 2 Nov):** yes, as proposed.
2. Cap ties at the 150 strongest per pawn, kin always kept? **P:** yes.
   **A (Kim, 2 Nov):** yes.

## VB-129: the moving round in slices (raised by VB-145, balance review of 31 October)
VB-145 cached the heir rankings that made the round cost 1.3 s; it now takes about 20 ms in one step on populous medium at seed 7.
1. Is VB-129 still wanted? **P:** close it as met by VB-145; if saves (VB-074) ever need to stop inside the round, that task can slice it.
   **A (Kim, 2 Nov):** close it (P).

# Archived 2 November 2026 (claims review, borders)

## VB-157: how borders become contested (raised in the session of 2 November)
As built, villages almost never dispute a border: over 20 years on 3 seeds (populous tiny) there were no disputes and no cairns, since villages claim outland nearest first while land is free, and once the land between them is held a crowded village has nothing left to claim.
1. How should borders become contested? **P:** border pressure: a village short of outland may claim a neighbour's outland that lies nearer its own green; the holder's right counts as the older claim and the custom decides at the next meeting. Alternatives: frontier only (as built), or leave it for herding and trespass (VB-136).
   **A (Kim, 2 Nov):** border pressure. (Built with "a neighbour that holds more outland a farm" in place of "nearer its own green", which almost never held; `backlog/VB-157.md`.)

# Archived 1 November 2026 (claims review)

Asked with the review of claims, ownership and territory (`docs/review-claims.md`). Kim answered in the session of 1 November: the outland claimed by need at the meetings; all four effects (no taking in of another village's land, settlers in wilderness only, border grudges, the commons wood in the village's land), "the basis for land based taxation later (and the aristocracy/big men)"; stakes before clearing, with contests; and claiming empty farms in this change, with VB-033's proposed answers below.

## VB-033: claiming an empty farm (raised by the nightly run of 30 October)
The criteria from VB-030 leave four gaps the nightly run could not fill. VB-031 (clearing a plot) no longer waits for this task, but growth needs both: empty farms are the cheapest new places.
1. What does the claimants' new household start with? **P:** as a new plot's household (VB-032): the claimants' inheritance shares (`stake`) as grain; if that is less than seed for the farm's fields plus 60 days of food for them, their old households give the difference from grain above their own buffer and seed reserve, as far as they can; firewood and rations as a founders household (`ECON.startWood`, 2 days of rations under VB-022).
2. May a ruin (below 15%) be claimed before the full rebuild (VB-032) exists? **P:** no: ruins are left out of claims until VB-032 is done; derelict farms (15% and up) can be claimed now.
3. Who works on the restoration, and where do the claimants live meanwhile? **P:** they live and eat in their old household until they move in. The claimants take the restoration at priority 9, and the members of their old households may help at 5, as for a cleared plot (VB-031).
4. Under "the meeting assigns", until support through ties is built: oldest claimant first, or youngest? **P:** oldest first, as elders carry more voice at the meeting.
   **A (Kim, 1 Nov):** as proposed (P), all four; and a birthright: the old family's claim on an empty farm for 20 years (`design.md`, Infield, outland and wilderness).

# Archived 1 November 2026 (stability review)

Questions 5 and 6 under "Towns: the bases of city formation" (cities review, `docs/review-cities.md`), answered when Kim asked for the long-term stability work (`docs/review-stability.md`). The other questions of that section stay open.

## Towns: the bases of city formation (questions 5 and 6)
5. Two holders who wish to marry. Under "with the land" a couple needs exactly one place: two people who each hold a farm, or are first heir to one, cannot marry each other (`homeFor` in `src/sim/lifecycle.js`). Settlers who found farms alone become such holders. **P:** they may: the couple lives on the farm with more fields, and the other passes to its next heir, or to tenants once tenancy exists; heir–heiress marriages were the old way farms were joined.
   **A (Kim, 1 Nov):** as proposed (P): two holders may marry; the couple lives on one farm and the other goes to its next heir, or else to a landless adult of its village who waits for land (VB-153). Kim also chose: marriage needs means (the home holds food for a year of its people and one more), and no later minimum ages.
6. Households of one. A quarter of all household-years on the tiny map are one person, mostly settlers and widowed holders; they are hungry in half their years although they make 1.5 times their need and hold nearly 3 years of it, because one person cannot farm and keep house at once. **P:** a lone waiter leaves only with a companion (a sibling, or a landless adult of the village as servant), and a lone holder takes a servant at the moving round when one is free.
   **A (Kim, 1 Nov):** a lone holder takes a servant at the moving round, as proposed (VB-152); settlers need not leave in pairs. Also: an orphaned minor heir left with no adult takes in a landless adult relative as guardian, or else the children go to their kin and the farm stands empty (VB-152).

# Archived 31 October 2026 (animals review)

Asked with the review of the animals design against history and the game (`docs/review-animals.md`). Kim answered questions 1 to 4 in the session of 31 October; the others were taken as proposed.

## VB-047: animals review (review of 31 October)
The review of the animals design against history and the game is in `docs/review-animals.md`; its sections give the reasons and numbers. Answers let VB-047 write the implement tasks VB-131 to VB-141.
1. The first pull request. **P:** the review, the task files VB-131 to VB-141, and VB-131 to VB-134 built (herds at the farm, hay meadows, haymaking, the byre and the autumn count with slaughter and salt meat), one commit each.
   **A (Kim, 31 Oct):** as proposed (P): VB-131 to VB-134.
2. Cattle as named head inside the herd: the herd stays the one unit that moves, grazes and posts jobs, but its cattle are a short list of named animals (sex, birth, kind: calf, heifer, cow, bull, steer, ox), so calving, gelding, oxen and culling work and the log can name them; sheep stay counts. **P:** yes.
   **A (Kim, 31 Oct):** yes: named cattle, counted sheep.
3. Meat. A cow at 40 rations and a sheep at 8 (Kim, 30 Oct) are about 4 and 6 times the history (about 9 and 1.5); at 40 a cow is worth more dead than alive. **P:** a cow 15, an ox 18, a sheep 3; lean meat from an emergency slaughter half that.
   **A (Kim, 31 Oct):** as proposed (P): a cow 15, an ox 18, a sheep 3.
4. Soil wear. **P:** as Agreed, each harvest lowers a field's soil by 0.08 to a floor of 0.75 and each load of manure raises it by 0.04 to at most 1.15, in one task (VB-137); VB-048 retunes the yield. The alternative: manure as a bonus only, soil 1.0 to 1.15 and never below today's yield.
   **A (Kim, 31 Oct):** as proposed (P): wear and manure.
5. Calving. **P:** a cow of 3 or more calves on spring day 3 with chance 0.85 if a bull of 2 or more lives within 12 steps of her farm, else not; her holder remembers "Lent us the bull" (+0.05, cap +0.2, 3 years) about the bull's holder. A ewe lambs (0.3 chance of twins) if a ram is within reach.
   **A (31 Oct):** not answered separately; taken as proposed (P), as the review said it would be.
6. The founders' hay. **P:** hay for one winter of each farm's animals; no founders farm has a meadow at the start.
   **A (31 Oct):** not answered separately; taken as proposed (P), as the review said it would be.
7. A herd without a herder stays by the farm, gives half the milk that day, and may get into a crop through a broken fence stretch: the crop loses 10%, and its holder remembers "Cattle in our crop" (−0.1, cap −0.3, 2 years) about the household that keeps the stretch, as the Westgöta law makes the fence's keeper liable. **P:** yes, in VB-136.
   **A (31 Oct):** not answered separately; taken as proposed (P), as the review said it would be.
8. Who works with animals. **P:** two new types of work, husbandry (milking and the byre: mistress 9, maid 10, daughter 9, farmhand 4, farmer 3, son 3, retired 3) and herding (child from 8: 8, daughter 6, son 5, retired 4, farmhand 3, farmer 2); mowing is harvest work with exceptions for women (4) and children (0); slaughter is husbandry with exceptions for men (farmer 8, farmhand 8, son 7) and women (2).
   **A (31 Oct):** not answered separately; taken as proposed (P), as the review said it would be.
9. Numbers not asked above (hay per head, meadow yield and hours, milk, butter share, the autumn count's order, byre and fodder hours, manure) are starting values in the review, section 4. **P:** take them as starting values, tuned in VB-048.
   **A (31 Oct):** not answered separately; taken as proposed (P), as the review said it would be.

# Archived 30 October 2026 (job review, second pass)

Asked with the second review of the job system (`REVIEW.md`, "Work and jobs, second pass"), which measured adults idle 55–79% of work hours, mostly with no job they may take, and proposed a registry of job kinds, several hands, interrupts and new concrete jobs.

1. Which job-system changes go into this pull request? **P:** the job-kind registry with roles by type of work, several hands (VB-102) and interrupts (VB-107).
   **A (30 Oct):** as proposed (P): the registry (VB-116), VB-102 and VB-107.
2. Which new concrete jobs first? **P:** fishing.
   **A (30 Oct):** fishing, gathering, village work days and winter crafts.
3. When does a household fish or gather? **P:** only when its food is short (grain above the seed reserve under about 24 days of its need).
   **A (30 Oct):** both, by urgency: always posted, with low urgency in good times and high urgency when food is short. Rations made from several food sources should be more nutritious, combined with the flour mechanism.
4. How busy should the village be? **P:** busy at the peaks (75–90% of work hours at sowing and harvest), partly idle in the slack seasons (40–60%), spare time going to talk once VB-061 exists.
   **A (30 Oct):** as proposed (P).
5. What does a meal from several food sources do? **P:** it goes further: a day's meal from 2 sources needs 10% less food, from 3 or more 20% less.
   **A (30 Oct):** as proposed (P).
6. Is the flour mechanism VB-009 (hand-quern milling), and is it built with the food jobs? **P:** yes; milling becomes a daily indoor job and the food balance is checked once with fish, gathered food and flour together.
   **A (30 Oct):** as proposed (P).
7. How is the work split into pull requests? **P:** two: the registry, VB-102 and VB-107 now; the new concrete jobs after, with their numbers agreed first.
   **A (30 Oct):** as proposed (P).
8. Do fish and gathered food keep like grain? **P:** no: they are eaten first and spoil after 3 game days; drying and salting later.
   **A (30 Oct):** as proposed (P).
9. VB-107's test has a farmer leave hoeing for the woods when the woodpile drops under 8, but with today's priorities a farmer's firewood bid (at most about 15) never passes 1.5 × his hoeing bid + 1 (at least 16); sons and farmhands do switch, early in the sowing window. **P:** keep the rule and test a son: the farmer keeps hoeing and a son or farmhand goes for wood.
   **A (30 Oct):** as proposed (P).

# Archived 30 October 2026 (paths, fords and village layout)

Asked when Kim set the work on paths, river crossings and village layout (VB-094, VB-096, VB-109, VB-110, VB-112 to VB-115). Kim's request: paths form where people walk and fade over about five years unused; paths are cheaper to walk and routes use them; rivers are passable only at fords or bridges, and bridges need construction; fields lie a short way from the homesteads and are contiguous; homesteads may touch; generated villages look grown.

1. Where do fords come from? **P:** generated with the world along every course, brooks included, at flat and shallow spots, about one every 6 to 10 tiles; every other river tile is impassable.
   **A (Kim, 30 Oct):** generate a few fords along every river, brook and so on. Village generation (homestead placement) respects pathfinding: no houses on the far bank if it cannot be reached.
2. How much of bridges now? **P:** the rule now (route search, walking and drawing know bridge tiles); building them later, as a village job that needs timber and labour.
   **A (Kim, 30 Oct):** as proposed (P).
3. How do unused paths fade? **P:** halving each game year, as designed: a lane (800) is a path after 2 years, trodden after 4 and gone after 4 to 5.
   **A (Kim, 30 Oct):** as proposed (P).
4. Which village layout? **P:** houses cluster around the green and may touch; each farm's fields form one connected block 2 to 4 steps from its house and never next to any house, so a ring of yards separates houses and fields; neighbouring blocks may adjoin into one fenced infield.
   **A (Kim, 30 Oct):** as proposed (P).

# Archived 30 October 2026 (VB-111: rivers)

Asked when VB-111 was set, before the rivers were built; the design's "River courses" is Proposed and these settle the points it leaves open.

1. How do rivers sit on the hex grid? **P:** through tile centres: a river tile stays land, drawn with a smooth river from a narrow brook to almost a tile wide; no house or field on it; walking unchanged for now.
   **A (30 Oct):** as proposed (P).
2. Besides drawing villages to rivers, do rivers change the simulation now? **P:** placement only; an irrigation or wet-bank bonus later.
   **A (30 Oct):** placement and an irrigation bonus: fields next to a river yield more (about +20%).
3. What happens where a river reaches a lake? **P:** the river ends at the lake, as the design proposes.
   **A (30 Oct):** lakes drain onward: a river that enters a lake leaves it at its lowest shore and runs on to the sea.
4. How many rivers? **P:** about one source per 700 land tiles of an island, none on islets.
   **A (30 Oct):** as proposed (P).

# Archived 30 October 2026 (merging main: conflicts between decisions)

Main (PRs #17 and #18) and the discussion on this branch decided some points differently; Kim settled them while merging.

1. Night and workday: main's work 6:00–18:00 every day with a dark part of 4–8 hours by season (22:00–4:00 at the equinoxes), or this branch's fixed night 21:00–05:00 with work from sunrise to sunset? **P:** none.
   **A (Kim, 30 Oct):** main's: work 6:00–18:00, the dark varies by season. This replaces the jobs review's answers 4 and 5 and the answers under "VB-105: daylight by season" below; VB-105 is rewritten to it.
2. Worn paths: main's speeds (5%, 15%, 30% faster, routes merge onto paths), or VB-094's "drawn only"? **P:** none.
   **A (Kim, 30 Oct):** paths are drawn first (VB-094); the speed-up, with main's numbers, comes in a follow-up task (VB-110).
3. Snow: by temperature (main, Proposed) or on fixed dates (VB-083)? **P:** none.
   **A (Kim, 30 Oct):** fixed dates now (VB-083); snow follows temperature once a temperature model exists.
4. VB-105 under main's design: the dark lasts 6 − 2 × cos(2π (doy − 15) / 48) hours, centred on 1:00 (23:00–3:00 at midsummer, 21:00–5:00 at midwinter), with main's twilight of 2 hours of dusk and dawn? **P:** yes.
   **A (Kim, 30 Oct):** yes, with 2 hours of twilight.

### VB-096: walking costs by terrain (was "Design points without a task", question 2; asked again when merging main)
Walking ignores terrain: crossing mountains costs the same as meadow.
1. **P:** cost by terrain: meadow, heath, shore and fields 1, forest 1.5, hills and marsh 2, mountains 3, snowfields closed; the same costs slow walking. Built in the current route search first (VB-096); routes over regions (HPA\*, VB-097) only if measuring shows routes cost too much.
   **A (Kim, 30 Oct):** as proposed (P): costs in the current route search now; HPA* only if measuring shows routes cost too much. This replaces the answer to "Design points without a task", question 2, below.

# Archived 30 October 2026 (discussion of all open questions)

## Priority 1

### VB-080: a food balance before animals (review)
A household of 6 eats 192 rations a year with four young children and 288 when all are over 14. A meadow field gives about 78 in an ordinary year, less 20 of seed: three fields about 170, four about 230. In the populous scenario a quarter of household-days in year 2 are hungry, and 9 people die of hunger in 4 years.
1. Should a family be fed from its own fields in an ordinary year before animals exist? **P:** yes: `fieldYield` 100 and seed 25 (4:1 kept), so a field gives about 72 after seed; three fields then give about 218 and four about 290.
   **A (Kim, 30 Oct):** as proposed (P). Also (new): the health drain falls from 9 to 4 × h² a day, so a starving adult dies in about 25 days, not 12; with both, populous seed 7 loses 7 to starvation in year 2 instead of 427.
2. Should the populous generator give households of 7 or more a fourth field? **P:** yes, where a farmable tile is free within 2 steps of the house.
   **A (Kim, 30 Oct):** yes, but the generator places a farm's fields as one contiguous shape within 4 tiles of the house; they need not be next to it. This holds for all generators and all farms; a field made in play prefers a tile touching the block within 4 steps, and only if none is free starts a new block (new task VB-109).
3. When milk and meat arrive (VB-048), is the yield tuned down again so animals fill part of the need? **P:** yes; 100 is a starting value for the years before animals.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-076: commands (review)
The command system is Decided but not built: `planRound` matches and `start` acts in one step. Herds and a player role depend on it.
1. What is a command? **P:** a record of actor, verb, target and arguments, issued by a source (the planner, the player, a debug tool, the meeting); the simulation carries out commands and nothing else. First verbs: `work(job)`, `walkTo(tile)`, `goHome`, `idle(until)`.
   **A (Kim, 30 Oct):** as proposed (P).
2. The first step? **P:** the job matcher issues `work` commands instead of calling `start`, with no change in behaviour (golden file unchanged); the other sources follow in their own tasks.
   **A (Kim, 30 Oct):** as proposed (P).
3. Direct control? **P:** "Take control" on the pawn panel; the player then chooses the next command from a list (open jobs the pawn may take, walk to a clicked tile, go home), and the planner leaves that pawn alone until released.
   **A (Kim, 30 Oct):** as proposed (P).
4. Meetings, the moving round and debug actions as commands? **P:** yes, after the first step: the meeting issues `decide(custom, option)`; kill, retire and argue become debug commands.
   **A (Kim, 30 Oct):** as proposed (P).
5. Herds as command takers wait for the animals arch. **P:** yes.
   **A (Kim, 30 Oct):** as proposed (P).

## Priority 2

### VB-079: the player's role (review)
The largest open question. The options are not exclusive:
- (a) Watch and nudge: the player uses the advocacy slot to argue for customs, as the debug tools do today.
- (b) Follow a family line: the player acts through the head of one line, as that pawn's source of commands (choose work, court, claim, argue at the meeting), and carries on as the heir when the head dies, as in Crusader Kings III.
- (c) Steward: the player marks where to clear, which tiles to claim and what comes first, and pawns follow if their customs allow.
1. Which role? **P:** (b). The player's pawn sways customs as in (a), by arguing at the meeting with the weight of its prestige, and the player plans the land of its own household as in (c).
   **A (Kim, 30 Oct):** as proposed (P).
2. When the line dies out? **P:** the player picks a living relative, or anyone in the line's village; a run ends only when no one is left.
   **A (Kim, 30 Oct):** relatives only (by blood or marriage); with none left, the run ends.
3. A goal or a score? **P:** none needed: a chronicle of the line, plus optional ambitions (hold three farms, change a custom, found a village).
   **A (Kim, 30 Oct):** a prestige score: the line's prestige over time is the score, shown in the chronicle, with the optional ambitions as well.
4. When is it built? **P:** after commands (VB-076) and saving (VB-077); its plan writes the tasks then.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-077: saving and loading in the page (review)
1. Where are saves kept? **P:** an autosave in the browser (IndexedDB) at each moving round and when the page is hidden, keeping the last 3; "Save to file" and "Load file" buttons for a JSON file, which is also how a bug report carries a run.
   **A (Kim, 30 Oct):** as proposed (P).
2. A save from another build? **P:** a save names its format version; one from another version is refused with a message, not converted, until the game has players.
   **A (Kim, 30 Oct):** refused with a message, as proposed, but the page makes it easy to delete the save and start a new game.
3. Is the world saved or regenerated? **P:** regenerated from seed and size, with the tiles the simulation changed (trees, stones, biome, development) saved as arrays.
   **A (Kim, 30 Oct):** save everything: the whole world is saved, so a save does not depend on the generator staying the same.

### VB-089: the heir-to-their-own-farm rule as a custom (backlog review)
The design makes the rule a custom (Decided) with two options; the default and malleability are Proposed. The code hard-codes "steps behind".
1. Default and malleability? **P:** as the design proposes: "Steps behind" for Old Nordic and both heirs-scenario villages, malleability 0.6.
   **A (Kim, 30 Oct):** as proposed (P).
2. "Keeps their place, so farms may be combined": no household can hold two farms, and someone who already holds a farm is passed over (Agreed). **P:** under "keeps" the heir keeps their place in the other line; if they take that farm, they drop out of their own parents' line, which passes to the next in it. Farms are never actually combined until a household can hold two farms, which needs its own design.
   **A (Kim, 30 Oct):** the heir with places in two lines takes the farm with more fields and drops the other claim, which passes to the next in that line.
3. Self-interest? **P:** the first heir of their home leans "keeps" (it widens their chances); a landless adult leans "behind" (it keeps a farm open for them).
   **A (Kim, 30 Oct):** as proposed (P).

### VB-090: service where labour is short (backlog review)
Today only founders' and populous servants, and the members of a farm that dies out, live as servants. A landless adult stays at home for life.
1. What is "labour is short"? **P:** hands per field, counting members aged 14–59 who are not retired: short below 1 hand per field, hands to spare above 1.5. Meadows and herds join the count with the animals arch.
   **A (Kim, 30 Oct):** as proposed (P).
2. Who moves, and where? **P:** at the moving round, unmarried landless adults (in `st.demand`) from households with hands to spare, oldest first, as long as their household keeps at least 1 hand per field. They go to the shortest household of their own village, else of the nearest village within 15 steps, else they stay. Each household takes at most one new servant a year.
   **A (Kim, 30 Oct):** as proposed (P).
3. Pay? **P:** board and lodging only; wages wait for money.
   **A (Kim, 30 Oct):** as proposed (P).
4. Does hunger also send people into service (a hungry household sending out a mouth)? **P:** not in this task; reconsider in the food or courting wrap-up.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-036: courting, the numbers (follow-up to the answers in `QUESTION_ARCHIVE.md`)
Courting builds on relationships (VB-060) and talk (VB-061). These numbers let the courting tasks be written.
1. When does courting start? **P:** for two unmarried pawns of 16 or more, of opposite sex, not barred by the marriage limit, with a tie of at least 1.5 and an opinion of at least 0.4: a chance of 2% a day. Each pawn courts one person at a time.
   **A (Kim, 30 Oct):** as proposed (P).
2. When does it end? **P:** when either's opinion of the other falls below 0, when either marries someone else, or by a chance of 1% a day once they have courted a year without being able to marry.
   **A (Kim, 30 Oct):** as proposed (P).
3. When do they marry? **P:** on any day once both are of age (18 and 20), have courted at least 12 days, have a place to live and hunger below 0.5: a chance of 5% a day. The yearly matchmaking in the moving round then goes.
   **A (Kim, 30 Oct):** as proposed for couples who court, but the yearly matchmaking at the moving round stays for pawns who are not courting (arranged marriages).
4. Births while courting? **P:** a courting woman conceives at 0.1 times a married woman's chance, tuned in the wrap-up (VB-040) so that about 5% of births are outside marriage; after such a birth the couple marries at 3% a day under the same gates, about 3 in 4 within the year.
   **A (Kim, 30 Oct):** as proposed (P).
5. Children born outside marriage inherit how? The design proposes a custom with three options: inherit like other children; inherit after children born in marriage; do not inherit. **P:** as the design proposes: default "after children born in marriage", malleability 0.5. Self-interest: a pawn born outside marriage leans "like other children"; a married heir with half-siblings born outside marriage leans "after". The custom is its own task, written with the courting tasks.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-081: populous households with adult children (review)
Populous children are spaced 2 years from age 0–2, so the eldest is at most 14: 818 people and no marriage in years 1–3.
1. Should some households start with adult children? **P:** yes: children 2–3 years apart, the eldest up to 26 as the mother's age allows (at least 19 at the eldest's birth, at most 44 at the youngest's), so about a third of households have a child of 18 or more. Still two generations, no grandparents.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-082: customs made legible (review)
1. The meeting log? **P:** each change shows the support for the old and the new option and the margin needed ("Any child 46% against Sons first 31%; needed 25% more"); a custom within 5% of changing is noted as "nearly changed".
   **A (Kim, 30 Oct):** as proposed (P).
2. The pawn panel? **P:** a "Leans" line with the customs where the pawn differs most from its village's practice, and the cause it argues for, if any.
   **A (Kim, 30 Oct):** as proposed (P).
3. Announcements? **P:** a pawn taking up a cause and a change of practice are shown as a toast and kept in the record of events (VB-075).
   **A (Kim, 30 Oct):** as proposed (P).

### VB-102: several hands on one field job (jobs review)
A job takes one pawn; in spring 69% of adults' idle time is spent with no open job they may take, while plowing waits up to 27 hours (90th percentile).
1. How many hands per job? **P:** plow, clear and break 2; reap 3 (one cuts, others bind and stook); weed 2; thresh 2 (flails in pairs); sow, haul, wood, water, cook and mend 1.
   **A (Kim, 30 Oct):** basically the whole household can take part, with priorities by role: plow, sow, weed, reap, haul, thresh, clear and break take any number of workers; cook, water, wood and mend stay one pawn per job.
2. Does each extra hand work at full rate? **P:** yes, for now; crowding losses wait for the wrap-up (VB-108) to show whether they are needed.
   **A (Kim, 30 Oct):** as proposed (P).
3. How strongly is a free job preferred to joining one? **P:** a bid for a job with k workers is multiplied by 0.8^k.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-103: any allowed work beats idling (jobs review)
110 of 119 open wood jobs on a summer evening could get no farmer's bid: urgency is about 0.1 with a full pile, and the walk costs more.
1. A floor for the bid? **P:** 0.1 plus the noise, for role priority 3 or more; poor fits (2 or less) keep the 2-hour wait and get no floor.
   **A (Kim, 30 Oct):** as proposed (P).
2. Firewood for the winter? **P:** from summer day 0 to the end of autumn the target is 40 (winter use about 19, autumn's 6, and a margin), 30 the rest of the year.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-104: children's work (jobs review)
Kim decided: from 7, at reduced efficiency. The numbers:
1. Which jobs? **P:** water 6, weed 5, haul 4, reap 3; adults' priorities stay higher.
   **A (Kim, 30 Oct):** as proposed (P).
2. Rate by age? **P:** 0.3 at 7, plus 0.1 a year, 0.9 at 13; full rate with the adult role at 14.
   **A (Kim, 30 Oct):** as proposed (P).
3. Do girls and boys differ before 14? **P:** no; the roles split at 14 as today.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-105: daylight by season (jobs review)
Kim decided: daylight changes with the season; night is a fixed, short (compressed) block of game hours.
1. The night? **P:** 21:00 to 05:00, home and indoors.
   **A (Kim, 30 Oct):** as proposed (P).
2. The day length? **P:** 12.25 + 6.25 × cos(2π (doy − 15) / 48) hours, at most the 16 hours outside the night, centred on 13:00: about 10–16 at midwinter, 5–21 at midsummer, 8–18 at the start of spring.
   **A (Kim, 30 Oct):** as proposed (P).
3. Work from sunrise to sunset, with no midday rest? **P:** yes; the midday meal is not modelled. Average work hours rise from 10 a day to about 12.
   **A (Kim, 30 Oct):** as proposed (P).

## Priority 3

### VB-091: forest spread (backlog review)
Forest spread is Decided, but open land never closes today. Grazing pressure is planned in the animals arch (VB-047).
1. Does spread wait for grazing? **P:** yes: it is built after the grazing-pressure task, so the land the founders need is not overgrown before anything can keep it open. Until then VB-067 covers empty fields.
   **A (Kim, 30 Oct):** as proposed (P).
2. How fast? **P:** open tiles next to forest, or to scrub at half cover or more, reach scrub (a quarter of full cover) in 8 years and full forest in 30, the same 30 years as regrowth. The front then advances about one tile in 15 years.
   **A (Kim, 30 Oct):** as proposed (P).
3. What keeps land open? **P:** a field in use, a house, a green, a hay meadow mown that year, work on the tile in the last year, or grazing pressure at or above a "keeps open" threshold; pressure at or above a higher "thins" threshold removes scrub slowly. The thresholds are set in the grazing task.
   **A (Kim, 30 Oct):** as proposed (P).
4. Does heath close too? **P:** yes, like meadow; heath was kept open by grazing and burning.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-092: store views (backlog review)
Store views for every level of entity are Decided; the scope model (VB-043) is Agreed.
1. First version? **P:** households and villages, as for the overlay filters; families, cultures and pawns later.
   **A (Kim, 30 Oct):** as proposed (P).
2. Where is it shown? **P:** a "Stores" panel opened from the village and household panels: one row per household, a total row and the village store, food in days of the household's need, updated once a game day.
   **A (Kim, 30 Oct):** as proposed (P).
3. History? **P:** not in the first version; the household ledger stays in the household panel.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-093: a village windmill (backlog review)
Milling at a mill is Decided (much faster, often village-owned, built as a commons job); rivers do not exist, so the first mill is a windmill. It comes after the quern (VB-009) and building (VB-032).
1. When does a village build one? **P:** at the moving round, a village of 3 or more farms with no mill and a free open tile within 6 steps of the green, hills preferred.
   **A (Kim, 30 Oct):** as proposed (P).
2. Hours and materials? **P:** foundation 20 h with 10 loads of stone, frame 80 h with 20 loads of timber, sails and millstones 40 h: 140 h, a little more than a cottage, as "likely dearer to build" suggests.
   **A (Kim, 30 Oct):** as proposed (P).
3. How fast? **P:** 1 work hour per 20 grain, 5 times the quern; a household walks there with its grain and carries flour home, and uses the quern when the walk costs more than it saves.
   **A (Kim, 30 Oct):** as proposed (P).
4. Other villages? **P:** a household of another village within 10 steps may mill for a toll of 1 in 16 of its grain, paid into the owning village's store.
   **A (Kim, 30 Oct):** as proposed (P).
5. Wind? **P:** ignored in the first version: the mill turns every day.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-094: worn paths (backlog review)
Proposed in the Systems overview; no task yet.
1. Thresholds and fade? **P:** one count per crossing, halving each game year; trodden at 50, path at 200, lane at 800 (about 1, 4 and 16 crossings a day, kept up).
   **A (Kim, 30 Oct):** as proposed (P).
2. Do lanes speed walking? **P:** not now: they are only drawn. Revisit with terrain costs for routes (see "Design points without a task", question 2).
   **A (Kim, 30 Oct):** as proposed (P).
3. Lanes under snow (VB-083)? **P:** lanes stay visible as trodden snow; paths and trodden ground are covered.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-067: empty fields and scrub (review)
1. Empty farms' fields turn to scrub after 8 years everywhere; the design says near woodland. **P:** until forest spread exists (with grazing, in the animals arch), only fields within 2 steps of a forest tile go to scrub; others stay grass.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-083: seasons on the map (review)
1. Should the map show the seasons? **P:** yes: a tint per season over the painted land (fresh green in spring, full in summer, ochre and russet on broadleaf and meadow in autumn, bare broadleaf in winter; pine stays green), and snow on land from winter day 2 to spring day 3 with lakes iced over. After the Chromium test (VB-025).
   **A (Kim, 30 Oct):** as proposed (P).

### VB-084: speed (review)
1. At 10× a 150-year run takes about 10 hours, much of it uneventful. **P:** add 30× and "until something happens": the highest speed the frame rate allows until a notable event (a death, birth or marriage in the selected pawn's family, a change of practice, a farm emptied), then 1×. The simulation costs about 13% of a core at 30× on populous medium.
   **A (Kim, 30 Oct):** 30× and an uncapped speed (as fast as the frame budget allows), ready now; no run-until-event mode.

### VB-088: a performance budget (review)
1. **P:** steady state under 10% of real time at the fastest speed on populous medium at seed 7 (0.5 s of simulation per game day at 10×), and no single 6-minute step, meeting or moving round over 50 ms. `tests/perf.js` reports both in `npm run verify` and fails above twice the budget.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-047: animals and husbandry (follow-up to question 2)
Answered so far (see `QUESTION_ARCHIVE.md`): roe deer first; not every founders farm keeps animals; at least one bull and one ram; farms with sheep keep 4 ewes; milk, meat, byre and task order accepted.
1. How many of the four founders farms keep cattle, and how many sheep? **P:** three keep cattle (2 cows each, and the first of them also a bull); two keep sheep (4 ewes each, and the first of them also a ram). One farm keeps neither and has to trade or marry into a herd.
   **A (Kim, 30 Oct):** as proposed (P).
2. Do cattle farms keep a pair of oxen at the start? **P:** one pair in the whole founders group, at the farm with the bull; the other farms hoe until they raise oxen from bull calves (castrated at 1 year, working from 3). This keeps the "ard is 2–3× faster than a hoe" advantage visible from year 1.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-106: help between households (jobs review)
Kim decided: help between households is allowed, and it builds relationships.
1. Which jobs? **P:** plow, sow, weed, reap, haul, thresh, clear, break and mend; not cook, water or wood, which are the household's own.
   **A (Kim, 30 Oct):** as proposed (P).
2. When may a neighbour help? **P:** the job has waited 2 hours, the helper is an adult (14 or more) of the same village and has no bid on its own household's or village's jobs in that round.
   **A (Kim, 30 Oct):** as proposed (P).
3. Whom do they help first? **P:** bid × 0.5, plus 1 for near kin of the holder, plus the helper's opinion of the holder.
   **A (Kim, 30 Oct):** as proposed (P).
4. What does help build? **P:** per finished job, tie +0.2 and opinion +0.05 × (1 − opinion) between the helper and each adult of the household; nothing is owed.
   **A (Kim, 30 Oct):** as proposed (P).

### VB-107: interrupts (jobs review)
1. When does a pawn leave its job? **P:** when the best other bid is more than 1.5 × the current job's bid plus 1, checked at every full hour, at most one switch an hour.
   **A (Kim, 30 Oct):** as proposed (P).
2. May a pawn walking to a job switch? **P:** no; only pawns at work, not walking or carrying.
   **A (Kim, 30 Oct):** as proposed (P).

### Design points without a task (review)
1. Firewood: the design says winter use is about four times summer; the code uses 5.3 (1.6 against 0.3). **P:** keep the code and write "about five times" in the design, since VB-024 measures woodland use with it.
   **A (Kim, 30 Oct):** as proposed (P).
2. Walking ignores terrain: crossing mountains costs the same as meadow. **P:** when pathfinding moves to regions (HPA\*), cost by terrain: meadow and heath 1, forest 1.5, hills and marsh 2, mountains 3, snowfields closed; the same costs slow walking.
   **A (Kim, 30 Oct):** as proposed (P).

# Archived 30 October 2026 (jobs review)

## Work and jobs (become the work arch, VB-101 to VB-108)

1. What is the job system for: something to watch, or something the player steers (per-pawn priorities, forced jobs)? **P:** decided by the player's role (VB-079).
   **A (Kim, 30 Oct):** player-steerable, but that comes later; the player should be able to influence the world a lot, through all the systems.
2. May children work before animals exist, beyond "children herd"? If so, from what age? **P:** from about 7, at reduced speed.
   **A (Kim, 30 Oct):** yes, from 7, at reduced efficiency.
3. May neighbours help with each other's work? As a gift that builds ties, or as a debt that is paid back? **P:** a gift that raises the tie.
   **A (Kim, 30 Oct):** allowed; it builds relationships.
4. Should daylight change with the season, or are clock hours abstract under the compression? **P:** daylight by season.
   **A (Kim, 30 Oct):** daylight changes with the season, but the part of the day that is night stays fixed (and compressed).
5. Is that night a fixed short block of game hours, or a night played faster on screen? **P:** none.
   **A (Kim, 30 Oct):** a fixed short block of game hours; sunrise and sunset move by season in the rest of the day, and work follows daylight.

# Archived 30 October 2026

## Priority 1: expansion and the food floor

### VB-003: every farm in a village (unblocks VB-003, VB-004, VB-010, VB-031, VB-033)
1. What is a lone farm's village called, in the customs panel, the settlers list and its meeting log? **P:** the farm's own name ("Strand"), so one place has one name.
   **A (Kim, 30 Oct):** a generated village name.
2. What does the map label show for a one-farm village? **P:** the farm name only, as today; the green, well and village label appear once the village has a second farm.
   **A (Kim, 30 Oct):** the farm name only. When a second farmstead appears, the green and well become buildable by the village, not created automatically (new task VB-058). VB-003 and VB-004 are now `ready`.

### VB-030: inheritance and expansion (unblocks VB-031 to VB-034)
1. Clearing a plot: the design's trigger (someone waiting, nothing claimable, a free site, one project per village) and site rule (within 4 steps of the green, own or neighbouring region, not the last commons wood). Keep both? **P:** yes.
   **A (Kim, 30 Oct):** up to two projects per village at once, sites up to 6 steps from the green. Houses may stand next to each other, and a field need not touch its house, though tiles next to the house are preferred when possible.
2. How big is a new plot at first? **P:** a house and 2 fields; the household makes more fields later itself (VB-010's rule, up to 4).
   **A (Kim, 30 Oct):** a house and 1 field.
3. Job hours. The design's numbers (break 6–8 h, fell 10 h, grub 6 h, cottage 40 h) predate the long-work notes, which made tilling 20 h and breaking ground 30 h. **P:** fields as VB-010 (clear 10 h + up to 20 h for stones, break 30 h); fell 10 h and grub 6 h per forest tile; the cottage 120 h in three steps (foundation 30, walls 60, roof 30), so a plot takes most of a year for two or three people.
   **A (Kim, 30 Oct):** accepted.
4. Who works on a plot, by role priority (0–10)? **P:** those waiting for it 9; farmhand and maid 7; son and daughter 5; farmer 3; others 0.
   **A (Kim, 30 Oct):** accepted.
5. Under "the village allots it", who gets the plot? **P:** as the design says: married couples first, then by age. Can a single adult get one? **P:** yes, after every couple.
   **A (Kim, 30 Oct):** accepted.
6. Inheritance shares (`stake`, today unused) become the new household's starting grain. Who pays the shares still `owed`, and when? **P:** the farm they came from, at each moving round, from grain above its reserve.
   **A (Kim, 30 Oct):** accepted.
7. Claims on empty farms: restoration hours by condition. **P:** roof repair 20 h above 40%, 60 h from 15% to 40%, a full rebuild (as a new cottage, 120 h) below 15%; fields gone to grass are cleared like a meadow (10 h), scrub 20 h.
   **A (Kim, 30 Oct):** accepted, but the repair time scales linearly with condition: about 3 h at 90%, and 20 + (60 − 20) / (40 − 15) × 10 = 36 h at 30%. Written as straight lines through 0 h at 100%, 20 h at 40%, 60 h at 15% and 120 h (a full rebuild) at 0%.
8. Under `claims: assembly` ("the meeting assigns"), how does the meeting choose? **P:** the claimant with the most voice-weighted support among those with a voice, using the existing ties; by age until that is built.
   **A (Kim, 30 Oct):** accepted.
9. Splitting land (VB-034): does a sibling who gets fields also need a new house before they can farm them? **P:** yes, a building site next to the fields (VB-032); until it is built, the old household works the fields and gives the sibling half the harvest.
   **A (Kim, 30 Oct):** accepted.

### VB-050: health (numbers to confirm)
1. Health 0–100, drained daily by 9 × h² (h = hunger 0–1), ×1.5 for under 5 and 60 and over; a fully fed day restores 3. At h = 1 a healthy adult dies on day 12, a small child on day 8. **P:** yes.
   **A (Kim, 30 Oct):** accepted.
2. Below 50, health raises the death risk (×3 at 0), and the agreed hunger multiplier stays. **P:** yes.
   **A (Kim, 30 Oct):** accepted.
3. Should low health also slow work or make illness likelier? **P:** not yet; hunger already slows work by up to 40%.
   **A (Kim, 30 Oct):** low health slows work too, by up to 30% at health 0, on top of hunger. VB-050 is now `ready`.

### VB-058: the village green and well, built by the village (new)
1. When may a village start its green and well? **P:** once it has two or more occupied farms and no well.
2. Where does the green go? **P:** a free, passable tile as close as possible to the farms' mean position; it becomes the village centre.
3. Jobs and hours? **P:** clear the green 10 h, dig and line the well 40 h, raise the well sweep 10 h.
4. Who works on it (role priority 0–10)? **P:** farmer 5, farmhand and son 6, wife, maid and daughter 3: a village duty below the farm's own work.
   **A (Kim, 30 Oct):** all four accepted; VB-058 is `ready`.

## Priority 2

### VB-022: daily meals (unblocks VB-009, milling)
There is no milling job today: VB-009 was built, failed its test (hungry days rose because the daily cook job is missed on busy days) and was reverted. The `cook` job exists, but it only marks the day as cooked; nothing depends on it.
1. Which fix makes meals reliable? (a) households start with a few days of rations; (b) cooking gets a higher priority, or may interrupt other work after 14:00; (c) the cook makes the next day's food. **P:** (a) and (c): start with 2 days of rations, and cook for the next day, so one missed cook uses the buffer rather than causing a hungry day.
   **A (Kim, 30 Oct):** all three. VB-022 is `ready`; it adds the rations store, cooked from grain, and VB-009 (milling) is `ready` after it.

### VB-023: the one-person household in the heirs scenario
1. Olof, alone at B3, cannot till 3 fields in the sowing window, so he brings in no crop. With health (VB-050) he would now starve. Options: widen the sowing window, give one-person farms fewer fields, give B3 a farmhand, or accept it. **P:** give B3 a farmhand in the scenario: a bachelor farmer of 47 would have kept a servant.
   **A (Kim, 30 Oct):** a farmer prioritises sowing over tilling: a tilled field is sown before the next field is tilled. VB-023 is rewritten as that rule, for every farm, and is `ready`.

### VB-024: wood supply
1. A commons wood tile is felled to meadow in about 1.5 years. The task only reports numbers first. **P:** set it `ready` as a report-only task.
   **A (Kim, 30 Oct):** accepted; `ready`.

### VB-025: browser smoke test (also unblocks VB-053)
1. May the project add `playwright` and `pixi.js` (served locally instead of the CDN) as dev dependencies? Chromium is already installed in the cloud sessions. **P:** yes; run it in `npm run verify` only.
   **A (Kim, 30 Oct):** accepted; VB-025 is `ready`.

### VB-026: farm names in big villages (new farmsteads need names too)
1. Farms beyond the direction names: numbers (today), names of owners or families, or landmarks. **P:** landmarks from the surroundings, as lone farms already get (Backa, Strand, Lunden, Myra, Ängen), then Nygården for a newly built farm, and numbers only as a last resort.
   **A (Kim, 30 Oct):** a name generation system with many generators for the different entities; in the long run cultures prefer different kinds of generators. For now, landmarks and owner names are two generators that combine with the compass-direction one. VB-026 is rewritten and `ready`.

### VB-036: relationships and courting
1. When do pawns court? **P:** unmarried adults (men 20+, women 18+) with a strong tie (time together at work, the well and the green) may start courting at any time of year; courting lasts a season or more and can end.
   **A (Kim, 30 Oct):** courting may start from 16; marriage stays at 18/20. A system for pawn interactions comes first, in its own arch (VB-059).
2. Is a courting couple's marriage still gated by a place to live and the marriage limit? **P:** yes, both; courting couples wait for a place (claims, new plots, inheritance).
   **A (Kim, 30 Oct):** accepted.
3. Births outside marriage: how often? **P:** a small chance per day while courting, about 5% of births at the start; the couple marries within the year in most cases (about 3 in 4) if they can.
   **A (Kim, 30 Oct):** accepted.
4. Who believes who is the father? **P:** the true father is recorded; when the mother is courting more than one man, or married to another, the believed father is her husband, or the man she is seen with most.
   **A (Kim, 30 Oct):** always the true father, for now.
5. Does hunger stop courting, or only marriage? **P:** only marriage, as today (hunger ≥ 0.5).
   **A (Kim, 30 Oct):** accepted. VB-036 now waits on VB-059.

### VB-059: pawn interactions (new; courting waits on it)
1. What kinds of interaction come first? **P:** talk (builds a tie), help (a gift of food or work, VB-039), quarrel (lowers a tie), court (VB-036); later trade and persuasion.
   **A (Kim, 30 Oct):** talk only, for the first version.
2. What does a relationship between two pawns hold? **P:** the existing tie weight (familiarity), plus an opinion from −1 to 1 (liking), and a courting flag; kin links stay in the family records.
   **A (Kim, 30 Oct):** accepted.
3. When do interactions happen? **P:** when two pawns meet (as `noteContacts` finds them: working near each other, at the well, on the green, at home), each pair at most once a game hour, with the kind drawn from their roles, ties and opinion.
   **A (Kim, 30 Oct):** accepted.
4. Are interactions visible? **P:** a short speech-bubble icon over the pair near the camera, and a line in each pawn's events for courting, help and quarrels; talk is not logged.
   **A (Kim, 30 Oct):** accepted; also, the pawn info screen shows active modifiers (e.g. mood +5, recently talked to a friend): new task VB-062.
5. Cost at 1,000 pawns: keep relationships only above a minimum tie (as ties today), check pairs by map bucket instead of all pairs. **P:** yes; a target of under 5 ms per game hour on a populous medium map.
   **A:** not asked; the proposal is used. VB-059 is done; VB-060 to VB-063 written.

### VB-039: food help from kin and the village
1. Each adult wants a buffer of 20–60 days of food before giving. **P:** yes, drawn per pawn; the holder's counts for the household.
   **A (Kim, 30 Oct):** accepted.
2. How is the village store filled? (a) a share of each harvest given to the village, (b) gifts from households above their buffer at the moving round, (c) only common fields, once they exist. **P:** (b) for now.
   **A (Kim, 30 Oct):** (b); a share of 25% of the surplus at each moving round. VB-039 is `ready`.
3. Is help a gift or a loan? **P:** a gift that raises the tie between the households (and so their influence on each other's customs); loans come with money and markets.
   **A (Kim, 30 Oct):** accepted.

### VB-041: claims, ownership and territory
1. Who may hold a claim: households and villages only, or pawns too (a pawn who wants to turn a commons tile into a field)? **P:** all three, as the design says.
   **A (Kim, 30 Oct):** accepted.
2. Do unrealised claims expire? **P:** yes, after 3 years without work on the tile.
   **A (Kim, 30 Oct):** after 3 idle years, decaying linearly; a claim can be renewed.
3. Two claims on one tile: who decides? **P:** the village meeting, by voice-weighted support; until then, the first claim wins.
   **A (Kim, 30 Oct):** a custom decides (a new custom dimension, drifting like the others); its options and default are a follow-up question below.
4. First version of the filters: which levels? **P:** household and village, with the selected entity highlighted; culture later.
   **A (Kim, 30 Oct):** accepted.
5. Adopt the proposed scope model (a level, the chosen entities and a dimension, over one membership graph) as the plan? **P:** yes.
   **A (Kim, 30 Oct):** yes.
6. Follow-up: the "Disputed claims" custom. **P:** options: the first claim stands (`first`); the strongest claim stands, the one most recently worked or renewed (`strongest`); kin of the tile's last owner first (`kin`); the meeting decides by voice-weighted support (`meeting`). Default `first`, malleability 0.7.
   **A (Kim, 30 Oct):** accepted. VB-041 is done; VB-042 to VB-045 are `ready`.

## Priority 3

### VB-047: animals and husbandry
1. The first wild grazer: roe deer, with elk later? **P:** roe deer.
   **A (Kim, 30 Oct):** roe deer.
2. The founders' livestock: **P:** per household 2 cows, a pair of oxen and 6 ewes, with hay for the first winter, as the design proposes.
   **A (Kim, 30 Oct):** some farms have animals, not all. At least one farm has a breeding male for cattle (recorded as a bull, since oxen are castrated) and at least one has a ram. Farms with sheep have 4 ewes. Open: how many farms keep each, and whether cattle farms keep a pair of oxen.
3. Food from animals, in rations: **P:** a cow in milk gives 0.5 rations a day in summer, part of it kept as butter for winter; a slaughtered cow 40 rations, a sheep 8.
   **A (Kim, 30 Oct):** accepted, but slaughter yields meat, which a household job processes into rations that can be stored; rations spoil after a year.
4. The byre: **P:** room for 6 cattle at first, enlarged later by a building job.
   **A (Kim, 30 Oct):** accepted.
5. The order of the implement tasks, listed in VB-047. **P:** as listed.
   **A (Kim, 30 Oct):** accepted. VB-047 next writes the animals implement tasks.

### VB-055: type checking
1. May the project add `typescript` (about 25 MB, dev only) to check the plain JavaScript with JSDoc types? **P:** yes, in `npm test`.
   **A (Kim, 30 Oct):** accepted; VB-055 is `ready`.
