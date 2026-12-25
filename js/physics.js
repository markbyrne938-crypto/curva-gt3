// GT3-class car dynamics.
//  - Planar rigid body (x, y, yaw) driven by four individual tyres.
//  - Sprung body with heave, roll and pitch on four springs + dampers, anti-roll bars,
//    bump stops and roll-centre (geometric) load transfer; tyres can leave the ground.
//  - Magic-formula style lateral tyre curve, load sensitivity, friction ellipse per tyre,
//    tyre temperature (grip window) and wear, surface grip per tyre.
//  - Engine map, 6-speed sequential gearbox, clutch-type limited-slip differential,
//    per-wheel ABS and traction control.
//  - Aero with ride-height (rake) and yaw sensitivity, slipstream / dirty air, damage.
//  - Road height under each tyre (elevation, camber, bumps, kerbs) and gravity on slopes.
import { compoundGrip, surfaceWet, aquaplane } from './weather.js';
import { locate, surfaceAt, wallDist, roadHeight, roadSlope, surfaceHeight } from './track.js';

export const G = 9.81;
export const RHO = 1.2;

export const GT3 = {
  massBase: 1335,      // kg: car at BoP weight + driver, without fuel
  Iz: 2150,            // yaw inertia, kg m^2
  Ixx: 520, Iyy: 2050, // roll / pitch inertia of the sprung body
  unsprung: 45,        // kg per corner
  wheelbase: 2.65,
  a: 1.43,             // CG -> front axle (46% front weight)
  hCG: 0.42,
  trackF: 1.68, trackR: 1.63,
  width: 2.04, length: 4.60,
  hrcF: 0.05, hrcR: 0.10,     // roll-centre heights
  kF: 175000, kR: 150000,     // wheel rates N/m
  cF: 6800, cR: 6200,         // damping N s/m (per corner)
  arbF: 45000, arbR: 42000,   // anti-roll bar, N/m of left/right compression difference
  bumpStop: 0.055,            // m of compression beyond static before the bump stop
  rideF0: 0.058, rideR0: 0.080, // static ride heights (rake)
  CdA: 0.96,           // drag area (Monza low-downforce trim)
  ClA: 2.55,           // downforce area at static ride heights
  aeroFront: 0.40,     // share of downforce on the front axle
  aeroRideF: 3.5, aeroRideR: 2.0, // downforce gain per metre lower ride height (x ClA share)
  mu: 1.97,            // peak friction of a hot, new slick at nominal load
  FzNom: 3900,         // nominal tyre load N
  tyreBF: 11.5, tyreBR: 13.5, tyreC: 1.45, tyreE: 0.25,
  loadSens: 0.10,
  muRear: 1.04,        // wider rear tyres (31/71-18 vs 30/68-18 front)
  rWheel: 0.355,
  brakeMax: 37000,     // N at the contact patches, total
  brakeBias: 0.64,     // front share
  steerLock: 0.36,     // rad at the road wheels (~20.6 deg)
  // engine: rpm -> Nm (naturally aspirated, ~550 hp after BoP)
  torque: [[1000, 270], [2500, 395], [4000, 495], [5500, 545], [6500, 552], [7500, 520], [8500, 465], [8800, 0]],
  idle: 1500, redline: 8500, limiter: 8600,
  engInertia: 0.16, wheelInertia: 1.25, // per wheel
  gears: [3.15, 2.43, 1.98, 1.68, 1.44, 1.235],
  finalDrive: 3.10,
  driveEff: 0.91,
  shiftTime: 0.05,
  engBrake: 40,        // Nm drag at closed throttle (at the flywheel)
  lsdLock: 0.35,       // clutch LSD locking fraction (bias ratio (1+l)/(1-l))
  bsfc: 8.3e-8,        // kg of fuel per J of engine work (~300 g/kWh)
  tyreHeatC: 6000,     // J/K thermal mass of a tyre's working layer
  pCold: [22.4, 23.4], // psi, set cold (front, rear: the rears run cooler); the working window is about 27.5 psi hot
};

// Hot pressure from the cold setting (gas at constant volume: p ~ absolute temperature)
// (the gas inside runs cooler than the tread surface temperature the model tracks)
export const hotPressure = (pCold, tC) => (pCold + 14.7) * (273 + 20 + 0.55 * (tC - 20)) / 293 - 14.7;
export const P_OPT = 27.5;

// Turn the setup sheet into car parameters. The sheet uses the clicks and units a race engineer would.
export const SETUP_DEFAULT = { wing: 3, bias: 64, diff: 35, arbF: 4, arbR: 4, pF: 22.4, pR: 23.4, fd: 3.10 };
export function carFromSetup(su, spec = null) {
  const s = Object.assign({}, SETUP_DEFAULT, su || {});
  const w = s.wing - 3, B = Object.assign({}, GT3, spec ? spec.P : null);
  return Object.assign(B, {
    ClA: B.ClA * (1 + 0.075 * w),            // each click adds about 7.5% downforce...
    CdA: B.CdA * (1 + 0.028 * w),            // ...and 2.8% drag
    aeroFront: B.aeroFront - 0.008 * w,      // rear wing moves the aero balance rearwards
    // the sheet shows the same numbers for every car type: they are relative to that type's own baseline
    brakeBias: s.bias / 100 + (B.brakeBias - GT3.brakeBias),
    lsdLock: Math.min(0.8, s.diff / 100 + (B.lsdLock - GT3.lsdLock)),
    arbF: B.arbF * (0.55 + 0.15 * (s.arbF - 1)),
    arbR: B.arbR * (0.55 + 0.15 * (s.arbR - 1)),
    pCold: [s.pF, s.pR],
    finalDrive: s.fd * (B.fdK || 1),
    snd: spec ? spec.snd : 'v8',
  });
}

const SURF = {
  asphalt: { mu: 1.0, roll: 0.013, drag: 0, heat: 1 },
  kerb: { mu: 0.86, roll: 0.02, drag: 0, heat: 1 },
  tarmac: { mu: 0.90, roll: 0.015, drag: 0, heat: 1 },
  grass: { mu: 0.40, roll: 0.07, drag: 380, heat: 0.3 },
  gravel: { mu: 0.36, roll: 0.25, drag: 2600, heat: 0.3 },
};

export function engineTorque(P, rpm) {
  const t = P.torque;
  if (rpm <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) if (rpm <= t[i][0]) {
    const f = (rpm - t[i - 1][0]) / (t[i][0] - t[i - 1][0]);
    return t[i - 1][1] + (t[i][1] - t[i - 1][1]) * f;
  }
  return 0;
}

function tyreCurve(P, B, alpha) { // normalised lateral force, odd in alpha
  const Ba = B * alpha;
  return Math.sin(P.tyreC * Math.atan(Ba - P.tyreE * (Ba - Math.atan(Ba))));
}

// grip factor of a tyre at temperature T (deg C): best around 85-100
export function tyreTempGrip(T, wet = false) {
  const x = wet ? (T - 62) / 24 : (T - 92) / 30; // wet compounds work far cooler
  return 0.89 + 0.11 * Math.exp(-x * x);
}

// wheel order: 0 FL, 1 FR, 2 RL, 3 RR.  Body frame: x forward, y left.
const WX = (P) => [P.a, P.a, -(P.wheelbase - P.a), -(P.wheelbase - P.a)];
const WY = (P) => [P.trackF / 2, -P.trackF / 2, P.trackR / 2, -P.trackR / 2];

// iron discs and race pads: weak when cold, at their best from about 220 to 650 degrees, fading above
export function padGrip(t) { return t < 220 ? 0.86 + 0.14 * Math.max(0, t - 40) / 180 : t < 660 ? 1 : Math.max(0.6, 1 - (t - 660) / 640); }

export class Car {
  constructor(T, P = GT3) {
    this.T = T; this.P = P;
    this.wx = WX(P); this.wy = WY(P);
    this.fuel = 12; this.damageOn = true; this.useMul = 1; // useMul: tyre wear and fuel use multiplier (game option)
    this.reset(0, 0, 0);
    this.assist = { abs: true, tc: 2, stability: true, autoShift: true };
    this.resetTyres(70); this.marb = 0; // marb: rubber lying off the racing line, 0..1 (races)
    this.damage = 0; this.toe = 0;
    this.weather = null; this.compound = 'slick'; this.amb = 24; this.wW = [0, 0, 0, 0]; this.wetHere = 0; this.aqua = 1; this.gripK = 1;
  }
  get mass() { return this.P.massBase + this.fuel; }
  // new tyres are round and clean; the brakes, water and oil keep their heat unless this is a fresh start
  resetTyres(temp) { this.tT = [temp, temp, temp, temp]; this.wear = [0, 0, 0, 0]; this.flat = [0, 0, 0, 0]; this.pick = [0, 0, 0, 0]; if (!this.tB) this.coolDown(); }
  coolDown() { this.tB = [390, 390, 310, 310]; this.tW = 86; this.tG = 82; }
  reset(x, y, heading) {
    const P = this.P, m = this.mass, b = P.wheelbase - P.a;
    // static spring compressions so the body sits level at the design ride heights
    const sF = (m - 4 * P.unsprung) * G * b / P.wheelbase / 2 / P.kF;
    const sR = (m - 4 * P.unsprung) * G * P.a / P.wheelbase / 2 / P.kR;
    Object.assign(this, {
      x, y, h: heading, vx: 0, vy: 0, r: 0, delta: 0,
      gear: 1, rpm: P.idle, shiftT: 0, shiftCool: 0, ax: 0, ay: 0,
      wheelRot: 0, trackI: -1, s: 0, d: 0,
      surfF: 'asphalt', surfR: 'asphalt', surf: ['asphalt', 'asphalt', 'asphalt', 'asphalt'],
      slipF: 0, slipR: 0, spin: 0, lock: 0,
      absOn: false, tcOn: false, hit: 0, onLimiter: false, reverse: false, stillT: 0,
      // body vertical state (relative to the road plane at the car)
      bz: 0, bzv: 0, roll: 0, rollV: 0, pitch: 0, pitchV: 0,
      s0: [sF, sF, sR, sR], comp: [sF, sF, sR, sR], compPrev: [sF, sF, sR, sR],
      zr: [0, 0, 0, 0], Fz: [0, 0, 0, 0], air: [false, false, false, false],
      z: 0, slip: 0, slipstream: 0, dirtyAir: 0, rideF: P.rideF0, rideR: P.rideR0,
      wSlide: [0, 0, 0, 0], wUse: [0, 0, 0, 0], pitSide: false, pitLane: null,
    });
    this.zr = null; this.resV = null; // re-seeded on the next step
  }
  get speed() { return Math.hypot(this.vx, this.vy); }
  ratio(g = this.gear) { return g < 0 ? -2.9 * this.P.finalDrive : this.P.gears[g - 1] * this.P.finalDrive; }

  shift(dir) {
    if (this.shiftT > 0 || this.shiftCool > 0) return false;
    if (this.reverse) { if (dir > 0) { this.reverse = false; this.gear = 1; } return true; }
    const g = this.gear + dir;
    if (g < 1 || g > this.P.gears.length) return false;
    if (dir < 0) { // over-rev protection
      const rpm = Math.abs(this.vx) / this.P.rWheel * this.ratio(g) * 60 / (2 * Math.PI);
      if (rpm > this.P.limiter - 150) return false;
    }
    this.gear = g; this.shiftT = this.P.shiftTime * (this.tG > 135 ? 1 + (this.tG - 135) * 0.03 : 1); this.shiftCool = 0.2; return true;
  }

  // Collision damage: v is the impact speed normal to the obstacle (m/s)
  addDamage(v) {
    if (!this.damageOn || v < 3.5) return;
    const before = this.damage;
    this.damage = Math.min(1, this.damage + (v - 3.5) * 0.035 * (this.tough || 1));
    if (v > 7) this.toe += (Math.random() - 0.5) * (this.damage - before) * 0.04;
  }

  // inp: {steer -1..1 (right +), throttle 0..1, brake 0..1}
  step(dt, inp) {
    const P = this.P, T = this.T;
    const m = this.mass, L = P.wheelbase, a = P.a, b = L - a;
    const ms = m - 4 * P.unsprung;
    const wx = this.wx, wy = this.wy;

    // --- where are we, and what is under each tyre
    const ch = Math.cos(this.h), sh = Math.sin(this.h);
    const zr = [0, 0, 0, 0], zs = [0, 0, 0, 0], surf = this.surf;
    let loc = null;
    if (T) {
      loc = locate(T, this.x, this.y, this.trackI);
      this.trackI = loc.i; this.s = loc.s; this.d = loc.d;
      const ti = loc.i, ttx = T.tx[ti], tty = T.ty[ti], rnx = T.nx[ti], rny = T.ny[ti];
      for (let k = 0; k < 4; k++) {
        // wheel position in the world, then in track coordinates (s, d)
        const ox = ch * wx[k] - sh * wy[k], oy = sh * wx[k] + ch * wy[k];
        const dk = loc.d + ox * rnx + oy * rny, sk = loc.s + ox * ttx + oy * tty;
        surf[k] = surfaceAt(T, ti, dk);
        this.wW[k] = this.weather ? this.weather.at(sk, dk, T.drl[ti]) : 0;
        zr[k] = roadHeight(T, sk, dk);
        zs[k] = surfaceHeight(T, sk, dk); // smooth geometry, without the surface texture
      }
      // on a pit lane with its own path (Spa): the lane's own surface and height profile
      const PL = this.pitLane;
      if (PL) {
        const u0 = this._pitU === undefined ? PL.uCar(this) : this._pitU, ph = PL.pt(u0).hd, ct = Math.cos(ph), st2 = Math.sin(ph);
        for (let k = 0; k < 4; k++) {
          const ox = ch * wx[k] - sh * wy[k], oy = sh * wx[k] + ch * wy[k];
          zr[k] = zs[k] = PL.height(u0 + ox * ct + oy * st2); surf[k] = 'asphalt';
        }
      }
    }
    this.surfF = surf[0] === 'asphalt' ? surf[1] : surf[0];
    this.surfR = surf[2] === 'asphalt' ? surf[3] : surf[2];
    const zMean = (zr[0] + zr[1] + zr[2] + zr[3]) / 4;
    this.z = zMean;
    // road plane under the car (for drawing): nose-up pitch and left-up roll
    this.roadPitch = ((zr[0] + zr[1]) - (zr[2] + zr[3])) / 2 / L;
    this.roadRoll = ((zr[0] + zr[2]) - (zr[1] + zr[3])) / 2 / ((P.trackF + P.trackR) / 2);
    // the smooth road plane (elevation and crossfall only): the reference for the body's travel limits
    this.roadPitchS = ((zs[0] + zs[1]) - (zs[2] + zs[3])) / 2 / L;
    this.roadRollS = ((zs[0] + zs[2]) - (zs[1] + zs[3])) / 2 / ((P.trackF + P.trackR) / 2);
    // drawing pose: the smooth road plane plus the low-frequency part of the surface under each tyre
    // (kerbs, sausages); millimetre ripple is absorbed by the tyres and must not shake the whole car
    if (!this.resV) this.resV = zr.map((z, k) => z - zs[k]);
    const fv = Math.min(1, dt * 2 * Math.PI * 4), zv = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) { this.resV[k] += (zr[k] - zs[k] - this.resV[k]) * fv; zv[k] = zs[k] + this.resV[k]; }
    this.zV = (zv[0] + zv[1] + zv[2] + zv[3]) / 4;
    this.roadPitchV = ((zv[0] + zv[1]) - (zv[2] + zv[3])) / 2 / L;
    this.roadRollV = ((zv[0] + zv[2]) - (zv[1] + zv[3])) / 2 / ((P.trackF + P.trackR) / 2);
    // tyre envelope + unsprung mass filter the road input (relative to the mean plane)
    let seed = false;
    if (!this.zr) {
      this.zr = zr.map((z) => z - zMean); seed = true;
      this.pitch = -this.roadPitch; this.roll = this.roadRoll; this.bz = 0;
    }
    const fr = Math.min(1, dt * 2 * Math.PI * 9);
    for (let k = 0; k < 4; k++) this.zr[k] += (zr[k] - zMean - this.zr[k]) * fr;

    // slope of the road at the car (for gravity), and vertical curvature
    let sl = T ? roadSlope(T, loc.s, loc.d) : { gx: 0, gy: 0, kv: 0 };
    if (T && this.pitLane) { // grade of the lane itself
      const PL = this.pitLane, u0 = this._pitU === undefined ? PL.uCar(this) : this._pitU, ph = PL.pt(u0).hd;
      const g = (PL.height(u0 + 2) - PL.height(u0 - 2)) / 4;
      sl = { gx: g * Math.cos(ph), gy: g * Math.sin(ph), kv: 0 };
    }
    const ex = ch, ey = sh; // body x axis in world
    const gxB = -G * (sl.gx * ex + sl.gy * ey);           // gravity along body x
    const gyB = -G * (sl.gx * -ey + sl.gy * ex);          // gravity along body y (left)
    const gN = G + this.vx * this.vx * sl.kv;             // normal acceleration (crests unload the car)

    // --- steering (speed-sensitive range, rate-limited)
    const steerIn = inp.steer;
    const range = P.steerLock / (1 + Math.max(0, Math.abs(this.vx) - 5) / 28);
    let target = -steerIn * range;
    if (this.assist.stability && this.vx > 6) {
      const betaR = Math.atan2(this.vy - b * this.r, this.vx);
      const exs = Math.abs(betaR) - 0.05;
      if (exs > 0 && Math.sign(betaR) !== Math.sign(this.r)) {
        const w = Math.min(1, exs * 8);
        const align = Math.atan2(this.vy + a * this.r, this.vx) + Math.sign(betaR) * 0.06;
        target = target * (1 - w) + align * w;
      }
    }
    const rate = 1.6 * dt;
    this.delta += Math.max(-rate, Math.min(rate, target - this.delta));
    const delta = this.delta + this.toe;
    // Ackermann: inner wheel steers a little more
    const ack = 0.08 * delta * Math.abs(delta) / 0.36;
    const dW = [delta + (delta > 0 ? ack : 0), delta + (delta < 0 ? ack : 0), 0, 0];

    // --- aero
    const vxa = Math.abs(this.vx);
    const q = 0.5 * RHO * this.vx * this.vx;
    const beta = Math.atan2(this.vy, Math.max(vxa, 1));
    const yawLoss = 1 - Math.min(0.45, 2.2 * beta * beta);
    const ss = this.slipstream, da = this.dirtyAir, dmg = this.damage;
    const rideF = P.rideF0 - ((this.comp[0] + this.comp[1]) / 2 - this.s0[0]);
    const rideR = P.rideR0 - ((this.comp[2] + this.comp[3]) / 2 - this.s0[2]);
    this.rideF = rideF; this.rideR = rideR;
    let ClF = P.ClA * P.aeroFront * (1 + P.aeroRideF * Math.max(-0.03, P.rideF0 - rideF));
    let ClR = P.ClA * (1 - P.aeroFront) * (1 + P.aeroRideR * Math.max(-0.04, P.rideR0 - rideR));
    if (rideF < 0.012) ClF *= 0.85; // splitter on the ground: front stalls
    ClF *= yawLoss * (1 - 0.13 * da) * (1 - 0.3 * dmg);
    ClR *= yawLoss * (1 - 0.08 * da) * (1 - 0.1 * dmg);
    const downF = q * ClF, downR = q * ClR;
    const drag = 0.5 * RHO * P.CdA * (1 - 0.30 * ss) * (1 + 0.08 * dmg) * this.vx * vxa;

    // --- sprung body: heave / roll / pitch on springs, dampers and anti-roll bars
    const ay = this.ay, axc = this.ax;
    const comp = this.comp, cp = this.compPrev, Fs = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      // body corner height above the road plane (positive up), plus road input under the tyre
      const zc = this.bz - wx[k] * this.pitch + wy[k] * this.roll;
      comp[k] = this.s0[k] + this.zr[k] - zc;
      if (seed) cp[k] = comp[k];
    }
    const kS = [P.kF, P.kF, P.kR, P.kR], cS = [P.cF, P.cF, P.cR, P.cR];
    for (let k = 0; k < 4; k++) {
      const c = comp[k], cv = (c - cp[k]) / dt;
      let f = kS[k] * c + cS[k] * cv;
      const over = c - this.s0[k] - P.bumpStop;
      if (over > 0) f += 2.2e6 * over + 2e4 * Math.max(0, cv);
      Fs[k] = c > 0 ? Math.max(0, f) : 0;
      this.air[k] = c <= 0;
      cp[k] = c;
    }
    const arbF = P.arbF * (Math.max(0, comp[0]) - Math.max(0, comp[1]));
    const arbR = P.arbR * (Math.max(0, comp[2]) - Math.max(0, comp[3]));
    Fs[0] += arbF; Fs[1] -= arbF; Fs[2] += arbR; Fs[3] -= arbR;
    for (let k = 0; k < 4; k++) if (this.air[k]) Fs[k] = 0; else Fs[k] = Math.max(0, Fs[k]);
    // body equations (semi-implicit Euler)
    const hrc = (P.hrcF * b + P.hrcR * a) / L;
    let sumF = 0, mRoll = 0, mPitch = 0;
    for (let k = 0; k < 4; k++) { sumF += Fs[k]; mRoll += Fs[k] * wy[k]; mPitch -= Fs[k] * wx[k]; }
    const zAcc = (sumF - ms * gN - downF - downR) / ms;
    const rAcc = (mRoll + ms * ay * (P.hCG - hrc)) / P.Ixx;
    const pAcc = (mPitch - ms * axc * (P.hCG - 0.03) + downF * a - downR * b) / P.Iyy;
    this.bzv += zAcc * dt; this.rollV += rAcc * dt; this.pitchV += pAcc * dt;
    this.bz += this.bzv * dt; this.roll += this.rollV * dt; this.pitch += this.pitchV * dt;
    // limits on the body's motion relative to the road plane (the road itself can be steep: Raidillon is ~17%)
    this.roll = this.roadRollS + Math.max(-0.12, Math.min(0.12, this.roll - this.roadRollS));
    this.pitch = -this.roadPitchS + Math.max(-0.1, Math.min(0.1, this.pitch + this.roadPitchS));
    this.bz = Math.max(-0.25, Math.min(0.6, this.bz));
    this.pitchRel = this.pitch + this.roadPitch; // dynamic body pitch, nose-down positive
    this.rollRel = this.roll - this.roadRoll;    // dynamic body roll, left-side-up positive
    this.pitchRelV = this.pitch + this.roadPitchV; this.rollRelV = this.roll - this.roadRollV; // for drawing

    // --- tyre loads: spring path + unsprung weight + geometric (roll-centre) transfer + aero is in springs
    const Fz = this.Fz;
    const latF = ms * ay * b / L, latR = ms * ay * a / L; // lateral force carried by each axle (sprung)
    const geoF = latF * P.hrcF / P.trackF, geoR = latR * P.hrcR / P.trackR;
    Fz[0] = Fs[0] + P.unsprung * gN + geoF; Fz[1] = Fs[1] + P.unsprung * gN - geoF;
    Fz[2] = Fs[2] + P.unsprung * gN + geoR; Fz[3] = Fs[3] + P.unsprung * gN - geoR;
    for (let k = 0; k < 4; k++) { if (this.air[k]) Fz[k] = 0; Fz[k] = Math.max(0, Fz[k]); }

    // --- grip per tyre
    const D = [0, 0, 0, 0], mu = [0, 0, 0, 0], wetC = this.compound === 'wet', vNow = this.speed;
    let aq = 1, gk = 1;
    this.wetHere = (this.wW[0] + this.wW[1] + this.wW[2] + this.wW[3]) / 4;
    for (let k = 0; k < 4; k++) {
      const S = SURF[surf[k]];
      // a flat spot loses contact area; off the line the tyre rolls on marbles and carries some back with it
      const offL = T && this.marb > 0 && surf[k] === 'asphalt' ? Math.min(1, Math.max(0, Math.abs(this.d - T.drl[this.trackI]) - 2.6) / 2.2) * this.marb * (1 - Math.min(1, this.wW[k] * 5)) : 0;
      this.pick[k] += (offL > 0.05 ? (offL - this.pick[k]) * Math.min(1, dt * 1.2) : -this.pick[k] * Math.min(1, dt * 0.35));
      const wearF = (1 - 0.14 * this.wear[k]) * (1 - 0.05 * this.flat[k]) * (1 - 0.045 * offL - 0.03 * this.pick[k]);
      const dp = hotPressure(P.pCold[k >> 1], this.tT[k]) - P_OPT; // off-window pressure shrinks the contact patch
      // water: compound, painted surfaces, aquaplaning in standing water
      const ww = this.wW[k], road = surf[k] === 'asphalt' || surf[k] === 'kerb' || surf[k] === 'tarmac';
      let wf = road ? compoundGrip(this.compound, ww) : (wetC ? 0.95 : 1);
      if (ww > 0) { wf *= surfaceWet(surf[k], ww); if (road) { const a = aquaplane(this.compound, ww, vNow); wf *= a; aq = Math.min(aq, a); } }
      mu[k] = P.mu * (k >= 2 ? P.muRear : 1) * S.mu * wf * tyreTempGrip(this.tT[k], wetC) * wearF * (1 - 0.0024 * dp * dp) * (1 - P.loadSens * (Fz[k] / P.FzNom - 1));
      D[k] = Math.max(0, mu[k] * Fz[k]);
      gk = Math.min(gk, wf * tyreTempGrip(this.tT[k], wetC) * wearF);
    }
    this.aqua = aq; this.gripK = gk; // the weakest tyre's grip against a fresh, warm slick on dry asphalt

    // --- slip angles and lateral forces
    const sgn = this.vx >= 0 ? 1 : -1;
    const Fy = [0, 0, 0, 0], alpha = [0, 0, 0, 0], vxw = [0, 0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const vxk = this.vx - this.r * wy[k], vyk = this.vy + this.r * wx[k];
      vxw[k] = vxk;
      const al = Math.atan2(vyk, Math.max(Math.abs(vxk), 3)) - dW[k] * sgn;
      alpha[k] = al;
      Fy[k] = -D[k] * tyreCurve(P, k < 2 ? P.tyreBF : P.tyreBR, al);
    }

    // --- pedals (in reverse the brake pedal drives backwards, throttle cancels reverse)
    let throttle = inp.throttle, brakeIn = inp.brake, revThrottle = 0;
    if (this.reverse) {
      revThrottle = inp.brake; brakeIn = 0; throttle = 0;
      if (inp.throttle > 0.05) {
        if (this.vx < -0.5) brakeIn = inp.throttle;
        else { this.reverse = false; this.gear = 1; throttle = inp.throttle; revThrottle = 0; }
      }
    }
    // --- engine / drivetrain
    if (this.shiftT > 0) this.shiftT -= dt;
    if (this.shiftCool > 0) this.shiftCool -= dt;
    const ratio = this.reverse ? this.ratio(-1) : this.ratio();
    let rpm = Math.abs(this.vx / P.rWheel * 60 / (2 * Math.PI) * ratio);
    let clutchSlip = false;
    const pedal = this.reverse ? revThrottle : throttle;
    const launchRpm = 2600 + 3600 * pedal;
    if (rpm < launchRpm && pedal > 0.02 && (this.gear === 1 || this.reverse)) { rpm = launchRpm; clutchSlip = true; }
    if (rpm < P.idle) rpm = P.idle;
    this.onLimiter = rpm >= P.limiter;
    let Te = engineTorque(P, rpm) * pedal;
    if (P.turbo) { // the turbos need a moment to build boost after a closed throttle or at low revs
      const bT = pedal > 0.05 ? Math.min(1, Math.max(0.15, (rpm - 1500) / 2600)) * Math.min(1, pedal * 1.3) : 0;
      this.boost = (this.boost || 0) + (bT - (this.boost || 0)) * Math.min(1, dt / (bT > (this.boost || 0) ? 0.28 : 0.5));
      Te *= 1 - P.turbo * Math.max(0, 1 - this.boost / Math.max(0.15, bT));
    }
    if (Te > 0) Te *= this.tW > 108 ? Math.max(0.8, 1 - (this.tW - 108) * 0.012) : 1; // the engine map pulls power when the water is too hot
    if (this.onLimiter || this.shiftT > 0 || this.fuel <= 0) Te = 0;
    if (pedal < 0.05 && !clutchSlip) Te = -P.engBrake * Math.min(1, rpm / 3000);
    let FxDrive = Te * Math.abs(ratio) * P.driveEff / P.rWheel;
    if (this.reverse) { FxDrive = Te > 0 ? -FxDrive : 0; if (this.vx < -7) FxDrive = 0; }
    // fuel burn
    { // water and gearbox oil: heated by the power made, cooled by the air through the ducts (less in another car's wake or with a bent nose)
      const pw = Math.max(0, Te) * rpm * 2 * Math.PI / 60, air = (12 + vxa) * (1 - 0.45 * (this.slipstream || 0)) * (1 - 0.45 * this.damage);
      this.tW = Math.max(this.amb, this.tW + (pw * 0.52 + 6000 - (120 + 47 * air) * Math.max(0, this.tW - this.amb) * (this.tW > 84 ? 1 : 0.35)) / 62000 * dt);
      this.tG += (pw * 0.055 + 500 - (60 + 3.4 * air) * (this.tG - this.amb)) / 26000 * dt;
    }
    if (Te > 0) this.fuel = Math.max(0, this.fuel - P.bsfc * Te * rpm * 2 * Math.PI / 60 * dt * this.useMul * (this.thrift || 1));

    // --- longitudinal forces per tyre
    this.tcOn = false; this.absOn = false; this.spin = 0; this.lock = 0;
    const Fx = [0, 0, 0, 0];
    const capX = (k) => Math.sqrt(Math.max(0, D[k] * D[k] - Fy[k] * Fy[k]));
    // brakes (opposing motion)
    const brakeF = vxa > 0.05 ? brakeIn * P.brakeMax : 0;
    const bReq = [P.brakeBias / 2, P.brakeBias / 2, (1 - P.brakeBias) / 2, (1 - P.brakeBias) / 2].map((q, k) => brakeF * q * padGrip(this.tB[k]));
    const lk = this.lockW || (this.lockW = [0, 0, 0, 0]); lk[0] = lk[1] = lk[2] = lk[3] = 0;
    // drive through the limited-slip differential (rear wheels)
    const drive = [0, 0, FxDrive / 2, FxDrive / 2];
    if (FxDrive * sgn > 0 || this.vx < 0.5) {
      // clutch-type LSD: locking torque flows from the faster wheel to the slower one, up to the bias ratio
      const lock = P.lsdLock, BR = (1 + lock) / (1 - lock);
      const inner = this.r >= 0 ? 2 : 3, outer = inner === 2 ? 3 : 2; // inner rear is the slower wheel
      const cIn = capX(inner), cOut = capX(outer);
      const sdf = Math.min(1, Math.abs(this.r) * P.trackR / Math.max(5, vxa) / 0.01);
      let f = Math.abs(FxDrive);
      const noSpin = cIn + Math.min(cOut, cIn * BR);
      if (this.assist.tc > 0) {
        const lim = noSpin * (this.assist.tc >= 2 ? 0.97 : 1.06);
        if (f > lim) { f = lim; this.tcOn = throttle > 0.05; }
      }
      let tIn = f * (0.5 + 0.5 * lock * sdf), tOut = f - tIn;
      if (tIn > cIn) { tIn = Math.max(cIn, f / (1 + BR)); tOut = f - tIn; } // inner spins up: torque moves outward
      const sD = Math.sign(FxDrive) || 1;
      drive[inner] = sD * tIn; drive[outer] = sD * tOut;
    }
    for (let k = 0; k < 4; k++) {
      const c = capX(k);
      let fx = drive[k] - sgn * bReq[k];
      const braking = bReq[k] > 0 && Math.sign(fx) === -sgn;
      if (Math.abs(fx) > c) {
        if (braking && this.assist.abs) {
          // ABS holds the tyre near peak slip; the rear backs off when cornering hard (stability)
          const sh2 = k < 2 ? 0.96 : 0.8 - 0.45 * Math.min(1, Math.abs(Fy[k]) / Math.max(1, D[k]));
          fx = Math.sign(fx) * c * sh2; this.absOn = true;
        } else if (braking && Math.abs(fx) > 1.08 * D[k]) {
          // locked wheel: sliding friction opposes the contact-patch velocity
          const dk = dW[k], cs = Math.cos(dk), sn = Math.sin(dk);
          const ux = this.vx - this.r * wy[k], uy = this.vy + this.r * wx[k];
          const lx = ux * cs + uy * sn, ly = -ux * sn + uy * cs, lv = Math.hypot(lx, ly) || 1;
          Fx[k] = -0.86 * D[k] * lx / lv; Fy[k] = -0.86 * D[k] * ly / lv; this.lock = 1; lk[k] = 1;
          continue;
        } else {
          // demand beyond the friction ellipse: the tyre saturates and slides along the combined demand
          const tot = Math.hypot(fx, Fy[k]) || 1, sc = D[k] * 0.95 / tot;
          Fx[k] = fx * sc; Fy[k] *= sc;
          if (!braking && Math.abs(fx) > c * 1.15) this.spin = 1;
          if (braking) this.lock = Math.max(this.lock, 0.5);
          continue;
        }
      }
      Fx[k] = fx;
      const rem = Math.sqrt(Math.max(0, D[k] * D[k] - fx * fx));
      Fy[k] = Math.max(-rem, Math.min(rem, Fy[k]));
    }

    // --- resistances
    let roll = 0, offDrag = 0;
    for (let k = 0; k < 4; k++) { const S = SURF[surf[k]]; roll += S.roll * Fz[k]; offDrag += S.drag * 0.25; }
    roll *= Math.tanh(this.vx * 2);
    offDrag *= Math.tanh(this.vx) * Math.min(1, vxa / 4);

    // --- forces and moments on the body (front wheels rotated by their steer angle)
    let FX = 0, FY = 0, MZ = 0;
    for (let k = 0; k < 4; k++) {
      const dk = dW[k], c = Math.cos(dk), s = Math.sin(dk);
      const fxb = Fx[k] * c - Fy[k] * s, fyb = Fx[k] * s + Fy[k] * c;
      FX += fxb; FY += fyb; MZ += wx[k] * fyb - wy[k] * fxb;
    }
    FX += -drag - roll - offDrag + m * gxB;
    FY += m * gyB;
    this.dbg = { Fx: Fx.slice(), Fy: Fy.slice(), Fz: Fz.slice(), MZ, D: D.slice(), downF, downR, drag };
    const gi = this.reverse ? this.ratio(-1) : this.ratio();
    const mEffX = m + (4 * P.wheelInertia + (clutchSlip ? 0 : P.engInertia * gi * gi)) / (P.rWheel * P.rWheel);
    let dvx = FX / mEffX + this.vy * this.r;
    let dvy = FY / m - this.vx * this.r;
    const dr = MZ / P.Iz;
    const vxOld = this.vx;
    this.vx += dvx * dt; this.vy += dvy * dt; this.r += dr * dt;
    if (vxOld >= 0 && this.vx < 0 && FxDrive >= 0 && gxB >= -0.5) this.vx = 0;
    if (vxOld <= 0 && this.vx > 0 && FxDrive <= 0 && vxOld !== 0) this.vx = 0;

    // low-speed blend to kinematic steering (avoids tyre-model singularity)
    const kb = Math.max(0, Math.min(1, 1 - Math.hypot(this.vx, this.vy) / 5));
    if (kb > 0) {
      const rk = this.vx * Math.tan(this.delta) / L;
      this.r += (rk - this.r) * kb * Math.min(1, dt * 30);
      this.vy += (rk * b - this.vy) * kb * Math.min(1, dt * 30);
    }
    if (vxa < 0.3 && pedal < 0.05 && Math.abs(this.vy) < 0.3 && Math.abs(gxB) < 1.5) { this.vx = 0; this.vy = 0; this.r = 0; }

    // accelerations (filtered for load transfer and HUD)
    const axNew = dvx - this.vy * this.r - gxB;
    this.ax += (axNew - this.ax) * Math.min(1, dt * 14);
    this.ay += ((dvy + this.vx * this.r - gyB) - this.ay) * Math.min(1, dt * 14);

    // integrate pose
    this.h += this.r * dt;
    const c2 = Math.cos(this.h), s2 = Math.sin(this.h);
    this.x += (c2 * this.vx - s2 * this.vy) * dt;
    this.y += (s2 * this.vx + c2 * this.vy) * dt;

    // --- tyre temperature and wear
    const v = this.speed, amb = this.amb, wetC2 = this.compound === 'wet';
    let slideSum = 0;
    for (let k = 0; k < 4; k++) { // discs: a locked wheel does no work in the disc, but grinds a flat on the tyre
      const cap = k < 2 ? 5200 : 3900, w = lk[k] ? 0 : Math.min(Math.abs(Fx[k]) * (bReq[k] > 0 ? 1 : 0), bReq[k]) * vxa, dT = this.tB[k] - amb;
      this.tB[k] += (w * 0.92 - (14 + 1.45 * vxa) * dT - 2.6e-8 * Math.pow(Math.max(0, this.tB[k] + 273), 4) * 0.09) / cap * dt;
      if (lk[k] && vxa > 6) this.flat[k] = Math.min(1, this.flat[k] + dt * Math.min(1, v / 35) * 0.55 * (1 - Math.min(1, this.wW[k] * 1.6))); else this.flat[k] = Math.max(0, this.flat[k] - dt * v * 1.6e-5);
    }
    for (let k = 0; k < 4; k++) {
      const dk = dW[k];
      const vLat = Math.abs(-Math.sin(dk) * vxw[k] + Math.cos(dk) * (this.vy + this.r * wx[k]));
      const used = D[k] > 1 ? Math.hypot(Fx[k], Fy[k]) / D[k] : 0;
      // sliding power: lateral scrub + longitudinal slip (grows sharply near the limit)
      const pSlide = Math.abs(Fy[k]) * vLat * 0.55 + Math.abs(Fx[k]) * v * 0.012 * used * used
        + ((this.spin && k >= 2) || this.lock ? D[k] * Math.max(4, v * 0.15) : 0);
      const pRoll = 0.012 * Fz[k] * v; // hysteresis heating of the carcass
      const cool = (8 + 1.4 * v) * (this.tT[k] - amb) * (1 + 1.3 * this.wW[k]); // spray and film carry heat away
      const flex = 1 - 0.05 * (hotPressure(P.pCold[k >> 1], this.tT[k]) - P_OPT); // soft tyres flex and run hotter
      const heat = (pSlide * SURF[surf[k]].heat + pRoll * flex) * (wetC2 ? 1.25 : 1); // the soft wet compound works harder
      this.tT[k] += (heat - cool) / P.tyreHeatC * dt;
      this.wear[k] = Math.min(1, this.wear[k] + (pSlide * 1.6e-9 + (wetC2 ? 2.2e-5 * Math.max(0, 1 - this.wW[k] / 0.25) * Math.min(1, v / 40) * Math.max(0, this.tT[k] - 60) / 40 : 0)) * dt * 60 * this.useMul * (this.wearK || 1) * (1 + 0.03 * Math.abs(hotPressure(P.pCold[k >> 1], this.tT[k]) - P_OPT)));
      this.wSlide[k] = pSlide; this.wUse[k] = used;
      slideSum += pSlide;
    }
    this.slip = slideSum;

    // engine rpm (with spin flare) and gearbox
    let rpmOut = Math.abs(this.vx / P.rWheel * 60 / (2 * Math.PI) * ratio);
    if (clutchSlip) rpmOut = Math.max(rpmOut, launchRpm);
    if (this.spin && pedal > 0.3) rpmOut = Math.min(P.limiter, rpmOut + 2500 * throttle);
    this.rpm += (Math.max(P.idle, rpmOut) - this.rpm) * Math.min(1, dt * 25);
    if (this.assist.autoShift && !this.reverse) this.autoShift(inp);
    if (!this.reverse && vxa < 0.4 && inp.brake > 0.5 && inp.throttle < 0.05) this.stillT += dt; else this.stillT = 0;
    if (this.stillT > 0.8) { this.reverse = true; this.stillT = 0; }
    this.wheelRot += this.vx / P.rWheel * dt;
    this.slipF = Math.max(Math.abs(alpha[0]), Math.abs(alpha[1]));
    this.slipR = Math.max(Math.abs(alpha[2]), Math.abs(alpha[3]));
    this.FzF = Fz[0] + Fz[1]; this.FzR = Fz[2] + Fz[3];
    this.useF = (Math.hypot(Fx[0], Fy[0]) + Math.hypot(Fx[1], Fy[1])) / Math.max(1, D[0] + D[1]);
    this.useR = (Math.hypot(Fx[2], Fy[2]) + Math.hypot(Fx[3], Fy[3])) / Math.max(1, D[2] + D[3]);
    if (T) this.collide(T);
  }

  autoShift(inp) {
    const P = this.P;
    if (this.shiftT > 0) return;
    const rpmAt = (g) => Math.abs(this.vx) / P.rWheel * this.ratio(g) * 60 / (2 * Math.PI);
    if (this.gear < P.gears.length && rpmAt(this.gear) > P.redline - 180 && inp.throttle > 0.1) this.shift(1);
    else if (this.gear > 1) {
      const down = rpmAt(this.gear - 1);
      const thr = inp.brake > 0.1 ? 7600 : (inp.throttle > 0.8 ? 6200 : 4300);
      if (down < thr && rpmAt(this.gear) < 5200) this.shift(-1);
    }
  }

  collide(T) {
    this.hit = 0;
    const i = this.trackI;
    const loc = locate(T, this.x, this.y, i);
    const half = 1.15; // approximate half-diagonal footprint against the wall
    if (this.pitLane) { // a lane with its own path: kept between its edges (wider where it meets the track)
      const PL = this.pitLane, pr = PL.project(this.x, this.y, this._pitU === undefined ? -1 : this._pitU);
      this._pitU = pr.u; this.pitSide = true;
      const ends = Math.min(pr.u, PL.len - pr.u), hw = PL.half + Math.max(0, (60 - ends) / 60) * 5;
      const q = PL.pt(pr.u), sg = PL.sg || 1, ln = { x: sg * Math.sin(q.hd), y: -sg * Math.cos(q.hd) }; // normal of the lane, towards the garages
      // where the lane still runs on the track itself, the whole width of the track is open to its left
      const li = Math.round(PL.sOfU(pr.u) / T.ds) % T.N, ld = PL.pathD(pr.u), open = ld < (sg > 0 ? T.wr : T.wl)[li] + 3.4 ? ld + (sg > 0 ? T.wl : T.wr)[li] + 1.5 : 0;
      for (const side of [1, -1]) {
        const pen = side * pr.e - ((side < 0 ? Math.max(hw, open) : hw) - half);
        if (pen <= 0) continue;
        const nx = ln.x * side, ny = ln.y * side;
        this.x -= nx * pen; this.y -= ny * pen;
        const c = Math.cos(this.h), s = Math.sin(this.h);
        let wx = c * this.vx - s * this.vy, wy = s * this.vx + c * this.vy;
        const vn = wx * nx + wy * ny;
        if (vn > 0) { wx -= 1.25 * vn * nx; wy -= 1.25 * vn * ny; this.vx = c * wx + s * wy; this.vy = -s * wx + c * wy; this.r *= 0.6; this.hit = vn; this.addDamage(vn); }
      }
      return;
    }
    // pit lane: a wall splits the right-hand run-off; which side of it the car is on is decided
    // where the wall has openings (pit entry and exit) and kept along the wall
    const psg = T.pitSg || 1, pd = T.pitWallD ? T.pitWallD[loc.i] : 0, pOn = pd > 0 && T.pitWallOn[loc.i];
    if (!pd) this.pitSide = false; else if (!pOn) this.pitSide = psg * loc.d > pd + 0.25;
    for (const side of [1, -1]) {
      let w = wallDist(T, loc.i, side) - half;
      if (pOn && side === psg && !this.pitSide) w = pd - half;             // track side of the pit wall
      if (pOn && side === -psg && this.pitSide) w = -(pd + 0.5) - half;     // pit lane side of it
      const pen = side * loc.d - w;
      if (pen > 0) {
        const nx = T.nx[loc.i] * side, ny = T.ny[loc.i] * side; // outward normal
        this.x -= nx * pen; this.y -= ny * pen;
        const c = Math.cos(this.h), s = Math.sin(this.h);
        let wx = c * this.vx - s * this.vy, wy = s * this.vx + c * this.vy;
        const vn = wx * nx + wy * ny;
        if (vn > 0) {
          const e = 0.25, fr = 0.35;
          wx -= (1 + e) * vn * nx; wy -= (1 + e) * vn * ny;
          const tx = -ny, ty = nx;
          const vt = wx * tx + wy * ty;
          const dvt = Math.min(Math.abs(vt), fr * (1 + e) * vn);
          wx -= Math.sign(vt) * dvt * tx; wy -= Math.sign(vt) * dvt * ty;
          this.vx = c * wx + s * wy; this.vy = -s * wx + c * wy;
          this.r *= 0.6;
          this.r += side * (vt > 0 ? -1 : 1) * Math.min(1.2, vn * 0.05);
          this.hit = vn;
          this.addDamage(vn);
        }
      }
    }
  }
}

// Speed profile along the racing line, from the car's measured g-g-v envelope (skidpad and braking
// tests of the model above, see test/skid.mjs and test/brake.mjs). Used by the AI and the coaching line.
export function latLimit(P, v) { return P.mu * 0.925 * (G + 0.000655 * v * v); }
export function brakeLimit(P, v) { return P.mu * 0.84 * (G + 0.00102 * v * v) + 0.5 * RHO * P.CdA * v * v / (P.massBase + 10); }
export function speedProfile(T, P = GT3, gripScale = 1) {
  const N = T.N, m = P.massBase + 10;
  const kD = 0.5 * RHO * P.CdA / m;
  const lat = (v) => latLimit(P, v) * gripScale;
  // crests unload the tyres and dips load them (vertical curvature of the road: Spa, not Monza)
  const hilly = !!(T.geom && T.geom.hilly);
  // (extra load in a compression buys less than its share of grip: tyre load sensitivity)
  const lf = (vv, i) => { if (!hilly || !T.kv) return 1; const f = 1 + vv * vv * T.kv[i] / G + (T.geom.bank ? Math.max(0, Math.abs(T.cam[i]) - 0.03) * 0.8 / P.mu : 0); return f >= 1 ? Math.min(1.3, 1 + 0.5 * (f - 1)) : Math.max(0.35, f); };
  const vmax = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const k = Math.abs(T.kr[i]);
    let lo = 5, hi = 95;
    if (hi * hi * k <= lat(hi) * lf(hi, i)) { vmax[i] = hi; continue; }
    for (let it = 0; it < 30; it++) { const mid = (lo + hi) / 2; if (mid * mid * k <= lat(mid) * lf(mid, i)) lo = mid; else hi = mid; }
    vmax[i] = lo;
  }
  const accelAt = (vv) => {
    let best = 0;
    for (let g = 1; g <= P.gears.length; g++) {
      const ratio = P.gears[g - 1] * P.finalDrive;
      const rpm = vv / P.rWheel * ratio * 60 / (2 * Math.PI);
      if (rpm > P.redline) continue;
      const F = engineTorque(P, Math.max(rpm, 4500)) * ratio * P.driveEff / P.rWheel;
      best = Math.max(best, F);
    }
    return Math.min(best, P.mu * 0.55 * m * G) / (m + 60);
  };
  const v = Float64Array.from(vmax);
  const use = (vv, i) => Math.min(1, vv * vv * Math.abs(T.kr[i]) / (lat(vv) * lf(vv, i)));
  const grade = (i) => (T.grade ? T.grade[i] : 0);
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, vi = v[i], u = use(vi, i);
      const along = accelAt(vi) * Math.sqrt(Math.max(0, 1 - u * u)) - kD * vi * vi - 0.013 * G - G * grade(i);
      const vn = Math.sqrt(Math.max(0, vi * vi + 2 * along * T.rs[i]));
      if (vn < v[j]) v[j] = vn;
    }
    for (let i = N - 1; i >= 0; i--) {
      const j = (i + 1) % N, vj = v[j], u = use(vj, j);
      // braking downhill moves load off the rear: trail-braking into a downhill corner needs a narrower
      // friction ellipse (the exponent goes from 1/2 on the flat to 1 on a 6% descent)
      // (the same goes for braking while turning at high speed, on circuits full of fast bends: geom.trail)
      const ex = hilly ? Math.min(1.1, 0.5 + 0.5 * Math.min(1, Math.max(0, -grade(i)) / 0.06) + (T.geom.trail || 0) * Math.min(1, Math.max(0, (vj - 26) / 16))) : 0.5;
      const dec = brakeLimit(P, vj) * gripScale * Math.min(1, lf(vj, j)) * Math.max(0, 1 - u * u) ** ex + G * grade(i);
      const vn = Math.sqrt(vj * vj + 2 * Math.max(1, dec) * T.rs[i]);
      if (vn < v[i]) v[i] = vn;
    }
  }
  return v;
}
