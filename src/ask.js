// Asks a website for something, politely: one name for who is asking, a time limit, a size limit, and plain words for what went wrong.
export class Trouble extends Error { constructor(kind, say, wait) { super(say); this.kind = kind; this.wait = wait; } }
export const who = { name: 'live-map/0.1 (personal, open source)' };

export async function ask(url, { as = 'bytes', headers = {}, method = 'GET', body, seconds = 25, most = 40e6, signal } = {}) {
  let res; const stop = AbortSignal.timeout(seconds * 1000);
  try { res = await fetch(url, { method, body, signal: signal ? AbortSignal.any([stop, signal]) : stop, headers: { 'user-agent': who.name, accept: '*/*', ...headers } }); }
  catch (e) {
    const c = e.cause || e; if (e.name === 'TimeoutError') throw new Trouble('slow', 'did not answer in time');
    if (c.code === 'ENOTFOUND' || c.code === 'EAI_AGAIN') throw new Trouble('offline', 'could not be found, so this computer may be offline');
    throw new Trouble('blocked', 'could not be reached from here');
  }
  if (!res.ok) {
    const wait = +res.headers.get('retry-after') || 0; res.body?.cancel().catch(() => {});
    if (res.status === 429) throw new Trouble('busy', 'asked us to slow down', Math.max(wait, 300));
    if (res.status === 401 || res.status === 403) throw new Trouble('refused', 'would not let us in', 3600);
    if (res.status === 404) throw new Trouble('missing', 'has nothing at that address', 600);
    throw new Trouble('down', 'had a problem of its own', wait);
  }
  if (+res.headers.get('content-length') > most) { res.body?.cancel().catch(() => {}); throw new Trouble('big', 'sent far more than expected'); }
  if (as === 'stream') return res;
  const parts = []; let size = 0; for await (const c of res.body) { size += c.length; if (size > most) throw new Trouble('big', 'sent far more than expected'); parts.push(c); }
  const buf = Buffer.concat(parts);
  if (as === 'json') { try { return JSON.parse(buf.toString('utf8')); } catch { throw new Trouble('odd', 'sent something unreadable'); } }
  return as === 'text' ? buf.toString('utf8') : buf;
}
