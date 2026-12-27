const test = require('node:test'),
  assert = require('node:assert/strict');
const P = require('./planner'),
  L = require('./learning'),
  X = require('./exchange');
const day = (tasks = [], more = {}) => ({ ...P.defaults(), tasks, ...more });
const task = (id, props = {}) => ({
  id: String(id),
  title: 'Task ' + id,
  kind: 'Focus',
  minutes: 40,
  actual: 0,
  rank: 'Normal',
  at: null,
  by: null,
  after: null,
  ...props,
});
const model = L.train();
test('short English phrases are classified using labeled neighbors', (t) => {
  const sets = [
    'Focus|prototype the mobile website|edit presentation slides|refactor app code|write a client brief|design a logo|record a new podcast',
    'Admin|pay the water bill|send a payment reminder|update expense spreadsheet|renew transit subscription|sort through emails|check the inbox',
    'People|call grandma|meet Jo for coffee|weekly team catchup|standup with engineers|group meeting|phone my brother',
    'Life|wash laundry|cook pasta|collect groceries|pack a bag|buy bread|clean the fridge',
    'Study|study literature|practice algebra problems|prepare exam flashcards|finish the calculus homework|revise chapter eight|watch the physics lecture',
    'Move|morning yoga|walk around the block|ride my bike|go on a run|play cricket|stretch legs',
  ];
  let correct = 0,
    total = 0;
  for (const set of sets) {
    const [label, ...titles] = set.split('|');
    for (const title of titles) {
      total++;
      if (model.predict(title).kind === label) correct++;
    }
  }
  t.diagnostic(correct + ' / ' + total + ' on this small hand-written regression set');
  assert.ok(correct >= 30);
  assert.equal(model.seedCount, 216);
});
test('personal logging changes both label and duration', () => {
  const record = task('a', { title: 'organize files', kind: 'Study', actual: 95 });
  assert.equal(model.predict(record.title).kind, 'Admin');
  const learned = L.train([record]).predict(record.title);
  assert.equal(learned.kind, 'Study');
  assert.ok(learned.minutes > 65);
  assert.equal(learned.used, 1);
  assert.equal(L.train(Array(260).fill(record)).personalCount, 240);
});
test('unknown titles use a reviewable fallback', () => {
  const r = model.predict('あいうえお');
  assert.ok(r.uncertain);
  assert.equal(r.match, '');
  assert.ok(r.minutes > 0);
});
test('dates, duration, priority, deadlines and starts parse independently', () => {
  const x = L.parse('  ! Study calculus tomorrow 1h30m after 9am by 13:45 ', model);
  assert.equal(x.when, 'tomorrow');
  assert.equal(x.task.minutes, 90);
  assert.equal(x.task.after, 540);
  assert.equal(x.task.by, 825);
  assert.equal(x.task.title, 'Study calculus');
  assert.equal(x.task.rank, 'High');
  assert.equal(L.parse('Call Dad at 12pm 15m', model).task.at, 720);
  assert.equal(L.parse('Lunch today 1 hour 15 minutes', model).task.minutes, 75);
  assert.equal(L.parse('Read a book', model).task.estimated, true);
});
test('rejects impossible times, repeated starts, missing titles and bad durations', () => {
  for (const line of ['Call at 28:90', 'Tea at 8am at 9am', '! 25m', 'Study 0m', 'Meeting 15h'])
    assert.throws(() => L.parse(line, model));
  assert.equal(L.time('12am'), 0);
  assert.equal(L.time('23:59'), 1439);
  assert.equal(L.time('24:00'), null);
});
test('example produces feasible slots and deterministic sensitivity to delay', () => {
  const d = X.seed(),
    r = P.solve(d);
  assert.equal(r.blocks.length, 8);
  assert.equal(r.missed.length, 0);
  assert.equal(r.blocks.find((b) => b.task.title === 'Team check-in').start, 630);
  const a = P.forecast(d, r),
    b = P.forecast(d, r, 40);
  assert.equal(a.runs, 400);
  assert.deepEqual(a, P.forecast(d, r));
  assert.ok(b.rate < a.rate);
});
test('partially overlapping fixed times rejected, touching times preserved', () => {
  assert.throws(() => P.solve(day([task(1, { at: 480 }), task(2, { at: 519 })])), /overlap/);
  const r = P.solve(day([task(1, { at: 480 }), task(2, { at: 520 }), task(3)]));
  assert.equal(r.blocks[2].start, 565);
});
test('shortest feasible prefix leaves enough margin around an appointment', () => {
  const r = P.solve(day([task(1, { minutes: 40 }), task(2, { at: 524 })]));
  assert.equal(r.blocks[1].start, 569);
});
test('the priority objective can displace two low-priority tasks', () => {
  const d = day(
    [task(1, { rank: 'Low' }), task(2, { rank: 'Low' }), task(3, { minutes: 90, rank: 'High' })],
    { end: 570 },
  );
  assert.equal(P.solve(d).blocks[0].task.id, '3');
  assert.equal(P.solve(d).missed.length, 2);
});
test('late recovery keeps fixed slots intact and identifies dropped work', () => {
  const p = X.seed(),
    q = P.solve({ ...p, resume: 970 });
  for (const b of q.blocks)
    assert.ok(b.start === (b.task.at ?? b.start) && (b.task.at !== null || b.start >= 970));
  assert.ok(q.missed.some((b) => b.task.by === 705));
});
test('completed unscheduled work stays off the timeline', () => {
  const r = P.solve(day([task(1, { actual: 34 })]));
  assert.equal(r.blocks.length, 0);
  assert.equal(r.logged.length, 1);
});
test('an empty plan has no simulated probability', () => {
  const d = day(),
    r = P.solve(d);
  assert.equal(P.forecast(d, r).rate, null);
  assert.equal(r.free, 600);
});
test('independent verification catches forged duration, overlap, repeated IDs and a shifted meeting', () => {
  const d = day([task(1), task(2), task(3, { at: 800 })]);
  for (const change of [
    (r) => r.blocks[0].end++,
    (r) => r.blocks.push(r.blocks[0]),
    (r) => r.blocks.pop(),
    (r) => {
      r.blocks[1].start -= 3;
      r.blocks[1].end -= 3;
    },
    (r) => {
      r.blocks[2].start++;
      r.blocks[2].end++;
    },
  ]) {
    const r = P.solve(d);
    change(r);
    assert.throws(() => P.verify(d, r));
  }
});
test('backup validation rejects corrupted records', () => {
  const valid = { version: 1, days: { '2026-06-10': day([task(1)]) } };
  assert.deepEqual(P.workspace(P.workspace(valid)), P.workspace(valid));
  for (const input of [
    {},
    { version: 1, days: { '2025-02-29': day() } },
    { version: 1, days: { '2025-01-01': day([task(1), task(1)]) } },
  ])
    assert.throws(() => P.workspace(input));
  for (const props of [
    { kind: '???' },
    { by: -1 },
    { title: ' ' },
    { rank: 5 },
    { minutes: 0 },
    { actual: -1 },
    { at: 1190 },
    { by: 520, after: 521 },
  ])
    assert.throws(() => P.cleanDay(day([task(1, props)])));
});
test('local dates include leap days and year boundaries', () => {
  assert.equal(P.shift('2024-02-28', 1), '2024-02-29');
  assert.equal(P.shift('2024-12-31', 1), '2025-01-01');
  assert.equal(P.shift('2026-01-01', -1), '2025-12-31');
});
test('export uses local clock times, CRLF and folded, escaped Unicode text', () => {
  const d = day([task(1, { title: 'Team, a;b ' + 'ट'.repeat(65), at: 540 }), task(2, { by: 490 })]);
  const text = X.calendar('2026-06-10', d, new Date('2026-06-09T12:00:00Z'));
  assert.ok(text.includes('20260610T090000'));
  assert.ok(text.includes('Team\\, a\\;b'));
  assert.equal(text.match(/BEGIN:VEVENT/g).length, 1);
  assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(text.endsWith('END:VCALENDAR\r\n'));
});
test('32 tasks accounted for even with signed bit 31', () => {
  const d = day(Array.from({ length: 32 }, (_, i) => task(i, { minutes: 10 })));
  const r = P.solve(d);
  assert.equal(r.blocks.length, 32);
  assert.equal(r.missed.length, 0);
});
// Enumerate all feasible permutations for tiny days using a separate minute
// scan. No solver placement function or dominance rule is reused here.
function exhaustive(d) {
  const fixed = d.tasks.filter((t) => t.at !== null);
  function visit(rem, cursor) {
    let best = 0;
    for (const t of rem) {
      for (
        let s = Math.max(cursor, t.after || 0, d.resume || 0);
        s + t.minutes <= Math.min(t.by ?? d.end, d.end);
        s++
      ) {
        if (fixed.some((f) => s + t.minutes + d.gap > f.at && s < f.at + f.minutes + d.gap)) continue;
        best = Math.max(
          best,
          { Low: 1, Normal: 33, High: 1089 }[t.rank] +
            visit(
              rem.filter((x) => x !== t),
              s + t.minutes + d.gap,
            ),
        );
        break;
      }
    }
    return best;
  }
  return visit(
    d.tasks.filter((t) => t.at === null),
    d.start,
  );
}
test('randomized feasibility checks and exhaustive priority comparison for 80 small days', () => {
  let seed = 491;
  const rand = (n) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 4294967296) * n);
  };
  for (let i = 0; i < 80; i++) {
    const items = Array.from({ length: 5 }, (_, k) =>
      task(k, {
        rank: ['High', 'Normal', 'Low'][rand(3)],
        minutes: 5 + rand(33),
        after: 480 + rand(35),
        by: 530 + rand(84),
      }),
    );
    const d = day([...items, task('pin', { at: 535 + rand(20), minutes: 18 })], {
      end: 620,
      gap: rand(9),
      resume: 480 + rand(20),
    });
    const result = P.solve(d);
    assert.deepEqual(result, P.solve(d));
    assert.equal(
      result.blocks
        .filter((b) => b.task.at === null)
        .reduce((n, b) => n + { Low: 1, Normal: 33, High: 1089 }[b.task.rank], 0),
      exhaustive(d),
    );
  }
});
