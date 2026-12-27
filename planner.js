/* Integers count local minutes after midnight. Every candidate appends
   a flexible task to an ordered prefix, jumping over fixed appointments. */
const Planner = (() => {
  'use strict';
  const L = typeof module !== 'undefined' ? require('./learning') : Learning;
  const check = (test, msg) => {
    if (!test) throw Error(msg);
  };
  const range = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const pad = (n) => String(n).padStart(2, '0');
  const clock = (m) => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
  const dateKey = (d) => [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-');
  function shift(day, n) {
    const d = new Date(day + 'T12:00:00');
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  const validDate = (d) =>
    typeof d === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    shift(d, 0) === d &&
    d >= '1900-01-01' &&
    d <= '2100-12-31';
  const defaults = () => ({ start: 480, end: 1080, gap: 5, peak: 'Early', resume: null, tasks: [] });
  function cleanTask(t) {
    check(
      t &&
        typeof t.title === 'string' &&
        t.title.trim() &&
        t.title.length <= 100 &&
        !/[\x00-\x1f]/.test(t.title),
      'Task titles need 1–100 characters.',
    );
    check(typeof t.id === 'string' && /^[\w-]{1,60}$/.test(t.id), 'Invalid task identifier.');
    check(
      L.kinds.includes(t.kind) && ['High', 'Normal', 'Low'].includes(t.rank),
      'Choose a category and priority.',
    );
    check(
      range(t.minutes, 1, 720) && range(t.actual, 0, 1440),
      'Check the estimated and actual minutes.',
    );
    for (const key of ['at', 'after', 'by'])
      check(t[key] === null || range(t[key], 0, 1439), 'Check the times for ' + t.title + '.');
    check(
      t.by === null || t.after === null || t.after < t.by,
      'The deadline must follow the earliest start.',
    );
    if (t.at !== null)
      check(
        t.at >= (t.after ?? 0) && t.at + t.minutes <= (t.by ?? 1440),
        'The fixed time conflicts with the time window for ' + t.title + '.',
      );
    return {
      id: t.id,
      title: t.title.trim(),
      kind: t.kind,
      rank: t.rank,
      at: t.at,
      after: t.after,
      by: t.by,
      minutes: t.minutes,
      actual: t.actual,
      estimated: !!t.estimated,
      lockedByLog: !!t.lockedByLog && !!t.actual && t.at !== null,
    };
  }
  function cleanDay(d) {
    check(
      d && range(d.start, 0, 1439) && range(d.end, d.start + 30, 1439),
      'Choose a day of at least 30 minutes ending before midnight.',
    );
    check(
      range(d.gap, 0, 60) && ['Early', 'Midday', 'Late', 'Steady'].includes(d.peak),
      'Check the break and focus settings.',
    );
    check(d.resume === null || range(d.resume, d.start, d.end), 'Resume time must be inside this day.');
    check(Array.isArray(d.tasks) && d.tasks.length <= 32, 'Use up to 32 tasks per day.');
    const tasks = d.tasks.map(cleanTask);
    check(new Set(tasks.map((t) => t.id)).size === tasks.length, 'Task IDs must be unique.');
    const fixed = tasks.filter((t) => t.at !== null).sort((a, b) => a.at - b.at);
    fixed.forEach((t, i) => {
      check(
        t.at >= d.start && t.at + t.minutes <= d.end,
        '“' + t.title + '” falls outside your day. Adjust the hours or fixed time.',
      );
      if (i)
        check(
          fixed[i - 1].at + fixed[i - 1].minutes <= t.at,
          '“' + t.title + '” overlaps “' + fixed[i - 1].title + '”. Move one fixed time.',
        );
    });
    return { start: d.start, end: d.end, gap: d.gap, peak: d.peak, resume: d.resume, tasks };
  }
  function workspace(data) {
    check(
      data?.version === 1 && data.days && typeof data.days === 'object' && !Array.isArray(data.days),
      'Choose a Dayweft backup.',
    );
    const days = {};
    check(Object.keys(data.days).length <= 730, 'This planner stores up to 730 days.');
    for (const [key, day] of Object.entries(data.days)) {
      check(validDate(key), 'Unknown date in backup.');
      days[key] = cleanDay(day);
    }
    return { version: 1, days };
  }
  function history(data) {
    return Object.keys(data.days)
      .sort()
      .flatMap((key) => data.days[key].tasks.filter((t) => t.actual));
  }
  const block = (task, start) => ({ task, start, end: start + task.minutes });
  function firstSlot(t, d, busy, cursor) {
    let start = Math.max(cursor, t.after ?? 0, d.resume ?? d.start);
    for (const pin of busy) {
      if (start + t.minutes + d.gap <= pin.start) break;
      if (start < pin.end + d.gap) start = pin.end + d.gap;
    }
    return start + t.minutes <= Math.min(d.end, t.by ?? d.end) ? start : null;
  }
  const compare = (a, b) => b.value - a.value || a.cursor - b.cursor || b.energy - a.energy;
  function solve(input) {
    const day = cleanDay(input);
    const pins = day.tasks
      .filter((t) => t.at !== null)
      .map((t) => block(t, t.at))
      .sort((a, b) => a.start - b.start);
    const flex = day.tasks.filter((t) => t.at === null && !t.actual);
    const n = flex.length,
      cap = n <= 10 ? 1024 : n <= 16 ? 120 : 55;
    const base = { mask: 0, cursor: day.resume ?? day.start, value: 0, energy: 0, blocks: [] };
    let winner = base,
      frontier = [base],
      explored = 0;
    const peak = { Early: 0.2, Midday: 0.5, Late: 0.8, Steady: 0.5 }[day.peak];
    for (let step = 0; step < n; step++) {
      const next = new Map();
      for (const state of frontier)
        for (let i = 0; i < n; i++) {
          if (state.mask & (1 << i)) continue;
          const t = flex[i],
            start = firstSlot(t, day, pins, state.cursor);
          if (start === null) continue;
          const end = start + t.minutes,
            mask = state.mask | (1 << i);
          const old = next.get(mask),
            cursor = end + day.gap;
          if (old && old.cursor < cursor) continue;
          const offset = ((start + end) / 2 - day.start) / (day.end - day.start);
          const fit = day.peak === 'Steady' ? 0 : 1 - Math.abs(offset - peak);
          const energy =
            state.energy +
            (t.kind === 'Focus' || t.kind === 'Study' ? fit * t.minutes : 0) +
            (t.rank === 'High' ? 20 : 0) * (1 - offset) +
            (t.by !== null ? 10 : 0) * (1 - offset);
          if (old && old.cursor === cursor && old.energy >= energy) continue;
          // One higher priority piece outweighs all 32 pieces of the next class.
          const value = state.value + { High: 1089, Normal: 33, Low: 1 }[t.rank];
          const candidate = {
            mask,
            cursor,
            value,
            energy,
            blocks: state.blocks.concat(block(t, start)),
          };
          next.set(mask, candidate);
          explored++;
        }
      frontier = [...next.values()].sort(compare).slice(0, cap);
      if (!frontier.length) break;
      if (compare(frontier[0], winner) < 0) winner = frontier[0];
    }
    const blocks = pins.concat(winner.blocks).sort((a, b) => a.start - b.start);
    const missed = flex
      .filter((_, i) => !(winner.mask & (1 << i)))
      .map((task) => ({
        task,
        reason:
          firstSlot(task, day, pins, day.start) === null
            ? 'No open window fits'
            : 'Other tasks took the available time',
      }));
    const used = blocks.reduce((m, b) => m + b.task.minutes, 0);
    const logged = day.tasks.filter((t) => t.at === null && t.actual);
    const result = { blocks, missed, logged, used, free: day.end - day.start - used, explored };
    verify(day, result);
    return result;
  }
  // Check a plan directly against its original inputs, independently of search.
  function verify(input, result) {
    const d = cleanDay(input),
      remaining = new Map(d.tasks.map((t) => [t.id, t]));
    let previous = null;
    for (const b of result.blocks) {
      const t = remaining.get(b.task.id);
      check(
        t && Number.isInteger(b.start) && b.end === b.start + t.minutes,
        'Invalid duration or duplicate task.',
      );
      check(
        b.start >= d.start && b.start >= (t.after ?? 0) && b.end <= Math.min(d.end, t.by ?? d.end),
        'Outside time window.',
      );
      check(
        t.at === null ? b.start >= (d.resume ?? 0) : t.at === b.start,
        'Changed appointment or early restart.',
      );
      if (previous)
        check(
          b.start >= previous.end + (t.at === null || previous.free ? d.gap : 0),
          'Overlap or missing break.',
        );
      previous = { end: b.end, free: t.at === null };
      remaining.delete(t.id);
    }
    for (const { task } of result.missed) {
      check(remaining.get(task.id)?.at === null, 'Missing appointment.');
      remaining.delete(task.id);
    }
    for (const task of result.logged || []) {
      const t = remaining.get(task.id);
      check(t?.actual && t.at === null, 'Invalid unscheduled completion.');
      remaining.delete(task.id);
    }
    check(!remaining.size, 'Missing task.');
    return true;
  }
  // Reproducible stress test. Simulated overruns can consume gaps but cannot
  // shift a fixed appointment. A missed deadline or collision fails the run.
  function forecast(input, result, extra = 0) {
    const day = cleanDay(input);
    let seed = 4481;
    const uniform = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed + 0.5) / 4294967296;
    };
    const runs = 400,
      issues = new Map(),
      finishes = [];
    let hits = 0;
    const active = result.blocks.filter((b) => !b.task.actual && b.task.at === null);
    if (!active.length) return { runs: 0, rate: null, weak: null, finish: null };
    for (let k = 0; k < runs; k++) {
      let cursor = day.start,
        fail = false,
        first = true,
        last = null;
      for (const b of result.blocks) {
        const t = b.task;
        if (t.at !== null) {
          if (cursor > b.start && last) {
            fail = true;
            issues.set(last, (issues.get(last) || 0) + 1);
          }
          cursor = b.end;
          last = null;
          continue;
        }
        const jitter = (uniform() + uniform() + uniform() - 1.5) * 0.48 + 0.08;
        const duration = t.actual ? t.minutes : Math.max(1, Math.round(t.minutes * (1 + jitter)));
        const start = Math.max(cursor, b.start) + (first && !t.actual ? extra : 0);
        if (!t.actual) first = false;
        cursor = start + duration;
        last = t.id;
        if (cursor > Math.min(day.end, t.by ?? day.end)) {
          fail = true;
          issues.set(t.id, (issues.get(t.id) || 0) + 1);
        }
      }
      if (!fail) hits++;
      finishes.push(cursor);
    }
    const worst = [...issues].sort((a, b) => b[1] - a[1])[0];
    return {
      runs,
      rate: Math.round((100 * hits) / runs),
      weak: worst ? day.tasks.find((t) => t.id === worst[0]).title : null,
      finish: finishes.sort((a, b) => a - b)[Math.floor(runs * 0.9)],
    };
  }
  // Rebalance the next seven local dates, moving only unfinished work
  // without a fixed start or finish deadline from the selected day.
  // A destination is accepted only when it can still schedule all the
  // work that fit before the insertion. Committed moves only go forward.
  function balance(
    workspaceData,
    date,
    { overflowOnly = false, skipWeekend = false, activeId = null } = {},
  ) {
    const data = workspace(workspaceData);
    const original = data.days[date] || defaults();
    const dates = Array.from({ length: 7 }, (_, i) => shift(date, i)).filter(validDate);
    const rows = dates.map((key, i) => {
      const d = data.days[key] || { ...original, tasks: [], resume: null };
      const before = solve(d),
        weekend = [0, 6].includes(new Date(key + 'T12:00:00').getDay());
      return { key, d, before, plan: before, off: i > 0 && skipWeekend && weekend };
    });
    const source = rows[0];
    const countMissing = (row, id) => row.plan.missed.some((b) => b.task.id === id);
    function protectedTasks(row, next) {
      const ids = new Set(next.blocks.map((b) => b.task.id));
      return row.plan.blocks.every((b) => ids.has(b.task.id));
    }
    const utilization = (d) => d.tasks.reduce((sum, t) => sum + t.minutes, 0) / (d.end - d.start);
    const candidates = original.tasks
      .filter((t) => t.at === null && t.by === null && !t.actual && t.id !== activeId)
      .sort(
        (a, b) =>
          Number(countMissing(source, b.id)) - Number(countMissing(source, a.id)) ||
          ['Low', 'Normal', 'High'].indexOf(a.rank) - ['Low', 'Normal', 'High'].indexOf(b.rank) ||
          b.minutes - a.minutes,
      );
    const moves = [];
    for (const t of candidates) {
      const late = countMissing(source, t.id);
      if (overflowOnly && !late) continue;
      const from = { ...source.d, tasks: source.d.tasks.filter((v) => v.id !== t.id) };
      const reduced = solve(from);
      if (
        !protectedTasks(
          { ...source, plan: { blocks: source.plan.blocks.filter((b) => b.task.id !== t.id) } },
          reduced,
        )
      )
        continue;
      const old = utilization(source.d);
      const choices = rows
        .slice(1)
        .filter((row) => !row.off && row.d.tasks.length < 32 && !row.d.tasks.some((v) => v.id === t.id))
        .map((row) => {
          const d = { ...row.d, tasks: [...row.d.tasks, t] };
          const score = utilization(d) + dates.indexOf(row.key) * 0.045 + (t.rank === 'High' ? 0.17 : 0);
          return { row, d, score };
        })
        .sort((a, b) => a.score - b.score);
      for (const { row, d, score } of choices) {
        if (!late && score >= old) break;
        const next = solve(d);
        if (!next.blocks.some((b) => b.task.id === t.id) || !protectedTasks(row, next)) continue;
        row.d = d;
        row.plan = next;
        source.d = from;
        source.plan = reduced;
        data.days[date] = from;
        data.days[row.key] = d;
        moves.push({ task: t, key: row.key, wasMissed: late });
        break;
      }
    }
    for (const m of moves)
      m.start = rows.find((r) => r.key === m.key).plan.blocks.find((b) => b.task.id === m.task.id).start;
    return { next: workspace(data), moves, rows };
  }
  return {
    balance,
    defaults,
    cleanDay,
    workspace,
    history,
    solve,
    verify,
    forecast,
    clock,
    dateKey,
    validDate,
    shift,
  };
})();
if (typeof module !== 'undefined') module.exports = Planner;
