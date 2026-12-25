// The world everything happens in: land, water, hills, streets and lines. The data changes this world itself.
//   the tide uncovers a strip of shore, rivers widen as they near flood, snow lies white where it is lying, rain darkens the ground.
import * as ml from './maplibre-gl.js';
import { C, faint } from './look.js';
import { grid, things, tape, tapeTile } from './feed.js';
// The ending tells MapLibre to start its helper as a plain script, which a locked-down frame also accepts.
ml.setWorkerUrl(new URL('./maplibre-gl-worker.js', import.meta.url).href + '#.cjs');
const W8 = (...s) => ['interpolate', ['exponential', 1.5], ['zoom'], ...s], is = (...v) => ['match', ['get', 'cls'], v, true, false], cl = (...v) => ['match', ['get', 'class'], v, true, false], round = { 'line-cap': 'round', 'line-join': 'round' };
const KEYS = ['blue', 'green', 'orange', 'link1', 'link2', 'amtrak', 'sounder', 'ferry', 'freight'], line = () => ['match', ['get', 'c'], ...KEYS.flatMap(k => [k, C[k]]), C.busline], side = ['match', ['get', 'id'], ['1 Line', 'cascades'], -1, ['2 Line', 'N Line'], 1, 0];
const empty = { type: 'FeatureCollection', features: [] };
export const BOX = { w: -126, e: -116, s: 45, n: 50 }, corners = b => [[b.w, b.n], [b.e, b.n], [b.e, b.s], [b.w, b.s]];
export const world = { map: null, ok: false, ground: false, broken: false, three: false, tide: 0, swell: ['literal', 1], area: null };
const sheet = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }, wet = sheet(1000, 740), white = sheet(700, 520), soft = (la, lo) => { const e = Math.min(BOX.n - la, la - BOX.s, lo - BOX.w, BOX.e - lo) / .45; return e >= 1 ? 1 : Math.max(0, e * e * (3 - 2 * e)); }, glow = sheet(360, 256), dusk = sheet(360, 256);

const LAYERS = () => { const g = world.ground; return [
  { id: 'bg', type: 'background', paint: { 'background-color': g ? ['step', ['zoom'], C.sea, 6, C.land] : C.sea } },
  { id: 'world', type: 'fill', source: 'world', maxzoom: g ? 6 : 24, paint: { 'fill-color': C.land, 'fill-antialias': false } },
  { id: 'wood', type: 'fill', source: 'ground', 'source-layer': 'landcover', minzoom: 6, filter: cl('wood'), paint: { 'fill-color': C.wood, 'fill-antialias': false, 'fill-opacity': .55 } },
  { id: 'hills', type: 'hillshade', source: 'dem', minzoom: 4.5, paint: { 'hillshade-shadow-color': C.shade, 'hillshade-highlight-color': C.light, 'hillshade-accent-color': C.shade, 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, .3, 8, .42, 12, .3] } },
  { id: 'white', type: 'raster', source: 'white', minzoom: 4, paint: { 'raster-opacity': .92, 'raster-fade-duration': 0 } },
  { id: 'hills2', type: 'hillshade', source: 'dem', minzoom: 6, paint: { 'hillshade-shadow-color': C.shade, 'hillshade-highlight-color': 'rgba(0,0,0,0)', 'hillshade-accent-color': 'rgba(0,0,0,0)', 'hillshade-exaggeration': .22 } },
  { id: 'water', type: 'fill', source: 'ground', 'source-layer': 'water', minzoom: 6, paint: { 'fill-color': C.sea } },
  { id: 'shore', type: 'line', source: 'ground', 'source-layer': 'water', minzoom: 9, filter: cl('ocean'), layout: { 'line-join': 'round' }, paint: { 'line-color': C.sand, 'line-width': 0, 'line-offset': 0 } },
  { id: 'river', type: 'line', source: 'ground', 'source-layer': 'waterway', minzoom: 6.5, filter: ['all', cl('river', 'canal'), ['!=', ['get', 'brunnel'], 'tunnel']], layout: round, paint: { 'line-color': C.sea, 'line-width': 1 } },
  { id: 'stream', type: 'line', source: 'ground', 'source-layer': 'waterway', minzoom: 12, filter: cl('stream'), layout: round, paint: { 'line-color': C.sea, 'line-width': W8(12, .6, 15, 2) } },
  { id: 'wet', type: 'raster', source: 'wet', minzoom: 3.5, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 6, .95, 9, .7, 11, .5], 'raster-fade-duration': 0 } },
  { id: 'area', type: 'fill', source: 'areas', filter: ['get', 'on'], paint: { 'fill-color': C.warn, 'fill-opacity': .16 } },
  { id: 'edge', type: 'line', source: 'areas', layout: round, paint: { 'line-color': C.warn, 'line-opacity': ['case', ['get', 'on'], 1, .5], 'line-width': ['case', ['get', 'on'], 2.5, 1.4] } },
  { id: 'rails', type: 'line', source: 'ground', 'source-layer': 'transportation', minzoom: 9, filter: ['all', cl('rail', 'transit'), ['!=', ['get', 'service'], 'yard']], paint: { 'line-color': C.soft, 'line-opacity': .45, 'line-width': W8(9, .6, 14, 1.8) } },
  { id: 'lanes', type: 'line', source: 'ground', 'source-layer': 'transportation', minzoom: 12.5, filter: cl('minor', 'service', 'tertiary'), layout: round, paint: { 'line-color': C.road, 'line-width': W8(12.5, .6, 15, 5, 17, 14) } },
  { id: 'roads', type: 'line', source: 'ground', 'source-layer': 'transportation', minzoom: 7, filter: cl('motorway', 'trunk', 'primary', 'secondary'), layout: round, paint: { 'line-color': C.road, 'line-width': W8(7, ['match', ['get', 'class'], 'motorway', 1.4, 'trunk', 1, .2], 11, ['match', ['get', 'class'], 'motorway', 4, 'trunk', 3, 1.6], 15, ['match', ['get', 'class'], 'motorway', 14, 'trunk', 11, 8]) } },
  { id: 'truck', type: 'line', source: 'lines', minzoom: 7, filter: is('truck'), layout: round, paint: { 'line-color': C.freight, 'line-opacity': .22, 'line-width': W8(7, 2, 10, ['match', ['get', 'id'], 'tr-5', 13, 7], 13, ['match', ['get', 'id'], 'tr-5', 30, 16]) } },
  { id: 'freight', type: 'line', source: 'lines', minzoom: 5.5, filter: is('freight'), layout: round, paint: { 'line-color': C.freight, 'line-opacity': .36, 'line-width': W8(5.5, 1.5, 10, ['match', ['get', 'id'], 'fr-s', 15, 'fr-n', 10, 9], 13, ['match', ['get', 'id'], 'fr-s', 32, 'fr-n', 22, 19]) } },
  { id: 'local', type: 'line', source: 'lines', minzoom: 8.6, filter: is('local'), layout: round, paint: { 'line-color': C.busline, 'line-width': W8(8.6, .7, 10, 1.6, 12, 3.2, 14, 6) } },
  { id: 'mid', type: 'line', source: 'lines', minzoom: 7.6, filter: is('mid'), layout: round, paint: { 'line-color': C.busline, 'line-width': W8(7.6, .8, 10, 2.6, 12, 4.4, 14, 7) } },
  { id: 'ferry', type: 'line', source: 'lines', minzoom: 7.2, filter: is('ferry'), layout: round, paint: { 'line-color': C.ferry, 'line-dasharray': [0, 1.9], 'line-width': W8(7.2, 1.2, 10, 4, 13, 7) } },
  { id: 'case', type: 'line', source: 'lines', minzoom: 6, filter: is('big'), layout: round, paint: { 'line-color': C.card, 'line-offset': W8(6, 0, 9, ['*', 1.3, side], 13, ['*', 4, side]), 'line-width': W8(6, 1.4, 10, 7.4, 12, 10.500, 14, 16) } },
  { id: 'big', type: 'line', source: 'lines', minzoom: 6, filter: is('big'), layout: round, paint: { 'line-color': line(), 'line-offset': W8(6, 0, 9, ['*', 1.3, side], 13, ['*', 4, side]), 'line-width': W8(6, 1, 10, 4.6, 12, 7, 14, 12) } },
  { id: 'stops', type: 'circle', source: 'stops', minzoom: 9.6, paint: { 'circle-color': C.card, 'circle-stroke-color': line(), 'circle-radius': W8(9.6, 1.7, 12, 3.6, 14, 6), 'circle-stroke-width': W8(9.6, 1.1, 12, 2, 14, 3) } },
  { id: 'houses', type: 'fill-extrusion', source: 'ground', 'source-layer': 'building', minzoom: 13, paint: { 'fill-extrusion-color': C.house, 'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 13, 0, 14.2, ['coalesce', ['get', 'render_height'], 6]], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': .92 } },
  { id: 'dusk', type: 'raster', source: 'dusk', maxzoom: 7, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 1, 7, 0], 'raster-fade-duration': 0 } },
  { id: 'glow', type: 'raster', source: 'glow', maxzoom: 7, paint: { 'raster-opacity': ['interpolate', ['linear'], ['zoom'], 4.5, 1, 7, 0], 'raster-fade-duration': 0 } }]; };

export function begin(el, ready) {
  const o = tape ? 'tape://' : location.href.replace(/[^/]*$/, ''); if (tape) ml.addProtocol('tape', async q => { const [, kind, z, x, y] = q.url.match(/(\w+)\/(\d+)\/(\d+)\/(\d+)/); return { data: await tapeTile(kind, +z, +x, +y) }; });
  try {
    const map = world.map = new ml.Map({ container: el, center: [-122.31, 47.905], zoom: 9.9, minZoom: .6, maxZoom: 17, maxPitch: 78, attributionControl: false, fadeDuration: 0, renderWorldCopies: false, dragRotate: false, pitchWithRotate: true, touchPitch: false,
      style: { version: 8, projection: { type: 'globe' }, sources: { world: { type: 'geojson', data: empty, maxzoom: 6 }, lines: { type: 'geojson', data: empty, maxzoom: 13 }, stops: { type: 'geojson', data: empty }, areas: { type: 'geojson', data: empty, maxzoom: 11 },
        ground: { type: 'vector', tiles: [o + 'ground/{z}/{x}/{y}.pbf'], maxzoom: 14 }, dem: { type: 'raster-dem', tiles: [o + 'land/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: tape ? 11 : 13 }, bare: { type: 'raster-dem', tiles: [o + 'land/{z}/{x}/{y}.png'], tileSize: 256, encoding: 'terrarium', maxzoom: tape ? 11 : 12 },
        wet: { type: 'canvas', canvas: wet, animate: false, coordinates: corners(BOX) }, white: { type: 'canvas', canvas: white, animate: false, coordinates: corners(BOX) }, glow: { type: 'canvas', canvas: glow, animate: false, coordinates: corners({ w: -180, e: 180, s: -85, n: 85 }) }, dusk: { type: 'canvas', canvas: dusk, animate: false, coordinates: corners({ w: -180, e: 180, s: -85, n: 85 }) } }, layers: LAYERS() } });
    map.touchZoomRotate.disableRotation(); let said = new Set(); map.on('error', e => { const m = e.error?.message || ''; if (!/50[0-9]|404/.test(m) && !said.has(m)) { said.add(m); console.log('map', m); } });
    map.on('data', e => { if (!world.ground && e.sourceId === 'ground' && e.tile && e.tile.state === 'loaded') { world.ground = true; for (const l of LAYERS()) if (l.id === 'world') map.setLayerZoomRange(l.id, l.minzoom || 0, l.maxzoom || 24); map.setPaintProperty('bg', 'background-color', LAYERS()[0].paint['background-color']); } });
    map.on('load', () => { world.ok = true; ready(); }); return map;
  } catch (e) { world.broken = true; console.log('map', e.message); return null; }
}
export function paint(on, dimmed) { // light or dark, and who steps back when something is picked
  const map = world.map; if (!map || !world.ok) return;
  for (const l of LAYERS()) for (const k in l.paint) if (/color/.test(k)) map.setPaintProperty(l.id, k, l.paint[k]);
  const dim = (full, low) => on ? ['match', ['get', 'id'], [...on], full, low] : full;
  for (const [id, full, low] of [['truck', .22, .1], ['freight', .36, .14], ['local', 1, .35], ['mid', 1, .35], ['ferry', 1, .3], ['case', 1, .5], ['big', 1, .22]]) map.setPaintProperty(id, 'line-opacity', dim(['truck', 'freight'].includes(id) && on ? .8 : full, low));
  map.setSky({ 'sky-color': C.sky, 'horizon-color': C.haze, 'fog-color': C.haze, 'fog-ground-blend': .75, 'horizon-fog-blend': .6, 'sky-horizon-blend': .9, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, .9, 5, .7, 7, 0] });
  const s = on ? ['match', ['get', 'l'], [...on].map(String), 1, .15] : 1; map.setPaintProperty('stops', 'circle-opacity', s); map.setPaintProperty('stops', 'circle-stroke-opacity', s); water();
}
/** The tide draws the shoreline in or out, and each river is as wide as it is high. */
export function water() {
  const map = world.map; if (!map || !world.ok) return; const k = world.tide, w = W8(9, .8 * k, 11, 3.4 * k, 13, 7 * k, 15, 13 * k);
  map.setPaintProperty('shore', 'line-width', w); map.setPaintProperty('shore', 'line-offset', W8(9, .4 * k, 11, 1.7 * k, 13, 3.5 * k, 15, 6.500 * k)); const s = world.swell; map.setPaintProperty('river', 'line-width', W8(6.5, ['*', .7, s], 9, ['*', 1.5, s], 12, ['*', 3.4, s], 15, ['*', 9, s]));
}
const merc = la => Math.asinh(Math.tan(la * Math.PI / 180)), unmerc = y => Math.atan(Math.sinh(y)) * 180 / Math.PI, rgb = s => s.match(/\d+/g).map(Number), last = {};
function fresh(id) { const s = world.map.getSource(id); if (s) { s.play(); s.pause(); } }
const sunAt = t => { const d = t / 86400 + 2440587.5 - 2451545, g = (357.529 + .98560028 * d) * Math.PI / 180, L = (280.459 + .98564736 * d + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * Math.PI / 180, e = 23.439 * Math.PI / 180; return { dec: Math.asin(Math.sin(e) * Math.sin(L)), ra: Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)), st: (280.46062 + 360.98564737 * d) * Math.PI / 180 }; };
const gloom = up => (rgb(C.night)[2] > 20 ? 105 : 58) * Math.max(0, Math.min(1, (3 - up) / 15)); // how much night to lay down, by how high the sun is in degrees
/** Night at the very top or bottom of the world, where map pictures cannot reach: how dark, from 0 to 1. */
export const poleNight = (t, north) => gloom(sunAt(t).dec * 180 / Math.PI * (north ? 1 : -1)) / 255;
/** Lay rain, snow and the northern lights onto the ground for one moment. */
export function weatherOnGround(t, theme) {
  if (!world.ok) return; const r = grid('rain', t), a = grid('sky', t), n = grid('aurora', t);
  const spread = (c, b, put) => { const x = c.getContext('2d'), im = x.createImageData(c.width, c.height), top = merc(b.n), bot = merc(b.s); for (let y = 0; y < c.height; y++) { const la = unmerc(top + (bot - top) * (y + .5) / c.height); for (let q = 0; q < c.width; q++) put(im.data, (y * c.width + q) * 4, la, b.w + (b.e - b.w) * (q + .5) / c.width); } x.putImageData(im, 0, 0); };
  if (r && last.rain !== r.t + theme) { last.rain = r.t + theme; const R = rgb(C.rain), S = rgb(C.flake), k = r.cols * r.rows; spread(wet, BOX, (d, o, la, lo) => { const i = Math.floor((r.n - la) / r.step) * r.cols + Math.floor((lo - r.w) / r.step), v = r.data[i] || 0; if (!v) return; const s = r.data[k + i] === 2, c = s ? S : R; d[o] = c[0]; d[o + 1] = c[1]; d[o + 2] = c[2]; d[o + 3] = Math.max(0, Math.min(190, (v - 3) * (s ? 2.4 : 2.1))) * soft(la, lo); }); fresh('wet'); }
  if (a && last.sky !== a.t + theme) { last.sky = a.t + theme; const S = rgb(C.snow), k = a.cols * a.rows; spread(white, BOX, (d, o, la, lo) => { const fy = Math.max(0, Math.min(a.rows - 1.001, (a.n - la) / a.step - .5)), fx = Math.max(0, Math.min(a.cols - 1.001, (lo - a.w) / a.step - .5)), y = Math.floor(fy), x = Math.floor(fx), p = fx - x, q = fy - y, at = (yy, xx) => a.data[k + yy * a.cols + xx], v = (at(y, x) * (1 - p) + at(y, x + 1) * p) * (1 - q) + (at(y + 1, x) * (1 - p) + at(y + 1, x + 1) * p) * q; d[o] = S[0]; d[o + 1] = S[1]; d[o + 2] = S[2]; d[o + 3] = Math.max(0, Math.min(250, (v - 7) * 5.5)) * soft(la, lo); }); fresh('white'); } // full white at about 4 inches deep
  const min = Math.floor(t / 120); if (last.dusk !== min + theme) { last.dusk = min + theme; const N = rgb(C.night), { dec, ra, st } = sunAt(t); spread(dusk, { w: -180, e: 180, s: -85, n: 85 }, (q, o, la, lo) => { const f = la * Math.PI / 180, up = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(st + lo * Math.PI / 180 - ra)) * 180 / Math.PI; q[o] = N[0]; q[o + 1] = N[1]; q[o + 2] = N[2]; q[o + 3] = gloom(up); }); fresh('dusk'); }
  if (n && last.glow !== n.t + theme) { last.glow = n.t + theme; const G = rgb(C.glow); spread(glow, { w: -180, e: 180, s: -85, n: 85 }, (d, o, la, lo) => { const v = n.data[Math.round(90 - la) * 360 + Math.floor(lo + 180) % 360] || 0; d[o] = G[0]; d[o + 1] = G[1]; d[o + 2] = G[2]; d[o + 3] = v < 3 ? 0 : Math.min(200, v * 3); }); fresh('glow'); }
}
export function areas(t, picked) { // only the serious warnings that are happening now color the land; the rest show when you pick them
  const f = []; for (const m of things.values()) if (m.kind === 'alert' && m.shape && (m === picked || (m.level >= 3 && m.from <= t && m.until > t))) f.push({ type: 'Feature', properties: { on: m === picked }, geometry: m.shape }); const key = f.length + (picked?.id || '') + f.map(q => q.geometry.coordinates.length).join(); if (key === world.area) return; world.area = key; world.map?.getSource('areas')?.setData({ type: 'FeatureCollection', features: f });
}
export function tilt(on) { const map = world.map; if (!map) return; world.three = on; map.setTerrain(on ? { source: 'bare', exaggeration: 1.5 } : null); on ? (map.dragRotate.enable(), map.touchZoomRotate.enableRotation(), map.touchPitch.enable()) : (map.dragRotate.disable(), map.touchZoomRotate.disableRotation(), map.touchPitch.disable()); }
export { faint };
