// Planes, from the radio signal they send out themselves, and satellites, worked out from their published orbits.
import { ask } from '../ask.js';
import * as orbit from '../../lib/satellite.js/index.js';
export const AIR = { ASA: 'Alaska', DAL: 'Delta', QXE: 'Horizon', ACA: 'Air Canada', ROU: 'Air Canada Rouge', AAL: 'American', UAL: 'United', SWA: 'Southwest', FDX: 'FedEx', UPS: 'UPS', WJA: 'WestJet', SKW: 'SkyWest', JZA: 'Jazz', EVA: 'EVA Air', KAL: 'Korean Air', CPA: 'Cathay Pacific', JBU: 'JetBlue', HAL: 'Hawaiian', ANA: 'ANA', JAL: 'Japan Airlines', CJT: 'Cargojet', AAY: 'Allegiant', FFT: 'Frontier', NKS: 'Spirit', GTI: 'Atlas Air', ABX: 'ABX Air', ATN: 'Air Transport International', CKS: 'Kalitta Air', AMX: 'Aeromexico', BAW: 'British Airways', DLH: 'Lufthansa', AFR: 'Air France', KLM: 'KLM', ICE: 'Icelandair', FIN: 'Finnair', UAE: 'Emirates', QTR: 'Qatar Airways', SIA: 'Singapore Airlines', THY: 'Turkish Airlines', CSN: 'China Southern', CES: 'China Eastern', CCA: 'Air China', CAL: 'China Airlines', AAR: 'Asiana', VIR: 'Virgin Atlantic', KFS: 'Kalitta Charters', NCR: 'National Airlines', SCX: 'Sun Country', AMF: 'Ameriflight', POE: 'Porter', JSX: 'JSX', EIN: 'Aer Lingus', SJX: 'Starlux', PAL: 'Philippine Airlines', KZR: 'Air Astana', LXJ: 'Flexjet', EJA: 'NetJets' };
const CARGO = new Set(['FDX', 'UPS', 'GTI', 'ABX', 'ATN', 'CKS', 'CJT', 'AMF', 'KFS', 'NCR']);
const nice = s => (s || '').toLowerCase().replace(/(^|[\s-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(Atr|Md|Dc|Crj|Erj|Emb|Max|Er|Lr|Neo|Uh|Ch|Bcs|Pc|Tbm|Ii|Iii|Iv|Vi)\b/g, m => m === 'Neo' ? 'neo' : m.toUpperCase());

export function plane(a, now) {
  if (a.lat == null || a.lon == null || !a.hex) return null; const code = (a.flight || '').trim(), air = AIR[code.slice(0, 3)], n = code.slice(3).replace(/^0+/, ''), ground = a.alt_baro === 'ground'; if (ground && !(a.gs > 3)) return null;
  const airline = air && /^\d+[A-Z]*$/.test(n), heli = a.category === 'A7', what = nice(a.desc);
  return { id: 'plane:' + a.hex, kind: 'plane', beat: 15, name: airline ? `${air} ${n}` : heli ? 'Helicopter' : a.category === 'A1' ? 'Small plane' : 'Plane', line: airline ? code : undefined, cargo: CARGO.has(code.slice(0, 3)) || undefined, by: airline ? air : undefined, note: airline ? what || undefined : what || undefined, craft: heli ? 'heli' : undefined, hdg: a.track ?? a.true_heading, path: [[now - (a.seen_pos || 0), +a.lat.toFixed(5), +a.lon.toFixed(5), ground ? 0 : a.alt_baro ?? a.alt_geom ?? null, a.gs ?? null]] };
}
const HERE = { la: 47.979 * Math.PI / 180, lo: -122.202 * Math.PI / 180, height: 0 };
function track(rec, from, to, step) {
  const out = []; for (let t = from; t <= to; t += step) { const d = new Date(t * 1000), pv = orbit.propagate(rec, d); if (!pv?.position) return null; const g = orbit.gstime(d), geo = orbit.eciToGeodetic(pv.position, g), look = orbit.ecfToLookAngles({ latitude: HERE.la, longitude: HERE.lo, height: 0 }, orbit.eciToEcf(pv.position, g)), deg = 180 / Math.PI; out.push([t, +(geo.latitude * deg).toFixed(3), +(((geo.longitude * deg + 540) % 360) - 180).toFixed(3), Math.round(geo.height * .62137), +(look.azimuth * deg).toFixed(1), +(look.elevation * deg).toFixed(1)]); }
  return out;
}
const SAT = n => /^ISS \(ZARYA\)/.test(n) ? ['Space Station', 'NASA, Roscosmos, ESA, JAXA and CSA'] : /^CSS \(TIANHE\)/.test(n) ? ['Tiangong station', 'China'] : /^GPS/.test(n) ? ['GPS ' + (/PRN (\d+)/.exec(n)?.[1] || ''), 'US Space Force'] : null;
export default [{
  id: 'planes', name: 'adsb.fi', gives: 'Planes and helicopters, every few seconds', every: 10, group: 'Air and space', credit: 'adsb.fi and adsb.lol', link: 'https://adsb.fi', whole: false,
  async read(ctx) { // adsb.fi first. If it asks us to slow down, its sister site stands in at a gentler pace for ten minutes.
    const j = ctx.job, take = d => d.ac.map(a => plane(a, (d.now || Date.now()) / 1000)).filter(Boolean);
    if (!(j.spare > Date.now())) try { return { things: take(await ask('https://opendata.adsb.fi/api/v3/lat/47.75/lon/-122.1/dist/110', { ...ctx, as: 'json' })) }; } catch (e) { if (e.kind !== 'busy') throw e; j.spare = Date.now() + 600e3; }
    return { things: take(await ask('https://api.adsb.lol/v2/point/47.75/-122.1/110', { ...ctx, as: 'json' })), again: 60, say: 'busy, so adsb.lol is standing in' };
  }
}, {
  id: 'orbits', name: 'CelesTrak', gives: 'GPS satellites and the two space stations', every: 240, group: 'Air and space', credit: 'CelesTrak', link: 'https://celestrak.org', whole: false,
  async read(ctx) {
    const now = Math.floor(ctx.world.now()), sets = []; let old = 0;
    for (const g of ['gps-ops', 'stations']) { let b = ctx.disk.get(`orbit-${g}.json`, 6 * 3600); if (!b) try { b = await ask(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${g}&FORMAT=json`, ctx); JSON.parse(b); ctx.disk.put(`orbit-${g}.json`, b); } catch (e) { b = ctx.disk.get(`orbit-${g}.json`, 20 * 86400); old = 1; if (!b) throw e; } sets.push(...JSON.parse(b)); }
    const things = []; for (const o of sets) { const n = SAT(o.OBJECT_NAME); if (!n) continue; const path = track(orbit.json2satrec(o), now - 1800 - now % 60, now + 600, 60); if (path) things.push({ id: 'sat:' + o.NORAD_CAT_ID, kind: 'sat', beat: 86400, name: n[0], by: n[1], made: Date.parse(o.EPOCH + 'Z') / 1000, path }); }
    return { things, say: old ? 'using orbits from earlier' : '' };
  }
}];
