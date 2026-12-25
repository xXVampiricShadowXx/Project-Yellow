// Timetables: the real shape of each rail and ferry line, station names, and today's sailings and Sounder trains.
import { ask } from '../ask.js';
import { unzip, rows, running, slim } from '../gtfs.js';
import { day, service } from '../when.js';

export const RAIL = { 100479: ['1 Line', 'link1'], '2LINE': ['2 Line', 'link2'], TLINE: ['T Line', 'orange'], SNDR_EV: ['N Line', 'sounder'], SNDR_TL: ['S Line', 'sounder'] };
const clean = s => s.trim().replace(/\s+Station$/, '');

export async function file(ctx, name, url, days = 1) { // keep a copy on disk so we ask at most once a day
  const got = ctx.disk.get(name, days * 86400); if (got) return got;
  try { const b = await ask(url, { ...ctx, seconds: 90, most: 90e6 }); unzip(b); ctx.disk.put(name, b); return b; } catch (e) { const old = ctx.disk.get(name, 30 * 86400); if (old) return old; throw e; }
}
export function shapes(z, route) { // the longest shape each route uses
  const by = {}; rows(z, 'trips.txt', ['route_id', 'shape_id'], (r, s) => { if (route(r) && s) (by[r] ??= new Map()).set(s, (by[r].get(s) || 0) + 1); });
  const want = new Map(); for (const r in by) for (const s of by[r].keys()) want.set(s, r);
  const pts = new Map(); rows(z, 'shapes.txt', ['shape_id', 'shape_pt_lat', 'shape_pt_lon', 'shape_pt_sequence'], (s, la, lo, n) => { if (want.has(s)) { let p = pts.get(s); if (!p) pts.set(s, p = []); p.push([+n, +(+lo).toFixed(5), +(+la).toFixed(5)]); } });
  const best = {}; for (const [s, p] of pts) { p.sort((a, b) => a[0] - b[0]); const line = p.map(q => [q[1], q[2]]), r = want.get(s); let len = 0; for (let i = 1; i < line.length; i++) len += Math.hypot((line[i][0] - line[i - 1][0]) * .67, line[i][1] - line[i - 1][1]); if (!best[r] || len > best[r].len) best[r] = { len, line }; }
  return best;
}
export default [{
  id: 'plan', name: 'Timetables', gives: 'Line shapes, stations, ferry sailings and Sounder times', every: 1800, group: 'Buses and trains', credit: 'Sound Transit and Washington State Ferries', whole: true,
  async read(ctx) {
    const now = ctx.world.now(), plan = ctx.plan, d0 = day(now - 4 * 3600), d1 = day(now + 20 * 3600);
    const [rb, fb] = await Promise.all([file(ctx, 'rail.zip', 'https://www.soundtransit.org/GTFS-rail/40_gtfs.zip', 3), file(ctx, 'ferry.zip', 'https://business.wsdot.wa.gov/Transit/csv_files/wsf/google_transit.zip', 1)]);
    const rail = unzip(rb), sea = unzip(fb), lines = [], stops = [], due = [];
    // rail: names, shapes, stations
    const shape = shapes(rail, r => RAIL[r]); for (const r in shape) lines.push({ type: 'Feature', properties: { id: RAIL[r][0], cls: 'big', c: RAIL[r][1], n: RAIL[r][0] }, geometry: { type: 'LineString', coordinates: slim(shape[r].line, 2e-5) } });
    const at = new Map(), of = new Map(), trip = new Map(), seen = new Set();
    rows(rail, 'stops.txt', ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], (id, n, la, lo) => { at.set(id, [clean(n), +la, +lo]); ctx.names.stops.set('link:' + id, clean(n)); });
    const days = [d0, d1].filter((d, i, a) => !i || d.key !== a[0].key).map(d => [d.key, running(rail, d.key, d.week)]);
    rows(rail, 'trips.txt', ['trip_id', 'route_id', 'service_id', 'trip_headsign', 'direction_id'], (t, r, s, h, dir) => { if (RAIL[r]) trip.set(t, [r, s, clean(h), dir]); });
    rows(rail, 'stop_times.txt', ['trip_id', 'stop_id', 'departure_time'], (t, s, dep) => {
      const q = trip.get(t); if (!q) return; const p = at.get(s); if (!p) return; const k = q[0] + p[0]; if (!seen.has(k)) { seen.add(k); stops.push({ type: 'Feature', properties: { l: RAIL[q[0]][0], c: RAIL[q[0]][1], n: p[0] }, geometry: { type: 'Point', coordinates: [p[2], p[1]] } }); }
      if (/^SNDR/.test(q[0]) && dep) for (const [key, on] of days) if (on.has(q[1])) due.push([service(key, dep), p[0], RAIL[q[0]][0], 'Sounder to ' + q[2], 'train']);
    });
    // ferries
    const dock = new Map(), route = new Map(), tr = new Map(), fdays = [d0, d1].map(d => [d.key, running(sea, d.key, d.week)]), calls = new Map();
    rows(sea, 'stops.txt', ['stop_id', 'stop_name', 'stop_lat', 'stop_lon'], (id, n, la, lo) => dock.set(id, { name: n.trim(), lat: +la, lon: +lo }));
    rows(sea, 'routes.txt', ['route_id', 'route_long_name'], (id, n) => route.set(id, n));
    const fs = shapes(sea, () => true), done = new Set();
    for (const r in fs) { const ends = (route.get(r) || '').split(' - ').map(s => s.trim()), k = ends.slice().sort().join('|'); if (done.has(k)) continue; done.add(k); lines.push({ type: 'Feature', properties: { id: 'f:' + k, cls: 'ferry', c: 'ferry', n: ends.join(' to ') }, geometry: { type: 'LineString', coordinates: slim(fs[r].line, 1e-4) } }); }
    rows(sea, 'trips.txt', ['trip_id', 'service_id', 'route_id'], (t, s, r) => { for (const [key, on] of fdays) if (on.has(s)) tr.set(t, [key, r]); });
    rows(sea, 'stop_times.txt', ['trip_id', 'stop_id', 'departure_time', 'stop_sequence'], (t, s, dep, n) => { if (tr.has(t)) (calls.get(t) || calls.set(t, []).get(t)).push([+n, s, dep]); });
    const sail = [], once = new Set(); for (const [t, c] of calls) { c.sort((a, b) => a[0] - b[0]); const a = dock.get(c[0][1])?.name, b = dock.get(c[c.length - 1][1])?.name, when = service(tr.get(t)[0], c[0][2]), k = when + a + b; if (!a || !b || once.has(k)) continue; once.add(k); sail.push([when, a, b]); }
    sail.sort((a, b) => a[0] - b[0]); due.sort((a, b) => a[0] - b[0]);
    Object.assign(plan, { rev: (plan.rev || 0) + 1, rail: lines, stops, sail, due: due.filter((q, i) => !i || q[0] !== due[i - 1][0] || q[1] !== due[i - 1][1]), docks: [...dock.values()], pairs: [...done].map(k => k.split('|')) });
    return { things: [], quiet: true, again: 1800 };
  }
}];
