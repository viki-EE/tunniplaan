'use strict';
// What only a person can update (www.tallinn.ee blocks GitHub, and the school year's dates are typed in by hand):
// checked every week by .github/workflows/upkeep.yml, which keeps one GitHub issue "Upkeep" open while anything is
// due (GitHub e-mails the owner) and closes it when all is done.
//   node scripts/upkeep.js           print what's due
//   (in Actions, with GITHUB_TOKEN)  open / update / close the issue
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
const day = (iso) => Math.round(Date.parse(iso + 'T12:00:00Z') / 864e5);
const TITLE = 'Upkeep: things to update by hand';

function due(today = new Date().toISOString().slice(0, 10)) {
  const out = [];
  // the school news copy (seed/news.json): home shows it while it's at most 45 days old
  const news = JSON.parse(fs.readFileSync(path.join(ROOT, 'seed', 'news.json'), 'utf8')), age = day(today) - day(news.asOf);
  if (age > 30) out.push(`**School news**: the copy is ${age} days old (from ${news.asOf}); after 45 days the home page shows only a link to the school's news. Refresh \`seed/news.json\` (ask Claude: "refresh the school news").`);
  // the school year's dates: BREAKS ends with the summer break; a month before it starts, next year's are needed
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const breaks = JSON.parse(html.match(/const BREAKS = (\[[^\n]*\]);/)[1].replace(/'/g, '"'));
  const summer = breaks.filter((b) => b[2] === 4).sort((a, b) => b[0].localeCompare(a[0]))[0], last = breaks.reduce((a, b) => (b[1] > a ? b[1] : a), '');
  if (summer && day(today) >= day(summer[0]) - 30 && !breaks.some((b) => b[0] > summer[1]))
    out.push(`**Next school year** (from ${summer[1].slice(0, 4)}): ${day(today) > day(last) ? 'the dates on the site have run out. ' : ''}Update in \`public/index.html\`: \`BREAKS\`, \`SCHOOL_DATES\`, \`COURSE_ENDS\`, \`LUNCH\` / \`LUNCH_X\`, \`CLASS_TEACHERS\` and \`SCHOOL_INFO\` from the school's pages (ask Claude: "update the school year data").`);
  // menus in the archive the reader couldn't read (the archive run is red too)
  const ixf = path.join(ROOT, 'archive', 'menus', 'index.json');
  if (fs.existsSync(ixf)) {
    const bad = JSON.parse(fs.readFileSync(ixf, 'utf8')).filter((e) => e.problems && e.problems.length);
    if (bad.length) out.push(`**Menus not read right** (${bad.length}): ${bad.slice(0, 5).map((e) => '`' + e.name + '`').join(', ')}${bad.length > 5 ? ' …' : ''}. The site shows them as the PDF's text; fix \`parseTable\` in \`scripts/menu.js\` (ask Claude: "the menu archive is red").`);
  }
  return out;
}

// one open issue while something is due, updated in place; closed when nothing is
async function sync(items, { token = process.env.GITHUB_TOKEN, repo = process.env.GITHUB_REPOSITORY, api = process.env.GITHUB_API_URL || 'https://api.github.com', request = fetch } = {}) {
  const h = { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'tunniplaan-upkeep', 'content-type': 'application/json' };
  const call = async (method, p, body) => { const r = await request(`${api}/repos/${repo}${p}`, { method, headers: h, body: body && JSON.stringify(body) }); if (!r.ok) throw new Error(`${method} ${p}: HTTP ${r.status}`); return r.json(); };
  const open = (await call('GET', '/issues?state=open&per_page=100')).find((i) => i.title === TITLE && !i.pull_request);
  const body = `${items.map((x) => '- ' + x).join('\n')}\n\n_Checked every week by the Upkeep workflow; this issue closes itself when everything is done._`;
  if (items.length && !open) { await call('POST', '/issues', { title: TITLE, body }); return 'opened'; }
  if (items.length && open.body !== body) { await call('PATCH', `/issues/${open.number}`, { body }); return 'updated'; }
  if (!items.length && open) { await call('PATCH', `/issues/${open.number}`, { state: 'closed', state_reason: 'completed' }); return 'closed'; }
  return items.length ? 'unchanged' : 'nothing due';
}

module.exports = { due, sync, TITLE };
if (require.main === module) {
  const items = due();
  console.log(items.length ? items.map((x) => '- ' + x).join('\n') : 'Nothing due.');
  if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPOSITORY) sync(items).then((r) => console.log('Issue:', r)).catch((e) => { console.error(e.message); process.exitCode = 1; });
}
