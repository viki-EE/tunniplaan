'use strict';
// School news: the committed copy (seed/news.json) and how the home page and the news sheet show it.
process.env.TZ = 'Europe/Tallinn';
const fs = require('fs'), path = require('path');
const { loadPage, badText, reporter } = require('./lib/page');

const R = reporter('news');
const N = JSON.parse(fs.readFileSync(path.join(__dirname, '../seed/news.json'), 'utf8'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const count = (h, re) => (h.match(re) || []).length;

(async () => {
  // the data: every item is a dated title with a link on www.tallinn.ee, newest first, nothing twice
  R.check(N.base === 'https://www.tallinn.ee/et/' && /^https:\/\/www\.tallinn\.ee\//.test(N.source), 'data', 'base/source');
  R.check(/^\d{4}-\d\d-\d\d$/.test(N.asOf) && Array.isArray(N.items) && N.items.length > 500, 'data', 'asOf/items');
  const seen = new Set(), seenT = new Set();
  N.items.forEach((x, i) => {
    const [d, t, p] = x;
    R.check(x.length === 3 && /^20\d\d-[01]\d-[0-3]\d$/.test(d) && !isNaN(new Date(d)), 'data', `#${i} date ${d}`);
    R.check(d <= N.asOf, 'data', `#${i} dated after the copy was made: ${d}`);
    R.check(typeof t === 'string' && t.length > 2 && t === t.trim() && !/[<>]|&[a-z]+;|\s{2}/.test(t), 'data', `#${i} title ${JSON.stringify(t)}`);
    R.check(/^(oismae-gumnaasium\/)?uudis\/[a-z0-9-]+$/.test(p), 'data', `#${i} link ${p}`);
    R.check(!seen.has(p), 'data', `link twice: ${p}`); seen.add(p);
    R.check(!seenT.has(d + t), 'data', `posted twice: ${d} ${t}`); seenT.add(d + t);
    if (i) R.check(N.items[i - 1][0] >= d, 'data', `not newest first at #${i}: ${N.items[i - 1][0]} → ${d}`);
  });

  // home page: the newest four, linked to the articles, and a way to all of them
  for (const lang of ['et', 'en', 'ru', 'uk']) {
    const P = await loadPage({ settings: { lang }, now: '2026-12-02T10:00:00' });
    P.ev(`S.view = 'home'; render();`); await wait(20);
    const h = P.html('app');
    const rows = [...h.matchAll(/<a class="hrow nrow" href="([^"]+)"[^>]*><span class="hrt" lang="et">([^<]+)</g)];
    R.check(rows.length === 4, 'home', `${lang}: ${rows.length} news rows`);
    rows.forEach((m, i) => R.check(m[1] === N.base + N.items[i][2], 'home', `${lang} row ${i}: ${m[1]}`));
    R.check(h.includes('data-act="news"') && h.includes(`(${N.items.length})`), 'home', `${lang}: no "all news (${N.items.length})" button`);
    const b = badText(P.strip(h)); R.check(!b, 'text', `${lang} home: …${b}…`);

    // the sheet: every item under its month, search ignores case and diacritics
    P.click({ act: 'news' });
    let s = P.html('sheet');
    R.check(count(s, /class="nr"/g) === N.items.length, 'sheet', `${lang}: ${count(s, /class="nr"/g)} of ${N.items.length} items`);
    const months = new Set(N.items.map((x) => x[0].slice(0, 7))).size;
    R.check(count(s, /<h4 class="mh">/g) === months, 'sheet', `${lang}: ${count(s, /<h4 class="mh">/g)} month headings, ${months} months`);
    R.check(lang === 'et' ? !s.includes(P.ev(`I18N.en.news_et`)) : s.includes(P.ev(`t('news_et')`)), 'sheet', `${lang}: "in Estonian" note`);
    const b2 = badText(P.strip(s)); R.check(!b2, 'text', `${lang} sheet: …${b2}…`);
    const want = N.items.filter((x) => /ol(ü|u)mpiaad/i.test(x[1])).length;
    for (const q of ['OLÜMPIAAD', 'olumpiaad']) {
      for (const f of P.dom.handlers.input || []) f({ target: { id: 'newsq', value: q } });
      const got = count(P.html('newslist'), /class="nr"/g);
      R.check(want > 5 && got === want, 'search', `${lang} "${q}": ${got}, expected ${want}`);
    }
    for (const f of P.dom.handlers.input || []) f({ target: { id: 'newsq', value: 'zzqx' } });
    R.check(P.html('newslist').includes(P.ev(`esc(t('news_none'))`)), 'search', `${lang}: no "nothing found"`);
    for (const f of P.dom.handlers.input || []) f({ target: { id: 'newsq', value: '' } });
    R.check(count(P.html('newslist'), /class="nr"/g) === N.items.length, 'search', `${lang}: clearing the search`);
    R.check(P.errors.length === 0, 'console', `${lang}: ${P.errors.slice(0, 2).join(' | ')}`);
  }

  // no news file: the home page still links to the school's news page
  {
    const P = await loadPage({ news: null, settings: { lang: 'et' } });
    P.ev(`S.view = 'home'; render();`); await wait(20);
    const h = P.html('app');
    R.check(h.includes('href="https://www.tallinn.ee/et/oismae-gumnaasium/uudised"') && !h.includes('data-act="news"'), 'fallback', 'no link to the school news page when the file is missing');
    P.click({ act: 'news' }); R.check(P.html('sheet').includes(P.ev(`esc(t('news_p'))`)), 'fallback', 'sheet without data');
  }

  // an old copy (refreshed by hand) isn't shown on the home page as the latest news: links to the school's page instead
  for (const [now, fresh] of [['2026-12-20T10:00:00', true], ['2027-01-19T10:00:00', true], ['2027-02-01T10:00:00', false]]) {
    const P = await loadPage({ settings: { lang: 'et' }, now });
    P.ev(`S.view = 'home'; render();`); await wait(20);
    const h = P.html('app'), rows = (h.match(/class="hrow nrow"/g) || []).length;
    R.check(fresh ? rows === 4 && h.includes('data-act="news"') : rows === 0 && h.includes('href="https://www.tallinn.ee/et/oismae-gumnaasium/uudised"'), 'stale', `${now}: ${rows} news rows on the home page (copy from ${N.asOf})`);
  }

  // hostile data: titles are escaped, links stay on https
  {
    const evil = { asOf: '2026-12-05', source: 'https://www.tallinn.ee/et/oismae-gumnaasium/uudised', base: 'javascript:alert(1)//', items: [['2026-12-01', '<img src=x onerror=alert(1)>', 'x'], ['2026-11-01', '"><svg onload=alert(1)>', 'uudis/y']] };
    const P = await loadPage({ news: evil, settings: { lang: 'en' } });
    P.ev(`S.view = 'home'; render();`); await wait(20);
    P.click({ act: 'news' });
    const h = P.html('app') + P.html('sheet');
    R.check(!/<img src=x|<svg onload/i.test(h), 'xss', 'unescaped title');
    R.check(!/href="javascript:/i.test(h), 'xss', 'javascript: link');
  }

  // the weekly upkeep check (scripts/upkeep.js): one issue while something needs a person, closed when nothing does
  {
    const U = require('../scripts/upkeep.js'), asOf = N.asOf, add = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    R.check(!U.due(add(asOf, 20)).some((x) => /School news/.test(x)), 'upkeep', 'news fresh at 20 days');
    R.check(U.due(add(asOf, 31)).some((x) => /School news.*31 days old/.test(x)), 'upkeep', 'news stale after 30 days');
    R.check(!U.due('2027-04-01').some((x) => /Next school year/.test(x)) && U.due('2027-05-20').some((x) => /Next school year.*\(from 2027\)/.test(x)), 'upkeep', 'next school year asked for a month before the summer break');
    R.check(U.due('2027-09-02').some((x) => /run out/.test(x)), 'upkeep', 'dates run out');
    const issues = []; let n = 0;
    const request = async (u, o) => { const p = u.replace(/^.*\/repos\/o\/r/, ''), b = o.body && JSON.parse(o.body); n++;
      if (o.method === 'GET') return { ok: true, json: async () => issues.filter((i) => i.state === 'open') };
      if (o.method === 'POST') { issues.push({ number: issues.length + 1, state: 'open', ...b }); return { ok: true, json: async () => ({}) }; }
      const i = issues.find((x) => x.number === +p.split('/').pop()); Object.assign(i, b); return { ok: true, json: async () => i }; };
    const o = { token: 'x', repo: 'o/r', api: 'https://api', request };
    const r1 = await U.sync(['a'], o), r2 = await U.sync(['a'], o), r3 = await U.sync(['a', 'b'], o), r4 = await U.sync([], o), r5 = await U.sync([], o);
    R.check([r1, r2, r3, r4, r5].join() === 'opened,unchanged,updated,closed,nothing due' && issues.length === 1 && issues[0].state === 'closed' && issues[0].title === U.TITLE, 'upkeep', [r1, r2, r3, r4, r5].join());
  }

  R.done(`${N.items.length} items (${N.items[N.items.length - 1][0]} … ${N.items[0][0]}, copied ${N.asOf}), home + sheet + search in 4 languages, fallback, hostile data`);
})().catch((e) => { console.error('FAIL news:', e.stack || e); process.exitCode = 1; });
