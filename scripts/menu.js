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
const BULLET = /^[*•·▪●◦]\s*/;
const HEAD_WORDS = /\b(kogus|rasvad|valgud|süsivesikud|susivesikud|kcal|kj|energia|g)\b/gi;
// allergen codes: "L, G", "SL", "PT"; typed in lower case only as short codes ("l, g"), never words like "(muna)"
const CODES = /^(?:[A-ZÕÄÖÜ]{1,4}(\s*,\s*[A-ZÕÄÖÜ]{1,4})*|[a-zõäöü]{1,2}(\s*,\s*[a-zõäöü]{1,2})*)$/;
// "59/62": two things in one cell (tatar and nisutang, 50/50 g), counted together in the day's total
const num = (x) => { const ps = String(x).split('/').map((p) => Number(p.replace(',', '.'))); return ps.every((n) => p0(n)) ? ps.reduce((a, b) => a + b, 0) : null; };
const p0 = (n) => isFinite(n) && n !== null;
function parseTable(text) {
  const lines = String(text || '').replace(/\f/g, '\n').split('\n');
  // the caterer's table: weekday headings and a "Kogus, g  Rasvad, g …" header, on the weekday's line or on its own
  if (!/Kogus/i.test(text) || !lines.some((l) => dayNear(l.trim().split(/\s+/)[0]) >= 0)) return null;
  const days = [[], [], [], [], []], sums = [null, null, null, null, null], legend = {}, notes = [], kblocks = [];
  let d = -1, alt = false, it = null, tail = false, grade = '', grades = [], hasKcal = false, hasNutr = false, kb = null, held = null, lastLeg = null;
  const dayK = [null, null, null, null, null], fixed = [], unsure = [], D = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const GRADE = /\d{1,2}\.\s*[-–]\s*\d{1,2}\.\s*klass\w*/gi, gnorm = (g) => g.replace(/\s+/g, ' ');
  const open = (x) => (x.match(/\(/g) || []).length > (x.match(/\)/g) || []).length;
  const G = () => Math.max(1, grades.length), vs = (ns) => ns.map((x) => x.v).join(' ');
  for (const raw of lines) {
    const l = raw.replace(/\s+$/, ''), tl = l.trim();
    if (!tl) { kb = null; continue; }
    // "Kcal" as a column of its own after the table (older after-school menus): one block a day, the dishes then the total
    if (/^kcal:?$/i.test(tl)) { kblocks.push(kb = []); continue; }
    if (kb && /^\d[\d.,]*$/.test(tl)) { kb.push(num(tl)); continue; }
    kb = null;
    const gs = tl.match(GRADE);
    // the page header ("OÜ BRAMOS …", "Koolilõuna menüü 19.-23.10.2026  4.-9. klass", repeated on every page)
    if (/OÜ BRAMOS|Reg nr|^(Koolil(õ|o)una|Pikap(ä|a)evar(ü|u)hma)\S*\s+men/i.test(tl)) { if (gs && !grades.length) grade = gnorm(gs[0]); continue; }
    if (gs && !tl.replace(GRADE, '').trim()) { // "4.-9. klass" above each day, or "1.-3. klass  4.-9. klass  10.-12. klass" side by side
      if (gs.length > 1) { grades = gs.map(gnorm); grade = grades[Math.max(0, grades.findIndex((g) => /^4\./.test(g)))]; } else if (!grades.length) grade = grade || gnorm(gs[0]);
      continue;
    }
    if (/^N(ä|a)dala\s+ke\S{4,7}|^P(õ|o)hitoitaine/i.test(tl)) { tail = true; continue; } // "Nädala keskmine" (typos too: "keslmine"), the energy split
    if (tail || BULLET.test(tl)) { // the allergen legend ("* L – laktoos", "• G – gluteen") and the notes under it
      tail = true;
      // "* L – laktoos     * SL – seller": two entries on one line (the legend in two columns)
      const parts = tl.split(/\s{2,}(?=[*•·▪●◦]\s*[A-ZÕÄÖÜ]{1,4}\s+[–-]\s)/);
      for (let part of parts) {
        const m = part.match(/^[*•·▪●◦]\s*([A-ZÕÄÖÜ]{1,4})\s+[–-]\s+(.+)$/);
        if (m) { legend[m[1]] = m[2].trim(); lastLeg = m[1]; continue; }
        // a legend entry wrapped onto the next line ("… 1.-9. klassi õpilastele ning" / "puu- ja köögiviljad 1.-6. …"): its sentence goes on
        if (lastLeg && !BULLET.test(part) && legend[lastLeg].split(/\s+/).length >= 4 && !/(?<!\d)[.!?]$/.test(legend[lastLeg])) {
          const end = part.search(/(?<!\d)[.!?](?=\s+[A-ZÕÄÖÜ]|$)/), head = end < 0 ? part : part.slice(0, end + 1), rest = end < 0 ? '' : part.slice(end + 1).trim();
          legend[lastLeg] += ' ' + head.trim(); part = rest; if (!part) continue;
        }
        lastLeg = null;
        if (BULLET.test(part) || !notes.length) notes.push(part.replace(BULLET, '').trim()); else notes[notes.length - 1] += ' ' + part;
      }
      continue;
    }
    if (/\bKogus\b/i.test(tl)) { if (/\bKcal\b/i.test(tl)) hasKcal = true; if (/Rasvad|Valgud|S(ü|u)sivesik/i.test(tl)) hasNutr = true; }
    const wd = dayNear(tl.split(/\s+/)[0]), bare = (x) => x.replace(HEAD_WORDS, '').replace(/[\s,.:;|/]+/g, '');
    if (wd >= 0 && !bare(tl.replace(/^\S+/, '').replace(/\d{1,2}\.\s*\d{1,2}\.?(\s*\d{4})?/g, ''))) { if (held) unsure.push(`${D[d]}: numbers "${vs(held)}" belong to no dish`); d = wd; alt = false; it = null; held = null; continue; } // "ESMASPÄEV 07.12  Kogus, g …"
    if (d < 0) continue;
    if (!bare(tl)) continue; // the column header on its own line
    if (/^Kokku\b/i.test(tl) || (near(tl.split(/\s+/)[0], 'kokku') && /\d/.test(tl))) {
      sums[d] = tl.match(/\d[\d.,/]*|(?<=\s)[-–](?=\s|$)/g) || [];
      alt = true; it = null; if (held) unsure.push(`${D[d]}: numbers "${vs(held)}" belong to no dish`); held = null; continue;
    }
    // the numbers at the end of the line ("-" = not served to that grade)
    const m = l.match(/^(.*?)(?:^|\s{2,})((?:\d[\d.,/]*|[.,]\d+|[-–])(?:\s+(?:\d[\d.,/]*|[.,]\d+|[-–]))*)$/), t = (m ? m[1] : l).trim();
    // each number with the column it ends at: a row wrapped over lines is put back together column by column
    let ns = m ? [...m[2].matchAll(/\S+/g)].map((x) => ({ v: x[0], at: l.length - m[2].length + x.index + x[0].length })) : null;
    // "Kogus, g  Kcal" only: the day's energy in one merged cell, printed on one of the dish rows
    if (ns && hasKcal && !hasNutr && (ns.length === 2 || (!t && ns.length === 1))) { dayK[d] = num(ns[ns.length - 1].v); ns = ns.length === 2 ? [ns[0]] : null; if (!ns) continue; }
    if (t && !ns && /^[^()]*:$/.test(t) && !(it && open(it.text))) { alt = alt || /lisaks|valikus|alternatiiv/i.test(t); it = null; continue; } // "Lisaks on valikus:" (also on offer)
    if (t) {
      const cont = it && (open(it.text) || /[,(–-]$/.test(it.text) || /^[(a-zõäöüšž]/.test(t));
      if (cont) it.text += ' ' + t; else { it = { text: t, ns: null, alt }; days[d].push(it); if (held) { it.ns = held; held = null; } }
    } else if (ns && it && it.ns && it.ns.length >= (hasKcal ? 5 : 4) * G() && !ns.every((x) => /^[.,]/.test(x.v))) { if (held) unsure.push(`${D[d]}: numbers "${vs(held)}" belong to no dish`); held = ns; continue; } // numbers printed above their dish's name
    // a row wrapped round its numbers ("60  8,09  9,35  5,84" on one line, its "134" kcal on the next) reads as one
    if (ns && it) {
      if (!it.ns) it.ns = [];
      for (const x of ns) {
        const near = /^[.,]\d+$/.test(x.v) && it.ns.filter((y) => Math.abs(y.at - x.at) <= 6 && !/[.,]/.test(y.v)).sort((a, b) => Math.abs(a.at - x.at) - Math.abs(b.at - x.at))[0]; // "11" over ",41": one cell split in two
        if (near) near.v += x.v;
        else if (it.ns.length < (hasKcal ? 5 : 4) * G() && !/^[.,]/.test(x.v)) it.ns.push(x);
        else unsure.push(`${D[d]}: "${x.v}" next to "${t || it.text.slice(0, 30)}" belongs to no dish`);
      }
      it.ns.sort((a, b) => a.at - b.at);
    }
  }
  const g = G(), gi = Math.max(0, grades.indexOf(grade));
  const pick = (ns, per) => (ns && g > 1 && ns.length === per * g ? ns.slice(per * gi, per * gi + per) : ns); // the chosen grade's columns
  const out = days.map((ds) => ds.map(({ text, ns: toks, alt }) => {
    const all = toks && toks.length ? toks.map((x) => x.v) : null;
    const ns = g > 1 && all ? (all.length === 5 * g ? pick(all, 5) : pick(all, 4)) : all;
    if (ns && ns.every((x) => num(x) == null)) return null; // not served to this grade
    const groups = [...text.matchAll(/\(([^()]*)\)/g)].map((x) => x[1].trim());
    const tags = [...new Set(groups.filter((gr) => CODES.test(gr)).flatMap((gr) => gr.toUpperCase().split(/\s*,\s*/)))];
    let info = groups.find((gr) => !CODES.test(gr)) || '';
    let name = text.replace(/\s*\(.*$/, '').replace(/[,\s]+$/, '').trim() || text;
    // "Tomati-oahautis punased oad, tomat, sibul, porgand, …": ingredients without brackets → the dish, then its info
    // (not a salad listed as "Kapsas, paprika, till, salatikaste": the dish's own part has 3+ words before the first comma)
    const bareN = !info && (name.match(/,\s/g) || []).length >= 3 && name.split(/,\s/)[0].split(/\s+/).length >= 3 && name.match(/^(\S{6,})\s+([a-zõäöüšž].*)$/);
    if (bareN) { name = bareN[1]; info = bareN[2]; }
    const n = ns ? ns.length : 0, full = n >= 5, four = n === 4; // Kogus, Rasvad, Valgud, Süsivesikud[, Kcal]
    const x = { name, info: info.replace(/\s+/g, ' ').replace(/\s+\)/g, ')').trim(), tags, g: ns ? num(ns[0]) : null,
      fat: full || four ? num(ns[1]) : null, protein: full || four ? num(ns[2]) : null, carbs: full || four ? num(ns[3]) : null, kcal: full ? num(ns[n - 1]) : null, alt };
    return repair(x, (f) => { fixed.push(`${D[days.indexOf(ds)]}: ${name}: ${f}`); Object.defineProperty(x, 'repaired', { value: true }); });
  }).filter(Boolean));
  const kcal = [null, null, null, null, null], totals = [null, null, null, null, null];
  sums.forEach((s, i) => {
    if (!s) { if (dayK[i] != null) kcal[i] = dayK[i]; return; }
    const ns = (g > 1 && s.length % g === 0 ? s.slice((s.length / g) * gi, (s.length / g) * (gi + 1)) : s).map(num), k = ns.length;
    if (k && (hasKcal || k !== 3)) kcal[i] = ns[k - 1];
    if (k >= 4) totals[i] = { fat: ns[k - 4], protein: ns[k - 3], carbs: ns[k - 2], kcal: ns[k - 1] };
    else if (k === 3) totals[i] = { fat: ns[0], protein: ns[1], carbs: ns[2], kcal: null };
  });
  // the separate "Kcal" blocks: day by day, the dishes (in order), the day's total, then the vegetarian alternative
  const withDishes = [0, 1, 2, 3, 4].filter((i) => out[i].length);
  if (kblocks.length && kblocks.filter((b) => b.length > 1).length >= withDishes.length) {
    const bs = kblocks.filter((b) => b.length > 1);
    withDishes.forEach((i, j) => {
      const b = bs[j], ds = out[i], main = ds.filter((x) => !x.alt), alts = ds.filter((x) => x.alt);
      if (!b || b.length !== ds.length + 1 || ds.some((x) => x.kcal != null)) return;
      main.forEach((x, k) => { x.kcal = b[k]; }); kcal[i] = b[main.length]; alts.forEach((x, k) => { x.kcal = b[main.length + 1 + k]; });
      if (totals[i]) totals[i].kcal = kcal[i]; else totals[i] = { fat: null, protein: null, carbs: null, kcal: kcal[i] };
    });
  }
  // a day's total whose energy doesn't fit its own fat/protein/carbs ("114" for 414): what its dishes add up to
  totals.forEach((t, i) => {
    if (!t || [t.fat, t.protein, t.carbs, t.kcal].some((v) => v == null)) return;
    const est = 9 * t.fat + 4 * t.protein + 4 * t.carbs, main = out[i].filter((x) => !x.alt);
    if (!est || (t.kcal >= est * 0.6 && t.kcal <= est * 1.6)) return;
    const sum = main.every((x) => x.kcal != null) ? Math.round(main.reduce((a, x) => a + x.kcal, 0)) : Math.round(est);
    fixed.push(`${D[i]}: total ${t.kcal} kcal → ${sum}`); t.kcal = kcal[i] = sum;
  });
  // the vegetarian alternative listed among the dishes (marked T, not counted in the total): found by the total
  out.forEach((ds, i) => {
    const total = kcal[i], main = ds.filter((x) => !x.alt);
    if (!total || main.some((x) => x.kcal == null)) return;
    const sum = main.reduce((a, x) => a + x.kcal, 0), tol = Math.max(25, total * 0.08);
    if (Math.abs(sum - total) <= tol) return;
    const veg = main.filter((x) => x.tags.includes('T')).slice(0, 4);
    let best = null;
    for (let mask = 1; mask < 1 << veg.length; mask++) {
      const off = veg.filter((_, k) => mask & (1 << k)), left = sum - off.reduce((a, x) => a + x.kcal, 0);
      if (off.length < main.length && Math.abs(left - total) <= tol && (!best || Math.abs(left - total) < best.e)) best = { off, e: Math.abs(left - total) };
    }
    if (best) best.off.forEach((x) => { x.alt = true; });
    ds.sort((a, b) => a.alt - b.alt);
  });
  if (!out.some((x) => x.length)) return null;
  const r = { days: out, kcal, totals, grade, legend, notes };
  if (fixed.length) r.fixed = fixed; // the caterer's slips the reader put right (also in the build log)
  if (unsure.length) r.unsure = unsure; // what it couldn't place: checkWeek fails the week
  return r;
}

// The caterer's slips in a dish row, put right where the row itself shows what was meant (each one reported):
// a forgotten decimal comma ("422" for 4,22 g of protein in a 50 g portion: a nutrient can't outweigh the portion,
// so it goes to the place that fits the dish's energy, 9 kcal/g fat, 4 protein and carbs), and an energy far from
// what its fat/protein/carbs give ("23" for 236: a cut-off cell) → the energy they give.
function repair(x, note) {
  if (x.g == null) return x;
  const energy = (o) => 9 * o.fat + 4 * o.protein + 4 * o.carbs;
  for (const k of ['fat', 'protein', 'carbs']) {
    if (x[k] == null || x[k] <= x.g) continue;
    const cands = [10, 100, 1000].map((f) => Math.round(x[k] / f * 1000) / 1000).filter((v) => v <= x.g);
    if (!cands.length) continue;
    const off = (v) => (x.kcal != null && x.fat != null && x.protein != null && x.carbs != null ? Math.abs(energy({ ...x, [k]: v }) - x.kcal) : 0);
    const v = cands.reduce((a, b) => (off(b) < off(a) ? b : a));
    note(`${k} ${x[k]} → ${v}`); x[k] = v;
  }
  if (x.kcal != null && x.fat != null && x.protein != null && x.carbs != null) {
    const est = Math.round(energy(x));
    if (est >= 20 && (x.kcal < est * 0.5 || x.kcal > est * 2)) { note(`${x.kcal} kcal → ${est}`); x.kcal = est; }
  }
  return x;
}

const isTable = (text) => /Kogus/i.test(text) && /Kcal/i.test(text);
// What could have gone wrong reading a week (published menus must pass; the build and the nightly test check them):
// the caterer's table not read, a school day without dishes, column headers / totals / numbers read as dishes, or
// a day's dishes not adding up to its "Kokku" (columns read crooked). [] = fine.
// A total that doesn't match its dishes is the caterer's arithmetic, not a misreading, when every dish was read whole
// and its energy fits its own fat/protein/carbs (archive/menus/index.json lists those as "the caterer's total is off").
const selfConsistent = (x) => [x.fat, x.protein, x.carbs, x.kcal].every((v) => v != null) && Math.abs(9 * x.fat + 4 * x.protein + 4 * x.carbs - x.kcal) <= Math.max(15, x.kcal * 0.25);
function checkWeek(w, text = '') {
  const out = [...(w.unsure || [])], D = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], days = w.days;
  if (isTable(text) && !(days && w.kcal)) return ['the caterer\'s table could not be read'];
  if (!days) return text && !w.error ? ['no days found'] : [];
  const dishK = days.some((ds) => (ds || []).some((x) => x && x.kcal != null));
  if (isTable(text) && !dishK && !(w.kcal || []).some((k) => k != null)) return ['the caterer\'s table could not be read'];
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
    if (items.length && w.kcal && dishK) { // per-dish numbers (old after-school menus list portions only, or the day's energy alone)
      const main = items.filter((x) => !x.alt), withK = main.filter((x) => x.kcal != null), sum = withK.reduce((a, x) => a + x.kcal, 0);
      if (!main.length) out.push(`${D[d]}: only the vegetarian option`);
      else if (withK.length < main.length * 0.6) out.push(`${D[d]}: numbers missing for ${main.length - withK.length} of ${main.length} dishes`);
      else if (w.kcal[d] && Math.abs(sum - w.kcal[d]) > Math.max(25, w.kcal[d] * 0.08) && !(withK.length === main.length && main.every((x) => selfConsistent(x) && !x.repaired))) out.push(`${D[d]}: dishes add up to ${Math.round(sum)} kcal, the day's total says ${w.kcal[d]}`);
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
        delete w.unsure; // in problems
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
