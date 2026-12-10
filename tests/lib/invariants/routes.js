// State invariants owned by sim/routes (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  if (!(st.pathCache instanceof Map) || st.pathCache.size > globalThis.VB['sim/routes'].ROUTE.cacheMax) {
    bad.push('pathCache: exceeds ROUTE.cacheMax or is not a Map');
  }
  {
    // VB-1563: the routes set aside at the day's emptying are bounded as the cache is, their log by ROUTE.keepDays
    const K = st.routeKept,
      { ROUTE } = globalThis.VB['sim/routes'];
    if (K && (K.routes.size > ROUTE.cacheMax || K.log.length > ROUTE.keepDays))
      bad.push('routeKept: over ROUTE.cacheMax or ROUTE.keepDays');
  }
};
