// Everything the page knows, kept up to date. One list, whatever the thing is.
export const things = new Map(), info = { off: 0, sources: [], plan: { lines: [], stops: [], sail: [], due: [] }, ok: false, heard: 0 };
// The same page can also play a saved half hour (see tools/record.js). Then nothing is asked for: the files beside the page are the news, and the clock stands at the end of the tape.
export const tape = document.querySelector('meta[name="recording"]')?.content || null; let end = 0;
export const now = () => tape ? end : Date.now() / 1000 + info.off;
const KEEP = 2700, grids = new Map(), ears = []; export const onNews = f => ears.push(f);

function take(d) {
  info.off += ((d.now - Date.now() / 1000) - info.off) * (info.heard ? .2 : 1); info.heard = Date.now(); if (d.sources) info.sources = d.sources;
  for (const id of d.gone || []) things.delete(id);
  for (const r of d.set || []) {
    const old = things.get(r.id);
    if (r.path && old && old.path && r.kind !== 'sat') { const at = r.path[0][0]; let i = old.path.length; while (i > 0 && old.path[i - 1][0] >= at) i--; r.path = old.path.slice(0, i).concat(r.path); while (r.path.length > 2 && r.path[1][0] < now() - KEEP) r.path.shift(); }
    if (old) { for (const k in old) if (!(k in r) && k !== 'seen') delete old[k]; Object.assign(old, r); } else things.set(r.id, r); // same object as before, so a thing you picked stays picked
  }
  if (d.plan != null && d.plan !== info.plan.rev) plan(d.plan); for (const f of ears) f(d);
}
let asking = false; async function plan(rev) { if (!rev || asking) return; asking = true; try { const p = await (await fetch('api/plan')).json(); info.plan = p; for (const f of ears) f({ newPlan: true }); } catch {} asking = false; }

const open = f => fetch(tape + f).then(r => { if (!r.ok) throw Error(f); return r.json(); }), bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
async function reel() { const [about, set, p] = await Promise.all(['about.json', 'things.json', 'plan.json'].map(open)); end = about.now; info.sources = about.sources; info.plan = p; info.ok = true; info.heard = Date.now(); for (const r of set) things.set(r.id, r); for (const f of ears) f({ newPlan: true }); }
const unroll = o => { if (o.data) return bytes(o.data); const b = bytes(o.runs), out = new Uint8Array(o.size); let at = 0; for (let i = 0; i < b.length; i += 2) { out.fill(b[i + 1], at, at + b[i] + 1); at += b[i] + 1; } return out; }; // long runs of the same number, written as how many and which
/** Map tiles from the tape. A tile that is not on it is an error, so the map keeps stretching the coarser one. */
const blocks = new Map(); export async function tapeTile(kind, z, x, y) {
  if (kind === 'land') { const r = await fetch(`${tape}land/${z}-${x}-${y}.png`); if (!r.ok) throw Error('404'); return r.arrayBuffer(); } const n = z > 12 ? 2 : 4, k = `ground/${z}-${Math.floor(x / n)}-${Math.floor(y / n)}.json`; if (!blocks.has(k)) blocks.set(k, open(k).catch(() => ({}))); const b = (await blocks.get(k))[x + '-' + y]; if (!b) throw Error('404'); return bytes(b).buffer;
}

export async function start() {
  if (tape) return reel();
  let live; const again = async () => {
    live?.close(); try { const d = await (await fetch('api/world')).json(); const have = new Set(d.set.map(r => r.id)); for (const id of [...things.keys()]) if (!have.has(id)) things.delete(id); take(d); info.ok = true; live = new EventSource('api/live?rev=' + d.rev); live.onmessage = e => take(JSON.parse(e.data)); live.onerror = () => { live.close(); info.ok = false; setTimeout(again, 3000); }; }
    catch { info.ok = false; setTimeout(again, 3000); }
  }; await again();
}
/** One moment of something that covers the whole map: rain, weather, northern lights. Comes back null until it has arrived. */
export function grid(id, t) {
  const r = things.get(id); if (!r || !r.times?.length) return null; let at = r.times[0]; for (const q of r.times) if (q <= t) at = q; const k = id + at; let g = grids.get(k);
  if (!g) { grids.set(k, g = { t: at, ...r.grid, data: null }); (tape ? open(`${id}-${at}.json`).then(unroll) : fetch(`api/grid/${id}/${at}`).then(q => q.ok ? q.arrayBuffer() : Promise.reject()).then(b => new Uint8Array(b))).then(b => { g.data = b; for (const f of ears) f({ grid: id }); }).catch(() => setTimeout(() => grids.delete(k), 5000)); if (grids.size > 60) grids.delete(grids.keys().next().value); }
  if (g.data) return g; for (let i = r.times.length - 1; i >= 0; i--) { const q = grids.get(id + r.times[i]); if (q?.data && r.times[i] <= t) return q; } return null;
}
export const cell = (g, la, lo) => { const c = Math.floor((lo - g.w) / g.step), r = Math.floor((g.n - la) / g.step); return c < 0 || r < 0 || c >= g.cols || r >= g.rows ? -1 : r * g.cols + c; };
/** What it is like at one spot: temperature, wind, clouds, snow on the ground, and what is falling. */
export function weather(la, lo, t) {
  const a = grid('sky', t), r = grid('rain', t), out = {}; if (a) {
    const i = cell(a, la, lo), n = a.cols * a.rows, b = grid('sky', t + 3600), f = b && b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 0; if (i >= 0) { const v = k => a.data[k * n + i] * (1 - f) + (f ? b.data[k * n + i] * f : 0), e = (v(2) - 128) / 3, s = (v(3) - 128) / 3; out.temp = Math.round(v(0) - 100); out.snow = (v(1) / 80) ** 2; out.wind = Math.hypot(e, s) * 2.237; out.from = (Math.atan2(-e, -s) * 180 / Math.PI + 360) % 360; out.east = e; out.north = s; out.cloud = v(4); }
  }
  if (r) { const i = cell(r, la, lo); if (i >= 0) { out.rate = (r.data[i] / 24) ** 2; out.kind = r.data[r.cols * r.rows + i]; } }
  return out;
}
