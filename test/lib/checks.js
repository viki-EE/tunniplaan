'use strict';
// In-page checks shared by the browser tests (each is a string to pass to page.evaluate):
// LAYOUT (nothing sticks out sideways, no text cut without "…", no undefined/NaN), A11Y(phone) (names, targets, ids),
// CONTRAST (WCAG contrast of every piece of text as rendered).
const LAYOUT = `(() => {
  const out = [], W = innerWidth, name = (e) => (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase());
  const skip = (e) => e.closest('.gridwrap,.days,.seg,.mine,.favs,.depgrid,.results,.stt,.stripw,.strip,[aria-hidden=true]');
  // focus mode covers the whole screen (and goes fullscreen, which can lay the page behind it out at another width): only it counts
  const top = document.querySelector('#focus.open');
  for (const e of (top || document.body).querySelectorAll('*')) {
    const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || (cs.position === 'fixed' && !e.closest('.sheet,.bnav,.top'))) continue;
    if (skip(e)) continue;
    if (r.right > W + 1 || r.left < -1) { out.push('sticks out: ' + name(e) + ' ' + Math.round(r.left) + '…' + Math.round(r.right) + ' of ' + W); continue; }
    if (!e.children.length && e.textContent.trim() && e.scrollWidth > e.clientWidth + 1 && /hidden|clip/.test(cs.overflow + cs.overflowX) && cs.textOverflow !== 'ellipsis' && cs.webkitLineClamp === 'none')
      out.push('text cut: ' + name(e) + ' "' + e.textContent.trim().slice(0, 30) + '"');
  }
  if (!top && document.documentElement.scrollWidth > W + 1) out.push('page scrolls sideways: ' + document.documentElement.scrollWidth + ' > ' + W);
  const txt = document.body.innerText; const m = txt.match(/.{0,30}(\\bundefined\\b|\\bNaN\\b|\\[object |\\{[a-z_]+\\}).{0,20}/);
  if (m) out.push('text: …' + m[0] + '…');
  return [...new Set(out)].slice(0, 8);
})()`;

const A11Y = `((phone) => {
  const out = [], vis = (e) => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && !e.closest('[aria-hidden=true],[hidden],[inert]'); };
  const label = (e) => {
    const by = e.getAttribute('aria-labelledby'); if (by) return by.split(' ').map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
    if (e.getAttribute('aria-label')) return e.getAttribute('aria-label').trim();
    if (e.labels && e.labels.length) return [...e.labels].map((l) => l.textContent).join(' ').trim();
    const t = (e.innerText || e.textContent || '').trim(); if (t) return t;
    const img = e.querySelector('img[alt]'); if (img && img.alt.trim()) return img.alt.trim();
    return (e.getAttribute('title') || e.getAttribute('placeholder') || '').trim();
  };
  const what = (e) => e.tagName.toLowerCase() + (e.dataset.act ? '[act=' + e.dataset.act + ']' : '') + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : '');
  for (const e of document.querySelectorAll('button, a[href], [role=button], [role=switch], [role=tab], input:not([type=hidden]), select, textarea, [tabindex]:not([tabindex="-1"])')) {
    if (!vis(e)) continue;
    if (!label(e)) out.push('no name: ' + what(e) + ' ' + e.outerHTML.slice(0, 80));
    // name links inside a line of text (teacher, class, room in a lesson row) are inline targets, exempt in WCAG 2.5.8
    if (phone && !e.closest('p, .note, .lk-inline, small') && !(e.tagName === 'A' && e.classList.contains('lk'))) {
      const r = e.getBoundingClientRect();
      if (r.width < 24 || r.height < 24) out.push('small target: ' + what(e) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ' "' + label(e).slice(0, 20) + '"');
    }
  }
  for (const i of document.querySelectorAll('img')) if (vis(i) && !i.hasAttribute('alt')) out.push('img without alt: ' + i.src.slice(-30));
  const ids = new Map(); for (const e of document.querySelectorAll('[id]')) ids.set(e.id, (ids.get(e.id) || 0) + 1);
  for (const [id, n] of ids) if (n > 1) out.push('duplicate id: #' + id + ' ×' + n);
  for (const e of document.querySelectorAll('[aria-pressed],[aria-checked]')) { const v = e.getAttribute('aria-pressed') || e.getAttribute('aria-checked'); if (!/^(true|false|mixed)$/.test(v)) out.push('bad aria state: ' + what(e) + ' ' + v); }
  return [...new Set(out)].slice(0, 12);
})`;

const CONTRAST = `(() => {
  const out = [];
  const parse = (c) => { const m = c.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (top, bot) => { const a = top[3]; return [top[0] * a + bot[0] * (1 - a), top[1] * a + bot[1] * (1 - a), top[2] * a + bot[2] * (1 - a), 1]; };
  // the colour behind an element: walk up, blending translucent backgrounds; give up on images/gradients
  const bgOf = (e) => { const stack = []; for (let x = e; x; x = x.parentElement) { const cs = getComputedStyle(x); if (cs.backgroundImage !== 'none') return null; const c = parse(cs.backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 1) break; } }
    let c = [255, 255, 255, 1]; const root = parse(getComputedStyle(document.documentElement).backgroundColor); if (root && root[3] >= 1) c = root;
    for (let i = stack.length - 1; i >= 0; i--) c = blend(stack[i], c); return c; };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const e = n.parentElement; if (!e || !n.textContent.trim() || seen.has(e)) continue; seen.add(e);
    const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight * 3) continue;
    const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || e.closest('[aria-hidden=true],svg,.skel,option')) continue;
    // deliberately dimmed things (past lessons, disabled controls) are exempt, like WCAG's "inactive" components
    let dim = false; for (let x = e; x; x = x.parentElement) { if (parseFloat(getComputedStyle(x).opacity) < 1 || x.disabled || x.getAttribute('aria-disabled') === 'true' || (x.classList && (x.classList.contains('done') || x.classList.contains('past')))) { dim = true; break; } }
    if (dim) continue;
    const fg = parse(cs.color), bg = bgOf(e); if (!fg || !bg) continue;
    const c = blend(fg, bg), L1 = lum(c), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const px = parseFloat(cs.fontSize), large = px >= 24 || (px >= 18.66 && +cs.fontWeight >= 700);
    if (ratio < (large ? 3 : 4.5) - 0.01) out.push(ratio.toFixed(2) + ':1 ' + (typeof e.className === 'string' && e.className ? '.' + e.className.split(' ')[0] : e.tagName.toLowerCase()) + ' "' + n.textContent.trim().slice(0, 24) + '" ' + cs.color + ' on rgb(' + bg.slice(0, 3).map(Math.round).join(',') + ')');
  }
  return [...new Set(out)].slice(0, 10);
})()`;

module.exports = { LAYOUT, A11Y, CONTRAST };
