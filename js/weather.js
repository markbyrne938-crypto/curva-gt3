// Weather: rain, the water film on the track and how it dries.
// The film is kept in 10 m cells along the lap, separately for the racing line (where the
// tyres of the field squeeze the water out and the rubbered surface drains first) and for
// the rest of the road. Values are 0 (dry) .. 1 (standing water): ~0.1 damp, ~0.35 wet,
// above ~0.6 water stands in the ruts and tyres can aquaplane.
const CELL = 10;

// grip of a compound on a film w (fraction of its dry-asphalt grip)
export function compoundGrip(comp, w) {
  if (comp === 'wet') return 0.885 - 0.14 * Math.min(1, w / 0.8);
  return 1 - 0.62 * Math.pow(Math.min(1, w / 0.6), 0.9);
}
// on painted kerbs and lines water is worse
export function surfaceWet(surf, w) {
  if (surf === 'kerb') return 1 - 0.32 * Math.min(1, w / 0.4);
  if (surf === 'grass') return 1 - 0.3 * Math.min(1, w / 0.4);
  return 1;
}
// aquaplaning: above a speed set by the depth of standing water the tyre rides up on it
export function aquaplane(comp, w, v) {
  const a = Math.max(0, (w - 0.55) / 0.45);
  if (a <= 0) return 1;
  const vth = (comp === 'wet' ? 80 : 56) - 22 * a;
  return 1 - 0.7 * a * Math.min(1, Math.max(0, (v - vth) / 22));
}

// a small seeded generator so a "changeable" day is the same for every session of a weekend
export function rng(seed) {
  // mix the seed (murmur3 finaliser) so that nearby seeds, such as consecutive dates, start far apart
  let s = seed >>> 0; s ^= s >>> 16; s = Math.imul(s, 0x85ebca6b); s ^= s >>> 13; s = Math.imul(s, 0xc2b2ae35); s ^= s >>> 16; s = s || 1;
  const next = () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
  for (let k = 0; k < 4; k++) next();
  return next;
}

export const WEATHER = {
  dry: 'Dry',
  overcast: 'Overcast',
  wet: 'Rain',
  drying: 'Drying',
  changeable: 'Changeable',
  local: 'Local showers',
};

export class Weather {
  constructor(T, mode = 'dry', seed = 1) {
    this.T = T; this.mode = mode;
    this.M = Math.ceil(T.L / CELL);
    this.line = new Float32Array(this.M); this.off = new Float32Array(this.M);
    this.time = 0; this.dirty = true;
    const R = rng(seed * 7919 + 13);
    // rain: intensity 0..1 now; clouds 0..1 (light, colour of the sky)
    let rain = 0, w0 = 0, wl = 0, cloud = 0.12;
    this.plan = null;
    if (mode === 'overcast') cloud = 0.8;
    else if (mode === 'wet') { rain = 0.45 + 0.35 * R(); w0 = 0.3 + 0.21 * rain / 0.8 + 0.05; wl = w0 * 0.85; cloud = 1; }
    else if (mode === 'drying') { rain = 0; w0 = 0.42; wl = 0.24; cloud = 0.65; }
    else if (mode === 'changeable') {
      // a shower arrives after a few minutes, rains for a while, then passes
      cloud = 0.55;
      const t0 = 150 + R() * 300, dur = 240 + R() * 420, peak = 0.35 + 0.55 * R();
      this.plan = { t0, t1: t0 + dur, peak };
    }
    else if (mode === 'local') {
      // showers cross the circuit on the wind: one end of the lap can be soaked while the other stays dry
      cloud = 0.7;
      const x = T.x, y = T.y; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (let i = 0; i < T.N; i++) { x0 = Math.min(x0, x[i]); x1 = Math.max(x1, x[i]); y0 = Math.min(y0, y[i]); y1 = Math.max(y1, y[i]); }
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = Math.hypot(x1 - x0, y1 - y0) / 2, R0 = Math.max(430, half * 0.42), an = R() * 6.283, ux = Math.cos(an), uy = Math.sin(an);
      // each shower: { p: seconds until it is overhead, off: sideways offset, r, peak }, moving at v m/s along (ux, uy)
      this.cells = []; let t = 60 + R() * 60; const v = 5 + 3 * R();
      for (let k = 0; k < 14; k++) { const r = R0 * (0.8 + 0.5 * R()); this.cells.push({ t, off: (R() - 0.5) * half * 1.1, r, peak: 0.5 + 0.45 * R() }); t += (2 * r + half * (0.5 + 1.2 * R())) / v; }
      this.front = { cx, cy, ux, uy, v };
      this.loc = new Float32Array(this.M);
      rain = 0;
    }
    this.rain = rain; this.rainTarget = rain; this.cloud = cloud;
    this.line.fill(wl); this.off.fill(w0);
    // a little texture along the lap: the drainage of the real road varies (camber, dips)
    this.drain = new Float32Array(this.M);
    for (let c = 0; c < this.M; c++) this.drain[c] = 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(c * 0.37 + seed) * Math.sin(c * 0.11 + 2));
    if (w0 > 0) for (let c = 0; c < this.M; c++) { this.off[c] = Math.min(1, w0 * (1.25 - 0.25 * this.drain[c])); this.line[c] = Math.min(this.off[c], wl * (1.2 - 0.2 * this.drain[c])); }
    this.amb = 24; // set from the time of day
    this.wind = [0.8, 0.3];
  }
  get wetness() { let s = 0; for (let c = 0; c < this.M; c++) s += this.off[c]; return s / this.M; }
  get lineWet() { let s = 0; for (let c = 0; c < this.M; c++) s += this.line[c]; return s / this.M; }
  get anyWater() { return this.rain > 0.01 || this.wetness > 0.01; }
  // rain falling at a world position (local showers have soft edges)
  rainXY(x, y) {
    if (!this.cells) return this.rain;
    const F = this.front, dx = x - F.cx, dy = y - F.cy, a = dx * F.ux + dy * F.uy, b = -dx * F.uy + dy * F.ux; let r = 0;
    for (const c of this.cells) {
      const q = Math.hypot(a - (this.time - c.t) * F.v, b - c.off) / c.r;
      if (q < 1) r = Math.max(r, c.peak * Math.min(1, (1 - q) * 2.6));
    }
    return r;
  }
  // rain on the lap at distance s
  rainAt(s) { return this.loc ? this.loc[Math.floor((((s % this.T.L) + this.T.L) % this.T.L) / CELL) % this.M] : this.rain; }

  // film under a point of the road (s along the lap, d across it; drl = racing-line offset there)
  at(s, d, drl) {
    if (!this.anyWater) return 0;
    const L = this.T.L, M = this.M;
    let x = (((s % L) + L) % L) / CELL - 0.5;
    const c0 = Math.floor(x), f = x - c0, a = (c0 + M) % M, b = (c0 + 1) % M;
    const wl = this.line[a] + (this.line[b] - this.line[a]) * f, wo = this.off[a] + (this.off[b] - this.off[a]) * f;
    const k = Math.min(1, Math.max(0, (Math.abs(d - drl) - 0.9) / 1.6));
    return wl + (wo - wl) * k * k * (3 - 2 * k);
  }

  update(dt, cars) {
    this.time += dt;
    const p = this.plan;
    if (p) {
      const t = this.time;
      this.rainTarget = t < p.t0 ? 0 : t < p.t1 ? p.peak * (0.75 + 0.25 * Math.sin((t - p.t0) * 0.02)) : 0;
      const pre = t < p.t0 ? Math.min(1, Math.max(0, (t - (p.t0 - 120)) / 120)) : t < p.t1 ? 1 : Math.max(0, 1 - (t - p.t1) / 240);
      this.cloud = 0.45 + 0.55 * pre;
    } else if (this.mode === 'drying') this.cloud = Math.max(0.3, this.cloud - dt * 0.0006);
    if (this.cells) {
      this.locT = (this.locT || 0) - dt;
      if (this.locT <= 0) {
        this.locT = 0.5; const T = this.T; let m = 0;
        for (let c = 0; c < this.M; c++) { const i = Math.min(T.N - 1, Math.floor((c + 0.5) * CELL / T.ds)), r = this.rainXY(T.x[i], T.y[i]); this.loc[c] = r; m += r; }
        this.rain = m / this.M; this.rainTarget = this.rain;
      }
      this.cloud = 0.55 + 0.4 * Math.min(1, this.rain * 3);
    } else {
      this.rain += (this.rainTarget - this.rain) * Math.min(1, dt / 25);
      if (this.rain < 0.002 && this.rainTarget === 0) this.rain = 0;
    }
    if (!this.anyWater) return;
    // rain wets the road; standing water runs off; the rest evaporates (faster in sun and warmth)
    const add0 = this.rain * 0.0085 * dt;
    const evap = (0.00028 + 0.0009 * (1 - this.cloud)) * (0.6 + 0.4 * Math.max(0, this.amb - 8) / 16) * dt;
    for (let c = 0; c < this.M; c++) {
      const dr = this.drain[c], add = this.loc ? this.loc[c] * 0.0085 * dt : add0;
      for (const A of [this.line, this.off]) {
        let w = A[c] + add;
        if (w > 0.3) w -= (w - 0.3) * 0.04 * dr * dt; // run-off: deep water drains away to the edges
        w -= evap * dr * (A === this.line ? 1.25 : 1);
        A[c] = Math.min(1, Math.max(0, w));
      }
      if (this.line[c] > this.off[c]) this.line[c] = this.off[c];
    }
    // the field squeezes water off the line: every passing car clears a share of the film in its tracks
    const T = this.T;
    for (const c of cars) {
      if (!c || c.speed < 8 || c.trackI < 0) continue;
      const cell = Math.floor((((c.s % T.L) + T.L) % T.L) / CELL) % this.M;
      const passes = c.speed * dt / CELL; // fraction of this cell crossed this frame
      const onLine = Math.abs(c.d - T.drl[c.trackI]) < 1.9;
      const A = onLine ? this.line : null;
      const k = Math.min(0.5, (0.011 + 0.00012 * c.speed) * passes);
      if (A) A[cell] = Math.max(0, A[cell] * (1 - k) - 0.0008 * passes);
      else this.off[cell] = Math.max(0, this.off[cell] * (1 - k * 0.12));
    }
    this.dirty = true;
  }

  // condition words for the HUD and the pit wall
  describe(here = null, night = false) {
    const w = this.wetness, l = this.lineWet, r = here !== null ? this.rainAt(here) : this.rain;
    const sky = r > 0.6 ? 'Heavy rain' : r > 0.25 ? 'Rain' : r > 0.04 ? 'Light rain' : this.cloud > 0.7 ? 'Overcast' : this.cloud > 0.35 ? 'Cloudy' : night ? 'Clear' : 'Sunny';
    let track = w < 0.03 ? 'Dry' : l < 0.08 && w < 0.3 ? 'Dry line' : w < 0.15 ? 'Damp' : w < 0.55 ? 'Wet' : 'Standing water';
    if (this.cells && w >= 0.03) { let n = 0; for (let c = 0; c < this.M; c++) if (this.line[c] > 0.08) n++; const f = Math.round(n / this.M * 10) * 10; track = f < 10 ? 'Dry line' : f > 90 ? 'Wet all round' : `${f}% of the lap wet`; }
    return { sky, track };
  }
  // mean grip of a compound round the lap on the racing line; falling rain counts as the film it will soon leave
  lapGrip(comp) {
    let g = 0;
    for (let c = 0; c < this.M; c++) g += compoundGrip(comp, Math.max(this.line[c], (this.loc ? this.loc[c] : this.rain) * (this.loc ? 0.35 : 0.5)));
    return g / this.M;
  }
  // which tyre is quicker now, on the racing line (crossover ~0.12); with a margin before changing from cur
  bestFor(cur = 'slick') {
    if (!this.anyWater) return 'slick';
    const r = this.lapGrip('wet') / this.lapGrip('slick');
    if (cur === 'wet') return r < 0.97 ? 'slick' : 'wet';
    return r > 1.04 ? 'wet' : 'slick';
  }
}
