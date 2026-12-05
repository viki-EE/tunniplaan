'use strict';
process.env.TZ = 'Europe/Tallinn';
// The real page in a real browser (Chromium via Playwright), served like GitHub Pages serves it.
//
//   matrix    every view and every sheet × widths 280–1920 × interface scale 100/130/160 × light/dark ×
//             languages (LANGS) × website/app: nothing sticks out sideways, no text cut off without "…",
//             no page errors, no failed requests
//   a11y      every control has a name, images have alt text, ids are unique, touch targets ≥ 24 px on phones,
//             the keyboard reaches everything with a visible focus ring, Esc closes sheets, <html lang> follows
//   contrast  WCAG contrast of every piece of text as rendered (light, dark, black), 4.5:1 (3:1 for large text)
//   school    every class, teacher and room of the real timetable on a phone: no overflow, no undefined/NaN
//   offline   the service worker: after one visit the site opens with the network off and says it's offline
//   faults    timetable/menu/weather requests failing or slow: a clear message, never a blank or broken page
//   print     the day and week views print on A4 without anything cut off
//   perf      on a 4× slower CPU the first lesson is on screen within the budget; page weight budget
//   shots     screenshots of the main screens (light + dark, phone + desktop) for a look in the CI artifacts
//
// PARTS=matrix,a11y… picks parts; LANGS=et,ru picks languages; SHOTS=dir keeps screenshots; FULL=1 = everything.
const fs = require('fs'), path = require('path');
const { build, serve } = require('./lib/site');
const { reporter, badText } = require('./lib/page');
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { console.log('SKIP browser: playwright is not installed (npm i --no-save playwright && npx playwright install chromium)'); process.exit(0); }

const FULL = !!process.env.FULL;
const PARTS = (process.env.PARTS || 'matrix,a11y,contrast,school,offline,faults,print,perf,shots').split(',');
const LANGS = (process.env.LANGS || (FULL ? 'et,en,ru,uk' : 'et,ru')).split(',');
const SHOTS = process.env.SHOTS || '';
const NOW = '2026-12-01T09:20:00';
const CLS = '-132', TEACHER = '-12'; // 9A and a teacher with a full week in the seed timetable
const VIEWS = ['home', 'day', 'week', 'live', 'staff', 'events', 'bus', 'menu', 'stats', 'meet'];
const SHEETS = { settings: 'actions.settings()', more: 'actions.more()', bells: 'actions.bells()', schoolinfo: 'actions.schoolinfo()', lesson: "actions.lsheet({dataset:{i:'0'}})",
  event: "document.querySelector('[data-act=evnew]') && document.querySelector('[data-act=evnew]').click()", ics: 'actions.ics()', changes: 'actions.changes()', app: 'actions.getapp && actions.getapp()',
  food: "actions.menukind({dataset:{v:'lunch'}}); render(); document.querySelector('.menu li.fd') && document.querySelector('.menu li.fd').click()", help: 'actions.help && actions.help()', courses: "S.sel = { type: 'class', id: '-141' }; actions.courses()", news: 'actions.news()' };
const APP_INIT = "window.TunniplaanApp={setSchedule(){},setMenu(){},setReminders(){},setBars(){},share(){},version:()=>'1.9',fontScale:()=>1};";
const APP_UA = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 TunniplaanApp/1.9';

// ---------- in-page checks ----------
const LAYOUT = `(() => {
  const out = [], W = innerWidth, name = (e) => (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase());
  const skip = (e) => e.closest('.gridwrap,.days,.seg,.mine,.favs,.depgrid,.results,.stt,.stripw,.strip,[aria-hidden=true]');
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || (cs.position === 'fixed' && !e.closest('.sheet,.bnav,.top'))) continue;
    if (skip(e)) continue;
    if (r.right > W + 1 || r.left < -1) { out.push('sticks out: ' + name(e) + ' ' + Math.round(r.left) + '…' + Math.round(r.right) + ' of ' + W); continue; }
    if (!e.children.length && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(cs.overflow + cs.overflowX) && cs.textOverflow !== 'ellipsis' && cs.webkitLineClamp === 'none')
      out.push('text cut: ' + name(e) + ' "' + e.textContent.trim().slice(0, 30) + '"');
  }
  if (document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + W);
  const txt = document.body.innerText; const m = txt.match(/.{0,30}(\\bundefined\\b|\\bNaN\\b|\\[object |\\{[a-z_]+\\}).{0,20}/);
  if (m) out.push('text: …' + m[0] + '…');
  return [...new Set(out)].slice(0, 8);
})()`;

const A11Y = `((phone) => {
  const out = [], vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[aria-hidden=true],[hidden],[inert]'); };
  const label = (e) => {
    const by = e.getAttribute('aria-labelledby'); if (by) return by.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
    if (e.getAttribute('aria-label')) return e.getAttribute('aria-label').trim();
    if (e.labels && e.labels.length) return [...e.labels].map((l) => l.textContent).join(' ').trim();
    const t = (e.innerText || e.textContent || '').trim(); if (t) return t;
    const img = e.querySelector('img[alt]'); if (img && img.alt.trim()) return img.alt.trim();
    return (e.getAttribute('title') || e.getAttribute('placeholder') || '').trim();
  };
  const what = (e) => e.tagName.toLowerCase() + (e.dataset.act ? '[act=' + e.dataset.act + ']' : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '');
  for (const e of document.querySelectorAll('button, a[href], [role=button], [role=switch], [role=tab], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')) {
    if (!vis(e)) continue;
    if (!label(e)) out.push('no name: ' + what(e) + ' ' + e.outerHTML.slice(0, 80));
    if (phone && !e.closest('p, .note, .lk-inline, small') && !(e.tagName === 'A' && e.classList.contains('lk') && e.closest('.meta, .sub, .kj, .who, .gr, .gm, td'))) {
      const r = e.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) out.push('small target: ' + what(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ' "' + label(e).slice(0, 20) + '"');
    }
  }
  for (const i of document.querySelectorAll('img')) if (vis(i) && !i.hasAttribute('alt')) out.push('img without alt: ' + i.src.slice(-30));
  const ids = new Map(); for (const e of document.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push('duplicate id: #' + id + ' ×' + n);
  for (const e of document.querySelectorAll('[aria-pressed],[aria-checked]')) { const v = e.getAttribute('aria-pressed') || e.getAttribute('aria-checked'); if (!/^(true|false|mixed)$/.test(v)) out.push('bad aria state: ' + what(e) + ' ' + v); }
  return [...new Set(out)].slice(0, 12);
})`;

const CONTRAST = `(() => {
  const out = [];
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  // the colour behind an element: walk up, blending translucent backgrounds; give up on images/gradients
  const bgOf = (e) => { const stack = []; for (let x = e; x; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.backgroundImage !== 'none') return null; const c = parse(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } }
    let c = [255, 255, 255, 1]; const root = parse(getComputedStyle(document.documentElement).backgroundColor); if (root && root[3] >= 1) c = root;
    for (let i = stack.length - 1; i >= 0; i--) c = blend(stack[i], c); return c; };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement; if (!e || !n.textContent.trim() || seen.has(e)) continue; seen.add(e);
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight * 3) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || e.closest('[aria-hidden=true],svg,.skel,option')) continue;
    // deliberately dimmed things (past lessons, disabled controls) are exempt, like WCAG's "inactive" components
    let dim = false; for (let x = e; x; x = x.parentElement) { if (parseFloat(getComputedStyle(x).opacity) < 1 || x.disabled || x.getAttribute('aria-disabled') === 'true' || (x.classList && (x.classList.contains('done') || x.classList.contains('past')))) { dim = true; break; } }
    if (dim) continue;
    const fg = parse(cs.color), bg = bgOf(e); if (!fg || !bg) continue;
    const c = blend(fg, bg), L1 = lum(c), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.01) out.push(ratio.toFixed(2) + ':1 ' + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' "' + n.textContent.trim().slice(0, 24) + '" ' + cs.color + ' on rgb(' + bg.slice(0, 3).map(Math.round).join(',') + ')');
  }
  return [...new Set(out)].slice(0, 10);
})()`;

(async () => {
  const t0 = Date.now(), dir = build(), site = await serve(dir), browser = await chromium.launch();
  const R = reporter('browser'), stats = {};
  const count = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
  const go = (pg, hash) => pg.evaluate((h) => { location.hash = h; readHash(); render(); scrollTo(0, 0); }, hash);
  async function open({ width = 390, height = 800, app = false, lang = 'et', theme = 'light', scale = 100, init = '', mobile = width < 700 } = {}) {
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, userAgent: app ? APP_UA : undefined, serviceWorkers: 'block' });
    const pg = await ctx.newPage(), errors = [];
    pg.on('pageerror', (e) => errors.push('page error: ' + e.message));
    pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_INTERNET_DISCONNECTED|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 140)); });
    pg.on('requestfailed', (r) => { if (r.url().startsWith(site.url)) errors.push('request failed: ' + r.url().replace(site.url, '/')); });
    pg.on('response', (r) => { if (r.url().startsWith(site.url) && r.status() >= 400 && !/\/api\/|weather|events/.test(r.url())) errors.push('HTTP ' + r.status() + ' ' + r.url().replace(site.url, '/')); });
    await pg.addInitScript(`localStorage.setItem('oismae.onboarded','true');localStorage.setItem('oismae.settings',JSON.stringify({lang:'${lang}',theme:'${theme}',scale:${scale}}));window.__NOW='${NOW}';${app ? APP_INIT : ''}${init}`);
    await pg.goto(site.url + `#class:${CLS}|day`);
    await pg.waitForFunction(() => typeof DATA !== 'undefined' && DATA && document.querySelector('#view').children.length > 0, null, { timeout: 15000 });
    return { ctx, pg, errors };
  }
  const flush = (where, errors) => { for (const e of errors.splice(0)) R.add('errors', `${where}: ${e}`); };

  // ---------- matrix ----------
  if (PARTS.includes('matrix')) {
    const widths = FULL ? [280, 320, 360, 390, 412, 600, 768, 1024, 1280, 1920] : [320, 390, 768, 1280];
    const scales = FULL ? [100, 130, 160] : [100, 160];
    for (const app of [false, true]) for (const theme of app ? ['dark'] : ['light', 'dark']) for (const lang of LANGS) {
      const { ctx, pg, errors } = await open({ width: widths[0], app, lang, theme });
      await pg.evaluate(() => { S.favs = [{ type: 'class', id: '-132' }, { type: 'teacher', id: '-12' }]; S.settings.notify = true; S.settings.allergens = ['G']; });
      for (const w of widths) {
        if (app && w > 800) continue;
        await pg.setViewportSize({ width: w, height: w > 600 ? 900 : 780 });
        for (const sc of scales) {
          await pg.evaluate((s) => { closeModal(); setScale(s); }, sc);
          for (const sel of [`class:${CLS}`, `teacher:${TEACHER}`]) for (const v of VIEWS) {
            await go(pg, `#${sel}|${v}`); await pg.waitForTimeout(25);
            const o = await pg.evaluate(LAYOUT); count('screens');
            for (const x of o) R.add('layout', `${app ? 'app ' : ''}${theme} ${lang} ${w}px ${sc}% ${sel} ${v}: ${x}`);
          }
          await go(pg, `#class:${CLS}|events`);
          for (const [k, code] of Object.entries(SHEETS)) {
            try { await pg.evaluate(`closeModal(); ${code}`); } catch (e) { R.add('sheet', `${k}: ${e.message.split('\n')[0]}`); continue; }
            await pg.waitForTimeout(40);
            const o = await pg.evaluate(LAYOUT); count('screens');
            for (const x of o) R.add('layout', `${app ? 'app ' : ''}${theme} ${lang} ${w}px ${sc}% sheet ${k}: ${x}`);
          }
          await pg.evaluate('closeModal()');
        }
      }
      flush(`matrix ${lang} ${theme}${app ? ' app' : ''}`, errors);
      await ctx.close();
    }
  }

  // ---------- accessibility ----------
  if (PARTS.includes('a11y')) {
    for (const [width, phone] of [[390, true], [1280, false]]) for (const lang of LANGS.slice(0, 2)) {
      const { ctx, pg, errors } = await open({ width, lang, mobile: phone });
      R.check(await pg.evaluate(() => document.documentElement.lang) === lang, 'a11y', `<html lang> is not "${lang}"`);
      for (const sel of [`class:${CLS}`, `teacher:${TEACHER}`]) for (const v of VIEWS) {
        await go(pg, `#${sel}|${v}`); await pg.waitForTimeout(25);
        for (const x of await pg.evaluate(`${A11Y}(${phone})`)) R.add('a11y', `${width}px ${lang} ${sel} ${v}: ${x}`);
        count('a11y screens');
      }
      for (const [k, code] of Object.entries(SHEETS)) {
        await pg.evaluate(`closeModal(); ${code}`); await pg.waitForTimeout(40);
        for (const x of await pg.evaluate(`${A11Y}(${phone})`)) R.add('a11y', `${width}px ${lang} sheet ${k}: ${x}`);
        count('a11y screens');
        // Esc closes a sheet and focus doesn't get lost
        if (await pg.evaluate(() => document.querySelector('#modal').classList.contains('open'))) {
          await pg.keyboard.press('Escape'); await pg.waitForTimeout(30);
          R.check(!(await pg.evaluate(() => document.querySelector('#modal').classList.contains('open'))), 'keyboard', `${width}px sheet ${k}: Esc doesn't close it`);
        }
      }
      if (!phone) {
        // Tab through the day view: every stop is visible, has a focus ring, and Tab never gets stuck
        await go(pg, `#class:${CLS}|day`); await pg.evaluate(() => document.activeElement && document.activeElement.blur());
        const stops = [];
        for (let i = 0; i < 80; i++) {
          await pg.keyboard.press('Tab');
          const f = await pg.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e), r = e.getBoundingClientRect();
            return { id: e.outerHTML.slice(0, 70), ring: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none' || e.matches('input,select,textarea'), vis: r.width > 0 && r.height > 0 }; });
          if (!f) continue; stops.push(f.id);
          R.check(f.ring, 'keyboard', `${lang}: no focus ring on ${f.id}`);
          R.check(f.vis, 'keyboard', `${lang}: focus on something invisible ${f.id}`);
        }
        R.check(new Set(stops).size > 15, 'keyboard', `${lang}: Tab only reaches ${new Set(stops).size} things`);
        count('tab stops', stops.length);
        // keyboard shortcuts from the help sheet
        await pg.keyboard.press('/'); R.check(await pg.evaluate(() => document.activeElement && document.activeElement.id === 'q'), 'keyboard', '"/" doesn\'t focus search');
        await pg.keyboard.press('Escape');
        // the owl opens the home page; H too; a card on it opens that timetable
        await go(pg, `#class:${CLS}|week`); await pg.click('a.brand'); await pg.waitForTimeout(50);
        R.check(await pg.evaluate(() => S.view === 'home' && /\|home$/.test(location.hash) && !!document.querySelector('.home .ruler')), 'home', 'clicking the logo doesn\'t open the home page');
        await go(pg, `#class:${CLS}|day`); await pg.evaluate(() => document.activeElement && document.activeElement.blur()); await pg.keyboard.press('h'); await pg.waitForTimeout(50);
        R.check(await pg.evaluate(() => S.view === 'home'), 'home', '"H" doesn\'t open the home page');
        await pg.click('.hcard[data-act=homego]'); await pg.waitForTimeout(50);
        R.check(await pg.evaluate(() => S.view === 'day'), 'home', 'a card on the home page doesn\'t open the timetable');
      }
      flush(`a11y ${width} ${lang}`, errors);
      await ctx.close();
    }
  }

  // ---------- rendered contrast ----------
  if (PARTS.includes('contrast')) {
    for (const theme of ['light', 'dark', 'black']) for (const width of [390, 1280]) {
      const { ctx, pg, errors } = await open({ width, theme, lang: LANGS[0] });
      await pg.evaluate(() => { S.settings.allergens = ['G']; });
      for (const sel of [`class:${CLS}`, `teacher:${TEACHER}`]) for (const v of VIEWS) {
        await go(pg, `#${sel}|${v}`); await pg.waitForTimeout(25);
        for (const x of await pg.evaluate(CONTRAST)) R.add('contrast', `${theme} ${width}px ${sel} ${v}: ${x}`);
        count('contrast screens');
      }
      for (const [k, code] of Object.entries(SHEETS)) {
        await pg.evaluate(`closeModal(); ${code}`); await pg.waitForTimeout(40);
        for (const x of await pg.evaluate(CONTRAST)) R.add('contrast', `${theme} ${width}px sheet ${k}: ${x}`);
        count('contrast screens');
      }
      flush(`contrast ${theme}`, errors);
      await ctx.close();
    }
  }

  // ---------- the whole school on a phone ----------
  if (PARTS.includes('school')) {
    const { ctx, pg, errors } = await open({ width: 360 });
    const ents = await pg.evaluate(() => [...DATA.classes.map((x) => 'class:' + x.id), ...DATA.teachers.map((x) => 'teacher:' + x.id), ...DATA.rooms.map((x) => 'room:' + x.id)]);
    for (const e of ents) for (const v of FULL ? ['day', 'week', 'stats'] : ['day']) {
      await go(pg, `#${e}|${v}`);
      for (const x of await pg.evaluate(LAYOUT)) R.add('school', `${e} ${v}: ${x}`);
      count('school screens');
    }
    flush('school', errors);
    await ctx.close();
  }

  // ---------- offline (service worker) ----------
  if (PARTS.includes('offline')) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'allow' });
    const pg = await ctx.newPage(); const errors = []; pg.on('pageerror', (e) => errors.push(e.message));
    await pg.addInitScript(`localStorage.setItem('oismae.onboarded','true');window.__NOW='${NOW}';`);
    await pg.goto(site.url + `#class:${CLS}|day`);
    await pg.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
    await pg.reload(); await pg.waitForFunction(() => typeof DATA !== 'undefined' && DATA, null, { timeout: 15000 });
    await pg.waitForTimeout(500);
    const controlled = await pg.evaluate(() => !!(navigator.serviceWorker && navigator.serviceWorker.controller));
    R.check(controlled, 'offline', 'the service worker never took control');
    await ctx.setOffline(true);
    await pg.reload().catch((e) => R.add('offline', 'reload offline failed: ' + e.message));
    const ok = await pg.waitForFunction(() => typeof DATA !== 'undefined' && DATA && document.querySelectorAll('.lesson').length > 0, null, { timeout: 15000 }).then(() => true, () => false);
    R.check(ok, 'offline', 'with the network off the timetable doesn\'t open from the cache');
    if (ok) R.check(await pg.evaluate(() => document.querySelector('#banner').textContent.trim().length > 0), 'offline', 'no "offline" notice');
    for (const e of errors) R.add('offline', e);
    count('offline checks', 3);
    await ctx.close();
  }

  // ---------- things going wrong ----------
  if (PARTS.includes('faults')) {
    const cases = [['timetable missing', '**/data/timetable.json', 404], ['timetable is garbage', '**/data/timetable.json', 'garbage'], ['menu missing', '**/data/menu.json', 404], ['menu is garbage', '**/data/menu.json', 'garbage'],
      ['changes missing', '**/data/changes.json', 404], ['meta missing', '**/data/meta.json', 404], ['weather down', '**/api.open-meteo.com/**', 'abort'], ['everything slow', '**/data/*.json', 'slow']];
    for (const [name, pattern, how] of cases) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, serviceWorkers: 'block' });
      const pg = await ctx.newPage(), errors = []; pg.on('pageerror', (e) => errors.push(e.message));
      await pg.route(pattern, async (route) => {
        if (how === 404) return route.fulfill({ status: 404, body: 'not found' });
        if (how === 'garbage') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"lessons": [1, 2, "x"], "periods": null' });
        if (how === 'abort') return route.abort();
        await new Promise((r) => setTimeout(r, 2500)); return route.continue();
      });
      await pg.addInitScript(`localStorage.setItem('oismae.onboarded','true');window.__NOW='${NOW}';`);
      await pg.goto(site.url + `#class:${CLS}|day`);
      await pg.waitForTimeout(how === 'slow' ? 600 : 1500);
      if (how === 'slow') R.check(await pg.evaluate(() => document.querySelectorAll('#app .skel').length > 0 || !!document.querySelector('#view')), 'faults', `${name}: blank page while loading (no skeleton)`);
      await pg.waitForTimeout(how === 'slow' ? 3500 : 0);
      for (const v of ['day', 'menu', 'events']) {
        await pg.evaluate((v) => { try { S.view = v; render(); } catch (e) { window.__err = e.message; } }, v).catch(() => {});
        await pg.waitForTimeout(300);
        const txt = await pg.evaluate(() => document.body.innerText);
        R.check(txt.trim().length > 40, 'faults', `${name} ${v}: page is (almost) empty`);
        const b = badText(txt); R.check(!b, 'faults', `${name} ${v}: …${b}…`);
      }
      for (const e of errors) R.add('faults', `${name}: page error ${e}`);
      count('fault cases');
      await ctx.close();
    }
  }

  // ---------- print ----------
  if (PARTS.includes('print')) {
    const { ctx, pg, errors } = await open({ width: 1280 });
    await pg.emulateMedia({ media: 'print' });
    for (const v of ['day', 'week']) for (const sel of [`class:${CLS}`, `teacher:${TEACHER}`]) {
      await go(pg, `#${sel}|${v}`); await pg.setViewportSize({ width: 794, height: 1123 }); await pg.waitForTimeout(50); // A4 at 96 dpi
      for (const x of await pg.evaluate(LAYOUT)) R.add('print', `${sel} ${v}: ${x}`);
      const pdf = await pg.pdf({ format: 'A4', printBackground: true });
      R.check(pdf.length > 5000, 'print', `${sel} ${v}: empty PDF`);
      count('printed pages');
    }
    flush('print', errors);
    await ctx.close();
  }

  // ---------- performance ----------
  if (PARTS.includes('perf')) {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, isMobile: true, serviceWorkers: 'block' });
    const pg = await ctx.newPage(), cdp = await ctx.newCDPSession(pg);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1.6e6 / 8 * 10, uploadThroughput: 750e3 / 8 * 10 }); // ~fast 4G
    let bytes = 0; pg.on('response', async (r) => { try { if (r.url().startsWith(site.url)) bytes += (await r.body()).length; } catch (_) {} });
    await pg.addInitScript(`localStorage.setItem('oismae.onboarded','true');window.__NOW='${NOW}';`);
    const tStart = Date.now();
    await pg.goto(site.url + `#class:${CLS}|day`);
    await pg.waitForSelector('.lesson', { timeout: 20000 });
    const ms = Date.now() - tStart;
    const BUDGET_MS = +process.env.PERF_MS || 4000, BUDGET_KB = 1400;
    R.check(ms < BUDGET_MS, 'perf', `first lesson on screen after ${ms} ms on a 4× slower CPU (budget ${BUDGET_MS} ms)`);
    await pg.waitForTimeout(800);
    R.check(bytes / 1024 < BUDGET_KB, 'perf', `first visit downloads ${(bytes / 1024).toFixed(0)} KB (budget ${BUDGET_KB} KB)`);
    const html = fs.statSync(path.join(dir, 'index.html')).size / 1024;
    R.check(html < 420, 'perf', `index.html is ${html.toFixed(0)} KB (budget 420 KB)`);
    // switching views is instant even on the slow CPU
    const sw = await pg.evaluate(() => { const t = performance.now(); for (const v of ['week', 'day', 'stats', 'meet', 'day']) { S.view = v; render(); } return performance.now() - t; });
    R.check(sw < 1500, 'perf', `5 view switches take ${sw.toFixed(0)} ms on a 4× slower CPU`);
    stats['first lesson ms'] = ms; stats['first visit KB'] = Math.round(bytes / 1024);
    await ctx.close();
  }

  // ---------- screenshots ----------
  if (PARTS.includes('shots') && SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    const list = [];
    for (const [width, height] of [[390, 844], [1280, 900]]) for (const theme of ['light', 'dark']) {
      const { ctx, pg } = await open({ width, height, theme, lang: 'et' });
      await pg.evaluate(() => { S.settings.allergens = ['G']; });
      const shot = async (name) => { const f = `${width}-${theme}-${name}.png`; await pg.screenshot({ path: path.join(SHOTS, f), fullPage: width > 600 }); list.push(f); };
      for (const v of VIEWS) { await go(pg, `#class:${CLS}|${v}`); await pg.waitForTimeout(150); await shot(v); }
      await go(pg, `#teacher:${TEACHER}|day`); await pg.waitForTimeout(100); await shot('teacher-day');
      for (const k of ['settings', 'more', 'schoolinfo', 'lesson', 'food']) { await pg.evaluate(`closeModal(); ${SHEETS[k]}`); await pg.waitForTimeout(300); await shot('sheet-' + k); }
      await ctx.close();
    }
    fs.writeFileSync(path.join(SHOTS, 'index.html'), `<!doctype html><meta charset="utf-8"><title>Tunniplaan screenshots</title><style>body{font:14px system-ui;margin:20px;background:#eee}figure{display:inline-block;margin:8px;vertical-align:top}img{max-width:420px;border:1px solid #ccc;background:#fff}</style>` + list.map((f) => `<figure><img src="${f}" loading="lazy"><figcaption>${f}</figcaption></figure>`).join(''));
    count('screenshots', list.length);
  }

  await browser.close(); await site.close(); fs.rmSync(dir, { recursive: true, force: true });
  R.done(`${Object.entries(stats).map(([k, v]) => `${v} ${k}`).join(', ')} (${PARTS.join(', ')}; ${LANGS.join('/')}), ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  process.exit();
})().catch((e) => { console.error('FAIL browser (crashed)\n', e); process.exit(1); });
