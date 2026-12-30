<!-- design.md, section 10: read with the rest by  node tools/doc.js design.md "Customs and culture"  (the core and docs/design/ are one document) -->
<script defer src="../design-page.js"></script>
[Design index](../../design.md#sections-2-to-17) · ← [9. Exchange, goodwill and obligations](09-exchange-goodwill-and-obligations.md) · [11. Settlements, towns and regions](11-settlements-towns-and-regions.md) →

## 10. Customs and culture

One culture holds a single set of customs with a default when generated; members' attitudes drift every game week, villages change their practice only at a yearly meeting, and remote villages can drift off into new cultures. (Decided)

Customs are grounded in history, and a custom's default leans to gameplay where the two part. New customs may be added freely for now; Kim will later review them for a smaller set with the same effects. (Decided, 12 Nov)

&#91;embedded content: customs cycle · daily drift, yearly round\]

Daily contact moves attitudes; only the yearly round turns them into practice, customs and splits, and its moves, like marriages from courting, change who meets whom.

### Two layers

- **Attitudes, per pawn:** a preference over each custom's options, updated every game week (4 game days). Decided (Kim, 10 Dec: the game week).
- **Custom in force, per settlement:** a village applies the culture's custom unless its own practice differs. Practice changes only at the yearly village meeting (*bystämma*) after harvest. Decided.
- **The culture's customs** change only at the yearly reckoning after all meetings. Decided.
- **Every system reads customs** rather than hard-coded rules: succession, marriage, claims, who may speak. Agreed.

### Custom dimensions

Gender eligibility, number of heirs, timing of succession and claims on empty farms are customs (Decided). The default “Old Nordic” positions are the starting culture (Decided, Kim, 7 Dec; later a pool of starting cultures to choose from). Malleability (1 = easiest to change) is a starting value, tuned in `docs/tuning.md`, Starting values from the design. Who makes a match (Proposed, VB-826) follows Disputed claims; the three customs of the animals (Decided, 16 Nov) are its last rows; their options are told in Goods, production and animals, Customs of the animals.

| Custom | Options | Default | Malleability |
| --- | --- | --- | --- |
| Claims on empty farms | Kin of the old family first (*bördsrätt*); villagers first; anyone; the meeting assigns | Kin first | 1.0 |
| Cleared land belongs to | The village allots it; whoever worked most; whoever it was cleared for | The village | 0.9 |
| When the heir takes over | At the holder's death; when the heir marries, parents retiring on the farm; when the holder turns 60 | When the heir marries | 0.8 |
| A daughter's share | Equal to a son's; half a son's (*systerlott*) | Half | 0.65 |
| How many heirs | One heir takes all; one heir buys out the rest; land split between heirs | Buys out the rest | 0.55 |
| When a child's lot is paid (`lotPaid`; Kim, 8 Dec) | At the parents' death (nothing given as a child leaves); part as the child leaves (a dowry, a portion, a torp: an advance on the lot), the rest at the death; in full as the child leaves (paid out, no part in the division) | Part as the child leaves | 0.5 |
| The widow | Keeps the farm for life; keeps a right to her keep; inherits outright | For life | 0.45 |
| Who can inherit | Sons only; sons first; any child; daughters first | Sons first | 0.35 |
| A member's own making (`memberMaking`; 25 Nov, Proposed: section 7, Aims and personal goods) | The maker keeps it; the household takes a share (a quarter); the household takes all until the member marries or leaves | The maker keeps it | 0.7 (Proposed) |
| A person's goods at death (`personalEstate`; 25 Nov, Proposed) | The spouse, the children, the household, kin, the village (one value for now) | That order | none until a second value |
| Who speaks at the meeting | Landholders; all household heads; all adults | Landholders | 0.3 |
| Which child inherits | The eldest; the youngest; chosen by the parent | The eldest | 0.25 |
| Where a married couple lives | With whoever holds land; at the husband's home; at the wife's home | With the land | 0.2 |
| Closest kin who may marry | Third cousins or further; second cousins or further; first cousins or further; uncle–niece or further (civil degree 8, 6, 4 or 3 and up; siblings never) | Second cousins or further | 0.12 |
| Kin by marriage who may marry (`affinity`) | None within the fourth degree of affinity; none in the direct line (step-parent, parent-in-law); no bar | None in the direct line (Built) | 0.12 |
| What the alderman is kept with (`keep`; VB-463) | Days of work; a share of the surplus; nothing (Inheritance, expansion and other bodies, The alderman's keep) | Days of work (Built) | 0.4 |
| What the alderman holds (20 Dec, Kim) | Directly, the village as his holding; indirectly, the village as his sway (Land and ecology, The player's domain) | Indirectly (Proposed) | none until it acts in play |
| Passage over standing hay (`passage`; VB-816) | Anyone may cross a meadow; a meadow in grass is crossed only along its ways (fields in crop are never crossed) | Anyone may cross (Built) | 0.5 |
| Heir to their own parents' farm | Steps behind other relatives, so farms are not combined; keeps their place, so farms may be combined | Steps behind (Decided, Kim, 7 Dec) | 0.6 |
| Who eats first when food is short | Equal shares; children first; those who work first | Equal shares (Decided, Kim, 7 Dec) | 0.5 |
| Children born outside marriage | Inherit like other children; inherit after children born in marriage; do not inherit | After children born in marriage (Decided, Kim, 7 Dec) | 0.5 |
| Disputed claims | The first claim stands; the strongest claim stands (the one most recently worked or renewed); kin of the tile's last owner first; the meeting decides by voice-weighted support | The first claim stands (Decided, Kim, 7 Dec) | 0.7 |
| Who makes a match | The heads (a spokesman asks whatever the member's wish or courtship; a member's no costs the head's opinion twice over); the heads, with the couple's consent; the couple (each speaks for itself, and a woman asks from the first asking day) | The heads, with consent (Proposed, VB-826, 19 Nov) | 0.4 (Proposed) |
| Grazing on the commons | By land share; open to all; the meeting allots (once there is an alderman) | By land share (Decided, 16 Nov) | 0.4 (Proposed) |
| Stocking for winter | To the hay; keep the herd | To the hay (Decided, 16 Nov) | 0.6 (Proposed) |
| Herding | Each farm its own; by turns for the village (*byahjord*) | Each farm its own (Decided, 16 Nov) | 0.3 (Proposed) |

### How attitudes move (Built; Kim, 7 Dec)

- **Anchored social influence:** a pull towards the weighted average of one's contacts, anchored to what was learned young (Friedkin and Johnsen 1990).
- **Contacts:** weighted by time together at work, in the household and at the well or green, plus kin; ties fade with a half-life of about a year.
- **Standing:** landholders and elders weigh more (Boyd and Richerson 1985; Henrich and Gil-White 2001); traits later.
- **Self-interest:** a pull towards options that would help one's position, such as a landless daughter towards equal shares, or parents of young children towards feeding children first when food is short.
- **Scarcity:** when adults cannot find a spouse the marriage limit allows, attitudes shift towards letting closer kin marry; siblings never. When allowed spouses are plentiful, attitudes drift slowly back towards a stricter limit (Decided).
- **Upbringing:** children start from their parents and the village norm (Cavalli-Sforza and Feldman 1981).
- **Norm entrepreneurs:** now and then an adult takes up a cause for 5–15 years, usually one already in the air locally. Added in calibration.
- **Persuasion:** advocates pull directly on their contacts, in proportion to their share of each contact's ties. Added in calibration.
- **Advocacy input:** one slot used by entrepreneurs, events and influential pawns, and by any later player role.
- **Legible customs:** each change in the meeting log shows the support for the old and new option and the margin needed, and customs within 5% of changing are noted; the pawn panel shows where a pawn leans and the cause it argues for; a cause taken up and a change of practice are announced (backlog VB-082; Agreed, 30 Oct).

### Meetings, culture and splits

- **Village meeting:** practice moves from one option to another only if voice-weighted support beats it by a margin, about 25%. The margin grows with the village's tie to the centre and below 10 voices; returning to the culture's custom is easier. Agreed.
- **A village's meeting** (Decided, 10 Nov; Kim, code review). Every village meets on autumn day 10, as today, each in its own six-minute step from noon, in the order of village id, a village of two households or more: a village of one household holds no meeting, and its head decides alone what a meeting would, such as which gathering to go to (Decided, Kim, 10 Dec). In its step: the interests of its people, its tie to the centre, the causes its adults take up, and its meeting. The culture's reckoning follows once all its villages have met, and then the land meeting, which settles outland between villages (backlog VB-278; the first village turns by the year: Decided, Kim, 10 Nov; built by VB-280, 16 Nov).
- **Culture reckoning:** support across settlements, weighted by size, tie and centrality. The margin grows with roughly the square root of the culture's size, with extra inertia below 40 people. Agreed.
- **Tie to the centre:** travel distance, with sea crossings costing more, plus living kin across the gap. Distant villages drift more easily. Decided (principle), Agreed (measure).
- **Fission:** automatic when a weakly tied settlement stays far from the culture's customs for 3 years; hard customs count most. The same split function can be called by events later. Decided.
- **Cities:** will count more at the reckoning and change faster, through more contacts and newcomers. Decided (principle).
- **The gathering:** like-minded villages near each other meet once a year, and meeting draws their customs together (Settlements, The gathering). Decided, 10 Nov (the purpose); how it joins the reckoning and the tie to the centre is Proposed there.

### Pace

All customs change on the scale of generations; concentrated effort can do it within one; villages are stable and larger cultures slower (Decided). Current calibration, one generation taken as 30 years:

| Test | Easiest custom | Middle | Hardest |
| --- | --- | --- | --- |
| Natural drift, 300 people | About 3 generations | 4.6–5.7 generations | None within 200 years |
| A coalition with 20% of the voice | 1.1 generations | 1.4–1.7 generations | 2.1 generations |

A village with a 10% tie forms local practice after about 1.5 generations, against 2.1 for a 60% tie. Cultures of 100, 300 and 1,000 people first change in about 2.2, 2.8 and over 6.7 generations.

### Practice, norm and doctrine (to be written with slices 4, 5 and 8; slice 5's practices Proposed, 11 November)

| Aspect | Design | Status |
| --- | --- | --- |
| Kinds of custom | Practice (a shared rule with options: today's customs), norm (a usual quantity learned from what people do, such as what a cow is worth), doctrine (an institution's rule on the keys it claims), and each culture's distribution of personal values (A culture's values, below) | Proposed (target-v2, section 4.4) |
| Who holds values | Individuals, institutions (the Church) and social bodies (a village, a city, a court) | Decided, 3 Nov (Kim's description) |
| Doctrine against practice | A resolver tips practice to doctrine at some point; while a key is contested, attitudes change fast, and a splinter faction of the Church may form | Decided, 3 Nov |
| New customs | About ten new practices and four norms arrive with the slices that need them, each read through one door | Proposed (target-v2, section 4.4) |
| Slice 5's practices | Five, in the table below, read through the customs in force like today's 14; each joins the meeting's votes, the drift of attitudes and the culture's reckoning as they are, and each pulls on self-interest as Debtors' politics says (Exchange, Loans, obligations and cases). Usury as a doctrine waits for an established Church (slice 8), which may claim the key "Loans of grain are repaid" | Proposed, 11 Nov (VB-184) |

| Rules of a culture | A lighter kind beside the voted practices: a rule the whole culture holds, with its options and the one every culture starts with, not voted on at a meeting and not drifting; a culture that splits off keeps its parent's. The first is what follows a meeting that does not decide (Work, Village routines). The animals add two, hunting (free) and how hay from common meadows is shared (by work), each to become a voted practice once villages have reason to differ (Animals, Customs of the animals). Slice 9 adds one, the rite's days: each village its own (the one every culture starts with), or the same days everywhere. It is a rule of the culture and not a voted practice because nothing yet gives a pawn a stake in it; the days themselves are each village's own, so villages differ under it from the start (16 Nov, VB-775) | Decided, 10 Nov (the first); Decided, 16 Nov (the animals' two); the rite's days Proposed, 16 Nov (VB-189) |

Slice 5's practices (Proposed, 11 November 2026; VB-184; the first four Built, Kim, 7 Dec), with default and malleability as the custom dimensions give them:

| Practice | Options | Default | Malleability |
| --- | --- | --- | --- |
| Debts are paid with | Labour; labour, then land; land | Labour, then land | 0.5 |
| Loans of grain are repaid | With a quarter more; as lent | With a quarter more | 0.4 |
| Who judges a case | The meeting's voices; the alderman | The meeting's voices | 0.3 |
| One's own cause | The parties stand aside; the parties vote | The parties stand aside | 0.35 |
| How the alderman is chosen | Elected by the meeting for a term of six years; elected for life; by turns among the farms; the heir follows | Elected for a term (Kim, 25 Dec) | 0.3 |

### A culture's values (slice 7, 15 November)

The fourth kind of custom (Practice, norm and doctrine): what a culture's people hold dear, as the distribution of the four value
traits (People, Traits, talk and stories). Proposed by slice 7's plan (VB-186) on Kim's decision of 3 November that personal values
are traits and each culture gives their distribution.

| Aspect | Design | Status |
| --- | --- | --- |
| What a culture holds | A mean for each of generosity, piety, ambition and honour; the spread is the reference's, 0.15, for every culture. Old Nordic starts at 0.5 for all but honour, 0.6: a culture of one's word and one's name | Proposed, 15 Nov |
| What it does | It is the mean a child's values are drawn toward when they set at 15 (How a trait is passed on), and the distribution a founder or a placed pawn draws from. It scales how a discovered lie is judged (its mean honour, 0.5 to 1.5 times the counter-story). Nothing else reads it: a culture's values act through its people | Proposed, 15 Nov |
| How it moves | It is never set: at the culture's yearly reckoning it becomes the mean of its living adults' values, so it follows who lives, marries, leaves and raises children. No pull holds it to where it began; with a few hundred adults it wanders about 0.01 a generation by chance alone, and further only where a value changes who survives or who has children | Proposed, 15 Nov |
| A split | A culture that splits off (Meetings, culture and splits) takes the mean of its own adults at once, so two villages that differed in values before the split differ as cultures after it | Proposed, 15 Nov |
| Values and customs | Values do not vote: a practice changes by attitudes, as before. They move attitudes only through the rules of the traits (openness and piety on how fast and how far a pawn's attitudes move), and they join chemistry, so people of like values befriend each other | Proposed, 15 Nov |
| Watched | The wrap-up (VB-063) reports each culture's four means over 150 years, and each trait's mean and spread among the living: a trait whose spread collapses or whose mean runs to a tail has been selected for, and the report names the rule that did it. Reported, with no target (the island is not held to a distribution) | Proposed, 15 Nov |

### Religion (Kim, 27 and 28 December 2026)

Separate from culture and alike in its working: a faith's beliefs are held by each person, learned at home, moved by company, and settled
by a body of people. That body is the parish, those who keep the season's rite together, not the village. A belief is never one of the
culture's customs.

| Aspect | Design | Status |
| --- | --- | --- |
| Faiths | Christian-like faiths first, other models later. Everyone shares one faith from the start; that is for now, later there is more variance, so the game keeps a list of faiths, and each person's own | Decided, 27 Dec (Kim); that a child takes the faith of the more devout parent is Proposed |
| Gathering houses | The green until a church stands, then the chapel for its village's evening and the larger churches for the rite of the villages round it (People, Where pawns meet; Goods, A church raised together) | Decided, 27 Dec (Kim) |
| The first beliefs | Alms, and holy days (how many days work rests). No fasting for now | Decided, 28 Dec (Kim) |
| How a belief is held | Each person holds a belief more or less strictly, from 0 to 1. It starts by character (alms by generosity, holy days by piety), is learned from the parents and in part (0.3) from what the parish teaches, and drifts once a season towards the people one deals with, what one learned young and one's own character | Proposed |
| Whoever leads is heard | At each evening and rite, those present move a little (0.02 of the way, more the more devout) towards what the leader holds. So a parish led by the open-handed grows open-handed | Proposed |
| What a parish teaches | Settled each season: the mean of what its grown people hold, the devout counting for more. Told in three words, loosely, as from the start, and strictly; a change of the word is news | Proposed |
| Whose belief acts | A person acts between its own belief and the parish's teaching, the more devout the nearer the teaching | Proposed |
| Alms | When another household asks for food, the giver's own reserve (0 to 40 days of need, by its generosity) counts for less the stricter it holds alms: held fully it gives all of it, held not at all it keeps as much again. Its floor and its seed are never touched | Proposed |
| Holy days | How often work rests is the parish's teaching, not each person's choice. As a rule work rests for the season's rite, three days a year. Held strictly, it rests for each week's evening too, which then begins at 15 instead of 18 (3 of a day's 12 working hours, 12 times a year). Held loosely, work goes on even at the rites, and only those with nothing to do come | Proposed |
| The hours claimed | The faith claims its holy days' working hours through the plans, from the top down (Work, Obligations and windows). **The parish**, as a season begins, lays the days for which work rests on its villages' plans. **The household** takes the hours its people are likely to give out of its season's labour budget, and names no day of an outer levy on a holy day while another will do. **The person** who goes is given work round the gathering that day, walks included, and no head demands those hours; they come out of what it owes its household, and are booked as owed. How many go is each one's own wish, as before. Staying away costs a household nothing, unless its village has voted churchgoing a duty | Decided, 28 Dec (Kim: hours are claimed from the households of the faith, within the hierarchical plans; staying away costs only by the village's vote); the reckoning Proposed |
| A duty to go | Going to the season's rite is each one's own wish, until the village makes it a duty at its yearly meeting. A household head puts it on the agenda, the player's by a button on the faith's panel, and each head has one voice, for the duty when it holds holy days above 0.5. Where it is a duty each adult comes at a chance of 0.85 whatever its piety, since someone keeps the house, and work rests for the rite whatever the parish teaches. A household of two adults or more that keeps everyone home is thought a little less of by whoever led that rite (0.05, faded in a year). The meeting can make it free again. The weekly evening is never a duty | Decided, 6 and 28 Dec (Kim: a duty only by the village's vote, and only then does staying away cost); the numbers Proposed |
| Differences grow with each generation | From 7 to 14 a child learns its parish's lesson, a quarter of the way a year: what the parish teaches, made sharper by what sets it apart from the rest of its faith (three times as far again). So a parish that leans one way raises young who lean further, over generations | Decided, 30 Dec (Kim: slow drift over generations); the numbers Proposed |
| A parish that parts | A parish of 10 grown people or more that has stood 0.2 or more from the rest of its faith (over both beliefs together) for three years, and is the smaller part of it, parts, all its people with it, and keeps a faith of its own, named after its village. Each goes only to the rites of its own faith, and no village keeps its rites in the church of another; the evening on the green is for all. Who comes to live among people of another faith takes theirs once its own beliefs are nearer to theirs. Marriage, trade and help are as before | Decided, 30 Dec (Kim: a parish that parts); the rule and the numbers Proposed |
| A preacher with a cause | Now and then someone devout (piety 0.6 or more) and better regarded than three in four of its parish takes up a cause: one belief, held stricter or looser. It is a Decision, the player's too, once in a life, one preacher at a time in a parish; a head not played takes it when its own character lies far to that side. For 4 years it lives by its cause, misses no gathering, and speaks at each: those of its faith who hear it move 0.06 of the way towards it, more the more devout. A parish so led far from the rest parts after one year instead of three | Decided, 30 Dec (Kim: a devout, respected person, the player's own too, preaches, and a parish won over parts); the rule and the numbers Proposed |

[Design index](../../design.md#sections-2-to-17) · ← [9. Exchange, goodwill and obligations](09-exchange-goodwill-and-obligations.md) · [11. Settlements, towns and regions](11-settlements-towns-and-regions.md) →
