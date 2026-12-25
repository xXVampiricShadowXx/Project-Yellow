// Opens a transit agency's timetable file (a zip of simple tables) and picks out what the map needs. No library needed.
import zlib from 'node:zlib';
export function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw Error('not a zip file');
  const out = new Map(); let i = b.readUInt32LE(e + 16); const n = b.readUInt16LE(e + 10);
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(i) !== 0x02014b50) throw Error('damaged zip file');
    const how = b.readUInt16LE(i + 10), size = b.readUInt32LE(i + 20), full = b.readUInt32LE(i + 24), nl = b.readUInt16LE(i + 28), xl = b.readUInt16LE(i + 30), cl = b.readUInt16LE(i + 32), at = b.readUInt32LE(i + 42), name = b.toString('utf8', i + 46, i + 46 + nl);
    out.set(name, () => { const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + size); if (full > 400e6) throw Error('too big'); return how ? zlib.inflateRawSync(d, { maxOutputLength: 400e6 }) : d; });
    i += 46 + nl + xl + cl;
  }
  return out;
}
/** Calls fn once for each row of a table, with the columns asked for. */
export function rows(files, name, cols, fn) {
  const f = files.get(name); if (!f) return; const s = f().toString('utf8').replace(/^\uFEFF/, ''); let i = 0, head = null;
  while (i < s.length) {
    const row = []; let end = false;
    while (!end) {
      if (s[i] === '"') { let v = ''; i++; for (;;) { const q = s.indexOf('"', i); if (q < 0) { v += s.slice(i); i = s.length; break; } v += s.slice(i, q); i = q + 1; if (s[i] === '"') { v += '"'; i++; } else break; } row.push(v); }
      else { let j = i; while (j < s.length && s[j] !== ',' && s[j] !== '\n' && s[j] !== '\r') j++; row.push(s.slice(i, j)); i = j; }
      if (s[i] === ',') { i++; if (i >= s.length) { row.push(''); end = true; } } else { while (s[i] === '\r' || s[i] === '\n') i++; end = true; }
    }
    if (!head) { head = cols.map(c => row.findIndex(h => h.trim() === c)); continue; }
    if (row.length > 1) fn(...head.map(k => k < 0 ? '' : row[k]));
  }
}
/** Which services run on a given day (key like 20261225, week 0 = Sunday). */
export function running(files, key, week) {
  const on = new Set(), days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  rows(files, 'calendar.txt', ['service_id', days[week], 'start_date', 'end_date'], (id, d, a, b) => { if (d === '1' && a <= key && key <= b) on.add(id); });
  rows(files, 'calendar_dates.txt', ['service_id', 'date', 'exception_type'], (id, d, x) => { if (d === key) x === '1' ? on.add(id) : on.delete(id); });
  return on;
}
/** Leaves out points a line does not need. eps in degrees. */
export function slim(p, eps) {
  if (p.length < 3) return p; const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1; const todo = [[0, p.length - 1]];
  while (todo.length) { const [a, b] = todo.pop(); let far = 0, at = -1; const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], L = Math.hypot(dx, dy); for (let i = a + 1; i < b; i++) { const d = L ? Math.abs(dy * (p[i][0] - p[a][0]) - dx * (p[i][1] - p[a][1])) / L : Math.hypot(p[i][0] - p[a][0], p[i][1] - p[a][1]); if (d > far) { far = d; at = i; } } if (far > eps) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return p.filter((_, i) => keep[i]);
}
