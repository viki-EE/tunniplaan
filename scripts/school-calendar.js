'use strict';
// School weeks, for knowing which weeks should have a canteen menu (scripts/menu-archive.js looks harder for the ones
// it hasn't found; scripts/menu-history.js tells the statistics page how many it has of how many).
// The school breaks are set by the ministry for all of Estonia ("Koolivaheajad", Riigi Teataja RT I, 19.03.2025, 5):
// earlier years are here, the current one is BREAKS in public/index.html. A school week = 3+ weekdays outside a break.
const fs = require('fs'), path = require('path');

const PAST = [
  // 2024/2025
  ['2024-10-21', '2024-10-27'], ['2024-12-23', '2025-01-05'], ['2025-02-24', '2025-03-02'], ['2025-04-14', '2025-04-20'], ['2025-06-10', '2025-08-31'],
  // 2025/2026
  ['2025-10-20', '2025-10-26'], ['2025-12-22', '2026-01-11'], ['2026-02-23', '2026-03-01'], ['2026-04-13', '2026-04-19'], ['2026-06-10', '2026-08-31'],
];
const FIRST_DAY = '2024-09-02'; // the first school day these breaks cover (2024/25)
function breaks() {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8'), m = html.match(/const BREAKS = (\[[^\n]*\]);/);
  const now = m ? JSON.parse(m[1].replace(/'/g, '"')).map((b) => [b[0], b[1]]) : [];
  return [...PAST, ...now];
}
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const mondayOf = (iso) => addDays(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
// the Mondays of the school weeks from..to (inclusive), oldest first; before the first year here: none
function schoolWeeks(from, to, B = breaks()) {
  const out = [], start = FIRST_DAY;
  for (let m = mondayOf(from < start ? start : from); m <= to; m = addDays(m, 7)) {
    const open = [0, 1, 2, 3, 4].map((k) => addDays(m, k)).filter((d) => !B.some(([a, b]) => d >= a && d <= b));
    if (open.length >= 3) out.push(m);
  }
  return out;
}
module.exports = { breaks, schoolWeeks, mondayOf, addDays, FIRST_DAY };
