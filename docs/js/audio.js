// Procedural Web Audio API Sandbox Flight Synthesizer (Engines, Glider Airflow, Touchdown Chirp, Sky Rings)

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;
    this.engineGain = null;
    this.engineOsc = null;
    this.windGain = null;
    this.windFilter = null;
    this.noiseBuffer = null;
    this.lastBeepTime = 0;
  }

  init() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.40;
    this.master.connect(ctx.destination);

    const sampleRate = ctx.sampleRate;
    const buf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;

    // Continuous Engine Core Oscillator
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 260;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0.0;

    this.engineOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();

    // Canopy Airflow Wind Rush + Jet Afterburner Noise Loop
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = this.noiseBuffer;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 400;
    this.windFilter.Q.value = 0.9;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0;

    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSrc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.40, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  suspendEngine() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, now, 0.05);
    this.windGain.gain.setTargetAtTime(0, now, 0.05);
  }

  updateFlightLoop({ specId, throttle, airspeed, isStalling, onGround, timeSec }) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const airRush = Math.min(0.16, (airspeed / 210) * 0.12);

    if (specId === 'Sailplane') {
      // Whisper-quiet electric sustain motor when throttle > 3%, pure wind rush when gliding at 0%
      this.engineOsc.type = 'sine';
      this.engineOsc.frequency.setTargetAtTime(160 + throttle * 210, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(520, now, 0.06);
      this.engineGain.gain.setTargetAtTime(throttle > 0.03 ? 0.02 + throttle * 0.05 : 0.0, now, 0.06);

      this.windFilter.frequency.setTargetAtTime(320 + Math.min(680, airspeed * 5.2), now, 0.08);
      this.windGain.gain.setTargetAtTime(Math.min(0.18, (airspeed / 85) * 0.11), now, 0.08);
    } else if (specId === 'VintageProp' || specId === 'BushProp') {
      const baseHz = specId === 'BushProp' ? 54 : 44;
      const rpmFreq = baseHz + throttle * 64 + Math.min(28, airspeed * 0.14);
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(210 + throttle * 320, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.08 + throttle * 0.14, now, 0.06);

      this.windFilter.frequency.setTargetAtTime(340 + airspeed * 2.2, now, 0.08);
      this.windGain.gain.setTargetAtTime(airRush, now, 0.08);
    } else {
      // Jet turbine + roaring afterburner
      const turbineFreq = 135 + throttle * 195 + Math.min(60, airspeed * 0.15);
      this.engineOsc.type = 'triangle';
      this.engineOsc.frequency.setTargetAtTime(turbineFreq, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(650 + throttle * 900, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.04 + throttle * 0.07, now, 0.06);

      const abBoost = throttle > 0.8 ? (throttle - 0.8) / 0.2 : 0;
      this.windFilter.frequency.setTargetAtTime(240 + throttle * 260 + abBoost * 200, now, 0.06);
      this.windGain.gain.setTargetAtTime(0.04 + throttle * 0.11 + abBoost * 0.18 + airRush * 0.4, now, 0.06);
    }

    // Stall buffet warning chirp
    if (isStalling && !onGround && timeSec - this.lastBeepTime > 0.36) {
      this.lastBeepTime = timeSec;
      this.playTone(720, 0.09, 'square', 0.055);
    }
  }

  playTouchdown(arrested = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    // Crisp tire chirp / arresting cable thump
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(arrested ? 620 : 1280, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.16);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + 0.18);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.19);
  }

  playRingCollect() {
    this.playTone(660, 0.11, 'sine', 0.10);
    setTimeout(() => this.playTone(990, 0.18, 'sine', 0.11), 85);
  }

  playServoClick(up = true) {
    this.playTone(up ? 520 : 390, 0.07, 'triangle', 0.07);
  }

  playGunShot(isProp = false) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(isProp ? 480 : 820, now);
    filter.frequency.exponentialRampToValueAtTime(160, now + 0.07);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + 0.075);
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  playTone(freq, duration, type = 'sine', volume = 0.08) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.002, now + duration);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }
}
