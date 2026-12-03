'use strict';
// School canteen menu: the school's page on tallinn.ee links one PDF per week (lunch + after-school group).
// We find those links, download the current/next week's PDFs and turn them into text with `pdftotext`
// (poppler-utils; installed by the Pages workflow). Without pdftotext we still publish the links.
const { spawnSync } = require('child_process');

const MENU_URL = process.env.MENU_URL || 'https://www.tallinn.ee/et/oismae-gumnaasium/sookla-menuu';
const pad2 = (n) => String(n).padStart(2, '0');
const DAYS = [/esmasp(ä|a)ev/i, /teisip(ä|a)ev/i, /kolmap(ä|a)ev/i, /neljap(ä|a)ev/i, /reede/i];
const dayOf = (s) => DAYS.findIndex((re) => re.test(s));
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

async function get(url, ms = 20000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms), headers: { 'User-Agent': 'tunniplaan (github.com/viki-EE/tunniplaan)' } });
  if (!r.ok) throw new Error(new URL(url).host + ' → HTTP ' + r.status);
  return r;
}

async function fetchMenu({ url = MENU_URL, today } = {}) {
  const html = await (await get(url)).text();
  const links = findMenuLinks(html, url);
  if (!links.length) throw new Error('no menu PDFs found on ' + url);
  const weeks = [];
  let pdftotext = true;
  for (const l of pickWeeks(links, today)) {
    const w = { ...l, days: null, head: [], text: '' };
    try {
      const text = pdfToText(Buffer.from(await (await get(l.url, 30000)).arrayBuffer()));
      if (text == null) pdftotext = false;
      else { w.text = text.replace(/\f/g, '\n').replace(/\n{3,}/g, '\n\n').trim(); const s = splitDays(text); if (s) { w.days = s.days; w.head = s.head; } }
    } catch (e) { w.error = String(e.message || e); }
    weeks.push(w);
  }
  return { fetchedAt: new Date().toISOString(), source: url, pdftotext, weeks };
}

module.exports = { fetchMenu, findMenuLinks, parseRange, splitDays, pickWeeks, pdfToText, MENU_URL };
