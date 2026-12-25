// Screen effects, drawn over the finished picture: glow round bright things, sun glare with a soft flare, blur
// at the edges that grows with speed, and a slight darkening of the corners. The picture itself is drawn as
// before (with its edge smoothing); these work on a copy of it, and are the first thing dropped on a slow phone.
const T3 = window.THREE;
const VS = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
export class Post {
  dispose() { for (const k of ['copy', 'a', 'b']) if (this[k]) this[k].dispose(); this.quad.geometry.dispose(); this.w = 0; }
  constructor(renderer) {
    this.r = renderer; this.on = true; this.w = this.h = 0; this.scene = new T3.Scene(); this.cam = new T3.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new T3.Mesh(new T3.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const mk = (fs, un, extra = {}) => new T3.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: un, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.bright = mk(`varying vec2 u; uniform sampler2D t; uniform vec2 px; void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0); c += texture2D(t, u + o * px * 1.5).rgb; } c *= 0.25; float l = max(c.r, max(c.g, c.b)), m = min(c.r, min(c.g, c.b)); gl_FragColor = vec4(c * (smoothstep(0.93, 1.0, m) * 0.28 + smoothstep(0.9, 1.0, l) * 0.12 + smoothstep(0.55, 0.95, l - m) * 0.22 * step(0.8, l)), 1.0); }`, { t: { value: null }, px: { value: new T3.Vector2() } });
    this.blur = mk('varying vec2 u; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c = texture2D(t, u).rgb * 0.227; c += (texture2D(t, u + d * 1.385).rgb + texture2D(t, u - d * 1.385).rgb) * 0.316; c += (texture2D(t, u + d * 3.231).rgb + texture2D(t, u - d * 3.231).rgb) * 0.0703; gl_FragColor = vec4(c, 1.0); }', { t: { value: null }, d: { value: new T3.Vector2() } });
    this.final = mk(`varying vec2 u; uniform sampler2D t, g; uniform vec2 focus, car, carR; uniform float sp, asp, bloom, vig; uniform vec3 sun, sunC;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 d = u - focus; float r = length(d * vec2(asp, 1.0)); float k = sp * smoothstep(0.24, 0.95, r);
        vec2 q = (u - car) / carR; k *= smoothstep(0.8, 1.35, length(q)); // the car itself stays sharp
        vec3 c = texture2D(t, u).rgb; float seen = smoothstep(0.80, 0.97, dot(texture2D(t, clamp(sun.xy, 0.01, 0.99)).rgb, vec3(0.333)));
        if (k > 0.002) { float j = h(gl_FragCoord.xy) - 0.5; vec3 s = c; for (int i = 1; i < 6; i++) s += texture2D(t, u - d * k * (float(i) + j) * 0.2).rgb; c = s / 6.0; }
        c += texture2D(g, u).rgb * bloom;
        if (sun.z > 0.0) { vec2 e = (u - sun.xy) * vec2(asp, 1.0); float l = length(e); c += sunC * sun.z * seen * (0.34 * exp(-l * 5.5) + 0.10 * exp(-l * 1.6));
          vec2 m = vec2(0.5) + (vec2(0.5) - sun.xy) * 0.55; float f = length((u - m) * vec2(asp, 1.0)); c += sunC * sun.z * seen * 0.05 * (smoothstep(0.075, 0.06, f) + 0.7 * smoothstep(0.03, 0.02, length((u - (vec2(0.5) + (vec2(0.5) - sun.xy) * 1.1)) * vec2(asp, 1.0)))); }
        vec2 v = u - 0.5; c *= 1.0 - vig * smoothstep(0.18, 0.62, dot(v, v) * 1.35);
        gl_FragColor = vec4(c, 1.0); }`, { t: { value: null }, g: { value: null }, focus: { value: new T3.Vector2(0.5, 0.55) }, car: { value: new T3.Vector2(0.5, 0.3) }, carR: { value: new T3.Vector2(0.1, 0.2) }, sp: { value: 0 }, asp: { value: 1 }, bloom: { value: 0.9 }, vig: { value: 0.3 }, sun: { value: new T3.Vector3() }, sunC: { value: new T3.Color('#fff2d8') } });
    this.v = new T3.Vector3(); this.v2 = new T3.Vector2(); this.vis = 0;
  }
  size(w, h) {
    this.w = w; this.h = h; for (const k of ['copy', 'a', 'b']) if (this[k]) this[k].dispose();
    const im = { width: w, height: h, data: null }; this.copy = new T3.DataTexture(null, w, h, T3.RGBFormat); this.copy.minFilter = this.copy.magFilter = T3.LinearFilter; this.copy.generateMipmaps = false; this.copy.image = im; this.copy.needsUpdate = true;
    const o = { depthBuffer: false, stencilBuffer: false }; const bw = Math.max(8, w >> 2), bh = Math.max(8, h >> 2); this.a = new T3.WebGLRenderTarget(bw, bh, o); this.b = new T3.WebGLRenderTarget(bw, bh, o);
  }
  pass(m, to) { this.quad.material = m; this.r.setRenderTarget(to); this.r.render(this.scene, this.cam); }
  // o: { speed 0..1, camera, sunDir, sunI (0 when hidden or dull), car: {x,y,rx,ry} | null, focusY }
  draw(o) {
    const r = this.r, s = r.getDrawingBufferSize(this.v2), w = s.x, h = s.y; if (w !== this.w || h !== this.h) this.size(w, h);
    r.copyFramebufferToTexture(new T3.Vector2(0, 0), this.copy);
    const au = r.shadowMap.autoUpdate, ac = r.autoClear; r.shadowMap.autoUpdate = false; r.autoClear = false;
    this.bright.uniforms.t.value = this.copy; this.bright.uniforms.px.value.set(1 / w, 1 / h); this.pass(this.bright, this.a);
    const bl = this.blur.uniforms; for (const k of [1, 2.2]) { bl.t.value = this.a.texture; bl.d.value.set(k / this.a.width, 0); this.pass(this.blur, this.b); bl.t.value = this.b.texture; bl.d.value.set(0, k / this.a.height); this.pass(this.blur, this.a); }
    const f = this.final.uniforms; f.t.value = this.copy; f.g.value = this.a.texture; f.asp.value = w / h; f.sp.value = o.speed; f.focus.value.set(0.5, o.focusY || 0.56);
    if (o.car) { f.car.value.set(o.car.x, o.car.y); f.carR.value.set(o.car.rx, o.car.ry); } else f.carR.value.set(1e-4, 1e-4);
    const p = this.v.copy(o.sunDir).multiplyScalar(2000).add(o.camera.position).project(o.camera), front = p.z < 1 && Math.abs(p.x) < 1.3 && Math.abs(p.y) < 1.3; this.vis += ((front ? o.sunI : 0) - this.vis) * 0.12;
    f.sun.value.set(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5, this.vis > 0.01 && front ? this.vis : 0);
    this.pass(this.final, null); r.autoClear = ac; r.shadowMap.autoUpdate = au;
  }
}
