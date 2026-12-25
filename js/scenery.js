// What makes each circuit look like itself: horizon, woods and fields, ground and asphalt, landmarks.
// Positions of the landmarks (metres, x east, y north, from the start line) were read off aerial images.
const T3 = window.THREE;

// trees: con = share of conifers; hue/sat/light of the leaves (base, spread); h = height, r = crown size
// fields: colours of the farmland outside the mapped area, cell size (m), hedges between fields (0..1)
// road: tint, strength of the resurfaced patches, tar-sealed cracks (0..1)
export const LOOK = {
  monza: {
    con: 0.05, leaf: [0.215, 0.07, 0.42, 0.29], cone: [0.30, 0.34, 0.22], h: [16, 10], r: [4.2, 3.2],
    grass: [1.06, 1.0, 0.86], dry: 0.75, wood: [0.18, 0.21, 0.11], woods: 0.5,
    fields: { cols: ['#4a6a30', '#5d7436', '#7a7a4a'], cell: 210, hedge: 0.25 },
    road: { tint: [1.12, 1.09, 1.04], patch: 0.18, cracks: 0.5 }, gravel: [1, 1, 1],
    walls: ['#ffffff', '#f3e3c4', '#e8d2b0'], roofs: ['#9c9e9f', '#a5674a', '#9c9e9f'],
    // low plain all round, the Alps to the north
    ridges: [{ d: 0.42, col: '#7288a6', snow: 0.066, f: (a) => 0.012 + 0.085 * bump(a, 350, 62) * (0.62 + 0.38 * rough(a * 9, 3)) }, { d: 0.52, col: '#5f7a5c', f: (a) => 0.010 + 0.006 * rough(a * 14, 5) }],
  },
  spa: {
    con: 0.58, leaf: [0.245, 0.06, 0.40, 0.25], cone: [0.355, 0.32, 0.235], h: [17, 12], r: [3.4, 2.6],
    grass: [0.86, 1.02, 0.86], dry: 0.2, wood: [0.12, 0.17, 0.10], woods: 0.85,
    fields: { cols: ['#2c4727', '#365a2b', '#4d7a35'], cell: 260, hedge: 0.7 },
    road: { tint: [0.86, 0.87, 0.93], patch: 0.14, cracks: 0.15 }, gravel: [0.96, 0.95, 0.96],
    walls: ['#ffffff', '#d9d4c8', '#b9b3a8'], roofs: ['#4c5158', '#5b5f66', '#8d9092'],
    ridges: [{ d: 0.42, col: '#4d675d', f: (a) => 0.040 + 0.030 * rough(a * 3.1, 1) + 0.004 * rough(a * 60, 9) }, { d: 0.52, col: '#2d4634', f: (a) => 0.018 + 0.026 * rough(a * 4.3, 7) + 0.005 * rough(a * 90, 2) }],
  },
  silverstone: {
    con: 0.06, leaf: [0.225, 0.06, 0.36, 0.33], cone: [0.33, 0.28, 0.24], h: [9, 6], r: [3.2, 2.2],
    grass: [1.0, 1.04, 0.80], dry: 0.55, wood: [0.17, 0.22, 0.11], woods: 0.16,
    fields: { cols: ['#56793a', '#6f8a42', '#8c7a58', '#b3a765'], cell: 230, hedge: 1 },
    road: { tint: [0.74, 0.75, 0.79], patch: 0.08, cracks: 0.05 }, gravel: [1.05, 1.0, 0.92],
    walls: ['#ffffff', '#ffffff', '#dfe5ea'], roofs: ['#eef0f0', '#e2e6e8', '#9aa1a8'], // white hospitality halls
    ridges: [{ d: 0.6, col: '#7f957f', f: (a) => 0.010 + 0.005 * rough(a * 2.3, 4) }, { d: 0.52, col: '#567350', f: (a) => 0.005 + 0.004 * rough(a * 40, 6) }],
  },
  suzuka: {
    con: 0.30, leaf: [0.265, 0.07, 0.52, 0.28], cone: [0.335, 0.40, 0.25], h: [12, 9], r: [3.4, 2.8],
    grass: [0.90, 0.98, 0.88], dry: 0.3, wood: [0.13, 0.21, 0.09], woods: 0.55,
    fields: { cols: ['#5b9a34', '#6eae3f', '#4a8431', '#8a8f86'], cell: 95, hedge: 0 }, // rice paddies
    road: { tint: [1.02, 1.03, 1.07], patch: 0.34, cracks: 0.1 }, gravel: [1.08, 1.03, 0.94],
    walls: ['#ffffff', '#efe9dc', '#dfe6ea'], roofs: ['#e9e6dc', '#5f86a0', '#b5583f', '#b9bdbf'],
    // the Suzuka mountains to the west, houses and low hills elsewhere
    ridges: [{ d: 0.42, col: '#5c7c8c', f: (a) => 0.012 + 0.075 * bump(a, 280, 58) * (0.66 + 0.34 * rough(a * 7, 2)) }, { d: 0.52, col: '#456b46', f: (a) => 0.012 + 0.012 * rough(a * 6, 8) + 0.003 * rough(a * 70, 3) }],
  },
  nurburgring: {
    con: 0.46, leaf: [0.235, 0.07, 0.38, 0.27], cone: [0.35, 0.30, 0.235], h: [15, 10], r: [3.5, 2.6],
    grass: [0.94, 1.0, 0.80], dry: 0.45, wood: [0.14, 0.18, 0.10], woods: 0.6,
    fields: { cols: ['#33502c', '#5a7a3a', '#a8946a', '#8f7d58'], cell: 240, hedge: 0.4 },
    road: { tint: [1.06, 1.04, 1.0], patch: 0.26, cracks: 0.35 }, gravel: [0.98, 0.94, 0.90],
    walls: ['#ffffff', '#e4e0d6', '#c9ced2'], roofs: ['#565b61', '#6a6f74', '#a9adb0'],
    ridges: [{ d: 0.44, col: '#5c7268', f: (a) => 0.022 + 0.016 * rough(a * 2.7, 3) + 0.018 * bump(a, 92, 22) }, { d: 0.52, col: '#3a5540', f: (a) => 0.010 + 0.013 * rough(a * 4.1, 5) + 0.003 * rough(a * 80, 4) }],
  },
  imola: {
    con: 0.14, leaf: [0.225, 0.07, 0.42, 0.28], cone: [0.32, 0.32, 0.22], h: [13, 9], r: [3.9, 2.8],
    grass: [1.02, 1.02, 0.80], dry: 0.55, wood: [0.17, 0.21, 0.10], woods: 0.36,
    fields: { cols: ['#587a34', '#76863f', '#9a8a58', '#6a7c3a'], cell: 120, hedge: 0.2 }, // orchards and vines
    road: { tint: [1.05, 1.03, 1.0], patch: 0.2, cracks: 0.25 }, gravel: [1.05, 1.0, 0.92],
    walls: ['#ffffff', '#f0dcb4', '#e6c49a', '#e9d3c4'], roofs: ['#a9623f', '#b06d49', '#9c5a3e'],
    // the Apennine foothills to the south and west, the plain to the north-east
    ridges: [{ d: 0.42, col: '#6f8478', f: (a) => 0.010 + 0.052 * bump(a, 215, 70) * (0.68 + 0.32 * rough(a * 6, 2)) }, { d: 0.52, col: '#4f6f42', f: (a) => 0.008 + 0.024 * bump(a, 205, 75) + 0.007 * rough(a * 9, 6) }],
  },
  barcelona: {
    con: 0.10, leaf: [0.235, 0.05, 0.30, 0.25], cone: [0.28, 0.32, 0.25], h: [9, 6], r: [3.4, 2.2],
    grass: [1.10, 1.0, 0.72], dry: 0.9, wood: [0.21, 0.21, 0.12], woods: 0.36,
    fields: { cols: ['#8f8a50', '#a59a63', '#6f7c3e', '#b2a070'], cell: 170, hedge: 0.3 },
    road: { tint: [0.95, 0.95, 0.97], patch: 0.12, cracks: 0.1 }, gravel: [1.06, 1.0, 0.90],
    walls: ['#ffffff', '#f1e6d2', '#dcdfe0'], roofs: ['#d7dadb', '#b8775a', '#c4c7c8'],
    // the Montseny massif to the north-east, the coastal hills to the south
    ridges: [{ d: 0.42, col: '#6c8390', f: (a) => 0.014 + 0.078 * bump(a, 28, 42) * (0.68 + 0.32 * rough(a * 6, 4)) + 0.026 * bump(a, 300, 40) }, { d: 0.52, col: '#5f7650', f: (a) => 0.012 + 0.020 * bump(a, 165, 70) + 0.009 * rough(a * 7, 7) }],
  },
  zandvoort: {
    con: 0.3, leaf: [0.215, 0.05, 0.28, 0.30], cone: [0.29, 0.26, 0.24], h: [5, 4], r: [2.6, 1.8],
    grass: [1.16, 1.06, 0.74], dry: 1, wood: [0.25, 0.25, 0.15], woods: 0.07,
    fields: { cols: ['#a9a26c', '#c2b88a', '#8f9560', '#b7ae7c'], cell: 64, hedge: 0 }, // open dunes: marram grass and sand
    road: { tint: [0.92, 0.93, 0.97], patch: 0.1, cracks: 0.05 }, gravel: [1.10, 1.06, 0.94],
    walls: ['#ffffff', '#e8e4da', '#b5806a'], roofs: ['#8a4b3a', '#5d6166', '#a9adb0'],
    ridges: [{ d: 0.6, col: '#a3a58a', f: (a) => 0.005 + 0.006 * rough(a * 5, 4) }, { d: 0.52, col: '#8f9468', f: (a) => 0.004 + 0.011 * rough(a * 13, 6) * (1 - 0.8 * bump(a, 285, 60)) }],
  },
  bathurst: {
    con: 0.03, leaf: [0.205, 0.045, 0.22, 0.29], cone: [0.27, 0.22, 0.24], h: [11, 9], r: [3.6, 2.6], // eucalypts: grey-green and open
    grass: [1.22, 1.02, 0.68], dry: 1, wood: [0.25, 0.23, 0.14], woods: 0.26,
    fields: { cols: ['#a89a60', '#8f8b50', '#b8a873', '#7f8448'], cell: 260, hedge: 0.25 },
    road: { tint: [1.02, 1.0, 0.98], patch: 0.24, cracks: 0.35 }, gravel: [1.12, 1.0, 0.82],
    walls: ['#f3efe6', '#d9cbb2', '#b98d6c'], roofs: ['#b7bbbc', '#7a3f34', '#8d9294'],
    ridges: [{ d: 0.42, col: '#77898c', f: (a) => 0.020 + 0.022 * rough(a * 2.6, 3) }, { d: 0.52, col: '#77805a', f: (a) => 0.010 + 0.014 * rough(a * 4.4, 8) + 0.003 * rough(a * 60, 5) }],
  },
  lemans: {
    con: 0.46, leaf: [0.235, 0.07, 0.36, 0.28], cone: [0.32, 0.30, 0.23], h: [14, 9], r: [3.6, 2.6],
    grass: [0.98, 1.02, 0.82], dry: 0.45, wood: [0.16, 0.20, 0.11], woods: 0.52,
    fields: { cols: ['#4f7434', '#6d8a42', '#a39a5c', '#86794e'], cell: 200, hedge: 0.7 },
    road: { tint: [0.98, 0.98, 1.0], patch: 0.22, cracks: 0.3 }, gravel: [1.08, 1.02, 0.88],
    walls: ['#ffffff', '#efe7d6', '#d8d3c8'], roofs: ['#5b6168', '#8b5a48', '#b9bdbf'],
    ridges: [{ d: 0.6, col: '#7f9583', f: (a) => 0.008 + 0.005 * rough(a * 2.3, 4) }, { d: 0.52, col: '#48663f', f: (a) => 0.008 + 0.006 * rough(a * 22, 6) }],
  },
  nordschleife: {
    con: 0.42, leaf: [0.24, 0.07, 0.38, 0.26], cone: [0.35, 0.31, 0.23], h: [16, 11], r: [3.5, 2.6],
    grass: [0.92, 1.0, 0.80], dry: 0.4, wood: [0.13, 0.17, 0.09], woods: 0.8,
    fields: { cols: ['#33502c', '#5a7a3a', '#a8946a', '#4a6b33'], cell: 240, hedge: 0.4 },
    road: { tint: [1.0, 1.0, 1.0], patch: 0.34, cracks: 0.5 }, gravel: [0.98, 0.94, 0.90],
    walls: ['#ffffff', '#e4e0d6', '#c9ced2'], roofs: ['#565b61', '#6a6f74', '#4a4f55'],
    ridges: [{ d: 0.44, col: '#5c7268', f: (a) => 0.024 + 0.022 * rough(a * 2.7, 3) }, { d: 0.52, col: '#33503a', f: (a) => 0.012 + 0.018 * rough(a * 4.1, 5) + 0.004 * rough(a * 80, 4) }],
  },
};
export const lookOf = (T) => LOOK[(T.def && T.def.id) || 'monza'] || LOOK.monza;

function rng(seed) { let s = seed * 7919 + 17; return () => { s = (s * 48271) % 2147483647; return s / 2147483647; }; }
// smooth pseudo-random 0..1 that joins up over 0..360 degrees when k is a whole number of waves
function rough(x, seed) { const a = x * Math.PI / 180; return 0.5 + 0.5 * (0.5 * Math.sin(Math.round(1) * a + seed * 1.7) + 0.3 * Math.sin(2.3 * a + seed * 4.1) + 0.2 * Math.sin(5.1 * a + seed * 2.3)); }
function bump(a, at, width) { let d = Math.abs(((a - at + 540) % 360) - 180) / width; return d >= 1 ? 0 : (1 - d * d) * (1 - d * d); }

// Hills on the horizon: strips fixed to the sky, coloured between their own colour and the haze.
export function makeRidges(look, sky) {
  const SEG = 240, R = 2250, pos = [], idx = [], base = [], c = new T3.Color(), snowC = new T3.Color('#eef3f8');
  look.ridges.forEach((L, li) => {
    const r = R - li * 40, o = pos.length / 3;
    for (let k = 0; k <= SEG; k++) {
      const az = (k % SEG) / SEG * 360;
      // blend the last stretch into the first, so the outline closes
      const w = Math.max(0, (az - 330) / 30), t = L.f(az) * (1 - w) + L.f(az - 360) * w, a = az * Math.PI / 180, x = Math.sin(a) * r, z = -Math.cos(a) * r;
      pos.push(x, -0.05 * r, z, x, t * 0.62 * r, z, x, t * r, z);
      c.set(L.col); for (let q = 0; q < 3; q++) { const cc = q === 2 && L.snow && t > L.snow ? c.clone().lerp(snowC, Math.min(0.75, (t - L.snow) * 45)) : c; base.push(cc.r, cc.g, cc.b, Math.min(0.97, L.d + (q === 0 ? 0.45 : q === 1 ? 0.16 : 0))); }
      if (k) for (const q of [0, 1]) { const A = o + (k - 1) * 3 + q, B = o + k * 3 + q; idx.push(A, B, B + 1, A, B + 1, A + 1); }
    }
  });
  const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); const col = new T3.Float32BufferAttribute(new Float32Array(pos.length), 3); g.setAttribute('color', col); g.setIndex(idx);
  const m = new T3.Mesh(g, new T3.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: T3.DoubleSide })); m.renderOrder = 0.56; m.frustumCulled = false; sky.add(m); m.material.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position.z = gl_Position.w * 0.999998;'); };
  return (hor, light, haze) => { // haze 0 (clear) .. 1 (rain): the far hills go first
    for (let k = 0; k < col.count; k++) { const d = Math.min(1, base[k * 4 + 3] + haze * 0.55), f = (1 - d) * light; col.setXYZ(k, base[k * 4] * f + hor.r * d, base[k * 4 + 1] * f + hor.g * d, base[k * 4 + 2] * f + hor.b * d); }
    col.needsUpdate = true;
  };
}

// The farmland outside the mapped area: a patchwork of fields with hedges, worked out per pixel.
export function fieldShader(mat, look) {
  const F = look.fields, C = F.cols.map((h) => { const c = new T3.Color(h); return `vec3(${c.r.toFixed(3)}, ${c.g.toFixed(3)}, ${c.b.toFixed(3)})`; });
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'varying vec3 vWp;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 fq = mat2(0.94, 0.342, -0.342, 0.94) * vWp.xz / ${F.cell.toFixed(1)}; fq.x += 0.35 * sin(floor(fq.y) * 2.4);
      vec2 fc = floor(fq), ff = fract(fq); float fh = fract(sin(dot(fc, vec2(12.99, 78.23))) * 437.58);
      vec3 fcol = ${C[0]};${C.slice(1).map((c, k) => ` if (fh > ${((k + 1) / C.length).toFixed(3)}) fcol = ${c};`).join('')}
      fcol *= 0.70 + 0.14 * fract(fh * 17.3);
      vec2 fe = min(ff, 1.0 - ff); float ed = min(fe.x, fe.y) * ${F.cell.toFixed(1)};
      fcol = mix(fcol, vec3(0.13, 0.20, 0.09), ${F.hedge.toFixed(2)} * (1.0 - smoothstep(2.0, 5.0, ed)));
      diffuseColor.rgb = fcol;`);
  };
  mat.customProgramCacheKey = () => 'fields'; return mat;
}
// is (x, y) on a hedge of that patchwork? (so hedgerow trees stand on the lines that are drawn)
export function onHedge(look, x, y, w = 7) {
  const F = look.fields; let a = (0.94 * x - 0.342 * -y) / F.cell, b = (0.342 * x + 0.94 * -y) / F.cell; a += 0.35 * Math.sin(Math.floor(b) * 2.4);
  const fa = a - Math.floor(a), fb = b - Math.floor(b); return Math.min(fa, 1 - fa, fb, 1 - fb) * F.cell < w;
}

// Woods beyond the mapped area (nothing is known about single trees there): patches of the cheap far
// trees. Returns [x, y] points.
export function outerWoods(look, T, clear) {
  const view = VIEW[(T.def && T.def.id) || 'monza'];
  const g = T.lc, r = rng(77), out = [], x0 = g.x0, x1 = g.x0 + g.W * g.res, y1 = g.y1, y0 = g.y1 - g.H * g.res, M = 640, step = 37;
  const noise = (x, y) => 0.5 + 0.25 * Math.sin(x * 0.0071 + 1.3 * Math.sin(y * 0.0043)) + 0.25 * Math.sin(y * 0.0083 + 1.7 * Math.sin(x * 0.0037 + 2));
  for (let x = x0 - M; x < x1 + M; x += step) for (let y = y0 - M; y < y1 + M; y += step) {
    const px = x + (r() - 0.5) * step, py = y + (r() - 0.5) * step, u = r();
    if (px > x0 - 6 && px < x1 + 6 && py > y0 - 6 && py < y1 + 6) continue;
    if (clear.some((c) => Math.hypot(px - c[0], py - c[1]) < c[2])) continue;
    if (view && view.from.some(([ax, ay]) => { const dx = view.to[0] - ax, dy = view.to[1] - ay, D = Math.hypot(dx, dy), al = ((px - ax) * dx + (py - ay) * dy) / D; return al > D - view.last && al < D && Math.abs((px - ax) * dy - (py - ay) * dx) / D < view.half; })) continue;
    if (noise(px, py) < look.woods || (look.fields.hedge > 0.6 && u < 0.5 && onHedge(look, px, py, 9))) out.push([px, py]);
  }
  return out;
}

// clear of trees: [x, y, radius]
export const CLEAR = {
  nurburgring: [[635, 1405, 62], [560, 1110, 95], [540, 930, 95], [650, 1290, 90], [760, 1320, 60], [460, 800, 60]],
  suzuka: [[18, 115, 34], [150, 395, 85], [90, 300, 60]],
  silverstone: [[80, -930, 130]], spa: [[-1000, 980, 300], [-620, 820, 110], [1420, -1960, 330]], monza: [],
};

// a landmark seen from the road: no guessed woods on the last stretch of the sight lines
const VIEW = { nurburgring: { from: [[-585, -46], [-533, 13], [-480, 73], [-428, 134], [-295, -168]], to: [635, 1405], last: 900, half: 55 } };

// Landmarks, added after the ground has its final height. ground(x, y) gives that height.
export function addLandmarks(scene, T, ground, mergeGeoms, world) {
  const id = (T.def && T.def.id) || 'monza', parts = [], r = rng(5), col = new T3.Color();
  const paint = (g, c, shade = 0) => { col.set(c); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const f = 1 - shade * r(); a[k * 3] = col.r * f; a[k * 3 + 1] = col.g * f; a[k * 3 + 2] = col.b * f; } g.setAttribute('color', new T3.BufferAttribute(a, 3)); return g; };
  const put = (g, x, y, z, ang, c) => { if (ang) g.rotateY(ang); g.translate(x, z, -y); parts.push(paint(g, c)); };
  const box = (w, h, d, x, y, z, ang, c) => { const g = new T3.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); put(g, x, y, z, ang, c); };
  // a house with a pitched roof, its long side along the angle
  const house = (x, y, w, d, h, ang, wall, roof) => {
    const c = Math.cos(ang), s = Math.sin(ang), zs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ground(x + (a * w * c - b * d * s) / 2, y + (a * w * s + b * d * c) / 2)), z0 = Math.min(...zs) - 0.4, H = Math.max(...zs) - z0 + h, rh = d * 0.42;
    box(w, H, d, x, y, z0, ang, wall);
    const W = w / 2 + 0.4, D = d / 2 + 0.4, g = new T3.BufferGeometry(), A = [-W, 0, D], B = [W, 0, D], C2 = [W, 0, -D], E = [-W, 0, -D], P = [-W, rh, 0], Q = [W, rh, 0];
    g.setAttribute('position', new T3.Float32BufferAttribute([...A, ...B, ...Q, ...A, ...Q, ...P, ...C2, ...E, ...P, ...C2, ...P, ...Q, ...E, ...A, ...P, ...B, ...C2, ...Q], 3)); g.computeVertexNormals(); g.setAttribute('uv', new T3.Float32BufferAttribute(new Float32Array(36), 2));
    put(g, x, y, z0 + H, ang, roof);
  };
  const pick = (a) => a[Math.floor(r() * a.length)];
  const mat = new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide });
  // a landmark on the skyline stays visible as a silhouette where the ground is already lost in the haze
  mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', '#ifdef USE_FOG\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, 0.62 * smoothstep(fogNear, fogFar, fogDepth));\n#endif'); };
  mat.customProgramCacheKey = () => 'landmark';

  if (id === 'nurburgring') {
    // the castle ruin on its hill: round keep, curtain walls with towers, the lower ward
    const cx = 635, cy = 1405, z = ground(cx, cy), st = '#8d8578', st2 = '#7b7469';
    const tower = (x, y, rad, h, c) => { const g = new T3.CylinderGeometry(rad, rad * 1.05, h + 8, 12); g.translate(0, h / 2 - 4, 0); put(g, x, y, z, 0, c); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; box(rad * 0.42, 1.3, 0.8, x + Math.cos(a) * rad * 0.93, y + Math.sin(a) * rad * 0.93, z + h, a + Math.PI / 2, c); } };
    tower(cx, cy, 5.6, 25, st);
    const ring = [[-34, 14], [-20, 24], [10, 16], [36, 2], [38, -12], [14, -22], [-16, -14]];
    ring.forEach(([x, y], k) => { const [u, v] = ring[(k + 1) % ring.length], L = Math.hypot(u - x, v - y), a = Math.atan2(v - y, u - x), h = 7 + 3 * r(); box(L, h + 8, 1.6, cx + (x + u) / 2, cy + (y + v) / 2, z - 8, a, k % 2 ? st : st2); if (k % 2 === 0) tower(cx + x, cy + y, 3, 10 + r() * 3, st2); });
    box(20, 10, 9, cx - 14, cy + 4, z - 2, 0.3, st2); box(3.2, 7, 1.4, cx + 13, cy + 6, z, 0.4, st);
    // Nürburg village along the road below it
    const V = [[540, 1240], [560, 1212], [512, 1130], [490, 1112], [560, 1120], [595, 1112], [480, 1062], [497, 1040], [555, 1062], [500, 990], [517, 1003], [555, 1012], [600, 996], [500, 935], [550, 950], [572, 940], [505, 885], [545, 895], [562, 906], [590, 870], [612, 872], [470, 860], [492, 855], [465, 830], [520, 815], [590, 820], [570, 1285], [600, 1300], [640, 1290], [660, 1310], [690, 1303], [700, 1278], [720, 1300], [745, 1320], [762, 1336], [650, 1250], [820, 1390], [420, 742], [640, 985], [655, 970]];
    for (const [x, y] of V) house(x, y, 11 + r() * 6, 8 + r() * 3, 5 + r() * 2, 0.6 + (r() < 0.5 ? 1.57 : 0) + (r() - 0.5) * 0.4, pick(['#f1efe8', '#ece4d2', '#f6f5f1', '#d8d2c6']), pick(['#454a50', '#50555b', '#3c4146', '#7a4034']));
  } else if (id === 'spa') {
    // Francorchamps, the road down to La Source, and the farm villages south of Les Combes
    const spot = (cx, cy, rx, ry, n) => { for (let k = 0; k < n; k++) house(cx + (r() - 0.5) * 2 * rx, cy + (r() - 0.5) * 2 * ry, 10 + r() * 7, 8 + r() * 3, 4.5 + r() * 2.5, r() * 3.14, pick(['#efece4', '#d6cfc0', '#a89f92', '#9b7f6c']), pick(['#3f444b', '#4a4f56', '#565a60'])); };
    spot(-1000, 1050, 230, 170, 60); spot(-1220, 860, 150, 90, 20); for (let k = 0; k < 14; k++) { const t = k / 13, sd = k % 2 ? 1 : -1; house(-690 + 100 * t + sd * 14, 1050 - 320 * t, 12, 9, 6.5, 1.28, pick(['#efece4', '#d6cfc0', '#a89f92']), '#474c53'); }
    spot(1420, -1960, 260, 170, 46); spot(1250, -2250, 160, 120, 18);
  } else if (id === 'silverstone') {
    // campsites in the fields outside Stowe and Vale: rows of tents and caravans
    const cs = ['#e8e4da', '#3f74b5', '#c94b3a', '#e0b23c', '#5b8f58', '#f2f2f0', '#7a5fa0'];
    for (let a = 0; a < 15; a++) for (let b = 0; b < 12; b++) { if (r() < 0.25) continue; const x = -40 + a * 17 + (r() - 0.5) * 5, y = -1010 + b * 14 + (r() - 0.5) * 3, z = ground(x, y); if (r() < 0.35) box(6, 2.6, 2.3, x, y, z, 0.2, '#f0f0ee'); else { const g = new T3.ConeGeometry(2.6, 2.2, 4); g.rotateY(0.785); g.translate(0, 1.1, 0); put(g, x, y, z, r(), pick(cs)); } }
  } else if (id === 'suzuka') {
    // the amusement park beside the last corner: a big wheel and a blue coaster
    const cx = 18, cy = 115, R = 23, z = ground(cx, cy), hub = z + R + 5, ang = 1.92; // (the wheel's plane faces the straight)
    const save = parts.length;
    for (const rr of [R, R - 2.4]) for (const o of [-1.3, 1.3]) { const g = new T3.TorusGeometry(rr, 0.22, 4, 40); g.translate(0, 0, o); put(g, 0, 0, 0, 0, '#f4f4f2'); }
    for (let k = 0; k < 20; k++) { const a = k / 20 * 6.283; const g = new T3.BoxGeometry(R - 1, 0.2, 0.2); g.translate(R / 2, 0, k % 2 ? 1.1 : -1.1); g.rotateZ(a); put(g, 0, 0, 0, 0, '#f0eeea'); const s = new T3.SphereGeometry(1.35, 7, 5); s.translate(Math.cos(a) * (R + 0.2), Math.sin(a) * (R + 0.2), 0); put(s, 0, 0, 0, 0, ['#d8352c', '#f2c230', '#2f7fc4', '#3da35a', '#ef7fa8'][k % 5]); }
    { const g = new T3.CylinderGeometry(2.2, 2.2, 3.4, 14); g.rotateX(Math.PI / 2); put(g, 0, 0, 0, 0, '#d8352c'); }
    const wheel = new T3.Mesh(mergeGeoms(parts.splice(save)), new T3.MeshLambertMaterial({ vertexColors: true, side: T3.DoubleSide, emissive: '#ffffff', emissiveIntensity: 0 }));
    const hold = new T3.Group(); hold.position.set(cx, hub, -cy); hold.rotation.y = ang; hold.add(wheel); scene.add(hold);
    wheel.onBeforeRender = () => { wheel.rotation.z = performance.now() * 0.00006; }; world.wheel = wheel;
    const nx = Math.sin(ang), ny = -Math.cos(ang), tx = Math.cos(ang), ty = Math.sin(ang); // legs: two A-frames either side of the wheel
    const leg = (a, b, w, c) => { const A = new T3.Vector3(...a), B = new T3.Vector3(...b), L = A.distanceTo(B), g = new T3.CylinderGeometry(w, w, L, 6); g.applyMatrix4(new T3.Matrix4().makeRotationFromQuaternion(new T3.Quaternion().setFromUnitVectors(new T3.Vector3(0, 1, 0), B.clone().sub(A).normalize()))); g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); parts.push(paint(g, c)); };
    for (const s of [-1, 1]) for (const q of [-1, 1]) leg([cx + nx * s * 6 + tx * q * 11, z - 1, -(cy + ny * s * 6 + ty * q * 11)], [cx + nx * s * 2, hub, -(cy + ny * s * 2)], 0.55, '#d8352c');
    const P = [[105, 452, 6], [150, 455, 13], [162, 420, 5], [150, 385, 9], [190, 390, 15], [205, 365, 6], [175, 345, 9], [150, 330, 4], [120, 340, 11], [100, 370, 5], [95, 412, 10]].map(([x, y, h]) => new T3.Vector3(x, ground(x, y) + h, -y));
    const curve = new T3.CatmullRomCurve3(P, true); parts.push(paint(new T3.TubeGeometry(curve, 110, 0.55, 4, true).toNonIndexed(), '#3b7fc0'));
    for (let k = 0; k < 40; k++) { const q = curve.getPoint(k / 40), g0 = ground(q.x, -q.z); leg([q.x, g0 - 0.5, q.z], [q.x, q.y, q.z], 0.2, '#e8edf2'); }
    // the white event halls and striped tents of the park
    for (const [x, y, R2, h, c] of [[82, 318, 9, 7, '#f4f1ea'], [18, 345, 15, 9, '#f7f7f5'], [185, 225, 10, 8, '#d8352c'], [120, 235, 8, 7, '#f2c230']]) { const g = new T3.ConeGeometry(R2, h, 10); g.translate(0, h / 2 + 3, 0); put(g, x, y, ground(x, y), 0, c); const w = new T3.CylinderGeometry(R2 * 0.94, R2 * 0.94, 3.2, 10); w.translate(0, 1.6, 0); put(w, x, y, ground(x, y), 0, '#f4f4f0'); }
  }
  if (parts.length) { const m = new T3.Mesh(mergeGeoms(parts), mat); m.geometry.computeBoundingSphere(); scene.add(m); world.landmarks = m; }
}
