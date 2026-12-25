// Frame pacing. A screen shows pictures at a fixed beat, but the times a browser reports for them are
// uneven (often rounded to whole milliseconds, or a few ms late). Moving the world by those raw times
// makes everything twitch, so each frame's time is rounded to whole beats of the measured refresh rate,
// and any difference is paid back too slowly to see: the game still keeps real time.
export class Pacer {
  constructor() { this.h = []; this.beat = 0; this.owed = 0; this.n = 0; }
  // every display callback, including ones the game skips (ms)
  note(ms) {
    if (!(ms > 3 && ms < 60)) return;
    this.h.push(ms); if (this.h.length > 90) this.h.shift();
    if (this.h.length < 12 || (this.n++ % 15 && this.beat)) return;
    const s = this.h.slice().sort((a, b) => a - b), q = s[Math.floor(s.length * 0.3)];
    let t = 0, c = 0; for (const v of s) if (Math.abs(v - q) < Math.max(1.6, q * 0.2)) { t += v; c++; }
    if (c < s.length * 0.3) { this.beat = 0; return; } // no clear beat: use the times as they come
    let sum = 0, beats = 0; for (const v of s) { sum += v; beats += Math.max(1, Math.round(v * c / t)); }
    this.beat = sum / beats; // over the whole stretch, late and early frames cancel out
  }
  // time to move the world by for a frame that took ms
  step(ms) {
    if (!this.beat || ms > 250) { this.owed = 0; return ms; }
    const n = Math.max(1, Math.round(ms / this.beat) + (this.owed > this.beat * 0.9 ? 1 : this.owed < -this.beat * 0.9 ? -1 : 0));
    let out = n * this.beat; this.owed += ms - out;
    if (Math.abs(this.owed) > this.beat * 1.5) { out += this.owed; this.owed = 0; if (out < 0) { this.owed = out; out = 0; } return out; }
    const pay = Math.max(-0.01 * out, Math.min(0.01 * out, this.owed * 0.05)); this.owed -= pay;
    return out + pay;
  }
}
