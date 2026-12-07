'use strict';
// Print / image: the drawing code runs against a recording 2D context (no browser), for every class, teacher and
// room, in all languages, on ordinary weeks, a break week and a holiday:
//   day, week   every lesson of the day/week is on it (subject, full or short name, and rooms); name and date in the
//               header; a day off shows its reason
//   planner     every lesson, lines to write on, the day's events, every day off
//   mini        the usual week: every lesson (or its group of parallel lessons), no dates; at least A4/4 proportions
//   wallpaper   light and dark, exactly the screen's size, nothing in the clock's area, every lesson (or "n groups")
//   month       every event of the selected class/teacher/room that month, bars for breaks and trips, course ends
//   menu        every dish of every day, the allergens, the class's lunch break
// For all of them: nothing undefined/NaN/[object …] is drawn, no text or shape outside the image, no NaN coordinate,
// the measuring pass and the drawing pass agree on the height, the QR code opens the right page.
// Plus the QR encoder itself, and the sheet with every kind (a stub canvas): steps, colours, print, image, lock screen.
process.env.TZ = 'Europe/Tallinn';
const crypto = require('crypto');
const { loadPage, reporter, BAD_TEXT, RECORDER } = require('./lib/page');
const { menuData, archiveMenu } = require('./lib/site');
const R = reporter('print + image');
let archived = 0;

const sp = (x) => String(x).replace(/\s+/g, ' ').trim(); // names with double spaces are drawn with one
// a text the drawing may have shortened with "…"
const cut = (s, name) => s.endsWith('…') && s.length > 2 && name.startsWith(s.slice(0, -1).trim().replace(/^↳ /, ''));
const EVENTS = [ // own events: a test, homework, a trip over two days, a party, a long title, one for everyone
  { id: 'e1', title: 'Matemaatika kontrolltöö', type: 'test', date: '2026-12-09', end: '', time: '' },
  { id: 'e2', title: 'Inglise keel: sõnad lk 34', type: 'hw', date: '2026-12-08', end: '', time: '' },
  { id: 'e3', title: 'Ekskursioon Tartusse', type: 'trip', date: '2026-12-15', end: '2026-12-16', time: '08:30' },
  { id: 'e4', title: 'Jõulupidu', type: 'party', date: '2026-12-18', end: '', time: '17:00' },
  { id: 'e5', title: 'Väga pikk pealkiri, mis kindlasti ei mahu kuu vaate lahtrisse ära ja peab lõppema kolme punktiga', type: 'deadline', date: '2026-12-10', end: '', time: '' },
  { id: 'e6', title: 'Füüsika kontrolltöö', type: 'test', date: '2026-12-10', end: '', time: '10:45' },
  { id: 'e7', title: 'Ajaloo essee', type: 'hw', date: '2026-12-10', end: '', time: '' },
  { id: 'e8', title: 'Keemia', type: 'test', date: '2026-12-10', end: '', time: '' },
  { id: 'e9', title: 'Bioloogia', type: 'hw', date: '2026-12-10', end: '', time: '' },
  { id: 'e10', title: 'Kogu kooli koosolek', type: 'meeting', date: '2027-04-07', end: '', time: '' },
];

// a stand-in canvas (the vm has none) that draws on the recorder, and a class list for <html>
const CANVAS = `(() => {
  const mk = document.createElement;
  document.createElement = (tag) => tag !== 'canvas' ? mk(tag) : { width: 0, height: 0, getContext: () => __rec().ctx, setAttribute() {}, toDataURL: () => 'data:image/png;base64,iVBORw0KGgo=', toBlob(cb) { cb(new Blob(['png'])); } };
  const cl = new Set(); document.documentElement.classList = { add: (c) => cl.add(c), remove: (c) => cl.delete(c), contains: (c) => cl.has(c), toggle: (c, f) => ((f === undefined ? !cl.has(c) : f) ? cl.add(c) : cl.delete(c)) };
  window.__printed = 0; window.print = () => { window.__printed++; };
})()`;

(async () => {
  let draws = 0, checks = 0;
  // ---- the QR code ----
  {
    const P = await loadPage({});
    const q = (s) => P.ev(`qrMatrix(${JSON.stringify(s)})`);
    for (let n = 0; n <= 213; n += 7) {
      const s = 'x'.repeat(n), m = q(s), N = m && m.length; checks++;
      if (!R.check(m && N >= 21 && N <= 57 && (N - 17) % 4 === 0 && m.every((r) => r.length === N), 'qr', `${n} bytes: size ${N}`)) continue;
      const fin = (x0, y0) => { for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) { const e = Math.max(Math.abs(x - 3), Math.abs(y - 3)); if (m[y0 + y][x0 + x] !== (e !== 2)) return false; } return true; };
      R.check(fin(0, 0) && fin(N - 7, 0) && fin(0, N - 7), 'qr', `${n} bytes: finder patterns`);
      let tim = true; for (let i = 8; i < N - 8; i++) if (m[6][i] !== (i % 2 === 0) || m[i][6] !== (i % 2 === 0)) tim = false;
      R.check(tim, 'qr', `${n} bytes: timing patterns`);
      R.check(m[N - 8][8] === true, 'qr', `${n} bytes: dark module`);
      // format info: both copies equal, a valid BCH(15,5) code word, error correction level M
      let f1 = 0, f2 = 0; const b1 = [], b2 = [];
      for (let i = 0; i <= 5; i++) b1[i] = m[i][8]; b1[6] = m[7][8]; b1[7] = m[8][8]; b1[8] = m[8][7]; for (let i = 9; i < 15; i++) b1[i] = m[8][14 - i];
      for (let i = 0; i < 8; i++) b2[i] = m[8][N - 1 - i]; for (let i = 8; i < 15; i++) b2[i] = m[N - 15 + i][8];
      b1.forEach((b, i) => { f1 |= (b ? 1 : 0) << i; }); b2.forEach((b, i) => { f2 |= (b ? 1 : 0) << i; });
      const raw = f1 ^ 0x5412; let r = raw >>> 10; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
      R.check(f1 === f2 && (((raw >>> 10) << 10) | r) === raw && raw >>> 13 === 0, 'qr', `${n} bytes: format info ${f1.toString(2)} / ${f2.toString(2)}`);
    }
    R.check(q('x'.repeat(214)) === null && q('Õ'.repeat(107)) === null, 'qr', 'too long is not encoded');
    // golden matrices: these were read back with two QR decoders (OpenCV's and WeChat's) when written
    const GOLD = { 'https://viki-ee.github.io/tunniplaan/#class:-132|week': '2577c724feefaab9', 'https://viki-ee.github.io/tunniplaan/#teacher:-12|day': 'b44adfaf4c388e73', 'http://192.168.1.20:8080/#room:-5|day': '1be6f252861d29e6' };
    for (const [s, h] of Object.entries(GOLD)) R.check(crypto.createHash('sha1').update(q(s).map((r) => r.map((x) => (x ? 1 : 0)).join('')).join('\n')).digest('hex').slice(0, 16) === h, 'qr', `"${s}" encodes differently than the decoded reference`);
    const svg = P.ev(`qrSvg('https://viki-ee.github.io/tunniplaan/', 'x')`);
    R.check(/^<svg viewBox="0 0 (\d+) \1"[^>]*role="img"[^>]*><path fill="#000" d="(M\d+ \d+h1v1h-1z)+"\/><\/svg>$/.test(svg), 'qr', `svg: ${svg.slice(0, 80)}`);
  }

  for (const [lang, now] of [['et', '2026-12-01T09:20:00'], ['ru', '2026-12-16T12:00:00'], ['en', '2027-02-23T10:00:00'], ['uk', '2026-10-27T10:00:00']]) {
    const events = EVENTS.map((e) => ({ ...e, target: null, note: '', done: false, remind: false, updatedAt: 1 }));
    const P = await loadPage({ settings: { lang }, now, menu: menuData(), storage: { events } });
    P.ev(RECORDER);
    const ents = P.ev(`[...DATA.classes.map((x) => ({ type: 'class', id: x.id })), ...DATA.teachers.slice(0, ${lang === 'et' ? 999 : 25}).map((x) => ({ type: 'teacher', id: x.id })), ...DATA.rooms.slice(0, ${lang === 'et' ? 999 : 15}).map((x) => ({ type: 'room', id: x.id }))]`);
    // the class's own events go to the first class of each grade (targeted), the rest are for everyone
    const common = (tag, r, all) => {
      const bad = all.find((s) => BAD_TEXT.test(s)); R.check(!bad, 'text', `${tag}: drew "${bad}"`);
      R.check(r.nan === 0, 'nan', `${tag}: ${r.nan} shapes/texts at NaN`);
      R.check(r.h1 > 200 && Math.abs(r.h1 - r.h2) < 0.5, 'height', `${tag}: measured ${r.h1}, drew ${r.h2}`);
      R.check(r.maxY <= r.h2 + 0.5 && r.minX >= -0.5 && r.maxX <= r.W + 0.5, 'bounds', `${tag}: text out of the image (x ${r.minX.toFixed(0)}…${r.maxX.toFixed(0)} of ${r.W}, y ${r.maxY.toFixed(0)} of ${r.h2.toFixed(0)})`);
      const s = r.shapes; R.check(!s.n || (s.minX >= -0.5 && s.maxX <= r.W + 0.5 && s.minY >= -0.5 && s.maxY <= r.h2 + 0.5), 'bounds', `${tag}: a shape out of the image (x ${s.minX}…${s.maxX} of ${r.W}, y ${s.minY}…${s.maxY} of ${r.h2})`);
    };
    // a drawing of `what` for the selected entity; returns what is drawn and what should be on it
    const draw = (ent, what, set, extra = '') => P.ev(`(() => {
      S.sel = ${JSON.stringify(ent)}; ${set}
      const o0 = outOpts('${what}', outEnt()), dry = __rec(), wet = __rec(), f = OUT_DRAW['${what}'];
      ${what === 'wall' ? `o0.H = o0.W * 2400 / 1080;` : ''}
      const h1 = f(dry.ctx, { ...o0, dry: true }), h2 = f(wet.ctx, { ...o0, H: o0.H, dry: false });
      ${extra}
      return { h1, h2, W: o0.W, H: o0.H, name: ename(outEnt()), texts: wet.out.texts, maxY: wet.out.maxY, minX: wet.out.minX, maxX: wet.out.maxX, nan: wet.out.nan + dry.out.nan, shapes: wet.out.shapes, want: typeof want === 'undefined' ? null : want };
    })()`);
    // the lessons a grid drawing must show: each block (subject, rooms), or for crowded cells the group count
    const gridWant = (offDays) => `const offs = [0, 1, 2, 3, 4].map((d) => ${offDays ? 'noSchool(iso(dateOfDay(d)))' : 'null'});
      const G = gridModel(o0.ls.filter((l) => !offs[l.d]), true), want = G.cells.flatMap((c) => c.blocks.map((b) => ({ s: subj(b.l).name, short: subj(b.l).short || '', k: c.blocks.length,
        rooms: S.sel.type === 'room' ? [] : [...new Set(b.parts.flatMap((x) => x.l.r))].map((id) => IDX.room[id] && IDX.room[id].short).filter(Boolean) })));
      want.offs = offs.filter(Boolean).map((x) => x.title);`;
    const lessonsOn = (tag, all, want, o) => {
      const has = (name) => all.some((s) => s.includes(name) || cut(s, name));
      for (const w of want) {
        checks++;
        const s = sp(w.s), short = sp(w.short);
        if (o.crowd && w.k > o.crowd) { R.check(all.some((x) => x.includes(o.crowdText(w.k)) || x.includes(short) || cut(x, o.crowdText(w.k))), 'lesson', `${tag}: no "${o.crowdText(w.k)}" for a cell with ${w.k} groups`); continue; }
        R.check(has(s) || (short && has(short)) || all.some((x) => x.includes(' / ') && x.includes(s)), 'lesson', `${tag}: "${s}" missing`);
        if (o.rooms) for (const room of w.rooms) R.check(all.some((x) => x.split(/[ ,→/]+/).includes(room) || x.endsWith('…')), 'room', `${tag}: room ${room} of ${s} missing`);
      }
    };
    for (const ent of ents) {
      // ---- the grid under the week, planner, mini and wallpaper ----
      for (const wk of [0, 3]) {
        const bad = P.ev(`(() => {
          S.sel = ${JSON.stringify(ent)}; S.wk = ${wk};
          const out = [], P = DATA.periods, offs = [0, 1, 2, 3, 4].map((d) => noSchool(iso(dateOfDay(d)))), ls = lessonsFor(outEnt()).filter(visible).filter((l) => !offs[l.d]);
          const G = gridModel(ls, true), seen = new Map();
          G.cells.forEach((c) => {
            if (!G.rows[c.i] || G.rows[c.i].p !== c.a || !G.rows[c.j] || G.rows[c.j].p !== c.z || c.j < c.i) out.push('cell rows ' + c.i + '…' + c.j + ' for periods ' + c.a + '…' + c.z);
            c.blocks.forEach((b) => b.parts.forEach((x) => { seen.set(x.l, (seen.get(x.l) || 0) + 1); const z = Math.min(x.l.p + x.l.n - 1, P.length - 1); if (x.l.p < c.a || z > c.z) out.push('lesson ' + x.l.p + '+' + x.l.n + ' outside its cell ' + c.a + '…' + c.z); }));
          });
          ls.forEach((l) => { if (seen.get(l) !== 1) out.push(subj(l).name + ' (day ' + l.d + ', period ' + l.p + ') in ' + (seen.get(l) || 0) + ' cells'); });
          for (let d = 0; d < 5; d++) { const cs = G.cells.filter((c) => c.d === d); cs.forEach((c, k) => { if (k && cs[k - 1].j >= c.i) out.push('day ' + d + ': cells overlap'); }); }
          const ps = G.rows.filter((r) => !r.lunch).map((r) => r.p); ps.forEach((p, k) => { if (k && p !== ps[k - 1] + 1) out.push('period rows ' + ps.join(',')); });
          G.rows.forEach((r, k) => { if (r.lunch) r.lunch.forEach((x) => { const a = G.rows[k - 1].p, b = G.rows[k + 1] && G.rows[k + 1].p; if (!(mins(P[a].start) < x.a && (b === undefined || mins(P[b].start) >= x.a))) out.push('lunch ' + fmt(x.a) + ' after period ' + a); }); });
          const cid = selClassId(); if (cid && ps.length) for (let d = 0; d < 5; d++) { const lu = lunchOf(cid, d); if (lu && ps.some((p) => mins(P[p].start) < lu[0]) && ps.some((p) => mins(P[p].start) >= lu[0]) && !G.rows.some((r) => r.lunch && r.lunch.some((x) => x.d === d))) out.push('no lunch row on day ' + d); }
          const need = (c) => 10 + c.blocks.length * 30, h = gridHeights(G, 20, 8, need);
          G.cells.forEach((c) => { const have = h.slice(c.i, c.j + 1).reduce((a, x) => a + x, 0); if (have + 0.01 < need(c)) out.push('cell ' + c.a + '…' + c.z + ' day ' + c.d + ': ' + have.toFixed(1) + ' px for ' + need(c)); });
          return out;
        })()`);
        checks++;
        R.check(!bad.length, 'grid', `${lang} ${ent.type}:${ent.id} wk${wk}: ${bad.slice(0, 3).join('; ')}`);
      }
      // ---- day and week ----
      for (const wk of [0, 1]) for (const what of ['day', 'week']) for (const day of what === 'week' ? [0] : [0, 1, 2, 3, 4]) {
        const r = P.ev(`(() => {
          S.sel = ${JSON.stringify(ent)}; S.wk = ${wk}; S.day = ${day};
          const e = entOf(S.sel.type, S.sel.id), ls = lessonsFor(e).filter(visible), W = ${what === 'week' ? 1000 : 540};
          const dry = __rec(), wet = __rec(), f = ${what === 'week' ? 'drawWeek' : 'drawDay'};
          const h1 = f(dry.ctx, { e, ls, W, bw: false, dry: true }), h2 = f(wet.ctx, { e, ls, W, bw: ${wk === 1}, dry: false });
          const days = ${what === 'week' ? '[0, 1, 2, 3, 4]' : `[${day}]`}, want = [];
          for (const d of days) {
            if (noSchool(iso(dateOfDay(d)))) continue;
            for (const l of ls.filter((x) => x.d === d)) want.push({ s: subj(l).name, short: subj(l).short || '', rooms: S.sel.type === 'room' ? [] : l.r.map((id) => IDX.room[id] && IDX.room[id].short).filter(Boolean) });
          }
          return { h1, h2, W, name: ename(e), texts: wet.out.texts, maxY: wet.out.maxY, minX: wet.out.minX, maxX: wet.out.maxX, nan: wet.out.nan, shapes: wet.out.shapes, want,
            offs: days.map((d) => noSchool(iso(dateOfDay(d)))).filter(Boolean).map((x) => x.title), date: ${what === 'week' ? `fmtD(dateOfDay(4), { day: 'numeric', month: 'long', year: 'numeric' })` : `capFirst(fmtD(dateOfDay(S.day), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))`} };
        })()`);
        draws++;
        const tag = `${lang} ${ent.type}:${ent.id} wk${wk} ${what}${what === 'day' ? day : ''}`;
        const all = r.texts.map((x) => sp(x.s)), joined = all.join('\n');
        r.name = sp(r.name); r.offs = r.offs.map(sp);
        common(tag, r, all);
        R.check(all.some((s) => r.name.startsWith(s.replace(/…$/, '')) || s === r.name), 'header', `${tag}: no "${r.name}" in the header`);
        R.check(all.some((s) => s.includes(r.date)), 'header', `${tag}: no date "${r.date}"`);
        R.check(all.includes('viki-ee.github.io/tunniplaan'), 'footer', `${tag}: no address in the footer`);
        for (const off of r.offs) R.check(joined.includes(off) || all.some((s) => cut(s, off)), 'off', `${tag}: day off "${off}" not shown`);
        lessonsOn(tag, all, r.want, { rooms: true });
      }
      // ---- planner (a normal week and the Christmas break week), mini, wallpaper ----
      const n = ent.type === 'class' || lang === 'et' ? 1 : 0;
      for (const wk of n ? [0, 3] : [0]) {
        const r = draw(ent, 'plan', `S.wk = ${wk};`, gridWant(true)), tag = `${lang} ${ent.type}:${ent.id} wk${wk} planner`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        lessonsOn(tag, all, r.want, { rooms: true });
        for (const off of r.want.offs.map(sp)) R.check(all.includes(off) || all.some((s) => cut(s, off)), 'off', `${tag}: day off "${off}" not shown`);
        R.check(all.includes(P.ev(`t('out_notes')`)), 'plan', `${tag}: no notes column`);
      }
      {
        const r = draw(ent, 'mini', '', gridWant(false)), tag = `${lang} ${ent.type}:${ent.id} mini`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        R.check(r.h2 >= r.W / 1.45 - 0.5, 'mini', `${tag}: ${r.W}×${r.h2} is wider than a quarter of A4`);
        lessonsOn(tag, all, r.want, { rooms: true, crowd: 2, crowdText: () => ' / ' });
        R.check(!all.some((s) => /\d{1,2}\.\d{1,2}\./.test(s)), 'mini', `${tag}: a date on the usual week`);
      }
      for (const theme of n ? ['dark', 'light'] : ['dark']) {
        const r = draw(ent, 'wall', `OUT.theme = '${theme}';`, gridWant(false)), tag = `${lang} ${ent.type}:${ent.id} wallpaper ${theme}`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, { ...r, h1: r.h2 }, all);
        R.check(Math.abs(r.h2 - r.H) < 0.01, 'wall', `${tag}: ${r.h2} high, the screen is ${r.H}`);
        R.check(r.texts.every((x) => x.y - x.px > r.H * 0.3), 'wall', `${tag}: text in the clock's area: "${(r.texts.find((x) => x.y - x.px <= r.H * 0.3) || {}).s}"`);
        R.check(r.maxY <= r.H * 0.93 || r.want.length > 60, 'wall', `${tag}: text down to ${r.maxY.toFixed(0)} of ${r.H.toFixed(0)} (the home bar)`);
        lessonsOn(tag, all, r.want, { rooms: false, crowd: 2, crowdText: (k) => P.ev(`t('x_groups', { n: ${k} })`) });
      }
      // ---- the school year: ten months, every break of this grade, its exams and school dates ----
      if (n) {
        const r = draw(ent, 'year', '', `const y0 = schoolYear(), rel = allEvents().filter((e) => evRelevant(e, S.sel));
          const want = Array.from({ length: 10 }, (_, k) => capFirst(fmtD(new Date(y0 + (k >= 4 ? 1 : 0), (8 + k) % 12, 1), { month: 'long' })));
          want.breaks = BREAKS.filter(([a]) => rel.some((e) => e.id === 'b' + a)).map(([, , i]) => (BREAK_N[S.settings.lang] || BREAK_N.en)[i]);
          want.dates = rel.filter((e) => (e.id || '').startsWith('sd')).filter((e) => e.date >= y0 + '-08-01' && e.date < (y0 + 1) + '-08-01').map((e) => e.title);
          want.own = EV.filter((e) => !e.deleted).map((e) => e.title);
          want.head = t('out_year_t', { a: y0, b: y0 + 1 });`);
        const tag = `${lang} ${ent.type}:${ent.id} year`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        R.check(all.includes(r.want.head), 'year', `${tag}: no "${r.want.head}"`);
        for (const m of r.want) R.check(all.includes(m), 'year', `${tag}: month "${m}" missing`);
        for (const b of r.want.breaks) { checks++; R.check(all.includes(sp(b)), 'year', `${tag}: break "${b}" not listed`); }
        const more = r.want.dates.length > 10;
        for (const d of r.want.dates.slice(0, more ? 9 : 10)) { checks++; R.check(all.some((x) => x === sp(d) || cut(x, sp(d))), 'year', `${tag}: date "${d}" not listed`); }
        if (more) R.check(all.some((x) => x.includes(P.ev(`t('w_more', { n: ${r.want.dates.length - 9} })`))), 'year', `${tag}: no "+n more" for the dates left out`);
        for (const e of r.want.own) R.check(!all.includes(sp(e)), 'year', `${tag}: "${e}" is someone's own event, not a public date`);
      }
      // ---- gymnasium courses: every subject with its lessons a week ----
      if (n && P.ev(`(() => { S.sel = ${JSON.stringify(ent)}; return !!courseInfo(); })()`)) {
        const r = draw(ent, 'courses', '', `const want = courseInfo().rows.map((x) => ({ name: x.name + (x.half ? ' *' : ''), n: t('crs_n', { n: x.n }) }));`);
        const tag = `${lang} ${ent.type}:${ent.id} courses`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        for (const c of r.want) { checks++; R.check(all.some((x) => x === sp(c.name) || cut(x, sp(c.name))), 'courses', `${tag}: "${c.name}" missing`); }
        R.check(r.want.every((c) => all.includes(sp(c.n))), 'courses', `${tag}: lessons a week missing`);
      }
      // ---- month: December (break, holidays, own events) and April (state exams, spring break) ----
      if (n) for (const [y, m] of [[2026, 11], [2027, 3]]) {
        const r = draw(ent, 'month', `OUT.month = { y: ${y}, m: ${m} };`, `const first = '${y}-${String(m + 1).padStart(2, '0')}-01', last = iso(new Date(${y}, ${m + 1}, 0));
          const want = allEvents().filter((e) => evRelevant(e, S.sel) && (e.end && e.end > e.date ? e.date <= last && e.end >= first : e.date >= first && e.date <= last)).map((e) => ({ t: e.title, multi: !!(e.end && e.end > e.date), d: e.date, time: e.time }));
          const C = courseInfo(); want.crs = C ? [...new Set(C.rows.flatMap((x) => x.dates).filter((d) => d >= first && d <= last))] : [];
          want.month = capFirst(fmtD(new Date(${y}, ${m}, 1), { month: 'long', year: 'numeric' }));`);
        const tag = `${lang} ${ent.type}:${ent.id} month ${y}-${m + 1}`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        R.check(all.includes(r.want.month), 'month', `${tag}: no "${r.want.month}"`);
        const perDay = {}; r.want.filter((e) => !e.multi).forEach((e) => { perDay[e.d] = (perDay[e.d] || 0) + 1; });
        for (const e of r.want) {
          checks++; const title = sp(e.t), s = e.time ? `${e.time} ${title}` : title;
          const shown = all.some((x) => x === s || x === title || cut(x, s) || cut(x, title));
          const more = !e.multi && perDay[e.d] + (r.want.crs.includes(e.d) ? 1 : 0) > 5; // the 5th and later can be in "+n more"
          R.check(shown || more, 'month', `${tag}: event "${s}" (${e.d}) missing`);
        }
        for (const d of r.want.crs) R.check(all.some((x) => x.startsWith(P.ev(`t('out_crs', { s: '' })`).trim())), 'month', `${tag}: course end on ${d} missing`);
      }
    }
    // ---- the "Show" switches: with everything off, no rooms, names, events, lunch row, class teacher or QR code ----
    if (lang === 'et') for (const ent of ents.filter((x, i) => x.type === 'class' || i % 6 === 0)) {
      for (const k of ['day', 'week', 'plan', 'mini', 'wall', 'month']) {
        const r = P.ev(`(() => {
          S.sel = ${JSON.stringify(ent)}; S.wk = 0; S.day = 2; OUT.month = null; OUT.show = {};
          const keys = outShowKeys('${k}'); OUT.show = Object.fromEntries(Object.keys(OUT_SHOW).map((x) => [x, false]));
          const o = outOpts('${k}', outEnt()); if ('${k}' === 'wall') o.H = o.W * 2.2; OUT.show = {};
          const rec = __rec(), h = OUT_DRAW['${k}'](rec.ctx, { ...o, dry: false }), e = outEnt(), ls = o.ls;
          const rooms = S.sel.type === 'room' ? [] : [...new Set(ls.flatMap((l) => l.r).map((id) => IDX.room[id] && IDX.room[id].short).filter(Boolean))];
          const names = S.sel.type === 'class' ? [...new Set(ls.flatMap((l) => l.t).map((id) => IDX.teacher[id] && (IDX.teacher[id].short || IDX.teacher[id].name)).filter((x) => x && x.length > 3))] : S.sel.type === 'teacher' ? [...new Set(ls.flatMap((l) => l.c).map((id) => IDX.class[id] && IDX.class[id].short).filter(Boolean))] : [];
          return { keys, texts: rec.out.texts.map((x) => x.s), rooms, names, kj: kjText(e), lunch: t('out_lunch'), scan: t('out_scan'), evs: allEvents().filter((x) => evRelevant(x, S.sel) && !['holiday', 'break'].includes(x.type) && !DATA.subjects.some((q) => x.title.includes(q.name) || q.name.includes(x.title))).map((x) => x.title) };
        })()`);
        const tag = `et ${ent.type}:${ent.id} ${k} with everything off`, toks = new Set(r.texts.flatMap((x) => sp(x).split(/[ ,→/·]+/))); draws++;
        for (const room of r.rooms) R.check(!toks.has(room), 'show', `${tag}: room ${room} drawn`);
        for (const n of r.names) R.check(ent.type === 'teacher' ? !toks.has(n) : !r.texts.some((x) => x.includes(n)), 'show', `${tag}: "${n}" drawn`);
        R.check(!r.texts.includes(r.lunch), 'show', `${tag}: lunch row drawn`);
        R.check(!r.kj || !r.texts.some((x) => x.includes(r.kj)), 'show', `${tag}: class teacher line drawn`);
        R.check(!r.texts.includes(r.scan), 'show', `${tag}: QR code text drawn`);
        if (k !== 'month') for (const ev of r.evs) R.check(!r.texts.some((x) => x.includes(ev)), 'show', `${tag}: event "${ev}" drawn`);
        R.check(r.texts.every((x) => !BAD_TEXT.test(x)), 'show', `${tag}: odd text`);
      }
    }
    // ---- the bells: every period and every lunch break, for a class (its own lunch marked) and a teacher ----
    for (const ent of P.ev(`[{ type: 'class', id: DATA.classes[0].id }, { type: 'class', id: DATA.classes[DATA.classes.length - 1].id }, { type: 'teacher', id: DATA.teachers[0].id }]`)) {
      const r = draw(ent, 'bells', '', `const want = DATA.periods.map((p) => fmt(mins(p.start)) + ' – ' + fmt(mins(p.end))); want.lunch = LUNCH.map((x) => fmt(mins(x[2])) + ' – ' + fmt(mins(x[3])));`);
      const tag = `${lang} ${ent.type}:${ent.id} bells`, all = r.texts.map((x) => sp(x.s)); draws++;
      common(tag, r, all);
      for (const p of [...r.want, ...r.want.lunch]) { checks++; R.check(all.includes(p), 'bells', `${tag}: "${p}" missing`); }
    }
    // ---- one day of the canteen: every dish, its numbers, the day's total ----
    for (const ent of P.ev(`DATA.classes.slice(0, 3).map((x) => ({ type: 'class', id: x.id }))`)) {
      for (let k = 0; k < 5; k++) {
        const r = draw(ent, 'menu', `OUT.menuMode = 'day'; OUT.menuDay = (() => { const d = outMenuDays()[${k}]; return d ? [d[0].url, d[1]] : null; })(); S.settings.allergens = ['G'];`,
          `const p = outMenuDay(), items = p[0].days[p[1]].filter((x) => x && typeof x === 'object'), tot = p[0].totals && p[0].totals[p[1]];
          const want = items.map((x) => ({ name: mtr(x).name, kcal: x.kcal == null ? null : num(x.kcal) })); want.total = tot && tot.kcal ? [t('out_total'), num(tot.kcal)] : null; want.day = capFirst(fmtD(menuDate(p[0], p[1]), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })); OUT.menuMode = 'week'; OUT.menuDay = null;`);
        const tag = `${lang} ${ent.type}:${ent.id} menu day ${k}`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        R.check(all.includes(r.want.day), 'menu', `${tag}: no date "${r.want.day}"`);
        for (const d of r.want) { checks++; R.check(all.some((x) => x === sp(d.name) || cut(x, sp(d.name)) || sp(d.name).startsWith(x)), 'menu', `${tag}: dish "${d.name}" missing`); if (d.kcal) R.check(all.includes(d.kcal), 'menu', `${tag}: ${d.kcal} kcal of "${d.name}" missing`); }
        if (r.want.total) R.check(all.includes(r.want.total[0]) && all.includes(r.want.total[1]), 'menu', `${tag}: day total missing`);
      }
    }
    // ---- the canteen menu: every dish, allergens, the class's lunch break ----
    for (const ent of P.ev(`DATA.classes.slice(0, 6).map((x) => ({ type: 'class', id: x.id }))`)) {
      for (const [wk, alg] of [[-1, []], [0, ['G', 'L']]]) {
        const r = draw(ent, 'menu', `S.wk = ${wk}; S.day = 0; OUT.menuW = null; S.settings.allergens = ${JSON.stringify(alg)};`, `const w = outMenuWeek(); const want = w.days.flat().filter((x) => x && typeof x === 'object').map((x) => mtr(x).name); want.lunch = lunchOf(S.sel.id, 0); want.tags = w.days.flat().filter((x) => x && x.tags).flatMap((x) => x.tags).filter((c) => (w.legend || {})[c] && c !== 'T');`);
        const tag = `${lang} ${ent.type}:${ent.id} menu ${alg.join('')}`, all = r.texts.map((x) => sp(x.s)); draws++;
        common(tag, r, all);
        R.check(r.want.length > 10, 'menu', `${tag}: only ${r.want.length} dishes in the fixture`);
        for (const d of r.want) { checks++; R.check(all.some((x) => x === sp(d) || cut(x, sp(d))), 'menu', `${tag}: dish "${d}" missing`); }
        for (const c of new Set(r.want.tags)) R.check(all.includes(c), 'menu', `${tag}: allergen ${c} not marked`);
        if (r.want.lunch) R.check(all.some((x) => x.includes(P.ev(`fmt(${r.want.lunch[0]})`))), 'menu', `${tag}: the class's lunch break time missing`);
      }
    }
    // ---- the whole school's version (menu, bells, month, year): nothing of the class on screen, its lunch, teacher, own events or allergens ----
    for (const ent of P.ev(`DATA.classes.filter((c, i) => i % 9 === 0).map((x) => ({ type: 'class', id: x.id }))`)) {
      P.ev(`S.settings.allergens = ['G']; OUT.school = true; OUT.month = { y: 2026, m: 11 };`);
      const me = P.ev(`(() => { S.sel = ${JSON.stringify(ent)}; const e = outEnt(); return { name: ename(e), short: e.short || '', kj: kjText(e), lunch: lunchAll() }; })()`);
      for (const [what, set] of [['menu', `OUT.menuMode = 'week'; OUT.menuW = null;`], ['menu', `OUT.menuMode = 'day'; OUT.menuDay = null;`], ['bells', ''], ['month', ''], ['year', '']]) {
        const r = draw(ent, what, set + ' S.wk = 0; S.day = 1;'), all = r.texts.map((x) => sp(x.s)), tag = `${lang} whole school ${what} (${me.name})`; draws++;
        common(tag, r, all);
        const leak = all.find((x) => x === me.name || x === me.short || (me.kj && x.includes(me.kj)) || EVENTS.some((e) => x.includes(e.title.slice(0, 12))) || x.includes(P.ev(`t('out_myalg', { a: '' })`).trim().slice(0, 6)));
        R.check(!leak, 'school', `${tag}: "${leak}" on the whole school's version`); checks++;
        if (what === 'menu') R.check(all.some((x) => x.includes(sp(me.lunch).slice(0, 12))), 'school', `${tag}: every grade's lunch missing`);
        if (what === 'year') R.check(all.some((x) => x.includes(P.ev(`t('out_gr', { g: '12' })`))), 'school', `${tag}: the exams don't say whose`);
      }
      R.check(P.ev(`outLink('menu', true)`) === 'https://viki-ee.github.io/tunniplaan/#|menu' && P.ev(`outName('month')`).startsWith('tunniplaan-oismae-') && P.ev(`(() => { const w = OUT.what; OUT.what = 'month'; const x = outTitle(); OUT.what = w; return x; })()`) === 'Õismäe Gümnaasium', 'school', `${lang}: QR, file name or title of the whole school's version`);
      P.ev(`OUT.school = false; S.settings.allergens = []; OUT.month = null;`);
    }
    // ---- every menu the caterer has written (archive/menus/): the Söökla view, each dish's sheet, the print by week and day ----
    if (lang === 'et') {
      const ARCH = archiveMenu(), keep = P.ev('JSON.stringify(MENU.data)');
      P.set('MENU.data', ARCH); P.ev(`MENU.err = null; S.settings.allergens = ['G', 'PT', 'PR'];`); // PT (portion product) and PR (school scheme) aren't allergens, even if once saved
      R.check(P.ev('myAlg().join()') === 'G', 'menu', 'saved non-allergen marks are ignored');
      for (const w of ARCH.weeks) {
        archived++; const tag = `archive ${w.label}`, dishes = (w.days || []).flat().filter((x) => x && typeof x === 'object');
        R.check(!w.problems.length, 'menu', `${tag}: ${w.problems.join('; ')}`);
        P.ev(`MENU.kind = ${JSON.stringify(w.kind)}; MENU.w = ${JSON.stringify(w.url)}; menuView();`);
        const h = P.html('view'), txt = P.strip(h), bad = txt.match(BAD_TEXT);
        R.check(!bad, 'menu', `${tag}: the view says "${bad && bad[0]}"`);
        const notAlg = h.match(/data-act="allerg" data-v="(T|PT|PR|PRIA)"|<span class="tg[^"]*"[^>]*>(T|PT|PR|PRIA)<\/span>/);
        R.check(!notAlg, 'menu', `${tag}: "${notAlg && (notAlg[1] || notAlg[2])}" offered or shown as an allergen`);
        if (w.legend && w.legend.PT) { checks++; R.check(/data-act="allerg" data-v="G"/.test(h), 'menu', `${tag}: real allergens still offered`); }
        // only what the caterer marks T is called vegetarian; other alternatives (older menus: meat, fish) are "also on offer"
        const vegHtml = (h.match(/<div class="veg"><b>[\s\S]*?<\/ul><\/div>/g) || []).join(' '), alsoHtml = (h.match(/<div class="veg also">[\s\S]*?<\/ul><\/div>/g) || []).join(' ');
        const n = (hh, nm) => hh.split(`>${nm}<`).length - 1;
        for (const name of new Set(dishes.filter((d) => d.alt).map((d) => d.name))) {
          const nm = P.ev(`esc(${JSON.stringify(name)})`), alts = dishes.filter((d) => d.alt && d.name === name), T = alts.filter((d) => (d.tags || []).includes('T')).length; checks++;
          R.check(n(vegHtml, nm) === T && n(alsoHtml, nm) === alts.length - T, 'menu', `${tag}: "${name}" ${n(vegHtml, nm)}× under vegetarian (marked T ${T}×), ${n(alsoHtml, nm)}× also on offer`);
        }
        if (w.grade && dishes.some((d) => d.kcal != null)) R.check(txt.includes(P.ev(`t('m_portion_for', { g: gradeSpan(${JSON.stringify(w.grade)}) })`)), 'menu', `${tag}: whose portions the numbers are`);
        for (const x of dishes) { checks++; R.check(txt.includes(sp(x.name)), 'menu', `${tag}: "${x.name}" not in the view`); }
        (w.kcal || []).forEach((k, d) => { if (k && (w.days[d] || []).length) R.check(txt.includes(k + ' kcal'), 'menu', `${tag}: day ${d} total ${k} kcal not shown`); });
        w.days.forEach((ds, d) => (ds || []).forEach((x, k) => {
          P.click({ act: 'menufood', d: String(d), k: String(k) }); const sh = P.strip(P.html('sheet')), b2 = sh.match(BAD_TEXT);
          R.check(!b2 && sh.includes(sp(x.name)), 'menu', `${tag}: the sheet of "${x.name}" ${b2 ? 'says "' + b2[0] + '"' : 'lacks its name'}`); P.click({ act: 'close' });
        }));
        if (w.kind !== 'lunch') continue;
        const ent = P.ev(`({ type: 'class', id: DATA.classes[0].id })`);
        for (const day of [-1, 0, 1, 2, 3, 4]) {
          if (day >= 0 && !(w.days[day] || []).length) continue;
          const r = draw(ent, 'menu', day < 0 ? `OUT.menuMode = 'week'; OUT.menuW = ${JSON.stringify(w.url)}; OUT.menuDay = null;` : `OUT.menuMode = 'day'; OUT.menuDay = [${JSON.stringify(w.url)}, ${day}];`);
          const t2 = `${tag} ${day < 0 ? 'week' : 'day ' + day}`, all = r.texts.map((x) => sp(x.s)); draws++;
          common(t2, r, all);
          for (const x of day < 0 ? dishes : w.days[day]) { checks++; R.check(all.some((s2) => s2 === sp(x.name) || cut(s2, sp(x.name)) || sp(x.name).startsWith(s2)), 'menu', `${t2}: "${x.name}" not drawn`); }
        }
      }
      P.set('MENU.data', JSON.parse(keep)); P.ev(`OUT.menuMode = 'week'; OUT.menuW = null; OUT.menuDay = null; MENU.w = null; S.settings.allergens = [];`);
    }
    // ---- the sheet, with a stand-in canvas (the vm has none): every kind, steps, print, image, lock screen ----
    P.ev(CANVAS);
    P.ev(`S.sel = { type: 'class', id: DATA.classes.find((c) => /^9/.test(c.short)).id }; S.view = 'day'; S.wk = 0; S.day = 1; render();`);
    P.click({ act: 'print' });
    const wait = () => new Promise((r) => setTimeout(r, 30)); // the preview is drawn asynchronously
    await wait();
    let sh = P.html('sheet');
    const kinds = ['day', 'week', 'plan', 'mini', 'wall', 'month', 'year', 'menu', 'bells'];
    R.check(!sh.includes('data-v="courses"'), 'sheet', `${lang}: courses offered to a 9th grade class`);
    R.check(kinds.every((k) => sh.includes(`data-act="outwhat" data-v="${k}"`)), 'sheet', `${lang}: kinds ${kinds.filter((k) => !sh.includes(`data-v="${k}"`))} missing`);
    R.check(/data-act="outmode"/.test(sh) && /data-act="outprint"/.test(sh) && /data-act="outimg"/.test(sh) && /data-act="outstep"/.test(sh), 'sheet', `${lang}: sheet controls`);
    // steps: day → the next day; Friday → the next Monday; week → next week; month; menu weeks
    P.click({ act: 'outstep', o: '1' }); R.check(P.ev('S.day') === 2 && P.ev('S.wk') === 0, 'step', `${lang}: next day → ${P.ev('S.day')}/${P.ev('S.wk')}`);
    P.ev('S.day = 4'); P.click({ act: 'outstep', o: '1' }); R.check(P.ev('S.day') === 0 && P.ev('S.wk') === 1, 'step', `${lang}: Friday + 1 → ${P.ev('S.day')}/${P.ev('S.wk')}`);
    P.click({ act: 'outstep', o: '-1' }); R.check(P.ev('S.day') === 4 && P.ev('S.wk') === 0, 'step', `${lang}: Monday − 1 → ${P.ev('S.day')}/${P.ev('S.wk')}`);
    for (const k of kinds) {
      P.click({ act: 'outwhat', v: k }); await wait(); sh = P.html('sheet');
      R.check(P.ev('OUT.what') === k && new RegExp(`data-v="${k}" class="on"`).test(sh), 'sheet', `${lang}: ${k} not chosen`);
      R.check(!BAD_TEXT.test(P.strip(sh)), 'sheet', `${lang} ${k}: "${(P.strip(sh).match(BAD_TEXT) || [])[0]}"`);
      R.check(k === 'wall' ? /data-act="outtheme"/.test(sh) && !/data-act="outprint"/.test(sh) : /data-act="outmode"/.test(sh) && /data-act="outprint"/.test(sh), 'sheet', `${lang} ${k}: options`);
      R.check(['mini', 'wall'].includes(k) ? /class="note outstep"/.test(sh) : ['year', 'bells'].includes(k) ? !/outstep/.test(sh) : /data-act="outstep"/.test(sh), 'sheet', `${lang} ${k}: steps`);
      if (k === 'week' || k === 'plan') { const w0 = P.ev('S.wk'); P.click({ act: 'outstep', o: '1' }); R.check(P.ev('S.wk') === w0 + 1, 'step', `${lang} ${k}: next week`); P.click({ act: 'outstep', o: '-1' }); }
      if (k === 'month') { const m0 = P.ev('outMonth()'); P.click({ act: 'outstep', o: '1' }); P.click({ act: 'outstep', o: '1' }); const m = P.ev('OUT.month'); R.check(m.y * 12 + m.m === m0.y * 12 + m0.m + 2, 'step', `${lang} month: ${JSON.stringify(m0)} + 2 → ${JSON.stringify(m)}`); }
      if (k === 'menu') { // by day: the arrows walk through the days with a menu, across weeks
        P.click({ act: 'outmenu', v: 'day' }); await wait();
        const days = P.ev('outMenuDays().length'), d0 = P.ev('((d) => outMenuDays().findIndex(([w, i]) => w.url === d[0].url && i === d[1]))(outMenuDay())');
        R.check(P.ev('OUT.menuMode') === 'day' && /data-act="outmenu" data-v="day" class="on"/.test(P.html('sheet')), 'step', `${lang} menu: not by day`);
        for (let i = 0; i < days; i++) P.click({ act: 'outstep', o: '1' });
        R.check(P.ev('((d) => outMenuDays().findIndex(([w, i]) => w.url === d[0].url && i === d[1]))(outMenuDay())') === days - 1 && /data-o="1"[^>]*disabled/.test(P.html('sheet')), 'step', `${lang} menu by day: from day ${d0} not at the last of ${days}`);
        P.click({ act: 'outmenu', v: 'week' }); await wait();
        R.check(P.ev('OUT.menuMode') === 'week' && P.ev('outMenuWeek().url') === P.ev('outMenuDays()[outMenuDays().length - 1][0].url'), 'step', `${lang} menu: back by week, not on the day's week`);
        const ws = P.ev('outMenuWeeks().map((w) => w.from)'), cur = P.ev('outMenuWeek().from');
        P.click({ act: 'outstep', o: '-1' }); P.click({ act: 'outstep', o: '-1' }); R.check(P.ev('outMenuWeek().from') === ws[0], 'step', `${lang} menu: back to ${ws[0]}, at ${P.ev('outMenuWeek().from')} (from ${cur})`);
        R.check(/data-o="-1"[^>]*disabled/.test(P.html('sheet')), 'step', `${lang} menu: the first week can still go back`);
      }
      if (k !== 'wall') { // print: the drawing on an A4 page of the right orientation, four of the mini
        const before = P.ev('window.__printed');
        P.click({ act: 'outprint' }); for (let i = 0; i < 50 && P.ev('window.__printed') === before; i++) await new Promise((r) => setTimeout(r, 5));
        const page = P.get('pagesize').textContent, pageWant = P.ev(`OUT_KINDS['${k}'].page`);
        R.check(P.ev('window.__printed') === before + 1, 'print', `${lang} ${k}: not printed`);
        R.check(page.includes(`A4 ${pageWant}`), 'print', `${lang} ${k}: page "${page}"`);
        R.check(P.ev(`document.documentElement.classList.contains('outprint')`) && (P.html('printout').match(/<img /g) || []).length === (k === 'mini' ? 4 : 1), 'print', `${lang} ${k}: print box ${P.html('printout').slice(0, 80)}`);
        P.ev('outBack()');
        R.check(!P.ev(`document.documentElement.classList.contains('outprint')`) && !P.html('printout') && P.ev('S.view') === 'day', 'print', `${lang} ${k}: not back after printing`);
        P.click({ act: 'print', v: k }); await wait();
      }
    }
    // the "Show" switches: the ones that apply, pressing one turns it off and back on, remembered
    P.click({ act: 'outwhat', v: 'week' }); await wait();
    { const keys = [...P.html('sheet').matchAll(/data-act="outshow" data-v="(\w+)"/g)].map((m) => m[1]);
      R.check(['rooms', 'who', 'events', 'lunch', 'kj', 'qr'].every((x) => keys.includes(x)), 'show', `${lang}: week switches ${keys}`);
      P.click({ act: 'outshow', v: 'qr' }); R.check(P.ev('OUT.show.qr') === false && /data-v="qr" class=""/.test(P.html('sheet')) && /"qr":false/.test(P.ev("localStorage.getItem('oismae.outShow')") || ''), 'show', `${lang}: QR switch didn't turn off`);
      P.click({ act: 'outshow', v: 'qr' }); R.check(P.ev('OUT.show.qr') === true && /data-v="qr" class="on"/.test(P.html('sheet')), 'show', `${lang}: QR switch didn't turn back on`);
      P.click({ act: 'outwhat', v: 'menu' }); await wait(); R.check(/data-act="outshow" data-v="info"/.test(P.html('sheet')) && !/data-v="rooms"/.test(P.html('sheet')), 'show', `${lang}: menu switches`); }
    P.click({ act: 'outmode', v: 'bw' }); R.check(P.ev('S.settings.printMode') === 'bw' && /data-v="bw" class="on"/.test(P.html('sheet')), 'sheet', `${lang}: colours → black & white`);
    P.click({ act: 'outmode', v: 'color' });
    R.check(P.errors.length === 0, 'console', `${lang}: ${P.errors.slice(0, 2).join(' | ')}`);
  }
  // ---- in the app: print, share and the lock screen go through the bridge ----
  {
    const calls = [];
    const P = await loadPage({ settings: { lang: 'et' }, menu: menuData(), ua: 'Mozilla/5.0 (Linux; Android 15) TunniplaanApp/2.0', app: { setSchedule() {}, setMenu() {}, setReminders() {}, setBars() {}, version: () => '2.0', fontScale: () => 1,
      shareImage: (b, n2) => calls.push(['share', n2]), print: (t2, l) => calls.push(['print', l]), setWallpaper: () => calls.push(['wall']) } });
    P.ev(RECORDER); P.ev(CANVAS);
    const wait = () => new Promise((r) => setTimeout(r, 30));
    P.ev(`S.sel = { type: 'class', id: DATA.classes[0].id }; S.view = 'day'; render();`);
    P.click({ act: 'print', v: 'wall' }); await wait();
    const sh = P.html('sheet');
    R.check(/data-act="outlock"/.test(sh) && /data-act="outimg" data-how="share"/.test(sh) && !/data-how="save"/.test(sh), 'app', 'wallpaper buttons in the app: ' + (sh.match(/data-act="out(lock|img|print)"[^>]*/g) || []).join(' '));
    P.click({ act: 'outlock' }); await wait();
    P.click({ act: 'outimg', how: 'share' }); await wait();
    R.check(calls.some((c) => c[0] === 'wall') && calls.some((c) => c[0] === 'share' && /^tunniplaan-[a-z0-9-]+-wallpaper\.png$/.test(c[1])), 'app', `bridge calls ${JSON.stringify(calls)}`);
    P.ev('outWallDone(true)'); R.check(P.get('toast').textContent === P.ev(`t('out_lock_ok')`), 'app', `toast "${P.get('toast').textContent}" after the lock screen was set`);
    P.ev('outWallDone(false)'); R.check(P.get('toast').textContent === P.ev(`t('out_err')`), 'app', 'no error toast when the lock screen failed');
    P.click({ act: 'outwhat', v: 'week' }); await wait(); P.click({ act: 'outprint' }); await wait();
    R.check(calls.some((c) => c[0] === 'print' && c[1] === true), 'app', `week not printed landscape through the app (${JSON.stringify(calls)})`);
    P.ev('outBack()'); R.check(!P.ev(`document.documentElement.classList.contains('outprint')`), 'app', 'still printing after the print dialog closed');
    R.check(P.errors.length === 0, 'console', `app: ${P.errors.slice(0, 2).join(' | ')}`);
  }
  // ---- no canvas (old browsers): the day and the week print as the page itself ----
  {
    const P = await loadPage({ settings: { lang: 'et' } });
    P.ev(`S.sel = { type: 'class', id: DATA.classes[0].id }; S.view = 'day'; S.wk = 0; S.day = 1; render();`);
    P.click({ act: 'print' });
    const sh = P.html('sheet');
    R.check(/data-act="outwhat" data-v="day"/.test(sh) && /data-act="outwhat" data-v="week"/.test(sh) && !/data-v="plan"/.test(sh) && /data-act="outprint"/.test(sh), 'sheet', 'no canvas: day and week only');
    for (const what of ['day', 'week']) {
      P.click({ act: 'outwhat', v: what }); P.click({ act: 'outprint' });
      R.check(P.ev('S.view') === what, 'print', `no canvas ${what}: view ${P.ev('S.view')}`);
      R.check(P.get('pagesize').textContent.includes(what === 'day' ? 'portrait' : 'landscape'), 'print', `no canvas ${what}: page "${P.get('pagesize').textContent}"`);
      const head = P.get('printhead').innerHTML;
      R.check(what === 'day' ? head.includes(P.ev(`capFirst(fmtD(dateOfDay(1), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))`)) : head.includes(' – '), 'print', `no canvas ${what}: print header "${head}"`);
      P.ev('outBack()'); R.check(P.ev('S.view') === 'day', 'print', `no canvas ${what}: not back on the day after printing`);
      P.click({ act: 'print' });
    }
    R.check(P.errors.length === 0, 'console', `no canvas: ${P.errors.slice(0, 2).join(' | ')}`);
  }
  R.done(`${draws} drawings (day, week, planner, mini, wallpaper, month, year, courses, menu by week and day, bells; 4 languages, ${archived} archived menus, classes/teachers/rooms, breaks and holidays), ${checks} lessons/events/dishes found on them, QR codes, the sheet, print and the app bridge`);
})().catch((e) => { console.error('FAIL print + image:', e.stack || e); process.exitCode = 1; });
