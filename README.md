# Õismäe Gümnaasium · Tunniplaan

**https://viki-ee.github.io/tunniplaan/**

A faster, friendlier way to read the [Õismäe Gümnaasium EduPage timetable](https://oismae.edupage.org/timetable/) on a phone or a computer. Not an official school site: everything on it comes from what the school, the city and the state publish.

![Tunniplaan](public/og-2.png)

## What it does
- **Home** (tap the owl): the school day as a ruler of bells with the current period marked, who is at lunch, your classes and teachers right now, today's lunch, what's coming up, how many classes are in lessons and which rooms are free, the latest school news (all ~580 items since 2020, searchable, linked to the school website) and quick links.
- **Day**: what's on now, how many minutes are left and what's next. Back-to-back lessons are merged, and parallel group lessons (girls' and boys' PE, language groups) share one card with a row per group, room changes included (001 → 031).
- **Week**: a grid on a computer, a day-by-day list on a phone.
- **Live**: every class, teacher or room right now, or at any period. Find free rooms.
- **Teachers**: who's at school today, who's teaching right now, who has a day off.
- **Stats**: lessons and hours a week, the busiest day, first and last lessons, free periods, subjects, teachers and rooms.
- **Meet**: compare classes and teachers to find common free time.
- **Söökla**: this week's school lunch and after-school group menu, day by day, read from the PDFs on the [school's menu page](https://www.tallinn.ee/et/oismae-gumnaasium/sookla-menuu) and translated to English, Russian and Ukrainian. Tap a dish for kcal, protein, fat, carbs and allergens. Mark your allergens and dishes that contain them are flagged (on the page and in the app's menu widget).
- **Events**: school breaks, public holidays, national exams (9th and 12th grade) and trimester ends are built in. You can add your own tests, homework or trips; they stay on your device, and you can send one to classmates as a link.
- **Bus**: the best bus from your address (typed, or your phone's location) to arrive in time for the first lesson, or home after the last one, with other options and a Google Maps link; live departures from Kullerkupu, Meelespea and Rukkilille, nearest stop first (via peatus.ee).
- **Weather** for the trip to school and back, with what-to-wear tips.
- **Courses** (grades 10–12): when each subject's course ends, from the school's 2026/27 table and the class's lessons a week.
- **School info**: the class teacher and their room under a class's name; a sheet with library and nurse hours, the canteen, the after-school group and contacts.
- **Lunch breaks** per class: the lesson before lunch ends early (e.g. 11:25), as the school's day plan says.
- **Timetable changes**: when EduPage's timetable changes, a pill shows exactly what moved.
- **Calendar subscription**: Google Calendar, iPhone or Outlook keep a class's or teacher's timetable up to date (breaks and holidays left out), or download it as an .ics file.
- Also: a "my groups" filter, notes per subject, a pack-your-bag checklist, a focus mode with a big clock and a bells sheet.
- Estonian first, then English, Russian and Ukrainian. Dark, black (OLED), light or automatic theme, adjustable size. Installable as an app, and it still opens offline.

### Print or save as an image
The print icon (also on Events, Söökla, Bells and Courses) opens a preview. What it shows is exactly what gets printed or saved, in colour or black and white:
- **Day** (A4 upright) and **Week** (A4 sideways; a double lesson is one block, a class's lunch break is a row)
- **Planner**: the week with lines under every lesson to write homework in, and a notes column
- **Mini**: the week small, four on one A4 page with cut lines, to glue into a notebook
- **Wallpaper**: the week sized for your phone's screen, leaving room for the lock screen clock, light or dark. In the app it can be set as the lock screen straight away.
- **Month**: school breaks, public holidays, national exams, trimester ends and (grades 10–12) course ends, plus anything you added in Events
- **Year**: the whole school year on one page, with ten small months and lists of the breaks and dates. Public dates only.
- **Menu**, by week (ingredients and allergens, with yours highlighted) or by day (every dish with portion, kcal, protein, fat and carbs, the day's total and how its energy splits), with your class's lunch break
- **Bells**: every lesson's times and the breaks between them, and the lunch breaks by grade with your class's marked
- **Courses** (grades 10–12): each subject's lessons a week and the dates its courses end

*Show* switches turn parts off: rooms, teachers or classes, events, the lunch row, the class teacher, ingredients and the QR code. Printed sheets carry a QR code that opens the same timetable online.

## Android app
Download **tunniplaan.apk** from [Releases](https://github.com/viki-EE/tunniplaan/releases/latest) on your phone, open it and allow installing from your browser if Android asks. The app shows the same site and adds:
- **Widgets** (long-press the home screen → Widgets → Tunniplaan; all of them can also go on the lock screen where the phone allows it): *now / next* lesson, the *whole day* with the current lesson highlighted, *Söökla* with today's lunch (tomorrow's after school) and *coming up* (days until the next break, exam or a test you added). Two small ones (2×1, down to 1×1) fit the lock screen and a Galaxy Z Flip's cover screen: *where next* (the room of the lesson that's on or comes next, in big letters) and *next bell* (a live countdown to the end of the lesson or the start of the next one).
- **App shortcuts**: long-press the app icon for Täna, Nädal, Söökla and Buss.
- **Notifications** (in Settings): 5, 10 or 15 minutes before each lesson (one per time slot, even with group lessons), an optional *evening summary* at 19:00 (tomorrow's lessons, the first one and its room, gym kit, lunch and anything you added in Events) and an alert when your class's, teacher's or room's timetable changes.
- **Set as lock screen** for the wallpaper print, and printing or sharing any print straight from the app.
- **Updates itself**: it checks this repo's Releases every few hours and installs a newer version. Android asks once to allow it ("install unknown apps" for Tunniplaan); from Android 12 on, later updates go in without asking. The timetable, menu and everything else on the site never need an update: the app shows the live site.

GitHub Actions builds the app from `android/` (`.github/workflows/android.yml`). The signing key (`android/release.jks`) is public on purpose, so only install the APK from this repo's Releases page.

**iPhone:** open the site in Safari → Share → *Add to Home Screen*.

## How it works
GitHub Actions (`.github/workflows/pages.yml`) checks every hour (05–21 Tallinn time) whether the published data is older than 3 hours or the last build couldn't reach EduPage (`scripts/needs-build.js`). If so, it runs `scripts/build-static.js`, which downloads the public timetable from EduPage and the canteen menu PDFs from tallinn.ee (turned into text with `pdftotext`), and publishes `public/` plus `data/*.json` to GitHub Pages. The menu is read from the caterer's PDFs and checked (every school day has dishes, the dishes add up to each day's total); a week that can't be read right is shown as the PDF's text with a link instead, and the run fails so it gets noticed. Dishes the built-in dictionary doesn't know are machine translated (MyMemory) and remembered. Because GitHub often runs those hourly checks late, a menu watch (`.github/workflows/menu-watch.yml`) looks for the new week's menu every 10 minutes on school-day mornings and deploys as soon as it's out. Every menu is also kept in `archive/menus/` (the PDF, its text and what the reader made of it; `.github/workflows/menu-archive.yml`, Mondays): 68 weeks back to September 2025, in all the layouts and with all the typing slips the caterer has made, and the tests read every one of them. Weather, address search and buses are fetched straight from the visitor's browser. Your own events and settings stay in your browser; to publish events for the whole school, commit an `events.json` to the repo root.

## Run it on your own computer
Needs Node 18+ (no `npm install`). The menu needs `pdftotext` (poppler) on the PATH; without it, Söökla just links the PDFs.

    node server.js        # then open http://localhost:3000

On Windows, double-click `start.bat`. Use `start-phone.bat` to also open it from a phone on the same Wi-Fi (the phone button shows a QR code). In local mode, events are shared through `events.json` with everyone using that computer's server.

Optional environment variables: `SCHOOL=oismae`, `PORT=3000`, `YEAR=2026`, `HOST=0.0.0.0`, `SCHOOL_ADDRESS` or `SCHOOL_LAT` + `SCHOOL_LON`, `STOP_NAMES`, `DATA_DIR`. `?demo=1` shows made-up data, and `/api/debug` shows what EduPage answered.

## Files
    server.js                 scrapes and normalizes EduPage, local API (weather, routes, events), serves the UI
    public/index.html         the whole UI (no build step)
    public/static-api.js      the API's stand-in in the browser on GitHub Pages
    scripts/build-static.js   builds the Pages site into _site/
    scripts/extras.js         timetable change history and .ics calendar files
    scripts/menu.js           canteen menu: finds the week's PDFs on tallinn.ee, pdftotext → days
    scripts/menu-i18n.js      menu translations (built-in dictionary, et → en/ru/uk)
    scripts/menu-archive.js   keeps every week's menu PDF in archive/menus/ and reads them all again
    scripts/menu-history.js   every dish ever served (data/menu-history.json, for a page that isn't linked)
    scripts/menu-vocab.txt    the translation of every dish name in the archive (new ones added by machine)
    scripts/upkeep.js         opens an issue when something needs updating by hand (news, next school year)
    seed/timetable.json       fallback copy if EduPage can't be reached
    seed/news.json            copy of the school's news list
    android/                  Android app (WebView, widgets, reminders), plain Java
    test/                     tests (see below)

## Tests
Quick ones run before every deploy: `node test/<name>.test.js` for api, menu, news, out, lint, school-day, year, ics, fuzz and android, plus `node test/ui-smoke.js`. The long ones run in GitHub Actions ("Tests", in parallel and every night with the live timetable): `FULL=1` year and fuzz, `test/browser.test.js` (Playwright; `npm i --no-save playwright` first), `test/clicks.test.js` and `test/mutate.js`.

- **api / menu / news**: EduPage scraping and clean-up, menu PDFs (including a blocked menu page and every archived menu), the news copy and its search
- **ui-smoke**: every view and the main clicks on a small fake page, and a first visit opening in Estonian
- **lint**: translations complete in 4 languages, every button wired, design rules, colour contrast, school data against the timetable, Android resources
- **school-day / year**: the whole school (every class, teacher and room) round the clock, nights, evenings, weekends and days off included, and through every day of the school year: breaks, holidays, the 12th-grade spring break, daylight saving, app reminders
- **ics**: calendar files checked against the calendar standard and, date by date, against what the page shows
- **fuzz**: hundreds of random (and hostile) schools and damaged menu PDFs; nothing breaks, nothing is left unescaped
- **out**: every print and image for every class, teacher and room in 4 languages: every lesson, date and dish on it, nothing outside the picture, readable QR codes
- **android**: the app's widgets on a plain JVM, fed with the page's real data, must show what the page shows, every 10 minutes round the clock
- **browser**: every view and sheet at 280–1920 px, 100–160 %, light and dark, website and app; accessibility, contrast, offline, printing, speed
- **clicks**: a simulated visitor presses every button on every screen (phone, computer and app), then presses at random
- **mutate**: deliberate bugs that the tests must catch

## Keyboard
`/` search · `← →` day · `[ ]` week · `T` today · `H` home · `D W L S M` views · `E B P` events, bus, teachers · `K` focus · `F` favourite · `1–9` favourites · `+ −` size · `?` help · `Esc` close
