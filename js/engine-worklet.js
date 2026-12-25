// AudioWorklet host for the engine voices: voice 0 is the player's car, the rest are nearby rivals.
import { EngineVoice } from './engine-dsp.js';

class EngineProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.voices = [new EngineVoice(sampleRate, 11, true), new EngineVoice(sampleRate, 23, false), new EngineVoice(sampleRate, 37, false), new EngineVoice(sampleRate, 53, false)];
    this.port.onmessage = (e) => { const d = e.data; if (d && d.v) d.v.forEach((p, k) => { if (p && this.voices[k]) this.voices[k].set(p); }); };
  }
  process(inputs, outputs) {
    const out = outputs[0]; if (!out || !out[0]) return true;
    const L = out[0], R = out[1] || out[0];
    L.fill(0); if (R !== L) R.fill(0);
    for (const v of this.voices) if (v.p.gain > 0.0005 || v.gain > 0.0005) v.process(L, R, L.length);
    return true;
  }
}
registerProcessor('engine-v8', EngineProcessor);
