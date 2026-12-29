# Moving out through Decisions (5 December 2026; Kim's answers below, the rest Proposed)

Thread "Let the player found new farms and villages". Kim, 5 Dec: the moving round goes; moving out is a chain of Decisions.
The Decision record, the Decisions screen, its alert and the event screen are the dynasty thread's (`docs/plans/decisions.md`,
branch claude/project-thread-1q5hq4); this plan adds three kinds to it and says where each job of today's round goes. Nothing
here is decided until Kim answers the questions at the end.

## What the round did (sim/round, autumn days 11 to 13, until December 2026)

| Job                                          | Today                                                                                                          | Moves to                                                                                                                                                                                   |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Matches                                      | Spokesmen's offers made through the year, answered at the round; the round also matches the unmatched by score | `ask` Decision; answered when asked, not at the round                                                                                                                                      |
| Marriage                                     | At the round, when both sides say yes and the couple has a home by the residence custom                        | `wed` Decision, open once betrothed and the home stands                                                                                                                                    |
| Handover, heirs                              | Read at the round                                                                                              | Unchanged (a death or a retirement, not a move)                                                                                                                                            |
| Empty farms, plots                           | Claims and the alderman's plots, at the round                                                                  | `move` way `farm` / `plot`; the asking stays the existing `ask` of land to the alderman                                                                                                    |
| New land                                     | Crowded villages' parties, staked at the round                                                                 | `move` way `land` (VB-696's call and VB-788's site among five, when the party is formed)                                                                                                   |
| Torp                                         | (new)                                                                                                          | the dynasty thread's `grant`, then `move` way `torp`                                                                                                                                       |
| Service                                      | Places offered and taken at the round                                                                          | `move` way `service`, the head's yes a prerequisite (Kim, 5 Dec)                                                                                                                           |
| Wages, rents, the keep, the store's quarters | Paid on the round's first day                                                                                  | The year's reckoning, held with each village's meeting (byastämma) on autumn day 10, in that village's step (Kim, 5 Dec)                                                                   |
| The mill                                     | Decided by the round when a village has 3 farms                                                                | A question put to the village's meeting, voted like a routine; the alderman founds it once the meeting has said yes and the stones and loads are ready (Kim, 5 Dec)                        |
| Kin pressure on the marriage limit           | End of a village's round step                                                                                  | Read at the village's meeting                                                                                                                                                              |
| A refused tenancy                            | The tenant household leaves at the round                                                                       | Notice at the reckoning; the tenant household leaves by a `move` Decision within the season, and a delay past it costs it opinion and goodwill with the owner and the village (Kim, 5 Dec) |

## Where each job went (built, 7 to 11 December 2026)

The round is gone (PRs #786, #787, #788, #794, #815, #821, #828). Each job is done when asked (Kim, 9 Dec), mostly on the pawn's own
asking day, once a season (sim/asking):

| Job                    | Now                                                                                                                                                                                |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Matches                | `ask` on the asking day, answered within 7 days (#753); wished matches and proposals the day they are made (#794)                                                                  |
| Marriage               | betrothal, then `wed` (#757, #765), its day named 3 days ahead (Kim, 28 Dec)                                                                                                                                                 |
| Handover               | offered when due, answered within its days (#788)                                                                                                                                  |
| Empty farms, plots     | asked on the asking day (#786); the move by `move` way `farm` / `plot` (#767, #775)                                                                                                |
| New land               | a waiting adult of a crowded village draws on its own asking day (#815; Kim, 10 Dec); `move` way `land` (#777)                                                                     |
| Torp                   | `grant`, then `move` way `torp` (#754, #778)                                                                                                                                       |
| Service                | places asked and offered when asked (#787); `move` way `service` (#776); unpaid servants leave the day it happens (#815)                                                           |
| Courting               | reviewed daily; a refused couple's leaver asks a place (#788)                                                                                                                      |
| Kin pressure           | on each person's own asking day; a wedding pulls back (#794; Kim, 9 Dec, not the village's meeting)                                                                                |
| Winter visits          | planned on each person's own autumn day (#794)                                                                                                                                     |
| Wages, rents, the mill | the year's reckoning at each village's meeting (step 1)                                                                                                                            |
| What is left           | the village year (autumn day ASK.day, 18:00: sim/round villageYear): wishes, who wants out, tenancies ended, cleared plots allotted afresh, the crowding read. It makes no offers. |

Not built: a refused tenancy still ends at the village year, its household leaving at once, not by a `move` Decision with notice and
a penalty for delay (Kim, 5 Dec). The debug button and the tests make everyone ask at once with `askAll`.

## The 30-year test for wants (11 December 2026)

Populous medium, seeds 3 and 11, 30 years, on main after the round was gone. Each year, every grown pawn of 18 to 39 who holds no
place (not a holder or a holder's spouse) was noted with its situation, and what it had done a year later: about 1,800
person-years, 1,075 pawns.

- **Nobody is stuck.** Not one of them went 8 years doing nothing. Each year 70% acted: married into a place, took a farm, plot or
  torp, went into service, or staked new land.
- **Like situations do choose differently.** Within one group (same sex, age band, heir or not, servant or not, crowded village or
  not), some act and some wait. An heir of 18 or 19 acts in 41 to 52% of years, a younger son in a crowded village in 64 to 77%, and an
  unmarried woman in 78 to 94%.
- **Ambition does not explain who acts.** In nearly every group, those who acted and those who waited have the same mean ambition
  (about 0.5 against 0.5). Their home's grain does not explain it either, except at 20 to 24, where the poorer act more. Within a
  group, what decides is timing: whose asking day comes when a partner, a place or a plot is free.

So no "wants" are needed for anyone to find a place. But the panel cannot explain why one pawn waited and its like did not: the
reason is the timing, which the panel does not show. If a choice should read from character, ambition would have to weigh more in
the asking (today it weighs only in the draw to leave for new land). That is a question for Kim, not built.

## The three kinds

- **`ask` "Ask for the hand"**: who: a pawn's spokesman (its head, or itself where the custom lets it). Options: the
  unmarried within reach, best first. Prerequisites: kin within the custom's limit (position), the asked side's head and the
  asked pawn say yes (social), the asker is fed (material). Take: an offer of basis `match`, answered within a few days by
  the other side's head and the asked pawn, each by its judgement or as the player. A yes betroths; a no is a life event too.
- **`wed` "Marry and move"**: who: one of a betrothed pair. Prerequisites: betrothed (social), a home by the residence
  custom: the heir's farm, a farm, plot or torp granted to them, or an empty farm restored (place); food for the move
  (material). Take: the marriage, and the move to the home as one journey. Event screen.
- **`move` "Move to …"**, ways `torp` | `plot` | `farm` | `service` | `land`: who: a grown pawn without a holding.
  Prerequisites by way: a granted torp, an allotted plot, a claimed and restored empty farm, a place offered by a short head,
  a staked and roofed site; always the head's yes for a member (Kim, 5 Dec) and the pawn's own. Take: `move` (VB-822, the
  existing act), its reason kept. Event screen.

An unplayed pawn takes a Decision when its weighing passes the kind's threshold at its review (the dynasty thread's `weigh`),
read from what it has: traits (ambition), hunger, ties, age and place in the line. No "wants" yet (Kim, 5 Dec): a 30-year
populous run tests whether choices vary in like situations and can be explained from what the panel shows.

## Order of work (each a PR)

1. The year's reckoning split from the round and held at each village's meeting (autumn day 10); the mill a meeting question. Play changes a little (a day earlier, the mill by vote): measured before and after.
2. `ask` and `wed`: offers answered when asked; marriage at the `wed` Decision. Measure marriages, age at marriage and
   population, populous seeds 3, 7, 11, 30 years, before and after.
3. `move` ways `farm`, `plot`, `service`; then `land` (with VB-696, VB-788) and `torp` (with the torp mechanics).
4. The round's last jobs gone; the 30-year test for wants.

## Kim's answers (5 December)

1. An ask is answered within about 7 days, at any time of year: yes.
2. The heir's own farm counts as the couple's home: yes.
3. Moves in any season, unplayed pawns preferring the weeks after the harvest: agreed.
4. "The year's reckoning": ok; one day, with each village's meeting (byastämma). The mill is the meeting's decision. A refused tenancy leaves by a `move` Decision, with penalties if delayed. Explainer: https://claude.ai/artifact/KPXHi3dRpey6FY5VMbet5a

## Questions asked (answered above)

1. When is an ask answered: within about 7 days of asking, at any time of year? (Proposed: yes.)
2. Does the heir's own farm count as the couple's home, so an heir can marry at once? (Proposed: yes.)
3. May moves happen in any season, or after the harvest only, as the historical moving days were in autumn? (Proposed: any
   season, with unplayed pawns preferring the weeks after the harvest.)
4. Wages, rents and the like stay on autumn day 11 as the year's reckoning, no longer called the moving round. (Proposed: yes.)
