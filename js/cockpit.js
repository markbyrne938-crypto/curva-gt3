// The driver's view from inside: moulded dash with a carbon top, a display behind the wheel, a GT wheel with
// buttons and paddles held by gloved hands, roll cage, switch panel, wiper, sun strip and a working mirror.
// Car frame: x right, y up, z backwards. The driver sits on the left; EYE is the eye point.
const T3 = window.THREE;
export const EYE = [-0.37, 1.1, 0.34];
const V = (a) => new T3.Vector3(...a), UP = new T3.Vector3(0, 1, 0);

function canvas(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; }
// collects shapes of one material into one mesh, with a colour per shape and a little baked shading
class Bin {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; this.k = new T3.Color(); }
  add(g, col, m = null, shade = null) {
    g = g.index ? g.toNonIndexed() : g; if (m) g.applyMatrix4(m);
    const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv; this.k.set(col);
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); this.u.push(U ? U.getX(i) : 0, U ? U.getY(i) : 0);
      const s = shade ? shade(P.getX(i), P.getY(i), P.getZ(i)) : 1; this.c.push(this.k.r * s, this.k.g * s, this.k.b * s);
    } return this;
  }
  box(w, h, d, x, y, z, col, rx = 0, ry = 0, rz = 0, sh) { const G = new T3.BoxGeometry(w, h, d), U = G.attributes.uv; for (let i = 0; i < U.count; i++) U.setXY(i, U.getX(i) * Math.max(w, d) * 22, U.getY(i) * Math.max(h, d) * 22); return this.add(G, col, new T3.Matrix4().compose(V([x, y, z]), new T3.Quaternion().setFromEuler(new T3.Euler(rx, ry, rz)), V([1, 1, 1])), sh); }
  tube(a, b, r, col, r2 = r, seg = 8) { const A = V(a), B = V(b), d = B.clone().sub(A), L = d.length(); return this.add(new T3.CylinderGeometry(r2, r, L, seg), col, new T3.Matrix4().compose(A.add(B).multiplyScalar(0.5), new T3.Quaternion().setFromUnitVectors(UP, d.normalize()), V([1, 1, 1]))); }
  ball(r, x, y, z, col, sx = 1, sy = 1, sz = 1) { return this.add(new T3.SphereGeometry(r, 10, 7), col, new T3.Matrix4().compose(V([x, y, z]), new T3.Quaternion(), V([sx, sy, sz]))); }
  curve(pts, r, col, n = 18, seg = 7) { return this.add(new T3.TubeGeometry(new T3.CatmullRomCurve3(pts.map(V)), n, r, seg, false), col); }
  mesh(mat) { const g = new T3.BufferGeometry(); for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.u, 2]]) g.setAttribute(k, new T3.Float32BufferAttribute(a, s)); return new T3.Mesh(g, mat); }
}

export function makeCockpit() {
  const g = new T3.Group();
  const weave = new T3.CanvasTexture(canvas(64, 64, (c) => { for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const a = (x + y) % 4 < 2; const q = a ? c.createLinearGradient(x * 8, 0, x * 8 + 8, 0) : c.createLinearGradient(0, y * 8, 0, y * 8 + 8); q.addColorStop(0, a ? '#8b8b8b' : '#c9c9c9'); q.addColorStop(0.5, a ? '#e6e6e6' : '#ffffff'); q.addColorStop(1, a ? '#777' : '#aaa'); c.fillStyle = q; c.fillRect(x * 8, y * 8, 8, 8); } }));
  weave.wrapS = weave.wrapT = T3.RepeatWrapping; weave.anisotropy = 4;
  const matte = new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide }), carbon = new T3.MeshPhongMaterial({ vertexColors: true, map: weave, shininess: 42, specular: '#4a4e55', side: T3.DoubleSide });
  const B = new Bin(), C = new Bin();

  // the dash: one curved section swept across the car, higher in front of the driver
  const prof = [[-0.92, 0.80], [-0.78, 0.868], [-0.60, 0.888], [-0.44, 0.882], [-0.36, 0.858], [-0.325, 0.80], [-0.33, 0.66], [-0.38, 0.5]];
  const nx = 26, hump = (x) => 0.030 * Math.exp(-(((x - EYE[0]) / 0.24) ** 2)) - 0.035 * Math.pow(Math.abs(x) / 0.85, 4);
  { const pos = [], uv = [], idx = [];
    for (let i = 0; i <= nx; i++) { const x = -0.85 + 1.7 * i / nx; let run = 0; prof.forEach(([z, y], j) => { if (j) run += Math.hypot(z - prof[j - 1][0], y - prof[j - 1][1]); pos.push(x, y + hump(x) * (j > 0 && j < 6 ? 1 : 0.4), z); uv.push(x * 20, run * 20); if (i && j) { const a = (i - 1) * prof.length + j - 1, b = a + prof.length; idx.push(a, b, a + 1, b, b + 1, a + 1); } }); }
    const q = new T3.BufferGeometry(); q.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); q.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); q.setIndex(idx); q.computeVertexNormals(); if (q.attributes.normal.getY(prof.length * 5 + 2) < 0) { const n = q.attributes.normal.array; for (let k = 0; k < n.length; k++) n[k] = -n[k]; }
    C.add(q, '#34373c', null, (x, y, z) => z > -0.35 ? 0.55 : 1); }
  // hood over the display, the display housing
  B.box(0.31, 0.010, 0.075, EYE[0], 1.004, -0.452, '#17181b', 0.12); for (const s of [-1, 1]) B.box(0.010, 0.12, 0.05, EYE[0] + s * 0.146, 0.945, -0.425, '#17181b', -0.18);
  B.box(0.285, 0.115, 0.02, EYE[0], 0.935, -0.425, '#0b0c0d', -0.18);
  // air vents, centre stack with switches, fire handle
  for (const x of [-0.72, 0.06, 0.66]) { B.tube([x, 0.80, -0.335], [x, 0.80, -0.315], 0.043, '#0c0d0f', 0.043, 16); B.tube([x, 0.80, -0.316], [x, 0.80, -0.309], 0.03, '#2c2f34', 0.03, 14); }
  B.box(0.30, 0.30, 0.05, 0.02, 0.62, -0.30, '#1c1e22', -0.35);
  const keys = ['#d8352c', '#2f7fc4', '#e8c21a', '#3da35a', '#e8e8e6', '#e07a2a'];
  for (let r = 0; r < 3; r++) for (let k = 0; k < 5; k++) { const x = -0.09 + k * 0.055, y = 0.72 - r * 0.062, z = -0.263 - r * 0.022; B.box(0.036, 0.03, 0.014, x, y, z + 0.004, '#0e0f11', -0.35); B.box(0.026, 0.02, 0.018, x, y, z + 0.006, keys[(r * 5 + k * 2) % 6], -0.35); }
  B.box(0.09, 0.03, 0.02, 0.24, 0.72, -0.28, '#d8352c'); B.tube([0.24, 0.72, -0.27], [0.24, 0.72, -0.235], 0.01, '#d8352c');
  // doors, sills and floor
  for (const s of [-1, 1]) { B.box(0.04, 0.50, 1.7, s * 0.85, 0.60, 0.12, '#1b1d20', 0, 0, 0, (x, y) => 0.6 + 0.6 * (y - 0.3)); C.box(0.05, 0.05, 1.5, s * 0.835, 0.87, 0.2, '#3a3d42'); B.box(0.05, 0.03, 0.22, s * 0.81, 0.72, -0.05, '#c23b32'); for (let k = 0; k < 6; k++) B.tube([s * 0.822, 0.45 + k * 0.066, -0.25], [s * 0.822, 0.48 + k * 0.066, 0.75], 0.004, '#2c2f33', 0.004, 4); }
  B.box(1.7, 0.03, 1.9, 0, 0.30, 0.1, '#111214'); B.box(1.7, 0.6, 0.04, 0, 0.55, -0.80, '#0e0f10');
  // screen pillars (slim, leaning back), header rail with the sun strip, roof
  for (const s of [-1, 1]) { C.tube([s * 0.83, 0.86, -0.86], [s * 0.66, 1.335, -0.12], 0.024, '#25272b', 0.02, 8); B.tube([s * 0.66, 1.335, -0.12], [s * 0.66, 1.36, 0.85], 0.022, '#1a1c1f'); }
  C.box(1.36, 0.035, 0.07, 0, 1.345, -0.12, '#25272b'); B.box(1.36, 0.02, 1.1, 0, 1.375, 0.42, '#1d1f22');
  // roll cage
  const cg = '#a9adb3'; for (const s of [-1, 1]) { B.curve([[s * 0.79, 0.35, -0.60], [s * 0.77, 0.86, -0.66], [s * 0.62, 1.30, -0.06], [s * 0.60, 1.335, 0.3], [s * 0.60, 1.33, 0.8]], 0.019, cg, 26); B.tube([s * 0.80, 0.42, -0.55], [s * 0.80, 0.80, 0.8], 0.018, cg); B.tube([s * 0.80, 0.80, -0.55], [s * 0.80, 0.42, 0.8], 0.018, cg); }
  B.tube([-0.60, 1.31, -0.05], [0.60, 1.31, -0.05], 0.017, cg); B.tube([-0.62, 1.33, 0.8], [0.62, 0.4, 0.8], 0.019, cg); B.tube([-0.62, 1.33, 0.8], [0.62, 1.33, 0.8], 0.019, cg);
  // wiper at rest and the mirror housing
  B.tube([0.02, 0.872, -0.83], [-0.02, 0.905, -0.74], 0.007, '#0d0e0f'); B.tube([-0.50, 0.90, -0.76], [0.30, 0.90, -0.76], 0.006, '#0d0e0f');
  B.box(0.40, 0.098, 0.022, -0.09, 1.268, -0.158, '#121316', 0.10, -0.10); B.tube([-0.09, 1.345, -0.13], [-0.09, 1.30, -0.16], 0.008, '#121316');
  // passenger seat space: extinguisher and the driver's seat wings at the edge of view
  B.tube([0.30, 0.36, -0.15], [0.66, 0.36, -0.15], 0.06, '#b8221b', 0.06, 12); B.box(0.05, 0.36, 0.30, EYE[0] - 0.27, 1.02, 0.42, '#24262a', 0, 0.12); B.box(0.05, 0.36, 0.30, EYE[0] + 0.27, 1.02, 0.42, '#24262a', 0, -0.12);
  g.add(B.mesh(matte), C.mesh(carbon));

  // sun strip: a tinted band across the top of the screen
  const strip = new T3.Mesh(new T3.PlaneGeometry(1.34, 0.11), new T3.MeshBasicMaterial({ color: '#0a0d12', transparent: true, opacity: 0.55, depthWrite: false, side: T3.DoubleSide })); strip.position.set(0, 1.295, -0.18); strip.rotation.x = -1.0; g.add(strip);
  // light reflected from the dash in the glass
  const sheen = new T3.Mesh(new T3.PlaneGeometry(1.5, 0.86), new T3.MeshBasicMaterial({ transparent: true, opacity: 0.09, depthWrite: false, side: T3.DoubleSide, blending: T3.AdditiveBlending, map: new T3.CanvasTexture(canvas(128, 64, (c, w, h) => { const q = c.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#000'); q.addColorStop(0.42, '#000'); q.addColorStop(0.5, '#9fb6cc'); q.addColorStop(0.58, '#000'); q.addColorStop(0.72, '#33404e'); q.addColorStop(1, '#000'); c.fillStyle = q; c.fillRect(0, 0, w, h); })) })); sheen.position.set(0, 1.10, -0.49); sheen.rotation.x = -1.0; g.add(sheen);

  // the wheel: carbon plate, two grips, buttons and knobs, paddles behind; hands with fingers round the grips
  const wheel = new T3.Group(); wheel.position.set(EYE[0], 0.845, -0.15); wheel.rotation.x = -0.32; wheel.rotation.order = 'XYZ'; g.add(wheel);
  const W = new Bin(), WC = new Bin(), grip = '#232529', suit = '#8c1f1b', gl = '#1a1c20', gl2 = '#c8ccd0';
  WC.box(0.225, 0.115, 0.014, 0, 0.0, 0, '#4a4e54'); WC.box(0.12, 0.05, 0.016, 0, 0.072, 0, '#4a4e54'); WC.box(0.16, 0.03, 0.016, 0, -0.066, 0, '#4a4e54');
  for (const s of [-1, 1]) {
    W.curve([[s * 0.075, 0.108, 0], [s * 0.128, 0.093, 0.002], [s * 0.150, 0.045, 0.006], [s * 0.152, -0.02, 0.008], [s * 0.138, -0.075, 0.004], [s * 0.085, -0.092, 0]], 0.0165, grip, 22, 8);
    W.box(0.05, 0.075, 0.004, s * 0.085, 0.012, -0.034, '#8b8f95', 0, s * 0.18); // paddles
    const kb = [['#d8352c', 0.062, 0.036], ['#3da35a', 0.092, 0.020], ['#e8c21a', 0.062, 0.006], ['#2f7fc4', 0.092, -0.010], ['#e8e8e6', 0.062, -0.026]]; for (const [c, x, y] of kb) { W.tube([s * x, y, 0.006], [s * x, y, 0.016], 0.0095, '#0c0d0e', 0.0095, 12); W.tube([s * x, y, 0.014], [s * x, y, 0.021], 0.0072, c, 0.0065, 12); }
    // glove: palm, four fingers wrapped round the grip, thumb along the top, cuff and sleeve
    W.ball(0.034, s * 0.170, -0.004, 0.022, gl, 0.62, 1.22, 0.85);
    for (let k = 0; k < 4; k++) { const y = 0.036 - k * 0.0225; W.curve([[s * 0.178, y, 0.030], [s * 0.186, y, 0.004], [s * 0.168, y - 0.002, -0.020], [s * 0.140, y - 0.003, -0.018]], 0.0108, gl, 8, 7); W.ball(0.0112, s * 0.183, y, 0.012, gl2, 0.7, 0.8, 0.8); }
    W.curve([[s * 0.172, 0.024, 0.036], [s * 0.150, 0.046, 0.030], [s * 0.128, 0.052, 0.020]], 0.0118, gl, 8, 7);
    W.tube([s * 0.176, -0.034, 0.030], [s * 0.196, -0.085, 0.070], 0.030, gl, 0.026, 10); W.tube([s * 0.196, -0.083, 0.068], [s * 0.200, -0.095, 0.078], 0.034, gl2, 0.034, 10);
  }
  for (const [x, c] of [[-0.03, '#e8c21a'], [0, '#d8352c'], [0.03, '#2f7fc4']]) { W.tube([x, -0.036, 0.006], [x, -0.036, 0.024], 0.0125, '#1a1b1e', 0.0105, 12); W.box(0.003, 0.011, 0.003, x, -0.033, 0.0245, c); }
  W.tube([0, 0.012, 0.004], [0, 0.012, 0.012], 0.026, '#15161a', 0.026, 18); W.tube([0, 0.0, -0.01], [0, -0.01, -0.22], 0.022, '#222428');
  wheel.add(W.mesh(matte), WC.mesh(carbon));
  // sleeves run from fixed elbows to wherever the hands are
  const arms = [-1, 1].map((s) => { const a = new Bin(); a.add(new T3.CylinderGeometry(0.034, 0.052, 1, 12, 4), suit, new T3.Matrix4().makeTranslation(0, 0.5, 0), (x, y) => 0.8 + 0.25 * Math.sin(y * 34)); a.add(new T3.CylinderGeometry(0.0355, 0.0355, 0.07, 12), gl2, new T3.Matrix4().makeTranslation(0, 0.965, 0)); const m = a.mesh(matte); g.add(m); return { m, s, elbow: V([EYE[0] + s * 0.30, 0.66, 0.24]), wrist: V([s * 0.197, -0.088, 0.072]) }; });

  // display behind the wheel (above its rim, so the hands never hide it)
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 208;
  const tex = new T3.CanvasTexture(cv); tex.anisotropy = 4; tex.generateMipmaps = false; tex.minFilter = T3.LinearFilter;
  const disp = new T3.Mesh(new T3.PlaneGeometry(0.272, 0.11), new T3.MeshBasicMaterial({ map: tex, fog: false })); disp.position.set(EYE[0], 0.9395, -0.412); disp.rotation.x = -0.18; g.add(disp);
  // mirror glass: filled by the game with the view behind
  const mrt = new T3.WebGLRenderTarget(320, 72, { depthBuffer: true, stencilBuffer: false }); mrt.texture.generateMipmaps = false;
  const glass = new T3.Mesh(new T3.PlaneGeometry(0.382, 0.084), new T3.MeshBasicMaterial({ map: mrt.texture, fog: false })); glass.position.set(-0.0915, 1.267, -0.1455); glass.rotation.set(0.10, -0.10, 0); glass.scale.x = -1; glass.material.side = T3.DoubleSide; g.add(glass);
  g.visible = false;
  g.userData = { arms, wheel, cv, tex, ctx: cv.getContext('2d'), lastDraw: 0, mrt, mcam: new T3.PerspectiveCamera(13, 320 / 72, 0.5, 420), tick: 0 };
  g.traverse((o) => { o.frustumCulled = false; }); return g;
}

const wr = new T3.Vector3();
export function turnWheel(cp, a) {
  const { wheel, arms } = cp.userData; wheel.rotation.z = a; wheel.updateMatrix();
  for (const r of arms) { wr.copy(r.wrist).applyMatrix4(wheel.matrix); r.m.position.copy(r.elbow); wr.sub(r.elbow); const L = wr.length(); r.m.scale.set(1, L, 1); r.m.quaternion.setFromUnitVectors(UP, wr.multiplyScalar(1 / L)); }
}

// what the mirror shows: the scene behind the car, without the trees, every second frame
export function drawMirror(cp, renderer, scene, car) {
  const u = cp.userData; if (u.tick++ & 1) return;
  car.updateMatrixWorld(); const c = u.mcam, a = new T3.Vector3(-0.1, 1.32, 1.9), b = new T3.Vector3(-0.1, 1.02, 20); car.localToWorld(a); car.localToWorld(b);
  c.position.copy(a); c.lookAt(b); c.updateMatrixWorld();
  const hid = []; scene.traverse((o) => { if (o.visible && (o.isInstancedMesh || o === car || o.isPoints)) { o.visible = false; hid.push(o); } });
  const sh = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; const rt = renderer.getRenderTarget(); renderer.setRenderTarget(u.mrt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(rt); renderer.shadowMap.autoUpdate = sh;
  for (const o of hid) o.visible = true;
}

// the display: shift lights, gear, speed, delta, tyres, brakes, fuel and messages
export function drawDash(cp, d) {
  const u = cp.userData, c = u.ctx, W = 512, H = 208, T = (s, x, y, f, col = '#fff', al = 'left') => { c.font = f; c.fillStyle = col; c.textAlign = al; c.fillText(s, x, y); };
  c.fillStyle = '#050607'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
  const n = 14, red = d.red || 8500, lit = Math.max(0, Math.min(n, Math.round((d.rpm / red - 0.70) / 0.0207)));
  for (let k = 0; k < n; k++) { c.fillStyle = k < lit ? (d.rpm > red * 0.976 ? '#4aa8ff' : k < 5 ? '#22d34a' : k < 10 ? '#ffcc00' : '#ff3030') : '#1a1c20'; c.beginPath(); c.arc(26 + k * 35.4, 18, 12, 0, 7); c.fill(); }
  c.fillStyle = '#14171b'; c.fillRect(196, 40, 120, 126); T(d.gear, W / 2, 106, 'bold 118px Arial, sans-serif', '#fff', 'center');
  T(String(d.speed), 184, 72, 'bold 60px Arial, sans-serif', '#fff', 'right'); T(d.unit, 184, 108, '19px Arial, sans-serif', '#9aa0a6', 'right');
  T(d.info, 184, 146, 'bold 24px Arial, sans-serif', '#ffd34a', 'right');
  if (d.delta !== null && d.delta !== undefined) T((d.delta > 0 ? '+' : '') + d.delta.toFixed(2), 330, 70, 'bold 46px Arial, sans-serif', d.delta <= 0 ? '#22d34a' : '#ff5040'); else T('– –', 330, 70, 'bold 40px Arial, sans-serif', '#59606a');
  const hue = (t, lo, hi) => t < lo ? '#4aa8ff' : t > hi ? '#ff5040' : '#22d34a';
  (d.tyres || []).forEach((t, k) => { const x = 336 + (k % 2) * 46, y = k < 2 ? 100 : 136; c.fillStyle = hue(t, 72, 112); c.fillRect(x, y, 40, 30); T(String(Math.round(t)), x + 20, y + 16, 'bold 18px Arial, sans-serif', '#06100a', 'center'); });
  if (d.brakes) d.brakes.forEach((t, k) => { T(`${k ? 'R' : 'F'} ${Math.round(t)}°`, 440, 116 + k * 34, 'bold 20px Arial, sans-serif', t > 720 ? '#ff5040' : t > 250 ? '#e8eaec' : '#4aa8ff'); });
  const msg = d.limiter ? ['PIT LIMITER', '#e8c21a'] : d.abs || d.tc ? [(d.abs ? 'ABS  ' : '') + (d.tc ? 'TC' : ''), '#ffcc00'] : d.warn ? [d.warn, '#ff8a3a'] : null;
  if (msg) { c.fillStyle = msg[1]; c.fillRect(8, 174, W - 16, 28); T(msg[0], W / 2, 189, 'bold 22px Arial, sans-serif', '#101010', 'center'); } else T(d.foot || '', W / 2, 189, '20px Arial, sans-serif', '#9aa0a6', 'center');
  u.tex.needsUpdate = true;
}
