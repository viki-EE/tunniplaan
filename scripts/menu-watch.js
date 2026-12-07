'use strict';
// Waits for this week's canteen menu and deploys the site as soon as it's out (.github/workflows/menu-watch.yml).
// GitHub runs the hourly deploy check late or not at all (some days only 2–3 of them run), and www.tallinn.ee
// blocks GitHub's runners, so a new week's menu could wait half a day. This looks for this week's PDFs on
// files.tallinn.ee by name (the names the build tries, scripts/menu.js) every 10 minutes and, when one is there
// that the live site doesn't have yet, starts "Deploy site". Only on school days, 05:00–18:00 Tallinn time; it
// stops when the live site has both of the week's menus, at 18:00, or after 5 h 45 min.
//   node scripts/menu-watch.js         watch (the menu-watch workflow)
//   node scripts/menu-watch.js kick    after a deploy: start a watch if this week's menu is still missing
const fs = require('fs'), path = require('path');
const { candidates, weekMondays, isoToday } = require('./menu.js');
const { offDays, breaksFromIndex } = require('./extras.js');

const KINDS = ['lunch', 'after'];
const POLL_MIN = 10, MAX_H = 5.75, REDISPATCH_MIN = 45; // a deploy takes a few minutes; ask again only if it didn't land
const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const hourIn = (d) => +new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Tallinn', hour: '2-digit', hourCycle: 'h23' }).format(d);

let BREAKS = null;
const breaks = () => BREAKS || (BREAKS = breaksFromIndex(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8')));
// a weekday that isn't a public holiday or a school break (a break that some grades don't get still counts:
// the canteen's menu for those weeks is the exception)
function schoolDay(date) {
  return (new Date(date + 'T12:00:00Z').getUTCDay() + 6) % 7 < 5 && !offDays(date, date, breaks()).has(date);
}
// Is it time to watch? A school day between 05:00 and 18:00 in Tallinn.
function watchTime(now = new Date()) {
  const date = isoToday(now), h = hourIn(now);
  return schoolDay(date) && h >= 5 && h < 18 ? date : null;
}
// The kinds of menu (lunch, after-school group) the live site has nothing for this week. A week counts once its PDF
// is listed, even if it couldn't be read, so a broken PDF doesn't start deploy after deploy.
function missing(live, date) {
  const mon = weekMondays(date)[0], fri = addDays(mon, 4), weeks = (live && live.weeks) || [];
  return KINDS.filter((k) => !weeks.some((w) => w.kind === k && w.from && w.from >= mon && w.from <= fri));
}
// This week's PDFs of those kinds that are on files.tallinn.ee: the first name that answers, per kind.
async function findNew(kinds, date, exists) {
  const mon = weekMondays(date)[0], out = [];
  for (const kind of kinds) for (const c of candidates(kind, mon)) { if ((await exists(c.url)).ok) { out.push({ kind, ...c }); break; } }
  return out;
}

// ---- the outside world (replaced in test/menu.test.js) ----
function site() {
  const [o, n] = String(process.env.GITHUB_REPOSITORY || 'viki-EE/tunniplaan').split('/');
  return process.env.SITE_URL || (n.toLowerCase() === `${o.toLowerCase()}.github.io` ? `https://${o.toLowerCase()}.github.io/` : `https://${o.toLowerCase()}.github.io/${n}/`);
}
async function liveMenu() { // past the CDN's cache: a deploy must show up at once
  const r = await fetch(`${site()}data/menu.json?t=${Date.now()}`, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`live menu.json: HTTP ${r.status}`);
  return r.json();
}
async function exists(url) {
  try { const r = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15000) }); return { ok: r.ok && /pdf|octet/i.test(r.headers.get('content-type') || ''), status: r.status }; }
  catch (e) { return { ok: false, status: 0 }; }
}
async function dispatch(workflow) { // workflow_dispatch with the job's GITHUB_TOKEN (needs actions: write)
  const repo = process.env.GITHUB_REPOSITORY, token = process.env.GITHUB_TOKEN;
  if (!repo || !token) throw new Error('GITHUB_REPOSITORY / GITHUB_TOKEN not set');
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST', headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'content-type': 'application/json' },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || 'main' }),
  });
  if (r.status !== 204) throw new Error(`dispatch ${workflow}: HTTP ${r.status} ${await r.text()}`);
}
const notice = (title, msg) => console.log(process.env.GITHUB_ACTIONS ? `::notice title=${title}::${msg}` : `${title}: ${msg}`);
const WORLD = { now: () => new Date(), liveMenu, exists, dispatch, sleep: (ms) => new Promise((r) => setTimeout(r, ms)), notice };

// Watch until the live site has this week's menus (or it's 18:00, or MAX_H is up). Returns what happened.
async function watch(w = WORLD) {
  const start = w.now().getTime(), asked = {}; // kind → when the deploy was last started for it
  for (let round = 0; ; round++) {
    const now = w.now(), date = watchTime(now);
    if (!date) { w.notice('Menu watch', 'not a school day or outside 05–18 Tallinn time'); return { done: 'closed', round }; }
    let live; try { live = await w.liveMenu(); } catch (e) { w.notice('Menu watch', e.message); live = null; }
    const miss = live ? missing(live, date) : [];
    if (live && !miss.length) { w.notice('Menu watch', `the live site has this week's menus`); return { done: 'have', round }; }
    const due = miss.filter((k) => !asked[k] || now.getTime() - asked[k] >= REDISPATCH_MIN * 6e4);
    const found = due.length ? await findNew(due, date, w.exists) : [];
    if (found.length) {
      await w.dispatch('pages.yml');
      for (const f of found) asked[f.kind] = now.getTime();
      w.notice('Menu out', `${found.map((f) => decodeURIComponent(f.url.split('/').pop())).join(', ')} → deploying`);
    }
    if (now.getTime() - start + POLL_MIN * 6e4 > MAX_H * 36e5) { w.notice('Menu watch', `still missing after ${MAX_H} h: ${miss.join(', ')}`); return { done: 'timeout', round }; }
    await w.sleep(POLL_MIN * 6e4);
  }
}
// After a deploy: if this week's menu is still missing during watch time, start a watch (one runs at a time).
async function kick(w = WORLD) {
  const date = watchTime(w.now());
  if (!date) return false;
  const miss = missing(await w.liveMenu(), date);
  if (!miss.length) return false;
  await w.dispatch('menu-watch.yml');
  w.notice('Menu watch', `this week's ${miss.join(' + ')} menu is missing → watching`);
  return true;
}

if (require.main === module) {
  if (process.argv[2] === 'kick') kick().catch((e) => notice('Menu watch', `not started: ${e.message}`)); // never fails the deploy
  else watch().catch((e) => { console.error(e); process.exitCode = 1; });
}
module.exports = { watch, kick, missing, findNew, watchTime, schoolDay, POLL_MIN, MAX_H };
