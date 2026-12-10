// Persistent Per-NPC Memory, World-Incident Tracking & Player-Visible Appearance Snapshot
// Decoupled from rendering so dialogue, witness descriptions, standoffs, and future multiplayer
// share one clean data model.

import {
  COAT_STYLES,
  EYEWEAR_STYLES,
  HAT_STYLES,
  describeOutfitForWitness,
  sanitizeOutfit
} from '../character/clothingSchema.js';

const EASTERN_HATS = new Set(['bowler', 'top_hat', 'boater', 'flat_cap']);
const FRONTIER_HATS = new Set(['cattleman', 'pinch_front', 'sombrero', 'coonskin', 'tricorn_trapper', 'cavalry_slouch']);
const FANCY_COATS = new Set(['frock_coat', 'tailcoat']);
const RUGGED_COATS = new Set(['duster_coat', 'frontier_poncho', 'buckskin_coat', 'shearling_coat', 'cape_drifter']);

function findStyleLabel(list, id, fallback = '') {
  if (!id || id === 'none') return fallback;
  const hit = list.find((item) => item.id === id);
  return hit ? hit.label : fallback;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Extracts only what an NPC can physically observe on the player right now
 * (clothes, mask, facial hair, drawn weapon, wounds/fatigue, cash for transactions).
 */
export function buildPlayerVisibleSnapshot({
  characterRig = null,
  survivalState = null,
  combat = null,
  controller = null
} = {}) {
  const traits = characterRig?.traits || {};
  const outfit = sanitizeOutfit(traits.outfit || {});
  const weaponSpec = combat?.getEquippedWeaponSpec?.() || null;

  const hat = outfit.hat || 'none';
  const eyewear = outfit.eyewear || 'none';
  const coat = outfit.coat || 'none';
  const facialHair = traits.facialHair || 'none';

  const health = survivalState ? survivalState.health : 100;
  const maxHealth = survivalState ? Math.max(1, survivalState.maxHealth) : 100;
  const healthRatio = health / maxHealth;

  return {
    gender: traits.gender || 'masculine',
    hat,
    hatLabel: findStyleLabel(HAT_STYLES, hat, 'bare head'),
    isBareheaded: hat === 'none',
    isEasternHat: EASTERN_HATS.has(hat),
    isFrontierHat: FRONTIER_HATS.has(hat),
    eyewear,
    eyewearLabel: findStyleLabel(EYEWEAR_STYLES, eyewear, ''),
    isMasked: eyewear === 'bandana_mask',
    hasEyepatch: eyewear === 'eyepatch_left' || eyewear === 'eyepatch_right',
    hasSpectacles: eyewear === 'round_specs' || eyewear === 'tinted_specs' || eyewear === 'monocle',
    coat,
    coatLabel: findStyleLabel(COAT_STYLES, coat, ''),
    isFancyCoat: FANCY_COATS.has(coat),
    isRuggedCoat: RUGGED_COATS.has(coat),
    facialHair,
    hasBeard: facialHair !== 'none' && facialHair !== 'stubble',
    weaponDrawn: Boolean(combat?.isArmed?.()),
    isAiming: Boolean(combat?.isAiming?.()),
    weaponId: weaponSpec?.id || null,
    weaponName: weaponSpec?.name || 'firearm',
    wounded: healthRatio < 0.68,
    badlyWounded: healthRatio < 0.38,
    bleeding: Boolean(survivalState && survivalState.bleeding > 0.05),
    limping: Boolean(survivalState && survivalState.limpTimer > 0),
    parched: Boolean(survivalState && survivalState.thirst < 32),
    hungry: Boolean(survivalState && survivalState.hunger < 32),
    cash: survivalState ? survivalState.cash : 0,
    isMounted: Boolean(controller?.isMounted),
    outfitSummary: describeOutfitForWitness(outfit)
  };
}

/**
 * Lightweight store remembering each NPC's history with the player and recent
 * nearby violence/gunfire so conversations feel continuous and grounded.
 */
export class NpcMemoryStore {
  constructor() {
    /** @type {Map<number, object>} */
    this.records = new Map();

    // Recent world incident tracker (for post-gunfight & tense town reactions)
    this.lastGunshotSec = -999;
    this.lastGunshotPos = null;
    this.recentGunshotCount = 0;

    // Regional witness notes (lightweight seed for Witness Description & Disguise system)
    this.witnessReports = [];
  }

  /**
   * Returns (or initializes) an NPC's persistent memory record of the player.
   */
  get(npcId, profile = null) {
    let rec = this.records.get(npcId);
    if (!rec) {
      let baseTrust = 0;
      if (profile?.personality === 'Warm' || profile?.personality === 'Optimistic') baseTrust = 6;
      else if (profile?.personality === 'Gruff' || profile?.personality === 'Cautious') baseTrust = -6;
      else if (profile?.personality === 'Sharp-Eyed') baseTrust = -3;

      rec = {
        timesSpoken: 0,
        trust: baseTrust,       // -100 .. 100
        tension: 0,             // 0 .. 100 (decays over time)
        lastSpokenSec: -999,
        lastSituation: null,
        lastSeenHat: null,
        lastSeenEyewear: null,
        lastSeenCoat: null,
        sawPlayerCrime: false,
        robbedByPlayer: false,
        tippedPlayerCount: 0,
        lastTipSec: -999,
        helpedPlayerToday: false,
        lastAidSec: -999,
        lastRumorSec: -999,
        standoffCount: 0,
        askedTopics: new Set(),
        sharedEventTexts: new Set(),
        recentRuleIds: []
      };
      this.records.set(npcId, rec);
    }
    return rec;
  }

  /**
   * Decays temporary tension since last interaction and returns updated record.
   */
  refresh(npcId, nowSec, profile = null) {
    const rec = this.get(npcId, profile);
    if (rec.lastSpokenSec > -900) {
      const elapsed = Math.max(0, nowSec - rec.lastSpokenSec);
      rec.tension = Math.max(0, rec.tension - elapsed * 0.45);
    }
    return rec;
  }

  adjustTrust(npcId, delta, profile = null) {
    const rec = this.get(npcId, profile);
    rec.trust = clamp(Math.round(rec.trust + delta), -100, 100);
    return rec.trust;
  }

  adjustTension(npcId, delta, profile = null) {
    const rec = this.get(npcId, profile);
    rec.tension = clamp(Math.round(rec.tension + delta), 0, 100);
    return rec.tension;
  }

  rememberRule(npcId, ruleId) {
    if (!ruleId) return;
    const rec = this.get(npcId);
    rec.recentRuleIds.push(ruleId);
    if (rec.recentRuleIds.length > 18) {
      rec.recentRuleIds.shift();
    }
  }

  hasRecentlyUsedRule(npcId, ruleId) {
    const rec = this.records.get(npcId);
    return Boolean(rec && rec.recentRuleIds.includes(ruleId));
  }

  markTopicDiscussed(npcId, topicId) {
    if (!topicId) return;
    this.get(npcId).askedTopics.add(topicId);
  }

  hasDiscussedTopic(npcId, topicId) {
    const rec = this.records.get(npcId);
    return Boolean(rec && rec.askedTopics.has(topicId));
  }

  getUnsharedEvent(npcId, recentEvents = []) {
    if (!recentEvents || recentEvents.length === 0) return null;
    const rec = this.get(npcId);
    for (let i = 0; i < recentEvents.length; i++) {
      const ev = recentEvents[i];
      if (!ev || ev.kind === 'system' || !ev.text) continue;
      if (!rec.sharedEventTexts.has(ev.text)) return ev;
    }
    return null;
  }

  markEventShared(npcId, eventText) {
    if (!eventText) return;
    this.get(npcId).sharedEventTexts.add(eventText);
  }

  recordStandoff(npcId, nowSec) {
    const rec = this.get(npcId);
    rec.standoffCount += 1;
    rec.tension = clamp(Math.round(rec.tension + 30), 0, 100);
    rec.lastSpokenSec = nowSec;
  }

  recordInteraction(npcId, { nowSec, situation, playerVisible, profile = null }) {
    const rec = this.refresh(npcId, nowSec, profile);
    rec.timesSpoken += 1;
    rec.lastSpokenSec = nowSec;
    rec.lastSituation = situation;
    if (playerVisible) {
      rec.lastSeenHat = playerVisible.hat;
      rec.lastSeenEyewear = playerVisible.eyewear;
      rec.lastSeenCoat = playerVisible.coat;
    }
    return rec;
  }

  /**
   * Detects notable appearance shifts since this NPC last saw the player
   * (e.g., removing a bandana mask or swapping hats).
   */
  detectAppearanceChange(npcId, playerVisible) {
    const rec = this.records.get(npcId);
    if (!rec || rec.timesSpoken === 0 || !playerVisible) return null;

    if (rec.lastSeenEyewear === 'bandana_mask' && !playerVisible.isMasked) {
      return 'unmasked';
    }
    if (rec.lastSeenEyewear !== 'bandana_mask' && playerVisible.isMasked) {
      return 'masked_up';
    }
    if (rec.lastSeenHat && rec.lastSeenHat !== playerVisible.hat && playerVisible.hat !== 'none') {
      return 'new_hat';
    }
    if (rec.lastSeenCoat && rec.lastSeenCoat !== playerVisible.coat && playerVisible.coat !== 'none') {
      return 'new_coat';
    }
    return null;
  }

  recordGunshot(pos, nowSec) {
    if (nowSec - this.lastGunshotSec > 90) {
      this.recentGunshotCount = 0;
    }
    this.lastGunshotSec = nowSec;
    this.lastGunshotPos = pos ? { x: pos.x, z: pos.z } : null;
    this.recentGunshotCount += 1;
  }

  isNearRecentGunfight(pos, nowSec, maxAgeSec = 75, maxRadius = 72) {
    if (!pos || !this.lastGunshotPos) return false;
    if (nowSec - this.lastGunshotSec > maxAgeSec) return false;
    const d = Math.hypot(pos.x - this.lastGunshotPos.x, pos.z - this.lastGunshotPos.z);
    return d <= maxRadius;
  }

  recordWitnessCrime(npcId, { locationName = 'the frontier', playerVisible = null, crime = 'holdup', nowSec = 0 }) {
    const rec = this.get(npcId);
    rec.sawPlayerCrime = true;
    rec.tension = Math.max(rec.tension, 80);
    rec.trust = clamp(rec.trust - 35, -100, 100);
    this.witnessReports.unshift({
      npcId,
      locationName,
      crime,
      description: playerVisible?.outfitSummary || 'an armed stranger',
      wasMasked: Boolean(playerVisible?.isMasked),
      hat: playerVisible?.hat || 'none',
      coat: playerVisible?.coat || 'none',
      timeSec: nowSec
    });
    if (this.witnessReports.length > 16) {
      this.witnessReports.pop();
    }
  }

  /**
   * Checks whether a local witness description matches what the player is wearing right now.
   */
  getLocalWitnessMatch(locationName, playerVisible) {
    if (!playerVisible || this.witnessReports.length === 0) return null;
    for (let i = 0; i < this.witnessReports.length; i++) {
      const rep = this.witnessReports[i];
      if (rep.locationName !== locationName) continue;
      let score = 0;
      if (rep.hat !== 'none' && rep.hat === playerVisible.hat) score += 2;
      if (rep.coat !== 'none' && rep.coat === playerVisible.coat) score += 2;
      if (rep.wasMasked && playerVisible.isMasked) score += 2;
      if (!rep.wasMasked && !playerVisible.isMasked) score += 1;
      if (score >= 3) return rep;
    }
    return null;
  }
}

export function createNpcMemoryStore() {
  return new NpcMemoryStore();
}
