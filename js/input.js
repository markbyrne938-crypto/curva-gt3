// Touch (drag-steer or buttons), analog touch pedals, keyboard and gamepad input.
export class Input {
  constructor(root, signal) {
    const L = this.L = (el) => ({ addEventListener: (type, fn, o) => el.addEventListener(type, fn, Object.assign({}, typeof o === 'object' ? o : { capture: !!o }, { signal })) });
    this.root = root;
    this.mode = 'drag';      // 'drag' | 'buttons'
    this.sens = 80;          // px of drag for full lock
    this.half = 80;          // half width of the steering bar on screen, px
    this.fine = 0.5;         // share of the steering that is linear; the rest is cubic (finer near the middle)
    this.pedals = 'slide';   // 'slide' (from where the thumb lands) | 'height' (where on the pedal) | 'simple' (on/off)
    this.flip = false;       // left-handed: pedals on the left, steering on the right
    this.steer = 0; this.throttle = 0; this.brake = 0;
    this.keys = new Set();
    this.ptrs = new Map();   // pointerId -> {kind, x0, x, y}
    this.edges = { up: 0, down: 0, cam: 0, pause: 0, reset: 0, pit: 0 };
    this.usedTouch = false;
    this.el = {
      zone: root.querySelector('#steerZone'), knob: root.querySelector('#steerKnob'), bar: root.querySelector('#steerBar'), fill: root.querySelector('#steerFill'),
      gas: root.querySelector('#gas'), brk: root.querySelector('#brk'), left: root.querySelector('#btnL'), right: root.querySelector('#btnR'),
      gasFill: root.querySelector('#gas i'), brkFill: root.querySelector('#brk i'),
    };
    const pad = root.querySelector('#touch');
    this.pad = pad;
    const opt = { passive: false };
    L(pad).addEventListener('pointerdown', (e) => { this.down(e); this.tag(e); }, opt);
    L(pad).addEventListener('pointermove', (e) => this.move(e), opt);
    for (const t of ['pointerup', 'lostpointercapture']) L(pad).addEventListener(t, (e) => this.up(e), opt);
    // the phone itself took the touch away (a notification, call or system gesture), not the driver
    L(pad).addEventListener('pointercancel', (e) => { const had = this.ptrs.has(e.pointerId); this.up(e); if (had && this.onCut) this.onCut(); }, opt);
    // safety net: with no finger left on the glass nothing can still be held
    for (const t of ['touchend', 'touchcancel']) L(window).addEventListener(t, (e) => { if (!e.touches.length) for (const [id, p] of this.ptrs) if (p.touch) { this.ptrs.delete(id); this.barOff(); } }, { passive: true });
    L(window).addEventListener('keydown', (e) => {
      if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const k = e.key.toLowerCase();
      if (!this.keys.has(k)) {
        if (k === 'e' || k === 'shift') this.edges.up++;
        if (k === 'q' || k === 'control') this.edges.down++;
        if (k === 'c') this.edges.cam++;
        if (k === 'p' || k === 'escape') this.edges.pause++;
        if (k === 'r') this.edges.reset++;
        if (k === 'b') this.edges.pit++;
      }
      this.keys.add(k);
      if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    });
    L(window).addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    // (a banner can take the focus for a moment; fingers still on the glass keep driving)
    L(window).addEventListener('blur', () => { this.keys.clear(); for (const [id, p] of this.ptrs) if (!p.touch) this.ptrs.delete(id); });
    this.padPrev = {};
    // tilt steering: the phone is a wheel. The gravity vector in the plane of the screen gives the
    // wheel angle; a calibration sets the straight-ahead position and which way is right.
    this.smooth = 18;                       // analogue steering smoothing (1/s)
    this.tilt = { on: false, range: 28, zero: 0, sign: 1, ang: 0, last: 0, got: false };
    this._onMotion = (e) => {
      const g = e.accelerationIncludingGravity; if (!g || g.x === null) return;
      const a = ((screen.orientation && screen.orientation.angle) || window.orientation || 0) * Math.PI / 180;
      // device axes -> screen axes for the current orientation
      const sx = g.x * Math.cos(a) + g.y * Math.sin(a), sy = -g.x * Math.sin(a) + g.y * Math.cos(a);
      if (Math.hypot(sx, sy) < 2.5) return; // phone lying flat: no wheel angle
      this.tilt.ang = Math.atan2(sx, sy) * 180 / Math.PI; this.tilt.last = performance.now(); this.tilt.got = true;
    };
  }

  // Ask for motion data. Must start from a tap: iPhones ask the player for permission. Resolves to true once readings arrive, false where there are none.
  async enableTilt() {
    try {
      if (typeof DeviceMotionEvent === 'undefined') return false;
      const ask = typeof DeviceMotionEvent.requestPermission === 'function';
      if (ask && (await DeviceMotionEvent.requestPermission()) !== 'granted') return false;
    } catch (_) { return false; }
    window.removeEventListener('devicemotion', this._onMotion);
    this.L(window).addEventListener('devicemotion', this._onMotion);
    this.tilt.got = false;
    const t0 = performance.now(); let n = 0; // (count the waits too: while a circuit loads, time passes but no reading can get through)
    while (performance.now() - t0 < 1500 || n++ < 18) { if (this.tilt.got) return true; await new Promise((r) => setTimeout(r, 60)); }
    window.removeEventListener('devicemotion', this._onMotion);
    return false;
  }
  disableTilt() { window.removeEventListener('devicemotion', this._onMotion); this.tilt.on = false; }
  tiltDelta() { let d = this.tilt.ang - this.tilt.zero; d = ((d + 540) % 360) - 180; return d * this.tilt.sign; }
  tiltLive() { return this.tilt.got && performance.now() - this.tilt.last < 600; }

  shape(r) { const a = Math.abs(r); return Math.sign(r) * (this.fine * a + (1 - this.fine) * a * a * a); }
  barOff() { const b = this.el.bar; b.classList.remove('on'); b.style.left = b.style.top = ''; }
  // the bar sits just above the thumb, with its centre where the steering is straight ahead
  barAt(p) {
    const b = this.el.bar, W = window.innerWidth, h = this.half + 8;
    b.style.left = Math.max(h, Math.min(W - h, p.x0)) + 'px'; b.style.top = Math.max(window.innerHeight * 0.61, p.y0 - 62) + 'px'; b.classList.add('on');
  }

  // which pedal a thumb at x, y is on (a generous area around each), or null
  pedalAt(x, y) {
    let best = null, dist = 1e9;
    for (const [name, el] of [['gas', this.el.gas], ['brk', this.el.brk]]) {
      const r = el.getBoundingClientRect();
      if (x < r.left - 14 || x > r.right + 14 || y < r.top - 44) continue;
      const d = Math.abs(x - (r.left + r.right) / 2); if (d < dist) { dist = d; best = { name, r }; }
    }
    if (best) best.value = this.pedals === 'simple' ? 1 : Math.max(0.12, Math.min(1, 0.12 + 0.88 * (best.r.bottom - 18 - y) / (best.r.height * 0.72)));
    return best;
  }
  // a thumb landing on a pedal: in slide mode it starts light wherever it lands
  press(p, q, y) { p.pedal = q.name; p.y0 = y; p.travel = q.r.height * 0.42; p.value = this.pedals === 'slide' ? 0.12 : q.value; }

  down(e) {
    if (e.target.closest('button')) return; // UI buttons handle themselves
    e.preventDefault();
    this.usedTouch = true;
    try { this.pad.setPointerCapture(e.pointerId); } catch (_) {}
    const q = this.pedalAt(e.clientX, e.clientY), W = window.innerWidth;
    const steerSide = this.flip ? e.clientX > W * 0.45 : e.clientX < W * 0.55;
    if (q) { const p = { kind: 'pedal', x: e.clientX, y: e.clientY }; this.press(p, q, e.clientY); this.ptrs.set(e.pointerId, p); }
    else if (this.mode === 'drag' && steerSide) {
      const p = { kind: 'steer', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
      this.ptrs.set(e.pointerId, p); this.barAt(p);
    } else if (this.mode === 'buttons' && steerSide) this.ptrs.set(e.pointerId, { kind: this.sideAt(e.clientX) });
  }
  sideAt(x) { const l = this.el.left.getBoundingClientRect(), r = this.el.right.getBoundingClientRect(); return x < (l.right + r.left) / 2 ? 'left' : 'right'; }

  // mark touches, which survive a change of focus
  tag(e) { const p = this.ptrs.get(e.pointerId); if (p && e.pointerType === 'touch') p.touch = true; }

  move(e) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    e.preventDefault();
    p.x = e.clientX; p.y = e.clientY;
    if (p.kind === 'pedal') {
      const q = this.pedalAt(e.clientX, e.clientY);
      if (this.pedals === 'slide') {
        if (q && q.name !== p.pedal) this.press(p, q, e.clientY); // rolled across to the other pedal
        else {
          const v = 0.12 + 0.88 * (p.y0 - e.clientY) / p.travel; p.value = Math.max(0, Math.min(1, v));
          // past either end the starting point comes along, so turning back always acts at once
          if (v > 1) p.y0 = e.clientY + p.travel; else if (v < 0) p.y0 = e.clientY - p.travel * 0.12 / 0.88;
        }
      } else if (q) { p.pedal = q.name; p.value = q.value; } else p.value = 0;
    } else if (p.kind === 'steer') { /* the bar stays where the thumb landed; past either end the wheel is simply at full lock */ }
    else p.kind = this.sideAt(e.clientX);
  }

  up(e) {
    const p = this.ptrs.get(e.pointerId);
    if (p && p.kind === 'steer') this.barOff();
    this.ptrs.delete(e.pointerId);
  }

  // dt seconds, v m/s. Returns smoothed controls.
  read(dt, v) {
    let steerT = 0, gas = 0, brk = 0, digital = false, analogSteer = null;
    this.raw = null; // hand position as a fraction of full lock, before shaping and smoothing
    for (const p of this.ptrs.values()) {
      if (p.kind === 'pedal') { if (p.pedal === 'gas') gas = Math.max(gas, p.value); else brk = Math.max(brk, p.value); }
      if (p.kind === 'steer') {
        const dx = p.x - p.x0, W = this.pad.clientWidth || 1e4;
        // close to the edge of the screen there is less room for the thumb, so full lock comes sooner on that side
        const room = Math.max(20, Math.min(this.sens, (dx < 0 ? p.x0 : W - p.x0) - 6));
        const raw = Math.max(-1, Math.min(1, dx / room)); this.raw = raw;
        analogSteer = this.shape(raw);
      }
      if (p.kind === 'left') { steerT -= 1; digital = true; }
      if (p.kind === 'right') { steerT += 1; digital = true; }
    }
    if (this.mode === 'tilt' && this.tiltLive() && analogSteer === null) {
      const raw = Math.max(-1, Math.min(1, this.tiltDelta() / this.tilt.range)); this.raw = raw;
      const dz = 0.03; // a small dead zone so a steady hand drives straight
      const r2 = Math.abs(raw) < dz ? 0 : Math.sign(raw) * (Math.abs(raw) - dz) / (1 - dz);
      analogSteer = this.shape(r2);
    }
    const k = this.keys;
    if (k.has('arrowleft') || k.has('a')) { steerT -= 1; digital = true; }
    if (k.has('arrowright') || k.has('d')) { steerT += 1; digital = true; }
    if (k.has('arrowup') || k.has('w')) gas = 1;
    if (k.has('arrowdown') || k.has('s') || k.has(' ')) brk = 1;
    // gamepad
    const gps = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of gps) {
      if (!g || !g.connected) continue;
      const ax = g.axes[0] || 0;
      if (Math.abs(ax) > 0.08) analogSteer = Math.sign(ax) * Math.pow((Math.abs(ax) - 0.08) / 0.92, 1.3);
      const b = (i) => (g.buttons[i] ? (typeof g.buttons[i] === 'object' ? g.buttons[i].value : g.buttons[i]) : 0);
      gas = Math.max(gas, b(7), b(0)); brk = Math.max(brk, b(6), b(2));
      const edge = (i, name) => { const on = b(i) > 0.5; if (on && !this.padPrev[i]) this.edges[name]++; this.padPrev[i] = on; };
      edge(5, 'up'); edge(4, 'down'); edge(3, 'cam'); edge(9, 'pause'); edge(8, 'reset'); edge(2, 'pit');
    }
    if (analogSteer !== null && !digital) {
      this.steer += (analogSteer - this.steer) * Math.min(1, dt * this.smooth);
    } else {
      // digital: ramp, slower at speed
      const target = Math.max(-1, Math.min(1, steerT));
      const back = target === 0 || Math.sign(target) !== Math.sign(this.steer);
      const step = (back ? 4.5 : 2.2) / (1 + v / 45) * dt;
      this.steer += Math.max(-step, Math.min(step, target - this.steer));
    }
    // the knob is the hand, the coloured fill is the steering the car gets
    const hand = this.raw === null ? this.steer : this.raw;
    this.el.knob.style.transform = `translateX(${(hand * this.half).toFixed(1)}px)`;
    this.el.fill.style.transform = `scaleX(${this.steer.toFixed(3)})`;
    this.el.bar.classList.toggle('lock', Math.abs(hand) > 0.98);
    // automatic throttle: as much as the road ahead allows, none while braking
    if (this.autoGas !== undefined && this.autoGas !== null) gas = brk > 0.02 ? 0 : Math.max(gas, this.autoGas);
    // pedals: quick but not instant (hydraulics / throttle-by-wire)
    this.throttle += (gas - this.throttle) * Math.min(1, dt * 14);
    this.brake += (brk - this.brake) * Math.min(1, dt * 20);
    if (gas < 0.01 && this.throttle < 0.02) this.throttle = 0;
    if (brk < 0.01 && this.brake < 0.02) this.brake = 0;
    this.el.gasFill.style.transform = `scaleY(${this.throttle.toFixed(3)})`;
    this.el.brkFill.style.transform = `scaleY(${this.brake.toFixed(3)})`;
    return { steer: this.steer, throttle: this.throttle, brake: this.brake };
  }

  take(name) { const n = this.edges[name]; this.edges[name] = 0; return n; }
  clear() { this.ptrs.clear(); this.steer = 0; this.throttle = 0; this.brake = 0; this.barOff(); for (const k in this.edges) this.edges[k] = 0; }
}
