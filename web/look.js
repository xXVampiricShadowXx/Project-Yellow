// Colors, little pictures, and the two marks everything uses: a round puck for what moves, a square sign for what stays.
export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NAMES = ['land', 'sea', 'space', 'ink', 'soft', 'rule', 'card', 'on', 'blue', 'green', 'orange', 'link1', 'link2', 'amtrak', 'sounder', 'ferry', 'bus', 'busline', 'plane', 'freight', 'sat', 'wood', 'road', 'sand', 'snow', 'flake', 'rain', 'shade', 'light', 'house', 'warn', 'quake', 'glow', 'sky', 'haze', 'night'];
const probe = document.createElement('i'); probe.style.display = 'none'; document.body.append(probe);
export const C = {}; export const readColors = () => { for (const k of NAMES) { probe.style.color = `var(--${k})`; const v = getComputedStyle(probe).color.match(/[\d.]+/g).map(Number); C[k] = `rgb(${v[0]},${v[1]},${v[2]})`; } }; readColors();
export const faint = (c, a) => c.replace('rgb', 'rgba').replace(')', `,${a})`);
const ART = { // drawn on a 24 by 24 square, all our own
  bus: 'M6.500 4.500h11a2.500 2.500 0 0 1 2.500 2.500v9.500h-1.500v2h-3v-2h-7v2h-3v-2H4V7a2.500 2.500 0 0 1 2.500-2.500zM6.500 7.500v4h11v-4z',
  train: 'M12 3q6 0 6 6v6.500q0 2-2 2l2 3h-2.600l-1.700-2.700h-3.400L8.600 20.500H6l2-3q-2 0-2-2V9q0-6 6-6zM8.300 8v3.500h7.400V8q-1-1.600-3.700-1.600T8.300 8z',
  ferry: 'M10.500 3h3v3H17v4l3.500 1.500L18 18.500q-3 2-6 0-3 2-6 0L3.500 11.500 7 10V6h3.500zM9.300 8.200v1.200L12 8.400l2.700 1V8.200z',
  ship: 'M4 13h16l-2.500 6h-11zM7 8.500h4V12H7zM12 5h5v7h-5z',
  tug: 'M4 13.500h16l-2.500 5.500h-11zM8 7.500h6.500v5H8zM10 3.500h2.500v3H10z',
  plane: 'M12 1.800q1.500 1.600 1.400 6l8.100 5.200v2.300l-8.100-2.500-.4 5 2.600 2v1.600L12 20.400l-3.600 1v-1.600l2.600-2-.4-5-8.100 2.500V13l8.100-5.200q-.1-4.400 1.400-6z',
  heli: 'M3 5.500h18v1.800h-8.100v2.200q5.100.4 5.100 5 0 3-3 3H11q-2.500 0-4-3.200L2.500 13v-3h1.700l1.300 1.500 5.500.2V7.300H3zM6.500 19h12v1.700h-12z',
  sat: 'M9.500 8h5v8h-5zM1.500 9.500H8v5H1.500zM16 9.500h6.500v5H16z',
  truck: 'M2.500 6.500H14V16H2.500zM15 9.500h3.500L21.500 13v3H15zM5 17.200h3.500v2H5zM15.800 17.200h3.500v2h-3.500z',
  tide: 'M2 8q2.500-3 5-3t5 3 5 0 5 0v3.200q-2.500 2.800-5 0t-5 0-5 0-5 0zM2 15q2.500-3 5-3t5 3 5 0 5 0v3.200q-2.500 2.800-5 0t-5 0-5 0-5 0z',
  river: 'M9 2.500h4q-3 4 .5 8t.5 11h-5.500q2-6-1-10T9 2.500zM16 6h5v1.800h-5zM17 11h4v1.800h-4zM17.500 16H21v1.800h-3.500z',
  weather: 'M10 3.500a2.500 2.500 0 0 1 5 0V13a5 5 0 1 1-5 0zM11.700 8v6.300a3 3 0 1 0 1.600 0V8z',
  snow: 'M11 2h2v4.300L16 4.500l1 1.700-4 2.400v2.200l1.900 1.100 4-2.300 1 1.700-3 1.700 3 1.800-1 1.700-4-2.300-1.900 1.100v2.300l4 2.300-1 1.700-3-1.700V22h-2v-4.400l-3 1.700-1-1.700 4-2.300V13L9.100 14.100l-4 2.300-1-1.700 3-1.800-3-1.700 1-1.700 4 2.300 1.900-1V8.600L7 6.200l1-1.700 3 1.800z',
  quake: 'M1.500 11H6l2-6 3.500 14 3-10 1.800 4h6.200v2.200h-7.600L14.700 14l-3.200 9.500L8 9.500 7.600 13.200H1.500z',
  volcano: 'M9 7h6l7 13.500H2zM10.200 9l-2 4 2.300-1.200L12 13.500l1.500-1.700 2.300 1.200-2-4z',
  alert: 'M12 2.500 22.500 21H1.500zM11 9v6.500h2V9zM11 17v2h2v-2z',
  air: 'M3 7h11q2 0 2-1.700T14 3.800l-.6-1.800q4.600 0 4.600 3.600T14 9.200H3zM3 11.500h15.500q3.500 0 3.500 3.200t-3.500 3.300l-.5-2q2 0 2-1.200t-1.500-1.200H3zM3 16h9q3 0 3 2.700T12 21.500l-.5-1.900q1.500 0 1.500-1T12 18H3z',
  border: 'M4 3h2.500v18H4zM8 4.500h12.500v7H8zM10 6.500v3h8.500v-3z',
  bolt: 'M13.500 1.500 4.500 13.500h6l-1.500 9 9.500-13h-6.200z',
  notice: 'M4 4h16v12h-7l-5 4.500V16H4zM7 7.500v1.800h10V7.500zM7 11.200V13h7v-1.800z'
};
export const P2 = {}; for (const k in ART) P2[k] = new Path2D(ART[k]);
export const art = m => m.kind === 'rail' ? 'train' : m.craft || (m.line === 'Tugboat' ? 'tug' : ART[m.kind] ? m.kind : 'notice');
export const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${ART[k]}"/></svg>`;
export const FONT = '"Sofia Sans","Segoe UI",Arial,sans-serif', TIGHT = '"Sofia Sans Semi Condensed","Sofia Sans",Arial,sans-serif';

/** One puck for everything that moves: a disc in the line's color, a nose for the way it is going, and what it is in the middle. */
export function puck(g, m, x, y, r, o) {
  const col = C[o.color], turns = m.kind === 'plane'; g.save(); g.translate(x, y);
  g.shadowColor = 'rgba(13,27,36,.35)'; g.shadowBlur = 5 * o.d; g.shadowOffsetY = 1.5 * o.d; g.beginPath(); g.arc(0, 0, r + 2, 0, 7);
  const nose = o.hdg != null && !turns && o.moving; if (nose) { g.save(); g.rotate(o.hdg); g.moveTo(-r * .62, -r * .86); g.lineTo(0, -r * 1.72); g.lineTo(r * .62, -r * .86); g.restore(); }
  g.fillStyle = C.card; g.fill(); g.shadowColor = 'transparent';
  if (nose) { g.save(); g.rotate(o.hdg); g.beginPath(); g.moveTo(-r * .46, -r * .8); g.lineTo(0, -r * 1.42); g.lineTo(r * .46, -r * .8); g.fillStyle = col; g.fill(); g.restore(); }
  g.beginPath(); g.arc(0, 0, o.hollow ? r - 1.1 : r, 0, 7); if (o.hollow) { g.fillStyle = C.card; g.fill(); g.lineWidth = 2.4; g.strokeStyle = col; g.stroke(); } else { g.fillStyle = col; g.fill(); }
  g.fillStyle = o.hollow ? col : C.on; if (o.word) { g.font = `800 ${(o.word.length > 2 ? r : o.word.length > 1 ? r * 1.18 : r * 1.45).toFixed(1)}px ${TIGHT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(o.word, 0, r * .09); }
  else { const s = r * (turns ? 1.62 : 1.35) / 24; if (turns && o.hdg != null) g.rotate(o.hdg); g.scale(s, s); g.translate(-12, -12); g.fill(P2[art(m)], 'evenodd'); }
  g.restore();
}
/** One sign for everything that stays put: a small square that says its number. */
export function sign(g, x, y, s, col, o) {
  g.font = `800 14px ${TIGHT}`; const w = g.measureText(s).width + (o.pic ? 30 : 12), h = 22; g.save(); g.shadowColor = 'rgba(13,27,36,.3)'; g.shadowBlur = 4 * o.d; g.shadowOffsetY = 1 * o.d; g.beginPath(); g.roundRect(x - w / 2 - 1.5, y - h / 2 - 1.5, w + 3, h + 3, 6); g.fillStyle = C.card; g.fill(); g.restore();
  g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 5); if (o.solid) { g.fillStyle = col; g.fill(); } else { g.lineWidth = 2; g.strokeStyle = col; g.stroke(); }
  g.fillStyle = o.solid ? C.on : col; if (o.pic) { g.save(); g.translate(x - w / 2 + 4, y - 8); g.scale(16 / 24, 16 / 24); g.fill(P2[o.pic], 'evenodd'); g.restore(); }
  g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(s, x - w / 2 + (o.pic ? 23 : 6), y + 1); return w;
}
