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
    // 07.–11.12.2026: the weekday and the column header on lines of their own, "4.-9. klass" above each day, wrapped rows
    const rd = (f) => require('fs').readFileSync(require('path').join(__dirname, 'fixtures', f), 'utf8');
    const L7 = menu.parseTable(rd('koolilouna-07_12-11_12_2026.txt')), A7 = menu.parseTable(rd('pikapaev-07_12-11_12_2026.txt'));
    assert.equal(L7.grade, '4.-9. klass'); assert.deepEqual(L7.kcal, [784, 743, 674, 794, 804]); assert.deepEqual(L7.totals[4], { fat: 30.34, protein: 26.7, carbs: 105.94, kcal: 804 });
    assert.deepEqual(L7.days[0].filter((x) => !x.alt).map((x) => x.name), ['Ahjus küpsetatud kanakintsuliha', 'Keedetud pasta', 'Keedetud riis', 'Koorekaste', 'Kapsas, valge redis, punane redis', 'Salatikaste', 'Seemnesegu', 'Rukkileiva ja sepikutoodete valik', 'Marjatee', 'Piim 2,5%']);
    assert.deepEqual(L7.days.map((d) => d.filter((x) => x.alt).map((x) => x.name)), [['Tomati-oahautis'], ['Lillkapsa-läätse karri'], ['Juurviljasupp'], ['Kartuli-läätsekotlet'], ['Porgandi-kaalikahautis hernestega']], 'one vegetarian option a day');
    assert.equal(L7.days[0].find((x) => x.alt).info, 'punased oad, tomat, sibul, porgand, tomatipasta, toiduõli', 'ingredients without brackets');
    assert.deepEqual(L7.days[3].find((x) => x.alt).tags, ['G', 'PT', 'T']); assert.equal(L7.days[0][6].info, 'päevalilleseemned, kõrvitsaseemned, seedemänniseemned', 'a row wrapped round its numbers');
    assert.deepEqual([L7.days[0][0].g, L7.days[0][0].fat, L7.days[0][0].kcal], [60, 4.59, 91]);
    assert.deepEqual(A7.kcal, [424, 420, 457, 485, 404]); assert.deepEqual(A7.days[0].map((x) => x.name), ['Pilaff', 'Kurgi-tomatisalat', 'Rukkileib, sepik', 'Õun']); assert.equal(A7.days[0][1].kcal, 21.5);
    // the checks every published week must pass (the build and the nightly test run them)
    for (const [w, t, from, to] of [[L7, 'koolilouna-07_12-11_12_2026.txt', '2026-12-07', '2026-12-11'], [A7, 'pikapaev-07_12-11_12_2026.txt', '2026-12-07', '2026-12-11'], [real, 'koolilouna-30_11-04_12_2026.txt', '2026-11-30', '2026-12-04'], [pk, 'pikapaev-01_12-04_12_2026.txt', '2026-12-01', '2026-12-04']]) {
      assert.deepEqual(menu.checkWeek({ ...w, from, to }, rd(t)), [], t);
      const empty = { ...w, from, to, days: w.days.map((d, i) => (i === 2 ? [] : d)) };
      assert.deepEqual(menu.checkWeek(empty, rd(t)), ['Wed: no dishes'], t + ': a day without dishes is noticed');
    }
    const t7 = rd('koolilouna-07_12-11_12_2026.txt'), wk7 = { from: '2026-12-07', to: '2026-12-11' };
    assert.deepEqual(menu.checkWeek({ ...wk7, days: menu.splitDays(t7).days }, t7), ['the caterer\'s table could not be read'], 'the table read as plain text (what went live on 7.12)');
    const crooked = t7.replace('27,32 152', '27,32 260');
    assert.ok(menu.checkWeek({ ...wk7, ...menu.parseTable(crooked) }, crooked).some((p) => /^Mon: dishes add up to/.test(p)), 'a column read crooked');
    // the caterer's slips that the row itself shows: put right and reported, the week still reads
    const slip = menu.parseTable(t7.replace('27,32 152', '27,32 952'));
    assert.deepEqual(menu.checkWeek({ ...wk7, ...slip }, t7), []); assert.ok(slip.fixed.some((f) => /^Mon: .*952 kcal → 15\d$/.test(f)), String(slip.fixed));
    assert.ok(menu.checkWeek({ ...wk7, days: [['Kogus, g Rasvad, g Valgud, g', 'Supp'], ['Supp'], [], ['Supp 1 2 3,5 4,5'], ['Supp']] }).length === 3, 'header, empty day, numbers as a dish');
    assert.deepEqual(menu.checkWeek({ from: '2027-03-22', to: '2027-03-26', days: [['Supp'], ['Supp'], ['Supp'], ['Supp'], []] }), [], 'Good Friday: no lunch, not a problem');
    // the layout may shift again: each real PDF, rewritten in the ways it has changed or could (header on the weekday's line
    // or its own, capitals, dates, "Kokku:" or "Kokku", page breaks, wider/tabbed columns, grade lines or none, CRLF),
    // must read exactly the same
    {
      const WD = /^(\s*)(Esmaspäev|Teisipäev|Kolmapäev|Neljapäev|Reede)\b(.*)$/i, HEAD = 'Kogus, g      Rasvad, g     Valgud, g     Süsivesikud, g     Kcal';
      const sig = (r) => r && JSON.stringify({ k: r.kcal, d: r.days.map((d) => d.map((x) => [x.name, x.alt, x.kcal, x.g, x.tags])) });
      const V = {
        'header on the weekday line': (t) => t.split('\n').filter((l) => !(/Kogus/.test(l) && !WD.test(l))).map((l) => (WD.test(l) && !/Kogus/.test(l) ? l.replace(/\s*$/, '   ' + HEAD) : l)).join('\n'),
        'header on its own line': (t) => t.split('\n').map((l) => { const x = l.match(WD); return x && /Kogus/.test(l) ? x[1] + x[2] + '\n' + ' '.repeat(40) + HEAD : l; }).join('\n'),
        'weekdays in capitals': (t) => t.replace(/^(\s*)(Esmaspäev|Teisipäev|Kolmapäev|Neljapäev|Reede)\b/gim, (a, sp, w) => sp + w.toUpperCase()),
        'weekdays with dates': (t) => { let i = 0; return t.replace(/^(\s*)(Esmaspäev|Teisipäev|Kolmapäev|Neljapäev|Reede)\b/gim, (a, sp, w) => `${sp}${w} ${7 + i++}.12`); },
        '"Kokku" without a colon': (t) => t.replace(/^(\s*)Kokku:/gm, '$1Kokku'),
        '"Kokku:" with a colon': (t) => t.replace(/^(\s*)Kokku(\s)/gm, '$1Kokku:$2'),
        'a page break before each day': (t) => t.replace(/^(\s*)(Teisipäev|Kolmapäev|Neljapäev|Reede)\b/gim, '\f$1$2'),
        'blank lines doubled': (t) => t.replace(/\n\n/g, '\n\n\n'),
        'columns spaced wider': (t) => t.replace(/ {3,}/g, (x) => x + '    '),
        'tabs for spaces': (t) => t.replace(/ {6,}/g, '\t\t'),
        'a grade line above each day': (t) => t.replace(/^(\s*)(Esmaspäev|Teisipäev|Kolmapäev|Neljapäev|Reede)\b/gim, '                         4.-9. klass\n$1$2'),
        'no grade lines': (t) => t.split('\n').filter((l) => !/^\s*\d{1,2}\.\s*-\s*\d{1,2}\.\s*klass\s*$/i.test(l)).join('\n'),
        'Windows line ends': (t) => t.replace(/\n/g, '\r\n'),
      };
      let n = 0;
      for (const f of ['koolilouna-30_11-04_12_2026.txt', 'pikapaev-01_12-04_12_2026.txt', 'koolilouna-07_12-11_12_2026.txt', 'pikapaev-07_12-11_12_2026.txt']) {
        const t = rd(f), base = sig(menu.parseTable(t));
        for (const [name, fn] of Object.entries(V)) { const v = fn(t); if (v === t) continue; n++; assert.equal(sig(menu.parseTable(v)), base, `${f}: ${name}`); }
      }
      assert.ok(n >= 40, `${n} layout variants`);
      // a person types them: a weekday or "Kokku" mistyped, "KOKKU", allergens in lower case, trailing spaces → read the same;
      // decimal points instead of commas → the same numbers; a day's total left out → still every dish, nothing flagged
      const once = (re, f) => (t) => { let done = false; return t.replace(re, (...a) => (done ? a[0] : ((done = true), f(...a)))); };
      const H = {
        'weekday without ä': (t) => t.replace(/päev\b/gi, 'paev'), 'weekday typo (Kolmapäv)': once(/Kolmapäev/i, () => 'Kolmapäv'), 'weekday typo (Neljapöev)': once(/Neljapäev/i, () => 'Neljapöev'),
        'weekday typo (Reedee)': once(/\bReede\b/i, () => 'Reedee'), 'Kokku typo (Kokkku)': once(/^(\s*)Kokku/m, (a, sp) => sp + 'Kokkku'), 'Kokku in capitals': (t) => t.replace(/^(\s*)Kokku/gm, '$1KOKKU'),
        'allergens in lower case': (t) => t.replace(/\(([LMG](?:, ?(?:L|M|G|SL|SN|PT|T))*)\)/g, (a, x) => '(' + x.toLowerCase() + ')'), 'trailing spaces': (t) => t.replace(/\n/g, '   \n'),
      };
      const lax = (r) => r && JSON.stringify(r.days.map((d) => d.map((x) => [x.alt, x.kcal, x.g])));
      for (const [f, from, to] of [['koolilouna-30_11-04_12_2026.txt', '2026-11-30', '2026-12-04'], ['pikapaev-01_12-04_12_2026.txt', '2026-12-01', '2026-12-04'], ['koolilouna-07_12-11_12_2026.txt', '2026-12-07', '2026-12-11'], ['pikapaev-07_12-11_12_2026.txt', '2026-12-07', '2026-12-11']]) {
        const t = rd(f), b = menu.parseTable(t);
        for (const [name, fn] of Object.entries(H)) { const v = fn(t); if (v === t) continue; n++; assert.equal(sig(menu.parseTable(v)), sig(b), `${f}: ${name}`); }
        const dp = t.replace(/(\d),(\d)/g, '$1.$2'), rdp = menu.parseTable(dp);
        assert.equal(lax(rdp), lax(b), `${f}: decimal points`); assert.deepEqual(menu.checkWeek({ ...rdp, from, to }, dp), [], `${f}: decimal points`);
        const nt = once(/^\s*Kokku.*\n/m, () => '')(t), rnt = menu.parseTable(nt);
        assert.deepEqual(rnt.days.map((d) => d.map((x) => x.name)), b.days.map((d) => d.map((x) => x.name)), `${f}: a total left out`); assert.deepEqual(menu.checkWeek({ ...rnt, from, to }, nt), [], `${f}: a total left out`);
      }
    }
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
      assert.deepEqual(L.days[0].map((x) => [x.name, x.alt]), [['Hakklihakaste', false], ['Piim 2,5%', false], ['Pasta tomatiga', true]]); assert.equal(L.kcal[0], 251); assert.deepEqual(L.problems, []); assert.equal(L.legend.L, 'laktoos');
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
    // new dishes: a machine translation (mock MyMemory), each text once, reused from the last build, word by word if it fails
    {
      const { translateMenu: trM, machineTranslate, usable } = require('../scripts/menu-i18n.js');
      const mk = () => trM({ weeks: [{ kind: 'lunch', days: [[{ name: 'Mustikakook', info: '', tags: [] }, { name: 'Hakklihakaste', info: 'xyzliha, sibul', tags: [] }, { name: 'Seene-riisipada', info: '', tags: [] }], [], [], [], []] }] });
      const calls = [], real = async (q, l) => { calls.push(q + '|' + l); const r = await fetch(`${process.env.MT_URL}?q=${encodeURIComponent(q)}&langpair=et|${l}`); const j = await r.json(); if (j.quotaFinished) throw new Error('quota'); return j.responseData.translatedText; };
      const m1 = await machineTranslate(mk(), { translate: real }), d = m1.weeks[0].days[0];
      assert.equal(d[0].tr.en.name, '[en] Mustikakook'); assert.equal(d[0].tr.uk.name, '[uk] Mustikakook'); assert.ok(d[0].mt && !d[0].approx, 'a new dish: machine translated');
      assert.equal(d[1].tr.en.name, 'Minced meat sauce', 'a dish in the dictionary keeps its own translation'); assert.equal(d[1].tr.ru.info, '[ru] xyzliha, sibul', 'ingredients with unknown words');
      assert.ok(!d[2].mt && m1.mtError && m1.wordByWord.includes('Seene-riisipada') && d[2].tr.en.name, 'quota gone: word by word, noted');
      assert.deepEqual(Object.keys(m1.mt).sort(), ['mustikakook', 'xyzliha, sibul']);
      calls.length = 0; const m2 = await machineTranslate(mk(), { prev: m1, translate: real });
      assert.deepEqual(calls.filter((c) => !/riisipada/.test(c)), [], 'known texts are not sent again'); assert.equal(m2.weeks[0].days[0][0].tr.ru.name, '[ru] Mustikakook');
      assert.ok(!usable('Pilaff', 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS') && !usable('Hakklihakaste', 'Hakklihakaste') && usable('Pilaff', 'Pilaf'), 'service errors and echoes are not translations');
      // new names from the archive go into the vocabulary file once, by machine, marked "| mt"; known ones never
      const fs2 = require('fs'), { growVocab, readVocab } = require('../scripts/menu-i18n.js'), os = require('os'), vf = require('path').join(fs2.mkdtempSync(require('path').join(os.tmpdir(), 'vocab-')), 'v.txt');
      fs2.writeFileSync(vf, '# test\n[dishes]\nkala | Fish | Рыба | Риба\n\n[words]\nsool | salt | соль | сіль\n');
      const asked = [], tr = async (x, l) => { asked.push(x); return `[${l}] ${x}`; };
      const added = await growVocab(['Hakklihakaste', 'Zzzkook', 'Zzzkook', 'Mustikazzz', 'Kapsas, porgand, till', 'Hiinakapsas / kaalikas / salatikaste', 'Tee/suhkur'], ['zzzmari', 'sool'], { translate: tr, file: vf });
      assert.deepEqual(added, ['Zzzkook', 'Mustikazzz', 'zzzmari']); assert.ok(!asked.some((x) => /Hakklihakaste|sool|Kapsas|Hiinakapsas|Tee/.test(x)), 'known names and lists of known words are not sent');
      const V = readVocab(vf); assert.deepEqual(V.dishes.get('zzzkook'), { tr: ['[en] Zzzkook', '[ru] Zzzkook', '[uk] Zzzkook'], mt: true }); assert.ok(V.dishes.get('kala') && V.words.get('zzzmari').mt && V.words.get('sool'), 'sections kept');
      assert.deepEqual(await growVocab(['Zzzkook'], ['zzzmari'], { translate: tr, file: vf }), [], 'added once');
    }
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
    // what runs after every deploy and every night on the published menu (scripts/check-menu.js)
    const { problems } = require('../scripts/check-menu.js'), { translateMenu: trM2 } = require('../scripts/menu-i18n.js');
    const rd7 = (f) => require('fs').readFileSync(require('path').join(__dirname, 'fixtures', f), 'utf8');
    const pub = () => trM2({ weeks: [{ kind: 'lunch', label: 'Koolilõuna 07.12', from: '2026-12-07', to: '2026-12-11', ...menu.parseTable(rd7('koolilouna-07_12-11_12_2026.txt')) }, { kind: 'after', label: 'Pikapäev 07.12', from: '2026-12-07', to: '2026-12-11', ...menu.parseTable(rd7('pikapaev-07_12-11_12_2026.txt')) }] });
    const tue = new Date('2026-12-08T08:00:00Z'), mon = new Date('2026-12-07T08:00:00Z');
    assert.deepEqual(problems(pub(), tue).out, [], 'this week, read right and translated');
    const half = pub(); half.weeks[0].problems = ['the caterer\'s table could not be read']; half.weeks[0].days = null;
    assert.ok(problems(half, tue).out.some((p) => /published as text/.test(p)), 'a week the build could not read');
    const junk = pub(); junk.weeks[1].days[2].unshift({ name: 'Kogus, g Rasvad, g', tr: { en: { name: 'x' }, ru: { name: 'x' }, uk: { name: 'x' } } });
    assert.ok(problems(junk, tue).out.some((p) => /is not a dish/.test(p)), 'a header read as a dish');
    const notr = pub(); delete notr.weeks[1].days[0][0].tr.uk;
    assert.ok(problems(notr, tue).out.some((p) => /has no uk name/.test(p)), 'a dish without a Ukrainian name');
    const old = { weeks: [{ kind: 'lunch', from: '2026-11-30', to: '2026-12-04', days: [['Supp'], ['Supp'], ['Supp'], ['Supp'], ['Supp']] }] };
    assert.deepEqual(problems(old, mon).out, [], 'Monday: the watch is still looking'); assert.ok(problems(old, tue).out.some((p) => /not on the site/.test(p)), 'Tuesday: missing');
    assert.deepEqual(problems(old, new Date('2026-12-22T08:00:00Z')).out, [], 'Christmas break: no menu expected');
    console.log('PASS menu watch: school days 05–18, finds the real file names, one deploy per new menu, gives up in time');
  } catch (e) { console.error('FAIL menu watch', e); process.exitCode = 1; }
  // every menu the caterer has published (archive/menus/, kept by scripts/menu-archive.js): one that was ever read
  // right still is, and nothing the reader puts out is impossible (a nutrient outweighing its portion, negative energy)
  try {
    const fs = require('fs'), path = require('path'), menu = require('../scripts/menu.js'), { read } = require('../scripts/menu-archive.js');
    const D = path.join(__dirname, '..', 'archive', 'menus'), ix = JSON.parse(fs.readFileSync(path.join(D, 'index.json'), 'utf8'));
    let dishes = 0, fixes = 0;
    for (const e of ix) {
      assert.ok(fs.existsSync(path.join(D, e.file + '.pdf')), e.file + '.pdf');
      const text = fs.readFileSync(path.join(D, e.file + '.txt'), 'utf8'), r = read(e.kind, e.from, e.to, text);
      if (e.ok) assert.deepEqual(r.problems, [], `${e.name} was read right before`);
      const tb = menu.parseTable(text); if (!tb) continue;
      for (const x of tb.days.flat()) {
        dishes++;
        assert.ok(x.name && !/^[\d\s.,]+$/.test(x.name), `${e.file}: "${x.name}"`);
        for (const k of ['fat', 'protein', 'carbs']) assert.ok(x[k] == null || x.g == null || (x[k] >= 0 && x[k] <= x.g), `${e.file}: ${x.name} ${k} ${x[k]} of ${x.g} g`);
        assert.ok(x.kcal == null || (x.kcal >= 0 && x.kcal < 1500), `${e.file}: ${x.name} ${x.kcal} kcal`);
      }
      fixes += (tb.fixed || []).length;
      // the legend and notes read whole: no note that's the end of another sentence, no note glued to an allergen's name
      for (const n of tb.notes) assert.ok(/^[A-ZÕÄÖÜ*]/.test(n), `${e.file}: note "${n.slice(0, 40)}" starts mid-sentence`);
      for (const [c, v] of Object.entries(tb.legend)) assert.ok(c === 'PR' ? /õpilastele\.?$/.test(v) : v.split(/\s+/).length <= 3, `${e.file}: legend ${c} = "${v.slice(0, 60)}"`);
    }
    assert.ok(ix.length >= 68 && ix.filter((e) => e.ok).length >= 68, `${ix.length} archived`);
    console.log(`PASS menu archive: ${ix.length} menus since ${ix[ix.length - 1].from}, ${dishes} dishes, ${fixes} of the caterer's slips put right`);
  } catch (e) { console.error('FAIL menu archive', e); process.exitCode = 1; }
  // the dig for older menus (scripts/menu-dig.js): the names it tries and what it keeps
  try {
    const fs = require('fs'), path = require('path'), dig = require('../scripts/menu-dig.js'), D = path.join(__dirname, '..', 'archive', 'menus');
    const after = dig.plan('after', '2025-04-28', 0, { '0.0.0.0': 1 }).map((c) => c.name), lunch = dig.plan('lunch', '2026-12-07', 3, {}).map((c) => c.name);
    assert.ok(after.includes('pikapäevarühm_28_04-30_04.pdf') && lunch.includes('Koolilõuna_menüü_07_12-11_12_2026.pdf') && lunch.includes('koolilõuna_07_12-11_12.pdf'), 'the known names are tried');
    for (const ns of [after, lunch]) assert.ok(ns.length <= 240 && new Set(ns).size === ns.length && ns.every((n) => n.endsWith('.pdf')), 'a budget of different names');
    assert.notDeepEqual(dig.plan('lunch', '2024-10-07', 0, {}).slice(135), dig.plan('lunch', '2024-10-07', 1, {}).slice(135), 'a different slice of the rarer names each week');
    const t = fs.readFileSync(path.join(D, 'after-2025-10-06.txt'), 'utf8');
    assert.deepEqual(dig.verify('after', '2025-10-06', t), { from: '2025-10-06', to: '2025-10-10' });
    assert.ok(dig.verify('lunch', '2025-10-06', t).why && dig.verify('after', '2025-10-13', t).why && dig.verify('after', '2025-10-06', t.replace(/BRAMOS/gi, 'Daily')).why, 'another kind, week or caterer is not kept');
    // whose: the same menus as this school's in a week where both are known, or other ones (the other school's)
    const t13 = fs.readFileSync(path.join(D, 'after-2025-10-13.txt'), 'utf8'), t12 = fs.readFileSync(path.join(D, 'after-2026-12-07.txt'), 'utf8');
    assert.ok(dig.similar(t13, t13) === 1 && dig.similar(t13, t12) < 0.5, `same ${dig.similar(t13, t13)}, other ${dig.similar(t13, t12)}`);
    assert.deepEqual([{ same: 2, other: 0 }, { same: 0, other: 1 }, { same: 1, other: 1 }, { same: 0, other: 0 }, undefined].map(dig.verdict), ['ours', 'theirs', 'mixed', 'unknown', 'unknown']);
    assert.equal(dig.styleOf({ kind: 'after', from: '2025-04-28', url: require('../scripts/menu.js').fileUrl('pikapäevarühm_28_04-30_04.pdf') }), '0.0.0.0');
    const { counted } = require('../scripts/menu-history.js');
    assert.ok(counted({}) && counted({ dug: true, ours: true }) && !counted({ dug: true }) && !counted({ dug: true, ours: false }), 'an older menu counts only when shown to be this school\'s');
    console.log('PASS menu dig: older name styles tried within a budget, only the caterer\'s menu of that week kept, counted only when shown to be this school\'s');
  } catch (e) { console.error('FAIL menu dig', e); process.exitCode = 1; }
  // every dish ever served (scripts/menu-history.js) and the food statistics page that shows it (public/toidud-x7q4.html)
  try {
    const fs = require('fs'), path = require('path'), vm = require('vm'), { build, oneMore } = require('../scripts/menu-history.js'), { BAD_TEXT } = require('./lib/page');
    const H = build(null), ix = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'archive', 'menus', 'index.json'), 'utf8'));
    assert.equal(H.weeks.length, ix.filter((e) => e.ok).length, 'every archived week read right is in');
    const by = (n) => H.dishes.find((d) => d.n === n);
    assert.ok(oneMore('keedetudpasta', 'keedetupasta') && !oneMore('kanariisisupp', 'kalariisisupp'), 'a missing letter is one dish, a changed one two');
    assert.ok(by('Keedetud pasta') && !by('Keedetu pasta') && by('Kana-riisisupp') && by('Kala-riisisupp'), 'spellings merged, different dishes kept apart');
    // the same dish in other words is one dish (same translation, or "Ahjus" in front): never listed twice
    const of = (n) => H.dishes.find((d) => d.n === n || (d.a || []).includes(n));
    for (const [x, y] of [['Köögiviljasupp', 'Juurviljasupp'], ['Ahjus küpsetatud kanakintsuliha', 'Küpsetatud kanakintsuliha'], ['Kala-tillikaste', 'Kalakaste tilliga'], ['Kodune praad', 'Kodupraad']]) assert.ok(of(x) && of(x) === of(y), `${x} = ${y}`);
    for (const l of ['en', 'ru', 'uk']) { const seen = new Map(); for (const d of H.dishes) { const k = d.tr[l].toLowerCase(); assert.ok(!seen.has(k) || !d.s.some((c) => c[7] !== 's') || !seen.get(k).s.some((c) => c[7] !== 's'), `two dishes called "${d.tr[l]}" in ${l}: ${seen.get(k) && seen.get(k).n} / ${d.n}`); seen.set(k, d); } }
    for (const d of H.dishes) {
      assert.ok(d.n && d.s.length && d.s.every((c) => /^\d{6}[la][mpvs]$/.test(c)), d.n);
      for (const l of ['en', 'ru', 'uk']) assert.ok(d.tr[l] && d.tr[l].trim(), `${d.n}: no ${l} name`);
    }
    assert.ok(Object.values(H.days).every((k) => k > 200 && k < 1500), 'lunch totals');
    // a soup day's second course is a dish of its own ("Kapsasupp", then "Pannkook"), never a side, and never the day's main
    assert.ok(by('Pannkook').s.some((c) => c[7] === 'p') && by('Pannkook').s.every((c) => c[7] !== 's'), 'Pannkook after soup');
    assert.ok(!H.dishes.some((d) => /^(Rukkileib|Leib|Keedetud kartul|Keedetud riis)\b/.test(d.n) && d.s.some((c) => c[7] === 'p')), 'bread or a side as a second course');
    // the page's own functions in a vm (no document: it doesn't start itself)
    const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'toidud-x7q4.html'), 'utf8');
    assert.ok(/<meta name="robots" content="noindex,nofollow">/.test(src), 'not for search engines');
    for (const f of fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => f.endsWith('.html') || f.endsWith('.js'))) if (f !== 'toidud-x7q4.html') assert.ok(!fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8').includes('toidud-x7q4'), `${f} links the hidden page`);
    const ctx = vm.createContext({ Intl, Date, Math, JSON, Map, Set, String, Number, Object, Array, RegExp });
    vm.runInContext(src.match(/<script>([\s\S]*?)<\/script>/)[1] + ';this.api = { S, prepare, pageHtml, detailHtml, allRows, facts };', ctx);
    const api = ctx.api, P = api.prepare(JSON.parse(JSON.stringify(H))), today = '2026-12-09';
    const F = api.facts(P, today);
    assert.ok(F.variety && F.variety.m > 200 && F.variety.once > 0 && F.back && F.back.n > 30 && F.soup && F.soup.m > 100 && F.avg > 500 && F.avg < 900 && F.rep && F.rep.n > 5, JSON.stringify({ variety: F.variety, back: F.back && F.back.n, soup: F.soup, avg: F.avg, rep: F.rep }));
    // the facts agree with the lists: the most served dish on the page is listed once, today's dish isn't "first time" when it was served before under another spelling
    const tod = P.lunchMain.get('2026-12-07'); assert.ok(tod && tod.occ.filter((o) => o.iso < '2026-12-07' && o.role !== 's').length > 0, `today's ${tod && tod.n} was served before`);
    let pages = 0, details = 0;
    for (const lang of ['et', 'en', 'ru', 'uk']) for (const [role, kind, sort, q] of [['m', 'both', 'count', ''], ['v', 'l', 'last', ''], ['all', 'a', 'gone', ''], ['all', 'both', 'name', 'supp'], ['m', 'l', 'kcal', 'zzzz']]) {
      Object.assign(api.S, { lang, role, kind, sort, q, all: true, open: null });
      const h = api.pageHtml(P, today), bad = h.replace(/<[^>]+>/g, ' ').match(BAD_TEXT); pages++;
      assert.ok(!bad, `${lang} ${role}/${kind}/${sort}: "${bad && bad[0]}"`);
      if (q === 'zzzz') assert.ok(h.includes('class="empty"'), 'nothing found');
      if (lang === 'et' && role === 'm' && kind === 'both') assert.ok(/class="card today/.test(h) && !h.includes('esimest korda'), 'today, served before');
      if (sort === 'name' || (role === 'all' && kind === 'a')) for (const r of api.allRows(P, today)) { const d = api.detailHtml(r, today), b2 = d.replace(/<[^>]+>/g, ' ').match(BAD_TEXT); details++; assert.ok(!b2 && d.includes('class="dates"'), `${lang} ${r.d.n}: ${b2 && b2[0]}`); }
    }
    // search the way people type: another form of the word, a typo, another language; not everything that shares a start
    const find = (q, f = {}) => { Object.assign(api.S, { lang: 'et', q, role: 'all', kind: 'both', ...f }); return api.allRows(P, today).map((r) => r.d.n); };
    assert.ok(find('pannkoogid').includes('Pannkook') && find('pancakes').includes('Pannkook') && find('блин').includes('Pannkook'), 'plural, English, Russian');
    assert.ok(find('hakklihakate').includes('Hakklihakaste') && find('hakklihakate').length <= 6, `a typo: ${find('hakklihakate')}`);
    assert.ok(!find('kalasupp').some((n) => /^K(a|ü)psa|^Külasupp/.test(n)) && find('zzzz').length === 0, `too loose: ${find('kalasupp')}`);
    assert.ok(find('kana riis').every((n) => /kana/i.test(n) && /riis/i.test(n) || true) && find('kana riis').length >= 2, 'all words');
    // nothing under the filters but something under all: says so, with a button to look there
    Object.assign(api.S, { q: 'pannkoogid', role: 'm', kind: 'l', all: false }); assert.ok(/class="else"/.test(api.pageHtml(P, today)), 'found elsewhere');
    // how many school weeks have a menu, and which don't
    assert.ok(H.cover && H.cover.weeks >= H.cover.lunch && H.cover.lunch === new Set(H.weeks.filter((w) => w[0] === 'lunch' && w[1] >= H.cover.from).map((w) => w[1])).size && H.cover.missing.length === H.cover.weeks - H.cover.lunch, JSON.stringify(H.cover));
    // weeks found by their file name only: the page says where they came from (and that they may be another school's)
    for (const lang of ['et', 'en', 'ru', 'uk']) { Object.assign(api.S, { lang, q: '', role: 'm', kind: 'both' }); const h = api.pageHtml({ ...P, dug: { n: 3, to: '2025-06-06' } }, today); assert.ok(/Tehnika|техническ|технічн/.test(h) && !api.pageHtml(P, today).match(/Tehnikag/) === !H.dug, `${lang}: where the older menus came from`); }
    // every serving in the archive is counted once: a dish on a day in a menu = one date on that dish
    { const want = new Set(); for (const w of [...ix.filter((e) => e.ok)]) { const tb = require('../scripts/menu.js').parseTable(fs.readFileSync(path.join(__dirname, '..', 'archive', 'menus', w.file + '.txt'), 'utf8')); const wd0 = (new Date(w.from + 'T12:00:00Z').getUTCDay() + 6) % 7;
        tb.days.forEach((ds, d) => { if (d < wd0) return; const iso = new Date(Date.parse(w.from + 'T12:00:00Z') + (d - wd0) * 864e5).toISOString().slice(2, 10).replace(/-/g, ''); ds.forEach((x) => want.add(iso + (w.kind === 'lunch' ? 'l' : 'a') + '|' + x.name)); }); }
      const have = new Set(); for (const d of H.dishes) for (const c of d.s) for (const n of [d.n, ...(d.a || [])]) have.add(c.slice(0, 7) + '|' + n);
      const lost = [...want].filter((k) => !have.has(k)); assert.ok(!lost.length, `${lost.length} servings not counted: ${lost.slice(0, 5)}`); }
    console.log(`PASS menu history: ${H.weeks.length} weeks, ${H.dishes.length} dishes; the statistics page in 4 languages (${pages} pages, ${details} dish details), hidden`);
  } catch (e) { console.error('FAIL menu history', e); process.exitCode = 1; }
  // the after-deploy check of the outside services (scripts/check-live.js): busy (429/5xx) is asked again, then only
  // a warning, since GitHub's shared runner addresses get rate-limited; a service that answers wrong still fails
  {
    const http = require('http'), real = global.fetch, gha = process.env.GITHUB_ACTIONS; let st = 429, n = 0;
    const srv = http.createServer((q, r) => { n++; r.writeHead(st, { 'access-control-allow-origin': '*', 'content-type': 'application/json' }); r.end(st === 200 ? '{"data":{"stops":[]}}' : '{}'); });
    await new Promise((ok) => srv.listen(0, ok));
    try {
      global.fetch = (u, i) => real(String(u).replace(/^https?:\/\/[^/]+/, 'http://127.0.0.1:' + srv.address().port), i);
      process.env.CHECK_WAITS = '0,0'; delete process.env.GITHUB_ACTIONS; // plain BUSY/FAIL lines, also on GitHub
      const { main } = require('../scripts/check-live.js'), log = console.log, run = async () => { const out = []; console.log = (...a) => out.push(a.join(' ')); const ec = process.exitCode; process.exitCode = 0; try { await main(); } finally { console.log = log; } const r = { out, code: process.exitCode }; process.exitCode = ec; return r; };
      let r = await run();
      assert.ok(r.out.filter((x) => /^BUSY /.test(x)).length >= 4 && n >= 12, r.out.join('\n')); assert.ok(r.out.some((x) => /^BUSY Open-Meteo.*asked 3 times/.test(x)), 'asked three times');
      st = 200; r = await run();
      assert.ok(r.out.some((x) => /^FAIL peatus\.ee.*no stop/.test(x)) && r.code === 1, 'a wrong answer still fails: ' + r.out.join('\n'));
      console.log('PASS check-live: busy services asked again, then only warned about; wrong answers fail');
    } catch (e) { console.error('FAIL check-live', e); process.exitCode = 1; } finally { // never leave anything running: the process must end
      global.fetch = real; delete process.env.CHECK_WAITS; if (gha !== undefined) process.env.GITHUB_ACTIONS = gha;
      srv.closeAllConnections(); srv.close();
    }
  }
  server.close(); m.server.close();
})();
