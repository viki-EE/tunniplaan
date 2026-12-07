'use strict';
process.env.TZ = 'Europe/Tallinn'; // the school's clock: fixtures and the page's times are Tallinn time, CI runs in UTC
// Simulates a whole school week for the whole school on the bundled real timetable (seed/timetable.json):
// every class, teacher and room, Monday–Friday, every 10 minutes round the clock (night and after school too), plus
// weekends, holidays and breaks (the 12th grade's spring break). Runs the page's own logic
// in a Node vm (no browser) and checks that what it would show is consistent:
//   lessons have a positive length · parallel lessons are clusters, never overlaps · no class lesson runs into
//   its lunch break · "now" really contains the time · "next" starts later (and after the running lesson) ·
//   the hero and day view never print undefined/NaN/null · the app payload is ordered.
const assert = require('assert');
const { loadPage } = require('./lib/page');

(async () => {
  const E = await loadPage({ now: '2026-12-01T09:20:00', settings: { lang: 'et' } });
  const r = E.ev(`(() => {
    const issues = [], add = (k, m) => { if (issues.length < 50) issues.push(k + ': ' + m); };
    const bad = /undefined|NaN|\\bnull\\b|\\[object|Infinity|\\{[a-z_]+\\}/;
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'];
    const ents = [...DATA.classes.map((c) => ({ type: 'class', ...c })), ...DATA.teachers.map((c) => ({ type: 'teacher', ...c })), ...DATA.rooms.map((c) => ({ type: 'room', ...c }))];
    let checks = 0;
    const name = (e) => e.short || e.name;
    for (const e of ents) {
      S.sel = { type: e.type, id: e.id };
      const ls = lessonsFor(e).filter(visible);
      for (let d = 0; d < 5; d++) {
        const items = ls.filter((l) => l.d === d);
        for (const l of items) { const [a, z] = lspan(l); if (!(z > a)) add('length', name(e) + ' d' + d + ' p' + l.p); }
        const cl = clusters(mergeBlocks(items));
        for (let i = 1; i < cl.length; i++) if (cl[i].start < cl[i - 1].end) add('overlap', name(e) + ' d' + d + ' ' + fmt(cl[i].start));
        if (e.type === 'class') { const lu = lunchOf(e.id, d); if (lu) for (const l of items) { const [a, z] = lspan(l); if (a < lu[1] && z > lu[0]) add('lunch', name(e) + ' d' + d + ' ' + subj(l).name + ' ' + fmt(a) + '–' + fmt(z)); } }
        window.__NOW = days[d] + 'T10:00:00'; S.day = d; S.wk = 0; S.view = 'day';
        try { render(); } catch (err) { add('render', name(e) + ' d' + d + ' ' + err.message); continue; }
        const txt = document.querySelector('#app').innerHTML.replace(/<[^>]+>/g, ' ');
        if (bad.test(txt)) add('text', name(e) + ' d' + d + ': ' + (txt.match(/.{0,30}(undefined|NaN|\\bnull\\b|\\[object|Infinity).{0,20}/) || [''])[0]);
      }
      for (let d = 0; d < 5; d++) for (let m = 0; m < 1440; m += 10) {
        window.__NOW = days[d] + 'T' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + ':00';
        const st = status(ls); checks++;
        if (st.live) { const [a, z] = st.span; if (!(a <= m && m < z)) add('live', name(e) + ' d' + d + ' ' + fmt(m)); }
        if (st.next) { const [a] = lspan(st.next); if (!(a > m)) add('next', name(e) + ' d' + d + ' ' + fmt(m)); if (st.live && a < st.span[1]) add('next-during-live', name(e) + ' d' + d + ' ' + fmt(m)); }
        if (m % 30 === 0 && e.type !== 'room') {
          const h = heroHtml(e, ls, st).replace(/<[^>]+>/g, ' ');
          if (bad.test(h)) add('hero', name(e) + ' d' + d + ' ' + fmt(m));
        }
      }
      // days off: nothing is on and nothing is next, for anyone; in the spring break only the 12th grade's lessons
      for (const [date, only] of [['2026-10-27'], ['2026-12-05'], ['2026-12-06'], ['2026-12-22'], ['2027-01-01'], ['2027-02-24'], ['2027-04-13', [12]]]) {
        window.__NOW = date + 'T12:00:00'; const lsd = lessonsFor(e).filter(visible);
        for (let m = 0; m < 1440; m += 30) {
          window.__NOW = date + 'T' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + ':00';
          const st = status(lsd); checks++;
          const may = only && (e.type === 'class' ? only.includes(gradeOfClass(e.id)) : true);
          if (!may && (st.live || st.next)) add('day off', name(e) + ' ' + date + ' ' + fmt(m) + ': ' + subj(st.live || st.next).name + (st.live ? ' now' : ' next'));
          if (may && st.live && !st.live.c.some((id) => only.includes(gradeOfClass(id)))) add('spring break', name(e) + ' ' + date + ' ' + fmt(m) + ': ' + subj(st.live).name + ' without the 12th grade');
          if (m % 120 === 0 && e.type !== 'room') { const h = heroHtml(e, lsd, st).replace(/<[^>]+>/g, ' '); if (bad.test(h)) add('hero', name(e) + ' ' + date + ' ' + fmt(m)); }
        }
      }
      window.__NOW = days[0] + 'T07:00:00';
      const pl = appPayload();
      if (pl) pl.items.forEach((it, i) => { if (!(it.e > it.s) || !it.t || (i && it.s < pl.items[i - 1].s)) add('payload', name(e) + ' #' + i); });
    }
    return { ents: ents.length, checks, issues };
  })()`);
  // The whole school round the clock (every 10 min, 00:00–23:50) on school days, weekends, holidays and breaks, against a
  // model built here from DATA, BREAKS and the dates: the Live view, the home page's "school right now" and its bell ruler,
  // the Teachers view and the bells sheet. Night and after school: closed, nothing is on, nobody is teaching.
  // A class counts as in a lesson only when all of it is (a whole-class lesson, or two or more of its groups at once).
  const k = E.ev(`(() => {
    const issues = [], add = (m) => { if (issues.length < 40) issues.push(m); };
    S.sel = { type: 'class', id: DATA.classes.find((c) => /^9/.test(c.short)).id }; // a 9th grade on spring break: the school is still open
    const G = Object.fromEntries(DATA.groups.map((g) => [g.id, g])), P = DATA.periods.map((p) => [mins(p.start), mins(p.end)]);
    const first = Math.min(...P.map((p) => p[0])), last = Math.max(...P.map((p) => p[1]));
    // [date, closed for everyone, the only grades with school] — holidays: 1 Jan, 24 Feb (also in the winter break)
    const DAYS = [['2026-11-30'], ['2026-12-01'], ['2026-12-02'], ['2026-12-03'], ['2026-12-04'], ['2026-12-05', 1], ['2026-12-06', 1],
      ['2026-10-27', 1], ['2026-12-22', 1], ['2027-01-01', 1], ['2027-02-24', 1], ['2027-04-13', 0, [12]]];
    const grade = (id) => { const m = String(IDX.class[id].short).match(/^(\\d+)/); return m ? +m[1] : null; };
    const on = (l, only) => !only || l.c.some((id) => only.includes(grade(id)));
    const span = (l) => lspan(l);
    let n = 0;
    for (const [date, shut, only] of DAYS) {
      const wd = (new Date(date + 'T12:00:00').getDay() + 6) % 7, open = wd < 5 && !shut;
      const today = open ? DATA.lessons.filter((l) => l.d === wd && on(l, only)) : [];
      const classes = (p) => { // classes all of which are in a lesson in period p
        const by = new Map();
        for (const l of today) if (l.p <= p && p < l.p + l.n) for (const c of l.c) { if (!by.has(c)) by.set(c, { whole: false, g: new Set() }); const o = by.get(c), own = l.g.filter((id) => G[id] && G[id].classId === c); if (!own.length || own.some((id) => G[id].whole)) o.whole = true; own.forEach((id) => o.g.add(id)); }
        return [...by.values()].filter((o) => o.whole || o.g.size >= 2).length;
      };
      const teaching = (m) => new Set(today.filter((l) => { const [a, z] = span(l); return a <= m && m < z; }).flatMap((l) => l.t)).size;
      const withLessons = new Set(today.flatMap((l) => l.t)).size;
      for (let m = 0; m < 1440; m += 10) {
        const hm = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'), at = date + ' ' + hm;
        window.__NOW = date + 'T' + hm + ':00'; n++;
        const closed = !open || m < first - 30 || m >= last, pi = P.findIndex((p) => m < p[1]), inP = open && P.some(([a, b]) => a <= m && m < b);
        // Live: closed at night, after school and on days off; otherwise the period that's on (or next) of today
        const tg = liveTarget();
        if (tg.closed !== closed) add(at + ': Live ' + (tg.closed ? 'closed' : 'open') + ', should be ' + (closed ? 'closed' : 'open'));
        if (!closed && (tg.day !== wd || tg.period !== pi)) add(at + ': Live shows day ' + tg.day + ' period ' + tg.period + ', not ' + wd + '/' + pi);
        S.live = { ...S.live, type: 'class', day: null, period: null, q: '', free: false }; S.view = 'live'; render();
        const v = document.querySelector('#view').innerHTML, want = closed ? null : classes(pi);
        if (v.includes(t('live_closed')) !== closed) add(at + ': Live banner ' + (closed ? 'missing' : 'shown while open'));
        if (!closed && +(document.querySelector('#livecount').innerHTML.match(/\\d+/) || [])[0] !== want) add(at + ': Live counts ' + document.querySelector('#livecount').innerHTML + ', ' + want + ' classes are in lessons');
        // home: "the school right now" only while it's open, with the same count
        const h = homeSchoolHtml(), got = h ? +(h.match(/<b>(\\d+)\\/\\d+<\\/b>/) || [])[1] : 0;
        if (closed && h) add(at + ': "school right now" shown while closed');
        if (!closed && got !== want) add(at + ': "school right now" says ' + got + ' classes, ' + want + ' really');
        if (h && h.includes(t('h_then')) !== (m < P[pi][0])) add(at + ': "school right now" ' + (m < P[pi][0] ? 'not marked as next' : 'marked as next while on'));
        // home ruler: a period is on only on a school day, inside it (a break with exceptions shows the break)
        const B = bellState(), ron = !!B.cur, rwant = inP && !only;
        if (ron !== rwant || /rp on/.test(rulerHtml(B)) !== rwant) add(at + ': bell ruler ' + (ron ? 'has a period on' : 'has nothing on') + ', should ' + (rwant ? '' : 'not'));
        // bells sheet: the periods that are on (two where EduPage's periods overlap, 16:00–16:10), only while the school is open
        const bon = (bellsHtml().match(/<b class="on">#/g) || []).length, bwant = open ? P.filter(([a, b]) => a <= m && m < b).length : 0;
        if (bon !== bwant) add(at + ': bells sheet marks ' + bon + ' periods on, ' + bwant + ' are');
        // the home page's headline: before school "starts at", after school "over", a period while it's on, the day off's name
        const hb = (homeHeadHtml().match(/<h1 class="hbig">([\\s\\S]*?)<\\/h1>/) || [])[1] || '', plain = hb.replace(/<[^>]+>/g, '');
        const hwant = !open || only ? null : m < first ? esc(t('home_before', { t: fmt(first) })) : m >= last ? esc(t('home_done')) : inP ? 'mk' : 'break';
        if (hwant === null ? /class="mk"/.test(hb) || plain === t('home_done') || plain.startsWith(t('home_before', { t: '' }).trim()) : hwant === 'mk' ? !/class="mk"/.test(hb) : hwant === 'break' ? /class="mk"/.test(hb) : hb !== hwant) add(at + ': home headline "' + plain + '"');
        if (m % 60 === 0) { S.view = 'home'; render(); const txt = document.querySelector('#app').innerHTML.replace(/<[^>]+>/g, ' '); if (/undefined|NaN|\\bnull\\b|\\[object|Infinity/.test(txt)) add(at + ': home page says ' + (txt.match(/.{0,30}(undefined|NaN|\\bnull\\b|\\[object|Infinity).{0,20}/) || [''])[0]); }
        // Teachers: who has lessons today, who's teaching now; nobody "between lessons" at night or after school
        const sb = staffBody(), kp = [...sb.matchAll(/<div class="kpi"><b>(\\d+)<\\/b>/g)].map((x) => +x[1]);
        if (kp[1] !== withLessons || kp[3] !== teaching(m) || kp[2] !== DATA.teachers.length - withLessons) add(at + ': Teachers ' + kp.join('/') + ', should be ' + [DATA.teachers.length, withLessons, DATA.teachers.length - withLessons, teaching(m)].join('/'));
        if ((m < first || m >= last || !open) && sb.includes('>' + t('st_idle') + '<')) add(at + ': a teacher "' + t('st_idle') + '" at ' + hm);
      }
    }
    // Monday's period 0 of the bundled timetable: girls' choir from 11 classes + the 1st grades' after-school group + 2 whole classes
    window.__NOW = '2026-11-30T07:45:00'; const h0 = homeSchoolHtml();
    return { issues, n, mon0: h0 && (h0.match(/<b>(\\d+\\/\\d+)<\\/b>/) || [])[1] };
  })()`);
  try {
    assert.deepEqual(k.issues, [], k.issues.join('\n'));
    assert.equal(k.mon0, '2/41', 'Monday 07:45: classes in lessons in period 0');
    console.log(`PASS the whole school round the clock: ${k.n} moments (school days, nights, after school, weekends, holidays, breaks): Live, home, bell ruler, bells, Teachers`);
  } catch (e) { console.error('FAIL the whole school round the clock\n', e.message); process.exitCode = 1; }
  try {
    assert.ok(r.ents > 150, 'all classes, teachers and rooms');
    assert.deepEqual(r.issues, [], r.issues.join('\n'));
    console.log(`PASS school day: ${r.ents} classes/teachers/rooms × 5 school days round the clock + 7 days off, ${r.checks} moments checked`);
  } catch (e) { console.error('FAIL school day\n', e.message); process.exitCode = 1; }
})();
