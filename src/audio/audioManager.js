// Unified Audio Manager facade for the Wild West Frontier Sandbox
// Coordinates SoundEngine, BiomeAmbience, and FoleySFX, plus a minimal HUD mute toggle.

import { SoundEngine } from './soundEngine.js';
import { BiomeAmbience } from './biomeAmbience.js';
import { FoleySFX } from './foleySFX.js';

export function createAudioManager({ animatedFlames = [] } = {}) {
  const engine = new SoundEngine();
  const ambience = new BiomeAmbience(engine, { animatedFlames });
  const foley = new FoleySFX(engine);

  // Wire optional HUD mute button (and N shortcut)
  const muteBtn = document.getElementById('hud-audio-toggle');
  const syncButton = () => {
    if (!muteBtn) return;
    muteBtn.textContent = engine.muted ? '🔇 Sound Off (N)' : '🔊 Sound On (N)';
    muteBtn.classList.toggle('muted', engine.muted);
  };

  if (muteBtn) {
    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      engine.ensureInitialized();
      engine.toggleMute();
      syncButton();
    });
    syncButton();
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyN' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      engine.ensureInitialized();
      engine.toggleMute();
      syncButton();
    }
  });

  return {
    engine,
    ambience,
    foley,
    toggleMute: () => {
      engine.ensureInitialized();
      const m = engine.toggleMute();
      syncButton();
      return m;
    },
    update(dt, { controller, lighting }) {
      if (!controller || !lighting) return;
      try {
        const inPortrait = controller.isInPortraitMode();
        ambience.update(dt, controller.position, lighting.timeHours, {
          mutedInPortrait: inPortrait
        });
        foley.update(dt, controller);
      } catch (err) {
        if (!this._loggedError) {
          this._loggedError = true;
          console.error('[AudioManager] update error:', err);
        }
      }
    }
  };
}
