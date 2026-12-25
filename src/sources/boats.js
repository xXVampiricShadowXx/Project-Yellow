// Boats, from the radio signal ships send out themselves. A first look at who is where, then an open line that carries each new position.
import { ask, Trouble } from '../ask.js';
import { metres } from '../record.js';
const BOX = '46.9,-125.2,49.1,-122.1'.split(',').map(Number), RAD = Math.PI / 180;
export const title = s => s.trim().replace(/_/g, ' ').replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s'-])(\w)/g, (m, a, b) => a + b.toUpperCase()).replace(/'S\b/g, "'s").replace(/\b(Ii|Iii|Iv|Vi|Vii)\b/g, m => m.toUpperCase()).replace(/ (Of|And|The) /g, m => m.toLowerCase());
// Only boats at work. Sailboats, motor yachts, small fishing boats and anything unnamed stay off the map, because some are people's own.
export const job = (type, length) => type >= 70 && type < 80 ? 'Cargo ship' : type >= 80 && type < 90 ? 'Tanker' : type >= 60 && type < 70 ? (length > 180 ? 'Cruise ship' : length >= 18 ? 'Passenger boat' : null) : [31, 32, 52].includes(type) ? 'Tugboat' : type === 33 ? 'Dredge' : type === 50 ? 'Pilot boat' : null;

export function ferry(name, la, lo, kt, cog, plan, old, now, others = () => 0) { // which crossing is it on, and which way?
  const docks = plan.docks || []; if (!docks.length) return {};
  const near = docks.map(d => [metres(la, lo, d.lat, d.lon), d]).sort((a, b) => a[0] - b[0])[0], by = n => docks.find(d => d.name === n);
  if (near[0] < 700 && !(kt > 4)) {
    const x = near[1].name, ways = plan.pairs.filter(p => p.includes(x)).map(p => p[0] === x ? p[1] : p[0]); let to = ways.length === 1 ? ways[0] : old?.frm && old.to === x && ways.includes(old.frm) ? old.frm : old?.frm === x ? old.to : null;
    const crowd = others(x, name), go = to && !crowd && plan.sail.find(s => s[1] === x && s[2] === to && s[0] > now - 600); return { frm: x, to: to || undefined, dock: x, next: go ? [[go[0], x, 'leaves']] : [] };
  }
  let best = null; const k = Math.cos(la * RAD);
  for (const [a, b] of plan.pairs) for (const [f, t] of [[a, b], [b, a]]) {
    const A = by(f), B = by(t); if (!A || !B) continue; const ax = (A.lon - lo) * k * 111320, ay = (A.lat - la) * 111195, bx = (B.lon - lo) * k * 111320, byy = (B.lat - la) * 111195, L = Math.hypot(bx - ax, byy - ay), off = Math.abs(ax * byy - bx * ay) / L, along = -(ax * (bx - ax) + ay * (byy - ay)) / (L * L); if (along < -.1 || along > 1.1) continue;
    const want = Math.atan2(bx, byy) / RAD, turn = cog == null ? 0 : Math.abs(((want - cog + 540) % 360) - 180), cost = off + turn * 25 + (old?.to === t && old?.frm === f ? -1500 : 0) + L * .02; if (off < 4000 && turn < 80 && (!best || cost < best.cost)) best = { cost, frm: f, to: t, left: Math.hypot(bx, byy) };
  }
  if (!best) return { frm: undefined, to: undefined, dock: undefined, next: [] };
  return { frm: best.frm, to: best.to, dock: undefined, next: kt > 4 ? [[Math.round(now + best.left / (kt * .5144) + 90), best.to, 'arrives']] : [] };
}

const known = new Map(); // what each boat has said about itself
function thing(ctx, id, t, la, lo, kt, cog, hdg, beat) {
  const k = known.get(id); if (!k) return null; const now = ctx.world.now();
  if (k.ferry) { const old = ctx.world.things.get('ferry:' + k.name); const r = ferry(k.name, la, lo, kt, cog, ctx.plan, old, now, (x, me) => { for (const f of ctx.world.things.values()) if (f.kind === 'ferry' && f.dock === x && f.name !== me) return 1; return 0; }); return { id: 'ferry:' + k.name, kind: 'ferry', beat, name: k.name, line: 'Ferry', by: 'Washington State Ferries', hdg: hdg ?? cog, ...r, path: [[t, la, lo, null, kt]] }; }
  return { id: 'ship:' + id, kind: 'ship', beat, name: k.name, note: k.note, line: k.job, by: 'Its own crew', hdg: hdg ?? cog, bound: k.bound, path: [[t, la, lo, null, kt]] };
}
function meet(id, p) { // name, type, length, destination
  const old = known.get(id) || {}, name = p.name ? title(p.name) : old.raw, type = p.type || old.type, length = p.length || old.length; if (!name || !type) return;
  const wsf = /^Wsf /.test(name), what = job(type, length || 0); if (!wsf && !what) { known.delete(id); return; }
  known.set(id, { raw: name, ferry: wsf, name: wsf ? name.slice(4) : name, type, length, job: what, note: [what, length ? `${Math.round(length * 3.281)} feet long` : ''].filter(Boolean).join(', '), bound: p.destination ? title(p.destination).slice(0, 40) : old.bound });
}
const STREAM = 'https://ais.openwaters.io/v1/';
export default [{
  id: 'boats', name: 'Open Waters AIS', gives: 'Ferries, cargo ships, tugs and tankers', every: 120, group: 'Boats', credit: 'Open Waters AIS and AISHub', link: 'https://openwaters.io/ais/', whole: false,
  async read(ctx) { // everyone at once. Most of these come from a shared pool that is refilled about every five minutes.
    const d = await ask(`${STREAM}vessels?bbox=${BOX.join(',')}`, { ...ctx, as: 'json' }), out = [], now = ctx.world.now();
    for (const f of d.features) { const p = f.properties, [lo, la] = f.geometry.coordinates, t = Date.parse(p.seen) / 1000; if (now - t > 5400) continue; meet(p.mmsi, p); const x = thing(ctx, p.mmsi, t, +la.toFixed(5), +lo.toFixed(5), p.sog ?? null, p.cog ?? null, p.heading < 360 ? p.heading : null, p.source === 'aishub' ? 300 : 60); if (x) out.push(x); }
    return { things: out };
  }
}, {
  id: 'radio', name: 'Open Waters AIS, as it is heard', gives: 'The same boats, second by second near a volunteer’s antenna', every: 5, group: 'Boats', credit: 'Open Waters AIS', link: 'https://openwaters.io/ais/', whole: false, as: 'boats',
  async read(ctx) {
    const res = await ask(`${STREAM}stream?bbox=${BOX.join(',')}`, { headers: { accept: 'text/event-stream' }, as: 'stream', seconds: 1800, signal: ctx.signal });
    const say = new TextDecoder(); let rest = '', batch = [], last = Date.now(); const begun = Date.now();
    try {
      for await (const c of res.body) {
        rest += say.decode(c, { stream: true }); const parts = rest.split('\n\n'); rest = parts.pop(); if (rest.length > 1e6) rest = '';
        for (const e of parts) {
          const l = e.split('\n').find(q => q.startsWith('data:')); if (!l) continue; let m; try { m = JSON.parse(l.slice(5)); } catch { continue; } const b = m.message; if (!b) continue;
          if (m.msg_type === 'ShipStaticData') meet(m.mmsi, { name: b.Name, type: b.Type, length: b.Dimension ? b.Dimension.A + b.Dimension.B : 0, destination: b.Destination });
          else if (/PositionReport$/.test(m.msg_type) && m.lat != null) { const x = thing(ctx, m.mmsi, Date.parse(m.time) / 1000, +m.lat.toFixed(5), +m.lon.toFixed(5), b.Sog < 102 ? b.Sog : null, b.Cog < 360 ? b.Cog : null, b.TrueHeading < 360 ? b.TrueHeading : null, 60); if (x) batch.push(x); }
        }
        if (Date.now() - last > 3000) { const newest = new Map(batch.map(x => [x.id, x])); ctx.hear([...newest.values()]); batch = []; last = Date.now(); }
      }
    } catch (e) { if (Date.now() - begun < 20000) throw new Trouble('down', 'closed the line early'); }
    return { things: batch, again: 5 };
  }
}, {
  id: 'wsf', name: 'Washington State Ferries', gives: 'Exact ferry routes, delays and arrival times', every: 30, needs: 'wsdot', group: 'Boats', credit: 'WSDOT', whole: false, proof: 'docs',
  async read(ctx) {
    const d = await ask('https://www.wsdot.wa.gov/ferries/api/vessels/rest/vessellocations?apiaccesscode=' + encodeURIComponent(ctx.keys.wsdot), { ...ctx, as: 'json' });
    const t = s => { const m = /\/Date\((\d+)/.exec(s || ''); return m ? m[1] / 1000 : null; };
    return { things: d.filter(v => v.InService && v.Latitude).map(v => { const eta = t(v.Eta), left = t(v.LeftDock), plan = t(v.ScheduledDeparture), from = v.DepartingTerminalName, to = v.ArrivingTerminalName; return { id: 'ferry:' + v.VesselName, kind: 'ferry', beat: 60, name: v.VesselName, line: 'Ferry', by: 'Washington State Ferries', frm: from, to, dock: v.AtDock ? from : undefined, hdg: v.Heading, late: left && plan ? Math.round(left - plan) : undefined, next: v.AtDock ? (plan ? [[plan, from, 'leaves']] : []) : eta ? [[eta, to, 'arrives']] : [], path: [[t(v.TimeStamp), v.Latitude, v.Longitude, null, v.Speed]] }; }) };
  }
}];
