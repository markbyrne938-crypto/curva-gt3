// Track model: resampled centreline, racing line, surfaces, walls and lookups.
// 2D frame: x east, y north (metres). Heading angles are CCW from +x.
// Lateral offset d: positive = right of the direction of travel.
import { MONZA_CENTER, MONZA_LINE_D } from './track-data.js';

// Defaults (Monza); a track definition (tracks.js) overrides them.
const MONZA_GEOM = { center: MONZA_CENTER, lineD: MONZA_LINE_D, startS: 306, hClamp: [-4, 20], sausage: /Rettifilo$|Roggia/, sausageNot: /partenza/ };

const OVER_R = 40; // length of the approach on either side of a crossing that stands clear of the ground (m)
export const DS = 2; // sample spacing (m)
export const START_S = 306; // source-data distance of the real start/finish line

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

// Resample a closed polyline (array of [x,y,...extra]) to uniform spacing using Catmull-Rom.
function resampleClosed(pts, ds) {
  const n = pts.length, sub = 10, dense = [];
  const dims = pts[0].length;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < sub; k++) {
      const t = k / sub, q = [];
      for (let d = 0; d < dims; d++) q.push(d < 2 ? catmull(p0[d], p1[d], p2[d], p3[d], t) : p1[d] + (p2[d] - p1[d]) * t);
      dense.push(q);
    }
  }
  const m = dense.length, cum = new Float64Array(m + 1);
  for (let i = 0; i < m; i++) {
    const a = dense[i], b = dense[(i + 1) % m];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const total = cum[m], N = Math.round(total / ds), out = [];
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = (i / N) * total;
    while (cum[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % m], f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1), q = [];
    for (let d = 0; d < dims; d++) q.push(a[d] + (b[d] - a[d]) * f);
    out.push(q);
  }
  return { pts: out, total };
}

function smoothClosed(arr, passes, w = 0.5) {
  const n = arr.length;
  let a = Float64Array.from(arr), b = new Float64Array(n);
  for (let p = 0; p < passes; p++) {
    for (let i = 0; i < n; i++) b[i] = a[i] * (1 - w) + 0.5 * w * (a[(i - 1 + n) % n] + a[(i + 1) % n]);
    [a, b] = [b, a];
  }
  return a;
}

// Land-cover classes in the raster (see assets/landcover.png): from OpenStreetMap and a canopy height map.
export const LC = { GRASS: 0, PAVED: 1, GRAVEL: 2, TREES: 3, BUILT: 4, CONCRETE: 5 };

// env: assets/env.json (walls, kerbs, corners, scenery); lc: { data: Uint8Array, W, H, x0, y1, res }.
export function buildTrack(env, lc, def) {
  const G = Object.assign({}, MONZA_GEOM, def && def.geom);
  const res = resampleClosed(G.center, DS);
  const total = res.total;
  const N = res.pts.length;
  // The source data starts ~306 m before the real start/finish line (checked against aerial imagery):
  // roll the lap so s = 0 is the painted finish line.
  const K0 = Math.round(G.startS / (total / N));
  const pts = res.pts.slice(K0).concat(res.pts.slice(0, K0));
  const L = total;
  const ds = L / N;
  const x = new Float64Array(N), y = new Float64Array(N), wl = new Float64Array(N), wr = new Float64Array(N);
  for (let i = 0; i < N; i++) { x[i] = pts[i][0]; y[i] = pts[i][1]; wr[i] = pts[i][2]; wl[i] = pts[i][3]; }
  const tx = new Float64Array(N), ty = new Float64Array(N), nx = new Float64Array(N), ny = new Float64Array(N);
  const hd = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 1 + N) % N, b = (i + 1) % N;
    let dx = x[b] - x[a], dy = y[b] - y[a];
    const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    tx[i] = dx; ty[i] = dy; nx[i] = dy; ny[i] = -dx; // right-hand normal
    hd[i] = Math.atan2(dy, dx);
  }
  // signed curvature of centreline (positive = left/CCW)
  let kc = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let d = hd[(i + 1) % N] - hd[(i - 1 + N) % N];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    kc[i] = d / (2 * ds);
  }
  kc = smoothClosed(kc, 6);

  const T = { N, L, ds, x, y, tx, ty, nx, ny, wl, wr, hd, kc };

  // --- Racing line: precomputed minimum-curvature offsets (see track-data.js).
  let drl = new Float64Array(N);
  if (env.line && env.line.length === N) drl = Float64Array.from(env.line); // re-optimised with kerb use (env.json)
  else if (G.lineD && G.lineD.length === N) for (let i = 0; i < N; i++) drl[i] = G.lineD[(i + K0) % N];
  drl = smoothClosed(drl, 2);
  T.drl = drl;
  // racing line geometry + curvature
  const rx = new Float64Array(N), ry = new Float64Array(N), rs = new Float64Array(N);
  for (let i = 0; i < N; i++) { rx[i] = x[i] + nx[i] * drl[i]; ry[i] = y[i] + ny[i] * drl[i]; }
  for (let i = 0; i < N; i++) { const j = (i + 1) % N; rs[i] = Math.hypot(rx[j] - rx[i], ry[j] - ry[i]); }
  let kr = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const a = (i - 3 + N) % N, b = (i + 3) % N;
    const ax = rx[i] - rx[a], ay = ry[i] - ry[a], bx = rx[b] - rx[i], by = ry[b] - ry[i];
    const cross = ax * by - ay * bx;
    const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), lc = Math.hypot(rx[b] - rx[a], ry[b] - ry[a]);
    kr[i] = 2 * cross / (la * lb * lc || 1);
  }
  kr = smoothClosed(kr, 3);
  T.rx = rx; T.ry = ry; T.rs = rs; T.kr = kr;

  // --- Kerbs (per side), barriers (distance beyond each edge) and corner names: from env.json.
  T.kerbL = Uint8Array.from(env.kerbL); T.kerbR = Uint8Array.from(env.kerbR);
  T.kerbW = 1.4;
  T.wallL = new Float64Array(N); T.wallR = new Float64Array(N);
  for (let i = 0; i < N; i++) { T.wallL[i] = wl[i] + env.wallL[i]; T.wallR[i] = wr[i] + env.wallR[i]; }
  T.visL = Uint8Array.from(env.visL); T.visR = Uint8Array.from(env.visR);
  T.corners = env.corners.map(([name, s0, s1]) => ({ name, s0, s1 }));
  T.lc = lc; T.geom = G;
  buildElevation(T, env);
  return T;
}

// ---------------------------------------------------------------------------------------------
// Elevation: centreline heights from a bare-ground terrain model (satellite DSM filtered to open
// ground, smoothed), a terrain grid for the surroundings, crossfall/banking, surface bumps,
// kerb profiles and sausage kerbs.  Heights are metres above env.elev.base.
function buildElevation(T, env) {
  const N = T.N, ds = T.ds, E = env.elev;
  const hc = new Float64Array(N);
  if (E) for (let i = 0; i < N; i++) hc[i] = E.h[i] / 100;
  T.hc = smoothClosed(hc, 4);
  T.base = E ? E.base : 0;
  // grade (dh/ds) and vertical curvature (d2h/ds2), smoothed
  let gr = new Float64Array(N), kv = new Float64Array(N);
  for (let i = 0; i < N; i++) gr[i] = (T.hc[(i + 1) % N] - T.hc[(i - 1 + N) % N]) / (2 * ds);
  gr = smoothClosed(gr, 6);
  for (let i = 0; i < N; i++) kv[i] = (gr[(i + 1) % N] - gr[(i - 1 + N) % N]) / (2 * ds);
  T.grade = gr; T.kv = smoothClosed(kv, 10);
  // crossfall: ~1% drainage on straights (falling to the left), banked up to 3% towards the inside of corners
  let cam = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const k = T.kc[i], w = Math.min(1, Math.abs(k) * 400);
    cam[i] = 0.01 * (1 - w) + Math.sign(k) * Math.min(0.03, Math.abs(k) * 2.2) * w;
  }
  T.cam = smoothClosed(cam, 30);
  // corners built with real banking: [from, to, slope (rise per metre across the road)], eased in over ~25 m
  if (T.geom.bank) { const bk = new Float64Array(N); for (const [a, b, m] of T.geom.bank) for (let i = Math.round(a / ds); i <= b / ds; i++) bk[i % N] = Math.sign(T.kc[i % N]) * m; const sb = smoothClosed(bk, 9); for (let i = 0; i < N; i++) if (Math.abs(sb[i]) > Math.abs(T.cam[i])) T.cam[i] = sb[i]; }
  // braking zones (the 200 m before each slow corner): used for heavier surface wear/bumps
  T.brakeZone = new Float32Array(N);
  for (let i = 0; i < N; i++) if (Math.abs(T.kr[i]) > 1 / 140) for (let k = 1; k < 100; k++) {
    const j = (i - k + N) % N; T.brakeZone[j] = Math.max(T.brakeZone[j], 1 - k / 100);
  }
  for (let i = 0; i < N; i++) if (Math.abs(T.kr[i]) > 1 / 140) T.brakeZone[i] *= 0.3;
  // terrain grid
  if (E && E.grid) {
    const g = E.grid;
    T.grid = { x0: g.x0, y1: g.y1, res: g.res, W: g.W, H: g.H, h: Float32Array.from(g.h, (v) => Math.max(T.geom.hClamp[0], Math.min(T.geom.hClamp[1], v / 100))) };
    // the height data is smoothed and loses sharp summits: put them back, far from the road [x, y, metres, width]
    for (const [px, py, up, w] of T.geom.peaks || []) for (let r = 0; r < g.H; r++) for (let c = 0; c < g.W; c++) { const q = ((g.x0 + c * g.res - px) ** 2 + (g.y1 - r * g.res - py) ** 2) / (w * w); if (q < 1) T.grid.h[r * g.W + c] += up * (1 - q) * (1 - q); }
  }
  // sausage kerbs: on the inside of the chicane apexes (Rettifilo and Roggia)
  T.sausage = new Int8Array(N); // 0 none, -1 left, +1 right
  for (const c of T.corners) {
    if (!T.geom.sausage.test(c.name) || (T.geom.sausageNot && T.geom.sausageNot.test(c.name))) continue;
    const i0 = Math.floor(c.s0 / ds), i1 = Math.floor(c.s1 / ds);
    for (let i = i0 + 3; i <= i1 - 3; i++) {
      const k = T.kc[i % N];
      if (Math.abs(k) < 1 / 45) continue;
      if (Math.abs(k) >= Math.abs(T.kc[(i - 3) % N]) && Math.abs(k) >= Math.abs(T.kc[(i + 3) % N])) {
        const side = k > 0 ? -1 : 1; // inside of the corner
        for (let j = i - 4; j <= i + 4; j++) T.sausage[(j + N) % N] = side;
      }
    }
  }
  // a figure-of-eight crossing: near it the ground belongs to the lower road; the upper one is a structure
  if (T.geom.cross) {
    const u = Math.round(T.geom.cross.under / ds) % N, o = Math.round(T.geom.cross.over / ds) % N;
    T.over = new Uint8Array(N);
    const R = Math.round(OVER_R / ds); for (let k = -R; k <= R; k++) T.over[(o + k + N) % N] = 1;
    const c = T.tx[u] * T.tx[o] + T.ty[u] * T.ty[o], sn = Math.sqrt(1 - c * c); // cosine and sine of the crossing angle
    const need = Math.max(T.wallL[u], T.wallR[u]) + 1, hw = Math.max(T.wallL[o], T.wallR[o]) + 0.4;
    T.cross = { u, o, half: Math.min(OVER_R - 12, (need + hw * Math.abs(c)) / Math.max(0.5, sn)) }; // half length of the open span along the upper road
  }
  // nearest-centreline lookup grid (8 m) for fast world-height queries
  if (T.lc) {
    const gr8 = 8, gx0 = T.lc.x0 - 400, gy1 = T.lc.y1 + 400;
    const W = Math.ceil((T.lc.W * T.lc.res + 800) / gr8), H = Math.ceil((T.lc.H * T.lc.res + 800) / gr8);
    const idx = new Int32Array(W * H).fill(-1), dist = new Float32Array(W * H).fill(1e9);
    const R = 12;
    for (let i = 0; i < N; i++) {
      if (T.over && T.over[i]) continue;
      const c0 = Math.floor((T.x[i] - gx0) / gr8), r0 = Math.floor((gy1 - T.y[i]) / gr8);
      for (let r = r0 - R; r <= r0 + R; r++) for (let c = c0 - R; c <= c0 + R; c++) {
        if (r < 0 || c < 0 || r >= H || c >= W) continue;
        const px = gx0 + (c + 0.5) * gr8, py = gy1 - (r + 0.5) * gr8;
        const d = (px - T.x[i]) ** 2 + (py - T.y[i]) ** 2, k = r * W + c;
        if (d < dist[k]) { dist[k] = d; idx[k] = i; }
      }
    }
    T.near = { x0: gx0, y1: gy1, res: gr8, W, H, idx };
  }
}

function interp(a, f, N) { const i = Math.floor(f), t = f - i; const i0 = ((i % N) + N) % N; return a[i0] + (a[(i0 + 1) % N] - a[i0]) * t; }

// Terrain (bare ground) height at a world point, from the grid.
export function terrainAt(T, px, py) {
  const g = T.grid; if (!g) return 0;
  let c = (px - g.x0) / g.res, r = (g.y1 - py) / g.res;
  c = Math.max(0, Math.min(g.W - 1.001, c)); r = Math.max(0, Math.min(g.H - 1.001, r));
  const c0 = Math.floor(c), r0 = Math.floor(r), fc = c - c0, fr = r - r0, W = g.W, h = g.h;
  return (h[r0 * W + c0] * (1 - fc) + h[r0 * W + c0 + 1] * fc) * (1 - fr) + (h[(r0 + 1) * W + c0] * (1 - fc) + h[(r0 + 1) * W + c0 + 1] * fc) * fr;
}

// Smooth road-surface height (no bumps/kerbs) at track coordinates; used for geometry and the car.
export function surfaceHeight(T, s, d) {
  const f = s / T.ds;
  const hc = interp(T.hc, f, T.N), cam = interp(T.cam, f, T.N);
  const i = ((Math.round(f) % T.N) + T.N) % T.N;
  const edge = d >= 0 ? T.wr[i] : T.wl[i];
  const dd = Math.max(-edge - 3, Math.min(edge + 3, d)); // crossfall continues 3 m past the lines
  return hc + cam * dd;
}

// Height of the ground/road at any world point: road near the track, blending into the terrain.
export function worldHeight(T, px, py) {
  const n = T.near;
  let hint = -1;
  if (n) {
    const c = Math.floor((px - n.x0) / n.res), r = Math.floor((n.y1 - py) / n.res);
    if (c >= 0 && r >= 0 && c < n.W && r < n.H) hint = n.idx[r * n.W + c];
    if (hint < 0) return terrainAt(T, px, py);
  }
  const loc = locate(T, px, py, hint, T.over);
  const edge = loc.d >= 0 ? T.wr[loc.i] : T.wl[loc.i];
  const out = Math.abs(loc.d) - edge;
  const road = surfaceHeight(T, loc.s, loc.d);
  if (out <= 6) return road;
  let t = Math.min(1, (out - 6) / 60); t = t * t * (3 - 2 * t);
  return road * (1 - t) + terrainAt(T, px, py) * t;
}

// How far something at (i, d) on the upper road of a crossing stands above the ground there (else 0).
export function overLift(T, i, d) {
  if (!T.over || !T.over[i]) return 0;
  return surfaceHeight(T, i * T.ds, d) - worldHeight(T, T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d);
}

// Full contact height under a tyre: road + surface irregularities + kerb shape + sausage kerbs.
export function roadHeight(T, s, d) {
  let h = surfaceHeight(T, s, d);
  const f = s / T.ds, N = T.N, i = ((Math.round(f) % N) + N) % N;
  // asphalt irregularities: a few mm, larger in the braking zones (where the surface is worked hardest)
  const brk = T.brakeZone ? T.brakeZone[i] : 0;
  const amp = 0.0016 + 0.003 * brk;
  h += amp * (Math.sin(s * 0.71 + d * 0.9) + 0.45 * Math.sin(s * 1.93 - d * 1.7 + 1.3) + 0.2 * Math.sin(s * 4.1 + d * 3.1 + 0.4))
    + 0.005 * Math.sin(s * 0.137 + 2.1) * Math.sin(s * 0.051);
  const edge = d >= 0 ? T.wr[i] : T.wl[i];
  const out = Math.abs(d) - edge;
  if (out > 0) {
    const side = d >= 0 ? 1 : -1;
    const kerb = side > 0 ? T.kerbR[i] : T.kerbL[i];
    if (kerb && out <= T.kerbW) {
      // flat-topped kerb: rises 25 mm over the first 0.3 m, with ribbed sawtooth on the outer half
      h += 0.025 * Math.min(1, out / 0.3) + (out > 0.7 ? 0.008 * Math.abs(Math.sin(s * Math.PI / 0.5)) : 0);
    } else if (!kerb && out > 0.6) {
      h -= Math.min(0.05, (out - 0.6) * 0.08); // grass verge sits slightly below the asphalt
    }
    if (T.sausage && T.sausage[i] === side) {
      const o = out - (kerb ? T.kerbW : 0.2);
      if (o > 0 && o < 0.5) h += 0.085 * Math.sin(Math.PI * o / 0.5) ** 0.6;
    }
  }
  return h;
}

// Gradient of the road (world x/y) and vertical curvature along the track, for gravity terms.
export function roadSlope(T, s, d) {
  const f = s / T.ds, N = T.N, i = ((Math.round(f) % N) + N) % N;
  const gs = interp(T.grade, f, N), gd = interp(T.cam, f, N);
  return { gx: gs * T.tx[i] + gd * T.nx[i], gy: gs * T.ty[i] + gd * T.ny[i], kv: interp(T.kv, f, N) };
}

// Find the nearest centreline position. hint < 0 => global search.
export function locate(T, px, py, hint = -1, skip = null) {
  const { N, x, y } = T;
  let best = -1, bd = Infinity;
  if (hint < 0) {
    for (let i = 0; i < N; i++) { if (skip && skip[i]) continue; const d = (x[i] - px) ** 2 + (y[i] - py) ** 2; if (d < bd) { bd = d; best = i; } }
  } else {
    for (let k = -40; k <= 40; k++) {
      const i = (hint + k + N) % N;
      if (skip && skip[i]) continue;
      const d = (x[i] - px) ** 2 + (y[i] - py) ** 2;
      if (d < bd) { bd = d; best = i; }
    }
    if (bd > 60 * 60) return locate(T, px, py, -1, skip);
  }
  // project on segment best->best+1 or best-1->best
  const i = best;
  const j = (i + 1) % N, h = (i - 1 + N) % N;
  let seg = i;
  let ex = x[j] - x[i], ey = y[j] - y[i];
  let t = ((px - x[i]) * ex + (py - y[i]) * ey) / (ex * ex + ey * ey);
  if (t < 0) { seg = h; ex = x[i] - x[h]; ey = y[i] - y[h]; t = ((px - x[h]) * ex + (py - y[h]) * ey) / (ex * ex + ey * ey); }
  t = Math.max(0, Math.min(1, t));
  const k = (seg + 1) % N;
  const cx = x[seg] + ex * t, cy = y[seg] + ey * t;
  const nxx = T.nx[seg] + (T.nx[k] - T.nx[seg]) * t, nyy = T.ny[seg] + (T.ny[k] - T.ny[seg]) * t;
  const d = (px - cx) * nxx + (py - cy) * nyy;
  let s = (seg + t) * T.ds;
  if (s >= T.L) s -= T.L;
  return { i: best, seg, t, s, d, cx, cy };
}

// Interpolated values at distance s.
export function sample(T, s) {
  s = ((s % T.L) + T.L) % T.L;
  const f = s / T.ds, i = Math.floor(f) % T.N, j = (i + 1) % T.N, t = f - Math.floor(f);
  const lerp = (a) => a[i] + (a[j] - a[i]) * t;
  let h = T.hd[j] - T.hd[i]; h = Math.atan2(Math.sin(h), Math.cos(h));
  return {
    x: lerp(T.x), y: lerp(T.y), nx: lerp(T.nx), ny: lerp(T.ny), wl: lerp(T.wl), wr: lerp(T.wr),
    hd: T.hd[i] + h * t, drl: lerp(T.drl), i, t,
  };
}

// Land-cover class at a world point (TUM metres).
export function landAt(T, px, py) {
  const g = T.lc; if (!g) return LC.GRASS;
  const c = Math.floor((px - g.x0) / g.res), r = Math.floor((g.y1 - py) / g.res);
  if (c < 0 || r < 0 || c >= g.W || r >= g.H) return LC.TREES;
  return g.data[r * g.W + c];
}

// Surface under a point given lateral offset d and index i.
export function surfaceAt(T, i, d) {
  const edge = d >= 0 ? T.wr[i] : T.wl[i];
  const out = Math.abs(d) - edge; // >0 beyond the white line
  if (out <= 0) return 'asphalt';
  if ((d >= 0 ? T.kerbR[i] : T.kerbL[i]) && out <= T.kerbW) return 'kerb';
  if (out <= 0.6) return 'tarmac'; // painted strip / kerb base next to the line
  const c = landAt(T, T.x[i] + T.nx[i] * d, T.y[i] + T.ny[i] * d);
  if (c === LC.PAVED || c === LC.CONCRETE || c === LC.BUILT) return 'tarmac';
  if (c === LC.GRAVEL) return 'gravel';
  return 'grass';
}

export function wallDist(T, i, side) { // distance from centre to wall (positive)
  return side > 0 ? T.wallR[i] : T.wallL[i];
}
