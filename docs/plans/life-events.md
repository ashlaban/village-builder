# Life-event cards and the chronicle of the line (prototype, 5 December 2026; everything Proposed)

Item 7 of Kim's prototype list: event displays for significant life events, and a chronicle screen that follows the player's line.
Built on the event-screen design in PR #717 (docs/plans/decisions.md section 5: a card over the map, faces, a title, OK; the game
pauses for the line's own events, Decided) and on Kim's rule that the played pawn's death is a notice, not a choice (VB-2154).
Nothing here is decided.

Mock source: docs/mocks/life-events/ (run: node docs/mocks/life-events/mock.js OUTDIR docs/mocks/life-events/chronicle-seed7.json). Files (project files `life-events/`):
- `research-life-events-1100-1500.md`: the historical research (sub-agent, sources listed, uncertain points marked).
- `mocks/events-sheet.jpg`, `mocks/chronicle-sheet.jpg`, and each screen as a phone-size png.
- `model/line_model.py`: the abstract model (Python). `model/line_measure.js`: the same count in the real game's record.
  `model/output.txt`, `model/measure-7.txt`, `model/measure-42.txt`: the results.

## 1. What history says, in brief

- A life event was a **public change of rights** (to land, to a woman's guardianship, to an inheritance), made true by **witnesses
  and a feast**. The wedding was the biggest feast a household held (2 to 3 days). At the funeral ale (arvöl) the heir took the dead
  man's seat.
- What a peasant family ranked highest: **who holds the farm**, then marriages, then the death of the head, then disasters, and only
  then births (common, and half the children died before 10).
- Memory was **oral and tied to the farm**: about three generations were remembered, more only where a land right hung on it.
  Patronymics (Lars Björnsson) carried the father's name. Years were remembered by events ("the winter after the hunger year").
- Avoid: birthdays, parish registers, fixed peasant surnames, family diaries, runestones raised after about 1100.

## 2. The model and the game's own numbers

Events a played line meets, per 10 years of play (one game year is one real year). "Model" is the abstract model with historical
rates (a fresh couple at the start, kin may succeed). "Game" counts the record of two 30-year populous runs (small map), taking each
holder at the start as a played pawn and following its farm's succession.

| per 10 years | model (history) | game, seed 7 | game, seed 42 |
|---|---|---|---|
| births to the played pawn | 2.4 | 1.4 | 1.7 |
| children dying under 15 | 1.0 | 0.65 | 0.62 |
| children's marriages | (too few years in the model) | 1.3 | 1.4 |
| children moving out (own place, service, other) | (as above) | 2.0 | 1.3 |
| spouse dies | 0.31 | 0.26 | 0.24 |
| successions (the played pawn dies) | 0.41 | 0.33 | 0.31 |
| heir under 15 at succession | 0.2 | 0.06 | 0.05 |
| lines ended within 30 years | 15% | 8% | 6% |
| years with at least one line event | 33% | 41% | 40% |

Over 150 years the model's line ends in 52% of runs when kin may succeed and in 80% when only children may. The game already lets
siblings and their lines succeed (sim/heirranking), which is why its lines rarely end.

What it means for the screens:
- **A card is rare**: about 5 to 7 line events per 10 years, and most years have none. Pausing for each will not swamp play.
- **Events come in clusters**: a wedding and a move on the same day, a death, the funeral ale and the succession together. In seed 7
  the line's farm Gammelgården had three holders in two years (Lars dies year 14, his daughter Ingrid year 15, her son Hans holds at 13).
  Cards for one day should be merged into one.
- **The game already records the matter of the cards**: the wedding's guests and ale ("14 came; a barrel of ale poured"), the morning
  gift, the funeral ale and who came, the cause of death, moves with their reason. A first version needs no new simulation.
- The game is a little kinder than history: fewer births, fewer child deaths, longer tenures (about 30 years against 14 to 20).
  That is tuning, not part of this work.

## 3. The mocks (phone, drawn over the real page)

Life-event cards (`mocks/events-sheet.jpg`): one card shape for all, as PR #717 has it. A round kind icon on top, the faces, a short
title, the season and year, a row of icon chips with numbers (the farm, what was spent, the guests, standing), "▸" for the words, a
book button that opens the chronicle at this entry, and OK. A dashed chip is a mocked value.
- E1 birth: a small card, the child in the middle between its parents; place in line, household size, godparents (godparents do not
  exist in the game).
- E2 wedding, E2b with the words unfolded (who moves, the feast, the gifts, a line in the period's style).
- E3 a child moves out: from farm, arrow, to farm, what it took.
- E4 a death in the household: grey face, age in winters, cause, mood, funeral ale.
- E5 the played pawn's death: the notice as Kim decided (no pause, no choice) unfolded from the top bar, made richer: old face to new
  face, the farm, who stands next.

The chronicle (`mocks/chronicle-sheet.jpg`), with the names and years of seed 7's real line (faces are stand-ins):
- C1 ladder: the line's holders, newest at the foot, each with years, age in winters and icon counts (held the farm, children, died
  young, married, moved). The current holder unfolds into its events in order.
- C2 strip: one lane a life, green while holding the farm, events as ticks, hunger years marked on top (like the plan strip).
- C3 a tap on an entry: the words, and the entry as it would have been remembered (constructed wording).
- C4 idea: memory fades after three generations unless something keeps it (a stone at the green; the game has a `memorial` event).

## 4. Contrastive analysis

**History against the proposed screens.** History ranks land first and births last. PR #717 pauses for births and marriages but makes
the played pawn's death (the farm changing hands) only a notice. The screens invert history's order of weight. That is defensible for
play (a death the player cannot answer needs no pause), but it means the succession deserves the richest notice (E5) and the
chronicle should be organised by who held the farm (C1), not by births.

**Pausing card against alert.** The card has weight and makes the moment a story; it costs a tap and stops time. The alert keeps
flow, but a life event as an alert reads like the frost warning. With 5 to 7 line events per 10 years, the cost of cards is small;
the risk is clusters, which merging solves.

**Ladder against strip.** The ladder answers "who held the farm, and what came of each": compact, readable on a phone, scrolls by
generation, and matches how a family remembered. The strip answers "when, and what overlapped": it shows minors, short tenures and
hunger years, and matches the plan strip; but 50 years in 330 pixels is 6 pixels a year, and Lars's six weddings in years 1 to 2
become one blot. The ladder suits the main face; the strip suits a second face (the toggle in the mock's header).

**Complete record against fading memory.** The game's record keeps everything, which serves the player. Fading memory (C4) is
historically right and gives a reason for memorials and gifts to the church, but it hides what the player already lived through.
It fits only for generations from before the start, or as a later mechanic.

**The model against the game.** The game's line-event rates are within a factor of about 1.5 of the historical model in every
category, with fewer child deaths and longer heads' lives. Lines end far less often, because the game lets kin succeed.

## 5. Assumptions made (to work without stopping)

- "The line" is the played pawn and its succession; "the line's own events" are those of the played pawn, its spouse and its children.
- The event card follows PR #717 section 5 (not re-designed); the played pawn's death stays a notice.
- The chronicle is a panel for now; where it lives is a question below.
- Godparents, witnesses and feast sizes on the cards are mocked; the game has no godparents or witnesses.
- One game year is one real year for the rates (the life calendar is in years).

## 6. Questions for Kim

1. Births: is a birth a pausing card (as PR #717 lists it), or a small card that does not pause? Proposal: pause, but merge.
2. Merge the events of one day into one card (wedding and move; death, funeral ale and succession)? Proposal: yes.
3. The played pawn's death: make the notice richer as in E5 (old face to new face, the farm, who is next), still no pause? Proposal: yes.
4. Where does the chronicle live? Proposal: a face of the Dynasty tab (VB-2157) behind a book icon, opened also from each card's book
   button, and shown at the end of the line in place of today's end summary.
5. Ladder or strip? Proposal: ladder as the main face, strip as a toggle.
6. Fading memory (C4): drop it, or note it as a later idea for generations before the start? Proposal: note it as an idea only.
7. The remembered wording ("In the winter after Lars died, Ingrid sat in the high seat...") behind a tap: wanted? Proposal: yes, a
   tap away, never on the first view.
