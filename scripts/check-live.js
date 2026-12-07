'use strict';
// The static site calls three outside services straight from the visitor's browser (public/static-api.js):
// peatus.ee (bus routes and departures), OpenStreetMap Nominatim (address search) and Open-Meteo (weather).
// A browser only lets the page read the answer if the service allows the site's origin (CORS), so this asks
// each one the way a browser on viki-ee.github.io would — the preflight too — and checks the answer is usable.
// Runs after every deploy (pages.yml) and every night (tests.yml); a service that stops answering fails the run.
//   node scripts/check-live.js
const ORIGIN = process.env.SITE_ORIGIN || 'https://viki-ee.github.io';
const OTP = 'https://api.peatus.ee/routing/v1/routers/estonia/index/graphql';
const UA = { 'user-agent': 'tunniplaan-check (github.com/viki-EE/tunniplaan)' };

const allows = (h) => { const a = h.get('access-control-allow-origin'); return a === '*' || a === ORIGIN; };
async function check(name, fn) {
  try { const msg = await fn(); console.log(`PASS ${name}: ${msg}`); return true; }
  catch (e) { console.log(process.env.GITHUB_ACTIONS ? `::error title=${name}::${e.message}` : `FAIL ${name}: ${e.message}`); return false; }
}

async function main() {
  const res = [];
  res.push(await check('peatus.ee (bus routes, departures)', async () => {
    const pre = await fetch(OTP, { method: 'OPTIONS', headers: { ...UA, origin: ORIGIN, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' }, signal: AbortSignal.timeout(20000) });
    if (!allows(pre.headers)) throw new Error(`preflight: HTTP ${pre.status}, Access-Control-Allow-Origin "${pre.headers.get('access-control-allow-origin')}" — browsers on ${ORIGIN} can't call it`);
    const r = await fetch(OTP, { method: 'POST', headers: { ...UA, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ query: '{stops(name:"Kullerkupu"){gtfsId name code}}' }), signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`answer without Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(), s = (j.data && j.data.stops) || [];
    if (!s.length) throw new Error('no stop "Kullerkupu" found ' + JSON.stringify(j).slice(0, 200));
    return `${s.length} stops named Kullerkupu (${s.map((x) => x.code).join(', ')}), CORS ${pre.headers.get('access-control-allow-origin')}`;
  }));
  res.push(await check('Nominatim (address search)', async () => {
    const r = await fetch('https://nominatim.openstreetmap.org/search?q=' + encodeURIComponent('Õismäe tee 12, Tallinn') + '&format=jsonv2&limit=2&countrycodes=ee', { headers: { ...UA, origin: ORIGIN }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`no Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(); if (!j.length) throw new Error('no result for Õismäe tee 12');
    return j[0].display_name.slice(0, 60);
  }));
  res.push(await check('Open-Meteo (weather)', async () => {
    const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=59.41&longitude=24.65&hourly=temperature_2m&forecast_days=1', { headers: { ...UA, origin: ORIGIN }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    if (!allows(r.headers)) throw new Error(`no Access-Control-Allow-Origin for ${ORIGIN}`);
    const j = await r.json(); if (!(j.hourly && j.hourly.time && j.hourly.time.length)) throw new Error('no hourly forecast');
    return `${j.hourly.time.length} hours`;
  }));
  if (res.includes(false)) process.exitCode = 1;
}
if (require.main === module) main();
