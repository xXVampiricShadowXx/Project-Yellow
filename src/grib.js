// Reads the weather grids NOAA publishes (GRIB2 files): the national radar and the hourly weather picture.
// Only the kinds of packing those two use. Everything comes out as a plain north-up grid for one box of the map.
import { png } from './png.js';
const RAD = Math.PI / 180;
const signed = (b, i, n) => { const v = b.readUIntBE(i, n), top = 2 ** (n * 8 - 1); return v >= top ? -(v - top) : v; }; // GRIB keeps the sign in the first bit

function bits(buf, at = 0) { // reads numbers of any width, one after another
  let pos = at * 8;
  return {
    read(n) { let v = 0; while (n > 0) { const have = 8 - (pos & 7), take = Math.min(have, n); v = v * 2 ** take + ((buf[pos >> 3] >> (have - take)) & ((1 << take) - 1)); pos += take; n -= take; } return v; },
    align() { pos = (pos + 7) & ~7; }
  };
}

function lambert(d) { // NOAA's weather model uses a flat map of the country, so places have to be looked up on it
  const g = { cols: d.readUInt32BE(30), rows: d.readUInt32BE(34), la1: signed(d, 38, 4) / 1e6, lo1: d.readUInt32BE(42) / 1e6, turned: !!(d[46] & 8), lov: d.readUInt32BE(51) / 1e6, dx: d.readUInt32BE(55) / 1e3, p1: signed(d, 65, 4) / 1e6 };
  if (!(d[64] & 64) || (d[64] & 128)) throw Error('unknown scan order');
  const R = 6371229, n = Math.sin(g.p1 * RAD), rho = la => R * Math.cos(g.p1 * RAD) / n * (Math.tan(Math.PI / 4 + g.p1 * RAD / 2) / Math.tan(Math.PI / 4 + la * RAD / 2)) ** n;
  const xy = (la, lo) => { const r = rho(la), a = n * (((lo - g.lov + 540) % 360) - 180) * RAD; return [r * Math.sin(a), -r * Math.cos(a)]; }, o = xy(g.la1, g.lo1);
  g.find = (la, lo) => { const [x, y] = xy(la, lo + 360); return [(x - o[0]) / g.dx, (y - o[1]) / g.dx]; };
  g.turn = lo => n * (((lo + 360 - g.lov + 540) % 360) - 180) * RAD; // wind on that map is turned by this much
  return g;
}
function flat(d) {
  if (d[71] & 64) throw Error('unknown scan order');
  const g = { cols: d.readUInt32BE(30), rows: d.readUInt32BE(34), n: signed(d, 46, 4) / 1e6, w: d.readUInt32BE(50) / 1e6 - 360, dx: d.readUInt32BE(63) / 1e6, dy: d.readUInt32BE(67) / 1e6 };
  g.find = (la, lo) => [(lo - g.w) / g.dx, (g.n - la) / g.dy];
  return g;
}

function complex(p, d, count) { // numbers kept in small groups, with only the differences between neighbours written down
  const { R, E, D } = p, NG = p.NG, order = p.order; let i = 0, h1 = 0, h2 = 0, low = 0;
  if (order) { const n = p.octets; h1 = signed(d, 0, n); i = n; if (order === 2) { h2 = signed(d, i, n); i += n; } low = signed(d, i, n); i += n; }
  const r = bits(d, i), ref = Array.from({ length: NG }, () => r.read(p.bits)); r.align();
  const wide = Array.from({ length: NG }, () => p.w0 + r.read(p.wb)); r.align();
  const len = Array.from({ length: NG }, () => p.l0 + p.lstep * r.read(p.lb)); r.align(); len[NG - 1] = p.last;
  const v = new Float64Array(count), miss = p.missing ? new Uint8Array(count) : null; let k = 0;
  for (let g = 0; g < NG; g++) {
    const top = 2 ** wide[g] - 1, rtop = 2 ** p.bits - 1;
    for (let j = 0; j < len[g] && k < count; j++, k++) { const q = wide[g] ? r.read(wide[g]) : 0; if (miss && ((wide[g] && q === top) || (!wide[g] && ref[g] === rtop))) { miss[k] = 1; continue; } v[k] = ref[g] + q; }
  }
  if (order) { let a = 0, b = 0, seen = 0; for (let j = 0; j < count; j++) { if (miss && miss[j]) continue; if (seen < order) v[j] = seen ? h2 : h1; else v[j] += low + (order === 2 ? 2 * a - b : a); b = a; a = v[j]; seen++; } }
  const e = 2 ** E, t = 10 ** D; for (let j = 0; j < count; j++) v[j] = miss && miss[j] ? NaN : (R + v[j] * e) / t;
  return v;
}

/** One message out of a file. at = where it starts. Gives { time, ahead, what, grid, value(col,row) , next } */
export function message(b, at = 0) {
  if (b.toString('latin1', at, at + 4) !== 'GRIB' || b[at + 7] !== 2) throw Error('not a GRIB2 file');
  let i = at + 16, time, grid, p, what, map, value, count;
  while (b.toString('latin1', i, i + 4) !== '7777') {
    const len = b.readUInt32BE(i), s = b[i + 4], d = b.subarray(i, i + len);
    if (s === 1) time = Date.UTC(d.readUInt16BE(12), d[14] - 1, d[15], d[16], d[17], d[18]) / 1000;
    if (s === 3) { const t = d.readUInt16BE(12); if (t !== 0 && t !== 30) throw Error('unknown grid'); grid = t ? lambert(d) : flat(d); }
    if (s === 4) what = [b[at + 6], d[9], d[10]].join('.');
    if (s === 5) {
      const t = d.readUInt16BE(9); count = d.readUInt32BE(5); p = { t, R: d.readFloatBE(11), E: signed(d, 15, 2), D: signed(d, 17, 2), bits: d[19] };
      if (t === 2 || t === 3) Object.assign(p, { missing: d[22], NG: d.readUInt32BE(31), w0: d[35], wb: d[36], l0: d.readUInt32BE(37), lstep: d[41], last: d.readUInt32BE(42), lb: d[46], order: t === 3 ? d[47] : 0, octets: t === 3 ? d[48] : 0 });
      else if (t !== 0 && t !== 41) throw Error('unknown packing');
    }
    if (s === 6 && d[5] === 0) map = d.subarray(6); else if (s === 6 && d[5] !== 255) throw Error('unknown mask');
    if (s === 7) {
      const data = d.subarray(5), e = 2 ** p.E, t = 10 ** p.D;
      if (p.t === 41 && p.bits) { let pic = null, tall = 0; value = (c, r) => { if (!pic || r >= tall) { tall = Math.min(grid.rows, r + 1); pic = png(data, tall); } const o = (r * pic.w + c) * pic.ch * (pic.depth / 8); return (p.R + (pic.depth === 16 ? pic.data.readUInt16BE(o) : pic.data[o]) * e) / t; }; value.upTo = r => { tall = Math.min(grid.rows, r); pic = png(data, tall); if (pic.w !== grid.cols) throw Error('picture and grid differ'); }; }
      else {
        let v;
        if (!p.bits && p.t !== 3 && p.t !== 2) v = new Float64Array(count).fill(p.R / t);
        else if (p.t === 0) { const q = bits(data); v = Float64Array.from({ length: count }, () => (p.R + q.read(p.bits) * e) / t); }
        else if (p.t === 41) v = new Float64Array(count).fill(p.R / t);
        else v = complex(p, data, count);
        if (map) { const all = new Float64Array(grid.cols * grid.rows); let k = 0; for (let j = 0; j < all.length; j++) all[j] = map[j >> 3] & (128 >> (j & 7)) ? v[k++] : NaN; v = all; }
        value = (c, r) => v[r * grid.cols + c];
      }
    }
    i += len;
  }
  return { time, what, grid, value, next: i + 4 };
}

/** Cuts one box out of a message, north at the top. box = {w,e,s,n,step} in degrees; nearest cell, or a blend of four with smooth. */
export function cut(m, box, smooth) {
  const cols = Math.round((box.e - box.w) / box.step), rows = Math.round((box.n - box.s) / box.step), out = new Float32Array(cols * rows), g = m.grid;
  if (m.value.upTo) m.value.upTo(Math.ceil(g.find(box.s, box.w)[1]) + 1);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const [c, r] = g.find(box.n - (y + .5) * box.step, box.w + (x + .5) * box.step); let v = NaN;
    if (smooth) { const c0 = Math.floor(c), r0 = Math.floor(r); if (c0 >= 0 && r0 >= 0 && c0 < g.cols - 1 && r0 < g.rows - 1) { const f = c - c0, q = r - r0; v = (m.value(c0, r0) * (1 - f) + m.value(c0 + 1, r0) * f) * (1 - q) + (m.value(c0, r0 + 1) * (1 - f) + m.value(c0 + 1, r0 + 1) * f) * q; } }
    if (!smooth || Number.isNaN(v)) { const c0 = Math.round(c), r0 = Math.round(r); if (c0 >= 0 && r0 >= 0 && c0 < g.cols && r0 < g.rows) v = m.value(c0, r0); }
    out[y * cols + x] = v;
  }
  return { w: box.w, n: box.n, step: box.step, cols, rows, v: out };
}
