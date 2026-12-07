'use strict';
process.env.TZ = 'Europe/Tallinn';
// Fuzzing: hundreds of random schools, built as raw EduPage tables (the shape the scraper gets), pushed through
// the real normalizer (server.js) and then through the real page. Every school is reproducible from its seed
// (FUZZ_SEED=1234 FUZZ_N=1 replays one).
//
// The random schools are deliberately nasty: overlapping and out-of-order periods, a 95-minute "period 1",
// lessons on Saturday, double/triple lessons running past the last period, duplicate cards, dangling ids,
// classes nobody teaches, teachers with no lessons, and names that try to break out of HTML
// (<img onerror>, "><svg onload>, quotes, </script>, RTL text, zero-width spaces, 300-character names).
//
// For every school: all nine views for random classes/teachers/rooms/groups/subjects at random moments, the
// lesson sheet, search, settings and more sheets, the app payload. Checks:
//   no exception · no console error · no undefined/NaN/null/[object/{placeholder} on screen
//   no HTML injection (every hostile name comes out escaped) · now/next logic consistent · hash round-trip
const { loadPage, rng, reporter, badText, RECORDER, BAD_TEXT } = require('./lib/page');
const { normalize } = require('../server.js');

const N = +process.env.FUZZ_N || (process.env.FULL ? 600 : 80);
const SEED0 = +process.env.FUZZ_SEED || 20261205;
const R = reporter('fuzz');

const HOSTILE = ['<img src=x onerror=alert(1)>', '"><svg onload=alert(2)>', "' onmouseover='alert(3)", '</script><script>alert(4)</script>', '<b>bold</b>',
  'A&amp;B', '&lt;tag&gt;', '${7*7}', '\\u0041', 'ˆ˜¨´', 'مرحبا بالعالم', 'שלום', 'Ölçü Ğğ Şş', 'Ваня-Ёж', '日本語の授業', '​​zero', 'tab\there', 'x'.repeat(300), '  padded  ', '-', '.', '0', 'Õismäe "Tõru"', 'Kehaline (P)'];
const NICE = ['Matemaatika', 'Eesti keel', 'Kehaline kasvatus', 'Füüsika', 'Keemia', 'Ajalugu', 'Kunst', 'Muusika', 'A-inglise keel', 'B-vene keel', 'Klassijuhatamine', 'Liikumisõpetus', 'Geograafia', 'Bioloogia'];
// raw markup from a name (escaped text like &lt;img … onerror=… is fine)
const INJECT = [/<img src=x/i, /<svg onload/i, /<script>alert/i, /\sonmouseover='alert/i, /<b>bold<\/b>/];

function rawSchool(r) {
  const name = (pool) => (r.chance(0.25) ? r.pick(HOSTILE) : r.pick(pool)) + (r.chance(0.3) ? ' ' + r.int(1, 99) : '');
  const id = (p, i) => (r.chance(0.08) ? p + ':' + i + '|x' : r.chance(0.1) ? '*' + i : r.chance(0.5) ? '-' + i : p + i);
  // periods: mostly sane, sometimes overlapping, unsorted, or with a long first period like the real school
  const np = r.int(2, 12), periods = []; let t = r.int(7 * 60, 9 * 60);
  for (let i = 0; i < np; i++) {
    const len = r.chance(0.1) ? r.int(80, 100) : r.int(30, 50);
    periods.push({ id: String(i), name: String(i), starttime: `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, endtime: `${Math.floor((t + len) / 60)}:${String((t + len) % 60).padStart(2, '0')}` });
    t += (r.chance(0.15) ? r.int(30, 45) : len) + r.int(0, 20);
    if (t > 22 * 60) break;
  }
  if (r.chance(0.2)) periods.reverse();
  const mk = (n, p, pool, short) => Array.from({ length: n }, (_, i) => ({ id: id(p, i), name: name(pool), short: short ? short(i) : undefined }));
  const subjects = mk(r.int(1, 25), 's', NICE);
  const teachers = mk(r.int(1, 40), 't', ['Mari Tamm', 'Jaan Kask', 'Olga Ivanova', 'Rea Lillemets', 'Sten Kaldma']);
  const grades = () => `${r.int(1, 12)}${r.pick(['A', 'B', 'C', 'D', 'KM', 'R', ''])}`;
  const classes = mk(r.int(1, 30), 'c', ['x'], () => (r.chance(0.15) ? r.pick(HOSTILE) : grades())).map((c) => ({ ...c, name: c.short }));
  const rooms = mk(r.int(0, 30), 'r', ['101', '126A', '001', 'Aula', 'Spordisaal'], (i) => (r.chance(0.1) ? r.pick(HOSTILE) : String(100 + i)));
  const groups = [];
  for (const c of classes) {
    if (r.chance(0.8)) groups.push({ id: 'all' + c.id, name: 'Terve klass', classid: c.id, entireclass: true });
    for (let k = r.int(0, 4); k > 0; k--) groups.push({ id: 'g' + groups.length, name: r.chance(0.2) ? r.pick(HOSTILE) : r.pick(['Tüdrukud', 'Poisid', 'Grupp 1', 'Grupp 2', 'Klass', 'Segakoor 1', 'Klass 2']) + (r.chance(0.3) ? ' ' : ''), classid: c.id, entireclass: false });
  }
  const lessons = [], cards = [];
  for (let i = 0, n = r.int(0, 220); i < n; i++) {
    const cs = r.some(classes, r.chance(0.15) ? r.int(2, 5) : 1), gs = cs.flatMap((c) => r.some(groups.filter((g) => g.classid === c.id), r.int(0, 1)));
    const l = { id: 'l' + i, subjectid: r.chance(0.03) ? 'nope' : r.pick(subjects).id, teacherids: r.some(teachers, r.int(0, 2)).map((x) => x.id), classids: cs.map((c) => c.id), groupids: gs.map((g) => g.id), durationperiods: r.chance(0.2) ? r.int(2, 4) : r.chance(0.03) ? 0 : 1 };
    if (r.chance(0.03)) l.teacherids = ['ghost'];
    lessons.push(l);
    for (let k = r.int(1, 3); k > 0; k--) {
      const days = Array.from({ length: r.chance(0.05) ? 7 : 5 }, () => (r.chance(0.25) ? '1' : '0')).join('');
      const card = { lessonid: l.id, period: r.pick(periods).id, days: r.chance(0.05) ? parseInt(days || '0', 2) : days, weeks: r.chance(0.1) ? r.pick(['10', '01', '11']) : '1', classroomids: rooms.length ? r.some(rooms, r.int(0, 2)).map((x) => x.id) : [] };
      cards.push(card);
      if (r.chance(0.05)) cards.push({ ...card }); // duplicate card
    }
  }
  if (r.chance(0.03)) cards.push({ lessonid: 'missing', period: '0', days: '10000' });
  return { periods, subjects, teachers, classes, classrooms: rooms, groups, lessons, cards };
}

(async () => {
  const t0 = Date.now(); let renders = 0, statuses = 0, schools = 0, images = 0;
  for (let k = 0; k < N; k++) {
    const seed = SEED0 + k, r = rng(seed), tag = `seed ${seed}`;
    let data;
    try { data = normalize(rawSchool(r), { id: '1', name: 'Fuzz (01. 09. 2026 - 18. 06. 2027)', from: '2026-09-01', year: 2026 }); }
    catch (e) { R.add('normalize', `${tag}: ${e.message}`); continue; }
    if (!data.classes.length && !data.teachers.length) continue;
    // the normalizer's promises: every lesson points at a real period, days 0–6, n ≥ 1, ids are strings
    for (const l of data.lessons) R.check(l.p >= 0 && l.p < data.periods.length && l.d >= 0 && l.d <= 6 && l.n >= 1 && [l.s, ...l.t, ...l.c, ...l.r, ...l.g].every((x) => typeof x === 'string'), 'normalize', `${tag}: bad lesson ${JSON.stringify(l).slice(0, 120)}`);
    const day = r.int(0, 6), now = `2026-12-${String(r.pick([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])).padStart(2, '0')}T${String(r.int(6, 20)).padStart(2, '0')}:${String(r.int(0, 59)).padStart(2, '0')}:00`;
    const lang = r.pick(['et', 'en', 'ru', 'uk']);
    let P;
    try { P = await loadPage({ data, now, settings: { lang, evening: true, fullNames: r.chance(0.5), weekMode: r.pick(['all', '1', '2']) }, width: r.pick([320, 400, 1200]) }); }
    catch (e) { R.add('load', `${tag}: ${e.message}`); continue; }
    schools++;
    const ents = P.ev(`ENTS.map((e) => [e.type, e.id])`);
    const sample = r.some(ents, 6);
    for (const [type, id] of sample) {
      P.ctx.__sel = [type, id];
      try { P.ev(`S.sel = { type: __sel[0], id: __sel[1] }; S.day = ${day > 4 ? 0 : day}; S.wk = 0;`); }
      catch (e) { R.add('select', `${tag} ${type}:${id}: ${e.message}`); continue; }
      for (const v of ['home', 'day', 'week', 'live', 'staff', 'events', 'bus', 'menu', 'stats', 'meet']) {
        if (!r.chance(0.6) && v !== 'day') continue;
        let html;
        try { P.ev(`S.view = '${v}'; render();`); html = P.html('app') + P.html('view') + P.html('favs'); renders++; }
        catch (e) { R.add('render', `${tag} ${type}:${id} ${v}: ${e.message}\n      ${String(e.stack).split('\n').slice(1, 3).join(' / ')}`); continue; }
        const b = badText(P.strip(html)); R.check(!b, 'text', `${tag} ${type}:${id} ${v} (${lang}): …${b}…`);
        for (const re of INJECT) R.check(!re.test(html), 'xss', `${tag} ${type}:${id} ${v}: unescaped ${re}`);
      }
      // now/next consistency through the day
      try {
        const bad = P.ev(`(() => { const e = entOf(S.sel.type, S.sel.id), ls = lessonsFor(e).filter(visible), out = [];
          for (let m = 6 * 60; m < 22 * 60; m += 7) { window.__NOW = '${now.slice(0, 10)}T' + String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0') + ':00';
            const st = status(ls);
            if (st.live && !(st.span[0] <= m && m < st.span[1])) out.push('live ' + m);
            if (st.next && !(lspan(st.next)[0] > m)) out.push('next ' + m);
            if (st.live && st.next && lspan(st.next)[0] < st.span[1]) out.push('next-in-live ' + m);
            const h = heroHtml(e, ls, st); if (/undefined|NaN|\\[object/.test(h.replace(/<[^>]+>/g, ' '))) out.push('hero ' + m); }
          window.__NOW = '${now}'; return out; })()`);
        statuses += 230;
        R.check(!bad.length, 'status', `${tag} ${type}:${id}: ${bad.slice(0, 4).join(', ')}`);
      } catch (e) { R.add('status', `${tag} ${type}:${id}: ${e.message}`); }
      // the drawings (day, week, planner, mini, wallpaper, month, year, bells, courses): drawn without errors,
      // nothing odd written, nothing outside the picture, no NaN coordinates
      for (const what of ['day', 'week', 'plan', 'mini', 'wall', 'month', 'year', 'bells', 'courses']) {
        try {
          const im = P.ev(`(() => { if (typeof __rec !== 'function') eval(${JSON.stringify(RECORDER)}.replace('function __rec', 'window.__rec = function'));
            OUT.month = null; const o = outOpts('${what}', entOf(S.sel.type, S.sel.id)); if ('${what}' === 'wall') o.H = o.W * 2.1;
            const W = o.W, a = __rec(), b = __rec(), f = OUT_DRAW['${what}'];
            const h1 = f(a.ctx, { ...o, dry: true }), h2 = f(b.ctx, { ...o, bw: true, dry: false });
            const out = b.out.texts.filter((x) => x.x < -0.5 || x.x + x.w > W + 0.5 || x.y > h2).map((x) => JSON.stringify(x.s.slice(0, 40)) + ' at ' + Math.round(x.x) + '…' + Math.round(x.x + x.w));
            const sh = b.out.shapes; if (sh.n && (sh.minX < -0.5 || sh.maxX > W + 0.5 || sh.minY < -0.5 || sh.maxY > h2 + 0.5)) out.push('a shape at x ' + Math.round(sh.minX) + '…' + Math.round(sh.maxX) + ', y ' + Math.round(sh.minY) + '…' + Math.round(sh.maxY));
            if (b.out.nan + a.out.nan) out.push((b.out.nan + a.out.nan) + ' NaN coordinates');
            return { h1, h2, W, texts: b.out.texts.map((x) => x.s), out, maxY: b.out.maxY }; })()`);
          images++;
          const bad = im.texts.find((x) => BAD_TEXT.test(x)); R.check(!bad, 'image', `${tag} ${type}:${id} ${what}: drew "${bad}"`);
          R.check(Math.abs(im.h1 - im.h2) < 0.5 && im.h2 > 100, 'image', `${tag} ${type}:${id} ${what}: measured ${im.h1}, drew ${im.h2}`);
          R.check(!im.out.length, 'image', `${tag} ${type}:${id} ${what}: outside the ${im.W} px picture: ${im.out.slice(0, 2).join(', ')}`);
        } catch (e) { R.add('image', `${tag} ${type}:${id} ${what}: ${e.message}\n      ${String(e.stack).split('\n').slice(1, 3).join(' / ')}`); }
      }
      // the hash survives a round trip (ids may contain : and |)
      try {
        const back = P.ev(`(() => { const s = S.sel; syncHash(); location.hash = '#' + S.sel.type + ':' + encodeURIComponent(S.sel.id) + '|' + S.view; S.sel = null; readHash(); const ok = S.sel && S.sel.type === s.type && S.sel.id === s.id; S.sel = s; return ok; })()`);
        R.check(back || type === 'subject', 'hash', `${tag} ${type}:${JSON.stringify(id)} doesn't survive the URL`);
      } catch (e) { R.add('hash', `${tag}: ${e.message}`); }
    }
    // sheets and search
    for (const [what, code] of [['lesson sheet', `S.view='day'; render(); (DATA.lessons.length && actions.lsheet) ? (actions.lsheet({ dataset: { i: '0' } }), $('#sheet').innerHTML) : ''`],
      ['settings', `actions.settings(); $('#sheet').innerHTML`], ['more', `actions.more(); $('#sheet').innerHTML`], ['bells', `actions.bells(); $('#sheet').innerHTML`],
      ['school info', `actions.schoolinfo(); $('#sheet').innerHTML`], ['payload', `JSON.stringify(appPayload())`],
      ['search', `(() => { const q = ${JSON.stringify(r.pick([...HOSTILE, 'ma', '1', 'a', '', 'Õ', '<']))}; return typeof searchEnts === 'function' ? JSON.stringify(searchEnts(q).slice(0, 5)) : ''; })()`]]) {
      try {
        const out = String(P.ev(code) || '');
        if (what !== 'payload' && what !== 'search') { const b = badText(P.strip(out)); R.check(!b, 'text', `${tag} ${what}: …${b}…`); for (const re of INJECT) R.check(!re.test(out), 'xss', `${tag} ${what}: unescaped ${re}`); }
      } catch (e) { R.add('sheet', `${tag} ${what}: ${e.message}`); }
    }
    R.check(!P.errors.length, 'console', `${tag}: ${P.errors.slice(0, 2).join(' | ')}`);
  }
  // ---------- the canteen menu parser: real PDF text, randomly damaged ----------
  const menu = require('../scripts/menu.js'), tr = require('../scripts/menu-i18n.js'), fs = require('fs'), path = require('path');
  const AR = path.join(__dirname, '..', 'archive', 'menus'); // plus every menu the caterer has written (all its layouts)
  const fx = [...fs.readdirSync(path.join(__dirname, 'fixtures')).map((f) => path.join(__dirname, 'fixtures', f)), ...fs.readdirSync(AR).filter((f) => f.endsWith('.txt')).map((f) => path.join(AR, f))].map((f) => fs.readFileSync(f, 'utf8'));
  let menus = 0;
  for (let k = 0; k < (process.env.FULL ? 3000 : 400); k++) {
    const r = rng(SEED0 * 7 + k), lines = r.pick(fx).split('\n');
    for (let j = r.int(0, 12); j > 0; j--) {
      const i = r.int(0, lines.length - 1);
      switch (r.int(0, 6)) {
        case 0: lines.splice(i, 1); break;                                                         // lost line
        case 1: lines.splice(i, 0, lines[r.int(0, lines.length - 1)]); break;                       // repeated line
        case 2: lines[i] = lines[i].slice(0, r.int(0, lines[i].length)); break;                     // cut line
        case 3: lines[i] = lines[i].replace(/\s{2,}/g, () => ' '.repeat(r.int(1, 9))); break;      // columns shift
        case 4: lines[i] = r.pick(HOSTILE) + '   ' + lines[i]; break;                               // junk
        case 5: lines[i] = lines[i].replace(/\d/g, () => String(r.int(0, 9))); break;              // numbers scrambled
        default: lines.reverse();
      }
    }
    const text = lines.join('\n');
    try {
      const out = menu.parseTable(text); menus++;
      if (out && out.days) {
        R.check(Array.isArray(out.days) && out.days.length <= 5, 'menu', `seed ${SEED0 * 7 + k}: ${out.days.length} days`);
        for (const d of out.days) for (const x of d || []) R.check(typeof x === 'string' || (x && typeof x.name === 'string' && x.name.trim()), 'menu', `seed ${SEED0 * 7 + k}: bad dish ${JSON.stringify(x).slice(0, 80)}`);
        const data = { weeks: [{ kind: 'lunch', ...out }] };
        tr.translateMenu(data);
        for (const d of out.days) for (const x of d || []) if (x && x.tr) for (const l of ['en', 'ru', 'uk']) R.check(!x.tr[l] || typeof x.tr[l].name === 'string', 'menu-i18n', `seed ${SEED0 * 7 + k}: ${l}`);
      }
      menu.splitDays && menu.splitDays(text);
    } catch (e) { R.add('menu', `seed ${SEED0 * 7 + k}: ${e.message}`); }
  }
  R.done(`${menus} damaged menus, ${schools} random schools (seeds ${SEED0}…${SEED0 + N - 1}), ${renders} renders, ${images} drawings, ${statuses} now/next moments, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit();
})().catch((e) => { console.error('FAIL fuzz (crashed)\n', e); process.exitCode = 1; process.exit(1); });
