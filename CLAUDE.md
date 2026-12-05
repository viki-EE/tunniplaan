# Tunniplaan — notes for Claude Code

Timetable site for Tallinna Õismäe Gümnaasium (scrapes the public EduPage timetable at oismae.edupage.org).
Live: https://viki-ee.github.io/tunniplaan/ · Repo: github.com/viki-EE/tunniplaan

## Layout
- `public/index.html` — the whole UI in one file (CSS + JS, no build step). i18n in `I18N` (en/et/ru/uk; Ukrainian is shown as "UA").
- `public/static-api.js` — on GitHub Pages it answers the page's `/api/*` calls in the browser.
- `server.js` — local Node server (no npm deps): EduPage scrape + normalize, weather, peatus.ee routes/departures, events.
- `scripts/build-static.js` + `scripts/extras.js` — Pages build (hourly check via `.github/workflows/pages.yml` + `scripts/needs-build.js`: rebuilds when data is >3 h old or the last scrape failed): timetable JSON, change history (`data/changes.json`), `.ics` calendars.
- `android/` — plain-Java Android app (WebView of the live site + lesson reminders (exact alarms, lead time from the page) + evening summary at 19:00 (`eve` in the payload) + timetable change alerts (`Changes.java` reads data/changes.json every ~2 h, first check only stores a baseline) + widgets: `LessonWidget` now/next, `DayWidget` whole day, `MenuWidget` today's lunch from data/menu.json, `CountdownWidget` next break/exam/test (`cd` in the payload); app shortcuts in res/xml/shortcuts.xml). The page sends the schedule (`appPayload()`) and menu (`setMenu`) over the `TunniplaanApp` bridge. Built and released by `.github/workflows/android.yml` (APK on Releases). No Android SDK in the cloud sandbox: compile-check Java against stubs, real build happens in Actions.
- `scripts/menu.js` — canteen menu: scrapes PDF links from tallinn.ee/et/oismae-gumnaasium/sookla-menuu, `pdftotext -layout` → caterer table (dishes, allergens, kcal, 🌱 option; fixture in test/fixtures) or plain weekday split (`data/menu.json`, `/api/menu`). www.tallinn.ee shows Cloudflare's bot check to GitHub runners (403), so the build then tries likely PDF names on files.tallinn.ee (`guessLinks`) and reuses links already published. The workflow installs poppler-utils.
- `scripts/menu-i18n.js` — menu translations et → en/ru/uk from a built-in dictionary (DISHES = whole dish names, WORDS = ingredients + compound parts). New dishes fall back to word-by-word; the build log lists them ("Menu translation" warning) so they can be added to DISHES.
- Home page (`S.view === 'home'`, `#home`, the owl in the header or H): `homeHtml()` — bell ruler (`bellState`/`rulerHtml`, highlighter on the period that's on, lunch windows from `LUNCH`), my timetables (selected + favourites, each computed with `withSel`), canteen, coming up, the school right now (`occupancy`), quick links. No entity hero/tabs on it.
- Day/week views: `mergeBlocks` (same lesson across periods, room may change → "001 → 031") and `clusters` (overlapping blocks = parallel groups, shown as one card with a row per group).
- `test/` — all must pass. Quick ones run before every deploy (pages.yml): `api`, `menu`, `ui-smoke`, `lint` (i18n keys/placeholders/dead strings, data-act/t()/icon wiring, design rules, WCAG contrast of the tokens, BREAKS/LUNCH/SCHOOL_DATES/CLASS_TEACHERS vs the timetable, Android resources + bridge), `school-day`, `year` (whole school year 2026/27 for every class/teacher/room vs an independent calendar model, incl. DST and the 12th-grade spring break), `ics` (built calendars parsed per RFC 5545 and expanded date by date vs the page), `fuzz` (random EduPage schools through normalize() + the page, hostile names/XSS, damaged menu PDFs), `android` (app Java compiled on a JVM against `test/android/stubs`, widgets replayed against the page's payload). The long ones are in `.github/workflows/tests.yml` (parallel, nightly with the live timetable): `FULL=1` year/fuzz, `browser.test.js` (Playwright: every view/sheet × widths × scales × themes × languages, a11y, rendered contrast, offline SW, faults, print, perf budget, screenshots artifact) and `mutate.js` (deliberate bugs the tests must catch). Harness: `test/lib/page.js` (page in a vm; `PAGE_MUTATION`, `TIMETABLE=file`), `test/lib/site.js` (Pages build + server). Playwright isn't a dependency: `npm i --no-save playwright` to run the browser test locally.

## Design ("the marked-up timetable")
- Ink on paper; colour only where it means something: subject tabs (`SUBJ_COLORS`), the yellow highlighter `--hl` **only** for what is happening now (current lesson, now cell, today marker, active nav item), `--bad` for changes/errors. No gradients, glows or neon.
- Tokens in `:root` (light) and `:root[data-theme=dark]`; old names (`--panel`, `--acc2`…) are aliases for inline styles in the JS.
- Fira Sans (self-hosted in `public/fonts`, OFL) — one family; times and rooms use tabular figures. Sentence case, no all-caps labels.
- Icons: SVG sprite right after `<body>`, use `ic('name')` in JS. No emoji in the UI or in I18N strings.
- Logo: the school's owl, traced from the emblem into one path (`#i-owl` in the sprite). Header: `currentColor` (black on light, white on dark). App/PWA icons: white owl on black (`icon.svg`, `icon-*.png`, Android `ic_launcher_fg.xml`).
- Day view is one sheet (`.list.tt`) with hairline rows; week grid is one sheet with 1px rules. Phone sheets open from the bottom.

## Rules
- Commit as `viki-EE <viki-EE@users.noreply.github.com>` only. Never use any other name or email, and don't add Co-Authored-By lines (they show up as extra contributors).
- Keep replies short; the owner prefers brief answers.
- EduPage: periods can overlap (period 1 is listed 9:00–10:30); the code clamps them. Substitutions are not published by this school.
- Peatus.ee OTP wants times as HH:MM:SS.
- School breaks are hard-coded in `BREAKS` in index.html (scripts/extras.js reads them from there). 12th grade has no spring break (4th item of the tuple).
- Lunch breaks differ by grade (+ weekday exceptions per class): `LUNCH` / `LUNCH_X` in index.html, from the school's päevakava page. `lspan()` ends the lesson before lunch early (e.g. 11:25); the .ics build reads the same tables.
- Class teachers (`CLASS_TEACHERS`, from the school's Klassijuhatajad page; an EduPage "Klassijuhatamine" lesson wins) and front-desk facts (`SCHOOL_INFO`: library, nurse, canteen, after-school group, contacts) are hard-coded in index.html — update them each school year.
- If you change page code that a mutation in `test/mutate.js` targets, update that mutation's text (it reports "the code it mutates is gone").
- The app's widgets read the clock through `Schedule.now()` (`fakeNow` is for test/android only). App payload items carry `g` (breaks inside a block) so the widget never says "now" during lunch.
- Allergens the user marks in Söökla are `S.settings.allergens` (device only); they go to the app as `alg` so the menu widget can warn.
- Gymnasium course ends 2026/27 (`COURSE_ENDS`, school page "Kursuste ajad gümnaasiumis": dates by lessons a week, 10–11 and 12 separately, half-year courses for 12th) → `courseInfo()` counts a class's weekly lessons per subject (per group when groups differ; `NOT_COURSE` skips class teacher's lesson, after-school group, choirs, hobby groups); shown on the home page and in the Kursused sheet. Update every school year.
- `BREAK_FUN` (kossu-/tantsu-/liikumisvahetunnid run by the student council): no public schedule exists, so it's empty; rows are `[weekday, break number as on päevakava (1 = 10:30–10:45 … 5 = 15:15–15:25), kind, place, grades|null]`. Student council contacts are in `SCHOOL_INFO`.
- Built-in public school dates (national exams for 9th/12th, trimester ends for 1–9) are in `SCHOOL_DATES`. Gymnasium course/half-year grade dates differ per subject, so they are left out on purpose.
