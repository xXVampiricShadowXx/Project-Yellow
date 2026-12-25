// Runs the sources: asks each one as often as it likes to be asked, tries once more soon when it stumbles, backs off when it keeps struggling, and stops when nobody is looking.
import { Trouble } from './ask.js';

export class Keeper {
  constructor(world, sources, ctx) {
    this.world = world; this.ctx = ctx; this.watchers = 0; this.until = 0;
    this.jobs = sources.map(s => ({ s, state: s.needs && !ctx.keys[s.needs] ? 'key' : 'waiting', next: 0, fails: 0, asked: 0, day: 0, last: null, say: '', things: 0 }));
  }
  get awake() { return this.watchers > 0 || Date.now() < this.until; }
  warm(sec) { this.until = Math.max(this.until, Date.now() + sec * 1000); }
  start() { this.timer = setInterval(() => this.turn(), 500); this.turn(); }
  stop() { clearInterval(this.timer); for (const j of this.jobs) j.stop?.abort(); }
  turn() {
    const now = Date.now(); if (now - (this.tidied || 0) > 15000) { this.tidied = now; this.world.tidy(); }
    if (!this.awake) { for (const j of this.jobs) if (j.stop) { j.stop.abort(); j.stop = null; } return; }
    for (const j of this.jobs) if (j.state !== 'key' && !j.busy && now >= j.next) this.run(j);
  }
  async run(j) {
    const s = j.s, day = Math.floor(Date.now() / 864e5); if (j.dayIs !== day) { j.dayIs = day; j.day = 0; }
    if (s.perDay && j.day >= s.perDay) { j.state = 'resting'; j.say = 'has given us all it gives in a day'; j.next = (day + 1) * 864e5; return; }
    j.busy = true; j.asked++; j.day++; j.stop = new AbortController();
    try {
      const out = await s.read({ ...this.ctx, world: this.world, signal: j.stop.signal, job: j, hear: (list, o) => { j.things = this.world.hear(s.as || s.id, list, o); j.state = 'live'; j.last = Date.now() / 1000; j.fails = 0; } });
      if (out) { const list = Array.isArray(out) ? out : out.things; j.things = this.world.hear(s.as || s.id, list, { whole: s.whole !== false, ...(out.how || {}) }); if (list.length || !out.quiet) j.say = out.say || ''; }
      j.state = 'live'; j.last = Date.now() / 1000; j.fails = 0; j.next = Date.now() + (out?.again ?? s.every) * 1000;
    } catch (e) {
      if (!this.awake) { j.next = 0; }
      else {
        const known = e instanceof Trouble; j.fails++; j.state = known ? e.kind : 'odd'; j.say = known ? e.message : 'sent something we could not read'; if (!known) console.error(`[${s.id}]`, e.stack || e);
        j.next = Date.now() + Math.max((e.wait || 0) * 1000, (j.fails === 1 ? Math.min(60, Math.max(s.every, 15)) : Math.min(1800, Math.max(s.every, 15) * 2 ** Math.min(j.fails - 1, 6))) * 1000);
      }
    }
    j.busy = false; j.stop = null;
  }
  report() {
    return this.jobs.map(({ s, state, say, last, things, asked, fails }) => ({ id: s.id, name: s.name, gives: s.gives, credit: s.credit, link: s.link, every: s.every, group: s.group, needs: s.needs && this.ctx.keyNames?.[s.needs], proof: s.proof, state, say, last, things, asked, fails, odd: this.world.refused[s.id] || null }));
  }
}
