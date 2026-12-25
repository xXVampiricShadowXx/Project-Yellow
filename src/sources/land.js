// The ground, the water and the air over them: tides, rivers, quakes, volcanoes, weather stations, warnings, snow stakes, air quality and the border.
import fs from 'node:fs';
import { ask, Trouble } from '../ask.js';
import { height, turns } from '../tide.js';
import { slim } from '../gtfs.js';
import { local } from '../when.js';
const FT = 3.28084, TIDE = JSON.parse(fs.readFileSync(new URL('../../data/tides.json', import.meta.url))).stations;
const secs = s => { const t = Date.parse(s) / 1000; return t > 1e9 ? t : null; };

const VOLCANO = { 'Baker': [48.777, -121.813], 'Glacier Peak': [48.112, -121.113], 'Rainier': [46.853, -121.76], 'St. Helens': [46.1914, -122.1956], 'Adams': [46.2024, -121.4909] };
const STAKE = { 791: [47.746, -121.093, 'Stevens Pass'], 908: [47.78, -121.7, 'Alpine Meadows'], 912: [47.684, -121.61, 'Skookum Creek'] };
const GATE = { 'Peace Arch': [49.0021, -122.7565], 'Pacific Highway': [49.002, -122.7353], 'Point Roberts': [49.0007, -123.0682], 'Lynden': [49.0024, -122.485], 'Sumas': [49.0026, -122.265] };
const FIELD = { KPAE: 'Paine Field', KAWO: 'Arlington airport', KBFI: 'Boeing Field', KSEA: 'Sea-Tac airport', KRNT: 'Renton airport', KNUW: 'Whidbey Island', KBLI: 'Bellingham airport', KTIW: 'Tacoma Narrows', KOLM: 'Olympia airport', KPWT: 'Bremerton airport', KCLM: 'Port Angeles airport', KUIL: 'Quillayute', KHQM: 'Hoquiam', KSMP: 'Stampede Pass', KEAT: 'Wenatchee airport', KYKM: 'Yakima airport', KMWH: 'Moses Lake', KGEG: 'Spokane airport', KPSC: 'Pasco airport' };

/** Ground shapes with far fewer points, small enough to send. */
export function thin(g, eps = .004) {
  const ring = r => { const p = slim(r.map(q => [+q[0].toFixed(4), +q[1].toFixed(4)]), eps); return p.length > 3 ? p : null; }, poly = p => { const o = ring(p[0]); return o ? [o] : null; };
  const all = g.type === 'Polygon' ? [poly(g.coordinates)] : g.type === 'MultiPolygon' ? g.coordinates.map(poly) : g.type === 'GeometryCollection' ? g.geometries.flatMap(q => thin(q, eps)?.coordinates || []) : [];
  const ok = all.filter(Boolean); return ok.length ? { type: 'MultiPolygon', coordinates: ok } : null;
}
export const inside = (g, la, lo) => g.coordinates.some(p => { let c = false; const r = p[0]; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > la) !== (r[j][1] > la) && lo < (r[j][0] - r[i][0]) * (la - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; });

const WAYS = { N: 'north', S: 'south', E: 'east', W: 'west' }; export const nearby = s => (s || '').replace(/^(\d+) km ([NSEW]{1,3}) of /, (_, k, d) => { const m = Math.max(1, Math.round(k * .621)), w = d.length === 3 ? d.slice(1) : d; return `${m} mile${m > 1 ? 's' : ''} ${[...w].map(c => WAYS[c]).join('')} of `; }); // "12 km WSW of" becomes "7 miles southwest of"
export default [{
  id: 'tide', name: 'Tide tables, worked out here', gives: 'The tide at 19 places, now and next', every: 360, group: 'Water', credit: 'NOAA', whole: false,
  async read(ctx) {
    const now = Math.floor(ctx.world.now()), at = now - now % 360;
    return TIDE.map(s => ({ id: 'tide:' + s.id, kind: 'tide', beat: 360, name: s.name, by: 'NOAA', unit: 'ft', at: [s.lat, s.lon], usual: +(s.high * FT).toFixed(2), reads: Array.from({ length: ctx.job.asked === 1 ? 9 : 2 }, (_, i) => [at - i * 360, +(height(s, at - i * 360) * FT).toFixed(2)]), next: turns(s, now, now + 30 * 3600).filter(q => q.t > now).slice(0, 4).map(q => [q.t, q.what, +(q.v * FT).toFixed(1)]) }));
  }
}, {
  id: 'level', name: 'NOAA tide gauges', gives: 'How high the water really is', every: 360, group: 'Water', credit: 'NOAA', whole: false,
  async read(ctx) {
    const out = [], has = ['9447130', '9444900', '9446484', '9449424', '9449880', '9444090', '9443090', '9442396', '9441102', '9440910']; let bad = 0;
    for (const id of has) { try { const d = await ask(`https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_level&date=latest&station=${id}&datum=MLLW&units=english&time_zone=gmt&format=json&application=live-map`, { ...ctx, as: 'json' }), q = d.data?.[0], s = TIDE.find(x => x.id === id), t = q && secs(q.t.replace(' ', 'T') + 'Z'), v = parseFloat(q?.v); if (t && Number.isFinite(v)) out.push({ id: 'tide:' + id, kind: 'tide', real: [t, v, +(v - height(s, t) * FT).toFixed(2)], joins: true }); } catch (e) { bad++; if (bad > 3) throw e; } }
    // The sea is one sheet of water, so a storm that lifts it at Seattle lifts it at Everett too. Everett has no live gauge of its own.
    const lift = out.find(q => q.id === 'tide:9447130')?.real; if (lift) for (const id of ['9447659', '9447773']) out.push({ id: 'tide:' + id, kind: 'tide', lift: [lift[0], lift[2], 'Seattle'], joins: true });
    return { things: out };
  }
}, {
  id: 'river', name: 'National Weather Service river gauges', gives: 'River levels, flood stages and forecasts', every: 600, group: 'Water', credit: 'NOAA and USGS', whole: true,
  async read(ctx) {
    const d = await ask('https://api.water.noaa.gov/nwps/v1/gauges?bbox.xmin=-124.9&bbox.ymin=45.5&bbox.xmax=-116.9&bbox.ymax=49.1&srid=EPSG_4326', { ...ctx, as: 'json', seconds: 60 }), out = [], stage = ctx.job.stage ??= JSON.parse(ctx.disk.get('stages.json', 1e9) || '{}'); let asked = 0;
    // each river's own flood marks, learned a few at a time and then kept
    const near = g => Math.hypot(g.latitude - 47.95, (g.longitude + 122.1) * .67);
    for (const g of d.gauges.filter(g => g.state?.abbreviation === 'WA' && g.status?.forecast?.floodCategory !== 'fcst_not_current' && !stage[g.lid]).sort((a, b) => near(a) - near(b)).slice(0, 25)) { try { const x = await ask('https://api.water.noaa.gov/nwps/v1/gauges/' + g.lid, { ...ctx, as: 'json' }), c = x.flood?.categories || {}, q = k => c[k]?.stage > -900 ? c[k].stage : undefined; stage[g.lid] = { action: q('action'), minor: q('minor'), major: q('major') }; asked++; } catch (e) { if (e.kind !== 'missing') break; stage[g.lid] = {}; } }
    if (asked) ctx.disk.put('stages.json', Buffer.from(JSON.stringify(stage)));
    for (const g of d.gauges) { if (g.state?.abbreviation !== 'WA' || !/River|Creek|Slough|Fork|Lake|Canal|\bR\b/.test(g.name)) continue; const o = g.status?.observed, f = g.status?.forecast, t = o && secs(o.validTime); if (!t || o.primary === -999 || o.primaryUnit !== 'ft') continue; const ft = f && secs(f.validTime); out.push({ id: 'river:' + g.lid, kind: 'river', beat: 1800, name: g.name, water: /^(.*?\b(River|Creek|Slough))\b/.exec(g.name)?.[1].replace(/^(NF|SF|MF) (\w+) R\b/, '$2 River'), by: 'NOAA and USGS', unit: 'ft', at: [g.latitude, g.longitude], flow: o.secondary > 0 && o.secondaryUnit === 'kcfs' ? Math.round(o.secondary * 1000) : undefined, flood: ['action', 'minor', 'moderate', 'major'].includes(o.floodCategory) ? o.floodCategory : undefined, ahead: ['action', 'minor', 'moderate', 'major'].includes(f?.floodCategory) ? f.floodCategory : undefined, marks: stage[g.lid]?.minor ? stage[g.lid] : undefined, reads: [[t, o.primary]], next: ft && f.primary !== -999 && f.primaryUnit === 'ft' ? [[ft, 'Forecast', f.primary]] : [] }); }
    return { things: out };
  }
}, {
  id: 'quake', name: 'USGS earthquakes', gives: 'Earthquakes here, and big ones anywhere', every: 60, group: 'Ground', credit: 'USGS', whole: true,
  async read(ctx) { const d = await ask('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson', { ...ctx, as: 'json' }); return { things: d.features.filter(f => f.properties.type === 'earthquake' && f.geometry).map(f => { const p = f.properties, [lo, la, deep] = f.geometry.coordinates; return { near: la > 45 && la < 49.6 && lo > -125.6 && lo < -116.5, id: 'quake:' + f.id, kind: 'quake', beat: 3600, name: `Magnitude ${(p.mag ?? 0).toFixed(1)}`, size: p.mag ?? 0, say: nearby(p.place), deep: Math.round(deep * .62137 * 10) / 10, felt: p.felt || undefined, by: 'USGS', at: [la, lo], t: p.time / 1000 }; }).filter(q => q.near || q.size >= 4.5) }; }
}, {
  id: 'volcano', name: 'USGS volcano watch', gives: 'The alert level of Washington’s five volcanoes', every: 3600, group: 'Ground', credit: 'USGS', whole: true,
  async read(ctx) { const d = await ask('https://volcanoes.usgs.gov/hans-public/api/volcano/getMonitoredVolcanoes', { ...ctx, as: 'json' }), now = ctx.world.now(); return { things: d.map(v => { const k = Object.keys(VOLCANO).find(n => v.volcano_name.replace(/^Mount /, '') === n); return k && { id: 'volcano:' + k, kind: 'volcano', beat: 86400, name: k === 'Glacier Peak' ? k : 'Mount ' + k, at: VOLCANO[k], level: v.alert_level, color: v.color_code, by: 'USGS Cascades Volcano Observatory', t: now }; }).filter(Boolean) }; }
}, {
  id: 'station', name: 'Weather stations', gives: 'Temperature, wind and visibility, measured', every: 600, group: 'Sky', credit: 'National Weather Service', whole: false,
  async read(ctx) {
    const out = []; let bad = 0; for (const id in FIELD) { try { const d = await ask(`https://api.weather.gov/stations/${id}/observations/latest`, { ...ctx, as: 'json' }), p = d.properties, t = secs(p.timestamp), c = p.temperature?.value, [lo, la] = d.geometry.coordinates, w = p.windSpeed?.value; if (!t || c == null) continue; out.push({ id: 'wx:' + id, kind: 'weather', beat: 3600, name: FIELD[id], by: 'National Weather Service', unit: '°F', at: [la, lo], reads: [[t, Math.round(c * 1.8 + 32)]], wind: w == null ? undefined : [Math.round(w * .6214), p.windDirection?.value ?? null, p.windGust?.value ? Math.round(p.windGust.value * .6214) : null], say: p.textDescription || undefined, see: p.visibility?.value != null ? +(p.visibility.value / 1609).toFixed(1) : undefined }); } catch (e) { if (e.kind === 'missing') continue; if (++bad > 4) throw e; } }
    return { things: out };
  }
}, {
  id: 'alert', name: 'Weather warnings', gives: 'Storm, flood and wind warnings, with the area each covers', every: 90, group: 'Sky', credit: 'National Weather Service', whole: true,
  async read(ctx) {
    const d = await ask('https://api.weather.gov/alerts/active?area=WA', { ...ctx, as: 'json' }), now = ctx.world.now(), out = [], mem = ctx.job.mem ??= new Map(); let asked = 0;
    for (const f of d.features) {
      const p = f.properties, ends = secs(p.ends || p.expires); if (ends && ends < now) continue; let g = f.geometry && thin(f.geometry, .002), missing = false;
      if (!g) { const all = []; for (const u of p.affectedZones || []) { if (!/^https:\/\/api\.weather\.gov\/zones\/[a-z]+\/WA[A-Z0-9]+$/.test(u)) continue; let z = mem.get(u); if (!z) { const name = 'zone-' + u.split('/').pop() + '.json', b = ctx.disk.get(name, 60 * 86400); if (b) z = JSON.parse(b); else { if (asked++ > 25) { missing = true; continue; } try { const q = await ask(u, { ...ctx, as: 'json' }); z = q.geometry ? thin(q.geometry) : null; if (z) ctx.disk.put(name, Buffer.from(JSON.stringify(z))); } catch (e) { missing = true; continue; } } if (z) mem.set(u, z); } if (z) all.push(...z.coordinates); } if (all.length) g = { type: 'MultiPolygon', coordinates: all }; }
      out.push({ id: 'alert:' + p.id, kind: 'alert', beat: 3600, name: p.event, level: { Extreme: 4, Severe: 3, Moderate: 2, Minor: 1 }[p.severity] || 1, where: p.areaDesc, say: (p.description || '').replace(/\s+/g, ' ').replace(/\* ([A-Z][A-Z ]+)\.\.\./g, (m, a) => a[0] + a.slice(1).toLowerCase() + ': ').replace(/\.\.\./g, ', ').trim().slice(0, 900), from: secs(p.onset || p.effective), until: ends || now + 3600, by: 'National Weather Service', t: now, part: missing || undefined, shape: g || undefined, places: g ? ctx.places.filter(q => inside(g, q.lat, q.lon)).map(q => q.id) : [] });
    }
    return { things: out, again: asked > 25 ? 10 : undefined, say: out.length ? '' : 'no warnings right now' };
  }
}, {
  id: 'snow', name: 'SNOTEL snow stakes', gives: 'Snow depth in the mountains, measured', every: 1800, group: 'Ground', credit: 'USDA', whole: true,
  async read(ctx) {
    const out = []; for (const id in STAKE) { const x = await ask(`https://wcc.sc.egov.usda.gov/reportGenerator/view_csv/customSingleStationReport/hourly/${id}:WA:SNTL%7Cid=%22%22%7Cname/-12,0/SNWD::value,WTEQ::value,TOBS::value`, { ...ctx, as: 'text' }), [la, lo, name] = STAKE[id]; if (!x.includes(name)) continue; const reads = []; let deg; for (const l of x.split('\n')) { const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d),([\d.-]*),([\d.-]*),([\d.-]*)/.exec(l); if (!m || m[6] === '') continue; reads.push([local(+m[1], +m[2], +m[3], +m[4], +m[5]), +m[6]]); if (m[8] !== '') deg = Math.round(+m[8]); } if (reads.length) out.push({ id: 'snow:' + id, kind: 'snow', beat: 3600, name, by: 'USDA', unit: 'in', at: [la, lo], reads, deg }); }
    return { things: out };
  }
}, {
  id: 'air', name: 'AirNow', gives: 'Air quality', every: 1200, group: 'Sky', credit: 'AirNow and local agencies', whole: true,
  async read(ctx) {
    const now = ctx.world.now(); let x, err; for (const back of [0, 3600, 7200]) { const d = new Date((now - back) * 1000).toISOString(), y = d.slice(0, 4), ymd = d.slice(0, 10).replace(/-/g, ''); try { x = await ask(`https://files.airnowtech.org/airnow/${y}/${ymd}/HourlyAQObs_${ymd}${d.slice(11, 13)}.dat`, { ...ctx, as: 'text' }); break; } catch (e) { err = e; if (e.kind !== 'missing' && e.kind !== 'refused') throw e; } } if (!x) throw err;
    const L = x.split('\n').map(l => l.trim()).filter(Boolean).map(l => l.slice(1, -1).split('","')), H = Object.fromEntries(L[0].map((n, i) => [n, i])), out = [];
    for (const r of L.slice(1)) { if (r[H.StateName] !== 'WA') continue; const best = Math.max(...['PM25_AQI', 'OZONE_AQI', 'PM10_AQI'].map(k => r[H[k]] === '' ? -1 : +r[H[k]])); if (!(best >= 0)) continue; const [m, d, y] = r[H.ValidDate].split('/').map(Number), h = +r[H.ValidTime].split(':')[0]; out.push({ id: 'air:' + r[H.AQSID], kind: 'air', beat: 3600, name: r[H.SiteName].replace(/^\S+-/, '').slice(0, 40), by: r[H.DataSource], unit: 'AQI', at: [+r[H.Latitude], +r[H.Longitude]], reads: [[Date.UTC(y, m - 1, d, h) / 1000, best]] }); }
    return { things: out };
  }
}, {
  id: 'border', name: 'Border waits', gives: 'Waits to drive in from Canada', every: 600, group: 'Buses and trains', credit: 'US Customs and Border Protection', whole: true,
  async read(ctx) {
    const d = await ask('https://bwt.cbp.gov/api/waittimes', { ...ctx, as: 'json' }), now = ctx.world.now(), out = [];
    for (const p of d) { const k = Object.keys(GATE).find(n => p.crossing_name === n || (p.port_name === n && !p.crossing_name)); if (!k || p.border !== 'Canadian Border') continue; const c = p.passenger_vehicle_lanes?.standard_lanes || {}, t = p.commercial_vehicle_lanes?.standard_lanes || {}, m = c.delay_minutes; if (m === '' || m == null) continue; out.push({ id: 'border:' + k, kind: 'border', beat: 3600, name: k, by: 'US Customs and Border Protection', unit: 'min', at: GATE[k], reads: [[Math.floor(now / 600) * 600, +m]], trucks: t.delay_minutes === '' || t.delay_minutes == null ? undefined : +t.delay_minutes, open: p.port_status === 'Open' }); }
    return { things: out };
  }
}, {
  id: 'amtrak', name: 'Amtraker', gives: 'Amtrak trains, with how late they are', every: 60, group: 'Buses and trains', credit: 'Amtraker (ODC-By)', link: 'https://amtraker.com', whole: false,
  async read(ctx) {
    const d = await ask('https://api-v3.amtraker.com/v3/trains', { ...ctx, as: 'json' }), now = ctx.world.now(), out = [];
    for (const n in d) for (const t of d[n]) {
      if (!(t.lat > 45.3 && t.lat < 49.6 && t.lon > -124 && t.lon < -116.5) || t.trainState !== 'Active' || !/^\d+$/.test(t.trainNumRaw || t.trainNum)) continue; const at = secs(t.lastValTS); if (!at) continue;
      const calls = t.stations.filter(s => s.status !== 'Departed').map(s => [secs(s.arr || s.schArr), s.name, secs(s.schArr)]).filter(s => s[0]);
      out.push({ id: 'train:' + t.trainID, kind: 'train', beat: 300, name: `Amtrak ${t.routeName} ${t.trainNumRaw || t.trainNum}`, line: t.routeName, frm: t.origName, to: t.destName, by: /Cascades/.test(t.routeName) ? 'Amtrak, Washington and Oregon' : 'Amtrak', late: calls[0]?.[2] ? calls[0][0] - calls[0][2] : undefined, next: calls.filter(c => c[0] > now - 1200).slice(0, 8).map(c => [c[0], c[1].replace(/, WA$/, '')]), path: [[at, +t.lat.toFixed(5), +t.lon.toFixed(5), null, t.velocity * .869]] });
    }
    return { things: out };
  }
}, {
  id: 'oba', name: 'OneBusAway', gives: 'Next stops and route names for every local agency', every: 30, needs: 'onebusaway', group: 'Buses and trains', credit: 'OneBusAway', whole: false, proof: 'docs',
  async read(ctx) { // fills in what the agencies' own feeds leave out
    const out = []; for (const ag of [['97', 'et', 'Everett Transit'], ['1', 'kcm', 'King County Metro']]) { const d = await ask(`https://api.pugetsound.onebusaway.org/api/where/vehicles-for-agency/${ag[0]}.json?key=${encodeURIComponent(ctx.keys.onebusaway)}`, { ...ctx, as: 'json' }); if (d.code !== 200) throw new Trouble('refused', 'did not accept the key', 3600); const R = new Map(d.data.references.routes.map(r => [r.id, r])), T = new Map(d.data.references.trips.map(r => [r.id, r])), P = new Map(d.data.references.stops.map(r => [r.id, r])); for (const v of d.data.list) { const p = v.tripStatus?.position || v.location, trip = T.get(v.tripId), route = trip && R.get(trip.routeId), stop = P.get(v.tripStatus?.nextStop), t = v.lastLocationUpdateTime / 1000; if (!p || !t || !trip) continue; const n = route?.shortName || trip.routeShortName; out.push({ id: `${ag[1]}:${v.vehicleId.replace(/^\d+_/, '')}`, kind: 'bus', beat: 30, name: ag[1] === 'et' ? 'Everett ' + n : /Line/.test(n) ? 'RapidRide ' + n : 'Bus ' + n, line: n, to: trip.tripHeadsign || undefined, note: undefined, by: ag[2], late: v.tripStatus?.scheduleDeviation, next: stop ? [[Date.now() / 1000 + (v.tripStatus.nextStopTimeOffset || 0), stop.name]] : [], path: [[t, p.lat, p.lon, null, null]] }); } }
    return { things: out };
  }
}];
