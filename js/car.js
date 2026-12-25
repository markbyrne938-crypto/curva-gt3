// GT3-style car model built from primitives. Faces -Z; origin at road level under the CG.
const T3 = globalThis.THREE;

// ---- paint: one atlas per car. Every painted surface is projected onto it from above, from the side or from
// the front, so livery, panel gaps, vents and grille are drawn instead of modelled.
export const LIVERIES = [['plain', 'Plain'], ['twin', 'Twin stripes'], ['slash', 'Slash'], ['split', 'Two-tone'], ['band', 'Nose band'], ['wave', 'Fade']];
const PX = (z) => (z + 2.45) / 5 * 1024, TOPY = (x) => (x + 1.08) / 2.16 * 440, SIDEY = (y) => 730 - y / 1.3 * 280, FX = (x) => (x + 1.08) / 2.16 * 520, FY = (y) => 1010 - y / 1.1 * 270;
const lum = (h) => { const n = parseInt(h.slice(1), 16); return (((n >> 16) & 255) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
// stickers the paint studio can put on the bodywork, and the ways the paint can be finished
export const STICKERS = [['bar', 'Stripe'], ['disc', 'Circle'], ['ring', 'Ring'], ['star', 'Star'], ['bolt', 'Bolt'], ['chev', 'Chevrons'], ['tri', 'Triangle'], ['flag', 'Flag'], ['flame', 'Flame'], ['wing', 'Wing'], ['cross', 'Cross'], ['dots', 'Dots']];
export const FINISHES = [['gloss', 'Gloss'], ['metal', 'Metallic'], ['matte', 'Matte'], ['satin', 'Satin'], ['chrome', 'Chrome']];
const FIN = { gloss: [0.2, 0.42, 1, '#bdbdbd'], metal: [0.62, 0.36, 1, '#d6d6d6'], matte: [0.05, 0.85, 0, '#c4c4c4'], satin: [0.35, 0.55, 0.25, '#c4c4c4'], chrome: [1, 0.14, 1, '#f4f4f4'] };
export function setFinish(m, fin) { const f = FIN[fin] || FIN.gloss; m.metalness = f[0]; m.roughness = f[1]; m.clearcoat = f[2]; m.color.set(f[3]); m.needsUpdate = true; }
// the three painted views: s both sides, t from above, f the nose: [left, top, width, height] in the atlas
const VIEW = { s: [0, 450, 1024, 280], t: [0, 0, 1024, 440], f: [0, 740, 520, 270] };
export function atlasSpot(x, y) { for (const r of ['t', 's', 'f']) { const v = VIEW[r]; if (x >= v[0] && x <= v[0] + v[2] && y >= v[1] && y <= v[1] + v[3]) return { r, x: (x - v[0]) / v[2], y: (y - v[1]) / v[3] }; } return null; }
function sticker(x, s) {
  const v = VIEW[s.r]; if (!v) return; const R = s.z * 100, C = (a, r = R) => [Math.cos(a) * r, Math.sin(a) * r], poly = (P) => { x.beginPath(); P.forEach(([a, b], k) => k ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); };
  x.save(); x.beginPath(); x.rect(...v); x.clip(); x.translate(v[0] + s.x * v[2], v[1] + s.y * v[3]); if (s.r !== 'f') x.scale(1, s.r === 's' ? 1.05 : 1); x.rotate(s.a * Math.PI / 180); x.fillStyle = x.strokeStyle = s.c;
  switch (s.k) {
    case 'bar': x.fillRect(-R * 3, -R * 0.18, R * 6, R * 0.36); break;
    case 'disc': x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); break;
    case 'ring': x.lineWidth = R * 0.28; x.beginPath(); x.arc(0, 0, R * 0.86, 0, 7); x.stroke(); break;
    case 'star': poly(Array.from({ length: 10 }, (_, k) => C(k * Math.PI / 5 - Math.PI / 2, k % 2 ? R * 0.42 : R))); break;
    case 'bolt': poly([[-0.1, -1], [0.5, -1], [0.15, -0.25], [0.6, -0.25], [-0.35, 1], [-0.05, 0.1], [-0.5, 0.1]].map(([a, b]) => [a * R, b * R])); break;
    case 'chev': for (const o of [-0.9, 0, 0.9]) poly([[o - 0.5, -0.9], [o - 0.05, -0.9], [o + 0.5, 0], [o - 0.05, 0.9], [o - 0.5, 0.9], [o + 0.05, 0]].map(([a, b]) => [a * R, b * R])); break;
    case 'tri': poly([C(-Math.PI / 2), C(Math.PI / 6), C(Math.PI * 5 / 6)]); break;
    case 'flag': for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) x.fillRect((i / 6 - 0.5) * R * 2.4, (j / 4 - 0.5) * R * 1.6, R * 0.4, R * 0.4); break;
    case 'flame': x.beginPath(); x.moveTo(-R * 1.6, 0); x.bezierCurveTo(-R, -R * 1.1, R * 0.2, -R * 0.2, R * 1.6, -R * 0.9); x.bezierCurveTo(R * 0.7, -R * 0.2, R * 0.9, 0, R * 1.9, -R * 0.1); x.bezierCurveTo(R * 0.9, R * 0.25, R * 0.8, R * 0.35, R * 1.5, R * 0.9); x.bezierCurveTo(R * 0.2, R * 0.3, -R, R * 1.1, -R * 1.6, 0); x.fill(); break;
    case 'wing': for (let k = 0; k < 4; k++) poly([[-1 + k * 0.12, -0.7 + k * 0.42], [1.5 - k * 0.42, -0.9 + k * 0.42], [1.2 - k * 0.42, -0.6 + k * 0.42], [-0.9 + k * 0.12, -0.4 + k * 0.42]].map(([a, b]) => [a * R, b * R])); break;
    case 'cross': x.fillRect(-R, -R * 0.3, R * 2, R * 0.6); x.fillRect(-R * 0.3, -R, R * 0.6, R * 2); break;
    case 'dots': for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { x.beginPath(); x.arc(i * R * 0.42, j * R * 0.42, R * 0.17 * (1 - Math.abs(i) * 0.2), 0, 7); x.fill(); } break;
  }
  x.restore();
}
function paintAtlas(color, c2, style, LK, size, art) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const x = cv.getContext('2d'); x.scale(size / 1024, size / 1024);
  x.fillStyle = color; x.fillRect(0, 0, 1024, 1024); x.fillStyle = c2;
  const poly = (pts) => { x.beginPath(); pts.forEach(([a, b], k) => k ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); };
  const top = (z0, x0, z1, x1) => x.fillRect(PX(z0), TOPY(x0), PX(z1) - PX(z0), TOPY(x1) - TOPY(x0));
  if (style === 'twin') { for (const s of [-1, 1]) { top(-2.45, s * 0.22 - 0.11, 2.55, s * 0.22 + 0.11); x.fillRect(FX(s * 0.22 - 0.11), 735, FX(0.22) - FX(0), 280); } x.fillRect(0, SIDEY(0.34), 1024, 12); }
  if (style === 'slash') { poly([[PX(0.5), SIDEY(0)], [PX(1.0), SIDEY(0)], [PX(2.0), SIDEY(1.3)], [PX(1.5), SIDEY(1.3)]]); poly([[PX(1.2), SIDEY(0)], [PX(1.35), SIDEY(0)], [PX(2.35), SIDEY(1.3)], [PX(2.2), SIDEY(1.3)]]); for (const s of [-1, 1]) poly([[PX(1.62), TOPY(s * 1.08)], [PX(2.1), TOPY(s * 1.08)], [PX(1.7), TOPY(0)], [PX(1.22), TOPY(0)]]); for (const s of [-1, 1]) poly([[PX(-2.45), TOPY(s * 0.5)], [PX(-2.45), TOPY(s * 0.95)], [PX(-0.9), TOPY(s * 0.62)], [PX(-0.9), TOPY(s * 0.52)]]); }
  if (style === 'split') { x.fillRect(0, SIDEY(0.5), 1024, SIDEY(0) - SIDEY(0.5) + 6); poly([[PX(-2.45), SIDEY(0.5)], [PX(-0.9), SIDEY(0.5)], [PX(-2.45), SIDEY(0.62)]]); x.fillRect(0, FY(0.36), 520, 200); top(1.75, -1.08, 2.55, 1.08); }
  if (style === 'band') { top(-2.45, -1.08, -1.75, 1.08); x.fillRect(0, 735, 520, 280); x.fillRect(0, 446, PX(-1.95), 290); top(2.15, -1.08, 2.55, 1.08); x.fillRect(PX(2.15), 446, 200, 290); top(-0.2, -0.7, 0.05, 0.7); }
  if (style === 'wave') { for (const [y0, h] of [[446, 290], [0, 440]]) { const g = x.createLinearGradient(PX(-0.6), 0, PX(2.2), 0); const n = parseInt(c2.slice(1), 16), a = `${n >> 16},${(n >> 8) & 255},${n & 255}`; g.addColorStop(0, `rgba(${a},0)`); g.addColorStop(1, `rgba(${a},1)`); x.fillStyle = g; x.fillRect(0, y0, 1024, h); } }
  if (style === 'check') for (let k = 0; k < 14; k++) for (let j = 0; j < 5; j++) if ((k + j) % 2) { for (const s of [0, 440 - 5 * 30]) x.fillRect(PX(0.9) + k * 30, s + j * 30, 30, 30); x.fillRect(PX(0.9) + k * 30, SIDEY(0.75) + j * 26, 30, 26); }
  if (style === 'dazzle') { const R = (n) => { const v = Math.sin(n * 127.1) * 43758.5; return v - Math.floor(v); }; for (const [y0, h] of [[0, 440], [446, 290], [735, 280]]) { x.save(); x.beginPath(); x.rect(0, y0, 1024, h); x.clip(); for (let k = 0; k < 11; k++) { const a = k * 98 + R(k + y0) * 40, w = 24 + R(k * 3 + y0) * 40, d = (R(k * 7 + y0) - 0.5) * 420; poly([[a, y0], [a + w, y0], [a + w + d, y0 + h], [a + d - w, y0 + h]]); } x.restore(); } }
  if (style === 'sun') { for (const [cx, cy, y0, h] of [[PX(-2.4), 220, 0, 440], [PX(-1.43), SIDEY(0.36), 446, 290], [FX(0), FY(0.1), 735, 280]]) { x.save(); x.beginPath(); x.rect(0, y0, 1024, h); x.clip(); for (let k = 0; k < 18; k++) { const a = k / 18 * 6.283; poly([[cx, cy], [cx + Math.cos(a) * 1300, cy + Math.sin(a) * 1300], [cx + Math.cos(a + 0.17) * 1300, cy + Math.sin(a + 0.17) * 1300]]); } x.restore(); } }
  if (art && art.st) for (const s of art.st) { sticker(x, s); if (s.r === 't') sticker(x, Object.assign({}, s, { y: 1 - s.y, a: -s.a })); } // (what is put on one side of the bonnet is on the other too)
  // panel gaps
  const gap = lum(color) < 0.12 ? 'rgba(120,125,130,0.55)' : 'rgba(0,0,0,0.6)'; x.strokeStyle = gap; x.lineWidth = 2.6; x.lineJoin = 'round';
  const path = (pts, close) => { x.beginPath(); pts.forEach(([a, b], k) => k ? x.lineTo(a, b) : x.moveTo(a, b)); if (close) x.closePath(); x.stroke(); };
  const cz = LK.nose === 0 ? 0.36 : (SHAPE[LK.nose] || SHAPE[0]).cab, sp = (l) => l.map(([z, y]) => [PX(z), SIDEY(y)]), tp = (l, s) => l.map(([z, w]) => [PX(z), TOPY(w * s)]);
  path(sp([[-0.62 + cz, 0.86], [-0.66 + cz, 0.5], [-0.56 + cz, 0.2], [0.55 + cz, 0.2], [0.66 + cz, 0.46], [0.60 + cz, 0.88]])); // door
  path(sp([[-1.98, 0.2], [-1.93, 0.72]])); path(sp([[1.86, 0.16], [1.9, 0.98]])); path(sp([[-0.86, 0.13], [-0.8, 0.8]])); // bumpers, wing panel
  for (const s of [-1, 1]) { path(tp([[-1.95, 0.02], [-1.92, 0.62], [-0.84 + cz * 0.5, 0.78]], s)); path(tp([[1.2, 0.02], [1.22, 0.66], [2.2, 0.72], [2.22, 0.02]], s)); }
  x.fillStyle = 'rgba(20,20,22,0.95)'; x.fillRect(PX(-0.36 + cz), SIDEY(0.74), 30, 7); // door handle
  // vents: bonnet louvres, wing-top slats, the outlet behind the front wheel, the intake ahead of the rear one
  const slats = (z0, z1, x0, x1, n) => { for (const s of [-1, 1]) for (let k = 0; k < n; k++) { const z = z0 + (z1 - z0) * k / n, w = (z1 - z0) / n * 0.62; const a = TOPY(s * x0), b = TOPY(s * x1); x.fillStyle = '#0b0c0e'; x.fillRect(PX(z), Math.min(a, b), PX(w) - PX(0), Math.abs(b - a)); x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(PX(z + w), Math.min(a, b), 2, Math.abs(b - a)); } };
  if (LK.nose === 0) { slats(-1.75, -1.35, 0.14, 0.52, 4); } else if (LK.nose !== 2) slats(-1.62, -1.22, 0.16, 0.50, 4); else slats(1.45, 1.95, 0.08, 0.46, 6);
  slats(-1.62, -1.28, 0.74, 0.92, 5); slats(1.06, 1.36, 0.80, 0.93, 4);
  x.fillStyle = '#0b0c0e'; poly(sp([[-0.99, 0.62], [-0.72, 0.56], [-0.72, 0.24], [-0.90, 0.24]])); x.fillStyle = 'rgba(255,255,255,0.16)'; for (const y of [0.32, 0.41, 0.50]) x.fillRect(PX(-0.95), SIDEY(y), 48, 3);
  if (LK.nose !== 0 && LK.nose !== 2) { x.fillStyle = '#0b0c0e'; poly(sp([[0.44 + cz * 0.4, 0.70], [0.80, 0.78], [0.78, 0.48], [0.56 + cz * 0.4, 0.42]])); }
  // front: grille, side intakes, tow eye, lamp housings
  x.fillStyle = '#08090a'; const fp = (l) => poly(l.map(([a, b]) => [FX(a), FY(b)]));
  if (LK.nose === 0) fp([[-0.50, 0.50], [0.50, 0.50], [0.60, 0.15], [-0.60, 0.15]]); else if (LK.nose === 3) for (const s of [-1, 1]) fp([[s * 0.06, 0.25], [s * 0.50, 0.32], [s * 0.54, 0.13], [s * 0.06, 0.13]]); else if (LK.nose === 1) fp([[-0.34, 0.24], [0.34, 0.24], [0.42, 0.12], [-0.42, 0.12]]); else fp([[-0.42, 0.25], [0.42, 0.25], [0.46, 0.13], [-0.46, 0.13]]);
  for (const s of [-1, 1]) fp([[s * 0.60, 0.32], [s * 0.86, 0.36], [s * 0.84, 0.15], [s * 0.64, 0.15]]);
  x.strokeStyle = 'rgba(150,155,160,0.35)'; x.lineWidth = 1.5; for (let y = 0.15; y < (LK.nose === 0 ? 0.50 : 0.26); y += 0.03) { x.beginPath(); x.moveTo(FX(-0.5), FY(y)); x.lineTo(FX(0.5), FY(y)); x.stroke(); }
  x.fillStyle = '#d81e1e'; x.fillRect(FX(0.3), FY(0.22), 10, 14);
  x.fillStyle = '#0c0d0f'; x.fillRect(880, 880, 144, 144); // underside and wheel arches
  const t = new T3.CanvasTexture(cv); t.anisotropy = 4; return t;
}
function projectUV(g) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), a = new T3.Vector3(), b = new T3.Vector3(), c = new T3.Vector3(), q = new T3.Vector3();
  for (let k = 0; k < n; k += 3) {
    a.fromBufferAttribute(p, k); b.fromBufferAttribute(p, k + 1).sub(a); c.fromBufferAttribute(p, k + 2).sub(a); b.cross(c).normalize();
    const zc = Math.max(-1.8, Math.min(2.0, a.z)); const flip = b.x * a.x + b.y * (a.y - 0.5) + b.z * (a.z - zc) < 0 ? -1 : 1, ny = b.y * flip, nz = b.z * flip;
    const zm = (p.getZ(k) + p.getZ(k + 1) + p.getZ(k + 2)) / 3, xm = (p.getX(k) + p.getX(k + 1) + p.getX(k + 2)) / 3;
    for (let v = 0; v < 3; v++) {
      q.fromBufferAttribute(p, k + v); let X, Y;
      if (ny < -0.5) { X = 950; Y = 950; } else if (zm < -2.265 && Math.abs(xm) < 0.95) { X = FX(q.x); Y = FY(q.y); } else if (ny > 0.62 || Math.abs(nz) > 0.8) { X = PX(q.z); Y = TOPY(q.x); } else { X = PX(q.z); Y = SIDEY(q.y); }
      uv[(k + v) * 2] = X / 1024; uv[(k + v) * 2 + 1] = 1 - Y / 1024;
    }
  }
  g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); return g;
}
// dirt creeping up from the sills, and crumpled, scraped corners once the car has been hit
function wearPaint(m, u) {
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = 'uniform float uDmg; varying vec3 vCp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vCp = position;
      { float e = smoothstep(1.35, 2.3, abs(position.z)) * uDmg; vec3 w = sin(position.yzx * vec3(17.0, 13.0, 19.0) + position.zxy * 9.0);
        transformed += vec3(w.x * 0.03, w.y * 0.03 - 0.015, -sign(position.z) * (0.03 + 0.035 * w.z)) * e; }`);
    sh.fragmentShader = 'uniform float uDmg, uDirt; varying vec3 vCp;\nfloat cn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); vec4 a = vec4(0.0, 57.0, 113.0, 170.0) + dot(i, vec3(1.0, 57.0, 113.0)); vec4 h0 = fract(sin(a) * 437.585), h1 = fract(sin(a + 1.0) * 437.585); vec4 m = mix(h0, h1, f.x); vec2 n = mix(m.xz, m.yw, f.y); return mix(n.x, n.y, f.z); }\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      float gr = 0.0;
      if (uDirt > 0.05) { float n1 = cn(vCp * 17.0) * 0.45 + cn(vCp * 60.0) * 0.55; float lo = 1.0 - smoothstep(0.1, 0.95, vCp.y) + 0.35 * smoothstep(1.2, 2.4, vCp.z); gr = clamp(uDirt * (lo * 1.3 + 0.25) * smoothstep(0.25, 0.75, n1 + 0.35 * lo * uDirt), 0.0, 0.85); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.165, 0.12), gr); }
      if (uDmg > 0.02) { float sc = cn(vCp * vec3(6.0, 40.0, 5.0)); float e2 = smoothstep(1.2, 2.3, abs(vCp.z)) + 0.5 * smoothstep(0.85, 1.0, abs(vCp.x)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13), clamp(smoothstep(1.02 - uDmg * 0.75, 1.1 - uDmg * 0.6, sc * 0.75 + e2 * 0.3), 0.0, 0.85)); }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.95, gr);');
  };
  m.customProgramCacheKey = () => 'carpaint';
}

let ENV = null;

// Reflection environment for the cars: the game's sky, a tree line on the horizon, the park below and
// a bright (HDR) sun, prefiltered for rough and glossy surfaces.
export function setCarEnvironment(renderer, sunDir, sky = null) {
  const sc = new T3.Scene();
  const geo = new T3.SphereGeometry(50, 48, 24);
  const pa = geo.attributes.position, cols = [];
  const cTop = new T3.Color(sky ? sky.top : '#4f8fd6'), cHor = new T3.Color(sky ? sky.hor : '#d9e7f3'), cTree = new T3.Color('#2c3d25'), cGround = new T3.Color('#55663f'), cRoad = new T3.Color('#3a3b3d'), c = new T3.Color();
  for (let k = 0; k < pa.count; k++) {
    const y = pa.getY(k) / 50, az = Math.atan2(pa.getZ(k), pa.getX(k));
    const tree = 0.07 + 0.035 * Math.sin(az * 9) + 0.02 * Math.sin(az * 23 + 1);
    if (y > tree) c.copy(cHor).lerp(cTop, Math.pow((y - tree) / (1 - tree), 0.6));
    else if (y > 0) c.copy(cTree);
    else c.copy(cGround).lerp(cRoad, Math.min(1, -y * 3));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new T3.Float32BufferAttribute(cols, 3));
  sc.add(new T3.Mesh(geo, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide })));
  const sunM = new T3.MeshBasicMaterial(); const sk = sky ? Math.max(0.02, sky.sunI / 0.95) : 1; sunM.color.setRGB(30 * sk, 27 * sk, 22 * sk);
  if (sky && sky.dim) { cTree.multiplyScalar(sky.dim); cGround.multiplyScalar(sky.dim); cRoad.multiplyScalar(sky.dim); }
  const sun = new T3.Mesh(new T3.SphereGeometry(2.2, 12, 8), sunM); sun.position.copy(sunDir).normalize().multiplyScalar(45); sc.add(sun);
  const pm = new T3.PMREMGenerator(renderer);
  ENV = pm.fromScene(sc, 0.02).texture;
  pm.dispose(); geo.dispose();
}

// The four silhouettes, one for each engine layout. Along the car: [z, widest half-width, shoulder half-width, shoulder height, centre height]
// 0: front engine, long high bonnet, upright nose, short tail   1: mid engine wedge, cabin well forward, high flat deck
// 2: rear engine, tall round front wings, roof falling to the bumper, very wide hips   3: mid engine, pointed nose, waisted doors, muscular rear wings
const SHAPE = [
  { st: [[-2.38, 0.80, 0.76, 0.57, 0.62], [-2.24, 0.95, 0.90, 0.68, 0.71], [-1.85, 1.02, 0.97, 0.80, 0.80], [-1.43, 1.03, 0.98, 0.86, 0.85], [-0.95, 0.99, 0.93, 0.85, 0.89], [-0.30, 0.96, 0.90, 0.88, 0.92], [0.35, 0.97, 0.91, 0.91, 0.93], [0.80, 1.02, 0.96, 0.95, 0.95], [1.22, 1.05, 1.00, 0.98, 0.96], [1.75, 1.03, 0.97, 0.98, 0.98], [2.20, 0.98, 0.92, 0.98, 1.01], [2.46, 0.93, 0.88, 0.96, 1.01]],
    gh: [[-0.44, 0.80, 0.86, 0.80, 0.02], [0.06, 0.79, 0.90, 0.61, 1.17], [0.36, 0.78, 0.91, 0.61, 1.245], [0.86, 0.77, 0.93, 0.59, 1.235], [1.32, 0.72, 0.95, 0.50, 1.12], [1.95, 0.62, 0.98, 0.32, 1.01]], cab: 0.34, lampY: 0 },
  { st: [[-2.38, 0.76, 0.68, 0.35, 0.37], [-2.24, 0.93, 0.86, 0.46, 0.46], [-1.85, 1.00, 0.94, 0.64, 0.55], [-1.43, 1.02, 0.95, 0.75, 0.60], [-0.95, 0.98, 0.90, 0.74, 0.70], [-0.30, 0.95, 0.86, 0.80, 0.82], [0.35, 0.97, 0.88, 0.87, 0.90], [0.80, 1.03, 0.97, 0.93, 0.96], [1.22, 1.06, 1.01, 0.96, 1.00], [1.75, 1.05, 0.99, 0.98, 1.02], [2.20, 1.01, 0.96, 0.97, 1.00], [2.46, 0.97, 0.92, 0.94, 0.96]],
    gh: [[-1.04, 0.77, 0.70, 0.77, 0.02], [-0.52, 0.77, 0.80, 0.56, 1.05], [-0.22, 0.76, 0.84, 0.57, 1.145], [0.28, 0.75, 0.89, 0.55, 1.15], [0.80, 0.68, 0.94, 0.44, 1.10], [1.62, 0.50, 1.00, 0.26, 1.03]], cab: -0.32 },
  { st: [[-2.38, 0.70, 0.62, 0.43, 0.45], [-2.24, 0.88, 0.79, 0.61, 0.54], [-1.85, 0.99, 0.88, 0.83, 0.60], [-1.43, 1.02, 0.89, 0.91, 0.65], [-0.95, 0.96, 0.86, 0.85, 0.74], [-0.30, 0.93, 0.85, 0.86, 0.86], [0.35, 0.95, 0.88, 0.90, 0.91], [0.80, 1.04, 0.95, 0.95, 0.93], [1.22, 1.08, 1.00, 0.99, 0.95], [1.75, 1.07, 0.98, 0.97, 0.94], [2.20, 1.01, 0.92, 0.89, 0.90], [2.46, 0.90, 0.82, 0.78, 0.81]],
    gh: [[-0.74, 0.78, 0.79, 0.78, 0.02], [-0.26, 0.78, 0.86, 0.58, 1.12], [0.06, 0.77, 0.88, 0.59, 1.225], [0.52, 0.76, 0.90, 0.57, 1.225], [1.10, 0.70, 0.93, 0.48, 1.12], [2.12, 0.56, 0.90, 0.34, 0.92]], cab: 0.0 },
  { st: [[-2.38, 0.60, 0.52, 0.34, 0.42], [-2.24, 0.84, 0.76, 0.48, 0.52], [-1.85, 1.00, 0.91, 0.75, 0.58], [-1.43, 1.03, 0.93, 0.85, 0.63], [-0.95, 0.96, 0.86, 0.78, 0.72], [-0.30, 0.91, 0.83, 0.77, 0.82], [0.35, 0.93, 0.83, 0.81, 0.89], [0.80, 1.04, 0.94, 0.93, 0.94], [1.22, 1.09, 1.00, 1.02, 0.97], [1.75, 1.07, 0.98, 1.01, 0.97], [2.20, 0.99, 0.91, 0.95, 0.94], [2.46, 0.86, 0.80, 0.87, 0.88]],
    gh: [[-0.94, 0.75, 0.71, 0.75, 0.02], [-0.42, 0.75, 0.80, 0.53, 1.06], [-0.10, 0.74, 0.84, 0.55, 1.165], [0.36, 0.73, 0.88, 0.52, 1.165], [0.90, 0.64, 0.93, 0.40, 1.08], [1.78, 0.46, 0.97, 0.22, 0.985]], cab: -0.20 },
];
const SPONS = ['HALCYON OIL', 'NORTHGATE', 'LARKSPUR AIR', 'COPPERHILL', 'VANTARO TOOLS', 'BRIGHTWATER', 'ORBEN TYRES', 'KESTREL COFFEE'];
function decalTex(number, cls, size, name) { // number plates, sponsor strips and the windscreen banner of one car
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'); x.scale(size / 512, size / 512); const nn = typeof number === 'number' ? number : 3;
  x.fillStyle = '#fdfdfb'; x.beginPath(); x.moveTo(14, 8); x.lineTo(248, 8); x.lineTo(242, 248); x.lineTo(8, 248); x.fill(); x.fillStyle = cls === 'GT4' ? '#1c6fd0' : '#c3101a'; x.fillRect(9, 206, 234, 42); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'italic 800 34px "Barlow Condensed",Arial,sans-serif'; x.fillText(cls || 'GT3', 126, 239);
  x.fillStyle = '#121316'; x.font = 'italic 800 176px "Barlow Condensed","Arial Narrow",Arial,sans-serif'; x.fillText(String(number), 126, 174, 214);
  const strip = (y, text, bg, fg, h = 60) => { if (bg) { x.fillStyle = bg; x.fillRect(2, y + 2, 508, h - 4); } x.fillStyle = fg; x.font = `800 ${h - 16}px "Barlow Condensed",Arial,sans-serif`; x.fillText(text, 256, y + h - 15, 490); };
  strip(256, SPONS[nn % 8], null, '#ffffff'); strip(320, name || SPONS[(nn * 3 + 1) % 8], 'rgba(12,13,15,0.92)', '#f5f5f2'); strip(384, name || 'CURVA GT3', '#c3101a', '#ffffff'); strip(448, SPONS[(nn * 5 + 3) % 8], null, '#101114');
  const t = new T3.CanvasTexture(c); t.anisotropy = 4; return t;
}
const DC = { num: [0, 0, 252, 252], s1: [0, 256, 512, 60], s2: [0, 320, 512, 60], ban: [0, 384, 512, 60], s3: [0, 448, 512, 60] };
let WHEELS = {};
function wheelParts(hi) { // tyre, one-piece rim with ten split spokes, centre lock, and the disc with its caliper
  if (WHEELS[hi]) return WHEELS[hi];
  const seg = hi ? 40 : 22, TP = [[0.236, 0.118], [0.250, 0.150], [0.300, 0.163], [0.338, 0.155], [0.353, 0.130], [0.355, 0.06], [0.355, -0.06], [0.353, -0.130], [0.338, -0.155], [0.300, -0.163], [0.250, -0.150], [0.236, -0.118]].map(([a, b]) => new T3.Vector2(a, b));
  const tyre = new T3.LatheGeometry(TP, seg); tyre.rotateZ(Math.PI / 2);
  const list = [], add = (g, col) => { const q = g.index ? g.toNonIndexed() : g, n = q.attributes.position.count, c = new T3.Color(col), a = new Float32Array(n * 3); for (let k = 0; k < n; k++) c.toArray(a, k * 3); q.setAttribute('color', new T3.BufferAttribute(a, 3)); list.push(q); };
  const barrel = new T3.LatheGeometry([[0.236, 0.122], [0.226, 0.118], [0.216, 0.09], [0.205, 0.0], [0.216, -0.09], [0.226, -0.118], [0.236, -0.122]].map(([a, b]) => new T3.Vector2(a, b)), seg); barrel.rotateZ(Math.PI / 2); add(barrel, '#55595e');
  const lip = new T3.TorusGeometry(0.231, 0.007, 6, seg); lip.rotateY(Math.PI / 2); for (const s of [-1, 1]) { const l = lip.clone(); l.translate(s * 0.119, 0, 0); add(l, '#c3c7cb'); }
  for (const s of [-1, 1]) { for (let k = 0; k < 10; k++) for (const o of hi ? [-0.085, 0.085] : [0]) { const g = new T3.BoxGeometry(0.02, 0.185, hi ? 0.016 : 0.034); g.translate(0, 0.137, 0); g.applyMatrix4(new T3.Matrix4().makeRotationZ(-s * 0.16)); g.applyMatrix4(new T3.Matrix4().makeRotationX(o * 0.9)); g.applyMatrix4(new T3.Matrix4().makeRotationX(k / 10 * Math.PI * 2)); g.translate(s * 0.074, 0, 0); add(g, k % 2 ? '#a9aeb3' : '#b9bec3'); }
    const hub = new T3.CylinderGeometry(0.05, 0.062, 0.035, 16); hub.rotateZ(-s * Math.PI / 2); hub.translate(s * 0.082, 0, 0); add(hub, '#33363a'); const nut = new T3.CylinderGeometry(0.026, 0.03, 0.03, 6); nut.rotateZ(-s * Math.PI / 2); nut.translate(s * 0.108, 0, 0); add(nut, '#c99a2c'); }
  const rim = joinGeo(list, true);
  const disc = new T3.CylinderGeometry(0.192, 0.192, 0.03, hi ? 32 : 18); disc.rotateZ(Math.PI / 2);
  const cal = new T3.CylinderGeometry(0.205, 0.205, 0.085, 10, 1, false, 0, 1.1); cal.rotateZ(Math.PI / 2);
  return (WHEELS[hi] = { tyre, rim, disc, cal });
}
function joinGeo(list, col) {
  const gs = list.map((g) => g.index ? g.toNonIndexed() : g); let n = 0; for (const g of gs) n += g.attributes.position.count; const o = new T3.BufferGeometry();
  for (const [k, w] of [['position', 3], ['normal', 3], ...(col ? [['color', 3]] : [])]) { const a = new Float32Array(n * w); let q = 0; for (const g of gs) { a.set(g.attributes[k].array, q); q += g.attributes[k].array.length; } o.setAttribute(k, new T3.BufferAttribute(a, w)); } return o;
}

export function makeCar(color, number, accent = '#111111', look = null, livery = null) {
  const LK = look || { nose: 0, cab: 0, tail: 0, lights: 'bar' };
  const SH = SHAPE[LK.nose] || SHAPE[0], hiQ = !!(livery && livery.hero);
  const car = new T3.Group();
  const body = new T3.Group(); car.add(body);
  // physically based: clear-coated metallic paint, satin carbon, tinted glass (reflections from ENV)
  const envMap = ENV;
  // (paint is darkened a little: sun, sky and reflections together would clip saturated colours flat)
  const hero = !!(livery && livery.hero), wearU = { uDirt: { value: 0 }, uDmg: { value: 0 } };
  const style = livery ? livery.style : (number > 0 ? LIVERIES[1 + (number * 7) % (LIVERIES.length - 1)][0] : 'twin'), c2 = livery && livery.c2 ? livery.c2 : lum(color) > 0.62 ? '#16181c' : (number % 3 ? '#f2f2ee' : '#15171a');
  const art = livery && livery.art; const atlas = paintAtlas(color, c2, style, LK, hero ? 2048 : 512, art);
  const paint = new T3.MeshPhysicalMaterial({ color: '#bdbdbd', map: atlas, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.05, envMap, side: T3.DoubleSide });
  wearPaint(paint, wearU); if (art) setFinish(paint, art.fin);
  const carbon = new T3.MeshStandardMaterial({ color: '#16171a', metalness: 0.25, roughness: 0.45, envMap });
  const glass = new T3.MeshStandardMaterial({ color: '#0a1118', metalness: 0.1, roughness: 0.04, envMap, envMapIntensity: 1.6, transparent: true, opacity: 0.62 });
  const accentM = new T3.MeshStandardMaterial({ color: art ? art.c3 : accent, metalness: 0.3, roughness: 0.4, envMap });

  // Body: lofted through cross-sections from nose (-z) to tail, with wheel-arch cut-outs and flared fenders.
  // Station: [z, bottom half-width, bottom y, max half-width, y at max, shoulder half-width, shoulder y, centre-top y]
  const ST = SH.st.map(([z, wm, wt, yt, yc], k, A) => { const nose = z < -2.3, tail = z > 2.4, e = k === 0 ? 0.17 : k === 1 ? 0.12 : tail ? 0.36 : z > 2 ? 0.235 : 0.13; return [z, wm * (nose ? 0.92 : 0.945), e, wm, nose ? 0.17 + (yt - 0.17) * 0.45 : z > 0.7 ? 0.56 : 0.46, wt, yt, yc]; });
  // smooth curves through the control points, both around each section and along the car
  const cr = (a, b, d, e, t) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  const sub = hero ? 4 : 2;
  const halfOf = (st) => {
    const [z, wb, yb, wm, ym, wt, yt, yc] = st;
    const half = [[0, yb], [wb * 0.93, yb], [wb, yb + 0.035], [wm, Math.max(ym, yb + 0.06)], [wt, Math.max(yt, yb + 0.1)], [wt * 0.55, (yt + yc) / 2 + 0.015], [0, yc]];
    const fineH = [half[0], half[1]];
    for (let k = 1; k < half.length - 1; k++) { const a = half[k - 1], b = half[k], d = half[k + 1], e = half[k + 2] || [-half[k][0], half[k][1]]; for (let q = 1; q <= sub; q++) { const t = q / sub; fineH.push([Math.max(0, cr(k === 1 ? b[0] : a[0], b[0], d[0], e[0], t)), cr(k === 1 ? b[1] : a[1], b[1], d[1], e[1], t)]); } }
    fineH[fineH.length - 1] = half[half.length - 1];
    return fineH;
  };
  const ring = (st) => {
    const z = st[0], fineH = halfOf(st), pts = [];
    for (let k = fineH.length - 1; k >= 1; k--) pts.push([-fineH[k][0], fineH[k][1], z]);
    for (let k = 0; k < fineH.length; k++) pts.push([fineH[k][0], fineH[k][1], z]);
    return pts; // from top centre (left side) round the bottom to top centre (right side)
  };
  const loft = (rings, capEnds = true) => {
    const pos = [], idx = [], M = rings[0].length;
    for (const r of rings) for (const p of r) pos.push(p[0], p[1], p[2]);
    for (let k = 0; k < rings.length - 1; k++) for (let j = 0; j < M - 1; j++) {
      const a = k * M + j, b = a + 1, c = a + M, d = c + 1; idx.push(a, c, b, b, c, d);
    }
    if (capEnds) for (const [k, flip] of [[0, true], [rings.length - 1, false]]) {
      const base = k * M; for (let j = 1; j < M - 1; j++) flip ? idx.push(base, base + j, base + j + 1) : idx.push(base, base + j + 1, base + j);
    }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  // along the car: the arches are cut as true circles round the wheels
  const flat = ST.map((s) => { const q = s.slice(); if (Math.abs(q[0] + 1.43) < 0.5 || Math.abs(q[0] - 1.22) < 0.5) q[2] = 0.13; return q; });
  const fine = [], zs = []; { const step = hero ? 0.055 : 0.1; for (let z = -2.38; z < 2.455; z += step) zs.push(z); for (const w of [-1.43, 1.22]) for (const e of [-0.452, -0.44, 0.44, 0.452]) zs.push(w + e); zs.sort((a, b) => a - b); }
  const station = (z) => {
    let k = 0; while (k < flat.length - 2 && flat[k + 1][0] <= z) k++;
    const b = flat[k], d = flat[k + 1], a = flat[Math.max(0, k - 1)], e = flat[Math.min(flat.length - 1, k + 2)], t = (z - b[0]) / (d[0] - b[0]);
    const s = b.map((v, n) => n === 0 ? z : n === 2 ? v + (d[n] - v) * t : cr(a[n], v, d[n], e[n], t));
    for (const w of [-1.43, 1.22]) { const dz = Math.abs(z - w); if (dz < 0.45) { s[2] = Math.max(s[2], 0.31 + Math.sqrt(0.45 * 0.45 - dz * dz)); s[3] += 0.03 * (1 - (dz / 0.45) ** 4); } }
    return s;
  };
  for (const z of zs) fine.push(station(z));
  fine.push(ST[ST.length - 1]);
  body.add(new T3.Mesh(loft(fine.map(ring)), paint));
  // where the skin is: half-width at a height on the flank, height at a half-width on top (for decals, lamps and trim that follow it)
  const flank = (z, y) => { const h = halfOf(station(z)); for (let k = h.length - 1; k > 0; k--) { const a = h[k], b = h[k - 1]; if (a[1] >= y && b[1] < y && a[0] > 0.3) return a[0] + (b[0] - a[0]) * (a[1] - y) / Math.max(1e-6, a[1] - b[1]); } return h.reduce((m, q) => Math.max(m, q[0]), 0); };
  const deck = (z, x) => { const h = halfOf(station(Math.max(-2.38, Math.min(2.45, z)))), X = Math.abs(x); for (let k = h.length - 1; k > 0; k--) { const a = h[k], b = h[k - 1]; if (a[0] <= X && b[0] > X) return a[1] + (b[1] - a[1]) * (X - a[0]) / Math.max(1e-6, b[0] - a[0]); } return h[h.length - 1][1]; };
  const patch = (f, uv, nu, nv) => { const p = [], t = [], ix = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { p.push(...f(i / nu, j / nv)); t.push((uv[0] + uv[2] * i / nu) / 512, 1 - (uv[1] + uv[3] * j / nv) / 512); } for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; ix.push(a, c, b, b, c, d); } const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(t, 2)); g.setIndex(ix); g.computeVertexNormals(); return g; };
  const GH = SH.gh.map((g) => g.slice());
  const ghRing = ([z, wb, yb, wt, yt]) => { const top = Math.max(yt, yb + 0.02); return [[-wt * 0.2, top + 0.015, z], [-wt, top, z], [-wb, yb, z], [wb, yb, z], [wt, top, z], [wt * 0.2, top + 0.015, z]]; };
  body.add(new T3.Mesh(loft(GH.map(ghRing)), glass));
  const RF = [[GH[1][0] + 0.17, GH[1][3] + 0.015, GH[1][4] + 0.055], [GH[2][0], GH[2][3] + 0.02, GH[2][4] + 0.006], [(GH[2][0] + GH[3][0]) / 2, GH[2][3] + 0.02, Math.max(GH[2][4], GH[3][4]) + 0.014], [GH[3][0], GH[3][3] + 0.02, GH[3][4] + 0.006], [GH[3][0] + 0.26, GH[3][3] - 0.02, (GH[3][4] * 0.5 + GH[4][4] * 0.5) + 0.022]];
  const rfRing = ([z, w, y]) => [[-w, y - 0.03, z], [-w * 0.6, y + 0.006, z], [0, y + 0.012, z], [w * 0.6, y + 0.006, z], [w, y - 0.03, z]];
  body.add(new T3.Mesh(loft(RF.map(rfRing), false), paint));
  const rod = (a, b, r, m) => { const va = new T3.Vector3(...a), vb = new T3.Vector3(...b), o = new T3.Mesh(new T3.CylinderGeometry(r, r, va.distanceTo(vb), 6), m); o.position.copy(va).add(vb).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(new T3.Vector3(0, 1, 0), vb.sub(va).normalize()); body.add(o); };
  const shell = new T3.Group(), rodS = (a, b, r, m) => { rod(a, b, r, m); shell.add(body.children[body.children.length - 1]); }; // (its own mesh: hidden from the driver's seat, which has its own trim)
  for (const sx of [-1, 1]) { // windscreen pillars, door frame, rear pillar
    const G = (k, top) => top ? [sx * (GH[k][3] + 0.005), GH[k][4] + 0.004, GH[k][0]] : [sx * (GH[k][1] + 0.005), GH[k][2] + 0.01, GH[k][0]];
    rodS(G(1, 1), [sx * GH[0][1], GH[0][2] + 0.02, GH[0][0] + 0.03], 0.026, paint); rodS(G(1, 1), G(2, 1), 0.024, paint); rodS(G(2, 1), G(3, 1), 0.024, paint); rodS(G(3, 1), G(4, 1), 0.026, paint); rodS(G(4, 1), G(5, 1), 0.026, paint); rod(G(3, 1), G(3, 0), 0.022, carbon);
  }
  if (hero) rod([0.02, GH[0][2] + 0.13, GH[0][0] + 0.17], [0.3, GH[0][2] + 0.09, GH[0][0] + 0.09], 0.008, carbon); // wiper
  const decT = decalTex(number, LK.cls, hero ? 1024 : 512, art && art.name ? art.name.toUpperCase() : ''), numMat = new T3.MeshStandardMaterial({ map: decT, transparent: true, roughness: 0.35, metalness: 0.05, envMap, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: T3.DoubleSide });
  const cz = SH.cab, roofY = Math.max(GH[2][4], GH[3][4]) + 0.034;
  body.add(new T3.Mesh(patch((u, v) => [(u - 0.5) * 0.56, roofY, (GH[2][0] + GH[3][0]) / 2 + (v - 0.5) * 0.5], DC.num, 1, 1), numMat));
  // side decals: read forwards from both sides
  const side = (sx, z0, z1, y0, y1, uv, nu) => body.add(new T3.Mesh(patch((u, v) => { const z = sx > 0 ? z1 + (z0 - z1) * u : z0 + (z1 - z0) * u, y = y1 + (y0 - y1) * v; return [sx * (flank(z, y) + 0.007), y, z]; }, uv, nu, 5), numMat));
  for (const sx of [-1, 1]) { side(sx, -0.24 + cz * 0.6, 0.24 + cz * 0.6, 0.30, 0.76, DC.num, 4); side(sx, -0.80, 0.68, 0.145, 0.265, DC.s2, 10); side(sx, 1.72, 2.36, 0.62, 0.74, DC.s1, 6); }
  { const zb = LK.nose === 0 ? -1.05 : -1.30; body.add(new T3.Mesh(patch((u, v) => { const x = (0.5 - u) * 0.92, z = zb - (v - 0.5) * 0.17; return [x, deck(z, x) + 0.008, z]; }, DC.s1, 8, 2), numMat)); }
  { const a = GH[1], b = GH[2], e = GH[0]; body.add(new T3.Mesh(patch((u, v) => { const t = v * 0.24, y = a[4] + 0.03 - t * (a[4] - e[2]), z = a[0] - 0.02 + t * (e[0] - a[0]), w = a[3] + (e[1] - a[3]) * t; return [(0.5 - u) * 2 * w * 0.98, y, z - 0.012]; }, DC.ban, 2, 1), numMat)); }
  // carbon lips round the wheel arches
  for (const w of [-1.43, 1.22]) for (const sx of [-1, 1]) { const g = new T3.TorusGeometry(0.455, 0.02, 5, hero ? 26 : 14, Math.PI * 0.94); g.rotateZ(Math.PI * 0.03); g.rotateY(Math.PI / 2); const p = g.attributes.position; for (let k = 0; k < p.count; k++) { const z = p.getZ(k), y = p.getY(k) + 0.31; p.setXYZ(k, sx * (flank(w + Math.max(-0.44, Math.min(0.44, z)), Math.max(0.2, y + 0.03)) + 0.004) + p.getX(k), y, w + z); } g.computeVertexNormals(); body.add(new T3.Mesh(g, carbon)); }
  // the driver, the seat and the roll cage, seen through the glass
  { const dark = new T3.MeshStandardMaterial({ color: '#1d1f23', roughness: 0.85, envMap }), z0 = GH[2][0] + 0.17, put = (g, m, x, y, z) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); shell.add(o); }; const hs = GH[2][4] - 0.225;
    put(new T3.SphereGeometry(0.135, 16, 12), accentM, -0.35, hs, z0); put(new T3.BoxGeometry(0.2, 0.07, 0.06), dark, -0.35, hs + 0.01, z0 - 0.11); put(new T3.BoxGeometry(0.46, 0.2, 0.26), dark, -0.35, hs - 0.21, z0 + 0.03); put(new T3.BoxGeometry(0.36, 0.38, 0.09), dark, -0.35, hs - 0.02, z0 + 0.19); put(new T3.BoxGeometry(1.3, 0.05, 0.4), dark, 0, GH[0][2] + 0.09, GH[0][0] + 0.42);
    const bar = (a, b) => rodS(a, b, 0.02, dark), T = GH[3], Q = GH[4], tz = T[0] - 0.05; bar([-T[3] + 0.05, T[4] - 0.04, tz], [T[3] - 0.05, T[4] - 0.04, tz]); for (const s of [-1, 1]) { bar([s * (T[3] - 0.05), T[4] - 0.04, tz], [s * (T[1] - 0.06), T[2], tz]); bar([s * (T[3] - 0.05), T[4] - 0.04, tz], [s * 0.36, Q[2] + 0.02, Q[0] + 0.2]); bar([s * (T[3] - 0.05), T[4] - 0.05, tz], [s * (GH[1][3] - 0.04), GH[1][4] - 0.03, GH[1][0] + 0.08]); } bar([-T[3] + 0.06, T[4] - 0.05, tz], [T[1] - 0.08, T[2], tz]); }
  // inner arches: nothing shows through from one side to the other
  for (const z of [-1.43, 1.22]) { const y1 = Math.min(0.76, deck(z - 0.42, 0) - 0.05, deck(z + 0.42, 0) - 0.05), w = new T3.Mesh(new T3.BoxGeometry(1.30, y1 - 0.14, 0.9), carbon); w.position.set(0, (y1 + 0.14) / 2, z); body.add(w); for (const sx of [-1, 1]) { const e = Math.min(0.80, deck(z, 0.72) - 0.05), q = new T3.Mesh(new T3.BoxGeometry(0.28, e - 0.2, 0.5), carbon); q.position.set(sx * 0.6, (e + 0.2) / 2, z); body.add(q); } }
  { const f = new T3.Mesh(new T3.BoxGeometry(1.56, 0.24, 0.5), carbon); f.position.set(0, 0.29, 2.18); body.add(f); }
  // splitter, diffuser, side skirts
  const split = new T3.Mesh(new T3.BoxGeometry(1.92, 0.03, 0.46), carbon); split.position.set(0, 0.085, -2.3); body.add(split); for (const sx of [-1, 1]) { const f = new T3.Mesh(new T3.BoxGeometry(0.02, 0.11, 0.40), carbon); f.position.set(sx * 0.955, 0.13, -2.28); body.add(f); }
  for (const sx of [-1, 1]) for (const [y, z] of [[0.27, -2.12], [0.40, -2.06]]) { const cn = new T3.Mesh(new T3.BoxGeometry(0.15, 0.012, 0.30), carbon); cn.position.set(sx * (flank(z, y) + 0.045), y, z); cn.rotation.set(0.3, sx * 0.22, -sx * 0.12); body.add(cn); } // dive planes
  const diff = new T3.Mesh(new T3.BoxGeometry(1.6, 0.05, 0.5), carbon); diff.position.set(0, 0.16, 2.3); diff.rotation.x = -0.25; body.add(diff);
  for (const sx of [-0.5, 0, 0.5]) { const fin = new T3.Mesh(new T3.BoxGeometry(0.02, 0.18, 0.45), carbon); fin.position.set(sx, 0.2, 2.3); body.add(fin); }
  for (const sx of [-1, 1]) { const sk = new T3.Mesh(new T3.BoxGeometry(0.08, 0.1, 1.5), carbon); sk.position.set(sx * 0.93, 0.13, -0.08); body.add(sk); }
  // rear wing
  const foil = (span, ch, th, camber) => { // an upside-down aerofoil
    const pr = []; for (let k = 0; k <= 7; k++) { const t = k / 7; pr.push([ch * (t - 0.5), -camber * Math.sin(Math.PI * t) + th * Math.sqrt(t) * (1 - t)]); } for (let k = 6; k >= 1; k--) { const t = k / 7; pr.push([ch * (t - 0.5), -camber * Math.sin(Math.PI * t) - th * Math.sqrt(t) * (1 - t)]); } pr.push(pr[0]);
    return loft([-1, 1].map((s) => pr.map(([z, y]) => [s * span / 2, y, z])));
  };
  const wing = new T3.Mesh(foil(1.86, 0.36, 0.09, 0.045), carbon); wing.position.set(0, 1.30, 2.12); wing.rotation.x = -0.12; body.add(wing);
  const flap = new T3.Mesh(foil(1.86, 0.15, 0.04, 0.015), accentM); flap.position.set(0, 1.375, 2.31); flap.rotation.x = -0.45; body.add(flap);
  for (const sx of [-1, 1]) {
    const ep = new T3.Mesh(new T3.BoxGeometry(0.03, 0.34, 0.55), carbon); ep.position.set(sx * 0.94, 1.27, 2.17); body.add(ep);
rod([sx * 0.42, 0.93, 1.80], [sx * 0.42, 1.30, 1.86], 0.02, carbon); rod([sx * 0.42, 1.30, 1.86], [sx * 0.42, 1.375, 2.02], 0.018, carbon); rod([sx * 0.42, 0.94, 1.98], [sx * 0.42, 1.36, 2.04], 0.014, carbon); // swan-neck mounts
  }
  // mirrors
  for (const sx of [-1, 1]) { const mi = new T3.Mesh(new T3.SphereGeometry(0.1, 12, 8), paint); mi.scale.set(1.05, 0.55, 0.75); mi.position.set(sx * 0.96, GH[0][2] + 0.16, GH[0][0] + 0.26); body.add(mi); rod([sx * 0.78, GH[0][2] + 0.03, GH[0][0] + 0.22], [sx * 0.92, GH[0][2] + 0.15, GH[0][0] + 0.25], 0.012, carbon); }
  // lights
  const head = new T3.MeshBasicMaterial({ color: '#fff9e8' });
  { const lamp = (q, m = head, up = 0.012) => { for (const sx of [-1, 1]) body.add(new T3.Mesh(patch((u, v) => { const a = [q[0][0] + (q[1][0] - q[0][0]) * u, q[0][1] + (q[1][1] - q[0][1]) * u], b = [q[3][0] + (q[2][0] - q[3][0]) * u, q[3][1] + (q[2][1] - q[3][1]) * u], x = a[0] + (b[0] - a[0]) * v, z = a[1] + (b[1] - a[1]) * v; return [sx * x, deck(z, x) + up, z]; }, [0, 0, 1, 1], 5, 2), m)); }, dk = new T3.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.15, metalness: 0.4, envMap, side: T3.DoubleSide }); head.side = T3.DoubleSide;
    if (LK.nose === 0) { lamp([[0.46, -2.33], [0.82, -2.28], [0.88, -2.10], [0.50, -2.19]], dk, 0.006); lamp([[0.50, -2.305], [0.80, -2.262], [0.81, -2.236], [0.51, -2.278]]); lamp([[0.52, -2.236], [0.84, -2.175], [0.85, -2.150], [0.53, -2.212]]); }
    else if (LK.nose === 1) { lamp([[0.44, -2.32], [0.80, -2.26], [0.90, -1.92], [0.60, -2.10]], dk, 0.006); lamp([[0.48, -2.29], [0.70, -2.20], [0.69, -2.17], [0.48, -2.265]]); lamp([[0.69, -2.20], [0.80, -2.225], [0.80, -2.198], [0.69, -2.17]]); lamp([[0.69, -2.20], [0.72, -2.20], [0.86, -1.97], [0.84, -1.97]]); }
    else if (LK.nose === 2) { for (const sx of [-1, 1]) { const y = deck(-2.10, 0.68), o = new T3.Group(); const add = (g, m, z) => { const e = new T3.Mesh(g, m); e.rotation.x = -0.55; e.rotation.order = 'YXZ'; e.rotation.y = -sx * 0.22; e.position.set(sx * 0.70, y + 0.012 - z * 0.52, -2.185 + z); body.add(e); }; const bowl = new T3.SphereGeometry(0.135, 20, 10, 0, 6.3, 0, 1.5); bowl.rotateX(-Math.PI / 2); bowl.scale(1, 1.08, 0.42); add(bowl, dk, 0.02); add(new T3.TorusGeometry(0.098, 0.012, 6, 28), head, -0.018); const c = new T3.SphereGeometry(0.045, 12, 8); c.scale(1, 1, 0.5); add(c, head, -0.028); } }
    else { lamp([[0.40, -2.27], [0.52, -2.30], [0.90, -1.80], [0.80, -1.86]], dk, 0.006); lamp([[0.44, -2.262], [0.49, -2.275], [0.84, -1.84], [0.81, -1.86]]); } }
  const tailMat = new T3.MeshBasicMaterial({ color: '#7a0b0b' });
  {
    // the tail: a recessed dark panel with the lights of this body style, mesh outlets, exhausts and a bumper lip
    const add = (g, m, x, y, z, rx = 0, rz = 0) => { const o = new T3.Mesh(g, m); o.position.set(x, y, z); o.rotation.x = rx; o.rotation.z = rz; body.add(o); return o; };
    const box = (w, h, d) => new T3.BoxGeometry(w, h, d), black = new T3.MeshStandardMaterial({ color: '#0b0c0e', metalness: 0.2, roughness: 0.75, envMap }), steel = new T3.MeshStandardMaterial({ color: '#8d9196', metalness: 0.9, roughness: 0.3, envMap });
    add(box(1.52, 0.17, 0.03), black, 0, 0.735, 2.462);
    add(box(1.36, 0.17, 0.03), black, 0, 0.40, 2.462); // diffuser throat
    for (const sx of [-1, 1]) { add(box(0.26, 0.13, 0.03), black, sx * 0.60, 0.575, 2.464); for (const h of [-0.035, 0.005, 0.045]) add(box(0.25, 0.008, 0.02), steel, sx * 0.60, 0.575 + h, 2.474); }
    for (const x of [-0.56, -0.28, 0.28, 0.56]) add(box(0.02, 0.2, 0.36), carbon, x, 0.32, 2.36);
    add(box(1.66, 0.022, 0.1), carbon, 0, 0.90, 2.45, -0.25); // tail lip
    if (LK.lights === 'bar') { add(box(1.46, 0.045, 0.03), tailMat, 0, 0.775, 2.482); for (const sx of [-1, 1]) add(box(0.05, 0.12, 0.03), tailMat, sx * 0.71, 0.725, 2.482); }
    else if (LK.lights === 'y') for (const sx of [-1, 1]) { add(box(0.34, 0.036, 0.03), tailMat, sx * 0.54, 0.785, 2.482, 0, sx * 0.16); add(box(0.34, 0.036, 0.03), tailMat, sx * 0.54, 0.695, 2.482, 0, -sx * 0.16); add(box(0.12, 0.036, 0.03), tailMat, sx * 0.31, 0.74, 2.482); }
    else if (LK.lights === 'line') { add(box(1.56, 0.022, 0.03), tailMat, 0, 0.80, 2.482); for (const sx of [-1, 1]) add(box(0.30, 0.05, 0.03), tailMat, sx * 0.60, 0.755, 2.482); }
    else for (const sx of [-1, 1]) for (const x of [0.40, 0.62]) { const g = new T3.TorusGeometry(0.056, 0.017, 8, 18); add(g, tailMat, sx * x, 0.74, 2.482); }
    const tip = new T3.CylinderGeometry(0.052, 0.056, 0.1, 14, 1, true); tip.rotateX(Math.PI / 2); const hole = new T3.CircleGeometry(0.048, 14);
    for (const x of LK.nose === 2 ? [-0.11, 0.11] : LK.lights === 'round' ? [0.09, -0.09, 0] : LK.nose === 0 ? [-0.42, 0.42] : [-0.2, 0.2]) { const y = LK.lights === 'round' ? (x ? 0.56 : 0.63) : LK.nose === 0 ? 0.42 : 0.57; add(tip, steel, x, y, 2.50); add(hole, black, x, y, 2.505); }
  }
  const rainMat = new T3.MeshBasicMaterial({ color: '#7a0b0b' });
  const rain = new T3.Mesh(new T3.BoxGeometry(0.16, 0.1, 0.04), rainMat); rain.position.set(0, 0.36, 2.53); body.add(rain);
  // headlight pools on the road ahead (shown in low light)
  const beam = new T3.Mesh(BEAM_GEO || (BEAM_GEO = beamGeo()), BEAM_MAT || (BEAM_MAT = beamMat()));
  beam.position.set(0, 0.04, -2.2); beam.visible = false; beam.renderOrder = 2; car.add(beam);

  // wheels
  const WP = wheelParts(hero ? 1 : 0), tyreM = new T3.MeshStandardMaterial({ color: '#17181a', metalness: 0, roughness: 0.88, envMap, side: T3.DoubleSide });
  const rimM = new T3.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.32, envMap, side: T3.DoubleSide });
  const discM = new T3.MeshStandardMaterial({ color: '#5d6064', metalness: 0.7, roughness: 0.45, envMap, emissive: '#000000' }), calM = new T3.MeshStandardMaterial({ color: LK.nose === 0 ? '#c3101a' : LK.nose === 1 ? '#d9b51c' : LK.nose === 2 ? '#c3101a' : '#e8e8e4', roughness: 0.4, envMap });
  const wheels = [];
  const pos = [[-0.848, -1.43], [0.848, -1.43], [-0.872, 1.22], [0.872, 1.22]]; // FL FR RL RR (front is -z)
  for (const [x, z] of pos) {
    const pivot = new T3.Group(); pivot.position.set(x, 0.355, z);
    const spin = new T3.Mesh(WP.tyre, tyreM), rim = new T3.Mesh(WP.rim, rimM), disc = new T3.Mesh(WP.disc, discM); spin.add(rim); pivot.add(spin, disc);
    if (hero) { const cal = new T3.Mesh(WP.cal, calM); cal.rotation.x = z < 0 ? 2.2 : -0.9; pivot.add(cal); }
    car.add(pivot); wheels.push({ pivot, spin });
  }
  if (!hero) for (const m of shell.children.slice()) body.add(m);
  bakeByMaterial(body, paint); if (hero) { bakeByMaterial(shell, paint); body.add(shell); }
  car.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // far away a rival is one mesh in the same paint (the other parts take the atlas's dark patch) and its lamps
  let lod = null;
  if (!hero) {
    const P = [], N = [], U = [], v = new T3.Vector3(), near = [];
    const take = (g0, mat, painted) => { const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); if (mat) v.applyMatrix4(mat); P.push(v.x, v.y, v.z); v.fromBufferAttribute(n, k); if (mat) v.transformDirection(mat); N.push(v.x, v.y, v.z); painted ? U.push(u.getX(k), u.getY(k)) : U.push(950 / 1024, 1 - 950 / 1024); } };
    for (const m of body.children) { if (m.material === tailMat || m.material === head || m.material === rainMat) continue; near.push(m); if (m.material !== numMat) take(m.geometry, null, m.material === paint); }
    const wg = new T3.CylinderGeometry(0.355, 0.355, 0.32, 12), m4 = new T3.Matrix4(); wg.rotateZ(Math.PI / 2);
    for (const w of wheels) { near.push(w.pivot); m4.makeTranslation(w.pivot.position.x, w.pivot.position.y, w.pivot.position.z); take(wg, m4, false); }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(U, 2));
    const far = new T3.Mesh(g, paint); far.castShadow = true; far.visible = false; body.add(far); lod = { far, near, on: false };
  }
  car.userData = { accent: accentM, dec: numMat, decKey: art ? art.num + art.name : '', discM, lod, body, wheels, tailMat, rainMat, beam, headMat: head, paint, wear: wearU, team: new T3.Color(color), shell: hero ? shell : null, glassMesh: body.children.find((m) => m.material === glass) };
  return car;
}

// Merge all static body parts that share a material into one mesh (fewer draw calls).
function bakeByMaterial(body, paint) {
  const groups = new Map();
  for (const m of body.children.slice()) {
    if (!m.isMesh) continue;
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix); if (m.material === paint) projectUV(g);
    if (!groups.has(m.material)) groups.set(m.material, []);
    groups.get(m.material).push(g);
    body.remove(m);
  }
  for (const [mat, list] of groups) {
    let n = 0; for (const g of list) n += g.getAttribute('position').count;
    const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    let o = 0;
    for (const g of list) {
      const c = g.getAttribute('position').count;
      pos.set(g.getAttribute('position').array, o * 3);
      const gn = g.getAttribute('normal'); if (gn) nor.set(gn.array, o * 3);
      const gu = g.getAttribute('uv'); if (gu) uv.set(gu.array, o * 2);
      o += c;
    }
    const geo = new T3.BufferGeometry();
    geo.setAttribute('position', new T3.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new T3.BufferAttribute(nor, 3));
    geo.setAttribute('uv', new T3.BufferAttribute(uv, 2));
    body.add(new T3.Mesh(geo, mat));
  }
}

// whole car or its distant stand-in
export function setCarFar(car, far) {
  const l = car.userData.lod; if (!l || l.on === far) return; l.on = far; l.far.visible = far; for (const m of l.near) m.visible = !far;
}
// new colours on an existing car
export function repaint(car, color, number, look, livery) {
  const m = car.userData.paint, hero = !!(livery && livery.hero); if (m.map) m.map.dispose();
  m.map = paintAtlas(color, livery && livery.c2 ? livery.c2 : '#f2f2ee', livery ? livery.style : 'plain', look || { nose: 0, cab: 0, lights: 'bar' }, hero ? 2048 : 512, livery && livery.art); car.userData.team.set(color);
  const art = livery && livery.art, u = car.userData; if (art) { setFinish(m, art.fin); u.accent.color.set(art.c3); if (u.decKey !== art.num + art.name) { u.decKey = art.num + art.name; u.dec.map.dispose(); u.dec.map = decalTex(art.num, look && look.cls, hero ? 1024 : 512, (art.name || '').toUpperCase()); } }
}
// the front discs glow when they are very hot
export function setDiscGlow(car, t) { const m = car.userData.discM; if (m) { const k = Math.max(0, Math.min(1, (t - 470) / 300)); m.emissive.setRGB(k * 1.0, k * k * 0.32, k * k * k * 0.05); } }
export function setBrakeLights(car, on) {
  car.userData.tailMat.color.set(on ? '#ff1f1f' : '#7a0b0b');
}
// rain light (on in the wet, as the regulations require) and headlights in low light
export function setCarLights(car, rain, dark) {
  const u = car.userData;
  if (u.rainMat) u.rainMat.color.set(rain ? '#ff2a1a' : '#7a0b0b');
  if (u.beam) { u.beam.visible = dark > 0.35; BEAM_MAT.opacity = Math.min(0.4, (dark - 0.3) * 0.9); }
}
let BEAM_GEO = null, BEAM_MAT = null;
function beamGeo() { const g = new T3.PlaneGeometry(7, 26); g.rotateX(-Math.PI / 2); g.translate(0, 0, -13); return g; }
function beamMat() {
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
  const c = cv.getContext('2d');
  // two overlapping elliptical pools, brightest a few metres ahead, fading to nothing at every edge
  const img = c.createImageData(64, 128), d = img.data;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    let a = 0;
    for (const cx of [24, 40]) { const dx = (x - cx) / 15, dy = (y - 92) / 42; a += Math.exp(-(dx * dx + dy * dy) * 1.6); }
    const edge = Math.min(1, x / 10, (63 - x) / 10, y / 30, (127 - y) / 8);
    a = Math.min(1, a * 0.7) * Math.max(0, edge);
    const k = (y * 64 + x) * 4; d[k] = 255 * a; d[k + 1] = 238 * a; d[k + 2] = 200 * a; d[k + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const t = new T3.CanvasTexture(cv);
  return new T3.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.2, depthWrite: false, blending: T3.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
}

export function makeBlob(tex) {
  const m = new T3.Mesh(new T3.PlaneGeometry(2.5, 5.2), new T3.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.9 }));
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

// Pit crew for a stop: four wheel changers kneeling at the wheels, two jack operators, a fuel man and
// the lollipop man ahead of the car. Two merged meshes (fire suits, helmets/kit); the suit colour is set per team.
function mergeBoxes(list) {
  const pos = [], nor = [];
  for (const [w, h, d, x, y, z, ry = 0] of list) {
    const g = new T3.BoxGeometry(w, h, d).toNonIndexed(); if (ry) g.rotateY(ry); g.translate(x, y, z);
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
  }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3));
  return g;
}
export function makeCrew() {
  const suit = [], kit = [];
  const kneel = (x, z, s) => { // s: +1 right side, -1 left side (faces the wheel)
    suit.push([0.34, 0.5, 0.3, x, 0.45, z], [0.36, 0.2, 0.5, x + s * 0.05, 0.12, z], [0.12, 0.38, 0.12, x - s * 0.22, 0.52, z - 0.1, 0.4]);
    kit.push([0.24, 0.24, 0.26, x, 0.84, z], [0.1, 0.1, 0.36, x - s * 0.3, 0.45, z - 0.05], [0.2, 0.06, 0.2, x, 0.97, z]);
  };
  const stand = (x, z, extra) => {
    suit.push([0.17, 0.82, 0.2, x - 0.11, 0.41, z], [0.17, 0.82, 0.2, x + 0.11, 0.41, z], [0.44, 0.62, 0.26, x, 1.13, z], [0.11, 0.55, 0.11, x - 0.27, 1.1, z], [0.11, 0.55, 0.11, x + 0.27, 1.1, z]);
    kit.push([0.25, 0.27, 0.27, x, 1.6, z]); if (extra) kit.push(...extra);
  };
  for (const [sx, z] of [[1, -1.43], [-1, -1.43], [1, 1.22], [-1, 1.22]]) kneel(sx * 1.3, z, sx);
  stand(0, -3.05, [[0.08, 0.08, 1.1, 0, 0.32, -2.5]]); // front jack and its handle
  stand(0, 3.0, [[0.08, 0.08, 1.1, 0, 0.32, 2.45]]);
  stand(1.45, 0.55, [[0.12, 0.12, 0.9, 1.15, 1.0, 0.45]]); // fuel man and rig
  stand(0.6, -5.2, [[0.04, 1.6, 0.04, 0.9, 1.4, -5.1], [0.5, 0.5, 0.03, 0.9, 2.25, -5.1]]); // lollipop
  const g = new T3.Group();
  const sm = new T3.MeshLambertMaterial({ color: '#d62828' });
  g.add(new T3.Mesh(mergeBoxes(suit), sm), new T3.Mesh(mergeBoxes(kit), new T3.MeshLambertMaterial({ color: '#25282c' })));
  g.userData = { suit: sm }; g.visible = false;
  return g;
}

// Safety car roof light bar: amber beacons that flash while it leads the field, green ones as it comes in
export function addLightBar(car) {
  const body = car.userData.body, g = new T3.Group();
  g.add(new T3.Mesh(new T3.BoxGeometry(1.05, 0.07, 0.2), new T3.MeshLambertMaterial({ color: '#1c1d20' })));
  const amber = new T3.MeshBasicMaterial({ color: '#ffb000' }), green = new T3.MeshBasicMaterial({ color: '#2bd65a' }), off = new T3.MeshBasicMaterial({ color: '#3a3326' });
  const lamps = [];
  for (const x of [-0.38, -0.14, 0.14, 0.38]) { const m = new T3.Mesh(new T3.BoxGeometry(0.2, 0.08, 0.16), off); m.position.set(x, 0.06, 0); g.add(m); lamps.push(m); }
  g.position.set(0, 1.25, 0.05); body.add(g);
  car.userData.lightBar = { lamps, amber, green, off, mode: 'amber' };
}
export function flashLightBar(car, t) {
  const lb = car.userData.lightBar; if (!lb) return;
  const ph = Math.floor(t * 4) & 1;
  lb.lamps.forEach((m, k) => { m.material = lb.mode === 'off' ? lb.off : ((k < 2) === !!ph ? (lb.mode === 'green' ? lb.green : lb.amber) : lb.off); });
}
