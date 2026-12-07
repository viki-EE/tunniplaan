'use strict';
process.env.TZ = 'Europe/Tallinn'; // the school's clock: fixtures and the page's times are Tallinn time, CI runs in UTC
// Simulates a whole school week for the whole school on the bundled real timetable (seed/timetable.json):
// every class, teacher and room, Monday–Friday, every 10 minutes 07:30–17:30. Runs the page's own logic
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
      for (let d = 0; d < 5; d++) for (let m = 450; m <= 1050; m += 10) {
        window.__NOW = days[d] + 'T' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + ':00';
        const st = status(ls); checks++;
        if (st.live) { const [a, z] = st.span; if (!(a <= m && m < z)) add('live', name(e) + ' d' + d + ' ' + fmt(m)); }
        if (st.next) { const [a] = lspan(st.next); if (!(a > m)) add('next', name(e) + ' d' + d + ' ' + fmt(m)); if (st.live && a < st.span[1]) add('next-during-live', name(e) + ' d' + d + ' ' + fmt(m)); }
        if (m % 30 === 0 && e.type !== 'room') {
          const h = heroHtml(e, ls, st).replace(/<[^>]+>/g, ' ');
          if (bad.test(h)) add('hero', name(e) + ' d' + d + ' ' + fmt(m));
        }
      }
      window.__NOW = days[0] + 'T07:00:00';
      const pl = appPayload();
      if (pl) pl.items.forEach((it, i) => { if (!(it.e > it.s) || !it.t || (i && it.s < pl.items[i - 1].s)) add('payload', name(e) + ' #' + i); });
    }
    return { ents: ents.length, checks, issues };
  })()`);
  // "the school right now" (home card, Live view): never at night, and a class counts as in a lesson only when all of it is
  // (a whole-class lesson, or two or more of its groups at once), not when a choir or the after-school group takes a few of its children
  const k = E.ev(`(() => {
    const issues = [], add = (m) => { if (issues.length < 30) issues.push(m); };
    const days = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'], G = Object.fromEntries(DATA.groups.map((g) => [g.id, g]));
    const model = (d, p) => { // independent count: classes with a whole-class lesson or 2+ of their own groups in lessons
      const by = new Map();
      for (const l of DATA.lessons) if (visible(l) && l.d === d && l.p <= p && p < l.p + l.n) for (const c of l.c) { if (!by.has(c)) by.set(c, { whole: false, g: new Set() }); const o = by.get(c), own = l.g.filter((id) => G[id] && G[id].classId === c); if (!own.length || own.some((id) => G[id].whole)) o.whole = true; own.forEach((id) => o.g.add(id)); }
      return [...by.values()].filter((o) => o.whole || o.g.size >= 2).length;
    };
    const at = (d, hm) => { window.__NOW = days[d] + 'T' + hm + ':00'; };
    const first = mins(DATA.periods[0].start);
    for (let d = 0; d < 5; d++) {
      for (const hm of ['00:30', '03:37', '06:00', fmt(first - 31).padStart(5, '0')]) {
        at(d, hm); const tg = liveTarget();
        if (!tg.closed || tg.day !== d) add('d' + d + ' ' + hm + ': not closed (or not today) at night');
        if (homeSchoolHtml()) add('d' + d + ' ' + hm + ': "school right now" shown at night');
      }
      at(d, fmt(first - 20).padStart(5, '0'));
      const tg = liveTarget(); if (tg.closed || tg.period !== 0) add('d' + d + ': 20 min before the first period it is not next');
      for (let p = 0; p < DATA.periods.length; p++) {
        at(d, fmt(mins(DATA.periods[p].start) + 5).padStart(5, '0'));
        const t0 = liveTarget(), h = homeSchoolHtml(), want = model(d, t0.period);
        const got = h ? +(h.match(/<b>(\\d+)\\/\\d+<\\/b>/) || [])[1] : 0;
        if (got !== want) add('d' + d + ' p' + t0.period + ': ' + got + ' classes in lessons on the card, ' + want + ' really');
        S.live = { ...S.live, type: 'class', day: null, period: null, q: '', free: false }; S.view = 'live'; render();
        const n = (document.querySelector('#livecount').innerHTML.match(/\\d+/) || [])[0];
        if (+n !== want) add('d' + d + ' p' + t0.period + ': Live view counts ' + n + ' classes in lessons, ' + want + ' really');
      }
    }
    // Monday's period 0 of the bundled timetable: girls' choir from 11 classes + the 1st grades' after-school group + 2 whole classes
    at(0, '07:45'); const h0 = homeSchoolHtml();
    return { issues, mon0: h0 && (h0.match(/<b>(\\d+\\/\\d+)<\\/b>/) || [])[1] };
  })()`);
  try {
    assert.deepEqual(k.issues, [], k.issues.join('\n'));
    assert.equal(k.mon0, '2/41', 'Monday 07:45: classes in lessons in period 0');
    console.log('PASS school right now: closed at night, classes in lessons counted whole, card = Live view = model');
  } catch (e) { console.error('FAIL school right now\n', e.message); process.exitCode = 1; }
  try {
    assert.ok(r.ents > 150, 'all classes, teachers and rooms');
    assert.deepEqual(r.issues, [], r.issues.join('\n'));
    console.log(`PASS school day: ${r.ents} classes/teachers/rooms × 5 days, ${r.checks} moments checked`);
  } catch (e) { console.error('FAIL school day\n', e.message); process.exitCode = 1; }
})();
