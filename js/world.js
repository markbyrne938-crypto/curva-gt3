// 3D world: track surfaces, kerbs, run-off, barriers, park, grandstands, gantry, boards.
// Uses the global THREE (r128). 2D track (x, y) maps to 3D (x, height, -y).
import { lookOf, makeRidges, fieldShader, outerWoods, addLandmarks, CLEAR } from './scenery.js';
import { speedProfile } from './physics.js';
import { locate, worldHeight, overLift, surfaceHeight, surfaceAt } from './track.js';

const T3 = globalThis.THREE;

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T3.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = T3.RepeatWrapping; }
  return t;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function noiseFill(ctx, w, h, base, spread, n, rnd, size = 1) {
  ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const v = (rnd() - 0.5) * spread;
    ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
    ctx.fillRect(rnd() * w, rnd() * h, size * (0.5 + rnd()), size * (0.5 + rnd()));
  }
}

export function makeTextures(maxAniso, boards, kerb = 'rw') {
  const rnd = rng(7);
  const tx = {};
  tx.asphalt = canvasTex(512, 512, (c, w, h) => { // fine stone chippings in a dark binder, even in tone so the repeat does not show
    c.fillStyle = '#57595d'; c.fillRect(0, 0, w, h); const im = c.getImageData(0, 0, w, h), d = im.data;
    for (let k = 0; k < d.length; k += 4) { const v = (rnd() + rnd() - 1) * 26; d[k] += v; d[k + 1] += v; d[k + 2] += v; } c.putImageData(im, 0, 0);
    for (let i = 0; i < 15000; i++) { const l = 96 + rnd() * 62 | 0; c.fillStyle = `rgba(${l},${l},${l - 3},0.5)`; c.fillRect(rnd() * w, rnd() * h, 0.8 + rnd() * 1.1, 0.8 + rnd() * 1.1); }
    for (let i = 0; i < 15000; i++) { c.fillStyle = 'rgba(22,22,24,0.34)'; c.fillRect(rnd() * w, rnd() * h, 0.8 + rnd() * 1.1, 0.8 + rnd() * 1.1); }
  });
  tx.grass = canvasTex(512, 512, (c, w, h) => { // short blades, clumps, clover and dry stalks
    noiseFill(c, w, h, '#4a7331', 0.2, 30000, rnd, 1.5);
    for (let i = 0; i < 90; i++) { const x = rnd() * w, y = rnd() * h, r = 20 + rnd() * 60; for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) { const g = c.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); const q = i % 3 ? '40,66,26' : '128,138,66'; g.addColorStop(0, `rgba(${q},0.22)`); g.addColorStop(1, `rgba(${q},0)`); c.fillStyle = g; c.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r); } }
    c.lineWidth = 1; for (let i = 0; i < 26000; i++) { const x = rnd() * w, y = rnd() * h, k = rnd(), a = rnd() * 6.3, l = 3 + rnd() * 6; c.strokeStyle = k < 0.45 ? 'rgba(42,72,26,0.5)' : k < 0.9 ? 'rgba(112,150,66,0.42)' : 'rgba(176,170,104,0.4)'; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); c.stroke(); }
  });
  tx.blades = canvasTex(256, 64, (c, w, h) => { // a verge seen from the side
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) { const x = rnd() * w, hh = h * (0.3 + 0.62 * rnd() * rnd() + 0.08 * Math.sin(x * 0.15)), k = rnd(), b = (rnd() - 0.5) * 12, l = 0.7 + rnd() * 0.5; c.strokeStyle = k < 0.88 ? `rgb(${74 * l | 0},${112 * l | 0},${46 * l | 0})` : `rgb(${158 * l | 0},${150 * l | 0},${92 * l | 0})`; c.lineWidth = 1.6; for (const o of [0, w, -w]) { c.beginPath(); c.moveTo(x + o, h); c.quadraticCurveTo(x + o + b * 0.3, h - hh * 0.6, x + o + b, h - hh); c.stroke(); } }
  }); tx.blades.wrapT = T3.ClampToEdgeWrapping;
  tx.gravel = canvasTex(256, 256, (c, w, h) => noiseFill(c, w, h, '#b9a582', 0.45, 40000, rnd, 1.6));
  tx.runoff = canvasTex(256, 256, (c, w, h) => { noiseFill(c, w, h, '#6a6c70', 0.10, 26000, rnd, 0.9); for (let i = 0; i < 5000; i++) { c.fillStyle = rnd() < 0.5 ? 'rgba(150,150,148,0.28)' : 'rgba(28,28,30,0.25)'; c.fillRect(rnd() * w, rnd() * h, 1, 1); } });
  tx.kerb = canvasTex(64, 1024, (c, w, h) => { // eight pairs of blocks, in the colours seen on aerial images of the circuit
    const P = { rw: ['#c8201d', '#ecebe6'], bw: ['#1d1e20', '#efeeea'], yo: ['#d98a1c', '#efe3c0'] }[kerb] || ['#c8201d', '#ecebe6'], n = 16, b = h / n;
    for (let k = 0; k < n; k++) { const y = k * b; c.fillStyle = kerb === 'bw' && k === 6 ? '#c8301f' : P[k % 2]; c.fillRect(0, y, w, b);
      const g = c.createLinearGradient(0, y, 0, y + b); g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.8, 'rgba(0,0,0,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.30)'); c.fillStyle = g; c.fillRect(0, y, w, b); } // each block rises a little towards its end
    for (let i = 0; i < 5200; i++) { c.fillStyle = `rgba(34,32,31,${0.02 + rnd() * 0.10})`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 4 + rnd() * 26); } // rubber along the kerb
    for (let i = 0; i < 1500; i++) { c.fillStyle = `rgba(120,116,108,${0.15 + rnd() * 0.3})`; c.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); } // chipped paint
  });
  tx.armco = canvasTex(64, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#5d6268'); g.addColorStop(0.18, '#c9ced3'); g.addColorStop(0.36, '#7b8188'); g.addColorStop(0.5, '#3d4146');
    g.addColorStop(0.62, '#c3c8cd'); g.addColorStop(0.8, '#7a8087'); g.addColorStop(1, '#4a4f55');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#2b2e32'; c.fillRect(0, 0, 3, h);
  });
  tx.concrete = canvasTex(128, 64, (c, w, h) => {
    noiseFill(c, w, h, '#d9d9d4', 0.12, 3000, rnd, 1.5);
    c.fillStyle = '#c8102e'; c.fillRect(0, h * 0.78, w / 2, h * 0.22); c.fillStyle = '#f4f4f4'; c.fillRect(w / 2, h * 0.78, w / 2, h * 0.22);
    c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(w - 2, 0, 2, h);
  });
  tx.fence = canvasTex(512, 256, (c, w, h) => { // 4 m bay: steel post, cables, fine mesh (U up, V along: drawn on its side)
    c.setTransform(0, 1, 1, 0, 0, 0); // draw as x = along, y = up
    const W = h, H = w; c.clearRect(0, 0, W, H); c.strokeStyle = 'rgba(150,156,162,0.62)'; c.lineWidth = 1.1;
    for (let i = -H; i < W + H; i += 8) { c.beginPath(); c.moveTo(i, 0); c.lineTo(i + H, H); c.stroke(); c.beginPath(); c.moveTo(i + H, 0); c.lineTo(i, H); c.stroke(); }
    c.fillStyle = 'rgba(105,110,116,1)'; for (const y of [0.02, 0.34, 0.66, 0.97]) c.fillRect(0, y * H, W, 3);
    c.fillStyle = '#6d7278'; c.fillRect(0, 0, 7, H); c.fillStyle = '#a4a9ae'; c.fillRect(1, 0, 2, H);
  });
  tx.crowd = canvasTex(256, 64, (c, w, h) => {
    c.fillStyle = '#2c2f36'; c.fillRect(0, 0, w, h);
    const cols = ['#d62828', '#f7f7f7', '#1d3557', '#ffd60a', '#e85d04', '#2a9d8f', '#e63946', '#c1121f', '#f1faee', '#8d99ae'];
    for (let i = 0; i < 2600; i++) { c.fillStyle = cols[(rnd() * cols.length) | 0]; c.fillRect(rnd() * w, rnd() * h, 2, 3); }
    c.fillStyle = 'rgba(0,0,0,0.35)'; for (let y = 0; y < h; y += 8) c.fillRect(0, y, w, 2);
  });
  // façades, 12.8 m square: 0 cladding with roller doors and a ribbon window, 1 rendered masonry with shutters, 2 glazed hall
  const base = (c, w, h) => { const g = c.createLinearGradient(0, h, 0, h - 60); g.addColorStop(0, 'rgba(40,38,34,0.5)'); g.addColorStop(1, 'rgba(40,38,34,0)'); c.fillStyle = g; c.fillRect(0, h - 60, w, 60); };
  const pane = (c, x, y, w, h, cols = 2, rows = 1) => { const g = c.createLinearGradient(x, y, x + w * 0.6, y + h); g.addColorStop(0, '#9db4c4'); g.addColorStop(0.45, '#5b7080'); g.addColorStop(1, '#26333d'); c.fillStyle = '#d5d8d9'; c.fillRect(x - 3, y - 3, w + 6, h + 6); c.fillStyle = g; c.fillRect(x, y, w, h); c.fillStyle = '#d5d8d9'; for (let k = 1; k < cols; k++) c.fillRect(x + w * k / cols - 1, y, 2, h); for (let k = 1; k < rows; k++) c.fillRect(x, y + h * k / rows - 1, w, 2); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x, y, w, 4); };
  tx.fac = [
    canvasTex(512, 512, (c, w, h) => { c.fillStyle = '#e6e8e8'; c.fillRect(0, 0, w, h); for (let x = 0; x < w; x += 8) { c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(x, 0, 2, h); c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(x + 4, 0, 1, h); }
      for (const y of [128, 292]) { for (let x = 6; x < w; x += 101) pane(c, x + 4, y - 2, 88, 46, 3); c.fillStyle = '#8f979c'; c.fillRect(0, y + 56, w, 5); c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, y + 61, w, 6); }
      for (let k = 0; k < 3; k++) { const x = 16 + k * 170; if (k === 1) { pane(c, x + 20, h - 112, 40, 110, 1); pane(c, x + 74, h - 104, 62, 50, 2); continue; } c.fillStyle = '#6d757b'; c.fillRect(x, h - 138, 140, 138); for (let y = h - 134; y < h; y += 9) { c.fillStyle = '#b9c0c4'; c.fillRect(x + 4, y, 132, 7); c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x + 4, y + 6, 132, 2); } } base(c, w, h); }),
    canvasTex(512, 512, (c, w, h) => { noiseFill(c, w, h, '#ece4d6', 0.10, 9000, rnd, 3); for (let i = 0; i < 16; i++) { c.fillStyle = `rgba(90,78,60,${0.03 + rnd() * 0.05})`; c.fillRect(rnd() * w, 0, 6 + rnd() * 30, h); }
      for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) { const x = 38 + k * 128, y = h - 104 - f * 128; if (!f && k === 1) { c.fillStyle = '#5a4230'; c.fillRect(x + 2, h - 92, 44, 92); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(x + 2, h - 92, 44, 5); continue; } pane(c, x, y, 48, 66, 2, 2); c.fillStyle = '#55695a'; for (const s of [x - 25, x + 53]) { c.fillRect(s, y - 2, 20, 70); } c.fillStyle = 'rgba(0,0,0,0.25)'; for (let q = 0; q < 70; q += 5) { c.fillRect(x - 25, y - 2 + q, 20, 1.5); c.fillRect(x + 53, y - 2 + q, 20, 1.5); } c.fillStyle = '#c9c0b0'; c.fillRect(x - 6, y + 70, 60, 5); } base(c, w, h); }),
    canvasTex(512, 512, (c, w, h) => { const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#a9c3d4'); g.addColorStop(0.5, '#5f7c90'); g.addColorStop(1, '#34495a'); c.fillStyle = g; c.fillRect(0, 0, w, h); for (let k = 0; k < 60; k++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '10,20,30'},${rnd() * 0.12})`; c.fillRect((rnd() * 8 | 0) * 64, (rnd() * 8 | 0) * 64, 64, 64); } c.fillStyle = '#e9ecec'; for (let x = 0; x < w; x += 64) c.fillRect(x, 0, 4, h); for (let y = 0; y < h; y += 128) { c.fillRect(0, y, w, 16); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(0, y + 16, w, 5); c.fillStyle = '#e9ecec'; } base(c, w, h); }),
  ];
  for (const f of tx.fac) f.anisotropy = maxAniso;
  tx.roof = canvasTex(128, 128, (c, w, h) => { noiseFill(c, w, h, '#f2f2f0', 0.16, 2600, rnd, 2); for (let y = 0; y < h; y += 16) { c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(0, y, w, 3); for (let x = (y / 16 % 2) * 8; x < w; x += 16) { c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(x, y, 2, 16); } } });
  tx.garage = canvasTex(256, 512, (c) => { // one garage bay: open door, lit interior, tyre racks, team board
    // drawn as a 512 wide x 256 tall bay, transposed: the swept façade runs U up the wall and V along the lane
    const w = 512, h = 256; c.setTransform(0, 1, -1, 0, h, 0);
    c.fillStyle = '#d9dad6'; c.fillRect(0, 0, w, h);
    const dx0 = 26, dx1 = w - 26, dy0 = 46;
    const g = c.createLinearGradient(0, dy0, 0, h); g.addColorStop(0, '#f4f6f8'); g.addColorStop(0.18, '#9ea6ad'); g.addColorStop(1, '#4b5157');
    c.fillStyle = g; c.fillRect(dx0, dy0, dx1 - dx0, h - dy0);
    c.fillStyle = '#c9ccd0'; c.fillRect(dx0 + 20, h - 92, dx1 - dx0 - 40, 4); // back wall line
    c.fillStyle = '#ffffff'; for (let x = dx0 + 40; x < dx1 - 30; x += 70) c.fillRect(x, dy0 + 6, 46, 5); // ceiling lights
    for (const x0 of [dx0 + 10, dx1 - 70]) { // tyre racks
      c.fillStyle = '#5b6168'; c.fillRect(x0, h - 150, 60, 150);
      c.fillStyle = '#16181a'; for (let r = 0; r < 4; r++) for (let k = 0; k < 2; k++) { c.beginPath(); c.arc(x0 + 15 + k * 30, h - 130 + r * 36, 13, 0, 7); c.fill(); }
    }
    c.fillStyle = '#2b3036'; c.fillRect(dx0 + 120, h - 120, 70, 55); c.fillStyle = '#7fd0ff'; c.fillRect(dx0 + 125, h - 116, 60, 34); // timing screens
    c.fillStyle = '#383d42'; c.fillRect(dx1 - 200, h - 70, 90, 70); // tool trolley
    c.fillStyle = '#7d8388'; c.fillRect(0, h - 10, w, 10); // floor edge
    c.fillStyle = '#20262c'; c.fillRect(dx0 + 40, 8, dx1 - dx0 - 80, 30); // team board
    c.fillStyle = '#e8c21a'; c.fillRect(dx0 + 40, 36, dx1 - dx0 - 80, 3);
    c.fillStyle = '#9aa3aa'; c.fillRect(0, 0, 4, h); c.fillRect(w - 4, 0, 4, h); // pillars
  });
  tx.glazing = canvasTex(128, 128, (c, w, h) => { // pit building upper floor: tinted glass with mullions (U = up the wall, V = along)
    const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#3d4f5e'); g.addColorStop(1, '#8fa7b8');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.fillStyle = '#dfe2e0'; c.fillRect(0, 0, 10, h); c.fillRect(w - 10, 0, 10, h); c.fillRect(w * 0.5 - 2, 0, 4, h);
    for (let y = 0; y < h; y += 32) c.fillRect(0, y, w, 3);
  });
  tx.oldConcrete = canvasTex(128, 128, (c, w, h) => {
    noiseFill(c, w, h, '#a9a69c', 0.2, 9000, rnd, 2);
    for (let i = 0; i < 26; i++) { c.fillStyle = `rgba(40,45,35,${0.05 + rnd() * 0.12})`; c.fillRect(rnd() * w, 0, 2 + rnd() * 10, h); }
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(0, 0, w, 2);
  });
  tx.sausage = canvasTex(64, 64, (c, w, h) => {
    c.fillStyle = '#f2c500'; c.fillRect(0, 0, w, h); c.fillStyle = '#1b1b1b'; c.fillRect(0, 0, w, h * 0.12); c.fillRect(0, h * 0.5, w, h * 0.12);
  });
  tx.hoard = canvasTex(1024, 256, (c, w, h) => { // five generic trackside boards (no sponsors)
    const B = boards || [['#c8102e', '#fff', 'MONZA'], ['#0b6b3a', '#fff', 'AUTODROMO'], ['#111', '#f2c500', 'GT3'], ['#f4f4f0', '#c8102e', '1922'], ['#1d3557', '#fff', 'PARCO']];
    B.forEach(([bg, fg, t], k) => {
      const y = k * h / 5; c.fillStyle = bg; c.fillRect(0, y, w, h / 5);
      c.fillStyle = fg; c.font = `bold ${Math.round(h / 5 * 0.72)}px Arial, sans-serif`; c.textBaseline = 'middle';
      for (let x = 20; x < w; x += w / 2) c.fillText(t, x, y + h / 10 + 2);
    });
  });
  tx.sky = null;
  tx.blob = canvasTex(64, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.7, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save(); c.scale(1, 2); c.fillStyle = g; c.fillRect(0, 0, w, h / 2); c.restore();
  }, false);
  for (const k in tx) if (tx[k] && tx[k].isTexture) tx[k].anisotropy = maxAniso;
  return tx;
}

// Generic swept geometry along the track.
// idx: array of sample indices (consecutive). profile: [[lateral, height, v]] where lateral is
// measured from the centreline (signed, + right) or via a function (i) => lateral.
function sweep(T, idx, profile, uScale = 0.1, colorFn = null) {
  const P = profile.length, M = idx.length;
  const pos = new Float32Array(M * P * 3), uv = new Float32Array(M * P * 2);
  const col = colorFn ? new Float32Array(M * P * 3) : null;
  for (let m = 0; m < M; m++) {
    const i = idx[m];
    for (let p = 0; p < P; p++) {
      const pr = profile[p];
      const lat = typeof pr[0] === 'function' ? pr[0](i) : pr[0];
      const h = typeof pr[1] === 'function' ? pr[1](i) : pr[1];
      const k = (m * P + p);
      pos[k * 3] = T.x[i] + T.nx[i] * lat; pos[k * 3 + 1] = T.over ? h + overLift(T, i, lat) : h; pos[k * 3 + 2] = -(T.y[i] + T.ny[i] * lat);
      uv[k * 2] = typeof pr[2] === 'function' ? pr[2](i) : pr[2]; uv[k * 2 + 1] = (m + idx[0]) * T.ds * uScale;
      if (col) { const cc = colorFn(i, p); col[k * 3] = cc[0]; col[k * 3 + 1] = cc[1]; col[k * 3 + 2] = cc[2]; }
    }
  }
  const index = [];
  for (let m = 0; m < M - 1; m++) for (let p = 0; p < P - 1; p++) {
    const a = m * P + p, b = a + 1, c = a + P, d = c + 1;
    index.push(a, b, c, b, d, c); // faces point up for left-to-right profiles
  }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T3.BufferAttribute(uv, 2));
  if (col) g.setAttribute('color', new T3.BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

// Split the closed lap into runs of consecutive indices where pred(i) holds (wrap aware).
function runs(T, pred) {
  const N = T.N, out = [];
  let start = -1;
  for (let i = 0; i < N; i++) if (!pred(i)) { start = i; break; }
  if (start < 0) { const all = []; for (let i = 0; i <= N; i++) all.push(i % N); return [all]; }
  let cur = null;
  for (let k = 1; k <= N; k++) {
    const i = (start + k) % N;
    if (pred(i)) { if (!cur) { cur = [(i - 1 + N) % N]; } cur.push(i); }
    else if (cur) { cur.push(i); out.push(cur); cur = null; }
  }
  if (cur) out.push(cur);
  return out;
}

function mergeGeoms(list) {
  let nv = 0, ni = 0; const hasCol = list.some(g => g.getAttribute('color'));
  for (const g of list) { nv += g.getAttribute('position').count; ni += g.index ? g.index.count : g.getAttribute('position').count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), col = hasCol ? new Float32Array(nv * 3) : null;
  const idx = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const g of list) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv'), c = g.getAttribute('color');
    pos.set(p.array, ov * 3); if (n) nor.set(n.array, ov * 3); if (u) uv.set(u.array, ov * 2);
    if (col) { if (c) col.set(c.array, ov * 3); else col.fill(1, ov * 3, (ov + p.count) * 3); }
    if (g.index) { const a = g.index.array; for (let k = 0; k < a.length; k++) idx[oi + k] = a[k] + ov; oi += a.length; }
    else { for (let k = 0; k < p.count; k++) idx[oi + k] = ov + k; oi += p.count; }
    ov += p.count;
  }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.BufferAttribute(nor, 3));
  g.setAttribute('uv', new T3.BufferAttribute(uv, 2)); if (col) g.setAttribute('color', new T3.BufferAttribute(col, 3));
  g.setIndex(new T3.BufferAttribute(idx, 1));
  return g;
}


// Build a mesh from rows of profile points: rows[m][p] = [x, h, y] in the 2D track frame.
function ribbon(rows, uvFn) {
  const M = rows.length, P = rows[0].length;
  const pos = new Float32Array(M * P * 3), uv = new Float32Array(M * P * 2);
  for (let m = 0; m < M; m++) for (let p = 0; p < P; p++) {
    const k = m * P + p, q = rows[m][p];
    pos[k * 3] = q[0]; pos[k * 3 + 1] = q[1]; pos[k * 3 + 2] = -q[2];
    const t = uvFn(m, p); uv[k * 2] = t[0]; uv[k * 2 + 1] = t[1];
  }
  const index = [];
  for (let m = 0; m < M - 1; m++) for (let p = 0; p < P - 1; p++) {
    const a = m * P + p, b = a + 1, c = a + P, d = c + 1;
    index.push(a, b, c, b, d, c);
  }
  const g = new T3.BufferGeometry();
  g.setAttribute('position', new T3.BufferAttribute(pos, 3));
  g.setAttribute('uv', new T3.BufferAttribute(uv, 2));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

// Extrude a footprint polygon (flat [x,y,...] in the track frame) to per-vertex heights h[].
// Returns { top, sides } non-indexed geometries.
function extrude(flat, h, uvTop, uvSide) {
  let pts = []; for (let k = 0; k < flat.length; k += 2) pts.push(new T3.Vector2(flat[k], flat[k + 1]));
  let hh = typeof h === 'number' ? pts.map(() => h) : h.slice();
  if (pts.length > 2 && pts[0].distanceTo(pts[pts.length - 1]) < 0.05) { pts.pop(); hh.pop(); }
  const tris = T3.ShapeUtils.triangulateShape(pts, []);
  const tp = [], tu = [];
  for (const f of tris) for (const k of f) { const p = pts[k]; tp.push(p.x, hh[k], -p.y); const u = uvTop(p.x, p.y, hh[k]); tu.push(u[0], u[1]); }
  const sp = [], su = [];
  let run = 0;
  for (let k = 0; k < pts.length; k++) {
    const a = pts[k], b = pts[(k + 1) % pts.length], ha = hh[k], hb = hh[(k + 1) % pts.length];
    const l = a.distanceTo(b);
    sp.push(a.x, 0, -a.y, b.x, 0, -b.y, b.x, hb, -b.y, a.x, 0, -a.y, b.x, hb, -b.y, a.x, ha, -a.y);
    const u0 = uvSide(run, 0), u1 = uvSide(run + l, 0), u2 = uvSide(run + l, hb), u3 = uvSide(run, ha);
    su.push(...u0, ...u1, ...u2, ...u0, ...u2, ...u3);
    run += l;
  }
  const mk = (p, u) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(u, 2)); g.computeVertexNormals(); return g; };
  return { top: mk(tp, tu), sides: mk(sp, su) };
}

// Sun and sky for the session's hour (Monza in September: sunrise ~6:55, sunset ~19:35)
export const TOD = {
  morning: { label: 'Morning', az: 112, el: 22, sun: '#ffe7c6', disc: '#fff1d6', sunI: 0.88, top: '#4b86cd', hor: '#e2e5e3', hemiSky: '#dde8f3', hemiI: 0.7, fog: '#e0e2e0', cloud: '#ffffff', light: 0.95, glow: 0.25, amb: 17, dark: 0 },
  midday: { label: 'Midday', az: 190, el: 50, sun: '#fff6e8', disc: '#fff9ec', sunI: 1.0, top: '#3d7ed0', hor: '#d4e5f2', hemiSky: '#dfefff', hemiI: 0.76, fog: '#d6e6f2', cloud: '#ffffff', light: 1, glow: 0.1, amb: 26, dark: 0 },
  afternoon: { label: 'Afternoon', az: 232, el: 47, sun: '#fff3dc', disc: '#fff7df', sunI: 0.95, top: '#3f7fcf', hor: '#d6e6f2', hemiSky: '#dfefff', hemiI: 0.75, fog: '#d6e6f2', cloud: '#ffffff', light: 1, glow: 0.12, amb: 25, dark: 0 },
  evening: { label: 'Evening', az: 262, el: 13, sun: '#ffcf96', disc: '#ffe2b8', sunI: 0.82, top: '#4972b6', hor: '#efd6b8', hemiSky: '#e6ddd2', hemiI: 0.62, fog: '#e6d6c4', cloud: '#ffe6cc', light: 0.88, glow: 0.45, amb: 21, dark: 0.1 },
  dusk: { label: 'Dusk', az: 284, el: 2.5, sun: '#ff9b5a', disc: '#ffb070', sunI: 0.42, top: '#28396b', hor: '#f0a575', hemiSky: '#8c90b4', hemiI: 0.45, fog: '#aa98a0', cloud: '#f3a98a', light: 0.62, glow: 0.8, amb: 18, dark: 0.55 },
};
// the whole day by the hour: the fixed settings above plus night and the changes in between
const NIGHT = { label: 'Night', az: 150, el: 32, sun: '#a9bde8', disc: '#e8edf8', sunI: 0.1, top: '#04060e', hor: '#111a2c', hemiSky: '#3d4c70', hemiI: 0.27, fog: '#0c1220', cloud: '#2a3040', light: 0.16, glow: 0, amb: 13, dark: 1 };
const DARKEST = { ...NIGHT, az: 296, el: -5, sunI: 0, top: '#0b1228', hor: '#3a3550', hemiSky: '#48506f', hemiI: 0.26, fog: '#282a3d', cloud: '#4a4358', light: 0.3, sun: '#c06a50', glow: 0.35, dark: 0.9, amb: 16 };
const HOURS = [[0, NIGHT], [4.6, NIGHT], [5.4, { ...DARKEST, az: 78, amb: 11 }], [6.4, { ...TOD.dusk, az: 88, el: 3, amb: 11 }], [7.3, { ...TOD.evening, az: 98, el: 12, amb: 13 }], [8.6, TOD.morning], [12.8, TOD.midday], [15, TOD.afternoon], [18.2, TOD.evening], [19.4, TOD.dusk], [20.2, DARKEST], [21, NIGHT], [24, NIGHT]];
export const TOD_HOUR = { morning: 8.6, midday: 12.8, afternoon: 15, evening: 18.2, dusk: 19.4, night: 22 };
export function todAt(h) {
  h = ((h % 24) + 24) % 24; let k = 0; while (k < HOURS.length - 2 && HOURS[k + 1][0] <= h) k++;
  const [h0, A] = HOURS[k], [h1, B] = HOURS[k + 1], f = Math.min(1, Math.max(0, (h - h0) / (h1 - h0)));
  if (f === 0 || A === B) return A;
  const out = { label: A.label }, T3 = THREE, ca = new T3.Color(), cb = new T3.Color();
  // the light changes from sun to moon while neither shines
  const jump = Math.abs(A.az - B.az) > 60;
  for (const key in A) {
    if (key === 'label') continue;
    if ((key === 'az' || key === 'el') && jump && (A === NIGHT || B === NIGHT)) { out[key] = A === NIGHT ? (f < 0.5 ? A[key] : B[key]) : (f < 0.5 ? A[key] : B[key]); continue; }
    out[key] = typeof A[key] === 'string' ? '#' + ca.set(A[key]).lerp(cb.set(B[key]), f).getHexString() : A[key] + (B[key] - A[key]) * f;
  }
  if (jump && (A === NIGHT || B === NIGHT)) out.sunI = Math.max(0, (A === NIGHT ? 1 - 2 * f : 2 * f - 1)) * NIGHT.sunI;
  out.moon = (A === NIGHT && f < 0.5) || (B === NIGHT && f >= 0.5);
  return out;
}

// Clouds drawn in the sky itself: a tiling noise layer seen in perspective, lit from the sun's side, drifting with the wind.
function cloudSky(mat, sunDir) {
  const n = 256, d = new Uint8Array(n * n * 4), R0 = rng(23), g0 = 64, gr = []; for (let k = 0; k < g0 * g0 * 2; k++) gr.push(R0());
  const lay = (x, y, f, o) => { const fx = x * f / n, fy = y * f / n, a = Math.floor(fx), b = Math.floor(fy), u = fx - a, v = fy - b, s = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v), G = (i, j) => gr[(((j % f) + f) % f) * g0 + (((i % f) + f) % f) + o]; const p = G(a, b) + (G(a + 1, b) - G(a, b)) * s, r = G(a, b + 1) + (G(a + 1, b + 1) - G(a, b + 1)) * s; return p + (r - p) * q; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { let v = 0, w = 0, am = 0.5, tot = 0; for (let f = 4, o = 0; f <= 64; f *= 2, o++) { v += (1 - Math.abs(lay(x, y, f, 0) * 2 - 1)) * am; w += lay(x, y, f, g0 * g0) * am; tot += am; am *= 0.52; } const k = (y * n + x) * 4; d[k] = v / tot * 255; d[k + 1] = w / tot * 255; d[k + 2] = 0; d[k + 3] = 255; }
  const t = new T3.DataTexture(d, n, n, T3.RGBAFormat); t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  const U = { tCl: { value: t }, uClT: { value: new T3.Vector2(0.13, 0.4) }, uClA: { value: 1 }, uCov: { value: 0.15 }, uClL: { value: new T3.Color('#ffffff') }, uClS: { value: new T3.Color('#a9b7c6') }, uClSun: { value: sunDir } };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'varying vec3 vSd;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vSd = position;').replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position.z = gl_Position.w * 0.999999;');
    sh.fragmentShader = `varying vec3 vSd; uniform sampler2D tCl; uniform vec2 uClT; uniform float uClA, uCov; uniform vec3 uClL, uClS, uClSun;
      float cl(vec2 m) { vec2 a = texture2D(tCl, m).rg, b = texture2D(tCl, m * 3.7 + 0.31).rg; return a.g * 0.62 + a.r * 0.16 + b.g * 0.15 + b.r * 0.07; }\n` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec3 sd = normalize(vSd);
      if (sd.y > 0.012 && uClA > 0.01) {
        vec2 m = sd.xz / (sd.y + 0.16) * 0.115 + uClT; float c0 = cl(m), th = mix(0.545, 0.34, uCov), a = smoothstep(th, th + 0.10, c0);
        vec2 to = normalize(uClSun.xz + 0.001) * 0.016; float lit = clamp(0.62 + (c0 - cl(m + to)) * 5.5 - (c0 - th) * 1.1, 0.0, 1.0);
        float near = pow(max(dot(sd, uClSun), 0.0), 10.0); vec3 cc = mix(uClS, uClL, lit) + uClL * near * 0.22 * (1.0 - a * 0.7);
        float wisp = smoothstep(0.50, 0.80, texture2D(tCl, sd.xz / (sd.y + 0.30) * vec2(0.05, 0.16) + uClT.yx * 0.6).g) * 0.35;
        float hz = smoothstep(0.012, 0.16, sd.y); diffuseColor.rgb = mix(diffuseColor.rgb, uClL, wisp * hz * uClA); diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, cc, 0.35 + 0.65 * hz), a * uClA * smoothstep(0.012, 0.07, sd.y));
      }`);
  };
  return U;
}

export function buildWorld(scene, T, renderer, quality, env) {
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const tx = makeTextures(maxAniso, T.def && T.def.boards, T.def && T.def.kerbCols);
  const N = T.N;
  const all = (i) => true;
  const full = []; for (let i = 0; i <= N; i++) full.push(i % N);
  const world = { tx }, LK = lookOf(T), v3 = (a) => `vec3(${a.map((q) => (+q).toFixed(3)).join(', ')})`;
  const n0 = scene.children.length;
  const lam = (o) => new T3.MeshLambertMaterial(o);
  const fenceMat = lam({ map: tx.fence, transparent: true, depthWrite: false, side: T3.DoubleSide, color: '#c4c9ce' });
  // Layers are separated geometrically (polygonOffset misbehaves at grazing angles on some GPUs).
  const offset = (m) => m;
  const [sMain0, sMain1] = (T.def && T.def.sMain) || [5485, 560]; // the main straight (wraps through s = 0)
  const isMain = (i) => { const s = i * T.ds; return s > sMain0 || s < sMain1; };

  // --- Sky dome and lights (colours and sun position are set by setSky: time of day and cloud)
  const skyGeo = new T3.SphereGeometry(2600, 32, 16);
  const skyCol = new T3.BufferAttribute(new Float32Array(skyGeo.getAttribute('position').count * 3), 3);
  skyGeo.setAttribute('color', skyCol);
  const sky = new T3.Mesh(skyGeo, new T3.MeshBasicMaterial({ vertexColors: true, side: T3.BackSide, fog: false, depthWrite: false }));
  const sunDir = new T3.Vector3(-0.45, 0.62, 0.35).normalize();
  const cloudU = world.cloudU = cloudSky(sky.material, sunDir);
  sky.renderOrder = 0.55; /* after the solid scenery: only the open sky is shaded */ scene.add(sky); world.sky = sky;
  const sunM = new T3.Mesh(new T3.CircleGeometry(60, 24), new T3.MeshBasicMaterial({ color: '#fff7df', fog: false, depthWrite: false }));
  sky.add(sunM);
  scene.fog = new T3.Fog('#d6e6f2', 250, 2100);
  const fogFar = quality > 0 ? 2100 : quality < 0 ? 850 : 1300;
  const hemi = new T3.HemisphereLight('#dfefff', '#5d6b3c', 0.75); scene.add(hemi);
  const sun = new T3.DirectionalLight('#fff3dc', 0.95); sun.position.copy(sunDir.clone().multiplyScalar(100)); scene.add(sun);
  scene.add(sun.target);
  world.sunDir = sunDir; world.hemi = hemi;
  if (quality > 0) {
    // real-time shadows from the cars, in a box that follows the player
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = T3.PCFShadowMap;
    sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
    const sc2 = sun.shadow.camera; sc2.left = -38; sc2.right = 38; sc2.top = 38; sc2.bottom = -38; sc2.near = 20; sc2.far = 320;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  }
  world.setShadows = (on) => {
    on = on && quality > 0;
    if (renderer.shadowMap.enabled === on) return;
    renderer.shadowMap.enabled = on; sun.castShadow = on;
    scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  };
  // mid-race: empty the shadow picture without rebuilding every material (that would freeze a phone for a moment)
  world.dropShadows = () => { scene.traverse((o) => { if (o.castShadow && o.isMesh) o.castShadow = false; }); };
  const shR = new T3.Vector3(), shU = new T3.Vector3(), shP = new T3.Vector3(), TEXEL = 76 / 1024;
  world.followShadow = (x, y, z) => {
    // move in whole shadow texels, or the shadow edges crawl as the car drives
    if (renderer.shadowMap.enabled) {
      shR.set(0, 1, 0).cross(sunDir).normalize(); shU.copy(sunDir).cross(shR).normalize(); shP.set(x, z, -y);
      const a = shP.dot(shR), b = shP.dot(shU); shP.addScaledVector(shR, Math.round(a / TEXEL) * TEXEL - a).addScaledVector(shU, Math.round(b / TEXEL) * TEXEL - b);
      sun.target.position.copy(shP); sun.position.copy(shP).addScaledVector(sunDir, 160); return;
    }
    // (also without shadows: the light's direction is the line from its position to its target)
    sun.target.position.set(x, z, -y); sun.position.set(x, z, -y).addScaledVector(sunDir, 160);
  };
  // --- baked sun shadows of the park's trees, grandstands and buildings (world-space texture, 2 m/texel)
  const shade = (() => {
    const g = T.lc, res = quality <= 0 && Math.max(g.W, g.H) * g.res > 3600 ? 4 : 2;
    const Wm = g.W * g.res, Hm = g.H * g.res;
    const cw = Math.ceil(Wm / res), chh = Math.ceil(Hm / res);
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = chh;
    const c = cv.getContext('2d');
    const ops = []; let tex = null;
    const P = (x, y) => [(x - g.x0) / res, (g.y1 - y) / res];
    let job = null;
    // draws every shadow; with sliced = true, returns a function that draws the next n and tells when it is done
    const draw = (dir, sliced) => {
      c.globalCompositeOperation = 'source-over'; c.fillStyle = '#fff'; c.fillRect(0, 0, cw, chh);
      c.globalCompositeOperation = 'darken';
      const elev = Math.max(0.16, Math.asin(dir.y)), cot = 1 / Math.tan(elev); // very low sun: shadows fade (see shadeK) rather than run for 100s of metres
      const sdx = -dir.x, sdy = dir.z; // shadow direction in survey x/y (away from the sun)
      const sl = Math.hypot(sdx, sdy) || 1, ux = sdx / sl, uy = sdy / sl;
      const one = (o) => {
        if (o[0] === 0) {
          const [, x, y, hc, r] = o;
          const off = hc * cot, [px, py] = P(x + ux * off, y + uy * off);
          const grd = c.createRadialGradient(px, py, 0, px, py, r * 1.15 / res);
          grd.addColorStop(0, '#5a5a5a'); grd.addColorStop(0.7, '#6a6a6a'); grd.addColorStop(1, 'rgba(255,255,255,0)');
          c.fillStyle = grd; c.beginPath(); c.ellipse(px, py, r * 1.15 / res, r * 1.15 / res, 0, 0, 7); c.fill();
        } else {
          const [, flat, h] = o;
          c.fillStyle = '#626262';
          for (let f = 0; f <= 1.0001; f += 0.2) {
            const off = h * f * cot; c.beginPath();
            for (let k = 0; k < flat.length; k += 2) { const [px, py] = P(flat[k] + ux * off, flat[k + 1] + uy * off); k ? c.lineTo(px, py) : c.moveTo(px, py); }
            c.closePath(); c.fill();
          }
        }
      };
      if (!sliced) { for (const o of ops) one(o); return null; }
      let k = 0; return (n) => { for (const e = Math.min(ops.length, k + n); k < e; k++) one(ops[k]); return k >= ops.length; };
    };
    return {
      ops,
      tree(x, y, hc, r) { ops.push([0, x, y, hc, r]); }, // crown centre height hc, crown radius r
      poly(flat, h) { ops.push([1, flat, h]); },
      finish() {
        draw(sunDir);
        const t = tex = new T3.CanvasTexture(cv); t.minFilter = T3.LinearMipmapLinearFilter; t.magFilter = T3.LinearFilter;
        world.shadeTex = t; world.shadeRect = new T3.Vector4(g.x0, g.y1 - Hm, Wm, Hm);
        return t;
      },
      rebake(dir) { if (!tex) return; job = null; draw(dir); tex.needsUpdate = true; },
      start(dir) { if (!tex) return; job = draw(dir, true); },
      step() { if (!job) return; if (!job(260)) return; job = null; tex.needsUpdate = true; },
    };
  })();
  world.shadeK = { value: 1 }; // strength of the baked shadows (sun and cloud)
  // --- water on the road: darker, glossy surfaces that mirror the sky, with puddles where the film is deep.
  // The track takes its film from the weather model (racing line vs the rest, per 10 m); other flat
  // surfaces (lines, kerbs, run-off, grass) from the lap average.
  const wetU = world.wetU = {
    tWet: { value: null }, uWetLen: { value: T.L }, uWetG: { value: 0 }, uRainK: { value: 0 },
    uSkyRefl: { value: new T3.Color('#c8d2da') }, uSunDir: { value: sunDir }, uSunCol: { value: new T3.Color('#fff3dc') }, uSunI: { value: 1 },
    tPud: { value: null }, uCamP: { value: new T3.Vector3() }, // (the library does not send the camera position to this kind of material)
  };
  {
    // smooth value noise for puddles (tiles)
    const n = 128, d = new Uint8Array(n * n * 4), R0 = rng(5), gN = 16, gr = [];
    for (let k = 0; k < gN * gN; k++) gr.push(R0());
    const at = (x, y) => gr[((y % gN + gN) % gN) * gN + ((x % gN + gN) % gN)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let v = 0, amp = 0.6, f = gN / n;
      for (let o = 0; o < 3; o++) {
        const fx = x * f * (1 << o), fy = y * f * (1 << o), x0 = Math.floor(fx), y0 = Math.floor(fy), tx0 = fx - x0, ty0 = fy - y0;
        const sx = tx0 * tx0 * (3 - 2 * tx0), sy = ty0 * ty0 * (3 - 2 * ty0);
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * sx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * sx;
        v += (a + (b - a) * sy) * amp; amp *= 0.5;
      }
      const k = (y * n + x) * 4; d[k] = d[k + 1] = d[k + 2] = Math.min(255, v / 1.05 * 255); d[k + 3] = 255;
    }
    const t = new T3.DataTexture(d, n, n, T3.RGBAFormat); t.wrapS = t.wrapT = T3.RepeatWrapping; t.magFilter = T3.LinearFilter; t.minFilter = T3.LinearFilter; t.needsUpdate = true;
    wetU.tPud.value = t;
    const M = Math.ceil(T.L / 10), wd = new Uint8Array(M * 4);
    const wt = new T3.DataTexture(wd, M, 1, T3.RGBAFormat); wt.magFilter = T3.LinearFilter; wt.minFilter = T3.LinearFilter; wt.needsUpdate = true;
    wetU.tWet.value = wt; wetU.uWetLen.value = M * 10;
    world.setWet = (W) => {
      if (!W) { wd.fill(0); wetU.uWetG.value = 0; wt.needsUpdate = true; return; }
      for (let c = 0; c < M; c++) { wd[c * 4] = Math.round(W.line[c] * 255); wd[c * 4 + 1] = Math.round(W.off[c] * 255); }
      wt.needsUpdate = true; wetU.uWetG.value = W.wetness; wetU.uRainK.value = W.rain;
    };
  }
  const wetShader = (sh, kind) => {
    Object.assign(sh.uniforms, wetU);
    const track = kind === 'track', ground = kind === 'ground';
    if (track) {
      sh.vertexShader = 'attribute vec2 aWet; varying vec2 vWetC;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWetC = aWet;');
    }
    sh.fragmentShader = (track ? 'varying vec2 vWetC;\n' : '') + `uniform sampler2D tWet, tPud; uniform float uWetLen, uWetG, uRainK, uSunI; uniform vec3 uSkyRefl, uSunDir, uSunCol, uCamP;
      float wetD;\n` + sh.fragmentShader.replace('#include <alphamap_fragment>', `
      {
        float ww = uWetG;
        ${track ? 'vec4 wt = texture2D(tWet, vec2(vWetC.x / uWetLen, 0.5)); ww = mix(wt.r, wt.g, smoothstep(0.9, 2.5, abs(vWetC.y)));' : ''}
        float pn = texture2D(tPud, vWp.xz * 0.031).r;
        wetD = clamp(ww * (0.55 + 0.9 * pn) - ${ground ? '0.15' : '0.0'}, 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - ${ground ? '0.25' : '0.42'} * smoothstep(0.0, 0.4, wetD);
      }
      #include <alphamap_fragment>`).replace('#include <tonemapping_fragment>', ground ? '#include <tonemapping_fragment>' : `
      if (wetD > 0.01) {
        vec3 V = normalize(uCamP - vWp);
        float fr = pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0);
        float rk = smoothstep(0.04, 0.7, wetD);
        // rain drops roughen the mirror; still water reflects the sky clearly
        float rough = 0.55 + 0.45 * (1.0 - uRainK * 0.6);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uSkyRefl, rk * (0.12 + 0.6 * fr) * rough);
        vec3 Rf = reflect(-V, vec3(0.0, 1.0, 0.0));
        float gl = pow(max(dot(Rf, uSunDir), 0.0), 40.0 + 200.0 * rk) * uSunI;
        gl_FragColor.rgb += uSunCol * gl * rk * 1.4;
      }
      #include <tonemapping_fragment>`);
  };
  const shaded = []; // materials that take the baked shadow
  const bakeShade = (mat) => {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev(sh, r);
      sh.uniforms.tShade = { value: world.shadeTex }; sh.uniforms.shadeRect = { value: world.shadeRect }; sh.uniforms.shadeK = world.shadeK;
      if (!sh.vertexShader.includes('varying vec3 vWp')) {
        sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        sh.fragmentShader = 'varying vec3 vWp;\n' + sh.fragmentShader;
      }
      const at = sh.fragmentShader.includes('#include <map_fragment>') ? '#include <map_fragment>' : '#include <color_fragment>';
      sh.fragmentShader = 'uniform sampler2D tShade; uniform vec4 shadeRect; uniform float shadeK;\n' + sh.fragmentShader.replace(at, at + `
        vec2 suv = vec2((vWp.x - shadeRect.x) / shadeRect.z, (-vWp.z - shadeRect.y) / shadeRect.w);
        float shv = texture2D(tShade, suv).r;
        diffuseColor.rgb *= mix(vec3(1.0) - vec3(0.52, 0.48, 0.42) * shadeK, vec3(1.0), smoothstep(0.3, 1.0, shv));`);
      if (mat.userData.wet) wetShader(sh, mat.userData.wet);
    };
    const key = 'shade' + shaded.length + (mat.userData.wet || ''); mat.customProgramCacheKey = () => key;
    shaded.push(mat);
    return mat;
  };

  // --- Ground: one plane over the surveyed area, splat-mapped from the land-cover raster
  // (grass / paved run-off and roads / gravel traps / forest floor), plus a plain outer plane.
  {
    const g = T.lc;
    // (a long circuit's picture grows with its map, or the edges of the run-off would smear)
    const big = Math.max(g.W, g.H) * g.res > 3600, dim = (n) => !big ? (quality > 0 ? 2048 : 1024) : Math.min(4096, Math.round(n * g.res / (quality > 0 ? 2.2 : 4) / 4) * 4), size = dim(g.W), sizeH = dim(g.H);
    const data = new Uint8Array(size * sizeH * 4);
    // class -> [gravel, grass, paved, forest] weights
    const W8 = [[0, 255, 0, 0], [0, 0, 255, 0], [255, 0, 0, 0], [0, 0, 0, 255], [0, 30, 225, 0], [0, 0, 255, 0]];
    const fx = g.W / size, fy = g.H / sizeH;
    for (let r = 0; r < sizeH; r++) {
      const dr = sizeH - 1 - r; // texture row 0 is the south edge
      for (let c = 0; c < size; c++) {
        let a0 = 0, a1 = 0, a2 = 0, a3 = 0;
        for (const oy of [0.25, 0.75]) for (const ox of [0.25, 0.75]) {
          const sr = Math.min(g.H - 1, Math.floor((r + oy) * fy)), sc = Math.min(g.W - 1, Math.floor((c + ox) * fx));
          const w = W8[g.data[sr * g.W + sc]] || W8[0];
          a0 += w[0]; a1 += w[1]; a2 += w[2]; a3 += w[3];
        }
        const k = (dr * size + c) * 4;
        data[k] = a0 >> 2; data[k + 1] = a1 >> 2; data[k + 2] = a2 >> 2; data[k + 3] = a3 >> 2;
      }
    }
    if (quality > 0) { const tmp = new Uint8Array(data.length), row = size * 4; // round the survey's staircase edges
      for (let pass = 0; pass < 2; pass++) { const src = pass ? tmp : data, dst = pass ? data : tmp, st = pass ? row : 4; for (let k = 2 * st; k < data.length - 2 * st; k++) dst[k] = (src[k - 2 * st] + 4 * src[k - st] + 6 * src[k] + 4 * src[k + st] + src[k + 2 * st]) >> 4; } }
    const splat = new T3.DataTexture(data, size, sizeH, T3.RGBAFormat);
    splat.magFilter = T3.LinearFilter; splat.minFilter = T3.LinearMipmapLinearFilter; splat.generateMipmaps = true;
    splat.anisotropy = maxAniso; splat.needsUpdate = true;
    const Wm = g.W * g.res, Hm = g.H * g.res;
    const mat = lam({ map: splat });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.tGrass = { value: tx.grass }; sh.uniforms.tGravel = { value: tx.gravel }; sh.uniforms.tPaved = { value: tx.runoff };
      sh.vertexShader = 'varying vec3 vWp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 vWp;\nuniform sampler2D tGrass, tGravel, tPaved;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
        vec4 sw = texture2D(map, vUv);
        vec2 q = vWp.xz;
        float macro = texture2D(tGrass, q * 0.013).g;
        vec3 cg = mix(texture2D(tGrass, q * 0.16).rgb, texture2D(tGrass, vec2(q.y - q.x * 0.31, q.x + q.y * 0.31) * 0.043).rgb, 0.4) * (0.55 + 1.05 * macro);
        cg = mix(cg, cg * vec3(1.22, 1.08, 0.72), smoothstep(0.36, 0.5, macro) * ${LK.dry.toFixed(2)}); // drier patches
        cg *= ${v3(LK.grass)}; cg = mix(vec3(dot(cg, vec3(0.3, 0.59, 0.11))), cg, 0.72) * vec3(1.06, 0.98, 0.92);
        vec3 cf = ${v3(LK.wood)} * (0.62 + 0.75 * macro);
        // the survey is coarse: its edges are redrawn crisp and slightly irregular, as a mower, a paver and rolling gravel leave them
        float sum = sw.r + sw.g + sw.b + sw.a + 0.001;
        float en = texture2D(tPud, q * 0.021).r * 0.6 + texture2D(tPud, q * 0.13).r * 0.4 - 0.5;
        float kp = smoothstep(0.455, 0.545, sw.b / sum + en * 0.03), kg = smoothstep(0.40, 0.60, sw.r / max(0.001, sum - sw.b * 0.999) + en * 0.42);
        vec3 c0 = mix(cg, cf, sw.a / (sw.g + sw.a + 0.001));
        float worn = smoothstep(0.12, 0.45, sw.b / sum + en * 0.25) * (1.0 - kp); c0 = mix(c0, c0 * vec3(0.92, 0.80, 0.62), worn * 0.55); // tired grass and dust next to the paving
        if (kg > 0.004) { vec3 cr = texture2D(tGravel, q * 0.31).rgb * (0.80 + 0.40 * texture2D(tPud, q * 0.017).r) * ${v3(LK.gravel)}; cr *= 1.0 + 0.05 * sin(q.x * 2.2 + q.y * 1.3 + en * 9.0); c0 = mix(c0, cr, kg); }
        if (kp > 0.004) { vec3 cp = texture2D(tPaved, q * 0.34).rgb * (0.86 + 0.26 * texture2D(tPud, q * 0.009).r); c0 = mix(c0, cp, kp); }
        diffuseColor.rgb *= c0;`);
    };
    mat.userData.wet = 'ground'; bakeShade(mat);
    for (const geo of groundTiles(T, g.x0, g.y1, Wm, Hm)) { const gm = new T3.Mesh(geo, mat); gm.receiveShadow = true; gm.userData.abs = true; gm.renderOrder = 0.5; scene.add(gm); } // after the track and buildings that cover it
    // plain park ground around the surveyed area (a frame, so it never overlaps the mapped ground)
    const E = 4000, gx0 = g.x0, gx1 = g.x0 + Wm, gyN = g.y1, gyS = g.y1 - Hm, fr = [];
    for (const [ax, ay, bx, by] of [[gx0 - E, gyN, gx1 + E, gyN + E], [gx0 - E, gyS - E, gx1 + E, gyS], [gx0 - E, gyS, gx0, gyN], [gx1, gyS, gx1 + E, gyN]]) {
      // (lifted onto the terrain model below, so a hilly circuit needs the finer mesh)
      const nf = T.geom && T.geom.hilly ? 96 : 24;
      const pg = new T3.PlaneGeometry(bx - ax, by - ay, nf, nf); pg.rotateX(-Math.PI / 2); pg.translate((ax + bx) / 2, T.geom && T.geom.hilly ? -1.5 : -0.1, -(ay + by) / 2); fr.push(pg);
    }
    scene.add(new T3.Mesh(mergeGeoms(fr), fieldShader(lam({ color: '#ffffff' }), LK)));
  }

  // --- Track surface with a darker rubbered racing line (vertex colour)
  const lanes = [-1, -0.55, -0.2, 0.2, 0.55, 1];
  const prof = lanes.map((f) => [(i) => (f < 0 ? f * T.wl[i] : f * T.wr[i]), 0, (i) => (f < 0 ? f * T.wl[i] : f * T.wr[i]) / 7]);
  const trackGeo = sweep(T, full, prof, 1 / 7, (i, p) => {
    const lat = lanes[p] < 0 ? lanes[p] * T.wl[i] : lanes[p] * T.wr[i];
    const dd = Math.abs(lat - T.drl[i]);
    const rub = 1 - 0.2 * T.brakeZone[i] * Math.max(0, 1 - dd / 2.5); // heavier rubber where cars brake
    const k = (0.80 + 0.2 * Math.min(1, dd / 3.5)) * rub;
    return [k, k, k * 1.01];
  });
  {
    // per vertex: distance along the lap and offset from the racing line (for the wet film)
    const pos = trackGeo.attributes.position, P = lanes.length, aw = new Float32Array(pos.count * 2);
    for (let k = 0; k < pos.count; k++) {
      const m = Math.floor(k / P), p = k % P, i = full[m];
      const lat = lanes[p] < 0 ? lanes[p] * T.wl[i] : lanes[p] * T.wr[i];
      aw[k * 2] = m * T.ds; aw[k * 2 + 1] = lat - T.drl[i];
    }
    trackGeo.setAttribute('aWet', new T3.BufferAttribute(aw, 2));
  }
  const trackMatL = offset(lam({ map: tx.asphalt, vertexColors: true }), -2); trackMatL.userData.wet = 'track';
  if (quality > 0) trackMatL.onBeforeCompile = (sh) => {
    // asphalt read close up and far away: a second scale breaks the repeat, tyre lines run along the road
    // where cars drive, joints between the paving lanes, marbles off line, patches of newer surface
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      { vec3 t1 = texture2D(map, vUv * 2.6).rgb * 0.62 + texture2D(map, vUv.yx * 0.9 + 0.37).rgb * 0.38; float t2 = texture2D(tPud, vWp.xz * 0.011).r; diffuseColor.rgb *= t1 * (0.95 + 0.16 * t2);
        float L = vWetC.x, O = abs(vWetC.y), lat = vUv.x * 7.0;
        float st = texture2D(tPud, vec2(vWetC.y * 0.55, L * 0.0035)).r;
        diffuseColor.rgb *= 1.0 - 0.19 * smoothstep(0.34, 0.74, st) * (1.0 - smoothstep(1.2, 3.4, O));
        float jn = min(abs(lat - 0.15), abs(abs(lat) - 3.9)); diffuseColor.rgb *= 1.0 - 0.28 * (1.0 - smoothstep(0.015, 0.05 + fwidth(lat) * 1.5, jn)) * smoothstep(0.35, 0.05, fwidth(lat));
        float cell = floor(L / 90.0 + 0.2 * sin(floor(lat / 4.0))); float hs = fract(sin(cell * 12.99 + step(0.15, lat) * 7.3) * 437.58); diffuseColor.rgb *= (1.0 - ${(LK.road.patch / 2).toFixed(3)} + ${LK.road.patch.toFixed(3)} * hs) * ${v3(LK.road.tint)};
        // the joint across the road where one surface meets the next, and tar-sealed cracks
        float ju = fract(L / 90.0 + 0.2 * sin(floor(lat / 4.0))) * 90.0, jd = min(ju, 90.0 - ju), fl = fwidth(L);
        diffuseColor.rgb *= 1.0 - 0.2 * (1.0 - smoothstep(0.04, 0.09 + fl * 1.5, jd)) * smoothstep(1.2, 0.2, fl);
        ${LK.road.cracks > 0 ? `float ck = fract(sin(floor(L / 23.0) * 7.7) * 91.7); if (ck < ${LK.road.cracks.toFixed(2)}) { float cl = abs(lat - (ck / ${LK.road.cracks.toFixed(2)} - 0.5) * 9.0 - 0.10 * sin(L * 0.31) - 0.03 * sin(L * 2.1 + 1.0)); diffuseColor.rgb *= 1.0 - 0.17 * (1.0 - smoothstep(0.02, 0.05 + fwidth(lat) * 1.5, cl)) * smoothstep(0.3, 0.05, fwidth(lat)); }` : ''}
        }`);
  };
  trackMatL.extensions = { derivatives: true };
  const trackMat = bakeShade(trackMatL);
  const trackMesh = new T3.Mesh(trackGeo, trackMat); trackMesh.receiveShadow = true; scene.add(trackMesh);

  // --- White edge lines
  const lineW = 0.22;
  const lines = [
    sweep(T, full, [[(i) => -T.wl[i], 0.012, 0], [(i) => -T.wl[i] + lineW, 0.012, 1]], 0.1),
    sweep(T, full, [[(i) => T.wr[i] - lineW, 0.012, 0], [(i) => T.wr[i], 0.012, 1]], 0.1),
  ];
  { const lm = new T3.Mesh(mergeGeoms(lines), bakeShade(Object.assign(offset(lam({ color: '#f2f2ee' }), -3), { userData: { wet: 'flat' } }))); lm.receiveShadow = true; scene.add(lm); }

  // --- Kerbs (raised, striped) where the real circuit has them: inside through the corner, outside from apex to exit
  const kerbGeoms = [];
  for (const r of runs(T, (i) => T.kerbR[i])) kerbGeoms.push(sweep(T, r, [[(i) => T.wr[i] - 0.05, 0.014, 0], [(i) => T.wr[i] + 0.3, 0.037, 0.2], [(i) => T.wr[i] + T.kerbW, 0.042, 1]], 0.0625));
  for (const r of runs(T, (i) => T.kerbL[i])) kerbGeoms.push(sweep(T, r, [[(i) => -T.wl[i] - T.kerbW, 0.042, 0], [(i) => -T.wl[i] - 0.3, 0.037, 0.8], [(i) => -T.wl[i] + 0.05, 0.014, 1]], 0.0625));
  tx.kerb.repeat.set(1, 1);
  if (kerbGeoms.length) { const km = new T3.Mesh(mergeGeoms(kerbGeoms), bakeShade(Object.assign(offset(lam({ map: tx.kerb }), -4), { userData: { wet: 'flat' } }))); km.receiveShadow = true; scene.add(km); }
  // sausage kerbs (yellow, ~85 mm) behind the inside kerbs of the two chicanes
  {
    const sg = [];
    for (const side of [1, -1]) for (const r of runs(T, (i) => T.sausage[i] === side)) {
      const base = (i) => (side > 0 ? T.wr[i] : T.wl[i]) + ((side > 0 ? T.kerbR[i] : T.kerbL[i]) ? T.kerbW : 0.2);
      const prof = [0, 0.12, 0.25, 0.38, 0.5].map((o, k) => [(i) => side * (base(i) + o), 0.02 + 0.085 * Math.sin(Math.PI * o / 0.5) ** 0.6, k / 4]);
      sg.push(sweep(T, side > 0 ? r : r, side > 0 ? prof : prof.slice().reverse(), 0.5));
    }
    if (sg.length) scene.add(new T3.Mesh(mergeGeoms(sg), lam({ map: tx.sausage })));
  }

  // --- Painted asphalt run-off (Spa): bands of red and yellow running alongside the track
  if (env.paint && env.paint.length) {
    const cols = ['#b5121b', '#d8551c', '#e9a51a', '#f3d21e'], bands = cols.map(() => []), BW = 1.5;
    for (const [side, s0, s1, w] of env.paint) {
      const idx = []; for (let s = s0; s <= s1; s += T.ds) idx.push(((Math.round(s / T.ds) % N) + N) % N);
      const len = s1 - s0;
      const edge = (i) => (side > 0 ? T.wr[i] : T.wl[i]) + ((side > 0 ? T.kerbR[i] : T.kerbL[i]) ? T.kerbW : 0.1);
      const room = (i) => Math.max(0, Math.min(w, (side > 0 ? T.wallR[i] : T.wallL[i]) - 0.6) - (edge(i) - (side > 0 ? T.wr[i] : T.wl[i])));
      const taper = (m) => { const u = m * T.ds; return Math.min(1, u / 14, (len - u) / 14); };
      const outer = new Map(); idx.forEach((i, m) => outer.set(i, room(i) * Math.max(0, taper(m))));
      for (let b = 0; b * BW < w; b++) {
        const lo = (i) => Math.min(outer.get(i), b * BW), hi = (i) => Math.min(outer.get(i), (b + 1) * BW);
        const prof = [[(i) => side * (edge(i) + lo(i)), 0.016, 0], [(i) => side * (edge(i) + hi(i)), 0.016, 1]];
        bands[b % cols.length].push(sweep(T, idx, side > 0 ? prof : prof.reverse(), 0.5));
      }
    }
    bands.forEach((g, k) => { if (g.length) { const m = new T3.Mesh(mergeGeoms(g), bakeShade(Object.assign(lam({ color: cols[k], side: T3.DoubleSide }), { userData: { wet: 'flat' } }))); m.receiveShadow = true; scene.add(m); } });
  }

  // --- Start / finish line and grid slots
  {
    const geoms = [];
    const i = 0;
    const ang = Math.atan2(T.ty[i], T.tx[i]);
    const w = T.wl[i] + T.wr[i];
    const cxm = T.x[i] + T.nx[i] * (T.wr[i] - T.wl[i]) / 2, cym = T.y[i] + T.ny[i] * (T.wr[i] - T.wl[i]) / 2;
    const g = new T3.PlaneGeometry(0.6, w); g.rotateX(-Math.PI / 2); g.rotateY(ang); g.translate(cxm, 0.014, -cym);
    geoms.push(g);
    for (let k = 0; k < 10; k++) {
      const sd = 12 + k * 8; const idx = Math.round((T.L - sd) / T.ds) % N;
      const lat = (k % 2 === 0 ? -1 : 1) * 2.6;
      const px = T.x[idx] + T.nx[idx] * lat, py = T.y[idx] + T.ny[idx] * lat;
      const a2 = Math.atan2(T.ty[idx], T.tx[idx]);
      const bar = new T3.PlaneGeometry(0.25, 2.6); bar.rotateX(-Math.PI / 2); bar.rotateY(a2); bar.translate(px + T.tx[idx] * 0.5, 0.014, -(py + T.ty[idx] * 0.5)); geoms.push(bar);
      const side1 = new T3.PlaneGeometry(1.6, 0.18); side1.rotateX(-Math.PI / 2); side1.rotateY(a2);
      const side2 = side1.clone();
      side1.translate(px - T.tx[idx] * 0.3 + T.nx[idx] * 1.3, 0.014, -(py - T.ty[idx] * 0.3 + T.ny[idx] * 1.3));
      side2.translate(px - T.tx[idx] * 0.3 - T.nx[idx] * 1.3, 0.014, -(py - T.ty[idx] * 0.3 - T.ny[idx] * 1.3));
      geoms.push(side1, side2);
    }
    scene.add(new T3.Mesh(mergeGeoms(geoms), offset(lam({ color: '#f4f4f0' }), -3)));
  }

  // --- Barriers at the edge of the real run-off: armco + catch fence; concrete wall + high fence on the main straight
  const armco = [], concrete = [], fence = [];
  for (const side of [1, -1]) {
    const vis = side > 0 ? T.visR : T.visL;
    const wall = (i) => side * (side > 0 ? T.wallR[i] : T.wallL[i]);
    const wallBack = (i) => side * ((side > 0 ? T.wallR[i] : T.wallL[i]) + 0.25);
    const face = (h0, h1, f) => (side > 0 ? [[f, h1, 1], [f, h0, 0]] : [[f, h0, 0], [f, h1, 1]]);
    const garage = (i) => side === (T.pitSg || 1) && T.pitGarageOn && T.pitGarageOn[i];
    for (const r of runs(T, (i) => vis[i] && !isMain(i) && !garage(i))) {
      armco.push(sweep(T, r, face(0, 0.82, wall), 1 / 4));
      fence.push(sweep(T, r, face(0.82, 3.2, wallBack), 1 / 4));
    }
    for (const r of runs(T, (i) => vis[i] && isMain(i) && !garage(i))) {
      concrete.push(sweep(T, r, face(0, 1.1, wall), 1 / 6));
      const topProf = side > 0 ? [[wallBack, 1.1, 1], [wall, 1.1, 0]] : [[wall, 1.1, 0], [wallBack, 1.1, 1]];
      concrete.push(sweep(T, r, topProf, 1 / 6));
      fence.push(sweep(T, r, face(1.1, 4.2, wallBack), 1 / 4));
    }
  }
  if (armco.length) scene.add(new T3.Mesh(mergeGeoms(armco), lam({ map: tx.armco, side: T3.DoubleSide })));
  if (concrete.length) scene.add(new T3.Mesh(mergeGeoms(concrete), lam({ map: tx.concrete, side: T3.DoubleSide })));
  tx.fence.repeat.set(1, 1);
  if (fence.length) scene.add(new T3.Mesh(mergeGeoms(fence), fenceMat));

  // --- Longer grass along the verges and at the foot of the barriers
  if (quality > 0) {
    const tufts = [];
    for (const side of [1, -1]) {
      const half = (i) => (side > 0 ? T.wr[i] : T.wl[i]), wall = (i) => (side > 0 ? T.wallR[i] : T.wallL[i]);
      const rows = [[(i) => half(i) + 2.3 + 0.7 * Math.sin(i * 0.21) + 0.4 * Math.sin(i * 0.083 + 1), 0.055], [(i) => half(i) + 4.9 + 0.9 * Math.sin(i * 0.17 + 2) + 0.5 * Math.sin(i * 0.061), 0.09], [(i) => wall(i) - 0.25, 0.34]];
      for (const [d, hh] of rows) for (const r of runs(T, (i) => d(i) < wall(i) - 0.1 && !(T.pitWallOn && side === (T.pitSg || 1) && T.pitWallOn[i]) && [-1, 0, 1].every((o) => surfaceAt(T, (i + o + N) % N, side * (d(i) + o * 0.5)) === 'grass'))) if (r.length > 3) tufts.push(sweep(T, r, [[(i) => side * d(i), -0.12, 0.02], [(i) => side * (d(i) + 0.05), hh, 1]].map(([a, b, u]) => [a, b, u]), 0.55));
    }
    if (tufts.length) {
      const g = mergeGeoms(tufts), uv = g.attributes.uv, nn = g.attributes.normal;
      for (let k = 0; k < uv.count; k++) { const u = uv.getX(k); uv.setXY(k, uv.getY(k), u); nn.setXYZ(k, 0, 1, 0); }
      const tm = lam({ map: tx.blades, color: '#b4ad94', alphaTest: 0.4, side: T3.DoubleSide }); tm.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace(/\( ?gl_FrontFacing ?\)/g, '( true )').replace('#include <alphatest_fragment>', 'diffuseColor.rgb /= max(diffuseColor.a, 0.4);\n#include <alphatest_fragment>'); }; // (undo the dark bleed from empty texels)
      const m = new T3.Mesh(g, bakeShade(tm)); m.userData.trim = true; m.userData.tuft = true; scene.add(m);
    }
  }

  // --- Pit lane: the pit wall (concrete with a debris fence), the painted lines and the boxes
  if (T.pit) {
    const pit = T.pit, uOfI = (i) => pit.uOf(i * T.ds);
    const pw = [], pf = [], paint = [], yellow = [];
    const psg = T.pitSg || 1, wd = (i) => psg * T.pitWallD[i], wb = (i) => psg * (T.pitWallD[i] + 0.5);
    for (const r of runs(T, (i) => T.pitWallOn[i])) {
      pw.push(sweep(T, r, [[wd, 1.1, 1], [wd, 0, 0]], 1 / 6), sweep(T, r, [[wb, 0, 0], [wb, 1.1, 1]], 1 / 6), sweep(T, r, [[wd, 1.1, 0], [wb, 1.1, 1]], 1 / 6));
      pf.push(sweep(T, r, [[(i) => wd(i) + psg * 0.25, 3.6, 1], [(i) => wd(i) + psg * 0.25, 1.1, 0]], 1 / 4));
    }
    // pit entry and exit roads: a solid white line on their left edge
    const idxRange = (u0, u1) => { const a = []; for (let u = u0; u <= u1; u += T.ds) a.push(Math.round(((pit.s0 + u) % T.L) / T.ds) % T.N); return a; };
    const edgeLine = (u0, u1) => {
      const r = idxRange(u0, u1).filter((i) => pit.pathD(uOfI(i)) - 2.1 > T.wr[i] + 0.1);
      if (r.length > 2) paint.push(sweep(T, r, [[(i) => pit.pathD(uOfI(i)) - 2.25, 0.016, 0], [(i) => pit.pathD(uOfI(i)) - 2.05, 0.016, 1]], 1));
    };
    if (pit.kind === 'sd') { edgeLine(0, pit.uWall0 + 4); edgeLine(pit.uWall1 - 4, pit.len); }
    else { // a lane with its own path: white lines along both edges, broken where it opens onto the track
      const rows = (sh, a, b) => { const out = []; for (let u = a; u <= b; u += 1) { const q = pit.pt(u, sh); out.push(q); } return out; };
      for (const sh of [-pit.half + 0.15, pit.half - 0.15]) {
        const pts = rows(sh, 40, pit.len - 40), pos = [], idx = [];
        pts.forEach((q, k) => { const nx = Math.sin(q.hd) * 0.06, ny = -Math.cos(q.hd) * 0.06; pos.push(q.x - nx, 0.016, -(q.y - ny), q.x + nx, 0.016, -(q.y + ny)); if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k - 1, 2 * k, 2 * k + 1); });
        const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); paint.push(g);
      }
    }
    // speed-limit lines across the lane, and the yellow box outlines in front of the garages
    const across = (u, w, list) => {
      const q = pit.pt(u), hw = pit.kind === 'sd' ? null : pit.half;
      let d0, d1, cx, cy;
      if (hw) { d0 = -hw; d1 = hw; cx = q.x; cy = q.y; }
      else { const i = Math.round(((pit.s0 + u) % T.L) / T.ds) % T.N; d0 = T.pitWallD[i] + 0.5; d1 = pit.garageD(u) - 0.3; const dm = (d0 + d1) / 2, pd = pit.pathD(u); cx = q.x + T.nx[i] * (dm - pd); cy = q.y + T.ny[i] * (dm - pd); }
      const g = new T3.PlaneGeometry(d1 - d0, w); g.rotateX(-Math.PI / 2); g.rotateY(q.hd - Math.PI / 2);
      g.translate(cx, 0.017, -cy); list.push(g);
    };
    across(pit.uLine, 0.5, paint); across(pit.uOut, 0.5, paint);
    for (const ub of pit.boxes) {
      const q = pit.pt(ub, pit.boxShift(ub)), ang = q.hd;
      for (const [lx, ly, w, h] of [[0, -2.9, 2.7, 0.14], [0, 2.9, 2.7, 0.14], [-1.35, 0, 0.14, 5.9], [1.35, 0, 0.14, 5.9]]) {
        const g = new T3.PlaneGeometry(w, h); g.rotateX(-Math.PI / 2); g.translate(lx, 0, ly);
        g.rotateY(ang - Math.PI / 2); g.translate(q.x, 0.018, -q.y); yellow.push(g);
      }
    }
    // the garage fronts: open bays onto the pit lane, a canopy above, the garage wall behind
    const gf = [], gc = [], gg = [];
    const pw_ = psg > 0 ? T.wallR : T.wallL, gd = (i) => psg * pw_[i], gb = (i) => psg * (pw_[i] + 1.6), gc0 = (i) => psg * (pw_[i] - 1.4), gt = (i) => psg * (pw_[i] + 2);
    for (const r of runs(T, (i) => T.pitGarageOn[i])) {
      gf.push(sweep(T, r, [[gd, 4.6, 1], [gd, 0, 0]], 1 / 12));
      gc.push(sweep(T, r, [[gc0, 4.75, 0], [gd, 4.75, 1]], 1 / 6), sweep(T, r, [[gc0, 4.6, 0], [gc0, 4.75, 1]], 1 / 6));
      gg.push(sweep(T, r, [[gb, 9.4, 1], [gb, 5.2, 0]], 1 / 4));
      gc.push(sweep(T, r, [[gd, 5.2, 1], [gd, 4.75, 0]], 1 / 6), sweep(T, r, [[gd, 5.2, 0], [gb, 5.2, 1]], 1 / 6), sweep(T, r, [[gb, 9.4, 0], [gt, 9.4, 1]], 1 / 6), sweep(T, r, [[gt, 9.9, 1], [gt, 9.4, 0]], 1 / 6));
    }
    if (gf.length) { tx.garage.wrapS = T3.RepeatWrapping; scene.add(new T3.Mesh(mergeGeoms(gf), lam({ map: tx.garage, emissive: '#2a2c30', side: T3.DoubleSide }))); }
    if (gc.length) scene.add(new T3.Mesh(mergeGeoms(gc), lam({ color: '#8e9395', side: T3.DoubleSide })));
    if (gg.length) scene.add(new T3.Mesh(mergeGeoms(gg), lam({ map: tx.glazing, emissive: '#1a2430', side: T3.DoubleSide })));
    if (pw.length) scene.add(new T3.Mesh(mergeGeoms(pw), lam({ map: tx.concrete, side: T3.DoubleSide })));
    if (pf.length) scene.add(new T3.Mesh(mergeGeoms(pf), fenceMat));
    if (paint.length) scene.add(new T3.Mesh(mergeGeoms(paint), offset(lam({ color: '#f2f2ee' }), -3)));
    if (yellow.length) scene.add(new T3.Mesh(mergeGeoms(yellow), offset(lam({ color: '#e8c21a' }), -3)));
  }

  // --- Grandstands (OpenStreetMap footprints), raked up away from the track
  {
    const tops = [], sides = [];
    for (const st of env.stands) shade.poly(st.p, Math.max(...st.h));
    for (const b of env.blds) shade.poly(b.p, b.h);
    const GS = buildGrandstands(env.stands, extrude);
    // spectators move: each seat has its own rhythm, a few stand up and cheer now and then
    world.crowdT = { value: 0 };
    for (const g of GS.crowd) scene.add(new T3.Mesh(g.geo, lam({ map: g.tex, side: T3.DoubleSide })));
    if (GS.ppl) { // every seat picks its own figure (or is empty) and moves to its own rhythm
      const m = lam({ map: GS.pplTex, side: T3.DoubleSide, alphaTest: 0.45 }); m.extensions = { derivatives: true, shaderTextureLOD: true };
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uCrowdT = world.crowdT;
        sh.fragmentShader = 'uniform float uCrowdT;\n' + sh.fragmentShader.replace(/\( ?gl_FrontFacing ?\)/g, '( true )').replace('#include <map_fragment>', `
          float sx = vUv.x * 32.0, seat = floor(sx), h1 = fract(sin(seat * 12.9898 + 4.1) * 43758.5453), h2 = fract(h1 * 137.31), h3 = fract(h1 * 911.7);
          if (h2 > 0.86) discard;
          float ph = uCrowdT * (1.4 + 2.0 * h3) + h1 * 6.283, bob = pow(max(0.0, sin(ph * 0.31)), 6.0) * 0.10 * step(h3, 0.4) + sin(ph) * 0.006;
          vec2 cuv = vec2((floor(h1 * 63.99) + clamp(fract(sx) + sin(ph * 0.7) * 0.03, 0.02, 0.98)) / 64.0, vUv.y - bob);
          if (cuv.y < 0.0) cuv.y = 0.0;
          vec4 texelColor = texture2DGradEXT(map, cuv, dFdx(vUv) * vec2(0.5, 1.0), dFdy(vUv) * vec2(0.5, 1.0));
          texelColor.rgb /= max(texelColor.a, 0.45); diffuseColor.a *= min(1.0, texelColor.a * 1.25); diffuseColor.rgb *= texelColor.rgb * (0.82 + 0.3 * h3) * (0.62 + 0.38 * smoothstep(0.0, 0.7, vUv.y));`);
      };
      scene.add(new T3.Mesh(GS.ppl, m));
    }
    if (GS.concrete) scene.add(new T3.Mesh(GS.concrete, lam({ map: tx.concrete, color: '#e2dfd8', side: T3.DoubleSide })));
    if (GS.ads) { const t = tx.hoard.clone(); t.needsUpdate = true; t.wrapS = t.wrapT = T3.RepeatWrapping; t.repeat.set(1, 1); scene.add(new T3.Mesh(GS.ads, lam({ map: t, side: T3.DoubleSide }))); }
    if (GS.roof) scene.add(new T3.Mesh(GS.roof, lam({ color: '#c9ccce', emissive: '#3a3d40', side: T3.DoubleSide })));
    if (GS.steel) scene.add(new T3.Mesh(GS.steel, lam({ color: '#7c8288' })));
    for (const c in GS.roofs || {}) scene.add(new T3.Mesh(GS.roofs[c], lam({ color: c, side: T3.DoubleSide })));
    // Buildings near the circuit (pit garages, paddock, control tower, hospitality)
    const roofs = [], walls = [[], [], []];
    const tint = (g, hex) => { const c = new T3.Color(hex), n = g.getAttribute('position').count, a = new Float32Array(n * 3); for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3); g.setAttribute('color', new T3.BufferAttribute(a, 3)); return g; };
    const tri = (list, hex, P, U) => { const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(P.flat(), 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(U.flat(), 2)); g.computeVertexNormals(); list.push(tint(g, hex)); };
    for (const b of env.blds) {
      const e = extrude(b.p, b.h, (x, y) => [x * 0.12, y * 0.12], (u, h) => [u / 12.8, h / 12.8]);
      const h = Math.abs(Math.round(b.p[0] * 7 + b.p[1] * 13)), rc = LK.roofs[h % LK.roofs.length], wc = LK.walls[h % LK.walls.length], P = [];
      for (let k = 0; k < b.p.length; k += 2) P.push([b.p[k], b.p[k + 1]]);
      if (P.length > 3 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.05) P.pop();
      let area = 0; P.forEach((a, k) => { const q = P[(k + 1) % P.length]; area += (a[0] * q[1] - q[0] * a[1]) / 2; }); area = Math.abs(area);
      const sty = area < 420 && b.h < 11 ? 1 : area > 1500 && h % 3 === 0 ? 2 : 0; walls[sty].push(tint(e.sides, sty === 2 ? '#ffffff' : wc)); roofs.push(tint(e.top, rc));
      const S = P.length === 4 ? P.map((a, k) => Math.hypot(P[(k + 1) % 4][0] - a[0], P[(k + 1) % 4][1] - a[1])) : null;
      if (S && sty === 1 && Math.min(...S) > 3.5) { // a pitched roof along the longer side, with gables
        const o = S[0] + S[2] > S[1] + S[3] ? 0 : 1, A = P[o], B = P[(o + 1) % 4], C = P[(o + 2) % 4], D = P[(o + 3) % 4], wd = Math.min(S[(o + 1) % 4], S[(o + 3) % 4]), y = b.h, y2 = y + wd * 0.32, L = S[o] / 8, w2 = wd / 13;
        const v = (p, yy) => [p[0], yy, -p[1]], M = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], r1 = M(B, C), r0 = M(D, A);
        tri(roofs, rc, [v(A, y), v(B, y), v(r1, y2), v(A, y), v(r1, y2), v(r0, y2)], [[0, 0], [L, 0], [L, w2], [0, 0], [L, w2], [0, w2]]); tri(roofs, rc, [v(C, y), v(D, y), v(r0, y2), v(C, y), v(r0, y2), v(r1, y2)], [[0, 0], [L, 0], [L, w2], [0, 0], [L, w2], [0, w2]]);
        for (const [p, q, r] of [[B, C, r1], [D, A, r0]]) tri(roofs, wc, [v(p, y), v(q, y), v(r, y2)], [[0.02, 0.05], [0.03, 0.05], [0.03, 0.06]]);
      } else if (area > 300 && P.length >= 4) { // plant on the flat roof
        let cx = 0, cy = 0; for (const a of P) { cx += a[0] / P.length; cy += a[1] / P.length; } const ang = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]);
        for (let k = 0; k < Math.min(6, area / 500); k++) { const a = P[(h + k * 3) % P.length], f = 0.25 + 0.4 * ((h * (k + 3) % 17) / 17), x = cx + (a[0] - cx) * f, y = cy + (a[1] - cy) * f, g = new T3.BoxGeometry(2.4 + (h + k) % 3, 1.3 + (h + k) % 2 * 0.5, 2.2); g.rotateY(ang); g.translate(x, b.h + 0.7, -y); const q = g.toNonIndexed(), u = q.attributes.uv; for (let m = 0; m < u.count; m++) u.setXY(m, 0.02, 0.05); roofs.push(tint(q, '#b4b9bc')); }
      }
    }
    walls.forEach((l, k) => { if (l.length) scene.add(new T3.Mesh(mergeGeoms(l), lam({ map: tx.fac[k], vertexColors: true, side: T3.DoubleSide }))); });
    if (roofs.length) scene.add(new T3.Mesh(mergeGeoms(roofs), lam({ map: tx.roof, color: '#ffffff', vertexColors: true, side: T3.DoubleSide })));
    paddock(scene, T, env, lam);
  }

  // --- The old high-speed oval (Sopraelevata): banked concrete curves on raised structures.
  //     Its north banking crosses over the Serraglio straight on a bridge.
  if (env.oval) {
    const op = env.oval.p, ob = env.oval.bank, osg = env.oval.sgn;
    const M = op.length / 2;
    const near = new Float32Array(M);
    for (let k = 0; k < M; k++) { const l = locate(T, op[2 * k], op[2 * k + 1], -1); near[k] = Math.abs(l.d); }
    const rowsAll = [];
    for (let k = 0; k < M; k++) {
      const a = Math.max(0, k - 1), b = Math.min(M - 1, k + 1);
      let dx = op[2 * b] - op[2 * a], dy = op[2 * b + 1] - op[2 * a + 1]; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
      const rnx = dy, rny = -dx; // right normal
      const out = osg[k] > 0 ? 1 : -1; // left turn -> outside is on the right
      const bk = ob[k], e = 7.6 * bk, rise = 5.5 * bk;
      const cx = op[2 * k], cy = op[2 * k + 1];
      const P = (lat, h) => [cx + rnx * out * lat, h, cy + rny * out * lat];
      const slab = near[k] < 26;
      const bottom = slab ? Math.max(0, e - 1.5) : -0.1;
      rowsAll.push({ skip: near[k] < 26 && bk < 0.5, row: [P(-6.2, bottom), P(-6.2, e), P(6.2, e + rise), P(6.6, e + rise + 1.1), P(6.6, bottom), P(-6.2, bottom)] });
    }
    const geoms = [];
    let cur = [];
    const flush = () => { if (cur.length > 1) geoms.push(ribbon(cur, (m, p) => [p * 0.25, m * 0.5])); cur = []; };
    for (const r of rowsAll) { if (r.skip) flush(); else cur.push(r.row); }
    flush();
    if (geoms.length) scene.add(new T3.Mesh(mergeGeoms(geoms), lam({ map: tx.oldConcrete, side: T3.DoubleSide })));
  }

  // --- Start gantry with 5 light pods
  {
    const i = Math.round(6 / T.ds);
    const ang = Math.atan2(T.ty[i], T.tx[i]);
    const g = new T3.Group();
    const steel = lam({ color: '#2d3136' });
    const span = T.wl[i] + T.wr[i] + 6;
    const beam = new T3.Mesh(new T3.BoxGeometry(span, 1.1, 0.9), steel); beam.position.set(0, 7.2, 0); g.add(beam);
    for (const sx of [-span / 2, span / 2]) { const p = new T3.Mesh(new T3.BoxGeometry(0.6, 7.8, 0.6), steel); p.position.set(sx, 3.9, 0); g.add(p); }
    world.lampsRed = []; world.lampOff = new T3.MeshBasicMaterial({ color: '#300606' }); world.lampOn = new T3.MeshBasicMaterial({ color: '#ff2a1a' });
    const lampGeo = new T3.CircleGeometry(0.2, 16);
    for (let k = 0; k < 5; k++) {
      const pod = new T3.Mesh(new T3.BoxGeometry(0.8, 1.6, 0.35), lam({ color: '#111' }));
      const x = (k - 2) * 1.1; pod.position.set(x, 6.2, 0.4); g.add(pod);
      const row = [];
      for (const ly of [6.55, 6.0]) {
        const l = new T3.Mesh(lampGeo, world.lampOff); l.position.set(x, ly, 0.58); g.add(l); row.push(l);
      }
      world.lampsRed.push(row);
    }
    const cxm = T.x[i] + T.nx[i] * (T.wr[i] - T.wl[i]) / 2, cym = T.y[i] + T.ny[i] * (T.wr[i] - T.wl[i]) / 2;
    g.position.set(cxm, 0, -cym);
    // local z (+) must face oncoming cars (i.e. opposite to travel direction)
    g.rotation.y = ang + Math.PI / 2 + Math.PI;
    scene.add(g);
    world.setLights = (n) => { world.lampsRed.forEach((row, k) => row.forEach((l) => (l.material = k < n ? world.lampOn : world.lampOff))); };
  }

  // --- Overhead gantries where they stand on the real circuit: a lattice beam on two masts behind the barriers
  if (env.gantry && env.gantry.length) {
    const parts = [];
    for (const i of env.gantry) {
      if (i * T.ds < 40 || i * T.ds > T.L - 20) continue; // the start gantry stands there
      const dl = -T.wallL[i] - 1.2, dr = T.wallR[i] + 1.2, span = dr - dl; if (span > 60) continue;
      const ang = Math.atan2(T.ty[i], T.tx[i]) + Math.PI / 2, cx = T.x[i] + T.nx[i] * (dl + dr) / 2, cz = -(T.y[i] + T.ny[i] * (dl + dr) / 2), base = surfaceHeight(T, i * T.ds, 0);
      const add = (list, sx, sy, sz, x, y, z, rz = 0) => { const g = new T3.BoxGeometry(sx, sy, sz); if (rz) g.rotateZ(rz); g.translate(x, y + base, z); g.rotateY(ang); g.translate(cx, 0, cz); const q = g.attributes.position; for (let v = 0; v < q.count; v++) q.setY(v, q.getY(v) - worldHeight(T, q.getX(v), -q.getZ(v))); list.push(g); }; // level, whatever the ground does
      for (const y of [6.3, 7.3]) for (const z of [-0.4, 0.4]) add(parts, span, 0.12, 0.12, 0, y, z);
      const n = Math.round(span / 1.5); for (let k = 0; k < n; k++) for (const z of [-0.4, 0.4]) add(parts, 1.8, 0.07, 0.07, (k + 0.5) * span / n - span / 2, 6.8, z, k % 2 ? 0.6 : -0.6);
      for (const x of [-span / 2, span / 2]) for (const z of [-0.4, 0.4]) add(parts, 0.22, 9.4, 0.22, x, 2.7, z);
    }
    if (parts.length) scene.add(new T3.Mesh(mergeGeoms(parts), lam({ color: '#8b9095' })));
  }

  // --- Braking distance boards
  const vp = speedProfile(T);
  world.vp = vp;
  {
    const geoms = [];
    const boardTex = {};
    const mats = [];
    const brakes = [];
    for (let i = 0; i < N; i++) {
      const prev = vp[(i - 1 + N) % N];
      if (prev >= vp[i] && vp[(i + 1) % N] < vp[i] - 0.05 && vp[i] > 48) {
        // find the end of the braking zone
        let j = i, guard = 0; while (vp[(j + 1) % N] < vp[j % N] && guard++ < 300) j++;
        if (vp[i] - vp[j % N] > 14) brakes.push({ start: i, end: j % N });
      }
    }
    world.brakes = brakes;
    const boardGroup = new T3.Group();
    const boardGeo = {}, postGeo = [];
    for (const b of brakes) {
      const turnS = b.end * T.ds;
      let k = b.end, dir = 0; for (let q = 0; q < 30; q++) dir += T.kc[(k + q) % N];
      const side = dir < 0 ? -1 : 1; // right-hander -> boards on the left (outside)
      for (const dist of [200, 150, 100, 50]) {
        const s = turnS - dist - 40;
        const idx = Math.round((((s % T.L) + T.L) % T.L) / T.ds) % N;
        if (!boardTex[dist]) boardTex[dist] = new T3.MeshLambertMaterial({ map: canvasTex(128, 128, (c, w, h) => {
          c.fillStyle = '#fafafa'; c.fillRect(0, 0, w, h); c.strokeStyle = '#111'; c.lineWidth = 8; c.strokeRect(4, 4, w - 8, h - 8);
          c.fillStyle = '#111'; c.font = 'bold 58px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(dist), w / 2, h / 2 + 3);
        }, false) });
        const lat = side * ((side > 0 ? T.wr[idx] : T.wl[idx]) + 3.2);
        const bx = T.x[idx] + T.nx[idx] * lat, by = T.y[idx] + T.ny[idx] * lat;
        const bg = new T3.PlaneGeometry(1.5, 1.5); bg.rotateY(Math.atan2(T.ty[idx], T.tx[idx]) - Math.PI / 2); bg.translate(bx, 1.6 + overLift(T, idx, lat), -by);
        (boardGeo[dist] = boardGeo[dist] || []).push(bg); (world.boardsAt = world.boardsAt || []).push([bx, by]);
        const pg = new T3.BoxGeometry(0.12, 1.0, 0.12); pg.translate(bx, 0.45 + overLift(T, idx, lat), -by); postGeo.push(pg);
      }
    }
    for (const k in boardGeo) boardGroup.add(new T3.Mesh(mergeGeoms(boardGeo[k]), boardTex[k]));
    if (postGeo.length) boardGroup.add(new T3.Mesh(mergeGeoms(postGeo), lam({ color: '#444' })));
    scene.add(boardGroup);
  }

  // --- Racing line overlay. Coloured by what the car should be doing (green: accelerating, yellow:
  //     balancing the throttle, red: braking, deeper red the harder the stop) and, ahead of the player,
  //     by their own speed: the line turns amber and then red early if they are arriving too fast.
  {
    const base = new Float32Array(N * 3), dec = new Float32Array(N); let cb = false; // cb: blue, white and orange, for drivers who cannot tell red from green
    const paint = () => { for (let i = 0; i < N; i++) {
      const v0 = vp[i], v1 = vp[(i + 2) % N], acc = (v1 * v1 - v0 * v0) / (4 * T.ds);
      dec[i] = acc;
      let c;
      if (acc < -1.5) { const k = Math.min(1, -acc / 14); c = cb ? [1, 0.6 - 0.34 * k, 0] : [0.95, 0.42 - 0.34 * k, 0.12 - 0.04 * k]; }
      else if (acc > 1.5) { const k = Math.min(1, acc / 6); c = cb ? [0.5 - 0.45 * k, 0.65 - 0.2 * k, 1] : [0.55 - 0.4 * k, 0.88, 0.25]; }
      else c = cb ? [0.94, 0.94, 0.94] : [1, 0.85, 0.15];
      base[i * 3] = c[0]; base[i * 3 + 1] = c[1]; base[i * 3 + 2] = c[2];
    } }; paint();
    const idx = []; for (let i = 0; i <= N; i++) idx.push(i % N);
    const g = sweep(T, idx, [[(i) => T.drl[i] - 0.3, 0.022, 0], [(i) => T.drl[i] + 0.3, 0.022, 1]], 1, (i) => [base[i * 3], base[i * 3 + 1], base[i * 3 + 2]]);
    const col = g.attributes.color;
    const full = g.index.array.slice(), brakeIdx = [];
    for (let m = 0; m < N; m++) if (dec[m] < -1.5 || dec[(m + 1) % N] < -1.5) { const a = m * 2, b2 = a + 1, c2 = a + 2, d2 = a + 3; brakeIdx.push(a, b2, c2, b2, d2, c2); }
    const gB = new T3.BufferGeometry();
    gB.setAttribute('position', g.attributes.position.clone()); gB.setAttribute('color', col); gB.setIndex(brakeIdx);
    const mat = offset(new T3.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, depthWrite: false }), -5);
    world.lineFull = new T3.Mesh(g, mat); world.lineBrake = new T3.Mesh(gB, mat);
    for (const m of [world.lineFull, world.lineBrake]) { m.visible = false; m.frustumCulled = false; scene.add(m); }
    const arr = col.array, painted = [];
    const setC = (i, r, gg, bb) => { for (const m of i === 0 ? [0, N] : [i]) for (let p = 0; p < 2; p++) { const k = (m * 2 + p) * 3; arr[k] = r; arr[k + 1] = gg; arr[k + 2] = bb; } };
    world.linePalette = (on) => { if (on === cb) return; cb = on; paint(); painted.length = 0; for (let i = 0; i < N; i++) setC(i, base[i * 3], base[i * 3 + 1], base[i * 3 + 2]); col.needsUpdate = true; };
    // called every frame with the player's distance along the lap and speed
    world.updateLine = (sPos, v) => {
      if (!world.lineFull.visible && !world.lineBrake.visible) return;
      for (const i of painted) setC(i, base[i * 3], base[i * 3 + 1], base[i * 3 + 2]);
      painted.length = 0;
      const i0 = Math.floor((((sPos % T.L) + T.L) % T.L) / T.ds), aB = 11 + 0.0021 * v * v; // braking capacity
      for (let k = 2; k < 200; k++) {
        const i = (i0 + k) % N, x = k * T.ds;
        if (vp[i] >= v) continue;
        const r = (v * v - vp[i] * vp[i]) / (2 * x) / aB;
        if (r < 0.5) continue;
        const t = Math.min(1, (r - 0.5) / 0.4), b0 = base[i * 3], b1 = base[i * 3 + 1], b2 = base[i * 3 + 2];
        const tr = r > 1 ? 1 : 0.98, tg = r > 1 ? 0.05 : 0.5 * (1 - t) + 0.1 * t, tb = r > 1 ? 0.05 : 0.08, ob = cb ? (r > 1 ? 0.25 : 0.55 - 0.3 * t) : tg;
        setC(i, b0 + (tr - b0) * t, b1 + (ob - b1) * t, b2 + (tb - b2) * t); painted.push(i);
      }
      col.needsUpdate = true;
    };
  }


  // --- Footbridges over the back straight (OpenStreetMap)
  {
    const geoms = [];
    for (const i of env.bridges) {
      const ang = Math.atan2(T.ty[i], T.tx[i]);
      const h = 6.6, deck = 3.2;
      const l0 = -(T.wallL[i] + 3), l1 = T.wallR[i] + 3, span = l1 - l0, mid = (l0 + l1) / 2;
      const cxm = T.x[i] + T.nx[i] * mid, cym = T.y[i] + T.ny[i] * mid;
      const add = (g) => { g.rotateY(ang + Math.PI / 2); g.translate(cxm, 0, -cym); geoms.push(g); };
      const d0 = new T3.BoxGeometry(span, 0.9, deck); d0.translate(0, h, 0); add(d0);
      for (const z of [deck / 2, -deck / 2]) { const r = new T3.BoxGeometry(span, 1.6, 0.12); r.translate(0, h + 1.2, z); add(r); }
      for (const sx of [-span / 2 + 0.8, span / 2 - 0.8]) { const p = new T3.BoxGeometry(1.0, h, 1.0); p.translate(sx, h / 2, 0); add(p); }
    }
    if (geoms.length) scene.add(new T3.Mesh(mergeGeoms(geoms), lam({ color: '#c9c6bd' })));
  }

  // --- Figure-of-eight crossing: the bridge deck, its abutments and the retaining walls of the approaches
  if (T.cross) {
    const { o, half } = T.cross, conc = [], dark = [], verge = [], hs = Math.round(half / T.ds), R = Math.round(56 / T.ds);
    const rg = (a, b) => { const r = []; for (let k = a; k <= b; k++) r.push((o + k + N) % N); return r; };
    // heights here are absolute (road surface), so undo the ground lift that is added to everything later
    const abs = (d, dy) => (i) => surfaceHeight(T, i * T.ds, d(i)) + dy - worldHeight(T, T.x[i] + T.nx[i] * d(i), T.y[i] + T.ny[i] * d(i)) - overLift(T, i, d(i));
    const dl = (i) => -T.wallL[i] - 0.5, dr = (i) => T.wallR[i] + 0.5, TH = 1.15;
    const deck = rg(-hs, hs);
    dark.push(sweep(T, deck, [[dr, abs(dr, -TH), 1], [dl, abs(dl, -TH), 0]], 1 / 6)); // underside
    conc.push(sweep(T, deck, [[dl, abs(dl, -TH), 0], [dl, abs(dl, 0.95), 1]], 1 / 6), sweep(T, deck, [[dr, abs(dr, 0.95), 1], [dr, abs(dr, -TH), 0]], 1 / 6));
    const el = (i) => -T.wl[i], er = (i) => T.wr[i]; // verge between the road and the parapet
    verge.push(sweep(T, rg(-R, R), [[dl, abs(dl, -0.02), 0], [el, abs(el, -0.02), 1]], 1 / 6), sweep(T, rg(-R, R), [[er, abs(er, -0.02), 0], [dr, abs(dr, -0.02), 1]], 1 / 6));
    for (const [a, b] of [[-R, -hs], [hs, R]]) {
      const r = rg(a, b);
      conc.push(sweep(T, r, [[dl, abs(dl, -11), 0], [dl, abs(dl, 0.1), 1]], 1 / 6), sweep(T, r, [[dr, abs(dr, 0.1), 1], [dr, abs(dr, -11), 0]], 1 / 6));
    }
    for (const k of [-hs, hs]) { // abutment faces
      const i = (o + k + N) % N, p = [], uv = [], ix = [];
      for (let q = 0; q <= 6; q++) {
        const d = dl(i) + (dr(i) - dl(i)) * q / 6, x = T.x[i] + T.nx[i] * d, y = T.y[i] + T.ny[i] * d, h = surfaceHeight(T, i * T.ds, d) - worldHeight(T, x, y);
        p.push(x, h - 0.1, -y, x, h - 11, -y); uv.push(q / 3, 1, q / 3, 0);
        if (q < 6) ix.push(q * 2, q * 2 + 1, q * 2 + 2, q * 2 + 1, q * 2 + 3, q * 2 + 2);
      }
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); conc.push(g);
    }
    scene.add(new T3.Mesh(mergeGeoms(conc), lam({ color: '#b9b6ae', side: T3.DoubleSide })));
    scene.add(new T3.Mesh(mergeGeoms(verge), lam({ color: '#77787a', side: T3.DoubleSide })));
    scene.add(new T3.Mesh(mergeGeoms(dark), lam({ color: '#4a4a48', side: T3.DoubleSide })));
  }

  // --- Monza park: trees where the canopy height map shows woods, kept behind the barriers
  {
    const all2 = env.trees;
    const step = quality > 0 ? 1 : quality < 0 ? 3 : 2;
    const cell = 40, grid = new Map();
    for (let i = 0; i < N; i += 2) {
      const k = Math.floor(T.x[i] / cell) + ',' + Math.floor(T.y[i] / cell);
      if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i);
    }
    const distTrack = (px, py) => {
      const gx = Math.floor(px / cell), gy = Math.floor(py / cell); let best = 999;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
        const l = grid.get((gx + a) + ',' + (gy + b)); if (!l) continue;
        for (const i of l) best = Math.min(best, Math.hypot(T.x[i] - px, T.y[i] - py));
      }
      return best;
    };
    const spots = [];
    const r2 = rng(42);
    for (let k = 0; k < all2.length; k += 2 * step) spots.push([all2[k], all2[k + 1], r2(), r2(), r2(), distTrack(all2[k], all2[k + 1])]);
    const clear = CLEAR[(T.def && T.def.id) || 'monza'] || [];
    if (clear.length) for (let k = spots.length - 1; k >= 0; k--) if (clear.some((c) => Math.hypot(spots[k][0] - c[0], spots[k][1] - c[1]) < c[2])) spots.splice(k, 1);
    if (quality >= 0) for (const [x, y] of outerWoods(LK, T, clear)) if (quality > 0 || r2() < 0.5) spots.push([x, y, r2(), r2(), r2(), 999, 1]); // (1: outside the map)
    const trunkGeo = new T3.CylinderGeometry(0.16, 0.34, 1, 6, 1, true); trunkGeo.translate(0, 0.5, 0);
    const TG = buildTreeGeometry(quality);
    const leafMat = lam({ map: TG.leafTex, vertexColors: true, side: T3.FrontSide });
    // light filters through leaves: the shaded side gets more of the sky than a solid would
    world.leafSky = { value: 1.75 };
    const thru = (sh) => { sh.uniforms.uLeafSky = world.leafSky; sh.fragmentShader = 'uniform float uLeafSky;\n' + sh.fragmentShader.replace('vec3 outgoingLight', 'reflectedLight.indirectDiffuse *= uLeafSky;\n\tvec3 outgoingLight'); };
    leafMat.onBeforeCompile = thru; leafMat.customProgramCacheKey = () => 'leaf0';
    if (quality > 0) {
      leafMat.onBeforeCompile = (sh) => { thru(sh); sh.uniforms.tClump = { value: TG.clumpTex };
        sh.fragmentShader = 'uniform sampler2D tClump;\n' + sh.fragmentShader.replace('#include <map_fragment>', `
          if (vUv.x > 9.0) { vec4 lc = texture2D(tClump, vUv - 10.0); if (lc.a < 0.38) discard; diffuseColor.rgb *= lc.rgb / max(lc.a, 0.38) * 0.80; } else diffuseColor.rgb *= texture2D(map, vUv * 1.6).rgb * 0.92; diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))), diffuseColor.rgb, 0.82);`); };
      leafMat.customProgramCacheKey = () => 'leaf';
    }
    const nearOnes = spots.filter((s) => s[5] < 70);
    // (woods are mixed in patches, as planted, not tree by tree)
    const isCon = (s) => s[3] * 0.35 + 0.65 * (0.5 + 0.28 * Math.sin(s[0] * 0.021 + 1.1 * Math.sin(s[1] * 0.017)) + 0.28 * Math.sin(s[1] * 0.024 + 0.9 * Math.sin(s[0] * 0.013 + 2))) < LK.con * 0.9 + 0.05;
    const FAR = 110; // beyond this, crowns use a cheaper shape
    const nCon = spots.filter(isCon).length;
    const nDec = spots.filter((s) => !isCon(s) && s[5] < FAR).length, nFar = spots.length - nCon - nDec;
    const trunks = new T3.InstancedMesh(trunkGeo, lam({ map: TG.barkTex, color: '#8a7766' }), nearOnes.length);
    { const none = new T3.BufferGeometry(); none.setAttribute('position', new T3.Float32BufferAttribute([0, 0, 0, 0, 0, 0, 0, 0, 0], 3)); none.setAttribute('normal', new T3.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); none.setAttribute('uv', new T3.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 2)); trunks.userData.lodGeo = none; } // trunks are hidden by the crowns at a distance
    // broadleaf crowns in a few shapes (each with a cheap stand-in for distance), conifers likewise
    const NV = TG.crowns.length, NC = TG.conifers.length;
    const decCount = new Array(NV).fill(0), conCount = new Array(NC).fill(0);
    spots.forEach((sp, k) => { if (sp[5] === 999 && sp[6]) return; if (isCon(sp)) { if (sp[5] < FAR) conCount[k % NC]++; } else if (sp[5] < FAR) decCount[k % NV]++; });
    const crownsV = TG.crowns.map((g, v) => { const m = new T3.InstancedMesh(g, leafMat, Math.max(1, decCount[v])); m.userData.lodGeo = TG.crownLod; m.userData.n = 0; return m; });
    const conesV = TG.conifers.map((g, v) => { const m = new T3.InstancedMesh(g, leafMat, Math.max(1, conCount[v])); m.userData.lodGeo = TG.coniferLod; m.userData.n = 0; return m; });
    const farCrowns = new T3.InstancedMesh(TG.crownLod, leafMat, Math.max(1, nFar));
    const m4 = new T3.Matrix4(), q = new T3.Quaternion(), sc3 = new T3.Vector3(), p3 = new T3.Vector3(), col = new T3.Color(), up = new T3.Vector3(0, 1, 0);
    const farCones = new T3.InstancedMesh(TG.coniferLod, leafMat, Math.max(1, nCon)); farCones.userData.tile = 960; let ci = 0;
    let ti = 0, fi = 0, sk = -1;
    // the woods outside the map are a few simple shapes each: in a few big tiles
    const nOut = spots.filter((s) => s[6]).length, outC = [0, 0], outM = [TG.crownLod, TG.coniferLod].map((g) => { const m = new T3.InstancedMesh(g, leafMat, Math.max(1, nOut)); m.userData.tile = 1500; return m; });
    for (const sp of spots) {
      sk++;
      const [px, py, a, b, c, dt] = sp; const conifer = isCon(sp);
      const h = LK.h[0] + a * LK.h[1] + (conifer ? 2 : 0), far = !!sp[6], out = far ? 1.45 : 1;
      const trunkH = conifer ? h * 0.3 : h * 0.42;
      q.setFromAxisAngle(up, b * 6.28);
      if (dt < 70) { m4.compose(p3.set(px, 0, -py), q, sc3.set(1 + c * 0.6, trunkH + 0.5, 1 + c * 0.6)); trunks.setMatrixAt(ti++, m4); }
      if (!far) shade.tree(px, py, conifer ? h * 0.55 : trunkH + (LK.r[0] + c * LK.r[1]) * 0.75, conifer ? 3.3 + c * 1.9 : LK.r[0] + c * LK.r[1]);
      if (conifer) {
        const m = far ? outM[1] : dt < FAR ? conesV[sk % NC] : farCones, at = far ? outC[1]++ : dt < FAR ? m.userData.n++ : ci++;
        m4.compose(p3.set(px, trunkH * 0.5, -py), q, sc3.set((3.3 + c * 1.9) * out, h - trunkH * 0.5, (3.3 + c * 1.9) * out)); m.setMatrixAt(at, m4);
        col.setHSL(LK.cone[0] + c * 0.03, LK.cone[1], LK.cone[2] + a * 0.07); m.setColorAt(at, col);
      } else {
        const rr = (LK.r[0] + c * LK.r[1]) * out;
        col.setHSL(LK.leaf[0] + c * LK.leaf[1], LK.leaf[2] + b * 0.14, LK.leaf[3] + a * 0.12);
        if (dt < FAR) { const m = crownsV[sk % NV]; m4.compose(p3.set(px, trunkH + rr * 0.72, -py), q, sc3.set(rr, rr * (0.95 + b * 0.4), rr)); m.setMatrixAt(m.userData.n, m4); m.setColorAt(m.userData.n++, col); }
        else { m4.compose(p3.set(px, trunkH + rr * 0.8, -py), q, sc3.set(rr * 1.1, rr * (1.05 + b * 0.4), rr * 1.1)); const m = far ? outM[0] : farCrowns, at = far ? outC[0]++ : fi++; m.setMatrixAt(at, m4); m.setColorAt(at, col); }
      }
    }
    for (const m of [...crownsV, ...conesV]) m.count = m.userData.n;
    farCrowns.count = fi; farCones.count = ci; outM.forEach((m, k) => { m.count = outC[k]; });
    for (const m of [trunks, farCrowns, farCones, ...outM, ...crownsV, ...conesV]) { if (!m.count) continue; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; scene.add(m); }
    world.treeCount = spots.length;
  }

  addTrackside(scene, T, tx, lam, env, world);
  shade.finish();
  world.setRacingLine = (mode, op = 0.62) => { world.lineFull.material.opacity = op; world.lineFull.visible = mode === 2; world.lineBrake.visible = mode === 1; };
  world.sun = sun;
  applyTerrain(scene.children.slice(n0).filter((o) => o !== world.sky && !o.isLight), T);
  addLandmarks(scene, T, (x, y) => worldHeight(T, x, y), mergeGeoms, world);
  const paintRidges = makeRidges(LK, world.sky);

  // --- time of day and cloud: sun position (Monza, September), sky, light, fog and baked shadows
  let lastTod = null; const bakedDir = new T3.Vector3();
  world.shadeStep = () => shade.step();
  {
    // stars, shown when the sky is dark and clear
    const n = 700, p = new Float32Array(n * 3), R2 = rng(91);
    for (let k = 0; k < n; k++) { const a = R2() * 6.283, y = 0.04 + 0.96 * R2(), r = Math.sqrt(1 - y * y); p.set([Math.cos(a) * r * 2450, y * 2450, Math.sin(a) * r * 2450], k * 3); }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.BufferAttribute(p, 3));
    world.stars = new T3.Points(g, new T3.PointsMaterial({ color: '#dfe6ff', size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    world.stars.visible = false; world.sky.add(world.stars);
  }
  // --- lamps at night: the headlights of the car being followed and the floodlit pit straight, added per pixel
  // to every surface. uLamp*: position and direction in view space.
  const headU = { uLampP: { value: new T3.Vector3() }, uLampD: { value: new T3.Vector3(0, 0, -1) }, uLampI: { value: 0 }, uPitP: { value: new T3.Vector3() }, uPitI: { value: 0 }, uPitR: { value: 430 } };
  const lampLit = (mat) => {
    if (mat.userData.lampLit || !(mat.isMeshLambertMaterial || mat.isMeshPhongMaterial || mat.isMeshStandardMaterial)) return;
    mat.userData.lampLit = true;
    const prev = mat.onBeforeCompile, key0 = mat.customProgramCacheKey();
    mat.onBeforeCompile = (sh, r) => {
      if (prev) prev.call(mat, sh, r);
      Object.assign(sh.uniforms, headU);
      sh.vertexShader = 'varying vec3 vHv;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  vHv = mvPosition.xyz;');
      sh.fragmentShader = 'varying vec3 vHv; uniform vec3 uLampP, uLampD, uPitP; uniform float uLampI, uPitI, uPitR;\n' + sh.fragmentShader.replace('#include <fog_fragment>', `
        if (uLampI > 0.0) {
          vec3 lr = vHv - uLampP; float ll = length(lr), lc = dot(lr / max(ll, 0.01), uLampD);
          float lb = smoothstep(0.62, 0.96, lc) * (0.45 + 0.75 * smoothstep(0.95, 0.997, lc)) / (1.0 + ll * ll / 3200.0) * smoothstep(0.3, 5.0, ll);
          gl_FragColor.rgb += diffuseColor.rgb * vec3(1.0, 0.97, 0.9) * lb * uLampI;
        }
        if (uPitI > 0.0) { float pd = length(vHv - uPitP) / uPitR; gl_FragColor.rgb += diffuseColor.rgb * vec3(1.0, 0.98, 0.94) * uPitI * smoothstep(1.0, 0.45, pd); }
        #include <fog_fragment>`);
    };
    mat.customProgramCacheKey = () => key0 + '|lamp'; mat.needsUpdate = true;
  };
  world.lampLit = (root) => root.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) lampLit(m); });
  const pitC = new T3.Vector3(); { const j = Math.round(((T.def && T.def.pitMid) || 30) / T.ds) % N; pitC.set(T.x[j], worldHeight(T, T.x[j], T.y[j]) + 6, -T.y[j]); }
  // car: { x, y, h, z } of the car whose lamps light the road (null: none)
  world.setLamps = (camera, car) => {
    const on = (world.dark || 0) > 0.35;
    headU.uLampI.value = on && car ? Math.min(1, (world.dark - 0.3) * 1.7) * 1.9 : 0;
    if (!on) return;
    camera.updateMatrixWorld(); const vm = camera.matrixWorldInverse;
    if (car) {
      const ch = Math.cos(car.h), sh = Math.sin(car.h);
      headU.uLampP.value.set(car.x + ch * 1.9, car.z + 0.7, -(car.y + sh * 1.9)).applyMatrix4(vm);
      headU.uLampD.value.set(ch, -0.028 + (car.slope || 0), -sh).normalize().transformDirection(vm);
    }
    headU.uPitP.value.copy(pitC).applyMatrix4(vm);
  };
  const cA = new T3.Color(), cB = new T3.Color(), cC = new T3.Color(), cS = new T3.Color();
  world.setSky = (tod, cloud = 0.12, rain = 0) => {
    const hr = typeof tod === 'number' ? tod : TOD_HOUR[tod] || 15, D = todAt(hr), night = D === NIGHT || D.moon;
    const az = D.az * Math.PI / 180, el = D.el * Math.PI / 180;
    sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    const gk = Math.min(1, D.light * 1.35); // cloud is only as bright as the daylight on it
    const oc = Math.min(1, cloud), dark = Math.min(1, rain * 0.8);
    // sky: the clear-sky gradient for the hour, drawn towards a grey deck as cloud builds
    const top = cA.set(D.top).lerp(cS.set(oc > 0.75 ? '#7d8790' : '#8f9aa5').multiplyScalar(gk), oc * 0.92).multiplyScalar(1 - 0.25 * dark);
    const hor = cB.set(D.hor).lerp(cS.set('#c3c8cc').multiplyScalar(gk), oc * 0.85).multiplyScalar(1 - 0.22 * dark);
    const gnd = cC.set('#9fb3a0').multiplyScalar(D.light * (1 - 0.2 * oc));
    const sunC = new T3.Color(D.sun), glowK = (1 - oc) * D.glow;
    const pa = skyGeo.getAttribute('position'), col = skyCol.array, c = new T3.Color(), q = new T3.Vector3();
    for (let k = 0; k < pa.count; k++) {
      q.fromBufferAttribute(pa, k).divideScalar(2600);
      const y = q.y;
      if (y > 0) c.copy(hor).lerp(top, Math.pow(y, 0.6)); else c.copy(hor).lerp(gnd, Math.min(1, -y * 4));
      if (glowK > 0) { const g = Math.pow(Math.max(0, q.dot(sunDir)), 6) * glowK * Math.max(0, 1 - Math.abs(y) * 2); c.lerp(sunC, Math.min(0.8, g)); }
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
    skyCol.needsUpdate = true; paintRidges(hor, D.light * (1 - 0.25 * oc), Math.min(1, rain * 0.9 + oc * 0.35)); if (world.leafSky) world.leafSky.value = 1.75 - 1.1 * D.dark; if (world.wheel) world.wheel.material.emissiveIntensity = Math.max(0, D.dark - 0.4) * 0.8;
    sunM.position.copy(sunDir).multiplyScalar(2400); sunM.lookAt(0, 0, 0);
    sunM.material.color.set(D.disc); sunM.visible = oc < 0.72 && D.el > -2; sunM.scale.setScalar(night ? 0.55 : D.el < 8 ? 1.5 : 1);
    if (world.stars) { world.stars.material.opacity = Math.max(0, D.dark - 0.72) * 3.2 * (1 - oc); world.stars.visible = world.stars.material.opacity > 0.02; }
    sunM.material.opacity = 1 - oc; sunM.material.transparent = true;
    // light: direct sun fades under cloud; the sky light carries more of it
    const sunI = D.sunI * (1 - 0.82 * oc), punch = 1 - oc;
    sun.intensity = sunI * (1 + 0.20 * punch); sun.color.set(D.sun);
    sun.position.copy(sunDir).multiplyScalar(100);
    hemi.intensity = D.hemiI * (1 + 0.18 * oc - 0.17 * punch * (night ? 0 : 1)) * (1 - 0.15 * dark);
    hemi.color.set(D.hemiSky).lerp(cS.set('#d4d9dd').multiplyScalar(gk), oc * 0.7); hemi.groundColor.set('#6a6854').multiplyScalar(D.light);
    world.shadeK.value = Math.max(0, (1 - oc * 1.1)) * Math.min(1, Math.max(0, D.el) / 10) * (night ? 0.35 : 1);
    // haze: rain and low sun close it in
    scene.fog.color.copy(hor).lerp(cS.set(D.fog), 0.5 * (1 - oc));
    scene.fog.near = Math.min(250, fogFar * 0.25) * (1 - 0.7 * rain); scene.fog.far = fogFar * (1 - 0.62 * rain) * (D.el < 8 ? 0.85 : 1);
    cloudU.uCov.value = 0.12 + 0.88 * oc; cloudU.uClA.value = (1 - 0.45 * oc) * (night ? 0.55 : 1); cloudU.uClL.value.set(D.cloud).lerp(cS.set('#b4bcc3').multiplyScalar(gk), oc); cloudU.uClS.value.copy(cloudU.uClL.value).multiply(cS.set('#a4b2c4')).lerp(top, 0.25);
    cloudU.uClT.value.set(0.13 + hr * 0.35, 0.40 + hr * 0.11); // they drift through the day
    // wet road reflects the sky near the horizon
    wetU.uSkyRefl.value.copy(hor).multiplyScalar(0.92); wetU.uSunCol.value.set(D.sun); wetU.uSunI.value = sunI;
    // baked shadows follow the sun; a moving sun redraws them a slice per frame (see shadeStep)
    if (typeof tod !== 'number') { if (hr !== lastTod) { lastTod = hr; bakedDir.copy(sunDir); shade.rebake(sunDir); } }
    else if (bakedDir.angleTo(sunDir) > 0.075 && world.shadeK.value > 0.04) { lastTod = hr; bakedDir.copy(sunDir); shade.start(sunDir); }
    headU.uPitI.value = Math.max(0, D.dark - 0.45) * 1.25;
    world.dark = D.dark + 0.25 * oc * D.dark + 0.15 * dark; // 0..1: headlights on above ~0.3
    return { amb: D.amb - 4 * oc - 3 * dark, trackSun: Math.max(0, Math.sin(el)) * (1 - oc), sunDir, top, hor, sunI, dark: world.dark };
  };

  world.lampLit(scene);
  // can a camera at (x0, y0) see a car at (x1, y1)? (tree crowns and trunks, grandstands and buildings block it)
  {
    const cell = 40, grid = new Map(), key = (x, y) => Math.floor(x / cell) + ',' + Math.floor(y / cell);
    for (const o of shade.ops) if (o[0] === 0) { const k = key(o[1], o[2]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(o); }
    world.sees = (x0, y0, x1, y1) => {
      const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, seen = new Set();
      for (let q = 0; q <= L; q += 20) {
        const cx = Math.floor((x0 + ux * q) / cell), cy = Math.floor((y0 + uy * q) / cell);
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
          const k = (cx + a) + ',' + (cy + b); if (seen.has(k)) continue; seen.add(k);
          for (const o of grid.get(k) || []) { const t = (o[1] - x0) * ux + (o[2] - y0) * uy; if (t > -o[4] && t < L - 1 && Math.abs(-(o[1] - x0) * uy + (o[2] - y0) * ux) < o[4] * 0.75) return false; }
        }
      }
      return true;
    };
  }

  // --- rain: streaks in a box that travels with the camera (wrapped in the vertex shader)
  {
    const NR = quality > 0 ? 7000 : quality < 0 ? 1800 : 3500, pos = new Float32Array(NR * 6), end = new Float32Array(NR * 2), R1 = rng(77);
    for (let k = 0; k < NR; k++) {
      const x = R1(), y = R1(), z = R1();
      pos.set([x, y, z, x, y, z], k * 6); end[k * 2 + 1] = 1;
    }
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.BufferAttribute(pos, 3)); g.setAttribute('aEnd', new T3.BufferAttribute(end, 1));
    const U = { uCam: { value: new T3.Vector3() }, uT: { value: 0 }, uBox: { value: new T3.Vector3(60, 34, 60) }, uFall: { value: new T3.Vector3(1.2, -9.5, 0.5) },
      uRel: { value: new T3.Vector3() }, uA: { value: 0 }, uCol: { value: new T3.Color('#c9d1d8') } };
    const mat = new T3.ShaderMaterial({
      uniforms: U, transparent: true, depthWrite: false, fog: false,
      vertexShader: `attribute float aEnd; uniform vec3 uCam, uBox, uFall, uRel; uniform float uT; varying float vF;
        void main() {
          vec3 p = mod(position * uBox + uFall * uT - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
          vec3 st = uRel * 0.028; float L = length(st); if (L > 2.6) st *= 2.6 / L;
          p -= st * aEnd;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vF = clamp(1.0 - (-mv.z) / 30.0, 0.0, 1.0) * clamp(-mv.z / 1.2, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform float uA; uniform vec3 uCol; varying float vF; void main() { gl_FragColor = vec4(uCol, uA * vF); }`,
    });
    const lines = new T3.LineSegments(g, mat); lines.frustumCulled = false; lines.renderOrder = 6; lines.visible = false;
    scene.add(lines);
    const last = new T3.Vector3(); let t = 0;
    world.rainFx = (camera, dt, rain, wind) => {
      lines.visible = rain > 0.02;
      if (!lines.visible) { last.copy(camera.position); return; }
      t += dt;
      const cv = camera.position.clone().sub(last).divideScalar(Math.max(1e-3, dt)); last.copy(camera.position);
      if (cv.length() > 150) cv.set(0, 0, 0); // a camera cut
      U.uT.value = t; U.uCam.value.copy(camera.position);
      U.uFall.value.set(wind[0] * 1.5, -9.5, -wind[1] * 1.5);
      U.uRel.value.copy(U.uFall.value).sub(cv);
      U.uA.value = 0.16 + 0.22 * rain;
      U.uCol.value.copy(wetU.uSkyRefl.value).lerp(new T3.Color('#ffffff'), 0.3);
      g.setDrawRange(0, Math.round(NR * 2 * Math.min(1, 0.15 + rain)));
    };
  }
  const cull0 = chunkInstances(scene, quality); world.cull = (cam) => { world.wetU.uCamP.value.copy(cam.position); cull0(cam); }; world.cull.lighten = cull0.lighten;
  return world;
}

// Lift everything built on a flat datum onto the real ground: the road surface (elevation + crossfall)
// near the track, blending into the terrain model away from it.
// The ground as a mesh that is fine beside the road (8 m, 4 m under banked corners) and coarse far away, in tiles the
// camera can skip. Where a fine cell meets a coarser one, its edge follows the coarser edge, so no gaps open.
function groundTiles(T, x0, y1, W, H) {
  const nx = Math.round(W / 32), ny = Math.round(H / 32), cx = W / nx, cy = H / ny, lev = new Uint8Array(nx * ny).fill(1);
  const mark = (px, py, r, n) => { for (let a = Math.floor((px - r - x0) / cx); a <= Math.floor((px + r - x0) / cx); a++) for (let b = Math.floor((y1 - py - r) / cy); b <= Math.floor((y1 - py + r) / cy); b++) if (a >= 0 && b >= 0 && a < nx && b < ny && lev[b * nx + a] < n) lev[b * nx + a] = n; };
  for (let i = 0; i < T.N; i += 4) { mark(T.x[i], T.y[i], 150, 2); mark(T.x[i], T.y[i], 40, 4); if (Math.abs(T.cam[i]) > 0.06) mark(T.x[i], T.y[i], 22, 8); }
  const memo = new Map(), h = (X, Y) => { const k = Math.round((X - x0) * 16) * 262144 + Math.round((y1 - Y) * 16); let v = memo.get(k); if (v === undefined) { v = worldHeight(T, X, Y) - 0.1; memo.set(k, v -= bankDrop(T, X, Y)); } return v; };
  const H1 = (X, Y) => worldHeight(T, X, Y); const out = [], TL = 20;
  for (let tb = 0; tb < ny; tb += TL) for (let ta = 0; ta < nx; ta += TL) {
    const pos = [], nor = [], uv = [], idx = [];
    for (let b = tb; b < Math.min(ny, tb + TL); b++) for (let a = ta; a < Math.min(nx, ta + TL); a++) {
      const n = lev[b * nx + a], o = pos.length / 3, X = x0 + a * cx, Y = y1 - b * cy, nb = (da, db) => { const p = a + da, q = b + db; return p < 0 || q < 0 || p >= nx || q >= ny ? n : Math.min(n, lev[q * nx + p]); };
      const nW = nb(-1, 0), nE = nb(1, 0), nN = nb(0, -1), nS = nb(0, 1);
      const along = (f, m, at) => { const g = f * m, k = Math.floor(g + 1e-6), w = g - k; return w < 1e-4 ? at(k / m) : at(k / m) * (1 - w) + at((k + 1) / m) * w; };
      for (let r = 0; r <= n; r++) for (let c = 0; c <= n; c++) {
        const u = c / n, v = r / n, px = X + u * cx, py = Y - v * cy; let z;
        if (c === 0 && nW < n) z = along(v, nW, (q) => h(X, Y - q * cy)); else if (c === n && nE < n) z = along(v, nE, (q) => h(X + cx, Y - q * cy));
        else if (r === 0 && nN < n) z = along(u, nN, (q) => h(X + q * cx, Y)); else if (r === n && nS < n) z = along(u, nS, (q) => h(X + q * cx, Y - cy)); else z = h(px, py);
        const e = cx / n, gx = (H1(px + e, py) - H1(px - e, py)) / (2 * e), gy = (H1(px, py + e) - H1(px, py - e)) / (2 * e), L = Math.hypot(gx, gy, 1);
        pos.push(px, z, -py); nor.push(-gx / L, 1 / L, gy / L); uv.push((px - x0) / W, 1 - (y1 - py) / H);
        if (r < n && c < n) { const k = o + r * (n + 1) + c; idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2); }
      }
    }
    const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T3.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeBoundingSphere(); out.push(g);
  }
  return out;
}
// under a steeply banked road the ground sits a little lower, so its flat cells never cut through the asphalt
function bankDrop(T, px, py) {
  if (!T.geom || !T.geom.bank || !T.near) return 0;
  const n = T.near, c = Math.floor((px - n.x0) / n.res), r = Math.floor((n.y1 - py) / n.res); if (c < 0 || r < 0 || c >= n.W || r >= n.H) return 0;
  const k = n.idx[r * n.W + c]; if (k < 0) return 0; const l = locate(T, px, py, k); if (l.d > T.wr[l.i] || l.d < -T.wl[l.i]) return 0;
  return Math.max(0, Math.abs(T.cam[l.i]) - 0.05) * 1.4;
}

function applyTerrain(objs, T) {
  // several meshes can share one shape: each gets its own copy of the original, or the ground height is added twice
  const seen = new Map(), v = new T3.Vector3(), m4 = new T3.Matrix4(), inv = new T3.Matrix4();
  const H = (x, y) => worldHeight(T, x, y);
  for (const root of objs) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (o.isInstancedMesh) {
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m4); const e = m4.elements;
          e[13] += H(e[12], -e[14]);
          o.setMatrixAt(k, m4);
        }
        o.instanceMatrix.needsUpdate = true; o.geometry.boundingSphere = null; o.frustumCulled = false;
        return;
      }
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.userData.abs) return;
      if (seen.has(o.geometry)) { const was = seen.get(o.geometry); o.geometry = o.geometry.clone(); o.geometry.attributes.position.array.set(was); }
      else seen.set(o.geometry, o.geometry.attributes.position.array.slice());
      const g = o.geometry;
      const pos = g.attributes.position, M = o.matrixWorld; inv.copy(M).invert();
      for (let k = 0; k < pos.count; k++) {
        v.fromBufferAttribute(pos, k).applyMatrix4(M);
        v.y += H(v.x, -v.z);
        v.applyMatrix4(inv);
        pos.setXYZ(k, v.x, v.y, v.z);
      }
      pos.needsUpdate = true; g.computeBoundingSphere(); g.computeBoundingBox();
      if (g.attributes.normal && o.userData.renormal) g.computeVertexNormals();
    });
  }
}

// Trackside furniture: marshal posts, tyre walls in front of the barriers at the corners, boards, clouds.
// The working side of a circuit: transporters, awnings and cars parked on the paved paddock, team stands on the pit wall, tyres by the garages.
function paddock(scene, T, env, lam) {
  const parts = [], r = rng(61), g = T.lc, m = Math.round(((T.def && T.def.pitMid) || 30) / T.ds) % T.N, N = T.N;
  const box = (w, h, d, x, y, z, px, py, a, col) => { const b = new T3.BoxGeometry(w, h, d); b.translate(x, y + h / 2, z); b.rotateY(a); b.translate(px, 0, -py); const c = new T3.Color(col), n = b.attributes.position.count, q = new Float32Array(n * 3); for (let k = 0; k < n; k++) q.set([c.r, c.g, c.b], k * 3); b.setAttribute('color', new T3.BufferAttribute(q, 3)); parts.push(b); };
  const cls = (x, y) => { const c = Math.floor((x - g.x0) / g.res), q = Math.floor((g.y1 - y) / g.res); return c < 0 || q < 0 || c >= g.W || q >= g.H ? 9 : g.data[q * g.W + c]; };
  const polys = [...env.blds, ...env.stands].map((b) => b.p), inside = (x, y) => polys.some((p) => { let k = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) k = !k; return k; });
  const hd = Math.atan2(T.ty[m], T.tx[m]), C = Math.cos(hd), Sn = Math.sin(hd), cols = ['#a3181d', '#1f3f7a', '#e8e8e4', '#24272b', '#2f6b45', '#c98a1e', '#5a6d80', '#e2e4e4'];
  const free = (cx, cy, hx, hy) => { for (let u = -hx; u <= hx + 0.01; u += hx / 3) for (let v = -hy; v <= hy + 0.01; v += hy / 2) { const x = cx + C * u - Sn * v, y = cy + Sn * u + C * v; const k = cls(x, y); if (k !== 1 && k !== 4 && k !== 5) return false; if (inside(x, y)) return false; }
    for (let i = 0; i < N; i += 4) { const dx = T.x[i] - cx, dy = T.y[i] - cy; if (dx * dx + dy * dy < 34 * 34) return false; } if (T.pit) for (let u = 0; u <= T.pit.len; u += 8) { const q = T.pit.pt(u); if ((q.x - cx) ** 2 + (q.y - cy) ** 2 < 24 * 24) return false; } return true; };
  let nT = 0, nC = 0;
  for (let v = -260; v <= 260; v += 13) for (let u = -340; u <= 340; u += 21) {
    if (nT >= 46) break; const cx = T.x[m] + C * u - Sn * v, cy = T.y[m] + Sn * u + C * v; if (Math.hypot(u, v) < 25) continue;
    if (free(cx, cy, 9.5, 5.8)) { nT++; const col = cols[r() * cols.length | 0], B = (w, h, d, x, y, z, c) => box(w, h, d, x, y, z, cx, cy, hd, c);
      B(13.6, 2.9, 2.55, -1.2, 1.1, 2.6, col); B(13.62, 0.5, 2.57, -1.2, 1.7, 2.6, '#f0f0ec'); B(2.2, 2.7, 2.5, 7.3, 0.9, 2.6, col); B(0.1, 1.0, 2.2, 8.4, 2.1, 2.6, '#1a2128'); B(11, 0.9, 2.3, -1.6, 0.2, 2.6, '#202326');
      B(9.5, 0.22, 5, -1.5, 3.1, -1.2, r() < 0.5 ? '#f1f1ee' : col); for (const x of [-6, 3]) B(0.1, 3.1, 0.1, x, 0, -3.5, '#8b9095'); if (r() < 0.6) B(1.8, 0.9, 0.8, -3, 0, -1.6, '#3a3f45'); }
    else if (nC < 90 && free(cx, cy, 5, 2.6)) for (let k = -1; k <= 1; k++) { if (r() < 0.3) continue; nC++; const col = ['#d8dadb', '#2a2d31', '#6b7278', '#8e1d22', '#28456e', '#f0f0ee', '#a9adb0'][r() * 7 | 0]; box(1.8, 0.75, 4.3, k * 2.9, 0.3, 0, cx, cy, hd, col); box(1.6, 0.55, 2.2, k * 2.9, 1.05, 0.2, cx, cy, hd, '#1c2329'); }
  }
  const P = T.pit; if (P && P.kind === 'sd') for (const ub of P.boxes) { // on the pit wall: a stand with screens, a canopy and three of the crew; by the garage: tyres
    const i = Math.round(((P.s0 + ub) % T.L) / T.ds) % N, a = Math.atan2(T.ty[i], T.tx[i]), wd = T.pitWallD[i] + 0.5, gd = P.garageD(ub), at = (d, ds = 0) => [T.x[i] + T.nx[i] * d + T.tx[i] * ds, T.y[i] + T.ny[i] * d + T.ty[i] * ds];
    if (T.pitWallOn[i] && P.pathD(ub) - 1.1 - wd > 2.6) { const [x, y] = at(wd + 0.65), col = cols[(ub | 0) % cols.length], B = (w, h, d, u, yy, z, c) => box(w, h, d, u, yy, z, x, y, a, c); B(3.4, 0.35, 1.2, 0, 0, 0, '#3a3e43'); B(3.4, 0.08, 1.5, 0, 2.5, 0, col); for (const s of [-1.6, 1.6]) B(0.07, 2.5, 0.07, s, 0, 0.5, '#8b9095'); B(3.2, 0.5, 0.08, 0, 1.25, -0.5, '#11161b'); for (const s of [-1, 0, 1]) { B(0.44, 0.62, 0.3, s, 0.8, 0.2, col); B(0.22, 0.25, 0.22, s, 1.45, 0.15, '#c89a78'); B(0.26, 0.1, 0.26, s, 1.66, 0.15, '#202226'); } }
    for (const ds of [-4.3, 4.3]) { const [x, y] = at(gd - 0.45, ds); for (let k = 0; k < 4; k++) box(0.68, 0.29, 0.68, 0, k * 0.31, 0, x, y, a, '#17181a'); }
  }
  if (parts.length) { const o = new T3.Mesh(mergeGeoms(parts), lam({ vertexColors: true })); scene.add(o); } T.paddockN = [nT, nC];
}

function addTrackside(scene, T, tx, lam, env, world) {
  const N = T.N;
  const at = (i, d, h = 0) => [T.x[i] + T.nx[i] * d, h + (T.over ? overLift(T, i, d) : 0), -(T.y[i] + T.ny[i] * d)];
  // --- tyre walls: outside of the slower corners, stacked against the barrier
  {
    const spots = [];
    for (const side of [1, -1]) {
      const vis = side > 0 ? T.visR : T.visL, wallA = side > 0 ? T.wallR : T.wallL;
      let last = -99;
      for (let i = 0; i < N; i++) {
        const outside = side > 0 ? T.kc[i] > 1 / 260 : T.kc[i] < -1 / 260; // outside of a corner
        if (!vis[i] || !outside || wallA[i] > 40 || wallA[i] - (side > 0 ? T.wr[i] : T.wl[i]) < 2.6 || (T.over && T.over[i])) continue;
        if (i - last < 1 && i !== last) continue;
        last = i;
        for (const row of [0.45, 1.15]) spots.push([i, side * (wallA[i] - row)]);
      }
    }
    const geo = new T3.CylinderGeometry(0.34, 0.34, 0.95, 9, 1, true); geo.translate(0, 0.475, 0);
    const im = new T3.InstancedMesh(geo, lam({ color: T.def && T.def.tyreCols ? '#ffffff' : '#1d1e20', side: T3.DoubleSide }), spots.length);
    const tc = T.def && T.def.tyreCols ? T.def.tyreCols.map((c) => new T3.Color(c)) : null; // painted in long blocks
    const m4 = new T3.Matrix4();
    spots.forEach(([i, d], k) => { const p = at(i, d); m4.makeTranslation(p[0], p[1], p[2]); im.setMatrixAt(k, m4); if (tc) im.setColorAt(k, tc[Math.floor(i * T.ds / 12) % tc.length]); });
    scene.add(im);
    world.tyreCount = spots.length;
  }
  // --- marshal posts: a cabin and a flag pole behind the barrier every ~300 m, on the side with room
  {
    const parts = [];
    const box = (w, h, d, x, y, z, ang, col) => {
      const g = new T3.BoxGeometry(w, h, d); g.rotateY(ang); g.translate(x, y + h / 2, z);
      const c = new Float32Array(g.attributes.position.count * 3); const cc = new T3.Color(col);
      for (let k = 0; k < c.length; k += 3) { c[k] = cc.r; c[k + 1] = cc.g; c[k + 2] = cc.b; }
      g.setAttribute('color', new T3.BufferAttribute(c, 3)); parts.push(g);
    };
    let post = 1;
    for (let s = 120; s < T.L - 100; s += 300) {
      const i = Math.round(s / T.ds) % N;
      const side = T.wallR[i] - T.wr[i] > T.wallL[i] - T.wl[i] ? 1 : -1;
      const vis = side > 0 ? T.visR[i] : T.visL[i]; if (!vis || (T.over && T.over[i])) continue;
      const w = (side > 0 ? T.wallR[i] : T.wallL[i]) + 3.2;
      const [x, , z] = at(i, side * w);
      const ang = Math.atan2(T.ty[i], T.tx[i]);
      box(2.6, 2.3, 2.2, x, 0, z, ang, '#e9e9e4');
      box(3.0, 0.18, 2.6, x, 2.3, z, ang, '#2e7d32');
      const [fx, , fz] = at(i, side * (w - 1.6));
      box(0.07, 3.4, 0.07, fx, 0, fz, 0, '#cfd3d6');
      box(0.04, 0.55, 0.8, fx, 2.8, fz, ang, ['#f2c500', '#0b6b3a', '#1f5fd6'][post % 3]);
      post++;
    }
    if (parts.length) scene.add(new T3.Mesh(mergeGeoms(parts), lam({ vertexColors: true })));
  }
  // --- boards on the barriers: outside of the corners and along the main straight
  {
    const [sMainA, sMainB] = (T.def && T.def.sMain) || [5485, 560];
    const geoms = [];
    let k = 0;
    for (const side of [1, -1]) {
      const vis = side > 0 ? T.visR : T.visL, wallA = side > 0 ? T.wallR : T.wallL;
      for (let i = 0; i < N; i += 9) {
        const outside = side > 0 ? T.kc[i] > 1 / 400 : T.kc[i] < -1 / 400;
        const s = i * T.ds, main = s > sMainA || s < sMainB;
        if (!vis[i] || !(outside || main) || wallA[i] > 60) continue;
        const j = Math.min(N - 1, i + 5);
        const a = at(i, side * (wallA[i] + 0.35)), b = at(j, side * (wallA[j] + 0.35));
        if (T.over && (T.over[i] || T.over[j])) continue;
        const y0 = main ? 1.15 : 0.85, y1 = y0 + 0.95, band = (k++ % 5) / 5;
        const g = new T3.BufferGeometry();
        const pos = side > 0 ? [b[0], y0, b[2], a[0], y0, a[2], a[0], y1, a[2], b[0], y1, b[2]] : [a[0], y0, a[2], b[0], y0, b[2], b[0], y1, b[2], a[0], y1, a[2]];
        g.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new T3.Float32BufferAttribute([0, 1 - band - 0.2, 0.5, 1 - band - 0.2, 0.5, 1 - band, 0, 1 - band], 2));
        g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
        geoms.push(g);
      }
    }
    if (geoms.length) { // lettering towards the track, plain board behind
      const g = mergeGeoms(geoms); scene.add(new T3.Mesh(g, lam({ map: tx.hoard })), new T3.Mesh(g, lam({ color: '#5b6166', side: T3.BackSide })));
    }
  }
}

// Three.js cannot frustum-cull an instanced mesh by its instances, so the large ones (the park's trees,
// tyre walls, posts) are split into square tiles; each frame a tile is drawn only if it is in view and
// within range. Returns the per-frame culling function.
function chunkInstances(scene, quality) {
  const tiles = [];
  const big = [];
  scene.traverse((o) => { if (o.isInstancedMesh && (o.count > 150 || o.userData.lodGeo)) big.push(o); });
  const m4 = new T3.Matrix4(), col = new T3.Color(), v = new T3.Vector3();
  // detail tree by tree: both shapes are drawn for the tiles around the camera, and the shader folds away the one that is not wanted
  let lodBase = quality > 0 ? 95 : quality < 0 ? 55 : 85; const lodR = { value: lodBase }, lodC = { value: new T3.Vector2() }, kinds = new Map();
  const kind = (mat, near) => {
    const id = mat.uuid + near; if (kinds.has(id)) return kinds.get(id);
    const m = mat.clone(), ob = mat.onBeforeCompile, key = mat.customProgramCacheKey(); m.userData = mat.userData;
    m.onBeforeCompile = (sh, r) => { ob.call(mat, sh, r); sh.uniforms.uLodR = lodR; sh.uniforms.uLodC = lodC; sh.vertexShader = 'uniform float uLodR; uniform vec2 uLodC;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n  { vec4 io = modelMatrix * (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)); if (distance(io.xz, uLodC) ${near ? '>=' : '<'} uLodR) transformed *= 0.0; }`); };
    m.customProgramCacheKey = () => key + (near ? '|near' : '|far'); kinds.set(id, m); return m;
  };
  for (const im of big) {
    const lodGeo = im.userData.lodGeo;
    for (const near of lodGeo ? [true, false] : [null]) {
      const geo = near === false ? lodGeo : im.geometry; if (!geo.boundingSphere) geo.computeBoundingSphere();
      const gr = geo.boundingSphere.radius, TILE = near ? 110 : im.userData.tile || 320, mat = near === null ? im.material : kind(im.material, near);
      if (near === false && geo.attributes.position.count < 4) continue; // (trunks have no far shape)
      const groups = new Map();
      for (let k = 0; k < im.count; k++) {
        im.getMatrixAt(k, m4); const e = m4.elements;
        const key = Math.floor(e[12] / TILE) + ',' + Math.floor(e[14] / TILE);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(k);
      }
      for (const ids of groups.values()) {
        const c = new T3.InstancedMesh(geo, mat, ids.length);
        const box = new T3.Box3(); let rMax = 0;
        ids.forEach((k, j) => {
          im.getMatrixAt(k, m4); c.setMatrixAt(j, m4);
          if (im.instanceColor) { im.getColorAt(k, col); c.setColorAt(j, col); }
          v.setFromMatrixPosition(m4); box.expandByPoint(v);
          rMax = Math.max(rMax, gr * m4.getMaxScaleOnAxis());
        });
        const sph = new T3.Sphere(); box.getBoundingSphere(sph); const rad = sph.radius; sph.radius += rMax;
        c.instanceMatrix.needsUpdate = true; if (c.instanceColor) c.instanceColor.needsUpdate = true;
        c.frustumCulled = false; c.castShadow = im.castShadow; c.receiveShadow = im.receiveShadow; c.renderOrder = im.renderOrder;
        (im.parent || scene).add(c);
        tiles.push({ m: c, near, sph, rad });
      }
    }
    im.parent.remove(im);
  }
  const frustum = new T3.Frustum(), pv = new T3.Matrix4();
  let range = quality > 0 ? 1500 : quality < 0 ? 650 : 950;
  const cull = (camera) => {
    camera.updateMatrixWorld();
    pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    const cp = camera.position; lodC.value.set(cp.x, cp.z); lodR.value = lodBase * Math.max(1, Math.min(1.8, 0.55 / Math.tan(camera.fov * Math.PI / 360))); // (a long lens brings far trees close)
    for (const t of tiles) {
      const dist = t.sph.center.distanceTo(cp) - t.sph.radius;
      let vis = dist < range && frustum.intersectsSphere(t.sph);
      if (vis && t.near !== null) { const flat = Math.hypot(t.sph.center.x - cp.x, t.sph.center.z - cp.z); vis = t.near ? flat - t.rad < lodR.value : flat + t.rad >= lodR.value; }
      // nearest first, after the solid scenery: hidden foliage is then never shaded
      t.m.renderOrder = 0.6 + Math.max(0, dist) * 1e-4; t.m.visible = vis;
    }
  };
  // a lighter scene for phones that need it: detailed trees only close by, no grass strips
  cull.lighten = () => { range = Math.min(range, 900); lodBase = Math.min(lodBase, 60); scene.traverse((o) => { if (o.userData.trim) o.visible = false; }); };
  return cull;
}

// ---------- trees ----------
// Broadleaf crowns are clusters of lumpy lobes (oak / plane / lime shapes of the royal park) with a leaf
// texture, normals bent outwards from the crown centre (soft, rounded lighting) and baked occlusion
// (darker underneath and towards the inside). Conifers are stacked, ragged tiers. Each has a cheap
// stand-in for distance.
function buildTreeGeometry(quality) {
  const r = rng(7);
  const leafTex = canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#a4a4a4'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 5200; i++) {
      const x = r() * w, y = r() * h, s = 2 + r() * 5, l = 105 + r() * 120 | 0;
      c.fillStyle = `rgb(${l * 0.92 | 0},${l},${l * 0.85 | 0})`;
      c.beginPath(); c.ellipse(x, y, s, s * 0.55, r() * 3.14, 0, 6.3); c.fill();
    }
    for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(20,25,15,${0.25 + r() * 0.35})`; c.beginPath(); c.arc(r() * w, r() * h, 2 + r() * 6, 0, 6.3); c.fill(); } // gaps in the canopy
    for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(255,255,230,${0.12 + r() * 0.2})`; c.fillRect(r() * w, r() * h, 2, 2); } // sunlit leaves
  });
  const barkTex = canvasTex(32, 128, (c, w, h) => {
    c.fillStyle = '#6a5a4b'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 140; i++) { c.fillStyle = `rgba(${30 + r() * 40 | 0},${25 + r() * 30 | 0},${20 + r() * 20 | 0},0.5)`; c.fillRect(r() * w, r() * h, 1 + r() * 2, 6 + r() * 20); }
  });
  const v = new T3.Vector3(), cN = new T3.Vector3();
  // spherical UVs, soft normals, occlusion; geometry is non-indexed (merged lobes may overlap)
  const finish = (g, center, soft, aoLow) => {
    g = g.index ? g.toNonIndexed() : g;
    const pa = g.attributes.position, na = g.attributes.normal, n = pa.count;
    const uv = new Float32Array(n * 2), col = new Float32Array(n * 3);
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(pa, k);
      cN.copy(v).sub(center).normalize();
      const nx = na.getX(k) * (1 - soft) + cN.x * soft, ny = na.getY(k) * (1 - soft) + cN.y * soft, nz = na.getZ(k) * (1 - soft) + cN.z * soft;
      const l = Math.hypot(nx, ny, nz) || 1; na.setXYZ(k, nx / l, ny / l, nz / l);
      uv[2 * k] = (Math.atan2(v.z, v.x) / (2 * Math.PI) + 0.5) * 3; uv[2 * k + 1] = v.y * 1.6;
      const rad = v.clone().sub(center).length();
      const ao = Math.max(0.42, Math.min(1, 0.55 + 0.45 * Math.min(1, rad / 0.95)) * (aoLow + (1 - aoLow) * Math.min(1, Math.max(0, (v.y - center.y + 0.9) / 1.5))));
      col[3 * k] = col[3 * k + 1] = col[3 * k + 2] = ao;
    }
    g.setAttribute('uv', new T3.BufferAttribute(uv, 2));
    g.setAttribute('color', new T3.BufferAttribute(col, 3));
    return g;
  };
  const lumpy = (rad, det, seed, amp) => {
    const g = new T3.IcosahedronGeometry(rad, det); const pa = g.attributes.position;
    for (let k = 0; k < pa.count; k++) {
      v.fromBufferAttribute(pa, k);
      const f = 1 + amp * (Math.sin(v.x * 5.3 + seed) * Math.cos(v.z * 4.7 - seed) + 0.6 * Math.sin(v.y * 8.1 + seed * 2));
      pa.setXYZ(k, v.x * f, v.y * f, v.z * f);
      v.normalize(); g.attributes.normal.setXYZ(k, v.x, v.y, v.z); // smooth, lobe-centred normals
    }
    return g;
  };
  const merge = (list) => { const g = mergeGeoms(list.map((x) => x.index ? x.toNonIndexed() : x)); return g.index ? g.toNonIndexed() : g; };
  const det = 0; // (the leaf clumps carry the outline)
  const crowns = [];
  for (let vI = 1; vI < 2; vI++) {
    const lobes = [lumpy(0.78, det, vI * 1.7, 0.07)];
    const nL = 3 + (vI % 2);
    for (let j = 0; j < nL; j++) {
      const a = (j / nL) * 6.28 + r() * 0.8, up = -0.15 + r() * 0.55, rr = 0.42 + r() * 0.2;
      const g = lumpy(rr, 0, j * 3.1 + vI, 0.09);
      g.translate(Math.cos(a) * (0.55 - rr * 0.25), up, Math.sin(a) * (0.55 - rr * 0.25));
      lobes.push(g);
    }
    if (vI >= 1) { const top = lumpy(0.45, 0, vI * 5.3, 0.08); top.translate(r() * 0.2 - 0.1, 0.55, r() * 0.2 - 0.1); lobes.push(top); }
    crowns.push(finish(merge(lobes), new T3.Vector3(0, 0.05, 0), 0.65, 0.55));
  }
  const oct = new T3.OctahedronGeometry(1, 0); { const pa = oct.attributes.position; for (let k = 0; k < pa.count; k++) { v.fromBufferAttribute(pa, k); v.normalize(); oct.attributes.normal.setXYZ(k, v.x, v.y, v.z); } }
  const crownLod = finish(oct, new T3.Vector3(0, 0, 0), 1, 0.6);
  const conifers = [];
  for (let vI = 0; vI < 1; vI++) {
    const tiers = [];
    const nT = 4 + vI;
    for (let j = 0; j < nT; j++) {
      const t = j / nT, rad = (1 - t * 0.82) * (0.95 + r() * 0.1), hh = 0.34 - t * 0.06;
      const g = new T3.ConeGeometry(rad, hh * 1.25, 9, 1, false);
      const pa = g.attributes.position;
      for (let k = 0; k < pa.count; k++) { const y = pa.getY(k); if (y < 0) { const f = 0.85 + 0.3 * r(); pa.setX(k, pa.getX(k) * f); pa.setZ(k, pa.getZ(k) * f); pa.setY(k, y - r() * 0.05); } }
      g.translate(0, t * 0.82 + hh * 0.62, 0);
      tiers.push(g);
    }
    conifers.push(finish(merge(tiers), new T3.Vector3(0, 0.4, 0), 0.4, 0.5));
  }
  const cl = new T3.ConeGeometry(1, 1, 6, 1, true); cl.translate(0, 0.5, 0);
  const coniferLod = finish(cl, new T3.Vector3(0, 0.35, 0), 0.4, 0.55);
  // leafy clumps standing out from the crown so its outline is foliage, not a ball (uv + 10 marks them for the shader)
  const clumpTex = canvasTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 2300; i++) { const a = r() * 6.3, d = Math.pow(r(), 0.62) * w * 0.44 * (0.8 + 0.2 * Math.sin(a * 5)), x = w / 2 + Math.cos(a) * d, y = h / 2 + Math.sin(a) * d, l = 95 + r() * 135 - d * 0.1 | 0, s = 2.4 + r() * 3.6; c.fillStyle = `rgb(${l * 0.93 | 0},${l},${l * 0.84 | 0})`; c.beginPath(); c.ellipse(x, y, s, s * 0.5, r() * 3.14, 0, 6.3); c.fill(); }
  }, false);
  const withClumps = (g, count, place) => {
    const pos = [], nor = [], uv = [], col = [], base = g.attributes;
    for (let q = 0; q < count; q++) {
      const { p, n, s, ao } = place(q), up = new T3.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
      // tilted between facing outwards and sideways, so some are seen face on from any direction
      const f = n.clone().addScaledVector(up, 1.1).normalize(), a = new T3.Vector3().crossVectors(f, up).normalize().multiplyScalar(s), b = new T3.Vector3().crossVectors(f, a).normalize().multiplyScalar(s);
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1], [-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { pos.push(p.x + a.x * i + b.x * j, p.y + a.y * i + b.y * j, p.z + a.z * i + b.z * j); nor.push(n.x, n.y, n.z); uv.push(10.5 + i * 0.5, 10.5 + j * 0.5); col.push(ao, ao, ao); }
    }
    const out = new T3.BufferGeometry(), join = (a, b, k) => { const f = new Float32Array(a.length + b.length); f.set(a); f.set(b, a.length); return new T3.BufferAttribute(f, k); };
    out.setAttribute('position', join(base.position.array, pos, 3)); out.setAttribute('normal', join(base.normal.array, nor, 3)); out.setAttribute('uv', join(base.uv.array, uv, 2)); out.setAttribute('color', join(base.color.array, col, 3)); return out;
  };
  if (quality > 0) {
    crowns.forEach((g, k) => { const src = g.attributes.position, n0 = src.count; crowns[k] = withClumps(g, 66, (q) => { const p = new T3.Vector3().fromBufferAttribute(src, (Math.floor((q + r()) / 66 * n0)) % n0), n = p.clone().sub(new T3.Vector3(0, 0.05, 0)).normalize(); return { p: p.multiplyScalar(0.94 + 0.12 * r()), n, s: 0.20 + r() * 0.13, ao: Math.max(0.5, Math.min(1, 0.72 + n.y * 0.34)) }; }); });
    conifers.forEach((g, k) => { conifers[k] = withClumps(g, 32, (q) => { const t = (q + r()) / 32, a = q * 2.4, rad = (1 - t * 0.9) * 0.92; return { p: new T3.Vector3(Math.cos(a) * rad, 0.1 + t * 0.9, Math.sin(a) * rad), n: new T3.Vector3(Math.cos(a), 0.45, Math.sin(a)).normalize(), s: 0.1 + 0.16 * (1 - t), ao: 0.62 + 0.3 * t }; }); });
  }
  let crownLodC = crownLod;
  if (quality > 0) { // far away: three crossed cards of foliage
    const e = new T3.BufferGeometry(); for (const [n, s] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) e.setAttribute(n, new T3.BufferAttribute(new Float32Array(0), s));
    const P = [], NN = [], U = [], K = [];
    for (let q = 0; q < 3; q++) { const a = q * Math.PI / 3 + 0.2, cx = Math.cos(a) * 1.16, cz = Math.sin(a) * 1.16; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1], [-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { P.push(cx * i, j * 1.12, cz * i); const l = Math.hypot(0.55 * i, 0.7 + 0.3 * j); NN.push(cx * i * 0.47 / l, (0.7 + 0.3 * j) / l, cz * i * 0.47 / l); U.push(10.5 + i * 0.5, 10.5 + j * 0.5); const v = 0.66 + 0.22 * j; K.push(v, v, v); } }
    e.setAttribute('position', new T3.Float32BufferAttribute(P, 3)); e.setAttribute('normal', new T3.Float32BufferAttribute(NN, 3)); e.setAttribute('uv', new T3.Float32BufferAttribute(U, 2)); e.setAttribute('color', new T3.Float32BufferAttribute(K, 3)); crownLodC = e;
  }
  return { leafTex, clumpTex, barkTex, crowns, crownLod: crownLodC, conifers, coniferLod };
}

// ---------- grandstands ----------
// Each surveyed stand (a quadrilateral, low at the track side, high at the back) becomes stepped
// terraces: a riser and a tread per row, painted with seated spectators; a front parapet carrying
// advertising, side and back walls, and on the large stands a roof on columns.
function buildGrandstands(stands, extrude) {
  const r = rng(11);
  const crowdTex = (seat) => canvasTex(128, 128, (c, w, h) => { // terrace: the tread (top) and riser with a row of seats
    c.fillStyle = '#8b8984'; c.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.1})`; c.fillRect(r() * w, r() * h, 2, 2); }
    c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(0, 50, w, 5);
    for (let x = 0; x < w; x += 32) { c.fillStyle = seat; c.fillRect(x + 3, 6, 26, 26); c.fillRect(x + 3, 66, 26, 40); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x + 4, 67, 24, 4); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(x + 3, 98, 26, 8); }
  });
  const pplTex = canvasTex(2048, 128, (c, w, h) => { // 64 spectators from behind the rail: seated, standing, arms up, with caps, flags and phones
    c.clearRect(0, 0, w, h);
    const shirts = ['#a81c20', '#b5342c', '#e6e4de', '#d8d6d0', '#26324c', '#c9a227', '#2c2d30', '#3e4348', '#4d7ca8', '#6d2226', '#c4733a', '#4d6f48', '#8a8f96', '#d9cbb0', '#5c5470'], skin = ['#e8bf98', '#d6a57e', '#b88460', '#8f6044', '#edcdb0'], hair = ['#2a1e14', '#4a3420', '#8a6a40', '#1a1a1a', '#a8a6a2'];
    for (let k = 0; k < 64; k++) { const x = k * 32 + 16, up = r() < 0.22, top = up ? 26 : 44 + r() * 8, sh = shirts[r() * shirts.length | 0], sk = skin[r() * 5 | 0], bw = 8.5 + r() * 2;
      c.fillStyle = ['#1c2230', '#3a3f48', '#2a3a5a', '#8f8674'][r() * 4 | 0]; c.fillRect(x - bw + 1.5, 100, 2 * bw - 3, 28);
      c.fillStyle = sh; c.beginPath(); c.moveTo(x - 4, top + 17); c.quadraticCurveTo(x - bw, top + 18, x - bw, top + 28); c.lineTo(x - bw + 1, 112); c.lineTo(x + bw - 1, 112); c.lineTo(x + bw, top + 28); c.quadraticCurveTo(x + bw, top + 18, x + 4, top + 17); c.fill();
      c.strokeStyle = sh; c.lineWidth = 4.4; c.lineCap = 'round'; const arm = r(); for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x + s * (bw - 1.5), top + 23); if (up && (arm < 0.6 || s > 0)) { c.lineTo(x + s * (bw + 2), top + 8); c.lineTo(x + s * (bw - 1), top - 8); } else { c.lineTo(x + s * (bw + 1), top + 40); c.lineTo(x + s * 4, top + 50); } c.stroke(); if (up && (arm < 0.6 || s > 0)) { c.fillStyle = sk; c.beginPath(); c.arc(x + s * (bw - 1), top - 10, 2.4, 0, 7); c.fill(); } }
      const g = c.createLinearGradient(x - bw, 0, x + bw, 0); g.addColorStop(0, 'rgba(0,0,0,0.05)'); g.addColorStop(0.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.3)'); c.globalCompositeOperation = 'source-atop'; c.fillStyle = g; c.fillRect(x - 15, top, 30, 100); c.globalCompositeOperation = 'source-over';
      c.fillStyle = sk; c.fillRect(x - 2.4, top + 11, 4.8, 8); c.beginPath(); c.ellipse(x, top + 6, 5.2, 6.6, 0, 0, 7); c.fill(); c.fillStyle = r() < 0.32 ? shirts[r() * 6 | 0] : hair[r() * 5 | 0]; c.beginPath(); c.ellipse(x, top + 3.6, 5.7, 5.4, 0, Math.PI, 0); c.fill(); if (r() < 0.2) c.fillRect(x - 7.5, top + 2.4, 15, 1.8);
      if (r() < 0.10) { c.fillStyle = '#6a6a6a'; c.fillRect(x + bw, 4, 1.6, 40); c.fillStyle = shirts[r() * 6 | 0]; c.fillRect(x + bw - 14, 4, 14, 11); } }
  });
  const texes = [crowdTex('#1d4fa0'), crowdTex('#a3181d'), crowdTex('#d6d4ce')], ppl = [];
  const crowdLists = texes.map(() => []);
  const concrete = [], ads = [], roof = [], steel = [];
  const quad = (list, a, b, c, d, ua, ub, uc, ud) => {
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3));
    g.setAttribute('uv', new T3.Float32BufferAttribute([...ua, ...ub, ...uc, ...ua, ...uc, ...ud], 2));
    g.computeVertexNormals(); list.push(g);
  };
  const box = (list, x, y, z, sx, sy, sz, ang) => { const g = new T3.BoxGeometry(sx, sy, sz); g.rotateY(ang); g.translate(x, y, z); list.push(g); };
  // a stand that follows the track: front and back polylines of the same length, built segment by
  // segment, with continuous rows, side walls only at the two ends, one roof and columns along the back
  const roofs = {};
  const curved = (st, si) => {
    const F = [], B = []; for (let k = 0; k < st.f.length; k += 2) { F.push([st.f[k], st.f[k + 1]]); B.push([st.b[k], st.b[k + 1]]); }
    { const e = F.length - 1; if ((F[e][0] - F[0][0]) * (B[0][1] - F[0][1]) - (F[e][1] - F[0][1]) * (B[0][0] - F[0][0]) < 0) { F.reverse(); B.reverse(); } } // left to right from the front
    const S = F.length, hf = st.hf, hb = st.hb;
    let depth = 0; for (let k = 0; k < S; k++) depth += Math.hypot(B[k][0] - F[k][0], B[k][1] - F[k][1]) / S;
    const n = Math.max(3, Math.min(40, Math.round(depth / 0.85)));
    const yRow = (k) => hf + (hb - hf) * k / (n - 1);
    const at = (t, k, y) => [F[k][0] + (B[k][0] - F[k][0]) * t, y, -(F[k][1] + (B[k][1] - F[k][1]) * t)];
    const rl = st.col ? (roofs[st.col] = roofs[st.col] || []) : roof;
    const cum = [0]; for (let k = 1; k < S; k++) cum.push(cum[k - 1] + Math.hypot(F[k][0] - F[k - 1][0], F[k][1] - F[k - 1][1]));
    const cl = crowdLists[si % 3], offs = []; for (let k = 0; k < n; k++) offs.push(r());
    const pf = hf + 1.0, pb = hb + 1.2, roofOn = st.roof !== false && hb >= 11 && depth > 9;
    const yb = hb + 4.6, yf = hb + 3.6, tf = 0.08, th = 0.45;
    for (let k = 0; k < S - 1; k++) {
      const u0 = cum[k] / 16, u1 = cum[k + 1] / 16;
      for (let q = 0; q < n; q++) {
        const t0 = q / n, t1 = (q + 1) / n, y = yRow(q), o = offs[q];
        quad(cl, at(t0, k, y), at(t0, k + 1, y), at(t1, k + 1, y), at(t1, k, y), [o + u0, 0.6], [o + u1, 0.6], [o + u1, 1], [o + u0, 1]);
        { const tp = t0 + 0.42 / n, z = q * 7.31 + si * 3.7; quad(ppl, at(tp, k, y + 0.02), at(tp, k + 1, y + 0.02), at(tp, k + 1, y + 1.24), at(tp, k, y + 1.24), [z + u0, 0], [z + u1, 0], [z + u1, 1], [z + u0, 1]); }
        if (q > 0) { const yp = yRow(q - 1); quad(cl, at(t0, k, yp), at(t0, k + 1, yp), at(t0, k + 1, y), at(t0, k, y), [o + u0, 0], [o + u1, 0], [o + u1, 0.6], [o + u0, 0.6]); }
      }
      quad(ads, at(0, k, 0), at(0, k + 1, 0), at(0, k + 1, pf), at(0, k, pf), [cum[k] / 12, 0], [cum[k + 1] / 12, 0], [cum[k + 1] / 12, 1], [cum[k] / 12, 1]);
      quad(concrete, at(1, k, 0), at(1, k + 1, 0), at(1, k + 1, pb), at(1, k, pb), [cum[k] / 6, 0], [cum[k + 1] / 6, 0], [cum[k + 1] / 6, pb / 6], [cum[k] / 6, pb / 6]);
      const seg = Math.hypot(F[k + 1][0] - F[k][0], F[k + 1][1] - F[k][1]), ang = Math.atan2(F[k + 1][1] - F[k][1], F[k + 1][0] - F[k][0]);
      for (const [t, y] of [[0.004, pf + 0.45], [0.996, pb + 0.5]]) { const a = at(t, k, y), b2 = at(t, k + 1, y); box(steel, (a[0] + b2[0]) / 2, y, (a[2] + b2[2]) / 2, seg + 0.05, 0.06, 0.06, ang); }
      if (roofOn) {
        quad(rl, at(tf, k, yf), at(tf, k + 1, yf), at(1.02, k + 1, yb), at(1.02, k, yb), [0, 0], [1, 0], [1, 1], [0, 1]);
        quad(rl, at(tf, k, yf - th), at(tf, k + 1, yf - th), at(1.02, k + 1, yb - th), at(1.02, k, yb - th), [0, 0], [1, 0], [1, 1], [0, 1]);
        quad(rl, at(tf, k, yf - th - 0.5), at(tf, k + 1, yf - th - 0.5), at(tf, k + 1, yf), at(tf, k, yf), [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    }
    for (const k of [0, S - 1]) quad(concrete, at(0, k, 0), at(1, k, 0), at(1, k, pb), at(0, k, pf), [0, 0], [depth / 6, 0], [depth / 6, pb / 6], [0, pf / 6]);
    if (roofOn) {
      let next = 0;
      for (let k = 0; k < S; k++) if (cum[k] >= next || k === S - 1) {
        next = cum[k] + 9; const b2 = at(1.0, k, yb / 2); box(steel, b2[0], b2[1], b2[2], 0.5, yb, 0.5, 0);
        const ty = yRow(Math.round(n * 0.3)), f = at(0.3, k, (ty + yf) / 2); box(steel, f[0], f[1], f[2], 0.22, yf - ty, 0.22, 0);
      }
    }
  };
  stands.forEach((st, si) => {
    if (st.f) { curved(st, si); return; }
    let P = []; for (let k = 0; k < st.p.length; k += 2) P.push([st.p[k], st.p[k + 1]]);
    let H = st.h.slice();
    if (P.length > 2 && Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]) < 0.05) { P.pop(); H.pop(); }
    if (P.length !== 4) { // irregular outline: a plain raked block
      const e = extrude(st.p, st.h, (x, y, h) => [(x + y) / 16, h / 2], (u, h) => [u / 6, h / 6]);
      crowdLists[si % 3].push(e.top); concrete.push(e.sides); return;
    }
    let k0 = 0, best = 1e9;
    for (let k = 0; k < 4; k++) { const m = H[k] + H[(k + 1) % 4]; if (m < best) { best = m; k0 = k; } }
    let F0 = P[k0], F1 = P[(k0 + 1) % 4], B1 = P[(k0 + 2) % 4], B0 = P[(k0 + 3) % 4];
    // left to right as seen from the front, so the lettering on the parapet reads the right way round
    if ((F1[0] - F0[0]) * (B0[1] - F0[1]) - (F1[1] - F0[1]) * (B0[0] - F0[0]) < 0) { [F0, F1] = [F1, F0]; [B0, B1] = [B1, B0]; }
    const hf = Math.max(1.2, Math.min(H[k0], H[(k0 + 1) % 4])), hb = Math.max(hf + 1, H[(k0 + 2) % 4], H[(k0 + 3) % 4]);
    const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const at = (t, u, y) => { const p = lerp2(lerp2(F0, F1, u), lerp2(B0, B1, u), t); return [p[0], y, -p[1]]; };
    const len = Math.hypot(F1[0] - F0[0], F1[1] - F0[1]);
    const depth = Math.hypot((B0[0] + B1[0] - F0[0] - F1[0]) / 2, (B0[1] + B1[1] - F0[1] - F1[1]) / 2);
    const n = Math.max(3, Math.min(40, Math.round(depth / 0.85)));
    const yRow = (k) => hf + (hb - hf) * k / (n - 1);
    const ul = len / 16, cl = crowdLists[si % 3];
    for (let k = 0; k < n; k++) {
      const t0 = k / n, t1 = (k + 1) / n, y = yRow(k), off = r();
      quad(cl, at(t0, 0, y), at(t0, 1, y), at(t1, 1, y), at(t1, 0, y), [off, 0.6], [off + ul, 0.6], [off + ul, 1], [off, 1]);
      { const tp = t0 + 0.42 / n, z = k * 7.31 + si * 3.7; quad(ppl, at(tp, 0, y + 0.02), at(tp, 1, y + 0.02), at(tp, 1, y + 1.24), at(tp, 0, y + 1.24), [z, 0], [z + ul, 0], [z + ul, 1], [z, 1]); }
      if (k > 0) { const yp = yRow(k - 1); quad(cl, at(t0, 0, yp), at(t0, 1, yp), at(t0, 1, y), at(t0, 0, y), [off, 0], [off + ul, 0], [off + ul, 0.6], [off, 0.6]); }
    }
    // front parapet (advertising boards), back wall, side walls
    const pf = hf + 1.0, pb = hb + 1.2;
    quad(ads, at(0, 0, 0), at(0, 1, 0), at(0, 1, pf), at(0, 0, pf), [0, 0], [len / 12, 0], [len / 12, 1], [0, 1]);
    quad(concrete, at(1, 0, 0), at(1, 1, 0), at(1, 1, pb), at(1, 0, pb), [0, 0], [len / 6, 0], [len / 6, pb / 6], [0, pb / 6]);
    for (const u of [0, 1]) quad(concrete, at(0, u, 0), at(1, u, 0), at(1, u, pb), at(0, u, pf), [0, 0], [depth / 6, 0], [depth / 6, pb / 6], [0, pf / 6]);
    // railings along the front and the back
    const ang = Math.atan2(F1[1] - F0[1], F1[0] - F0[0]);
    for (const [t, y] of [[0.004, pf + 0.45], [0.996, pb + 0.5]]) { const a = at(t, 0.5, y); box(steel, a[0], a[1], a[2], len, 0.06, 0.06, ang); }
    // roof on the big stands: cantilevered from columns along the back
    if (hb >= 11 && depth > 9) {
      const yb = hb + 4.6, yf = hb + 3.6, tf = 0.08, th = 0.45;
      quad(roof, at(tf, 0, yf), at(tf, 1, yf), at(1.02, 1, yb), at(1.02, 0, yb), [0, 0], [1, 0], [1, 1], [0, 1]);
      quad(roof, at(tf, 0, yf - th), at(tf, 1, yf - th), at(1.02, 1, yb - th), at(1.02, 0, yb - th), [0, 0], [1, 0], [1, 1], [0, 1]);
      quad(roof, at(tf, 0, yf - th - 0.5), at(tf, 1, yf - th - 0.5), at(tf, 1, yf), at(tf, 0, yf), [0, 0], [1, 0], [1, 1], [0, 1]); // fascia
      const nc = Math.max(2, Math.round(len / 9));
      for (let c = 0; c <= nc; c++) {
        const u = c / nc, b = at(1.0, u, yb / 2); box(steel, b[0], b[1], b[2], 0.5, yb, 0.5, ang);
        if (c % 2 === 0) { const ty = yRow(Math.round(n * 0.3)); const f = at(0.3, u, (ty + yf) / 2); box(steel, f[0], f[1], f[2], 0.22, yf - ty, 0.22, ang); }
      }
    }
  });
  const m = (l) => (l.length ? mergeGeoms(l) : null);
  return { ppl: m(ppl), pplTex, crowd: crowdLists.map((l, i) => ({ geo: m(l), tex: texes[i] })).filter((x) => x.geo), concrete: m(concrete), ads: m(ads), roof: m(roof), steel: m(steel), roofs: Object.fromEntries(Object.entries(roofs).map(([c, l]) => [c, m(l)])) };
}
