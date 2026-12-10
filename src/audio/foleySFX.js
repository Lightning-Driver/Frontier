// Procedural Movement, Horse, Wagon & Interaction Foley Synthesizer
// Zero external audio files — all footsteps, hoofbeats, splashes, saddle creaks,
// horse whistles, and wagon wheel rumbles are synthesized via Web Audio API.

import { getMacroWorld } from '../world/macroWorld.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class FoleySFX {
  constructor(soundEngine) {
    this.engine = soundEngine;
    this.nodesReady = false;

    this._stepAccum = 0;
    this._hoofAccum = 0;
    this._ladderAccum = 0;
    this._wagonCreakTimer = 1.2;

    this._wasGrounded = true;
    this._wasMounted = false;
    this._wasCalling = false;
    this._prevY = 0;
    this._fallSpeed = 0;

    this.engine.onReady(() => this._buildWagonLoop());
  }

  _buildWagonLoop() {
    if (this.nodesReady) return;
    const ctx = this.engine.ctx;
    const dest = this.engine.sfxGain;

    // Continuous wooden wagon wheel rumble (brown noise -> lowpass -> gain)
    this.wagonSrc = this.engine.createLoopingNoise('brown');
    this.wagonFilter = ctx.createBiquadFilter();
    this.wagonFilter.type = 'lowpass';
    this.wagonFilter.frequency.value = 180;
    this.wagonGain = ctx.createGain();
    this.wagonGain.gain.value = 0.0001;

    this.wagonSrc.connect(this.wagonFilter);
    this.wagonFilter.connect(this.wagonGain);
    this.wagonGain.connect(dest);

    this.nodesReady = true;
  }

  _detectSurface(pos, feetY) {
    const mw = getMacroWorld();

    // Water check (ocean shoreline or low river/lake bed)
    const coastX = mw.getCoastlineX(pos.z);
    if (pos.x >= coastX - 3 && feetY <= 0.45) return 'water';
    const lake = mw.queryLake(pos.x, pos.z);
    if (lake && lake.normDist < 0.98 && feetY <= lake.lake.waterY + 0.35) return 'water';
    const river = mw.queryRiver(pos.x, pos.z);
    if (river && river.dist < (river.halfWidth || 10) * 0.9 && feetY <= 0.8) return 'water';

    // Settlement cobblestone / timber boardwalk
    for (let i = 0; i < mw.settlements.length; i++) {
      const s = mw.settlements[i];
      if (Math.abs(pos.x - s.x) <= s.radiusX + 10 && Math.abs(pos.z - s.z) <= s.radiusZ + 10) {
        return 'stone';
      }
    }

    const info = mw.samplePoint(pos.x, pos.z);
    const id = info.biome?.id || 'easternSeaboard';
    if (id === 'redRockMesas' || id === 'mountainRidges') return 'gravel';
    return 'dirt';
  }

  update(dt, controller) {
    if (!this.engine.isRunning() || !controller) return;
    if (controller.isInPortraitMode()) {
      if (this.nodesReady) {
        this.wagonGain.gain.setTargetAtTime(0.0001, this.engine.ctx.currentTime, 0.1);
      }
      return;
    }

    const pos = controller.position;
    const feetY = pos.y - (controller.eyeHeight || 1.66);

    // 1. Horse Whistle rising edge
    const calling = !!controller.horseCalling;
    if (calling && !this._wasCalling) {
      this.playHorseWhistle();
    }
    this._wasCalling = calling;

    // 2. Mount / Dismount saddle creak
    const mounted = !!controller.isMounted;
    if (mounted !== this._wasMounted) {
      this.playSaddleCreak();
    }
    this._wasMounted = mounted;

    // 3. Wagon Driving Foley
    if (controller.activeWagon && this.nodesReady) {
      const wSpeed = Math.abs(controller.activeWagon.speed || 0);
      const speedNorm = clamp(wSpeed / 12, 0, 1);
      const now = this.engine.ctx.currentTime;
      this.wagonGain.gain.setTargetAtTime(speedNorm * 0.18, now, 0.2);
      this.wagonFilter.frequency.setTargetAtTime(110 + speedNorm * 160, now, 0.2);

      if (wSpeed > 0.6) {
        this._wagonCreakTimer -= dt * (0.6 + speedNorm * 1.4);
        if (this._wagonCreakTimer <= 0) {
          this.playWoodCreak(0.4 + speedNorm * 0.6);
          this._wagonCreakTimer = 0.8 + Math.random() * 1.6;
        }
        // Also play harnessed horse hoofbeats
        const surface = this._detectSurface(pos, feetY);
        this._hoofAccum += wSpeed * dt;
        const stride = 2.1;
        if (this._hoofAccum >= stride) {
          this._hoofAccum -= stride;
          this.playHoofbeat(surface, speedNorm * 0.85);
        }
      }
      return;
    } else if (this.nodesReady) {
      this.wagonGain.gain.setTargetAtTime(0.0001, this.engine.ctx.currentTime, 0.12);
    }

    // Skip footsteps/jumps in dev fly mode
    if (controller.devMode) return;

    // 4. Mounted Horse Hoofbeats & Landing
    if (mounted) {
      const hSpeed = Math.abs(controller._horseSpeed || 0);
      const grounded = !!controller._horseGrounded;

      if (!grounded) {
        this._fallSpeed = Math.max(this._fallSpeed, -(pos.y - this._prevY) / Math.max(dt, 0.001));
      } else if (!this._wasGrounded && this._fallSpeed > 2.2) {
        const surface = this._detectSurface(pos, feetY);
        this.playHoofbeat(surface, clamp(this._fallSpeed / 10, 0.5, 1.0));
        this._fallSpeed = 0;
      }
      this._wasGrounded = grounded;
      this._prevY = pos.y;

      if (grounded && hSpeed > 0.35) {
        const surface = this._detectSurface(pos, feetY);
        // Stride distance tightens slightly at trot/canter/gallop for authentic cadence
        const stride = hSpeed > 11 ? 2.45 : hSpeed > 6 ? 2.05 : 1.55;
        this._hoofAccum += hSpeed * dt;
        if (this._hoofAccum >= stride) {
          this._hoofAccum -= stride;
          const intensity = clamp(0.62 + (hSpeed / 18) * 0.38, 0.62, 1.0);
          this.playHoofbeat(surface, intensity);
        }
      }
      return;
    }

    // 5. On-Foot Ladder Climbing
    if (controller._onLadder) {
      const dy = Math.abs(pos.y - this._prevY);
      this._prevY = pos.y;
      this._ladderAccum += dy;
      if (this._ladderAccum >= 0.48) {
        this._ladderAccum -= 0.48;
        this.playLadderStep();
      }
      return;
    }

    // 6. On-Foot Jump / Landing & Footsteps
    const grounded = !!controller.grounded;
    if (!grounded && this._wasGrounded && (controller.velocity?.y || 0) > 2.0) {
      this.playJump();
    }
    if (!grounded) {
      this._fallSpeed = Math.max(this._fallSpeed, -(pos.y - this._prevY) / Math.max(dt, 0.001));
    } else if (!this._wasGrounded && this._fallSpeed > 2.4) {
      const surface = this._detectSurface(pos, feetY);
      this.playFootstep(surface, clamp(this._fallSpeed / 9, 0.55, 1.0));
      this._fallSpeed = 0;
    }
    this._wasGrounded = grounded;
    this._prevY = pos.y;

    const hSpeed = controller._lastHorizontalSpeed || 0;
    if (grounded && hSpeed > 0.4) {
      const surface = this._detectSurface(pos, feetY);
      const stride = controller._isSprinting ? 2.15 : 1.68;
      this._stepAccum += hSpeed * dt;
      if (this._stepAccum >= stride) {
        this._stepAccum -= stride;
        const intensity = controller._isSprinting ? 0.85 : 0.55;
        this.playFootstep(surface, intensity);
      }
    }
  }

  playFootstep(surface = 'dirt', intensity = 0.6) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    // Use full-scale white noise shaped by warm filters so short transients are clearly audible
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers.white;

    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (surface === 'stone') {
      filter.type = 'bandpass';
      filter.frequency.value = 780 + Math.random() * 200;
      filter.Q.value = 1.6;
      gain.gain.setValueAtTime(0.11 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    } else if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 760 + Math.random() * 300;
      filter.Q.value = 0.8;
      gain.gain.setValueAtTime(0.14 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.20);
    } else if (surface === 'gravel') {
      filter.type = 'bandpass';
      filter.frequency.value = 1050 + Math.random() * 280;
      filter.Q.value = 1.1;
      gain.gain.setValueAtTime(0.10 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    } else {
      // dirt / grass
      filter.type = 'lowpass';
      filter.frequency.value = 460 + Math.random() * 150;
      gain.gain.setValueAtTime(0.13 * intensity, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    }

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.sfxGain);
    src.start(now, Math.random() * 3.0, 0.25);
  }

  playHoofbeat(surface = 'dirt', intensity = 0.7) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;

    // 1. Warm woody/earthy hoof thud (180–260 Hz -> 85 Hz so it's clearly audible on all speakers)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    const baseF = surface === 'stone' ? 310 : 195;
    osc.frequency.setValueAtTime(baseF + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.075);
    oscGain.gain.setValueAtTime(0.24 * intensity, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(oscGain);
    oscGain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.10);

    // 2. Full-scale filtered noise transient for authentic clip-clop / dirt thump / water splash
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers.white;
    const filter = ctx.createBiquadFilter();
    const nGain = ctx.createGain();

    if (surface === 'stone') {
      filter.type = 'bandpass';
      filter.frequency.value = 980 + Math.random() * 240;
      filter.Q.value = 2.4;
      nGain.gain.setValueAtTime(0.22 * intensity, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    } else if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 820 + Math.random() * 280;
      filter.Q.value = 0.8;
      nGain.gain.setValueAtTime(0.24 * intensity, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = 480 + Math.random() * 180;
      filter.Q.value = 1.2;
      nGain.gain.setValueAtTime(0.20 * intensity, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    }

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.engine.sfxGain);
    src.start(now, Math.random() * 3.0, 0.26);
  }

  playJump() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers.pink;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(720, now + 0.14);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.sfxGain);
    src.start(now, Math.random() * 3.0, 0.18);
  }

  playLadderStep() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220 + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(90, now + 0.06);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    osc.connect(gain);
    gain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  playSaddleCreak() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(98, now + 0.18);
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 4.0;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.08, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playWoodCreak(intensity = 0.6) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    const f0 = 180 + Math.random() * 90;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * 0.72, now + 0.24);
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 5.0;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.055 * intensity, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.28);
  }

  playHorseWhistle() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    // Classic two-tone frontier horse whistle
    osc.frequency.setValueAtTime(1380, now);
    osc.frequency.exponentialRampToValueAtTime(1920, now + 0.16);
    osc.frequency.setValueAtTime(1920, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(1520, now + 0.42);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.setValueAtTime(0.11, now + 0.34);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);

    osc.connect(gain);
    gain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.50);
  }

  playCoinClink() {
    if (!this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const freqs = [2480, 3320];
    for (let i = 0; i < freqs.length; i++) {
      const t0 = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freqs[i], t0);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.96, t0 + 0.16);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.11, t0 + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
      osc.connect(gain);
      gain.connect(this.engine.sfxGain);
      osc.start(t0);
      osc.stop(t0 + 0.21);
    }
  }

  playGoldPanSplash(level = 0) {
    if (!this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    // Watery gravel swish
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers.pink || this.engine.noiseBuffers.white;
    const flt = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(level >= 2 ? 1450 : 980, now);
    flt.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    flt.Q.value = 1.8;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
    src.connect(flt);
    flt.connect(gain);
    gain.connect(this.engine.sfxGain);
    src.start(now, Math.random() * 2.5, 0.25);

    // Bright golden chime when hitting the Gold Rim sweet spot
    if (level >= 2) {
      const osc = ctx.createOscillator();
      const g2 = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1760, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(2640, now + 0.14);
      g2.gain.setValueAtTime(0.0001, now + 0.02);
      g2.gain.linearRampToValueAtTime(0.09, now + 0.04);
      g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      osc.connect(g2);
      g2.connect(this.engine.sfxGain);
      osc.start(now + 0.02);
      osc.stop(now + 0.24);
    }
  }

  playConsumeSound(kind = 'eat') {
    if (!this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    if (kind === 'drink') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(580, now + 0.09);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.18);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
      osc.connect(gain);
      gain.connect(this.engine.sfxGain);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (kind === 'campfire') {
      const src = ctx.createBufferSource();
      src.buffer = this.engine.noiseBuffers.brown || this.engine.noiseBuffers.white;
      const flt = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      flt.type = 'bandpass';
      flt.frequency.value = 1100;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
      src.connect(flt);
      flt.connect(gain);
      gain.connect(this.engine.sfxGain);
      src.start(now, Math.random() * 2.5, 0.36);
    } else {
      const src = ctx.createBufferSource();
      src.buffer = this.engine.noiseBuffers.pink || this.engine.noiseBuffers.white;
      const flt = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      flt.type = 'lowpass';
      flt.frequency.value = kind === 'bandage' ? 1600 : 880;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      src.connect(flt);
      flt.connect(gain);
      gain.connect(this.engine.sfxGain);
      src.start(now, Math.random() * 2.5, 0.19);
    }
  }

  playHurtSound() {
    if (!this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);
    osc.connect(gain);
    gain.connect(this.engine.sfxGain);
    osc.start(now);
    osc.stop(now + 0.27);
  }
}
