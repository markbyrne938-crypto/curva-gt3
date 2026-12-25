// Photo mode: the race stands still and the camera is free. One finger turns round the car, two move and zoom.
// The picture itself is built from many slightly shifted views, which gives a real lens blur and smooth edges.
const T3 = window.THREE;
export const LOOKS = [['none', 'Natural', ''], ['vivid', 'Vivid', 'saturate(1.35) contrast(1.08)'], ['warm', 'Warm', 'sepia(.25) saturate(1.25)'], ['cool', 'Cool', 'saturate(.85) hue-rotate(-8deg) contrast(1.06)'], ['mono', 'Black and white', 'grayscale(1) contrast(1.15)'], ['film', 'Old film', 'sepia(.55) saturate(.8) contrast(.92) brightness(1.05)']];
const mix = (a, b, t) => a + (b - a) * t;
export class Photo {
  constructor(o) { this.o = o; this.on = false; this.ptr = new Map(); } // o: { renderer, scene, camera, el, cull(cam), ground(x, y), sky, title, prep(), done(), shot() }
  open(target, dir) { // target: Vector3 at the car, dir: its heading in the world (radians)
    const o = this.o; this.on = true; this.t0 = target.clone(); this.t = target.clone(); this.t.y += 0.55; this.yaw = dir + Math.PI - 0.62; this.pitch = 0.12; this.dist = 7.5; this.fov = 38; this.roll = 0; this.blur = 0.35; this.look = 'none'; this.busy = false; this.cam = o.camera.clone();
    o.el.hidden = false; o.el.querySelector('.phShot').hidden = true; const v = o.el.querySelector('.phView'), pos = (e) => [e.clientX, e.clientY];
    v.onpointerdown = (e) => { try { v.setPointerCapture(e.pointerId); } catch (_) {} this.ptr.set(e.pointerId, pos(e)); this.moved = 0; };
    v.onpointermove = (e) => { const p = this.ptr.get(e.pointerId); if (!p) return; const q = pos(e), dx = q[0] - p[0], dy = q[1] - p[1]; this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.ptr.size === 2) { const oth = [...this.ptr].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(p[0] - oth[0], p[1] - oth[1]), b = Math.hypot(q[0] - oth[0], q[1] - oth[1]); if (a > 10) this.zoom(a / b); this.pan(dx / 2, dy / 2); }
      else if (e.shiftKey || e.buttons === 2) this.pan(dx, dy); else { this.yaw -= dx * 0.006; this.pitch = Math.max(-0.25, Math.min(1.45, this.pitch + dy * 0.005)); } this.ptr.set(e.pointerId, q); };
    v.onpointerup = v.onpointercancel = (e) => { if (e.type === 'pointerup' && this.moved < 6 && this.ptr.size === 1) o.el.classList.toggle('bare'); this.ptr.delete(e.pointerId); };
    v.onwheel = (e) => { e.preventDefault(); this.zoom(e.deltaY > 0 ? 1.08 : 0.93); }; v.oncontextmenu = (e) => e.preventDefault();
    o.el.querySelector('.phBar').oninput = (e) => { const k = e.target.dataset.p; if (k) this[k] = +e.target.value; };
    o.el.querySelector('.phBar').onclick = (e) => { const b = e.target.closest('[data-look]'); if (!b) return; this.look = b.dataset.look; this.ui(); };
    o.el.classList.remove('bare'); this.ui();
  }
  zoom(k) { this.dist = Math.max(1.6, Math.min(60, this.dist * k)); }
  pan(dx, dy) { const s = this.dist * Math.tan(this.fov * Math.PI / 360) * 2 / window.innerHeight, r = new T3.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0), u = new T3.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 1); this.t.addScaledVector(r, -dx * s).addScaledVector(u, dy * s); const d = this.t.clone().sub(this.t0); if (d.length() > 45) this.t.copy(this.t0).addScaledVector(d.normalize(), 45); }
  ui() {
    const bar = this.o.el.querySelector('.phBar'), R = (k, l, a, b, s) => `<label><span>${l}</span><input type="range" data-p="${k}" min="${a}" max="${b}" step="${s}" value="${this[k]}"></label>`;
    bar.innerHTML = `<div class="phR">${R('fov', 'Lens', 12, 85, 1)}${R('roll', 'Tilt', -30, 30, 1)}${R('blur', 'Background blur', 0, 1, 0.01)}</div><div class="phL" role="group" aria-label="Look">${LOOKS.map(([k, n]) => `<button data-look="${k}" aria-pressed="${k === this.look}">${n}</button>`).join('')}</div>`;
    this.o.renderer.domElement.style.filter = LOOKS.find((l) => l[0] === this.look)[2];
  }
  place(c) {
    const cp = Math.cos(this.pitch), p = c.position; p.set(this.t.x + Math.sin(this.yaw) * cp * this.dist, this.t.y + Math.sin(this.pitch) * this.dist, this.t.z + Math.cos(this.yaw) * cp * this.dist);
    p.y = Math.max(p.y, this.o.ground(p.x, -p.z) + 0.22); c.fov = this.fov; c.aspect = window.innerWidth / window.innerHeight; c.near = 0.1; c.updateProjectionMatrix(); c.up.set(0, 1, 0); c.lookAt(this.t); c.rotateZ(this.roll * Math.PI / 180); c.updateMatrixWorld();
  }
  draw() { if (this.busy) return; const c = this.cam, o = this.o; this.place(c); o.sky.position.copy(c.position); o.cull(c); o.renderer.render(o.scene, c); }
  close() { if (!this.on) return; this.on = false; this.ptr.clear(); this.o.renderer.domElement.style.filter = ''; this.o.el.hidden = true; this.o.el.querySelector('.phShot img').removeAttribute('src'); this.o.done(); }
  async take() {
    if (this.busy) return; this.busy = true; const o = this.o, r = o.renderer, cv = r.domElement, N = this.blur > 0.01 ? 40 : 12, note = o.el.querySelector('.phNote'); note.textContent = 'Taking the picture…'; o.el.classList.add('taking'); await new Promise((q) => setTimeout(q, 40));
    const old = r.getPixelRatio(), W = window.innerWidth, H = window.innerHeight, want = Math.min(3, 1920 / Math.max(W, H)); r.setPixelRatio(want); r.setSize(W, H, false);
    try {
      const c = this.cam, w = cv.width, h = cv.height, tmp = document.createElement('canvas'); tmp.width = w; tmp.height = h; const x = tmp.getContext('2d', { willReadFrequently: true }), sum = new Float32Array(w * h * 3);
      this.place(c); o.sky.position.copy(c.position); o.cull(c); const P0 = c.position.clone(), rt = new T3.Vector3().setFromMatrixColumn(c.matrixWorld, 0), up = new T3.Vector3().setFromMatrixColumn(c.matrixWorld, 1), f = Math.max(0.5, P0.distanceTo(this.t)), ap = this.blur * this.blur * 0.16 * Math.max(1, f / 9);
      for (let k = 0; k < N; k++) {
        const a = k * 2.399963, q = Math.sqrt((k + 0.5) / N) * ap, sx = Math.cos(a) * q, sy = Math.sin(a) * q; // points spread evenly over the lens; what lies at the focus distance stays put
        c.position.copy(P0).addScaledVector(rt, sx).addScaledVector(up, sy); c.updateMatrixWorld(); const jx = ((k * 0.7549) % 1) - 0.5, jy = ((k * 0.5698) % 1) - 0.5, hh = 2 * f * Math.tan(c.fov * Math.PI / 360);
        c.setViewOffset(w, h, -sx / hh * h + jx, sy / hh * h + jy, w, h); r.render(o.scene, c); x.drawImage(cv, 0, 0); const D = x.getImageData(0, 0, w, h).data; for (let i = 0, j = 0; i < D.length; i += 4, j += 3) { sum[j] += D[i]; sum[j + 1] += D[i + 1]; sum[j + 2] += D[i + 2]; }
        if (k % 4 === 3) { note.textContent = `Taking the picture… ${Math.round((k + 1) / N * 100)}%`; await new Promise((z) => setTimeout(z, 0)); }
      }
      c.clearViewOffset(); c.position.copy(P0); const im = x.createImageData(w, h), D = im.data, L = this.look, m = [0, 0, 0];
      for (let j = 0, i = 0; j < sum.length; j += 3, i += 4) { // the look, as the preview shows it
        let R = sum[j] / N, G = sum[j + 1] / N, B = sum[j + 2] / N; const Y = 0.2126 * R + 0.7152 * G + 0.0722 * B; const sat = (s) => { R = mix(Y, R, s); G = mix(Y, G, s); B = mix(Y, B, s); }, con = (k) => { R = (R - 128) * k + 128; G = (G - 128) * k + 128; B = (B - 128) * k + 128; }, sep = (t) => { const a = 0.393 * R + 0.769 * G + 0.189 * B, b = 0.349 * R + 0.686 * G + 0.168 * B, d = 0.272 * R + 0.534 * G + 0.131 * B; R = mix(R, a, t); G = mix(G, b, t); B = mix(B, d, t); };
        if (L === 'vivid') { sat(1.35); con(1.08); } else if (L === 'warm') { sep(0.25); sat(1.25); } else if (L === 'cool') { sat(0.85); R *= 0.96; B *= 1.05; con(1.06); } else if (L === 'mono') { R = G = B = Y; con(1.15); } else if (L === 'film') { sep(0.55); sat(0.8); con(0.92); R *= 1.05; G *= 1.05; B *= 1.05; const n = (Math.random() - 0.5) * 9; R += n; G += n; B += n; }
        D[i] = R; D[i + 1] = G; D[i + 2] = B; D[i + 3] = 255;
      }
      x.putImageData(im, 0, 0); if (o.title) { const s = Math.round(h / 34); x.font = `600 ${s}px Barlow,Arial,sans-serif`; x.textAlign = 'right'; x.fillStyle = 'rgba(0,0,0,.45)'; x.fillText(o.title, w - s + 1, h - s + 2); x.fillStyle = 'rgba(255,255,255,.88)'; x.fillText(o.title, w - s, h - s); }
      const box = o.el.querySelector('.phShot'); box.querySelector('img').src = tmp.toDataURL('image/jpeg', 0.93); box.hidden = false; note.textContent = ''; o.shot();
    } catch (e) { console.error(e); note.textContent = 'The picture could not be taken. Try again.'; }
    r.setPixelRatio(old); r.setSize(W, H, false); o.el.classList.remove('taking'); this.busy = false;
  }
}
