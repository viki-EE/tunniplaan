'use strict';
// Digging for canteen menus older than the archive (archive/menus/, scripts/menu-archive.js). files.tallinn.ee can't
// be listed, and before September 2025 the files were named differently (the after-school menu of 28.-30.04.2025 is
// "pikapäevarühm_28_04-30_04.pdf"), so for every school week back to DIG_FROM this tries file names made of the ways
// people write them — prefix × dates × suffix × letters (NFC/NFD) × first and last day (short weeks too) — most likely
// first, DIG_BUDGET names per week and kind, at most DIG_RPS requests a second, and a style that answered once goes
// first everywhere after (archive/menus/dig.json keeps what it learnt). A file is kept only if it is the caterer's
// (OÜ Bramos) menu of that kind for that very week; it is marked `dug` in index.json: found by its name, not linked
// from the school's page. The caterer also cooks for Tallinna Tehnikagümnaasium, which uses the same file server, so
// whose it is is checked: every name style that answered is tried at the weeks whose menu of this school is known —
// the same menus there (`similar`) make the style this school's and its older menus `ours` (counted in the
// statistics); other menus make it another school's, and its files are removed; nothing to compare → kept, not counted.
// Never red for what it doesn't find; it stops by itself before DIG_MINUTES and when the server says it's busy.
//   node scripts/menu-dig.js        (.github/workflows/menu-dig.yml: by hand, runs for hours)
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const menu = require('./menu.js'), arch = require('./menu-archive.js');

const DIR = path.join(__dirname, '..', 'archive', 'menus'), INDEX = path.join(DIR, 'index.json'), STATE = path.join(DIR, 'dig.json');
const FROM = process.env.DIG_FROM || '2022-08-29', RPS = Math.max(1, Math.min(8, +(process.env.DIG_RPS || 5)));
const BUDGET = Math.max(20, +(process.env.DIG_BUDGET || 240)), MINUTES = +(process.env.DIG_MINUTES || 320);
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (iso) => addDays(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PREFIX = {
  lunch: ['koolilõuna_', 'Koolilõuna_menüü_', 'koolilõuna_menüü_', 'Koolilõuna_', 'Koolilõuna_menüü_kooliastmeti_', 'koolilõuna_menüü_kooliastmeti_', 'Koolilõuna menüü ', 'Koolilõuna_menüü_kogustega_kooliastmeti_', 'menüü_', 'Menüü_', 'Koolilouna_menuu_', 'koolilouna_'],
  after: ['pikapäevarühm_', 'Pikapäevarühma_menüü_', 'pikapäevarühma_menüü_', 'Pikapäevarühm_', 'pikapäevarühma_', 'Pikapäevarühma_', 'Pikapäevarühm_menüü_', 'pikapäevarühm_menüü_', 'Pikapäevarühma menüü ', 'PPR_', 'ppr_', 'pikapaevaruhm_', 'Pikapaevaruhma_menuu_'],
};
// a = first day, b = last day ({ d, m, y } as written: "07", "12", "2026")
const STYLES = [
  (a, b) => `${a.d}_${a.m}-${b.d}_${b.m}`, (a, b) => `${a.d}_${a.m}-${b.d}_${b.m}_${b.y}`, (a, b) => `${a.d}.${a.m}-${b.d}.${b.m}`,
  (a, b) => `${a.d}.${a.m}-${b.d}.${b.m}.${b.y}`, (a, b) => `${a.d}-${b.d}.${b.m}.${b.y}`, (a, b) => `${a.d}-${b.d}_${b.m}_${b.y}`,
  (a, b) => `${a.d}-${b.d}_${b.m}`, (a, b) => `${a.d}-${b.d}.${b.m}`, (a, b) => `${a.d}.${a.m}.${b.y}-${b.d}.${b.m}.${b.y}`,
  (a, b) => `${a.d}.-${b.d}.${b.m}.${b.y}`, (a, b) => `${a.d}_${a.m}_${b.y}-${b.d}_${b.m}_${b.y}`, (a, b) => `${+a.d}_${+a.m}-${+b.d}_${+b.m}`,
  (a, b) => `${a.d}.${a.m}-${b.d}.${b.m}.${b.y.slice(2)}`,
];
const SUFFIXES = ['', '_0', '_1', '_TOG', ' (1)', '_2', '_0_0'], FORMS = ['NFC', 'NFD'];
const SPANS = [[0, 4], [0, 3], [1, 4], [0, 2], [2, 4], [1, 3], [0, 1], [2, 3], [1, 2]]; // weekday offsets, whole week first
const TOP = 15, ROT = 30, ROT_SPANS = 3; // per week: the likeliest styles at every span, plus a rotating slice of the rest

// every name style of a kind, likeliest first (what answered before goes to the front)
function templates(kind, hits) {
  const out = [];
  PREFIX[kind].forEach((p, i) => STYLES.forEach((_, j) => SUFFIXES.forEach((s, k) => FORMS.forEach((f, l) => {
    const key = `${i}.${j}.${k}.${l}`;
    out.push({ key, p, j, s, f, rank: i + j + 2 * k + 3 * l - 1000 * ((hits && hits[key]) || 0) });
  }))));
  return out.sort((x, y) => x.rank - y.rank || x.key.localeCompare(y.key));
}
function nameOf(t, mon, [x, y]) {
  const part = (iso) => ({ d: iso.slice(8), m: iso.slice(5, 7), y: iso.slice(0, 4) }), a = addDays(mon, x), b = addDays(mon, y);
  const n = `${t.p}${STYLES[t.j](part(a), part(b))}${t.s}.pdf`;
  return { name: t.f === 'NFD' ? n.normalize('NFD') : n, from: a, to: b };
}
// the names to try for one week: TOP styles at every span, then ROT more (a different slice each week) at the usual spans
function plan(kind, mon, k, hits) {
  const ts = templates(kind, hits), out = [], rest = ts.slice(TOP), start = rest.length ? (k * ROT) % rest.length : 0;
  for (const t of ts.slice(0, TOP)) for (const sp of SPANS) out.push({ t, ...nameOf(t, mon, sp) });
  for (let i = 0; i < Math.min(ROT, rest.length); i++) { const t = rest[(start + i) % rest.length]; for (const sp of SPANS.slice(0, ROT_SPANS)) out.push({ t, ...nameOf(t, mon, sp) }); }
  return out.slice(0, Math.max(BUDGET, TOP * SPANS.length));
}

const UA = { 'user-agent': 'tunniplaan menu archive (github.com/viki-EE/tunniplaan)' };
async function head(url) { // 'yes' | 'no' | 'busy'
  try {
    const r = await fetch(url, { method: 'HEAD', headers: UA, signal: AbortSignal.timeout(20000) });
    if (r.status === 429 || r.status >= 500) return 'busy';
    return r.ok && /pdf|octet/i.test(r.headers.get('content-type') || '') ? 'yes' : 'no';
  } catch { return 'busy'; }
}
// is this the caterer's menu of that kind for that week? → its dates, or why not
function verify(kind, mon, text) {
  const top = text.split('\n').slice(0, 12).join(' ');
  if (!/BRAMOS/i.test(text)) return { why: 'not the caterer\'s (no "Bramos")' };
  if (kind === 'lunch' ? !/Koolil[õo]una/i.test(top) : !/Pikap[äa]eva/i.test(top)) return { why: `not a ${kind === 'lunch' ? 'lunch' : 'after-school'} menu` };
  const r = menu.parseRange(top);
  if (!r) return { why: 'no dates in its heading' };
  if (mondayOf(r.from) !== mon) return { why: `its heading says ${r.from}–${r.to}` };
  return { from: r.from, to: r.to };
}

// two menus of the same week: how much of one is the other (dish names, 0…1)
function dishSet(text) {
  const tb = menu.parseTable(text), xs = tb ? tb.days.flat().map((x) => x.name) : text.split('\n').map((l) => l.trim().split(/\s{2,}/)[0]);
  return new Set(xs.map((n) => String(n).toLowerCase().replace(/[^\p{L}]+/gu, ' ').trim()).filter((n) => n.length > 3));
}
function similar(a, b) { const A = dishSet(a), B = dishSet(b); let n = 0; for (const x of A) if (B.has(x)) n++; return n / Math.max(1, A.size, B.size); }
// whose a name style is: in weeks where this school's menu is known, it found the same menus → ours; others → another
// school's (the caterer also cooks for Tallinna Tehnikagümnaasium); both, or nothing to compare → unknown
const verdict = (p) => (!p ? 'unknown' : p.same && !p.other ? 'ours' : p.other && !p.same ? 'theirs' : p.same ? 'mixed' : 'unknown');
function styleOf(e) { const mon = mondayOf(e.from); for (const t of templates(e.kind)) for (const sp of SPANS) if (menu.fileUrl(nameOf(t, mon, sp).name) === e.url) return t.key; return null; }

async function main() {
  const t0 = Date.now(); let deadline = t0 + MINUTES * 60000; const late = () => Date.now() > deadline;
  const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, 'utf8')) : [];
  const state = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
  state.hits = state.hits || { lunch: {}, after: { '0.0.0.0': 1 } }; // pikapäevarühm_28_04-30_04.pdf (found by a web search)
  state.rejected = state.rejected || {}; state.done = state.done || {}; state.proof = state.proof || { lunch: {}, after: {} };
  const has = (kind, mon) => index.some((e) => e.kind === kind && mondayOf(e.from) === mon);
  const oldest = index.filter((e) => !e.dug).reduce((a, e) => (e.from < a ? e.from : a), menu.isoToday());
  const weeks = []; for (let m = addDays(mondayOf(oldest), -7); m >= FROM; m = addDays(m, -7)) if (!arch.summer(m)) weeks.push(m);
  const theirs = (kind, key) => verdict(state.proof[kind][key]) === 'theirs';
  const found = [], rejected = [], tried = new Set(); let asked = 0, busy = 0, stopped = '';
  const get = async (url) => {
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(60000) }).catch(() => null); if (!r || !r.ok) return null;
    const buf = Buffer.from(await r.arrayBuffer()); return { buf, text: menu.pdfToText(buf) || '', sha: crypto.createHash('sha256').update(buf).digest('hex') };
  };
  // names, RPS at a time and at most RPS a second; onHit(name, url) for each that answers, true = enough
  async function probe(cs, onHit) {
    for (let i = 0; i < cs.length && !stopped; i += RPS) {
      if (late()) { stopped = 'out of time'; break; }
      const batch = cs.slice(i, i + RPS).filter((c) => !tried.has(c.name)), t = Date.now();
      batch.forEach((c) => tried.add(c.name));
      const urls = batch.map((c) => menu.fileUrl(c.name));
      let res = await Promise.all(urls.map(head)); asked += urls.length;
      if (res.includes('busy')) { await sleep(30000); res = await Promise.all(urls.map((u, j) => (res[j] === 'busy' ? head(u) : res[j]))); asked += res.length; }
      busy = res.includes('busy') ? busy + 1 : 0;
      if (busy >= 10) { stopped = 'the file server kept saying it was busy'; break; }
      for (let j = 0; j < batch.length; j++) if (res[j] === 'yes' && !state.rejected[urls[j]] && await onHit(batch[j], urls[j])) return true;
      const wait = 1000 - (Date.now() - t); if (wait > 0) await sleep(wait);
    }
    return false;
  }
  // a week's menu: the first name that is the caterer's menu of that kind for that week (in a style not shown to be
  // another school's) is kept
  const tryNames = (kind, mon, cs) => probe(cs, async (c, url) => {
    if (theirs(kind, c.t.key)) { state.rejected[url] = 'another school\'s name style'; return false; }
    const g = await get(url); if (!g) return false;
    const v = verify(kind, mon, g.text);
    if (!v.from) { state.rejected[url] = v.why; rejected.push(`${c.name}: ${v.why}`); return false; }
    const base = `${kind}-${v.from}`;
    fs.writeFileSync(path.join(DIR, base + '.pdf'), g.buf); fs.writeFileSync(path.join(DIR, base + '.txt'), g.text);
    const e = { kind, from: v.from, to: v.to, file: base, url, name: c.name.normalize('NFC'), bytes: g.buf.length, sha256: g.sha, archivedAt: new Date().toISOString(), dug: true, style: c.t.key, ...arch.read(kind, v.from, v.to, g.text) };
    if (!e.problems.length) e.ok = true;
    index.push(e); found.push(e); state.hits[kind][c.t.key] = (state.hits[kind][c.t.key] || 0) + 1;
    console.log(`found ${kind} ${v.from}: ${e.name}${e.problems.length ? ` (not read right: ${e.problems.join('; ')})` : ''}`);
    return true;
  });
  // every style that answered, tried at the weeks whose menu of this school is known: same menus or other ones
  async function attribute() {
    for (const e of index) if (e.dug && !e.style) e.style = styleOf(e);
    for (const kind of ['lunch', 'after']) {
      const anchors = index.filter((e) => e.kind === kind && !e.dug);
      const keys = new Set([...Object.keys(state.hits[kind]), ...index.filter((e) => e.kind === kind && e.dug && e.style).map((e) => e.style)]);
      for (const key of keys) {
        const p = state.proof[kind][key] = state.proof[kind][key] || { same: 0, other: 0, seen: [] }, t = templates(kind).find((x) => x.key === key);
        for (const a of anchors) {
          const mon = mondayOf(a.from); if (p.seen.includes(mon) || stopped) continue;
          await probe(SPANS.map((sp) => ({ t, ...nameOf(t, mon, sp) })), async (c, url) => {
            const g = await get(url); if (!g || !verify(kind, mon, g.text).from) return false;
            const s = g.sha === a.sha256 ? 1 : similar(g.text, fs.readFileSync(path.join(DIR, a.file + '.txt'), 'utf8'));
            if (s >= 0.8) p.same++; else if (s < 0.5) p.other++;
            (p.log = p.log || []).push(`${mon} ${c.name.normalize('NFC')}: ${Math.round(s * 100)}% the same`);
            return true;
          });
          if (!stopped) p.seen.push(mon);
        }
      }
    }
    // each dug menu takes its style's verdict: counted only when shown to be this school's; another school's goes
    for (const e of [...index]) if (e.dug) {
      const v = verdict(state.proof[e.kind][e.style]); e.ours = v === 'ours';
      if (v === 'theirs') {
        for (const x of ['.pdf', '.txt']) fs.rmSync(path.join(DIR, e.file + x), { force: true });
        index.splice(index.indexOf(e), 1); state.rejected[e.url] = 'another school\'s name style';
        console.log(`removed ${e.name}: another school's`);
      }
    }
  }

  await attribute();
  // newest weeks first (the likelier ones); a week tried before is tried again only with what has been learnt since
  const learnt = (kind) => templates(kind, state.hits[kind]).filter((t) => state.hits[kind][t.key] && !theirs(kind, t.key));
  for (let k = 0; k < weeks.length && !stopped; k++) for (const kind of ['lunch', 'after']) {
    const mon = weeks[k], id = `${kind} ${mon}`; if (has(kind, mon) || stopped) continue;
    const n = Object.keys(state.hits[kind]).length;
    const cs = state.done[id] >= n ? [] : state.done[id] != null ? learnt(kind).flatMap((t) => SPANS.map((sp) => ({ t, ...nameOf(t, mon, sp) })))
      : plan(kind, mon, k, state.hits[kind]).filter((c) => !theirs(kind, c.t.key));
    if (await tryNames(kind, mon, cs) || !stopped) state.done[id] = Object.keys(state.hits[kind]).length;
  }
  // what answered somewhere, tried once more at every week still without a menu
  for (const kind of ['lunch', 'after']) for (const mon of weeks) if (!stopped && !has(kind, mon)) await tryNames(kind, mon, learnt(kind).flatMap((t) => SPANS.map((sp) => ({ t, ...nameOf(t, mon, sp) }))));
  if (stopped === 'out of time') { stopped = ''; deadline = Date.now() + 15 * 60000; } // the comparison still gets its turn
  if (!stopped) await attribute();

  index.sort((a, b) => b.from.localeCompare(a.from) || a.kind.localeCompare(b.kind));
  fs.writeFileSync(INDEX, JSON.stringify(index, null, 1) + '\n');
  state.lastRun = { at: new Date().toISOString(), from: FROM, asked, found: found.length, stopped: stopped || 'done' };
  fs.writeFileSync(STATE, JSON.stringify(state, null, 1) + '\n');
  const dug = index.filter((e) => e.dug), mins = Math.round((Date.now() - t0) / 60000);
  const styles = (kind) => Object.entries(state.hits[kind]).map(([key, n]) => { const t = templates(kind).find((x) => x.key === key), p = state.proof[kind][key]; return `"${nameOf(t, '2025-04-28', [0, 2]).name}" ×${n}: ${verdict(p)}${p ? ` (same ${p.same}, other ${p.other}, ${p.seen.length} weeks compared)` : ''}`; }).join('; ') || 'none';
  const report = [`## Menu dig: ${found.length} older menus found this run (${asked} names asked in ${mins} min, ${weeks.length} weeks back to ${FROM})${stopped ? `; stopped: ${stopped}` : ''}`, '',
    `Older menus in the archive: ${dug.length}, of them counted in the statistics (shown to be this school's): ${dug.filter((e) => e.ours).length}`, '',
    ...found.map((e) => `- ${e.kind} ${e.from}–${e.to}: ${e.name}${e.ours ? '' : ' (not counted: whose is unknown)'}${e.problems.length ? ` — not read right: ${e.problems.join('; ')}` : ''}`), '',
    `Name styles that answered (shown as for 28.-30.04.2025) and whose they are: lunch ${styles('lunch')}; after-school ${styles('after')}`,
    rejected.length ? `\nOther files under these names (not kept): ${rejected.join('; ')}` : ''].join('\n');
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n');
  console.log(report);
}
if (require.main === module) main().catch((e) => { console.error(e); process.exitCode = 1; });
module.exports = { templates, plan, nameOf, verify, similar, verdict, styleOf, main };
