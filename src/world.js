// Holds everything the map knows, checks each new reading for sense, and remembers what changed so pages only get the news.
import { KINDS, MOVES, metres } from './record.js';
const num = v => typeof v === 'number' && Number.isFinite(v);

export class World {
  constructor({ keep = 2700, now = () => Date.now() / 1000 } = {}) { this.things = new Map(); this.keep = keep; this.now = now; this.rev = 1; this.gone = []; this.odd = new Map(); this.refused = {}; }

  no(src, why) { const r = this.refused[src] ??= {}; r[why] = (r[why] || 0) + 1; return false; }

  /** Take in what one source just said. whole = this list is everything it has, so what is missing from it has ended. */
  hear(src, list, { whole = false } = {}) {
    const seen = new Set(); let kept = 0;
    for (const r of list) { if (this.one(src, r)) kept++; seen.add(r.id); }
    if (whole) for (const [id, r] of this.things) if (r.src === src && !seen.has(id) && !MOVES.has(r.kind)) this.drop(id);
    return kept;
  }

  one(src, r) {
    const k = KINDS[r.kind], now = this.now(); if (!k || !r.id) return this.no(src, 'not something this map knows');
    if (r.at && !(num(r.at[0]) && num(r.at[1]) && Math.abs(r.at[0]) <= 90 && Math.abs(r.at[1]) <= 180)) return this.no(src, 'no real place');
    const old = this.things.get(r.id); if (r.joins && !old) return false; // this only adds to something another source already told us about
    const next = { ...(old || {}), ...r, src: r.joins ? old.src : src }; delete next.joins;
    if (r.kind === 'sat') { next.rev = ++this.rev; this.things.set(r.id, next); return true; } // worked out ahead of time, so it replaces itself whole
    if (r.path) {
      const path = old?.path ? old.path.slice() : []; let took = 0;
      for (const p of r.path) if (this.step(src, r, path, p, k, now)) took++;
      if (!path.length) return false; next.path = path;
      if (!took && old) { if (this.same(old, next)) return true; }
    }
    if (r.reads) {
      const reads = old?.reads ? old.reads.slice() : []; let took = 0;
      for (const q of r.reads) {
        if (!num(q[0]) || !num(q[1])) { this.no(src, 'no number in it'); continue; }
        if (q[0] > now + 300) { this.no(src, 'from the future'); continue; }
        if ((k.min != null && q[1] < k.min) || (k.most != null && q[1] > k.most)) { this.no(src, 'number out of range'); continue; }
        const at = reads.findIndex(x => x[0] === q[0]); if (at >= 0) { if (reads[at][1] !== q[1]) { reads[at] = q; took++; } } else { reads.push(q); took++; }
      }
      if (!reads.length) return false; reads.sort((a, b) => a[0] - b[0]); next.reads = reads.slice(-200);
      if (!took && old && this.same(old, next)) return true;
    }
    if (old && !r.path && !r.reads && this.same(old, next)) return true;
    next.rev = ++this.rev; this.things.set(r.id, next); return true;
  }

  step(src, r, path, p, k, now) { // one position: is it somewhere, is it now, and could the thing have got there?
    const [t, la, lo] = p; if (!num(t) || !num(la) || !num(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180 || (Math.abs(la) < .01 && Math.abs(lo) < .01)) return this.no(src, 'no real place');
    if (r.kind !== 'sat') { if (t > now + 90) return this.no(src, 'from the future'); if (t < now - Math.min(k.gone, this.keep)) return this.no(src, 'too old'); }
    const last = path[path.length - 1];
    if (last) {
      if (t <= last[0]) { if (r.kind === 'sat' || t === last[0]) return false; return path.some(q => Math.abs(q[0] - t) < 1) ? false : this.no(src, 'out of order'); }
      const far = metres(last[1], last[2], la, lo), could = k.max * (t - last[0]) + 400;
      if (far > could) { // too far too fast. Believe it only if the next reading agrees with it.
        const w = this.odd.get(r.id); if (w && metres(w[1], w[2], la, lo) <= k.max * Math.max(1, t - w[0]) + 400) { this.odd.delete(r.id); path.length = 0; path.push(w); if (t <= w[0]) return true; }
        else { this.odd.set(r.id, p); return this.no(src, 'jumped too far'); }
      } else this.odd.delete(r.id);
      const b = path[path.length - 2]; if (b && far < 6 && metres(b[1], b[2], last[1], last[2]) < 6 && r.kind !== 'sat') { path[path.length - 1] = p; return true; } // standing still: keep only the first and last of it
    }
    path.push(p); return true;
  }

  same(a, b) { for (const k in b) { if (k === 'rev' || k === 'path' || k === 'reads') continue; if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) return false; } return true; }
  drop(id) { if (this.things.delete(id)) this.gone.push([++this.rev, id]); if (this.gone.length > 5000) this.gone.splice(0, 2500); }

  tidy() { // let go of what has been silent too long, and of old footprints
    const now = this.now();
    for (const [id, r] of this.things) {
      const k = KINDS[r.kind], p = r.path || r.reads, last = p?.length ? p[p.length - 1][0] : r.t ?? now;
      if ((r.until && r.until < now) || (r.kind !== 'sat' && now - last > (MOVES.has(r.kind) ? k.gone + this.keep : k.gone))) { this.drop(id); continue; }
      if (r.path && r.kind !== 'sat') while (r.path.length > 2 && r.path[1][0] < now - this.keep) r.path.shift();
    }
  }

  /** Everything, or only what changed after a given count. Moving things send just their newest steps when it is only news. */
  since(rev = 0) {
    const set = []; for (const r of this.things.values()) if (r.rev > rev) set.push(rev && r.path && r.kind !== 'sat' ? { ...r, path: r.path.slice(-4) } : r);
    return { rev: this.rev, set, gone: rev ? this.gone.filter(g => g[0] > rev).map(g => g[1]) : [] };
  }
}
