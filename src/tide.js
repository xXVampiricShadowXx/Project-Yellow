// Works out the tide from the sun and moon, the way printed tide tables are made (the harmonic method).
// Needs only each station's published constants, so it keeps going with no internet at all. Not for navigation.
const RAD = Math.PI / 180, cos = d => Math.cos(d * RAD), sin = d => Math.sin(d * RAD);
// Each part of the tide: how it follows T (time of day), s (moon), h (sun), p (moon's closest point), q (sun's closest point), plus a fixed angle; then which moon correction it takes.
const P = { M2: [2, -2, 2, 0, 0, 0, 'm'], S2: [2, 0, 0, 0, 0, 0], N2: [2, -3, 2, 1, 0, 0, 'm'], K1: [1, 0, 1, 0, 0, -90, 'k1'], M4: [4, -4, 4, 0, 0, 0, 'm', 'm'], O1: [1, -2, 1, 0, 0, 90, 'o'], M6: [6, -6, 6, 0, 0, 0, 'm', 'm', 'm'], MK3: [3, -2, 3, 0, 0, -90, 'm', 'k1'], S4: [4, 0, 0, 0, 0, 0], MN4: [4, -5, 4, 1, 0, 0, 'm', 'm'], NU2: [2, -3, 4, -1, 0, 0, 'm'], S6: [6, 0, 0, 0, 0, 0], MU2: [2, -4, 4, 0, 0, 0, 'm'], '2N2': [2, -4, 2, 2, 0, 0, 'm'], OO1: [1, 2, 1, 0, 0, -90, 'oo'], LAM2: [2, -1, 0, 1, 0, 180, 'm'], S1: [1, 0, 0, 0, 0, 0], M1: [1, -1, 1, 1, 0, -90], J1: [1, 1, 1, -1, 0, -90, 'j'], MM: [0, 1, 0, -1, 0, 0, 'mm'], SSA: [0, 0, 2, 0, 0, 0], SA: [0, 0, 1, 0, 0, 0], MSF: [0, 2, -2, 0, 0, 0], MF: [0, 2, 0, 0, 0, 0, 'mf'], RHO: [1, -3, 3, -1, 0, 90, 'o'], Q1: [1, -3, 1, 1, 0, 90, 'o'], T2: [2, 0, -1, 0, 1, 0], R2: [2, 0, 1, 0, -1, 180], '2Q1': [1, -4, 1, 2, 0, 90, 'o'], P1: [1, 0, -1, 0, 0, 90], '2SM2': [2, 2, -2, 0, 0, 0, '-m'], M3: [3, -3, 3, 0, 0, 0, 'm'], L2: [2, -1, 2, -1, 0, 180, 'm'], '2MK3': [3, -4, 3, 0, 0, 90, 'm', 'm', '-k1'], K2: [2, 0, 2, 0, 0, 0, 'k2'], M8: [8, -8, 8, 0, 0, 0, 'm', 'm', 'm', 'm'], MS4: [4, -2, 2, 0, 0, 0, 'm'] };
const F = { m: [1, -.037, -2.1], k1: [1.006, .115, -8.9], o: [1.009, .187, 10.8], k2: [1.024, .286, -17.7], mf: [1.043, .414, -23.7], mm: [1, -.13, 0], j: [1.013, .168, -12.9], oo: [1.103, .65, -36.7] };

function sky(t) {
  const d = t / 86400 + 2440587.5 - 2451545, c = d / 36525;
  return [((t / 240) % 360) + 180, 218.3164477 + 13.17639647 * d, 280.46646 + .98564736 * d, 83.3532465 + .11140352 * d, 282.93768 + 1.71946 * c, 125.04452 - .05295377 * d];
}
/** Height in meters above the usual low-water mark, at time t (seconds). */
export function height(st, t) {
  const a = sky(t); let h = st.mean;
  for (const [name, size, lag] of st.parts) {
    const p = P[name]; if (!p) continue; let v = p[5] - lag, f = 1; for (let i = 0; i < 5; i++) v += p[i] * a[i];
    for (let i = 6; i < p.length; i++) { const back = p[i][0] === '-', k = F[back ? p[i].slice(1) : p[i]]; f *= k[0] + k[1] * cos(a[5]); v += (back ? -1 : 1) * k[2] * sin(a[5]); }
    h += f * size * cos(v);
  }
  return h;
}
/** The highs and lows between two times: [{ t, v, what }] */
export function turns(st, from, to) {
  const out = [], step = 360; let a = height(st, from - step), b = height(st, from);
  for (let t = from + step; t <= to + step; t += step) {
    const c = height(st, t);
    if ((b >= a && b > c) || (b <= a && b < c)) { const bend = a - 2 * b + c, m = t - step + (bend ? step * (a - c) / (2 * bend) : 0); out.push({ t: Math.round(m), v: height(st, m), what: b > c ? 'High tide' : 'Low tide' }); }
    a = b; b = c;
  }
  return out;
}
