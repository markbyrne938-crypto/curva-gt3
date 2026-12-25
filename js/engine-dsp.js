// Physically motivated engine sound: a 4-stroke cross-plane V8. Each firing event sends a pressure
// pulse down its bank's exhaust; each bank is a tuned pipe (comb resonance) plus the muffler's formant
// bodies, then mild saturation. Cross-plane firing is uneven per bank, which gives the burble.
// Also: induction roar, ignition-cut limiter, overrun crackle, straight-cut gearbox whine.
// Pure DSP (no Web Audio objects) so it runs in an AudioWorklet or, as a fallback, on the main thread.

// The other layouts use the same model with their own firing order, pipe lengths and exhaust bodies.
// firing order 1-8-4-3-6-5-7-2, cylinders 1,3,5,7 on bank A: bank of each of the 8 slots per cycle
const BANK = [0, 1, 1, 0, 1, 0, 0, 1];
// bank: which exhaust each firing slot of the 720-degree cycle feeds; pipe: resonance (Hz) per bank;
// f: exhaust body formants [Hz per bank, Q, level]; gap: slot spacing unevenness; vol: loudness match
export const KINDS = {
  v8: { bank: BANK, pipe: [94, 101], f: [[160, 172, 1.1, 2.2], [520, 560, 1.8, 1.3], [1400, 1400, 2.4, 1]], fb: 0.4, len: 1, dir: 0.25, intake: 0.5, gap: 0, pop: 1, hdr: 3.2, rough: 0.26, vol: 1 },
  // even-firing V10: two five-cylinder banks, short pipes, a hard-edged howl
  v10: { bank: [0, 1, 0, 1, 0, 1, 0, 1, 0, 1], pipe: [148, 156], f: [[235, 250, 1.0, 1.7], [820, 880, 1.6, 1.7], [2300, 2450, 2.0, 2.3]], fb: 0.46, len: 0.72, dir: 0.32, intake: 0.6, gap: 0.03, pop: 0.8, hdr: 3.6, rough: 0.14, vol: 0.72 },
  // flat-six: three cylinders a side, a rasping, metallic note with a strong induction bark
  f6: { bank: [0, 1, 0, 1, 0, 1], pipe: [172, 178], f: [[260, 268, 1.2, 1.6], [980, 1020, 2.2, 1.9], [2700, 2850, 2.6, 1.6]], fb: 0.5, len: 0.8, dir: 0.3, intake: 0.95, gap: 0.015, pop: 0.7, hdr: 3.9, rough: 0.20, vol: 0.74 },
  // turbo V6: the turbines smother the exhaust: deep and breathy, with compressor whistle and dump valve
  v6t: { bank: [0, 1, 0, 1, 0, 1], pipe: [84, 88], f: [[150, 158, 1.0, 2.6], [430, 455, 1.4, 1.2], [1150, 1150, 1.8, 0.5]], fb: 0.36, len: 1.35, dir: 0.14, intake: 0.35, gap: 0.05, pop: 1.3, turbo: 1, hdr: 3.0, rough: 0.22, vol: 0.9 },
};

class Biquad {
  constructor() { this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0; this.z1 = 0; this.z2 = 0; }
  bandpass(sr, f, q) {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al;
    this.b0 = al / a0; this.b1 = 0; this.b2 = -al / a0; this.a1 = -2 * Math.cos(w) / a0; this.a2 = (1 - al) / a0;
  }
  lowpass(sr, f, q) {
    const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al;
    this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = (1 - c) / 2 / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0;
  }
  run(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
}

export class EngineVoice {
  constructor(sr, seed = 1, detail = true) {
    this.sr = sr; this.detail = detail;
    this.s = seed >>> 0 || 1;
    // targets (set from the game) and smoothed values
    this.p = { rpm: 900, load: 0, gain: 0, pan: 0, lp: 18000, cut: 0, shift: 0, whineHz: 0, whine: 0, crackle: 1 };
    this.rpm = 900; this.load = 0; this.gain = 0; this.pan = 0; this.lpS = 0; this.lpY = [0, 0];
    this.phase = 0; this.lastSlot = -1; this.jit = 1;
    this.ws = 0; // whine phase
    this.boost = 0; this.dump = 0; this.dumpF = new Biquad(); this.dumpF.bandpass(sr, 2600, 0.9); this.ts = 0;
    this.configure('v8');
    this.intake = new Biquad(); this.intakeF = 0;
    this.dcX = [0, 0]; this.dcY = [0, 0];
    this.shiftT = 1e9; this.blip = 0; this.burst = 0; this.thF = new Biquad(); this.thF.lowpass(sr, 130, 1.2);
  }
  configure(kind) {
    const K = this.K = KINDS[kind] || KINDS.v8, sr = this.sr; this.kind = kind; this.lastSlot = -1;
    this.banks = [0, 1].map((b) => {
      const D = Math.round(sr / K.pipe[b]); // exhaust pipe length
      const f = K.f.map((q) => { const x = new Biquad(); x.bandpass(sr, q[b], q[2]); return x; });
      const H = Math.max(8, Math.round(sr / (K.pipe[b] * K.hdr))); // the header primaries: a short pipe that inverts the wave at its open end
      return { hb: new Float32Array(H + 1), hi: 0, H, hd: 0, buf: new Float32Array(D + 2), D, i: 0, damp: 0, f, pt: 1e9, pA: 0, pL: 1, pop: 0, popT: 1e9, popA: 0, y: 0 };
    });
    // no two cylinders are alike: small fixed differences in strength and timing give the half-order growl
    let q = 97 + K.bank.length * 31; const R = () => (q = (q * 16807) % 2147483647) / 2147483647; this.trim = K.bank.map(() => 1 + (R() - 0.5) * K.rough); this.late = K.bank.map(() => (R() - 0.5) * 0.05 * K.rough / 0.2);
  }
  rnd() { this.s = (this.s * 1664525 + 1013904223) >>> 0; return this.s / 4294967296; }
  set(p) { const was = this.p.shift; Object.assign(this.p, p); if (p.shift > 0 && !was && this.detail) this.shiftT = 0; if (p.blip) { this.blip = 1; this.p.blip = 0; } if (p.kind && p.kind !== this.kind) this.configure(p.kind); }

  fire(slot) {
    const p = this.p, K = this.K, b = this.banks[K.bank[slot]], r = this.rnd();
    let ign = 1;
    if (p.shift > 0) ign = 0;
    else if (p.cut > 0) ign = r < 0.6 ? 0 : 1; // the limiter cuts sparks: a ragged, bouncing note
    const load = Math.max(this.load, this.blip * 0.75);
    const amp = ign * (0.1 + 0.9 * Math.pow(load, 0.75)) * (0.94 + 0.12 * this.rnd()) * this.trim[slot] * (this.rpm < 2200 && this.detail ? 0.8 + 0.4 * this.rnd() : 1);
    b.pt = 0; b.pA = amp + 0.04; // even an idle/overrun stroke moves some gas
    b.pL = K.len * this.sr * (0.0008 + 0.0034 * Math.max(0, 1 - this.rpm / 9500));
    // unburnt fuel igniting in the hot exhaust: overrun crackle, and pops on cuts
    if (p.crackle && this.rpm > 3200 && (ign === 0 || load < 0.06)) {
      // (volleys of crackle: one ignition heats the pipe and makes the next more likely)
      const prob = ign === 0 ? (p.shift > 0 ? 0.3 : 0.12) : (0.02 + 0.5 * this.burst) * Math.min(1, (this.rpm - 3200) / 3000);
      if (this.rnd() < prob * K.pop) { b.popT = 0; b.popA = (0.3 + this.rnd() * 0.9) * (0.7 + 0.5 * this.burst); this.burst = Math.min(1, this.burst + 0.45); } else this.burst *= 0.86;
    }
  }

  // render n samples, adding into L and R
  process(L, R, n) {
    const p = this.p, sr = this.sr, B = this.banks, K = this.K, NS = K.bank.length;
    const kr = 1 - Math.exp(-1 / (0.012 * sr)), kl = 1 - Math.exp(-1 / (0.02 * sr)), kg = 1 - Math.exp(-1 / (0.03 * sr));
    // per-block filter updates
    this.intakeF += ((700 + this.rpm * 0.32) - this.intakeF) * 0.2;
    this.intake.bandpass(sr, this.intakeF, 1.4);
    const lpT = Math.min(0.999, Math.max(0.02, 1 - Math.exp(-2 * Math.PI * p.lp / sr)));
    const panL = Math.cos((p.pan + 1) * Math.PI / 4), panR = Math.sin((p.pan + 1) * Math.PI / 4);
    for (let i = 0; i < n; i++) {
      this.rpm += (p.rpm - this.rpm) * kr;
      this.load += (p.load - this.load) * kl;
      this.gain += (p.gain - this.gain) * kg;
      this.lpS += (lpT - this.lpS) * kg;
      // crank: one 720-degree cycle holds 8 firing slots
      this.phase += this.rpm / 120 / sr * this.jit;
      if (this.phase >= 1) { this.phase -= 1; this.jit = 0.996 + 0.008 * this.rnd(); }
      const ph = this.phase * NS + (K.gap ? K.gap * (Math.floor(this.phase * NS) & 1) : 0) + this.late[Math.floor(this.phase * NS) % NS], slot = Math.max(0, Math.min(NS - 1, Math.floor(ph)));
      if (slot !== this.lastSlot) { this.lastSlot = slot; this.fire(slot); }
      let outA = 0, outB = 0;
      for (let k = 0; k < 2; k++) {
        const b = B[k];
        let x = 0;
        if (b.pt < b.pL * 2.2) { const u = b.pt / b.pL; x = u < 0.22 ? b.pA * Math.sin(u * 7.14) : u < 1 ? b.pA * (0.42 + 0.58 * Math.exp(-(u - 0.22) * 6)) * (1 - (u - 0.22) / 0.78) : -b.pA * 0.2 * Math.sin((u - 1) / 1.2 * Math.PI); } // blowdown, the piston pushing out the rest, then suction
        if (b.pt < b.pL * 4) x += b.pA * 0.22 * (this.rnd() * 2 - 1) * Math.exp(-b.pt / (b.pL * 0.8));
        b.pt++;
        if (b.popT < sr * 0.03) {
          const e = Math.exp(-b.popT / (0.0045 * sr));
          x += b.popA * e * ((this.rnd() * 2 - 1) * 0.9 + Math.sin(b.popT * 2 * Math.PI * 95 / sr) * 0.7);
          b.popT++;
        }
        // tuned pipe: comb with damped feedback
        const j = (b.i + b.buf.length - b.D) % b.buf.length;
        b.damp += (b.buf[j] - b.damp) * 0.45;
        const hj = b.hb[b.hi]; b.hd += (hj - b.hd) * 0.6; const xh = x - 0.42 * b.hd; b.hb[b.hi] = xh; b.hi = (b.hi + 1) % b.H;
        const y = xh + K.fb * b.damp;
        b.buf[b.i] = y; b.i = (b.i + 1) % b.buf.length;
        // muffler bodies + direct
        const body = b.f[0].run(y) * K.f[0][3] + b.f[1].run(y) * K.f[1][3] + b.f[2].run(y) * K.f[2][3] * (0.4 + 0.6 * this.load) + y * K.dir;
        const drive = 1.2 + 2.4 * this.load, bias = 0.18 * this.load; // full load drives the note into a rasp
        const s = (Math.tanh(body * drive + bias) - Math.tanh(bias)) / Math.tanh(drive);
        if (k === 0) outA = s; else outB = s;
      }
      let mono = 0;
      if (this.blip > 0.01) this.blip *= 1 - 1 / (0.07 * sr); else this.blip = 0;
      if (this.detail) {
        // the shift itself: dog rings engaging (a hard metallic knock) and the driveline taking up the torque
        if (this.shiftT < 0.12 * sr) {
          const q = this.shiftT / sr, n = this.rnd() * 2 - 1; this.shiftT++;
          mono += (n * 0.5 + Math.sin(q * 6.2832 * 1180) * 0.35 + Math.sin(q * 6.2832 * 2310) * 0.2) * Math.exp(-q / 0.006) * 0.55 + this.thF.run(n) * Math.exp(-q / 0.03) * 2.2 + Math.sin(q * 6.2832 * 62) * Math.exp(-q / 0.035) * 0.45;
        }
        // induction roar, rising with throttle and revs, pulsed by the firing
        const env = 0.35 + 0.65 * Math.abs(outA + outB);
        mono += this.intake.run(this.rnd() * 2 - 1) * this.load * (this.rpm / 8500) * K.intake * env;
        if (K.turbo) {
          // spool follows the throttle; lifting off dumps the boost with a hiss
          const bt = this.load * Math.min(1, Math.max(0, (this.rpm - 1500) / 3000));
          if (this.boost > 0.45 && this.load < 0.2 && this.dump < 0.01) this.dump = this.boost;
          this.boost += (bt - this.boost) * (bt > this.boost ? 1 / (0.28 * sr) : 1 / (0.12 * sr));
          this.ts += (2400 + 5200 * this.boost) / sr; if (this.ts > 1) this.ts -= 1;
          mono += Math.sin(this.ts * 2 * Math.PI) * this.boost * this.boost * 0.05;
          if (this.dump > 0.001) { this.dump *= 1 - 1 / (0.09 * sr); mono += this.dumpF.run(this.rnd() * 2 - 1) * this.dump * 0.9; }
        }
        // straight-cut gears: whine at the gear-mesh frequency, loudest off throttle
        if (p.whine > 0 && p.whineHz > 20) {
          this.ws += p.whineHz / sr; if (this.ws > 1) this.ws -= 1;
          mono += Math.sin(this.ws * 2 * Math.PI) * p.whine * (0.55 + 0.45 * (1 - this.load)) * 0.09;
        }
      }
      let l = ((outA * 0.64 + outB * 0.36) * 0.5 + mono) * K.vol, r = ((outA * 0.36 + outB * 0.64) * 0.5 + mono) * K.vol;
      // distance: air absorbs the highs
      this.lpY[0] += (l - this.lpY[0]) * this.lpS; this.lpY[1] += (r - this.lpY[1]) * this.lpS;
      l = this.lpY[0]; r = this.lpY[1];
      // DC blocker
      const yl = l - this.dcX[0] + 0.995 * this.dcY[0]; this.dcX[0] = l; this.dcY[0] = yl;
      const yr = r - this.dcX[1] + 0.995 * this.dcY[1]; this.dcX[1] = r; this.dcY[1] = yr;
      L[i] += yl * this.gain * panL * 1.41;
      R[i] += yr * this.gain * panR * 1.41;
    }
  }
}
