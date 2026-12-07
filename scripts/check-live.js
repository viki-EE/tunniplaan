'use strict';
// The static site calls three outside services straight from the visitor's browser (public/static-api.js):
// peatus.ee (bus routes and departures), OpenStreetMap Nominatim (address search) and Open-Meteo (weather).
// A browser only lets the page read the answer if the service allows the site's origin (CORS), so this asks
// each one the way a browser on viki-ee.github.io would — the preflight too — and checks the answer is usable.
// Runs after every deploy (pages.yml) and every night (tests.yml); a service that stops answering fails the run.
// A service that's only busy (HTTP 429/5xx: GitHub's runners share their addresses, so free services rate-limit them)
// is asked again a few times, then only warned about: visitors call these services from their own addresses.
//   node scripts/check-live.js
const ORIGIN = process.env.SITE_ORIGIN || 'https://viki-ee.github.io';
const OTP = 'https://api.peatus.ee/routing/v1/routers/estonia/index/graphql';
const UA = { 'user-agent': 'tunniplaan-check (github.com/viki-EE/tunniplaan)' };
const WAITS = (process.env.CHECK_WAITS || '15,45').split(',').map(Number); // seconds between tries
const busy = (st) => st === 429 || st >= 500;
// fetch, asked again while the service is busy or the network fails; still busy after that → an error marked busy
async function fetchR(u, init) {
  for (let i = 0; ; i++) {
    let r = null, err = null;
    try { r = await fetch(u, { ...init, signal: AbortSignal.timeout(20000) }); } catch (e) { err = e; }
    if (r && !busy(r.status)) return r;
    if (i >= WAITS.length) { const e = new Error(r ? `HTTP ${r.status} (busy, asked ${i + 1} times)` : `${err.message} (asked ${i + 1} times)`); e.busy = true; throw e; }
    const after = r && Number(r.headers.get('retry-after'));
    await new Promise((ok) => setTimeout(ok, Math.min(60, after > 0 ? after : WAITS[i]) * 1000));
  }
}

// public/static-api.js in a stand-in window: its fetch answers /api/* like on the site, data/*.json from the live site
function siteApi() {
  const vm = require('vm'), fs = require('fs'), path = require('path');
  const SITE = process.env.SITE_URL || 'https://viki-ee.github.io/tunniplaan/';
  const win = { fetch: (u, init) => fetchR(/^https?:/.test(u) ? u : SITE + String(u).replace(/^\//, ''), { ...init, headers: { ...UA, ...((init && init.headers) || {}) } }) };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'public', 'static-api.js'), 'utf8'), { window: win, Response, URL, fetch, console, AbortSignal, encodeURIComponent, Number, JSON, String, Math, Date, isFinite });
  return async (u) => {
    const r = await win.fetch(u), j = await r.json();
    if (!r.ok) { const e = new Error(`${u} → ${r.status} ${j.error || ''}`); e.busy = /\(busy, asked|asked \d+ times/.test(j.error || ''); throw e; }
    return j;
  };
}
const allows = (h) => { const a = h.get('access-control-allow-origin'); return a === '*' || a === ORIGIN; };
async function check(name, fn) {
  try { const msg = await fn(); console.log(`PASS ${name}: ${msg}`); return true; }
  catch (e) {
    if (e.busy) { console.log(process.env.GITHUB_ACTIONS ? `::warning title=${name}::${e.message}` : `BUSY ${name}: ${e.message}`); return true; }
    console.log(process.env.GITHUB_ACTIONS ? `::error title=${name}::${e.message}` : `FAIL ${name}: ${e.message}`); return false;
  }
}

async function main() {
  const res = [];
  res.push(await check('peatus.ee (bus routes, departures)', async () => {
    const pre = await fetchR(OTP, { method: 'OPTIONS', headers: { ...UA, origin: ORIGIN, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }, });
    if (!allows(pre.headers)) throw new Error(`preflight: HTTP ${pre.status}, Access-Control-Allow-Origin "${pre.headers.get('access-control-allow-origin')}" — browsers on ${ORIGIN} can't call it`);
    const r = await fetchR(OTP, { method: 'POST', headers: { ...UA, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ query: '{stops(name:"Kullerkupu"){gtfsId name code}}' }), });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`answer without Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(), s = (j.data && j.data.stops) || [];
    if (!s.length) throw new Error('no stop "Kullerkupu" found ' + JSON.stringify(j).slice(0, 200));
    return `${s.length} stops named Kullerkupu (${s.map((x) => x.code).join(', ')}), CORS ${pre.headers.get('access-control-allow-origin')}`;
  }));
  res.push(await check('Nominatim (address search)', async () => {
    const r = await fetchR('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent('Õismäe tee 12, Tallinn') + '&format=jsonv2&limit=2&countrycodes=ee', { headers: { ...UA, origin: ORIGIN }, });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`no Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(); if (!j.length) throw new Error('no result for Õismäe tee 12');
    return j[0].display_name.slice(0, 60);
  }));
  res.push(await check('Open-Meteo (weather)', async () => {
    const r = await fetchR('https://api.open-meteo.com/v1/forecast?latitude=59.41&longitude=24.65&hourly=temperature_2m&forecast_days=1', { headers: { ...UA, origin: ORIGIN }, });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`no Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(); if (!(j.hourly && j.hourly.time && j.hourly.time.length)) throw new Error('no hourly forecast');
    return `${j.hourly.time.length} hours`;
  }));
  // the site's own queries (public/static-api.js, as the browser runs them) against the real services: a trip to
  // school for the next school day, the departures at the school's stops, an address search and the phone's location
  const api = siteApi();
  const next = (() => { const d = new Date(); do d.setDate(d.getDate() + 1); while (d.getDay() === 0 || d.getDay() === 6); return d.toISOString().slice(0, 10); })();
  res.push(await check('Bus trip to school (the page\'s query)', async () => {
    const j = await api(`/api/route?lat=59.4246&lon=24.6455&dir=to&date=${next}&time=08:55`);
    const its = j.itineraries || [];
    if (!its.length) throw new Error('no trips from Õismäe tee 12 ' + JSON.stringify(j).slice(0, 200));
    if (!its.every((it) => it.legs.length && it.start < it.end && it.legs.every((l) => l.mode && l.start && l.end))) throw new Error('a trip without times or legs: ' + JSON.stringify(its[0]).slice(0, 300));
    if (!its.some((it) => it.legs.some((l) => l.mode !== 'WALK' && l.route))) throw new Error('no bus in any trip');
    return `${its.length} trips, e.g. ${its[0].legs.map((l) => l.mode === 'WALK' ? l.min + ' min walk' : l.route + ' → ' + l.headsign).join(' › ')}`;
  }));
  res.push(await check('Departures at the school\'s stops (the page\'s query)', async () => {
    const j = await api('/api/departures'), stops = j.stops || [];
    if (!stops.length) throw new Error('no stops in data/meta.json');
    const n = stops.reduce((a, s) => a + s.deps.length, 0);
    if (!n) throw new Error('no departures at ' + stops.map((s) => s.name).join(', '));
    if (!stops.every((s) => s.deps.every((x) => x.at > 1e12 && x.route))) throw new Error('a departure without a time or a route');
    return `${n} departures at ${[...new Set(stops.map((s) => s.name))].join(', ')}`;
  }));
  res.push(await check('Address search and the phone\'s location (the page\'s queries)', async () => {
    const a = await api('/api/geocode?q=' + encodeURIComponent('Õismäe tee 12'));
    if (!a.length || !/Õismäe tee 12\b/.test(a[0].label)) throw new Error('search: ' + JSON.stringify(a).slice(0, 200));
    const b = await api(`/api/geocode?lat=${a[0].lat}&lon=${a[0].lon}`); // where that address is: a street and a number back
    if (!b.length || !/\D \d+/.test(b[0].label)) throw new Error('reverse: ' + JSON.stringify(b).slice(0, 200));
    return `"${a[0].label}" · here: "${b[0].label}"`;
  }));
  if (res.includes(false)) process.exitCode = 1;
}
if (require.main === module) main();
module.exports = { main, fetchR };
