// Core Procedural Web Audio API Engine
// Zero external audio assets — all noise buffers and gain buses are synthesized once at startup.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.ambientGain = null;
    this.sfxGain = null;

    this.noiseBuffers = null;
    this.initialized = false;
    this.muted = false;
    this.masterVolume = 0.58;
    this.ambientVolume = 0.68;
    this.sfxVolume = 0.62;

    this._onUnlockCallbacks = [];
    this._bindUnlockListeners();
  }

  _bindUnlockListeners() {
    const unlock = () => {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.initialized && this.ctx && this.ctx.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
        window.removeEventListener('click', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('click', unlock, true);
  }

  onReady(cb) {
    if (this.initialized) {
      cb(this);
    } else {
      this._onUnlockCallbacks.push(cb);
    }
  }

  ensureInitialized() {
    if (this.initialized) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      this.ctx = new AudioCtx();
    } catch {
      return false;
    }

    // Master bus -> gentle dynamics compressor -> destination (prevents clipping during loud gusts/hooves)
    const compressor = this.ctx.createDynamicsCompressor();
    compressor.threshold.value = -10;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.006;
    compressor.release.value = 0.18;

    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.gain.value = this.ambientVolume;

    // Gentle warmth lowpass on ambient bus so wind/water/nature always feel soft and calming
    this.ambientWarmthFilter = this.ctx.createBiquadFilter();
    this.ambientWarmthFilter.type = 'lowpass';
    this.ambientWarmthFilter.frequency.value = 3400;
    this.ambientWarmthFilter.Q.value = 0.5;

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = this.sfxVolume;

    this.ambientGain.connect(this.ambientWarmthFilter);
    this.ambientWarmthFilter.connect(this.masterGain);
    this.sfxGain.connect(this.masterGain);
    this.masterGain.connect(compressor);
    compressor.connect(this.ctx.destination);

    this.noiseBuffers = this._createNoiseBuffers();
    this.initialized = true;

    for (const cb of this._onUnlockCallbacks) {
      try {
        cb(this);
      } catch (err) {
        console.warn('[SoundEngine] onReady callback error:', err);
      }
    }
    this._onUnlockCallbacks.length = 0;
    return true;
  }

  _createNoiseBuffers() {
    const sr = this.ctx.sampleRate;
    const len = sr * 4; // 4-second seamless noise loops

    // 1. White noise
    const white = this.ctx.createBuffer(1, len, sr);
    const wd = white.getChannelData(0);
    for (let i = 0; i < len; i++) {
      wd[i] = Math.random() * 2 - 1;
    }

    // 2. Pink noise (Paul Kellet's filter — warm, natural wind/water/foliage)
    const pink = this.ctx.createBuffer(1, len, sr);
    const pd = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.055;
      b6 = w * 0.115926;
    }

    // 3. Brown noise (deep low-frequency rumble for ocean surf, waterfalls, wagon wheels)
    const brown = this.ctx.createBuffer(1, len, sr);
    const bd = brown.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.02 * w) / 1.02;
      bd[i] = lastOut * 3.2;
    }

    return { white, pink, brown };
  }

  createLoopingNoise(type = 'pink') {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffers[type] || this.noiseBuffers.pink;
    src.loop = true;
    // Randomize start offset so multiple layers never phase-lock
    src.start(0, Math.random() * 3.5);
    return src;
  }

  setMuted(muted) {
    this.muted = !!muted;
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
    }
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  setMasterVolume(vol) {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  isRunning() {
    return !!(this.initialized && this.ctx && this.ctx.state === 'running' && !this.muted);
  }
}
