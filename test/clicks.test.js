'use strict';
process.env.TZ = 'Europe/Tallinn';
// Click everything: a simulated visitor on the built site in a real browser (Chromium via Playwright).
//
//   crawl   from every view (class + teacher) it presses every button, link, switch, tab and field it can see,
//           follows each press that opens something new (a sheet, a sheet inside a sheet…) and presses everything
//           there too, replaying the path to get back
//   walk    then it wanders at random (seeded) for STEPS presses: buttons, Esc, typing into fields, back
//
// After every press: no page errors or failed requests, no broken icons (<use> without its symbol) or images,
// no undefined/NaN/{placeholder}/raw i18n keys on screen, no http:, javascript: or malformed tel:/mailto: links,
// no heading with nothing under it, no empty card, nothing sticking out sideways, a sheet that opens has a
// close button, the control wasn't covered by something else, and the press changed something.
// At the end every action the page defines must have been reached by some press.
//
// STEPS=n random presses per setup (default 300, FULL=1 2000), SEED=n, ONLY=0,2 picks setups (FULL=1 adds a 320 px
// and a tablet setup), CRAWL=0 skips the crawl (random walk only), SHOTS=dir keeps a screenshot of every distinct
// screen reached, PROGRESS=1 prints where it is.
const fs = require('fs'), path = require('path');
const { build, serve } = require('./lib/site');
const { reporter, rng, BAD_TEXT } = require('./lib/page');
const { LAYOUT } = require('./lib/checks');
let chromium; try { ({ chromium } = require('playwright')); } catch (_) { console.log('SKIP clicks: playwright is not installed (npm i --no-save playwright && npx playwright install chromium)'); process.exit(0); }

const FULL = !!process.env.FULL;
const STEPS = +process.env.STEPS || (FULL ? 2000 : 300);
const SEED = +process.env.SEED || Number(new Date().toISOString().slice(0, 10).replace(/-/g, ''));
const SHOTS = process.env.SHOTS || '';
const CRAWL = process.env.CRAWL !== '0'; // CRAWL=0: only the random walk
const NOW = '2026-12-01T09:20:00';
const CLS = '-132', TEACHER = '-12', GYM = '-141'; // 9A, a teacher with a full week, a gymnasium class (courses)
const VIEWS = ['home', 'day', 'week', 'live', 'staff', 'events', 'bus', 'menu', 'stats', 'meet'];
const SETUPS = [
  { name: 'phone et light', width: 390, height: 800, lang: 'et', theme: 'light' },
  { name: 'desktop en dark', width: 1280, height: 900, lang: 'en', theme: 'dark', store: { home: { label: 'Õismäe tee 12', lat: 59.413, lon: 24.646 } } }, // has a home address
  { name: 'app ru dark', width: 390, height: 780, lang: 'ru', theme: 'dark', app: true },
  ...(FULL ? [{ name: 'small uk light', width: 320, height: 640, lang: 'uk', theme: 'light' }, { name: 'tablet et dark 130%', width: 768, height: 1000, lang: 'et', theme: 'dark', scale: 130 }] : []),
].filter((_, i) => !process.env.ONLY || process.env.ONLY.split(',').includes(String(i)));
// a returning visitor has two own events: a test this week and one that's done
const OWN_EVENTS = [{ id: 'sim1', title: 'Kontrolltöö', type: 'test', date: '2026-12-03', end: '', time: '10:00', target: { type: 'class', id: '-132' }, note: 'Peatükk 4', done: false, remind: false, updatedAt: 1 },
  { id: 'sim2', title: 'Referaat', type: 'hw', date: '2026-11-20', end: '', time: '', target: null, note: '', done: true, remind: false, updatedAt: 1 }];
// a shared event link (#ev=…) as another visitor would open it
const EV_LINK = '#ev=' + Buffer.from(JSON.stringify({ t: 'Matkapäev', y: 'trip', d: '2026-12-10', e: '', h: '09:00', n: 'Kaasa võileivad', g: 'class:-132' })).toString('base64url');
// the app's bridge; print and the lock screen answer the way the app does (outBack when the print dialog closes, outWallDone)
const APP_INIT = "window.TunniplaanApp={setSchedule(){},setMenu(){},setReminders(){},setBars(){},share(){window.__did='share'},shareImage(){window.__did='share'},print(){window.__did='print';setTimeout(()=>window.outBack&&outBack(),30)},setWallpaper(){window.__did='wall';setTimeout(()=>window.outWallDone&&outWallDone(true),30)},version:()=>'2.0',fontScale:()=>1};";
const APP_UA = 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 TunniplaanApp/1.9';
// Things a real browser would do outside the page (print dialog, share sheet, clipboard) are recorded instead.
const STUBS = `window.__did='';window.print=()=>{window.__did='print';setTimeout(()=>dispatchEvent(new Event('afterprint')),0)};
  try{Object.defineProperty(navigator,'share',{value:async()=>{window.__did='share'},configurable:true})}catch(e){}
  try{Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{window.__did='copy'}},configurable:true})}catch(e){}`;

// ---------- in-page helpers ----------
const SIM = `window.__sim = (() => {
  const BAD = ${BAD_TEXT};
  const SEL = '[data-act],[data-set],[data-go],a[href],button,[role=button],[role=tab],[role=switch],select,input:not([type=hidden]),textarea,summary';
  const hash = (s) => { let x = 7; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) | 0; return x; };
  const modal = () => document.querySelector('#modal').classList.contains('open');
  const focus = () => document.querySelector('#focus').classList.contains('open');
  const vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[aria-hidden=true],[hidden],[inert]'); };
  const sheetName = () => { const h = document.querySelector('#sheet h3, #sheet h2'); return h ? h.textContent.trim().slice(0, 30) : 'sheet'; };
  const where = (e) => e.tagName.toLowerCase() + (e.dataset && e.dataset.act ? '[act=' + e.dataset.act + ']' : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\\s+/)[0] : '') + (e.id ? '#' + e.id : '');
  const sig = (e) => {
    const d = Object.entries(e.dataset || {}).filter(([k]) => k !== 'sim').sort().map(([k, v]) => k + '=' + v).join(',');
    const href = e.getAttribute('href') || '';
    return [e.tagName.toLowerCase(), d, /^https?:/.test(href) ? 'ext' : href, e.type || '', e.getAttribute('aria-label') || '', (e.innerText || e.value || '').trim().replace(/\\s+/g, ' ').slice(0, 40)].join('|');
  };
  const kind = (e) => {
    const href = e.getAttribute('href') || '';
    if (e.tagName === 'A' && !e.dataset.act && /^(https?:|webcal:|tel:|mailto:|data:|blob:)/.test(href)) return 'link';
    if (e.tagName === 'SELECT') return 'select';
    if ((e.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|range|color|file)$/.test(e.type)) || e.tagName === 'TEXTAREA') return 'field';
    return 'click';
  };
  // a plain part of a bigger control (an icon button's label…) isn't pressed on its own; a button with its own
  // action inside a clickable card (an event's "done" tick) is
  const OWN = '[data-act],[data-set],[data-go],a[href],input,select,textarea';
  const inner = (e) => !!(e.parentElement && e.parentElement.closest(SEL)) && !e.matches(OWN);
  const layer = () => focus() ? document.querySelector('#focus') : modal() ? document.querySelector('#modal') : document.body;
  function list() {
    const root = layer(), out = [], seen = new Map(), K = kinds();
    for (const e of root.querySelectorAll(SEL)) {
      if (!vis(e) || e.disabled || e.getAttribute('aria-disabled') === 'true') continue;
      if (inner(e)) continue;
      const s = sig(e), n = seen.get(s) || 0; seen.set(s, n + 1);
      // where a control "lives" for de-duplication: sheets of the same kind (every lesson's sheet) count as one
      const zone = focus() ? 'focus' : modal() ? 'sheet{' + K + '}' : e.closest('.top, #bnav, header') ? 'chrome' : 'view:' + S.view;
      const place = focus() ? 'focus' : modal() ? 'sheet "' + sheetName() + '"' : zone;
      out.push({ sig: s, n, zone, place, kind: kind(e), what: where(e), current: e.matches('[aria-current]:not([aria-current=false]),[aria-pressed=true],[aria-selected=true],[aria-checked=true],.on,.active,.sel') });
    }
    return out;
  }
  function mark(s, n) {
    for (const e of document.querySelectorAll('[data-sim]')) e.removeAttribute('data-sim');
    let i = 0;
    for (const e of layer().querySelectorAll(SEL)) {
      if (!vis(e) || inner(e)) continue;
      if (sig(e) === s && i++ === n) { e.setAttribute('data-sim', '1'); e.scrollIntoView({ block: 'center' }); return true; }
    }
    return false;
  }
  function state() { return S.view + (focus() ? ' / focus' : modal() ? ' / ' + sheetName() : ''); }
  // which kinds of controls are on screen: a press that brings new kinds (search results, an edit form) is a new place
  function kinds() { return [...new Set([...layer().querySelectorAll('[data-act]')].filter(vis).map((e) => e.dataset.act))].sort().join(','); }
  function print() {
    return [location.hash, S.view, modal(), focus(), hash(document.querySelector('#sheet').innerHTML), hash(document.querySelector('#app').innerHTML),
      hash((document.querySelector('header') || document.body).innerHTML.length + ''), JSON.stringify(S.settings), JSON.stringify(S.favs || []),
      document.querySelector('#toast').className + document.querySelector('#toast').textContent, Math.round(scrollY), (document.activeElement || {}).id || '',
      window.__did, document.documentElement.dataset.theme || '', document.documentElement.lang, hash(document.body.innerHTML.replace(/ data-sim="1"/g, ''))].join('§');
  }
  function acts() { const a = window.__acts || {}; window.__acts = {}; return a; }
  function install() {
    if (window.__wrapped) return; window.__wrapped = true; window.__acts = {}; window.__S0 = JSON.stringify(S);
    for (const k of Object.keys(actions)) { const f = actions[k]; actions[k] = function () { window.__acts[k] = (window.__acts[k] || 0) + 1; return f.apply(this, arguments); }; }
    return Object.keys(actions);
  }
  function check() {
    const out = [], root = layer();
    for (const u of document.querySelectorAll('use')) { const h = u.getAttribute('href') || u.getAttribute('xlink:href') || ''; if (!/^#/.test(h) || !document.getElementById(h.slice(1))) out.push('broken icon ' + h + ' in ' + where(u.closest('svg').parentElement)); }
    for (const i of document.images) if (i.complete && !i.naturalWidth && vis(i)) out.push('broken image ' + i.src.slice(-60));
    const keys = new Set(Object.keys(I18N.en).filter((k) => k.includes('_')));
    const txt = (modal() ? document.querySelector('#sheet') : document.querySelector('#app') || document.body).innerText;
    const m = txt.match(BAD); if (m) out.push('text "…' + txt.slice(Math.max(0, m.index - 25), m.index + 25).replace(/\\s+/g, ' ') + '…"');
    for (const w of txt.match(/\\b[a-z]{1,8}_[a-z0-9_]{1,24}\\b/g) || []) if (keys.has(w)) out.push('raw i18n key on screen: ' + w);
    for (const a of root.querySelectorAll('a[href]')) {
      const h = a.getAttribute('href');
      if (/undefined|NaN|\\bnull\\b|\\[object/.test(h) || h === '' || /^javascript:/i.test(h)) out.push('bad link ' + h.slice(0, 60) + ' on ' + where(a));
      else if (/^http:/.test(h)) out.push('http link ' + h.slice(0, 60));
      else if (/^https:/.test(h) && !a.hasAttribute('download') && !/\\.(apk|ics|pdf)(\\?|$)/.test(h) && (a.target !== '_blank' || !/noopener/.test(a.rel))) out.push('external link without target=_blank rel=noopener: ' + h.slice(0, 60));
      else if (/^webcal:/.test(h) && !/^webcal:\\/\\/[^/]+\\/.+\\.ics$/.test(h)) out.push('bad calendar link ' + h.slice(0, 60));
      else if (/^tel:/.test(h) && !/^tel:\\+?[0-9]{5,15}$/.test(h)) out.push('bad phone link ' + h);
      else if (/^mailto:/.test(h) && !/^mailto:[^@\\s]+@[^@\\s]+\\.[a-z]{2,}$/i.test(h)) out.push('bad e-mail link ' + h);
      else if (/^https:/.test(h)) { try { new URL(h); } catch (e) { out.push('malformed URL ' + h.slice(0, 60)); } }
    }
    for (const h of root.querySelectorAll('h2, h3, h4')) {
      if (!vis(h) || h.closest('[aria-hidden=true]')) continue;
      let n = h.nextElementSibling; while (n && !vis(n)) n = n.nextElementSibling;
      const lvl = +h.tagName[1];
      if (h.querySelector('[aria-expanded=false]')) continue; // a collapsed section: its toggle is the heading
      if ((!n && h.parentElement.lastElementChild === h && h.parentElement !== document.querySelector('#sheet')) || (n && /^H[2-4]$/.test(n.tagName) && +n.tagName[1] <= lvl && !n.closest('.card'))) out.push('heading with nothing under it: "' + h.textContent.trim().slice(0, 40) + '"');
    }
    for (const c of root.querySelectorAll('.card, .hlist, .list')) if (vis(c) && !c.innerText.trim() && !c.querySelector('svg, input, select, canvas, img, [role=img]')) out.push('empty card ' + where(c));
    for (const l of root.querySelectorAll('ul, ol')) if (vis(l) && !l.querySelector('li')) out.push('list without items ' + where(l));
    if (modal() && !document.querySelector('#sheet [data-act=close]')) out.push('sheet "' + sheetName() + '" has no close button');
    return out;
  }
  // back to how the page was right after loading: the in-memory UI state (week offset, filters, open sections…)
  function reset() { if (!window.__S0) return; const s0 = JSON.parse(window.__S0); for (const k of Object.keys(S)) if (!(k in s0)) delete S[k]; Object.assign(S, s0); if (typeof NEWS !== 'undefined') NEWS.q = ''; }
  const dirty = () => JSON.stringify(S.settings) + JSON.stringify(S.favs || []) + JSON.stringify(localStorage);
  // what a visitor set up (settings, favourites, own events, home address), as opposed to how a view is shown
  const core = () => JSON.stringify(S.settings) + JSON.stringify(S.favs || []) + localStorage.getItem('oismae.events') + localStorage.getItem('oismae.home');
  return { list, mark, print, state, kinds, check, acts, install, modal, dirty, reset, core };
})();`;

(async () => {
  const t0 = Date.now(), dir = build(), site = await serve(dir), browser = await chromium.launch({ args: ['--disable-features=BackForwardCache'] }); // hundreds of reloads: don't keep old pages in memory
  const R = reporter('clicks'), stats = { presses: 0, screens: 0, reloads: 0 }, reached = new Set();
  let allActs = [];
  const seenIssue = new Set();
  const issue = (kind, msg) => { const k = kind + msg; if (seenIssue.has(k)) return; seenIssue.add(k); R.add(kind, msg); };
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });

  for (const setup of SETUPS) {
    const ctx = await browser.newContext({ viewport: { width: setup.width, height: setup.height }, isMobile: setup.width < 700, hasTouch: setup.width < 700, userAgent: setup.app ? APP_UA : undefined, serviceWorkers: 'block' });
    const pg = await ctx.newPage(), errors = [];
    let failData = false; // the fault pass makes the timetable request fail
    pg.on('pageerror', (e) => errors.push('page error: ' + e.message.split('\n')[0]));
    pg.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push('console: ' + m.text().slice(0, 140)); });
    pg.on('response', (r) => { if (r.url().startsWith(site.url) && r.status() >= 400 && !/\/api\/|weather|events/.test(r.url()) && !(failData && /timetable/.test(r.url()))) errors.push('HTTP ' + r.status() + ' ' + r.url().replace(site.url, '/')); });
    pg.on('download', (d) => d.cancel().catch(() => {}));
    ctx.on('page', (p) => { if (p !== pg) { errors.push('opened a tab: ' + p.url().slice(0, 80)); p.close().catch(() => {}); } });
    // nothing leaves the machine: other hosts get a quick failure (weather, peatus.ee, tallinn.ee…), the address
    // search gets two matches; the site's own data gets what makes every control show up: timetable changes for
    // 9A, two lunch weeks, and (in the fault pass) a timetable that fails to load
    const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
    const lesson = (room) => ({ d: 1, start: 600, end: 645, subj: 'Matemaatika', groups: [], classes: ['9A'], teachers: ['Merilin Hera'], rooms: [room] });
    const CHANGES = JSON.stringify([{ at: ago(3), big: true }, { at: ago(1), added: [lesson('101')], removed: [lesson('204')] }]);
    const menu = JSON.parse(fs.readFileSync(path.join(dir, 'data', 'menu.json'), 'utf8')), lunch = menu.weeks.find((w) => w.kind === 'lunch');
    if (lunch) menu.weeks.push({ ...lunch, url: lunch.url.replace(/\.pdf$/, '-2.pdf'), from: '2026-12-07', to: '2026-12-11' });
    // peatus.ee: trips (one on time, one late) and departures at the school's stops, so every bus control shows up
    const OTPF = (body) => {
      const t0 = Date.parse(NOW + '+02:00'), leg = (mode, route, from, to, s, e, hs) => ({ mode, startTime: t0 + s * 6e4, endTime: t0 + e * 6e4, duration: (e - s) * 60, distance: 300, from: { name: from }, to: { name: to }, trip: hs ? { tripHeadsign: hs } : null, route: route ? { shortName: route } : null });
      if (/plan\(/.test(body)) return { data: { plan: { itineraries: [0, 15, 30].map((k) => ({ startTime: t0 + k * 6e4, endTime: t0 + (k + 24) * 6e4, duration: 1440, walkDistance: 500, legs: [leg('WALK', '', 'Kodu', 'Haabersti', k, k + 5), leg('BUS', k ? '36' : '21B', 'Haabersti', 'Kullerkupu', k + 5, k + 19, 'Väike-Õismäe'), leg('WALK', '', 'Kullerkupu', 'Kool', k + 19, k + 24)] })) } } };
      const day = Math.floor(Date.parse(NOW.slice(0, 10) + 'T00:00:00+02:00') / 1000), sec = Date.parse(NOW + '+02:00') / 1000 - day, d = {};
      for (const m of body.matchAll(/s(\d+):stop\(/g)) d['s' + m[1]] = { stoptimesWithoutPatterns: [4, 12, 25].map((k, i) => ({ scheduledDeparture: sec + k * 60, realtimeDeparture: sec + k * 60, realtime: i === 0, serviceDay: day, headsign: 'Balti jaam', trip: { route: { shortName: '36', mode: 'BUS' } } })) };
      return { data: d };
    };
    await ctx.route((u) => !u.href.startsWith(site.url), (r) => (/nominatim/.test(r.request().url())
      ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(/reverse/.test(r.request().url()) ? { address: { road: 'Kullerkupu', house_number: '7', suburb: 'Väike-Õismäe', city: 'Tallinn' } } : [{ display_name: '12, Õismäe tee, Väike-Õismäe, Haabersti linnaosa, Tallinn', address: { road: 'Õismäe tee', house_number: '12', suburb: 'Väike-Õismäe', city: 'Tallinn' }, lat: '59.413', lon: '24.646' }, { display_name: 'Õismäe tee 120, Haabersti, Tallinn', lat: '59.410', lon: '24.640' }]) })
      : /peatus/.test(r.request().url()) ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(OTPF(r.request().postData() || '')) })
      : r.abort()));
    await ctx.route(/\/data\/meta\.json/, (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ school: { lat: 59.41, lon: 24.65 }, stops: [['Kullerkupu', '01401-1', 180], ['Kullerkupu', '01701-1', 210], ['Meelespea', '01001-1', 320], ['Rukkilille', '01103-1', 450]].map(([name, code, dist]) => ({ id: 'estonia:' + code, name, code, lat: 59.41, lon: 24.65, dist })) }) }));
    await ctx.route(/\/data\/(changes|menu|timetable)\.json/, (r) => {
      const u = r.request().url();
      if (/changes/.test(u)) return r.fulfill({ contentType: 'application/json', body: CHANGES });
      if (/menu/.test(u)) return r.fulfill({ contentType: 'application/json', body: JSON.stringify(menu) });
      return failData ? r.fulfill({ status: 500, body: 'boom' }) : r.continue();
    });
    const base = { lang: setup.lang, theme: setup.theme, scale: setup.scale || 100 };
    // a returning visitor (two favourites) on every load, unless the tab is marked as a first visit
    // (also runs in about:blank, where "back" can land at the start of the history: no storage there, so only on the site)
    await pg.addInitScript(`if(location.origin===${JSON.stringify(new URL(site.url).origin)}&&!sessionStorage.getItem('fresh')){localStorage.clear();localStorage.setItem('oismae.onboarded','true');localStorage.setItem('oismae.settings',JSON.stringify(${JSON.stringify(base)}));localStorage.setItem('oismae.favs',JSON.stringify([{type:'class',id:'-132'},{type:'teacher',id:'-12'}]));localStorage.setItem('oismae.events',JSON.stringify(${JSON.stringify(OWN_EVENTS)}));${Object.entries(setup.store || {}).map(([k, v]) => `localStorage.setItem('oismae.${k}',${JSON.stringify(JSON.stringify(v))});`).join('')}}window.__NOW='${NOW}';${setup.app ? APP_INIT : ''}${STUBS}`);
    const tag = setup.name;
    let baseline = '', coreBase = '';
    async function load(hash) {
      stats.reloads++;
      await pg.goto(site.url + '?load=' + stats.reloads + hash); // a new query string: a real reload, not just a hash change
      await pg.waitForFunction(() => document.querySelector('#app') && document.querySelector('#app').children.length > 0 && ((typeof DATA !== 'undefined' && DATA) || document.querySelector('#app .err')), null, { timeout: 15000 });
      await pg.waitForFunction(() => typeof NEWS === 'undefined' || !NEWS.busy, null, { timeout: 5000 }).catch(() => {}); // the home page's news list
      await pg.evaluate(SIM); const a = await pg.evaluate(() => __sim.install()); if (a) allActs = [...new Set([...allActs, ...a])];
      baseline = await pg.evaluate(() => __sim.dirty()); coreBase = await pg.evaluate(() => __sim.core());
    }
    const flush = (where) => { for (const e of errors.splice(0)) issue('errors', `${tag} ${where}: ${e}`); };
    const takeActs = async () => { for (const k of Object.keys(await pg.evaluate(() => __sim.acts()))) reached.add(k); };
    // back to a start view, replaying presses to reach a sheet; reload when settings/favourites/storage changed
    async function restore(view, sel, steps) {
      const dirty = await pg.evaluate(() => __sim.dirty()).catch(() => 'x');
      if (view === 'link') await load(sel);
      else if (dirty !== baseline || !pg.url().startsWith(site.url)) await load(`#${sel}|${view}`);
      else await pg.evaluate((h) => { closeModal(); if (document.querySelector('#focus.open')) focusClose(); __sim.reset(); location.hash = h; readHash(); render(); scrollTo(0, 0); window.__did = ''; }, `#${sel}|${view}`);
      await pg.waitForTimeout(20); // let late renders (failed weather/bus requests) land first
      for (const s of steps) { if (!(await press(s, false))) return false; }
      return true;
    }
    // one press; returns false when the control can't be found or pressed
    const FILL = { date: ['2026-12-15', '2027-06-20'], time: ['10:30', '23:59'], number: ['3', '0'], email: ['a@b.ee'], tel: ['+372 5555 5555'], url: ['https://example.ee'] };
    const TEXT = ['9A', 'Õismäe <b>x</b>', 'zzzz', '  ', 'a'.repeat(120), 'kehaline', '"><img src=x onerror=alert(1)>'];
    async function press(c, judge = true) {
      let before = '', tries = 0;
      for (;;) {
        if (!(await pg.evaluate(([s, n]) => __sim.mark(s, n), [c.sig, c.n]))) { if (judge) issue('crawl', `${tag} ${c.place} ${c.what} "${c.sig.split('|').pop()}" is gone after going back to the same screen`); return false; }
        if (judge && !before) before = await pg.evaluate(() => __sim.print());
        const loc = pg.locator('[data-sim="1"]');
        try {
          if (c.kind === 'field') { const ty = await loc.evaluate((e) => e.type), L = FILL[ty] || TEXT, v = L[(c.n + [...c.sig].reduce((a, ch) => a + ch.charCodeAt(0), 0)) % L.length]; await loc.fill(v, { timeout: 1500 }); await loc.press('Enter', { timeout: 800 }); }
          else if (c.kind === 'select') { const opts = await loc.evaluate((e) => [...e.options].map((o) => o.value)); if (opts.length) await loc.selectOption(opts[opts.length - 1], { timeout: 1500 }); }
          else await loc.click({ timeout: 3000 });
          break;
        } catch (e) {
          // the page re-rendered under us (a late request finished): find the control again, once
          const log = e.message.split('\n').map((l) => l.trim()).filter((l) => /intercepts pointer events|not visible|not stable|outside of the viewport|detached|not enabled/.test(l));
          // re-rendered under us (a late request finished), or just slow: find the control again and retry once
          if (tries++ < 1 && (!log.length || !(await pg.locator('[data-sim="1"]').count()))) continue;
          if (judge) issue('covered', `${tag} ${c.place} ${c.what} "${c.sig.split('|').pop()}": ${(log.pop() || e.message.split('\n')[0]).slice(0, 160)}`);
          return false;
        }
      }
      stats.presses++;
      await pg.waitForTimeout(60);
      // the press reloaded the page (a retry button): put the helpers back
      if (!(await pg.evaluate(() => !!window.__sim).catch(() => false))) { const m = c.what.match(/\[act=(\w+)\]/); if (m) reached.add(m[1]); await pg.waitForLoadState('load').catch(() => {}); await pg.waitForTimeout(300); await pg.evaluate(SIM); await pg.evaluate(() => __sim.install()).catch(() => {}); if (judge) return true; }
      if (!pg.url().startsWith(site.url)) { issue('navigation', `${tag} ${c.place} ${c.what} left the site: ${pg.url().slice(0, 80)}`); await load(`#class:${CLS}|home`); return false; }
      if (judge) {
        let after = await pg.evaluate(() => __sim.print());
        if (after === before) { await pg.waitForTimeout(350); after = await pg.evaluate(() => __sim.print()); }
        if (after === before && c.kind === 'click' && !c.current) issue('does nothing', `${tag} ${c.place} ${c.what} "${c.sig.split('|').pop() || c.sig.split('|')[4]}"`);
      }
      return true;
    }
    async function inspect(where) {
      stats.screens++;
      for (const x of await pg.evaluate(() => __sim.check())) issue('screen', `${tag} ${where}: ${x}`);
      for (const x of await pg.evaluate(LAYOUT)) issue('layout', `${tag} ${where}: ${x}`);
      flush(where); await takeActs();
    }

    const progress = (m) => { if (process.env.PROGRESS) console.log(`  … ${tag} ${m} (${Math.round((Date.now() - t0) / 1000)} s, ${stats.presses} presses)`); };
    // ---------- crawl ----------
    await load(`#class:${CLS}|home`);
    if (CRAWL) {
    const tested = new Set(), shot = new Set();
    const starts = [...VIEWS.map((v) => [`class:${CLS}`, v]), ...VIEWS.map((v) => [`teacher:${TEACHER}`, v]), ...['home', 'day', 'week'].map((v) => [`class:${GYM}`, v]), [EV_LINK, 'link']];
    for (const [sel, view] of starts) {
      progress(`crawl ${sel.slice(0, 16)} ${view}`);
      const queue = [{ steps: [], name: view }], states = new Set();
      while (queue.length) {
        const st = queue.shift();
        if (!(await restore(view, sel, st.steps))) { issue('crawl', `${tag} can't get back to ${st.name} (${sel})`); continue; }
        const name = await pg.evaluate(() => __sim.state()), key = name.split(' / ')[0] + (name.includes(' / ') ? ' / sheet' : '') + '{' + (await pg.evaluate(() => __sim.kinds())) + '}';
        if (states.has(key)) continue; states.add(key);
        await inspect(`${sel.slice(0, 20)} ${name}`);
        if (SHOTS && !shot.has(name)) { shot.add(name); await pg.screenshot({ path: path.join(SHOTS, `${tag}-${name}`.replace(/[^\w.-]+/g, '_').slice(0, 90) + '.png') }); }
        const controls = await pg.evaluate(() => __sim.list());
        for (const c of controls) {
          const id = c.zone + '§' + c.sig + '§' + c.n;
          if (tested.has(id) || c.kind === 'link') continue; tested.add(id);
          if (!(await restore(view, sel, st.steps))) break;
          if (!(await press(c))) continue;
          const now = await pg.evaluate(() => __sim.state()), nowKey = now.split(' / ')[0] + (now.includes(' / ') ? ' / sheet' : '') + '{' + (await pg.evaluate(() => __sim.kinds())) + '}';
          await inspect(`${sel.slice(0, 20)} ${name} → ${c.what}`);
          // follow presses that change how a view is shown (month calendar…), not ones that change settings or data
          const clean = (await pg.evaluate(() => __sim.core())) === coreBase;
          if (clean && nowKey !== key && now.split(' / ')[0] === name.split(' / ')[0] && st.steps.length < 3 && !states.has(nowKey) && !queue.some((q) => q.key === nowKey) && states.size + queue.length < 30) queue.push({ steps: [...st.steps, c], name: now, key: nowKey });
        }
      }
    }

    // ---------- first visit: the welcome sheet ----------
    const fresh = async () => { await pg.evaluate(() => { localStorage.clear(); sessionStorage.setItem('fresh', '1'); }); await load(''); };
    await fresh();
    const first = await pg.evaluate(() => __sim.state());
    R.check(first.includes(' / '), 'first visit', `${tag}: no welcome sheet on a first visit (${first})`);
    await inspect('first visit ' + first);
    for (const c of await pg.evaluate(() => __sim.list())) {
      if (c.kind === 'link') continue;
      await fresh();
      if (await press(c)) await inspect(`first visit → ${c.what} "${c.sig.split('|').pop()}"`);
    }
    await pg.evaluate(() => { sessionStorage.removeItem('fresh'); localStorage.clear(); });

    // ---------- the timetable fails to load ----------
    failData = true;
    const broken = () => load(`#class:${CLS}|day`);
    await broken(); await inspect('timetable failed');
    for (const c of await pg.evaluate(() => __sim.list())) {
      if (c.kind === 'link') continue;
      await broken();
      if (await press(c)) await inspect(`timetable failed → ${c.what} "${c.sig.split('|').pop()}"`);
    }
    failData = false;
    } // CRAWL

    // ---------- random walk ----------
    const r = rng(SEED + SETUPS.indexOf(setup));
    await load(`#class:${CLS}|home`);
    for (let i = 0; i < STEPS; i++) {
      const roll = r();
      if (i % 40 === 0 || roll < 0.03) { await restore(VIEWS[Math.floor(r() * VIEWS.length)], r() < 0.5 ? `class:${CLS}` : `teacher:${TEACHER}`, []); continue; }
      if (roll < 0.1) { await pg.keyboard.press('Escape'); await pg.waitForTimeout(40); await inspect(`walk ${i} Esc`); continue; }
      if (roll < 0.13) { await pg.goBack({ timeout: 2000 }).catch(() => {}); if (!pg.url().startsWith(site.url)) await load(`#class:${CLS}|home`); await pg.waitForTimeout(60); await pg.evaluate(SIM); await pg.evaluate(() => __sim.install()).catch(() => {}); await inspect(`walk ${i} back`); continue; }
      const controls = (await pg.evaluate(() => (window.__sim ? __sim.list() : []))).filter((c) => c.kind !== 'link');
      if (!controls.length) { await restore('home', `class:${CLS}`, []); continue; }
      const c = controls[Math.floor(r() * controls.length)];
      const st = await pg.evaluate(() => __sim.state());
      if (await press(c, false)) await inspect(`walk ${i} ${st} → ${c.what} "${c.sig.split('|').pop()}"`);
    }
    flush('end');
    await ctx.close();
  }

  // every action is reachable by some press (the bridge-only and keyboard-only ones are listed here)
  const NOT_PRESSED = new Set(['weekmode', ...(process.env.NOT_PRESSED || '').split(',').filter(Boolean)]); // weekmode: A/B-week timetables only, the seed has none
  if (!process.env.ONLY && CRAWL) for (const a of allActs) if (!reached.has(a) && !NOT_PRESSED.has(a)) issue('unreachable', `action "${a}" was never triggered by any press`);
  await browser.close(); site.close();
  R.done(`${SETUPS.length} setups, ${stats.presses} presses on ${stats.screens} screens (${stats.reloads} reloads), ${reached.size}/${allActs.length} actions reached, seed ${SEED}, ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exit(process.exitCode || 0); // the local server's keep-alive sockets would hold the process open
})().catch((e) => { console.error('FAIL clicks:', e.stack || e); process.exit(1); });
