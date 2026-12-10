// State invariants owned by sim/controller (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  // the commands given through Sim.command (VB-1757): absent, or each {tick, cmd} in the order given, at a tick no later than now, its
  // command plain data with a verb
  if (st.commanded !== undefined) {
    if (!Array.isArray(st.commanded)) bad.push(`commanded: ${typeof st.commanded}, not a list`);
    else
      st.commanded.forEach((e, n) => {
        const before = n ? st.commanded[n - 1].tick : 0;
        if (
          !e ||
          !Number.isInteger(e.tick) ||
          e.tick < before ||
          e.tick > st.tick ||
          !e.cmd ||
          typeof e.cmd.verb !== 'string' ||
          JSON.stringify(e.cmd) !== JSON.stringify(JSON.parse(JSON.stringify(e.cmd)))
        )
          bad.push(`commanded[${n}]: ${JSON.stringify(e)}`);
      });
  }
  // the controllers (VB-1745): a living pawn's, each with a queue of at most QUEUE_MAX of its own commands, of which only the head may be
  // begun; st.controlled the pawns that have one and st.queued those whose queue holds a command, both ascending
  {
    const QUEUE_MAX = globalThis.VB['sim/controller'].QUEUE_MAX,
      SOURCES = globalThis.VB['sim/commands'].SOURCES;
    const has = st.pawns.filter((p) => p.control !== undefined).map((p) => p.id),
      queued = has.filter(
        (id) => st.pawns[id].control && st.pawns[id].control.queue && st.pawns[id].control.queue.length,
      );
    if (has.length && JSON.stringify(st.controlled) !== JSON.stringify(has))
      bad.push(`controlled: ${JSON.stringify(st.controlled)}, the pawns with a controller ${JSON.stringify(has)}`);
    if ((has.length || st.queued) && JSON.stringify(st.queued) !== JSON.stringify(queued))
      bad.push(`queued: ${JSON.stringify(st.queued)}, the pawns with a command queued ${JSON.stringify(queued)}`);
    for (const id of has) {
      const c = st.pawns[id].control;
      if (!c || !st.pawns[id].alive || typeof c.auto !== 'boolean') {
        bad.push(`pawn ${id}.control: ${JSON.stringify(c)}`);
        continue;
      }
      if (!Array.isArray(c.queue) || c.queue.length > QUEUE_MAX)
        bad.push(`pawn ${id}.control: a queue of ${c.queue && c.queue.length} commands`);
      else
        c.queue.forEach((q, n) => {
          if (!SOURCES.includes(q.source) || q.actor !== id || typeof q.verb !== 'string')
            bad.push(`pawn ${id}.control.queue[${n}]: ${JSON.stringify(q)}`);
          if (!(q.begun === null || (n === 0 && q.begun <= st.t)))
            bad.push(`pawn ${id}.control.queue[${n}]: begun ${q.begun}`);
          // its reference (VB-1405): null until begun, then plain data or null; absent only in a command begun before VB-1405
          if (
            q.ref === undefined ? q.begun === null : q.ref !== null && (q.begun === null || typeof q.ref !== 'object')
          )
            bad.push(`pawn ${id}.control.queue[${n}]: ref ${JSON.stringify(q.ref)}, begun ${q.begun}`);
          if (q.plan !== undefined && !(q.plan && ['routine', 'vital', 'task', 'sleep', 'day'].includes(q.plan.from)))
            bad.push(`pawn ${id}.control.queue[${n}].plan: ${JSON.stringify(q.plan)}`);
        });
      const r = c.refused;
      if (!(r === null || (r && typeof r.verb === 'string' && typeof r.why === 'string' && r.t <= st.t)))
        bad.push(`pawn ${id}.control.refused: ${JSON.stringify(r)}`);
      if (c.plan !== undefined) bad.push(`pawn ${id}.control.plan: a plan is the pawn's plan record's steps (VB-1754)`);
    }
  }
};
