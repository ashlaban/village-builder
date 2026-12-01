// @sys sim/due [kernel]: the due-queue (Rules for cost, 4) as a pure helper over a list its owner keeps sorted by a due key: where an entry stands,
// its insert, its removal, and the taking of the entries due by a time (VB-1473). No state of its own, no domain, no randomness.
// The due key (and the tie) of a queue's entry E, given the owner's ctx C.
type Key<E, C> = (e: E, ctx: C) => number;

// A queue is a plain array its owner holds in state. Its order is given by `key(entry, ctx)`, the entry's due time, and for a queue
// ordered by due then id by `tie(entry, ctx)`, a number no two entries share; the queue in the order of due alone puts a new entry after
// those due at the same time. The key functions are the owner's, made once at its load, and ctx (st, mostly) is handed to them, so that
// a call makes no closure and no array: the step's queues (st.workDue, st.legDue) go through here at every step. A key that reads no
// ctx is given none (insert, append, remove and take pass ctx on as given).

// Where an entry due at `due` with tie `id` stands in q, ordered by due then tie: the first entry not before it.
function at<E, C>(q: E[], due: number, id: number, key: Key<E, C>, tie: Key<E, C>, ctx: C) {
  let lo = 0,
    hi = q.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1,
      d = key(q[m], ctx);
    if (d < due || (d === due && tie(q[m], ctx) < id)) lo = m + 1;
    else hi = m;
  }
  return lo;
}
// Where an entry due at `due` goes in q, ordered by due alone: after those due by then.
function after<E, C>(q: E[], due: number, key: Key<E, C>, ctx: C) {
  let lo = 0,
    hi = q.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (key(q[m], ctx) > due) hi = m;
    else lo = m + 1;
  }
  return lo;
}
// Entry e, due at `due` with tie `id`, into q ordered by due then tie.
function insert<E, C>(q: E[], e: E, due: number, id: number, key: Key<E, C>, tie: Key<E, C>, ctx?: C) {
  q.splice(at(q, due, id, key, tie, ctx as C), 0, e);
}
// Entry e, due at `due`, into q ordered by due alone, after those due at the same time.
function append<E, C>(q: E[], e: E, due: number, key: Key<E, C>, ctx?: C) {
  q.splice(after(q, due, key, ctx as C), 0, e);
}
// Entry e, due at `due` with tie `id`, out of q ordered by due then tie: true if it stood there.
function remove<E, C>(q: E[], e: E, due: number, id: number, key: Key<E, C>, tie: Key<E, C>, ctx?: C) {
  const i = at(q, due, id, key, tie, ctx as C);
  if (q[i] !== e) return false;
  q.splice(i, 1);
  return true;
}
// How many of q's first entries are due by time t.
function count<E, C>(q: E[], t: number, key: Key<E, C>, ctx: C) {
  let n = 0;
  while (n < q.length && key(q[n], ctx) <= t) n++;
  return n;
}
// The entries due by time t, taken off the head of q (a new array; an empty one when none is due).
function take<E, C>(q: E[], t: number, key: Key<E, C>, ctx?: C) {
  const n = count(q, t, key, ctx as C);
  return n ? q.splice(0, n) : [];
}
export { at, after, insert, append, remove, count, take };
