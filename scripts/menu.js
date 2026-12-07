'use strict';
// School canteen menu: the school's page on tallinn.ee links one PDF per week (lunch + after-school group).
// We find those links, download the current/next week's PDFs and turn them into text with `pdftotext`
// (poppler-utils; installed by the Pages workflow). Without pdftotext we still publish the links.
const { spawnSync } = require('child_process');

const MENU_URL = process.env.MENU_URL || 'https://www.tallinn.ee/et/oismae-gumnaasium/sookla-menuu';
const pad2 = (n) => String(n).padStart(2, '0');
const DAYS = [/esmasp(ä|a)ev/i, /teisip(ä|a)ev/i, /kolmap(ä|a)ev/i, /neljap(ä|a)ev/i, /reede/i];
const dayOf = (s) => DAYS.findIndex((re) => re.test(s));
// A person types these PDFs: a weekday or "Kokku" with a letter missing, wrong or doubled ("Kolmapäv", "Neljapöev",
// "Kokkku") still counts. Letters compared without diacritics; one edit for short words, two for the weekdays.
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
function edits(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const near = (word, target) => { const w = fold(word); return !!w && edits(w, target) <= (target.length >= 8 ? 2 : 1); };
const WEEKDAYS = ['esmaspaev', 'teisipaev', 'kolmapaev', 'neljapaev', 'reede'];
const dayNear = (s) => { const i = dayOf(s); return i >= 0 ? i : WEEKDAYS.findIndex((w) => near(s, w)); };
const decodeEnt = (s) => String(s).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));

// "30-04.12.2026", "23.-27.11.2026", "30.11-04.12.2026", or from a file name "30_11-04_12_2026" → { from, to } (ISO dates)
function parseRange(s) {
  s = decodeURIComponent(String(s));
  let m = s.match(/(\d{1,2})[._](\d{1,2})[._]?\s*[-–]\s*(\d{1,2})[._](\d{1,2})[._](\d{4})/);
  if (m) {
    const y = +m[5], fm = +m[2], tm = +m[4];
    return { from: `${fm > tm ? y - 1 : y}-${pad2(fm)}-${pad2(m[1])}`, to: `${y}-${pad2(tm)}-${pad2(m[3])}` };
  }
  m = s.match(/(\d{1,2})\.?\s*[-–]\s*(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (m) {
    const y = +m[4], tm = +m[3], back = +m[1] > +m[2]; // "30-04.12" starts in the previous month
    const fm = back ? (tm === 1 ? 12 : tm - 1) : tm, fy = back && tm === 1 ? y - 1 : y;
    return { from: `${fy}-${pad2(fm)}-${pad2(m[1])}`, to: `${y}-${pad2(tm)}-${pad2(m[2])}` };
  }
  return null;
}

const kindOf = (s) => (/pikap(ä|a)ev|pikapaev/i.test(decodeURIComponent(s)) ? 'after' : 'lunch');

// All PDF links on the menu page, newest week first.
function findMenuLinks(html, base = MENU_URL) {
  const out = [], seen = new Set();
  for (const m of String(html).matchAll(/<a\b[^>]*href="([^"]+\.pdf[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    let url; try { url = new URL(decodeEnt(m[1]), base).href; } catch (_) { continue; }
    if (seen.has(url)) continue; seen.add(url);
    const label = decodeEnt(m[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    const range = parseRange(label) || parseRange(url);
    out.push({ kind: kindOf(label + ' ' + url), label: label || decodeURIComponent(url.split('/').pop()), url, from: range ? range.from : null, to: range ? range.to : null });
  }
  return out.sort((a, b) => String(b.from).localeCompare(String(a.from)));
}

function pdfToText(buf) {
  try {
    const r = spawnSync('pdftotext', ['-layout', '-enc', 'UTF-8', '-', '-'], { input: buf, maxBuffer: 8e6, timeout: 30000 });
    if (r.error || r.status !== 0) return null;
    return r.stdout.toString('utf8');
  } catch (_) { return null; }
}

// Non-empty lines, trimmed; wide gaps between table columns become " · ".
const tidy = (lines) => lines.map((l) => l.trim().replace(/\s{3,}/g, ' · ')).filter(Boolean);

// The caterer's table (Bramos): per day a header "Esmaspäev  Kogus, g  Rasvad, g …  Kcal", dishes whose names wrap
// over several lines with the numbers on one of them, "Kokku" (day total), then the vegetarian alternative.
// → { days: [[{ name, info, tags, g, fat, protein, carbs, kcal, alt }]], kcal: [5], totals: [5 × { fat, protein, carbs, kcal }],
//     grade, legend: { L: 'laktoos' }, notes: [] } or null. Numbers are per the listed portion (Kogus, g).
const HEAD_WORDS = /\b(kogus|rasvad|valgud|süsivesikud|susivesikud|kcal|kj|energia|g)\b/gi;
// allergen codes: "L, G", "SL", "PT"; typed in lower case only as short codes ("l, g"), never words like "(muna)"
const CODES = /^(?:[A-ZÕÄÖÜ]{1,4}(\s*,\s*[A-ZÕÄÖÜ]{1,4})*|[a-zõäöü]{1,2}(\s*,\s*[a-zõäöü]{1,2})*)$/;
const num = (x) => { const n = Number(String(x).replace(',', '.')); return isFinite(n) ? n : null; };
function parseTable(text) {
  const lines = String(text || '').replace(/\f/g, '\n').split('\n');
  // the caterer's table: weekday headings and a "Kogus, g  Rasvad, g …" header, on the weekday's line or on its own
  if (!/Kogus/i.test(text) || !lines.some((l) => dayNear(l.trim().split(/\s+/)[0]) >= 0)) return null;
  const days = [[], [], [], [], []], kcal = [null, null, null, null, null], totals = [null, null, null, null, null], legend = {}, notes = [];
  let d = -1, alt = false, it = null, tail = false, grade = '';
  const open = (x) => (x.match(/\(/g) || []).length > (x.match(/\)/g) || []).length;
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, ''), tl = l.trim();
    if (!tl) continue;
    if (/OÜ BRAMOS|Reg nr/i.test(tl)) { const g = tl.match(/(\d{1,2}\.\s*[-–]\s*\d{1,2}\.\s*klass\w*)/i); if (g) grade = g[1]; continue; }
    if (/^\d{1,2}\.\s*[-–]\s*\d{1,2}\.\s*klass\w*$/i.test(tl)) { grade = grade || tl.replace(/\s+/g, ' '); continue; } // "4.-9. klass" above each day
    if (/^N(ä|a)dala\s+ke\S{4,7}/i.test(tl)) { tail = true; continue; } // "Nädala keskmine" (the week's average), typos too ("keslmine")
    if (tail || /^\*/.test(tl)) {
      tail = true; const m = tl.match(/^\*\s*([A-ZÕÄÖÜ]{1,4})\s+[–-]\s+(.+)$/);
      if (m) legend[m[1]] = m[2].trim(); else if (/^\*/.test(tl) || !notes.length) notes.push(tl.replace(/^\*\s*/, '')); else notes[notes.length - 1] += ' ' + tl;
      continue;
    }
    const wd = dayNear(tl.split(/\s+/)[0]), bare = (x) => x.replace(HEAD_WORDS, '').replace(/[\s,.:;|/]+/g, '');
    if (wd >= 0 && !bare(tl.replace(/^\S+/, '').replace(/\d{1,2}\.\s*\d{1,2}\.?(\s*\d{4})?/g, ''))) { d = wd; alt = false; it = null; continue; } // "ESMASPÄEV 07.12  Kogus, g …"
    if (d < 0) continue;
    if (!bare(tl)) continue; // the column header on its own line
    if (/^Kokku\b/i.test(tl) || (near(tl.split(/\s+/)[0], 'kokku') && /\d/.test(tl))) {
      const ns = (tl.match(/\d[\d.,]*/g) || []).map(num);
      if (ns.length) kcal[d] = ns[ns.length - 1];
      if (ns.length >= 4) totals[d] = { fat: ns[ns.length - 4], protein: ns[ns.length - 3], carbs: ns[ns.length - 2], kcal: ns[ns.length - 1] };
      alt = true; it = null; continue;
    }
    const m = l.match(/^(.*?)(?:^|\s{2,})(\d[\d.,]*(?:\s+\d[\d.,]*)*)$/), t = (m ? m[1] : l).trim(), ns = m ? m[2].trim().split(/\s+/) : null;
    if (t) {
      const cont = it && (open(it.text) || /[,(–-]$/.test(it.text) || /^[(a-zõäöüšž]/.test(t));
      if (cont) it.text += ' ' + t; else { it = { text: t, ns: null, alt }; days[d].push(it); }
    }
    if (ns && it && !it.ns) it.ns = ns;
  }
  const out = days.map((ds) => ds.map(({ text, ns, alt }) => {
    const groups = [...text.matchAll(/\(([^()]*)\)/g)].map((x) => x[1].trim());
    const tags = [...new Set(groups.filter((g) => CODES.test(g)).flatMap((g) => g.toUpperCase().split(/\s*,\s*/)))];
    let info = groups.find((g) => !CODES.test(g)) || '';
    let name = text.replace(/\s*\(.*$/, '').replace(/[,\s]+$/, '').trim() || text;
    // "Tomati-oahautis punased oad, tomat, sibul, porgand, …": ingredients without brackets → the dish, then its info
    const bare = !info && (name.match(/,/g) || []).length >= 3 && name.match(/^(\S{6,})\s+([a-zõäöüšž].*)$/);
    if (bare) { name = bare[1]; info = bare[2]; }
    const full = ns && ns.length >= 5; // Kogus, Rasvad, Valgud, Süsivesikud, Kcal
    return { name, info: info.replace(/\s+/g, ' ').replace(/\s+\)/g, ')').trim(), tags, g: ns ? num(ns[0]) : null,
      fat: full ? num(ns[1]) : null, protein: full ? num(ns[2]) : null, carbs: full ? num(ns[3]) : null, kcal: full ? num(ns[ns.length - 1]) : null, alt };
  }));
  if (!out.some((x) => x.length)) return null;
  return { days: out, kcal, totals, grade, legend, notes };
}

const isTable = (text) => /Kogus/i.test(text) && /Kcal/i.test(text);
// What could have gone wrong reading a week (published menus must pass; the build and the nightly test check them):
// the caterer's table not read, a school day without dishes, column headers / totals / numbers read as dishes, or
// a day's dishes not adding up to its "Kokku" (columns read crooked). [] = fine.
function checkWeek(w, text = '') {
  const out = [], D = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], days = w.days;
  if (isTable(text) && !(days && w.kcal)) return ['the caterer\'s table could not be read'];
  if (!days) return text && !w.error ? ['no days found'] : [];
  const from = w.from || '', to = w.to || '', wd0 = from ? (new Date(from + 'T12:00:00Z').getUTCDay() + 6) % 7 : 0, wd1 = to ? (new Date(to + 'T12:00:00Z').getUTCDay() + 6) % 7 : 4;
  const junk = /^(kogus|rasvad|valgud|süsivesikud|kcal|kokku|nädala|\d{1,2}\.\s*[-–]\s*\d{1,2}\.\s*klass)|OÜ BRAMOS|REG NR/i;
  const hol = new Set(from ? require('./extras.js').holidaysOf(+from.slice(0, 4)) : []);
  for (let d = wd0; d <= Math.min(wd1, 4); d++) {
    if (from && hol.has(addDays(from, d - wd0))) continue; // a public holiday inside the week: no lunch
    const ds = days[d] || [], items = ds.filter((x) => x && typeof x === 'object');
    if (!ds.length) { out.push(`${D[d]}: no dishes`); continue; }
    for (const x of ds) {
      const name = typeof x === 'object' ? x.name : String(x);
      if (junk.test(name.trim()) || (name.match(/\d+(?:[.,]\d+)?/g) || []).length >= 4 || /^[\d\s.,·]+$/.test(name)) out.push(`${D[d]}: "${name.slice(0, 50)}" is not a dish`);
    }
    if (items.length && w.kcal) {
      const main = items.filter((x) => !x.alt), withK = main.filter((x) => x.kcal != null), sum = withK.reduce((a, x) => a + x.kcal, 0);
      if (!main.length) out.push(`${D[d]}: only the vegetarian option`);
      else if (withK.length < main.length * 0.6) out.push(`${D[d]}: numbers missing for ${main.length - withK.length} of ${main.length} dishes`);
      else if (w.kcal[d] && Math.abs(sum - w.kcal[d]) > Math.max(25, w.kcal[d] * 0.08)) out.push(`${D[d]}: dishes add up to ${Math.round(sum)} kcal, the day's total says ${w.kcal[d]}`);
    }
  }
  return out;
}

// Layout text → five days of lines, or null if no weekday names were found.
// Handles both shapes: days as rows (weekday at the start of a block) and days as columns (all five on one line).
function splitDays(text) {
  const lines = String(text || '').replace(/\f/g, '\n').split('\n');
  // columns: one line with 3+ weekday names
  const hi = lines.findIndex((l) => DAYS.filter((re) => re.test(l)).length >= 3);
  if (hi >= 0) {
    const h = lines[hi], cols = DAYS.map((re) => { const m = h.match(re); return m ? m.index : -1; });
    const idx = cols.map((c, d) => [c, d]).filter(([c]) => c >= 0).sort((a, b) => a[0] - b[0]);
    const days = [[], [], [], [], []];
    for (const l of lines.slice(hi + 1)) {
      idx.forEach(([c, d], k) => {
        const start = k === 0 ? 0 : Math.max(0, c - 2), end = k + 1 < idx.length ? Math.max(0, idx[k + 1][0] - 2) : undefined;
        days[d].push(l.slice(start, end).trim());
      });
    }
    return { days: days.map(tidy), head: tidy(lines.slice(0, hi)) };
  }
  // rows: a weekday name near the start of a line opens that day's block
  const marks = [];
  lines.forEach((l, i) => { const m = l.match(/^\s*(\S+(?:\s+\S+)?)/); const d = m ? dayOf(m[1]) : -1; if (d >= 0 && !marks.some((x) => x.d === d)) marks.push({ i, d }); });
  if (marks.length < 2) return null;
  const days = [[], [], [], [], []];
  marks.forEach(({ i, d }, k) => {
    const block = lines.slice(i, k + 1 < marks.length ? marks[k + 1].i : lines.length);
    block[0] = block[0].replace(DAYS[d], '').replace(/^\s*[,:–-]?\s*(\d{1,2}\.\d{1,2}\.?(\d{4})?)?\s*/, (s) => ' '.repeat(s.length));
    days[d] = tidy(block);
  });
  // the footer after Friday (allergen notes etc.) stays with Friday; that is fine to show
  return { days, head: tidy(lines.slice(0, marks[0].i)) };
}

function isoToday(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value; return `${g('year')}-${g('month')}-${g('day')}`;
}

// Which links to download: per kind, weeks that haven't ended yet (max 2), else the newest one.
function pickWeeks(links, today = isoToday()) {
  const out = [];
  for (const kind of ['lunch', 'after']) {
    const ls = links.filter((l) => l.kind === kind);
    const cur = ls.filter((l) => l.to && l.to >= today).sort((a, b) => a.from.localeCompare(b.from)).slice(0, 2);
    out.push(...(cur.length ? cur : ls.slice(0, 1)));
  }
  return out;
}

// Honest bot User-Agent (standard "compatible; name/version; +url" form) with the usual Accept headers.
const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; tunniplaan/1.0; +https://github.com/viki-EE/tunniplaan)',
  Accept: 'text/html,application/xhtml+xml,application/pdf;q=0.9,*/*;q=0.8', 'Accept-Language': 'et,en;q=0.8',
};
async function get(url, ms = 20000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: HEADERS });
  if (!r.ok) {
    // Say why, so the Actions log shows what kind of block it is.
    const h = ['server', 'cf-ray', 'x-cache', 'via', 'x-amz-cf-pop', 'x-served-by'].map((k) => r.headers.get(k) && `${k}=${r.headers.get(k)}`).filter(Boolean).join(' ');
    const body = (await r.text().catch(() => '')).replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
    throw new Error(`${new URL(url).host} → HTTP ${r.status}${h ? ' [' + h + ']' : ''}${body ? ' “' + body + '”' : ''}`);
  }
  return r;
}

// ---------- when the menu page is blocked: try the PDF names directly ----------
// The PDFs live on files.tallinn.ee under names like
//   Koolilõuna_menüü_30_11-04_12_2026_TOG.pdf · Pikapäevarühma_menüü_01_12-04_12_2026 (1).pdf
// so for this week and next we try the likely variants (start Mon/Tue, end Fri/Thu, a few suffixes).
const FILES = (process.env.MENU_FILES || 'https://files.tallinn.ee/live/s3fs-public/inline-files/').replace(/\/?$/, '/');
const KINDS = { lunch: { prefix: 'Koolilõuna_menüü_', suffixes: ['_TOG', '', '_TOG (1)', ' (1)', '_TOG_0', '_0'] }, after: { prefix: 'Pikapäevarühma_menüü_', suffixes: ['', ' (1)', '_TOG', '_0'] } };
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dm = (iso) => `${iso.slice(8, 10)}_${iso.slice(5, 7)}`;
const fileUrl = (name) => FILES + encodeURIComponent(name).replace(/\(/g, '%28').replace(/\)/g, '%29');
function weekMondays(today) {
  const wd = (new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7, mon = addDays(today, -wd);
  return [mon, addDays(mon, 7)]; // this week (also on the weekend, so its menu stays up until the next one is out) and next
}
function candidates(kind, mon) {
  const k = KINDS[kind], out = [];
  for (const end of [addDays(mon, 4), addDays(mon, 3)]) for (const start of [mon, addDays(mon, 1), addDays(mon, 2)]) for (const suf of k.suffixes)
    out.push({ url: fileUrl(`${k.prefix}${dm(start)}-${dm(end)}_${end.slice(0, 4)}${suf}.pdf`), from: start, to: end });
  return out;
}
async function exists(url) {
  try { const r = await fetch(url, { method: 'HEAD', headers: HEADERS, signal: AbortSignal.timeout(10000) }); return { ok: r.ok && /pdf|octet/i.test(r.headers.get('content-type') || ''), status: r.status, server: r.headers.get('server') || '' }; }
  catch (e) { return { ok: false, status: 0, server: String(e.message || e) }; }
}
// prev: last published menu.json (its links are reused, so we don't re-guess known weeks)
async function guessLinks(today = isoToday(), prev = null) {
  const known = ((prev && prev.weeks) || []).filter((w) => w.from && w.to >= today && w.url && w.url.startsWith(FILES));
  const links = [], tried = { n: 0, first: null };
  for (const kind of Object.keys(KINDS)) for (const mon of weekMondays(today)) {
    const k = known.find((w) => w.kind === kind && w.from >= mon && w.from <= addDays(mon, 4));
    if (k) { links.push({ kind, label: k.label, url: k.url, from: k.from, to: k.to }); continue; }
    for (const c of candidates(kind, mon)) {
      const r = await exists(c.url); tried.n++; if (!tried.first) tried.first = r;
      if (r.ok) { links.push({ kind, label: `${kind === 'lunch' ? 'Koolilõuna' : 'Pikapäevarühma'} menüü ${c.from.slice(8)}.${c.from.slice(5, 7)}-${c.to.slice(8)}.${c.to.slice(5, 7)}.${c.to.slice(0, 4)}`, url: c.url, from: c.from, to: c.to }); break; }
    }
  }
  return { links, tried };
}

async function fetchMenu({ url = MENU_URL, today, prev } = {}) {
  let links, via = 'page', pageError = null;
  try {
    links = findMenuLinks(await (await get(url)).text(), url);
    if (!links.length) throw new Error('no menu PDFs found on ' + url);
  } catch (e) {
    pageError = String(e.message || e);
    const g = await guessLinks(today, prev); links = g.links; via = 'guess';
    if (!links.length) throw new Error(`${pageError}; guessed ${g.tried.n} PDF names on files.tallinn.ee, none found (first: HTTP ${g.tried.first && g.tried.first.status} ${g.tried.first && g.tried.first.server})`);
  }
  const weeks = [];
  let pdftotext = true;
  for (const l of via === 'page' ? pickWeeks(links, today) : links) {
    const w = { ...l, days: null, head: [], text: '' };
    try {
      const text = pdfToText(Buffer.from(await (await get(l.url, 30000)).arrayBuffer()));
      if (text == null) pdftotext = false;
      else {
        w.text = text.replace(/\f/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
        Object.defineProperty(w, 'raw', { value: text, enumerable: false }); // for the build log, not published
        const tb = parseTable(text), s = tb || isTable(text) ? null : splitDays(text); // a caterer's table is never split as plain text
        if (tb) Object.assign(w, tb); else if (s) { w.days = s.days; w.head = s.head; }
        w.problems = checkWeek(w, text);
        if (w.problems.length) { w.days = null; w.head = []; for (const k of ['kcal', 'totals']) delete w[k]; } // not published half-read: the page shows the text and the PDF
        if (w.days && w.days.some((d) => d.length)) w.text = ''; // only kept as a fallback when the days couldn't be read
      }
    } catch (e) { w.error = String(e.message || e); }
    weeks.push(w);
  }
  const i18n = require('./menu-i18n.js'), menu = i18n.translateMenu({ fetchedAt: new Date().toISOString(), source: url, via, pageError, pdftotext, weeks });
  return process.env.MT === 'off' ? menu : i18n.machineTranslate(menu, { prev }); // dishes the dictionary doesn't know
}

module.exports = { dayNear, near, KINDS, checkWeek, guessLinks, candidates, weekMondays, isoToday, fileUrl, fetchMenu, findMenuLinks, parseRange, splitDays, parseTable, pickWeeks, pdfToText, MENU_URL };
