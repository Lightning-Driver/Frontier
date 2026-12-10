// Procedural Multi-Biome Ambient Soundscape & Wildlife Synthesizer
// Smoothly crossfades wind character, ocean surf, rivers/waterfalls, night crickets,
// campfire crackles, and biome-authentic wildlife calls across the 40 km x 25 km frontier.

import * as THREE from 'three';
import { getMacroWorld } from '../world/macroWorld.js';

// Per-biome calming wind & gentle air profiles (wide, soft Q — like soothing pink/white noise)
const BIOME_PROFILES = {
  ocean: {
    windGain: 0.14,
    windFreq: 320,
    windQ: 0.55,
    whistleGain: 0.04,
    whistleFreq: 900,
    whistleQ: 0.6,
    cricketWeight: 0.08
  },
  easternSeaboard: {
    windGain: 0.11,
    windFreq: 290,
    windQ: 0.55,
    whistleGain: 0.035,
    whistleFreq: 1050,
    whistleQ: 0.55,
    cricketWeight: 0.55
  },
  rollingBorderlands: {
    windGain: 0.11,
    windFreq: 280,
    windQ: 0.55,
    whistleGain: 0.04,
    whistleFreq: 1200,
    whistleQ: 0.55,
    cricketWeight: 0.75
  },
  denseForest: {
    windGain: 0.10,
    windFreq: 260,
    windQ: 0.55,
    // Soft pine-needle canopy whisper
    whistleGain: 0.075,
    whistleFreq: 1550,
    whistleQ: 0.5,
    cricketWeight: 0.65
  },
  greatPlains: {
    windGain: 0.15,
    windFreq: 340,
    windQ: 0.65,
    // Gentle open-sky grass air
    whistleGain: 0.06,
    whistleFreq: 1250,
    whistleQ: 0.65,
    cricketWeight: 0.7
  },
  redRockMesas: {
    windGain: 0.13,
    windFreq: 300,
    windQ: 0.85,
    // Warm, dry desert hush (soft, never shrill)
    whistleGain: 0.055,
    whistleFreq: 760,
    whistleQ: 1.05,
    cricketWeight: 0.35
  },
  mountainRidges: {
    windGain: 0.17,
    windFreq: 380,
    windQ: 0.75,
    // Cool, expansive alpine air
    whistleGain: 0.075,
    whistleFreq: 1050,
    whistleQ: 0.95,
    cricketWeight: 0.05
  }
};

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class BiomeAmbience {
  constructor(soundEngine, { animatedFlames = [] } = {}) {
    this.engine = soundEngine;
    this.animatedFlames = animatedFlames;
    this.nodesReady = false;

    this._sampleTimer = 0;
    this._wildlifeTimer = 3.5 + Math.random() * 4.0;
    this._crackleTimer = 0;
    this._gustPhase = Math.random() * Math.PI * 2;
    this._wavePhase = Math.random() * Math.PI * 2;

    // Cached environmental state (updated ~4 Hz to keep CPU overhead near zero)
    this._state = {
      biomeId: 'easternSeaboard',
      windGain: 0.16,
      windFreq: 340,
      windQ: 1.0,
      whistleGain: 0.05,
      whistleFreq: 1100,
      whistleQ: 1.5,
      oceanFactor: 0,
      riverFactor: 0,
      waterfallFactor: 0,
      campfireFactor: 0,
      cricketWeight: 0.75,
      nightFactor: 0,
      inSettlement: false,
      altitudeBoost: 0
    };

    this.engine.onReady(() => this._buildGraph());
  }

  _buildGraph() {
    if (this.nodesReady) return;
    const ctx = this.engine.ctx;
    const dest = this.engine.ambientGain;

    // 1. Primary Frontier Wind (pink noise -> bandpass -> gain)
    this.windSrc = this.engine.createLoopingNoise('pink');
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 340;
    this.windFilter.Q.value = 1.1;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.0001;
    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(dest);

    // 2. Secondary Canopy Rustle / Canyon Whistle / Alpine Howl
    this.whistleSrc = this.engine.createLoopingNoise('pink');
    this.whistleFilter = ctx.createBiquadFilter();
    this.whistleFilter.type = 'bandpass';
    this.whistleFilter.frequency.value = 1100;
    this.whistleFilter.Q.value = 1.6;
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0.0001;
    this.whistleSrc.connect(this.whistleFilter);
    this.whistleFilter.connect(this.whistleGain);
    this.whistleGain.connect(dest);

    // 3. Atlantic Ocean Surf (brown noise -> lowpass -> wave-modulated gain)
    this.oceanSrc = this.engine.createLoopingNoise('brown');
    this.oceanFilter = ctx.createBiquadFilter();
    this.oceanFilter.type = 'lowpass';
    this.oceanFilter.frequency.value = 320;
    this.oceanGain = ctx.createGain();
    this.oceanGain.gain.value = 0.0001;
    this.oceanSrc.connect(this.oceanFilter);
    this.oceanFilter.connect(this.oceanGain);
    this.oceanGain.connect(dest);

    // 4. River / Creek Flow & Waterfall Rush
    this.waterSrc = this.engine.createLoopingNoise('pink');
    this.waterFilter = ctx.createBiquadFilter();
    this.waterFilter.type = 'bandpass';
    this.waterFilter.frequency.value = 820;
    this.waterFilter.Q.value = 0.65;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0.0001;
    this.waterSrc.connect(this.waterFilter);
    this.waterFilter.connect(this.waterGain);
    this.waterGain.connect(dest);

    // 5. Campfire Warm Bed (brown noise -> lowpass -> gain)
    this.fireSrc = this.engine.createLoopingNoise('brown');
    this.fireFilter = ctx.createBiquadFilter();
    this.fireFilter.type = 'lowpass';
    this.fireFilter.frequency.value = 210;
    this.fireGain = ctx.createGain();
    this.fireGain.gain.value = 0.0001;
    this.fireSrc.connect(this.fireFilter);
    this.fireFilter.connect(this.fireGain);
    this.fireGain.connect(dest);

    // 6. Night Crickets Chorus (dual detuned high oscillators with rhythmic AM)
    this.cricketOsc1 = ctx.createOscillator();
    this.cricketOsc1.type = 'sine';
    this.cricketOsc1.frequency.value = 4280;
    this.cricketOsc2 = ctx.createOscillator();
    this.cricketOsc2.type = 'sine';
    this.cricketOsc2.frequency.value = 4345;

    this.cricketLfo = ctx.createOscillator();
    this.cricketLfo.type = 'sine';
    this.cricketLfo.frequency.value = 6.5; // chirp pulse rate
    this.cricketLfoGain = ctx.createGain();
    this.cricketLfoGain.gain.value = 0.5;

    this.cricketPulseGain = ctx.createGain();
    this.cricketPulseGain.gain.value = 0.5;
    this.cricketLfo.connect(this.cricketLfoGain);
    this.cricketLfoGain.connect(this.cricketPulseGain.gain);

    this.cricketMasterGain = ctx.createGain();
    this.cricketMasterGain.gain.value = 0.0001;

    this.cricketOsc1.connect(this.cricketPulseGain);
    this.cricketOsc2.connect(this.cricketPulseGain);
    this.cricketPulseGain.connect(this.cricketMasterGain);
    this.cricketMasterGain.connect(dest);

    this.cricketOsc1.start();
    this.cricketOsc2.start();
    this.cricketLfo.start();

    this.nodesReady = true;
  }

  _sampleEnvironment(pos, timeHours) {
    const mw = getMacroWorld();
    const info = mw.samplePoint(pos.x, pos.z);
    const biomeId = info.biome?.id || 'easternSeaboard';
    const profile = BIOME_PROFILES[biomeId] || BIOME_PROFILES.easternSeaboard;

    // Altitude wind intensification (noticeable above y = 35 m)
    const altitudeBoost = clamp((pos.y - 25) / 110, 0, 1);

    // Check if inside a settlement (slightly shelters wild wind)
    let inSettlement = false;
    for (let i = 0; i < mw.settlements.length; i++) {
      const s = mw.settlements[i];
      if (Math.abs(pos.x - s.x) <= s.radiusX + 18 && Math.abs(pos.z - s.z) <= s.radiusZ + 18) {
        inSettlement = true;
        break;
      }
    }

    // Ocean proximity
    const coastX = mw.getCoastlineX(pos.z);
    const distFromCoast = coastX - pos.x; // <= 0 means in ocean
    const oceanFactor = distFromCoast <= 0 ? 1.0 : clamp(1 - distFromCoast / 210, 0, 1);

    // River / Lake proximity
    let riverFactor = 0;
    const river = mw.queryRiver(pos.x, pos.z);
    if (river && river.dist < 85) {
      riverFactor = Math.max(riverFactor, clamp(1 - river.dist / 85, 0, 1));
    }
    const lake = mw.queryLake(pos.x, pos.z);
    if (lake && lake.normDist < 1.25) {
      riverFactor = Math.max(riverFactor, clamp((1.25 - lake.normDist) * 0.55, 0, 0.45));
    }

    // Waterfall proximity
    let waterfallFactor = 0;
    if (mw.waterfalls) {
      for (let i = 0; i < mw.waterfalls.length; i++) {
        const wf = mw.waterfalls[i];
        const d = Math.hypot(pos.x - wf.x, pos.z - wf.z);
        if (d < 160) {
          waterfallFactor = Math.max(waterfallFactor, clamp(1 - d / 160, 0, 1));
        }
      }
    }

    // Nearest campfire proximity
    let campfireFactor = 0;
    for (let i = 0; i < this.animatedFlames.length; i++) {
      const f = this.animatedFlames[i];
      if (!f || !f.position) continue;
      const wp = f.getWorldPosition ? f.getWorldPosition(_tmpFirePos) : f.position;
      const d = Math.hypot(pos.x - wp.x, pos.y - wp.y, pos.z - wp.z);
      if (d < 18) {
        campfireFactor = Math.max(campfireFactor, clamp(1 - d / 18, 0, 1));
      }
    }

    // Smooth night factor (0 during day, 1 at night; transitions around 18:30–20:00 and 05:00–06:30)
    let nightFactor = 0;
    if (timeHours >= 20.0 || timeHours <= 4.8) {
      nightFactor = 1.0;
    } else if (timeHours > 18.2 && timeHours < 20.0) {
      nightFactor = (timeHours - 18.2) / 1.8;
    } else if (timeHours > 4.8 && timeHours < 6.4) {
      nightFactor = 1.0 - (timeHours - 4.8) / 1.6;
    }

    const st = this._state;
    st.biomeId = biomeId;
    st.windGain = profile.windGain;
    st.windFreq = profile.windFreq;
    st.windQ = profile.windQ;
    st.whistleGain = profile.whistleGain;
    st.whistleFreq = profile.whistleFreq;
    st.whistleQ = profile.whistleQ;
    st.cricketWeight = profile.cricketWeight;
    st.oceanFactor = oceanFactor;
    st.riverFactor = riverFactor;
    st.waterfallFactor = waterfallFactor;
    st.campfireFactor = campfireFactor;
    st.nightFactor = nightFactor;
    st.inSettlement = inSettlement;
    st.altitudeBoost = altitudeBoost;
  }

  update(dt, pos, timeHours, { mutedInPortrait = false } = {}) {
    if (!this.nodesReady || !this.engine.isRunning()) return;

    this._sampleTimer -= dt;
    if (this._sampleTimer <= 0) {
      this._sampleEnvironment(pos, timeHours);
      this._sampleTimer = 0.25;
    }

    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const st = this._state;

    // Very slow, soothing wind breath modulation (like gentle white/pink noise)
    this._gustPhase += dt * 0.18;
    const gust = 0.84 + 0.14 * Math.sin(this._gustPhase) + 0.06 * Math.sin(this._gustPhase * 1.9 + 1.4);
    const shelter = st.inSettlement ? 0.72 : 1.0;
    const portraitAtten = mutedInPortrait ? 0.55 : 1.0;

    // 1. Update Wind
    const targetWindGain = (st.windGain + st.altitudeBoost * 0.06) * gust * shelter * portraitAtten;
    const targetWindFreq = st.windFreq * (0.92 + 0.16 * gust) + st.altitudeBoost * 90;
    this.windGain.gain.setTargetAtTime(targetWindGain, now, 0.65);
    this.windFilter.frequency.setTargetAtTime(targetWindFreq, now, 0.65);
    this.windFilter.Q.setTargetAtTime(st.windQ, now, 0.65);

    // 2. Update Soft Canopy / Air Layer
    const targetWhistleGain = (st.whistleGain + st.altitudeBoost * 0.03) * Math.max(0.55, gust) * shelter * portraitAtten;
    const targetWhistleFreq = st.whistleFreq * (0.94 + 0.12 * gust);
    this.whistleGain.gain.setTargetAtTime(targetWhistleGain, now, 0.65);
    this.whistleFilter.frequency.setTargetAtTime(targetWhistleFreq, now, 0.65);
    this.whistleFilter.Q.setTargetAtTime(st.whistleQ, now, 0.65);

    // 3. Update Ocean Surf (slow, lulling wave swell)
    this._wavePhase += dt * 0.45;
    const waveSwell = 0.62 + 0.38 * Math.sin(this._wavePhase);
    const targetOceanGain = st.oceanFactor * 0.22 * waveSwell * portraitAtten;
    this.oceanGain.gain.setTargetAtTime(targetOceanGain, now, 0.5);
    this.oceanFilter.frequency.setTargetAtTime(190 + 170 * waveSwell, now, 0.45);

    // 4. Update River & Waterfall
    const waterIntensity = Math.max(st.riverFactor * 0.14, st.waterfallFactor * 0.28);
    const waterFreq = st.waterfallFactor > st.riverFactor ? 480 : 780;
    this.waterGain.gain.setTargetAtTime(waterIntensity * portraitAtten, now, 0.45);
    this.waterFilter.frequency.setTargetAtTime(waterFreq, now, 0.45);

    // 5. Update Campfire Bed & Gentle Crackle Pops
    const fireGain = st.campfireFactor * 0.16 * portraitAtten;
    this.fireGain.gain.setTargetAtTime(fireGain, now, 0.35);
    if (st.campfireFactor > 0.12 && !mutedInPortrait) {
      this._crackleTimer -= dt;
      if (this._crackleTimer <= 0) {
        this._playFireCrackle(st.campfireFactor * 0.55);
        this._crackleTimer = 0.16 + Math.random() * 0.42;
      }
    }

    // 6. Update Night Crickets (ultra-subtle twilight shimmer)
    const cricketLevel = st.nightFactor * st.cricketWeight * 0.006 * portraitAtten;
    this.cricketMasterGain.gain.setTargetAtTime(cricketLevel, now, 0.8);

    // 7. Rare, Distant, Soft Wildlife Accents
    if (!mutedInPortrait) {
      this._wildlifeTimer -= dt;
      if (this._wildlifeTimer <= 0) {
        this._triggerBiomeWildlife();
        this._wildlifeTimer = 14.0 + Math.random() * 16.0;
      }
    }
  }

  _playFireCrackle(intensity) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers.white;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400 + Math.random() * 3200;
    filter.Q.value = 3.0;

    const gain = ctx.createGain();
    const vol = (0.04 + Math.random() * 0.08) * intensity;
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.022 + Math.random() * 0.025);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.ambientGain);
    src.start(now, Math.random() * 3.0, 0.06);
  }

  _triggerBiomeWildlife() {
    const st = this._state;
    const isNight = st.nightFactor > 0.55;

    if (isNight) {
      if (st.biomeId === 'denseForest' || st.biomeId === 'rollingBorderlands') {
        this._playOwlHoot();
      }
      return;
    }

    // Daytime: only soft, distant songbirds in vegetated biomes
    if (st.biomeId === 'denseForest' || st.biomeId === 'rollingBorderlands' || st.biomeId === 'easternSeaboard') {
      this._playSongbird(0.92);
    } else if (st.biomeId === 'greatPlains') {
      this._playSongbird(0.82);
    }
  }

  _playSongbird(pitchScale = 1.0) {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const notes = 2;
    const baseFreq = (1950 + Math.random() * 750) * pitchScale;

    for (let i = 0; i < notes; i++) {
      const t = now + i * (0.14 + Math.random() * 0.08);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const f0 = baseFreq * (0.94 + Math.random() * 0.16);
      const f1 = f0 * (Math.random() < 0.5 ? 1.12 : 0.88);
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + 0.11);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.011, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      osc.connect(gain);
      gain.connect(this.engine.ambientGain);
      osc.start(t);
      osc.stop(t + 0.15);
    }
  }

  _playSeagull() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    const startF = 1650 + Math.random() * 300;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 1.28, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(startF * 0.72, now + 0.52);

    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    filter.Q.value = 2.0;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.ambientGain);
    osc.start(now);
    osc.stop(now + 0.58);
  }

  _playHawkCry() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(2600, now);
    osc.frequency.exponentialRampToValueAtTime(1450, now + 0.65);

    filter.type = 'bandpass';
    filter.frequency.value = 2100;
    filter.Q.value = 4.5;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.ambientGain);
    osc.start(now);
    osc.stop(now + 0.75);
  }

  _playOwlHoot() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const pattern = [0, 0.34];
    for (let i = 0; i < pattern.length; i++) {
      const t = now + pattern[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const base = i === 0 ? 410 : 375;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 0.9, t + 0.26);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.035, t + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);

      osc.connect(gain);
      gain.connect(this.engine.ambientGain);
      osc.start(t);
      osc.stop(t + 0.30);
    }
  }

  _playCoyoteHowl() {
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.45);
    osc.frequency.exponentialRampToValueAtTime(640, now + 1.35);

    filter.type = 'bandpass';
    filter.frequency.value = 820;
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.026, now + 0.22);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.engine.ambientGain);
    osc.start(now);
    osc.stop(now + 1.5);
  }
}

const _tmpFirePos = new THREE.Vector3();
