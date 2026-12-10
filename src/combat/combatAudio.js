// Procedural Distinct Firearm Acoustics, Mechanical Reloads, Ricochets & Calm-to-Tense Audio Whiplash
// Synthesizes 3 unmistakable 1865 gun signatures via Web Audio API (zero external audio files):
//  - Revolver: Sharp, snappy mid-high canyon crack + metallic cylinder/hammer clicks
//  - Carbine Rifle: Supersonic whip-crack + thunderous long mountain valley echo + ka-clack lever cycle
//  - Coach Shotgun: Deep, chest-thumping low-end 12-gauge percussion boom + break-action hinge/latch

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class CombatAudio {
  constructor(soundEngine) {
    this.engine = soundEngine;
    this._tension = 0;         // 0 = peaceful frontier, 1 = active firefight
    this._heartbeatTimer = 0;
  }

  _makeNoise(type, startTime, duration) {
    const ctx = this.engine.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.engine.noiseBuffers[type] || this.engine.noiseBuffers.white;
    src.start(startTime, Math.random() * 2.5, duration);
    return src;
  }

  /**
   * Plays a distinct multi-layered gunshot signature tailored to weaponId & distance.
   */
  playGunshot(weaponId, distance = 0) {
    if (!this.engine || !this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const dest = this.engine.sfxGain;

    // Distance attenuation & air low-pass absorption (distant shots sound deeper & echoier)
    const distAtten = 1 / (1 + distance * 0.022);
    const airCutoff = clamp(7500 - distance * 36, 950, 7500);
    const vol = clamp(distAtten, 0.08, 1.0);

    if (weaponId === 'revolver_colt') {
      // === 1865 .44 REVOLVER: Crisp, bright metallic crack + tight punch + snappy slap-back echo ===
      // 1. Sharp metallic transient crack
      const crack = this._makeNoise('white', now, 0.14);
      const crackFlt = ctx.createBiquadFilter();
      crackFlt.type = 'bandpass';
      crackFlt.frequency.setValueAtTime(Math.min(airCutoff, 2350), now);
      crackFlt.frequency.exponentialRampToValueAtTime(520, now + 0.12);
      crackFlt.Q.value = 0.85;
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.52 * vol, now);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      crack.connect(crackFlt);
      crackFlt.connect(crackGain);
      crackGain.connect(dest);

      // 2. Tight mid-bass barrel punch
      const punch = ctx.createOscillator();
      const punchGain = ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(245, now);
      punch.frequency.exponentialRampToValueAtTime(58, now + 0.09);
      punchGain.gain.setValueAtTime(0.42 * vol, now);
      punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.10);
      punch.connect(punchGain);
      punchGain.connect(dest);
      punch.start(now);
      punch.stop(now + 0.11);

      // 3. Snappy canyon slap-back echoes
      this._scheduleEcho(now + 0.19, 0.34, 920, 0.17 * vol);
      this._scheduleEcho(now + 0.44, 0.42, 620, 0.09 * vol);
    } else if (weaponId === 'carbine_rifle') {
      // === LEVER-ACTION CARBINE RIFLE: Supersonic whip-crack + full-bodied blast + long valley roll ===
      // 1. Piercing supersonic whip-crack
      const whip = this._makeNoise('white', now, 0.18);
      const whipFlt = ctx.createBiquadFilter();
      whipFlt.type = 'highpass';
      whipFlt.frequency.setValueAtTime(Math.min(airCutoff, 1650), now);
      whipFlt.frequency.exponentialRampToValueAtTime(420, now + 0.16);
      const whipGain = ctx.createGain();
      whipGain.gain.setValueAtTime(0.62 * vol, now);
      whipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      whip.connect(whipFlt);
      whipFlt.connect(whipGain);
      whipGain.connect(dest);

      // 2. Crisp high-velocity barrel boom
      const body = this._makeNoise('pink', now, 0.32);
      const bodyFlt = ctx.createBiquadFilter();
      bodyFlt.type = 'lowpass';
      bodyFlt.frequency.setValueAtTime(Math.min(airCutoff, 3200), now);
      bodyFlt.frequency.exponentialRampToValueAtTime(280, now + 0.28);
      const bodyGain = ctx.createGain();
      bodyGain.gain.setValueAtTime(0.55 * vol, now);
      bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.31);
      body.connect(bodyFlt);
      bodyFlt.connect(bodyGain);
      bodyGain.connect(dest);

      // 3. Tight rifle thump
      const thump = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      thump.type = 'sawtooth';
      thump.frequency.setValueAtTime(175, now);
      thump.frequency.exponentialRampToValueAtTime(42, now + 0.12);
      const thumpFlt = ctx.createBiquadFilter();
      thumpFlt.type = 'lowpass';
      thumpFlt.frequency.value = 340;
      thumpGain.gain.setValueAtTime(0.45 * vol, now);
      thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      thump.connect(thumpFlt);
      thumpFlt.connect(thumpGain);
      thumpGain.connect(dest);
      thump.start(now);
      thump.stop(now + 0.15);

      // 4. Long rolling frontier canyon echoes (unmistakable rifle ring!)
      this._scheduleEcho(now + 0.24, 0.55, 1150, 0.22 * vol);
      this._scheduleEcho(now + 0.56, 0.72, 720, 0.14 * vol);
      this._scheduleEcho(now + 0.98, 0.85, 440, 0.08 * vol);
    } else {
      // === DOUBLE-BARREL 12-GAUGE COACH SHOTGUN: Massive chest-thumping low-end cannon blast ===
      // 1. Sub-bass chest percussion drop
      const sub = ctx.createOscillator();
      const subGain = ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now);
      sub.frequency.exponentialRampToValueAtTime(26, now + 0.22);
      subGain.gain.setValueAtTime(0.78 * vol, now);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      sub.connect(subGain);
      subGain.connect(dest);
      sub.start(now);
      sub.stop(now + 0.28);

      // 2. Thick booming brown-noise cannon roar
      const boom = this._makeNoise('brown', now, 0.48);
      const boomFlt = ctx.createBiquadFilter();
      boomFlt.type = 'lowpass';
      boomFlt.frequency.setValueAtTime(Math.min(airCutoff, 950), now);
      boomFlt.frequency.exponentialRampToValueAtTime(140, now + 0.44);
      const boomGain = ctx.createGain();
      boomGain.gain.setValueAtTime(0.88 * vol, now);
      boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.47);
      boom.connect(boomFlt);
      boomFlt.connect(boomGain);
      boomGain.connect(dest);

      // 3. Broad scatter-pellet blast burst
      const blast = this._makeNoise('pink', now, 0.28);
      const blastFlt = ctx.createBiquadFilter();
      blastFlt.type = 'bandpass';
      blastFlt.frequency.setValueAtTime(Math.min(airCutoff, 1280), now);
      blastFlt.frequency.exponentialRampToValueAtTime(240, now + 0.25);
      blastFlt.Q.value = 0.5;
      const blastGain = ctx.createGain();
      blastGain.gain.setValueAtTime(0.58 * vol, now);
      blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.27);
      blast.connect(blastFlt);
      blastFlt.connect(blastGain);
      blastGain.connect(dest);

      // 4. Deep hollow booming echo
      this._scheduleEcho(now + 0.18, 0.62, 460, 0.28 * vol);
      this._scheduleEcho(now + 0.52, 0.78, 280, 0.15 * vol);
    }

    // Trigger Audio Whiplash spike when player or close enemy fires!
    if (distance < 55) {
      this.spikeTension(clamp(1.0 - distance / 65, 0.35, 1.0));
    }
  }

  _scheduleEcho(startTime, dur, cutoffHz, peakGain) {
    const ctx = this.engine.ctx;
    const src = this._makeNoise('pink', startTime, dur);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(cutoffHz, startTime);
    flt.frequency.exponentialRampToValueAtTime(cutoffHz * 0.48, startTime + dur);
    flt.Q.value = 0.7;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(peakGain, startTime + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.engine.sfxGain);
  }

  /**
   * Plays tactile mechanical gun foley: hammer cock, rifle lever cycle, shotgun break/close, shell load, dry fire, ricochet, flesh hit.
   */
  playAction(actionType) {
    if (!this.engine || !this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    const dest = this.engine.sfxGain;

    if (actionType === 'hammer_cock') {
      // Sharp two-notch single-action revolver hammer click
      this._metalClick(now, 2400, 0.09, 0.03);
      this._metalClick(now + 0.055, 3100, 0.13, 0.035);
    } else if (actionType === 'lever_cycle') {
      // Iconic Winchester/Henry lever-action "ka-clack!"
      this._metalClick(now, 1450, 0.13, 0.055);
      this._metalClick(now + 0.11, 2150, 0.16, 0.05);
      this._metalClick(now + 0.19, 1750, 0.14, 0.06);
    } else if (actionType === 'shotgun_break') {
      // Heavy breech hinge unlatch + hollow barrel drop
      this._metalClick(now, 920, 0.16, 0.07);
      this._metalClick(now + 0.11, 520, 0.15, 0.09);
    } else if (actionType === 'shotgun_close') {
      // Solid heavy steel double-barrel snap shut!
      this._metalClick(now, 640, 0.19, 0.06);
      this._metalClick(now + 0.045, 1680, 0.17, 0.055);
    } else if (actionType === 'shell_insert') {
      // Snug brass cartridge sliding into cylinder/gate
      this._metalClick(now, 1950, 0.10, 0.035);
      const thud = ctx.createOscillator();
      const g = ctx.createGain();
      thud.type = 'triangle';
      thud.frequency.setValueAtTime(340, now + 0.02);
      thud.frequency.exponentialRampToValueAtTime(160, now + 0.07);
      g.gain.setValueAtTime(0.08, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
      thud.connect(g);
      g.connect(dest);
      thud.start(now + 0.02);
      thud.stop(now + 0.09);
    } else if (actionType === 'dry_fire') {
      this._metalClick(now, 2900, 0.12, 0.025);
    } else if (actionType === 'ricochet') {
      // Classic Western singing ricochet whine!
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      const startF = 1650 + Math.random() * 900;
      osc.frequency.setValueAtTime(startF, now);
      osc.frequency.exponentialRampToValueAtTime(startF * 0.34, now + 0.28);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.11, now + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.30);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.32);
    } else if (actionType === 'flesh_hit') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(165, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.09);
      g.gain.setValueAtTime(0.22, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
      osc.connect(g);
      g.connect(dest);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  _metalClick(t0, freq, peak, dur) {
    const ctx = this.engine.ctx;
    const src = this._makeNoise('white', t0, dur);
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = freq;
    flt.Q.value = 3.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.engine.sfxGain);
  }

  _playHeartbeatThump(strength = 0.5) {
    if (!this.engine || !this.engine.isRunning()) return;
    const ctx = this.engine.ctx;
    const now = ctx.currentTime;
    for (const [offset, f0, amp] of [[0, 66, 0.18], [0.19, 58, 0.13]]) {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(32, t + 0.12);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(amp * strength, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      osc.connect(g);
      g.connect(this.engine.sfxGain);
      osc.start(t);
      osc.stop(t + 0.16);
    }
  }

  spikeTension(amount = 0.85) {
    this._tension = clamp(Math.max(this._tension, amount), 0, 1);
  }

  getTension() {
    return this._tension;
  }

  /**
   * Calm-to-Tense Audio Whiplash:
   * Ducks peaceful ambient wind & wildlife smoothly during firefights and pulses a muffled heartbeat
   * when tense or critically wounded.
   */
  update(dt, { healthRatio = 1.0, bleeding = false } = {}) {
    if (this._tension > 0) {
      this._tension = Math.max(0, this._tension - dt * 0.14);
    }
    const woundTension = healthRatio < 0.4 ? (0.4 - healthRatio) / 0.4 : 0;
    const effTension = Math.max(this._tension, woundTension, bleeding ? 0.45 : 0);

    if (this.engine && this.engine.isRunning() && this.engine.ambientGain) {
      const baseAmb = this.engine.ambientVolume || 0.68;
      // Drop ambient wind down to 22% during intense gunfights for dramatic contrast!
      const targetAmb = baseAmb * (1.0 - effTension * 0.78);
      this.engine.ambientGain.gain.setTargetAtTime(targetAmb, this.engine.ctx.currentTime, 0.25);

      if (effTension > 0.42) {
        const beatInterval = clamp(1.05 - effTension * 0.42, 0.58, 1.05);
        this._heartbeatTimer -= dt;
        if (this._heartbeatTimer <= 0) {
          this._heartbeatTimer = beatInterval;
          this._playHeartbeatThump((effTension - 0.35) * 1.15);
        }
      } else {
        this._heartbeatTimer = 0.2;
      }
    }
  }
}
