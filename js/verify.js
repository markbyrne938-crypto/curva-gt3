// Is this lap one the car could have driven? The path of a posted lap is checked against its time, the circuit
// and what the car can do. It catches typed-in times, cut circuits and speeded-up laps; it cannot catch everything.
import { locate } from './track.js';

export function lapFacts(T, vp, g) { // g: [x, y, heading] 20 times a second
  const st = 4, n = Math.floor((g.length - 1) / st), s = [], v = [], hd = []; let hint = -1, off = 0, back = 0, run = 0, jump = 0;
  for (let k = 0; k <= n; k++) { const p = g[k * st], l = locate(T, p[0], p[1], hint); hint = l.i; s.push(l.s); if (Math.abs(l.d) > (l.d > 0 ? T.wr[l.i] : T.wl[l.i]) + 2.6) off++;
    if (k) { let ds = l.s - s[k - 1]; if (ds > T.L / 2) ds -= T.L; if (ds < -T.L / 2) ds += T.L; run += ds; if (ds < -1) back++; const q = g[(k - 1) * st], m = Math.hypot(p[0] - q[0], p[1] - q[1]); if (Math.abs(ds) > m * 1.6 + 6) jump++; v.push(m / (st * 0.05)); hd.push(Math.atan2(p[1] - q[1], p[0] - q[0])); } }
  let fast = 0, sum = 0, top = 0, lat = 0, acc = 0;
  for (let k = 2; k < v.length - 2; k++) {
    const m = (v[k - 1] + v[k] + v[k + 1]) / 3, lim = vp[Math.floor(s[k] / T.ds) % vp.length]; top = Math.max(top, m); if (m > lim * 1.12 + 1.5) fast++; sum += Math.max(0, m - lim) / lim;
    let dh = hd[k + 2] - hd[k - 2]; dh = Math.abs(Math.atan2(Math.sin(dh), Math.cos(dh))); if (m > 12) lat = Math.max(lat, m * dh / (4 * st * 0.05) / 9.81 / (1.75 + m * m * 0.00036)); acc = Math.max(acc, (v[k + 2] - v[k - 2]) / (4 * st * 0.05));
  }
  return { n: v.length, off: off / n, back, run: run / T.L, jump, top, fast: fast / v.length, over: sum / v.length, lat, acc };
}
export function lapOk(T, vp, g, time) {
  if (Math.abs((g.length - 1) * 0.05 - time) > 0.35) return 'its path is not as long as its time';
  const f = lapFacts(T, vp, g);
  if (f.jump > 1 || Math.abs(f.run - 1) > 0.02 || f.back > 8) return 'it does not go all the way round';
  if (f.off > 0.03) return 'it leaves the track';
  if (f.top > 92 || f.fast > 0.03 || f.over > 0.02 || f.lat > 1.45 || f.acc > 13) return 'it is faster than the car can go';
  return '';
}
