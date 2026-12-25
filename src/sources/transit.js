// Buses and light rail. All four agencies speak the same format (GTFS-Realtime), so one reader does for all.
import { ask } from '../ask.js';
import { transit } from '../protobuf.js';
import { learn } from './agencies.js';

const RAPID = { 100512: 'A', 102548: 'B', 102576: 'C', 102581: 'D', 102615: 'E', 102619: 'F', 102745: 'G', 102736: 'H' };
const CT = { // where each Community Transit line goes, read from their own maps
  701: ['Swift Blue', 'Shoreline North/185th', 'Everett Station'], 702: ['Swift Green', 'Canyon Park', 'Seaway Transit Center'], 703: ['Swift Orange', 'Edmonds College', 'McCollum Park'], 101: [0, 'Aurora Village', 'Mariner Park & Ride'], 102: [0, 'Edmonds Station', 'Lynnwood City Center'], 103: [0, 'Lynnwood City Center', 'Hardeson Road'], 106: [0, 'UW Bothell', 'Mariner Park & Ride'], 109: [0, 'Ash Way Park & Ride', 'Lake Stevens'], 112: [0, 'Mountlake Terrace', 'Ash Way Park & Ride'], 114: [0, 'Aurora Village', 'Lynnwood City Center'], 117: [0, 'Lynnwood City Center', 'Mukilteo Ferry'], 119: [0, 'Mountlake Terrace', 'Ash Way Park & Ride'], 120: [0, 'Lynnwood City Center', 'UW Bothell'], 121: [0, 'UW Bothell', 'Ash Way Park & Ride'], 130: [0, 'Edmonds Station', 'Lynnwood City Center'], 166: [0, 'Edmonds Station', 'Cathcart Park & Ride'], 201: [0, 'Lynnwood City Center', 'Smokey Point'], 202: [0, 'Lynnwood City Center', 'Smokey Point'], 209: [0, 'Lake Stevens', 'Smokey Point'], 220: [0, 'Smokey Point', 'Arlington'], 222: [0, 'Tulalip', 'Marysville'], 240: [0, 'Stanwood', 'Smokey Point'], 271: [0, 'Everett Station', 'Gold Bar'], 280: [0, 'Everett Station', 'Granite Falls'], 905: [0, 'Lynnwood City Center', 'Stanwood'], 909: [0, 'Edmonds Station', 'Mountlake Terrace']
};
const HUB = { 2838: 'Everett Station', 2861: 'Everett Station', 2344: 'Everett Station', 3227: 'Lynnwood City Center', 3244: 'Lynnwood City Center', 2543: 'Lynnwood City Center', 2035: 'Lynnwood City Center', 1436: 'Edmonds Station', 3264: 'Mukilteo Ferry', 3035: 'Canyon Park', 3017: 'Seaway Transit Center', 3222: 'Edmonds College', 3224: 'McCollum Park', 2097: 'Mountlake Terrace', 2229: 'UW Bothell', 1711: 'Stanwood', 1847: 'Smokey Point', 2058: 'Smokey Point', 2162: 'Ash Way Park & Ride', 3239: 'Ash Way Park & Ride', 2106: 'Mariner Park & Ride', 2103: 'Mariner Park & Ride', 2665: 'Lake Stevens', 2666: 'Lake Stevens', 3313: 'Aurora Village', 890: 'Granite Falls' };

const plain = (id, short, by, v, N) => { const n = N.routes.get(id + ':' + v.trip.route); return { line: n && id + ':' + n, sign: n, name: `${short} bus${n ? ' ' + n : ''}`, to: N.trips.get(id + ':' + v.trip.id), by }; };
const NAME = {
  ct: (v, N) => { const r = CT[v.trip.route], st = /^5/.test(v.trip.route || ''); return { line: v.trip.route, name: r?.[0] || (v.trip.route ? 'Bus ' + v.trip.route : 'Bus'), frm: r?.[v.trip.dir ? 1 : 2], to: r?.[v.trip.dir ? 2 : 1] || N.trips.get('ct:' + v.trip.id), by: st ? 'Sound Transit Express' : 'Community Transit' }; },
  kcm: (v, N) => { const k = RAPID[v.trip.route], n = N.routes.get('kcm:' + v.trip.route), st = /^5\d\d$/.test(n || ''); return { line: k ? k + ' Line' : n && 'kcm:' + n, sign: k || n, name: k ? `RapidRide ${k} Line` : n ? (st ? 'ST Express ' : 'Metro bus ') + n : 'Metro bus', to: N.trips.get('kcm:' + v.trip.id), by: st ? 'Sound Transit Express' : 'King County Metro', note: k || n ? undefined : 'Route number not known yet' }; },
  link: v => { const r = v.trip.route, one = r === '100479', two = r === '2LINE', t = r === 'TLINE', far = one ? 'Federal Way' : 'Redmond'; return { kind: /^SNDR/.test(r) ? 'train' : 'rail', line: one ? '1 Line' : two ? '2 Line' : t ? 'T Line' : r === 'SNDR_EV' ? 'N Line' : r === 'SNDR_TL' ? 'S Line' : r, name: one ? 'Link 1 Line' : two ? 'Link 2 Line' : t ? 'Tacoma T Line' : 'Sounder', frm: one || two ? (v.trip.dir ? far : 'Lynnwood City Center') : undefined, to: one || two ? (v.trip.dir ? 'Lynnwood City Center' : far) : undefined, by: 'Sound Transit' }; },
  et: (v, N) => { const n = N.routes.get('et:' + v.trip.route); return { line: n && 'et:' + n, sign: n, name: 'Everett bus' + (n ? ' ' + n : ''), to: N.trips.get('et:' + v.trip.id), by: 'Everett Transit' }; },
  it: (v, N) => plain('it', 'Intercity', 'Intercity Transit', v, N), kt: (v, N) => plain('kt', 'Kitsap', 'Kitsap Transit', v, N)
};

const lineId = (id, r, N) => id === 'kcm' ? (RAPID[r] ? RAPID[r] + ' Line' : N.routes.has('kcm:' + r) ? 'kcm:' + N.routes.get('kcm:' + r) : null) : id === 'ct' || id === 'link' ? r : N.routes.has(id + ':' + r) ? id + ':' + N.routes.get(id + ':' + r) : null;
function teach(ctx, alerts) { // what Metro's notices have taught us is kept on disk and grows over time; its timetable file, when we have it, wins
  const N = ctx.names, f = 'metro-numbers.json'; if (!N.taught) { N.taught = { routes: {}, stops: {} }; try { Object.assign(N.taught, JSON.parse(ctx.disk.get(f, 200 * 86400) || '{}')); } catch {} }
  if (alerts.length) { const l = learn(alerts); Object.assign(N.taught.routes, Object.fromEntries(l.routes)); Object.assign(N.taught.stops, Object.fromEntries(l.stops)); ctx.disk.put(f, JSON.stringify(N.taught)); }
  for (const r in N.taught.routes) if (!N.routes.has('kcm:' + r)) N.routes.set('kcm:' + r, N.taught.routes[r]); for (const s in N.taught.stops) if (!N.stops.has('kcm:' + s)) N.stops.set('kcm:' + s, N.taught.stops[s]);
}

function agency(o) {
  return {
    whole: false, group: 'Buses and trains', ...o,
    async read(ctx) {
      const [vb, tb, ab] = await Promise.all([ask(o.at.vehicles, ctx), ask(o.at.trips, ctx).catch(() => null), ctx.job.asked % 15 === 1 && o.at.alerts ? ask(o.at.alerts, ctx).catch(() => null) : null]);
      const v = transit(vb), soon = new Map(), now = ctx.world.now(), names = ctx.names.stops;
      const told = ab ? transit(ab).alerts : []; if (o.id === 'kcm') teach(ctx, told);
      if (tb) for (const u of transit(tb).trips) { const list = u.stops.map(s => [s.at, names.get(o.id + ':' + s.stop) || (o.id === 'ct' ? HUB[s.stop] : null), s.hasDelay ? s.delay : null]).filter(s => s[0] && s[1] && s[0] > now - 30); soon.set(u.trip.id, { next: list.slice(0, 40).map(s => [s[0], s[1]]), late: list.find(s => s[2] != null)?.[2] }); }
      const things = [];
      for (const x of v.vehicles) {
        if (!x.trip.id && !x.trip.route) continue; const n = NAME[o.id](x, ctx.names), s = soon.get(x.trip.id);
        things.push({ id: `${o.id}:${x.id}`, kind: 'bus', beat: 30, trip: x.trip.id, ...n, hdg: x.hdg || undefined, next: s?.next || [], late: o.id === 'ct' ? undefined : s?.late, path: [[x.time, +x.lat.toFixed(5), +x.lon.toFixed(5), null, x.speed ? x.speed * 1.944 : null]] });
      }
      for (const a of told) { const w = a.when.find(q => q[0] <= now && q[1] > now); if (a.when.length && !w) continue; things.push({ id: `${o.id}:note:${a.id}`, kind: 'notice', beat: 3600, t: now, name: a.title.slice(0, 220), say: a.text.replace(/\s+/g, ' ').slice(0, 600), lines: [...new Set(a.about.map(q => q.route && lineId(o.id, q.route, ctx.names)).filter(Boolean))].slice(0, 30), by: o.name, until: w && w[1] < 4e9 ? w[1] : now + 3600 }); }
      return { things, say: v.vehicles.length ? '' : 'answered, but nothing is running right now' };
    }
  };
}
const S3 = 'https://s3.amazonaws.com/';
export default [
  agency({ id: 'ct', name: 'Community Transit', gives: 'Buses in Snohomish County, with arrivals', every: 20, credit: 'Community Transit', at: { vehicles: S3 + 'commtrans-realtime-prod/vehiclepositions.pb', trips: S3 + 'commtrans-realtime-prod/tripupdates.pb', alerts: S3 + 'commtrans-realtime-prod/alerts.pb' } }),
  agency({ id: 'link', name: 'Sound Transit', gives: 'Link light rail, with arrivals', every: 20, credit: 'Sound Transit', at: { vehicles: 'https://feeds.soundtransit.org/vehicle_positions.pb', trips: 'https://feeds.soundtransit.org/trip_updates.pb', alerts: S3 + 'st-service-alerts-prod/alerts.pb' } }),
  agency({ id: 'et', name: 'Everett Transit', gives: 'Buses in Everett', every: 30, credit: 'Everett Transit', at: { vehicles: 'https://everett.mapstrat.com/current/gtfrealtime_VehiclePositions.bin', trips: 'https://everett.mapstrat.com/current/gtfrealtime_TripUpdates.bin', alerts: 'https://everett.mapstrat.com/current/gtfrealtime_ServiceAlerts.bin' } }),
  agency({ id: 'kcm', name: 'King County Metro', gives: 'Buses in King County', every: 20, credit: 'King County Metro', at: { vehicles: S3 + 'kcm-alerts-realtime-prod/vehiclepositions.pb', trips: S3 + 'kcm-alerts-realtime-prod/tripupdates.pb', alerts: S3 + 'kcm-alerts-realtime-prod/alerts.pb' } }),
  agency({ id: 'it', name: 'Intercity Transit', gives: 'Buses around Olympia', every: 30, proof: 'docs', credit: 'Intercity Transit', at: { vehicles: 'https://its.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition', trips: 'https://its.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=TripUpdate' } }),
  agency({ id: 'kt', name: 'Kitsap Transit', gives: 'Buses around Bremerton', every: 30, proof: 'docs', credit: 'Kitsap Transit', at: { vehicles: 'https://kttracker.com/gtfsrt/vehicles', trips: 'https://kttracker.com/gtfsrt/trips' } })
];
