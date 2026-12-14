// Persistent Per-NPC Memory, World-Incident Tracking, Structured Witness Descriptions
// & Disguise Matching Engine (AGENTS.md §2).
// Decoupled from rendering so dialogue, witness reports, Marshal standoffs, Wanted Boards,
// and future multiplayer share one clean data model.

import {
  BEARD_STYLES,
  EYE_COLORS,
  HAIR_COLORS,
  HAIR_STYLES,
  SCAR_OPTIONS,
  describeCharacterAppearance,
  sanitizeCharacterTraits
} from '../character/characterSchema.js';
import {
  COAT_STYLES,
  EYEWEAR_STYLES,
  HAT_STYLES,
  SHIRT_STYLES,
  VEST_STYLES,
  computeOutfitConcealment,
  describeOutfitForWitness,
  findClothingColorName,
  sanitizeOutfit
} from '../character/clothingSchema.js';

const EASTERN_HATS = new Set(['bowler', 'top_hat', 'boater', 'flat_cap']);
const FRONTIER_HATS = new Set(['cattleman', 'pinch_front', 'sombrero', 'coonskin', 'tricorn_trapper', 'cavalry_slouch']);
const FANCY_COATS = new Set(['frock_coat', 'tailcoat']);
const RUGGED_COATS = new Set(['duster_coat', 'frontier_poncho', 'buckskin_coat', 'shearling_coat', 'cape_drifter']);
const LONG_HAIR_IDS = new Set([
  'shoulder_waves', 'long_straight', 'ponytail_low', 'ponytail_high',
  'twin_braids', 'single_braid', 'locs_shoulder'
]);
const LOWER_SCAR_IDS = new Set(['cheek_slash', 'lip_notch', 'chin_scar', 'double_claw']);

export const CRIME_META = Object.freeze({
  brandishing:  { label: 'brandishing iron in town', severity: 1, bounty: 8,   decayDays: 1.5 },
  theft:        { label: 'theft',                    severity: 2, bounty: 20,  decayDays: 4.5 },
  loaner_theft: { label: 'stealing a loaned rifle',  severity: 2, bounty: 32,  decayDays: 6.0 },
  horse_theft:           { label: 'horse theft',              severity: 3, bounty: 45,  decayDays: 7.0 },
  horse_theft_suspicion: { label: 'suspected horse theft',    severity: 2, bounty: 30,  decayDays: 6.5 },
  wagon_theft:           { label: 'wagon theft',              severity: 3, bounty: 55,  decayDays: 7.5 },
  wagon_theft_suspicion: { label: 'suspected wagon theft',    severity: 2, bounty: 38,  decayDays: 7.0 },
  holdup:       { label: 'armed holdup',             severity: 3, bounty: 40,  decayDays: 6.5 },
  assault:      { label: 'shooting assault',         severity: 3, bounty: 50,  decayDays: 7.5 },
  murder:       { label: 'murder',                   severity: 4, bounty: 95,  decayDays: 12.0 }
});

function findStyleLabel(list, id, fallback = '') {
  if (!id || id === 'none') return fallback;
  const hit = list.find((item) => item.id === id);
  return hit ? hit.label : fallback;
}

function findHexLabel(list, hex, fallback = '') {
  if (!hex) return fallback;
  const low = String(hex).toLowerCase();
  const hit = list.find((item) => String(item.hex || '').toLowerCase() === low);
  return hit ? hit.label : fallback;
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function getHeightBand(h) {
  if (h >= 1.88) return 'tall';
  if (h <= 1.66) return 'short';
  return 'medium';
}

/**
 * Extracts everything an NPC can physically observe on the player right now,
 * respecting garment `hides` attributes (mask, tinted specs, hats, bulky ponchos/dusters).
 */
export function buildPlayerVisibleSnapshot({
  characterRig = null,
  survivalState = null,
  combat = null,
  controller = null
} = {}) {
  const traits = sanitizeCharacterTraits(characterRig?.traits || {});
  const outfit = sanitizeOutfit(traits.outfit || {});
  const hiddenTraits = computeOutfitConcealment(outfit);
  const weaponSpec = combat?.getEquippedWeaponSpec?.() || null;

  const hat = outfit.hat || 'none';
  const eyewear = outfit.eyewear || 'none';
  const neckwear = outfit.neckwear || 'none';
  const coat = outfit.coat || 'none';
  const vest = outfit.vest || 'none';
  const shirt = outfit.shirt || 'eastern_henley';
  const beardStyle = traits.beardStyle || 'none';
  const hairStyle = traits.hairStyle || 'short_part';
  const hairColor = traits.hairColor || '#3d281c';

  const health = survivalState ? survivalState.health : 100;
  const maxHealth = survivalState ? Math.max(1, survivalState.maxHealth) : 100;
  const healthRatio = health / maxHealth;

  const outfitNotes = describeOutfitForWitness(outfit);
  const isLongHair = LONG_HAIR_IDS.has(hairStyle);
  const scarIsHidden =
    (LOWER_SCAR_IDS.has(traits.scar) && (hiddenTraits.has('scar_lower') || hiddenTraits.has('lower_face'))) ||
    (traits.scar === 'brow_cut' && hiddenTraits.has('brow'));

  return {
    gender: traits.gender || 'masculine',
    height: traits.height || 1.78,
    heightBand: getHeightBand(traits.height || 1.78),
    buildPreset: traits.buildPreset || 'average',
    skinTone: traits.skinTone || '#d39c73',

    hairStyle,
    hairStyleLabel: findStyleLabel(HAIR_STYLES, hairStyle, 'hair'),
    hairColor,
    hairColorLabel: traits.hairGraying > 0.55 ? 'Graying' : findHexLabel(HAIR_COLORS, hairColor, 'Dark'),
    isLongHair,

    beardStyle,
    facialHair: beardStyle, // Legacy alias
    beardLabel: findStyleLabel(BEARD_STYLES, beardStyle, 'Clean-Shaven'),
    hasBeard: beardStyle !== 'none' && beardStyle !== 'stubble',

    scar: traits.scar || 'none',
    scarLabel: findStyleLabel(SCAR_OPTIONS, traits.scar, ''),
    scarHidden: scarIsHidden,
    eyeColor: traits.eyeColor || '#3b2416',
    eyeColorLabel: findHexLabel(EYE_COLORS, traits.eyeColor, ''),
    heterochromia: Boolean(traits.heterochromia),

    hat,
    hatLabel: findStyleLabel(HAT_STYLES, hat, 'bare head'),
    hatColor: outfit.hatColor || '',
    hatColorLabel: findClothingColorName(outfit.hatColor),
    isBareheaded: hat === 'none',
    isEasternHat: EASTERN_HATS.has(hat),
    isFrontierHat: FRONTIER_HATS.has(hat),

    eyewear,
    eyewearLabel: findStyleLabel(EYEWEAR_STYLES, eyewear, ''),
    isMasked: eyewear === 'bandana_mask',
    hasEyepatch: eyewear === 'eyepatch_left' || eyewear === 'eyepatch_right',
    hasSpectacles: eyewear === 'round_specs' || eyewear === 'tinted_specs' || eyewear === 'monocle',

    neckwear,
    coat,
    coatLabel: findStyleLabel(COAT_STYLES, coat, ''),
    coatColor: outfit.coatColor || '',
    coatColorLabel: findClothingColorName(outfit.coatColor),
    isFancyCoat: FANCY_COATS.has(coat),
    isRuggedCoat: RUGGED_COATS.has(coat),

    vest,
    vestLabel: findStyleLabel(VEST_STYLES, vest, ''),
    vestColor: outfit.vestColor || '',
    shirt,
    shirtLabel: findStyleLabel(SHIRT_STYLES, shirt, ''),
    shirtColor: outfit.shirtColor || '',
    shirtColorLabel: findClothingColorName(outfit.shirtColor),

    hiddenTraits,
    weaponDrawn: Boolean(combat?.isArmed?.()),
    isAiming: Boolean(combat?.isAiming?.()),
    isDrawing: Boolean(combat?.isDrawing?.()),
    weaponId: weaponSpec?.id || null,
    weaponName: weaponSpec?.name || 'firearm',
    wounded: healthRatio < 0.68,
    badlyWounded: healthRatio < 0.38,
    bleeding: Boolean(survivalState && survivalState.bleeding > 0.05),
    limping: Boolean(survivalState && survivalState.limpTimer > 0),
    parched: Boolean(survivalState && survivalState.thirst < 32),
    hungry: Boolean(survivalState && survivalState.hunger < 32),
    cash: survivalState ? survivalState.cash : 0,
    droverPrestige: survivalState ? (survivalState.droverPrestige ?? 10) : 10,
    isMounted: Boolean(controller?.isMounted),
    outfitSummary: outfitNotes.join(', '),
    fullDescription: describeCharacterAppearance(traits)
  };
}

/**
 * Captures ONLY the physical traits a witness could actually observe given clothing
 * concealment (`hides`), distance, and lighting visibility (day vs. night).
 */
export function buildObservedTraitsFromSnapshot(snap, { distance = 10, visibility = 1.0 } = {}) {
  if (!snap) {
    return { observed: { wasMasked: false }, summary: 'an armed stranger' };
  }
  const hidden = snap.hiddenTraits instanceof Set ? snap.hiddenTraits : new Set();
  const clearClose = distance <= 16 && visibility >= 0.60;
  const clearMid = distance <= 28 && visibility >= 0.42;

  const masked = Boolean(snap.isMasked || hidden.has('lower_face'));
  const observed = {
    wasMasked: masked,
    gender: clearMid ? snap.gender : null,
    heightBand: snap.heightBand || 'medium',
    buildPreset: (!hidden.has('build') && clearMid) ? snap.buildPreset : null,
    skinTone: (!masked && clearClose) ? snap.skinTone : null,

    hat: snap.hat || 'none',
    hatColor: (snap.hat && snap.hat !== 'none' && visibility >= 0.45) ? (snap.hatColor || '') : '',
    hatLabel: snap.hatLabel || '',
    hatColorLabel: snap.hatColorLabel || '',

    coat: snap.coat || 'none',
    coatColor: (snap.coat && snap.coat !== 'none' && visibility >= 0.45) ? (snap.coatColor || '') : '',
    coatLabel: snap.coatLabel || '',
    coatColorLabel: snap.coatColorLabel || '',

    vest: (snap.coat === 'none' && !hidden.has('vest') && snap.vest !== 'none') ? snap.vest : 'none',
    vestLabel: snap.vestLabel || '',
    shirt: (snap.coat === 'none' && snap.vest === 'none' && !hidden.has('shirt')) ? snap.shirt : null,
    shirtLabel: snap.shirtLabel || '',
    shirtColor: (snap.coat === 'none' && snap.vest === 'none' && !hidden.has('shirt') && visibility >= 0.45) ? (snap.shirtColor || '') : '',
    shirtColorLabel: snap.shirtColorLabel || '',

    eyewear: (snap.eyewear && snap.eyewear !== 'none' && clearMid) ? snap.eyewear : (masked ? 'bandana_mask' : 'none'),
    eyewearLabel: snap.eyewearLabel || '',

    // Hair obscured by full-cover hats (bonnet/coonskin) or crown hats on short hair
    hairStyle: (!hidden.has('hair') && !(hidden.has('hair_crown') && !snap.isLongHair) && clearMid)
      ? snap.hairStyle : null,
    hairColor: (!hidden.has('hair') && !(hidden.has('hair_crown') && !snap.isLongHair) && clearMid)
      ? snap.hairColor : null,
    hairColorLabel: snap.hairColorLabel || '',
    hairStyleLabel: snap.hairStyleLabel || '',

    // Beard & lower-face scars completely hidden by bandana mask!
    beardStyle: (!masked && !hidden.has('beard') && clearMid) ? snap.beardStyle : null,
    beardLabel: snap.beardLabel || '',

    scar: (!snap.scarHidden && snap.scar && snap.scar !== 'none' && clearClose) ? snap.scar : null,
    scarLabel: snap.scarLabel || '',

    heterochromia: (!hidden.has('eyes') && !hidden.has('eye_one') && clearClose && snap.heterochromia) ? true : false
  };

  // Build natural frontier witness phrasing strictly from what was actually seen
  const heightAdj = observed.heightBand === 'tall' ? 'tall' : (observed.heightBand === 'short' ? 'short' : '');
  const buildAdj = observed.buildPreset && observed.buildPreset !== 'average' ? observed.buildPreset : '';
  const who = observed.wasMasked
    ? 'masked rider'
    : (observed.gender === 'masculine' ? 'man' : observed.gender === 'feminine' ? 'woman' : 'stranger');
  const lead = [heightAdj, buildAdj, who].filter(Boolean).join(' ');

  const clauses = [];
  if (observed.coat && observed.coat !== 'none') {
    const col = observed.coatColor && observed.coatColorLabel ? `${observed.coatColorLabel} ` : '';
    clauses.push(`a ${col}${observed.coatLabel.toLowerCase()}`);
  } else if (observed.vest && observed.vest !== 'none') {
    clauses.push(`a ${observed.vestLabel.toLowerCase()}`);
  } else if (observed.shirt && observed.shirtLabel) {
    const col = observed.shirtColor && observed.shirtColorLabel ? `${observed.shirtColorLabel} ` : '';
    clauses.push(`a ${col}${observed.shirtLabel.toLowerCase()}`);
  }
  if (observed.hat && observed.hat !== 'none') {
    const col = observed.hatColor && observed.hatColorLabel ? `${observed.hatColorLabel} ` : '';
    clauses.push(`a ${col}${observed.hatLabel.toLowerCase()}`);
  } else if (observed.hat === 'none' && observed.hairStyle) {
    clauses.push(
      observed.hairStyle === 'bald'
        ? 'a shaved head'
        : `${observed.hairColorLabel.toLowerCase()} ${observed.hairStyleLabel.toLowerCase()} hair`
    );
  }
  if (observed.eyewear && observed.eyewear !== 'none' && observed.eyewear !== 'bandana_mask') {
    clauses.push(observed.eyewearLabel.toLowerCase());
  }
  if (observed.beardStyle && observed.beardStyle !== 'none') {
    clauses.push(`a ${observed.beardLabel.toLowerCase()}`);
  } else if (observed.beardStyle === 'none' && !observed.wasMasked) {
    clauses.push('a clean-shaven jaw');
  }
  if (observed.scar && observed.scarLabel) {
    clauses.push(`a ${observed.scarLabel.toLowerCase()}`);
  } else if (observed.heterochromia) {
    clauses.push('mismatched eyes');
  }

  const summary = clauses.length > 0
    ? `a ${lead} wearing/with ${clauses.slice(0, 3).join(', ')}`.replace('wearing/with', observed.coat !== 'none' || observed.hat !== 'none' ? 'in' : 'with')
    : `a ${lead}`;

  return { observed, summary };
}

/**
 * Lightweight store remembering each NPC's history with the player, recent nearby gunfire,
 * and regional witness descriptions that travel town-to-town via caravans, travelers & marshals.
 */
export class NpcMemoryStore {
  constructor() {
    /** @type {Map<number, object>} */
    this.records = new Map();

    // Recent world incident tracker (for post-gunfight & tense town reactions)
    this.lastGunshotSec = -999;
    this.lastGunshotPos = null;
    this.recentGunshotCount = 0;

    // Regional witness reports — each tracks which settlements & roaming groups have heard it!
    this.witnessReports = [];
    this.unsolvedThefts = []; // Missing stock noticed locally even when stolen unseen
    this._nextReportId = 1;
    this.onReportRecorded = null;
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
        lastSeenBeard: null,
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
      rec.lastSeenBeard = playerVisible.beardStyle;
    }
    return rec;
  }

  detectAppearanceChange(npcId, playerVisible) {
    const rec = this.records.get(npcId);
    if (!rec || rec.timesSpoken === 0 || !playerVisible) return null;

    if (rec.lastSeenEyewear === 'bandana_mask' && !playerVisible.isMasked) {
      return 'unmasked';
    }
    if (rec.lastSeenEyewear !== 'bandana_mask' && playerVisible.isMasked) {
      return 'masked_up';
    }
    if (rec.lastSeenBeard && rec.lastSeenBeard !== 'none' && playerVisible.beardStyle === 'none' && !playerVisible.isMasked) {
      return 'shaved';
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

  /**
   * Records a physically witnessed crime & description scoped strictly to the origin settlement
   * (and/or witness group). Spreads outward only when travelers/caravans/marshals carry word!
   */
  recordWitnessCrime(npcId, {
    settlementId = null,
    locationName = 'the frontier',
    groupId = -1,
    x = 0,
    z = 0,
    playerVisible = null,
    crime = 'holdup',
    distance = 10,
    visibility = 1.0,
    nowSec = 0,
    simDay = 1.0,
    witnessIds = null
  } = {}) {
    const ids = Array.isArray(witnessIds) && witnessIds.length > 0 ? witnessIds : (npcId != null && npcId >= 0 ? [npcId] : []);
    for (let i = 0; i < ids.length; i++) {
      const rec = this.get(ids[i]);
      rec.sawPlayerCrime = true;
      rec.tension = Math.max(rec.tension, 82);
      rec.trust = clamp(rec.trust - 38, -100, 100);
    }

    const meta = CRIME_META[crime] || CRIME_META.holdup;
    const { observed, summary } = buildObservedTraitsFromSnapshot(playerVisible, { distance, visibility });

    const knownSettlements = new Set();
    if (settlementId) knownSettlements.add(settlementId);
    const knownLocationNames = new Set();
    if (locationName) knownLocationNames.add(locationName);
    const knownGroups = new Set();
    if (groupId != null && groupId >= 0) knownGroups.add(groupId);

    const report = {
      id: this._nextReportId++,
      npcId: ids[0] ?? -1,
      witnessIds: new Set(ids),
      originSettlementId: settlementId || null,
      locationName: locationName || 'the frontier',
      x,
      z,
      crime,
      crimeLabel: meta.label,
      severity: meta.severity,
      bounty: meta.bounty,
      observed,
      description: summary,
      wasMasked: Boolean(observed.wasMasked),
      hat: observed.hat || 'none',
      coat: observed.coat || 'none',
      timeSec: nowSec || performance.now() * 0.001,
      simDay,
      expiresSimDay: simDay + meta.decayDays,
      knownSettlements,
      knownLocationNames,
      knownGroups,
      cleared: false
    };

    this.witnessReports.unshift(report);
    if (this.witnessReports.length > 24) {
      this.witnessReports.pop();
    }
    this.onReportRecorded?.(report);
    return report;
  }

  /**
   * Records a local unsolved theft (e.g., missing stable horses stolen unseen).
   * Passing caravans who later arrive here can cross-reference neutral trail sightings against it!
   */
  recordUnsolvedTheft({ settlementId, locationName = 'town', crime = 'horse_theft', itemLabel = 'horse', simDay = 1.0 } = {}) {
    if (!settlementId) return null;
    const entry = {
      settlementId,
      locationName,
      crime,
      itemLabel,
      simDay,
      matched: false
    };
    this.unsolvedThefts.unshift(entry);
    if (this.unsolvedThefts.length > 24) this.unsolvedThefts.pop();
    return entry;
  }

  /**
   * Cross-references a passing caravan's neutral trail sighting against unsolved local thefts
   * when that caravan reaches a settlement. Upgrades an unseen theft into a description suspicion report!
   */
  matchTrailSightingAtSettlement(settlementId, settlementName, sighting, currentSimDay = 1.0) {
    if (!settlementId || !sighting || !sighting.playerVisible) return null;
    const hasHorses = (sighting.extraHorseCount || 0) >= 1;
    const hasWagon = Boolean(sighting.hasWagon);
    if (!hasHorses && !hasWagon) return null;

    const theft = this.unsolvedThefts.find(
      (t) =>
        !t.matched &&
        t.settlementId === settlementId &&
        ((hasWagon && t.crime === 'wagon_theft') || (hasHorses && t.crime === 'horse_theft')) &&
        t.simDay <= (sighting.simDay || currentSimDay) + 0.08 &&
        currentSimDay - t.simDay <= 3.0
    );
    if (!theft) return null;

    theft.matched = true;
    const suspicionCrime = theft.crime === 'wagon_theft' ? 'wagon_theft_suspicion' : 'horse_theft_suspicion';
    const report = this.recordWitnessCrime(-1, {
      settlementId,
      locationName: settlementName || theft.locationName,
      x: sighting.x || 0,
      z: sighting.z || 0,
      playerVisible: sighting.playerVisible,
      crime: suspicionCrime,
      distance: sighting.distance || 22,
      visibility: sighting.visibility || 0.85,
      simDay: currentSimDay
    });
    return report;
  }

  /**
   * Compatibility alias used by ContractSystem (e.g., deserting with a loaned firearm).
   */
  recordWitnessReport(opts = {}) {
    return this.recordWitnessCrime(opts.npcId ?? -1, opts);
  }

  getReportById(reportId) {
    for (let i = 0; i < this.witnessReports.length; i++) {
      if (this.witnessReports[i].id === reportId) return this.witnessReports[i];
    }
    return null;
  }

  spreadReportToSettlement(reportId, settlementId, settlementName = null) {
    const rep = this.getReportById(reportId);
    if (!rep || rep.cleared) return false;
    let added = false;
    if (settlementId && !rep.knownSettlements.has(settlementId)) {
      rep.knownSettlements.add(settlementId);
      added = true;
    }
    if (settlementName && !rep.knownLocationNames.has(settlementName)) {
      rep.knownLocationNames.add(settlementName);
    }
    return added;
  }

  spreadReportToGroup(reportId, groupId) {
    const rep = this.getReportById(reportId);
    if (!rep || rep.cleared || groupId == null || groupId < 0) return false;
    if (rep.knownGroups.has(groupId)) return false;
    rep.knownGroups.add(groupId);
    return true;
  }

  /**
   * Returns only witness reports that have physically reached this settlement or roaming group.
   */
  getReportsKnownAt({ settlementId = null, locationName = null, groupId = -1, simDays = null } = {}) {
    const out = [];
    for (let i = 0; i < this.witnessReports.length; i++) {
      const rep = this.witnessReports[i];
      if (rep.cleared) continue;
      if (simDays != null && rep.expiresSimDay && simDays > rep.expiresSimDay) continue;
      const matchSettlement = settlementId && rep.knownSettlements.has(settlementId);
      const matchName = !settlementId && locationName && rep.knownLocationNames.has(locationName);
      const matchGroup = groupId != null && groupId >= 0 && rep.knownGroups.has(groupId);
      if (matchSettlement || matchName || matchGroup) {
        out.push(rep);
      }
    }
    return out;
  }

  /**
   * Scores how strongly the player's CURRENT visible appearance matches witness descriptions
   * that have physically reached this settlement or roaming group.
   */
  evaluateWitnessMatch({
    settlementId = null,
    locationName = null,
    groupId = -1,
    playerVisible = null,
    simDays = null
  } = {}) {
    if (!playerVisible || this.witnessReports.length === 0) return null;
    const known = this.getReportsKnownAt({ settlementId, locationName, groupId, simDays });
    if (known.length === 0) return null;

    const nowHidden = playerVisible.hiddenTraits instanceof Set ? playerVisible.hiddenTraits : new Set();
    let best = null;

    for (let i = 0; i < known.length; i++) {
      const rep = known[i];
      const obs = rep.observed || {};
      let earned = 0;
      let possible = 0;
      const matched = [];
      const changed = [];

      const checkTrait = (label, weight, obsVal, curVal, isCurHidden = false) => {
        if (obsVal == null || obsVal === '') return;
        possible += weight;
        if (isCurHidden) {
          // Trait is currently concealed (e.g., hat/mask/poncho hides it) -> neutral slight discount
          earned += weight * 0.15;
          return;
        }
        if (obsVal === curVal) {
          earned += weight;
          matched.push(label);
        } else {
          changed.push(label);
        }
      };

      // Mutable high-signal clothing traits
      if (obs.coat && obs.coat !== 'none') {
        checkTrait(obs.coatLabel || 'coat', 2.4, obs.coat, playerVisible.coat);
        if (obs.coatColor) checkTrait('coat color', 1.1, obs.coatColor, playerVisible.coatColor);
      } else if (obs.vest && obs.vest !== 'none') {
        checkTrait(obs.vestLabel || 'vest', 1.6, obs.vest, playerVisible.vest, nowHidden.has('vest'));
      } else if (obs.shirt) {
        checkTrait(obs.shirtLabel || 'shirt', 1.5, obs.shirt, playerVisible.shirt, nowHidden.has('shirt'));
      }

      if (obs.hat && obs.hat !== 'none') {
        checkTrait(obs.hatLabel || 'hat', 2.2, obs.hat, playerVisible.hat);
        if (obs.hatColor) checkTrait('hat color', 0.9, obs.hatColor, playerVisible.hatColor);
      }

      if (obs.wasMasked) {
        // Masked perpetrator: mask + clothes are almost everything witnesses have!
        possible += 2.2;
        if (playerVisible.isMasked) {
          earned += 2.2;
          matched.push('face mask');
        } else {
          changed.push('removed mask');
        }
      } else if (obs.eyewear && obs.eyewear !== 'none') {
        checkTrait(obs.eyewearLabel || 'eyewear', 1.6, obs.eyewear, playerVisible.eyewear);
      }

      // Mutable grooming traits (only recorded if witness actually saw them!)
      if (obs.beardStyle != null) {
        const beardHiddenNow = playerVisible.isMasked || nowHidden.has('beard') || nowHidden.has('lower_face');
        checkTrait(obs.beardStyle === 'none' ? 'clean-shaven face' : (obs.beardLabel || 'beard'), 2.1, obs.beardStyle, playerVisible.beardStyle, beardHiddenNow);
      }
      if (obs.hairStyle != null) {
        const hairHiddenNow = nowHidden.has('hair') || (nowHidden.has('hair_crown') && !playerVisible.isLongHair);
        checkTrait('hairstyle', 1.7, obs.hairStyle, playerVisible.hairStyle, hairHiddenNow);
        if (obs.hairColor) {
          checkTrait('hair color', 1.0, obs.hairColor, playerVisible.hairColor, hairHiddenNow);
        }
      }

      // Distinctive facial traits (scar / heterochromia)
      if (obs.scar) {
        checkTrait(obs.scarLabel || 'facial scar', 2.4, obs.scar, playerVisible.scar, playerVisible.scarHidden);
      }
      if (obs.heterochromia) {
        checkTrait('mismatched eyes', 2.2, true, playerVisible.heterochromia, nowHidden.has('eyes') || nowHidden.has('eye_one'));
      }

      // Subtle immutable traits (only low weight so disguises can genuinely beat recognition!)
      checkTrait('height', 0.75, obs.heightBand, playerVisible.heightBand);
      if (obs.buildPreset) {
        checkTrait('build', 0.95, obs.buildPreset, playerVisible.buildPreset, nowHidden.has('build'));
      }
      if (obs.gender) {
        checkTrait('gender', 0.6, obs.gender, playerVisible.gender);
      }

      if (possible <= 0.1) continue;
      let confidence = clamp(earned / possible, 0, 1);

      // Masked crimes cannot reach 'positive' on unmasked players if they swapped coat & hat!
      if (obs.wasMasked && !playerVisible.isMasked && changed.length >= 2) {
        confidence *= 0.58;
      }
      // Wearing a mask right now hides face identity from unmasked wanted descriptions, unless clothes match closely
      if (!obs.wasMasked && playerVisible.isMasked && matched.length <= 2) {
        confidence *= 0.65;
      }

      let tier = 'none';
      if (confidence >= 0.70) tier = 'positive';
      else if (confidence >= 0.50) tier = 'probable';
      else if (confidence >= 0.36) tier = 'vague';

      if (tier !== 'none' && (!best || confidence > best.confidence)) {
        best = {
          report: rep,
          confidence,
          tier,
          matchedTraits: matched,
          changedTraits: changed
        };
      }
    }

    return best;
  }

  /**
   * Backwards-compatible wrapper returning the matched report (or null).
   */
  getLocalWitnessMatch(locationName, playerVisible, { settlementId = null, groupId = -1, simDays = null } = {}) {
    const evalRes = this.evaluateWitnessMatch({ settlementId, locationName, groupId, playerVisible, simDays });
    return evalRes ? evalRes.report : null;
  }

  getActiveBountyAt({ settlementId = null, locationName = null, groupId = -1, simDays = null } = {}) {
    const known = this.getReportsKnownAt({ settlementId, locationName, groupId, simDays });
    let total = 0;
    for (let i = 0; i < known.length; i++) total += known[i].bounty || 0;
    return total;
  }

  clearBountiesAt({ settlementId = null, locationName = null } = {}) {
    let cleared = 0;
    for (let i = 0; i < this.witnessReports.length; i++) {
      const rep = this.witnessReports[i];
      if (rep.cleared) continue;
      if ((settlementId && rep.knownSettlements.has(settlementId)) || (locationName && rep.knownLocationNames.has(locationName))) {
        rep.cleared = true;
        cleared++;
      }
    }
    return cleared;
  }
}

export function createNpcMemoryStore() {
  return new NpcMemoryStore();
}
