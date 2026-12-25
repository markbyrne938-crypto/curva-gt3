// Car and circuit sound. Engines come from the cylinder-by-cylinder model in engine-dsp.js (run in an
// AudioWorklet, or on the main thread where worklets are unavailable): the player's car and the three
// nearest rivals, with distance, air absorption, stereo position and Doppler shift. Around them: tyre
// noise driven by how hard each tyre is working (scrub, squeal, lock-up, wheelspin), rolling noise,
// kerb rumble at the rib frequency, grass and gravel, wind, gear-change clunks, crowd near the
// grandstands, and reflections from walls, stands and bridges.
import { EngineVoice } from './engine-dsp.js';
import { Music } from './music.js';

const C = 343; // speed of sound, m/s

export class CarAudio {
  constructor() { this.ctx = null; this.enabled = true; this.engine = null; this.lastGear = 0; this.kerbOn = false; this.vol = { master: 1, eng: 1, fx: 1, music: 0.5 }; this.musicOn = false; }

  start() { this.want = true; this.open(); this.game(true); }
  open() {
    if (this.ctx) { this.wake(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC({ latencyHint: 'interactive' });
    ctx.addEventListener('statechange', () => this.onState());
    const master = this.master = ctx.createGain(); master.gain.value = this.enabled ? 0.9 * this.vol.master : 0; master.connect(ctx.destination);
    const gameG = this.gameG = ctx.createGain(); gameG.gain.value = this.want ? 1 : 0; gameG.connect(master);
    const musG = this.musG = ctx.createGain(); musG.gain.value = this.vol.music * 1.9; musG.connect(master);
    const comp = this.comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.15;
    comp.connect(gameG);
    // reflections: a short room (stands, walls) and a slap-back echo off the nearest wall
    const rev = this.rev = ctx.createConvolver(); rev.buffer = this.impulse(1.7, 2.6);
    const revSend = this.revSend = ctx.createGain(); revSend.gain.value = 0.05;
    revSend.connect(rev); rev.connect(comp);
    const slap = this.slap = ctx.createDelay(0.3); slap.delayTime.value = 0.05;
    const slapG = this.slapG = ctx.createGain(); slapG.gain.value = 0;
    const slapF = ctx.createBiquadFilter(); slapF.type = 'lowpass'; slapF.frequency.value = 3500;
    // one echo per side of the road, so walls and stands pass on the side they are on
    const pan = (v) => { if (!ctx.createStereoPanner) return ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = v; return p; };
    const slapR = this.slapR = ctx.createDelay(0.3), slapGR = this.slapGR = ctx.createGain(), slapFR = ctx.createBiquadFilter(); slapFR.type = 'lowpass'; slapFR.frequency.value = 3500; slapGR.gain.value = 0;
    const pl = pan(-0.8), pr = pan(0.8);
    slap.connect(slapF); slapF.connect(slapG); slapG.connect(pl); pl.connect(comp); slapR.connect(slapFR); slapFR.connect(slapGR); slapGR.connect(pr); pr.connect(comp);
    // buses
    const engBus = this.engBus = ctx.createGain(); engBus.gain.value = 0.85 * this.vol.eng;
    // from the driver's seat the bulkhead dulls the exhaust and the body drones
    const cab = this.cab = ctx.createBiquadFilter(); cab.type = 'lowpass'; cab.frequency.value = 18000; cab.Q.value = 0.4; const drone = this.drone = ctx.createBiquadFilter(); drone.type = 'peaking'; drone.frequency.value = 145; drone.Q.value = 1.1; drone.gain.value = 0;
    engBus.connect(cab); cab.connect(drone); drone.connect(comp); engBus.connect(revSend); engBus.connect(slap); engBus.connect(slapR);
    const fxBus = this.fxBus = ctx.createGain(); fxBus.gain.value = this.vol.fx; fxBus.connect(comp); fxBus.connect(revSend);

    // noise
    const len = ctx.sampleRate * 2, buf = this.buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const noise = () => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 1.9); return s; };
    const band = (type, f, q, dest = fxBus) => { const n = noise(), fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = ctx.createGain(); g.gain.value = 0; n.connect(fl); fl.connect(g); g.connect(dest); return { g, fl }; };

    // tyres: rolling hum, scrub (sliding near the limit), squeal (two narrow resonances with a flutter), lock-up
    this.roll = band('lowpass', 260, 0.7);
    this.scrub = band('bandpass', 520, 0.8);
    this.sing = band('bandpass', 340, 5); // narrow, rises in pitch as the tyres near their limit
    const sq = this.squeal = { g: ctx.createGain(), f1: ctx.createBiquadFilter(), f2: ctx.createBiquadFilter(), am: ctx.createGain() };
    sq.g.gain.value = 0; sq.f1.type = sq.f2.type = 'bandpass'; sq.f1.Q.value = 14; sq.f2.Q.value = 11; sq.f1.frequency.value = 980; sq.f2.frequency.value = 1580;
    { const n = noise(); n.connect(sq.f1); n.connect(sq.f2); const pre = ctx.createGain(); pre.gain.value = 0.7; sq.f1.connect(pre); sq.f2.connect(pre); pre.connect(sq.g); sq.g.connect(fxBus);
      const lfo = ctx.createOscillator(); lfo.frequency.value = 19; const dep = ctx.createGain(); dep.gain.value = 0; lfo.connect(dep); dep.connect(sq.g.gain); lfo.start(); sq.dep = dep; sq.lfo = lfo; }
    this.lockS = band('bandpass', 2100, 5);
    // surfaces
    const kb = this.kerb = { o: ctx.createOscillator(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    kb.o.type = 'square'; kb.o.frequency.value = 60; kb.f.type = 'lowpass'; kb.f.frequency.value = 320; kb.g.gain.value = 0;
    kb.o.connect(kb.f); kb.f.connect(kb.g); kb.g.connect(fxBus); kb.o.start();
    // a flat-spotted tyre thumps once a turn
    const ft = this.flatS = { o: ctx.createOscillator(), f: ctx.createBiquadFilter(), g: ctx.createGain() };
    ft.o.type = 'sawtooth'; ft.o.frequency.value = 10; ft.f.type = 'lowpass'; ft.f.frequency.value = 170; ft.g.gain.value = 0; ft.o.connect(ft.f); ft.f.connect(ft.g); ft.g.connect(fxBus); ft.o.start();
    this.grass = band('lowpass', 170, 0.9);
    this.gravel = band('bandpass', 2700, 0.7);
    this.gravelLo = band('lowpass', 380, 0.8);
    // wind: low buffeting and a high hiss
    this.windLo = band('lowpass', 320, 0.5);
    this.windHi = band('bandpass', 1900, 0.6);
    // crowd: two broad bands with a slow swell
    this.crowd = band('bandpass', 900, 0.5); this.crowdHi = band('bandpass', 2300, 0.9);
    this.crowdPhase = 0;
    // rain: a broad wash and close drops on the bodywork; tyres hiss through the water
    this.rainW = band('highpass', 2400, 0.4); this.rainB = band('bandpass', 700, 0.5);
    this.hiss = band('bandpass', 3200, 0.7);

    // cars going by: tyre roar and displaced air of the two nearest, on their own side
    this.pass = [0, 1].map(() => { const b = band('bandpass', 700, 0.45); b.g.disconnect(); const p = pan(0); b.g.connect(p); p.connect(fxBus); b.p = p; return b; });
    // metal along a barrier or another car
    this.scrape = band('bandpass', 1700, 1.6); this.scrapeLo = band('bandpass', 420, 2.2);

    this.music = new Music(ctx, musG, buf); if (this.musicOn) this.music.play(true);

    // engines
    this.voices = [{}, {}, {}, {}];
    const useWorklet = ctx.audioWorklet && typeof AudioWorkletNode !== 'undefined';
    const fallback = () => {
      // main-thread rendering (older browsers): player engine only
      const v = new EngineVoice(ctx.sampleRate, 11, true);
      const sp = ctx.createScriptProcessor(1024, 0, 2);
      sp.onaudioprocess = (e) => { const L = e.outputBuffer.getChannelData(0), R = e.outputBuffer.getChannelData(1); L.fill(0); R.fill(0); v.process(L, R, L.length); };
      sp.connect(engBus);
      this.engine = { post: (msg) => { if (msg.v[0]) v.set(msg.v[0]); } };
    };
    if (useWorklet) {
      ctx.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url).href).then(() => {
        const node = new AudioWorkletNode(ctx, 'engine-v8', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
        node.connect(engBus);
        this.engine = { post: (msg) => node.port.postMessage(msg) };
      }).catch(fallback);
    } else fallback();
  }

  impulse(sec, decay) {
    const ctx = this.ctx, n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay) * (i < ctx.sampleRate * 0.012 ? i / (ctx.sampleRate * 0.012) : 1); }
    return b;
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.setTargetAtTime(on ? 0.9 * this.vol.master : 0, this.ctx.currentTime, 0.05);
  }
  setVolumes(v) { // 0..1 each: master, eng, fx, music
    Object.assign(this.vol, v); if (!this.ctx) return; const t = this.ctx.currentTime, s = (p, x) => p.setTargetAtTime(x, t, 0.05);
    s(this.engBus.gain, 0.85 * this.vol.eng); s(this.fxBus.gain, this.vol.fx); s(this.musG.gain, this.vol.music * 1.9); this.setEnabled(this.enabled);
  }
  // music in the menus: keeps the sound system running while the cars are silent
  setMusic(on) { on = on && this.enabled && this.vol.music > 0 && this.vol.master > 0; if (on === this.musicOn) return; this.musicOn = on; if (on) { this.open(); this.wake(); } if (this.music) this.music.play(on); if (!on && !this.want) this.suspend(); }
  game(on) { if (this.gameG) this.gameG.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.04); if (!on && this.engine) this.engine.post({ v: [0, 1, 2, 3].map(() => ({ gain: 0 })) }); }
  hush(h) { this.hid = h; const c = this.ctx; if (!c) return; if (h) { if (c.state === 'running') c.suspend().catch(() => {}); } else this.wake(); }

  suspend() { this.want = false; this.game(false); if (!this.musicOn && this.ctx && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }
  resume() { this.want = true; this.open(); this.game(true); this.wake(); }
  // A notification, call or alarm can take the sound away ('interrupted' on iPhones, 'suspended' elsewhere).
  // Ask for it back when it goes, once a second while driving, and at every touch.
  wake() { const c = this.ctx; if (c && (this.want || this.musicOn) && !this.hid && c.state !== 'running' && c.state !== 'closed') { this.asked = performance.now(); try { const p = c.resume(); if (p && p.catch) p.catch(() => {}); } catch (_) {} } }
  onState() {
    const c = this.ctx; if (!this.want && !this.musicOn) return; if (this.hid) return;
    if (c.state !== 'running') { this.cut = true; this.wake(); return; }
    if (this.cut) { // come back with a short fade instead of a bang
      this.cut = false; const g = this.master.gain, t = c.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.setTargetAtTime(this.enabled ? 0.9 * this.vol.master : 0, t + 0.05, 0.15);
    }
  }

  // a short filtered burst: impacts, gear-change clunks, sausage-kerb hits
  burst(level, freq, dur, tone = 0) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.buf;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
    const g = ctx.createGain(); g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(f); f.connect(g); g.connect(this.fxBus); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
    if (tone) {
      const o = ctx.createOscillator(); o.frequency.setValueAtTime(tone, t); o.frequency.exponentialRampToValueAtTime(tone * 0.6, t + dur);
      const og = ctx.createGain(); og.gain.setValueAtTime(level * 0.8, t); og.gain.exponentialRampToValueAtTime(0.0005, t + dur);
      o.connect(og); og.connect(this.fxBus); o.start(t); o.stop(t + dur + 0.05);
    }
  }
  rub() { this.scr = 1; }
  impact(strength) { if (strength >= 1) this.burst(Math.min(1.2, 0.2 + strength / 14), 300 + strength * 45, 0.45, 55); }

  // replay: the four cars nearest the microphone. list: [{ kind, rpm, load, dist, pan, closing, v }]; quiet: paused
  replay(list, env, quiet) {
    if (!this.ctx) return; if (this.ctx.state !== 'running') { if (performance.now() - (this.asked || 0) > 1000) this.wake(); return; }
    const t = this.ctx.currentTime, set = (p, v, k = 0.05) => p.setTargetAtTime(v, t, k), msg = { v: [] }, q = quiet ? 0 : 1;
    for (let k = 0; k < 4; k++) { const r = list[k]; if (!r) { msg.v.push({ gain: 0 }); continue; } const att = 1 / (1 + r.dist / (env.on ? 7 : 16)); // (a television microphone sits by the camera)
      msg.v.push({ kind: r.kind || 'v8', rpm: r.rpm * (C / Math.max(200, C - r.closing)), load: r.load, gain: 0.62 * q * att, pan: r.pan, lp: Math.max(500, 16000 / (1 + r.dist / 40)), cut: 0, shift: 0, blip: 0, crackle: 1, whine: 0 }); }
    if (this.engine) this.engine.post(msg);
    for (let k = 0; k < 2; k++) { const r = list[k], b = this.pass[k], near = r ? Math.pow(Math.max(0, 1 - r.dist / 60), 2) : 0; set(b.g.gain, r ? q * near * Math.min(1, r.v / 60) * 0.4 : 0); if (r) { set(b.fl.frequency, 480 + 260 * Math.max(-1, Math.min(1, r.closing / 60)) + near * 500); if (b.p.pan) set(b.p.pan, r.pan); } }
    for (const b of [this.roll, this.scrub, this.sing, this.lockS, this.grass, this.gravel, this.gravelLo, this.windLo, this.windHi, this.hiss, this.scrape, this.scrapeLo]) set(b.g.gain, 0);
    for (const b of [this.squeal, this.kerb, this.flatS]) set(b.g.gain, 0); set(this.squeal.dep.gain, 0);
    set(this.rainW.g.gain, q * (env.rain || 0) * 0.09); set(this.rainB.g.gain, q * (env.rain || 0) * 0.05); set(this.crowd.g.gain, q * (0.02 + 0.2 * (env.crowd || 0)), 0.3); set(this.crowdHi.g.gain, q * (0.006 + 0.06 * (env.crowd || 0)), 0.3);
    set(this.revSend.gain, 0.10); set(this.slapG.gain, 0); set(this.slapGR.gain, 0); set(this.cab.frequency, 18000); set(this.drone.gain, 0);
  }

  // car: the player's Car; inp: controls; env: { rivals: [{dist, pan, rpm, load, closing}], wall, bridge, crowd }
  update(car, inp, env, time, dt) {
    if (!this.ctx) return;
    // while the sound is cut off its clock stands still: queueing changes would replay them all at once later
    if (this.ctx.state !== 'running') { if (performance.now() - (this.asked || 0) > 1000) this.wake(); return; }
    const t = this.ctx.currentTime, set = (p, v, k = 0.03) => p.setTargetAtTime(v, t, k);
    const v = car.speed, P = car.P;
    // --- engines
    if (this.engine) {
      const ratio = car.ratio ? Math.abs(car.ratio()) : 3;
      const thr = car.reverse ? inp.brake : inp.throttle;
      const msg = { v: [{ kind: car.P.snd || 'v8', rpm: car.rpm, load: car.tcOn ? thr * 0.55 : thr, gain: 0.55, pan: 0, lp: 16000, cut: car.onLimiter ? 1 : 0, shift: car.shiftT > 0 && car.gear >= this.lastGear ? 1 : 0, blip: car.gear < this.lastGear && car.gear > 0 && v > 6 ? 1 : 0,
        whineHz: car.rpm / 60 * 34 / Math.max(0.8, ratio), whine: Math.min(1, v / 25) }] };
      const R = env.rivals || [];
      for (let k = 0; k < 3; k++) {
        const r = R[k];
        if (!r) { msg.v.push({ gain: 0 }); continue; }
        const att = 1 / (1 + r.dist / 7);
        msg.v.push({ kind: r.kind || 'v8', rpm: r.rpm * (C / Math.max(200, C - r.closing)), load: r.load, gain: 0.5 * att * (r.ahead > 0 ? 1 : 0.72), pan: r.pan, lp: Math.max(500, 16000 / (1 + r.dist / 12)) * (r.ahead > 0 ? 1 : 0.5), cut: 0, shift: 0, crackle: 1 });
      }
      this.engine.post(msg);
    }
    if (car.gear !== this.lastGear) { if (this.lastGear !== 0 && v > 3) this.burst(0.12, 180, 0.09, 70); this.lastGear = car.gear; }
    // --- tyres: how hard each one works (friction used) and how fast it slides
    const use = car.wUse || [0, 0, 0, 0], sl = car.wSlide || [0, 0, 0, 0];
    let sq = 0, scrub = 0, lim = 0;
    for (let k = 0; k < 4; k++) {
      const u = Math.max(0, (use[k] - 0.86) / 0.14);
      sq += Math.min(1, u * u) * Math.min(1, sl[k] / 6000) * 0.25;
      scrub += Math.min(1, sl[k] / 9000) * 0.25;
      if (use[k] > lim) lim = use[k];
    }
    for (let k = 0; k < 2; k++) {
      const r = (env.rivals || [])[k], b = this.pass[k], near = r ? Math.pow(Math.max(0, 1 - r.dist / 38), 2) : 0;
      set(b.g.gain, r ? near * Math.min(1, (r.v || 0) / 60) * 0.34 : 0, 0.04); if (r) { set(b.fl.frequency, 480 + 520 * Math.max(-0.6, Math.min(1, r.closing / 25)) * 0.5 + near * 500, 0.05); if (b.p.pan) set(b.p.pan, r.pan, 0.04); }
    }
    this.scr = Math.max(0, (this.scr || 0) - dt * 5); set(this.scrape.g.gain, this.scr * 0.5 * Math.min(1, v / 15), 0.02); set(this.scrapeLo.g.gain, this.scr * 0.6 * Math.min(1, v / 15), 0.02);
    set(this.cab.frequency, env.cockpit ? 4200 : 18000, 0.1); set(this.drone.gain, env.cockpit ? 5 : 0, 0.1);
    const onRoad = car.surfF === 'asphalt' || car.surfF === 'kerb' || car.surfF === 'tarmac';
    const moving = Math.min(1, v / 6);
    set(this.roll.g.gain, Math.min(0.2, v / 80 * 0.2) * (onRoad ? 1 : 0.4));
    set(this.scrub.g.gain, onRoad ? scrub * 0.22 * moving : 0);
    const edge = Math.max(0, Math.min(1, (lim - 0.72) / 0.26));
    set(this.sing.g.gain, onRoad && v > 12 ? edge * edge * 0.16 * (1 - Math.min(1, (car.wetHere || 0) * 4)) : 0, 0.06);
    set(this.sing.fl.frequency, 300 + 260 * edge, 0.08);
    const wetT = car.wetHere || 0, dryK = 1 - Math.min(1, wetT * 4); // a wet tyre slides quietly
    const sqL = onRoad ? dryK * Math.min(0.32, sq * 0.42 + (car.spin ? 0.18 : 0)) * moving : 0;
    set(this.squeal.g.gain, sqL, 0.04); set(this.squeal.dep.gain, sqL * 0.45, 0.04);
    if (Math.random() < 0.3) {
      const base = (car.spin ? 820 : 960) + Math.min(260, v * 2.5);
      set(this.squeal.f1.frequency, base * (0.97 + Math.random() * 0.06), 0.06);
      set(this.squeal.f2.frequency, base * 1.62 * (0.97 + Math.random() * 0.06), 0.06);
      this.squeal.lfo.frequency.setTargetAtTime(14 + Math.random() * 16, t, 0.1);
    }
    set(this.lockS.g.gain, onRoad && car.lock >= 1 ? 0.22 * moving : 0, 0.02);
    { const fl = car.flat ? Math.max(...car.flat) : 0; set(this.flatS.g.gain, onRoad && v > 5 && fl > 0.06 ? Math.min(0.34, fl * 0.5) : 0, 0.05); set(this.flatS.o.frequency, Math.max(2, v / 2.13), 0.03); }
    // --- surfaces
    const kerb = car.surfF === 'kerb' || car.surfR === 'kerb';
    set(this.kerb.g.gain, kerb && v > 2 ? Math.min(0.5, 0.18 + v / 120) : 0, 0.015);
    set(this.kerb.o.frequency, Math.max(8, v / 0.5), 0.02); // ribs every half metre
    if (kerb && !this.kerbOn && v > 8) this.burst(0.3, 220, 0.12, 60);
    this.kerbOn = kerb;
    const grass = car.surfF === 'grass' || car.surfR === 'grass', gravel = car.surfF === 'gravel' || car.surfR === 'gravel';
    set(this.grass.g.gain, grass && v > 1 ? Math.min(0.5, 0.15 + v / 60) * (0.7 + 0.3 * Math.random()) : 0, 0.03);
    set(this.gravel.g.gain, gravel && v > 1 ? Math.min(0.4, 0.12 + v / 70) * (0.6 + 0.4 * Math.random()) : 0, 0.02);
    set(this.gravelLo.g.gain, gravel && v > 1 ? Math.min(0.5, 0.2 + v / 50) : 0, 0.03);
    // --- rain and spray
    const rn = env.rain || 0;
    set(this.rainW.g.gain, rn * (env.cockpit ? 0.16 : 0.09), 0.3); set(this.rainB.g.gain, rn * (env.cockpit ? 0.12 : 0.05), 0.3);
    set(this.hiss.g.gain, onRoad ? Math.min(1, wetT * 2.2) * Math.min(1, v / 50) * 0.2 : 0, 0.08);
    // --- wind
    const w = Math.min(1, (v / 80) ** 2);
    set(this.windLo.g.gain, w * 0.35, 0.1); set(this.windHi.g.gain, w * 0.12, 0.1);
    // --- crowd and reflections
    this.crowdPhase += dt * (0.3 + Math.random() * 0.2);
    const swell = 0.75 + 0.25 * Math.sin(this.crowdPhase) * Math.sin(this.crowdPhase * 0.37 + 1);
    const cr = (env.crowd || 0) * swell;
    set(this.crowd.g.gain, cr * 0.22, 0.3); set(this.crowdHi.g.gain, cr * 0.07, 0.3);
    const wall = env.wall === undefined ? 30 : env.wall;
    const near = Math.max(0, 1 - wall / 14);
    set(this.revSend.gain, 0.05 + 0.22 * near + (env.bridge ? 0.45 : 0) + 0.12 * (env.crowd || 0), 0.08);
    for (const [g, d, w] of [[this.slapG, this.slap, env.wallL], [this.slapGR, this.slapR, env.wallR]]) {
      const wd = w === undefined ? wall : w, k = Math.max(0, 1 - wd / 26);
      set(g.gain, (k * k * 0.5 + (env.bridge ? 0.4 : 0)) * Math.min(1, v / 20), 0.05);
      set(d.delayTime, Math.min(0.25, Math.max(0.012, 2 * Math.max(1.5, wd) / C)), 0.06);
    }
  }
}
