'use strict';
process.env.TZ = 'Europe/Tallinn';
// Calendar subscriptions (.ics, built by scripts/extras.js for every class, teacher and room) and the page's
// own "export to calendar". Checks them against RFC 5545 and against the page:
//   syntax: CRLF only, ≤75 octets per line, BEGIN/END nesting, required properties, unique UIDs,
//           TZID points to a VTIMEZONE, escaped text round-trips, RRULE/EXDATE formats
//   meaning: expand every event over the whole term (RRULE weekly + EXDATE) and compare with what the page
//           shows for each date: same lessons, same start and end (lunch!), nothing on holidays and breaks,
//           12th grade keeps its lessons in the spring break
const fs = require('fs'), path = require('path');
const { loadPage, seed, reporter, HTML } = require('./lib/page');
const X = require('../scripts/extras.js');

const R = reporter('calendars');
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return isoOf(d); };
const wdOf = (s) => (new Date(s + 'T12:00:00').getDay() + 6) % 7;

/** Parses an .ics text; reports syntax problems; returns the unfolded components. */
function parse(text, name) {
  R.check(/\r\n$/.test(text), 'ics-crlf', `${name}: doesn't end with CRLF`);
  R.check(!/[^\r]\n/.test(text) && !/\r(?!\n)/.test(text), 'ics-crlf', `${name}: bare LF or CR`);
  const phys = text.replace(/\r\n$/, '').split('\r\n');
  phys.forEach((l, i) => R.check(Buffer.byteLength(l) <= 75, 'ics-fold', `${name}: line ${i + 1} is ${Buffer.byteLength(l)} octets`));
  // a fold must not split a UTF-8 character (we fold on characters, so every piece is valid UTF-8 on its own)
  const lines = []; for (const l of phys) { if (l.startsWith(' ') || l.startsWith('\t')) { if (R.check(lines.length, 'ics-fold', `${name}: continuation first`)) lines[lines.length - 1] += l.slice(1); } else lines.push(l); }
  const root = { name: 'ROOT', props: [], kids: [] }, stack = [root];
  for (const l of lines) {
    const m = l.match(/^([A-Z][A-Z0-9-]*)((?:;[A-Z0-9-]+=(?:"[^"]*"|[^;:,]*)(?:,(?:"[^"]*"|[^;:,]*))*)*):(.*)$/);
    if (!R.check(m, 'ics-line', `${name}: bad content line "${l.slice(0, 60)}"`)) continue;
    const [, prop, params, value] = m;
    if (prop === 'BEGIN') { const c = { name: value, props: [], kids: [] }; stack[stack.length - 1].kids.push(c); stack.push(c); continue; }
    if (prop === 'END') { const c = stack.pop(); R.check(c && c.name === value, 'ics-nesting', `${name}: END:${value} closes ${c && c.name}`); continue; }
    const p = {}; for (const [, k, v] of params.matchAll(/;([A-Z0-9-]+)=("[^"]*"|[^;:]*)/g)) p[k] = v;
    stack[stack.length - 1].props.push({ prop, params: p, value });
  }
  R.check(stack.length === 1, 'ics-nesting', `${name}: ${stack.length - 1} components left open`);
  const cal = root.kids[0];
  R.check(root.kids.length === 1 && cal && cal.name === 'VCALENDAR', 'ics-structure', `${name}: not one VCALENDAR`);
  return cal || { props: [], kids: [] };
}
const get = (c, k) => (c.props.find((p) => p.prop === k) || {});
const all = (c, k) => c.props.filter((p) => p.prop === k);
const unesc = (s) => s.replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
const dt = (v) => { const m = v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)$/); return m && { d: `${m[1]}-${m[2]}-${m[3]}`, min: +m[4] * 60 + +m[5], z: !!m[7] }; };

(async () => {
  const tt0 = seed(), P = await loadPage({ settings: { lang: 'et' } });
  const breaks = X.breaksFromIndex(HTML), lunch = X.lunchFromIndex(HTML);
  P.ev(`globalThis.__C = {
    sel(type, id) { S.sel = { type, id }; S.wk = 0; },
    // what the page shows on date d: [start, end, subject] per lesson (merged blocks are split back into lessons)
    day(d) { window.__NOW = d + 'T07:00:00'; if (noSchool(d)) return []; const e = entOf(S.sel.type, S.sel.id);
      return lessonsFor(e).filter(visW).filter((l) => l.d === (new Date(d + 'T12:00:00').getDay() + 6) % 7 && !breakSkips(l, d)).map((l) => [...lspan(l), subj(l).name]); },
    exportIcs() { const e = entOf(S.sel.type, S.sel.id); return buildICS(e, lessonsFor(e).filter(visW)); },
  }`);
  const C = P.ctx.__C;
  let files = 0, events = 0, occurrences = 0, ranges = [];
  // 1) the real timetable (first half-year); 2) the same lessons stretched over the whole school year, so the
  // winter and spring breaks (12th grade: no spring break) are inside the calendar too
  const tt1 = JSON.parse(JSON.stringify(tt0)); tt1.timetable.name = '2026_2027 (01. 09. 2026 - 18. 06. 2027)';
  for (const [tt, pick] of [[tt0, () => true], [tt1, (type, x) => type === 'teacher' || /^(9|1[0-2])/.test(x.short)]]) {
  const { from, to } = X.termRange(tt); ranges.push(`${from} – ${to}`);
  const ents = [...tt.classes.map((x) => ['class', x]), ...tt.teachers.map((x) => ['teacher', x]), ...tt.rooms.map((x) => ['room', x])].filter(([type, x]) => pick(type, x));
  for (const [type, ent] of ents) {
    const name = `${X.icsName(type, ent.id)} (${ent.short || ent.name})`;
    const text = X.buildIcs(tt, type, ent, breaks, lunch); files++;
    const cal = parse(text, name);
    R.check(get(cal, 'VERSION').value === '2.0' && get(cal, 'PRODID').value, 'ics-structure', `${name}: VERSION/PRODID`);
    const tzids = new Set(cal.kids.filter((k) => k.name === 'VTIMEZONE').map((k) => get(k, 'TZID').value));
    const uids = new Set(), expanded = new Map(); // date → [[start, end, summary]]
    for (const ev of cal.kids.filter((k) => k.name === 'VEVENT')) {
      events++;
      const uid = get(ev, 'UID').value;
      R.check(uid && !uids.has(uid), 'ics-uid', `${name}: UID ${uid} missing or repeated`); uids.add(uid);
      R.check(get(ev, 'DTSTAMP').value && dt(get(ev, 'DTSTAMP').value).z, 'ics-structure', `${name}: DTSTAMP must be UTC`);
      const s = get(ev, 'DTSTART'), e = get(ev, 'DTEND');
      R.check(tzids.has(s.params.TZID) && tzids.has(e.params.TZID), 'ics-tz', `${name}: TZID ${s.params.TZID} has no VTIMEZONE`);
      const a = dt(s.value), b = dt(e.value);
      if (!R.check(a && b && a.d === b.d && b.min > a.min, 'ics-time', `${name} ${uid}: DTSTART ${s.value} DTEND ${e.value}`)) continue;
      const rr = get(ev, 'RRULE').value || '', until = (rr.match(/UNTIL=(\d{8}T\d{6}Z)/) || [])[1];
      R.check(/^FREQ=WEEKLY;UNTIL=\d{8}T\d{6}Z$/.test(rr), 'ics-rrule', `${name}: RRULE ${rr}`);
      const ex = new Set(all(ev, 'EXDATE').flatMap((x) => { R.check(x.params.TZID === s.params.TZID, 'ics-tz', `${name}: EXDATE TZID`); return x.value.split(',').map((v) => { const q = dt(v); R.check(q && q.min === a.min, 'ics-exdate', `${name}: EXDATE ${v} isn't at the start time`); return q && q.d; }); }));
      for (const x of ex) R.check(x && wdOf(x) === wdOf(a.d) && x >= a.d, 'ics-exdate', `${name}: EXDATE ${x} not an occurrence`);
      const sum = unesc(get(ev, 'SUMMARY').value || '');
      R.check(sum && !/undefined|null|NaN/.test(sum), 'ics-text', `${name}: SUMMARY "${sum}"`);
      { const g = (sum.match(/ \((.*)\)$/) || [])[1]; if (g) { const parts = g.split(', '); R.check(new Set(parts).size === parts.length, 'ics-groups', `${name}: repeated group names in "${sum}"`); R.check(!parts.includes(sum.replace(/ \(.*\)$/, '')), 'ics-groups', `${name}: group named like the subject in "${sum}"`); } }
      R.check(!/(^|[^\\])[;,]/.test((get(ev, 'SUMMARY').value || '') + (get(ev, 'LOCATION').value || '').replace(/\\,/g, '')), 'ics-escape', `${name}: unescaped ; or , in "${get(ev, 'SUMMARY').value}"`);
      const last = until ? `${until.slice(0, 4)}-${until.slice(4, 6)}-${until.slice(6, 8)}` : to;
      for (let d = a.d; d <= last; d = addDays(d, 7)) {
        if (ex.has(d)) continue;
        occurrences++;
        if (!expanded.has(d)) expanded.set(d, []);
        expanded.get(d).push([a.min, b.min, sum]);
      }
    }
    // compare with the page, date by date, over the whole term
    C.sel(type, ent.id);
    // same times; the summary is the subject, plus the group in brackets when there is one
    const hm = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
    const key = (xs) => xs.map(([s, e, n]) => `${hm(s)}–${hm(e)} ${n}`).sort().join(' | ');
    const same = (p, q) => p.length === q.length && [...p].sort().every((x, i) => { const y = [...q].sort()[i]; return x[0] === y[0] && x[1] === y[1]; }) &&
      p.every(([s, e, n]) => q.some(([s2, e2, n2]) => s === s2 && e === e2 && (n2 === n || n2.startsWith(n + ' ('))));
    const byTime = (xs) => xs.map((x) => x).sort((x, y) => x[0] - y[0] || x[1] - y[1]);
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const page = byTime(wdOf(d) < 5 ? C.day(d) : []), ics = byTime(expanded.get(d) || []);
      R.check(same(page, ics), 'ics-vs-page', () => `${name} ${d}:\n      page ${key(page) || '—'}\n      ics  ${key(ics) || '—'}`);
    }
    // the page's own "add to calendar" export for the same entity: syntax only (it's a weekly series)
    if (type !== 'room' && tt === tt0) { const ex = parse(C.exportIcs(), name + ' [export]'); R.check(ex.kids.filter((k) => k.name === 'VEVENT').length > 0 || !expanded.size, 'ics-export', `${name}: export has no events`); }
  }
  }
  const tt = tt0;
  // 12th grade really keeps the spring break, 11th grade doesn't
  const g12 = tt.classes.find((c) => /^12/.test(c.short)), g11 = tt.classes.find((c) => /^11/.test(c.short));
  if (g12 && g11) {
    const has = (c, d) => { C.sel('class', c.id); return C.day(d).length > 0; };
    R.check(has(g12, '2027-04-13') !== has(g11, '2027-04-13') || !has(g12, '2027-04-06'), 'spring-break', `12th grade vs 11th grade in the spring break`);
  }
  R.done(`${files} calendars, ${events} events, ${occurrences} lesson dates compared with the page (${ranges.join(', ')})`);
})().catch((e) => { console.error('FAIL calendars (crashed)\n', e); process.exitCode = 1; });
