# Tunniplaan — notes for Claude Code

Timetable site for Tallinna Õismäe Gümnaasium (scrapes the public EduPage timetable at oismae.edupage.org).
Live: https://viki-ee.github.io/tunniplaan/ · Repo: github.com/viki-EE/tunniplaan

## Layout
- `public/index.html` — the whole UI in one file (CSS + JS, no build step). i18n in `I18N` (en/et/ru/uk; Ukrainian is shown as "UA").
- `public/static-api.js` — on GitHub Pages it answers the page's `/api/*` calls in the browser.
- `server.js` — local Node server (no npm deps): EduPage scrape + normalize, weather, peatus.ee routes/departures, events.
- `scripts/build-static.js` + `scripts/extras.js` — Pages build (3×/day via `.github/workflows/pages.yml`): timetable JSON, change history (`data/changes.json`), `.ics` calendars.
- `android/` — plain-Java Android app (WebView of the live site + lesson reminders + widgets: `LessonWidget` now/next, `DayWidget` whole day, `MenuWidget` today's lunch from data/menu.json; app shortcuts in res/xml/shortcuts.xml). The page sends the schedule (`appPayload()`) and menu (`setMenu`) over the `TunniplaanApp` bridge. Built and released by `.github/workflows/android.yml` (APK on Releases). No Android SDK in the cloud sandbox: compile-check Java against stubs, real build happens in Actions.
- `scripts/menu.js` — canteen menu: scrapes PDF links from tallinn.ee/et/oismae-gumnaasium/sookla-menuu, `pdftotext -layout` → caterer table (dishes, allergens, kcal, 🌱 option; fixture in test/fixtures) or plain weekday split (`data/menu.json`, `/api/menu`). www.tallinn.ee shows Cloudflare's bot check to GitHub runners (403), so the build then tries likely PDF names on files.tallinn.ee (`guessLinks`) and reuses links already published. The workflow installs poppler-utils.
- `scripts/menu-i18n.js` — menu translations et → en/ru/uk from a built-in dictionary (DISHES = whole dish names, WORDS = ingredients + compound parts). New dishes fall back to word-by-word; the build log lists them ("Menu translation" warning) so they can be added to DISHES.
- Day/week views: `mergeBlocks` (same lesson across periods, room may change → "001 → 031") and `clusters` (overlapping blocks = parallel groups, shown as one card with a row per group).
- `test/` — `node test/api.test.js`, `node test/ui-smoke.js` and `node test/menu.test.js` (all must pass).

## Rules
- Commit as `viki-EE <viki-EE@users.noreply.github.com>` only. Never use any other name or email, and don't add Co-Authored-By lines (they show up as extra contributors).
- Keep replies short; the owner prefers brief answers.
- EduPage: periods can overlap (period 1 is listed 9:00–10:30); the code clamps them. Substitutions are not published by this school.
- Peatus.ee OTP wants times as HH:MM:SS.
- School breaks are hard-coded in `BREAKS` in index.html (scripts/extras.js reads them from there).
