// Чистый синтез звука на Web Audio API без внешних mp3-файлов
const PENTATONIC = [587.33, 659.25, 783.99, 880.0, 987.77, 1174.66]; // D5, E5, G5, A5, B5, D6

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.soundEnabled = true;
    this.ambientEnabled = true;
    this.ambientGain = null;
    this.ambientFilter = null;
    this.ambientSource = null;
    this.currentWeather = 'clear';
  }

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  setConfig(soundEnabled, ambientEnabled, weather) {
    this.soundEnabled = Boolean(soundEnabled);
    this.ambientEnabled = Boolean(ambientEnabled);
    if (weather) this.currentWeather = weather;
    this.syncAmbient();
  }

  playClick() {
    if (!this.soundEnabled || !this.init()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.055);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  playChime(noteIndex = null) {
    if (!this.soundEnabled || !this.init()) return;
    const now = this.ctx.currentTime;
    const freq = noteIndex !== null
      ? PENTATONIC[noteIndex % PENTATONIC.length]
      : PENTATONIC[Math.floor(Math.random() * PENTATONIC.length)];

    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(freq * 2, now);

    const subGain = this.ctx.createGain();
    subGain.gain.setValueAtTime(0.18, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.55);

    osc.connect(gain);
    sub.connect(subGain);
    subGain.connect(gain);
    gain.connect(this.ctx.destination);

    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.58);
    sub.stop(now + 0.58);
  }

  playFluteNote(index, duration = 0.5) {
    if (!this.soundEnabled || !this.init()) return;
    const now = this.ctx.currentTime;
    const freq = PENTATONIC[index % 5];

    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const vibrato = this.ctx.createOscillator();
    const vibGain = this.ctx.createGain();
    const harmGain = this.ctx.createGain();
    const masterGain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.985, now);
    osc.frequency.linearRampToValueAtTime(freq, now + 0.06);

    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);
    harmGain.gain.setValueAtTime(0.08, now);

    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(5.2, now);
    vibGain.gain.setValueAtTime(3.2, now);
    vibrato.connect(vibGain);
    vibGain.connect(osc.frequency);

    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.gain.linearRampToValueAtTime(0.12, now + 0.07);
    masterGain.gain.setValueAtTime(0.11, now + duration - 0.12);
    masterGain.gain.exponentialRampToValueAtTime(0.0008, now + duration);

    osc.connect(masterGain);
    harmonic.connect(harmGain);
    harmGain.connect(masterGain);
    masterGain.connect(this.ctx.destination);

    osc.start(now);
    harmonic.start(now);
    vibrato.start(now);
    osc.stop(now + duration + 0.03);
    harmonic.stop(now + duration + 0.03);
    vibrato.stop(now + duration + 0.03);
  }

  playAnemoDash() {
    if (!this.soundEnabled || !this.init()) return;
    const now = this.ctx.currentTime;

    // Белый шум для шелеста Анемо-ветра
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.42);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.16);
    filter.frequency.exponentialRampToValueAtTime(620, now + 0.42);
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    noise.start(now);

    // Мягкий бирюзовый звон
    this.playChime(4);
  }

  playSuccess() {
    if (!this.soundEnabled || !this.init()) return;
    [0, 2, 4, 5].forEach((n, idx) => {
      setTimeout(() => this.playChime(n), idx * 75);
    });
  }

  playHeart() {
    if (!this.soundEnabled || !this.init()) return;
    this.playChime(2);
    setTimeout(() => this.playChime(4), 90);
  }

  playError() {
    if (!this.soundEnabled || !this.init()) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(190, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.16);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  syncAmbient() {
    if (!this.ctx) return;
    const shouldPlay = this.soundEnabled && this.ambientEnabled;

    if (!shouldPlay) {
      if (this.ambientGain) {
        const now = this.ctx.currentTime;
        this.ambientGain.gain.cancelScheduledValues(now);
        this.ambientGain.gain.linearRampToValueAtTime(0.0001, now + 0.35);
      }
      return;
    }

    if (!this.ambientSource) {
      const bufferSize = this.ctx.sampleRate * 3;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        // Розовый/мягкий шум
        lastOut = (lastOut + 0.04 * white) / 1.04;
        data[i] = lastOut * 2.4;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 550;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.0001;

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      source.start();

      this.ambientSource = source;
      this.ambientFilter = filter;
      this.ambientGain = gain;
    }

    const now = this.ctx.currentTime;
    let targetFreq = 360;
    let targetVol = 0.018;

    if (this.currentWeather === 'rain') {
      targetFreq = 1150;
      targetVol = 0.032;
    } else if (this.currentWeather === 'wind') {
      targetFreq = 580;
      targetVol = 0.026;
    } else if (this.currentWeather === 'snow') {
      targetFreq = 260;
      targetVol = 0.012;
    }

    this.ambientFilter.frequency.linearRampToValueAtTime(targetFreq, now + 0.6);
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.linearRampToValueAtTime(targetVol, now + 0.6);
  }
}
