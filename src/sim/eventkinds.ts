// @sys sim/eventkinds [kernel]: the kinds of event of the record (VB-1946), one record a kind declared at load by the module that writes it, joined here

import type { CHRONICLE, NOTABLE } from './notable.ts';
import type { STOPS } from './skip.ts';
import { afterLoad, byName } from './registry.ts';

// How many years a kind stays on the record in full (Kim, 10 November 2026; QUESTION_ARCHIVE.md, "VB-199"): a kind with no `keep` is
// notable and kept for good; the routine ones are folded by sim/records into one count per kind, village and year once that old.
const KEEP = { short: 2, generation: 25 };
// What a record says of its kind, each optional:
//   keep      'short' or 'generation' (KEEP); none: kept for good
//   group     the history's filter it is shown under (a key of CHRONICLE, sim/notable)
//   personal  told by a pawn's own history in its own voice, never by the village log nor a farm's history (sim/notable)
//   notice    why it is notable, for the page's toasts (a key of NOTABLE, sim/notable; the rule of that key decides for whom)
//   skip      the rule by which it stops a skip for the played pawn (a key of STOPS, sim/skip)
//   word      the page's word for many of them, in a toast that gathers a day's ("3 births in ...")
//   alert     an alert in the column for the played household when one is recorded that names its farm or itself: {level (ALERTS),
//             icon (a good's icon, page/goodicons)}. Recording the event is all that raises it (page/ui2alerts, raisedAlerts); its words
//             are the event's sentence, and it stays a while or until dismissed, the newest of its kind only.
const FIELDS = new Set(['keep', 'group', 'personal', 'notice', 'skip', 'word', 'alert']);
const ALERTS = ['info', 'warning', 'problem'] as const;
type EventRecord = {
  keep?: keyof typeof KEEP;
  group?: keyof typeof CHRONICLE;
  personal?: boolean;
  notice?: keyof typeof NOTABLE;
  skip?: keyof typeof STOPS;
  word?: string;
  alert?: { level: (typeof ALERTS)[number]; icon: string };
};
// kind -> its record, with `owner` (the module that declared it); no kind is declared twice.
const EVENTS: Record<string, EventRecord & { owner: string }> = {};
afterLoad('sim/eventkinds', 0, () => byName(EVENTS)); // in the order of the names, never the load order (VB-2123)
function eventKinds(owner: string, table: Record<string, EventRecord>) {
  for (const [kind, rec] of Object.entries(table)) {
    if (Object.hasOwn(EVENTS, kind))
      throw new Error(`event kind ${kind} declared by ${EVENTS[kind].owner} and ${owner}`);
    for (const k of Object.keys(rec))
      if (!FIELDS.has(k)) throw new Error(`event kind ${kind} (${owner}): no field ${k}`);
    if (rec.keep !== undefined && !KEEP[rec.keep]) throw new Error(`event kind ${kind} (${owner}): keep ${rec.keep}`);
    if (rec.alert !== undefined && (!ALERTS.includes(rec.alert.level) || typeof rec.alert.icon !== 'string'))
      throw new Error(`event kind ${kind} (${owner}): alert ${JSON.stringify(rec.alert)}`);
    EVENTS[kind] = { ...rec, owner };
  }
}
// The years kind stays on the record in full: 0 for good (and for a kind not declared, which tests/record.js forbids).
const keepOf = (kind: string) => {
  const keep = eventOf(kind, 'keep');
  return keep ? KEEP[keep] : 0;
};
// The field `field` of kind's record, or undefined.
const eventOf = <F extends keyof EventRecord>(kind: string, field: F): EventRecord[F] | undefined =>
  Object.hasOwn(EVENTS, kind) ? EVENTS[kind][field] : undefined;
// what it gives the page through the Sim facade (src/sim.ts joins the lists, VB-1944): each kind's record, read by page/notices
const X_PAGE = ['EVENTS'] as const;
export { X_PAGE as PAGE, KEEP, EVENTS, eventKinds, keepOf, eventOf };
