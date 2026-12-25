/* The one record. Everything on the map, whatever it is, is kept this way, and the page and the server share these rules.

   { id, kind, name, src, beat,          what it is, whose word we have for it, and how often that source normally speaks (seconds)
     path:  [[t, lat, lon, feet, knots]] where it has been, if it moves
     at:    [lat, lon]                   where it is, if it stays put
     shape: { ...GeoJSON shape }         what it covers, if it is an area
     grid:  { w, n, step, cols, rows }   what it covers, if it is everywhere at once (rain, snow, wind)
     reads: [[t, value]], unit           what it measured, if it stays put
     next:  [[t, what, value]]           what is expected: an arrival, a high tide, a river crest
     line, frm, to, by, note, say, until }
*/
export const KINDS = {
  //        what people call it     fastest it could really go (m/s)   gone after this many seconds of silence
  bus:     { say: 'Bus',            max: 38,   gone: 900 },
  rail:    { say: 'Light rail',     max: 38,   gone: 900 },
  train:   { say: 'Train',          max: 48,   gone: 5400 },
  ferry:   { say: 'Ferry',          max: 22,   gone: 5400 },
  ship:    { say: 'Ship',           max: 24,   gone: 5400 },
  plane:   { say: 'Plane',          max: 420,  gone: 180 },
  sat:     { say: 'Satellite',      max: 1e9,  gone: 1e9 },
  tide:    { say: 'Tide',           unit: 'ft',  min: -20,  most: 40,   gone: 86400 },
  river:   { say: 'River gauge',    unit: 'ft',  min: -20,  most: 9000,  gone: 86400 },
  weather: { say: 'Weather station',unit: '°F',  min: -60,  most: 130,  gone: 21600 },
  air:     { say: 'Air quality',    unit: 'AQI', min: 0,    most: 1000, gone: 21600 },
  snow:    { say: 'Snow stake',     unit: 'in',  min: 0,    most: 800,  gone: 172800 },
  border:  { say: 'Border crossing',unit: 'min', min: 0,    most: 600,  gone: 21600 },
  volcano: { say: 'Volcano',        gone: 864000 },
  quake:   { say: 'Earthquake',     gone: 86400 },
  alert:   { say: 'Weather alert',  gone: 86400 },
  bolt:    { say: 'Lightning',      gone: 1800 },
  rain:    { say: 'Rain and snow',  gone: 3600 },
  sky:     { say: 'Weather',        gone: 21600 },
  aurora:  { say: 'Northern lights',gone: 14400 },
  notice:  { say: 'Service notice', gone: 86400 }
};
export const MOVES = new Set(['bus', 'rail', 'train', 'ferry', 'ship', 'plane', 'sat']);

/* One way of aging. A thing is as fresh as its own source allows: a bus speaks every half minute, a river gauge every quarter hour.
   Solid while it has missed no more than three turns, fading until ten, hollow after that. */
export const FRESH = 3, FADE = 10;
export const age = (r, t) => { const p = r.path || r.reads; let k = p ? p.length - 1 : -1; while (k >= 0 && p[k][0] > t) k--; return k < 0 ? (r.t != null ? t - r.t : Infinity) : t - p[k][0]; };
export const state = (seconds, beat) => seconds <= FRESH * beat ? 'fresh' : seconds <= FADE * beat ? 'fading' : 'old';
export const ink = (seconds, beat) => { const k = seconds / beat; return k <= FRESH ? 1 : k <= FADE ? 1 - .45 * (k - FRESH) / (FADE - FRESH) : 1; };

const RAD = Math.PI / 180;
export const metres = (a, b, c, d) => { const y = (c - a) * 111195, x = (((d - b + 540) % 360) - 180) * 111320 * Math.cos((a + c) / 2 * RAD); return Math.hypot(x, y); };
