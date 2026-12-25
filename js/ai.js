// AI opponents. Each rival drives the same physical car as the player (physics.js), through a
// driver model: path following (pure pursuit on the racing line plus a lateral offset), braking
// from the car's own envelope, throttle with traction control, and racecraft: slipstreaming,
// picking a side to pass (the inside of the next corner), one defensive move, leaving a car's
// width when side by side, and occasional small mistakes.
import { pitDrive, pitStep, maybeEnterPit } from './pit.js';
import { Car, GT3, brakeLimit, tyreTempGrip, padGrip } from './physics.js';
import { compoundGrip } from './weather.js';
import { sample } from './track.js';

const TOW = 0.07; // how much of a full slipstream shows as speed on a straight
const DV = 2.8; // metres off the intended path before a driver allows for the tighter road it leaves
const wrapDs = (ds, L) => (ds < -L / 2 ? ds + L : ds > L / 2 ? ds - L : ds);

export class AICar {
  constructor(T, vp, opts) {
    this.T = T; this.vp = vp;
    Object.assign(this, { skill: opts.skill, name: opts.name, number: opts.number, color: opts.color });
    this.spec = opts.spec || null;
    this.car = new Car(T, opts.P || GT3);
    this.car.assist = { abs: true, tc: 1, stability: false, autoShift: true };
    this.car.skillRef = opts.skill; this.kA = 0.000655 * this.car.P.ClA / GT3.ClA; // (downforce share of this car)
    this.lap = 0; this.finished = false; this.finishTime = 0; this.bestLap = Infinity; this.lapStart = 0;
    this.react = 0.16 + Math.random() * 0.28;
    this.offset = 0; this.offsetGoal = 0; this.offsetT = 0; this.defendT = 0; this.defended = false; this.defendGoal = 0;
    this.mistake = null; this.mistakeCool = 8 + Math.random() * 20;
    this.braking = false; this.stuckT = 0;
    // race control, set every frame by the game: no overtaking (yellow flags, safety car), a pace factor
    // (safety-car delta), a speed cap, and blue flags (being lapped: move off the line and let them by)
    this.flag = { noPass: false, paceK: 1, cap: Infinity, blue: false };
    this.retired = false; this.out = false;
    // individual style: some brake a touch later, some carry more mid-corner speed
    this.brakeStyle = 0.97 + Math.random() * 0.05;
    this.cornerStyle = 0.985 + Math.random() * 0.03;
    // character (see RIVALS in game.js): aggression, consistency, wet-weather skill, starts, tyre care, all 0..1
    const q = this.trait = opts.trait || { ag: 0.5, co: 0.5, wet: 0.5, st: 0.5, ty: 0.5, say: '' };
    this.brakeStyle += (q.ag - 0.5) * 0.022; this.cornerStyle += (0.5 - q.ag) * 0.006; this.react *= 1.35 - 0.7 * q.st; this.car.wearK = 1.3 - 0.6 * q.ty; this.penalty = 0;
    this.place(opts.s, opts.d, 0);
  }

  // put the car on track at distance s, lateral d, speed v (m/s)
  place(s, d, v) {
    const T = this.T, sp = sample(T, s), c = this.car;
    c.reset(sp.x + sp.nx * d, sp.y + sp.ny * d, sp.hd);
    c.trackI = -1; c.vx = v;
    if (v > 15) c.gear = Math.min(6, Math.max(1, Math.floor(v / 13)));
    c.step(1e-4, { steer: 0, throttle: 0, brake: 0 });
    c.vx = v; c.vy = 0; c.r = 0;
    this.offset = d - sp.drl;
    if (this.prog === undefined) this.prog = s - T.L;
    this.sLast = c.s;
  }

  get x() { return this.car.x; } get y() { return this.car.y; } get h() { return this.car.h; }
  get s() { return this.car.s; } get d() { return this.car.d; } get v() { return this.car.speed; }
  get wheelRot() { return this.car.wheelRot; }

  profileAt(s) {
    const T = this.T, i = Math.floor((((s % T.L) + T.L) % T.L) / T.ds) % T.N;
    return this.vp[i];
  }

  // Curvature of the path actually driven at sample j: the racing line shifted by the current offset and
  // held inside the track, from three points 12 m apart. Off the ideal line a corner is tighter.
  dAt(j, off) {
    const T = this.T; let d = T.drl[j] + off; const K = this.lane;
    if (K) d = K.side > 0 ? Math.max(d, K.m + K.w) : Math.min(d, K.m - K.w);
    return Math.max(-T.wl[j] + 1.0, Math.min(T.wr[j] - 1.0, d));
  }
  // braking zones worth a move: where they start, the apex, and which side is the inside
  zoneAt(i) {
    const T = this.T, N = T.N;
    if (!T.zones) {
      const vp = this.vp, z = [];
      for (let k = 0; k < N; k++) {
        if (!(vp[(k + N - 1) % N] <= vp[k] + 0.02 && vp[(k + 2) % N] < vp[k] - 0.05)) continue;
        let q = 0; while (q < 220 && vp[(k + q + 1) % N] <= vp[(k + q) % N] + 0.01) q++;
        const drop = vp[k] - vp[(k + q) % N]; if (drop < 11 || vp[k] < 42) continue;
        let kr = 0; for (let g = -10; g <= 14; g++) kr += T.kr[(k + q + g + N) % N];
        z.push({ b: k, a: (k + q) % N, inside: kr > 0 ? -1 : 1, drop });
      }
      T.zones = z; T.zoneOf = new Int16Array(N).fill(-1);
      z.forEach((o, n) => { for (let q = 0; q < 170; q++) { const k = (o.b - q + N) % N; if (T.zoneOf[k] < 0 || q < ((z[T.zoneOf[k]].b - k + N) % N)) T.zoneOf[k] = n; } const len = (o.a - o.b + N) % N; for (let q = 0; q <= len; q++) T.zoneOf[(o.b + q) % N] = n; });
    }
    const n = T.zoneOf[i]; return n < 0 ? null : T.zones[n];
  }
  pathK(j, off) {
    const T = this.T, N = T.N, H = 6, a = (j - H + N) % N, b = (j + H) % N;
    const da = this.dAt(a, off), dj = this.dAt(j, off), db = this.dAt(b, off);
    const ax = T.x[a] + T.nx[a] * da, ay = T.y[a] + T.ny[a] * da, bx = T.x[b] + T.nx[b] * db, by = T.y[b] + T.ny[b] * db;
    const x = T.x[j] + T.nx[j] * dj, y = T.y[j] + T.ny[j] * dj;
    const ux = x - ax, uy = y - ay, wx = bx - x, wy = by - y, cx = bx - ax, cy = by - ay;
    return 2 * Math.abs(ux * wy - uy * wx) / Math.max(1e-3, Math.hypot(ux, uy) * Math.hypot(wx, wy) * Math.hypot(cx, cy));
  }
  // speed factor for being off the ideal line at sample j (1 on the line or where the corner does not limit)
  lineK(j, off = this.offset) {
    if (Math.abs(off) < 0.5 && !this.lane) return 1;
    const T = this.T, line = T.k3 || (T.k3 = new Float32Array(T.N).fill(-1));
    if (line[j] < 0) { const K = this.lane; this.lane = null; line[j] = this.pathK(j, 0); this.lane = K; }
    const k = this.pathK(j, off);
    return k <= line[j] || k < 0.0015 ? 1 : Math.max(0.72, Math.sqrt(Math.max(line[j], 0.0015) / k));
  }

  // distance to the next point where the profile calls for real braking (up to 400 m)
  brakeDist(i) {
    const T = this.T, v = this.car.speed;
    for (let q = 5; q < 200; q += 5) if (this.vp[(i + q) % T.N] < v * 0.86) return q * T.ds;
    return 400;
  }

  // Can the car hold its speed on this offset for the next couple of seconds, up to the braking point?
  // (Straight-lining Eau Rouge is flat out; a metre or two off that line it is a real corner.)
  carries(i, off, toBrake) {
    const T = this.T, v = this.car.speed, n = Math.min(toBrake - 20, v * 2.6) / T.ds;
    for (let q = 4; q < n; q += 4) {
      const j = (i + q) % T.N, o2 = off * Math.min(1, q * T.ds / (v * 0.8));
      if (this.vp[j] * this.lineK(j, o2) * this.skill < v * 0.985) return false;
    }
    return true;
  }

  // Racecraft: decide the lateral offset (relative to the racing line) and any speed cap.
  plan(dt, cars) {
    const T = this.T, me = this.car, L = T.L;
    const i = me.trackI < 0 ? 0 : me.trackI;
    // rolling start: hold the slot in the two-by-two formation behind the pace point
    if (this.form) { this.lane = null; this.offset += Math.max(-1.6 * dt, Math.min(1.6 * dt, this.form.d - T.drl[i] - this.offset)); this.follow = 0; me._offGoal = this.offset; return Math.max(3, this.form.v + wrapDs(this.form.s - me.s, L) * 0.55); }
    let cap = Infinity, wantGoal = null;
    let ahead = null, aheadDs = 1e9, behind = null, behindDs = 1e9;
    let follow = 0; // deceleration needed to stay behind the car in our path
    const myD = T.drl[i] + this.offset;
    let lane = null;
    // on a straight with the braking point still some way off: close right up in the tow instead of holding a gap
    const zh = this.zoneAt(i), hunt = !!(T.straight && T.straight[i]) && !this.flag.noPass && this.lap > 0 && (!zh || ((zh.b - i + T.N) % T.N) * T.ds > 70);
    let side2 = null; // nearest car alongside (metres fore or aft)
    for (const o of cars) {
      if (o === me || o.pitSide !== me.pitSide) continue;
      let ds = wrapDs(o.s - me.s, L); const dd = o.d - me.d;
      // metres of road between us, not of centreline: on the inside of a hairpin it is much shorter
      if (ds > 0 && ds < 40) { let k = 0; const n = Math.max(1, Math.round(ds / T.ds)); for (let q = 0; q < n; q++) k += T.kr[(i + q) % T.N]; ds *= Math.max(0.5, Math.min(1.2, 1 + (k / n) * (o.d + me.d) / 2)); }
      if (ds > 0 && ds < 60 && Math.abs(dd) < 2.4 && ds < aheadDs) { ahead = o; aheadDs = ds; }
      if (ds < 0 && ds > -30 && -ds < behindDs) { behind = o; behindDs = -ds; }
      // anything in our path (where we will be): match its speed in time
      const beside = ds < 6.2 && Math.abs(dd) > 1.9;
      if (ds > 0 && ds < 90 && !beside) {
        const laneNow = Math.abs(o.d - (Math.abs(ds) < 25 ? me.d : myD));
        // where it is heading: rivals racing on the circuit converge on the racing line, so compare
        // intended offsets too (not for a car that is off the track or crawling: it is where it is)
        const oi = o.trackI < 0 ? 0 : o.trackI;
        const racing = o.speed > me.speed * 0.6 && o.d > -T.wl[oi] && o.d < T.wr[oi];
        const oOff = o._offGoal !== undefined ? o._offGoal : o.d - T.drl[oi];
        const lane = ds > 5 && racing ? Math.min(laneNow, Math.abs(oOff - this.offsetGoal) + 0.3) : laneNow;
        const wide = Math.abs(Math.atan2(o.vy, Math.max(1, Math.abs(o.vx)))) > 0.3 || o.speed < me.speed * 0.5 ? 1.6 : 0; // spun or crawling
        if (lane < 2.1 + wide) {
          // A car driving the corner at a normal pace is judged in time, not distance: it will have moved on
          // by the time we get there. Compare how fast each of us is for our own piece of road.
          const vI = this.vp[i], vO = this.vp[oi];
          if (racing && o.speed > 0.8 * vO && ds > 7.5) {
            const rel = me.speed - o.speed * vI / vO, gN = ds * 2 * vI / (vI + vO) - 5.45 - me.speed * (this.lap <= 1 ? 0.2 : hunt ? 0.03 : 0.09);
            if (gN < 0) follow = Math.max(follow, Math.max(0, -(o.ax || 0)) * 0.6 + Math.max(0, rel) * 1.5 - gN * 0.5);
            else if (rel > 0) { const f = rel * rel / (2 * Math.max(1, gN)); if (!hunt || f > 1.2) follow = Math.max(follow, f); }
            continue;
          }
          const closing = me.speed - o.speed, gap = ds - 5.45 - me.speed * (this.lap <= 1 ? 0.10 : 0.06); // keep a time gap
          // a car braking for the same corner we are is handled by our own braking point; react to it
          // only when close behind it, or when it is slower than that part of the track should be
          const tau = gap / Math.max(5, me.speed);
          const slowCar = o.speed < 0.9 * this.vp[o.trackI < 0 ? 0 : o.trackI] * 0.97;
          if (closing > 0 && (slowCar || tau < 0.8)) follow = Math.max(follow, closing * closing / (2 * Math.max(0.8, gap - 1.5)) + (tau < 0.8 ? Math.max(0, -(o.ax || 0)) * (1 - tau / 0.8) : 0));
          if (gap < 2.5 && closing > -1.5) follow = Math.max(follow, Math.max(0, -(o.ax || 0)) + 2.5 + Math.max(0, closing) * 2 + (2.5 - gap) * 0.8);
        }
      }
      // alongside: two lanes through the corner, a car's width apart. Both drivers work out the same split
      // from the same facts, so neither steers back onto the line through the other.
      if (Math.abs(ds) < 6.4 && Math.abs(dd) < 4.2 && Math.abs(dd) > 0.9) {
        const sg = dd > 0 ? -1 : 1; // which side of it we are on
        const wl = T.wl[i], wr = T.wr[i], W = 1.42;
        let m;
        if (o._offGoal === undefined) m = o.d + sg * W; // the player goes where they like
        else { const mid = (me.d + o.d) / 2, c = (wr - wl) / 2; m = mid + Math.max(-0.5, Math.min(0.5, c - mid)); }
        m = Math.max(-wl + 1 + W, Math.min(wr - 1 - W, m)); // neither is asked to leave the road
        if (side2 === null || Math.abs(ds) < side2) { lane = { side: sg, m, w: W, t: 0.35 }; }
        side2 = side2 === null ? Math.abs(ds) : Math.min(side2, Math.abs(ds));
        this.offsetT = Math.max(this.offsetT, 0.5);
      }
    }
    if (lane) this.lane = lane; else if (this.lane && (this.lane.t -= dt) <= 0) {
      this.offset = Math.max(-6, Math.min(6, me.d - T.drl[i])); this.lane = null; // carry on from where the car is
    }
    // next corner direction: inside of the corner 60-200 m ahead is where a pass is made
    let turn = 0;
    for (let k = 30; k < 100; k += 5) turn += T.kr[(i + k) % T.N];
    const zn = this.zoneAt(i), zB = zn ? ((zn.b - i + T.N) % T.N) * T.ds : 1e9, toZ = zB > T.L / 2 ? 0 : zB;
    const inside = zn && toZ < 260 ? zn.inside : turn > 0 ? -1 : 1; // left-hand corner (kr > 0): inside is to the left (d < 0)
    const laneFree = (d) => {
      if (d < -T.wl[i] + 1.1 || d > T.wr[i] - 1.1) return false;
      for (const o of cars) {
        if (o === me || o === ahead || o.pitSide !== me.pitSide) continue;
        const ds = wrapDs(o.s - me.s, L);
        if (ds > -7 && ds < 30 && Math.abs(o.d - d) < 2.3) return false;
      }
      return true;
    };
    const brakeZone = this.profileAt(me.s + 60) < me.speed * 0.8;
    const F = this.flag;
    if (F.noPass) {
      // no overtaking: hold station in the queue behind whoever is ahead on the circuit
      let q = null, qDs = 1e9;
      for (const o of cars) {
        if (o === me || o.pitSide !== me.pitSide || o.speed < 12 || o.retired) continue; // a stopped or crawling car is not the queue
        const ds = wrapDs(o.s - me.s, L);
        if (ds > 0 && ds < 250 && ds < qDs) { q = o; qDs = ds; }
      }
      if (q) cap = Math.min(cap, Math.max(0, q.speed + (qDs - (F.gap || 22)) * 0.32));
      if (q && qDs < 40) wantGoal = q.d - T.drl[i]; // in line behind it
      if (!(ahead && (ahead.retired || ahead.speed < 12))) ahead = null; // a stricken car may be passed
      else wantGoal = null;
      this.defendT = 0; this.defended = true;
    }
    if (F.blue && behind && behindDs < 80) {
      // being lapped: off the racing line on the outside of the next corner, a little lift
      const w = inside > 0 ? T.wl[i] : T.wr[i];
      wantGoal = -inside * Math.max(0, w - 1.7) - T.drl[i]; this.offsetT = 1.0;
      cap = Math.min(cap, me.speed * 0.995);
      ahead = null; this.defendT = 0; this.defended = true;
    }
    if (ahead) {
      const closing = me.speed - ahead.speed;
      let bend = 0; for (let q = 0; q < 14; q += 2) bend = Math.max(bend, Math.abs(T.kr[(i + q) % T.N]));
      const toBrake = this.brakeDist(i), near = aheadDs < 7.5;
      // where it means to be, relative to the line (a car cutting across a bend is not "off line")
      const aI = ahead.trackI < 0 ? 0 : ahead.trackI;
      const aOff = Math.max(-3, Math.min(3, ahead._offGoal !== undefined ? ahead._offGoal : ahead.d - T.drl[aI]));
      // on a straight, sit in the tow and pull out late, when the run is big enough to clear the car
      // (or the braking zone is close enough for a look down the inside)
      const tow = me.speed > 42 && toBrake > 60 && aheadDs > 7 + Math.max(2, closing * 0.9) && !(toBrake < 130 && aheadDs < 18);
      if (tow) {
        if (wantGoal === null && Math.abs(aOff) > 0.4 && this.carries(i, aOff, toBrake)) { wantGoal = aOff; this.offsetT = 0.3; }
      } else if (zn && !F.noPass && wantGoal === null && !lane && toZ < 170 && toZ > 0 && aheadDs < 24) {
        // the planned move: will I be at least half alongside by the braking point, allowing for braking a little later?
        const tz = toZ / Math.max(20, me.speed), overlap = 5.2 - (aheadDs - closing * tz - 3.5);
        const edge = inside < 0 ? -T.wl[i] + 1.25 : T.wr[i] - 1.25, room = Math.abs(edge - ahead.d);
        const dIn = Math.abs(edge - ahead.d) > 4 ? ahead.d + inside * 3.0 : edge, dOut = ahead.d - inside * 3.0;
        const go = this.offsetT > 0 && this.atk ? this.atk : overlap > 2.2 - 1.4 * this.trait.ag && room > 2.5 && laneFree(dIn) ? inside : overlap > 4.3 - 1.4 * this.trait.ag && laneFree(dOut) ? -inside : 0;
        if (go) { this.atk = go; wantGoal = (go === inside ? dIn : dOut) - T.drl[i]; this.offsetT = 0.8; this.lunge = 1.5; }
      } else if ((near || bend < 1 / 160) && aheadDs < 9 + 0.35 * me.speed && (closing > 0.5 || aheadDs < 12)) {
        const tIn = ahead.d + inside * 2.7, tOut = ahead.d - inside * 2.7;
        // moves start on a straight or into a braking zone, and only onto a line that carries the speed
        const goal = (side) => near ? (side === inside ? tIn : tOut) - T.drl[i] : aOff + side * 2.7;
        const ok = (side) => laneFree(side === inside ? tIn : tOut) && this.carries(i, goal(side), toBrake);
        const committed = Math.abs(this.offsetGoal) > 0.5 && this.offsetT > 0;
        if (wantGoal === null && (!brakeZone || committed || aheadDs < 6)) {
          const side = ok(inside) ? inside : ok(-inside) ? -inside : 0;
          if (side !== 0) { wantGoal = goal(side); this.offsetT = near ? 1.2 : 0.6; }
        }
      }
      // not alongside yet and on the same line: don't drive into the back of it
      const ai = ahead.trackI < 0 ? 0 : ahead.trackI, vA = ahead.speed * Math.max(0.8, Math.min(1.25, this.vp[i] / this.vp[ai]));
      if (aheadDs < 7 + 0.25 * me.speed && Math.abs(ahead.d - (T.drl[i] + this.offset)) < 2.2) cap = Math.min(cap, vA + Math.max(0, aheadDs - 6.5) * 0.6);
    }
    // sharing a corner: the car that is behind (by more than a third of a length) and not on the inside yields
    if (brakeZone) for (const o of cars) {
      if (o === me || o.pitSide !== me.pitSide) continue;
      const ds = wrapDs(o.s - me.s, L), dd = o.d - me.d;
      if (ds > -1.8 && ds < 7 && Math.abs(dd) < 4.5 && Math.sign(dd) === inside) cap = Math.min(cap, o.speed - 1.0);
    }
    // one defensive move towards the inside when a faster car is close behind (never in the braking zone)
    if (behind && !ahead && behindDs < 8 + 12 * this.trait.ag && behind.speed > me.speed + 0.3 && !this.defended && me.speed > 40 && !(me.team && behind.team === me.team)) { // (never against a team-mate)
      const brakingSoon = this.profileAt(me.s + 120) < me.speed * 0.85;
      if (!brakingSoon) {
        this.defendT = 2.5; this.defended = true;
        this.defendGoal = inside * Math.max(0, (inside < 0 ? T.wl[i] : T.wr[i]) - 1.8);
      }
    }
    if (!behind || behindDs > 25) this.defended = false;
    this.pressT = behind && behindDs < 13 && !F.noPass ? Math.min(20, (this.pressT || 0) + dt) : Math.max(0, (this.pressT || 0) - 3 * dt);
    if (this.offsetT <= 0) this.atk = 0;
    this.lunge = Math.max(0, (this.lunge || 0) - dt);
    if (wantGoal !== null) this.offsetGoal = wantGoal;
    else if (this.defendT > 0) this.offsetGoal = this.defendGoal - T.drl[i];
    if (this.offsetT > 0) this.offsetT -= dt;
    else if (this.defendT > 0) this.defendT -= dt;
    else this.offsetGoal = 0;
    const busy = Math.min(1, me.speed * me.speed * Math.abs(T.kr[i]) / 16); // little to spare for changing lines mid-corner
    const rate = Math.min(2.4, 0.6 + me.speed * 0.035) * (1 - 0.6 * busy) * dt;
    this.offset += Math.max(-rate, Math.min(rate, this.offsetGoal - this.offset));
    this.follow = follow;
    me._offGoal = this.offsetGoal;
    return cap;
  }

  update(dt, cars, raceTime, go) {
    const T = this.T, c = this.car;
    let inp;
    if (!go || raceTime < this.react) inp = { steer: 0, throttle: 0, brake: 1 };
    else if (this.pitSt) {
      inp = pitDrive(c, T.pit, T, this.pitSt, dt, cars);
      if (!pitStep(c, T.pit, this.pitSt)) { // merged back onto the track
        this.outM = 700; this.pitSt = null; this.wantPit = false; this.stops = (this.stops || 0) + 1;
        this.offset = this.offsetGoal = c.d - sample(T, c.s).drl;
      }
    } else {
      if (this.wantPit && T.pit) this.pitSt = maybeEnterPit(c, T.pit, true, this.box, this.pitPlan || { tyres: true, fuel: 0, repair: c.damage > 0.05 });
      inp = this.pitSt ? pitDrive(c, T.pit, T, this.pitSt, dt, cars) : this.drive(dt, cars);
    }
    if (!go) { c.vx = 0; c.vy = 0; c.r = 0; }
    c.step(dt, inp);
    if (!go) { c.vx = 0; c.vy = 0; c.r = 0; c.reverse = false; c.stillT = 0; }
    this.braking = inp.brake > 0.05 && c.speed > 2; this.throttle = inp.throttle;
    const ds = wrapDs(c.s - this.sLast, T.L);
    if (Math.abs(ds) < 50) this.prog += ds;
    if (this.sLast > T.L - 60 && c.s < 60) {
      this.lap++;
      if (this.lap > 1) { const lt = raceTime - this.lapStart; if (lt < this.bestLap) this.bestLap = lt; }
      this.lapStart = raceTime;
    }
    this.sLast = c.s;
  }

  // nobody approaching within 250 m (rejoining safely)
  trackClear(cars) {
    for (const o of cars) {
      if (o === this.car || o.pitSide) continue;
      const ds = wrapDs(this.car.s - o.s, this.T.L);
      if (ds > -15 && ds < 250 && o.speed > 4) return false; // a stopped car is not approaching
    }
    return true;
  }

  // a retired car (failure or heavy damage) pulls off the racing surface and stops
  park(dt) {
    const T = this.T, c = this.car, P = c.P, v = c.speed;
    const i = c.trackI < 0 ? 0 : c.trackI;
    if (this.parkSide === undefined) {
      const roomR = T.wallR[i] - T.wr[i], roomL = T.wallL[i] - T.wl[i];
      this.parkSide = roomR > roomL ? 1 : -1;
    }
    const side = this.parkSide, sp = sample(T, c.s + 6 + 0.4 * v);
    const room = side > 0 ? T.wallR[sp.i] - T.wr[sp.i] : T.wallL[sp.i] - T.wl[sp.i];
    const dT = side * ((side > 0 ? T.wr[sp.i] : T.wl[sp.i]) + Math.max(0.5, Math.min(4, room - 2.2)));
    const tx = sp.x + sp.nx * dT, ty = sp.y + sp.ny * dT;
    const ch = Math.cos(c.h), sh = Math.sin(c.h), dx = tx - c.x, dy = ty - c.y;
    const lx = ch * dx + sh * dy, ly = -sh * dx + ch * dy;
    const curv = 2 * ly / Math.max(1, lx * lx + ly * ly);
    const steer = Math.max(-1, Math.min(1, -Math.atan(curv * P.wheelbase) / P.steerLock * 1.4));
    const off = side > 0 ? c.d > T.wr[i] + 0.4 : c.d < -T.wl[i] - 0.4;
    this.parkT = (this.parkT || 0) + dt;
    c.stillT = 0; c.reverse = false; // parked in neutral, not engaging reverse on the held brake
    return { steer: v > 1 ? steer : 0, throttle: 0, brake: v < 8 || this.parkT > 6 ? 1 : off || v < 18 ? 0.55 : 0.12 };
  }

  drive(dt, cars) {
    const T = this.T, c = this.car, P = c.P;
    const v = c.speed;
    if (this.retired) return this.park(dt);
    let cap = this.plan(dt, cars);
    const i = c.trackI;
    // mistakes: rare, more likely on cold tyres and for lower skill
    this.mistakeCool -= dt;
    if (!this.mistake && this.mistakeCool <= 0) {
      this.mistakeCool = 10 + Math.random() * 30;
      // a car filling the mirrors for a while makes an error more likely
      const p = (1.5 - this.trait.co) * ((1 - this.skill) * 6 + (c.tT[0] < 70 ? 0.15 : 0) + Math.min(0.3, (this.pressT || 0) * 0.02));
      if (Math.random() < p) this.mistake = { t: 1.2 + Math.random(), kind: Math.random() < 0.6 ? 'late' : 'wide' };
    }
    if (this.mistake) { this.mistake.t -= dt; if (this.mistake.t <= 0) this.mistake = null; }
    // --- steering: pure pursuit on the target path, with slide correction
    const Ld = 6 + 0.42 * v;
    const sp = sample(T, c.s + Ld);
    let dT = this.lane ? this.dAt(sp.i, this.offset) : sp.drl + this.offset;
    if (this.mistake && this.mistake.kind === 'wide') dT -= Math.sign(T.kr[sp.i]) * 1.2;
    dT = Math.max(-T.wl[sp.i] + 1.0, Math.min(T.wr[sp.i] - 1.0, dT));
    const tx = sp.x + sp.nx * dT, ty = sp.y + sp.ny * dT;
    const ch = Math.cos(c.h), sh = Math.sin(c.h);
    const dx = tx - c.x, dy = ty - c.y;
    const lx = ch * dx + sh * dy, ly = -sh * dx + ch * dy;
    const curv = 2 * ly / Math.max(1, lx * lx + ly * ly);
    const beta = Math.atan2(c.vy, Math.max(3, c.vx));
    const slide = Math.abs(beta) > 0.05 ? beta - Math.sign(beta) * 0.05 : 0; // only correct a real slide
    const delta = Math.atan(curv * P.wheelbase) * (1 + 0.00018 * v * v) - 1.6 * slide - 0.04 * (c.r - curv * v);
    const range = P.steerLock / (1 + Math.max(0, Math.abs(c.vx) - 5) / 28);
    let steer = Math.max(-1, Math.min(1, -delta / range));
    // --- speed: profile scaled by skill and condition, lookahead braking from the car's envelope
    const tyre = 0.97 + 0.03 * Math.min(1, Math.max(0, (c.tT[0] - 55) / 30)); // careful on cold tyres
    // new tyres out of the pits are far from their window: the coldest one sets the pace until it has some heat in it
    const cold = Math.min(1, Math.sqrt(tyreTempGrip(Math.min(c.tT[0], c.tT[1], c.tT[2], c.tT[3]), c.compound === 'wet') / tyreTempGrip(60, c.compound === 'wet')));
    // first corners after a stop: off the usual line, with no heat in the tyres
    if (this.outM > 0) this.outM -= v * dt; const out = this.outM > 0 ? 1 - 0.13 * Math.min(1, this.outM / 350) : 1;
    const lap1 = this.lap <= 1 ? 0.975 : 1; // cautious through the opening lap
    // close behind another car the front loses downforce in its wake: give the fast corners a margin
    const hilly = !!(T.geom && T.geom.hilly);
    const daK = 1 - 0.07 * (c.dirtyAir || 0) * Math.min(1, Math.max(0, (v - 30) / 25));
    // on a hilly circuit the profile is already at the limit over the crests: no driver beats it there
    const kSk = hilly ? Math.min(1, this.skill * this.cornerStyle) : this.skill * this.cornerStyle;
    this.shareT = this.lane ? 1 : Math.max(0, (this.shareT || 0) - dt * 0.7); // side by side: a margin, and a moment to settle after
    const k = (1 - 0.045 * this.shareT) * lap1 * kSk * tyre * cold * out * daK * (1 - 0.1 * c.wear[0]) * (1 - 0.12 * c.damage) * this.flag.paceK;
    const offLine = 1 - Math.min(0.03, Math.max(0, Math.abs(this.offset) - 0.8) * 0.006); // dustier off the line
    const iNow = Math.floor(((c.s + v * 0.08) % T.L) / T.ds) % T.N;
    cap = Math.min(cap, this.flag.cap);
    // boxing this lap: arrive at the pit entry at a speed the pit-lane driver can turn in from
    if (this.wantPit && T.pit) {
      const toIn = T.L - T.pit.uOf(c.s);
      if (toIn < 450) {
        const gk = Math.max(0.35, Math.min(1, (c.gripK || 1) / 0.95)), a = 7 * gk * gk;
        const v0 = Math.sqrt(16.3 * 16.3 + 2 * a * Math.max(0, T.pit.uLine - 4));
        cap = Math.min(cap, Math.sqrt(v0 * v0 + 2 * a * 0.85 * toIn));
      }
    }
    // in the wet: corner speeds scale with the square root of the grip left; braking with the grip;
    // in standing water, below the speed where the tyres would aquaplane
    const wetC = c.compound === 'wet', Wx = c.weather && (c.weather.anyWater || wetC) ? c.weather : null;
    // wets: also how far the tyres are from their (cool) working window
    // the worst tyre sets the limit (slicks go cold in the rain; wets overheat on a drying track)
    const tg = Wx ? Math.min(tyreTempGrip(c.tT[0], wetC), tyreTempGrip(c.tT[1], wetC), tyreTempGrip(c.tT[2], wetC), tyreTempGrip(c.tT[3], wetC)) * (1 - 0.1 * Math.max(c.wear[2], c.wear[3])) : 1;
    const gAt = (j) => {
      if (!Wx) return 1;
      const w = Wx.at(j * T.ds, T.drl[j] + this.offset, T.drl[j]);
      let g = Math.sqrt(compoundGrip(c.compound, w) * tg) * (w > 0.08 ? 0.96 + 0.03 * this.trait.wet : 1); // a margin in the wet
      if (w > 0.6) g = Math.min(g, ((wetC ? 80 : 56) - 22 * (w - 0.55) / 0.45 + 4) / Math.max(1, this.vp[j] * k));
      return g;
    };
    // grip limits the corners; on the straights the car still reaches its top speed
    const scaleV = (v0, g) => v0 * (g + (1 - g) * Math.min(1, Math.max(0, (v0 - 58) / 30)) ** 2);
    const gNow = gAt(iNow);
    // a tow is worth real speed on the straights: the target there is what the car does in clean air, so it
    // rises with the slipstream and fades over a few seconds after pulling out. Corners stay as they are.
    this.tow = Math.max(c.slipstream || 0, (this.tow || 0) - dt / 5);
    if (!T.straight) {
      T.straight = new Uint8Array(T.N);
      for (let j = 0; j < T.N; j++) { const u = this.vp[j]; let ok = u > 40; for (let q = -6; ok && q <= 10; q += 2) { const n = (j + q + T.N) % T.N; if (u * u * Math.abs(T.kr[n]) > 0.45 * P.mu * (9.81 + this.kA * u * u) || (T.kv && u * u * T.kv[n] < -3.5)) ok = false; } T.straight[j] = ok && this.vp[(j + 3) % T.N] > u - 0.25 ? 1 : 0; }
    }
    const lift = (j) => T.straight[j] ? 1 + TOW * this.tow : 1;
    const vt = Math.min(scaleV(this.vp[iNow] * k * offLine * this.lineK(iNow), gNow) * lift(iNow), cap);
    const wake = 1 - 0.09 * Math.max(c.dirtyAir || 0, (c.slipstream || 0) * 0.7); // in the tow there is less drag and downforce to stop with
    let need = 0;
    // where the car really is counts too: a car that has drifted inside the line has a tighter road ahead
    const dev0 = this.lane ? 0 : c.d - T.drl[i] - this.offset, dev = this.offset + Math.sign(dev0) * Math.max(0, Math.min(4, Math.abs(dev0) - DV)), offAt = (q) => this.offset + (dev - this.offset) * Math.max(0, 1 - q * T.ds / 60);
    const late = this.mistake && this.mistake.kind === 'late' ? 1.06 : this.lunge > 0 ? 1.03 : 1;
    // braking available now: less while the tyres are still cornering, going downhill or over a crest
    const uNow = Math.min(0.9, v * v * Math.abs(T.kr[i]) / (P.mu * 0.925 * (9.81 + this.kA * v * v)));
    const vload = T.kv ? Math.max(0.5, Math.min(1, 1 + v * v * T.kv[i] / 9.81)) : 1;
    const capB = !hilly ? brakeLimit(P, v) * this.skill * this.brakeStyle * late * 0.97 * (1 - 0.12 * c.damage) * (Wx ? gNow * gNow * 0.96 : 1)
      : Math.max(3, brakeLimit(P, v) * vload * Math.sqrt(1 - uNow * uNow * 0.6) + 9.81 * (T.grade ? T.grade[i] : 0)) * this.skill * this.brakeStyle * late * 0.97 * (1 - 0.12 * c.damage) * (Wx ? gNow * gNow * 0.96 : 1) * (c.tB ? Math.min(1, 0.36 * padGrip(c.tB[2]) + 0.66 * padGrip(c.tB[0])) : 1);
    for (let q = 2; q < 110; q += 2) {
      const j = (iNow + q) % T.N;
      const v0j = this.vp[j] * k * offLine * lift(j);
      if (v0j * 0.72 >= v) continue; // far faster than now: no need to look at the path there
      const vb = v0j * this.lineK(j, offAt(q));
      const vj = Math.min(Wx ? scaleV(vb, gAt(j)) : vb, q < 20 ? cap : Infinity);
      if (vj < v) need = Math.max(need, (v * v - vj * vj) / (2 * q * T.ds));
    }
    if (this.follow > 0) need = Math.max(need, this.follow);
    let throttle = 0, brake = 0;
    const sliding = Math.abs(beta) > 0.07;
    if (sliding) { /* catch the slide: ease off the brakes, hold a little throttle */ }
    if (need > capB * 0.92 * wake) brake = Math.min(1, 0.5 + 0.6 * need / capB);
    else if (v > vt + 0.4) brake = Math.min(1, (v - vt) * 0.25);
    else {
      throttle = Math.max(0, Math.min(1, (vt - v) * 0.9 + 0.25));
      const use = Math.min(1, v * v * Math.abs(T.kr[i]) / (P.mu * 0.925 * (9.81 + this.kA * v * v) * gNow * gNow));
      if (use > 0.8) throttle = Math.min(throttle, 0.35 + (1 - use) * 3); // squeeze the throttle on exit
      throttle *= Math.max(0.15, Math.min(1, 1 - (Math.abs(beta) - 0.085) * 9)); // the tail is moving: wait
      if (c.useR > 0.9) throttle = Math.min(throttle, Math.max(0.15, 1 - (c.useR - 0.9) * 8));
    }
    // keeping station behind a car: proportional braking (profile braking above is late and hard)
    if (this.follow > 0.6) {
      let bf = Math.min(1, 1.1 * this.follow / capB);
      bf = Math.min(bf, Math.max(0.12, (hilly ? 1.15 : 1.3) * (1 - uNow))); // mid-corner: lift and brush the brakes, don't stamp on them
      if (bf > brake) { brake = bf; throttle = 0; }
    } else if (this.follow > 0) throttle *= 1 - this.follow / 0.6;
    const offR = c.surfF === 'grass' || c.surfF === 'gravel' || c.surfR === 'grass' || c.surfR === 'gravel';
    if (offR && v > 14) { throttle = Math.min(throttle, 0.25); brake = Math.min(brake, 0.22); steer = Math.max(-0.35, Math.min(0.35, steer)); }
    if (sliding) { brake = Math.min(brake, 0.3); throttle = Math.max(Math.min(throttle, 0.3), brake > 0 ? 0 : 0.15); }
    // beached or facing the wrong way for a while: rejoin (as a marshal-assisted restart would)
    if ((v < 1.5 && throttle > 0.5) || (c.hit > 0 && v < 10)) this.stuckT += dt; else this.stuckT = Math.max(0, this.stuckT - dt * 0.5);
    if (this.stuckT > 3 && (this.trackClear(cars) || this.stuckT > 20)) { this.stuckT = 0; const s = c.s + 5; this.place(s, sample(T, s).drl, 8); }
    return { steer, throttle, brake };
  }
}

// Slipstream and dirty air for every car (player included), from the cars directly ahead.
export function aeroInteractions(cars, T) {
  for (const a of cars) {
    let ss = 0, da = 0;
    for (const b of cars) {
      if (a === b || a.pitSide !== b.pitSide) continue;
      const ds = wrapDs(b.s - a.s, T.L);
      if (ds < 3 || ds > 70) continue;
      const wake = 1.3 + ds * 0.025; // the wake widens behind a car
      const dd = Math.abs(b.d - a.d);
      if (dd > wake) continue;
      const lat = 1 - dd / wake;
      ss = Math.max(ss, lat * Math.min(1, (70 - ds) / 55) * Math.min(1, ds / 6));
      da = Math.max(da, lat * Math.max(0, 1 - ds / 30));
    }
    a.slipstream = ss; a.dirtyAir = da;
  }
}

// Car-to-car contact between rigid bodies: each car is a rectangle with its own weight and inertia. The axis of
// least overlap gives the direction, the corners inside the other car give the point, so two cars side by side
// lean on each other along their doors, and a nose into a rear corner turns the car in front.
const HL = 2.26, HW = 0.95, CUT = 0.16; // CUT: how much of a lone corner is rounded off
export function resolveContacts(cars) {
  const levels = (a, b) => { const g = Math.abs((a.trackI ?? 0) - (b.trackI ?? 0)); return g > 150 && g < 2500; }; // one car on a bridge above the other
  let impact = 0;
  for (const c of cars) c.contact = 0;
  for (let k = 0; k < cars.length; k++) for (let m = k + 1; m < cars.length; m++) {
    const a = cars[k], b = cars[m], rx = b.x - a.x, ry = b.y - a.y;
    if (rx * rx + ry * ry > 24.7 || levels(a, b)) continue;
    const ac = Math.cos(a.h), as = Math.sin(a.h), bc = Math.cos(b.h), bs = Math.sin(b.h), dc = Math.abs(ac * bc + as * bs), ds = Math.abs(ac * bs - as * bc);
    // separating axes: forward and side of each car; the ends are rounded a little (bumpers), so they rarely hook
    let pen = 1e9, nx = 0, ny = 0;
    const lat = Math.abs(-rx * as + ry * ac) / 1.9, nose = 0.62 * lat * lat; // noses and tails are rounded: an offset hit starts later
    const axis = (x, y, ea, eb, q = 0) => { const d = rx * x + ry * y, p = ea + eb - q - Math.abs(d); if (p < pen) { pen = p; const s = d > 0 ? -1 : 1; nx = x * s; ny = y * s; } return p > 0; };
    if (!axis(-as, ac, HW, HL * ds + HW * dc) || !axis(-bs, bc, HL * ds + HW * dc, HW) || !axis(ac, as, HL, HL * dc + HW * ds, nose) || !axis(bc, bs, HL * dc + HW * ds, HL, nose)) continue;
    // contact point: the mean of the corners of each car that lie inside the other
    let px = 0, py = 0, n = 0;
    for (const [c, o, cc, cs, oc, os] of [[a, b, ac, as, bc, bs], [b, a, bc, bs, ac, as]]) for (const sl of [-1, 1]) for (const sw of [-1, 1]) {
      const x = c.x + cc * HL * sl - cs * HW * sw, y = c.y + cs * HL * sl + cc * HW * sw, ox = x - o.x, oy = y - o.y;
      if (Math.abs(ox * oc + oy * os) <= HL + 0.02 && Math.abs(-ox * os + oy * oc) <= HW + 0.02) { px += x; py += y; n++; }
    }
    if (n) { px /= n; py /= n; } else { px = (a.x + b.x) / 2; py = (a.y + b.y) / 2; }
    if (n === 1) { pen -= CUT; if (pen <= 0) continue; }
    const ma = a.mass, mb = b.mass, Ia = a.P.Iz, Ib = b.P.Iz, sh = Math.min(pen * 0.3, 0.022) / (1 / ma + 1 / mb);
    a.x += nx * sh / ma; a.y += ny * sh / ma; b.x -= nx * sh / mb; b.y -= ny * sh / mb;
    const ax = px - a.x, ay = py - a.y, bx = px - b.x, by = py - b.y;
    const vx = (ac * a.vx - as * a.vy - a.r * ay) - (bc * b.vx - bs * b.vy - b.r * by), vy = (as * a.vx + ac * a.vy + a.r * ax) - (bs * b.vx + bc * b.vy + b.r * bx);
    const vn = vx * nx + vy * ny; if (vn >= 0) continue;
    const soft = 0.75, ran = (ax * ny - ay * nx) * soft, rbn = (bx * ny - by * nx) * soft; // (bodywork gives way before it turns the whole car)
    const j = -(1 + (vn < -4 ? 0.22 : 0.08)) * vn / (1 / ma + 1 / mb + ran * ran / Ia + rbn * rbn / Ib);
    const tx = -ny, ty = nx, vt = vx * tx + vy * ty, rat = (ax * ty - ay * tx) * soft, rbt = (bx * ty - by * tx) * soft;
    const jt = -Math.sign(vt) * Math.min(Math.abs(vt) / (1 / ma + 1 / mb + rat * rat / Ia + rbt * rbt / Ib), 0.22 * j);
    const jx = j * nx + jt * tx, jy = j * ny + jt * ty;
    a.vx += (ac * jx + as * jy) / ma; a.vy += (-as * jx + ac * jy) / ma; a.r += (ran * j + rat * jt) / Ia;
    b.vx -= (bc * jx + bs * jy) / mb; b.vy -= (-bs * jx + bc * jy) / mb; b.r -= (rbn * j + rbt * jt) / Ib;
    const hit = -vn; a.addDamage(hit * 0.8); b.addDamage(hit * 0.8);
    if (hit > 1.8) { const na = (ax * ac + ay * as) / HL, nb = (bx * bc + by * bs) / HL; (na > nb ? a : b).bump = { o: na > nb ? b : a, v: hit, nose: Math.abs(na - nb) }; } // whose nose it was (for the stewards)
    if (hit > a.contact) { a.contact = hit; a.hitBy = b; a.hitSide = -(ax * as - ay * ac); } if (hit > b.contact) { b.contact = hit; b.hitBy = a; }
    impact = Math.max(impact, hit);
  }
  return impact;
}
