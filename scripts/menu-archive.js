'use strict';
// The canteen menu archive (archive/menus/): every week's PDFs found on files.tallinn.ee, kept with their text, so
// the menu reader (scripts/menu.js) is tested against every menu the caterer has written, typos and layout changes
// included (test/menu.test.js reads them all). Run by .github/workflows/menu-archive.yml every Monday afternoon for
// the latest weeks, and by hand to go further back. Each PDF's report — read or not, and the person's mistakes the
// reader had to get past (a mistyped weekday or "Kokku", allergens in lower case, ingredients without brackets…) —
// goes to archive/menus/index.json and the run's summary, with the slips it put right (a forgotten decimal comma, a
// cut-off energy cell, a day's total that's a typo) and the totals that don't match their dishes.
//   node scripts/menu-archive.js [weeks back, default 3]
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const menu = require('./menu.js');

const DIR = path.join(__dirname, '..', 'archive', 'menus'), INDEX = path.join(DIR, 'index.json');
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// more spellings than the build tries (older files may be named differently); found ones are reported. Files saved on
// a Mac carry decomposed letters ("o" + a combining tilde): the same name in NFD is tried too, after the usual ones.
const EXTRA = { lunch: ['_TOG_1', '_1', '_2', '_TOG (2)', ' (2)', '_TOG_TOG', '-0'], after: ['_TOG (1)', '_1', '_2', ' (2)', '_TOG_0', '-0'] };
function names(kind, mon) {
  const seen = new Set(), out = [], add = (c) => { if (!seen.has(c.url)) { seen.add(c.url); out.push(c); } };
  menu.candidates(kind, mon).forEach(add);
  const k = menu.KINDS[kind], spans = [];
  for (const end of [addDays(mon, 4), addDays(mon, 3)]) for (const start of [mon, addDays(mon, 1), addDays(mon, 2)]) spans.push([start, end]);
  const name = (prefix, [start, end], suf) => `${prefix}${start.slice(8)}_${start.slice(5, 7)}-${end.slice(8)}_${end.slice(5, 7)}_${end.slice(0, 4)}${suf}.pdf`;
  for (const sp of spans) for (const suf of EXTRA[kind]) add({ url: menu.fileUrl(name(k.prefix, sp, suf)), from: sp[0], to: sp[1] });
  for (const sp of spans) for (const suf of [...k.suffixes, ...EXTRA[kind]]) add({ url: menu.fileUrl(name(k.prefix, sp, suf).normalize('NFD')), from: sp[0], to: sp[1] });
  return out;
}
// no school from mid-June to the end of August: those weeks aren't looked for
const summer = (mon) => { const md = mon.slice(5); return md >= '06-15' && md <= '08-24'; };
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
  if (/^\s*Kcal\s*$/m.test(text)) out.add('energy printed apart from the table');
  if (/klass\s{2,}\d{1,2}\.\s*[-–]\s*\d{1,2}\.\s*klass/.test(text)) out.add('grades side by side (4.-9. read)');
  if (/\s\d+(,\d+)?\/\d+(,\d+)?(\s|$)/.test(text)) out.add('two things in one cell ("50/50")');
  if (/^\s*[•·▪●◦]/m.test(text)) out.add('legend with "•"');
  if (/Kogus/.test(text) && !/Rasvad/.test(text)) out.add(/Kcal/.test(text) ? 'the day\'s energy only' : 'portions only');
  return [...out];
}

function read(kind, from, to, text) {
  const tb = menu.parseTable(text), w = tb ? { kind, from, to, ...tb } : { kind, from, to, ...(menu.splitDays(text) || {}) };
  const problems = menu.checkWeek(w, text), dishes = (w.days || []).reduce((a, d) => a + (d || []).length, 0);
  const got = [...quirks(text), ...(tb && tb.fixed ? tb.fixed : [])];
  if (tb) tb.days.forEach((ds, d) => { // a day's total that isn't what its dishes add up to (the caterer's arithmetic)
    const main = ds.filter((x) => !x.alt), sum = main.reduce((a, x) => a + (x.kcal || 0), 0), k = tb.kcal[d];
    if (k && main.every((x) => x.kcal != null) && Math.abs(sum - k) > Math.max(25, k * 0.08)) got.push(`${['Mon', 'Tue', 'Wed', 'Thu', 'Fri'][d]}: the total says ${k} kcal, the dishes add up to ${Math.round(sum)}`);
  });
  return { table: !!tb, dishes, problems, quirks: got, kcal: tb ? tb.kcal : null };
}

async function main() {
  // a number: that many weeks back; "all": back until 12 school weeks in a row have no menu (older than the archive)
  const all = process.argv[2] === 'all', back = all ? 520 : Math.max(0, Math.min(520, Number(process.argv[2] || 3)));
  fs.mkdirSync(DIR, { recursive: true });
  const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : [];
  const has = (kind, mon) => index.some((e) => e.kind === kind && e.from >= mon && e.from <= addDays(mon, 4));
  const mon0 = menu.weekMondays(menu.isoToday())[0], found = [], missed = [], oldest = index.reduce((a, e) => (e.from < a ? e.from : a), mon0);
  let dry = 0;
  for (let k = 0; k <= back; k++) {
    const mon = addDays(mon0, -7 * k);
    if (summer(mon)) continue;
    if (all && mon < oldest && dry >= 12) { console.log(`No menus for 12 school weeks before ${addDays(mon, 7)}: stopped there.`); break; }
    let any = index.some((e) => e.from >= mon && e.from <= addDays(mon, 4));
    for (const kind of ['lunch', 'after']) {
      if (has(kind, mon)) continue;
      const c = await find(kind, mon);
      if (!c) { missed.push(`${kind} ${mon}`); continue; }
      any = true;
      const r = await fetch(c.url, { signal: AbortSignal.timeout(60000) });
      if (!r.ok) { missed.push(`${kind} ${mon} (HTTP ${r.status})`); continue; }
      const buf = Buffer.from(await r.arrayBuffer()), base = `${kind}-${c.from}`, text = menu.pdfToText(buf) || '';
      fs.writeFileSync(path.join(DIR, base + '.pdf'), buf);
      fs.writeFileSync(path.join(DIR, base + '.txt'), text);
      const e = { kind, from: c.from, to: c.to, file: base, url: c.url, name: decodeURIComponent(c.url.split('/').pop()), bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), archivedAt: new Date().toISOString(), ...read(kind, c.from, c.to, text) };
      index.push(e); found.push(e);
    }
    dry = any ? 0 : dry + 1;
  }
  // the reader may have improved since: every archived menu read again
  const fresh = new Set(found);
  for (const e of index) {
    const t = path.join(DIR, e.file + '.txt'); if (!fs.existsSync(t)) continue;
    Object.assign(e, read(e.kind, e.from, e.to, fs.readFileSync(t, 'utf8')));
    if (!e.problems.length) e.ok = true; // read right once: test/menu.test.js keeps it that way
  }
  // dish names and ingredient words the translations don't know yet: machine translated once, kept in scripts/menu-vocab.txt
  let vocab = [];
  if (process.env.MT !== 'off') {
    const i18n = require('./menu-i18n.js'), names = [], words = new Set();
    for (const e of index) { const t = path.join(DIR, e.file + '.txt'); const tb = fs.existsSync(t) && menu.parseTable(fs.readFileSync(t, 'utf8')); if (tb) for (const x of tb.days.flat()) { names.push(x.name); if (x.info) i18n.phrase(x.info, words); } }
    try { vocab = await i18n.growVocab(names, [...words]); } catch (e) { console.log(`Vocabulary: ${e.message}`); }
  }
  index.sort((a, b) => b.from.localeCompare(a.from) || a.kind.localeCompare(b.kind));
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1) + '\n');

  const bad = index.filter((e) => e.problems.length), alarm = bad.filter((e) => e.ok || fresh.has(e)), rows = index.map((e) => `| ${e.from} | ${e.kind} | ${e.name} | ${e.table ? 'table' : 'text'}, ${e.dishes} dishes | ${e.problems.join('; ') || 'read right'} | ${e.quirks.join('; ') || ''} |`);
  const report = [`## Menu archive: ${index.length} PDFs (${found.length} new), ${bad.length} not read right${vocab.length ? `; ${vocab.length} new names translated by machine (scripts/menu-vocab.txt): ${vocab.join(', ')}` : ''}`, '', '| week | kind | file | read as | check | what it got past |', '|---|---|---|---|---|---|', ...rows, '', missed.length ? `Not found: ${missed.join(', ')}` : ''].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  console.log(report);
  for (const e of alarm) console.log(process.env.GITHUB_ACTIONS ? `::error title=Menu archive::${e.name}: ${e.problems.join('; ')}` : `NOT READ RIGHT ${e.name}: ${e.problems.join('; ')}`);
  if (alarm.length) process.exitCode = 1; // a new menu the reader gets wrong, or one it used to read: red until scripts/menu.js reads it
}
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { quirks, read, names, summer };
