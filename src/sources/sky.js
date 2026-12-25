// The sky: rain and snow from the national radar, lightning, the hourly weather picture, and the northern lights.
// These cover every square of the map at once, so they are grids: { w, n, step, cols, rows } plus layers of one byte per square.
import zlib from 'node:zlib';
import { ask, Trouble } from '../ask.js';
import { message, cut } from '../grib.js';
import { day } from '../when.js';
const S3 = 'https://s3.amazonaws.com/', BOX = { w: -126, e: -116, s: 45, n: 50 };
const p2 = n => String(n).padStart(2, '0'), stamp = t => { const d = new Date(t * 1000); return { ymd: `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}`, hms: `${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}`, h: p2(d.getUTCHours()) }; };

async function newest(product, ctx, back = 1500) { // the names of the newest files, oldest first
  const now = ctx.world.now(), out = [];
  for (const ymd of new Set([stamp(now - back).ymd, stamp(now).ymd])) {
    const pre = `CONUS/${product}/${ymd}/`, from = `${pre}MRMS_${product}_${ymd}-${ymd === stamp(now - back).ymd ? stamp(now - back).hms : '000000'}`;
    const x = await ask(`${S3}noaa-mrms-pds?list-type=2&prefix=${pre}&start-after=${from}&max-keys=200`, { ...ctx, as: 'text' }); for (const m of x.matchAll(/<Key>([^<]+)<\/Key>/g)) out.push(m[1]);
  }
  return out.sort();
}
const when = k => { const m = /_(\d{8})-(\d{6})\./.exec(k); return Date.UTC(+m[1].slice(0, 4), m[1].slice(4, 6) - 1, +m[1].slice(6), +m[2].slice(0, 2), +m[2].slice(2, 4), +m[2].slice(4)) / 1000; };
const load = async (k, ctx) => message(zlib.gunzipSync(await ask(S3 + 'noaa-mrms-pds/' + k, { ...ctx, seconds: 40 })));
const KIND = f => f === 3 ? 2 : f === 7 ? 3 : f > 0 ? 1 : 0; // 1 rain, 2 snow, 3 hail

export default [{
  id: 'rain', name: 'NOAA radar (MRMS)', gives: 'Where rain, snow and hail are falling', every: 60, group: 'Sky', credit: 'NOAA', whole: true,
  async read(ctx) {
    const g = ctx.grids.get('rain') || new Map(); ctx.grids.set('rain', g); const keys = (await newest('PrecipRate_00.00', ctx)).slice(g.size ? -3 : -8), box = { ...BOX, step: .01 };
    for (const k of keys.reverse()) { // newest first, so there is something to see at once
      const t = when(k); if (g.has(t)) continue; const [m, f] = await Promise.all([load(k, ctx), load(k.replaceAll('PrecipRate', 'PrecipFlag'), ctx).catch(() => null)]), r = cut(m, box), c = f && cut(f, box), n = r.v.length, out = Buffer.alloc(n * 2);
      for (let i = 0; i < n; i++) { const v = r.v[i]; if (v > 0) { out[i] = Math.min(255, Math.max(1, Math.round(Math.sqrt(v) * 24))); out[n + i] = c ? KIND(c.v[i]) || 1 : 1; } }
      g.set(t, { ...box, cols: r.cols, rows: r.rows, layers: ['rate', 'kind'], gz: zlib.gzipSync(out), raw: out }); for (const q of [...g.keys()].sort((a, b) => a - b).slice(0, -16)) g.delete(q);
      ctx.hear([{ id: 'rain', kind: 'rain', beat: 120, name: 'Rain and snow', by: 'NOAA', grid: { ...box, cols: r.cols, rows: r.rows, layers: ['rate', 'kind'] }, times: [...g.keys()].sort((a, b) => a - b), t: Math.max(...g.keys()) }]);
    }
    const last = Math.max(...g.keys()), h = g.get(last); return { things: [{ id: 'rain', kind: 'rain', beat: 120, name: 'Rain and snow', by: 'NOAA', grid: { ...box, cols: h.cols, rows: h.rows, layers: h.layers }, times: [...g.keys()].sort((a, b) => a - b), t: last }] };
  }
}, {
  id: 'bolts', name: 'NOAA lightning grid', gives: 'Lightning strikes in the last half hour', every: 120, group: 'Sky', credit: 'NOAA', whole: false,
  async read(ctx) {
    const seen = ctx.job.seen ??= new Set(), out = []; let n = 0; for (const k of (await newest('NLDN_CG_001min_AvgDensity_00.00', ctx, 900)).slice(ctx.job.asked === 1 ? -12 : -5)) {
      const t = when(k); if (seen.has(t)) continue; seen.add(t); n++; const g = cut(await load(k, ctx), { ...BOX, step: .01 }); for (let i = 0; i < g.v.length; i++) if (g.v[i] > 0) { const la = +(g.n - (Math.floor(i / g.cols) + .5) * g.step).toFixed(2), lo = +(g.w + (i % g.cols + .5) * g.step).toFixed(2); out.push({ id: `bolt:${t}:${la}:${lo}`, kind: 'bolt', beat: 180, name: 'Lightning', by: 'NOAA', at: [la, lo], t, until: t + 1800 }); }
      if (out.length > 1500) break;
    }
    return { things: out.slice(0, 1500), say: out.length ? '' : 'no lightning in the last few minutes', quiet: true };
  }
}, {
  id: 'sky', name: 'NOAA hourly weather picture (HRRR)', gives: 'Temperature, wind, clouds and snow on the ground, everywhere', every: 300, group: 'Sky', credit: 'NOAA', whole: true,
  async read(ctx) { // two hours at a time, the one we are in and the next, so the page can slide from one to the other
    const now = ctx.world.now(), hour = Math.floor(now / 3600) * 3600, g = ctx.grids.get('sky') || new Map(), box = { ...BOX, step: .025 }; ctx.grids.set('sky', g);
    for (const t of [hour, hour + 3600]) {
      if (g.has(t) && (g.get(t).run >= hour - 7200 || t === hour)) continue;
      for (let run = hour; run >= hour - 6 * 3600; run -= 3600) {
        const a = stamp(run), f = p2((t - run) / 3600); if (t < run) continue; const u = `${S3}noaa-hrrr-bdp-pds/hrrr.${a.ymd}/conus/hrrr.t${a.h}z.wrfsfcf${f}.grib2`; let idx; try { idx = (await ask(u + '.idx', { ...ctx, as: 'text' })).trim().split('\n').map(l => l.split(':')); } catch (e) { if (e.kind === 'missing' || e.kind === 'refused') continue; throw e; }
        const part = async (name, level) => { const i = idx.findIndex(l => l[3] === name && l[4] === level); if (i < 0) return null; const b = await ask(u, { ...ctx, headers: { range: `bytes=${idx[i][1]}-${idx[i + 1] ? idx[i + 1][1] - 1 : ''}` }, seconds: 60 }); return message(b); };
        const [T, S, U, V, C] = await Promise.all([part('TMP', '2 m above ground'), part('SNOD', 'surface'), part('UGRD', '10 m above ground'), part('VGRD', '10 m above ground'), part('TCDC', 'entire atmosphere')]); if (!T || !U || !V) throw new Trouble('odd', 'sent a file without the weather in it');
        const q = [T, S, U, V, C].map(m => m && cut(m, box, true)), n = q[0].v.length, cols = q[0].cols, out = Buffer.alloc(n * 5), b8 = v => Math.max(0, Math.min(255, Math.round(v)));
        for (let i = 0; i < n; i++) { const turn = U.grid.turn ? U.grid.turn(box.w + (i % cols + .5) * box.step) : 0, u0 = q[2].v[i], v0 = q[3].v[i], c = Math.cos(turn), s = Math.sin(turn); out[i] = b8((q[0].v[i] - 273.15) * 1.8 + 32 + 100); out[n + i] = b8(Math.sqrt(Math.max(0, q[1]?.v[i] || 0)) * 80); out[2 * n + i] = b8((u0 * c + v0 * s) * 3 + 128); out[3 * n + i] = b8((-u0 * s + v0 * c) * 3 + 128); out[4 * n + i] = b8(q[4]?.v[i] || 0); }
        g.set(t, { ...box, cols, rows: q[0].rows, run, layers: ['temp', 'snow', 'east', 'north', 'cloud'], gz: zlib.gzipSync(out), raw: out }); break;
      }
    }
    for (const q of g.keys()) if (q < hour - 3600) g.delete(q); const h = g.get(hour) || g.get(hour + 3600); if (!h) throw new Trouble('missing', 'has no recent picture yet');
    return { things: [{ id: 'sky', kind: 'sky', beat: 3600, name: 'Weather', by: 'NOAA, worked out each hour from what stations, planes, balloons and radar saw', grid: { ...box, cols: h.cols, rows: h.rows, layers: h.layers }, times: [...g.keys()].sort((a, b) => a - b), t: Math.min(now, Math.max(...g.keys())) }] };
  }
}, {
  id: 'aurora', name: 'NOAA space weather', gives: 'How likely the northern lights are', every: 600, group: 'Sky', credit: 'NOAA', whole: true,
  async read(ctx) {
    const d = await ask('https://services.swpc.noaa.gov/json/ovation_aurora_latest.json', { ...ctx, as: 'json' }), out = Buffer.alloc(360 * 181); let here = 0;
    for (const [lo, la, v] of d.coordinates) { out[(90 - la) * 360 + (lo + 180) % 360] = v; if (la >= 47 && la <= 49 && lo >= 235 && lo <= 240) here = Math.max(here, v); }
    const t = Date.parse(d['Forecast Time']) / 1000, box = { w: -180.5, n: 90.5, step: 1, cols: 360, rows: 181 }; ctx.grids.set('aurora', new Map([[t, { ...box, layers: ['chance'], gz: zlib.gzipSync(out), raw: out }]]));
    return { things: [{ id: 'aurora', kind: 'aurora', beat: 900, name: 'Northern lights', by: 'NOAA', grid: { ...box, layers: ['chance'] }, times: [t], here, t: Math.min(t, ctx.world.now()) }] };
  }
}];
