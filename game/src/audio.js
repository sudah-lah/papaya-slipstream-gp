// Procedural WebAudio for Papaya Slipstream GP: engine hum that tracks the
// player's speed, drift screech, countdown beeps, item jingles and a breezy
// island music loop. No audio files; everything is synthesized, and nothing
// starts until the first user gesture.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = 0;
    this.noteIndex = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.55;
    this.master.connect(this.ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows speed.
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 700;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 70;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 35;
    this.engineOsc.connect(this.engineFilter);
    this.engineOsc2.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineOsc2.start();

    // Skid: looped filtered noise, gain follows drift.
    const noiseLen = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuffer = buffer;
    this.skidSource = this.ctx.createBufferSource();
    this.skidSource.buffer = buffer;
    this.skidSource.loop = true;
    const skidFilter = this.ctx.createBiquadFilter();
    skidFilter.type = 'bandpass';
    skidFilter.frequency.value = 1400;
    skidFilter.Q.value = 2.2;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    this.skidSource.connect(skidFilter);
    skidFilter.connect(this.skidGain);
    this.skidGain.connect(this.master);
    this.skidSource.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }

  // Called every frame with the player's state.
  update(dt, speedRatio, drifting, racing) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 62 + Math.abs(speedRatio) * 215;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(rpm / 2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(500 + Math.abs(speedRatio) * 1600, t, 0.08);
    this.engineGain.gain.setTargetAtTime(racing ? 0.055 : 0.0, t, 0.12);
    this.skidGain.gain.setTargetAtTime(drifting && racing ? 0.05 : 0, t, 0.06);
    if (racing && !this.muted) this.playMusic(dt);
  }

  // A light marimba-ish loop: pentatonic melody over a soft bass pulse.
  playMusic(dt) {
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;
    this.musicTimer = 0.215;
    const melody = [523, 587, 659, 784, 659, 587, 523, 440, 523, 659, 784, 880, 784, 659, 587, 523];
    const bass = [131, 0, 196, 0, 147, 0, 196, 0, 131, 0, 196, 0, 175, 0, 147, 0];
    const i = this.noteIndex % 16;
    this.noteIndex++;
    this.tone(melody[i], 0.19, 'triangle', 0.045);
    if (bass[i]) this.tone(bass[i], 0.34, 'sine', 0.07);
  }

  tone(freq, dur, type = 'sine', vol = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  noise(dur, vol, filterFreq, slideTo = null) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t);
    if (slideTo) filter.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  beep(final) {
    this.tone(final ? 880 : 440, final ? 0.55 : 0.22, 'square', 0.09);
  }

  pickup() {
    [659, 880, 1175].forEach((f, i) => this.tone(f, 0.16, 'triangle', 0.1, null, i * 0.06));
  }

  boost(big) {
    this.noise(big ? 0.7 : 0.45, 0.14, 500, 2400);
    this.tone(big ? 330 : 392, 0.4, 'sawtooth', 0.05, big ? 990 : 784);
  }

  rocket() {
    this.noise(0.8, 0.12, 900, 3200);
  }

  hit() {
    this.tone(160, 0.35, 'square', 0.14, 55);
    this.noise(0.3, 0.12, 700, 180);
  }

  shieldBlock() {
    this.tone(1180, 0.3, 'sine', 0.12, 1560);
  }

  lap(finalLap) {
    const notes = finalLap ? [784, 988, 1175, 1568] : [659, 880];
    notes.forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.11, null, i * 0.09));
  }

  finish() {
    [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.12, null, i * 0.13));
  }

  bump() {
    this.tone(110, 0.12, 'square', 0.07, 70);
  }
}
