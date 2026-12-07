'use strict';
// Tests for the tests: breaks the page on purpose in ways that once were (or could be) real bugs, and checks
// that the test suite notices every one. A mutation nobody notices means a blind spot in the tests.
//   node test/mutate.js            all mutations
//   node test/mutate.js lunch      only those whose name contains "lunch"
const { spawnSync } = require('child_process'), path = require('path');
const { SCRIPT } = require('./lib/page');

const M = [
  // [name, find, replace, tests that must fail]
  ['double lesson over lunch not split', 'if (z > lu[0] && z <= lu[1]) return [{ ...l, n: j - l.p + 1 }', 'if (false) return [{ ...l, n: j - l.p + 1 }', ['school-day', 'ics']],
  ['lesson before lunch not shortened', 'if (lu && a < lu[0] && z > lu[0] && z <= lu[1]) z = lu[0];', '', ['school-day']],
  ['"now" one minute too long', 'if (min >= x.s && min < x.en) {', 'if (min >= x.s && min <= x.en) {', ['school-day']],
  ['"next" may start during the running lesson', 'for (const x of cand) if (x.s >= after &&', 'for (const x of cand) if (x.s >= min &&', ['school-day']],
  ['HTML not escaped', `/[&<>"']/g, (c) =>`, `/[&>"']/g, (c) =>`, ['fuzz']],
  ['placeholders not filled', "s = s.replaceAll('{' + x + '}', v[x]);", '', ['school-day', 'year']],
  ['12th grade gets the spring break', '(e.except.includes(gradeOf(S.sel)) || teachesExcept(e.except))', '(teachesExcept(e.except))', ['year', 'ics']],
  ['teachers lose 12th-grade lessons in the spring break', '(e.except.includes(gradeOf(S.sel)) || teachesExcept(e.except))', '(e.except.includes(gradeOf(S.sel)))', ['year']],
  ['teachers keep all lessons in the spring break', 'return !!b && !l.c.some((id) => b[3].includes(gradeOfClass(id)));', 'return false;', ['year']],
  ['Good Friday on the wrong day', 'new Date(y, 1, 24), add(-2), E,', 'new Date(y, 1, 24), add(-3), E,', ['year']],
  ['exam countdown for every grade', 'if (e.target && e.target.grades) return e.target.grades.includes(gradeOf(sel));', 'if (e.target && e.target.grades) return true;', ['year']],
  ['app widget says "now" during lunch', 'if (a > end) g.push([base + end * 6e4, base + a * 6e4]);', '', ['android']],
  ['allergens not sent to the app', 'alg: myAlg(), chg:', 'alg: [], chg:', ['android']],
  ['whole-school month names the class', "o.school ? t('out_school') : ename(o.e), capFirst(fmtD(first", "ename(o.e), capFirst(fmtD(first", ['out']],
  ['whole-school menu shows my allergens', "const mine = o.school ? [] : myAlg().filter((c) => isAlg(c, lg));", "const mine = myAlg().filter((c) => isAlg(c, lg));", ['out']],
  ['an alternative without T called vegetarian', "const isVeg = (x) => !!(x && x.alt && (x.tags || []).includes('T'));", "const isVeg = (x) => !!(x && x.alt);", ['out']],
  ['portion product offered as an allergen', "const NOT_ALG = /^(T|PT|PR|PRIA)$/,", "const NOT_ALG = /^(T)$/,", ['out']],
  ['reminders an hour off', 'items.push({ s: base + c.start * 6e4,', 'items.push({ s: base + c.start * 6e4 + 36e5,', ['year', 'android']],
  ['a "|" in an id breaks links', "let m = (location.hash || '').slice(1).split('|').map(dec);", "let m = dec((location.hash || '').slice(1)).split('|');", ['fuzz']],
  ['missing Estonian string', "Object.assign(I18N.et, { si_room: 'ruum', ", 'Object.assign(I18N.et, { ', ['lint']],
  ['home ruler marks the wrong period', "state = B.cur && B.cur.i === p.i ? 'on'", "state = B.cur && B.cur.i === p.i + 1 ? 'on'", ['year']],
  ['news title not escaped', '<span class="hrt" lang="et">${esc(x[1])}</span>', '<span class="hrt" lang="et">${x[1]}</span>', ['news']],
  ['week image skips the last period', 'for (let p = lo; p <= hi; p++) { at[p] = rows.length;', 'for (let p = lo; p < hi; p++) { at[p] = rows.length;', ['out']],
  ['double lessons drawn one period high', 'cells.forEach((c) => { c.i = at[c.a]; c.j = at[c.z]; });', 'cells.forEach((c) => { c.i = at[c.a]; c.j = at[c.a]; });', ['out']],
  ['crowded cells not given more room', 'ps.forEach((r) => { h[r] += (want - have) / ps.length; });', '', ['out']],
  ['lunch row a period late', 'for (let q = lo; q <= hi; q++) if (mins(P[q].start) < lu[0]) p = q;', 'for (let q = lo; q <= hi; q++) if (mins(P[q].start) < lu[0]) p = q + 1;', ['out']],
  ['wallpaper text under the lock screen clock', 'let y = Math.round(H * 0.33);', 'let y = Math.round(H * 0.12);', ['out']],
  ['menu image without the vegetarian option', 'if (veg.length) { const vw', 'if (false) { const vw', ['out']],
  ['month image loses events with a time', "singles = is.map((d) => rel.filter((e) => !(e.end && e.end > e.date) && e.date === d)", "singles = is.map((d) => rel.filter((e) => !(e.end && e.end > e.date) && e.date === d && !e.time)", ['out']],
  ['mini prints one copy instead of four', 'Array.from({ length: K.copies || 1 }', 'Array.from({ length: 1 }', ['out']],
  ['the QR switch does nothing', "if (!shown(o, 'qr')) {", 'if (false) {', ['out']],
  ['the rooms switch does nothing', "(S.sel.type === 'room' || (o && !shown(o, 'rooms')) ? '' : roomText(b))", "(S.sel.type === 'room' ? '' : roomText(b))", ['out']],
  ['year print without the school breaks', "  for (const b of brk) { txt(ctx, span(b.a, b.b)", "  for (const b of brk.slice(1)) { txt(ctx, span(b.a, b.b)", ['out']],
  ['year print lists own tests and homework as school dates', "  const sd = rel.filter((e) => (e.id || '').startsWith('sd')).filter(", "  const sd = allEvents().filter((e) => evRelevant(e, S.sel)).filter(", ['out']],
  ['"the school right now" at 3 a.m.', '    if (P.length && min < mins(P[0].start) - 30) return { day, period: 0, auto: true, closed: true };\n', '', ['school-day']],
  ['a choir makes whole classes busy', '  return parts.size >= 2;\n}', '  return parts.size >= 1;\n}', ['school-day']],
  ['the school open on Christmas', 'return { shut: ev.find((e) => !e.except) || null,', 'return { shut: null,', ['school-day']],
  ['teachers "between lessons" at 3 a.m.', "esc(st.min < r.a ? t('bus_first', { t: fmt(r.a) }) : st.min >= r.z ? t('pill_day_done') : t('st_idle'))", "esc(t('st_idle'))", ['school-day']],
  ['bells sheet rings on Sundays', 'min = day < 5 && !schoolShut(iso(date)) ? now : -1;', 'min = now;', ['school-day']],
  ['Live closed for the 12th grade in the spring break', "  if (day < 5 && !schoolShut(iso(nowDate()))) {", "  if (day < 5 && !offOn(iso(nowDate()))) {", ['school-day']],
  ['the whole school in lessons in the spring break', '!(D ? visW(l) && lessonOnDay(l, D) : visible(l))', '!visible(l)', ['school-day']],
  ['menu by day drops the vegetarian option', "  if (veg.length) { y += 24; txt(ctx, t('m_veg'), pad, y,", "  if (false) { y += 24; txt(ctx, t('m_veg'), pad, y,", ['out']],
  ['menu by day: the arrows go nowhere', 'const all = outMenuDays(), i = all.indexOf(outMenuDay(all)), p = all[i + o];', 'const all = outMenuDays(), i = all.indexOf(outMenuDay()), p = all[i + o];', ['out']],
  ['bells print skips the last period', "  for (const p of P) {\n    const a = mins(p.start), b = mins(p.end);", "  for (const p of P.slice(0, -1)) {\n    const a = mins(p.start), b = mins(p.end);", ['out']],
  ['an old news copy shown as the latest news', 'dayDiff(N.asOf) < -45', 'dayDiff(N.asOf) < -4500', ['news']],
  ['QR code format bits wrong', 'const f = ((mask << 10) | r) ^ 0x5412', 'const f = ((mask << 10) | r) ^ 0x5413', ['out']],
  ['day image drops the last lesson', '  for (const c of cl) {', '  for (const c of cl.slice(0, -1)) {', ['out']],
  ['day image without rooms', "fitText(ctx, roomText(b), cw * 0.45)", "''", ['out']],
  ['news search does not ignore diacritics', 'filter((x) => !q || fold(x[1]).includes(q))', 'filter((x) => !q || x[1].toLowerCase().includes(q))', ['news']],
  ['next school day lands on a holiday', 'if (wd > 4 || noSchool(iso(d))) continue;\n    return { day: wd,', 'if (wd > 4) continue;\n    return { day: wd,', ['year']],
];

const only = process.argv[2];
const file = { 'school-day': 'school-day.test.js', ics: 'ics.test.js', fuzz: 'fuzz.test.js', year: 'year.test.js', android: 'android.test.js', lint: 'lint.test.js', news: 'news.test.js', out: 'out.test.js' };
let caught = 0, total = 0;
const missed = [];
for (const [name, from, to, tests] of M) {
  if (only && !name.includes(only)) continue;
  total++;
  if (!SCRIPT.includes(from)) { missed.push(`${name}: the code it mutates is gone (update test/mutate.js)`); continue; }
  const env = { ...process.env, PAGE_MUTATION: JSON.stringify([from, to]), FUZZ_N: '25', FULL: '' };
  const res = tests.map((t) => { const r = spawnSync(process.execPath, [path.join(__dirname, file[t])], { env, encoding: 'utf8', timeout: 600000 }); return { t, failed: r.status !== 0 || /^FAIL/m.test(r.stdout + r.stderr), skipped: /^SKIP/m.test(r.stdout) }; });
  const ok = res.every((r) => r.failed || r.skipped) && res.some((r) => r.failed);
  if (ok) caught++; else missed.push(`${name}: not noticed by ${res.filter((r) => !r.failed).map((r) => r.t).join(', ')}`);
  console.log(`${ok ? 'caught' : 'MISSED'}  ${name}  (${res.map((r) => r.t + (r.failed ? ' ✓' : r.skipped ? ' skipped' : ' ✗')).join(', ')})`);
}
if (missed.length) { console.error(`FAIL mutations: ${caught}/${total} caught\n  ` + missed.join('\n  ')); process.exitCode = 1; }
else console.log(`PASS mutations: ${caught}/${total} deliberate bugs caught by the tests`);
