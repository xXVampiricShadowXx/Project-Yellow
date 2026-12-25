// Reads grey and color PNG pictures. Used for radar grids (16-bit grey) and for the shape of the land.
import zlib from 'node:zlib';
export function png(buf, maxRows = Infinity) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw Error('not a picture');
  let i = 8, w, h, depth, color, idat = [];
  while (i < buf.length) {
    const len = buf.readUInt32BE(i), type = buf.toString('latin1', i + 4, i + 8), d = buf.subarray(i + 8, i + 8 + len); i += len + 12;
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; color = d[9]; if (d[12]) throw Error('interlaced picture'); }
    else if (type === 'IDAT') idat.push(d); else if (type === 'IEND') break;
  }
  const ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[color]; if (!ch || depth < 8) throw Error('unknown kind of picture');
  const raw = zlib.inflateSync(Buffer.concat(idat)), bpp = ch * depth / 8, line = w * bpp, rows = Math.min(h, maxRows), out = Buffer.allocUnsafe(line * rows);
  for (let y = 0; y < rows; y++) {
    const f = raw[y * (line + 1)], s = y * (line + 1) + 1, o = y * line, up = o - line;
    if (f === 0) { raw.copy(out, o, s, s + line); continue; }
    for (let x = 0; x < line; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[up + x] : 0;
      let p = 0;
      if (f === 1) p = a; else if (f === 2) p = b; else if (f === 3) p = (a + b) >> 1;
      else { const c = x >= bpp && y ? out[up + x - bpp] : 0, q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[o + x] = raw[s + x] + p;
    }
  }
  return { w, h: rows, ch, depth, data: out };
}
