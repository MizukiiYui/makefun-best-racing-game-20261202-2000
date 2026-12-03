// Tiny WebAudio engine: two detuned sawtooths whose pitch follows speed,
// a filtered noise burst for skids, and countdown beeps. Created lazily on
// the first user gesture; every call is guarded so a missing AudioContext
// (screenshot mode, headless) can never break the game.
export class EngineAudio {
  constructor() {
    this.ctx = null;
    this.osc1 = null;
    this.osc2 = null;
    this.gain = null;
    this.noiseGain = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc2.type = 'square';
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.osc1.connect(filter);
      this.osc2.connect(filter);
      filter.connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.osc1.start();
      this.osc2.start();
      // Skid noise.
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = 800;
      this.noiseGain = this.ctx.createGain();
      this.noiseGain.gain.value = 0;
      noise.connect(nf);
      nf.connect(this.noiseGain);
      this.noiseGain.connect(this.ctx.destination);
      noise.start();
    } catch {
      this.ctx = null;
    }
  }

  update(speed, throttle, skidding) {
    if (!this.ctx || this.muted) {
      if (this.gain) this.gain.gain.value = 0;
      if (this.noiseGain) this.noiseGain.gain.value = 0;
      return;
    }
    const f = 55 + Math.abs(speed) * 0.28;
    this.osc1.frequency.setTargetAtTime(f, this.ctx.currentTime, 0.05);
    this.osc2.frequency.setTargetAtTime(f * 1.5 + 3, this.ctx.currentTime, 0.05);
    const target = 0.02 + throttle * 0.05 + Math.min(0.04, Math.abs(speed) * 0.00004);
    this.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
    this.noiseGain.gain.setTargetAtTime(skidding ? 0.05 : 0, this.ctx.currentTime, 0.05);
  }

  beep(freq = 880, dur = 0.12) {
    if (!this.ctx || this.muted) return;
    try {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.12, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + dur);
    } catch {
      /* no audio, no problem */
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }
}
