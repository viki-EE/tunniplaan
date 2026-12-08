'use strict';
// Every dish the canteen has served, for the food statistics page (public/toidud-x7q4.html, not linked anywhere):
// built from the menu archive (archive/menus/, every week since the first PDF found) plus the weeks on the site now.
// → data/menu-history.json: { builtAt, weeks: [[kind, from, to]], cover: { weeks, lunch, missing: [mondays] }, dug?: { n, to }, days: { "2026-12-07": kcal }, dishes: [{ n, tr, t, g, k, s }] }
//   s = when it was served: "261207lm" = 2026-12-07, l(unch)/a(fter-school group), m(ain)/p (a soup day's second
//   course)/v(alternative)/s(ide).
// Spellings of one dish ("Kodune praad", "Kodunepraad", "Keedetu pasta") are one dish under its latest spelling.
const fs = require('fs'), path = require('path');
const menu = require('./menu.js'), i18n = require('./menu-i18n.js');

const ROOT = path.join(__dirname, '..'), DIR = path.join(ROOT, 'archive', 'menus');
const fold = (s) => String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9%]/g, '');
// the key a dish is known by: its name folded, without "Ahjus" (in the oven): "Ahjus küpsetatud kanakintsuliha" is
// "Küpsetatud kanakintsuliha"
const keyOf = (name) => fold(String(name).replace(/^\s*ahjus\s+/i, ''));
// one letter more or less in a long name, same start ("Hapuoorekaste" → "Hapukoorekaste"); never a changed letter
// ("Kana-riisisupp" and "Kala-riisisupp" are two dishes)
function oneMore(a, b) {
  if (Math.abs(a.length - b.length) !== 1 || Math.min(a.length, b.length) < 9 || a.slice(0, 3) !== b.slice(0, 3)) return false;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  for (let i = 0; i < l.length; i++) if (s === l.slice(0, i) + l.slice(i + 1)) return true;
  return false;
}
const SOUP = /supp|borš|seljanka|soljanka|rassolnik|šurpa/i;
const BASIC = /leib|leiva|sepik|saia|piim|kefiir|tee\b|vesi\b|jook|mahl|moos|hapukoor|kaste\b|salat|keedetud|kartul\b|kartulipüree|riis\b|tatar|pasta\b|makaron|valik|seemne|puuvil|õun|pirn|banaan|apelsin|mandariin|kiivi|ploom|melon|greip|ampsud|kurk|tomat\b|porgand\b|kapsas\b|peakapsas|hiinakapsas|redis|peet\b|kaalikas|rukola|lehtsalat/i;
const median = (xs) => { const v = xs.filter((x) => x != null && isFinite(x)).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };

// an older menu found by its file name only (scripts/menu-dig.js) counts once it's shown to be this school's, not the
// other school the caterer cooks for
const counted = (e) => !e.dug || e.ours === true;
// the weeks: [{ kind, from, to, days }] from the archive (read with today's reader) and the site's menu
function weeks(current) {
  const out = [], seen = new Set();
  const add = (w) => { const k = w.kind + w.from; if (seen.has(k) || !w.days || !w.from) return; seen.add(k); out.push(w); };
  for (const w of (current && current.weeks) || []) if (w.days && !(w.problems && w.problems.length)) add(w);
  const ix = fs.existsSync(path.join(DIR, 'index.json')) ? JSON.parse(fs.readFileSync(path.join(DIR, 'index.json'), 'utf8')) : [];
  for (const e of ix) {
    if (!counted(e)) continue;
    const f = path.join(DIR, e.file + '.txt'); if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, 'utf8'), tb = menu.parseTable(text); if (!tb) continue;
    const w = { kind: e.kind, from: e.from, to: e.to, ...tb, ...(e.dug ? { dug: true } : {}) };
    if (menu.checkWeek(w, text).length) continue; // only weeks read right
    add(w);
  }
  return out.sort((a, b) => a.from.localeCompare(b.from) || a.kind.localeCompare(b.kind));
}

function build(current) {
  const ws = weeks(current), byKey = new Map(), days = {};
  i18n.translateMenu({ weeks: ws.filter((w) => !w.days.some((d) => (d || []).some((x) => x && x.tr))) }); // names in en/ru/uk
  for (const w of ws) {
    const wd0 = (new Date(w.from + 'T12:00:00Z').getUTCDay() + 6) % 7;
    w.days.forEach((ds, d) => {
      if (!ds || !ds.length || d < wd0) return;
      const dt = new Date(w.from + 'T12:00:00Z'); dt.setUTCDate(dt.getUTCDate() + d - wd0);
      const date = dt.toISOString().slice(0, 10);
      if (w.kind === 'lunch' && w.kcal && w.kcal[d]) days[date] = w.kcal[d];
      const mainAt = ds.findIndex((x) => x && typeof x === 'object' && !x.alt), withK = w.days.some((dd) => (dd || []).some((x) => x && x.kcal != null));
      // an alternative is a dish of its own; the older menus also list a salad or "Sooja lisandi valik" (the warm sides) there: sides
      const side = (x) => (withK && x.kcal == null) || /\bvalik\b|salatikaste|seemnesegu/i.test(x.name);
      // a soup day's second course ("Kapsasupp", then "Pannkook"): the first real dish after the soup, not bread or a drink
      const second = mainAt >= 0 && SOUP.test(ds[mainAt].name) ? ds.findIndex((x, i) => i > mainAt && x && typeof x === 'object' && !x.alt && !BASIC.test(x.name)) : -1;
      ds.forEach((x, i) => {
        if (!x || typeof x !== 'object' || !x.name) return;
        const key = keyOf(x.name); if (!key) return;
        let e = byKey.get(key);
        if (!e) byKey.set(key, (e = { key, names: {}, last: {}, tr: [], t: new Set(), g: [], k: [], s: [] }));
        e.names[x.name] = (e.names[x.name] || 0) + 1; if (!(e.last[x.name] >= date)) e.last[x.name] = date;
        if (x.tr) e.tr.push(x.tr); (x.tags || []).forEach((c) => e.t.add(c)); e.g.push(x.g); e.k.push(x.kcal);
        e.s.push(date.slice(2).replace(/-/g, '') + (w.kind === 'lunch' ? 'l' : 'a') + (x.alt ? (side(x) ? 's' : 'v') : i === mainAt ? 'm' : i === second ? 'p' : 's'));
      });
    });
  }
  // one dish under its spellings: one letter more or less in a long name, or the same dish in other words (its
  // translation is the same in English, or in both Russian and Ukrainian: "Köögiviljasupp" and "Juurviljasupp",
  // "Kala-tillikaste" and "Kalakaste tilliga") joins
  // the more served one
  const all = [...byKey.values()].sort((a, b) => b.s.length - a.s.length);
  const tr = (e, l) => { const t = e.tr.find((x) => x && x[l] && x[l].name); const v = t ? t[l].name.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, '') : ''; return v && v !== e.key ? v : ''; };
  const one = (o, e, l) => !!tr(o, l) && tr(o, l) === tr(e, l);
  const same = (o, e) => oneMore(o.key, e.key) || one(o, e, 'en') || (one(o, e, 'ru') && one(o, e, 'uk'));
  for (let i = all.length - 1; i >= 0; i--) {
    const j = all.findIndex((o, k) => k < i && same(o, all[i]));
    if (j < 0) continue;
    const o = all[j], e = all[i];
    for (const [n, c] of Object.entries(e.names)) { o.names[n] = (o.names[n] || 0) + c; if (!(o.last[n] >= e.last[n])) o.last[n] = e.last[n]; }
    o.tr.push(...e.tr); e.t.forEach((c) => o.t.add(c)); o.g.push(...e.g); o.k.push(...e.k); o.s.push(...e.s);
    all.splice(i, 1);
  }
  const dishes = all.map((e) => {
    // shown under the spelling the caterer used last (what today's menu says), the others listed
    const sp = Object.entries(e.names).sort((a, b) => b[0] in e.last && a[0] in e.last && e.last[b[0]] !== e.last[a[0]] ? e.last[b[0]].localeCompare(e.last[a[0]]) : b[1] - a[1] || a[0].localeCompare(b[0])), n = sp[0][0];
    const tr = e.tr[e.tr.length - 1] || {};
    const o = { n, tr: Object.fromEntries(Object.entries(tr).map(([l, v]) => [l, v.name])), t: [...e.t].sort(), g: median(e.g), k: median(e.k), s: [...new Set(e.s)].sort() };
    const other = sp.slice(1).map(([x]) => x).slice(0, 6); if (other.length) o.a = other; // its other spellings
    return o;
  }).sort((a, b) => b.s.length - a.s.length || a.n.localeCompare(b.n, 'et'));
  // how many of the school weeks have a lunch menu (from the start of the oldest menu's school year to this week)
  const cal = require('./school-calendar.js'), lunch = ws.filter((w) => w.kind === 'lunch'), today = new Date().toISOString().slice(0, 10);
  let cover = null;
  if (lunch.length) {
    // the calendar knows the breaks from 2024/25 on: older menus are counted from there
    const y = Math.max(+cal.FIRST_DAY.slice(0, 4), +lunch[0].from.slice(0, 4) - (lunch[0].from.slice(5, 7) >= '09' ? 0 : 1)), sw = cal.schoolWeeks(`${y}-09-01`, cal.mondayOf(today));
    const has = new Set(lunch.map((w) => cal.mondayOf(w.from)));
    cover = { from: `${y}-09-01`, weeks: sw.length, lunch: sw.filter((m) => has.has(m)).length, missing: sw.filter((m) => !has.has(m)) };
  }
  // weeks found by their file name only (scripts/menu-dig.js): the page says so, up to the newest of them
  const dug = ws.filter((w) => w.dug), dugTo = dug.reduce((a, w) => (w.to > a ? w.to : a), '');
  return { builtAt: new Date().toISOString(), weeks: ws.map((w) => [w.kind, w.from, w.to]), cover, ...(dug.length ? { dug: { n: dug.length, to: dugTo } } : {}), days, dishes };
}

module.exports = { build, fold, keyOf, oneMore, counted };
if (require.main === module) { const h = build(null); console.log(`${h.weeks.length} weeks, ${Object.keys(h.days).length} lunch days, ${h.dishes.length} dishes`); }
