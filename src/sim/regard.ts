// @sys sim/regard [kernel]: how much a person counts, task by task: its standing now and, by the task's own weight, its renown
import type { Pawn, Village } from '../types.ts';
// @asks village.standing, village.renown: a village's, reckoned by sim/villagename, which loads after most who ask
// @asks pawn.standing, pawn.renown: the read side of sim/society, which reckons both and loads after most who ask
// @tunable RENOWN: how much a person's renown (sim/society, the long term) counts beside its standing (the short term), for each task that weighs
// people (Kim, 26 Dec 2026: "most places where standing is used today should use standing + renown", each with its own weight). 1 where
// nothing speaks for another; the weights Proposed, no source:
//   meeting   a voice on a custom               dispute  a voice on a claim
//   talk      how far one's company sways one   adviser  the word of one retired, against its village's mean
//   rite      who leads it (times piety)        rally    who takes up a cause first
//   place     a head's place among the farms    stranger what one thinks of a villager one has no tie to
//   afar      the same of another village's: the whole is halved there (SOCIAL.standing.far), and renown travels, so it counts in full
//   alderman  a choice of who serves now, so half; the more so as he who sits should not sit by his name alone
//   stone     who is remembered (sim/memorial), a matter of the whole life, so double
const RENOWN = Object.freeze({
  meeting: 1,
  dispute: 1,
  talk: 1,
  adviser: 1,
  rite: 1,
  rally: 1,
  place: 1,
  stranger: 1,
  afar: 2,
  alderman: 0.5,
  stone: 2,
});
type Task = keyof typeof RENOWN;
// @tunable LEGACY: how much the legacy of a person's dynasty (sim/dynasty) counts besides, for the tasks it counts in at all (Kim, 26 Dec 2026): what one
// thinks of a stranger, in full from afar as renown does; the choice of an alderman at zero for now, so that no office runs in a family; and match,
// what the head of one house thinks of the other's in a match (sim/matching), on top of its opinion. The weights Proposed.
const LEGACY = Object.freeze({ stranger: 0.5, afar: 1, alderman: 0, match: 0.2 });
// What pawn p counts for in a task: its standing, and its renown by the task's weight (none while it is a child).
const regard = (p: Pawn, task: Task) => p.standing + RENOWN[task] * (p.renown ?? 0);
// @tunable VILLAGE_NAME: how much the name of a person's village counts for what a stranger of another village thinks of it, beside the person's own (Kim, 27
// Dec 2026: people of a respected village are better received elsewhere); it is halved there with the rest (SOCIAL.standing.far). Proposed.
const VILLAGE_NAME = { afar: 1 };
// What village v counts for among the others: its standing and its renown, never under 0 (a poor name shuts no door).
const villageRegard = (v: Village) => Math.max(0, (v.standing ?? 0) + (v.renown ?? 0));
export { RENOWN, LEGACY, VILLAGE_NAME, regard, villageRegard };
