# Decisions: the record, the screen, the alert and the event screen (5 December 2026; Proposed unless marked Decided)

Kim, 5 Dec 01:09 (thread "Let the player found new farms and villages"): Decisions and Ambitions are separate things, an Ambition
can tie into a Decision's prerequisites; moving is a Decision; Decisions get a screen to explore them and an alert when one becomes
available; a life event gets an event screen. This revises `docs/plans/VB-2159.md` sections 3, 6 and 8. Everything here is Proposed.
Split agreed between the two threads: this one owns the Decision record and verb, the screen, the alert, the event screen and how a
head not played decides; the new-farms thread owns the kinds of the marriage and move chain (`ask`, `wed`, `move`) and the torp.
Wants are held (Kim, 5 Dec 01:13: start without; a 30-year run after the chain decides whether they are needed).

## 1. A Decision apart from an Ambition

- **A Decision** is a weighty act with prerequisites. It is offered when every prerequisite holds and is never taken by itself: the
  player chooses; a pawn or head not played decides by its judgement. It needs no Ambition behind it.
- **An Ambition** is a long goal at the fourth rung (unchanged). Its steps make a Decision's prerequisites true (timber stacked, the
  alderman's goodwill banked, the cottage roofed). "A farm for my second son" works towards the Decision "Grant the farm".
- What a Decision is offered to is read, not stored: the kinds' checks over the pawn's position, now. Only `seen` (when the player was
  first told it is open) is kept, for the alert.

## 2. The record

```ts
type DecisionKind = {
  key: string;                    // 'grant' | 'endow' | 'setUp' (this plan); 'ask' | 'wed' | 'move' (the new-farms thread)
  label: string; icon: string;    // "Grant the farm", the icon the screen and the alert show
  who(st, pawn): boolean;         // position only: a head, the one to marry, a grown member
  options(st, pawn): Args[];      // what it may be taken for now (which son, which farm, which way)
  prereqs(st, pawn, args): Prereq[];   // VB-2159's Prereq: sort material | place | social | position, have/need, met
  preview(st, pawn, args): Preview;    // what a yes would bring, as the taker reckons it (Sim.offerPreview's way)
  weigh(st, pawn, args): number;  // the judgement of a pawn not played; takes it at its review past DECIDE[key].take
  take(st, pawn, args): true | string; // the verb, through Sim.command; its check is the prerequisites
  event: (st, rec) => LifeEvent;  // the event screen's content when taken, and when answered
};
```

One registry, `sim/decisions` is taken (the meeting's procedure), so `sim/choices`. A kind is declared by the module whose state it
changes, as makings and Ambitions are.

## 3. The Decisions screen

Reached from a button in the top bar with the number open now, and from the alert. One list for the played pawn (and, as head, its
household's), in three bands:

- **Ready**: every prerequisite met. Its icon, its label ("Marry and move: Karin, to Erikstorp"), and Decide.
- **Close**: most met. The row of prerequisite icons, met ones filled, unmet ones hollow, each a tap from its words ("the cottage
  roofed: 40 of 120 hours"), and the Ambition that works towards it, if any.
- **Later**: who-checks pass but little is met; folded.

Tapping a row opens its detail: the preview (who moves where, the farms after, the food, as the offer preview draws today) and
Decide / Not now. Icons first, words a tap away (Kim, 27 Nov).

A fourth band, **Any time** (VB-2251), folded at the foot, holds the standing kinds (`standing`): Decisions open with no occasion of their
own, such as naming the heir. They are neither counted on the button nor told by an alert. The Dynasty tab opens the list at their row.

## 4. The alert

An info alert (level 0, page/ui2alerts) when a Decision first becomes ready: "Ready: marry and move". Its fix opens the screen at that
row. It stays while the Decision is ready and not seen; once seen it leaves the bar but the screen keeps it.
Kim, 10 Dec, Decided: one alert per ready Decision, in the left column; its Open opens the list at its row; "seen" is opening the
Decisions list, which clears them all at one look; a ready Decision does not pause the game; a Decision that lapses (a portion) turns
its alert into a warning in its last 3 game days (ALERT_LAPSE_DAYS; the kind's `lapses`).

A kind's preview, what a yes would bring, is data, never words (Kim, 10 Dec: the presentation may change completely): a list of
effects (`granted`, `given`, `counted`; sim/choices Effect) that the page puts into words and icons (page/ui2dec decEffect).

## 5. The event screen

When a Decision is taken or answered, and for the line's own life events (a marriage, a move, a farm granted or inherited, a child born to the
played pawn), a card over the map: the people's portraits, a title ("Per and Karin are married"), two or three lines of what changed
(who moved where, the farm, the start in life), and OK. The record keeps it; the Dynasty tab lists the line's events. When the played
pawn dies, the death card and the succession notice both show, stacked one on the other, and the game pauses (Kim, 5 Dec,
replacing the notice alone of 4 Dec).
Kim, 5 Dec (in the life-events prototype thread, PR #725, `docs/future/life-events`): a birth pauses; events of the same day merge
into one card; a death of anyone in the player's household pauses; every event kind has
a setting to turn it off; and every event also shows as an alert, a badge at the edge of the screen. Decided.
Some Decisions are answered by another household: `ask` issues an offer (sim/offers, basis match) to the other head, and the
betrothal holds only when that head and the pawn both say yes, by their own rules or as the player. The event screen fires on the
answer as well as on the take; a refusal is a life event too. `wed` and `move` complete at take, apart from the journey.


Kim, 11 Dec, Decided: a Decision the played pawn takes shows a card that pauses (page/ui2life kind `decision`). The old toasts' news
(VB-2190: what sim/notable marks notable to the played pawn) are info badges alone in the alert column, the same kind in one village on
one day sharing one badge ("2 deaths in Ulsäter"); Options turns them off as "Kin and village news". The ready alerts are one a kind of
Decision, with a count where a kind is ready for several.
## 6. A pawn not played

At its season review a head (or, for its own Decisions, any grown pawn) reads its ready Decisions and takes those whose weigh passes
`DECIDE[key].take`. Same verb, same check, same event in the record (Every act is a pawn's).

## 7. Kim's answers (5 Dec, 03:30 Stockholm)

1. **Where the screen lives** (Kim, 6 Dec, Decided): in a column at the **left edge**, a proper alert component. At its head a single
   Decisions button, always shown, that unfolds the Decisions list beside it. Below it, an inverted stack of the alerts that come and
   go (newest nearest the button); an empty stack means all is well. The alerts leave the top bar's band for this column. How long an
   alert stays: open (game days are too short at high speed, two seasons too long at normal speed). Mock D (`d1`-`d3`).
   Kim, 6 Dec 19:17: the top bar's middle band goes: the season's information merges into an extended calendar button, the alerts move
   to the column, and so the Decisions button needs a new home (mock E: E1 in the top row beside the calendar, E2 at the bottom centre).
   Kim, 19:18: when there are many alerts they overlap, compressing the queue (E3). More than four are many, also on a screen with room for them whole: they overlap into the height of four, by no less than 24 px a step while there is room (Claude's numbers, 1 Jan). Where Decisions goes: **E1**, a button in the top row right after the calendar, with the count (Kim, 19:21, Decided).
   Kim, 20:16, Decided: an event stays **5 real minutes** of running play to begin with (a tuning value), or until dismissed; the
   column is an inverted stack sorted problem, warning, info from the foot up, so problems are always seen first at the foot; within a
   level the newest is nearest the foot (as the life-event badges, PR #736); the life badges fold into this one column. One stack, every entry behaving the same; problems stand out by their place and styling only (Kim, 20:19). Built by
   VB-2175 (the season into the calendar), VB-2176 (the column), VB-2177 (the Decisions button and list).
   Earlier, before this: Kim asked for three mocks: A, a top-bar button with the count, the list unfolding under the
   bar; B, a tab of the pawn panel, the count on the portrait; C, a signpost pin on the household's home on the map, the list
   anchored over it. `docs/mocks/decisions/` (the sheet and the script that draws them over the real page).
2. **The event screen pauses the game** for the line's own events only; everything else stays an alert. Decided.
3. **Decisions that are close show too**, as the Close band, so the player can plan towards one; Later folded. Decided.
