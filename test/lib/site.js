'use strict';
// Builds the GitHub Pages version of the site into a temp folder (public/ + static-api.js + data/*.json from the
// bundled seed timetable, the menu fixtures and seed/news.json) and serves it on localhost, like the real Pages deploy.
const fs = require('fs'), path = require('path'), os = require('os'), http = require('http');
const ROOT = path.join(__dirname, '../..');

function menuData() {
  const m = require('../../scripts/menu.js'), tr = require('../../scripts/menu-i18n.js');
  const mk = (f, kind, from, to) => ({ kind, label: kind, url: 'https://files.tallinn.ee/x.pdf', from, to, head: [], text: '', ...m.parseTable(fs.readFileSync(path.join(ROOT, 'test/fixtures', f), 'utf8')) });
  const data = { fetchedAt: '2026-11-29T10:00:00Z', source: m.MENU_URL, weeks: [mk('koolilouna-30_11-04_12_2026.txt', 'lunch', '2026-11-30', '2026-12-04'), mk('pikapaev-01_12-04_12_2026.txt', 'after', '2026-12-01', '2026-12-04')] };
  tr.translateMenu(data);
  return data;
}

// every menu in archive/menus/ (scripts/menu-archive.js) as the build would publish it, each with its own PDF link
function archiveMenu() {
  const m = require('../../scripts/menu.js'), tr = require('../../scripts/menu-i18n.js'), D = path.join(ROOT, 'archive/menus');
  const weeks = JSON.parse(fs.readFileSync(path.join(D, 'index.json'), 'utf8')).map((e) => {
    const text = fs.readFileSync(path.join(D, e.file + '.txt'), 'utf8'), tb = m.parseTable(text), w = { kind: e.kind, label: e.name, url: 'https://files.tallinn.ee/' + e.file + '.pdf', from: e.from, to: e.to, head: [], text: '' };
    Object.assign(w, tb || m.splitDays(text) || { days: null, text });
    w.problems = m.checkWeek(w, text); delete w.unsure;
    return w;
  });
  return tr.translateMenu({ fetchedAt: '2026-12-07T10:00:00Z', source: m.MENU_URL, weeks });
}

function build(dir) {
  dir = dir || fs.mkdtempSync(path.join(os.tmpdir(), 'tp-site-'));
  fs.cpSync(path.join(ROOT, 'public'), dir, { recursive: true });
  fs.mkdirSync(path.join(dir, 'data'), { recursive: true });
  const tt = JSON.parse(fs.readFileSync(process.env.TIMETABLE ? path.resolve(process.env.TIMETABLE) : path.join(ROOT, 'seed/timetable.json'), 'utf8')); tt.fetchedAt = new Date().toISOString();
  const w = (f, x) => fs.writeFileSync(path.join(dir, 'data', f), JSON.stringify(x));
  w('timetable.json', tt); w('menu.json', menuData()); w('menu-history.json', require('../../scripts/menu-history.js').build(menuData())); w('events.json', []); w('changes.json', []);
  fs.copyFileSync(path.join(ROOT, 'seed/news.json'), path.join(dir, 'data/news.json'));
  w('meta.json', { school: { lat: 59.41, lon: 24.65 }, stops: [], ttFetchedAt: tt.fetchedAt, scraped: true });
  const ix = path.join(dir, 'index.html');
  fs.writeFileSync(ix, fs.readFileSync(ix, 'utf8').replace('<script>', '<script src="static-api.js"></script>\n<script>'));
  return dir;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff': 'font/woff', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.ics': 'text/calendar' };
/** Serves dir; resolves to { url, close, hits } (hits counts requests per path, for budget checks). */
function serve(dir, port = 0) {
  const hits = new Map();
  const srv = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x'); let p = decodeURIComponent(u.pathname); if (p.endsWith('/')) p += 'index.html';
    hits.set(p, (hits.get(p) || 0) + 1);
    const f = path.join(dir, path.normalize(p));
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((ok) => srv.listen(port, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, close: () => new Promise((r) => srv.close(r)), hits, dir })));
}

module.exports = { build, serve, menuData, archiveMenu };
