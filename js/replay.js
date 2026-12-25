// Replays: every car's pose recorded 20 times a second (the last four minutes), played back with
// broadcast cameras: trackside TV cameras that zoom and pan with the car, a chase camera, a roof
// camera and a helicopter.
import { locate, sample, surfaceHeight } from './track.js';

const F = ['x', 'y', 'h', 'zV', 'roadPitchV', 'roadRollV', 'wheelRot', 'delta', 'pitchRelV', 'rollRelV', 'bz', 'brake', 'speed', 'rpm', 'thr'];
const NF = F.length + 1; // + visible
const wrapDs = (ds, L) => (ds < -L / 2 ? ds + L : ds > L / 2 ? ds - L : ds);

export class Recorder {
  constructor(slots, seconds = 240, hz = 20) {
    this.slots = slots; this.hz = hz; this.N = seconds * hz;
    this.data = new Float32Array(this.N * slots * NF); this.t = new Float64Array(this.N);
    this.head = 0; this.n = 0; this.lastT = -1e9;
  }
  due(t) { return t - this.lastT >= 1 / this.hz - 1e-6 || t < this.lastT; }
  // poses: one per slot, null for a car that is not on track
  record(t, poses) {
    this.lastT = t;
    const f = this.head, S = this.slots, d = this.data;
    this.t[f] = t;
    for (let k = 0; k < S; k++) {
      const q = poses[k], b = (f * S + k) * NF;
      if (!q) { d[b + NF - 1] = 0; continue; }
      for (let j = 0; j < F.length; j++) d[b + j] = q[F[j]] || 0;
      d[b + NF - 1] = 1;
    }
    this.head = (f + 1) % this.N; this.n = Math.min(this.n + 1, this.N);
  }
  idx(j) { return (this.head - this.n + j + this.N) % this.N; }
  get t0() { return this.n ? this.t[this.idx(0)] : 0; }
  get t1() { return this.n ? this.t[this.idx(this.n - 1)] : 0; }
  // interpolated pose of slot k at time t (null if not on track)
  sample(t, k, out = {}) {
    if (this.n < 2) return null;
    let lo = 0, hi = this.n - 1;
    if (t <= this.t[this.idx(0)]) hi = 1; else if (t >= this.t[this.idx(hi)]) lo = hi - 1;
    else while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.t[this.idx(m)] <= t) lo = m; else hi = m; }
    const a = this.idx(lo), b = this.idx(hi), S = this.slots, d = this.data;
    const ta = this.t[a], tb = this.t[b], f = tb > ta ? Math.max(0, Math.min(1, (t - ta) / (tb - ta))) : 0;
    const A = (a * S + k) * NF, B = (b * S + k) * NF;
    if (!d[A + NF - 1] || !d[B + NF - 1]) return null;
    for (let j = 0; j < F.length; j++) out[F[j]] = d[A + j] + (d[B + j] - d[A + j]) * f;
    let dh = d[B + 2] - d[A + 2]; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); out.h = d[A + 2] + dh * f;
    // a jump (a car reset or a pit-lane recovery) is not interpolated
    if (Math.hypot(d[B] - d[A], d[B + 1] - d[A + 1]) > 20) { for (let j = 0; j < F.length; j++) out[F[j]] = d[A + j]; }
    return out;
  }
}

// Trackside TV camera positions: behind the barriers on the outside of corners, raised on platforms
export function buildTVCams(T, blocked = () => false, sees = () => true) {
  // blocked(x, y): inside a grandstand or building footprint
  const cams = [];
  let alt = 1;
  for (let s = 60; s < T.L - 40; s += 230) {
    const i = Math.round(s / T.ds) % T.N;
    let k = 0; for (let q = -25; q <= 25; q++) k += T.kr[(i + q + T.N) % T.N];
    const pref = Math.abs(k) > 0.02 ? (k > 0 ? 1 : -1) : (alt = -alt);
    const sp = sample(T, s);
    let best = null;
    for (const side of [pref, -pref]) {
      const lat = side * ((side > 0 ? T.wallR[i] : T.wallL[i]) + 3);
      const x = sp.x + sp.nx * lat, y = sp.y + sp.ny * lat;
      if (blocked(x, y) || blocked(x + sp.nx * side * 4, y + sp.ny * side * 4)) continue;
      // a raised platform: high enough to look over the debris fences
      const hgt = surfaceHeight(T, s, Math.sign(lat) * Math.min(Math.abs(lat), side > 0 ? T.wr[i] : T.wl[i])) + 8.5 + ((i * 7919) % 4);
      let vis = 0; for (let q = -200; q <= 40; q += 20) { const p = sample(T, ((s + q) % T.L + T.L) % T.L); if (sees(x, y, p.x, p.y)) vis++; }
      if (!best || vis > best.vis) best = { s, x, y, z: hgt, vis };
      if (vis >= 11) break;
    }
    if (best && best.vis >= 7) cams.push(best);
  }
  return cams;
}

// Director: one camera per named corner, low on the outside of the turn-in, so the car comes at the lens and
// sweeps past; on the way there, a mix of helicopter, on-board and tracking shots.
export function buildCornerCams(T, blocked = () => false, sees = () => true) {
  const out = [];
  for (const c of T.corners) {
    const len = ((c.s1 - c.s0) % T.L + T.L) % T.L; let k = 0, best = c.s0;
    for (let q = 0; q <= len; q += 4) { const i = Math.round((c.s0 + q) / T.ds) % T.N; if (Math.abs(T.kr[i]) > k) { k = Math.abs(T.kr[i]); best = c.s0 + q; } }
    if (k < (len > 700 ? 0.006 : 0.0022)) continue; // a straight
    const ia = Math.round(best / T.ds) % T.N, side0 = T.kr[ia] > 0 ? 1 : -1; // outside of the bend (kr > 0 is a left-hander, d is right-positive)
    const from = Math.max(c.s0 - 110, best - 190), to = Math.max(best + 70, Math.min(c.s1 + 10, best + 150));
    let cam = null, top = 0;
    for (const side of [side0, -side0]) for (const off of [20, 40, 60, 0, -20, 85, -45, 110]) {
      const s = ((best + off) % T.L + T.L) % T.L, i = Math.round(s / T.ds) % T.N, sp = sample(T, s), wall = side > 0 ? T.wallR[i] : T.wallL[i], edge = side > 0 ? T.wr[i] : T.wl[i];
      // just inside the barrier where there is room, otherwise on a platform that looks over the fence
      const low = wall > edge + 3.5, lat = side * (low ? wall - 1.2 : wall + 3), x = sp.x + sp.nx * lat, y = sp.y + sp.ny * lat;
      if (blocked(x, y)) continue;
      const l = locate(T, x, y, -1); if (Math.abs(l.d) < (l.d > 0 ? T.wr[l.i] : T.wl[l.i]) + 2) continue; // on another piece of road
      let vis = 0, n = 0, gone = false;
      for (let q = from; q <= to; q += 15) { const p = sample(T, ((q % T.L) + T.L) % T.L), px = p.x + p.nx * p.drl, py = p.y + p.ny * p.drl; let ok = !gone && sees(x, y, px, py); for (let f = 0.1; ok && f < 0.95; f += 0.1) if (blocked(x + (px - x) * f, y + (py - y) * f)) ok = false; if (ok) vis++; n++; }
      const sc = vis / n + (side === side0 ? 0.08 : 0) - Math.abs(off - 30) * 0.0006;
      if (vis / n > 0.8 && sc > top) { top = sc; cam = { s, x, y, z: surfaceHeight(T, s, Math.sign(lat) * Math.min(Math.abs(lat), edge)) + (low ? 2.3 : 8.5), name: c.name }; }
    }
    if (cam) out.push({ cam, from, to, name: c.name });
  }
  return out;
}
const inSpan = (s, a, b, L) => ((s - a) % L + L) % L < ((b - a) % L + L) % L;
const MODES = ['dir', 'tv', 'chase', 'roof', 'heli'];
export const CAM_NAMES = { dir: 'Director', tv: 'TV', chase: 'Chase', roof: 'Roof', heli: 'Heli' };
export function nextMode(m) { return MODES[(MODES.indexOf(m) + 1) % MODES.length]; }

// Point the camera for the replay: st = { mode, cam, hold, look, fov, pos }; q = pose of the followed car
export function replayCamera(camera, st, q, mesh, T, cams, dt) {
  const THREE = globalThis.THREE;
  const car = new THREE.Vector3(q.x, q.zV + 0.7, -q.y);
  const ex = (k) => 1 - Math.exp(-k * dt);
  if (!st.look) st.look = car.clone();
  let fov = 50, pos;
  camera.up.set(0, 1, 0);
  let mode = st.mode;
  if (mode === 'dir') {
    const D = T.dirCams || [], k = D.findIndex((c) => inSpan(st.sCar, c.from, c.to, T.L)); st.dt = (st.dt || 0) + dt;
    if (k >= 0) {
      if (st.dk !== k) { st.dk = k; st.dt = 0; st.look.copy(car); st.fovS = null; st.pos = null; st.shot = (st.shot || 0) + 1; }
      const c = D[k].cam, p = new THREE.Vector3(c.x, c.z, -c.y), dist = p.distanceTo(car);
      st.look.lerp(car, ex(11)); fov = Math.max(5, Math.min(62, 2 * Math.atan(4.2 / dist) * 180 / Math.PI * 1.7));
      st.fovS = st.fovS === null || st.fovS === undefined ? fov : st.fovS + (fov - st.fovS) * ex(4); fov = st.fovS;
      camera.position.copy(p); camera.lookAt(st.look); st.title = D[k].name; mode = null;
    } else {
      // between corners: a new kind of shot every seven seconds or so
      const seq = ['heli', 'nose', 'tv', 'roof', 'chase'];
      if (st.dk !== -1) { st.dk = -1; st.dt = 0; st.pos = null; st.cam = null; st.fovS = null; st.look.copy(car); } else if (st.dt > 7) { st.dt = 0; st.shot = (st.shot || 0) + 1; st.pos = null; st.cam = null; st.fovS = null; st.look.copy(car); }
      mode = seq[(st.shot || 0) % seq.length]; st.title = '';
    }
  } else st.title = '';
  if (mode === null) { /* placed above */ }
  else if (mode === 'nose') { // looking back at the car from just ahead of it
    const f = new THREE.Vector3(Math.cos(q.h), 0, -Math.sin(q.h)), sd = new THREE.Vector3(Math.sin(q.h), 0, Math.cos(q.h));
    camera.position.copy(car).addScaledVector(f, 7.5).addScaledVector(sd, 1.6); camera.position.y += 0.35; camera.lookAt(car); fov = 46;
  } else if (mode === 'tv') {
    const sCar = st.sCar;
    st.hold -= dt;
    const cur = st.cam !== null && st.cam !== undefined ? cams[st.cam] : null;
    const ds = cur ? wrapDs(cur.s - sCar, T.L) : 0;
    if (!cur || ds < -70 || ds > 520 || (st.hold <= 0 && ds < -35)) {
      let best = null, bd = 1e9;
      cams.forEach((c, k) => { const d = wrapDs(c.s - sCar, T.L); if (d > 25 && d < bd) { bd = d; best = k; } });
      if (best !== st.cam) { st.cam = best; st.hold = 2.5; st.look.copy(car); st.fovS = null; }
    }
    const c = cams[st.cam];
    pos = new THREE.Vector3(c.x, c.z, -c.y);
    st.look.lerp(car, ex(9));
    const dist = pos.distanceTo(car);
    fov = Math.max(3.5, Math.min(48, 2 * Math.atan(5.2 / dist) * 180 / Math.PI * 1.6));
    st.fovS = st.fovS === null || st.fovS === undefined ? fov : st.fovS + (fov - st.fovS) * ex(3);
    fov = st.fovS;
    camera.position.copy(pos); camera.lookAt(st.look);
  } else if (mode === 'chase') {
    const fwd = new THREE.Vector3(Math.cos(q.h), 0, -Math.sin(q.h));
    const want = car.clone().addScaledVector(fwd, -7.2).add(new THREE.Vector3(0, 1.7, 0));
    if (!st.pos) st.pos = want.clone();
    st.pos.lerp(want, ex(10)); st.look.lerp(car.clone().addScaledVector(fwd, 4), ex(16));
    camera.position.copy(st.pos); camera.lookAt(st.look); fov = 60;
  } else if (mode === 'roof') {
    mesh.updateWorldMatrix(true, false);
    const p = mesh.localToWorld(new THREE.Vector3(0, 1.48, 0.55)), l = mesh.localToWorld(new THREE.Vector3(0, 1.15, -12));
    camera.position.copy(p); camera.lookAt(l); fov = 62;
  } else { // helicopter
    const fwd = new THREE.Vector3(Math.cos(q.h), 0, -Math.sin(q.h)), side = new THREE.Vector3(Math.sin(q.h), 0, Math.cos(q.h));
    const want = car.clone().addScaledVector(fwd, -24).addScaledVector(side, 30).add(new THREE.Vector3(0, 48, 0));
    if (!st.pos) st.pos = want.clone();
    st.pos.lerp(want, ex(1.6)); st.look.lerp(car, ex(6));
    camera.position.copy(st.pos); camera.lookAt(st.look); fov = 34;
  }
  if (Math.abs(camera.fov - fov) > 0.02) { camera.fov = fov; camera.updateProjectionMatrix(); }
}
