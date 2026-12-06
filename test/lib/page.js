'use strict';
// Shared test harness: runs the page's own script (public/index.html) in a Node vm with a tiny fake DOM.
// No browser, so it is fast enough to replay whole school years or hundreds of random schools.
//
//   const P = await loadPage({ data, now: '2026-12-01T09:20:00', settings: { lang: 'et' } });
//   P.ev('render()'); P.html('view'); P.text('app');
//
// data/menu/events/changes/news are served from memory at /api/timetable, /api/menu, /api/events, /api/changes, /api/news
// (news: seed/news.json unless o.news is given; o.news = null answers 404).
const vm = require('vm'), fs = require('fs'), path = require('path');

const ROOT = path.join(__dirname, '../..');
const HTML = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
let SCRIPT = HTML.match(/<script>([\s\S]*?)<\/script>/)[1];
// Mutation testing (test/mutate.js): PAGE_MUTATION='["find","replace"]' breaks the page on purpose so we can
// check that the tests notice.
if (process.env.PAGE_MUTATION) {
  const [from, to] = JSON.parse(process.env.PAGE_MUTATION);
  if (!SCRIPT.includes(from)) throw new Error('mutation target not found: ' + from);
  SCRIPT = SCRIPT.replace(from, to);
}
const COMPILED = new vm.Script(SCRIPT, { filename: 'index.html' });
// TIMETABLE=/path/to/timetable.json runs the tests on other data (the nightly CI job uses today's live timetable)
const SEED = process.env.TIMETABLE ? path.resolve(process.env.TIMETABLE) : path.join(ROOT, 'seed/timetable.json');
const seed = () => JSON.parse(fs.readFileSync(SEED, 'utf8'));

function makeDom() {
  const els = {}, handlers = {};
  const mkEl = (id) => ({
    id, innerHTML: '', textContent: '', value: '', title: '', placeholder: '', content: '', style: {}, dataset: {}, isConnected: true,
    classList: { _s: new Set(), add(c) { this._s.add(c); }, remove(c) { this._s.delete(c); }, toggle(c, f) { (f === undefined ? !this._s.has(c) : f) ? this._s.add(c) : this._s.delete(c); }, contains(c) { return this._s.has(c); } },
    addEventListener() {}, removeEventListener() {}, focus() {}, blur() {}, appendChild() {}, remove() {}, click() {}, scrollIntoView() {}, setAttribute() {}, removeAttribute() {}, getAttribute: () => null,
    querySelectorAll: () => [], querySelector: () => null, closest: () => null, parentElement: { contains: () => true }, getBoundingClientRect: () => ({ top: 0, left: 0, width: 0, height: 0 }),
  });
  const get = (id) => (els[id] = els[id] || mkEl(id));
  const document = {
    hidden: false, title: '', activeElement: null, body: mkEl('body'), documentElement: { dataset: {}, lang: '', style: {} }, fonts: { ready: Promise.resolve() },
    querySelector(sel) { if (sel[0] === '#') return get(sel.slice(1).split(/[ .[:]/)[0]); if (sel.startsWith('meta')) return get('meta'); return null; },
    querySelectorAll: () => [], createElement: () => mkEl('x'), getElementById: (id) => get(id),
    addEventListener(type, fn) { (handlers[type] = handlers[type] || []).push(fn); },
  };
  return { els, handlers, get, document };
}

/** Starts the page. Resolves once the timetable has loaded (DATA !== null). */
async function loadPage(o = {}) {
  const dom = makeDom(), store = new Map(), errors = [];
  // the page keeps its state under "oismae.<key>" (LS in index.html)
  if (o.settings) store.set('oismae.settings', JSON.stringify(o.settings));
  store.set('oismae.onboarded', 'true');
  for (const [k, v] of Object.entries(o.storage || {})) store.set('oismae.' + k, JSON.stringify(v));
  const body = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
  const routes = {
    '/api/timetable': o.data === undefined ? fs.readFileSync(SEED, 'utf8') : body(o.data),
    '/api/menu': o.menu ? body(o.menu) : null, '/api/events': body(o.events || []), '/api/changes': body(o.changes || []),
    '/api/news': o.news === undefined ? fs.readFileSync(path.join(ROOT, 'seed/news.json'), 'utf8') : o.news && body(o.news),
  };
  const res = (b, status = 200) => ({ ok: status < 400, status, json: async () => JSON.parse(b), text: async () => b });
  const ctx = vm.createContext({
    document: dom.document, console: { log() {}, warn() {}, error: (...a) => errors.push(a.join(' ')) },
    URL, URLSearchParams, Blob, TextEncoder, Date, Math, JSON, Set, Map, WeakMap, Promise, Intl, Symbol, Array, Object, String, Number, RegExp, Error,
    setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, requestAnimationFrame: (f) => setTimeout(f, 0), encodeURIComponent, decodeURIComponent, structuredClone,
    fetch: async (u) => { const p = String(u).split('?')[0]; if (o.fetch) { const r = await o.fetch(String(u)); if (r) return res(body(r)); } return routes[p] != null ? res(routes[p]) : res('{"error":"n/a"}', 404); },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { search: o.search || '', hash: o.hash || '', pathname: '/', href: 'http://localhost/' }, history: { replaceState() {}, pushState() {} },
    navigator: { onLine: true, userAgent: o.ua || 'node', language: 'et', serviceWorker: undefined, share: undefined, clipboard: undefined },
    matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} }), getSelection: () => '', TextDecoder, innerWidth: o.width || 400, innerHeight: 800,
  });
  ctx.window = ctx; ctx.window.__NOW = o.now || '2026-12-01T09:20:00';
  ctx.window.scrollTo = () => {}; ctx.window.print = () => {}; ctx.window.addEventListener = () => {}; ctx.window.removeEventListener = () => {};
  if (o.app) ctx.window.TunniplaanApp = o.app;
  ctx.URL = Object.assign(function (...a) { return new URL(...a); }, { createObjectURL: () => 'blob:x', revokeObjectURL() {} });
  COMPILED.runInContext(ctx);
  const ev = (e) => vm.runInContext(e, ctx);
  const t0 = Date.now();
  while (ev('DATA') === null) {
    if (Date.now() - t0 > 8000) throw new Error('timetable did not load: ' + (errors.join('; ') || ev('typeof ERR !== "undefined" ? String(ERR) : ""')));
    await new Promise((r) => setTimeout(r, 5));
  }
  const strip = (h) => String(h).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    ctx, ev, errors, dom, get: dom.get,
    set(k, v) { ctx.__v = v; vm.runInContext(`${k} = __v`, ctx); },
    html: (id) => dom.get(id).innerHTML, text: (id) => strip(dom.get(id).innerHTML), strip,
    // fire a click the way the page's delegated handler sees it (closest('[data-…]') → dataset)
    click(dataset) {
      const k = Object.keys(dataset)[0];
      const target = { id: '', tagName: 'BUTTON', dataset, getAttribute: (a) => (a === 'href' ? null : null), closest(sel) { const m = sel.match(/data-(\w+)/); return m && (dataset[m[1]] !== undefined) ? this : null; } };
      (dom.handlers.click || []).forEach((f) => f({ target, key: '', preventDefault() {}, stopPropagation() {} }));
      return k;
    },
  };
}

// Plain-text checks used by several tests.
const BAD_TEXT = /\bundefined\b|\bNaN\b|\bnull\b|\[object |Infinity|\{[a-z_]+\}/;
const badText = (s) => { const m = String(s).match(new RegExp('.{0,40}(' + BAD_TEXT.source + ').{0,30}')); return m ? m[0] : null; };

/** Seeded PRNG (mulberry32): same seed → same "random" school, so a failure can be replayed. */
function rng(seed) {
  let a = seed >>> 0;
  const r = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  r.int = (a0, b0) => a0 + Math.floor(r() * (b0 - a0 + 1));
  r.pick = (xs) => xs[Math.floor(r() * xs.length)];
  r.chance = (p) => r() < p;
  r.some = (xs, n) => { const c = [...xs], out = []; while (c.length && out.length < n) out.push(c.splice(Math.floor(r() * c.length), 1)[0]); return out; };
  return r;
}

// A 2D context that records text; text is 0.52 em wide per character, close enough to Fira Sans for layout.
const RECORDER = `function __rec() {
  const out = { texts: [], fonts: [], maxY: 0, minX: 1e9, maxX: -1e9, nan: 0, shapes: { minX: 1e9, maxX: -1e9, minY: 1e9, maxY: -1e9, n: 0 } }; let px = 14;
  const fin = (...a) => { if (a.some((v) => typeof v !== 'number' || !Number.isFinite(v))) out.nan++; };
  // shapes (rects, rounded rects, dots, QR modules); the page background (height 99999) doesn't count
  const box = (x, y, w, h) => { fin(x, y, w, h); if (h >= 99999) return; const s = out.shapes; s.n++; s.minX = Math.min(s.minX, x); s.maxX = Math.max(s.maxX, x + w); s.minY = Math.min(s.minY, y); s.maxY = Math.max(s.maxY, y + h); };
  const ctx = {
    set font(f) { const m = /(\\d+(?:\\.\\d+)?)px/.exec(f); px = m ? +m[1] : 14; out.fonts.push(f); }, get font() { return px + 'px x'; },
    fillStyle: '', textAlign: 'left', textBaseline: 'alphabetic',
    measureText(s) { return { width: String(s).length * px * 0.52 }; },
    fillText(s, x, y) { fin(x, y); const w = String(s).length * px * 0.52, a = this.textAlign; const x0 = a === 'right' ? x - w : a === 'center' ? x - w / 2 : x;
      out.texts.push({ s: String(s), x: x0, y, w, px }); out.maxY = Math.max(out.maxY, y); out.minX = Math.min(out.minX, x0); out.maxX = Math.max(out.maxX, x0 + w); },
    fillRect: box, rect: box, roundRect: box, arc(x, y, r) { fin(x, y, r); box(x - r, y - r, 2 * r, 2 * r); },
    beginPath() {}, fill() {}, save() {}, restore() {}, translate() {}, scale() {},
  };
  return { ctx, out };
}`;
// Evaluate it in a page (P.ev(RECORDER)), then __rec() gives { ctx, out } for the drawings (drawDay, drawWeek, …).

/** A tiny test reporter: collects issues, prints PASS/FAIL, sets the exit code. */
function reporter(name) {
  const issues = [], counts = {};
  return {
    issues, counts,
    add(kind, msg) { counts[kind] = (counts[kind] || 0) + 1; if (issues.length < 60) issues.push(kind + ': ' + msg); },
    check(cond, kind, msg) { if (!cond) this.add(kind, typeof msg === 'function' ? msg() : msg); return !!cond; },
    done(summary) {
      if (issues.length) { console.error(`FAIL ${name}: ${summary}\n  ` + issues.join('\n  ') + '\n  by kind: ' + JSON.stringify(counts)); process.exitCode = 1; }
      else console.log(`PASS ${name}: ${summary}`);
    },
  };
}

module.exports = { RECORDER, loadPage, seed, rng, reporter, badText, BAD_TEXT, HTML, SCRIPT, ROOT };
