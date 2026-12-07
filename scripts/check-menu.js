'use strict';
// Checks the published canteen menu (data/menu.json) the way the build does, so a menu that went live half-read
// can't go unnoticed: run after every deploy (pages.yml) and every night (tests.yml). Fails (exit 1) when
//   - a week's days don't pass scripts/menu.js checkWeek() (headers or numbers read as dishes, empty school days,
//     dishes not adding up to the day's total), or the build had to publish a week as plain text,
//   - a dish has no English / Russian / Ukrainian name,
//   - on a school day from Tuesday on, this week's lunch menu is missing (the menu watch should have found it).
// Words still in Estonian are reported, not failed (the machine translation may have been unavailable).
//   node scripts/check-menu.js [menu.json]   (no file: the live site's)
const fs = require('fs');
const { checkWeek, weekMondays, isoToday } = require('./menu.js');
const { watchTime, missing } = require('./menu-watch.js');

function problems(menu, now = new Date()) {
  const out = [], warn = [];
  for (const w of (menu && menu.weeks) || []) {
    const label = w.label || `${w.kind} ${w.from}`;
    if (w.problems && w.problems.length) out.push(`${label}: published as text (${w.problems.join('; ')})`);
    if (!w.days) continue;
    for (const p of checkWeek(w)) out.push(`${label}: ${p}`);
    w.days.forEach((d, i) => (d || []).forEach((x) => {
      if (!x || typeof x !== 'object') return;
      for (const l of ['en', 'ru', 'uk']) if (!(x.tr && x.tr[l] && x.tr[l].name)) out.push(`${label} day ${i + 1}: "${x.name}" has no ${l} name`);
      if (x.approx) warn.push(`"${x.name}" partly in Estonian`);
    }));
  }
  const date = watchTime(now), wd = (new Date(isoToday(now) + 'T12:00:00Z').getUTCDay() + 6) % 7;
  if (date && wd >= 1 && missing(menu, date).includes('lunch')) out.push(`this week's lunch menu (from ${weekMondays(date)[0]}) is not on the site`);
  return { out, warn };
}

async function main() {
  const file = process.argv[2];
  let menu;
  if (file) menu = JSON.parse(fs.readFileSync(file, 'utf8'));
  else {
    const r = await fetch(`https://viki-ee.github.io/tunniplaan/data/menu.json?t=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error(`live menu.json: HTTP ${r.status}`);
    menu = await r.json();
  }
  const { out, warn } = problems(menu);
  const gh = !!process.env.GITHUB_ACTIONS;
  for (const w of [...new Set(warn)]) console.log(gh ? `::warning title=Menu translation::${w}` : `warning: ${w}`);
  for (const p of out) console.log(gh ? `::error title=Menu::${p}` : `FAIL ${p}`);
  if (out.length) process.exitCode = 1;
  else console.log(`PASS menu: ${(menu.weeks || []).map((w) => w.label).join('; ') || 'no weeks'}`);
}

if (require.main === module) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
module.exports = { problems };
