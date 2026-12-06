# Õismäe Gümnaasium · Tunniplaan

**→ https://viki-ee.github.io/tunniplaan/**

A faster, friendlier way to read the [Õismäe Gümnaasium EduPage timetable](https://oismae.edupage.org/timetable/), on your phone or computer. Not an official school site.

![Tunniplaan](public/og-2.png)

## What it does
- **Today**: what's on now, how many minutes are left, what's next. Back-to-back lessons are merged, and parallel group lessons sit side by side.
- **Week**: a grid on a computer, a day-by-day list on a phone. Prints on one A4 page.
- **Print or share as an image** (the print icon; also on Events and Söökla), in colour or black & white, printed exactly as the preview shows:
  - **Day** (A4 upright) and **Week** (A4 sideways; double lessons as one block, the class's lunch break as a row)
  - **Planner**: the week with lines under every lesson for homework, the day's tests and homework, a notes column
  - **Mini**: the usual week small, four on one A4 page with cut lines, to glue into a notebook
  - **Wallpaper**: the usual week sized for the phone's screen with room for the lock screen clock, light or dark; in the app it can be set as the lock screen straight away
  - **Month**: tests, homework, trips, holidays, school breaks, exams and (grades 10–12) course ends
  - **Year**: the whole school year on one page: ten small months with breaks, holidays, exams and school dates, and the lists beside them
  - **Coming up**: the next four weeks of tests, homework and school dates as a checklist with boxes to tick
  - **Menu** by week (ingredients and allergens; the ones you marked stand out) or by day (every dish with portion, kcal, protein, fat, carbs, the day's total and how its energy splits), with your class's lunch break
  - **Bells**: every lesson's times and breaks, and the lunch breaks by grade with your class's marked (also from the Bells sheet)
  - **Courses** (grades 10–12): each subject's lessons a week and the dates its courses end (also from the Courses sheet)
  - Printed sheets carry a QR code that opens the same timetable online.
  - *Show* switches turn parts off: rooms, teachers or classes, events, the lunch row, the class teacher, ingredients, the QR code.
- **Live**: every class, teacher or room right now (or at any period). Find free rooms.
- **Teachers**: who's at school today, who's teaching right now, who has a day off.
- **Events**: tests, homework, trips. School breaks and public holidays are built in. Share an event with classmates as a link.
- **Bus**: routes from your address to the first lesson and back, plus live departures from Kullerkupu, Meelespea and Rukkilille (via peatus.ee).
- **Menu (Söökla)**: this week's school lunch and after-school group menu, day by day, read from the PDFs on the [school's menu page](https://www.tallinn.ee/et/oismae-gumnaasium/sookla-menuu). Tap a dish for kcal, protein, fat, carbs and allergens. Translated to English, Russian and Ukrainian. Today's lunch also shows on the Day view. Mark your allergens and dishes that have them are flagged (on the page and in the app's menu widget).
- **Home page** (tap the owl): the school day as a ruler of bells with the current period marked, who is at lunch, your classes and teachers right now, today's lunch, what's coming up, how many classes are in lessons and rooms free, the latest school news (all ~580 items since 2020, searchable, linked to the school website), quick links.
- **Courses (grades 10–12)**: when each subject's course ends and its grade is set, from the school's 2026/27 table and the class's lessons a week.
- **Class teacher and school info**: the class teacher and their room under a class's name; a Kooli info sheet with library and nurse hours, canteen, after-school group and contacts.
- **Group lessons** (girls/boys PE, language groups) are shown as one card with a row per group, including room changes (001 → 031).
- **Bottom bar** on phones: pick your 4 views in Settings.
- **Weather** for the trip to school and back, with what-to-wear tips.
- **Meet**: compare classes and teachers to find common free time.
- Groups filter ("my groups"), notes per subject, a pack-your-bag checklist, a focus mode with a big clock, the bell schedule and a calendar (.ics) export.
- **Calendar subscription**: Google Calendar, iPhone or Outlook keep your class's or teacher's timetable up to date (breaks and holidays left out).
- **Timetable changes**: if EduPage's timetable changes, a ⚠️ pill shows exactly what moved.
- Lunch breaks per class (the lesson before lunch ends early, e.g. 11:25), national exam dates for 9th and 12th grade, trimester ends.
- Estonian, English, Russian and Ukrainian. Dark, black (OLED), light or auto theme, adjustable size. Installable as an app, and it still opens offline.

## Android app
Download **tunniplaan.apk** from [Releases](https://github.com/viki-EE/tunniplaan/releases/latest) on your phone, open it and allow installing from your browser if Android asks. The app shows the same site, and adds:
- **Widgets** (long-press the home screen → Widgets → Tunniplaan; all of them can also go on the lock screen where the phone allows it): *now / next* lesson, the *whole day* with the current lesson highlighted, *Söökla* with today's lunch (tomorrow's after school), and *coming up* (days until the next break, exam or test). Two small ones (2×1, down to 1×1) for the lock screen and a Galaxy Z Flip's cover screen: *where next* (the room of the lesson that's on or comes next, big) and *next bell* (a live countdown to the end of the lesson or the next one).
- **App shortcuts**: long-press the app icon → Täna, Nädal, Söökla, Buss.
- **Notifications** (Settings): 5, 10 or 15 minutes before each lesson (one per time slot even with group lessons); an optional *evening summary* at 19:00 (tomorrow's lessons, first lesson and room, gym kit, tests, lunch); and an alert when your class's / teacher's / room's timetable changes.
GitHub Actions builds the app from `android/` (`.github/workflows/android.yml`).
The signing key (`android/release.jks`) is public on purpose, so only install the APK from this repo's Releases page.

**iPhone:** open the site in Safari → Share → *Add to Home Screen*.

## How it works
GitHub Actions (`.github/workflows/pages.yml`) checks every hour (05–21 Tallinn time) whether the published data is older than 3 hours or the last build couldn't reach EduPage (`scripts/needs-build.js`), and if so runs `scripts/build-static.js`. The script downloads the public timetable from EduPage and the canteen menu PDFs from tallinn.ee (turned into text with `pdftotext`), and publishes `public/` plus `data/*.json` to GitHub Pages. Weather, address search and buses are fetched straight from the visitor's browser. Events and settings stay in that browser; to publish school-wide events, commit an `events.json` to the repo root.

## Run it on your own computer
Needs Node 18+ (no `npm install`). The menu view needs `pdftotext` (poppler) on the PATH; without it, it just links the PDFs.

    node server.js        # then open http://localhost:3000

On Windows, double-click `start.bat`. Use `start-phone.bat` to also open it from a phone on the same Wi-Fi (📱 shows a QR code). In local mode, events are shared through `events.json` with everyone using that computer's server.

Optional env vars: `SCHOOL=oismae`, `PORT=3000`, `YEAR=2026`, `HOST=0.0.0.0`, `SCHOOL_ADDRESS` or `SCHOOL_LAT`+`SCHOOL_LON`, `STOP_NAMES`, `DATA_DIR`. `?demo=1` shows fake data, and `/api/debug` shows what EduPage answered.

## Files
    server.js                 scrapes + normalizes EduPage, local API (weather, routes, events), serves the UI
    public/index.html         the whole UI (no build step)
    public/static-api.js      browser stand-in for the API on GitHub Pages
    scripts/build-static.js   builds the Pages site into _site/
    scripts/extras.js         timetable change history + .ics calendar files
    scripts/menu.js           canteen menu: finds the week's PDFs on tallinn.ee, pdftotext → days
    scripts/menu-i18n.js      menu translations (built-in dictionary, et → en/ru/uk)
    seed/timetable.json       fallback copy if EduPage can't be reached
    android/                  Android app (WebView + widget + reminders), plain Java
    test/                     tests (see below)

## Tests
Quick (run before every deploy): `node test/<name>.test.js` for api, menu, news, out, lint, school-day, year, ics, fuzz, android, and `node test/ui-smoke.js`.
Long (GitHub Actions "Tests", in parallel and every night with the live timetable): `FULL=1` year and fuzz, `test/browser.test.js` (Playwright, every screen in 4 languages; `npm i --no-save playwright` first), `test/clicks.test.js` (a simulated visitor presses every button on every screen, then presses at random) and `test/mutate.js` (deliberate bugs the tests must catch).

- **lint** – translations complete in 4 languages, every button wired, design rules, colour contrast, school data vs the timetable, Android resources
- **school-day / year** – the whole school (every class, teacher, room) through a day, and through every day of the school year: breaks, holidays, the 12th-grade spring break, daylight saving, app reminders
- **ics** – calendar files checked against the calendar standard and, date by date, against what the page shows
- **fuzz** – hundreds of random (and hostile) schools and damaged menu PDFs: nothing breaks, nothing unescaped
- **out** – every printed sheet and image, for every class, teacher and room in 4 languages: every lesson, event and dish on it, nothing outside the picture, the QR codes
- **android** – the app's widgets on a plain JVM, fed with the page's real data, must show what the page shows
- **browser** – every view and sheet at 280–1920 px, 100–160 %, light/dark, website/app; accessibility, contrast, offline, print, speed

## Keyboard
`/` search · `← →` day · `[ ]` week · `T` today · `D W L S M E B P` views · `K` focus · `+ −` size · `F` favourite · `1–9` favourites · `?` help
