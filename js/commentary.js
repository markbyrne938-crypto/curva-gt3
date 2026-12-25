// The commentator: follows the race as it happens, keeps a time-stamped list of what mattered, and reads it out over
// the replay and on the podium (or live too, if the player wants that). Speech and captions go through the Engineer.
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const nth = (n) => ORD[n] || `P${n}`;
export class Commentator {
  constructor(eng, setting) { this.eng = eng; this.set = setting; this.reset(); }
  reset() { this.log = []; this.pos = new Map(); this.t = 0; this.lead = null; this.lap = 0; this.flag = ''; this.k = 0; this.out = new Set(); this.done = false; }
  who(e) { return e.me ? pick(['our driver', 'the player']) : e.name; }
  add(t, text, key, every = 15, prio = 1) { const Q = this.log; if (Q.length && t - Q[Q.length - 1].t < 1.5 && prio < 2) return; for (let i = Q.length - 1; i >= 0 && t - Q[i].t < every; i--) if (Q[i].key === key) return; Q.push({ t, text, key }); if (Q.length > 300) Q.shift(); if (this.set('commentary') === 'live') this.eng.say(text, 1, 'c' + key, 8, 3, 'c'); }
  // R: { t, order, lap, laps, timed, flag, corner(e), go }
  race(dt, R) {
    if (!R.go || !R.order.length) return;
    this.t += dt; const O = R.order, first = O[0], cap = (s) => s[0].toUpperCase() + s.slice(1);
    if (!this.lead) { this.lead = first; O.forEach((e, k) => this.pos.set(e, { p: k, since: R.t })); this.add(R.t, pick(['And they are away! ', 'Green lights, and we are racing! ', 'Off they go! ']) + `${cap(this.who(first))} leads them down to the first corner`, 'start', 1e9, 2); return; }
    if (this.t < 0.4) return; this.t = 0;
    if (R.flag !== this.flag) { if (R.flag === 'sc') this.add(R.t, 'The safety car is out. That wipes away every gap in the race', 'sc', 60, 2); else if (R.flag === 'scin') this.add(R.t, 'The safety car comes in at the end of this lap. Get ready for the restart', 'scin', 60, 2); this.flag = R.flag; }
    if (first !== this.lead && R.t - (this.leadT || 0) > 3) { this.leadT = R.t; this.add(R.t, pick([`A new leader! ${cap(this.who(first))} takes it from ${this.who(this.lead)}`, `${cap(this.who(first))} is through into the lead!`]), 'lead', 6, 2); this.lead = first; }
    for (const e of O) if (e.out && !this.out.has(e)) { this.out.add(e); this.add(R.t, `Trouble for ${this.who(e)}. That is the end of their race`, 'out' + e.name, 99, 2); }
    if (R.t > 14 && !R.flag) O.forEach((e, k) => { // a pass counts once it has held for a moment
      const q = this.pos.get(e); if (!q) { this.pos.set(e, { p: k, since: R.t }); return; } if (k === q.p) { q.c = undefined; return; }
      if (q.c !== k) { q.c = k; q.ct = R.t; return; } if (R.t - q.ct < 1.6) return;
      if (k < q.p && k > 0 && k < 10 && !e.out) { const v = O[k + 1], at = R.corner(e); if (v && !v.out && !v.car.pitSide && !e.car.pitSide) this.add(R.t - 2, pick([`${cap(this.who(e))} goes past ${this.who(v)}${at ? ' at ' + at : ''} for ${nth(k + 1)}`, `That is a lovely move from ${this.who(e)}, up to ${nth(k + 1)}`, `${cap(this.who(e))} finds a way by ${this.who(v)}${at ? ' into ' + at : ''}`]), 'pass', 7); }
      q.p = k; q.c = undefined; });
    else O.forEach((e, k) => { const q = this.pos.get(e); if (q) { q.p = k; q.c = undefined; } });
    for (let k = 1; k < Math.min(8, O.length); k++) { const a = O[k - 1], b = O[k], g = b.tm.gap - a.tm.gap; if (g > 0 && g < 0.45 && !a.out && !b.out && !R.flag && R.t > 30) { this.add(R.t, pick([`${cap(this.who(b))} is right on the back of ${this.who(a)}, the fight for ${nth(k)}`, `Watch this: ${this.who(b)} is all over ${this.who(a)}`, `Nothing between ${this.who(a)} and ${this.who(b)}`]), 'fight', 26); break; } }
    if (R.lap !== this.lap) { this.lap = R.lap; if (!R.timed && R.lap === R.laps && R.laps > 1) this.add(R.t, `Last lap! ${cap(this.who(first))} leads${O[1] ? ` from ${this.who(O[1])}` : ''}`, 'last', 1e9, 2); }
  }
  fastest(t, name) { this.add(t, `The fastest lap of the race so far, and it belongs to ${name}`, 'fl', 40); }
  finish(t, O) { if (this.done || !O.length) return; this.done = true; this.add(t, `The chequered flag is out, and ${this.who(O[0])} wins!${O[1] ? ` ${this.who(O[1])[0].toUpperCase() + this.who(O[1]).slice(1)} comes home second` : ''}`, 'win', 1e9, 2); }
  // replay: speaks what happened as the clock passes it. seek = the clock jumped
  replay(t0, t1, seek) { if (this.set('commentary') === 'off' || seek || t1 <= t0) return; const m = this.log.find((q) => q.t > t0 && q.t <= t1); if (m) this.eng.say(m.text, 1, 'r' + m.t, 0.5, 3, 'c'); }
  podium(top) { if (this.set('commentary') === 'off') return; this.eng.say(`On the podium: in third place, ${top[2].name}. In second, ${top[1].name}. And the winner, ${top[0].me ? 'you! What a drive' : top[0].name}`, 2, 'pod', 1, 6, 'c'); }
}
