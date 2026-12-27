const Exchange = (() => {
  'use strict';
  const P = typeof module !== 'undefined' ? require('./planner') : Planner;
  const seed = () => ({
    ...P.defaults(),
    start: 510,
    end: 1080,
    gap: 10,
    tasks: [
      ['Design the project dashboard', 'Focus', 80, 'High', null, null, 705],
      ['Team check-in', 'People', 30, 'Normal', 630],
      ['Reply to client emails', 'Admin', 25, 'Normal', null, null, 750],
      ['Lunch break', 'Life', 50, 'Normal', 750],
      ['Study signal processing', 'Study', 65, 'High', null, 805, 990],
      ['Plan the next sprint', 'Focus', 45, 'Normal', null, 810],
      ['Pick up groceries', 'Life', 30, 'Low', null, 960],
      ['Evening walk', 'Move', 25, 'Low', null, 990],
    ].map(([title, kind, minutes, rank, at = null, after = null, by = null], i) => ({
      title,
      kind,
      minutes,
      rank,
      at,
      after,
      by,
      id: 'example' + i,
      actual: 0,
      estimated: false,
    })),
  });
  const escapeText = (s) =>
    s.replaceAll('\\', '\\\\').replaceAll(',', '\\,').replaceAll(';', '\\;').replace(/\r?\n/g, '\\n');
  function fold(s) {
    const bytes = new TextEncoder();
    let out = '',
      n = 0;
    for (const ch of s) {
      const size = bytes.encode(ch).length;
      if (n + size > 75) {
        out += '\r\n ';
        n = 1;
      }
      out += ch;
      n += size;
    }
    return out;
  }
  function calendar(date, plan, now = new Date()) {
    if (!P.validDate(date)) throw Error('Choose a date.');
    const stamp = now
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z/, 'Z');
    const time = (m) => date.replaceAll('-', '') + 'T' + P.clock(m).replace(':', '') + '00';
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Dayweft//Daily plan//EN',
      'CALSCALE:GREGORIAN',
    ];
    for (const { task, start, end } of P.solve(plan).blocks) {
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + date + '-' + task.id + '@dayweft.local',
        'DTSTAMP:' + stamp,
        'DTSTART:' + time(start),
        'DTEND:' + time(end),
        'SUMMARY:' + escapeText(task.title),
        'CATEGORIES:' + task.kind,
        'END:VEVENT',
      );
    }
    return lines.concat('END:VCALENDAR', '').map(fold).join('\r\n');
  }
  return { calendar, seed };
})();
if (typeof module !== 'undefined') module.exports = Exchange;
