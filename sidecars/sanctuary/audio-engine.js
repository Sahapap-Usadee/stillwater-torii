/* 100% Offline Procedural Web Audio API Zen Soundscape Engine */
(() => {
  'use strict';

  // Japanese Hirajoshi pentatonic glass wind-chime frequencies (Hz)
  const FURIN_NOTES = [587.33, 659.25, 698.46, 880.0, 932.33, 1174.66];

  class ZenAudioEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.tideGain = null;
      this.rainGain = null;
      this.enabled = false;
      this.volumes = { tide: 0.44, rain: 0, chime: 0.36, complete: 0.55 };
      this.chimeTimer = null;
      this.dropTimer = null;
    }

    _ensureContext() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
        return this.ctx;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      const ctx = new AC();
      this.ctx = ctx;

      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);

      // Shared 4-second looping pink-noise buffer for Tide & Rain
      const bufSize = ctx.sampleRate * 4;
      const noiseBuf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.032;
        b6 = white * 0.115926;
      }

      // 1. Shallow Tide wash (slow LFO breathing low-pass filter)
      const tideSrc = ctx.createBufferSource();
      tideSrc.buffer = noiseBuf;
      tideSrc.loop = true;
      const tideFilter = ctx.createBiquadFilter();
      tideFilter.type = 'lowpass';
      tideFilter.frequency.value = 340;
      tideFilter.Q.value = 0.8;
      const tideLfo = ctx.createOscillator();
      tideLfo.frequency.value = 0.11;
      const tideLfoGain = ctx.createGain();
      tideLfoGain.gain.value = 155;
      tideLfo.connect(tideLfoGain);
      tideLfoGain.connect(tideFilter.frequency);
      this.tideGain = ctx.createGain();
      this.tideGain.gain.value = this.volumes.tide * 0.55;
      tideSrc.connect(tideFilter);
      tideFilter.connect(this.tideGain);
      this.tideGain.connect(this.master);
      tideSrc.start();
      tideLfo.start();

      // 2. Soft Lotus Rain bed (gentle bandpass mist)
      const rainSrc = ctx.createBufferSource();
      rainSrc.buffer = noiseBuf;
      rainSrc.loop = true;
      const rainFilter = ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1900;
      rainFilter.Q.value = 0.65;
      this.rainGain = ctx.createGain();
      this.rainGain.gain.value = this.volumes.rain * 0.32;
      rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.master);
      rainSrc.start();

      return ctx;
    }

    setEnabled(on) {
      this.enabled = Boolean(on);
      if (this.enabled) {
        const ctx = this._ensureContext();
        if (!ctx) return;
        this.master.gain.setTargetAtTime(0.85, ctx.currentTime, 0.25);
        this._startSchedulers();
      } else {
        if (this.ctx && this.master) {
          this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        }
        this._stopSchedulers();
      }
    }

    setVolumes(vols) {
      this.volumes = { ...this.volumes, ...vols };
      if (!this.ctx) return;
      const t = this.ctx.currentTime;
      if (this.tideGain) this.tideGain.gain.setTargetAtTime(this.volumes.tide * 0.55, t, 0.12);
      if (this.rainGain) this.rainGain.gain.setTargetAtTime(this.volumes.rain * 0.32, t, 0.12);
    }

    _startSchedulers() {
      this._stopSchedulers();
      const scheduleChime = () => {
        if (!this.enabled) return;
        if (this.volumes.chime > 0.04) this.playFurinChime(this.volumes.chime * 0.45);
        this.chimeTimer = setTimeout(scheduleChime, 4500 + Math.random() * 8500);
      };
      this.chimeTimer = setTimeout(scheduleChime, 2600 + Math.random() * 4000);

      const scheduleDrop = () => {
        if (!this.enabled) return;
        if (this.volumes.rain > 0.08) this.playWaterDrop(this.volumes.rain * 0.22);
        this.dropTimer = setTimeout(scheduleDrop, 700 + Math.random() * 1900);
      };
      this.dropTimer = setTimeout(scheduleDrop, 900);
    }

    _stopSchedulers() {
      if (this.chimeTimer) clearTimeout(this.chimeTimer);
      if (this.dropTimer) clearTimeout(this.dropTimer);
      this.chimeTimer = null;
      this.dropTimer = null;
    }

    playWaterDrop(level = 0.14) {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      const base = 780 + Math.random() * 520;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base, now);
      osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.065);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(level, now + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    playFurinChime(level = null) {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const vol = level ?? Math.max(0.15, this.volumes.chime * 0.55);
      const now = ctx.currentTime;
      const freq = FURIN_NOTES[Math.floor(Math.random() * FURIN_NOTES.length)];
      // Fundamental + glassy inharmonic partial
      for (const [mult, amp, dec] of [[1, 1.0, 1.8], [2.76, 0.28, 0.85]]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * mult, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(vol * amp * 0.22, now + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dec);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dec + 0.05);
      }
    }

    // Authentic bamboo Shishi-odoshi hollow wood knock + subtle temple bell bloom
    playBambooKnock(level = null) {
      const ctx = this._ensureContext();
      if (!ctx) return;
      const vol = level ?? Math.max(0.2, this.volumes.complete * 0.7);
      const now = ctx.currentTime;

      // Hollow bamboo knock
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(195, now + 0.085);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(vol * 0.42, now + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.22);

      // Gentle resonant water chime tail 160ms later
      const bell = ctx.createOscillator();
      const bg = ctx.createGain();
      bell.type = 'sine';
      bell.frequency.setValueAtTime(880, now + 0.14);
      bg.gain.setValueAtTime(0.0001, now + 0.14);
      bg.gain.linearRampToValueAtTime(vol * 0.14, now + 0.16);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 1.6);
      bell.connect(bg);
      bg.connect(ctx.destination);
      bell.start(now + 0.14);
      bell.stop(now + 1.65);
    }
  }

  window.ZenAudioEngine = ZenAudioEngine;
})();
