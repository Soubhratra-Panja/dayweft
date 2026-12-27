/* Dayweft uses a small supervised nearest-neighbor model. All seed examples
   are written for this project. The local training set never leaves the page. */
const Learning = (() => {
  'use strict';
  const seed = {
    Focus: [
      60,
      'write project proposal|draft product brief|design portfolio website|build a landing page|write report|edit a document|finish slide deck|develop new feature|debug javascript code|implement website changes|review pull requests|design user interface|plan marketing campaign|test mobile app|create graphics|edit podcast audio|prepare client presentation|record video tutorial|write blog article|draw wireframes|refactor code|analyze survey results|edit video|prepare design sketches|build prototype|project planning|finish quarterly report|coding sprint|work on presentation|write research proposal|brainstorm ideas|make sales forecast|prep product demo|write unit tests|prepare pitch deck|outline newsletter',
    ],
    Study: [
      45,
      'revise physics notes|read textbook chapter|study for exam|practice math problems|finish assignment|watch lecture videos|review flashcards|solve practice questions|study calculus|read research paper|complete homework|practice vocabulary|learn python programming|prepare lab report|take mock test|review class notes|practice interview problems|online course lesson|study algorithms|college exam revision|attend class|finish lab assignment|read a book|revise lecture notes|study electrical engineering|practice coding problems|complete problem set|prepare for quiz|work on thesis|learn a language|read chapter|revision session|study chemistry|prepare exam notes|practice guitar|piano practice',
    ],
    Admin: [
      25,
      'reply to emails|clear inbox|pay electricity bill|file tax forms|book train tickets|submit application form|check messages|update calendar|send invoices|sort receipts|renew subscription|plan travel bookings|scan documents|organize files|order office supplies|submit expense report|update task list|review budget|check bank statements|schedule appointments|reply to client email|fill out paperwork|update spreadsheet|book flights|pay rent|send follow up email|organize desktop|sort email|send forms|check notifications|pay fees|print documents|file expenses|inbox cleanup|arrange transport|make shopping list',
    ],
    People: [
      30,
      'call mum|chat with friends|team standup|video meeting with client|call parents|catch up with friends|family phone call|weekly team meeting|project sync|meet friends for coffee|interview with candidate|client check in|one on one meeting|team retrospective|call dad|call mom|meet mentor|conference call|talk with roommate|discuss project with group|team check in|zoom call|meet professor|design review meeting|project meeting|call sister|coffee with Maya|lunch with friends|client call|planning meeting|customer interview|sales call|meet Alex|call family|group discussion|demo with team',
    ],
    Life: [
      35,
      'buy groceries|make dinner|eat lunch|pick up package|cook breakfast|grocery shopping|do laundry|wash dishes|pick up kids|clean kitchen|organize closet|water plants|drop off parcel|commute to campus|ride bus home|pick up prescription|tidy room|meal prep|cook rice|lunch break|collect package|make tea|buy vegetables|evening chores|take out trash|fold clothes|feed cat|dinner break|visit supermarket|get groceries|clean apartment|pack school bag|breakfast|drive to work|cook lunch|run errands',
    ],
    Move: [
      30,
      'walk in park|morning run|workout at gym|practice yoga|go cycling|stretch after work|walk the dog|strength training|go swimming|evening jog|meditate|play football|morning exercise|walk outside|go running|pilates class|dance lesson|cardio workout|evening walk|short walk|play basketball|bike ride|breathing exercises|gym session|meditation break|do stretches|walk to campus|tennis practice|play badminton|take a nap|rest break|go for a hike|go to gym|yoga session|go for a walk|bike to work',
    ],
  };
  const kinds = Object.keys(seed);
  const ignored = new Set(
    'a an my of for on and with the at in to by i need should please this some do from during after before'.split(
      ' ',
    ),
  );
  function tokens(s) {
    const words = (
      s
        .normalize('NFKC')
        .toLowerCase()
        .match(/[\p{L}\p{N}]+/gu) || []
    ).filter((w) => !ignored.has(w) && !/^\d+$/.test(w));
    const features = new Map();
    for (const w of words) {
      features.set('w:' + w, 2);
      const t = '^' + w + '$';
      for (let i = 0; i < t.length - 2; i++) features.set('g:' + t.slice(i, i + 3), 0.57);
    }
    return features;
  }
  function dot(a, b) {
    let result = 0;
    for (const [key, val] of a) result += val * (b.get(key) || 0);
    return Math.min(1, result);
  }
  function train(records = []) {
    const samples = kinds.flatMap((k) => seed[k][1].split('|').map((title) => ({ title, kind: k })));
    // Keep the most recent label for each locally completed title.
    const unique = new Map();
    for (const r of records.slice(-240)) unique.set(r.title.toLowerCase(), r);
    const rows = [...samples, ...unique.values()].map((r) => ({ ...r, features: tokens(r.title) }));
    const freq = new Map();
    for (const r of rows) for (const key of r.features.keys()) freq.set(key, (freq.get(key) || 0) + 1);
    function vector(m) {
      let sq = 0;
      for (const [key, v] of m) {
        const f = v * (1 + Math.log((rows.length + 1) / ((freq.get(key) || 0) + 1)));
        m.set(key, f);
        sq += f * f;
      }
      for (const [key, v] of m) m.set(key, v / Math.sqrt(sq));
      return m;
    }
    rows.forEach((r) => vector(r.features));
    const history = records.slice(-240).map((r) => ({ ...r, features: vector(tokens(r.title)) }));
    function predict(title, override) {
      const q = vector(tokens(title));
      const nearest = rows
        .map((r) => ({ r, sim: dot(q, r.features) }))
        .sort((a, b) => b.sim - a.sim)
        .slice(0, 9);
      const votes = new Map(kinds.map((k) => [k, 0]));
      for (const { r, sim } of nearest)
        votes.set(r.kind, votes.get(r.kind) + sim ** 3 * (r.actual ? 3 : 1));
      const best = nearest[0],
        uncertain = best.sim < 0.17;
      const kind = override || (uncertain ? 'Admin' : [...votes].sort((a, b) => b[1] - a[1])[0][0]);
      let weight = 1.4,
        total = Math.log(seed[kind][0]) * weight,
        used = 0,
        closest = 0;
      history.forEach((r, i) => {
        if (r.kind !== kind) return;
        const sim = dot(q, r.features),
          w = (0.22 + 5 * sim ** 3) * 0.98 ** (history.length - 1 - i);
        weight += w;
        total += w * Math.log(Math.max(5, Math.min(240, r.actual)));
        used++;
        closest = Math.max(closest, sim);
      });
      const minutes = Math.min(240, Math.max(5, Math.round(Math.exp(total / weight) / 5) * 5));
      return { kind, minutes, used, closest, uncertain, match: uncertain ? '' : best.r.title };
    }
    return { predict, seedCount: samples.length, personalCount: history.length };
  }
  function time(s) {
    const match = /^(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?$/i.exec(s.trim());
    if (!match) return null;
    const [, h, m, a] = match;
    if ((a && (+h < 1 || +h > 12)) || (!a && +h > 23)) return null;
    return (a ? (+h % 12) + (a.toLowerCase() === 'pm' ? 12 : 0) : +h) * 60 + (+m || 0);
  }
  function parse(raw, model) {
    let title = raw.trim().replace(/\b(\d+h)(?=\d+m\b)/gi, '$1 ');
    const rank = title.includes('!') ? 'High' : 'Normal';
    const when = /\btomorrow\b/i.test(title)
      ? 'tomorrow'
      : /\btoday\b/i.test(title)
        ? 'today'
        : 'selected';
    const slots = { at: null, after: null, by: null };
    title = title.replace(/\b(at|by|after)\s+(\d{1,2}(?::\d\d)?\s*(?:am|pm)?)\b/gi, (_, word, stamp) => {
      const n = time(stamp);
      const key = word.toLowerCase();
      if (n === null || slots[key] !== null) throw Error('Check the ' + key + ' time in “' + raw + '”.');
      slots[key] = n;
      return ' ';
    });
    let minutes = 0,
      typed = false;
    title = title.replace(/\b(\d+)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/gi, (_, n, unit) => {
      typed = true;
      minutes += Number(n) * (/^h/i.test(unit) ? 60 : 1);
      return ' ';
    });
    title = title
      .replace(/!|\b(today|tomorrow)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[,\-;·]+$/, '')
      .trim();
    if (!title || title.length > 100) throw Error('Give each task a name of 1–100 characters.');
    if (typed && (minutes < 1 || minutes > 720))
      throw Error('Use a duration between 1 and 720 minutes.');
    const guess = model.predict(title);
    return {
      when,
      guess,
      task: {
        title,
        kind: guess.kind,
        minutes: typed ? minutes : guess.minutes,
        rank,
        ...slots,
        actual: 0,
        estimated: !typed,
      },
    };
  }
  return { train, time, parse, kinds };
})();
if (typeof module !== 'undefined') module.exports = Learning;
