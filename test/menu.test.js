'use strict';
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
    // endpoint (mock tallinn.ee page + a real tiny PDF)
    const j = await (await fetch(`http://127.0.0.1:${server.address().port}/api/menu`)).json();
    assert.equal(j.weeks.length, 2); assert.deepEqual(j.weeks.map((w) => w.kind).sort(), ['after', 'lunch']);
    if (j.pdftotext) { const w = j.weeks[0]; assert.deepEqual(w.days[0], ['Hakklihakaste, kartul', 'Kapsasalat']); assert.deepEqual(w.days[4], ['Pannkoogid moosiga']); }
    else console.log('(pdftotext not installed: PDF → text part skipped)');
    console.log('PASS menu: links, dates, rows/columns, /api/menu');
  } catch (e) { console.error('FAIL menu', e); process.exitCode = 1; }
  server.close(); m.server.close();
})();
