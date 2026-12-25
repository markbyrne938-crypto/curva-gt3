// Menu music, made as it plays: a driving electronic loop in D minor. Eight-bar sections bring the parts in and
// out, and small choices (arpeggio shape, fills) change each time round, so it does not repeat exactly.
const BPM = 116, S16 = 60 / BPM / 4;
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const PROG = [[38, [62, 65, 69]], [34, [62, 65, 70]], [41, [60, 65, 69]], [36, [60, 64, 67]], [38, [62, 65, 69]], [31, [62, 67, 70]], [34, [62, 65, 70]], [33, [61, 64, 69]]]; // bass note, chord
const SECT = [{ pad: 1, arp: 0.5 }, { pad: 1, arp: 1, bass: 1, hat: 1 }, { pad: 0.8, arp: 1, bass: 1, hat: 1, kick: 1, snare: 1 }, { pad: 1, arp: 1, bass: 1, hat: 1, kick: 1, snare: 1, lead: 1 }, { pad: 1, lead: 0.7, hat: 0.5 }, { pad: 0.8, arp: 1, bass: 1, hat: 1, kick: 1, snare: 1, lead: 1 }];
export class Music {
  constructor(ctx, dest, noise) {
    this.ctx = ctx; this.noise = noise; this.on = false; this.step = 0; this.next = 0; this.sh = 0;
    const o = this.out = ctx.createGain(); o.gain.value = 0; o.connect(dest);
    const duck = this.duck = ctx.createGain(); duck.connect(o); // the kick pulls the pads and bass down
    const dl = ctx.createDelay(1), fb = ctx.createGain(), df = ctx.createBiquadFilter(); dl.delayTime.value = S16 * 3; fb.gain.value = 0.36; df.type = 'lowpass'; df.frequency.value = 2600; this.echo = dl; dl.connect(df); df.connect(fb); fb.connect(dl); df.connect(duck);
  }
  play(on) {
    if (on === this.on) return; this.on = on; const t = this.ctx.currentTime, g = this.out.gain; g.cancelScheduledValues(t); g.setTargetAtTime(on ? 1 : 0, t, on ? 0.5 : 0.25);
    if (on) { this.next = Math.max(this.next, t + 0.08); if (!this.tm) this.tm = setInterval(() => this.fill(), 120); this.fill(); }
    else { clearInterval(this.tm); this.tm = 0; this.step = Math.floor(this.step / 128) * 128; }
  }
  fill() { const c = this.ctx; if (c.state !== 'running') return; if (this.next < c.currentTime) this.next = c.currentTime + 0.05; while (this.next < c.currentTime + 0.5) { this.tick(this.step++, this.next); this.next += S16; } }
  tone(type, f, t, len, vol, cut, q, dest, det = 0, a = 0.005) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), l = c.createBiquadFilter(); o.type = type; o.frequency.value = f; o.detune.value = det; l.type = 'lowpass'; l.Q.value = q;
    l.frequency.setValueAtTime(cut[0], t); l.frequency.exponentialRampToValueAtTime(cut[1], t + len); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + a); g.gain.setValueAtTime(vol, t + Math.max(a, len * 0.6)); g.gain.exponentialRampToValueAtTime(0.0004, t + len);
    o.connect(l); l.connect(g); g.connect(dest); o.start(t); o.stop(t + len + 0.02); return g;
  }
  hiss(t, len, vol, type, f) { const c = this.ctx, s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; l.type = type; l.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0004, t + len); s.connect(l); l.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + len + 0.02); }
  tick(n, t) {
    const b16 = n % 16, bar = Math.floor(n / 16), sec = SECT[Math.floor(bar / 8) % SECT.length], [root, ch] = PROG[bar % 8], c = this.ctx, last = bar % 8 === 7;
    if (n % 128 === 0) this.shape = [[0, 1, 2, 1], [0, 2, 1, 2], [2, 1, 0, 1], [0, 1, 2, 2]][Math.floor(Math.random() * 4)];
    if (sec.kick && (b16 % 4 === 0 || (last && b16 === 14))) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(46, t + 0.09); g.gain.setValueAtTime(0.62, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.26); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.3);
      const d = this.duck.gain; d.setValueAtTime(0.45, t); d.linearRampToValueAtTime(1, t + 0.24);
    }
    if (sec.snare && (b16 === 4 || b16 === 12 || (last && b16 >= 13))) { this.hiss(t, 0.16, 0.2, 'highpass', 1500); this.tone('triangle', 190, t, 0.09, 0.16, [2000, 600], 0.5, this.out); }
    if (sec.hat && (b16 % 2 === 0 || Math.random() < 0.3)) this.hiss(t, b16 % 4 === 2 ? 0.11 : 0.035, (b16 % 4 === 2 ? 0.085 : 0.05) * sec.hat, 'highpass', 7600);
    if (sec.bass && [0, 3, 6, 8, 10, 11, 14].includes(b16)) this.tone('sawtooth', hz(root + (b16 === 14 ? 12 : 0)), t, S16 * 1.5, 0.2, [900, 180], 5, this.duck);
    if (sec.pad && b16 === 0) for (const m of ch) for (const d of [-7, 7]) this.tone('sawtooth', hz(m - 12), t, S16 * 16.4, 0.034 * sec.pad, [700, 1500], 0.6, this.duck, d, 0.25);
    if (sec.arp && (b16 % 2 === 0 || sec.arp === 1)) { const m = ch[(this.shape || [0, 1, 2, 1])[n % 4]] + (n % 8 > 3 ? 12 : 0), g = this.tone('square', hz(m), t, S16 * 0.9, 0.036 * (b16 % 4 === 0 ? 1.3 : 0.9), [2600, 700], 2, this.duck); g.connect(this.echo); }
    if (sec.lead && [0, 6, 10].includes(b16)) { const k = [2, 1, 0][[0, 6, 10].indexOf(b16)], m = ch[(k + bar) % 3] + 12, g = this.tone('sawtooth', hz(m), t, S16 * (b16 === 10 ? 6 : 4), 0.042 * sec.lead, [2200, 900], 1.5, this.duck, 4, 0.02); g.connect(this.echo); }
  }
}
