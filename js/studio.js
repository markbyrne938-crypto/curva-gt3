// The paint studio: colours, finish, pattern, race number, team name and stickers, on a car you can turn with a finger.
// A design is plain data: { c, c2, c3, liv, fin, num, name, st: [{ k, c, r, x, y, z, a }] }, kept with the settings.
import { makeCar, repaint, STICKERS, FINISHES, atlasSpot } from './car.js';
const T3 = window.THREE;
export const ART0 = { c3: '#111111', fin: 'gloss', num: 1, name: '', st: [] };
const HEX = /^#[0-9a-f]{6}$/i, clamp = (v, a, b) => Math.max(a, Math.min(b, +v || 0));
// whatever comes from a pasted code or an old save is brought back into range
export function cleanArt(a) {
  a = a && typeof a === 'object' ? a : {}; const kinds = STICKERS.map((s) => s[0]);
  return { c3: HEX.test(a.c3) ? a.c3 : ART0.c3, fin: FINISHES.some((f) => f[0] === a.fin) ? a.fin : 'gloss', num: Math.round(clamp(a.num, 1, 999)) || 1, name: String(a.name || '').replace(/[^\p{L}\p{N} .&'-]/gu, '').slice(0, 16),
    st: (Array.isArray(a.st) ? a.st : []).filter((s) => s && kinds.includes(s.k) && 'stf'.includes(s.r)).slice(0, 16).map((s) => ({ k: s.k, c: HEX.test(s.c) ? s.c : '#f4f4f1', r: s.r, x: clamp(s.x, 0, 1), y: clamp(s.y, 0, 1), z: clamp(s.z, 0.05, 1.5), a: clamp(s.a, -180, 180) })) };
}
export class Studio {
  // o: { renderer, el (the panel), get() -> { spec, color, color2, livery, art }, set(partial), liveries(), colors, slots { get, set }, done() }
  constructor(o) { this.o = o; this.on = false; this.tab = 'Colours'; this.sel = -1; this.yaw = -0.72; this.pitch = 0.2; this.dist = 1; this.spin = 0.35; this.ptr = new Map(); }
  open() {
    const o = this.o; this.on = true; this.build();
    o.el.hidden = false; const v = this.view = o.el.querySelector('.stView');
    const pos = (e) => [e.clientX, e.clientY];
    v.onpointerdown = (e) => { try { v.setPointerCapture(e.pointerId); } catch (_) {} this.ptr.set(e.pointerId, pos(e)); this.moved = 0; this.spin = 0; };
    v.onpointermove = (e) => { const p = this.ptr.get(e.pointerId); if (!p) return; const q = pos(e), dx = q[0] - p[0], dy = q[1] - p[1];
      if (this.ptr.size === 2) { const other = [...this.ptr].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(p[0] - other[0], p[1] - other[1]), b = Math.hypot(q[0] - other[0], q[1] - other[1]); if (a > 10) this.dist = clamp(this.dist * a / b, 0.55, 1.5); }
      else { this.yaw -= dx * 0.008; this.pitch = clamp(this.pitch + dy * 0.005, -0.02, 1.35); }
      this.moved += Math.abs(dx) + Math.abs(dy); this.ptr.set(e.pointerId, q); };
    v.onpointerup = v.onpointercancel = (e) => { const tap = e.type === 'pointerup' && this.ptr.size === 1 && this.moved < 8; this.ptr.delete(e.pointerId); if (tap) this.tapCar(e.clientX, e.clientY); };
    v.onwheel = (e) => { e.preventDefault(); this.dist = clamp(this.dist * (e.deltaY > 0 ? 1.08 : 0.93), 0.55, 1.5); };
    o.el.querySelector('.stBody').onclick = (e) => this.click(e); o.el.querySelector('.stTabs').onclick = (e) => { const b = e.target.closest('[data-tab]'); if (b) { this.tab = b.dataset.tab; this.render(); } };
    o.el.querySelector('.stBody').oninput = (e) => this.input(e);
    this.render();
  }
  build() {
    this.free(); const d = this.o.get(), sc = this.sc = new T3.Scene(); sc.background = new T3.Color('#15171b');
    sc.add(new T3.HemisphereLight('#ffffff', '#4a4f57', 0.85)); const l = new T3.DirectionalLight('#ffffff', 1.0); l.position.set(-4, 7, -5); sc.add(l); const l2 = new T3.DirectionalLight('#cfe0ff', 0.45); l2.position.set(5, 3, 6); sc.add(l2);
    const fl = new T3.Mesh(new T3.CircleGeometry(4.6, 64), new T3.MeshBasicMaterial({ color: '#22252b' })); fl.rotation.x = -Math.PI / 2; sc.add(fl);
    const rg = new T3.Mesh(new T3.RingGeometry(4.5, 4.6, 64), new T3.MeshBasicMaterial({ color: '#ffc400' })); rg.rotation.x = -Math.PI / 2; rg.position.y = 0.005; sc.add(rg);
    const sh = document.createElement('canvas'); sh.width = sh.height = 128; const x = sh.getContext('2d'), g = x.createRadialGradient(64, 64, 10, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.75)'); g.addColorStop(0.6, 'rgba(0,0,0,.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const bl = new T3.Mesh(new T3.PlaneGeometry(2.9, 6), new T3.MeshBasicMaterial({ map: new T3.CanvasTexture(sh), transparent: true, depthWrite: false })); bl.rotation.x = -Math.PI / 2; bl.position.y = 0.01; sc.add(bl);
    this.car = makeCar(d.color, d.art.num, '#111111', d.spec.look, this.livery(d)); sc.add(this.car);
    this.cam = new T3.PerspectiveCamera(30, 1, 0.1, 60);
  }
  livery(d) { return { style: d.livery, c2: d.color2, hero: true, art: d.art }; }
  paint() { const d = this.o.get(); repaint(this.car, d.color, d.art.num, d.spec.look, this.livery(d)); }
  free() { if (!this.sc) return; this.sc.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }); this.sc = null; this.car = null; }
  close() { this.on = false; this.ptr.clear(); this.free(); this.o.el.hidden = true; this.o.done(); }
  draw(dt) {
    const r = this.o.renderer, W = window.innerWidth, H = window.innerHeight, b = this.view.getBoundingClientRect();
    if (this.dirty) { this.dirty = false; this.paint(); }
    this.yaw += this.spin * dt; const w = Math.max(60, b.width), h = Math.max(60, b.height), asp = w / h, c = this.cam;
    c.aspect = W / H; const fit = Math.max(7.4, 8.6 / Math.max(0.5, asp)) * this.dist; c.fov = 2 * Math.atan(Math.tan(15 * Math.PI / 180) * H / h) * 180 / Math.PI;
    c.position.set(Math.sin(this.yaw) * Math.cos(this.pitch) * fit, 0.5 + Math.sin(this.pitch) * fit, -Math.cos(this.yaw) * Math.cos(this.pitch) * fit); c.position.y = Math.max(0.25, c.position.y); c.lookAt(0, 0.5, 0);
    c.setViewOffset(W, H, W / 2 - (b.left + w / 2), H / 2 - (b.top + h / 2), W, H); c.updateMatrixWorld(); r.render(this.sc, c);
  }
  // a tap on the car: the chosen sticker (or a new one) goes there
  tapCar(px, py) {
    if (this.tab !== 'Stickers') return; const W = window.innerWidth, H = window.innerHeight, rc = new T3.Raycaster(); rc.setFromCamera(new T3.Vector2(px / W * 2 - 1, 1 - py / H * 2), this.cam);
    const hit = rc.intersectObject(this.car, true).find((q) => q.object.material === this.car.userData.paint && q.uv && q.object.visible); if (!hit) return;
    const at = atlasSpot(hit.uv.x * 1024, (1 - hit.uv.y) * 1024); if (!at) return; const d = this.o.get(), st = d.art.st.slice();
    if (this.sel < 0 || !st[this.sel]) { if (st.length >= 16) return; st.push({ k: this.last || 'star', c: d.color2, r: at.r, x: at.x, y: at.y, z: 0.3, a: 0 }); this.sel = st.length - 1; } else st[this.sel] = Object.assign({}, st[this.sel], at);
    this.put({ st }); this.render();
  }
  put(a) { const d = this.o.get(); this.o.set({ art: cleanArt(Object.assign({}, d.art, a)) }); this.dirty = true; }
  click(e) {
    const b = e.target.closest('button'); if (!b) return; const d = this.o.get(), v = b.dataset.v, st = d.art.st.slice();
    switch (b.dataset.a) {
      case 'c1': this.o.set({ color: v }); break; case 'c2': this.o.set({ color2: v }); break; case 'c3': this.put({ c3: v }); break;
      case 'fin': this.put({ fin: v }); break; case 'liv': this.o.set({ livery: v }); break;
      case 'pick': this.sel = +v === this.sel ? -1 : +v; break;
      case 'add': if (st.length < 16) { this.last = v; st.push({ k: v, c: d.color2, r: 's', x: 0.42, y: 0.55, z: 0.3, a: 0 }); this.sel = st.length - 1; this.put({ st }); this.yaw = -1.2; } break;
      case 'sc': st[this.sel] = Object.assign({}, st[this.sel], { c: v }); this.put({ st }); break;
      case 'place': st[this.sel] = Object.assign({}, st[this.sel], { r: v, x: v === 't' ? 0.3 : 0.5, y: 0.5 }); this.put({ st }); this.yaw = v === 'f' ? 0 : v === 't' ? -0.4 : -1.4; this.pitch = v === 't' ? 0.95 : 0.15; break;
      case 'copy': if (st.length < 16) { st.push(Object.assign({}, st[this.sel], { x: Math.min(1, st[this.sel].x + 0.08) })); this.sel = st.length - 1; this.put({ st }); } break;
      case 'del': st.splice(this.sel, 1); this.sel = -1; this.put({ st }); break;
      case 'save': { const s = this.o.slots.get(); s[+v] = { c: d.color, c2: d.color2, liv: d.livery, art: d.art }; this.o.slots.set(s); this.say = 'Design saved.'; break; }
      case 'load': { const s = this.o.slots.get()[+v]; if (s) { this.use(s); this.say = 'Design loaded.'; } break; }
      case 'code': { this.code = this.encode(d); this.say = ''; this.render(); const t = this.o.el.querySelector('#stOut'); t.focus(); t.select(); (navigator.clipboard ? navigator.clipboard.writeText(this.code) : Promise.reject()).then(() => { this.note('Copied. Send it to a friend.'); }, () => this.note('Select the code and copy it.')); return; }
      case 'paste': { const q = this.decode(this.o.el.querySelector('#stIn').value); if (q) { this.use(q); this.say = 'Design loaded.'; } else this.say = 'That is not a complete design code. Copy all of it and try again.'; break; }
      case 'plain': this.o.set({ livery: 'plain', art: cleanArt({ num: d.art.num }) }); this.sel = -1; break;
      default: return;
    }
    this.dirty = true; this.render();
  }
  use(s) { const ok = this.o.liveries().some(([k]) => k === s.liv); this.o.set({ color: HEX.test(s.c) ? s.c : '#d0021b', color2: HEX.test(s.c2) ? s.c2 : '#f2f2ee', livery: ok ? s.liv : 'plain', art: cleanArt(s.art) }); this.sel = -1; this.dirty = true; }
  encode(d) { return 'CGL1-' + btoa(unescape(encodeURIComponent(JSON.stringify({ c: d.color, c2: d.color2, liv: d.livery, art: d.art })))); }
  decode(t) { try { t = String(t).replace(/\s/g, ''); if (!t.startsWith('CGL1-')) return null; const o = JSON.parse(decodeURIComponent(escape(atob(t.slice(5))))); return o && typeof o === 'object' ? o : null; } catch (_) { return null; } }
  note(t) { const n = this.o.el.querySelector('.stNote'); if (n) n.textContent = t; }
  input(e) {
    const t = e.target, d = this.o.get(), f = t.dataset.i; if (!f) return;
    if (f === 'c1') { this.o.set({ color: t.value }); this.dirty = true; } else if (f === 'c2') { this.o.set({ color2: t.value }); this.dirty = true; } else if (f === 'c3') this.put({ c3: t.value });
    else if (f === 'num') { const n = parseInt(t.value, 10); if (n >= 1 && n <= 999) this.put({ num: n }); } else if (f === 'name') this.put({ name: t.value });
    else { const st = d.art.st.slice(); if (!st[this.sel]) return; st[this.sel] = Object.assign({}, st[this.sel], { [f]: f === 'c' ? t.value : +t.value }); this.put({ st }); }
  }
  render() {
    const d = this.o.get(), A = d.art, el = this.o.el, TABS = ['Colours', 'Pattern', 'Number', 'Stickers', 'Designs'], esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    el.querySelector('.stTabs').innerHTML = TABS.map((k) => `<button role="tab" data-tab="${k}" aria-selected="${k === this.tab}">${k}</button>`).join('');
    const sw = (a, cur, i, label) => `<div class="set"><span class="lab">${label}</span><div class="seg">${this.o.colors.map((c) => `<button class="sw" data-a="${a}" data-v="${c}" aria-pressed="${cur.toLowerCase() === c}" aria-label="${label} ${c}" style="background:${c}"></button>`).join('')}<label class="own" style="background:${cur}"><input type="color" data-i="${i}" value="${cur}" aria-label="${label}: any colour"><span>Any</span></label></div></div>`;
    const seg = (a, list, cur) => `<div class="seg">${list.map(([v, t]) => `<button data-a="${a}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
    const rng = (i, label, a, b, s, v) => `<div class="set"><label for="st_${i}">${label}</label><input id="st_${i}" data-i="${i}" type="range" min="${a}" max="${b}" step="${s}" value="${v}"></div>`;
    let h = '';
    if (this.tab === 'Colours') h = sw('c1', d.color, 'c1', 'Main colour') + sw('c2', d.color2, 'c2', 'Second colour') + sw('c3', A.c3, 'c3', 'Trim colour') + `<div class="set"><span class="lab">Finish</span>${seg('fin', FINISHES, A.fin)}</div>`;
    if (this.tab === 'Pattern') h = seg('liv', this.o.liveries(), d.livery) + '<p class="hint">More patterns come with reputation in the career.</p>';
    if (this.tab === 'Number') h = `<div class="set"><label for="stNum">Race number</label><input id="stNum" class="txt" data-i="num" type="number" inputmode="numeric" min="1" max="999" value="${A.num}"></div><div class="set"><label for="stName">Team name</label><input id="stName" class="txt" data-i="name" type="text" maxlength="16" autocomplete="off" placeholder="On the windscreen and sills" value="${esc(A.name)}"></div>`;
    if (this.tab === 'Stickers') {
      const s = A.st[this.sel];
      h = `<div class="seg stk">${STICKERS.map(([k, l]) => `<button data-a="add" data-v="${k}" ${A.st.length >= 16 ? 'disabled' : ''}>+ ${l}</button>`).join('')}</div>`;
      if (A.st.length) h += `<div class="seg stk" style="margin-top:10px">${A.st.map((q, k) => `<button data-a="pick" data-v="${k}" aria-pressed="${k === this.sel}"><i class="dot" style="background:${q.c}"></i>${(STICKERS.find((z) => z[0] === q.k) || [])[1]} ${k + 1}</button>`).join('')}</div>`;
      if (s) h += `<div class="set"><span class="lab">Place</span>${seg('place', [['s', 'Both sides'], ['t', 'Bonnet, roof'], ['f', 'Front']], s.r)}</div>` + sw('sc', s.c, 'c', 'Sticker colour') + rng('x', s.r === 'f' ? 'Across' : 'Front to back', 0, 1, 0.005, s.x) + rng('y', s.r === 't' ? 'Across' : 'Down', 0, 1, 0.005, s.y) + rng('z', 'Size', 0.05, 1.5, 0.01, s.z) + rng('a', 'Turn', -180, 180, 1, s.a) + `<div class="seg"><button data-a="copy">Copy</button><button data-a="del">Remove</button></div>`;
      h += `<p class="hint">${s ? 'Or tap the car to put this sticker there.' : 'Choose a shape, or tap the car to place one there.'} Up to 16.</p>`;
    }
    if (this.tab === 'Designs') { const S = this.o.slots.get(); h = [0, 1, 2, 3, 4, 5].map((k) => { const s = S[k]; return `<div class="row2"><div><b>${s ? `<i class="dot" style="background:${s.c}"></i><i class="dot" style="background:${s.c2}"></i>` : ''}Design ${k + 1}</b><span>${s ? 'Number ' + ((s.art || {}).num || 1) : 'Empty'}</span></div><div>${s ? `<button class="btn" data-a="load" data-v="${k}">Use</button> ` : ''}<button class="btn" data-a="save" data-v="${k}">Save here</button></div></div>`; }).join('')
      + `<div class="cardfoot" style="justify-content:flex-start"><button class="btn" data-a="code">Copy as a code</button><button class="btn" data-a="plain">Start from plain</button></div>${this.code ? `<textarea id="stOut" class="txt" readonly rows="2" aria-label="Design code">${this.code}</textarea>` : ''}<label class="hint" for="stIn" style="display:block;margin-top:8px">Paste a design code</label><textarea id="stIn" class="txt" rows="2" placeholder="CGL1-…" spellcheck="false" autocomplete="off"></textarea><div class="cardfoot" style="justify-content:flex-start"><button class="btn" data-a="paste">Load it</button></div>`; }
    const box = el.querySelector('.stBody'), top = box.dataset.t === this.tab ? box.scrollTop : 0; box.dataset.t = this.tab; box.innerHTML = h; box.scrollTop = top; this.note(this.say || ''); this.say = '';
  }
}
