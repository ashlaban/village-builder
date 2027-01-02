const routinesOf = (plan) => plan.year.filter((s) => s.what.kinds).map((s) => s.what.routine); // a village's routines, its year's steps
// State invariants owned by sim/plandays (VB-1949: tests/lib/invariants.js joins every owner's checks in its declared order). Each check
// pushes its violations, each naming the record, onto `bad`; `$` holds what the checks share (tests/lib/invariants.js checkState).
module.exports = function check(st, bad, $) {
  const { LOADED, N, from, onRiver, tileOk, wear, within, worn } = $;
  // the standing plans (VB-258): exactly one per undissolved household and per village, none of a dissolved household
  if (st.plans) {
    for (const [type, map, live] of [
      ['household', st.plans.households, st.liveHouseholds],
      ['village', st.plans.villages, st.villages.map((v) => v.id)],
    ]) {
      if (!(map instanceof Map) || map.size !== live.length) {
        bad.push(`plans: ${type} plans ${map && map.size}, live ${type}s ${live.length}`);
        continue;
      }
      for (const id of live) {
        const plan = map.get(id);
        if (
          !plan ||
          plan.kind !== 'standing' ||
          plan.holder.type !== type ||
          plan.holder.id !== id ||
          !Number.isFinite(plan.nextReview)
        ) {
          bad.push(`plans: ${type} ${id} has no standing plan of its own`);
        }
      }
      if (type === 'household')
        for (const id of map.keys())
          if (!st.households[id] || st.households[id].dissolved)
            bad.push(`plans: dissolved household ${id} keeps a plan`);
      // VB-248: reservations live on a live plan (so none names a plan that is gone), one reason and a count >= 0 for each good the
      // holder can hold; a household's plan has its targets and tiles. (That a reservation never exceeds its holder's stock does not hold
      // for seed yet: the seed reservation is the fields' need, and a household short of grain reserves more than it holds; VB-252.)
      const STORES = globalThis.VB['sim/stores'];
      for (const [id, plan] of map) {
        if (!plan.reserved || !plan.reasons) {
          bad.push(`plans: ${type} ${id} has no reservations record`);
          continue;
        }
        const goods = Object.keys(plan.reserved);
        if (goods.length !== Object.keys(plan.reasons).length)
          bad.push(`plans: ${type} ${id} reservations and reasons disagree`);
        for (const good of goods) {
          const n = plan.reserved[good];
          if (
            !(n >= 0) ||
            !Number.isFinite(n) ||
            !STORES.RESERVE.includes(plan.reasons[good]) ||
            (type === 'household' &&
              !STORES.CROP_LIST.some((c) => good === STORES.grainGood(c)) &&
              good !== 'meals' &&
              !(good === 'timber:walls' && plan.reasons[good] === 'walls') &&
              !(good === 'timber:cut' && plan.reasons[good] === 'cut')) // its buildings' timber (Kim, 17 Dec 2026)
          ) {
            bad.push(`plans: ${type} ${id} reserves ${n} ${good} for ${plan.reasons[good]}`);
          }
        }
        if (type !== 'household') {
          // VB-257: a village's routines this year: at most MAX_ROUTINES, each a known routine, once; set by the founders, the meeting or a
          // practice of what follows a meeting that did not decide; when that is no village work, only one its alderman may lay out unchosen
          // (ownCall: the village's green, the church its meeting voted) has joined since
          const PL = globalThis.VB['sim/plans'],
            R = routinesOf(plan);
          if (
            VB['sim/routines'].routinesWhy(R) ||
            !['founded', 'meeting', 'nothing', 'asLastYear'].includes(plan.routinesBy) ||
            !Number.isInteger(plan.routinesYear) ||
            (plan.routinesBy === 'nothing' && R.some((k) => !VB['sim/routinekinds'].VILLAGE_ROUTINES[k].ownCall))
          )
            bad.push(`plans: village ${id} has routines ${JSON.stringify(R)} by ${plan.routinesBy}`);
          // VB-1768: its routines' lots: the season last laid, each household's lots a season within OUTER.lotMax, the work left in whole days
          const lotMax = VB['sim/days'].OUTER.lotMax;
          if (plan.lotsAt !== null && plan.lotsAt !== undefined && !Number.isInteger(plan.lotsAt))
            bad.push(`plans: village ${id} lots laid at ${plan.lotsAt}`);
          for (const [s, by] of Object.entries(plan.lotsHad || {}))
            for (const [h, n] of Object.entries(by))
              if (!Number.isInteger(n) || n < 1 || n > lotMax)
                bad.push(`plans: village ${id} season ${s}: household ${h} has ${n} days of lots`);
          // VB-1770: the agenda: a holder's proposal, one a year, of a known routine or custom of lots; the village's own custom of lots
          const seen = new Set(),
            CHURCH = VB['sim/customs'].PRACTICES.churchgoing.opts.map((o) => o[0]),
            LOTS = VB['sim/customs'].PRACTICES.lots.opts.map((o) => o[0]);
          for (const x of plan.proposed || []) {
            const key = `${x.by}:${x.year}`;
            if (
              seen.has(key) ||
              !Number.isInteger(x.by) ||
              !Number.isInteger(x.year) ||
              !(x.what === 'routine'
                ? Object.hasOwn(VB['sim/routinekinds'].VILLAGE_ROUTINES, x.value)
                : (x.what === 'lots' ? LOTS : x.what === 'churchgoing' ? CHURCH : []).includes(x.value))
            )
              bad.push(`plans: village ${id} has a proposal ${JSON.stringify(x)}`);
            seen.add(key);
          }
          if (plan.lotsRule !== null && plan.lotsRule !== undefined && !LOTS.includes(plan.lotsRule))
            bad.push(`plans: village ${id} has the custom of lots ${plan.lotsRule}`);
          for (const [k, n] of Object.entries((plan.routineLeft && plan.routineLeft.days) || {}))
            if (!VB['sim/routinekinds'].VILLAGE_ROUTINES[k] || !Number.isInteger(n) || n < 0)
              bad.push(`plans: village ${id} left ${n} days of ${k}`);
          continue;
        }
        // VB-1752: its targets are steps of its season (sim/seasonal): wood, hay, seed and fields
        const TO = globalThis.VB['sim/steps'].targetOf,
          Tw = TO(plan, 'wood'),
          Th = TO(plan, 'hay'),
          Ts = TO(plan, 'seed'),
          Tf = TO(plan, 'fields');
        if (
          !Tw ||
          !Th ||
          !Ts ||
          !Tf ||
          Tw.seasons.length !== 4 ||
          !Tw.seasons.every((x) => x > 0) ||
          !(Th.level > 0) ||
          !(Tw.second >= 0) ||
          !(Tf.level >= 0) ||
          !(Tf.workable >= 0) ||
          !Number.isInteger(plan.tiles?.field) ||
          !Number.isInteger(plan.tiles?.meadow) ||
          plan.reasons['grain/barley'] !== 'seed'
        ) {
          bad.push(`plans: household ${id} lacks its targets, tiles or seed reservation`);
          continue;
        }
        // the seed's level > 0: the template's rule 'year.seed' is CROPS.barley.seed and no custom contributes to it; one that took it to 0
        // would be the one exception (VB-485)
        if (!(Ts.level > 0) || !(Tf.perHand > 0))
          bad.push(`plans: household ${id} lacks its seed or fields-per-hand target`);
        // VB-254: the plan's head is its household's holder, since a time not after now, with a bias on each of the four targets within
        // Traits.HEAD.bias of 1 (and hours, VB-476: the lean of the head's estimate, absent in a save made before it, which reads 1);
        // none while the household has no holder
        const H = plan.head,
          hhH = st.households[id].holder,
          most = globalThis.VB['sim/traits'].HEAD.bias + 1e-9;
        if (
          hhH === null || hhH === undefined
            ? H !== null
            : !H ||
              H.pawn !== hhH ||
              !(H.since <= st.t) ||
              !H.bias ||
              !['wood,hay,seed,fields,hours', 'wood,hay,seed,fields'].includes(Object.keys(H.bias).join()) ||
              !Object.values(H.bias).every((x) => Math.abs(x - 1) <= most)
        )
          bad.push(`plans: household ${id}'s head ${JSON.stringify(H)} is not its holder ${hhH}'s`);
        // VB-255: the head's projects: its record absent, or its year, its project under way (a live project plan of the household's,
        // with its kind) or none, and the times not after now
        const Ai = plan.aim,
          CROP_LIST_I = globalThis.VB['sim/stores'].CROP_LIST;
        if (
          Ai !== null &&
          Ai !== undefined &&
          !(
            (Ai.year === null || Number.isInteger(Ai.year)) &&
            Number.isInteger(Ai.season) &&
            typeof Ai.surplus === 'boolean' &&
            typeof Ai.again === 'boolean' &&
            (Ai.fair === undefined || Ai.fair > 0) &&
            (Ai.trial !== undefined
              ? Ai.project === null && Ai.what === 'trial' && Ai.since <= st.t && (CROP_LIST_I || []).includes(Ai.trial) // VB-351: a trial, no plan
              : Ai.project === null
                ? Ai.what === null && Ai.since === null && Ai.shortSince === null
                : globalThis.VB['sim/projectmenu'].KIND.includes(Ai.what) &&
                  Ai.since <= st.t &&
                  (Ai.shortSince === null || Ai.shortSince <= st.t) &&
                  (st.plans.projects.household.get(id) || []).some((q) => q.id === Ai.project))
          )
        )
          bad.push(`plans: household ${id}'s aim ${JSON.stringify(Ai)}`);
        // VB-678: the head's yearly looks at the small constructions: absent, or the year of its last look at each making with a look,
        // not after this year
        const Wd = plan.weighed,
          M = globalThis.VB['sim/makings'];
        if (
          Wd !== null &&
          Wd !== undefined &&
          !(
            Wd &&
            typeof Wd === 'object' &&
            Object.entries(Wd).every(
              ([k, y]) =>
                M.makingOf(k) &&
                M.makingOf(k).look &&
                Number.isInteger(y) &&
                y >= 0 &&
                y <= globalThis.VB['sim/rules'].cal(st.t).year,
            )
          )
        )
          bad.push(`plans: household ${id}'s looks ${JSON.stringify(Wd)}`);
        // VB-666: the supply outlook, absent before the first review, made not after now; each supply's values finite, from 0 to the
        // frame, its state a known word, its first short season within the frame (null when safe or not needed), its parts at least 0
        const O = plan.outlook,
          OL = globalThis.VB['sim/outlook'];
        if (O !== null && O !== undefined) {
          const okNum = (x) => Number.isFinite(x) && x >= 0;
          const okSupply = (s) =>
            s &&
            okNum(s.own) &&
            okNum(s.with) &&
            s.own <= OL.FRAME &&
            s.with <= OL.FRAME &&
            OL.STATES.includes(s.state) &&
            (s.state === 'short' || s.state === 'bad'
              ? Number.isInteger(s.season) && s.season >= 0 && s.season < OL.FRAME
              : s.season === null) &&
            okNum(s.parts.store) &&
            s.parts.need.length === OL.FRAME &&
            s.parts.need.every(okNum) &&
            okNum(s.parts.spoilt) &&
            s.parts.intakes.every((x) => okNum(x.n) && x.season >= 0 && x.season < OL.FRAME) &&
            // VB-669: the head's doubt, low at most the centre at most the high, on the frame (absent in an outlook saved before it)
            (s.lo === undefined || (okNum(s.lo) && s.lo <= s.mid && s.mid <= s.hi && s.hi <= OL.FRAME));
          if (!(O.day <= Math.floor(st.t / LOADED['sim/rules'].DAY) && OL.SUPPLIES.every((k) => okSupply(O[k]))))
            bad.push(`plans: household ${id}'s outlook ${JSON.stringify(O)}`);
        }
        // VB-255: a household's plot for its heir is in the index of them, and, once cleared, goes to a pawn: one whose pawn cannot take it
        // has passed to the village (no plot of a household stands with nobody to build it for, unless its head named nobody: Kim,
        // 28 Dec 2026)
        for (const q of st.plans.projects.household.get(id) || [])
          if (
            q.what === 'plot' &&
            (!st.plans.projects.heirPlots.includes(q) ||
              (q.siteNo === undefined ? q.by !== id : !st.sites.some((x) => x.id === q.siteNo)) || // a settlers' plot: its site's (sim/sites)
              (q.open >= 1 && q.to === null && q.intended !== undefined))
          )
            bad.push(
              `plans: household ${id}'s plot ${q.id} (by ${q.by}, open ${q.open}, to ${q.to}) is not a plot for its heir under way`,
            );
        // VB-390: a want of a cow names no giver, or another household of the same village (one dissolved since is let go at the next
        // review), a heifer or a cow, by kin or by a deal
        const W = plan.want,
          villageOf = (h) => st.farmsteads[st.households[h].farmstead].village;
        if (
          W &&
          (W.what !== 'cow' ||
            (W.from === null
              ? W.kind !== null || W.by !== null
              : W.from === id ||
                !st.households[W.from] ||
                !['heifer', 'cow'].includes(W.kind) ||
                !['kin', 'deal'].includes(W.by) ||
                (!st.households[W.from].dissolved && villageOf(W.from) !== villageOf(id))))
        )
          bad.push(`plans: household ${id} wants ${JSON.stringify(W)}`);
        // VB-253: the head's choices, absent until one is made: each target null or within its widest bounds (hay 0 to 3 winters, fields
        // a whole number, wood 0 to twice the winter's goal, a cow 0 or 1), the hold on projects 'none' or null
        const Ch = plan.chosen,
          in01 = (x, most, whole) =>
            x === null || (Number.isFinite(x) && x >= 0 && x <= most && (!whole || Number.isInteger(x)));
        if (
          Ch !== null &&
          Ch !== undefined &&
          (!Ch ||
            !in01(Ch.hay, 3) ||
            !in01(Ch.fields, Infinity, true) ||
            !in01(Ch.wood, 2 * st.ECON.woodWinter) ||
            !in01(Ch.cow, 1, true) ||
            (Ch.project !== null && Ch.project !== 'none') ||
            Object.keys(Ch).length !== (Ch.goods ? 6 : 5))
        )
          bad.push(`plans: household ${id}'s head chose ${JSON.stringify(Ch)}`);
        // VB-698: the head's target on each made good, absent before the first review, then one for every made good, none below 0 (Infinity
        // where the maker has no cap of its own), whole where the good is counted whole; a chosen one null or a number from 0, and the
        // compiled target is the choice
        const Gs = plan.season.filter((s) => s.what.target && s.what.target.good),
          MADE = globalThis.VB['sim/targets'].MADE,
          G = Gs.length ? Object.fromEntries(Gs.map((s) => [s.what.target.good, s.what.target.level])) : undefined;
        if (Gs.length && Gs.length !== new Set(Gs.map((s) => s.what.target.good)).size)
          bad.push(`plans: household ${id} has a good's target twice`);
        if (
          G !== undefined &&
          (Object.keys(G).length !== MADE.size ||
            ![...MADE.values()].every(
              (m) => G[m.good] >= 0 && (!m.whole || !Number.isFinite(G[m.good]) || Number.isInteger(G[m.good])),
            ))
        )
          bad.push(`plans: household ${id}'s targets on its goods ${JSON.stringify(G)}`);
        if (
          Ch &&
          Ch.goods &&
          !Object.entries(Ch.goods).every(
            ([g, n]) => MADE.has(g) && (n === null || (Number.isFinite(n) && n >= 0 && (!G || G[g] === n))),
          )
        )
          bad.push(`plans: household ${id}'s head chose ${JSON.stringify(Ch.goods)} of its goods`);
        if (Ch && Ch.fields !== null && Tf.level > Ch.fields)
          bad.push(`plans: household ${id} wants ${Tf.level} fields over its head's ${Ch.fields}`);
      }
    }
    // VB-252, VB-1752: every undissolved household's plan holds its season's steps: its targets first (wood, hay, seed, fields, then the
    // made goods'), then its routines, kinds that exist, each once; all made the same day of one season (by its last day); of the current
    // season once the standing plan has been reviewed in it (a household makes them at its first review of the season, on its planning
    // day), else of an earlier one
    const KINDS = globalThis.VB['sim/kinds'].KINDS,
      c = globalThis.VB['sim/rules'].cal(st.t),
      SD = globalThis.VB['sim/rules'].SEASON_DAYS;
    const start = c.day - c.sday;
    for (const id of st.liveHouseholds) {
      const plan = st.plans.households.get(id),
        S = plan && plan.season;
      if (!Array.isArray(S) || !S.length) {
        bad.push(`plans: household ${id} has no season steps`);
        continue;
      }
      const n = S.findIndex((s) => !s.what.target),
        R = n < 0 ? [] : S.slice(n);
      if (
        S.slice(0, 4)
          .map((s) => s.what.target && s.what.target.store)
          .join() !== 'wood,hay,seed,fields' ||
        R.some((s) => !s.what.routine || !KINDS[s.what.routine]) ||
        new Set(R.map((s) => s.what.routine)).size !== R.length
      ) {
        bad.push(`plans: household ${id}'s season steps ${JSON.stringify(S.map((s) => s.what))}`);
        continue;
      }
      const from = S[0].from,
        by = S[0].by;
      if (S.some((s) => s.from !== from || s.by !== by) || !(from <= by) || by - from >= SD || (by + 1) % SD !== 0)
        bad.push(`plans: household ${id}'s season steps are not of one season (from ${from}, by ${by})`);
      if (by >= start + SD || (by < start && plan.last !== null && plan.last >= start))
        bad.push(`plans: household ${id}'s season steps end on day ${by}, not in the current season`);
    }
    // VB-1752: the plan record: every plan of a household, a village and a pawn has its body; each step an id of st.plans.stepSeq, none
    // twice, a known author and state, its why null, a custom, a levy or a step that resolves; its who pawns within its planner's
    // authority (a household's members, a village's people, the pawn itself); every project under a year step of its holder's plan
    {
      const Sx = globalThis.VB['sim/steps'],
        seen = new Set(),
        P = st.plans;
      const okWhy = (w) =>
        w === null ||
        (w &&
          (typeof w.custom === 'string' ||
            w.levy !== undefined ||
            (Number.isInteger(w.step) && typeof w.of === 'string' && !!Sx.find(st, planOfKey(w.of), w.step))));
      const planOfKey = (k) => {
        const i = k.indexOf(':');
        return Sx.planFor(st, k.slice(0, i), Number(k.slice(i + 1)));
      };
      const within = (body, p) => {
        const q = st.pawns[p];
        if (!q || !q.alive) return false;
        return body.type === 'pawn' ? p === body.id : body.type === 'household' ? q.household === body.id : true;
      };
      // VB-2090: a pawn's task step names one hand, a member of the pawn's household (the head's plan is the household's); one who
      // has died or left since stands until the task leaves
      const handOk = (body, s, p) =>
        body.type === 'pawn' && !!s.what && !!s.what.goal && s.who.length === 1 && Number.isInteger(p) && !!st.pawns[p];
      // a journey's goer who has died or left stands until the next hour calls it off (sim/journeyplan)
      const goes = (body, s, p) =>
        body.type === 'household' && !!VB['sim/tasks'].GOALS[s.what?.goal?.kind]?.journey && !!st.pawns[p];
      const step = (body, s, where) => {
        const duty = !!s.what && s.what.duty !== undefined;
        if (
          !Number.isInteger(s.id) ||
          s.id > P.stepSeq ||
          seen.has(s.id) ||
          !Sx.AUTHORS.includes(s.author) ||
          !Sx.STATES.includes(s.state) ||
          !okWhy(s.why) ||
          !Array.isArray(s.who) ||
          // VB-1771: a duty, of a household's days ahead, of a type of recurring work without a window, one holder, at most one a type;
          // a holder that has left the household since stands until the next allotment or review lapses it
          (duty &&
            (body.type !== 'household' ||
              where !== 'ahead' ||
              !VB['sim/day'].dutyTypes().has(s.what.duty) ||
              s.who.length !== 1 ||
              s.state !== 'open' ||
              Sx.planFor(st, 'household', body.id).ahead.filter((x) => x.what.duty === s.what.duty).length !== 1)) ||
          !s.who.every(
            (p) =>
              within(body, p) || (duty && st.pawns[p] && st.pawns[p].alive) || handOk(body, s, p) || goes(body, s, p),
          )
        )
          bad.push(
            `plans: ${body.type} ${body.id}'s step ${s.id} (${where}) ${JSON.stringify({ why: s.why, who: s.who, author: s.author, state: s.state })}`,
          );
        seen.add(s.id);
      };
      if (!Number.isInteger(P.stepSeq) || !(P.pawns instanceof Map)) bad.push("plans: no stepSeq or pawns' plans");
      for (const [kind, map] of [
        ['household', P.households],
        ['village', P.villages],
        ['pawn', P.pawns || new Map()],
      ])
        for (const [id, plan] of map) {
          if (
            !plan.body ||
            plan.body.type !== kind ||
            plan.body.id !== id ||
            !Array.isArray(plan.year) ||
            !Array.isArray(plan.ahead)
          ) {
            bad.push(`plans: ${kind} ${id}'s plan has no record ${JSON.stringify(plan.body)}`);
            continue;
          }
          for (const k of ['year', 'season', 'ahead']) for (const s of plan[k] || []) step(plan.body, s, k);
          for (const p of (P.projects[kind] && P.projects[kind].get(id)) || []) {
            if (!plan.year.some((y) => y.what.project === p.id))
              bad.push(`plans: ${kind} ${id}'s project ${p.id} has no year step`);
            for (const s of p.steps) step(plan.body, s, `project ${p.id}`);
          }
        }
    }
    // VB-249: the due-queue: sorted by hour, then household, then kind; exactly one entry per live household's plan and time-bound kind,
    // none of a dissolved household (an overdue entry is not checked: tests move the clock by hand, and the next review hour asks it)
    const due = st.plans.due,
      W = globalThis.VB['sim/plandays'].WINDOWED;
    if (!Array.isArray(due)) bad.push('plans: no due-queue');
    else {
      const seen = new Set();
      for (let i = 0; i < due.length; i++) {
        const e = due[i],
          prev = due[i - 1];
        if (
          !Array.isArray(e) ||
          e.length !== 3 ||
          !Number.isInteger(e[0]) ||
          !Number.isInteger(e[2]) ||
          e[2] < 0 ||
          e[2] >= W.length
        ) {
          bad.push(`plans: due entry ${JSON.stringify(e)} is malformed`);
          continue;
        }
        if (prev && (prev[0] > e[0] || (prev[0] === e[0] && (prev[1] > e[1] || (prev[1] === e[1] && prev[2] >= e[2])))))
          bad.push(`plans: due-queue unsorted at ${i}`);
        if (!st.households[e[1]] || st.households[e[1]].dissolved)
          bad.push(`plans: due entry for dissolved household ${e[1]}`);
        seen.add(`${e[1]}:${e[2]}`);
      }
      if (seen.size !== due.length || due.length !== st.plans.households.size * W.length) {
        bad.push(
          `plans: due-queue holds ${due.length} entries (${seen.size} distinct) for ${st.plans.households.size} households`,
        );
      }
    }
    for (const q of st.plans.projects.heirPlots || [])
      // the index of the households' plots holds only those (VB-255)
      if (
        q.holder.type !== 'household' ||
        q.what !== 'plot' ||
        !(st.plans.projects.household.get(q.holder.id) || []).includes(q)
      )
        bad.push(`plans: plot ${q.id} in the index of the households' plots is no household's`);
    for (const plan of [...st.plans.households.values(), ...st.plans.villages.values()]) {
      if (typeof plan.dirty !== 'boolean' || plan.last === undefined)
        bad.push(`plans: ${plan.holder.type} ${plan.holder.id} lacks its review record`);
      // VB-466: a household's day, once allotted: the hour it was made, and for pawns of the state a list of task keys, each once
      if (plan.day !== null && plan.day !== undefined) {
        const d = plan.day,
          at = `plans: household ${plan.holder.id}'s day`;
        if (
          plan.holder.type !== 'household' ||
          !d ||
          !Number.isInteger(d.made) ||
          !d.lists ||
          typeof d.lists !== 'object'
        )
          bad.push(`${at} is not {made, lists}`);
        else
          for (const [id, list] of Object.entries(d.lists)) {
            if (!st.pawns[id]) bad.push(`${at}: a list for pawn ${id}, which does not exist`);
            if (!Array.isArray(list) || list.some((k) => typeof k !== 'string') || new Set(list).size !== list.length)
              bad.push(`${at}: pawn ${id}'s list is not task keys, each once`);
            // VB-1558: beside each list its fits (null at the head, then > 0, best first, then < 0, the rest) and the hours given each entry
            const fit = d.fits && d.fits[id];
            if (
              d.fits &&
              (!Array.isArray(fit) || fit.length !== list.length || fit.some((x) => x !== null && !Number.isFinite(x)))
            )
              bad.push(`${at}: pawn ${id}'s fits do not match its list`);
            const hrs = d.hours && d.hours[id];
            if (d.hours && (!Array.isArray(hrs) || hrs.length !== list.length || hrs.some((x) => !(x >= 0))))
              bad.push(`${at}: pawn ${id}'s hours do not match its list`);
          }
      }
    }
    // VB-123: project plans: each holder exists (a live household or village, a living pawn), keyed by it; its open step within its steps,
    // each step a kind of sim/kinds on a tile; ids distinct; a finished or dropped plan is gone (no list kept empty); a household has at most
    // one; its reservations are its own (reasons field or build), and what its steps will spend is held in its holder's stock; the store's
    // count (sim/stores, reserved) is the sum of its plans'.
    const P = st.plans.projects,
      STORES = globalThis.VB['sim/stores'],
      ids = new Set();
    if (
      !P ||
      !(P.household instanceof Map) ||
      !(P.village instanceof Map) ||
      !(P.pawn instanceof Map) ||
      !(st.plans.projectSeq >= 0)
    )
      bad.push('plans: no project plans record');
    else
      for (const type of ['household', 'village', 'pawn'])
        for (const [id, list] of P[type]) {
          const h = (type === 'household' ? st.households : type === 'village' ? st.villages : st.pawns)[id];
          if (!h || h.dissolved) bad.push(`plans: project plans of a ${type} ${id} that is gone`); // a claimant who died: until the round (sim/farmclaims)
          if (!Array.isArray(list) || !list.length) {
            bad.push(`plans: ${type} ${id} keeps an empty list of project plans`);
            continue;
          }
          // no limit on the household's projects (VB-1668), but their jobs' keys never meet (sim/projects landProject): of the plans it
          // posts (not a plot's nor a cottage's), two with steps of a kind in common are not both unmarked `side`; small constructions one
          // of a making (VB-1414)
          if (type === 'household') {
            const posted = list.filter((p) => p.what !== 'plot' && p.what !== 'cottage' && !p.side);
            for (let i = 0; i < posted.length; i++)
              for (let k = i + 1; k < posted.length; k++)
                if (posted[i].steps.some((x) => posted[k].steps.some((y) => y.kind === x.kind)))
                  bad.push(
                    `plans: household ${id}'s ${posted[i].what} and ${posted[k].what} would post jobs of one key`,
                  );
          }
          if (type === 'household')
            for (const p of list) {
              // a facility's upkeep is small too (sim/facilities upkeep), one a facility
              if (
                p.small &&
                ![
                  'cart',
                  'boat',
                  'tarpit',
                  'well',
                  'loom',
                  'ard',
                  'furnace/bloomery',
                  'furnace/copper',
                  'smithy',
                  'pottery',
                  'tilekiln',
                  'upkeep',
                  'decoration',
                ].includes(p.what)
              )
                bad.push(`plans: household ${id}'s ${p.what} is marked small`);
              if (!p.small && ['cart', 'boat', 'tarpit', 'well', 'furnace/bloomery', 'furnace/copper'].includes(p.what))
                bad.push(`plans: household ${id}'s ${p.what} is not marked small`);
              if (p.small && list.filter((q) => q.what === p.what && q.facility === p.facility).length > 1)
                bad.push(`plans: household ${id} has two ${p.what} plans`);
            }
          if (type === 'household' && list.filter((p) => p.what === 'cottage').length > 1)
            bad.push(`plans: ${type} ${id} has ${list.length} cottage plans`);
          for (const pl of list) {
            const where = `plans: project ${pl.id} of ${type} ${id}`;
            if (
              pl.kind !== 'project' ||
              pl.holder.type !== type ||
              pl.holder.id !== id ||
              ids.has(pl.id) ||
              !(pl.id > 0 && pl.id <= st.plans.projectSeq)
            )
              bad.push(`${where} is misfiled`);
            ids.add(pl.id);
            if (
              !Array.isArray(pl.steps) ||
              !pl.steps.length ||
              !Number.isInteger(pl.open) ||
              pl.open < 0 ||
              pl.open >= pl.steps.length
            ) {
              bad.push(`${where}: open step ${pl.open} of ${pl.steps && pl.steps.length}`);
              continue;
            }
            for (const s of pl.steps) {
              // a step at one place, or at several (a plot's tiles, each with its own steps; VB-123)
              if (
                !KINDS[s.kind] ||
                (s.places ? !s.places.every((q) => tileOk(q.tile)) : !tileOk(s.place) || !(s.hours >= 0))
              )
                bad.push(`${where}: step ${JSON.stringify(s)}`);
            }
            if (!h || h.dissolved) continue;
            for (const good of Object.keys(pl.reserved)) {
              const n = pl.reserved[good],
                why = pl.reasons[good],
                holds = STORES.heldOf(h, good); // iron lies in the holder's metal, not a count (sim/stores)
              if (!(n >= 0) || !['field', 'build'].includes(why)) bad.push(`${where} reserves ${n} ${good} for ${why}`);
              if (why === 'build' && n > holds + 1e-6)
                bad.push(`${where} reserves ${n} ${good}, more than its holder's ${holds}`);
              const sp =
                  type === 'pawn' ? null : (type === 'household' ? st.plans.households : st.plans.villages).get(id),
                why0 = sp && sp.reasons[good];
              const own = !why0
                ? 0
                : why0 === 'seed'
                  ? globalThis.VB['sim/hunger'].seedNeed(st, h, good.split('/')[1]) /* by crop, VB-350 */
                  : sp.reserved[good];
              const projects = list.reduce((x, q) => x + (q.reasons[good] ? q.reserved[good] : 0), 0);
              if (Math.abs(STORES.reserved(st, h, good) - own - projects) > 1e-6)
                bad.push(`${where}: the store's count of ${good} is not its plans'`);
            }
            if (Object.keys(pl.reserved).length !== Object.keys(pl.reasons).length)
              bad.push(`${where}: reservations and reasons disagree`);
          }
        }
    for (const id of st.living) {
      const d = st.pawns[id].diligence;
      if (d !== undefined && !(d >= 0 && d < 1)) bad.push(`pawn ${id}: diligence ${d}`);
    }
  } else bad.push('plans: missing');
  for (const v of st.villages) {
    if (v.green && onRiver(v.center)) bad.push(`villages[${v.id}]: green on river tile ${v.center}`);
    // plots built (village.plots) and under way (the village's project plans, VB-123): numbered in the village, none twice; the timber at the
    // site within range (VB-328); a built one's farmstead exists
    const projects = st.plans && st.plans.projects ? st.plans.projects.village.get(v.id) || [] : [],
      // as sim/expansion's livePlots: the village's own plans and its households' plots for their heirs (VB-255, VB-959)
      live = [
        ...projects.filter((pl) => pl.what === 'plot'),
        ...((st.plans && st.plans.projects && st.plans.projects.heirPlots) || []).filter((pl) => pl.village === v.id),
      ];
    // VB-646: a village's plot cleared with nobody to have it is allotted at a moving round or given back: none stands unclaimed past the
    // rounds it waits (two years, and a year's slack to the next round)
    for (const pl of live)
      if (pl.open >= 1 && pl.to === null && pl.vacant !== undefined && st.t - pl.vacant > 3 * LOADED['sim/rules'].YEAR)
        bad.push(`villages[${v.id}]: plot ${pl.plot} has stood cleared with nobody to have it since ${pl.vacant}`);
    // founding the village (VB-058): a well only with a green; a green under way at most once, only while there is no green: its
    // clearing on a tile of the village's, in use, open ground off any river
    // VB-1584: the well is its tile, on the green (the village's centre), a source on the map, in ground that has one; null for none
    if (v.well !== null && !v.green) bad.push(`villages[${v.id}]: a well without a green`);
    // VB-2137 part 5b: a silted well (its facility fallen in) is no source until rebuilt
    const vwell =
        v.well === null ? null : (st.facilities || []).find((x) => x.tile === v.well && x.kind === 'villagewell'),
      siltedWell = !!vwell && vwell.built === null;
    if (
      v.well !== null &&
      (v.well !== v.center || (st.w.fresh[v.well] === VB['world/water'].FRESH.WELL) === siltedWell)
    )
      bad.push(`villages[${v.id}]: well ${v.well}, centre ${v.center}, not a well on the map (silted ${siltedWell})`);
    const greens = projects.filter((pl) => pl.what === 'green');
    if (
      projects.some(
        (pl) =>
          ![
            'plot',
            'green',
            'villagewell',
            'commons',
            'facility',
            'upkeep',
            'cottage',
            VB['sim/churchstone'].WHAT,
          ].includes(pl.what),
      )
    )
      bad.push(`villages[${v.id}]: a project of an unknown kind`);
    // VB-1937: no settler's cottage plan is left with a village (a farm's own cottage is its site, sim/sites)
    if (projects.some((q) => q.what === 'cottage')) bad.push(`villages[${v.id}]: holds a cottage plan`);
    // a common field under way (VB-100): at most one, its clearing and breaking (none on ground broken before: VB-2383) on one tile, in use
    const commons = projects.filter((pl) => pl.what === 'commons');
    if (
      commons.length > 1 ||
      commons.some(
        (pl) =>
          !['clear,break', 'clear'].includes(pl.steps.map((x) => x.kind).join()) ||
          (pl.steps.length === 1 && !VB['sim/fieldrec'].wasBroken(st.w, pl.steps[0].place)) ||
          pl.steps.some((x) => x.place !== pl.steps[0].place) ||
          !st.used.has(pl.steps[0].place),
      )
    )
      bad.push(`villages[${v.id}]: a common field under way is malformed`);
    if (greens.length > 1 || (greens.length && v.green))
      bad.push(`villages[${v.id}]: ${greens.length} greens under way, well ${v.well}`);
    for (const pl of greens) {
      const t = pl.steps[0].place;
      if (pl.steps.map((x) => x.kind).join() !== 'green') bad.push(`villages[${v.id}]: green shape`);
      if (st.owner[t] !== -v.id - 1 || !st.used.has(t) || onRiver(t) || st.w.water[t])
        bad.push(`villages[${v.id}]: green under way on tile ${t}, not its own open ground`);
    }
    // the village's well under way (Kim, 2 Dec: the alderman's order once the green is cleared): at most one, with the green, on its
    // tile; dug ('well,sweep', its stone by the depth) or rebuilt ('well' alone, at WELL_KEEP.rebuild of the hours, with its own stone)
    const vwells = projects.filter((pl) => pl.what === 'villagewell');
    if (vwells.length > 1 || (vwells.length && !v.green))
      bad.push(`villages[${v.id}]: ${vwells.length} wells under way`);
    for (const pl of vwells) {
      const s0 = pl.steps[0],
        t = s0.place,
        { wellHours, wellStone } = VB['world/water'],
        depth = st.w.waterDepth[t],
        again = pl.steps.length === 1,
        hours = wellHours(depth) * (again ? VB['sim/wells'].WELL_KEEP.rebuild : 1);
      if (pl.steps.map((x) => x.kind).join() !== (again ? 'well' : 'well,sweep') || pl.steps.some((x) => x.place !== t))
        bad.push(`villages[${v.id}]: well under way, shape`);
      if (t !== (v.well ?? v.center)) bad.push(`villages[${v.id}]: well under way on ${t}, not its green or its well`);
      if (!Number.isInteger(s0.brought) || s0.brought < 0 || s0.brought > s0.stone)
        bad.push(`villages[${v.id}]: the well's stone ${s0.brought}`);
      if (s0.stone !== (again ? 0 : wellStone(depth)) || Math.abs(s0.hours - hours) > 1e-9)
        bad.push(`villages[${v.id}]: the well's hours ${s0.hours} and stone ${s0.stone} are not its depth's`);
    }
    // the last work day (VB-120): called at most a year ahead (VB-1768: at least the notice ahead, in the season of the custom's day it
    // stands for), of a kind there is, hours worked by pawns that were born, none negative, and no
    // more than the day's working hours
    const wd = v.workday;
    if (wd) {
      if (
        !Number.isInteger(wd.day) ||
        wd.day > Math.floor(st.t / 24) + VB['sim/rules'].YEAR_DAYS ||
        !['fence', 'commons'].includes(wd.what)
      )
        bad.push(`villages[${v.id}]: work day ${wd.day} ${wd.what}`);
      if (
        wd.of !== undefined &&
        Math.floor(wd.of / VB['sim/rules'].SEASON_DAYS) !== Math.floor(wd.day / VB['sim/rules'].SEASON_DAYS)
      )
        bad.push(`villages[${v.id}]: work day ${wd.day} for ${wd.of}`);
      for (const [id, h] of Object.entries(wd.hoursOf))
        if (!st.pawns[id] || !within(h, 0, 12.5)) bad.push(`villages[${v.id}]: work day hours ${id}: ${h}`);
    }
    const nums = [...(v.plots || []).map((pl) => pl.id), ...live.map((pl) => pl.plot)].sort((a, b) => a - b);
    // a plot given up leaves a gap (sim/expansion plotNumber numbers one past the highest): numbers are distinct, not contiguous
    if (!nums.every((n, i) => Number.isInteger(n) && n >= 0 && (i === 0 || n !== nums[i - 1])))
      bad.push(`villages[${v.id}]: plots numbered ${nums}`);
    for (const pl of live) {
      if (
        pl.what !== 'plot' ||
        pl.steps.length !== 1 + VB['sim/cottageplan'].COTTAGE.length ||
        !pl.steps[0].places ||
        !within(pl.steps[2].wood, -1e5, 1e5)
      )
        bad.push(`villages[${v.id}]: plot ${pl.plot} shape`);
      if (pl.to !== null && !st.pawns[pl.to]) bad.push(`villages[${v.id}]: plot ${pl.plot} allotted to nobody`);
    }
    for (const pl of v.plots || [])
      if (!st.farmsteads[pl.farmstead]) bad.push(`villages[${v.id}]: plot ${pl.id} built without a farmstead`);
    for (const pl of [...(v.plots || []), ...live])
      for (const tr of pl.tiles || pl.steps[0].places) {
        if (onRiver(tr.tile)) bad.push(`villages[${v.id}]: plot ${pl.id ?? pl.plot} on river tile ${tr.tile}`);
      }
  }
  if (wear) {
    let off = 0;
    for (let i = 0; i < N; i++)
      if (!(wear[i] >= 0) || worn[i] > 3 || (wear[i] > 0 && st.w.water[i]) || (worn[i] && !(wear[i] > 0))) off++;
    if (off) bad.push(`w.wear: ${off} tiles with a count or stage out of place`);
  }
};
