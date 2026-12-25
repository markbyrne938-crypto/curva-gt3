// The podium after a race: three steps, the drivers in their race suits with the cups, confetti, a slow camera.
const T3 = THREE;
const V = (x, y, z) => new T3.Vector3(x, y, z);
function limb(g, a, b, r0, r1, mat) { const d = b.clone().sub(a), L = d.length(), m = new T3.Mesh(new T3.CylinderGeometry(r1, r0, L, 10), mat); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize()); g.add(m); return m; }
function driver(suit, trim, k) {
  const g = new T3.Group(), S = new T3.MeshPhongMaterial({ color: suit, shininess: 18 }), Tm = new T3.MeshPhongMaterial({ color: trim, shininess: 18 }), D = new T3.MeshPhongMaterial({ color: '#17181b' }), skin = new T3.MeshPhongMaterial({ color: ['#c98f6b', '#8a5a3c', '#e0b08c'][k % 3], shininess: 8 });
  for (const s of [-1, 1]) { limb(g, V(s * 0.12, 0.08, 0), V(s * 0.1, 0.52, 0.02), 0.065, 0.085, S); limb(g, V(s * 0.1, 0.5, 0.02), V(s * 0.085, 0.95, 0), 0.085, 0.105, S); const b = new T3.Mesh(new T3.BoxGeometry(0.11, 0.09, 0.27), D); b.position.set(s * 0.125, 0.045, 0.05); g.add(b); }
  const torso = new T3.Mesh(new T3.CylinderGeometry(0.21, 0.165, 0.56, 16), S); torso.scale.z = 0.66; torso.position.y = 1.2; g.add(torso);
  const sh = new T3.Mesh(new T3.SphereGeometry(0.21, 16, 10), S); sh.scale.set(1.08, 0.42, 0.68); sh.position.y = 1.47; g.add(sh);
  const belt = new T3.Mesh(new T3.CylinderGeometry(0.172, 0.172, 0.05, 16), D); belt.scale.z = 0.68; belt.position.y = 0.95; g.add(belt);
  const stripe = new T3.Mesh(new T3.BoxGeometry(0.4, 0.1, 0.27), Tm); stripe.position.y = 1.33; g.add(stripe);
  const neck = new T3.Mesh(new T3.CylinderGeometry(0.055, 0.06, 0.1, 10), skin); neck.position.y = 1.58; g.add(neck);
  const head = new T3.Mesh(new T3.SphereGeometry(0.108, 18, 14), skin); head.scale.set(0.9, 1.14, 1); head.position.y = 1.73; g.add(head);
  const cap = new T3.Mesh(new T3.SphereGeometry(0.114, 18, 8, 0, 6.3, 0, 1.45), Tm); cap.position.y = 1.765; g.add(cap); const peak = new T3.Mesh(new T3.BoxGeometry(0.15, 0.014, 0.12), Tm); peak.position.set(0, 1.775, 0.14); g.add(peak);
  const arms = [-1, 1].map((s) => { const a = new T3.Group(); a.position.set(s * 0.235, 1.46, 0); limb(a, V(0, 0, 0), V(0, -0.29, 0.02), 0.062, 0.052, S); limb(a, V(0, -0.28, 0.02), V(0, -0.53, 0.06), 0.052, 0.04, S); const h = new T3.Mesh(new T3.SphereGeometry(0.045, 10, 8), skin); h.position.set(0, -0.57, 0.07); a.add(h); g.add(a); return a; });
  const cup = new T3.Group(), gold = new T3.MeshPhongMaterial({ color: ['#e2b53a', '#c9ced4', '#b97a45'][k], shininess: 120, specular: '#ffffff' }), size = [1, 0.8, 0.72][k];
  cup.add(new T3.Mesh(new T3.LatheGeometry([[0.0, 0], [0.07, 0], [0.07, 0.03], [0.02, 0.06], [0.02, 0.13], [0.06, 0.17], [0.095, 0.25], [0.105, 0.34], [0.09, 0.34], [0.0, 0.2]].map(([x, y]) => new T3.Vector2(x, y)), 20), gold)); cup.scale.setScalar(size * 1.15); cup.position.set(0, -0.60, 0.07); cup.rotation.x = Math.PI; arms[1].add(cup);
  g.userData = { arms, k }; return g;
}
export function makePodium(top, title, sub) { // top: [{ name, color, color2, me }] first to third
  const g = new T3.Group(), white = new T3.MeshPhongMaterial({ color: '#eceded', shininess: 30 }), red = new T3.MeshPhongMaterial({ color: '#c3101a', shininess: 30 }), dark = new T3.MeshPhongMaterial({ color: '#1b1d21' });
  const base = new T3.Mesh(new T3.BoxGeometry(7.4, 0.28, 3.4), dark); base.position.set(0, 0.14, 0); g.add(base);
  const men = [], H = [1.05, 0.72, 0.5], X = [0, -1.7, 1.7];
  top.forEach((e, k) => {
    const st = new T3.Mesh(new T3.BoxGeometry(1.6, H[k], 1.5), white); st.position.set(X[k], 0.28 + H[k] / 2, 0); g.add(st);
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; const x = c.getContext('2d'); x.fillStyle = '#c3101a'; x.fillRect(0, 0, 256, 160); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'italic 800 104px "Barlow Condensed",Arial,sans-serif'; x.fillText(String(k + 1), 128, 96); x.font = '700 34px Barlow,Arial,sans-serif'; x.fillText(e.name.toUpperCase().slice(0, 12), 128, 142);
    const p = new T3.Mesh(new T3.PlaneGeometry(1.4, Math.min(0.86, H[k] * 0.92)), new T3.MeshLambertMaterial({ map: new T3.CanvasTexture(c) })); p.position.set(X[k], 0.28 + H[k] / 2, 0.757); g.add(p);
    const m = driver(e.color, e.color2 || '#f2f2ee', k); m.position.set(X[k], 0.28 + H[k], 0.12); g.add(m); men.push(m);
  });
  const c = document.createElement('canvas'); c.width = 1024; c.height = 384; const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 1024, 384); gr.addColorStop(0, '#15171c'); gr.addColorStop(1, '#2a2e37'); x.fillStyle = gr; x.fillRect(0, 0, 1024, 384);
  for (let k = 0; k < 9; k++) { x.fillStyle = k % 2 ? '#c3101a' : '#a40d15'; x.beginPath(); x.moveTo(k * 130 - 90, 384); x.lineTo(k * 130 - 20, 384); x.lineTo(k * 130 + 60, 300); x.lineTo(k * 130 - 10, 300); x.fill(); }
  x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = 'italic 800 120px "Barlow Condensed",Arial,sans-serif'; x.fillText(title, 512, 150); x.font = '600 50px Barlow,Arial,sans-serif'; x.fillStyle = '#c9cdd3'; x.fillText(sub, 512, 232);
  const bd = new T3.Mesh(new T3.PlaneGeometry(8, 3), new T3.MeshLambertMaterial({ map: new T3.CanvasTexture(c), side: T3.DoubleSide })); bd.position.set(0, 2.9, -1.6); g.add(bd);
  for (const s of [-1, 1]) { const p = new T3.Mesh(new T3.BoxGeometry(0.12, 4.5, 0.12), dark); p.position.set(s * 4, 2.25, -1.66); g.add(p); } const rail = new T3.Mesh(new T3.BoxGeometry(8.2, 0.1, 0.12), red); rail.position.set(0, 4.45, -1.62); g.add(rail);
  // confetti
  const n = 420, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 2), cols = ['#e2b53a', '#c3101a', '#f4f4f1', '#1f5fd6', '#14b85a'].map((q) => new T3.Color(q));
  for (let k = 0; k < n; k++) { pos.set([(Math.random() - 0.5) * 9, 3 + Math.random() * 7, (Math.random() - 0.35) * 4.5], k * 3); cols[k % 5].toArray(col, k * 3); vel[k * 2] = 0.7 + Math.random() * 0.7; vel[k * 2 + 1] = Math.random() * 6.3; }
  const cg = new T3.BufferGeometry(); cg.setAttribute('position', new T3.BufferAttribute(pos, 3)); cg.setAttribute('color', new T3.BufferAttribute(col, 3)); const conf = new T3.Points(cg, new T3.PointsMaterial({ size: 0.075, vertexColors: true })); conf.frustumCulled = false; g.add(conf);
  g.userData = { men, conf, vel, t: 0 }; return g;
}
export function stepPodium(g, dt, camera) {
  const u = g.userData; u.t += dt; const t = u.t, p = u.conf.geometry.attributes.position;
  for (let k = 0; k < u.vel.length / 2; k++) { let y = p.getY(k) - u.vel[k * 2] * dt; if (y < 0.3) y += 8; p.setY(k, y); p.setX(k, p.getX(k) + Math.sin(t * 2.2 + u.vel[k * 2 + 1]) * 0.35 * dt); } p.needsUpdate = true;
  for (const m of u.men) { const k = m.userData.k, up = Math.min(1, Math.max(0, (t - 0.7 - k * 0.35) / 0.7)), e = up * up * (3 - 2 * up), w = Math.sin(t * 3.1 + k * 1.7); m.userData.arms[1].rotation.set(0, 0, e * (2.72 + 0.09 * w)); m.userData.arms[0].rotation.set(0, 0, -e * (k === 0 ? 2.5 + 0.16 * w : 0.5 + 0.12 * w)); m.position.y += (0.28 + [1.05, 0.72, 0.5][k] + (k === 0 && t > 1.6 ? Math.max(0, Math.sin(t * 5.2)) * 0.05 : 0) - m.position.y) * Math.min(1, dt * 14); m.rotation.y = 0.12 * Math.sin(t * 0.8 + k * 2); }
  const wide = camera.aspect < 1, a = -0.42 + t * 0.075, r = (wide ? 13.4 : 6.6) - Math.min(1.1, t * 0.16), q = V(Math.sin(a) * r, 1.95 + 0.05 * t, Math.cos(a) * r), look = V(0, 1.95, 0);
  g.updateMatrixWorld(); camera.up.set(0, 1, 0); camera.position.copy(g.localToWorld(q)); camera.lookAt(g.localToWorld(look)); const f = wide ? 52 : 46; if (camera.fov !== f || camera.near !== 0.5) { camera.fov = f; camera.near = 0.5; camera.updateProjectionMatrix(); }
}
