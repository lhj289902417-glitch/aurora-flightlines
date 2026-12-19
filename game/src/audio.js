// audio.js — fully synthesized WebAudio: a puttering prop engine whose
// pitch follows the throttle, wind that rises with airspeed, ring chimes,
// star sparkles, warning buzzes and a small landing fanfare. No files.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  // Browsers only allow audio after a gesture; call from any input handler.
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, plus a putter LFO on gain.
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 2;
    this.engineOsc = ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator(); sub.type = 'square'; sub.frequency.value = 28;
    const subGain = ctx.createGain(); subGain.gain.value = 0.5;
    const putter = ctx.createOscillator(); putter.type = 'sine'; putter.frequency.value = 13;
    const putterGain = ctx.createGain(); putterGain.gain.value = 0.35;
    putter.connect(putterGain); putterGain.connect(this.engineGain.gain);
    this.engineOsc.connect(lp); sub.connect(subGain); subGain.connect(lp);
    lp.connect(this.engineGain); this.engineGain.connect(this.master);
    this.engineOsc.start(); sub.start(); putter.start();
    this.subOsc = sub; this.putter = putter;

    // Wind: looped filtered noise, gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const white = Math.random() * 2 - 1; last = (last + 0.02 * white) / 1.02; data[i] = last * 3.2; }
    const noise = ctx.createBufferSource(); noise.buffer = buf; noise.loop = true;
    this.windFilter = ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700; this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(this.windFilter); this.windFilter.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.9;
  }

  // Called every frame while flying (and quietly on menus).
  updateFlight(throttle, speed, flying) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const eng = flying ? 0.05 + throttle * 0.11 : 0.0;
    this.engineGain.gain.setTargetAtTime(eng, t, 0.12);
    const hz = 48 + throttle * 74;
    this.engineOsc.frequency.setTargetAtTime(hz, t, 0.1);
    this.subOsc.frequency.setTargetAtTime(hz / 2, t, 0.1);
    this.putter.frequency.setTargetAtTime(9 + throttle * 15, t, 0.1);
    const wind = flying ? Math.min(0.16, Math.max(0, (speed - 18) / 320)) : 0;
    this.windGain.gain.setTargetAtTime(wind, t, 0.25);
    this.windFilter.frequency.setTargetAtTime(500 + speed * 9, t, 0.25);
  }

  tone(freq, dur, type, vol, slideTo, delay) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + (delay || 0);
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol || 0.16, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  click() { this.tone(660, 0.07, 'triangle', 0.10); }
  ring(combo) { const base = 620 * Math.pow(1.059, Math.min(combo, 8)); this.tone(base, 0.34, 'sine', 0.20); this.tone(base * 1.5, 0.42, 'sine', 0.14, null, 0.06); }
  star() { this.tone(1320, 0.16, 'sine', 0.12, 1980); }
  thud() { this.tone(90, 0.28, 'sine', 0.30, 42); this.tone(210, 0.12, 'square', 0.06, 90); }
  warn() { this.tone(880, 0.14, 'square', 0.05); this.tone(880, 0.14, 'square', 0.05, null, 0.18); }
  thunder() { this.tone(58, 0.9, 'sawtooth', 0.12, 30); }
  fanfare(good) {
    const notes = good ? [523, 659, 784, 1047] : [392, 330, 262];
    notes.forEach((n, i) => this.tone(n, 0.42, 'triangle', 0.16, null, i * 0.13));
  }
}
