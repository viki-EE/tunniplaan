'use strict';
process.env.TZ = 'Europe/Tallinn';
// The Android app without an Android SDK: compiles the app's Java against small stand-ins for the Android
// classes (test/android/stubs) and runs test/android/ContractTest.java on a plain JVM.
//
// The inputs come from the real page: for a few classes, teachers and rooms at tricky moments (a normal week,
// the double lesson split by lunch, the week before Christmas, the spring break that 12th grade doesn't get,
// the daylight-saving switch) the page builds its app payload (appPayload()) and the menu, and says what it
// shows at every 10 minutes of the following school week. The widgets must show the same.
// Needs javac/java (JDK 11+); prints SKIP without one.
const fs = require('fs'), path = require('path'), os = require('os'), { spawnSync } = require('child_process');
const { loadPage, seed, ROOT } = require('./lib/page');
const X = require('../scripts/extras.js');
const { menuData } = require('./lib/site');

const has = (cmd) => spawnSync(cmd, ['-version'], { encoding: 'utf8' }).status === 0;
if (!has('javac') || !has('java')) { console.log('SKIP android contract: no JDK (javac) on this machine'); process.exit(0); }

const APP = path.join(ROOT, 'android/app/src/main'), STUBS = path.join(__dirname, 'android/stubs');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tp-android-'));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.java') ? [path.join(d, e.name)] : []));

// R.java from the resources (ids from layouts/xml, strings, layouts, drawables, xml, mipmaps)
function genR() {
  const res = path.join(APP, 'res'), files = (sub) => (fs.existsSync(path.join(res, sub)) ? fs.readdirSync(path.join(res, sub)) : []);
  const dirs = fs.readdirSync(res);
  const ids = new Set(); for (const d of ['layout', 'xml']) for (const f of files(d)) for (const m of fs.readFileSync(path.join(res, d, f), 'utf8').matchAll(/@\+id\/(\w+)/g)) ids.add(m[1]);
  const strings = new Set([...fs.readFileSync(path.join(res, 'values/strings.xml'), 'utf8').matchAll(/<string name="(\w+)"/g)].map((m) => m[1]));
  const base = (pre) => new Set(dirs.filter((d) => d === pre || d.startsWith(pre + '-')).flatMap((d) => fs.readdirSync(path.join(res, d)).map((f) => f.replace(/\.\w+$/, ''))));
  let n = 0x7f000000; const cls = (name, xs) => `public static final class ${name} { ${[...xs].sort().map((x) => `public static final int ${x} = ${++n};`).join(' ')} }`;
  const src = `package ee.oismae.tunniplaan; public final class R { ${cls('id', ids)} ${cls('string', strings)} ${cls('layout', base('layout'))} ${cls('drawable', base('drawable'))} ${cls('xml', base('xml'))} ${cls('mipmap', base('mipmap'))} }`;
  fs.mkdirSync(path.join(tmp, 'gen'), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'gen/R.java'), src);
  return path.join(tmp, 'gen/R.java');
}

(async () => {
  const tt = seed(), menu = menuData();
  const P = await loadPage({ menu, settings: { lang: 'et', evening: true } });
  P.ev(`loadMenu()`);
  for (let i = 0; i < 200 && !P.ev('MENU.data'); i++) await new Promise((r) => setTimeout(r, 10));
  const pad = (n) => String(n).padStart(2, '0'), isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const find = (type, pred) => { const rows = { class: tt.classes, teacher: tt.teachers, room: tt.rooms }[type]; return rows.find(pred); };
  const teacher12 = tt.teachers.find((t) => tt.lessons.some((l) => l.t.includes(t.id) && l.c.some((c) => /^12/.test((tt.classes.find((x) => x.id === c) || {}).short))) && tt.lessons.some((l) => l.t.includes(t.id) && l.c.some((c) => /^1?[0-9][A-Z]/.test((tt.classes.find((x) => x.id === c) || {}).short) && !/^12/.test((tt.classes.find((x) => x.id === c) || {}).short))));
  const busyTeacher = [...tt.teachers].sort((a, b) => tt.lessons.filter((l) => l.t.includes(b.id)).length - tt.lessons.filter((l) => l.t.includes(a.id)).length)[0];
  const CASES = [
    ['9A, normal week (et, allergens G+L)', 'class', find('class', (c) => c.short === '9A'), '2026-11-30T06:30:00', 'et', ['G', 'L']],
    ['6B, double lesson split by lunch (en)', 'class', find('class', (c) => c.short === '6B'), '2026-12-01T06:30:00', 'en', ['M']],
    ['busiest teacher (ru)', 'teacher', busyTeacher, '2026-11-30T07:00:00', 'ru', []],
    ['a room (uk)', 'room', find('room', (r) => tt.lessons.filter((l) => l.r.includes(r.id)).length > 20), '2026-12-02T07:00:00', 'uk', ['G']],
    ['10A before the Christmas break', 'class', find('class', (c) => /^10/.test(c.short)), '2026-12-18T16:00:00', 'et', []],
    ['12th grade, spring break week', 'class', find('class', (c) => /^12/.test(c.short)), '2027-04-09T18:00:00', 'et', []],
    ['teacher of 12th grade, spring break week', 'teacher', teacher12, '2027-04-09T18:00:00', 'en', []],
    ['1A over the daylight-saving switch', 'class', find('class', (c) => c.short === '1A'), '2027-03-26T18:00:00', 'et', []],
  ].filter((c) => c[2]);
  P.ev(`globalThis.__A = {
    setup(type, id, lang, alg) { S.sel = { type, id }; S.wk = 0; S.settings.lang = lang; S.settings.evening = true; S.settings.allergens = alg; },
    at(t) { window.__NOW = t; S.wk = 0; },
    payload() { return JSON.stringify(appPayload()); },
    probe() { const e = entOf(S.sel.type, S.sel.id), ls = lessonsFor(e).filter(visible), st = status(ls);
      const nm = (l) => { const c = l && clusterOf(l, ls); return c ? clusterName(c) : ''; };
      const nextToday = st.next && st.next.d === st.day ? lspan(st.next)[0] : null;
      return { off: !!st.off, live: !!st.live, title: nm(st.live || st.next), then: st.live ? nm(st.next) : '', end: st.live ? st.span[1] : null, cend: st.live ? (clusterOf(st.live, ls) || {}).end : null, next: st.live ? null : nextToday }; },
    day(dIso) { const e = entOf(S.sel.type, S.sel.id), wd = (new Date(dIso + 'T12:00:00').getDay() + 6) % 7;
      if (wd > 4 || noSchool(dIso)) return []; return dayClusters(lessonsFor(e).filter(visW).filter((l) => !breakSkips(l, dIso)), wd).map((c) => ({ s: c.start, e: c.end, t: clusterName(c) })); },
    lunch(dIso) { const wd = (new Date(dIso + 'T12:00:00').getDay() + 6) % 7, w = MENU.data && (MENU.data.weeks || []).find((x) => x.kind === 'lunch' && x.from <= dIso && dIso <= x.to);
      const items = w && w.days && w.days[wd]; if (!items || !items.length || typeof items[0] !== 'object') return null;
      const main = items.find((x) => !x.alt) || items[0], lg = wtr(w).legend || w.legend || {}, al = (main.tags || []).filter((c) => myAlg().includes(c)).map((c) => lg[c] || c);
      return { main: main.alt ? mtr(main).name : mtr(main).name, warn: al.length ? t('m_has', { a: al.join(', ') }) : '' }; },
  }`);
  const A = P.ctx.__A, hmOf = (m) => `${Math.floor(m / 60)}:${pad(m % 60)}`;
  const out = [];
  for (const [name, type, ent, t0, lang, alg] of CASES) {
    A.setup(type, ent.id, lang, alg); A.at(t0);
    const payload = A.payload(), pl = JSON.parse(payload);
    const c = { name: `${name}: ${ent.short || ent.name}`, payload, menu: JSON.stringify(menu), items: pl.items.length, probes: [], days: [], menuProbes: [], cdProbes: [] };
    const start = new Date(t0);
    for (let k = 0; k < 8; k++) {
      const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + k), dIso = isoOf(d), wd = (d.getDay() + 6) % 7;
      for (let m = 0; m < 24 * 60; m += 10) { // round the clock, weekends too: nights and evenings must not show a lesson as now
        const tm = `${dIso}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`, at = new Date(tm).getTime();
        if (at < start.getTime()) continue;
        A.at(tm);
        const p = A.probe();
        const msOf = (mm) => (mm == null ? 0 : new Date(d.getFullYear(), d.getMonth(), d.getDate(), Math.floor(mm / 60), mm % 60).getTime());
        c.probes.push({ t: tm, at, live: p.live, title: p.title, then: p.then, endAt: msOf(p.end), cendAt: msOf(p.cend), nextAt: msOf(p.next) });
        // whole-day widget at 07:00 and after school
        if (m === 7 * 60 || m === 16 * 60 + 30) {
          // the day of the next lesson that hasn't ended: today if one is still to come, else the next school day with lessons
          let x = null;
          for (let j = 0; j < 30 && !x; j++) {
            const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate() + j), di = isoOf(dd), cl = A.day(di).filter((q) => j > 0 || q.e > m);
            if (cl.length) x = A.day(di);
          }
          if (x && x.length) c.days.push({ t: tm, at, n: x.length, span: `${hmOf(x[0].s)}–${hmOf(x[x.length - 1].e)}`, first: x[0].t });
        }
        // lunch widget: today until 15:00, then the next weekday
        if (m === 9 * 60 || m === 16 * 60) {
          let ld = m < 15 * 60 ? d : null;
          if (!ld) { ld = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); while ((ld.getDay() + 6) % 7 > 4) ld.setDate(ld.getDate() + 1); }
          const lu = A.lunch(isoOf(ld));
          if (lu) c.menuProbes.push({ t: tm, at, main: lu.main, warn: lu.warn });
        }
        if (m === 8 * 60) {
          const up = pl.cd.filter((x) => new Date(x.at) >= new Date(d.getFullYear(), d.getMonth(), d.getDate()));
          if (up.length) { const a = new Date(up[0].at), n = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5); c.cdProbes.push({ t: tm, at, title: up[0].t, n: String(n) }); }
        }
      }
    }
    // change alerts: a diff between the real timetable and one where this entity's first two lessons moved
    if (type !== 'room') {
      const key = { class: 'c', teacher: 't' }[type], tt2 = JSON.parse(JSON.stringify(tt));
      tt2.lessons.filter((l) => l[key].includes(ent.id)).slice(0, 2).forEach((l) => { l.p = Math.min(l.p + 1, tt2.periods.length - 1); });
      const diff = X.diffTimetables(tt, tt2);
      if (diff) {
        const field = type === 'teacher' ? 'teachers' : 'classes', who = pl.chg.key;
        const n = [...diff.added, ...diff.removed].filter((x) => x[field].some((w) => w.toLowerCase() === String(who).toLowerCase())).length;
        c.changes = { json: JSON.stringify([{ ...diff, at: '2026-11-29T10:00:00.000Z' }]), n };
      }
    }
    out.push(c);
  }
  fs.writeFileSync(path.join(tmp, 'cases.json'), JSON.stringify(out));
  const probes = out.reduce((a, c) => a + c.probes.length + c.days.length + c.menuProbes.length + c.cdProbes.length, 0);

  // compile: stand-ins + the app + generated R + the test
  const srcs = [...walk(STUBS), ...walk(path.join(APP, 'java')), genR(), path.join(__dirname, 'android/ContractTest.java')];
  fs.writeFileSync(path.join(tmp, 'sources.txt'), srcs.join('\n'));
  const jc = spawnSync('javac', ['-nowarn', '-encoding', 'UTF-8', '-d', path.join(tmp, 'out'), '@' + path.join(tmp, 'sources.txt')], { encoding: 'utf8' });
  const noise = (s) => s.split('\n').filter((l) => l && !/^Picked up|^Note:/.test(l)).join('\n');
  if (jc.status !== 0) { console.error('FAIL android contract: the app does not compile\n' + noise(jc.stderr + jc.stdout).slice(0, 4000)); process.exit(1); }
  const run = spawnSync('java', ['-Dfile.encoding=UTF-8', '-Dstdout.encoding=UTF-8', '-Dstderr.encoding=UTF-8', '-cp', path.join(tmp, 'out'), 'ee.oismae.tunniplaan.ContractTest', tmp], { encoding: 'utf8' });
  const text = noise(run.stdout + run.stderr);
  if (run.status !== 0) { console.error(text.replace(/^PASS|^FAIL android contract/, 'FAIL android contract') || 'FAIL android contract: crashed'); process.exitCode = 1; }
  else console.log(text.replace(/checks$/, `checks (${probes} moments from the page)`));
  fs.rmSync(tmp, { recursive: true, force: true });
})().catch((e) => { console.error('FAIL android contract (crashed)\n', e); process.exitCode = 1; });
