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
//   output    the print/image sheet: a drawn (non-blank) day and week image, print flow, A4 portrait / landscape PDF
//   perf      on a 4× slower CPU the first lesson is on screen within the budget; page weight budget
//   shots     screenshots of the main screens (light + dark, phone + desktop) for a look in the CI artifacts
//
// PARTS=matrix,a11y… picks parts; LANGS=et,ru picks languages; SHOTS=dir keeps screenshots; FULL=1 = everything.
const fs = require('fs'), path = require('path');
const { build, serve } = require('./lib/site');
const { reporter, badText } = require('./lib/page');
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { console.log('SKIP browser: playwright is not installed (npm i --no-save playwright && npx playwright install chromium)'); process.exit(0); }

const FULL = !!process.env.FULL;
const PARTS = (process.env.PARTS || 'matrix,a11y,contrast,school,offline,faults,print,output,food,perf,shots').split(',');
const LANGS = (process.env.LANGS || (FULL ? 'et,en,ru,uk' : 'et,ru')).split(',');
const SHOTS = process.env.SHOTS || '';
const NOW = '2026-12-01T09:20:00';
const CLS = '-132', TEACHER = '-12'; // 9A and a teacher with a full week in the seed timetable
const VIEWS = ['home', 'day', 'week', 'live', 'staff', 'events', 'bus', 'menu', 'stats', 'meet'];
const SHEETS = { settings: 'actions.settings()', more: 'actions.more()', bells: 'actions.bells()', schoolinfo: 'actions.schoolinfo()', lesson: "actions.lsheet({dataset:{i:'0'}})",
  event: "document.querySelector('[data-act=evnew]') && document.querySelector('[data-act=evnew]').click()", ics: 'actions.ics()', changes: 'actions.changes()', app: 'actions.getapp && actions.getapp()',
  food: "actions.menukind({dataset:{v:'lunch'}}); render(); document.querySelector('.menu li.fd') && document.querySelector('.menu li.fd').click()", help: 'actions.help && actions.help()', courses: "S.sel = { type: 'class', id: '-141' }; actions.courses()", news: 'actions.news()', out: 'actions.print()' };
const APP_INIT = "window.TunniplaanApp={setSchedule(){},setMenu(){},setReminders(){},setBars(){},share(){},version:()=>'1.9',fontScale:()=>1};";
const APP_UA = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 TunniplaanApp/1.9';

const { LAYOUT, A11Y, CONTRAST } = require('./lib/checks');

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

  // ---------- print sheet + images ----------
  // Every kind (day, week, planner, mini, wallpaper, month, year, menu, bells, courses): a drawn preview of the right size that isn't blank,
  // the sheet's layout, and printing: the drawing alone on one A4 page of the right orientation (four mini copies),
  // then back to the page.
  if (PARTS.includes('output')) {
    const KINDS = ['day', 'week', 'plan', 'mini', 'wall', 'month', 'year', 'menu', 'bells', 'courses'];
    const W = { day: 540, week: 1000, plan: 1100, mini: 560, month: 1100, year: 1100, menu: 720, bells: 720, courses: 720 };
    for (const [width, theme, lang] of [[390, 'dark', 'et'], [1280, 'light', 'ru']]) {
      const { ctx, pg, errors } = await open({ width, theme, lang });
      await pg.evaluate(() => { window.print = () => { window.__printed = (window.__printed || 0) + 1; }; });
      for (const [sel, view, only] of [[`class:${CLS}`, 'day'], [`teacher:${TEACHER}`, 'week'], ['class:-141', 'day', ['courses', 'year']]]) { // -141: 12KM, a gymnasium class
        await go(pg, `#${sel}|${view}`);
        const vis = await pg.locator('[data-act=print]:visible').count();
        R.check(vis >= 1, 'output', `${width} ${sel} ${view}: no visible print/image button`);
        await pg.locator('[data-act=print]:visible').first().click(); await pg.waitForTimeout(300);
        R.check(await pg.evaluate((v) => OUT.what === v, view), 'output', `${width} ${sel}: the sheet didn't open on the ${view}`);
        for (const k of only || KINDS) {
          const btn = pg.locator(`#sheet [data-act=outwhat][data-v=${k}]`);
          if (k === 'courses' && !await pg.evaluate(() => !!courseInfo())) { R.check(await btn.count() === 0, 'output', `${width} ${sel}: courses offered without gymnasium courses`); continue; }
          if (!R.check(await btn.count() === 1, 'output', `${width} ${sel}: no "${k}" in the sheet`)) continue;
          await btn.click();
          await pg.waitForFunction(() => document.querySelector('#outprev canvas') || document.querySelector('#outprev .note'), null, { timeout: 10000 }).catch(() => {});
          const shot = await pg.evaluate(() => {
            const c = document.querySelector('#outprev canvas'); if (!c) return null;
            const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data; let ink = 0;
            const bg = [d[0], d[1], d[2]]; // the paper (or the wallpaper's background) is the top-left pixel
            for (let i = 0; i < d.length; i += 4 * 97) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) ink++;
            const sz = wallSize();
            return { w: c.width, h: c.height, ink, sz, buttons: [...document.querySelectorAll('#sheet [data-act]')].map((e) => e.dataset.act) };
          });
          const tag = `${width} ${sel} ${k}`;
          if (!R.check(!!shot, 'output', `${tag}: no preview`)) continue;
          if (k === 'wall') R.check(shot.w === shot.sz.w && shot.h === shot.sz.h, 'output', `${tag}: wallpaper ${shot.w}×${shot.h}, the screen is ${shot.sz.w}×${shot.sz.h}`);
          else R.check(shot.w === W[k] * 2 && shot.h > (k === 'mini' ? 700 : 900), 'output', `${tag}: image ${shot.w}×${shot.h}`);
          R.check(shot.ink > 150, 'output', `${tag}: image looks blank (${shot.ink} inked samples)`);
          R.check(['outimg', 'outwhat', k === 'wall' ? 'outtheme' : 'outmode', ...(k === 'wall' ? [] : ['outprint'])].every((a) => shot.buttons.includes(a)), 'output', `${tag}: buttons ${shot.buttons}`);
          for (const x of await pg.evaluate(LAYOUT)) R.add('output', `${tag} sheet: ${x}`);
          if (k === 'wall') continue;
          // print: the drawing alone, on one page of the right orientation
          const before = await pg.evaluate(() => window.__printed || 0);
          await pg.evaluate(() => actions.outprint());
          await pg.waitForFunction((n) => (window.__printed || 0) > n, before, { timeout: 15000 }).catch(() => {});
          const p = await pg.evaluate(() => ({ cls: document.documentElement.classList.contains('outprint'), imgs: [...document.querySelectorAll('#printout img')].map((i) => i.complete && i.naturalWidth), page: document.querySelector('#pagesize').textContent, printed: window.__printed || 0 }));
          const page = ['day', 'menu', 'bells', 'courses'].includes(k) ? 'portrait' : 'landscape';
          R.check(p.printed > before && p.cls && p.page.includes('A4 ' + page), 'output', `${tag}: print flow ${JSON.stringify(p)}`);
          R.check(p.imgs.length === (k === 'mini' ? 4 : 1) && p.imgs.every((x) => x > 1000), 'output', `${tag}: printed images ${JSON.stringify(p.imgs)}`);
          await pg.emulateMedia({ media: 'print' });
          const pdf = (await pg.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1'), size = /MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf), pages = (pdf.match(/\/Type\s*\/Page[^s]/g) || []).length;
          R.check(size && (page === 'portrait' ? +size[1] < +size[2] : +size[1] > +size[2]), 'output', `${tag}: PDF page ${size ? size[1] + '×' + size[2] : '?'}`);
          R.check(pages === 1, 'output', `${tag}: ${pages} PDF pages`);
          await pg.emulateMedia({ media: 'screen' }); await pg.evaluate(() => window.dispatchEvent(new Event('afterprint'))); await pg.waitForTimeout(1200);
          R.check(await pg.evaluate(() => !document.documentElement.classList.contains('outprint') && !document.querySelector('#printout').innerHTML && !document.querySelector('#modal.open')), 'output', `${tag}: not back after printing`);
          await pg.locator('[data-act=print]:visible').first().click(); await pg.waitForTimeout(150);
          count('print/image sheets');
        }
        await pg.evaluate(() => closeModal());
      }
      flush('output', errors);
      await ctx.close();
    }
  }

  // ---------- the food statistics page (public/toidud-x7q4.html, not linked) ----------
  if (PARTS.includes('food')) {
    for (const [width, height] of [[320, 700], [390, 844], [768, 1024], [1280, 900]]) for (const theme of ['light', 'dark']) for (const lang of LANGS) {
      const ctx = await browser.newContext({ viewport: { width, height }, isMobile: width < 700, hasTouch: width < 700, serviceWorkers: 'block' });
      const pg = await ctx.newPage(), errors = [], tag = `food stats ${width}px ${theme} ${lang}`;
      pg.on('pageerror', (e) => errors.push('page error: ' + e.message));
      pg.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 140)); });
      pg.on('response', (r) => { if (r.url().startsWith(site.url) && r.status() >= 400) errors.push('HTTP ' + r.status() + ' ' + r.url().replace(site.url, '/')); });
      await pg.addInitScript(`localStorage.setItem('oismae.settings',JSON.stringify({lang:'${lang}',theme:'${theme}'}));`);
      await pg.goto(site.url.replace(/\/?$/, '/') + 'toidud-x7q4.html');
      try { await pg.waitForSelector('.row', { timeout: 15000 }); } catch (e) { R.add('food', `${tag}: no dishes shown`); await ctx.close(); continue; }
      const check = async (what) => { for (const x of await pg.evaluate(LAYOUT)) R.add('food', `${tag} ${what}: ${x}`); count('screens'); };
      await check('page');
      if (width === 390 || width === 1280) {
        for (const x of await pg.evaluate(CONTRAST)) R.add('food', `${tag} contrast: ${x}`);
        for (const x of await pg.evaluate(`${A11Y}(${width < 700})`)) R.add('food', `${tag} a11y: ${x}`);
      }
      R.check(await pg.evaluate(() => document.documentElement.lang) === lang && (await pg.$$('.fact')).length >= 5, 'food', `${tag}: language or the facts`);
      await pg.click('.row'); R.check(await pg.$('.det .dates span') !== null && await pg.getAttribute('.row', 'aria-expanded') === 'true', 'food', `${tag}: a dish opens`); await check('a dish open');
      await pg.fill('#q', 'supp'); await pg.waitForTimeout(50);
      R.check((await pg.$$eval('.row', (rs) => rs.length)) > 3 && await pg.evaluate(() => document.activeElement && document.activeElement.id === 'q'), 'food', `${tag}: search keeps the field and finds soups`);
      await pg.selectOption('#sort', 'last'); await pg.click('[data-set="role"][data-v="all"]'); await pg.click('[data-set="kind"][data-v="a"]'); await check('after-school, everything');
      await pg.fill('#q', 'zzzz'); R.check(await pg.$('.rows .empty') !== null, 'food', `${tag}: nothing found`);
      for (const e of errors) R.add('food', `${tag}: ${e}`);
      await ctx.close();
    }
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
    R.check(html < 480, 'perf', `index.html is ${html.toFixed(0)} KB (budget 480 KB)`); // 420 until the print sheet's kinds and the built-in QR code (it replaced a script from a CDN), 450 until year/bells/courses/menu-by-day; ~140 KB gzipped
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
