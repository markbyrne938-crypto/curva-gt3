// The driver's record: distance, results and achievements, kept on this device.
// Each achievement is a number to reach; the numbers come from what happens on track.
export const ACH = [
  // id, group, title, what to do, target, value(stats)
  ['first', 'Racing', 'Lights out', 'Finish a race', 1, (s) => s.races],
  ['pod1', 'Racing', 'Champagne', 'Finish on the podium', 1, (s) => s.podiums],
  ['win1', 'Racing', 'First win', 'Win a race', 1, (s) => s.wins],
  ['win10', 'Racing', 'Habit forming', 'Win 10 races', 10, (s) => s.wins],
  ['win50', 'Racing', 'Dominant', 'Win 50 races', 50, (s) => s.wins],
  ['pod25', 'Racing', 'Silverware', 'Finish on 25 podiums', 25, (s) => s.podiums],
  ['last', 'Racing', 'Last to first', 'Win from the last grid place, against 9 or more', 1, (s) => s.lastWin],
  ['gain10', 'Racing', 'Through the field', 'Gain 10 places in one race', 10, (s) => s.gainMax],
  ['fl10', 'Racing', 'Purple patch', 'Set the fastest lap in 10 races', 10, (s) => s.fl],
  ['elite', 'Racing', 'Elite company', 'Win against Elite rivals', 1, (s) => s.eliteWin],
  ['full', 'Racing', 'Full house', 'Win with 23 rivals', 1, (s) => s.bigWin],
  ['multi', 'Racing', 'Mind the traffic', 'Win your class in a two-class race', 1, (s) => s.classWin],
  ['clean1', 'Craft', 'Clean hands', 'Finish a race of 3 laps or more with no contact and no track limits warning', 1, (s) => s.clean],
  ['clean10', 'Craft', 'Gentleman driver', 'Do that 10 times', 10, (s) => s.clean],
  ['bare', 'Craft', 'No safety net', 'Win with ABS, traction control and stability aid off', 1, (s) => s.bareWin],
  ['hand', 'Craft', 'Paddles', 'Win with the manual gearbox', 1, (s) => s.manWin],
  ['guide', 'Craft', 'Student of the track', 'Finish the guided laps', 1, (s) => s.guided],
  ['ref1', 'Craft', 'On the pace', 'Beat the reference lap at one circuit', 1, (s) => cnt(s, 'ref')],
  ['refall', 'Craft', 'Master of eleven', 'Beat the reference lap at every circuit', 11, (s) => cnt(s, 'ref')],
  ['cars', 'Craft', 'Any car, any time', 'Win with all four cars', 4, (s) => Object.keys(s.carWin).length],
  ['rain', 'Conditions', 'Rainmaster', 'Win a wet race', 1, (s) => s.rainWin],
  ['night', 'Conditions', 'Night shift', 'Win a race in the dark', 1, (s) => s.nightWin],
  ['end20', 'Conditions', 'Going the distance', 'Finish a race of 20 minutes or more', 1, (s) => s.endur],
  ['end60', 'Conditions', 'The long one', 'Finish a 60-minute race', 1, (s) => s.endur60],
  ['clock', 'Conditions', 'Round the clock', 'Finish an endurance event', 1, (s) => s.events],
  ['tour', 'Circuits', 'Passport', 'Set a clean lap at every circuit', 11, (s) => cnt(s, 'lap')],
  ['winall', 'Circuits', 'Conquered', 'Win at every circuit', 11, (s) => cnt(s, 'win')],
  ['ring', 'Circuits', 'Green Hell', 'Set a clean lap of the Nordschleife', 1, (s) => (s.trk.nordschleife || {}).lap ? 1 : 0],
  ['mount', 'Circuits', 'King of the mountain', 'Win at Bathurst', 1, (s) => (s.trk.bathurst || {}).win || 0],
  ['km100', 'Circuits', 'Run in', 'Drive 100 km', 100, (s) => s.km],
  ['km1000', 'Circuits', 'High mileage', 'Drive 1,000 km', 1000, (s) => s.km],
  ['champ', 'Seasons', 'Champion', 'Win a championship', 1, (s) => s.titles],
  ['grand', 'Seasons', 'The grand tour', 'Finish a championship at all eleven circuits', 1, (s) => s.grand],
  ['promo', 'Seasons', 'Moving up', 'Reach the Elite level in the career', 2, (s) => s.tier],
  ['target', 'Seasons', 'Worth the money', 'Meet your team\'s target in 10 career races', 10, (s) => s.targets],
  ['med', 'Challenges', 'Daily bread', 'Win a medal in a daily challenge', 1, (s) => s.medals],
  ['gold', 'Challenges', 'Gold standard', 'Win gold in 5 daily challenges', 5, (s) => s.golds],
  ['streak', 'Challenges', 'Every day', 'Win a medal 7 days in a row', 7, (s) => s.streak],
  ['photo', 'Extras', 'Say cheese', 'Take a picture in photo mode', 1, (s) => s.photos],
  ['paint', 'Extras', 'Own colours', 'Win with your own stickers on the car', 1, (s) => s.artWin],
];
const cnt = (s, k) => Object.values(s.trk).filter((t) => t[k]).length;
const ZERO = { km: 0, time: 0, laps: 0, races: 0, wins: 0, podiums: 0, dnf: 0, fl: 0, lastWin: 0, gainMax: 0, eliteWin: 0, bigWin: 0, classWin: 0, clean: 0, bareWin: 0, manWin: 0, guided: 0, rainWin: 0, nightWin: 0, endur: 0, endur60: 0, events: 0, titles: 0, grand: 0, tier: 0, targets: 0, medals: 0, golds: 0, streak: 0, live: 0, photos: 0, artWin: 0, vmax: 0 };
export class Profile {
  constructor(store, onEarn) {
    this.store = store; this.onEarn = onEarn; const o = store.get('stats1', null) || {}; this.s = Object.assign({}, ZERO);
    for (const k in ZERO) if (isFinite(o[k]) && o[k] > 0) this.s[k] = +o[k];
    const ob = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {}); this.s.trk = ob(o.trk); this.s.carWin = ob(o.carWin); this.s.got = ob(o.got); this.queue = []; this.dirtyKm = 0;
  }
  save() { this.store.set('stats1', this.s); }
  add(k, n = 1) { this.s[k] = (this.s[k] || 0) + n; } max(k, v) { if (v > (this.s[k] || 0)) this.s[k] = v; }
  at(id) { return this.s.trk[id] || (this.s.trk[id] = {}); }
  // distance is written now and then, not every frame
  drive(m, dt, v) { this.s.km += m / 1000; this.s.time += dt; if (v > this.s.vmax) this.s.vmax = v; this.dirtyKm += m; if (this.dirtyKm > 1500) { this.dirtyKm = 0; this.check(); } }
  check(quiet) { // anything newly reached is announced once
    const day = new Date().toISOString().slice(0, 10), now = []; for (const a of ACH) if (!this.s.got[a[0]] && a[5](this.s) >= a[4]) { this.s.got[a[0]] = day; now.push(a); }
    this.save(); if (!quiet) for (const a of now) this.onEarn(a); return now;
  }
  lap(id, t, ref) { const k = this.at(id); this.add('laps'); k.lap = 1; if (t <= ref) k.ref = 1; this.check(); }
  race(r) {
    this.add('races'); const k = this.at(r.id); k.races = (k.races || 0) + 1; if (r.dnf) { this.add('dnf'); this.check(); return; }
    if (r.minutes >= 20) this.add('endur'); if (r.minutes >= 60) this.add('endur60'); if (r.event) this.add('events'); if (r.live) this.add('live');
    if (r.clean && (r.laps >= 3 || r.minutes || r.km > 15)) this.add('clean'); if (r.fastest) this.add('fl'); this.max('gainMax', r.grid - r.p); if (r.p <= 3 && r.n >= 4) this.add('podiums'); if (r.multi && r.classP === 1) this.add('classWin');
    if (r.p === 1 && r.n >= 2) { this.add('wins'); k.win = (k.win || 0) + 1; this.s.carWin[r.car] = 1; if (r.grid === r.n && r.n >= 10) this.add('lastWin'); if (r.elite) this.add('eliteWin'); if (r.n >= 24) this.add('bigWin'); if (r.wet) this.add('rainWin'); if (r.night) this.add('nightWin'); if (r.bare) this.add('bareWin'); if (r.manual) this.add('manWin'); if (r.art) this.add('artWin'); }
    this.check();
  }
  // what the driver page shows
  list() { return ACH.map(([id, g, title, what, n, f]) => ({ id, g, title, what, n, v: Math.min(n, Math.floor(f(this.s))), got: this.s.got[id] || '' })); }
}
