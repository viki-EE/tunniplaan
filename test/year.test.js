'use strict';
process.env.TZ = 'Europe/Tallinn';
// Replays the whole school year 2026/27 (1 Sept – 30 June, every calendar day) for every class, teacher and
// room of the real timetable, using the page's own code, and checks it against an independent model of
// the school calendar written here (public holidays computed from Easter, BREAKS, the 12th-grade spring-break
// exception). Covers both daylight-saving switches (25 Oct 2026, 28 Mar 2027).
//
//   off days: the page says "no school" exactly when the model does (per grade; teachers/rooms with
//             12th-grade lessons keep working in the spring break, and only those lessons happen)
//   status:   on school days the first lesson is "now" when it starts; on off days nothing is live
//   hero:     never prints undefined/NaN/null/{placeholders}; on an off day it names the break/holiday
//   app:      reminder items only on school days, ordered, start = the lesson's local time even after a DST switch,
//             evening summaries at 19:00 the day before, countdowns ordered and relevant to the grade
//   next school day (what the page opens on): never a weekend, holiday or break
//
// FULL=1 checks every entity every day; the default (deploy gate) samples every entity on a rotating subset of days.
const assert = require('assert');
const { loadPage, seed, reporter, badText } = require('./lib/page');
const { holidaysOf } = require('../scripts/extras.js');

const FULL = !!process.env.FULL;
const R = reporter('school year');
let stats_home = 0;
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
const wdOf = (s) => (new Date(s + 'T12:00:00').getDay() + 6) % 7;

(async () => {
  const t0 = Date.now();
  const P = await loadPage({ settings: { lang: 'et', evening: true } });
  const tt = seed();
  const BREAKS = P.ev('BREAKS');
  // in-page helpers (the page's lexical scope is shared with code run later in the same vm context)
  P.ev(`globalThis.__T = {
    sel(type, id) { S.sel = { type, id }; S.wk = 0; S.day = 0; },
    at(t) { window.__NOW = t; },
    ls() { const e = entOf(S.sel.type, S.sel.id); return lessonsFor(e).filter(visible); },
    status() { const st = status(__T.ls()); return { live: !!st.live, next: !!st.next, off: st.off ? st.off.title : null, liveStart: st.live ? lspan(st.live)[0] : null }; },
    noSchool(d) { const x = noSchool(d); return x ? x.title : null; },
    hero() { const e = entOf(S.sel.type, S.sel.id), ls = __T.ls(); return heroHtml(e, ls, status(ls)); },
    dayMins(wd, d) { const e = entOf(S.sel.type, S.sel.id); return dayClusters(lessonsFor(e).filter(visW).filter((l) => !breakSkips(l, d)), wd).map((c) => [c.start, c.end]); },
    payload() { return appPayload(); },
    nextSchoolDay() { const n = nextSchoolDay(); return iso(dateOfDay(n.day, n.wk)); },
    render(view) { S.view = view; render(); return document.querySelector('#app').innerHTML; },
    home() { S.view = 'home'; render(); return document.querySelector('#app').innerHTML; },
  }`);
  const T = P.ctx.__T;

  // ---------- the independent model ----------
  const holidays = new Set([2026, 2027].flatMap(holidaysOf));
  const grade = (short) => +((String(short || '').match(/^\s*(\d{1,2})/) || [])[1] || 0);
  const clsGrade = new Map(tt.classes.map((c) => [c.id, grade(c.short)]));
  const ents = [...tt.classes.map((x) => ({ type: 'class', ...x })), ...tt.teachers.map((x) => ({ type: 'teacher', ...x })), ...tt.rooms.map((x) => ({ type: 'room', ...x }))];
  const key = { class: 'c', teacher: 't', room: 'r' };
  for (const e of ents) {
    e.lessons = tt.lessons.filter((l) => l[key[e.type]].includes(e.id));
    e.grades = new Set(e.type === 'class' ? [clsGrade.get(e.id)] : e.lessons.flatMap((l) => l.c.map((c) => clsGrade.get(c))));
  }
  // what the model says about date d for entity e: 'weekend' | 'holiday' | 'break' | 'partial' (only excepted grades) | null (school)
  function model(e, d) {
    const wd = wdOf(d);
    if (wd > 4) return 'weekend';
    if (holidays.has(d)) return 'holiday';
    const b = BREAKS.find(([a, z]) => a <= d && d <= z);
    if (!b) return null;
    const ex = b[3];
    if (!ex) return 'break';
    if (e.type === 'class') return ex.includes([...e.grades][0]) ? null : 'break';
    return [...e.grades].some((g) => ex.includes(g)) ? 'partial' : 'break';
  }
  const lessonOnDate = (e, l, d) => { const m = model(e, d); if (m === null) return true; if (m !== 'partial') return false; const b = BREAKS.find(([a, z]) => a <= d && d <= z); return l.c.some((c) => b[3].includes(clsGrade.get(c))); };

  // ---------- replay ----------
  const days = []; for (let d = '2026-09-01'; d <= '2027-06-30'; d = addDays(d, 1)) days.push(d);
  let checks = 0, renders = 0, payloads = 0;
  ents.forEach((e, ei) => {
    T.sel(e.type, e.id);
    const name = `${e.type} ${e.short || e.name}`;
    const step = FULL ? 1 : 3;
    days.forEach((d, di) => {
      if (!FULL && (di + ei) % step) return;
      const wd = wdOf(d), m = model(e, d);
      // 1) off days
      T.at(d + 'T10:00:00');
      const ns = T.noSchool(d);
      R.check(!!ns === (m === 'holiday' || m === 'break'), 'off-day', () => `${name} ${d}: page says "${ns || 'school'}", model says ${m || 'school'}`);
      // 2) status through the day
      const st10 = T.status(); checks++;
      if (m === 'holiday' || m === 'break') R.check(!st10.live && st10.off, 'status-off', `${name} ${d}: lesson shown live on a day off`);
      if (m === null || m === 'partial') {
        R.check(!st10.off, 'status-off', `${name} ${d}: school day shown as "${st10.off}"`);
        const want = e.lessons.filter((l) => l.d === wd && lessonOnDate(e, l, d));
        const mins = T.dayMins(wd, d);
        R.check(want.length === 0 ? mins.length === 0 : mins.length > 0, 'day-lessons', `${name} ${d}: model ${want.length} lessons, page ${mins.length} blocks`);
        if (mins.length) {
          const a = mins[0][0];
          T.at(`${d}T${pad(Math.floor(a / 60))}:${pad(a % 60)}:30`);
          const s = T.status(); checks++;
          R.check(s.live && s.liveStart === a, 'status-live', `${name} ${d} ${a}: first lesson isn't live when it starts`);
          T.at(`${d}T${pad(Math.floor((a - 5) / 60))}:${pad((a - 5) % 60)}:00`);
          const b4 = T.status(); checks++;
          R.check(!b4.live && b4.next, 'status-next', `${name} ${d}: 5 min before the first lesson it isn't "next"`);
          if (m === 'partial') R.check(mins.length <= e.lessons.filter((l) => l.d === wd).length, 'partial', `${name} ${d}`);
        }
      }
      // 3) hero text (people and classes, not rooms) — morning and afternoon
      if (e.type !== 'room' && (FULL || wd === di % 7 || m)) {
        for (const tm of ['08:10', '13:00']) {
          T.at(`${d}T${tm}:00`);
          const h = P.strip(T.hero()); checks++;
          const b = badText(h); R.check(!b, 'hero-text', `${name} ${d} ${tm}: …${b}…`);
          if (m === 'holiday' || m === 'break') R.check(ns && h.includes(ns), 'hero-off', `${name} ${d}: hero doesn't name "${ns}"`);
        }
      }
      // 4) next school day (what the page opens on at 16:00)
      if (wd === 4 || m || di % 11 === 0) {
        T.at(d + 'T16:00:00');
        const n = T.nextSchoolDay(), nm = model(e, n);
        R.check(n >= d && (nm === null || nm === 'partial' || e.type !== 'class'), 'next-day', `${name} ${d}: opens on ${n} (${nm})`);
        R.check(wdOf(n) < 5 && !holidays.has(n), 'next-day', `${name} ${d}: opens on ${n}, a weekend or holiday`);
      }
      // 5) the app payload (reminders, evening summaries, countdowns) — Monday mornings and around breaks
      if ((wd === 0 && (FULL || (di + ei) % 2 === 0)) || (m && wd === 4)) {
        T.at(d + 'T06:30:00');
        const p = T.payload(); payloads++;
        if (!R.check(p, 'payload', `${name} ${d}: no payload`)) return;
        let prev = 0;
        for (const it of p.items) {
          const s = new Date(it.s), sd = isoOf(s), sm = s.getHours() * 60 + s.getMinutes(), lm = model(e, sd);
          R.check(it.e > it.s && it.s >= prev, 'payload-order', `${name} ${d}: item ${sd} ${sm}`);
          prev = it.s;
          R.check(lm === null || lm === 'partial', 'payload-offday', `${name} ${d}: reminder on ${sd} (${lm})`);
          R.check(T.dayMins(wdOf(sd), sd).some(([a]) => a === sm), 'payload-time', `${name} ${d}: item at ${sd} ${pad(Math.floor(sm / 60))}:${pad(sm % 60)} is no lesson start (DST?)`);
          R.check(it.t && !badText(it.t + ' ' + it.r + ' ' + it.x), 'payload-text', `${name} ${sd}: ${it.t} | ${it.r} | ${it.x}`);
        }
        // every school day with lessons in the next 3 weeks has reminders
        for (let k = 0; k < 21; k++) {
          const x = addDays(d, k), xm = model(e, x);
          if (xm !== null && xm !== 'partial') continue;
          const want = T.dayMins(wdOf(x), x).length;
          const got = p.items.filter((it) => isoOf(new Date(it.s)) === x).length;
          R.check(want === got, 'payload-missing', `${name} ${d}: ${x} has ${want} lesson blocks, payload ${got}`);
        }
        for (const v of p.eve) {
          const at = new Date(v.at);
          R.check(at.getHours() === 19 && at.getMinutes() === 0 && v.at > Date.parse(d + 'T06:30:00'), 'payload-eve', `${name} ${d}: evening summary at ${at}`);
          const next = isoOf(new Date(v.at + 864e5)), nm = model(e, next);
          R.check(nm === null || nm === 'partial', 'payload-eve', `${name} ${d}: evening summary before ${next} (${nm})`);
          R.check(!badText(v.title + ' ' + v.text), 'payload-text', `${name}: ${v.title} ${v.text}`);
        }
        R.check(p.cd.length <= 3 && p.cd.every((c, i) => !i || c.at >= p.cd[i - 1].at), 'payload-cd', `${name} ${d}: countdown order`);
        for (const c of p.cd) R.check(isoOf(new Date(c.at)) >= d && c.t && !badText(c.t), 'payload-cd', `${name} ${d}: countdown "${c.t}" ${isoOf(new Date(c.at))}`);
        if (e.type === 'class') for (const c of p.cd) if (c.y === 'exam') R.check([9, 12].includes([...e.grades][0]), 'payload-cd', `${name}: exam countdown "${c.t}" for grade ${[...e.grades][0]}`);
        R.check(JSON.stringify(p).length < 200000, 'payload-size', `${name}: ${JSON.stringify(p).length} bytes`);
      }
      // 6) full render of the day and week views for classes (what students actually look at)
      if (e.type === 'class' && (FULL ? wd < 5 : wd === (ei % 5) && di % 2 === 0)) {
        T.at(d + 'T09:20:00');
        for (const v of ['day', 'week']) {
          let h = '';
          try { h = T.render(v); } catch (err) { R.add('render', `${name} ${d} ${v}: ${err.message}`); continue; }
          renders++;
          const b = badText(P.strip(h)); R.check(!b, 'render-text', `${name} ${d} ${v}: …${b}…`);
        }
      }
    });
  });

  // the home page (the owl): the bell ruler marks the period that is on, the headline says what the school is doing
  let homes = 0;
  const per = tt.periods.map((p, i) => { const hm = (x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; }; return { i, name: p.name, a: hm(p.start), b: hm(p.end) }; });
  per.forEach((p, i) => { const nx = per[i + 1]; if (nx && p.b - p.a > 60 && nx.a > p.a && nx.a < p.b) p.b = nx.a; }); // the page clamps overlapping periods
  T.sel('class', ents.find((e) => e.type === 'class').id);
  for (const d of days) {
    const wd = wdOf(d), b = BREAKS.find(([a, z]) => a <= d && d <= z), off = wd > 4 || holidays.has(d) || !!b;
    for (const m of FULL ? [7 * 60 + 30, 9 * 60 + 20, 10 * 60 + 37, 11 * 60 + 32, 13 * 60 + 5, 16 * 60 + 50] : [9 * 60 + 20, 11 * 60 + 32]) {
      T.at(`${d}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`);
      const h = T.home(); homes++;
      const b2 = badText(P.strip(h)); R.check(!b2, 'home-text', `${d} ${m}: …${b2}…`);
      const on = [...h.matchAll(/class="rp on"[^>]*><b>([^<]*)<\/b>/g)].map((x) => x[1]);
      const cur = off ? null : per.find((p) => m >= p.a && m < p.b);
      R.check(JSON.stringify(on) === JSON.stringify(cur ? [cur.name] : []), 'home-ruler', `${d} ${pad(Math.floor(m / 60))}:${pad(m % 60)}: ruler marks ${JSON.stringify(on)}, the bell says ${cur ? cur.name : 'none'}`);
      R.check(off === /class="ruler off"/.test(h), 'home-ruler', `${d}: ruler ${off ? 'not dimmed on a day off' : 'dimmed on a school day'}`);
    }
  }
  stats_home = homes;
  // break activities (kossu-/tantsuvahetund): announced on the day, marked only during their break
  P.ev(`BREAK_FUN.push([2, 2, 'kossu', 'võimla', null])`);
  for (const [tm, want] of [['09:20', 'later'], ['11:32', 'now'], ['12:40', 'none']]) {
    T.at(`2026-12-02T${tm}:00`); const h = T.home();
    const now = /class="mk">[^<]*võimla/.test(h), later = /võimla \(/.test(h);
    R.check(want === 'now' ? now : want === 'later' ? later && !now : !now && !later, 'break-fun', `${tm}: expected ${want} (now ${now}, later ${later})`);
  }
  T.at('2026-12-03T11:32:00'); R.check(!/võimla/.test(T.home()), 'break-fun', 'shown on the wrong weekday');
  P.ev(`BREAK_FUN.length = 0`);
  // gymnasium course ends: every 10th–12th grade class has courses, and the dates come from the right table
  for (const c of tt.classes.filter((x) => /^1[0-2]/.test(x.short))) {
    T.sel('class', c.id); T.at('2026-12-02T10:00:00');
    const ci = P.ev('courseInfo()');
    R.check(ci && ci.rows.length >= 5, 'courses', `${c.short}: ${ci ? ci.rows.length : 0} subjects with course dates`);
    if (ci) for (const r of ci.rows) R.check(r.n > 6 || r.dates.length === r.n, 'courses', `${c.short} ${r.name}: ${r.n} a week, ${r.dates.length} dates`);
    if (ci && /^12/.test(c.short)) R.check(ci.rows.every((r) => r.dates.every((d) => d <= '2027-05-04')), 'courses', `${c.short}: 12th grade dates after 4 May`);
    const h = P.ev(`(() => { actions.courses(); return document.querySelector('#sheet').innerHTML; })()`);
    const b = badText(P.strip(h)); R.check(!b, 'courses', `${c.short} sheet: …${b}…`);
  }
  T.sel('class', tt.classes.find((x) => /^9/.test(x.short)).id); R.check(P.ev('courseInfo()') === null, 'courses', '9th grade has course dates');

  // the DST switches themselves: lessons on the Monday after keep their wall-clock times
  for (const [sun, mon] of [['2026-10-25', '2026-10-26'], ['2027-03-28', '2027-03-29']]) {
    const c = ents.find((e) => e.type === 'class' && e.short === '9A');
    T.sel('class', c.id); T.at(sun + 'T12:00:00');
    const p = T.payload(), first = p.items[0];
    assert.ok(first, 'payload after DST');
    const fd = new Date(first.s);
    R.check(fd.getHours() * 60 + fd.getMinutes() === T.dayMins(wdOf(isoOf(fd)), isoOf(fd))[0][0], 'dst', `${sun}: first reminder after the switch at ${fd.toTimeString()}`);
  }
  R.check(P.errors.length === 0, 'console', P.errors.slice(0, 3).join(' | '));
  R.done(`${ents.length} classes/teachers/rooms × ${days.length} days${FULL ? '' : ' (sampled)'}: ${checks} status/hero checks, ${payloads} app payloads, ${renders} renders, ${stats_home} home pages, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
})().catch((e) => { console.error('FAIL school year (crashed)\n', e); process.exitCode = 1; });
