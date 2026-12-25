// What each bus agency's own timetable file tells us: the number on the front of the bus, stop names, where a trip ends, and the real shape of each line.
// The live feeds only carry inside codes. (Everett's route "15" is the bus with a 2 on the front, so guessing from the code would be wrong.)
import { unzip, rows, slim } from '../gtfs.js';
import { file, shapes } from './timetable.js';

const tidy = s => (s || '').replace(/\s+/g, ' ').replace(/ - [NSEW]B$/i, '').replace(/( -)? (Bay \w+|[A-Z]\d)$/i, '').trim().replace(/[A-Za-z']+/g, w => w === w.toUpperCase() && !/^([NS][EW]|TC|UW|SR|[NSEW]|P|R)$/.test(w) ? w[0] + w.slice(1).toLowerCase() : w).replace(/(\d)(St|Nd|Rd|Th)\b/g, (_, d, e) => d + e.toLowerCase()).replace(/ (And|Of|At|The|To) /g, m => m.toLowerCase());
const SWIFT = { 701: 'blue', 702: 'green', 703: 'orange' };
export function read(z, id, ctx, { ends = true } = {}) {
  const N = ctx.names, front = new Map(), lines = []; rows(z, 'routes.txt', ['route_id', 'route_short_name', 'route_long_name'], (r, n, l) => { n = n.trim() || l.trim(); if (n) { front.set(r, n); N.routes.set(id + ':' + r, n); } });
  rows(z, 'stops.txt', ['stop_id', 'stop_name'], (s, n) => N.stops.set(id + ':' + s, tidy(n)));
  rows(z, 'trips.txt', ['trip_id', 'trip_headsign'], (t, h) => { if (h.trim()) N.trips.set(id + ':' + t, tidy(h).replace(/^To /i, '')); });
  if (ends) { const last = new Map(); rows(z, 'stop_times.txt', ['trip_id', 'stop_id', 'stop_sequence'], (t, s, n) => { if (N.trips.has(id + ':' + t)) return; const q = last.get(t); if (!q || +n > q[0]) last.set(t, [+n, s]); }); for (const [t, [, s]] of last) N.trips.set(id + ':' + t, N.stops.get(id + ':' + s)); }
  const best = shapes(z, r => front.has(r)); for (const r in best) lines.push({ type: 'Feature', properties: { id: id === 'ct' ? r : `${id}:${front.get(r)}`, cls: SWIFT[r] && id === 'ct' ? 'big' : 'local', c: (id === 'ct' && SWIFT[r]) || 'bus', n: front.get(r) }, geometry: { type: 'LineString', coordinates: slim(best[r].line, 4e-5) } });
  return lines;
}

/** Metro's service notices name both the inside code and the number people know, so they teach us some of the numbers. */
export function learn(alerts) {
  const seen = new Map(), stops = new Map(), known = new Map(); for (const a of alerts) {
    for (const m of (a.title + ' ' + a.text).replace(/\s+/g, ' ').matchAll(/Stop #(\d+) (.+?) \([NSEW]B\)/g)) if (m[2].length < 60) stops.set(m[1], m[2]);
    const ids = [...new Set(a.about.map(q => q.route).filter(Boolean))], list = /Affected routes?:\s*(.+?)(?=\s+(?:Get|For|The|Stop|To|This|\*)|$)/.exec(a.text.replace(/\s+/g, ' ')), one = /^(?:Beginning [^,]+, )?(?:(ST) |Route )(\d{1,3})\b(?! and)/.exec(a.title.trim());
    const names = list ? [...list[1].matchAll(/RapidRide ([A-Z]) Line|(?:ST |DART )?(\d{1,3})\b/g)].map(m => m[1] ? m[1] + ' Line' : m[2]) : one ? [one[2]] : []; if (!ids.length || ids.length !== new Set(names).size) continue;
    for (const i of ids) seen.set(i, seen.has(i) ? seen.get(i).filter(n => names.includes(n)) : [...new Set(names)]);
  }
  for (let again = true; again;) { again = false; for (const [i, n] of seen) if (!known.has(i) && n.length === 1) { known.set(i, n[0]); again = true; for (const [j, o] of seen) if (j !== i && !known.has(j)) seen.set(j, o.filter(q => q !== n[0])); } } // once one is certain, strike it from the others
  return { routes: known, stops };
}

const OTD = 'https://www.soundtransit.org/';
const book = (id, name, url, o) => ({
  id: id + '-book', name: name + ' timetable', gives: 'Route numbers, stop names and line shapes', every: 21600, group: 'Buses and trains', credit: name, ...o,
  async read(ctx) { const z = unzip(await file(ctx, id + '-book.zip', url, 3)); (ctx.plan.local ??= {})[id] = read(z, id, ctx, o); ctx.plan.rev = (ctx.plan.rev || 0) + 1; return { things: [], quiet: true }; }
});
export default [
  book('et', 'Everett Transit', 'https://everett.mapstrat.com/current/google_transit.zip'),
  book('ct', 'Community Transit', OTD + 'GTFS-CT/current.zip', { proof: 'docs' }),
  book('kcm', 'King County Metro', OTD + 'GTFS-KCM/google_transit.zip', { ends: false, proof: 'docs' }),
  book('it', 'Intercity Transit', 'https://its.rideralerts.com/InfoPoint/gtfs-zip.ashx', { proof: 'docs' }),
  book('kt', 'Kitsap Transit', 'https://pride.kitsaptransit.com/gtfs/google_transit.zip', { proof: 'docs' })
];
