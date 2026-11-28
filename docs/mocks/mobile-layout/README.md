# Mobile layout for the farmer: checkpoint, 28 November 2026

A mock, not game code: a phone-size layout for the played head of a farm household. Kim called this state "a checkpoint from
which several interesting directions might be explored". It's not finished, and it was drawn without reference to design.md.

Screens: `img/` (390 × 844, phone). Source: `mock.html`, where the state is the URL's hash (`mock.html#calendar-tap`). The
background is real game terrain (seed 7, tiny, year 1, Sandsta), rendered by `bgshot.js`, a copy of `tools/shot.js` at phone
size with the page's own UI hidden. The icons are the game's own line set (page/icons, page/kindicons, page/goodicons), inlined
when the mock was made. A few, such as season, save and gear, were drawn for the mock. `node docs/mocks/mobile-layout/render.js OUTDIR`
renders the screens again.

## Kim's principles (given for this mock)
- Icons before text.
- Actions show their prerequisites and their outcome as icons.
- Explanatory text is at least one tap away.
- Every icon can be tapped to reveal more.

## Kim's base layout
- Calendar button at top left. Main menu at top right. An unfolding speed menu next to the menu.
- An unfolding mode selector at bottom left. An unfolding presentation mode selector at bottom right.

## Kim's decisions along the way
- **The calendar is not the plan.** The calendar shows the year and its seasons, mainly when to sow and when to harvest
  (`02-calendar`). Plan mode shows the plan.
- **Plan mode has two submodes:** crop planning and animal planning (`05-plan-crops`, `06-plan-animals`). A toggle next to the
  mode button switches between them.
- **A tap in the calendar unfolds a small panel right at the tap point.** It shows only what the bar doesn't already show (`03-calendar-tap`).
  Text goes behind its **i** (`04-calendar-info`).

## What the mock shows (drawn, not decided)
- Calendar: 12 game weeks (4 seasons × 3) across the top, a row for each crop and one for frost. Green means sow, a line means
  growing, gold means harvest, and blue means frost (hatched when frost is a risk). A line marks today.
- Crop planning: a badge on each of the household's fields with its crop. A palette shows each crop with its number of fields.
  The seed needed is set against what's in the barn, with any shortage in red.
- Animal planning: a row per herd across the year (pasture or byre, births, shearing, slaughter), how many you have now and how many
  you keep, and the winter hay needed against what's in the barn.
- A tapped tile in Plan (`07`, `08`): each action on it as needs → gives, with the missing input in red. Tapping that input shows
  the shortfall and the action that would cover it.
- Speed, menu, mode and presentation unfolded (`09` to `12`).

## Open questions and directions
- Modes assumed: Me (steer my own pawn), Plan, Build, Look. Not confirmed.
- Presentation modes assumed to be map lenses (Plain, Land, Fertility, Woodland, Grazing, Paths). Not confirmed.
- Where do the day-by-day tasks and the every-day chores (standing orders with priorities) live now that Plan is split into crops and animals?
- Does the calendar list only the crops the household grows, or every crop it could grow? Does it hold anything other than
  crops, such as fishing, slaughter or the levy?
- Does Plan open on crops, or on whichever submode was used last?
- The crop windows, yields and frost weeks in the mock are placeholders, not the game's numbers.
