'use strict';
// Print / image of the day and week: the drawing code runs against a recording 2D context (no browser), for every
// class, teacher and room on every school day of a few weeks (incl. a break week and a holiday), in all languages.
//   - every lesson of the day/week is on the image: its subject (full or short name) and its rooms
//   - the entity's name and the date/range are in the header; a day off shows its reason
//   - nothing undefined/NaN/[object …] is drawn, nothing is drawn outside the image
//   - the measuring pass and the drawing pass agree on the height
// Plus the sheet (what / colours / buttons) and the print flow (page size, print header, back to the view).
process.env.TZ = 'Europe/Tallinn';
const { loadPage, reporter, BAD_TEXT } = require('./lib/page');
const R = reporter('print + image');

// A 2D context that records text; text is 0.52 em wide per character, close enough to Fira Sans for layout.
const RECORDER = `function __rec() {
  const out = { texts: [], fonts: [], maxY: 0, minX: 1e9, maxX: -1e9 }; let px = 14;
  const ctx = {
    set font(f) { const m = /(\\d+(?:\\.\\d+)?)px/.exec(f); px = m ? +m[1] : 14; out.fonts.push(f); }, get font() { return px + 'px x'; },
    fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic',
    measureText(s) { return { width: String(s).length * px * 0.52 }; },
    fillText(s, x, y) { const w = String(s).length * px * 0.52, a = this.textAlign; const x0 = a === 'right' ? x - w : a === 'center' ? x - w / 2 : x;
      out.texts.push({ s: String(s), x: x0, y, w }); out.maxY = Math.max(out.maxY, y); out.minX = Math.min(out.minX, x0); out.maxX = Math.max(out.maxX, x0 + w); },
    fillRect() {}, beginPath() {}, roundRect() {}, rect() {}, fill() {}, arc() {}, save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx, out };
}`;

(async () => {
  let draws = 0, checks = 0;
  for (const [lang, now] of [['et', '2026-12-01T09:20:00'], ['ru', '2026-12-16T12:00:00'], ['en', '2027-02-23T10:00:00'], ['uk', '2026-10-27T10:00:00']]) {
    const P = await loadPage({ settings: { lang }, now });
    P.ev(RECORDER);
    const ents = P.ev(`[...DATA.classes.map((x) => ({ type: 'class', id: x.id })), ...DATA.teachers.slice(0, ${lang === 'et' ? 999 : 25}).map((x) => ({ type: 'teacher', id: x.id })), ...DATA.rooms.slice(0, ${lang === 'et' ? 999 : 15}).map((x) => ({ type: 'room', id: x.id }))]`);
    for (const ent of ents) {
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
          return { h1, h2, W, name: ename(e), texts: wet.out.texts, maxY: wet.out.maxY, minX: wet.out.minX, maxX: wet.out.maxX, want,
            offs: days.map((d) => noSchool(iso(dateOfDay(d)))).filter(Boolean).map((x) => x.title), date: ${what === 'week' ? `fmtD(dateOfDay(4), { day: 'numeric', month: 'long', year: 'numeric' })` : `capFirst(fmtD(dateOfDay(S.day), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))`} };
        })()`);
        draws++;
        const tag = `${lang} ${ent.type}:${ent.id} wk${wk} ${what}${what === 'day' ? day : ''}`;
        const sp = (x) => String(x).replace(/\s+/g, ' ').trim(); // names with double spaces are drawn with one
        const all = r.texts.map((x) => sp(x.s)), joined = all.join('\n');
        r.want.forEach((w) => { w.s = sp(w.s); w.short = sp(w.short); }); r.name = sp(r.name); r.offs = r.offs.map(sp);
        const bad = all.find((s) => BAD_TEXT.test(s)); R.check(!bad, 'text', `${tag}: drew "${bad}"`);
        R.check(r.h1 > 200 && Math.abs(r.h1 - r.h2) < 0.5, 'height', `${tag}: measured ${r.h1}, drew ${r.h2}`);
        R.check(r.maxY <= r.h2 && r.minX >= 0 && r.maxX <= r.W + 0.5, 'bounds', `${tag}: text out of the image (x ${r.minX.toFixed(0)}…${r.maxX.toFixed(0)} of ${r.W}, y ${r.maxY.toFixed(0)} of ${r.h2.toFixed(0)})`);
        R.check(all.some((s) => r.name.startsWith(s.replace(/…$/, '')) || s === r.name), 'header', `${tag}: no "${r.name}" in the header`);
        R.check(all.some((s) => s.includes(r.date)), 'header', `${tag}: no date "${r.date}"`);
        for (const off of r.offs) R.check(joined.includes(off) || all.some((s) => s.endsWith('…') && off.startsWith(s.slice(0, -1).trim())), 'off', `${tag}: day off "${off}" not shown`);
        const has = (name) => all.some((s) => s.includes(name) || (s.endsWith('…') && s.length > 3 && name.startsWith(s.slice(0, -1).trim().replace(/^↳ /, ''))));
        for (const w of r.want) {
          checks++;
          R.check(has(w.s) || (w.short && has(w.short)) || all.some((s) => s.includes(' / ') && s.includes(w.s)), 'lesson', `${tag}: "${w.s}" missing`);
          for (const room of w.rooms) R.check(all.some((s) => s.split(/[ ,→]+/).includes(room) || (s.endsWith('…') && s.length > 1)), 'room', `${tag}: room ${room} of ${w.s} missing`);
        }
      }
    }
    // the sheet and the print flow (no canvas in the vm: print only)
    P.ev(`S.sel = { type: 'class', id: DATA.classes[0].id }; S.view = 'day'; S.wk = 0; S.day = 1; render();`);
    P.click({ act: 'print' });
    const sh = P.html('sheet');
    R.check(/data-act="outwhat" data-v="day"/.test(sh) && /data-act="outwhat" data-v="week"/.test(sh) && /data-act="outmode"/.test(sh) && /data-act="outprint"/.test(sh), 'sheet', `${lang}: sheet controls`);
    P.click({ act: 'outmode', v: 'bw' }); R.check(P.ev('S.settings.printMode') === 'bw' && /data-v="bw" class="on"/.test(P.html('sheet')), 'sheet', `${lang}: colours → black & white`);
    for (const what of ['day', 'week']) {
      P.ev(`S.view = 'day'; render();`); P.click({ act: 'outwhat', v: what }); P.click({ act: 'outprint' });
      R.check(P.ev('S.view') === what, 'print', `${lang} ${what}: view ${P.ev('S.view')}`);
      R.check(P.get('pagesize').textContent.includes(what === 'day' ? 'portrait' : 'landscape'), 'print', `${lang} ${what}: page "${P.get('pagesize').textContent}"`);
      const head = P.get('printhead').innerHTML;
      R.check(what === 'day' ? head.includes(P.ev(`capFirst(fmtD(dateOfDay(1), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))`)) : head.includes(' – '), 'print', `${lang} ${what}: print header "${head}"`);
      P.ev('outBack()'); R.check(P.ev('S.view') === 'day', 'print', `${lang} ${what}: not back on the day after printing`);
    }
    P.click({ act: 'outmode', v: 'color' });
    R.check(P.errors.length === 0, 'console', `${lang}: ${P.errors.slice(0, 2).join(' | ')}`);
  }
  R.done(`${draws} images drawn (day + week, 4 languages, classes/teachers/rooms, a break and a holiday), ${checks} lessons found on them, sheet + print flow`);
})().catch((e) => { console.error('FAIL print + image:', e.stack || e); process.exitCode = 1; });
