// A small reader for protocol buffers, just enough for transit feeds (GTFS-Realtime). No library needed.
export function fields(buf, from = 0, to = buf.length) {
  const out = []; let i = from;
  const varint = () => { let v = 0, m = 1, b; do { if (i >= to) throw Error('cut short'); b = buf[i++]; v += (b & 127) * m; m *= 128; } while (b & 128); return v; };
  while (i < to) {
    const key = varint(), n = Math.floor(key / 8), type = key % 8;
    if (type === 0) out.push([n, varint()]);
    else if (type === 5) { out.push([n, buf.readFloatLE(i), i]); i += 4; }
    else if (type === 1) { out.push([n, buf.readDoubleLE(i), i]); i += 8; }
    else if (type === 2) { const len = varint(); if (i + len > to) throw Error('cut short'); out.push([n, buf.subarray(i, i + len)]); i += len; }
    else throw Error('not a protocol buffer');
  }
  return out;
}
const one = (f, n) => { const q = f.find(x => x[0] === n); return q && q[1]; };
const all = (f, n) => f.filter(x => x[0] === n).map(x => x[1]);
const str = b => b == null ? undefined : b.toString('utf8');
const sub = b => b == null ? [] : fields(b);
const signed = v => v > 2 ** 31 ? v - 2 ** 64 : v; // delays can be negative

const trip = b => { const f = sub(b); return { id: str(one(f, 1)), date: str(one(f, 3)), rel: one(f, 4) || 0, route: str(one(f, 5)), dir: one(f, 6) }; };
const words = b => { const t = all(sub(b), 1).map(x => { const f = sub(x); return [str(one(f, 2)) || '', str(one(f, 1)) || '']; }); return (t.find(x => /^en/.test(x[0]) && !/html/.test(x[0])) || t[0] || ['', ''])[1]; };

/** Turns one feed file into { time, vehicles, trips, alerts } with plain names. */
export function transit(buf) {
  const top = fields(buf), head = sub(one(top, 1)), out = { time: one(head, 3) || 0, vehicles: [], trips: [], alerts: [] };
  for (const e of all(top, 2)) {
    const f = fields(e), id = str(one(f, 1)), v = one(f, 4), u = one(f, 3), a = one(f, 5);
    if (v) {
      const q = fields(v), p = sub(one(q, 2)), who = sub(one(q, 8));
      out.vehicles.push({ id: str(one(who, 1)) || id, label: str(one(who, 2)), trip: trip(one(q, 1)), lat: one(p, 1), lon: one(p, 2), hdg: one(p, 3), speed: one(p, 5), time: one(q, 5) || out.time, stop: str(one(q, 7)), status: one(q, 4) });
    }
    if (u) {
      const q = fields(u);
      out.trips.push({ trip: trip(one(q, 1)), vehicle: str(one(sub(one(q, 3)), 1)), time: one(q, 4) || out.time, stops: all(q, 2).map(s => { const x = sub(s), ar = sub(one(x, 2)), de = sub(one(x, 3)); return { stop: str(one(x, 4)), seq: one(x, 1), at: one(ar, 2) || one(de, 2), leaves: one(de, 2), delay: signed(one(ar, 1) ?? one(de, 1) ?? 0), hasDelay: one(ar, 1) != null || one(de, 1) != null }; }) });
    }
    if (a) {
      const q = fields(a), pe = all(q, 1).map(x => { const y = sub(x); return [one(y, 1) || 0, one(y, 2) || Infinity]; });
      out.alerts.push({ id, when: pe, about: all(q, 5).map(x => { const y = sub(x); return { agency: str(one(y, 1)), route: str(one(y, 2)), stop: str(one(y, 5)) }; }), title: words(one(q, 10)), text: words(one(q, 11)) });
    }
  }
  return out;
}
