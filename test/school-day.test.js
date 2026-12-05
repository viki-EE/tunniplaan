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
  try {
    assert.ok(r.ents > 150, 'all classes, teachers and rooms');
    assert.deepEqual(r.issues, [], r.issues.join('\n'));
    console.log(`PASS school day: ${r.ents} classes/teachers/rooms × 5 days, ${r.checks} moments checked`);
  } catch (e) { console.error('FAIL school day\n', e.message); process.exitCode = 1; }
})();
