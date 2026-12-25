// The voice on the radio: a spotter (cars alongside) and a race engineer (gaps, tyres, weather, flags).
// Every message is shown as a caption; with 'voice' it is also spoken, where the browser has a voice.
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const wrapDs = (ds, L) => (ds < -L / 2 ? ds + L : ds > L / 2 ? ds - L : ds);
const secs = (x) => x < 0.95 ? `${Math.max(1, Math.round(x * 10))} tenths` : `${x.toFixed(1)} seconds`;

export class Engineer {
  // ctx: { T, el, setting(k), volume() }
  constructor(ctx) { this.ctx = ctx; this.q = []; this.voice = null; this.synth = typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined' ? speechSynthesis : null; this.reset(); }
  reset() { this.q.length = 0; this.busy = 0; this.cur = null; this.last = {}; this.t = 0; this.side = 0; this.sideT = 0; this.lap = 0; this.flag = ''; this.seen = {}; this.hide(); if (this.synth) try { this.synth.cancel(); } catch (_) {} }
  hide() { this.ctx.el.hidden = true; if (this.ctx.el2) this.ctx.el2.hidden = true; }
  // prio: 3 cuts in (spotter, flags), 2 soon, 1 when there is time; key + every: not again within that many seconds
  say(text, prio = 1, key = text, every = 20, life = 6, ch = 'e') {
    if (ch === 'e' && this.ctx.setting('radio') === 'off') return false;
    if (this.last[key] !== undefined && this.t - this.last[key] < every) return false;
    this.last[key] = this.t;
    if (prio >= 3) { this.q = this.q.filter((m) => m.prio >= 3); if (this.cur && this.cur.prio < 3) { this.busy = 0; if (this.synth && this.speaking) try { this.synth.cancel(); } catch (_) {} } }
    this.q.push({ ch, text, prio, until: this.t + life }); this.q.sort((a, b) => b.prio - a.prio);
    return true;
  }
  pickVoice() {
    const lg = this.ctx.lang ? this.ctx.lang() : 'en'; if (lg !== this.vLang) { this.vLang = lg; this.voice = this.voice2 = null; } if (this.voice || !this.synth) return this.voice;
    const v = this.synth.getVoices().filter((x) => x.lang.toLowerCase().startsWith(lg)); if (!v.length) return null;
    this.voice = v.find((x) => /GB|AU/i.test(x.lang) && x.localService) || v.find((x) => x.localService) || v[0];
    this.voice2 = v.find((x) => x !== this.voice && x.localService && /GB|IE|AU|US/i.test(x.lang)) || this.voice; // the commentator, a second voice where there is one
    return this.voice;
  }
  step(dt) {
    this.t += dt; this.busy -= dt;
    if (this.busy > 0) return;
    if (this.cur) { this.cur = null; this.hide(); }
    let m; while ((m = this.q.shift()) && m.until < this.t);
    if (!m) return;
    this.cur = m; if (this.ctx.tr) m.text = this.ctx.tr(m.text); this.busy = Math.max(1.1, 0.5 + m.text.length * 0.062); this.speaking = false;
    const com = m.ch === 'c', el = com && this.ctx.replay && this.ctx.replay() ? this.ctx.el2 : this.ctx.el; el.textContent = m.text; el.dataset.ch = m.ch; el.hidden = false;
    if (this.synth && (com || this.ctx.setting('radio') === 'voice') && this.ctx.volume() > 0) {
      try { const u = new SpeechSynthesisUtterance(m.text), v0 = this.pickVoice(), v = com ? this.voice2 || v0 : v0; if (v) { u.voice = v; u.lang = v.lang; } else u.lang = this.vLang === 'en' || !this.vLang ? 'en-GB' : this.vLang; u.rate = com ? 1.1 : 1.16; u.pitch = com ? 1.08 : 0.92; u.volume = this.ctx.volume(); this.synth.speak(u); this.speaking = true; } catch (_) {}
    }
  }

  // once a frame while racing. R: { me, order, cars (entries), lap, laps, clockLeft, flag, wet, rainSoon, player, fuelLaps, stopDue, gap(k) }
  race(dt, R) {
    const T = this.ctx.T, L = T.L, P = R.player, me = R.me;
    // --- spotter: who is alongside
    let l = false, r = false;
    if (P.speed > 14 && !P.pitSide) for (const e of R.order) {
      if (e === me || e.out || e.car.pitSide) continue;
      const ds = Math.abs(wrapDs(e.car.s - P.s, L)), dd = e.car.d - P.d;
      if (ds < 5.4 && Math.abs(dd) < 5.5) { if (dd < 0) l = true; else r = true; }
    }
    const side = (l ? 1 : 0) + (r ? 2 : 0); this.sideNow = side;
    if (side !== this.side) {
      this.sideT += dt;
      if (this.sideT > (side ? 0.12 : 0.7)) {
        if (side === 3) this.say('Three wide, you are in the middle', 3, 'mid', 4, 1.2); else if (side) this.say(side === 1 ? 'Car left' : 'Car right', 3, 'side' + side, 2.5, 1); else if (this.side) this.say('All clear', 3, 'clear', 2.5, 1);
        this.side = side; this.sideT = 0;
      }
    } else this.sideT = 0;
    // --- flags
    if (R.flag !== this.flag) {
      const m = { yellow: 'Yellow flag ahead. No overtaking', dyellow: 'Double yellow. Car on the track, be ready to slow down', blue: 'Blue flag. Let the faster car through', sc: 'Safety car. Slow down and close up to the queue', scin: 'Safety car in this lap. Get heat in the tyres' }[R.flag];
      if (m) this.say(m, 3, 'f' + R.flag, 12, 3); this.flag = R.flag;
    }
    const k = R.order.indexOf(me), a = R.order[k - 1], b = R.order[k + 1];
    // --- the lap board, spoken at about a fifth of the lap
    if (R.lap !== this.lap && P.s > 260 && P.s < L * 0.5 && !R.flag) {
      this.lap = R.lap;
      const left = R.laps - R.lap, ga = a ? me.tm.gap - a.tm.gap : 0, gb = b ? b.tm.gap - me.tm.gap : 0;
      if (R.lap === 1) { if (a) this.say(`P${k + 1}. ${a.name} ahead${a.ai && a.ai.trait ? ', ' + a.ai.trait.say : ''}`, 1, 'lap1', 60, 10); }
      else if (left === 0 && !R.timed) this.say(`Last lap. P${k + 1}${ga > 0 && ga < 3 ? `, ${secs(ga)} to ${a.name}` : gb > 0 && gb < 2 ? `, ${b.name} is ${secs(gb)} behind` : ''}`, 2, 'last', 60, 10);
      else {
        const parts = [`P${k + 1}`]; if (a && !a.out && ga > 0 && ga < 60) parts.push(`${secs(ga)} to ${a.name}`); if (b && gb > 0 && gb < 12) parts.push(`${b.name} ${secs(gb)} behind`);
        if (!R.timed && left <= 5) parts.push(`${NUM[left + 1] || left + 1} laps to go`);
        this.say(parts.join('. '), 1, 'board', 20, 12);
        const pg = this.pg; if (pg && a && pg.n === a.name && ga > 0) { const d = pg.g - ga; if (d > 0.35) this.say(`You are catching ${a.name}, ${secs(d)} a lap`, 1, 'catch', 60, 14); else if (gb > 0 && gb < 1.2 && d < -0.3) this.say(`${b.name} is pushing. Hit your marks`, 1, 'push', 90, 14); }
      }
      this.pg = a ? { n: a.name, g: ga } : null;
    }
    // --- the car
    const hot = Math.max(...P.tT) > 117, cold = Math.max(P.tT[0], P.tT[1]) < 58 && P.compound !== 'wet', wear = Math.max(...P.wear);
    if (hot) this.say('The tyres are too hot. Smoother on the steering for a few corners', 1, 'hot', 100); else if (cold && R.go && this.t < 60) this.say('Tyres are cold. Brake early for the first few corners', 1, 'cold', 300);
    if (P.tB[0] > 730) this.say('Brakes are very hot. Lift early and let them breathe', 2, 'brk', 80);
    if (P.tW > 111 && this.t > 60) this.say('Water temperature is high. Pull out of the slipstream for some air', 1, 'water', 90);
    if (Math.max(...P.flat) > 0.3) this.say('You have a flat spot. Easy on the front tyres', 1, 'flat', 120);
    if (wear > 0.6) this.say('These tyres are nearly finished', 1, 'wear', 200);
    if (P.damage > 0.3) this.say('We can see damage. The crew can fix it if you stop', 1, 'dmg', 200);
    if (R.fuelLaps !== null && R.fuelLaps < 1.6 && R.fuelLaps < R.laps - R.lap + 1 - P.s / L) this.say('Fuel is critical. Box this lap', 2, 'fuel', 80);
    if (R.boxFor === 'wet') this.say('The track is wet enough for wets. Box, box', 2, 'boxw', 90); else if (R.boxFor === 'slick') this.say('It is drying. Slicks are faster now. Box when you are ready', 2, 'boxs', 90);
    if (R.rainSoon) this.say('Radar shows rain on the way', 1, 'rain', 400);
    if (R.go && b && b.car.speed > P.speed + 1 && !side && wrapDs(P.s - b.car.s, L) < 16 && wrapDs(P.s - b.car.s, L) > 6 && P.speed > 40) this.say(`${b.name} has a run on you`, 1, 'run', 35, 2);
  }
}
