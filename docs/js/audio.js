// Procedural Web Audio API flight & combat synthesizer (zero external sound assets required)

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.initialized = false;
    this.engineGain = null;
    this.engineOsc = null;
    this.afterburnerGain = null;
    this.seekerOsc = null;
    this.seekerGain = null;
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
    this.master.gain.value = this.muted ? 0 : 0.42;
    this.master.connect(ctx.destination);

    // Create 2-second white noise buffer for jet roar, missiles, and explosions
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

    // Jet / Afterburner Roar Noise Loop
    const abSrc = ctx.createBufferSource();
    abSrc.buffer = this.noiseBuffer;
    abSrc.loop = true;
    this.abFilter = ctx.createBiquadFilter();
    this.abFilter.type = 'bandpass';
    this.abFilter.frequency.value = 320;
    this.abFilter.Q.value = 0.8;
    this.afterburnerGain = ctx.createGain();
    this.afterburnerGain.gain.value = 0.0;

    abSrc.connect(this.abFilter);
    this.abFilter.connect(this.afterburnerGain);
    this.afterburnerGain.connect(this.master);
    abSrc.start();

    // IR Seeker Tone Oscillator
    this.seekerOsc = ctx.createOscillator();
    this.seekerOsc.type = 'square';
    this.seekerOsc.frequency.value = 440;
    this.seekerGain = ctx.createGain();
    this.seekerGain.gain.value = 0.0;
    this.seekerOsc.connect(this.seekerGain);
    this.seekerGain.connect(this.master);
    this.seekerOsc.start();

    this.initialized = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  suspendEngine() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, now, 0.05);
    this.afterburnerGain.gain.setTargetAtTime(0, now, 0.05);
    this.seekerGain.gain.setTargetAtTime(0, now, 0.03);
  }

  updateFlightLoop({ specId, throttle, speed, isStalling, lockState, timeSec }) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    if (specId === 'VintageProp') {
      // Deep piston rumble
      const rpmFreq = 46 + throttle * 64 + Math.min(30, speed * 0.12);
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(rpmFreq, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(220 + throttle * 320, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.11 + throttle * 0.14, now, 0.06);
      this.afterburnerGain.gain.setTargetAtTime(0.03 + (speed / 220) * 0.05, now, 0.08);
    } else {
      // Turbine whine + roaring afterburner
      const turbineFreq = 135 + throttle * 195 + Math.min(60, speed * 0.15);
      this.engineOsc.type = 'triangle';
      this.engineOsc.frequency.setTargetAtTime(turbineFreq, now, 0.06);
      this.engineFilter.frequency.setTargetAtTime(650 + throttle * 900, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.07, now, 0.06);

      const abBoost = throttle > 0.8 ? (throttle - 0.8) / 0.2 : 0;
      this.abFilter.frequency.setTargetAtTime(240 + throttle * 260 + abBoost * 180, now, 0.06);
      this.afterburnerGain.gain.setTargetAtTime(0.06 + throttle * 0.12 + abBoost * 0.18, now, 0.06);
    }

    // IR Missile Seeker Tone: 'tracking' = pulsing low growl, 'locked' = steady high tone
    if (lockState === 'locked') {
      this.seekerOsc.frequency.setTargetAtTime(980, now, 0.02);
      this.seekerGain.gain.setTargetAtTime(0.045, now, 0.02);
    } else if (lockState === 'tracking') {
      const growl = 310 + Math.sin(timeSec * 38) * 55;
      this.seekerOsc.frequency.setValueAtTime(growl, now);
      this.seekerGain.gain.setTargetAtTime(0.024, now, 0.03);
    } else {
      this.seekerGain.gain.setTargetAtTime(0.0, now, 0.03);
    }

    // Stall warning chirp
    if (isStalling && timeSec - this.lastBeepTime > 0.34) {
      this.lastBeepTime = timeSec;
      this.playTone(740, 0.11, 'square', 0.07);
    }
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
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.005, now + 0.075);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.08);
  }

  playMissileLaunch() {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350, now);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.55);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.008, now + 0.58);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + 0.6);
  }

  playExplosion(intensity = 1.0) {
    if (!this.initialized || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.65 + intensity * 0.45;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(65, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(Math.min(0.55, 0.36 * intensity), now);
    gain.gain.exponentialRampToValueAtTime(0.004, now + dur);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playHitConfirm() {
    this.playTone(1320, 0.055, 'sine', 0.09);
  }

  playIncomingWarning() {
    this.playTone(1080, 0.08, 'sawtooth', 0.08);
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
