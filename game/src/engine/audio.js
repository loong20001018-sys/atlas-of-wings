import { clamp } from './math3d.js';

/**
 * Procedural WebAudio flight sound engine (zero external audio files).
 * Synthesizes aircraft-specific engine hum (propeller, twin-prop, jet turbine, glider air),
 * dynamic wind rush, ring-pass harmonic chime, stall horn, touchdown thump, and victory chord.
 * Strictly initializes on user gesture.
 */
export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.muted = false;
    this.active = false;
    this.lastStallBeep = 0;
  }

  unlock() {
    if (this.muted || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.22;
      this.master.connect(this.ctx.destination);

      // Continuous engine tone layer
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0001;
      const engineFilter = this.ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      this.engineGain.connect(engineFilter);
      engineFilter.connect(this.master);

      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 68;
      this.engineOsc.connect(this.engineGain);
      this.engineOsc.start();

      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 136;
      this.engineOsc2.connect(this.engineGain);
      this.engineOsc2.start();

      // Procedural filtered white-noise wind rush
      const bufferSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noiseSrc = this.ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 480;
      this.windFilter.Q.value = 0.9;

      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0.0001;

      noiseSrc.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master);
      noiseSrc.start();

      this.active = true;
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.22, this.ctx.currentTime, 0.04);
    }
    return this.muted;
  }

  silenceFlightLoop() {
    if (!this.active || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08);
    this.windGain.gain.setTargetAtTime(0.0001, now, 0.08);
  }

  updateFlight(flight, aircraft, weather) {
    if (!this.active || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const speedRatio = clamp(flight.speed / Math.max(aircraft.flight.maxSpeed, 120), 0.1, 1.2);
    const thr = clamp(flight.throttle, 0, 1);

    if (aircraft.engineType === 'glider') {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.1);
    } else if (aircraft.engineType === 'jet') {
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(110 + thr * 145 + speedRatio * 40, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(220 + thr * 290, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.09 + thr * 0.11, now, 0.06);
    } else if (aircraft.engineType === 'twinprop') {
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(52 + thr * 58, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(55 + thr * 60, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.11 + thr * 0.12, now, 0.06);
    } else {
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.setTargetAtTime(58 + thr * 76 + speedRatio * 18, now, 0.06);
      this.engineOsc2.frequency.setTargetAtTime(116 + thr * 152, now, 0.06);
      this.engineGain.gain.setTargetAtTime(0.08 + thr * 0.11, now, 0.06);
    }

    const windIntensity = clamp(speedRatio * 0.18 + weather.turbulence * 0.12, 0.02, 0.34);
    this.windFilter.frequency.setTargetAtTime(320 + speedRatio * 960 + weather.turbulence * 260, now, 0.08);
    this.windGain.gain.setTargetAtTime(windIntensity, now, 0.08);

    // Periodic stall warning chirp
    if (flight.stallWarning && now - this.lastStallBeep > 0.42) {
      this.lastStallBeep = now;
      this.playBeep(880, 0.11, 'square', 0.12);
    }
  }

  playBeep(freq, duration, type = 'sine', volume = 0.18) {
    if (!this.active || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    g.gain.setValueAtTime(volume, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playRingChime(isPerfect = false) {
    if (!this.active || !this.ctx || this.muted) return;
    const base = isPerfect ? 659.25 : 523.25;
    this.playBeep(base, 0.18, 'triangle', 0.24);
    setTimeout(() => this.playBeep(base * 1.25, 0.22, 'triangle', 0.22), 70);
    if (isPerfect) {
      setTimeout(() => this.playBeep(base * 1.5, 0.28, 'sine', 0.2), 140);
    }
  }

  playLandingSuccess() {
    if (!this.active || !this.ctx || this.muted) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playBeep(n, 0.32, 'triangle', 0.2), idx * 95);
    });
  }

  playCrash() {
    if (!this.active || !this.ctx || this.muted) return;
    this.playBeep(110, 0.38, 'sawtooth', 0.28);
    this.playBeep(68, 0.48, 'triangle', 0.3);
  }
}
