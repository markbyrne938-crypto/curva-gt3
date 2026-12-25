// Pit lane: geometry beside the main straight, the pit wall that separates it from the track, and the
// driver model that takes a car down the lane at the speed limit, into its box and back out.
// Two layouts: 'sd' (Monza) keeps the lane at an offset from the track centreline all the way; 'poly'
// (Spa) gives the lane its own path, as it leaves the straight and loops inside La Source on its own.
import { sample, locate, surfaceHeight } from './track.js';

export const PIT_LIMIT = 60 / 3.6;
const V_LANE = PIT_LIMIT - 0.35;
const MONZA_PIT = { kind: 'sd', s0: 5440, sLine: 5565, sOut: 235, sEnd: 340, wall: 6.9, boxS: 5585, boxN: 12, boxStep: 12 };

export function buildPit(T, def) {
  const D = def || MONZA_PIT;
  const pit = D.kind === 'poly' ? buildPoly(T, D) : buildSD(T, D);
  T.pit = pit;
  return pit;
}

function buildSD(T, D) {
  const N = T.N, ds = T.ds, L = T.L;
  const s0 = D.s0, sLine = D.sLine, sOut = L + D.sOut, sEnd = L + D.sEnd; // entry, speed-limit line, exit line, merge
  const len = sEnd - s0, uLine = sLine - s0, uOut = sOut - s0;
  const M = Math.ceil(len / ds) + 1;
  const idx = (u) => Math.round((((s0 + u) % L) + L) % L / ds) % N;
  // lane centre: about 4 m behind the pit wall, kept clear of the garage line
  const raw = new Float32Array(M), lane = new Float32Array(M), path = new Float32Array(M), wall = new Float32Array(M);
  const WALL = D.wall; // the pit wall runs straight, just off the right-hand edge of the straight
  for (let m = 0; m < M; m++) { const i = idx(m * ds); raw[m] = Math.min(WALL + 4.2, T.wallR[i] - 3.1); }
  const mn = new Float32Array(M);
  for (let m = 0; m < M; m++) { let v = 1e9; for (let k = -15; k <= 15; k++) v = Math.min(v, raw[Math.max(0, Math.min(M - 1, m + k))]); mn[m] = v; }
  for (let m = 0; m < M; m++) { let a = 0, n = 0; for (let k = -10; k <= 10; k++) { a += mn[Math.max(0, Math.min(M - 1, m + k))]; n++; } lane[m] = a / n; }
  const ss = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const uWall0 = uLine + 5, uWall1 = uOut + 10;
  for (let m = 0; m < M; m++) {
    const u = m * ds, i = idx(u);
    const wD = Math.max(T.wr[i] + 0.4, WALL);
    lane[m] = Math.max(lane[m], wD + 3.0);
    wall[m] = wD;
    // entry: drift right while braking in a straight line, then cross into the lane at lower speed
    const dIn = u < 55 ? 3.6 + 2.0 * ss(u / 55) : 5.6 + (lane[m] - 5.6) * ss((u - 55) / (uLine - 50));
    const tOut = 1 - ss((u - uOut - 5) / (len - uOut - 5));
    path[m] = 3.6 + (Math.min(dIn, lane[m]) - 3.6) * (u < uOut ? 1 : tOut);
  }
  T.pitWallD = new Float32Array(N); T.pitWallOn = new Uint8Array(N); T.pitGarageOn = T.pitWallOn;
  for (let m = 0; m < M; m++) { const i = idx(m * ds), u = m * ds; T.pitWallD[i] = wall[m]; T.pitWallOn[i] = u >= uWall0 && u <= uWall1 ? 1 : 0; }
  // garages: boxes of 12 m in front of the pit building
  const boxes = []; for (let k = 0; k < D.boxN; k++) boxes.push(D.boxS + k * D.boxStep - s0);
  const at = (arr, u) => { const f = Math.max(0, Math.min(M - 1.001, u / ds)), m = Math.floor(f), t = f - m; return arr[m] * (1 - t) + arr[m + 1] * t; };
  const uOf = (s) => ((((s - s0) % L) + L) % L);
  const pit = {
    kind: 'sd', s0, sLine, sOut, sEnd, len, uLine, uOut, uWall0, uWall1, boxes, M, ds,
    uOf, pathD: (u) => at(path, u), laneD: (u) => at(lane, u), wallD: (u) => at(wall, u),
    garageD: (u) => T.wallR[idx(u)],
    sOfU: (u) => s0 + u,
    uCar: (car) => uOf(car.s), latCar: (car) => car.d,
    boxShift: (ub) => Math.max(0, Math.min(6, T.wallR[idx(ub)] - 2.4 - at(lane, ub))),
    // a point on the lane path (shifted towards the garages by sh), as world x, y
    pt(u, sh = 0) { const sp = sample(T, s0 + u), d = at(path, u) + sh; return { x: sp.x + sp.nx * d, y: sp.y + sp.ny * d, hd: sp.hd }; },
    vCap: () => 99,
  };
  return pit;
}

// 'poly' lane: a path given by control points, either in track coordinates [s, d] ('sd'), offset from the
// right-hand edge [s, off] ('sw') or in world metres [x, y] ('xy'); resampled at 1 m and smoothed.
function buildPoly(T, D) {
  const N = T.N, ds = T.ds, L = T.L, sg = D.side || 1; // sg: which side of the track the lane is on (+1 right, -1 left)
  const ctl = D.pts.map(([k, a, b]) => {
    if (k === 'xy') return [a, b];
    const sp = sample(T, a), i = ((Math.round(a / ds) % N) + N) % N, d = k === 'sw' ? sg * ((sg > 0 ? T.wr : T.wl)[i] + b) : b;
    return [sp.x + sp.nx * d, sp.y + sp.ny * d];
  });
  // centripetal Catmull-Rom through the control points, then uniform 1 m resampling
  const dense = [];
  for (let k = 0; k < ctl.length - 1; k++) {
    const p0 = ctl[Math.max(0, k - 1)], p1 = ctl[k], p2 = ctl[k + 1], p3 = ctl[Math.min(ctl.length - 1, k + 2)];
    for (let t = 0; t < 1; t += 0.05) {
      const t2 = t * t, t3 = t2 * t, f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(ctl[ctl.length - 1]);
  const cum = [0]; for (let k = 1; k < dense.length; k++) cum.push(cum[k - 1] + Math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1]));
  const len = cum[cum.length - 1], M = Math.floor(len) + 1;
  const px = new Float64Array(M), py = new Float64Array(M);
  for (let m = 0, j = 0; m < M; m++) {
    while (j < cum.length - 2 && cum[j + 1] < m) j++;
    const t = (m - cum[j]) / ((cum[j + 1] - cum[j]) || 1);
    px[m] = dense[j][0] + (dense[j + 1][0] - dense[j][0]) * t; py[m] = dense[j][1] + (dense[j + 1][1] - dense[j][1]) * t;
  }
  for (let pass = 0; pass < (D.smooth || 3); pass++) for (let m = 1; m < M - 1; m++) { px[m] = 0.25 * px[m - 1] + 0.5 * px[m] + 0.25 * px[m + 1]; py[m] = 0.25 * py[m - 1] + 0.5 * py[m] + 0.25 * py[m + 1]; }
  const hd = new Float64Array(M), kap = new Float64Array(M), sOf = new Float64Array(M), dOf = new Float64Array(M), hz = new Float64Array(M);
  for (let m = 0; m < M; m++) { const a = Math.max(0, m - 1), b = Math.min(M - 1, m + 1); hd[m] = Math.atan2(py[b] - py[a], px[b] - px[a]); }
  for (let m = 0; m < M; m++) {
    const a = Math.max(0, m - 3), b = Math.min(M - 1, m + 3);
    let dh = hd[b] - hd[a]; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); kap[m] = Math.abs(dh) / Math.max(1, b - a);
  }
  // track coordinates of the lane (meaningful where it runs beside the track) and its height
  let hint = -1;
  for (let m = 0; m < M; m++) { const l = locate(T, px[m], py[m], hint); hint = l.i; sOf[m] = l.s; dOf[m] = sg * l.d; hz[m] = surfaceHeight(T, l.s, l.d); }
  for (let m = 1; m < M; m++) { while (hd[m] - hd[m - 1] > Math.PI) hd[m] -= 2 * Math.PI; while (hd[m] - hd[m - 1] < -Math.PI) hd[m] += 2 * Math.PI; } // one continuous heading: values between two samples must not cross the +-180 degree jump
  // the lane height: the road it starts and ends on, smoothed through the loop (where the nearest
  // centreline point jumps from one leg of the hairpin to the other)
  const hs = Float64Array.from(hz);
  for (let pass = 0; pass < 2; pass++) for (let m = 0; m < M; m++) { let a = 0, n = 0; for (let k = -20; k <= 20; k++) { const q = Math.max(0, Math.min(M - 1, m + k)); a += hs[q]; n++; } hz[m] = a / n; }
  for (let m = 0; m < 25 && m < M; m++) { const w = m / 25; hz[m] = hs[m] * (1 - w) + hz[m] * w; hz[M - 1 - m] = hs[M - 1 - m] * (1 - w) + hz[M - 1 - m] * w; }
  const s0 = D.s0;
  // the lane parameter u along the path; track distance s -> u where the lane runs beside the track
  const uAtS = (s) => { // nearest lane point to the track position s (first match along the lane)
    let best = -1, bd = 1e9;
    for (let m = 0; m < M; m++) { let e = sOf[m] - s; e = Math.abs(e > L / 2 ? e - L : e < -L / 2 ? e + L : e); if (e < bd && Math.abs(dOf[m]) < 40) { bd = e; best = m; } }
    return bd < 4 ? best : -1;
  };
  const uOf = (s) => { const r = ((((s - s0) % L) + L) % L); if (r > D.span) return r; const u = uAtS(s); return u >= 0 ? u : r; };
  const uLine = uAtS(D.sLine), uOut = uAtS(D.sOut);
  const at = (arr, u) => { const f = Math.max(0, Math.min(M - 1.001, u)), m = Math.floor(f), t = f - m; return arr[m] * (1 - t) + arr[m + 1] * t; };
  // pit wall / garage line in track coordinates: [s0, s1, d] runs
  T.pitWallD = new Float32Array(N); T.pitWallOn = new Uint8Array(N); T.pitGarageOn = new Uint8Array(N); T.pitSg = sg;
  for (const [a, b, d, gar] of D.walls) for (let s = a; s <= b; s += ds) {
    const i = ((Math.round(s / ds) % N) + N) % N; T.pitWallD[i] = typeof d === 'string' ? (sg > 0 ? T.wr : T.wl)[i] + +d : d; T.pitWallOn[i] = 1; if (gar) T.pitGarageOn[i] = 1;
  }
  // the wall meshes take one sample past each end of a run: give those samples the run's offset too
  for (let i = 0; i < N; i++) if (T.pitWallOn[i]) for (const j of [(i + 1) % N, (i - 1 + N) % N]) if (!T.pitWallOn[j]) T.pitWallD[j] = T.pitWallD[i];
  const boxes = []; for (let k = 0; k < D.boxN; k++) { const u = uAtS(D.boxS + k * D.boxStep); boxes.push(u); }
  const uWall0 = uOf(D.walls[0][0]), uWall1 = uLine + 10;
  // nearest lane point to a world position, searched around a hint
  const project = (x, y, h) => {
    let best = 0, bd = 1e18;
    const a = h >= 0 ? Math.max(0, Math.floor(h) - 40) : 0, b = h >= 0 ? Math.min(M - 1, Math.floor(h) + 40) : M - 1;
    for (let m = a; m <= b; m++) { const e = (px[m] - x) ** 2 + (py[m] - y) ** 2; if (e < bd) { bd = e; best = m; } }
    const tx = Math.cos(hd[best]), ty = Math.sin(hd[best]);
    const t = Math.max(-0.5, Math.min(0.5, (x - px[best]) * tx + (y - py[best]) * ty));
    const u = Math.max(0, Math.min(M - 1, best + t));
    const e = sg * ((x - px[best]) * ty - (y - py[best]) * tx); // + towards the garages (as pt() and the Monza lane)
    return { u, e };
  };
  const pit = {
    kind: 'poly', sg, s0, len: M - 1, uLine, uOut, uWall0, uWall1, boxes, M, ds: 1, half: D.half || 3.6,
    sLine: sOf[Math.round(uLine)], sOut: sOf[Math.round(uOut)],
    uOf, pathD: (u) => at(dOf, u), laneD: (u) => at(dOf, u), wallD: (u) => { const i = ((Math.round(at(sOf, u) / ds) % N) + N) % N; return T.pitWallD[i]; },
    garageD: (u) => { const i = ((Math.round(at(sOf, u) / ds) % N) + N) % N; return (sg > 0 ? T.wallR : T.wallL)[i]; },
    sOfU: (u) => at(sOf, u),
    boxShift: () => D.boxShift || 2.2,
    // the through lane runs nearer the pit wall past the boxes, clear of cars being serviced
    fast(u) {
      const a = boxes[0] - 30, b = boxes[boxes.length - 1] + 30;
      const f = Math.max(0, Math.min(1, (u - a) / 15, (b - u) / 15));
      return (D.fastShift || 0) * f;
    },
    project, height: (u) => at(hz, u),
    uCar(car) { const p = project(car.x, car.y, car._pitU === undefined ? -1 : car._pitU); return p.u; },
    latCar(car) { return project(car.x, car.y, car._pitU === undefined ? -1 : car._pitU).e; },
    pt(u, sh = 0) { const f = at(hd, u), m = Math.max(0, Math.min(M - 1.001, u)), x = at(px, m), y = at(py, m); return { x: x + sg * Math.sin(f) * sh, y: y - sg * Math.cos(f) * sh, hd: f }; },
    // speed the lane's bends allow (12 m/s2 of grip, scaled by gk), looking ahead over the braking distance
    vCap(u, gk) { let v = 99; for (let k = 0; k < 165; k += 3) { const q = at(kap, u + k); if (q > 1e-4) v = Math.min(v, Math.sqrt(11 * gk / q + 2 * 6 * gk * k)); } return v; },
    px, py, hd, kap,
  };
  return pit;
}

// Service time for a stop: car up on the jacks, wheels changed, fuel added, damage repaired.
export function serviceTime(sv) {
  const tyres = sv.tyres ? 10.5 : 0, fuel = sv.fuel > 0 ? sv.fuel / 2.6 : 0, repair = sv.repair ? Math.min(30, sv.repair * 60) : 0;
  // endurance rules: refuelling must finish before the tyres are touched, and the drivers swap meanwhile
  const work = sv.seq ? tyres + fuel : Math.max(tyres, fuel), swap = sv.driver ? 16 : 0;
  return (2.2 + Math.max(work, swap) + repair) * (sv.quick || 1);
}

// st: { box (u of the box), phase: 'in' | 'service' | 'out', t, sv: { tyres, fuel, repair } }
const wrap = (ds, L) => (ds > L / 2 ? ds - L : ds < -L / 2 ? ds + L : ds);
export function pitDrive(car, pit, T, st, dt, cars = []) {
  const P = car.P, v = car.speed, u = pit.uCar(car);
  car._pitU = u; car._pitPh = st.phase; if (pit.kind === 'poly') car.pitLane = pit;
  const gk = Math.max(0.35, Math.min(1, (car.gripK || 1) / 0.95)); // wet road, cold or worn tyres: brake earlier, turn gentler
  // a car stuck in the lane (pushed into a wall) is put back on its path, as the crew would push it
  if (st.phase !== 'service' && v < 0.5 && Math.abs(st.box - u) > 3) st.stuck = (st.stuck || 0) + dt; else st.stuck = 0;
  if (st.stuck > 4) {
    const q = pit.pt(u + 2);
    car.x = q.x; car.y = q.y; car.h = q.hd; car.vx = 3; car.vy = 0; car.r = 0; st.stuck = 0; car._pitU = u + 2;
  }
  let vT, dExtra = 0;
  const boxShift = pit.boxShift(st.box);
  if (st.phase === 'in') {
    if (u < pit.uLine) vT = Math.sqrt(V_LANE * V_LANE + 2 * 7 * gk * gk * Math.max(0, pit.uLine - 4 - u));
    else vT = Math.min(V_LANE, Math.sqrt(2 * 3.2 * Math.max(0, st.box - u)) + 0.2);
    const toBox = st.box - u;
    
    if (toBox < 0.6 && v < 0.6 || toBox < -1.5) { st.phase = 'service'; st.t = serviceTime(st.sv); st.total = st.t; }
  } else if (st.phase === 'service') {
    st.t -= dt;
    car.vx = 0; car.vy = 0; car.r = 0; car.reverse = false; car.stillT = 0; // on the jacks, in neutral
    if (st.t <= 0) {
      st.done = true;
      // safe release: wait for a gap in the fast lane
      let clear = true;
      const myLat = pit.latCar(car);
      for (const o of cars) {
        if (o === car || !o.pitSide) continue;
        const ds = pit.kind === 'poly' ? (o.pitLane ? o._pitU - u : 1e9) : wrap(o.s - car.s, T.L);
        if (ds > -35 && ds < 10 && pit.latCar(o) < myLat - 1.2 && o.speed > 2) { clear = false; break; }
        // (own-path lane: anyone driving in the lane close behind or alongside, even pulling out of a box)
        if (pit.kind === 'poly' && o.pitLane && o._pitPh !== 'service' && ds > -40 && ds < 12) { clear = false; break; }
      }
      if (clear) st.phase = 'out';
    }
    return { steer: 0, throttle: 0, brake: 0.4 }; // below the hold-for-reverse threshold
  } else {
    const fromBox = u - st.box;
    const fo = pit.fast ? pit.fast(u + 6 + 0.5 * v) : 0;
    // (poly: boxes 15 m apart along a narrow lane: be across in the fast lane before the next one)
    const r0 = pit.kind === 'poly' ? 0.5 : 3, rl = pit.kind === 'poly' ? 6 : 13;
    dExtra = fo + (boxShift - fo) * Math.max(0, Math.min(1, 1 - (fromBox - r0) / rl)); // out into the fast lane before the next box
    vT = u < pit.uOut ? V_LANE : 80;
  }
  vT = Math.min(vT, pit.vCap(u, gk));
  if (pit.kind === 'poly' && st.phase === 'out' && u - st.box < 16) { // ease out of the box until across in the fast lane
    const off = Math.abs(pit.latCar(car) - pit.fast(u));
    if (off > 0.6) vT = Math.min(vT, 2.2 + Math.max(0, 1.6 - off) * 2);
  }
  // keep a gap to a car ahead in the lane
  const myLat = pit.latCar(car);
  let myAim = myLat; // (poly lane) where this car is heading across the lane
  if (pit.kind === 'poly') {
    const ua = u + (st.phase === 'in' ? 3 : 8), fa0 = pit.fast(ua);
    const tin0 = Math.max(0, Math.min(1, (12.5 - (st.box - ua)) / 9));
    const fb = ua - st.box;
    myAim = st.phase === 'in' ? fa0 + (boxShift - fa0) * tin0 : fa0 + (boxShift - fa0) * Math.max(0, Math.min(1, 1 - (fb - 0.5) / 6));
  }
  for (const o of cars) {
    if (o === car) continue;
    let ds, dl;
    if (pit.kind === 'poly') {
      if (o.pitLane) { const ol = pit.latCar(o); ds = o._pitU - u; dl = Math.max(Math.abs(ol - myLat), Math.abs(ol - myAim)) > 2.2 && Math.abs(ol - myAim) > 2.2 ? 9 : 0; } // (cars are 2 m wide)
      else if (u < pit.uWall0 || u > pit.len - 60) { ds = wrap(o.s - car.s, T.L); dl = Math.abs(o.d - car.d); } else continue;
    } else {
      if (o.pitSide !== car.pitSide && !(u < pit.uWall0 || u > pit.uWall1)) continue;
      ds = wrap(o.s - car.s, T.L); dl = Math.abs(o.d - car.d);
    }
    if (ds > 0 && ds < 60 && dl < 2.6) vT = Math.min(vT, Math.max(0, Math.min((ds - 6.5) * 0.9 + o.speed * 0.9, o.speed + (ds - 9) * 0.7)));
  }
  // steering: pure pursuit on the lane path (as the AI drivers steer)
  // (beside its own box on a narrow lane, look closer so the car gets fully across into the box)
  const nearBox = st.phase === 'in' ? st.box - u < 16 : u - st.box < 14;
  const Ld = pit.kind === 'poly' && nearBox ? 3 + 0.4 * v : 6 + 0.5 * v;
  const uA = u + Ld;
  // stay in the fast lane past the other boxes, then turn in to your own
  const fa = pit.fast ? pit.fast(uA) : 0;
  const tin = pit.kind === 'poly' ? Math.max(0, Math.min(1.15, (12.5 - (st.box - u)) / 9)) : Math.max(0, Math.min(1, (17 - (st.box - u)) / 12)); // (a little past the box line: the car lags its aim)
  const tp = pit.pt(uA, st.phase === 'in' ? fa + (boxShift - fa) * tin : dExtra);
  const tx = tp.x, ty = tp.y;
  const ch = Math.cos(car.h), sh = Math.sin(car.h);
  const dx = tx - car.x, dy = ty - car.y;
  const lx = ch * dx + sh * dy, ly = -sh * dx + ch * dy;
  const curv = 2 * ly / Math.max(1, lx * lx + ly * ly);
  const beta = Math.atan2(car.vy, Math.max(3, car.vx));
  const slide = Math.abs(beta) > 0.04 ? beta - Math.sign(beta) * 0.04 : 0;
  const cMax = 13 * gk / Math.max(25, v * v); // keep the demand inside the tyres' grip
  const cv = Math.max(-cMax, Math.min(cMax, curv));
  const delta = Math.atan(cv * P.wheelbase) * (1 + 0.00018 * v * v) - 1.6 * slide - 0.04 * (car.r - cv * v);
  const range = P.steerLock / (1 + Math.max(0, Math.abs(car.vx) - 5) / 28);
  const steer = Math.max(-1, Math.min(1, -delta / range));
  const e = vT - v;
  let throttle = Math.max(0, Math.min(1, e * 0.45 + (e > 0 ? 0.12 : 0)));
  // brake only as hard as needed to make the speed line (or the box), and gently while turning
  let brake = 0;
  if (e < 0) {
    const sTo = st.phase === 'in' && u < pit.uLine ? pit.uLine - 4 - u : Math.max(1, st.box - u);
    const vGoal = st.phase === 'in' && u < pit.uLine ? V_LANE : 0;
    const aReq = sTo > 0.5 ? (v * v - vGoal * vGoal) / (2 * sTo) : 9;
    brake = Math.max(Math.min(1, -e * 0.2), Math.min(0.85, aReq / (15 * gk)));
    brake *= 1 - Math.min(0.5, Math.abs(steer) * 0.6) - Math.min(0.4, Math.abs(slide) * 4);
    brake = Math.max(0, brake);
  }
  if (u >= pit.uLine && u < pit.uOut && v > PIT_LIMIT) throttle = 0; // pit limiter
  return { steer, throttle, brake };
}

// What the crew does when the car stops: new tyres (from the rack, not on warmers), fuel, repairs.
export function applyService(car, sv) {
  if (sv.tyres) { car.tT = [38, 38, 38, 38]; car.wear = [0, 0, 0, 0]; car.flat = [0, 0, 0, 0]; car.pick = [0, 0, 0, 0]; if (sv.compound) car.compound = sv.compound; }
  if (sv.fuel > 0) car.fuel += sv.fuel;
  if (sv.repair) { car.damage = 0; car.toe = 0; }
}

// Start a pit stop when a car that wants to stop reaches the pit entry.
export function maybeEnterPit(car, pit, want, box, sv) {
  if (!want) return null;
  const u = pit.uOf(car.s);
  if (u > 0 && u < 35 && car.speed > 3) { car._pitU = u; return { box, phase: 'in', t: 0, sv, applied: false }; }
  return null;
}

// Advance a car's stop; returns true while the pit driver is in control.
export function pitStep(car, pit, st) {
  if (st.done && !st.applied) { applyService(car, st.sv); st.applied = true; }
  const u = pit.uCar(car);
  const inLane = !(st.phase === 'out' && u > pit.len - 8 && u < pit.len + 200);
  if (!inLane) { car.pitLane = null; car._pitU = undefined; }
  return inLane;
}
