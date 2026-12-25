// Starts the live map on this computer. Nothing here is open to the internet: only this machine can see the page.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { World } from './src/world.js';
import { Keeper } from './src/keeper.js';
import { ask, who } from './src/ask.js';

const HOME = path.dirname(fileURLToPath(import.meta.url)), at = (...p) => path.join(HOME, ...p);
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); } catch (e) { if (e.code !== 'ENOENT') console.error('Could not read', path.basename(f), '- check its commas and quotes.'); return {}; } };
const set = { port: 8124, ...read(at('settings.json')) }, keys = set.keys || {}; if (set.askingAs) who.name = String(set.askingAs).slice(0, 120);

const cache = at('cache'); fs.mkdirSync(cache, { recursive: true });
const disk = { // a small shelf of files we already asked for
  get(name, sec) { try { const f = path.join(cache, name), s = fs.statSync(f); return Date.now() - s.mtimeMs < sec * 1000 ? fs.readFileSync(f) : null; } catch { return null; } },
  put(name, b) { const f = path.join(cache, name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.new', b); fs.renameSync(f + '.new', f); }
};
const places = JSON.parse(fs.readFileSync(at('data/places.json'))), world = new World(), plan = {}, grids = new Map();
const only = process.env.LIVE_MAP_ONLY?.split(','), off = new Set(set.off || []);
const sources = (await Promise.all(['transit', 'timetable', 'agencies', 'boats', 'air', 'sky', 'land'].map(n => import(`./src/sources/${n}.js`)))).flatMap(m => m.default).filter(s => (!only || only.includes(s.id)) && !off.has(s.id)).sort((a, b) => /plan|book/.test(b.id) - /plan|book/.test(a.id));
const keeper = new Keeper(world, sources, { keys, keyNames: { onebusaway: 'a OneBusAway key', wsdot: 'a state transportation (WSDOT) key' }, disk, plan, grids, places, names: { stops: new Map(), routes: new Map(), trips: new Map() } });

/* Ground tiles: fetched once, then kept. The page never talks to anyone but this program. */
const TILE = { land: { most: 13, days: 365, type: 'image/png', url: (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png` }, ground: { most: 14, days: 30, type: 'application/x-protobuf', url: async (z, x, y) => (await ground()).replace('{z}', z).replace('{x}', x).replace('{y}', y) } };
let groundAt = 0, groundUrl; const ground = async () => { if (!groundUrl || Date.now() - groundAt > 864e5) { groundUrl = JSON.parse(await ask('https://tiles.openfreemap.org/planet')).tiles[0]; if (!/^https:\/\/tiles\.openfreemap\.org\//.test(groundUrl)) throw Error('moved'); groundAt = Date.now(); } return groundUrl; };
let busy = 0; const line = [], coming = new Map(), turn = async f => { if (busy >= 4) await new Promise(r => line.push(r)); busy++; try { return await f(); } finally { busy--; line.shift()?.(); } };
async function tile(kind, z, x, y) {
  const k = TILE[kind], name = `${kind}/${z}/${x}-${y}`, got = disk.get(name, k.days * 86400); if (got) return got; if (coming.has(name)) return coming.get(name);
  const p = turn(async () => { let b = await ask(await k.url(z, x, y), { most: 8e6 }); if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b); disk.put(name, b); return b; }).finally(() => coming.delete(name)); coming.set(name, p); return p;
}

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', woff2: 'font/woff2', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml', md: 'text/plain; charset=utf-8' };
const SAFE = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; script-src 'self' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" };
const files = new Map(); // small static files, squeezed once
function page(res, url) {
  const p = url === '/' ? 'web/index.html' : url === '/record.js' ? 'src/record.js' : url === '/places.json' ? 'data/places.json' : 'web' + url, f = path.normalize(at(p)); if (!f.startsWith(HOME + path.sep) || p.includes('..')) return end(res, 404);
  let s; try { s = fs.statSync(f); } catch { return end(res, 404); } if (!s.isFile()) return end(res, 404); const ext = f.split('.').pop(); let q = files.get(f); if (!q || q.m !== s.mtimeMs) files.set(f, q = { m: s.mtimeMs, b: ext === 'woff2' ? fs.readFileSync(f) : zlib.gzipSync(fs.readFileSync(f)) });
  res.writeHead(200, { ...SAFE, 'content-type': MIME[ext] || 'application/octet-stream', 'cache-control': 'no-cache', ...(ext === 'woff2' ? {} : { 'content-encoding': 'gzip' }) }); res.end(q.b);
}
const end = (res, code) => { res.writeHead(code, SAFE); res.end(); };
const send = (res, o) => { res.writeHead(200, { ...SAFE, 'content-type': 'application/json', 'content-encoding': 'gzip', 'cache-control': 'no-store' }); res.end(zlib.gzipSync(JSON.stringify(o), { level: 4 })); };
const status = () => ({ now: Date.now() / 1000, sources: keeper.report(), plan: plan.rev || 0 });

const server = http.createServer(async (req, res) => {
  try {
    if (req.method !== 'GET') return end(res, 405); const host = (req.headers.host || '').replace(/:\d+$/, ''); if (!set.open && !['localhost', '127.0.0.1', '[::1]'].includes(host)) return end(res, 403);
    const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname); let m;
    if (p === '/api/world') { keeper.warm(30); return send(res, { ...world.since(0), ...status() }); }
    if (p === '/api/plan') return send(res, { rev: plan.rev || 0, lines: [...(plan.rail || []), ...Object.values(plan.local || {}).flat()], stops: plan.stops || [], sail: plan.sail || [], due: plan.due || [] });
    if (p === '/api/live') {
      res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' }); keeper.watchers++; let rev = +u.searchParams.get('rev') || 0, n = 0; if (rev > world.rev) rev = 0;
      const tell = () => { if (res.writableLength > 4e6) return; const d = world.since(rev); if (d.set.length || d.gone.length || n % 10 === 0) { res.write(`data: ${JSON.stringify({ ...d, ...(n % 5 === 0 ? status() : { now: Date.now() / 1000 }) })}\n\n`); rev = d.rev; } n++; }; tell(); const timer = setInterval(tell, 1000);
      res.on('close', () => { clearInterval(timer); keeper.watchers--; keeper.warm(20); }); return;
    }
    if ((m = /^\/api\/grid\/(rain|sky|aurora)\/(\d+)$/.exec(p))) { const g = grids.get(m[1])?.get(+m[2]); if (!g) return end(res, 404); res.writeHead(200, { ...SAFE, 'content-type': 'application/octet-stream', 'content-encoding': 'gzip', 'cache-control': 'max-age=3600' }); return res.end(g.gz); }
    if ((m = /^\/(land|ground)\/(\d+)\/(\d+)\/(\d+)\.(png|pbf)$/.exec(p))) { const [z, x, y] = [+m[2], +m[3], +m[4]]; if (z > TILE[m[1]].most || x >= 2 ** z || y >= 2 ** z) return end(res, 404); try { const b = await tile(m[1], z, x, y); res.writeHead(200, { ...SAFE, 'content-type': TILE[m[1]].type, 'cache-control': 'max-age=86400' }); return res.end(b); } catch (e) { return end(res, e.kind === 'missing' ? 404 : 502); } }
    page(res, p);
  } catch (e) { console.error(e); if (!res.headersSent) end(res, 500); else res.end(); }
});
const port = +(process.env.PORT || set.port);
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `\nThe map is already running, or something else is using number ${port}. Open http://localhost:${port} in your browser, or close the other window first.` : e.message); process.exit(1); });
server.listen(port, set.open ? undefined : '127.0.0.1', () => { keeper.start(); keeper.warm(60); console.log(`\n  The live map is running.\n  Open  http://localhost:${port}  in your browser.\n  Close this window to stop it.\n`); });
const bye = () => { keeper.stop(); process.exit(0); }; process.on('SIGINT', bye); process.on('SIGTERM', bye);
