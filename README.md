# Dayweft

A browser-based AI day planner that learns how long your tasks take. Paste a rough list, review the estimates, and see how late you can start before appointments collide.

[**Open Dayweft →**](https://soubhratra-panja.github.io/dayweft/) · [Model](learning.js) · [Scheduler](planner.js) · [Checks](https://github.com/Soubhratra-Panja/dayweft/actions)

[![An illustrative Dayweft timeline and its simulated on-time score](preview.jpg)](https://soubhratra-panja.github.io/dayweft/)

## Try the example

Drag **What if I start late?** to 40 minutes. In the built-in example, the share of simulations that finish without a conflict drops from 94% to 41%. Choose **Replan my day** to see what moves. Fixed appointments stay in place. You can cancel or undo the change.

For your own plan, choose **Add tasks** or press **N**. Try these lines.

```text
Draft the presentation by 3pm !
Call Mum at 5pm 20m
Review calculus notes after 10am 45m
Get groceries tomorrow
```

Review the category, duration, times and date. On the initial example, leave **Replace the example tasks** checked to start with just your list. Select the controls next to **Timeline** for working hours, breaks and preferred focus time.

- An exclamation mark sets high priority. Use `at` to pin a task, `after` for the earliest start and `by` for a finish deadline. Use `9am` or `09:00` for an unambiguous time. Dates without a keyword use the selected day.
- Select a title to edit or move it. On desktop, drag an unfinished title to another date in the strip. Copy a day or move unfinished work forward.
- **Balance the next 7 days** previews changes to daily workloads. It searches later days for flexible tasks without finish deadlines. It skips moves that displace an already scheduled task, keeps logged work and appointments in place, and offers filters for overflow and weekends. Times can change within a date. Review the moves before applying them.
- Start a focus timer with the play button. Use the circle in **My tasks** to log actual minutes. A completed time slot stays put, even when the logged time differs. Reopen a task to make it editable.
- Open **Insights** to compare the estimates with actual minutes. Try **Your pace → Details** to see how the model interprets a new title.
- **Files** exports a day as an ICS calendar, prints a schedule and makes a JSON backup. Calendar export uses local clock times and includes scheduled slots only. It does not sync changes back.

## How it works

**Local machine learning.** [learning.js](learning.js) builds normalized TF-IDF vectors of words and character trigrams using 216 original, labeled examples across six categories. Nine nearest neighbors vote with similarity weights. Locally completed examples get more weight. Timing estimates blend a category prior with a weighted geometric mean of observed durations, emphasizing similar titles and later dates. Only the most recent 240 logs by task date are used. Editing an estimate does not supply a training label until you log completion.

Time expressions are parsed by separate English rules. A short or unfamiliar phrase can produce a poor guess. Review the result before adding it. There is no generative model, external API or model download.

**Constraint search.** [planner.js](planner.js) explores ordered task subsets in local minutes. It keeps the earliest finishing prefix for a subset and breaks ties using time-of-day preferences. It prioritizes high, normal and low task counts in that order. Up to ten flexible tasks use a full subset frontier. Larger days use bounded search, which can miss a better plan. A separate pass checks deadlines, pins, buffers and task accounting. The planner supports 32 tasks per day, 730 stored days and same-day time windows.

**Delay simulation.** For each of 400 reproducible runs, each flexible duration is multiplied by `1.08 + 0.48 × (u₁ + u₂ + u₃ − 1.5)`, with three uniform draws. Overruns consume open time. An appointment collision, missed deadline or late finish fails the run. Unscheduled work is excluded. The result is a sensitivity test under chosen assumptions, not a calibrated probability about your life.

## Privacy and portability

Tasks and logs stay in browser storage on this origin. The timer uses session storage and elapsed clock time. Keep the tab open during a session. The app has no account, analytics, or backend. Browser storage is unencrypted and can be cleared. Use one tab at a time and keep personal backups private. Browser storage for local files varies by browser.

## Run and test

Open `index.html` directly, or serve the directory with a static file server. Node.js 24 runs the tests and builds the portable HTML. There are no npm dependencies.

```sh
node --test tests.cjs
node build.cjs
```

The build outputs `dayweft-offline.html`. GitHub Actions also attaches the offline build to successful runs. The tests include an exhaustive reference search for 80 small schedules and a short, hand-written classification set for regression checks. The examples do not establish general classification accuracy.
