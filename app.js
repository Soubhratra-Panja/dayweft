(() => {
  'use strict';
  const P = Planner,
    L = Learning,
    $ = (id) => document.getElementById(id);
  const node = (tag, txt = '', cls = '') => {
    const n = document.createElement(tag);
    if (txt) n.textContent = txt;
    if (cls) n.className = cls;
    return n;
  };
  function icon(id) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(n.namespaceURI, 'use');
    use.setAttribute('href', '#' + id);
    n.setAttribute('aria-hidden', 'true');
    n.append(use);
    return n;
  }
  const button = (label, fn, cls = '') => {
    const b = node('button', label, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const aria = (el, label) => {
    el.title = label;
    el.setAttribute('aria-label', label);
    return el;
  };
  function paint(el, kind) {
    Art.tones[kind].forEach((color, i) =>
      el.style.setProperty(['--color', '--light', '--dark'][i], color),
    );
    return el;
  }
  const today = () => P.dateKey(new Date()),
    dateName = (date, format = { weekday: 'long', day: 'numeric', month: 'short' }) =>
      new Date(date + 'T12:00:00').toLocaleDateString('en-GB', format);
  const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 11);
  const dur = (m) =>
    m < 60 ? m + 'm' : Math.floor(m / 60) + 'h' + (m % 60 ? ' ' + (m % 60) + 'm' : '');
  const total = (arr, key) => arr.reduce((n, t) => n + t[key], 0);
  const copy = (data) => JSON.parse(JSON.stringify(data));
  const dialog = $('modal'),
    form = $('form'),
    fields = $('fields'),
    actions = $('actions');
  const storeKey = 'dayweft-v1',
    timerKey = 'dayweft-focus';
  let date = today(),
    data = { version: 1, days: {} },
    demo = true,
    writable = true,
    saveError = false;
  let day,
    plan,
    model,
    timer = null,
    delay = 0,
    modelDirty = true;
  const undo = [],
    redo = [];
  const notice = (txt = '') => {
    $('notice').textContent = txt;
    $('notice').hidden = !txt;
  };
  try {
    const raw = localStorage.getItem(storeKey);
    if (raw) {
      data = P.workspace(JSON.parse(raw));
      demo = false;
    }
  } catch {
    writable = false;
    saveError = true;
    notice('Browser data could not be read. Use Files to export your changes before closing.');
  }
  if (demo) data.days[date] = P.cleanDay(Exchange.seed());
  const getDay = (src, key) => src.days[key] || P.defaults();
  function save() {
    if (!writable) return;
    try {
      if (demo) localStorage.removeItem(storeKey);
      else localStorage.setItem(storeKey, JSON.stringify(data));
      saveError = false;
    } catch {
      saveError = true;
      notice('Your browser could not save this change. Make a backup under Files.');
    }
  }
  function snapshot() {
    return { data, date, demo };
  }
  function commit(next, key = date, example = false) {
    const validated = P.workspace(next);
    if (!P.validDate(key)) throw Error('Choose a valid date.');
    undo.push(snapshot());
    if (undo.length > 32) undo.shift();
    redo.length = 0;
    data = validated;
    date = key;
    demo = example;
    modelDirty = true;
    delay = 0;
    notice();
    save();
    refresh();
    return true;
  }
  function changeDay(d) {
    return commit({ ...data, days: { ...data.days, [date]: d } });
  }
  function travel(a, b) {
    if (!a.length) return;
    b.push(snapshot());
    const entry = a.pop();
    data = entry.data;
    date = entry.date;
    demo = entry.demo;
    modelDirty = true;
    delay = 0;
    notice();
    save();
    refresh();
  }
  function selectDate(key) {
    if (!P.validDate(key)) {
      notice('Choose a date from 1900 to 2100.');
      return;
    }
    date = key;
    delay = 0;
    notice();
    refresh();
  }
  function protect(fn) {
    try {
      return fn();
    } catch (e) {
      notice(e.message);
    }
  }
  function week() {
    const first = P.shift(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => P.shift(first, i));
  }
  const starterTasks = Exchange.seed().tasks;
  function isExample(t) {
    return (
      !t.actual &&
      t.id.startsWith('example') &&
      starterTasks.some((s) =>
        ['title', 'kind', 'minutes', 'at', 'by', 'after', 'rank'].every((k) => s[k] === t[k]),
      )
    );
  }
  function daysUI() {
    $('today-label').textContent =
      (date === today() ? 'TODAY' : 'DAY PLANNER') + '   /   ' + date.slice(0, 4);
    $('day-title').textContent = dateName(date);
    const example = day.tasks.some(isExample);
    $('example').hidden = !example;
    $('week').replaceChildren(
      ...week().map((key) => {
        const d = getDay(data, key),
          btn = button(
            dateName(key, { weekday: 'short' }),
            () => selectDate(key),
            key === date ? 'selected' : '',
          );
        btn.setAttribute('aria-pressed', key === date);
        btn.disabled = !P.validDate(key);
        aria(btn, dateName(key) + ' · ' + d.tasks.length + (d.tasks.length === 1 ? ' task' : ' tasks'));
        btn.append(node('b', String(+key.slice(-2))));
        const track = node('div', '', 'mini');
        for (const t of d.tasks) {
          const stripe = node('i');
          stripe.style.background = Art.tones[t.kind][0];
          stripe.style.width = (t.minutes / (d.end - d.start)) * 100 + '%';
          track.append(stripe);
        }
        btn.append(track);
        btn.ondragover = (e) => {
          e.preventDefault();
          btn.classList.add('target');
        };
        btn.ondragleave = () => btn.classList.remove('target');
        btn.ondrop = (e) => {
          e.preventDefault();
          btn.classList.remove('target');
          const t = day.tasks.find((v) => v.id === e.dataTransfer.getData('text/dayweft'));
          if (t && !t.actual && key !== date) protect(() => moveTask(t, key));
        };
        return btn;
      }),
    );
  }
  function moveTask(t, key) {
    const other = getDay(data, key);
    commit(
      {
        ...data,
        days: {
          ...data.days,
          [date]: { ...day, tasks: day.tasks.filter((v) => v.id !== t.id) },
          [key]: { ...other, tasks: other.tasks.concat(t) },
        },
      },
      key,
    );
  }
  function draggable(n, t) {
    if (t.actual) return;
    n.draggable = true;
    n.ondragstart = (e) => {
      e.dataTransfer.setData('text/dayweft', t.id);
      e.dataTransfer.effectAllowed = 'move';
    };
  }
  function item(t, slot) {
    const row = paint(node('div', '', (slot ? 'block' : 'task') + (t.actual ? ' done' : '')), t.kind);
    const edit = button('', () => taskForm(t), 'task-info');
    edit.title = 'Edit ' + t.title;
    draggable(edit, t);
    const label = node('span');
    label.append(node('b', t.title));
    const caption = node('small');
    if (slot) {
      caption.textContent =
        P.clock(slot.start) +
        ' – ' +
        P.clock(slot.end) +
        '  ·  ' +
        (t.actual ? dur(t.actual) + ' logged' : t.kind + '  ·  ' + dur(t.minutes));
      edit.append(label, caption);
      row.style.minHeight = Math.max(57, Math.min(102, 46 + t.minutes * 0.44)) + 'px';
      row.append(edit);
      if (t.at !== null && !t.lockedByLog) row.append(icon('pin'));
      if (!t.actual) {
        const play = aria(
          button('', () => focusTask(t), 'icon'),
          'Start focus for ' + t.title,
        );
        play.append(icon('play'));
        row.append(play);
      } else row.append(icon('tick'));
    } else {
      const check = aria(
        button('', () => logForm(t), 'check'),
        (t.actual ? 'Review time for ' : 'Complete ') + t.title,
      );
      if (t.actual) check.append(icon('tick'));
      const detail = t.actual
        ? dur(t.actual) + ' logged'
        : dur(t.minutes) + (t.by !== null ? ' · by ' + P.clock(t.by) : '');
      const dot = paint(node('i', '', 'dot'), t.kind);
      caption.append(dot, document.createTextNode(t.kind + ' · ' + detail));
      label.append(caption);
      edit.append(label);
      if (t.at !== null) edit.append(icon('pin'));
      else if (t.rank === 'High') edit.append(node('strong', '↑', 'flag'));
      row.append(check, edit);
    }
    return row;
  }
  function taskUI() {
    const tasks = day.tasks,
      n = tasks.filter((t) => t.actual).length;
    $('task-count').textContent = tasks.length;
    const fill = node('div');
    fill.style.width = (n / (tasks.length || 1)) * 100 + '%';
    $('progress').replaceChildren(fill);
    $('completion').textContent = n + ' of ' + tasks.length + ' complete';
    $('task-list').replaceChildren(...tasks.map((t) => item(t)));
    $('carry').disabled = tasks.length === n;
    $('balance').disabled = tasks.length === n;
    $('duplicate').disabled = !tasks.length;
    if (!tasks.length) $('task-list').append(button('Add a task', () => taskForm(), 'wide quiet'));
  }
  function timeline() {
    $('day-hours').textContent = P.clock(day.start) + ' – ' + P.clock(day.end);
    $('occupied').textContent = dur(plan.used);
    $('free').textContent = dur(plan.free);
    $('bar').replaceChildren(
      ...plan.blocks.map((b) => {
        const stripe = node('div');
        stripe.style.width = (b.task.minutes / (day.end - day.start)) * 100 + '%';
        stripe.style.background = Art.tones[b.task.kind][0];
        stripe.title = b.task.title + ' · ' + dur(b.task.minutes);
        return stripe;
      }),
    );
    const conflicts = $('conflicts');
    conflicts.replaceChildren();
    conflicts.hidden = !plan.missed.length;
    if (plan.missed.length) {
      conflicts.append(node('b', plan.missed.length + ' unscheduled · edit to adjust'));
      plan.missed.forEach(({ task, reason }) =>
        conflicts.append(button(task.title + ' · ' + reason, () => taskForm(task), 'link')),
      );
    }
    const timeline = $('timeline');
    timeline.replaceChildren();
    if (!plan.blocks.length) {
      const empty = node('div', '', 'empty');
      if (!day.tasks.length) {
        empty.append(
          icon('spark'),
          node('h3', 'What’s on your mind?'),
          node('p', 'Paste a list and review the estimates before scheduling.'),
          button('Add tasks', capture, 'primary'),
          button(
            'Try the example day',
            () =>
              changeDay({
                ...Exchange.seed(),
                tasks: Exchange.seed().tasks.map((t) => ({ ...t, id: 'example' + uid() })),
              }),
            'link',
          ),
        );
      } else
        empty.append(
          node(
            'p',
            plan.missed.length ? 'Nothing fits the current time window.' : 'All tasks are logged.',
          ),
          button('Adjust day settings', settings, 'quiet'),
        );
      timeline.append(empty);
      return;
    }
    let end = day.start;
    function gap(m) {
      const slot = node('div', '', 'gap');
      slot.style.height = (m >= 15 ? Math.min(58, 23 + 0.29 * m) : 8) + 'px';
      if (m >= 15) slot.append(node('span', dur(m) + ' free'));
      timeline.append(slot);
    }
    for (const b of plan.blocks) {
      if (end > day.start || b.start > end) gap(b.start - end);
      const outer = paint(node('div', '', 'slot'), b.task.kind);
      outer.append(node('time', P.clock(b.start)), item(b.task, b));
      timeline.append(outer);
      end = b.end;
    }
    if (day.end > end) gap(day.end - end);
  }
  function forecast() {
    const f = P.forecast(day, plan, delay),
      canvas = $('orbit');
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext('2d');
    ctx.scale(2, 2);
    Art.dial(ctx, width, height, f.rate);
    $('rate').textContent = f.rate === null ? '—' : f.rate + '%';
    $('extra').textContent = '+' + delay + 'm';
    $('outlook').textContent =
      f.rate === null
        ? 'Add a flexible task to run 400 timing simulations.'
        : f.weak
          ? 'Most at risk · ' + f.weak
          : 'All 400 simulations fit within the plan.';
    if (plan.missed.length)
      $('outlook').textContent =
        plan.missed.length + ' unscheduled. Forecast covers scheduled tasks only.';
    $('delay').disabled = !f.runs;
    $('recover').disabled = !day.tasks.length;
  }
  function bars(parent, rows) {
    const max = Math.max(1, ...rows.map((v) => v[1]));
    for (const [kind, value] of rows) {
      const row = paint(node('div', '', 'bar-row'), kind),
        holder = node('div'),
        bar = node('i');
      bar.style.width = (value / max) * 100 + '%';
      holder.append(bar);
      row.append(node('span', kind), holder, node('b', dur(value)));
      parent.append(row);
    }
  }
  function updatePace() {
    const n = model.personalCount;
    $('adapt').textContent = n
      ? 'Using ' + n + ' logged task' + (n === 1 ? '' : 's') + ' to personalize new estimates.'
      : 'Log how long a task took. Dayweft learns from those times on this device.';
    const rows = L.kinds
      .map((kind) => [
        kind,
        total(
          day.tasks.filter((t) => t.kind === kind),
          'minutes',
        ),
      ])
      .filter((v) => v[1])
      .sort((a, b) => b[1] - a[1]);
    $('pace').replaceChildren();
    if (rows.length) $('pace').append(node('small', 'Estimated time by category'));
    bars($('pace'), rows);
  }
  function refresh() {
    day = getDay(data, date);
    plan = P.solve(day);
    if (modelDirty) {
      model = L.train(P.history(data));
      modelDirty = false;
    }
    $('save-state').textContent = saveError
      ? 'Unsaved · export a backup'
      : demo
        ? 'Example workspace · stored after your first edit'
        : 'Saved in this browser · local AI';
    $('undo-btn').disabled = !undo.length;
    $('redo-btn').disabled = !redo.length;
    $('delay').value = delay;
    daysUI();
    taskUI();
    timeline();
    forecast();
    updatePace();
    timerUI();
  }
  $('delay').oninput = (e) => {
    delay = +e.target.value;
    forecast();
  };
  new ResizeObserver(() => {
    if (day) forecast();
  }).observe($('orbit'));
  $('prev').onclick = () => selectDate(P.shift(date, -7));
  $('next').onclick = () => selectDate(P.shift(date, 7));
  $('today').onclick = () => selectDate(today());
  $('undo-btn').onclick = () => travel(undo, redo);
  $('redo-btn').onclick = () => travel(redo, undo);
  document.addEventListener('keydown', (e) => {
    if (dialog.open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      $(e.shiftKey ? 'redo-btn' : 'undo-btn').click();
    }
    if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.altKey && !e.metaKey) {
      e.preventDefault();
      capture();
    }
  });
  function close() {
    dialog.close();
  }
  $('close').onclick = close;
  function open(title, html = '', submit = null, action = 'Save', large = false) {
    dialog.classList.toggle('large', large);
    $('form-title').textContent = title;
    fields.innerHTML = html;
    actions.replaceChildren();
    $('error').textContent = '';
    if (submit) actions.append(button('Cancel', close), node('button', action, 'primary'));
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!submit) return;
      try {
        if (submit() !== false) close();
      } catch (e) {
        $('error').textContent = e.message;
      }
    };
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;
  }
  const set = (id, value) => ($(id).value = value);
  const timeInput = (label, id, required = false) =>
    `<label>${label}<input type="time" id="${id}" ${required ? 'required' : ''}></label>`;
  const dateInput = (id, label = 'Date') =>
    `<label>${label}<input id="${id}" type="date" required min="1900-01-01" max="2100-12-31"></label>`;
  const choices = (values) => values.map((k) => '<option>' + k + '</option>').join('');
  const readTime = (id) => ($(id).value ? L.time($(id).value) : null);
  const setTime = (id, t) => set(id, t === null ? '' : P.clock(t));
  const info = (txt, style = 'box') => fields.append(node('p', txt, style));
  $('date').onclick = () => {
    open('Go to a day', dateInput('go'), () => selectDate($('go').value), 'Open day');
    set('go', date);
  };
  $('fresh').onclick = () =>
    protect(() => changeDay({ ...day, tasks: day.tasks.filter((t) => !isExample(t)), resume: null }));
  $('one-task').onclick = () => taskForm();
  $('plan-tab').onclick = () => {
    if (innerWidth <= 670) $('timeline').scrollIntoView({ block: 'start' });
    else $('day-title').scrollIntoView({ block: 'center' });
  };
  function settings() {
    open(
      'Day settings',
      `<div class="set">${timeInput('Start', 'start', true)}${timeInput('End', 'end', true)}</div>
 <div class="set"><label>Break between tasks (min)<input type="number" required id="gap" min="0" max="60"></label>
 <label>Best focus time<select id="peak">${choices(['Early', 'Midday', 'Late', 'Steady'])}</select></label></div>
 ${timeInput('Resume flexible tasks from (optional)', 'resume')}
 <p>These settings apply to the selected day. Fixed appointments can touch. Flexible tasks leave the chosen break around them.</p>`,
      () =>
        changeDay({
          ...day,
          start: readTime('start'),
          end: readTime('end'),
          gap: +$('gap').value,
          peak: $('peak').value,
          resume: readTime('resume'),
        }),
    );
    for (const k of ['start', 'end', 'resume']) setTime(k, day[k]);
    set('gap', day.gap);
    set('peak', day.peak);
  }
  $('hours').onclick = settings;

  function taskForm(t) {
    const existing = !!t;
    if (t?.actual) {
      logForm(t);
      return;
    }
    t = t || {
      id: uid(),
      title: '',
      minutes: 30,
      rank: 'Normal',
      kind: 'Admin',
      at: null,
      by: null,
      after: null,
      estimated: false,
      actual: 0,
    };
    open(
      existing ? 'Edit task' : 'Add a task',
      `<label>Task<input id="title" required maxlength="100" autocomplete="off"></label>
 <button type="button" class="wide quiet" id="suggest">Suggest category and time</button>
 <div class="set"><label>Minutes<input type="number" id="mins" required min="1" max="720"></label><label>Category<select id="kind">${choices(L.kinds)}</select></label>
 <label>Priority<select id="rank">${choices(['High', 'Normal', 'Low'])}</select></label>${dateInput('on')}</div>
 <div class="set trio">${timeInput('Fixed start', 'at') + timeInput('Earliest start', 'after') + timeInput('Finish by', 'by')}</div>
 <p>Leave times blank to let the scheduler choose. A fixed start pins the task to that time.</p><p id="why" class="box tinted" hidden></p>`,
      () => {
        const key = $('on').value;
        const edited = {
          ...t,
          title: $('title').value,
          rank: $('rank').value,
          minutes: +$('mins').value,
          kind: $('kind').value,
          by: readTime('by'),
          after: readTime('after'),
          at: readTime('at'),
          estimated,
        };
        if (existing && key !== date) {
          moveTask(edited, key);
          return;
        }
        const target = getDay(data, key);
        commit(
          {
            ...data,
            days: {
              ...data.days,
              [key]: {
                ...target,
                tasks: existing
                  ? target.tasks.map((v) => (v.id === t.id ? edited : v))
                  : target.tasks.concat(edited),
              },
            },
          },
          key,
        );
      },
      existing ? 'Save task' : 'Add task',
    );
    let estimated = t.estimated;
    set('title', t.title);
    set('mins', t.minutes);
    set('on', date);
    for (const key of ['kind', 'rank']) set(key, t[key]);
    for (const key of ['at', 'by', 'after']) setTime(key, t[key]);
    $('mins').oninput = () => (estimated = false);
    $('suggest').onclick = () => {
      if (!$('title').value.trim()) {
        $('title').focus();
        return;
      }
      const pred = model.predict($('title').value);
      set('kind', pred.kind);
      set('mins', pred.minutes);
      estimated = true;
      $('why').textContent = explanation(pred);
      $('why').hidden = false;
    };
    if (existing)
      actions.prepend(
        button(
          'Delete',
          () => {
            changeDay({ ...day, tasks: day.tasks.filter((v) => v.id !== t.id) });
            close();
          },
          'danger',
        ),
      );
    $('title').focus();
  }
  function explanation(pred) {
    const origin = pred.uncertain
      ? 'Weak match. Check this suggestion.'
      : 'Closest example · “' + pred.match + '”.';
    return (
      origin +
      (pred.used
        ? ' Time adjusted using ' +
          pred.used +
          ' completed ' +
          pred.kind.toLowerCase() +
          (pred.used === 1 ? ' task.' : ' tasks.')
        : ' Time starts with the category default.')
    );
  }
  function capture() {
    open(
      'What needs doing?',
      `<p>Add one task per line. Use <b>at</b> for a fixed time, <b>by</b> for a deadline, <b>after</b> for a start window and <b>!</b> for high priority. Unmarked tasks go on the selected day.</p>
 <label>Your list<textarea id="notes" rows="6" maxlength="5000" required placeholder="Draft the presentation by 3pm !&#10;Call Mum at 5pm 20m&#10;Get groceries tomorrow"></textarea></label>
 <p>The model suggests categories and minutes. Dates and time phrases use English rules. Review everything before saving.</p>`,
      () => {
        const raw = $('notes').value;
        const lines = raw
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        if (!lines.length || lines.length > 32) throw Error('Enter 1–32 lines at a time.');
        review(
          lines.map((s) => L.parse(s, model)),
          raw,
        );
        return false;
      },
      'Review suggestions',
    );
    $('notes').focus();
  }
  $('capture').onclick = capture;
  function review(rows, raw) {
    open(
      'Review suggestions',
      '<p>Each time is in minutes. Adjust the suggestions or remove fixed times that conflict with your schedule.</p>',
      () => {
        const next = copy(data);
        if ($('replace-demo')?.checked)
          next.days[date].tasks = next.days[date].tasks.filter((t) => !isExample(t));
        for (const [i, { task }] of rows.entries()) {
          const key = $('when' + i).value;
          const d = next.days[key] ?? P.defaults();
          const entry = {
            ...task,
            id: uid(),
            title: $('name' + i).value,
            kind: $('k' + i).value,
            minutes: +$('m' + i).value,
            at: readTime('a' + i),
            after: readTime('e' + i),
            by: readTime('b' + i),
            rank: $('r' + i).value,
            estimated: task.estimated && task.minutes === +$('m' + i).value,
          };
          d.tasks.push(entry);
          next.days[key] = d;
        }
        const first = $('when0').value;
        commit(next, first);
        if (rows.some((_, i) => $('when' + i).value !== date))
          notice('Saved across multiple days. Select a day in the week strip to see its tasks.');
      },
      'Schedule tasks',
      true,
    );
    if (day.tasks.some(isExample)) {
      const label = node('label', '', 'chip'),
        box = node('input');
      box.type = 'checkbox';
      box.id = 'replace-demo';
      box.checked = demo;
      label.append(box, 'Replace the example tasks on the selected day');
      fields.append(label);
    }
    rows.forEach(({ task, guess, when }, i) => {
      const panel = node('div', '', 'entry');
      panel.innerHTML = `<label>Task ${i + 1}<input id="name${i}" required maxlength="100"></label>
  <div class="labels"><label>Category<select id="k${i}">${choices(L.kinds)}</select></label>
  <label>Minutes<input id="m${i}" required type="number" min="1" max="720"></label>${dateInput('when' + i)}</div>
  <details><summary>Times and priority</summary><div class="set">${timeInput('Fixed start', 'a' + i) + timeInput('Earliest start', 'e' + i) + timeInput('Finish by', 'b' + i)}
  <label>Priority<select id="r${i}">${choices(['High', 'Normal', 'Low'])}</select></label></div></details>`;
      fields.append(panel);
      set('name' + i, task.title);
      set('k' + i, task.kind);
      set('m' + i, task.minutes);
      set('r' + i, task.rank);
      set('when' + i, when === 'tomorrow' ? P.shift(today(), 1) : when === 'today' ? today() : date);
      setTime('a' + i, task.at);
      setTime('b' + i, task.by);
      setTime('e' + i, task.after);
      const parts = [
        ['at', task.at],
        ['after', task.after],
        ['by', task.by],
      ]
        .filter((v) => v[1] !== null)
        .map(([k, v]) => k + ' ' + P.clock(v));
      panel.querySelector('summary').textContent =
        [...parts, task.rank + ' priority'].join(' · ') + '  ›';
      panel.querySelector('details').ontoggle = (e) => {
        if (e.target.open) e.target.querySelector('summary').textContent = 'Times and priority';
      };
      panel.append(
        node(
          'small',
          task.estimated
            ? explanation(guess)
            : 'Duration from your note. ' +
                (guess.uncertain ? 'Check the category.' : 'Closest example · “' + guess.match + '”.'),
        ),
      );
    });
    actions.firstChild.replaceWith(
      button('Back to notes', () => {
        capture();
        set('notes', raw);
      }),
    );
  }
  function replan() {
    const first = plan.blocks.find((b) => b.task.at === null && !b.task.actual);
    const now = new Date();
    const local = now.getHours() * 60 + now.getMinutes();
    const start = first?.start ?? day.resume ?? day.start;
    const proposed = Math.max(
      day.start,
      Math.min(
        day.end,
        delay ? start + delay : date === today() && local < day.end ? Math.max(local, start) : start,
      ),
    );
    open(
      'Replan my day',
      `<p>Flexible work moves after your restart. Fixed appointments and logged slots stay in place.</p>
 <div class="set">${timeInput('Restart at', 'restart', true)}<label>Break (min)<input type="number" id="padding" min="0" max="60" required></label></div>
 <div class="box" id="comparison"></div><p>Changes only apply to this day. Use Undo to restore the previous plan.</p>`,
      () => {
        changeDay(candidate());
      },
      'Apply schedule',
    );
    setTime('restart', proposed);
    set('padding', day.gap);
    const candidate = () => ({ ...day, resume: readTime('restart'), gap: +$('padding').value });
    function compare() {
      const box = $('comparison');
      box.replaceChildren();
      try {
        const alt = P.solve(candidate());
        box.append(node('b', alt.blocks.length + ' scheduled · ' + alt.missed.length + ' left out'));
        for (const t of day.tasks) {
          const from = plan.blocks.find((b) => b.task.id === t.id),
            to = alt.blocks.find((b) => b.task.id === t.id);
          if (from?.start === to?.start && to) continue;
          const line = node(
            'p',
            t.title +
              ' · ' +
              (from ? P.clock(from.start) : 'Unscheduled') +
              ' → ' +
              (to ? P.clock(to.start) : 'Unscheduled'),
          );
          if (!to) line.style.color = '#a23540';
          box.append(line);
        }
        if (box.childElementCount === 1) box.append(node('p', 'All current start times stay the same.'));
      } catch (e) {
        box.textContent = e.message;
      }
    }
    $('restart').oninput = $('padding').oninput = compare;
    compare();
    actions.prepend(
      button(
        'Clear restart',
        () => {
          changeDay({ ...day, resume: null });
          close();
        },
        'link',
      ),
    );
  }
  $('recover').onclick = replan;
  $('balance').onclick = () => {
    let candidate;
    open(
      'Balance the next 7 days',
      `<p>Preview moving flexible work to lighter days. Appointments, completed tasks, tasks with deadlines and an active timer stay on their dates. Other start times may shift.</p>
    <label class="chip"><input type="checkbox" id="only-overflow">Only move tasks that don’t fit</label>
    <label class="chip"><input type="checkbox" id="skip-weekends">Keep weekends free of new tasks</label>
    <div class="box" id="balance-chart"></div><div class="box tinted" id="moves"></div>`,
      () => {
        if (!candidate?.moves.length) return false;
        commit(candidate.next);
        notice(
          'Moved ' +
            candidate.moves.length +
            (candidate.moves.length === 1 ? ' task.' : ' tasks.') +
            ' Choose Undo to restore the previous week.',
        );
      },
      'Apply moves',
      true,
    );
    function preview() {
      const chart = $('balance-chart'),
        moves = $('moves');
      chart.replaceChildren();
      moves.replaceChildren();
      actions.lastChild.disabled = true;
      $('error').textContent = '';
      try {
        candidate = P.balance(data, date, {
          overflowOnly: $('only-overflow').checked,
          skipWeekend: $('skip-weekends').checked,
          activeId: timer?.id,
        });
        chart.append(node('small', 'Scheduled minutes before → after'));
        for (const row of candidate.rows) {
          const line = node('div', '', 'week-load'),
            graph = node('div'),
            before = node('i'),
            after = node('i');
          const span = row.d.end - row.d.start;
          before.style.width = (100 * row.before.used) / span + '%';
          after.style.width = (100 * row.plan.used) / span + '%';
          graph.append(before, after);
          line.append(
            node('span', dateName(row.key, { weekday: 'short', day: 'numeric' })),
            graph,
            node('b', row.before.used + ' → ' + row.plan.used),
          );
          chart.append(line);
        }
        if (!candidate.moves.length)
          moves.append(node('p', 'No eligible move improves the plan with these settings.'));
        for (const m of candidate.moves)
          moves.append(
            node(
              'p',
              m.task.title +
                ' → ' +
                dateName(m.key, { weekday: 'short', day: 'numeric', month: 'short' }) +
                ' at ' +
                P.clock(m.start),
            ),
          );
        const left = candidate.rows[0].plan.missed.length;
        if (left) moves.append(node('p', left + ' still unscheduled on the original day.'));
        actions.lastChild.disabled = !candidate.moves.length;
      } catch (e) {
        $('error').textContent = e.message;
      }
    }
    $('only-overflow').onchange = $('skip-weekends').onchange = preview;
    preview();
  };
  function transfer(move) {
    open(
      move ? 'Move unfinished work' : 'Copy a day',
      dateInput('target', 'Destination') +
        `<p>${move ? 'Move unfinished tasks to another day. Fixed starts will become flexible.' : 'Copy the tasks and time windows without completion logs. An empty destination inherits these day settings.'}</p>
 <label class="chip"><input id="loosen" type="checkbox">Clear earliest starts and deadlines</label>`,
      () => {
        const key = $('target').value;
        if (key === date) throw Error('Choose a different date.');
        const other = data.days[key] || { ...day, tasks: [], resume: null };
        const incoming = day.tasks
          .filter((t) => !move || !t.actual)
          .map((t) => ({
            ...t,
            id: move ? t.id : uid(),
            actual: 0,
            lockedByLog: false,
            at: move || t.lockedByLog ? null : t.at,
            ...($('loosen').checked ? { by: null, after: null } : {}),
          }));
        const next = { ...data.days, [key]: { ...other, tasks: other.tasks.concat(incoming) } };
        if (move) next[date] = { ...day, tasks: day.tasks.filter((t) => t.actual) };
        commit({ ...data, days: next }, key);
      },
      move ? 'Move tasks' : 'Copy tasks',
    );
    set('target', P.shift(date, 1));
  }
  $('carry').onclick = () => transfer(true);
  $('duplicate').onclick = () => transfer(false);
  function logForm(t, minutes) {
    const slot = plan.blocks.find((b) => b.task.id === t.id);
    open(
      t.actual ? 'Review time' : 'Finish task',
      `<div id="log-label" class="box"></div>
 <label>Actual minutes<input id="actual" type="number" min="1" max="1440" required></label>
 <p>The original slot stays on the timeline. The model uses your actual time when estimating similar new tasks.</p>`,
      () => {
        const entry = {
          ...t,
          actual: +$('actual').value,
          lockedByLog: t.lockedByLog || (t.at === null && !!slot),
          at: t.at ?? slot?.start ?? null,
        };
        changeDay({ ...day, tasks: day.tasks.map((v) => (v.id === t.id ? entry : v)) });
        if (timer?.id === t.id) clearTimer();
      },
      t.actual ? 'Update time' : 'Log completion',
    );
    $('log-label').textContent = t.title + ' · planned ' + dur(t.minutes);
    set('actual', minutes ?? (t.actual || t.minutes));
    if (t.actual)
      actions.prepend(
        button(
          'Reopen',
          () => {
            changeDay({
              ...day,
              tasks: day.tasks.map((v) =>
                v.id === t.id
                  ? { ...v, actual: 0, at: v.lockedByLog ? null : v.at, lockedByLog: false }
                  : v,
              ),
            });
            close();
          },
          'link',
        ),
      );
  }
  function keepTimer() {
    try {
      if (timer) sessionStorage.setItem(timerKey, JSON.stringify(timer));
      else sessionStorage.removeItem(timerKey);
    } catch {}
  }
  function clearTimer() {
    timer = null;
    keepTimer();
    $('running').hidden = true;
  }
  function timerTask() {
    if (!timer) return null;
    return data.days[timer.key]?.tasks.find((t) => t.id === timer.id && !t.actual);
  }
  function seconds() {
    return Math.max(0, Math.floor((timer.ms + (timer.start ? Date.now() - timer.start : 0)) / 1000));
  }
  function timerUI() {
    const t = timerTask();
    if (!t) {
      if (timer) clearTimer();
      return;
    }
    const elapsed = seconds(),
      text =
        String(Math.floor(elapsed / 60)).padStart(2, '0') + ':' + String(elapsed % 60).padStart(2, '0');
    $('running').hidden = false;
    $('running-text').textContent = t.title + ' · ' + text + (timer.start ? '' : ' · paused');
    if (dialog.open && $('timer-dial')) {
      $('elapsed').textContent = text;
      $('timer-dial').style.background =
        'conic-gradient(#6151df ' + Math.min(100, (elapsed / (t.minutes * 60)) * 100) + '%,#eae7fd 0)';
    }
  }
  function focusTask(t) {
    const active = timerTask();
    if (!active) {
      timer = { id: t.id, key: date, ms: 0, start: Date.now() };
      keepTimer();
    }
    const task = timerTask();
    open(
      'Focus session',
      '<div class="timer-title" id="timer-label"></div><div id="timer-dial"><div id="elapsed"></div></div>',
    );
    $('timer-label').textContent = task.title + ' · ' + dur(task.minutes);
    if (active && active.id !== t.id)
      info('A session is already open. Finish or discard it to start a different task.');
    else
      info(
        'The timer keeps running when you close this panel. Keep the tab open. Finish to review and log the time.',
      );
    actions.append(
      button(
        'Discard',
        () => {
          clearTimer();
          close();
        },
        'danger',
      ),
      button(timer.start ? 'Pause' : 'Resume', () => {
        if (timer.start) {
          timer.ms += Date.now() - timer.start;
          timer.start = null;
        } else timer.start = Date.now();
        keepTimer();
        focusTask(task);
      }),
      button(
        'Finish',
        () => {
          if (timer.start) {
            timer.ms += Date.now() - timer.start;
            timer.start = null;
            keepTimer();
          }
          selectDate(timer.key);
          logForm(task, Math.min(1440, Math.max(1, Math.round(seconds() / 60))));
        },
        'primary',
      ),
    );
    timerUI();
  }
  $('open-timer').onclick = () => {
    if (timerTask()) focusTask(timerTask());
  };
  setInterval(timerUI, 500);

  function insights() {
    open('Week in review', '', null, '', true);
    const keys = week(),
      all = keys.flatMap((k) => getDay(data, k).tasks),
      done = all.filter((t) => t.actual);
    const planned = total(done, 'minutes'),
      actual = total(done, 'actual');
    const stats = node('div', '', 'set');
    for (const [n, label] of [
      [done.length + ' / ' + all.length, 'Tasks completed'],
      [dur(actual), 'Time logged'],
    ]) {
      const box = node('div', '', 'box');
      box.append(node('div', n, 'metric'), node('small', label));
      stats.append(box);
    }
    fields.append(stats);
    const daily = keys.map((key) => total(getDay(data, key).tasks, 'actual')),
      peak = Math.max(1, ...daily);
    const chart = node('div', '', 'chart');
    daily.forEach((n, i) => {
      const col = node('div', dur(n)),
        h = node('i');
      h.style.height = (90 * n) / peak + 'px';
      col.append(h, dateName(keys[i], { weekday: 'short' }));
      chart.append(col);
    });
    fields.append(chart);
    if (!done.length) info('Use the circles in My tasks to log minutes and start seeing trends.');
    else {
      info(
        'For completed tasks you planned ' +
          dur(planned) +
          ' and logged ' +
          dur(actual) +
          '. ' +
          (actual === planned
            ? 'Your totals match.'
            : dur(Math.abs(actual - planned)) +
              (actual > planned ? ' over the estimate.' : ' under the estimate.')),
        'box tinted',
      );
      const logs = node('div');
      bars(
        logs,
        L.kinds
          .map((k) => [
            k,
            total(
              done.filter((t) => t.kind === k),
              'actual',
            ),
          ])
          .filter((v) => v[1]),
      );
      fields.append(logs);
    }
    actions.append(button('How the model learns', modelInfo, 'quiet'), button('Done', close, 'primary'));
  }
  $('insights').onclick = insights;
  function modelInfo() {
    open(
      'Your local model',
      `<p><b>Task classifier.</b> Dayweft compares words and short letter sequences to labeled examples. The nine closest matches vote for a category. Your completed tasks add examples with extra weight.</p>
 <p><b>Duration estimates.</b> Each category starts with a default. The estimate blends that with logged times for similar work, giving more weight to similar titles and later dates. Existing tasks keep the minutes you approved.</p>
 <div class="box tinted" id="train-count"></div>
 <label>Try a task name<input id="probe" maxlength="100" placeholder="Review calculus notes"></label>
 <div class="box" id="result"></div>
 <p>The model handles short English tasks best. It can guess wrong. You can always change the category and minutes.</p>`,
    );
    $('train-count').textContent =
      model.seedCount +
      ' starter examples · ' +
      model.personalCount +
      ' of your logs in use (up to 240).';
    const predict = () => {
      const name = $('probe').value.trim();
      const g = model.predict(name);
      $('result').textContent = name
        ? g.kind + ' · ' + dur(g.minutes) + ' · ' + explanation(g)
        : 'Type a task to inspect the model’s suggestion.';
    };
    $('probe').oninput = predict;
    predict();
  }
  $('model').onclick = modelInfo;
  $('explain').onclick = () => {
    open(
      'Reading the forecast',
      `<p><b>What the percentage means</b></p>
 <p>Dayweft tries 400 repeatable simulations using the flexible tasks currently on your timeline. Each duration varies around its estimate, with a small bias toward overruns. Fixed and completed slots stay put.</p>
 <p>A run succeeds if the flexible tasks finish by their deadlines and the day’s end without running into a fixed slot. Delays can use up open gaps, including breaks. The slider delays the first remaining flexible task.</p>
 <p>These are illustrative assumptions. The score excludes unscheduled tasks and cannot predict the chance that a real day goes as planned.</p>`,
    );
    info(plan.explored + ' candidate schedule updates considered for this day.', 'box tinted');
  };
  $('help').onclick = () => {
    open(
      'Plan a day',
      `<p><b>1. Capture.</b> Tap Add tasks or press N. Try “Finish assignment by 4pm !”, “Call Dad at 5pm 20m” and “Buy groceries tomorrow” on separate lines. Review every suggestion.</p>
 <p><b>2. Adjust.</b> Tap a title to edit its date, priority and time limits. Set a fixed start to pin it. You can drag unfinished titles to another day in the week strip on desktop. Use the controls beside Timeline to change your day’s hours.</p>
 <p><b>3. Stress-test.</b> Move the delay slider. Replan previews new times without moving fixed slots. Unscheduled tasks stay in the list until you edit or move them.</p>
 <p><b>4. Focus.</b> Press the play button to start a timer or tap the circle beside a task to log actual minutes. The local model learns from those entries. Insights summarizes the selected week.</p>
 <p><b>5. Keep a copy.</b> Use Files for a backup or calendar export. Changes are local to this browser. Use one tab at a time. Undo and redo last until reload.</p>`,
    );
    actions.append(button('Try the model', modelInfo, 'quiet'), button('Done', close, 'primary'));
  };
  function download(text, mime, ext) {
    const a = node('a');
    a.download = 'dayweft-' + date + '.' + ext;
    a.href = URL.createObjectURL(new Blob([text], { type: mime }));
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  }
  function files() {
    open(
      'Files and backup',
      '<p>Your planner stays in this browser. Keep a backup before clearing site data or switching devices. Backups include titles and logged minutes in plain text.</p>',
    );
    function add(title, caption, fn, disabled = false) {
      const btn = button(title, fn, 'option');
      btn.disabled = disabled;
      btn.append(node('small', caption));
      fields.append(btn);
    }
    add(
      'Calendar file · ICS',
      'Scheduled slots on this day in local clock time. Import once to avoid duplicates.',
      () => download(Exchange.calendar(date, day), 'text/calendar;charset=utf-8', 'ics'),
      !plan.blocks.length,
    );
    add('Print this day', 'Timeline with times and outstanding conflicts.', () => {
      close();
      window.print();
    });
    add('Download backup · JSON', 'All saved days, timing preferences and completion logs.', () =>
      download(JSON.stringify(data, null, 2), 'application/json', 'json'),
    );
    add('Restore backup', 'Review a Dayweft JSON file before replacing this workspace.', () => {
      $('upload').value = '';
      $('upload').click();
    });
  }
  $('files').onclick = files;
  $('upload').onchange = async () => {
    const file = $('upload').files[0];
    if (!file) return;
    try {
      if (file.size > 16000000) throw Error('This file is larger than 16 MB.');
      const incoming = P.workspace(JSON.parse(await file.text()));
      if (!dialog.open) return;
      open(
        'Restore backup?',
        '<p>This replaces the open workspace. Undo is available until you reload the page.</p>',
        () => {
          commit(incoming, Object.keys(incoming.days).sort().at(-1) || today());
          clearTimer();
        },
        'Restore',
      );
      info(
        Object.keys(incoming.days).length +
          ' saved days · ' +
          P.history(incoming).length +
          ' completed tasks.',
      );
    } catch (e) {
      $('error').textContent = e instanceof SyntaxError ? 'Invalid JSON file.' : e.message;
    }
  };
  try {
    timer = JSON.parse(sessionStorage.getItem(timerKey) || 'null');
  } catch {}
  refresh();
})();
