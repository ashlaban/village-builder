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

## Priority 3

### VB-2234: a let field goes to a household that wants it, and a tenant may give it back
1. A household that gives up a spare field lets it to the villager with most hands to spare, whether or not that head wants more land, and a tenant cannot give a field back. Heads want 2.2 fields and farm 3.6 (four islands, 10 years, 22 December). Should a field be let only to a household whose head wants another, and go back to the village when none does? **P:** yes.
2. May a tenant give a field back before its 6 years are out? **P:** yes, after a harvest, with the year's rent paid.
