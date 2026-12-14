// Permadeath-Safe LocalStorage Run Cache & User Settings Persistence
// Automatically caches an active frontier life so browser reloads resume where you stopped,
// and wipes the run cache immediately upon Permadeath (No Mercy).

import { sanitizeCharacterTraits } from '../character/characterSchema.js';
import { sanitizeHorseTraits } from '../character/horseSchema.js';

const RUN_CACHE_KEY = 'frontier1865_run_cache_v1';
const SETTINGS_KEY = 'frontier1865_settings_v1';
const CACHE_VERSION = 1;

export const DEFAULT_USER_SETTINGS = {
  mouseSensitivity: 1.0,
  masterVolume: 0.58,
  qualityPreset: 'high' // 'high' | 'balanced' | 'performance'
};

export function loadUserSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      mouseSensitivity: Number.isFinite(parsed?.mouseSensitivity)
        ? Math.max(0.35, Math.min(2.4, parsed.mouseSensitivity))
        : DEFAULT_USER_SETTINGS.mouseSensitivity,
      masterVolume: Number.isFinite(parsed?.masterVolume)
        ? Math.max(0, Math.min(1, parsed.masterVolume))
        : DEFAULT_USER_SETTINGS.masterVolume,
      qualityPreset: ['high', 'balanced', 'performance'].includes(parsed?.qualityPreset)
        ? parsed.qualityPreset
        : DEFAULT_USER_SETTINGS.qualityPreset
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function saveUserSettings(settings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify({
      mouseSensitivity: settings.mouseSensitivity,
      masterVolume: settings.masterVolume,
      qualityPreset: settings.qualityPreset
    }));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function loadRunCache() {
  try {
    const raw = window.localStorage.getItem(RUN_CACHE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || data.version !== CACHE_VERSION || !data.survival || data.survival.isDead) {
      return null;
    }
    if (!Number.isFinite(data.player?.x) || !Number.isFinite(data.player?.z)) {
      return null;
    }
    return data;
  } catch {
    return null;
  }
}

export function clearRunCache() {
  try {
    window.localStorage.removeItem(RUN_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function saveRunCache({
  characterRig,
  horseRig,
  controller,
  survivalState,
  lighting,
  npcSim,
  combat,
  locationTitle = 'The Frontier',
  onboardingDone = false
}) {
  if (!survivalState || survivalState.isDead || !controller || controller.isInCreator()) {
    return false;
  }
  try {
    const payload = {
      version: CACHE_VERSION,
      savedAt: Date.now(),
      locationTitle: String(locationTitle || 'The Frontier'),
      onboardingDone: Boolean(onboardingDone),
      characterTraits: sanitizeCharacterTraits(characterRig?.traits),
      horseTraits: horseRig ? sanitizeHorseTraits(horseRig.traits) : null,
      player: {
        x: controller.position.x,
        y: controller.position.y,
        z: controller.position.z,
        yaw: controller.yaw,
        bodyYaw: controller.bodyYaw,
        pitch: controller.pitch,
        viewMode: controller.gameplayViewMode || 'third_person',
        isMounted: Boolean(controller.isMounted),
        horseX: controller.horsePosition?.x ?? controller.position.x + 2,
        horseY: controller.horsePosition?.y ?? controller.position.y,
        horseZ: controller.horsePosition?.z ?? controller.position.z + 2,
        horseYaw: controller.horseYaw ?? 0
      },
      world: {
        timeHours: lighting?.timeHours ?? 7.75,
        simDays: npcSim?.simDays ?? 1.0
      },
      survival: survivalState.toSaveData(),
      combat: combat?.getChambers ? { chambers: combat.getChambers() } : null
    };
    window.localStorage.setItem(RUN_CACHE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function applyRunCache(saved, {
  characterRig,
  horseRig,
  controller,
  survivalState,
  lighting,
  npcSim,
  combat,
  terrainStreamer,
  worldFeatures
}) {
  if (!saved || saved.survival?.isDead) return false;

  // 1. Survival Vitals, Inventory, Carry Rigs, Wardrobe & Chronicle (restore before outfit check!)
  if (saved.survival && survivalState) {
    survivalState.fromSaveData(saved.survival);
  }

  // 2. Character & Horse Appearance (strip any unowned try-on clothing if reloaded inside Fitting Room)
  if (saved.characterTraits && characterRig) {
    const cleanTraits = sanitizeCharacterTraits(saved.characterTraits);
    if (survivalState && cleanTraits.outfit) {
      for (const slot of Object.keys(cleanTraits.outfit)) {
        if (slot === 'preset' || slot === 'label' || slot.endsWith('Color')) continue;
        const val = cleanTraits.outfit[slot];
        if (val && val !== 'none' && !survivalState.ownsClothing(slot, val)) {
          cleanTraits.outfit[slot] = 'none';
        }
      }
    }
    characterRig.applyTraits(cleanTraits);
  }
  if (saved.horseTraits && horseRig) {
    horseRig.applyTraits(sanitizeHorseTraits(saved.horseTraits));
  }

  // 3. Combat Chambers
  if (saved.combat?.chambers && combat?.setChambers) {
    combat.setChambers(saved.combat.chambers);
  }

  // 4. World Time & Sim Days
  if (saved.world) {
    if (lighting && Number.isFinite(saved.world.timeHours)) {
      lighting.setTimeHours(saved.world.timeHours);
      lighting.paused = false;
    }
    if (npcSim && Number.isFinite(saved.world.simDays)) {
      npcSim.simDays = Math.max(1.0, saved.world.simDays);
    }
  }

  // 5. Stream terrain & buildings at saved coordinates BEFORE placing player & horse
  const px = saved.player.x;
  const pz = saved.player.z;
  terrainStreamer?.update({ x: px, z: pz }, { burstImmediate: true });
  worldFeatures?.ensureBuiltNear(px, pz);

  const viewMode = saved.player.viewMode || 'third_person';
  controller.yaw = Number.isFinite(saved.player.yaw) ? saved.player.yaw : 0;
  controller.bodyYaw = Number.isFinite(saved.player.bodyYaw) ? saved.player.bodyYaw : controller.yaw;
  controller.pitch = Number.isFinite(saved.player.pitch) ? saved.player.pitch : 0;

  // Place horse safely on ground/bridge
  const hx = Number.isFinite(saved.player.horseX) ? saved.player.horseX : px + 2.4;
  const hz = Number.isFinite(saved.player.horseZ) ? saved.player.horseZ : pz + 2.0;
  const hRefY = Number.isFinite(saved.player.horseY) ? saved.player.horseY + 0.5 : 20;
  const hSup = controller._getBridgeSurfaceHeight(hx, hz) ?? controller._getSupportHeight(hx, hz, hRefY);
  controller.horsePosition.set(hx, hSup, hz);
  controller.horseYaw = Number.isFinite(saved.player.horseYaw) ? saved.player.horseYaw : controller.bodyYaw;

  // Place player safely on ground/bridge
  const pRefY = Number.isFinite(saved.player.y) ? (saved.player.y - controller.eyeHeight + 0.5) : 20;
  const pSup = controller._getBridgeSurfaceHeight(px, pz) ?? controller._getSupportHeight(px, pz, pRefY);
  controller.position.set(px, pSup + controller.eyeHeight, pz);
  controller.velocity.set(0, 0, 0);
  controller.grounded = true;

  // Snap straight into gameplay camera at the restored coordinates (no flight from Port Merrick)
  controller.enterGameplay(viewMode, { faceWestAtSpawn: false, instant: true });

  if (saved.player.isMounted && !controller.isMounted) {
    controller.mountHorse?.({ instant: true });
    controller._syncRigTransforms?.();
    controller._syncCamera?.(1.0);
  }

  return true;
}
