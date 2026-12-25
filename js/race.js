// Race control and timing: sector times (purple / green / yellow), timing loops for gaps, the timing
// tower, local yellow flags at incidents, blue flags for lapped cars, retirements, and the safety car.
import { sample } from './track.js';
import { AICar } from './ai.js';

export const SECT = [1900, 3950]; // timing lines ending sectors 1 and 2 (metres from the finish line)
const BUCKET = 25; // timing loops every 25 m, for gaps and intervals
const wrapDs = (ds, L) => (ds < -L / 2 ? ds + L : ds > L / 2 ? ds - L : ds);
const INF = Infinity;

export function code3(name) { return name === 'You' ? 'YOU' : name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase(); }

export class RaceControl {
  // ctx: { T, PIT, vp, scene, makeSC(), flash(text, sub, t), store, setting(k) }
  constructor(ctx) { this.ctx = ctx; this.entries = []; }

  start(mode, entries, laps, allTime) {
    const T = this.ctx.T;
    this.mode = mode; this.laps = laps; this.entries = entries;
    for (const e of entries) {
      e.tm = { lapStart: null, sec: [null, null], best: [INF, INF, INF], bestLap: INF, lastLap: null, gap: 0, bucket: -1, view: [null, null, null] };
      e.stopT = 0; e.incT = 0; e.recT = 0; e.restartOk = true; e.code = code3(e.name);
    }
    this.first = new Float64Array(Math.ceil((laps + 3) * T.L / BUCKET) + 8).fill(NaN);
    this.sb = { sec: [INF, INF, INF], lap: INF, lapBy: null }; // session bests
    const st = (allTime && allTime.sec) || [];
    this.allTime = { sec: [0, 1, 2].map((k) => (typeof st[k] === 'number' ? st[k] : INF)) }; // stored bests (time trial, practice, qualifying)
    this.cases = []; this.zones = []; this.sc = null; this.restart = null; this.giveBack = null; this.prevAhead = new Map();
    this.flagShown = ''; this.greenT = 0; this.log = []; this.towerT = 0; this.scCount = 0;
  }

  // ---- timing: call for every car each physics step with its previous and current position ----
  cross(e, sPrev, s, t, v, interp, valid = true) {
    const T = this.ctx.T, tm = e.tm;
    const at = (sB) => (interp ? t - Math.max(0, wrapDs(s - sB, T.L)) / Math.max(1, v) : t);
    if (Math.abs(wrapDs(s - sPrev, T.L)) > 60) return null; // a reset, not a crossing
    for (let k = 0; k < 2; k++) {
      if (sPrev < SECT[k] && s >= SECT[k] && tm.lapStart !== null) {
        const tc = at(SECT[k]), x = tc - tm.lapStart - (k === 1 && tm.sec[0] !== null ? tm.sec[0] : 0);
        if (k === 1 && tm.sec[0] === null) continue;
        tm.sec[k] = x;
        const cls = this.grade(e, k, x, valid);
        tm.view = k === 0 ? [{ t: x, cls }, null, null] : [tm.view[0], { t: x, cls }, null];
        return { k, t: x, cls };
      }
    }
    if (sPrev > T.L - 60 && s < 60) { // the finish line
      const tc = at(0);
      let res = null;
      if (tm.lapStart !== null && tm.sec[0] !== null && tm.sec[1] !== null && !(e.car.pitSide && this.mode !== 'race')) {
        const lap = tc - tm.lapStart, x = lap - tm.sec[0] - tm.sec[1];
        const cls = this.grade(e, 2, x, valid);
        tm.view = [tm.view[0], tm.view[1], { t: x, cls }];
        tm.lastLap = lap;
        if (valid) {
          const fastest = lap < this.sb.lap;
          if (lap < tm.bestLap) tm.bestLap = lap;
          if (fastest) { this.sb.lap = lap; this.sb.lapBy = e; }
          res = { k: 2, t: x, cls, lap, fastest };
        } else res = { k: 2, t: x, cls, lap, fastest: false };
      }
      tm.lapStart = tc; tm.sec = [null, null];
      if (!e.restartOk && this.restart) e.restartOk = true; // overtaking allowed once past the line after the safety car
      return res || { k: -1 };
    }
    return null;
  }
  grade(e, k, x, valid) {
    const tm = e.tm;
    if (!valid) return 'inv';
    const ref = this.mode === 'race' ? this.sb.sec[k] : this.allTime.sec[k];
    const cls = x <= ref ? 'p' : x <= tm.best[k] ? 'g' : 'y';
    if (x < tm.best[k]) tm.best[k] = x;
    if (x < this.sb.sec[k]) this.sb.sec[k] = x;
    if (x < this.allTime.sec[k]) { this.allTime.sec[k] = x; this.allTimeDirty = true; }
    return cls;
  }

  // ---- gaps: the time each car reaches each timing loop, against the first car to reach it ----
  loops(t) {
    for (const e of this.entries) {
      const prog = e.prog(), v = e.car.speed;
      if (prog < 0 || e.out) continue;
      const b = Math.floor(prog / BUCKET);
      if (b <= e.tm.bucket || b >= this.first.length) continue;
      for (let bb = Math.max(e.tm.bucket + 1, b - 3); bb <= b; bb++) {
        const tc = t - (prog - bb * BUCKET) / Math.max(1, v);
        if (isNaN(this.first[bb])) this.first[bb] = tc;
        e.tm.gap = tc - this.first[bb];
      }
      e.tm.bucket = b;
    }
  }

  // ---- race control, once a frame in a race ----
  update(dt, t, ctl) {
    // ctl: { player entry, order (entries in race order), go, flagsOn, scOn, lapsLeftLeader, cars (all physics cars) }
    const T = this.ctx.T, L = T.L, P = ctl.me;
    this.loops(t);
    if (!ctl.go) return;
    // incidents: a car stopped, spun or crawling off the track
    this.zones.length = 0;
    for (const e of this.entries) {
      if (e.out || e.finished() || e.car.pitSide) { e.stopT = 0; e.incT = 0; continue; }
      const c = e.car, v = c.speed, i = c.trackI < 0 ? 0 : c.trackI;
      const beta = Math.abs(Math.atan2(c.vy, Math.max(1, Math.abs(c.vx))));
      const off = c.d > T.wr[i] + 1 || c.d < -T.wl[i] - 1;
      const bad = t > 6 && (v < 3 || (v < 14 && (beta > 0.5 || off)) || c.vx < -1);
      e.stopT = v < 3 && t > 6 ? e.stopT + dt : 0;
      e.incT = bad ? 4 : e.incT - dt;
      if (e.incT > 0 && ctl.flagsOn) {
        const onTrack = c.d > -T.wl[i] - 0.5 && c.d < T.wr[i] + 0.5;
        this.zones.push({ s: c.s, e, dbl: v < 3 && onTrack });
      }
      // a retired car: recovered by the marshals (a crane or a tractor) after a while
      if (e.ai && e.ai.retired && v < 3) { e.recT += dt; if (e.recT > (this.sc && this.sc.cause === e ? 28 : 22)) { e.ai.out = true; e.out = true; } }
    }
    if (ctl.flagsOn) this.stewards(dt, t, ctl);
    // safety car: a car stopped in a dangerous place, with at least two laps to go
    if (ctl.scOn && !this.sc && !this.restart && ctl.lapsLeftLeader >= 2 && t > 20) {
      for (const e of this.entries) {
        if (e.out || e.car.pitSide || e.stopT < 6) continue;
        const c = e.car, i = c.trackI < 0 ? 0 : c.trackI;
        const onTrack = c.d > -T.wl[i] - 0.5 && c.d < T.wr[i] + 0.5;
        const room = c.d > 0 ? T.wallR[i] - c.d : T.wallL[i] + c.d; // distance to the barrier
        // a car stopped on the racing surface, or a retired car left against the barrier (not one waiting to rejoin)
        if ((onTrack && e.stopT > 8) || (e.ai && e.ai.retired && (onTrack || room < 3.5))) { this.log.push(`stop ${e.name} s${c.s.toFixed(0)} d${c.d.toFixed(1)} t${t.toFixed(0)} v${c.speed.toFixed(1)}`); this.deploy(e, ctl); break; }
      }
    }
    if (this.sc) this.updateSC(dt, t, ctl);
    if (this.restart) {
      this.restart.t += dt;
      const lead = ctl.order.find((e) => !e.out && !e.finished());
      if (lead && lead.restartOk && !this.restart.green) { this.restart.green = true; this.greenT = 4; this.ctx.flash('GREEN FLAG', 'Racing resumes', 2.2); }
      if (this.entries.every((e) => e.restartOk || e.out || e.finished()) || this.restart.t > 120) this.restart = null;
    }
    if (this.greenT > 0) this.greenT -= dt;
    // AI drivers: flags
    const scOut = !!this.sc;
    for (const e of this.entries) {
      if (!e.ai) continue;
      const F = e.ai.flag;
      let noPass = scOut || (this.restart && !e.restartOk), paceK = 1, blue = false;
      if (scOut) paceK = 0.8;
      if (this.restart && !e.restartOk && ctl.order[0] === e) paceK = e.car.s > L - 260 ? 1 : 0.72; // the leader controls the pace, then goes
      for (const z of this.zones) {
        if (z.e === e) continue;
        const ds = wrapDs(z.s - e.car.s, L);
        if (ds > -60 && ds < 300) noPass = true;
        if (ds > -40 && ds < 160) paceK = Math.min(paceK, z.dbl ? 0.84 : 0.93);
      }
      // blue flag: a car more than half a lap ahead in the race is close behind
      if (!scOut) for (const o of this.entries) {
        if (o === e || o.out || o.car.pitSide) continue;
        const ds = wrapDs(e.car.s - o.car.s, L);
        if (ds > 0 && ds < 100 && o.prog() > e.prog() + L * 0.5) { blue = true; break; }
      }
      F.noPass = noPass; F.paceK = paceK; F.blue = blue; F.cap = Infinity;
    }
    // the player's flag
    let flag = '';
    if (P && !P.finished()) {
      if (this.sc) flag = this.sc.phase === 'in' ? 'scin' : 'sc';
      else {
        for (const z of this.zones) {
          if (z.e === P) continue;
          const ds = wrapDs(z.s - P.car.s, L);
          if (ds > -40 && ds < 350) { flag = z.dbl ? 'dyellow' : (flag || 'yellow'); }
        }
        if (!flag) for (const o of this.entries) {
          if (o === P || o.out || o.car.pitSide) continue;
          const ds = wrapDs(P.car.s - o.car.s, L);
          if (ds > 0 && ds < 120 && o.prog() > P.prog() + L * 0.5) { flag = 'blue'; break; }
        }
        if (!flag && this.greenT > 0) flag = 'green';
      }
      this.playerRules(dt, P, ctl, flag);
    }
    this.flag = flag;
  }

  // ---- the stewards: contact is looked at for a few seconds, then judged by whose nose it was and what it cost ----
  stewards(dt, t, ctl) {
    const { T } = this.ctx, order = ctl.order, find = (c) => this.entries.find((e) => e.car === c);
    for (const e of this.entries) {
      const b = e.car.bump; if (!b) continue; e.car.bump = null;
      const v = find(b.o); if (!v || e.out || v.out || e.car.pitSide || v.car.pitSide || e.finished() || v.finished() || (v.ai && v.ai.retired) || (e.ai && e.ai.retired)) continue;
      const open = this.cases.find((c) => (c.e === e && c.v === v) || (c.e === v && c.v === e)); if (open) { open.hit = Math.max(open.hit, b.v); continue; }
      if (this.cases.some((c) => c.v === e && c.t > 1.2)) continue; // was pushed into it
      this.cases.push({ e, v, hit: b.v, nose: b.nose, t: 5, pos: order.indexOf(v), low: 1, spun: false, vi: T ? v.car.speed : 0, first: t < 25 });
      if ((e.me || v.me) && b.v > 3) this.ctx.toast(`CONTACT ${e.code} / ${v.code} · NOTED`, 'y');
    }
    for (const c of this.cases) {
      c.t -= dt; if (c.done) continue; const k = c.v.car;
      if (Math.abs(Math.atan2(k.vy, Math.max(1, Math.abs(k.vx)))) > 0.55 && k.speed > 4 || k.speed < 5) c.spun = true;
      if (c.t > 0) continue; c.done = true; c.t = 6; // (kept a while, so the same incident is not opened again)
      const lost = order.indexOf(c.v) - c.pos, fault = c.nose > 0.75, harm = c.spun ? 2 : lost >= 2 && c.hit > 3.5 ? 1 : 0;
      const pen = !fault || !harm ? 0 : harm === 2 && !c.first && c.hit > 3 ? 10 : 5;
      if (!pen || (c.first && harm < 2)) { if ((c.e.me || c.v.me) && c.hit > 3) this.ctx.toast(`${c.e.code} / ${c.v.code} · ${fault ? 'NO FURTHER ACTION' : 'RACING INCIDENT'}`); continue; }
      this.log.push(`pen ${c.e.name} ${pen} for ${c.v.name} hit${c.hit.toFixed(1)}`);
      if (c.e.me) { ctl.penalty(pen); this.ctx.flash(`${pen} SECOND PENALTY`, `Causing a collision with ${c.v.name}`, 3); }
      else { c.e.ai.penalty += pen; this.ctx.toast(`${c.e.code} · ${pen} S PENALTY · COLLISION WITH ${c.v.code}`, 'y'); }
      if (this.ctx.onPenalty) this.ctx.onPenalty(c.e, pen, c.v);
    }
    if (this.cases.length) this.cases = this.cases.filter((c) => c.t > 0);
  }

  // no overtaking under yellow flags or the safety car: give the place back or take a 5 s penalty
  playerRules(dt, P, ctl, flag) {
    const restricted = flag === 'sc' || flag === 'scin' || flag === 'yellow' || flag === 'dyellow' || (this.restart && !P.restartOk);
    for (const o of this.entries) {
      if (o === P || o.out) continue;
      const ahead = o.prog() > P.prog();
      const was = this.prevAhead.get(o);
      const racing = o.car.speed > 12 && !o.car.pitSide && !(o.ai && o.ai.retired) && !o.finished();
      if (was && !ahead && restricted && racing && !this.giveBack && !P.car.pitSide) {
        this.giveBack = { o, t: 12, why: flag === 'sc' || flag === 'scin' || this.restart ? 'Overtaking under the safety car' : 'Overtaking under yellow flags' };
        this.ctx.flash('GIVE THE PLACE BACK', this.giveBack.why, 2.6);
      }
      this.prevAhead.set(o, ahead);
    }
    const g = this.giveBack;
    if (g) {
      g.t -= dt;
      if (g.o.prog() > P.prog() || g.o.out || g.o.car.pitSide || (g.o.ai && g.o.ai.retired)) { this.giveBack = null; this.ctx.flash('POSITION RETURNED', '', 1.4); }
      else if (g.t <= 0) { this.giveBack = null; ctl.penalty(5); this.ctx.flash('5 SECOND PENALTY', g.why, 3); }
    }
  }

  // ---- safety car ----
  deploy(cause, ctl) {
    const { T, vp } = this.ctx, L = T.L;
    const lead = ctl.order.find((e) => !e.out && !e.finished() && !e.car.pitSide) || cause;
    let s = lead.car.s + 320;
    for (let k = 0; k < 30; k++) {
      const clear = ctl.cars.every((c) => c.pitSide || Math.abs(wrapDs(c.s - s, L)) > 70);
      const near = Math.abs(wrapDs(s - cause.car.s, L)) > 120;
      const inPitZone = wrapDs(s - this.ctx.PIT.s0, L) > -250 && wrapDs(s - this.ctx.PIT.s0, L) < 650;
      if (clear && near && !inPitZone) break;
      s += 60;
    }
    s = ((s % L) + L) % L;
    const ai = new AICar(T, vp, { s, d: sample(T, s).drl, skill: 0.95, name: 'Safety Car', color: '#eeeeee', number: 'SC' });
    ai.place(s, sample(T, s).drl, 38); ai.lap = 1; ai.react = 0;
    ai.flag = { noPass: false, paceK: 0.66, cap: 47, blue: false };
    ai.car.resetTyres(85);
    if (this.ctx.weather) { const W = this.ctx.weather(); ai.car.weather = W; ai.car.compound = W.bestFor('slick'); }
    const mesh = this.ctx.makeSC();
    this.sc = { ai, mesh, phase: 'out', t: 0, clearT: 0, cause };
    this.restart = null; this.log.push(`SC ${cause.name} t${ctl.t || ''}`);
    this.scCount++;
    for (const e of this.entries) e.restartOk = false;
    this.ctx.flash('SAFETY CAR', 'Deployed: no overtaking, close up to the car ahead', 3.2);
  }
  updateSC(dt, t, ctl) {
    const sc = this.sc, L = this.ctx.T.L, PIT = this.ctx.PIT, c = sc.ai.car;
    sc.t += dt;
    const cleared = sc.cause.out || (sc.cause.stopT === 0 && sc.cause.incT <= 0);
    sc.clearT = cleared ? sc.clearT + dt : 0;
    const lead = ctl.order.find((e) => !e.out && !e.finished() && !e.car.pitSide);
    const leadGap = lead ? wrapDs(c.s - lead.car.s, L) : 999;
    sc.leadGap = leadGap; sc.lead = lead && lead.name;
    // the safety car backs off until the leader has caught it (a slow leader, or one coming out of the pits)
    sc.ai.flag.cap = leadGap > 110 && leadGap < L / 2 ? Math.max(16, 47 - (leadGap - 110) * 0.12) : 47;
    if (sc.phase === 'out' && sc.clearT > 12 && sc.t > 55 && leadGap > 0 && leadGap < 140 && c.s > 1200 && c.s < 4600) {
      sc.phase = 'in'; this.ctx.flash('SAFETY CAR IN THIS LAP', 'Overtaking after the line', 3);
    }
    if (sc.phase === 'in') {
      const u = wrapDs(c.s - PIT.s0, L);
      if (u > -220 && u < 0) { sc.ai.wantPit = true; sc.ai.box = PIT.boxes[11]; sc.ai.pitPlan = { tyres: false, fuel: 0, repair: false }; }
      if (sc.ai.pitSt && (sc.ai.pitSt.phase === 'service' || PIT.uCar(c) > PIT.uLine + 40)) this.endSC();
    }
    if (sc.t > 420) this.endSC();
  }
  endSC() {
    const sc = this.sc; if (!sc) return;
    this.ctx.removeSC(sc.mesh);
    this.sc = null; this.restart = { t: 0, green: false };
  }

  // ---- timing tower ----
  tower(el, order, opt) {
    // opt: { lap, laps, maxRows }
    if (!el.firstChild || el.childElementCount !== order.length + 1) {
      el.innerHTML = '<div class="th"></div>' + order.map(() => '<div class="tw"><b></b><i></i><span></span><em></em></div>').join('');
    }
    const L = this.ctx.T.L, rows = el.children;
    rows[0].textContent = this.sc ? (this.sc.phase === 'in' ? 'SC IN THIS LAP' : 'SAFETY CAR') : opt.clock || `LAP ${Math.max(1, Math.min(opt.laps, opt.lap))}/${opt.laps}`;
    rows[0].className = 'th' + (this.sc ? ' sc' : '');
    const meIdx = order.findIndex((e) => e.me);
    const lead = order[0];
    for (let k = 0; k < order.length; k++) {
      const e = order[k], r = rows[k + 1];
      // everyone if they fit; else the top rows when you are near the front, or the leader and the cars around you
      const M = opt.maxRows, lo = Math.min(meIdx - Math.floor((M - 2) / 2), order.length - (M - 1));
      const show = order.length <= M || (meIdx < M - 1 ? k < M : k === 0 || (k >= lo && k < lo + M - 1));
      r.hidden = !show;
      if (!show) continue;
      let val;
      if (e.out || (e.ai && e.ai.retired)) val = 'OUT';
      else if (e.car.pitSide) val = 'PIT';
      else if (k === 0) val = e.finished() ? 'FIN' : 'Leader';
      else {
        const down = Math.floor((lead.prog() - e.prog()) / L);
        if (down >= 1 && !lead.finished()) val = `+${down} LAP`;
        else if (e.finished() && lead.finished()) val = '+' + Math.max(0, e.finishTime() - lead.finishTime()).toFixed(3);
        else if (e.tm.bucket < 0 || order[k - 1].tm.bucket < 0) val = '–';
        else val = '+' + Math.max(0, e.tm.gap - order[k - 1].tm.gap).toFixed(3);
      }
      const ch = r.children;
      ch[0].textContent = String(k + 1);
      ch[1].style.background = e.color;
      ch[2].textContent = e.code; if (e.cls) r.dataset.c = e.cls; else delete r.dataset.c;
      ch[3].textContent = val;
      const cls = 'tw' + (e.me ? ' me' : '') + (this.sb.lapBy === e ? ' fl' : '') + (val === 'OUT' ? ' out' : '');
      if (r.className !== cls) r.className = cls;
    }
  }
}
