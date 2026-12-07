'use strict';
// The canteen menu archive (archive/menus/): every week's PDFs found on files.tallinn.ee, kept with their text, so
// the menu reader (scripts/menu.js) is tested against every menu the caterer has written, typos and layout changes
// included (test/menu.test.js reads them all). Run by .github/workflows/menu-archive.yml every Monday afternoon for
// the latest weeks, and by hand to go further back. Each PDF's report — read or not, and the person's mistakes the
// reader had to get past (a mistyped weekday or "Kokku", allergens in lower case, ingredients without brackets…) —
// goes to archive/menus/index.json and the run's summary.
//   node scripts/menu-archive.js [weeks back, default 3]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const menu = require('./menu.js');

const DIR = path.join(__dirname, '..', 'archive', 'menus'), INDEX = path.join(DIR, 'index.json');
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// more spellings than the build tries (older files may be named differently); found ones are reported
const EXTRA = { lunch: ['_TOG_1', '_1', '_2', '_TOG (2)', ' (2)'], after: ['_TOG (1)', '_1', '_2', ' (2)', '_TOG_0'] };
function names(kind, mon) {
  const seen = new Set(), out = [];
  for (const c of menu.candidates(kind, mon)) if (!seen.has(c.url)) { seen.add(c.url); out.push(c); }
  const k = menu.KINDS[kind];
  for (const end of [addDays(mon, 4), addDays(mon, 3)]) for (const start of [mon, addDays(mon, 1), addDays(mon, 2)]) for (const suf of EXTRA[kind]) {
    const url = menu.fileUrl(`${k.prefix}${start.slice(8)}_${start.slice(5, 7)}-${end.slice(8)}_${end.slice(5, 7)}_${end.slice(0, 4)}${suf}.pdf`);
    if (!seen.has(url)) { seen.add(url); out.push({ url, from: start, to: end }); }
  }
  return out;
}
async function head(url) {
  try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) }); return r.ok && /pdf|octet/i.test(r.headers.get('content-type') || ''); } catch { return false; }
}
async function find(kind, mon) { // the first spelling that answers, a few at a time
  const cs = names(kind, mon);
  for (let i = 0; i < cs.length; i += 6) {
    const ok = await Promise.all(cs.slice(i, i + 6).map((c) => head(c.url)));
    const j = ok.indexOf(true); if (j >= 0) return cs[i + j];
  }
  return null;
}

// What a person typed differently from the usual, that the reader had to get past (for the report)
function quirks(text) {
  const out = new Set(), lines = text.replace(/\r/g, '').replace(/\f/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const l of lines) {
    const w = l.split(/\s+/)[0], bareW = w.replace(/[:.]+$/, '');
    if (menu.dayNear(bareW) >= 0 && !/^(esmaspäev|teisipäev|kolmapäev|neljapäev|reede)$/i.test(bareW)) out.add(`weekday "${bareW}"`);
    if (menu.near(bareW, 'kokku') && /\d/.test(l) && !/^kokku$/i.test(bareW)) out.add(`total "${w}"`);
    const avg = l.match(/^N(ä|a)dala\s+(\S+)/i); if (avg && !/^keskmine:?$/i.test(avg[2])) out.add(`average "${avg[0]}"`);
    for (const g of l.matchAll(/\(([a-zõäöü]{1,2}(?:\s*,\s*[a-zõäöü]{1,2})*)\)/g)) out.add(`allergens in lower case "(${g[1]})"`);
    if (/\d\.\d/.test(l) && /\s\d+\.\d+\s/.test(' ' + l + ' ') && !/\d,\d/.test(l)) out.add('decimal points');
  }
  return [...out];
}

function read(kind, from, to, text) {
  const tb = menu.parseTable(text), w = tb ? { kind, from, to, ...tb } : { kind, from, to, ...(menu.splitDays(text) || {}) };
  const problems = menu.checkWeek(w, text), dishes = (w.days || []).reduce((a, d) => a + (d || []).length, 0);
  return { table: !!tb, dishes, problems, quirks: quirks(text), kcal: tb ? tb.kcal : null };
}

async function main() {
  const back = Math.max(0, Math.min(150, Number(process.argv[2] || 3)));
  fs.mkdirSync(DIR, { recursive: true });
  const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : [];
  const has = (kind, mon) => index.some((e) => e.kind === kind && e.from >= mon && e.from <= addDays(mon, 4));
  const mon0 = menu.weekMondays(menu.isoToday())[0], found = [], missed = [];
  for (let k = 0; k <= back; k++) {
    const mon = addDays(mon0, -7 * k);
    for (const kind of ['lunch', 'after']) {
      if (has(kind, mon)) continue;
      const c = await find(kind, mon);
      if (!c) { missed.push(`${kind} ${mon}`); continue; }
      const r = await fetch(c.url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) { missed.push(`${kind} ${mon} (HTTP ${r.status})`); continue; }
      const buf = Buffer.from(await r.arrayBuffer()), base = `${kind}-${c.from}`, text = menu.pdfToText(buf) || '';
      fs.writeFileSync(path.join(DIR, base + '.pdf'), buf);
      fs.writeFileSync(path.join(DIR, base + '.txt'), text);
      const e = { kind, from: c.from, to: c.to, file: base, url: c.url, name: decodeURIComponent(c.url.split('/').pop()), bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), archivedAt: new Date().toISOString(), ...read(kind, c.from, c.to, text) };
      index.push(e); found.push(e);
    }
  }
  // the reader may have improved since: every archived menu read again
  for (const e of index) { const t = path.join(DIR, e.file + '.txt'); if (fs.existsSync(t)) Object.assign(e, read(e.kind, e.from, e.to, fs.readFileSync(t, 'utf8'))); }
  index.sort((a, b) => b.from.localeCompare(a.from) || a.kind.localeCompare(b.kind));
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1) + '\n');

  const bad = index.filter((e) => e.problems.length), rows = index.map((e) => `| ${e.from} | ${e.kind} | ${e.name} | ${e.table ? 'table' : 'text'}, ${e.dishes} dishes | ${e.problems.join('; ') || 'read right'} | ${e.quirks.join('; ') || ''} |`);
  const report = [`## Menu archive: ${index.length} PDFs (${found.length} new), ${bad.length} not read right`, '', '| week | kind | file | read as | check | mistakes it got past |', '|---|---|---|---|---|---|', ...rows, '', missed.length ? `Not found: ${missed.join(', ')}` : ''].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  console.log(report);
  for (const e of bad) console.log(process.env.GITHUB_ACTIONS ? `::error title=Menu archive::${e.name}: ${e.problems.join('; ')}` : `NOT READ RIGHT ${e.name}: ${e.problems.join('; ')}`);
  if (bad.length) process.exitCode = 1; // a menu the reader gets wrong: the run goes red until scripts/menu.js reads it
}
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { quirks, read };
