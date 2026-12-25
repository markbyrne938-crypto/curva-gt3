// Car effects: tyre smoke, gravel dust and grass clumps, sparks from the plank and from wall
// scrapes, and rubber marks that stay on the road for the rest of the session.
const T3 = window.THREE;

// ---- soft particles (smoke, dust): one draw call, sized in metres, fading in and out
function particleMaterial(additive) {
  return new T3.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: `
      attribute float size; attribute float alpha; attribute vec3 tint;
      varying float vA; varying vec3 vC;
      uniform float scale;
      void main() {
        vA = alpha; vC = tint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = clamp(size * scale / max(0.5, -mv.z), 1.0, 600.0);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: additive ? `
      varying float vA; varying vec3 vC;
      void main() { vec2 p = gl_PointCoord - 0.5; float r = dot(p, p) * 4.0; if (r > 1.0) discard;
        gl_FragColor = vec4(vC * vA * (1.0 - r), 1.0); }` : `
      varying float vA; varying vec3 vC;
      void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if (r > 1.0) discard;
        float a = vA * (1.0 - r * r) * (0.75 + 0.25 * sin(p.x * 9.0 + p.y * 7.0));
        gl_FragColor = vec4(vC, a); }`,
    transparent: true, depthWrite: false,
    blending: additive ? T3.AdditiveBlending : T3.NormalBlending,
  });
}

class Pool {
  constructor(scene, n, additive) {
    this.n = n; this.live = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n); this.tint = new Float32Array(n * 3);
    this.age = new Float32Array(n); this.life = new Float32Array(n); this.s0 = new Float32Array(n); this.s1 = new Float32Array(n);
    this.a0 = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    const g = new T3.BufferGeometry();
    this.aPos = new T3.BufferAttribute(this.p, 3); this.aSize = new T3.BufferAttribute(this.size, 1);
    this.aAlpha = new T3.BufferAttribute(this.alpha, 1); this.aTint = new T3.BufferAttribute(this.tint, 3);
    for (const a of [this.aPos, this.aSize, this.aAlpha, this.aTint]) a.setUsage(T3.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('size', this.aSize); g.setAttribute('alpha', this.aAlpha); g.setAttribute('tint', this.aTint);
    g.setDrawRange(0, 0);
    this.mat = particleMaterial(additive);
    this.points = new T3.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points);
  }
  emit(x, y, z, vx, vy, vz, o) {
    if (this.live >= this.n) return;
    const k = this.live++, k3 = k * 3;
    this.p[k3] = x; this.p[k3 + 1] = y; this.p[k3 + 2] = z;
    this.v[k3] = vx; this.v[k3 + 1] = vy; this.v[k3 + 2] = vz;
    this.tint[k3] = o.c[0]; this.tint[k3 + 1] = o.c[1]; this.tint[k3 + 2] = o.c[2];
    this.age[k] = 0; this.life[k] = o.life; this.s0[k] = o.s0; this.s1[k] = o.s1; this.a0[k] = o.a;
    this.grav[k] = o.g || 0; this.drag[k] = o.drag || 1.2;
    this.size[k] = o.s0; this.alpha[k] = 0;
  }
  update(dt, wind) {
    let n = this.live;
    for (let k = 0; k < n; k++) {
      this.age[k] += dt;
      if (this.age[k] >= this.life[k]) { // swap with the last live particle
        const j = --n;
        if (j !== k) {
          for (let c = 0; c < 3; c++) { this.p[k * 3 + c] = this.p[j * 3 + c]; this.v[k * 3 + c] = this.v[j * 3 + c]; this.tint[k * 3 + c] = this.tint[j * 3 + c]; }
          this.age[k] = this.age[j]; this.life[k] = this.life[j]; this.s0[k] = this.s0[j]; this.s1[k] = this.s1[j];
          this.a0[k] = this.a0[j]; this.grav[k] = this.grav[j]; this.drag[k] = this.drag[j];
          k--;
        }
        continue;
      }
      const k3 = k * 3, t = this.age[k] / this.life[k], f = Math.exp(-this.drag[k] * dt);
      this.v[k3] = this.v[k3] * f + wind[0] * (1 - f); this.v[k3 + 2] = this.v[k3 + 2] * f + wind[1] * (1 - f);
      this.v[k3 + 1] = this.v[k3 + 1] * f - this.grav[k] * dt;
      this.p[k3] += this.v[k3] * dt; this.p[k3 + 1] += this.v[k3 + 1] * dt; this.p[k3 + 2] += this.v[k3 + 2] * dt;
      if (this.grav[k] > 0 && this.p[k3 + 1] < this.floor) { this.p[k3 + 1] = this.floor; this.v[k3 + 1] *= -0.3; }
      this.size[k] = this.s0[k] + (this.s1[k] - this.s0[k]) * Math.sqrt(t);
      this.alpha[k] = this.a0[k] * Math.min(1, t * 8) * (1 - t) * (1 - t);
    }
    this.live = n;
    this.points.geometry.setDrawRange(0, n);
    if (n) for (const a of [this.aPos, this.aSize, this.aAlpha, this.aTint]) { a.updateRange.offset = 0; a.updateRange.count = n * a.itemSize; a.needsUpdate = true; } // only the live ones
  }
  clear() { this.live = 0; this.points.geometry.setDrawRange(0, 0); }
}

// ---- rubber marks: a ring buffer of quads laid on the road
class Marks {
  constructor(scene, n) {
    this.n = n; this.head = 0;
    this.pos = new Float32Array(n * 4 * 3); this.al = new Float32Array(n * 4);
    const idx = new Uint16Array(n * 6); // 16-bit indices work on every WebGL1 device (n * 4 < 65536)
    for (let k = 0; k < n; k++) { const a = k * 4; idx.set([a, a + 1, a + 2, a + 1, a + 3, a + 2], k * 6); }
    const g = new T3.BufferGeometry();
    this.aPos = new T3.BufferAttribute(this.pos, 3); this.aAl = new T3.BufferAttribute(this.al, 1);
    g.setAttribute('position', this.aPos); g.setAttribute('alpha', this.aAl); g.setIndex(new T3.BufferAttribute(idx, 1));
    this.mat = new T3.ShaderMaterial({
      vertexShader: `attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying float vA; void main(){ gl_FragColor = vec4(0.035, 0.035, 0.04, vA); }`,
      transparent: true, depthWrite: false, side: T3.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    });
    this.mesh = new T3.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.dirty = false;
  }
  // quad from (ax, ay, az) to (bx, by, bz), width w, opacity a0 -> a1
  add(a, b, w, a0, a1) {
    const dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, nx = -dz / L * w / 2, nz = dx / L * w / 2;
    const k = this.head; this.head = (this.head + 1) % this.n;
    const P = this.pos, o = k * 12;
    P[o] = a[0] + nx; P[o + 1] = a[1]; P[o + 2] = a[2] + nz;
    P[o + 3] = a[0] - nx; P[o + 4] = a[1]; P[o + 5] = a[2] - nz;
    P[o + 6] = b[0] + nx; P[o + 7] = b[1]; P[o + 8] = b[2] + nz;
    P[o + 9] = b[0] - nx; P[o + 10] = b[1]; P[o + 11] = b[2] - nz;
    this.al[k * 4] = this.al[k * 4 + 1] = a0; this.al[k * 4 + 2] = this.al[k * 4 + 3] = a1;
    if (!this.dirty) { this.lo = this.hi = k; } else { this.lo = Math.min(this.lo, k); this.hi = Math.max(this.hi, k); }
    this.dirty = true;
  }
  // send only the new marks to the graphics chip (joined with any that are still waiting)
  flush() {
    if (!this.dirty) return; this.dirty = false;
    for (const [a, w] of [[this.aPos, 12], [this.aAl, 4]]) {
      const u = a.updateRange; let lo = this.lo * w, hi = (this.hi + 1) * w;
      if (u.count > 0) { lo = Math.min(lo, u.offset); hi = Math.max(hi, u.offset + u.count); }
      u.offset = lo; u.count = hi - lo; a.needsUpdate = true;
    }
  }
  clear() { this.pos.fill(0); this.al.fill(0); this.head = 0; this.lo = 0; this.hi = this.n - 1; this.dirty = true; this.flush(); }
}

const SMOKE = [0.86, 0.86, 0.85], DUST = [0.62, 0.54, 0.42], DIRT = [0.33, 0.29, 0.2], SPARK = [1.0, 0.62, 0.22];
const wp = new T3.Vector3();

export class CarFX {
  constructor(scene, quality, heightAt) {
    const hi = quality > 0;
    this.heightAt = heightAt; // (x, y, hint) -> road surface height
    this.smoke = new Pool(scene, hi ? 1400 : 700, false);
    this.sparks = new Pool(scene, hi ? 500 : 250, true);
    this.spray = new Pool(scene, hi ? 1800 : 800, false); // spray off wet tyres
    this.marks = new Marks(scene, hi ? 6000 : 3000);
    this.state = new Map(); // per car: last mark point per wheel, emission accumulators
    this.wind = [0.8, 0.3];
  }
  clear() { this.spray.clear(); this.smoke.clear(); this.sparks.clear(); this.marks.clear(); this.state.clear(); }
  setScale(h) { this.spray.mat.uniforms.scale.value = h * 0.62; this.smoke.mat.uniforms.scale.value = h * 0.62; this.sparks.mat.uniforms.scale.value = h * 0.62; }

  // car: physics Car; mesh: its car group; near: distance from the camera (cheaper far away)
  car(c, mesh, dt, near) {
    if (near > 260) return;
    let st = this.state.get(c);
    if (!st) { st = { last: [null, null, null, null], acc: [0, 0, 0, 0], sp: 0, wet: 0 }; this.state.set(c, st); }
    const wheels = mesh.userData.wheels, v = c.speed, ch = Math.cos(c.h), sh = Math.sin(c.h);
    const vwx = ch * c.vx - sh * c.vy, vwy = sh * c.vx + ch * c.vy; // world velocity (track x/y)
    for (let k = 0; k < 4; k++) {
      wheels[k].pivot.getWorldPosition(wp);
      const gx = wp.x, gy = wp.y - 0.345, gz = wp.z;
      const surf = c.surf ? c.surf[k] : 'asphalt', road = surf === 'asphalt' || surf === 'kerb' || surf === 'tarmac';
      const sl = c.wSlide[k], locked = c.lock >= 1, spin = c.spin && k >= 2;
      // rubber marks: a hard slide, a locked wheel or wheelspin on the road
      const markI = road && v > 2 && (c.wetHere || 0) < 0.2 ? Math.min(1, Math.max(0, (sl - 12000) / 50000) + (locked ? 0.7 : 0) + (spin ? 0.6 : 0)) : 0;
      const cur = markI > 0.05 ? [gx, this.heightAt(gx, -gz, c.trackI) + 0.015, gz] : null;
      const last = st.last[k];
      if (markI > 0.05) {
        if (last && Math.hypot(cur[0] - last[0], cur[2] - last[2]) > 0.35) {
          if (Math.hypot(cur[0] - last[0], cur[2] - last[2]) < 3) this.marks.add(last, cur, 0.27, last[3], 0.55 * markI);
          st.last[k] = [cur[0], cur[1], cur[2], 0.55 * markI];
        } else if (!last) st.last[k] = [cur[0], cur[1], cur[2], 0];
      } else st.last[k] = null;
      // smoke from a sliding tyre on the road; dust and clumps off it
      let rate = 0, col = SMOKE, s0 = 0.5, s1 = 4.2, life = 2.4, a = 0.32, up = 0.5;
      if (road) { rate = markI > 0.15 ? 26 * markI : 0; }
      else if (surf === 'gravel' && v > 3) { rate = Math.min(40, v * 1.1); col = DUST; s0 = 0.4; s1 = 3.4; life = 1.9; a = 0.38; up = 1.2; }
      else if (surf === 'grass' && v > 6) { rate = Math.min(14, v * 0.35); col = DIRT; s0 = 0.25; s1 = 1.0; life = 0.9; a = 0.5; up = 2; }
      if (near > 120) rate *= 0.4;
      st.acc[k] += rate * dt;
      while (st.acc[k] >= 1) {
        st.acc[k] -= 1;
        const r = () => (Math.random() - 0.5);
        this.smoke.emit(gx + r() * 0.3, gy + 0.15, gz + r() * 0.3, vwx * 0.25 + r() * 2, up + Math.random() * 0.6, -vwy * 0.25 + r() * 2,
          { c: col, life: life * (0.7 + Math.random() * 0.6), s0, s1, a, drag: 1.4, g: surf === 'grass' ? 6 : 0 });
      }
    }
    // spray: water thrown up by the tyres and pulled into a cloud by the car's wake
    const wet = c.wetHere || 0;
    if (wet > 0.04 && v > 10) {
      let rate = Math.min(1, (wet - 0.04) * 2.6) * Math.min(70, v * 1.05);
      if (near > 90) rate *= 0.35; else if (near > 40) rate *= 0.7;
      st.wet += rate * dt;
      if (st.wet >= 1) {
        const w2 = mesh.userData.wheels;
        while (st.wet >= 1) {
          st.wet -= 1;
          const r = () => (Math.random() - 0.5), k = 2 + (Math.random() < 0.5 ? 0 : 1);
          w2[k].pivot.getWorldPosition(wp);
          const back = 0.25 + Math.random() * 0.35; // trails behind the car at a share of its speed
          this.spray.emit(wp.x + r() * 0.5, wp.y - 0.1, wp.z + r() * 0.5, vwx * back + r() * 3, 0.6 + Math.random() * 1.6, -vwy * back + r() * 3,
            { c: [0.82, 0.85, 0.88], life: 0.9 + Math.random() * 0.8, s0: 0.5, s1: 3.2 + Math.min(3, v / 25), a: 0.11 + 0.1 * Math.min(1, wet * 2), drag: 1.6 });
        }
      }
    }
    // sparks: the plank and skid blocks touching down (bump stops hit hard), or scraping a wall
    const over = Math.max(c.comp[0] - c.s0[0], c.comp[1] - c.s0[1], c.comp[2] - c.s0[2], c.comp[3] - c.s0[3]) - c.P.bumpStop * 0.85;
    let sp = 0;
    if (over > 0 && v > 25) sp = Math.min(60, over * 4000);
    if (c.hit > 0.5 && v > 8) sp += Math.min(120, c.hit * 25);
    st.sp += sp * dt;
    if (st.sp >= 1) {
      mesh.getWorldPosition(wp);
      while (st.sp >= 1) {
        st.sp -= 1;
        const r = () => (Math.random() - 0.5);
        this.sparks.emit(wp.x + r() * 1.2, wp.y + 0.06, wp.z + r() * 1.2, vwx * (0.55 + Math.random() * 0.3) + r() * 5, 0.5 + Math.random() * 2.5, -vwy * (0.55 + Math.random() * 0.3) + r() * 5,
          { c: SPARK, life: 0.25 + Math.random() * 0.35, s0: 0.09, s1: 0.03, a: 1, drag: 0.6, g: 9.8 });
      }
    }
  }
  update(dt, floorY) {
    this.sparks.floor = floorY; this.smoke.floor = floorY;
    this.spray.floor = floorY;
    this.smoke.update(dt, this.wind); this.sparks.update(dt, this.wind); this.spray.update(dt, this.wind);
    this.marks.flush();
  }
}
