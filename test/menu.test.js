'use strict';
process.env.TZ = 'Europe/Tallinn'; // the school's clock: fixtures and the page's times are Tallinn time, CI runs in UTC
// Canteen menu: link discovery, date ranges, day splitting, and the /api/menu endpoint (real pdftotext if installed).
const assert = require('assert');
const { startMock, setEnv } = require('./mock');
(async () => {
  const m = await startMock();
  setEnv(m.port);
  const menu = require('../scripts/menu.js');
  const { server } = require('../server.js');
  await new Promise((r) => server.listen(0, r));
  try {
    assert.deepEqual(menu.parseRange('Koolilõuna menüü kooliastmeti 30-04.12.2026'), { from: '2026-11-30', to: '2026-12-04' });
    assert.deepEqual(menu.parseRange('Koolil%C3%B5una_men%C3%BC%C3%BC_23_11-27_11_2026_TOG.pdf'), { from: '2026-11-23', to: '2026-11-27' });
    assert.deepEqual(menu.parseRange('29-02.01.2027'), { from: '2026-12-29', to: '2027-01-02' });
    const links = menu.findMenuLinks('<a href="/a/Koolil%C3%B5una_23_11-27_11_2026.pdf">Koolilõuna menüü 23-27.11.2026</a><a href="/a/Pikap%C3%A4evar%C3%BChma_01_12-04_12_2026%20%281%29.pdf"><b>Pikapäevarühma menüü 30-04.12.2026</b></a><a href="/a/K2.pdf">Koolilõuna menüü kooliastmeti 30-04.12.2026</a>', 'https://www.tallinn.ee/x');
    assert.equal(links.length, 3); assert.equal(links[0].from, '2026-11-30'); assert.equal(links.find((l) => l.kind === 'after').label, 'Pikapäevarühma menüü 30-04.12.2026');
    assert.deepEqual(menu.pickWeeks(links, '2026-12-03').map((l) => l.url.slice(-6)), ['K2.pdf', '29.pdf']);
    // days as rows
    const rows = menu.splitDays('Menüü\n\nESMASPÄEV 30.11     Hakklihakaste\n                    Kartul\nTEISIPÄEV           Seljanka\nKOLMAPÄEV  Kana\nNELJAPÄEV  Kala\nREEDE      Pannkoogid\n\nAllergeenid: G');
    assert.deepEqual(rows.days[0], ['Hakklihakaste', 'Kartul']); assert.deepEqual(rows.days[4], ['Pannkoogid', 'Allergeenid: G']); assert.deepEqual(rows.head, ['Menüü']);
    // days as columns
    const cols = menu.splitDays('Esmaspäev      Teisipäev      Kolmapäev      Neljapäev      Reede\nSupp           Seljanka       Kana           Kala           Pannkoogid\nLeib           Leib           Salat          Püree          Piim');
    assert.deepEqual(cols.days.map((d) => d[0]), ['Supp', 'Seljanka', 'Kana', 'Kala', 'Pannkoogid']); assert.deepEqual(cols.days[2], ['Kana', 'Salat']);
    assert.equal(menu.splitDays('no weekdays here'), null);
    // the real caterer table (text of Koolilõuna_menüü_30_11-04_12_2026_TOG.pdf via pdftotext -layout)
    const real = menu.parseTable(require('fs').readFileSync(require('path').join(__dirname, 'fixtures/koolilouna-30_11-04_12_2026.txt'), 'utf8'));
    assert.equal(real.grade, '4.-9. klass'); assert.deepEqual(real.kcal, [748, 744, 721, 785, 737]); assert.equal(real.legend.G, 'gluteen');
    assert.deepEqual(real.days.map((d) => d.find((x) => !x.alt).name), ['Hakklihakaste', 'Kanapihv', 'Kodune seljanka', 'Ahjus küpsetatud kala koore ja juustuga', 'Ühepajatoit']);
    assert.deepEqual(real.days.map((d) => d.filter((x) => x.alt).map((x) => x.name)), [['Pasta suvikõrvitsa ja tomatiga'], ['Läätse-köögiviljakotlet'], ['Rassolnik kruubiga'], ['Seene-tatrapada'], ['Aedviljahautis ubadega']]);
    assert.deepEqual(real.days.map((d) => d.length), [10, 11, 6, 10, 9]);
    const hk = real.days[0][0]; assert.deepEqual([hk.info, hk.tags, hk.g, hk.fat, hk.protein, hk.carbs, hk.kcal], ['sea- ja veisehakkliha, sibul, porgand, hapukoor, nisujahu, toiduõli', ['L', 'G'], 120, 15.63, 9.84, 4.24, 197]);
    assert.deepEqual(real.totals[0], { fat: 26.83, protein: 26.91, carbs: 99.76, kcal: 748 }); assert.equal(real.days[1].find((x) => x.name === 'Seemnesegu').carbs, 1.01, '"1.01" with a dot');
    assert.deepEqual(real.days[0].find((x) => x.name === 'Hibiskuse tee'), { name: 'Hibiskuse tee', info: '', tags: [], g: 200, fat: null, protein: null, carbs: null, kcal: null, alt: false });
    const pk = menu.parseTable(require('fs').readFileSync(require('path').join(__dirname, 'fixtures/pikapaev-01_12-04_12_2026.txt'), 'utf8'));
    // the caterer's typo in the week's average row ("Nädala keslmine:", 07–11.12.2026) is not a dish
    const typo = menu.parseTable(require('fs').readFileSync(require('path').join(__dirname, 'fixtures/pikapaev-01_12-04_12_2026.txt'), 'utf8').replace('Nädala keskmine:', 'Nädala keslmine:'));
    assert.deepEqual(typo, pk, '"Nädala keslmine" read like "Nädala keskmine"');
    assert.deepEqual(pk.kcal, [null, 397, 408, 457, 419], 'after-school: no Monday, "Kokku:" with a colon'); assert.deepEqual(pk.totals[3], { fat: 18.47, protein: 15.63, carbs: 57.13, kcal: 457 }); assert.equal(pk.days[0].length, 0);
    assert.deepEqual(pk.days[3].map((x) => x.name), ['Lihasupp köögiviljadega', 'Kaerahelbepuder moosiga', 'Rukkileib, sepik', 'Õun']); assert.deepEqual(pk.days[3][1].tags, ['L', 'G']);
    assert.equal(menu.parseTable('Esmaspäev  Supp'), null, 'not a table → null');
    // endpoint (mock tallinn.ee page + a real tiny PDF)
    const j = await (await fetch(`http://127.0.0.1:${server.address().port}/api/menu`)).json();
    assert.equal(j.weeks.length, 2); assert.deepEqual(j.weeks.map((w) => w.kind).sort(), ['after', 'lunch']);
    if (j.pdftotext) {
      const L = j.weeks.find((w) => w.kind === 'lunch'), A = j.weeks.find((w) => w.kind === 'after');
      assert.deepEqual(L.days[0].map((x) => [x.name, x.alt]), [['Hakklihakaste', false], ['Piim 2,5%', false], ['Pasta tomatiga', true]]); assert.equal(L.kcal[0], 748); assert.equal(L.legend.L, 'laktoos');
      assert.deepEqual(A.days[0], ['Hakklihakaste, kartul', 'Kapsasalat']); assert.deepEqual(A.days[4], ['Pannkoogid moosiga']);
    }
    else console.log('(pdftotext not installed: PDF → text part skipped)');
    // page blocked by Cloudflare → find this week's PDFs on files.tallinn.ee by name
    const base = `http://127.0.0.1:${m.port}`;
    const g = await menu.fetchMenu({ url: base + '/blocked', today: '2026-12-03' });
    assert.equal(g.via, 'guess'); assert.ok(/403/.test(g.pageError));
    assert.deepEqual(g.weeks.map((w) => [w.kind, w.from, w.to, decodeURIComponent(w.url.split('/').pop())]), [['lunch', '2026-11-30', '2026-12-04', 'Koolilõuna_menüü_30_11-04_12_2026_TOG.pdf'], ['after', '2026-12-01', '2026-12-04', 'Pikapäevarühma_menüü_01_12-04_12_2026 (1).pdf']]);
    if (g.pdftotext) assert.ok(g.weeks[0].days.some((d) => d.length), 'guessed PDF parsed');
    const again = await menu.guessLinks('2026-12-03', g); assert.equal(again.links.length, 2);
    assert.equal(again.tried.n, menu.candidates('lunch', '2026-12-07').length + menu.candidates('after', '2026-12-07').length, 'known weeks are not guessed again, only next week');
    await assert.rejects(menu.fetchMenu({ url: base + '/blocked', today: '2027-03-03' }), /none found/);
    // translations: every dish and ingredient of both real menus is in the dictionary
    const { translateMenu, phrase } = require('../scripts/menu-i18n.js');
    const both = translateMenu({ weeks: [real, pk] });
    assert.deepEqual(both.untranslated, [], 'no Estonian words left'); assert.deepEqual(both.wordByWord, [], 'all dishes have a proper translation');
    const hk2 = both.weeks[0].days[0][0];
    assert.deepEqual([hk2.tr.en.name, hk2.tr.ru.name, hk2.tr.uk.name], ['Minced meat sauce', 'Соус из фарша', 'Соус із фаршу']);
    assert.equal(hk2.tr.en.info, 'pork and beef mince, onion, carrot, sour cream, wheat flour, cooking oil');
    assert.equal(both.weeks[0].tr.en.legend.G, 'gluten'); assert.ok(/PRIA/.test(both.weeks[0].tr.en.notes[0]) && /head chef/.test(both.weeks[0].tr.en.notes[0]), 'notes translated sentence by sentence');
    // new dishes: word by word (compounds split, "-ga" = with)
    const u = new Set();
    assert.equal(phrase('Lihapallid tomatikastmega', u).en, 'Meatballs with tomato sauce');
    assert.equal(phrase('Brokoli-juustusupp', u).en, 'Broccoli cheese soup'); assert.equal(phrase('Brokoli-juustusupp', u).ru, 'Суп (брокколи, сыр)');
    const p2 = phrase('Kanakoivad ahjukartuliga xyzkaste', u); assert.equal(p2.ok, false); assert.ok(u.has('xyzkaste'), 'unknown words are reported');
    assert.deepEqual(menu.weekMondays('2026-12-05'), ['2026-11-30', '2026-12-07'], 'on Saturday: this week + next');
    console.log('PASS menu: links, dates, caterer table, rows/columns, /api/menu, blocked page → guessed PDFs');
  } catch (e) { console.error('FAIL menu', e); process.exitCode = 1; }
  // the menu watch (scripts/menu-watch.js): a new week's menu goes live within one poll of appearing on files.tallinn.ee
  try {
    const W = require('../scripts/menu-watch.js'), menu = require('../scripts/menu.js');
    const wk = (kind, from, to) => ({ kind, from, to, url: 'x' }), THIS = { weeks: [wk('lunch', '2026-11-30', '2026-12-04'), wk('after', '2026-12-01', '2026-12-04')] };
    assert.deepEqual(W.missing({ weeks: [] }, '2026-12-03'), ['lunch', 'after']);
    assert.deepEqual(W.missing({ weeks: [THIS.weeks[0], wk('lunch', '2026-12-07', '2026-12-11')] }, '2026-12-03'), ['after'], 'next week does not count for this one');
    assert.deepEqual(W.missing(THIS, '2026-12-04'), [], 'a week starting on Tuesday counts');
    // when: school days 05:00–18:00 Tallinn time (UTC+2 in winter, +3 in summer)
    assert.equal(W.watchTime(new Date('2026-12-07T03:00:00Z')), '2026-12-07', 'Monday 05:00');
    assert.equal(W.watchTime(new Date('2026-12-07T02:59:00Z')), null, '04:59');
    assert.equal(W.watchTime(new Date('2026-12-07T16:00:00Z')), null, '18:00');
    assert.equal(W.watchTime(new Date('2026-12-05T09:00:00Z')), null, 'Saturday');
    assert.equal(W.watchTime(new Date('2026-12-22T09:00:00Z')), null, 'Christmas break');
    assert.equal(W.watchTime(new Date('2027-02-24T09:00:00Z')), null, 'Independence Day');
    assert.equal(W.watchTime(new Date('2027-05-03T02:30:00Z')), '2027-05-03', 'summer time: 05:30');
    // finds this week's real file names on files.tallinn.ee (the mock has them)
    const real = async (url) => { const r = await fetch(url, { method: 'HEAD' }); return { ok: r.ok && /pdf/.test(r.headers.get('content-type') || '') }; };
    assert.deepEqual((await W.findNew(['lunch', 'after'], '2026-12-03', real)).map((f) => decodeURIComponent(f.url.split('/').pop())), ['Koolilõuna_menüü_30_11-04_12_2026_TOG.pdf', 'Pikapäevarühma_menüü_01_12-04_12_2026 (1).pdf']);
    // a fake world: the clock moves with sleep(), the PDFs appear at `out`, a deploy lands `lands` ms after it's started
    const world = ({ start, out = Infinity, lands = 5 * 6e4, live0 = { weeks: [] } }) => {
      let t = Date.parse(start); const calls = [], deployed = [], log = [];
      const names = new Set(menu.candidates('lunch', '2026-11-30').slice(0, 1).concat(menu.candidates('after', '2026-11-30').slice(3, 4)).map((c) => c.url));
      return { calls, log, polls: () => log.filter((x) => x === 'live').length,
        now: () => new Date(t), sleep: async (ms) => { t += ms; },
        liveMenu: async () => { log.push('live'); return deployed.some((d) => t >= d + lands) ? THIS : live0; },
        exists: async (url) => ({ ok: t >= Date.parse(out) && names.has(url) }),
        dispatch: async (wf) => { calls.push([wf, new Date(t).toISOString()]); if (wf === 'pages.yml') deployed.push(t); },
        notice: (a, b) => log.push(a + ': ' + b) };
    };
    // Monday-like: watch from 07:00, the menu appears at 07:32 → one deploy at the 07:40 poll, done when it's live
    let w = world({ start: '2026-12-03T05:00:00Z', out: '2026-12-03T05:32:00Z' });
    let r = await W.watch(w);
    assert.equal(r.done, 'have'); assert.deepEqual(w.calls, [['pages.yml', '2026-12-03T05:40:00.000Z']], 'one deploy, at the first poll after the PDFs appeared');
    // a deploy that doesn't land: asked again every 45 min, never more often; gives up after 5 h 45 min
    w = world({ start: '2026-12-03T05:00:00Z', out: '2026-12-03T05:00:00Z', lands: Infinity });
    r = await W.watch(w);
    assert.equal(r.done, 'timeout'); assert.ok(w.calls.length >= 6 && w.calls.length <= 8, `${w.calls.length} deploys`);
    assert.ok(w.calls.every(([, at], i) => !i || Date.parse(at) - Date.parse(w.calls[i - 1][1]) >= 45 * 6e4), 'at least 45 min apart');
    assert.ok(w.polls() <= W.MAX_H * 60 / W.POLL_MIN + 1, `${w.polls()} polls`);
    // stops at 18:00, doesn't start at night, on weekends or when the menu is live
    w = world({ start: '2026-12-03T15:45:00Z' }); r = await W.watch(w); assert.equal(r.done, 'closed'); assert.equal(w.polls(), 2, 'polls at 17:45 and 17:55, then stops');
    for (const start of ['2026-12-03T01:37:00Z', '2026-12-05T09:00:00Z', '2026-12-22T09:00:00Z']) { w = world({ start }); r = await W.watch(w); assert.equal(r.done, 'closed', start); assert.equal(w.calls.length + w.polls(), 0, start); }
    w = world({ start: '2026-12-03T05:00:00Z', live0: THIS }); r = await W.watch(w); assert.equal(r.done, 'have'); assert.equal(w.calls.length, 0);
    // after a deploy: start a watch only when this week's menu is missing on a school day
    w = world({ start: '2026-12-07T06:00:00Z', live0: THIS }); assert.equal(await W.kick(w), true); assert.deepEqual(w.calls.map((c) => c[0]), ['menu-watch.yml'], 'Monday: last week\'s menu only → watch');
    w = world({ start: '2026-12-03T06:00:00Z', live0: THIS }); assert.equal(await W.kick(w), false); assert.equal(w.calls.length, 0);
    w = world({ start: '2026-12-07T01:00:00Z' }); assert.equal(await W.kick(w), false, 'at 03:00 the watch waits for the morning');
    // the hourly deploy check also rebuilds while this week's lunch menu is missing
    const { decide } = require('../scripts/needs-build.js'), now = Date.parse('2026-12-07T08:45:00Z'), ago = (h) => new Date(now - h * 36e5).toISOString();
    assert.equal(decide({ ttFetchedAt: ago(1), menuFetchedAt: ago(1), scraped: true, menuWeeks: [['lunch', '2026-11-30', '2026-12-04']] }, now).go, true, 'Monday, last week\'s menu → rebuild');
    assert.equal(decide({ ttFetchedAt: ago(1), menuFetchedAt: ago(1), scraped: true, menuWeeks: [['lunch', '2026-12-07', '2026-12-11']] }, now).go, false, 'this week\'s menu → no rebuild');
    console.log('PASS menu watch: school days 05–18, finds the real file names, one deploy per new menu, gives up in time');
  } catch (e) { console.error('FAIL menu watch', e); process.exitCode = 1; }
  server.close(); m.server.close();
})();
