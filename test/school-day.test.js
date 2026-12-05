'use strict';
process.env.TZ = 'Europe/Tallinn'; // the school's clock: fixtures and the page's times are Tallinn time, CI runs in UTC
// Simulates a whole school week for the whole school on the bundled real timetable (seed/timetable.json):
// every class, teacher and room, Monday–Friday, every 10 minutes 07:30–17:30. Runs the page's own logic
// in a Node vm (no browser) and checks that what it would show is consistent:
//   lessons have a positive length · parallel lessons are clusters, never overlaps · no class lesson runs into
//   its lunch break · "now" really contains the time · "next" starts later (and after the running lesson) ·
//   the hero and day view never print undefined/NaN/null · the app payload is ordered.
const vm = require('vm'), fs = require('fs'), path = require('path'), assert = require('assert');
const html = fs.readFileSync(path.join(__dirname, '../public/index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const seed = fs.readFileSync(path.join(__dirname, '../seed/timetable.json'), 'utf8');

function env(now) {
  const els = {}, store = new Map();
  const mkEl = (id) => ({ id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {}, isConnected: true,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, addEventListener() {}, focus() {}, blur() {}, appendChild() {}, remove() {},
    querySelectorAll: () => [], querySelector: () => null, parentElement: { contains: () => true } });
  const get = (id) => (els[id] = els[id] || mkEl(id));
  const document = { hidden: false, title: '', body: mkEl('body'), documentElement: { dataset: {}, lang: '' },
    querySelector: (s) => (s[0] === '#' ? get(s.slice(1)) : s.startsWith('meta') ? get('meta') : null), querySelectorAll: () => [], createElement: () => mkEl('x'), addEventListener() {} };
  const res = (body, status = 200) => ({ ok: status < 400, status, json: async () => JSON.parse(body) });
  const ctx = vm.createContext({ document, console: { log() {}, error() {} }, URL, URLSearchParams, Date, Math, JSON, Set, Map, Promise, Intl,
    setTimeout, clearTimeout, setInterval: () => 0, encodeURIComponent, decodeURIComponent,
    fetch: async (u) => (String(u).startsWith('/api/timetable') ? res(seed) : String(u).startsWith('/api/changes') || String(u).startsWith('/api/events') ? res('[]') : res('{"error":"n/a"}', 404)),
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : k === 'settings' ? JSON.stringify({ lang: 'et' }) : null), setItem: (k, v) => store.set(k, String(v)) },
    location: { search: '', hash: '' }, history: { replaceState() {} } });
  ctx.window = ctx; ctx.window.__NOW = now; ctx.window.scrollTo = () => {}; ctx.window.addEventListener = () => {};
  return { ctx, get, ev: (e) => vm.runInContext(e, ctx) };
}

(async () => {
  const E = env('2026-12-01T09:20:00');
  vm.runInContext(script, E.ctx);
  const t0 = Date.now(); while (E.ev('DATA') === null) { if (Date.now() - t0 > 5000) throw new Error('data did not load'); await new Promise((r) => setTimeout(r, 20)); }
  const r = E.ev(`(() => {
    const issues = [], add = (k, m) => { if (issues.length < 50) issues.push(k + ': ' + m); };
    const bad = /undefined|NaN|\\bnull\\b|\\[object|Infinity/;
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
