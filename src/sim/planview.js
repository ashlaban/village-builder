// @sys sim/planview [derived]: the page's reads of a pawn's plan (Sim.planView(st, pawn), VB-1746: the routine, the sleeping hours, the tasks with why each
import { cal, DAY, SEASON_DAYS } from './rules.js';
import { CROPS } from './crops.js';
import { fireOf } from './house.js';
import { pawnPlan as planOf } from './steps.js';
import { heldFarms } from './ownership.js';
import { frostExpected } from './weather.js';
import { MOW_LAST, hayWanted } from './meadows.js';
import { timberOf, timberFree, pileOf } from './wood.js';
import { GOALS, goalOf, goalSteps } from './kinds.js';
import { controlOf, nextOf, waitsOf } from './controller.js';
import { supplyOutlook, reckon } from './outlook.js';
//   waits,
//   what the plan has the pawn on and does next), of the fire (Sim.fireView, VB-1653) and of the windows that press with nothing planned
//   (Sim.planGaps, VB-1650; sim/agenda's until VB-1764); views computed when the page asks, as the strip is (sim/strip): they write
//   nothing and no simulation module reads them (VB-1646; VB-1657 split them from the player's plan module;
//   the pawn's own steps of its plan record since VB-1754)

  
  
  
  
  
  
  
  
  
  const today = (st) => Math.floor(st.t / DAY);
  const empty = (st) => ({ routine: [], sleep: null, tasks: [], steps: [], day: today(st), done: [], last: null });
  
  
  // ---- the page's read: Sim.planView(st, id) ----
  // A task at a tile as the view shows it: its goal kind and tile (`site`), the kind of the step open or next (`step`, null with none
  // left), whether that step's job is posted (`stands`), and its job's key (null while not posted).
  function chainView(st, hid, t) {
    const s = goalSteps(st, hid, t.kind, t.site, t),
      x = s && s.steps[0];
    return {
      kind: t.kind,
      site: t.site,
      key: x && x.job ? x.job.key : null,
      step: x ? x.kind : null,
      stands: !!(x && x.job),
      ...(t.n !== undefined ? { n: t.n, got: t.got } : {}), // a fell task's trips planned and home (VB-1653)
    };
  }
  // The routine, each kind with whether it is done today and whether a job of it is posted for the household; the sleeping hours; the
  // tasks, each with whether its job stands and why it waits (`waits`, VB-1651); why the plan has the pawn idle (`idle`); the last task
  // that left; what the plan has the pawn on now (the queue's head, if the plan
  // fed it) and what it would feed next. null when id is no pawn.
  function planView(st, id) {
    if (!Number.isInteger(id) || !st.pawns[id]) return null;
    const pp = planOf(st, id) || empty(st),
      hid = st.pawns[id].household,
      js = hid === null ? null : st.jobsBy.get(`household:${hid}`),
      done = pp.day === today(st) ? pp.done : [];
    const posted = (k) => {
      if (js) for (const j of js) if (j.kind === k) return true;
      return false;
    };
    const head = controlOf(st, id).queue[0],
      mark = head && head.plan,
      next = nextOf(st, id),
      W = waitsOf(st, id);
    return {
      routine: pp.routine.map((k) => ({ kind: k, done: done.includes(k), open: posted(k) })),
      sleep: pp.sleep ? { from: pp.sleep.from, until: pp.sleep.until } : null,
      tasks: pp.tasks.map((t, i) => ({
        ...(goalOf(t) ? chainView(st, hid, t) : { key: t.key, kind: t.kind, site: t.site, stands: st.jobs.has(t.key) }),
        waits: W.tasks[i] || null,
      })),
      idle: W.idle,
      last: pp.last ? { ...pp.last } : null,
      now: mark ? { what: mark.from, kind: mark.kind, key: mark.key } : null,
      next: next ? { what: next.plan.from, kind: next.plan.kind, key: next.plan.key } : null,
      followed: !controlOf(st, id).auto,
    };
  }
  // ---- the page's read of the fire (VB-1653): Sim.fireView(st, id) ----
  // How the fire stands for pawn id's household: wood (firewood held), timber (held, not yet cut), cuttable (the timber no building holds
  // back, sim/wood timberFree: what a firewood task cuts, VB-1932), peat (held), free (the pile's
  // free fuel, sim/wood fuelFree: what a project holds back left out, peat at its worth), goal (the season's, the head's plan's), nights
  // (whole nights the free pile lasts at the season's use, ECON.woodUse, times the house's own fire, sim/house fireOf), cold (the house
  // went cold last night), short (the house cold, or the fuel of the supply outlook not lasting its frame), state, lasts, season (VB-1661: the
  // outlook's fuel, its state, its `with`
  // and its first short season, the one reckoning the page shows; null season when it lasts), below (the pile below the season's goal,
  // the head's target for its cutting), mend (what would mend it, in order: [] when not short; 'firewood' first when cuttable timber is
  // home, whatever the pile, VB-1932; 'fell' when none is or what is home falls short of the goal),
  // planned ({fell, firewood}: whether its plan holds a task of each). null when id is no pawn, or with no household with a farm. Plain data;
  // writes nothing.
  // One reckoning of the fire (VB-1661): `short` reads the outlook's fuel (sim/outlook: the pile and the timber the plan cuts, walked
  // against each season's use over the frame), not the pile against the season's goal, which is only the head's target for its cutting
  // and was short on a hand start's first morning while the outlook counted the head's cutting and said it lasted the year.
  function fireView(st, id) {
    if (!Number.isInteger(id) || !st.pawns[id]) return null;
    const hid = st.pawns[id].household,
      hh = hid === null ? null : st.households[hid];
    if (!hh || hh.dissolved || hh.farmstead === null) return null;
    const p = pileOf(st, hh),
      timber = timberOf(hh),
      use = st.ECON.woodUse[cal(st.t).season] * fireOf(st, hh),
      cold = hh.cold > 0,
      O = supplyOutlook(st, hid),
      fuel = O ? O.fuel : reckon(st, hh, st.plans.households.get(hid)).fuel, // before the household's first review
      short = cold || fuel.state !== 'safe',
      mend = [],
      tasks = planOf(st, id) ? planOf(st, id).tasks : [];
    const cuttable = timberFree(st, hh);
    if (short) {
      const cut = cuttable > 0;
      if (cut) mend.push('firewood');
      if (!cut || p.free + cuttable < p.goal) mend.push('fell');
      if (!cut) mend.push('firewood');
    }
    return {
      wood: hh.wood,
      timber,
      cuttable,
      peat: hh.peat || 0,
      free: p.free,
      goal: p.goal,
      nights: use > 0 ? Math.floor(Math.max(0, p.free) / use + 1e-9) : Infinity,
      cold,
      short,
      state: fuel.state,
      lasts: fuel.with,
      season: fuel.season,
      below: p.short,
      mend,
      planned: {
        fell: tasks.some((t) => t.key === undefined && t.kind === 'fell'),
        firewood: tasks.some((t) => t.key === undefined && t.kind === 'firewood'),
      },
    };
  }
  // ---- the windows that press with nothing planned (VB-1650): Sim.planGaps(st, pawn), for the page's warnings ----
  // @tunable GAPS (VB-1650): ripeDays, the days before a sown field's crop is expected ripe from which it is listed with no harvest task.
  const GAPS = Object.freeze({ ripeDays: 3 });
  // The windows that press at pawn id's household's tiles with no task of its plan covering them (a task at the tile of the
  // chain, or a task by key whose job is of the chain's kinds there): [{tile, goal, deadline {t, what}, days (left: whole days to the
  // deadline's day)}], by deadline: a field unsown in its open sowing window (plant); a meadow unmown in the haymaking window while the
  // household wants hay (hay: it mows only then, sim/meadows hayWanted); a sown field ripe, in stooks, or within GAPS.ripeDays of its
  // expected ripening (harvest). [] when id is no living pawn, or with no household. Over its farms' fields and meadows, a few tens;
  // writes nothing.
  function planGaps(st, id) {
    if (!Number.isInteger(id) || !st.pawns[id] || st.pawns[id].died !== null) return [];
    const hid = st.pawns[id].household,
      hh = hid === null ? null : st.households[hid];
    if (!hh || hh.dissolved) return [];
    const tasks = planOf(st, id) ? planOf(st, id).tasks : [],
      c = cal(st.t),
      d0 = Math.floor(st.t / DAY),
      home = hh.farmstead === null ? null : st.farmsteads[hh.farmstead],
      farms = home ? [home, ...heldFarms(st, hid)] : heldFarms(st, hid),
      out = [];
    let frost = null;
    const covered = (name, tile) =>
      tasks.some((t) =>
        goalOf(t) ? t.kind === name && t.site === tile : t.site === tile && GOALS[name].kinds.includes(t.kind),
      );
    const gap = (name, tile, where) => {
      if (covered(name, tile)) return;
      if ((name === 'harvest' || name === 'farmstead') && frost === null) frost = frostExpected(st); // VB-1667: the move's loads
      const deadline = GOALS[name].deadline(st, hid, where, frost);
      if (deadline) out.push({ tile, goal: name, deadline, days: Math.floor(deadline.t / DAY) - d0 });
    };
    const doy = c.season * SEASON_DAYS + c.sday;
    for (const f of farms) {
      for (const fd of f.fields) {
        const C = CROPS[fd.crop];
        if ((fd.stage === 'stubble' || fd.stage === 'plowed') && !C.fallow && C.sow && C.seed > 0) {
          const W = C.sow;
          if (doy >= W[0] * SEASON_DAYS + W[1] && doy <= W[0] * SEASON_DAYS + W[2]) gap('plant', fd.tile, { f, fd });
        } else if (
          fd.stage === 'ripe' ||
          fd.stage === 'stooks' ||
          ((fd.stage === 'sown' || fd.stage === 'growing') && fd.sown + C.ripe - d0 <= GAPS.ripeDays)
        )
          gap('harvest', fd.tile, { f, fd });
      }
      const haying = c.season === 1 || (c.season === 2 && c.sday <= MOW_LAST);
      let want = null;
      for (const m of f.meadows)
        if (m.stage === 'grass' && haying && (want ?? (want = hayWanted(st, f, hh)))) gap('hay', m.tile, { f, m });
    }
    return out.sort((a, b) => a.deadline.t - b.deadline.t || a.tile - b.tile);
  }
  // PAGE: what it gives the page through the Sim facade (src/sim.js joins the lists, VB-1944)
  const X_PAGE = ['planView', 'fireView', 'planGaps'];
export { planView, fireView, planGaps, X_PAGE as PAGE };

