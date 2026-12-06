'use strict';
process.env.TZ = 'Europe/Tallinn';
// Static checks over the whole project — the things a reviewer would nag about, done by a machine:
//   i18n: same keys, placeholders, list lengths in en/et/ru/uk; no emoji; no shouting (ALL CAPS)
//   wiring: every data-act has a handler, every t('key') exists, every icon is in the sprite and every sprite icon is used
//   design rules (CLAUDE.md): one font family, highlighter only for "now", no gradients except the highlighter
//   colour contrast of the theme tokens (WCAG), light / dark / black
//   school data: BREAKS, LUNCH, LUNCH_X, SCHOOL_DATES, CLASS_TEACHERS against the real timetable
//   files: manifest icons exist with the stated pixel sizes, preloaded fonts exist, Android strings in 4 languages
const fs = require('fs'), path = require('path');
const { loadPage, reporter, HTML, SCRIPT, ROOT, seed } = require('./lib/page');

const R = reporter('lint');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

// ---------- colour maths (WCAG 2.x) ----------
const hex = (h) => { h = h.replace('#', ''); if (h.length === 3) h = [...h].map((c) => c + c).join(''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const x = lum(hex(a)), y = lum(hex(b)); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const tokens = (sel) => { const m = HTML.match(new RegExp(sel.replace(/[[\]]/g, '\\$&') + '\\{([^}]*)\\}')); const out = {}; if (m) for (const [, k, v] of m[1].matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{3,6})\b/g)) out[k] = v; return out; };

(async () => {
  const P = await loadPage({ settings: { lang: 'et' } });
  const I = P.ev('I18N'), LANGS = ['en', 'et', 'ru', 'uk'];

  // ---------- i18n ----------
  const ph = (s) => (typeof s === 'string' ? [...new Set(s.match(/\{\w+\}/g) || [])].sort().join() : '');
  for (const l of LANGS) {
    for (const k of Object.keys(I.en)) R.check(k in I[l], 'i18n-missing', `${l}.${k}`);
    for (const k of Object.keys(I[l])) R.check(k in I.en, 'i18n-extra', `${l}.${k} (not in en)`);
    for (const [k, v] of Object.entries(I[l])) {
      const a = I.en[k]; if (a === undefined) continue;
      if (!R.check(typeof a === typeof v && Array.isArray(a) === Array.isArray(v), 'i18n-type', `${l}.${k}`)) continue;
      if (Array.isArray(a)) R.check(a.length === v.length, 'i18n-list', `${l}.${k}: ${v.length} items, en has ${a.length}`);
      else R.check(ph(a) === ph(v), 'i18n-placeholder', `${l}.${k}: {${ph(v)}} vs en {${ph(a)}}`);
      for (const s of [].concat(v)) {
        if (typeof s !== 'string') continue;
        R.check(s.trim() !== '', 'i18n-empty', `${l}.${k}`);
        R.check(!/\p{Extended_Pictographic}/u.test(s.replace(/[©®™↔]/g, '')), 'emoji', `${l}.${k}: ${s}`);
        const caps = (s.match(/(?<![\p{L}-])\p{Lu}{4,}(?![\p{L}-])/gu) || []).filter((w) => !/^(EKIS|HTML|JSON|PDF|ICS|CSV|URL|PRIA|TTÜ|GTFS|WCAG|APK|RSS|IMAX)$/.test(w));
        R.check(!caps.length, 'all-caps', `${l}.${k}: ${caps.join(' ')}`);
        R.check(!/\s{2,}|^\s|\s$/.test(s) || /\n/.test(s), 'i18n-spaces', `${l}.${k}: "${s}"`);
        R.check(!/\.\.\./.test(s), 'i18n-ellipsis', `${l}.${k}: use … not ...`);
      }
    }
  }
  // Estonian strings should not still be English (a forgotten copy-paste): identical long strings are suspicious
  for (const l of ['et', 'ru', 'uk']) for (const [k, v] of Object.entries(I[l]))
    if (typeof v === 'string' && v.length > 12 && v === I.en[k] && /[a-z]{4,} [a-z]{4,}/.test(v) && !/^https?:|@|\{/.test(v)) R.add('i18n-untranslated', `${l}.${k}: "${v}"`);

  // ---------- wiring ----------
  const acts = new Set(P.ev('Object.keys(actions)'));
  for (const [, a] of SCRIPT.matchAll(/data-act="([a-z][\w]*)"/gi)) R.check(acts.has(a), 'act', `data-act="${a}" has no actions.${a}`);
  for (const [, a] of SCRIPT.matchAll(/\bb\('([a-z]\w*)'/g)) R.check(acts.has(a), 'act', `more-sheet button '${a}' has no actions.${a}`);
  for (const [, k] of SCRIPT.matchAll(/\bt\('([a-z][\w]*)'\s*[,)]/g)) R.check(k in I.en, 't-key', `t('${k}') is not in I18N.en`);
  for (const [, k] of HTML.matchAll(/data-i18n(?:-ph)?="(\w+)"/g)) R.check(k in I.en, 't-key', `data-i18n="${k}" is not in I18N.en`);
  // dead strings: a key nobody uses (quoted literally anywhere, or built from a prefix like t('type_' + x))
  {
    let src = HTML.replace(/Object\.assign\(I18N\.\w+, \{[^\n]*\}\);/g, '');
    const a = src.indexOf('const I18N'), b = src.indexOf('\n};', a); src = src.slice(0, a) + src.slice(b);
    const pre = [...new Set([...src.matchAll(/'([a-z][a-z_]*_)'\s*\+/g)].map((m) => m[1]))];
    for (const k of Object.keys(I.en)) R.check(new RegExp(`['"\`]${k}['"\`]`).test(src) || pre.some((p) => k.startsWith(p)), 'i18n-dead', `${k} is never used (prefixes: ${pre.join(' ')})`);
  }
  const sprite = new Set([...HTML.matchAll(/<symbol[^>]*id="i-([\w-]+)"/g)].map((m) => m[1]));
  R.check(sprite.size > 30, 'sprite', 'icon sprite not found');
  for (const [, n] of SCRIPT.matchAll(/\bic\('([\w-]+)'/g)) R.check(sprite.has(n), 'icon', `ic('${n}') is not in the sprite`);
  for (const [, n] of HTML.matchAll(/href="#i-([\w-]+)"/g)) R.check(sprite.has(n), 'icon', `#i-${n} is not in the sprite`);
  for (const v of P.ev('Object.values(EV_TYPES).map((x) => x[0])')) R.check(sprite.has(v), 'icon', `event icon ${v}`);
  // and the other way round: no icon in the sprite that nothing uses (names can be built at run time, so any quoted
  // mention or #i- reference counts)
  const noSprite = HTML.replace(/<svg[^>]*id="sprite"[\s\S]*?<\/svg>/, '');
  for (const n of sprite) R.check(new RegExp(`['"\`]${n}['"\`]|#i-${n}\\b`).test(noSprite), 'icon', `icon "${n}" in the sprite is never used`);
  for (const [, v] of SCRIPT.matchAll(/data-act="view" data-v="(\w+)"/g)) R.check(P.ev(`typeof views[${JSON.stringify(v)}]`) === 'function', 'view', `view '${v}' does not exist`);
  // every target=_blank link is rel=noopener
  for (const m of HTML.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)) R.check(/rel="[^"]*noopener/.test(m[0]), 'noopener', m[0].slice(0, 90));
  // ids used with $('#x') exist in the HTML (static shell) or are created by the script
  const ids = new Set([...HTML.matchAll(/\bid="([\w-]+)"/g)].map((m) => m[1]));
  for (const [, id] of SCRIPT.matchAll(/\$\('#([\w-]+)'\)/g)) R.check(ids.has(id), 'dom-id', `$('#${id}') — no element with that id`);

  // ---------- design rules ----------
  const css = [...HTML.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
  for (const m of css.matchAll(/font-family:([^;}]+)/g)) R.check(/^"Fira Sans"/.test(m[1].trim()) || /inherit|monospace/.test(m[1]), 'font', `font-family:${m[1]}`);
  R.check(!/text-transform:\s*uppercase/.test(css), 'all-caps', 'text-transform:uppercase in CSS (sentence case only)');
  R.check(!/text-shadow/.test(css), 'glow', 'text-shadow in CSS');
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*gradient\([^{}]*)\}/g)) R.check(/hl|\.skel|now|live/.test(m[1] + m[2]), 'gradient', `${m[1].trim().slice(0, 60)}: gradients only for the highlighter`);
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*var\(--hl\)[^{}]*)\}/g)) {
    const sel = m[1].trim().replace(/^@media[^{]*\{/, '');
    R.check(/today|live|now|\.on\b|soon|\.td\b|bar\b|fbar|cur|active|hl|\.mark|::selection/.test(sel), 'highlighter', `--hl used on "${sel.slice(0, 70)}" (only for what is happening now)`);
  }
  R.check(!/\p{Extended_Pictographic}/u.test(SCRIPT.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').replace(/[©®™↔]/g, '')), 'emoji', 'emoji in the page script');

  // ---------- contrast ----------
  const light = tokens(':root'), dark = { ...light, ...tokens(':root[data-theme=dark]') }, black = { ...dark, ...tokens('[data-oled=on]') };
  const need = [['text', 7], ['mute', 4.5], ['faint', 4.5], ['acc', 4.5], ['bad', 4.5], ['ok', 4.5], ['warn', 4.5]];
  const table = [];
  for (const [name, T] of [['light', light], ['dark', dark], ['black', black]]) {
    for (const [fg, min] of need) for (const bg of ['bg', 'surface', 'surface2']) {
      if (!T[fg] || !T[bg]) { R.add('token', `${name}: --${fg} / --${bg} missing`); continue; }
      const lim = min, c = contrast(T[fg], T[bg]);
      table.push(`${name} ${fg}/${bg} ${c.toFixed(2)}`);
      R.check(c >= lim, 'contrast', `${name}: --${fg} ${T[fg]} on --${bg} ${T[bg]} is ${c.toFixed(2)}:1, needs ${lim}`);
    }
    if (T['on-acc']) R.check(contrast(T['on-acc'], T.acc) >= 4.5, 'contrast', `${name}: --on-acc on --acc`);
    R.check(contrast(light['hl-ink'], light.hl) >= 7, 'contrast', `highlighter ink on --hl`);
  }

  // ---------- school data ----------
  const tt = seed(), classShort = new Set(tt.classes.map((c) => String(c.short).toUpperCase().replace(/\s/g, ''))), teachers = new Set(tt.teachers.map((x) => x.name));
  const BREAKS = P.ev('BREAKS'), wd = (d) => new Date(d + 'T12:00:00').getDay();
  BREAKS.forEach(([a, b, i], k) => {
    R.check(a <= b, 'breaks', `${a}–${b} ends before it starts`);
    R.check(k === 0 || BREAKS[k - 1][1] < a, 'breaks', `${a} overlaps the previous break`);
    R.check(k === BREAKS.length - 1 || wd(a) === 1, 'breaks', `${a} is not a Monday`); // the summer holidays start mid-week
    R.check(i === k, 'breaks', `${a}: name index ${i}, expected ${k}`);
  });
  R.check(JSON.stringify(require('../scripts/extras.js').breaksFromIndex(HTML)) === JSON.stringify(BREAKS), 'breaks', 'scripts/extras.js reads BREAKS differently from the page');
  const LUNCH = P.ev('LUNCH'), LX = P.ev('LUNCH_X'), hm = (x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; };
  for (let g = 1; g <= 12; g++) R.check(LUNCH.filter((r) => g >= r[0] && g <= r[1]).length === 1, 'lunch', `grade ${g} has ${LUNCH.filter((r) => g >= r[0] && g <= r[1]).length} lunch rows`);
  for (const r of LUNCH) R.check(hm(r[3]) - hm(r[2]) >= 15 && hm(r[3]) - hm(r[2]) <= 40 && hm(r[2]) >= 10 * 60 && hm(r[3]) <= 14 * 60, 'lunch', `odd lunch ${r.join(' ')}`);
  for (const [d, m] of Object.entries(LX)) for (const [c, start] of Object.entries(m)) {
    R.check(+d >= 0 && +d <= 4, 'lunch', `LUNCH_X day ${d}`);
    R.check(classShort.has(c), 'lunch', `LUNCH_X class ${c} is not in the timetable`);
    R.check(LUNCH.some((r) => r[2] === start), 'lunch', `LUNCH_X ${c}: ${start} is not a lunch start in LUNCH`);
  }
  const lunchX = require('../scripts/extras.js').lunchFromIndex(HTML);
  R.check(JSON.stringify(lunchX.rows) === JSON.stringify(LUNCH), 'lunch', 'scripts/extras.js reads LUNCH differently from the page');
  R.check(JSON.stringify(lunchX.x) === JSON.stringify(LX), 'lunch', 'scripts/extras.js reads LUNCH_X differently from the page');
  const SD = P.ev('SCHOOL_DATES');
  for (const [d, type, key, grades] of SD) {
    R.check(key in I.en, 'school-dates', `${d}: ${key} has no text`);
    R.check(wd(d) >= 1 && wd(d) <= 5, 'school-dates', `${d} is a weekend`);
    R.check(d >= '2026-09-01' && d <= '2027-06-30', 'school-dates', `${d} outside the school year`);
    R.check(['exam', 'deadline', 'test'].includes(type) && grades.length && grades.every((g) => g >= 1 && g <= 12), 'school-dates', `${d}: ${type} ${grades}`);
  }
  // gymnasium course ends: n lessons a week = n courses, dates in order, inside the school year
  const CE = P.ev('COURSE_ENDS');
  for (const g of ['g10', 'g12']) for (let n = 1; n <= 6; n++) {
    const ds = CE[g][n] || [];
    R.check(ds.length === n, 'courses', `${g} ${n} a week: ${ds.length} dates`);
    R.check(ds.every((d, i) => /^\d{4}-\d\d-\d\d$/.test(d) && d >= '2026-09-01' && d <= '2027-06-30' && (!i || d > ds[i - 1])), 'courses', `${g} ${n}: ${ds.join(' ')}`);
  }
  R.check(CE.half12.length === 2 && CE.half12[0] < CE.half12[1], 'courses', 'half-year course dates');
  const CT = P.ev('typeof CLASS_TEACHERS === "undefined" ? {} : CLASS_TEACHERS');
  for (const [c, [name, room]] of Object.entries(CT)) {
    R.check(classShort.has(c.toUpperCase().replace(/\s/g, '')), 'class-teachers', `class ${c} is not in the timetable`);
    R.check(teachers.has(name), 'class-teachers', `${c}: teacher "${name}" is not in the timetable (typo?)`);
    R.check(!room || tt.rooms.some((r) => r.short === room || r.name === room), 'class-teachers', `${c}: room ${room} is not in the timetable`);
  }
  const graded = tt.classes.filter((c) => /^\d{1,2}[A-Z]$/i.test(String(c.short).trim()));
  R.check(graded.every((c) => Object.keys(CT).some((k) => k.toUpperCase() === String(c.short).toUpperCase())), 'class-teachers', `classes without a class teacher: ${graded.filter((c) => !Object.keys(CT).some((k) => k.toUpperCase() === String(c.short).toUpperCase())).map((c) => c.short).join(', ')}`);

  // ---------- files ----------
  const man = JSON.parse(rd('public/manifest.webmanifest'));
  for (const ic of man.icons) {
    const f = path.join(ROOT, 'public', ic.src);
    if (!R.check(fs.existsSync(f), 'files', `manifest icon ${ic.src} missing`)) continue;
    if (ic.type === 'image/png') { const b = fs.readFileSync(f); const w = b.readUInt32BE(16), h = b.readUInt32BE(20); R.check(`${w}x${h}` === ic.sizes, 'files', `${ic.src} is ${w}x${h}, manifest says ${ic.sizes}`); }
  }
  for (const [, f] of HTML.matchAll(/<link[^>]*href="([^"#:]+)"/g)) R.check(fs.existsSync(path.join(ROOT, 'public', f)), 'files', `<link href="${f}"> missing`);
  for (const [, f] of HTML.matchAll(/url\((?:"|')?(fonts\/[^)"']+)/g)) R.check(fs.existsSync(path.join(ROOT, 'public', f)), 'files', `font ${f} missing`);
  const og = (HTML.match(/property="og:image" content="([^"]+)"/) || [])[1];
  R.check(og && fs.existsSync(path.join(ROOT, 'public', path.basename(og))), 'files', `og:image ${og}`);
  // Android: same string names in every language, ids used in Java exist in the layouts
  const RES = 'android/app/src/main/res', names = (f) => new Set([...rd(f).matchAll(/<string name="(\w+)"/g)].map((m) => m[1]));
  const base = names(`${RES}/values/strings.xml`);
  for (const l of ['et', 'ru', 'uk']) {
    const n = names(`${RES}/values-${l}/strings.xml`);
    for (const k of base) if (k !== 'app_name') R.check(n.has(k), 'android-strings', `values-${l} lacks ${k}`);
    for (const k of n) R.check(base.has(k), 'android-strings', `values-${l} has ${k}, values doesn't`);
    R.check(!/\p{Extended_Pictographic}/u.test(rd(`${RES}/values-${l}/strings.xml`)), 'emoji', `emoji in values-${l}/strings.xml`);
  }
  const javaDir = 'android/app/src/main/java/ee/oismae/tunniplaan', java = fs.readdirSync(path.join(ROOT, javaDir)).map((f) => rd(`${javaDir}/${f}`)).join('\n');
  const xmlIds = new Set(fs.readdirSync(path.join(ROOT, RES, 'layout')).flatMap((f) => [...rd(`${RES}/layout/${f}`).matchAll(/@\+id\/(\w+)/g)].map((m) => m[1])));
  for (const [, id] of java.matchAll(/R\.id\.(\w+)/g)) R.check(xmlIds.has(id), 'android-ids', `R.id.${id} is in no layout`);
  for (const [, s] of java.matchAll(/R\.string\.(\w+)/g)) R.check(base.has(s), 'android-strings', `R.string.${s} is not defined`);
  for (const [, l] of java.matchAll(/R\.layout\.(\w+)/g)) R.check(fs.existsSync(path.join(ROOT, RES, 'layout', l + '.xml')), 'android-layout', `R.layout.${l}`);
  // the bridge: every TunniplaanApp.x the page calls is a @JavascriptInterface method
  const bridge = new Set([...java.matchAll(/@JavascriptInterface\s+public\s+\w+\s+(\w+)\(/g)].map((m) => m[1]));
  for (const [, m] of SCRIPT.matchAll(/TunniplaanApp\.(\w+)/g)) R.check(bridge.has(m), 'bridge', `page calls TunniplaanApp.${m}, the app has no such method`);
  // payload keys the app reads exist in appPayload()
  const payloadSrc = SCRIPT.slice(SCRIPT.indexOf('function appPayload'), SCRIPT.indexOf('function syncApp'));
  for (const [, k] of rd(`${javaDir}/Schedule.java`).matchAll(/j\.opt\w+\("(\w+)"/g)) R.check(new RegExp(`\\b${k}\\b`).test(payloadSrc), 'bridge', `Schedule.java reads "${k}", appPayload() doesn't send it`);
  // widgets: every AppWidgetProvider is in the manifest with its info (home screen and lock screen), and refreshed with the others
  const manifest = rd('android/app/src/main/AndroidManifest.xml'), widgetsJava = rd(`${javaDir}/Widgets.java`);
  for (const f of fs.readdirSync(path.join(ROOT, javaDir)).filter((x) => /extends AppWidgetProvider/.test(rd(`${javaDir}/${x}`)))) {
    const cls = f.replace('.java', ''), rec = (manifest.split('<receiver').find((x) => x.includes(`android:name=".${cls}"`)) || '');
    const info = (rec.match(/android\.appwidget\.provider"\s+android:resource="@xml\/(\w+)"/) || [])[1];
    R.check(!!info && fs.existsSync(path.join(ROOT, RES, 'xml', info + '.xml')), 'widget', `${cls}: not in the manifest with its widget info`);
    if (info) R.check(/widgetCategory="home_screen\|keyguard"/.test(rd(`${RES}/xml/${info}.xml`)), 'widget', `${cls}: not offered on the lock screen`);
    R.check(new RegExp(`\\b${cls}\\.updateAll\\(`).test(widgetsJava), 'widget', `${cls}: not refreshed by Widgets.updateAll`);
  }

  R.done(`${Object.keys(I.en).length} strings × 4 languages, ${acts.size} actions, ${sprite.size} icons, ${table.length} colour pairs, school data, files, Android resources`);
  if (process.env.VERBOSE) console.log(table.join('\n'));
})().catch((e) => { console.error('FAIL lint (crashed)\n', e); process.exitCode = 1; });
