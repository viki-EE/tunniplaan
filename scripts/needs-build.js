'use strict';
// Hourly check (GitHub Actions): should the site be rebuilt now?
// GitHub runs scheduled jobs late or not at all, and EduPage sometimes times out, so instead of trusting
// a fixed schedule we look at how old the published data is and rebuild only when it is getting stale.
// Prints "go=true|false" to $GITHUB_OUTPUT (or stdout) and the reason as a notice.
const fs = require('fs');
const { watchTime, missing } = require('./menu-watch.js');

const HOURS = 3;        // timetable older than this → rebuild
const MENU_HOURS = 12;  // menu older than this → rebuild (new weeks appear on tallinn.ee during the week)

function decide(meta, now = Date.now()) {
  if (!meta) return { go: true, why: 'no meta.json on the live site' };
  const age = (iso) => (iso ? (now - Date.parse(iso)) / 36e5 : Infinity);
  const tt = age(meta.ttFetchedAt), menu = age(meta.menuFetchedAt);
  if (meta.scraped === false) return { go: true, why: `last build could not reach EduPage (data from ${fmt(tt)} ago)` };
  if (tt >= HOURS) return { go: true, why: `timetable is ${fmt(tt)} old` };
  if (menu >= MENU_HOURS) return { go: true, why: `menu is ${fmt(menu)} old` };
  // a school day without this week's menu: look again every time (it usually appears on Monday morning)
  const date = watchTime(new Date(now)), weeks = Array.isArray(meta.menuWeeks) ? meta.menuWeeks.map(([kind, from]) => ({ kind, from })) : null;
  if (date && weeks && missing({ weeks }, date).includes('lunch')) return { go: true, why: `this week's lunch menu is missing` };
  return { go: false, why: `fresh: timetable ${fmt(tt)}, menu ${fmt(menu)} old` };
}
const fmt = (h) => (Number.isFinite(h) ? (h < 1 ? Math.round(h * 60) + ' min' : h.toFixed(1) + ' h') : 'unknown');

async function main() {
  const r = process.env.GITHUB_REPOSITORY || '';
  const [o, n] = r.split('/');
  const site = !o ? '' : n.toLowerCase() === `${o.toLowerCase()}.github.io` ? `https://${o.toLowerCase()}.github.io/` : `https://${o.toLowerCase()}.github.io/${n}/`;
  let meta = null;
  if (site) {
    try { const res = await fetch(site + 'data/meta.json', { signal: AbortSignal.timeout(15000), headers: { 'cache-control': 'no-cache' } }); if (res.ok) meta = await res.json(); } catch (_) { /* treated as missing */ }
  }
  const d = decide(meta);
  console.log(process.env.GITHUB_ACTIONS ? `::notice title=${d.go ? 'Rebuilding' : 'Skipping'}::${d.why}` : `${d.go ? 'rebuild' : 'skip'}: ${d.why}`);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `go=${d.go}\n`);
}

if (require.main === module) main().catch((e) => { console.error(e); if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'go=true\n'); });
module.exports = { decide };
