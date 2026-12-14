// Core Survival Vitals, Exposure, Inventory, Economy, Wardrobe Ownership & Permadeath Engine
// Wires directly into hitboxes.js ballistic trauma, clothingSchema.js insulation/ownership,
// macroWorld.js biome climate, lighting.js day/night time, and animatedFlames campfires.

import { evaluateBallisticImpact } from '../character/hitboxes.js';
import {
  BELT_STYLES,
  BOOT_STYLES,
  COAT_STYLES,
  EYEWEAR_STYLES,
  GLOVE_STYLES,
  HAT_STYLES,
  NECKWEAR_STYLES,
  PANTS_STYLES,
  SHIRT_STYLES,
  STARTER_OUTFIT,
  VEST_STYLES,
  sanitizeOutfit
} from '../character/clothingSchema.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { GOLD_ITEM_IDS, getItemDef, getItemSize, formatMoney } from './itemCatalog.js';

export const STARTING_CASH = 45.0;
export const POCKET_SLOTS = 4.0;      // Dynamic size/weight capacity of coat & trouser pockets
export const SLOTS_PER_PACK = 16.0;   // Dynamic size/weight capacity per Canvas Trail Pack
export const MAX_PLAYER_PACKS = 1;
export const MAX_HORSE_PACKS = 2;

const LONGARM_IDS = new Set(['carbine_rifle', 'coach_shotgun']);
const SIDEARM_IDS = new Set(['revolver_colt']);

const CLOTHING_SLOT_LISTS = {
  hat: HAT_STYLES,
  eyewear: EYEWEAR_STYLES,
  neckwear: NECKWEAR_STYLES,
  shirt: SHIRT_STYLES,
  vest: VEST_STYLES,
  coat: COAT_STYLES,
  gloves: GLOVE_STYLES,
  belt: BELT_STYLES,
  pants: PANTS_STYLES,
  boots: BOOT_STYLES
};

export const CLOTHING_SLOTS = Object.keys(CLOTHING_SLOT_LISTS);

export function getClothingPrice(slot, styleId) {
  if (!styleId || styleId === 'none') return 0;
  const list = CLOTHING_SLOT_LISTS[slot];
  if (!list) return 0;
  const found = list.find((it) => it.id === styleId);
  return found ? Number(found.retailPrice) || 0 : 0;
}

export function getClothingLabel(slot, styleId) {
  const list = CLOTHING_SLOT_LISTS[slot];
  if (!list) return styleId || '';
  const found = list.find((it) => it.id === styleId);
  return found ? found.label : styleId || '';
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Compute passive warmth insulation score from currently worn 1865 garments (0 = light summer wear, 28 = heavy winter gear)
export function computeOutfitInsulation(outfit) {
  const o = sanitizeOutfit(outfit);
  let warmth = 4; // Base shirt & trousers

  // Coats & Ponchos
  if (o.coat === 'shearling_coat') warmth += 18;
  else if (o.coat === 'cavalry_coat' || o.coat === 'frock_coat' || o.coat === 'duster_coat') warmth += 12;
  else if (o.coat === 'frontier_poncho' || o.coat === 'buckskin_coat' || o.coat === 'cape_drifter' || o.coat === 'ranch_jacket') warmth += 10;
  else if (o.coat === 'shawl_wrap' || o.coat === 'tailcoat') warmth += 7;

  // Vests
  if (o.vest === 'sheepskin_vest' || o.vest === 'quilted_vest') warmth += 6;
  else if (o.vest && o.vest !== 'none') warmth += 3;

  // Shirts
  if (o.shirt === 'union_suit' || o.shirt === 'plaid_flannel' || o.shirt === 'fringe_buckskin') warmth += 3;
  else if (o.shirt === 'sleeveless_trail') warmth -= 2;

  // Hats & Neckwear & Gloves
  if (o.hat === 'coonskin') warmth += 6;
  else if (o.hat && o.hat !== 'none') warmth += 2;
  if (o.neckwear === 'scarf_trail') warmth += 4;
  if (o.gloves && o.gloves !== 'none') warmth += 3;
  if (o.pants === 'woolly_chaps' || o.pants === 'leather_chaps') warmth += 4;

  return warmth;
}

/**
 * Per-zone cold protection mapped directly to anatomical hitboxes & clothing slots (0.0 = bare, 0.95 = fully shielded).
 * - head: hats + scarves/bandanas
 * - hands: gloves
 * - torso: coats + vests + shirts
 * - feet: boots + leather/woolly chaps
 */
export function computeZoneColdProtection(outfit) {
  const o = sanitizeOutfit(outfit);

  // Head & ears
  let head = 0.08;
  if (o.hat === 'coonskin') head += 0.72;
  else if (o.hat && o.hat !== 'none') head += 0.44;
  if (o.neckwear === 'scarf_trail') head += 0.28;
  else if (o.neckwear && o.neckwear !== 'none') head += 0.14;

  // Hands (Gloves protect fingers from frostbite!)
  let hands = 0.08;
  if (o.gloves && o.gloves !== 'none') hands = 0.86;

  // Feet (Boots + chaps protect toes & shins from frostbite!)
  let feet = 0.06;
  if (o.boots && o.boots !== 'none') {
    feet = o.boots === 'moccasins' ? 0.62 : 0.84;
  }
  if (o.pants === 'woolly_chaps') feet += 0.12;
  else if (o.pants === 'leather_chaps') feet += 0.08;

  // Torso (Coat + vest + shirt)
  let torso = 0.16;
  if (o.coat === 'shearling_coat') torso += 0.68;
  else if (o.coat === 'cavalry_coat' || o.coat === 'frock_coat' || o.coat === 'duster_coat') torso += 0.50;
  else if (o.coat && o.coat !== 'none') torso += 0.36;
  if (o.vest === 'sheepskin_vest' || o.vest === 'quilted_vest') torso += 0.20;
  else if (o.vest && o.vest !== 'none') torso += 0.10;
  if (o.shirt === 'union_suit' || o.shirt === 'plaid_flannel' || o.shirt === 'fringe_buckskin') torso += 0.10;

  return {
    head: clamp(head, 0.05, 0.96),
    hands: clamp(hands, 0.05, 0.96),
    torso: clamp(torso, 0.05, 0.96),
    feet: clamp(feet, 0.05, 0.96)
  };
}

/**
 * Per-zone clothing material soak & dry multipliers:
 * - Leather / oiled gear (duster, poncho, leather chaps, riding boots): resists soaking & sheds water faster
 * - Heavy wool / fur / shearling: resists brief splash slightly, but holds water much longer once soaked (slower drying!)
 * - Light cotton / linen: soaks quickly when submerged, dries quickly in wind/sun
 */
export function computeZoneWetnessProps(outfit) {
  const o = sanitizeOutfit(outfit);

  // Feet (Boots)
  let feetSoak = 1.25;
  let feetDry = 1.25;
  if (o.boots && o.boots !== 'none') {
    if (o.boots === 'moccasins') {
      feetSoak = 1.05;
      feetDry = 0.95;
    } else {
      // Stiff oiled leather frontier boots resist shallow creek splashes well!
      feetSoak = 0.52;
      feetDry = 1.05;
    }
  }

  // Legs (Pants / Chaps / Long Coat Tails)
  let legsSoak = 1.0;
  let legsDry = 1.0;
  if (o.pants === 'leather_chaps') {
    legsSoak = 0.58;
    legsDry = 1.15;
  } else if (o.pants === 'woolly_chaps') {
    legsSoak = 0.85;
    legsDry = 0.58;
  } else if (o.pants === 'riding_skirt' || o.pants === 'frontier_skirt') {
    legsSoak = 1.18;
    legsDry = 0.85;
  }

  // Torso (Coats, Vests & Shirts)
  let torsoSoak = 1.25;
  let torsoDry = 1.32;
  if (o.coat === 'shearling_coat') {
    torsoSoak = 0.78;
    torsoDry = 0.55; // Heavy fleece/wool holds water long after soaking!
  } else if (o.coat === 'duster_coat' || o.coat === 'frontier_poncho' || o.coat === 'buckskin_coat') {
    torsoSoak = 0.52; // Oiled/waxed canvas & buckskin shed water!
    torsoDry = 1.12;
  } else if (o.coat === 'cavalry_coat' || o.coat === 'frock_coat' || o.coat === 'cape_drifter' || o.coat === 'ranch_jacket') {
    torsoSoak = 0.82;
    torsoDry = 0.72;
  } else if (o.vest === 'sheepskin_vest' || o.vest === 'quilted_vest') {
    torsoSoak = 0.92;
    torsoDry = 0.68;
  } else if (o.shirt === 'plaid_flannel' || o.shirt === 'union_suit') {
    torsoSoak = 1.12;
    torsoDry = 0.92;
  }

  return {
    feet: { soakMult: feetSoak, dryMult: feetDry },
    legs: { soakMult: legsSoak, dryMult: legsDry },
    torso: { soakMult: torsoSoak, dryMult: torsoDry }
  };
}

export class SurvivalState {
  constructor() {
    // Core vitals (0 - 100)
    this.health = 100;
    this.maxHealth = 100;
    this.hunger = 100;
    this.thirst = 100;
    this.stamina = 100;
    this.bodyTemp = 50; // 0 = Hypothermia, 50 = Ideal Comfort, 100 = Heatstroke
    this.ambientTemp = 52;
    this.wetness = 0; // 0 = Dry, 100 = Soaked through (weighted average of feet/legs/torso)
    this.wetnessZones = { feet: 0, legs: 0, torso: 0 }; // 0..100 depth-aware & clothes-aware per zone!
    this.wetnessRate = 0; // Live overall change/sec for F3 debug telemetry
    this.heatExhaustion = 0; // 0..100 sunstroke / heat stress
    this.frostbite = { head: 0, hands: 0, torso: 0, feet: 0 }; // 0..100 per anatomical zone (hitboxes.js)
    this.bleeding = 0; // HP/sec drain while bleeding
    this.limpTimer = 0; // Seconds remaining of leg limp
    this.legFracture = 0; // 0..100 fractured / sprained leg severity
    this.legSplinted = false; // Stabilized by Wooden Field Splint
    this.armInjury = 0; // 0..100 arm gunshot trauma (aim sway + reload penalty)
    this.bulletLodged = false; // Caps natural HP recovery at 65 until extracted with Bowie Knife
    this.whiskeyNumbTimer = 0; // Pain-numbing timer after drinking Rye Whiskey
    this._forageCooldowns = new Map(); // cellKey -> timestamp (ms)
    this.lastTelemetry = {
      biomeName: 'Eastern Seaboard',
      biomeId: 'easternSeaboard',
      elevation: 0,
      baseAmbient: 52,
      rawInsulation: 6,
      effectiveInsulation: 6,
      zoneProtection: { head: 0.08, hands: 0.08, torso: 0.25, feet: 0.84 },
      waterDepth: 0,
      riverSpeed: 0,
      dryFactor: 1.0
    };

    // Economy & Physical Storage (Start empty-handed: buy Trail Packs, Holsters, Slings & Provisions!)
    this.cash = STARTING_CASH;
    this.inventory = new Map();       // On-person pockets (2 slots) + worn Trail Pack (+8 slots)
    this.horseInventory = new Map();  // Items stored inside horse saddle packs (+8 slots per pack, up to 2 packs)

    // Physical Trail Packs (same physical pack can be worn by player OR strapped to horse!)
    this.playerPacks = 0; // 0..1
    this.horsePacks = 0;  // 0..2

    // Physical Firearm Carry Gear & Live Physical Weapon Locations (no magic inventory hiding!)
    this.holsterCount = 0;         // 0 = none, 1 = single hip holster (right or left), 2 = dual hip holsters!
    this.holsterSide = 'right';    // 'right' | 'left' preference when owning 1 holster
    this.hasHolster = false;       // true when holsterCount >= 1
    this.hasRightHolster = false;  // true when owning right hip holster
    this.hasLeftHolster = false;   // true when owning left hip holster
    this.hasSling = false;         // Leather Shoulder Sling (across back)
    this.hasScabbard = false;      // Horse Saddle Scabbard (right saddle fender)

    this.handWeapon = null;        // Currently held in main hand ('revolver_colt' | 'carbine_rifle' | 'coach_shotgun' | null)
    this.offhandWeapon = null;     // Second revolver held in off-hand when dual-wielding ('revolver_colt' | null)
    this.holsterWeapon = null;     // Visibly holstered on right hip ('revolver_colt' | null)
    this.leftHolsterWeapon = null; // Visibly holstered on left hip ('revolver_colt' | null)
    this.slingWeapon = null;       // Visibly slung across back ('carbine_rifle' | 'coach_shotgun' | null)
    this.scabbardWeapon = null;    // Visibly tucked in horse's leather saddle scabbard ('carbine_rifle' | 'coach_shotgun' | null)

    // Owned clothing wardrobe keys (`slot:styleId`)
    this.ownedClothing = new Set();
    for (const slot of CLOTHING_SLOTS) {
      const starterId = STARTER_OUTFIT[slot];
      if (starterId) this.ownedClothing.add(`${slot}:${starterId}`);
      this.ownedClothing.add(`${slot}:none`);
    }

    // State & Context Flags
    this.nearCampfire = false;
    this.isIndoors = false;
    this.isDead = false;
    this.causeOfDeath = '';
    this.damageFlash = 0;

    // Frontier Life Chronicle (displayed on Permadeath Epitaph!)
    this.daysSurvived = 1.0;
    this.distanceTraveled = 0; // meters
    this.goldEarnedTotal = 0;
    this.goldPannedCount = 0;
    this.campfiresLit = 0;
    this.contractsCompleted = 0;
    this.settlementsVisited = new Set(['Port Merrick']);
    this.discoveredLocations = new Set(['Port Merrick']);

    // Drover & Rancher Reputation (affects cowboy hiring pay, loyalty & oversized-herd complaints!)
    this.droverPrestige = 10; // -100 .. 100
    this.headDeliveredTotal = 0;
    this.wildHorsesTamed = 0;

    this._lastPosX = null;
    this._lastPosZ = null;
    this._listeners = new Set();
    this._toastQueue = [];
    this.onDeath = null;
    this.onToast = null;
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _emitChange() {
    this._listeners.forEach((fn) => fn(this));
  }

  pushToast(message, tone = 'info') {
    this.onToast?.(message, tone);
  }

  // --- Physical Packs, Horse Storage & Carry Capacity Helpers ---

  getTotalPacks() {
    return this.playerPacks + this.horsePacks;
  }

  getPlayerSlotCapacity() {
    return POCKET_SLOTS + this.playerPacks * SLOTS_PER_PACK;
  }

  getPlayerUsedSlots() {
    let used = 0;
    for (const [id, qty] of this.inventory.entries()) {
      if (qty > 0) used += getItemSize(id) * qty;
    }
    return Math.round(used * 10) / 10;
  }

  getHorseSlotCapacity() {
    return this.horsePacks * SLOTS_PER_PACK;
  }

  getHorseUsedSlots() {
    let used = 0;
    for (const [id, qty] of this.horseInventory.entries()) {
      if (qty > 0) used += getItemSize(id) * qty;
    }
    return Math.round(used * 10) / 10;
  }

  canCarryInPlayerPack(itemId, qty = 1) {
    const need = getItemSize(itemId) * Math.max(1, qty);
    return this.getPlayerUsedSlots() + need <= this.getPlayerSlotCapacity() + 0.001;
  }

  canCarryInHorsePack(itemId, qty = 1) {
    if (this.horsePacks <= 0) return false;
    const need = getItemSize(itemId) * Math.max(1, qty);
    return this.getHorseUsedSlots() + need <= this.getHorseSlotCapacity() + 0.001;
  }

  movePackToHorse() {
    if (this.playerPacks <= 0) return { ok: false, reason: 'You are not wearing a Trail Pack.' };
    if (this.horsePacks >= MAX_HORSE_PACKS) return { ok: false, reason: `Your horse already carries ${MAX_HORSE_PACKS} Trail Packs (max).` };
    this.playerPacks -= 1;
    this.horsePacks += 1;
    // Move any overflow stacks beyond pocket slots cleanly into the newly strapped horse pack!
    const newCap = this.getPlayerSlotCapacity();
    if (this.getPlayerUsedSlots() > newCap) {
      const entries = Array.from(this.inventory.entries());
      for (let i = entries.length - 1; i >= newCap; i--) {
        const [id, qty] = entries[i];
        this.inventory.delete(id);
        this.horseInventory.set(id, (this.horseInventory.get(id) || 0) + qty);
      }
    }
    this._emitChange();
    return { ok: true };
  }

  wearPackFromHorse() {
    if (this.horsePacks <= 0) return { ok: false, reason: 'Your horse has no Trail Packs strapped.' };
    if (this.playerPacks >= MAX_PLAYER_PACKS) return { ok: false, reason: 'You are already wearing a Trail Pack on your back.' };
    const newHorseCap = (this.horsePacks - 1) * SLOTS_PER_PACK;
    if (this.getHorseUsedSlots() > newHorseCap) {
      // Shift overflow horse items into the pack you're putting on your back if space allows
      const overflow = this.getHorseUsedSlots() - newHorseCap;
      const freeAfterWear = (this.getPlayerSlotCapacity() + SLOTS_PER_PACK) - this.getPlayerUsedSlots();
      if (overflow > freeAfterWear) {
        return { ok: false, reason: 'Empty a few items from your horse’s pack before taking it off.' };
      }
      const hEntries = Array.from(this.horseInventory.entries());
      for (let i = hEntries.length - 1; i >= newHorseCap; i--) {
        const [id, qty] = hEntries[i];
        this.horseInventory.delete(id);
        this.inventory.set(id, (this.inventory.get(id) || 0) + qty);
      }
    }
    this.horsePacks -= 1;
    this.playerPacks += 1;
    this._emitChange();
    return { ok: true };
  }

  transferItemToHorse(itemId, qty = 1) {
    const cur = this.getItemCount(itemId);
    if (cur <= 0) return { ok: false, reason: 'Item not in your pack.' };
    if (this.horsePacks <= 0) return { ok: false, reason: 'Strap a Trail Pack onto your horse first!' };
    if (!this.canCarryInHorsePack(itemId)) return { ok: false, reason: 'Horse saddle packs are full.' };
    const moveQty = Math.min(cur, qty);
    this.removeItem(itemId, moveQty);
    this.horseInventory.set(itemId, (this.horseInventory.get(itemId) || 0) + moveQty);
    this._emitChange();
    return { ok: true, qty: moveQty };
  }

  transferItemFromHorse(itemId, qty = 1) {
    const cur = this.horseInventory.get(itemId) || 0;
    if (cur <= 0) return { ok: false, reason: 'Item not in horse packs.' };
    if (!this.canCarryInPlayerPack(itemId)) {
      return { ok: false, reason: this.playerPacks === 0 ? 'Your pockets are full — wear a Trail Pack!' : 'Your Trail Pack is full.' };
    }
    const moveQty = Math.min(cur, qty);
    const next = cur - moveQty;
    if (next <= 0) this.horseInventory.delete(itemId);
    else this.horseInventory.set(itemId, next);
    this.inventory.set(itemId, (this.inventory.get(itemId) || 0) + moveQty);
    this._emitChange();
    return { ok: true, qty: moveQty };
  }

  // --- Per-Wagon Pack & Cargo Helpers (Unlimited packs across owned/rented wagons!) ---

  bindNearbyWagonResolver(fn) {
    this._nearbyWagonFn = fn;
  }

  getNearbyAccessibleWagon() {
    return this._nearbyWagonFn ? this._nearbyWagonFn() : null;
  }

  movePackToWagon(wagon, from = 'player') {
    if (!wagon || (!wagon.isOwned && !wagon.isRented)) {
      return { ok: false, reason: 'Park an owned or rented wagon nearby to load Trail Packs.' };
    }
    const maxWagonPacks = wagon.spec?.maxPacks || 4;
    if ((wagon.cargoPacks || 0) >= maxWagonPacks) {
      return { ok: false, reason: `${wagon.spec?.name || 'Wagon'} is already full (${maxWagonPacks}/${maxWagonPacks} packs).` };
    }
    if (from === 'horse') {
      if (this.horsePacks <= 0) return { ok: false, reason: 'No Trail Pack strapped on your horse.' };
      const newCap = (this.horsePacks - 1) * SLOTS_PER_PACK;
      if (this.getHorseUsedSlots() > newCap) {
        return { ok: false, reason: 'Unload a few items from your horse pack before moving it to the wagon.' };
      }
      this.horsePacks -= 1;
    } else {
      if (this.playerPacks <= 0) return { ok: false, reason: 'No Trail Pack worn on your back.' };
      const newCap = POCKET_SLOTS;
      if (this.getPlayerUsedSlots() > newCap) {
        return { ok: false, reason: 'Move items out of your worn pack before stowing it in the wagon.' };
      }
      this.playerPacks -= 1;
    }
    wagon.cargoPacks = (wagon.cargoPacks || 0) + 1;
    this._emitChange();
    return { ok: true };
  }

  takePackFromWagon(wagon, target = 'player') {
    if (!wagon || (wagon.cargoPacks || 0) <= 0) {
      return { ok: false, reason: 'No Trail Packs loaded in this wagon.' };
    }
    if (target === 'horse' && this.horsePacks >= MAX_HORSE_PACKS) {
      return { ok: false, reason: 'Your horse already carries the maximum 2 saddle packs.' };
    }
    if (target === 'player' && this.playerPacks >= MAX_PLAYER_PACKS) {
      return { ok: false, reason: 'You are already wearing a Trail Pack on your back.' };
    }
    const newWagonCap = (wagon.cargoPacks - 1) * SLOTS_PER_PACK;
    if (wagon.getCargoUsedSlots() > newWagonCap) {
      return { ok: false, reason: 'Take a few items out of the wagon before removing a Trail Pack.' };
    }
    wagon.cargoPacks -= 1;
    if (target === 'horse') this.horsePacks += 1;
    else this.playerPacks += 1;
    this._emitChange();
    return { ok: true };
  }

  transferItemToWagon(wagon, itemId, qty = 1) {
    if (!wagon || (!wagon.isOwned && !wagon.isRented)) return { ok: false, reason: 'No owned/rented wagon nearby.' };
    const cur = this.inventory.get(itemId) || 0;
    if (cur <= 0) return { ok: false, reason: 'Item not in your pack.' };
    if ((wagon.cargoPacks || 0) <= 0) return { ok: false, reason: 'Load a Trail Pack into the wagon first!' };
    if (!wagon.canCarryInCargo(itemId)) return { ok: false, reason: 'Wagon cargo packs are full.' };
    const moveQty = Math.min(cur, qty);
    this.removeItem(itemId, moveQty);
    wagon.cargoInventory.set(itemId, (wagon.cargoInventory.get(itemId) || 0) + moveQty);
    this._emitChange();
    return { ok: true, qty: moveQty };
  }

  transferItemFromWagon(wagon, itemId, qty = 1) {
    if (!wagon) return { ok: false, reason: 'No wagon nearby.' };
    const cur = wagon.cargoInventory.get(itemId) || 0;
    if (cur <= 0) return { ok: false, reason: 'Item not in wagon.' };
    if (!this.canCarryInPlayerPack(itemId)) {
      return { ok: false, reason: 'Your pack/pockets are full.' };
    }
    const moveQty = Math.min(cur, qty);
    const next = cur - moveQty;
    if (next <= 0) wagon.cargoInventory.delete(itemId);
    else wagon.cargoInventory.set(itemId, next);
    this.inventory.set(itemId, (this.inventory.get(itemId) || 0) + moveQty);
    this._emitChange();
    return { ok: true, qty: moveQty };
  }

  // --- Physical Firearm Carry Helpers (Hands, Hip Holster, Shoulder Sling, Horse Saddle Scabbard) ---

  _syncHolsterFlags() {
    this.hasHolster = this.holsterCount >= 1;
    if (this.holsterCount >= 2) {
      this.hasRightHolster = true;
      this.hasLeftHolster = true;
    } else if (this.holsterCount === 1) {
      this.hasRightHolster = this.holsterSide === 'right';
      this.hasLeftHolster = this.holsterSide === 'left';
    } else {
      this.hasRightHolster = false;
      this.hasLeftHolster = false;
    }
  }

  /**
   * Flips a single hip holster (and any revolver stowed inside it) between Right and Left hip.
   */
  setHolsterSide(side) {
    const next = side === 'left' ? 'left' : 'right';
    if (this.holsterSide === next) return;
    this.holsterSide = next;
    if (this.holsterCount === 1) {
      if (next === 'left' && this.holsterWeapon && !this.leftHolsterWeapon) {
        this.leftHolsterWeapon = this.holsterWeapon;
        this.holsterWeapon = null;
      } else if (next === 'right' && this.leftHolsterWeapon && !this.holsterWeapon) {
        this.holsterWeapon = this.leftHolsterWeapon;
        this.leftHolsterWeapon = null;
      }
    }
    this._syncHolsterFlags();
    this._emitChange();
  }

  getRevolverCount() {
    let n = 0;
    if (this.handWeapon === 'revolver_colt') n++;
    if (this.offhandWeapon === 'revolver_colt') n++;
    if (this.holsterWeapon === 'revolver_colt') n++;
    if (this.leftHolsterWeapon === 'revolver_colt') n++;
    return n;
  }

  isDualWielding() {
    return this.handWeapon === 'revolver_colt' && this.offhandWeapon === 'revolver_colt';
  }

  getWeaponLocation(weaponId) {
    if (!weaponId) return null;
    if (this.handWeapon === weaponId) return 'hand';
    if (this.offhandWeapon === weaponId) return 'hand';
    if (this.holsterWeapon === weaponId) return 'holster';
    if (this.leftHolsterWeapon === weaponId) return 'left_holster';
    if (this.slingWeapon === weaponId) return 'sling';
    if (this.scabbardWeapon === weaponId) return 'scabbard';
    return null;
  }

  ownsWeapon(weaponId) {
    return this.getWeaponLocation(weaponId) !== null;
  }

  getOwnedWeapons() {
    const out = [];
    for (const w of [this.handWeapon, this.offhandWeapon, this.holsterWeapon, this.leftHolsterWeapon, this.slingWeapon, this.scabbardWeapon]) {
      if (w && !out.includes(w)) out.push(w);
    }
    return out;
  }

  canAcquireWeapon(weaponId) {
    if (SIDEARM_IDS.has(weaponId)) {
      const owned = this.getRevolverCount();
      if (owned >= 2) {
        return { ok: false, reason: 'You already carry a matched pair of Revolvers!' };
      }
      if (owned === 1 && this.holsterCount < 2) {
        return { ok: false, reason: 'Buy a 2nd Leather Gun Holster ($8) to carry & dual-wield two Revolvers!' };
      }
      if (this.hasRightHolster && !this.holsterWeapon) return { ok: true, target: 'holster' };
      if (this.hasLeftHolster && !this.leftHolsterWeapon) return { ok: true, target: 'left_holster' };
      if (!this.handWeapon) return { ok: true, target: 'hand' };
      return { ok: false, reason: 'Buy a Leather Gun Holster ($8) or free your hands to carry a Revolver.' };
    }
    if (this.ownsWeapon(weaponId)) {
      return { ok: false, reason: `You already carry a ${getItemDef(weaponId)?.name || weaponId}.` };
    }
    if (LONGARM_IDS.has(weaponId)) {
      if (this.hasSling && !this.slingWeapon) return { ok: true, target: 'sling' };
      if (this.hasScabbard && !this.scabbardWeapon) return { ok: true, target: 'scabbard' };
      if (!this.handWeapon) return { ok: true, target: 'hand' };
      return { ok: false, reason: 'Longarms cannot fit in pockets! Buy a Shoulder Sling ($6) or Horse Saddle Scabbard ($12).' };
    }
    return { ok: false, reason: 'Unknown firearm.' };
  }

  _placeAcquiredWeapon(weaponId, target) {
    if (target === 'holster') this.holsterWeapon = weaponId;
    else if (target === 'left_holster') this.leftHolsterWeapon = weaponId;
    else if (target === 'sling') this.slingWeapon = weaponId;
    else if (target === 'scabbard') this.scabbardWeapon = weaponId;
    else this.handWeapon = weaponId;
    this._emitChange();
  }

  /**
   * Moves currently held weapon(s) into their physical stow slot(s) (Holsters / Shoulder Sling / Horse Scabbard).
   */
  stowHandWeapon({ nearHorse = false } = {}) {
    const w = this.handWeapon;
    if (!w) return { ok: true, stowed: null };
    if (SIDEARM_IDS.has(w)) {
      if (this.offhandWeapon === w) {
        // Dual-wielding: stow both revolvers cleanly into right & left hip holsters!
        if (this.hasRightHolster && this.hasLeftHolster && !this.holsterWeapon && !this.leftHolsterWeapon) {
          this.holsterWeapon = w;
          this.leftHolsterWeapon = this.offhandWeapon;
          this.handWeapon = null;
          this.offhandWeapon = null;
          this._emitChange();
          return { ok: true, slot: 'dual_holster' };
        }
      }
      if (this.hasRightHolster && !this.holsterWeapon) {
        this.holsterWeapon = w;
        this.handWeapon = null;
        this.offhandWeapon = null;
        this._emitChange();
        return { ok: true, slot: 'holster' };
      }
      if (this.hasLeftHolster && !this.leftHolsterWeapon) {
        this.leftHolsterWeapon = w;
        this.handWeapon = null;
        this.offhandWeapon = null;
        this._emitChange();
        return { ok: true, slot: 'left_holster' };
      }
      return { ok: false, reason: 'Buy a Leather Gun Holster ($8) at the Gunsmith to holster your Revolver!' };
    }
    if (LONGARM_IDS.has(w)) {
      if (this.hasSling && !this.slingWeapon) {
        this.slingWeapon = w;
        this.handWeapon = null;
        this._emitChange();
        return { ok: true, slot: 'sling' };
      }
      if (nearHorse && this.hasScabbard && !this.scabbardWeapon) {
        this.scabbardWeapon = w;
        this.handWeapon = null;
        this._emitChange();
        return { ok: true, slot: 'scabbard' };
      }
      return {
        ok: false,
        reason: this.hasScabbard && !nearHorse
          ? 'Step beside your horse to slide this into the Saddle Scabbard — or buy a Shoulder Sling ($6)!'
          : 'Cannot hide a Rifle/Shotgun in pockets! Buy a Leather Shoulder Sling ($6) or Horse Saddle Scabbard ($12).'
      };
    }
    return { ok: false, reason: 'Cannot stow this weapon.' };
  }

  /**
   * Draws a physically carried firearm into the player's hands.
   * When carrying 2 Revolvers in dual hip holsters, drawing draws BOTH simultaneously!
   */
  drawPhysicalWeapon(weaponId, { nearHorse = false } = {}) {
    const loc = this.getWeaponLocation(weaponId);
    if (!loc) return { ok: false, reason: `You do not carry a ${getItemDef(weaponId)?.name || weaponId}.` };
    if (loc === 'hand') {
      // Pressing active weapon key attempts to stow it cleanly
      return this.stowHandWeapon({ nearHorse });
    }
    if (loc === 'scabbard' && !nearHorse) {
      return { ok: false, reason: `Your ${getItemDef(weaponId)?.shortName} is in your Horse's Saddle Scabbard — walk to or mount your horse!` };
    }

    const prevHand = this.handWeapon;
    const prevOffhand = this.offhandWeapon;

    // Dual-wield draw: if drawing Revolver and BOTH holsters contain a Revolver, pull both!
    const drawDual =
      SIDEARM_IDS.has(weaponId) &&
      this.holsterWeapon === weaponId &&
      this.leftHolsterWeapon === weaponId;

    // Remove target weapon(s) from physical slot(s)
    if (drawDual) {
      this.holsterWeapon = null;
      this.leftHolsterWeapon = null;
    } else if (loc === 'holster') {
      this.holsterWeapon = null;
    } else if (loc === 'left_holster') {
      this.leftHolsterWeapon = null;
    } else if (loc === 'sling') {
      this.slingWeapon = null;
    } else if (loc === 'scabbard') {
      this.scabbardWeapon = null;
    }

    if (prevHand) {
      let stowedPrev = false;
      if (SIDEARM_IDS.has(prevHand)) {
        if (prevOffhand && this.hasRightHolster && this.hasLeftHolster && !this.holsterWeapon && !this.leftHolsterWeapon) {
          this.holsterWeapon = prevHand;
          this.leftHolsterWeapon = prevOffhand;
          stowedPrev = true;
        } else if (!prevOffhand && this.hasRightHolster && !this.holsterWeapon) {
          this.holsterWeapon = prevHand;
          stowedPrev = true;
        } else if (!prevOffhand && this.hasLeftHolster && !this.leftHolsterWeapon) {
          this.leftHolsterWeapon = prevHand;
          stowedPrev = true;
        }
      } else if (LONGARM_IDS.has(prevHand) && this.hasSling && !this.slingWeapon) {
        this.slingWeapon = prevHand;
        stowedPrev = true;
      } else if (LONGARM_IDS.has(prevHand) && nearHorse && this.hasScabbard && !this.scabbardWeapon) {
        this.scabbardWeapon = prevHand;
        stowedPrev = true;
      }

      if (!stowedPrev) {
        // Restore original slot(s) if we cannot physically hold both without dropping one
        if (drawDual) {
          this.holsterWeapon = weaponId;
          this.leftHolsterWeapon = weaponId;
        } else if (loc === 'holster') this.holsterWeapon = weaponId;
        else if (loc === 'left_holster') this.leftHolsterWeapon = weaponId;
        else if (loc === 'sling') this.slingWeapon = weaponId;
        else if (loc === 'scabbard') this.scabbardWeapon = weaponId;
        return { ok: false, reason: `No free holster, sling, or scabbard to stow your ${getItemDef(prevHand)?.shortName}!` };
      }
    }

    this.handWeapon = weaponId;
    this.offhandWeapon = drawDual ? weaponId : null;
    this._emitChange();
    return { ok: true, drawn: weaponId, dual: drawDual, from: loc };
  }

  // --- Inventory & Money Helpers ---

  getItemCount(itemId) {
    if (itemId === 'trail_pack') return this.getTotalPacks();
    if (itemId === 'leather_holster') return this.holsterCount;
    if (itemId === 'rifle_sling') return this.hasSling ? 1 : 0;
    if (itemId === 'saddle_scabbard') return this.hasScabbard ? 1 : 0;
    if (SIDEARM_IDS.has(itemId)) return this.getRevolverCount();
    if (LONGARM_IDS.has(itemId)) return this.ownsWeapon(itemId) ? 1 : 0;
    return this.inventory.get(itemId) || 0;
  }

  getHorseItemCount(itemId) {
    return this.horseInventory.get(itemId) || 0;
  }

  hasItem(itemId, qty = 1) {
    return this.getItemCount(itemId) >= qty;
  }

  addItem(itemId, qty = 1, { allowHorseOverflow = true } = {}) {
    const def = getItemDef(itemId);
    if (!def || qty <= 0) return false;
    if (def.isPack) {
      if (this.playerPacks < MAX_PLAYER_PACKS) this.playerPacks++;
      else if (this.horsePacks < MAX_HORSE_PACKS) this.horsePacks++;
      else {
        const wagon = this.getNearbyAccessibleWagon();
        if (wagon && (wagon.cargoPacks || 0) < (wagon.spec?.maxPacks || 4)) {
          wagon.cargoPacks = (wagon.cargoPacks || 0) + 1;
        } else {
          return false;
        }
      }
      this._emitChange();
      return true;
    }
    if (itemId === 'leather_holster') {
      if (this.holsterCount >= 2) return false;
      this.holsterCount += 1;
      this._syncHolsterFlags();
      this._emitChange();
      return true;
    }
    if (itemId === 'rifle_sling') { this.hasSling = true; this._emitChange(); return true; }
    if (itemId === 'saddle_scabbard') { this.hasScabbard = true; this._emitChange(); return true; }
    if (SIDEARM_IDS.has(itemId) || LONGARM_IDS.has(itemId)) {
      const check = this.canAcquireWeapon(itemId);
      if (!check.ok) return false;
      this._placeAcquiredWeapon(itemId, check.target);
      return true;
    }

    if (this.canCarryInPlayerPack(itemId)) {
      const cur = this.inventory.get(itemId) || 0;
      this.inventory.set(itemId, def.unique ? 1 : cur + qty);
      this._emitChange();
      return true;
    }
    if (allowHorseOverflow && this.canCarryInHorsePack(itemId)) {
      const cur = this.horseInventory.get(itemId) || 0;
      this.horseInventory.set(itemId, def.unique ? 1 : cur + qty);
      this._emitChange();
      return true;
    }
    return false;
  }

  removeItem(itemId, qty = 1) {
    const cur = this.inventory.get(itemId) || 0;
    if (cur < qty) return false;
    const next = cur - qty;
    if (next <= 0) this.inventory.delete(itemId);
    else this.inventory.set(itemId, next);
    this._emitChange();
    return true;
  }

  /**
   * Grants a temporary loaner firearm & ammo (e.g. from a Caravan Master for guard duty).
   * Places it in sling/holster if free, or directly into the player's hand so a broke traveler can use it immediately.
   */
  grantLoanerWeapon(weaponId, ammoItemId = null, ammoQty = 0) {
    let grantedWeapon = false;
    if (weaponId && !this.ownsWeapon(weaponId)) {
      if (LONGARM_IDS.has(weaponId)) {
        if (this.hasSling && !this.slingWeapon) {
          this.slingWeapon = weaponId;
          grantedWeapon = true;
        } else if (!this.handWeapon) {
          this.handWeapon = weaponId;
          grantedWeapon = true;
        } else if (this.hasScabbard && !this.scabbardWeapon) {
          this.scabbardWeapon = weaponId;
          grantedWeapon = true;
        }
      } else if (SIDEARM_IDS.has(weaponId)) {
        if (this.hasRightHolster && !this.holsterWeapon) {
          this.holsterWeapon = weaponId;
          grantedWeapon = true;
        } else if (!this.handWeapon) {
          this.handWeapon = weaponId;
          grantedWeapon = true;
        }
      }
    }
    if (ammoItemId && ammoQty > 0) {
      const cur = this.inventory.get(ammoItemId) || 0;
      this.inventory.set(ammoItemId, cur + ammoQty);
    }
    this._emitChange();
    return { grantedWeapon };
  }

  /**
   * Reclaims a loaned firearm upon completing a contract.
   */
  reclaimLoanerWeapon(weaponId) {
    if (!weaponId) return false;
    let removed = false;
    if (this.handWeapon === weaponId) { this.handWeapon = null; removed = true; }
    else if (this.slingWeapon === weaponId) { this.slingWeapon = null; removed = true; }
    else if (this.scabbardWeapon === weaponId) { this.scabbardWeapon = null; removed = true; }
    else if (this.holsterWeapon === weaponId) { this.holsterWeapon = null; removed = true; }
    else if (this.leftHolsterWeapon === weaponId) { this.leftHolsterWeapon = null; removed = true; }
    if (removed) this._emitChange();
    return removed;
  }

  addCash(amount, { fromGold = false } = {}) {
    const delta = Math.round(amount * 100) / 100;
    if (delta <= 0) return;
    this.cash = Math.round((this.cash + delta) * 100) / 100;
    if (fromGold) this.goldEarnedTotal = Math.round((this.goldEarnedTotal + delta) * 100) / 100;
    this._emitChange();
  }

  spendCash(amount) {
    const cost = Math.round(amount * 100) / 100;
    if (cost < 0 || this.cash + 0.0001 < cost) return false;
    this.cash = Math.max(0, Math.round((this.cash - cost) * 100) / 100);
    this._emitChange();
    return true;
  }

  buyItem(itemId, qty = 1) {
    const def = getItemDef(itemId);
    if (!def) return { ok: false, reason: 'Unknown item.' };
    if (def.isPack) {
      const hasPersonOrHorseSpace = this.playerPacks < MAX_PLAYER_PACKS || this.horsePacks < MAX_HORSE_PACKS;
      const nearbyWagon = this.getNearbyAccessibleWagon();
      const hasWagonSpace = Boolean(nearbyWagon && (nearbyWagon.cargoPacks || 0) < (nearbyWagon.spec?.maxPacks || 4));
      if (!hasPersonOrHorseSpace && !hasWagonSpace) {
        return {
          ok: false,
          reason: 'Person + Horse carry max 3 Trail Packs. Park an owned/rented wagon nearby to load additional packs!'
        };
      }
    } else if (itemId === 'leather_holster') {
      if (this.holsterCount >= (def.maxOwned || 2)) {
        return { ok: false, reason: 'You already wear Dual Hip Holsters (Right & Left)!' };
      }
    } else if (def.unique && this.hasItem(itemId)) {
      return { ok: false, reason: `You already own ${def.name}.` };
    } else if (SIDEARM_IDS.has(itemId) || LONGARM_IDS.has(itemId)) {
      const check = this.canAcquireWeapon(itemId);
      if (!check.ok) return check;
    } else if (!this.canCarryInPlayerPack(itemId) && !this.canCarryInHorsePack(itemId)) {
      return {
        ok: false,
        reason: this.playerPacks === 0
          ? 'Your pockets only hold 2 items — buy a Canvas Trail Pack ($10) first!'
          : 'Your Trail Pack is full! Strap a Trail Pack onto your horse for +8 more slots.'
      };
    }

    const total = Math.round(def.price * qty * 100) / 100;
    if (!this.spendCash(total)) {
      return { ok: false, reason: `Need ${formatMoney(total)} (have ${formatMoney(this.cash)}).` };
    }
    const grantQty = (def.buyGrantQty || 1) * qty;
    const stowedOnHorse = !def.isPack && !def.isCarryGear && !SIDEARM_IDS.has(itemId) && !LONGARM_IDS.has(itemId) && !this.canCarryInPlayerPack(itemId);
    this.addItem(itemId, grantQty, { allowHorseOverflow: true });
    return { ok: true, total, item: def, stowedOnHorse };
  }

  sellItem(itemId, qty = 1) {
    const def = getItemDef(itemId);
    if (!def) return { ok: false, reason: 'Nothing to sell.' };
    if ((this.inventory.get(itemId) || 0) >= qty) {
      const value = Math.round(def.sellPrice * qty * 100) / 100;
      this.removeItem(itemId, qty);
      this.addCash(value, { fromGold: GOLD_ITEM_IDS.includes(itemId) });
      return { ok: true, value, item: def };
    }
    if ((this.horseInventory.get(itemId) || 0) >= qty) {
      const value = Math.round(def.sellPrice * qty * 100) / 100;
      const next = (this.horseInventory.get(itemId) || 0) - qty;
      if (next <= 0) this.horseInventory.delete(itemId);
      else this.horseInventory.set(itemId, next);
      this.addCash(value, { fromGold: GOLD_ITEM_IDS.includes(itemId) });
      return { ok: true, value, item: def };
    }
    return { ok: false, reason: 'Nothing to sell.' };
  }

  sellAllGold() {
    let totalValue = 0;
    let totalPieces = 0;
    for (const id of GOLD_ITEM_IDS) {
      const pCount = this.inventory.get(id) || 0;
      const hCount = this.horseInventory.get(id) || 0;
      const total = pCount + hCount;
      if (total > 0) {
        const def = getItemDef(id);
        totalValue += def.sellPrice * total;
        totalPieces += total;
        this.inventory.delete(id);
        this.horseInventory.delete(id);
      }
    }
    totalValue = Math.round(totalValue * 100) / 100;
    if (totalPieces > 0) {
      this.addCash(totalValue, { fromGold: true });
    }
    return { totalValue, totalPieces };
  }

  getTotalGoldValue() {
    let sum = 0;
    for (const id of GOLD_ITEM_IDS) {
      const count = (this.inventory.get(id) || 0) + (this.horseInventory.get(id) || 0);
      if (count > 0) sum += getItemDef(id).sellPrice * count;
    }
    return Math.round(sum * 100) / 100;
  }

  // --- Clothing Wardrobe Ownership ---

  ownsClothing(slot, styleId) {
    if (!styleId || styleId === 'none') return true;
    return this.ownedClothing.has(`${slot}:${styleId}`);
  }

  getUnownedOutfitItems(outfit) {
    const o = sanitizeOutfit(outfit);
    const unowned = [];
    let totalCost = 0;
    for (const slot of CLOTHING_SLOTS) {
      const styleId = o[slot];
      if (!this.ownsClothing(slot, styleId)) {
        const price = getClothingPrice(slot, styleId);
        if (price > 0) {
          unowned.push({ slot, styleId, label: getClothingLabel(slot, styleId), price });
          totalCost += price;
        }
      }
    }
    return { unowned, totalCost: Math.round(totalCost * 100) / 100 };
  }

  purchaseOutfitItems(outfit) {
    const { unowned, totalCost } = this.getUnownedOutfitItems(outfit);
    if (unowned.length === 0) return { ok: true, totalCost: 0, purchased: [] };
    if (!this.spendCash(totalCost)) {
      return { ok: false, totalCost, reason: `Need ${formatMoney(totalCost)} (you have ${formatMoney(this.cash)}).` };
    }
    for (const item of unowned) {
      this.ownedClothing.add(`${item.slot}:${item.styleId}`);
    }
    this._emitChange();
    return { ok: true, totalCost, purchased: unowned };
  }

  // --- Consuming / Using Items ---

  useItem(itemId, { onPitchCampfire = null } = {}) {
    if (this.isDead) return { ok: false, reason: 'You have perished.' };
    const def = getItemDef(itemId);
    if (!def || !def.usable) return { ok: false, reason: 'Cannot use that directly.' };
    if (!this.hasItem(itemId, 1)) return { ok: false, reason: 'Out of stock.' };

    if (def.action === 'pitch_campfire') {
      if (!onPitchCampfire) return { ok: false, reason: 'Cannot pitch a campfire here.' };
      if (this.getItemCount('wood_branch') < 2) {
        return { ok: false, reason: 'Need 2× Deadfall Branches to start a fire — forage [E] near trees or riverbanks!' };
      }
      const res = onPitchCampfire();
      if (!res?.ok) return res || { ok: false, reason: 'Find open dry ground to pitch camp.' };
      // Flint & Tinder Kit is reusable; consumes 2× Deadfall Branches from pack/horse
      this.removeItem('wood_branch', 2);
      this.campfiresLit += 1;
      this.pushToast('Struck flint & lit a campfire using 2× Deadfall Branches.', 'warm');
      this._emitChange();
      return { ok: true, sound: 'campfire' };
    }

    const eff = def.effects || {};
    this.removeItem(itemId, 1);
    if (def.emptyTransform) {
      this.addItem(def.emptyTransform, 1);
    }

    if (itemId === 'whiskey') {
      this.whiskeyNumbTimer = Math.max(this.whiskeyNumbTimer, 180);
    }
    if (eff.hunger) this.hunger = clamp(this.hunger + eff.hunger, 0, 100);
    if (eff.thirst) this.thirst = clamp(this.thirst + eff.thirst, 0, 100);
    if (eff.stamina) this.stamina = clamp(this.stamina + eff.stamina, 0, 100);
    if (eff.health) {
      const cap = this.bulletLodged ? Math.min(this.maxHealth, 68) : this.maxHealth;
      this.health = clamp(this.health + eff.health, 0, Math.max(this.health, cap));
    }
    if (eff.warmth) {
      this.bodyTemp = clamp(this.bodyTemp + eff.warmth * 0.45, 0, 78);
      if (eff.warmth >= 20) this._thawAllFrostbite(14);
    }
    if (eff.coolTemp) {
      this.bodyTemp = clamp(this.bodyTemp - eff.coolTemp, 22, 100);
    }
    if (eff.coolHeat) {
      this.heatExhaustion = clamp(this.heatExhaustion - eff.coolHeat, 0, 100);
    }
    if (eff.thawFrostbite) {
      this._thawAllFrostbite(eff.thawFrostbite);
    }
    if (eff.stopBleeding && this.bleeding > 0) {
      this.bleeding = 0;
    }
    if (eff.reduceBleeding && this.bleeding > 0) {
      this.bleeding = Math.max(0, this.bleeding - eff.reduceBleeding);
    }
    if (eff.cureLimp) {
      this.limpTimer = 0;
      if (this.legFracture > 0) {
        this.legFracture = Math.max(0, this.legFracture - 45);
        this.legSplinted = true;
      }
    }
    if (eff.splintLeg) {
      if (this.legFracture > 0 || this.limpTimer > 0) {
        this.legSplinted = true;
        this.limpTimer = Math.min(this.limpTimer, 12);
        this.legFracture = Math.max(0, this.legFracture - 20);
        this.pushToast('Splinted your leg — limp greatly reduced and healing doubled!', 'good');
      }
    }
    if (eff.easeArm && this.armInjury > 0) {
      this.armInjury = Math.max(0, this.armInjury - eff.easeArm);
    }

    this._emitChange();
    const sound = def.category === 'drink' ? 'drink' : def.category === 'medical' ? 'bandage' : 'eat';
    return { ok: true, item: def, sound };
  }

  _thawAllFrostbite(amount) {
    if (!amount || amount <= 0) return;
    this.frostbite.head = Math.max(0, this.frostbite.head - amount);
    this.frostbite.hands = Math.max(0, this.frostbite.hands - amount);
    this.frostbite.torso = Math.max(0, this.frostbite.torso - amount);
    this.frostbite.feet = Math.max(0, this.frostbite.feet - amount);
  }

  getMaxFrostbite() {
    const f = this.frostbite;
    return Math.max(f.head, f.hands, f.torso, f.feet);
  }

  getHandImpairmentFactor() {
    // 0..1 combined penalty from arm gunshots and frostbitten hands (gloves protect!)
    const arm = clamp(this.armInjury / 100, 0, 1);
    const cold = clamp((this.frostbite.hands - 15) / 85, 0, 1);
    return clamp(Math.max(arm, cold) + Math.min(arm, cold) * 0.35, 0, 1);
  }

  getLegImpairmentFactor(usingTwoHandedWeapon = false) {
    // 0..1 combined penalty from leg fracture, limp, and frostbitten feet (boots protect!)
    let frac = clamp(this.legFracture / 100, 0, 1);
    if (this.legSplinted) frac *= 0.42;
    if (this.hasItem('wooden_crutch') && !usingTwoHandedWeapon && frac > 0) {
      frac *= 0.30; // Carved Trail Crutch lets you hobble near normal speed!
    }
    const limp = this.limpTimer > 0 ? (this.legSplinted ? 0.25 : 0.6) : 0;
    const coldFeet = clamp((this.frostbite.feet - 18) / 82, 0, 1) * 0.65;
    return clamp(Math.max(frac, limp, coldFeet), 0, 1);
  }

  craftFirstAid(recipeId, { nearCampfire = false, nearWater = false } = {}) {
    if (this.isDead) return { ok: false, reason: 'You have perished.' };

    if (recipeId === 'field_splint') {
      if (this.getItemCount('wood_branch') < 1 || this.getItemCount('bandage') < 1) {
        return { ok: false, reason: 'Need 1× Deadfall Branch + 1× Linen Bandage.' };
      }
      this.removeItem('wood_branch', 1);
      this.removeItem('bandage', 1);
      this.addItem('field_splint', 1);
      this._emitChange();
      return { ok: true, msg: 'Bound a Wooden Field Splint (Branch + Bandage).' };
    }

    if (recipeId === 'wooden_crutch') {
      if (this.hasItem('wooden_crutch')) {
        return { ok: false, reason: 'You already carry a Carved Trail Crutch.' };
      }
      if (!this.hasItem('hunting_knife')) {
        return { ok: false, reason: 'Need a Frontier Bowie Knife ($6) to carve a crutch.' };
      }
      if (this.getItemCount('wood_branch') < 2) {
        return { ok: false, reason: 'Need 2× Deadfall Branches to carve a Trail Crutch.' };
      }
      this.removeItem('wood_branch', 2);
      this.addItem('wooden_crutch', 1);
      this._emitChange();
      return { ok: true, msg: 'Carved a forked Trail Crutch — keeps you moving even with a broken leg!' };
    }

    if (recipeId === 'herbal_poultice') {
      if (this.getItemCount('wild_herbs') < 2) {
        return { ok: false, reason: 'Need 2× Wild Yarrow & Sage.' };
      }
      this.removeItem('wild_herbs', 2);
      const qty = nearCampfire ? 2 : 1;
      this.addItem('herbal_poultice', qty);
      this._emitChange();
      return { ok: true, msg: nearCampfire ? 'Steeped 2× Yarrow Herbal Poultices by the fire!' : 'Crushed 1× Yarrow Herbal Poultice.' };
    }

    if (recipeId === 'warming_salve') {
      const hasPork = this.getItemCount('salted_pork') >= 1;
      const hasSteak = this.getItemCount('raw_steak') >= 1;
      const hasSmall = this.getItemCount('raw_small_game') >= 1;
      if (this.getItemCount('wild_herbs') < 1 || (!hasPork && !hasSteak && !hasSmall)) {
        return { ok: false, reason: 'Need 1× Wild Herbs + 1× Raw Pork, Steak, or Small Game (for tallow).' };
      }
      this.removeItem('wild_herbs', 1);
      this.removeItem(hasPork ? 'salted_pork' : (hasSteak ? 'raw_steak' : 'raw_small_game'), 1);
      this.addItem('warming_salve', 1);
      this._emitChange();
      return { ok: true, msg: 'Mixed Pine & Tallow Warming Salve — ideal for thawing frostbite.' };
    }

    if (recipeId === 'cooling_compress') {
      const hasWater = nearWater || this.hasItem('canteen_full');
      if (this.getItemCount('wild_herbs') < 1 || !hasWater) {
        return { ok: false, reason: 'Need 1× Wild Herbs + nearby river/lake water or a filled Canteen.' };
      }
      this.removeItem('wild_herbs', 1);
      if (!nearWater && this.hasItem('canteen_full')) {
        this.removeItem('canteen_full', 1);
        this.addItem('canteen_empty', 1);
      }
      this.addItem('cooling_compress', 1);
      this._emitChange();
      return { ok: true, msg: 'Soaked a Wet Sage Cooling Compress for heatstroke relief.' };
    }

    if (recipeId === 'extract_bullet') {
      if (!this.bulletLodged) return { ok: false, reason: 'No lodged lead to extract.' };
      if (!this.hasItem('hunting_knife')) {
        return { ok: false, reason: 'Need a Frontier Bowie Knife ($6) to dig out lodged lead.' };
      }
      const numbed = this.whiskeyNumbTimer > 0;
      const painDmg = numbed ? 3 : 9;
      if (this.health <= painDmg + 2) {
        return { ok: false, reason: 'Too weak right now — heal up or drink Whiskey first!' };
      }
      this.bulletLodged = false;
      this.health = Math.max(1, this.health - painDmg);
      this.bleeding = Math.max(this.bleeding, 0.9);
      this.damageFlash = Math.max(this.damageFlash, 0.65);
      this._emitChange();
      return {
        ok: true,
        hurt: true,
        msg: numbed
          ? `Dug out the lodged bullet under Whiskey (-${painDmg} HP). Bandage the incision!`
          : `Dug out the lodged bullet dry (-${painDmg} HP — stung like fire!). Bandage the wound!`
      };
    }

    return { ok: false, reason: 'Unknown field remedy.' };
  }

  forageWilderness(kind, cellKey) {
    const now = Date.now();
    const prev = this._forageCooldowns.get(cellKey) || 0;
    if (now - prev < 55000) {
      return { ok: false, reason: 'Already picked this patch clean — move a few paces further.' };
    }
    const itemId = kind === 'herbs' ? 'wild_herbs' : 'wood_branch';
    const qty = Math.random() < 0.45 ? 2 : 1;
    if (!this.canCarryInPlayerPack(itemId, 1) && !this.canCarryInHorsePack(itemId, 1)) {
      return { ok: false, reason: 'Your pockets & packs are full! Make room or buy a Trail Pack.' };
    }
    let added = 0;
    for (let i = 0; i < qty; i++) {
      if (this.addItem(itemId, 1)) added++;
    }
    if (added <= 0) {
      return { ok: false, reason: 'No room in your pack for foraged materials.' };
    }
    this._forageCooldowns.set(cellKey, now);
    const def = getItemDef(itemId);
    this.pushToast(`Foraged ${added}× ${def.name}.`, 'good');
    return { ok: true, itemId, added };
  }

  refillCanteen(waterSourceName = 'fresh water') {
    if (this.hasItem('canteen_empty')) {
      this.removeItem('canteen_empty', 1);
      this.addItem('canteen_full', 1);
      this.thirst = clamp(this.thirst + 35, 0, 100);
      this.pushToast(`Drank & refilled Brass Canteen at ${waterSourceName}.`, 'good');
      return true;
    }
    if (this.thirst < 98) {
      this.thirst = clamp(this.thirst + 42, 0, 100);
      this.pushToast(`Drank cool water from ${waterSourceName}.`, 'good');
      return true;
    }
    return false;
  }

  // --- Trauma, Ballistics, Fall Damage & Permadeath ---

  applyDamage(amount, cause = 'Fatal injury', { bleedDelta = 0, limpSec = 0 } = {}) {
    if (this.isDead || amount <= 0) return;
    this.health = clamp(this.health - amount, 0, this.maxHealth);
    if (bleedDelta > 0) this.bleeding = Math.min(20, this.bleeding + bleedDelta);
    if (limpSec > 0) this.limpTimer = Math.max(this.limpTimer, limpSec);
    this.damageFlash = Math.min(1.0, this.damageFlash + clamp(amount / 35, 0.25, 0.95));

    if (this.health <= 0) {
      this._triggerPermadeath(cause);
    } else {
      this._emitChange();
    }
  }

  applyBallisticHit(zoneId, baseDamage = 35, sourceLabel = 'Gunshot') {
    if (this.isDead) return null;
    const impact = evaluateBallisticImpact(zoneId, baseDamage);
    if (!impact) return null;
    if (impact.isFatal) {
      this.health = 0;
      this.damageFlash = 1.0;
      this._triggerPermadeath(`${sourceLabel} (${impact.label})`);
      return impact;
    }
    const limpSec = impact.effect === 'leg_limp' ? 35 : 0;
    if (impact.effect === 'leg_limp') {
      this.legFracture = clamp(this.legFracture + 55, 0, 100);
      this.legSplinted = false;
    }
    if (impact.effect === 'arm_impairment' || impact.effect === 'weapon_arm_impairment') {
      this.armInjury = clamp(this.armInjury + 65, 0, 100);
    }
    if (impact.damage >= 24 && Math.random() < 0.55) {
      this.bulletLodged = true;
    }
    this.applyDamage(impact.damage, `${sourceLabel} (${impact.label})`, {
      bleedDelta: impact.bleedRate * 0.25,
      limpSec
    });
    return impact;
  }

  applyFallImpact(verticalSpeed, locationTitle = 'the frontier') {
    if (this.isDead) return 0;
    // Safe up to ~11.5 m/s (~3.0m drop); lethal above ~23 m/s (~12m cliff drop)
    if (verticalSpeed < 11.5) return 0;
    const excess = verticalSpeed - 11.5;
    const dmg = Math.round(excess * excess * 0.95 + excess * 2.2);
    const bleed = dmg >= 35 ? 1.4 : 0;
    const limp = dmg >= 20 ? 28 : 0;
    if (dmg >= 20) {
      this.legFracture = clamp(this.legFracture + Math.min(85, dmg * 1.45), 0, 100);
      this.legSplinted = false;
    }
    this.applyDamage(dmg, `Fatal fall near ${locationTitle}`, { bleedDelta: bleed, limpSec: limp });
    if (!this.isDead && dmg >= 15) {
      const msg = dmg >= 20
        ? `Hard fall (-${dmg} HP, Leg Fractured${bleed > 0 ? ' & Bleeding' : ''}!) — Splint or craft a Crutch in Satchel [I]!`
        : `Hard fall (-${dmg} HP)`;
      this.pushToast(msg, 'danger');
    }
    return dmg;
  }

  restAtCampfire({ hours = 2.0, lighting = null, npcSim = null } = {}) {
    if (this.isDead) return false;
    if (lighting) {
      lighting.setTimeHours(lighting.timeHours + hours);
    }
    if (npcSim) {
      npcSim.simDays += hours / 24;
    }
    this.daysSurvived += hours / 24;
    this.stamina = 100;
    this.bodyTemp = 52;
    this.wetnessZones.feet = Math.max(0, this.wetnessZones.feet - hours * 48);
    this.wetnessZones.legs = Math.max(0, this.wetnessZones.legs - hours * 48);
    this.wetnessZones.torso = Math.max(0, this.wetnessZones.torso - hours * 48);
    this.wetness = this.wetnessZones.feet * 0.22 + this.wetnessZones.legs * 0.33 + this.wetnessZones.torso * 0.45;
    this.heatExhaustion = Math.max(0, this.heatExhaustion - hours * 35);
    this._thawAllFrostbite(hours * 28);
    this.hunger = clamp(this.hunger - hours * 2.4, 5, 100);
    this.thirst = clamp(this.thirst - hours * 3.0, 5, 100);
    if (this.bleeding <= 0 && this.hunger > 20 && this.thirst > 20) {
      const maxHealCap = this.bulletLodged ? 65 : this.maxHealth;
      this.health = clamp(this.health + Math.round(hours * 10), 0, Math.max(this.health, maxHealCap));
      this.limpTimer = Math.max(0, this.limpTimer - hours * 20);
      this.armInjury = Math.max(0, this.armInjury - hours * 18);
      if (this.legFracture > 0) {
        const healRate = this.legSplinted ? 26 : 10;
        this.legFracture = Math.max(0, this.legFracture - hours * healRate);
        if (this.legFracture <= 0) this.legSplinted = false;
      }
    }
    this._emitChange();
    return true;
  }

  _triggerPermadeath(cause) {
    if (this.isDead) return;
    this.isDead = true;
    this.health = 0;
    this.causeOfDeath = cause || 'Claimed by the Wild Frontier';
    this._emitChange();
    this.onDeath?.(this.getChronicleSummary());
  }

  getChronicleSummary() {
    return {
      daysSurvived: this.daysSurvived,
      distanceKm: this.distanceTraveled / 1000,
      goldEarnedTotal: this.goldEarnedTotal,
      goldPannedCount: this.goldPannedCount,
      campfiresLit: this.campfiresLit,
      contractsCompleted: this.contractsCompleted,
      headDeliveredTotal: this.headDeliveredTotal,
      wildHorsesTamed: this.wildHorsesTamed,
      settlementsVisited: Array.from(this.settlementsVisited),
      discoveredLocations: Array.from(this.discoveredLocations),
      cashRemaining: this.cash,
      causeOfDeath: this.causeOfDeath
    };
  }

  toSaveData() {
    return {
      health: this.health,
      maxHealth: this.maxHealth,
      hunger: this.hunger,
      thirst: this.thirst,
      stamina: this.stamina,
      bodyTemp: this.bodyTemp,
      wetness: this.wetness,
      wetnessZones: { ...this.wetnessZones },
      heatExhaustion: this.heatExhaustion,
      frostbite: { ...this.frostbite },
      bleeding: this.bleeding,
      limpTimer: this.limpTimer,
      legFracture: this.legFracture,
      legSplinted: this.legSplinted,
      armInjury: this.armInjury,
      bulletLodged: this.bulletLodged,
      whiskeyNumbTimer: this.whiskeyNumbTimer,
      cash: this.cash,
      inventory: Array.from(this.inventory.entries()),
      horseInventory: Array.from(this.horseInventory.entries()),
      playerPacks: this.playerPacks,
      horsePacks: this.horsePacks,
      holsterCount: this.holsterCount,
      holsterSide: this.holsterSide,
      hasSling: this.hasSling,
      hasScabbard: this.hasScabbard,
      handWeapon: this.handWeapon,
      offhandWeapon: this.offhandWeapon,
      holsterWeapon: this.holsterWeapon,
      leftHolsterWeapon: this.leftHolsterWeapon,
      slingWeapon: this.slingWeapon,
      scabbardWeapon: this.scabbardWeapon,
      ownedClothing: Array.from(this.ownedClothing),
      isDead: this.isDead,
      daysSurvived: this.daysSurvived,
      distanceTraveled: this.distanceTraveled,
      goldEarnedTotal: this.goldEarnedTotal,
      goldPannedCount: this.goldPannedCount,
      campfiresLit: this.campfiresLit,
      contractsCompleted: this.contractsCompleted,
      settlementsVisited: Array.from(this.settlementsVisited),
      discoveredLocations: Array.from(this.discoveredLocations),
      droverPrestige: this.droverPrestige,
      headDeliveredTotal: this.headDeliveredTotal,
      wildHorsesTamed: this.wildHorsesTamed
    };
  }

  fromSaveData(d) {
    if (!d || d.isDead) return false;
    this.health = clamp(Number(d.health) || 100, 1, this.maxHealth);
    this.hunger = clamp(Number(d.hunger) ?? 100, 0, 100);
    this.thirst = clamp(Number(d.thirst) ?? 100, 0, 100);
    this.stamina = clamp(Number(d.stamina) ?? 100, 0, 100);
    this.bodyTemp = clamp(Number(d.bodyTemp) ?? 50, 0, 100);
    this.wetness = clamp(Number(d.wetness) || 0, 0, 100);
    this.wetnessZones = {
      feet: clamp(Number(d.wetnessZones?.feet ?? this.wetness) || 0, 0, 100),
      legs: clamp(Number(d.wetnessZones?.legs ?? this.wetness) || 0, 0, 100),
      torso: clamp(Number(d.wetnessZones?.torso ?? this.wetness) || 0, 0, 100)
    };
    this.heatExhaustion = clamp(Number(d.heatExhaustion) || 0, 0, 100);
    this.frostbite = {
      head: clamp(Number(d.frostbite?.head) || 0, 0, 100),
      hands: clamp(Number(d.frostbite?.hands) || 0, 0, 100),
      torso: clamp(Number(d.frostbite?.torso) || 0, 0, 100),
      feet: clamp(Number(d.frostbite?.feet) || 0, 0, 100)
    };
    this.bleeding = Math.max(0, Number(d.bleeding) || 0);
    this.limpTimer = Math.max(0, Number(d.limpTimer) || 0);
    this.legFracture = clamp(Number(d.legFracture) || 0, 0, 100);
    this.legSplinted = Boolean(d.legSplinted);
    this.armInjury = clamp(Number(d.armInjury) || 0, 0, 100);
    this.bulletLodged = Boolean(d.bulletLodged);
    this.whiskeyNumbTimer = Math.max(0, Number(d.whiskeyNumbTimer) || 0);
    this.cash = Math.max(0, Number(d.cash) || 0);

    this.inventory = new Map(Array.isArray(d.inventory) ? d.inventory.filter(([id, q]) => id && q > 0) : []);
    this.horseInventory = new Map(Array.isArray(d.horseInventory) ? d.horseInventory.filter(([id, q]) => id && q > 0) : []);
    this.playerPacks = clamp(Number(d.playerPacks) || 0, 0, MAX_PLAYER_PACKS);
    this.horsePacks = clamp(Number(d.horsePacks) || 0, 0, MAX_HORSE_PACKS);

    this.holsterCount = clamp(Number(d.holsterCount) || 0, 0, 2);
    this.holsterSide = d.holsterSide === 'left' ? 'left' : 'right';
    this.hasHolster = this.holsterCount >= 1;
    this.hasRightHolster = this.holsterCount >= 2 || (this.holsterCount === 1 && this.holsterSide === 'right');
    this.hasLeftHolster = this.holsterCount >= 2 || (this.holsterCount === 1 && this.holsterSide === 'left');
    this.hasSling = Boolean(d.hasSling);
    this.hasScabbard = Boolean(d.hasScabbard);

    this.handWeapon = d.handWeapon || null;
    this.offhandWeapon = d.offhandWeapon || null;
    this.holsterWeapon = d.holsterWeapon || null;
    this.leftHolsterWeapon = d.leftHolsterWeapon || null;
    this.slingWeapon = d.slingWeapon || null;
    this.scabbardWeapon = d.scabbardWeapon || null;

    if (Array.isArray(d.ownedClothing)) {
      for (const k of d.ownedClothing) this.ownedClothing.add(k);
    }

    this.daysSurvived = Math.max(1.0, Number(d.daysSurvived) || 1.0);
    this.distanceTraveled = Math.max(0, Number(d.distanceTraveled) || 0);
    this.goldEarnedTotal = Math.max(0, Number(d.goldEarnedTotal) || 0);
    this.goldPannedCount = Math.max(0, Number(d.goldPannedCount) || 0);
    this.campfiresLit = Math.max(0, Number(d.campfiresLit) || 0);
    this.contractsCompleted = Math.max(0, Number(d.contractsCompleted) || 0);
    this.settlementsVisited = new Set(Array.isArray(d.settlementsVisited) && d.settlementsVisited.length ? d.settlementsVisited : ['Port Merrick']);
    this.discoveredLocations = new Set(Array.isArray(d.discoveredLocations) && d.discoveredLocations.length ? d.discoveredLocations : ['Port Merrick']);
    this.droverPrestige = clamp(Number(d.droverPrestige) ?? 10, -100, 100);
    this.headDeliveredTotal = Math.max(0, Number(d.headDeliveredTotal) || 0);
    this.wildHorsesTamed = Math.max(0, Number(d.wildHorsesTamed) || 0);
    this._lastPosX = null;
    this._lastPosZ = null;
    this._emitChange();
    return true;
  }

  getTemperatureStatus() {
    if (this.bodyTemp <= 14) return { label: 'Freezing', color: '#78c8ff', dangerous: true };
    if (this.bodyTemp <= 30) return { label: 'Chilly', color: '#9cd8ff', dangerous: false };
    if (this.bodyTemp <= 70) return { label: 'Comfortable', color: '#a8e6a3', dangerous: false };
    if (this.bodyTemp <= 86) return { label: 'Hot', color: '#ffbf69', dangerous: false };
    return { label: 'Scorching', color: '#ff6b57', dangerous: true };
  }

  // --- Per-Frame Update (zero allocations) ---

  update(dt, { controller, lighting, characterRig, animatedFlames = [] }) {
    if (this.isDead || !controller) return;
    if (this.damageFlash > 0) {
      this.damageFlash = Math.max(0, this.damageFlash - dt * 1.4);
    }
    // Pause survival drain during Character Creator, Outfitter Shop, or Dev Fly Mode
    if (controller.isInPortraitMode() || controller.devMode) {
      return;
    }

    const pos = controller.position;
    const dayDur = WORLD_CONFIG.dayDurationSeconds || 720;
    const cycleRate = lighting && !lighting.paused ? (lighting.cycleSpeed || 1) : 0;
    this.daysSurvived += (dt * cycleRate) / dayDur;

    // Track distance traveled
    if (this._lastPosX !== null) {
      const step = Math.hypot(pos.x - this._lastPosX, pos.z - this._lastPosZ);
      if (step < 40) {
        this.distanceTraveled += step;
      }
    }
    this._lastPosX = pos.x;
    this._lastPosZ = pos.z;

    // Sample macro biome, settlement & indoor/campfire warmth
    const mw = getMacroWorld();
    const info = mw.samplePoint(pos.x, pos.z);
    const biomeId = info.biome?.id || 'easternSeaboard';
    const timeH = lighting ? lighting.timeHours : 12;

    // Track visited settlements
    for (let i = 0; i < mw.settlements.length; i++) {
      const s = mw.settlements[i];
      if (Math.abs(pos.x - s.x) <= s.radiusX + 18 && Math.abs(pos.z - s.z) <= s.radiusZ + 18) {
        this.settlementsVisited.add(s.name);
        break;
      }
    }

    // Check campfire proximity
    let nearFire = false;
    for (let i = 0; i < animatedFlames.length; i++) {
      const f = animatedFlames[i];
      if (!f || !f.parent) continue;
      // Campfire parent group holds world position
      const fx = f.parent.position.x + f.position.x;
      const fz = f.parent.position.z + f.position.z;
      const fy = f.parent.position.y + f.position.y;
      const dSq = (pos.x - fx) * (pos.x - fx) + (pos.z - fz) * (pos.z - fz);
      if (dSq <= 22 && Math.abs(pos.y - fy) < 4.0) {
        nearFire = true;
        break;
      }
    }
    this.nearCampfire = nearFire;
    this.isIndoors = Boolean(lighting && lighting.interiorFactor > 0.35);

    // --- Depth-Gradual, Clothes-Aware Per-Zone Wetness (Feet, Legs, Torso) ---
    const charH = characterRig?.traits?.height || 1.75;
    const outfit = characterRig?.traits?.outfit;
    const wetProps = computeZoneWetnessProps(outfit);

    const feetY = pos.y - (controller.eyeHeight || 1.66);
    const bridgeY = controller._getBridgeSurfaceHeight ? controller._getBridgeSurfaceHeight(pos.x, pos.z) : null;
    const onBridge = bridgeY !== null && feetY >= bridgeY - 0.65;
    let waterDepth = 0;
    let riverSpeed = 0;
    if (!onBridge) {
      const riv = mw.queryRiver(pos.x, pos.z);
      if (riv && riv.dist <= riv.halfWidth * 1.03) {
        const d = riv.waterY - feetY;
        if (d > waterDepth) {
          waterDepth = d;
          riverSpeed = riv.speed || 0;
        }
      }
      const lake = mw.queryLake(pos.x, pos.z);
      if (lake && lake.normDist < 1.02) {
        const d = lake.lake.waterY - feetY;
        if (d > waterDepth) waterDepth = d;
      }
    }

    // Riding a horse lifts the rider's boots/legs/torso higher above the riverbed!
    const mountedLift = (controller.isMounted && controller.horseRig)
      ? controller.horseRig.getWithersHeight() * 0.44
      : 0;
    const effWaterDepth = controller.activeWagon ? 0 : Math.max(0, waterDepth - mountedLift);

    const horizSpeed = controller.activeWagon
      ? Math.abs(controller.activeWagon.speed || 0)
      : (controller.isMounted ? Math.abs(controller._horseSpeed || 0) : (controller._lastHorizontalSpeed || 0));

    // Biome drying rate + time-of-day solar factor + riding breeze + fire/indoors
    const biomeDryMap = {
      redRockMesas: 1.65,
      greatPlains: 1.15,
      rollingBorderlands: 0.90,
      easternSeaboard: 0.85,
      denseForest: 0.65,
      mountainRidges: 0.55
    };
    const biomeDry = biomeDryMap[biomeId] ?? 0.9;
    const sunDryFactor = 0.55 + Math.max(0, Math.sin(((timeH - 6) / 12) * Math.PI)) * 0.90; // 0.55 night -> 1.45 noon
    const breezeFactor = 1.0 + Math.min(0.85, horizSpeed * 0.08); // riding/moving dries faster
    const baseDryRate = biomeDry * sunDryFactor * breezeFactor + (this.nearCampfire ? 6.5 : (this.isIndoors ? 2.2 : 0));

    // Proportional immersion thresholds based on character height:
    // - Feet/boots: > 6% height (~0.10m) up to 24% height (~0.42m)
    // - Legs/pants: > 20% height (~0.35m) up to 54% height (~0.95m)
    // - Torso/shirt/coat: > 50% height (~0.88m) up to 82% height (~1.44m)
    const zoneTargets = {
      feet: effWaterDepth > charH * 0.06
        ? clamp(((effWaterDepth - charH * 0.06) / (charH * 0.18)) * 100, 12, 100)
        : 0,
      legs: effWaterDepth > charH * 0.20
        ? clamp(((effWaterDepth - charH * 0.20) / (charH * 0.34)) * 100, 0, 100)
        : 0,
      torso: effWaterDepth > charH * 0.50
        ? clamp(((effWaterDepth - charH * 0.50) / (charH * 0.32)) * 100, 0, 100)
        : 0
    };

    const prevWet = this.wetness;
    for (const zk of ['feet', 'legs', 'torso']) {
      const cur = this.wetnessZones[zk];
      const tgt = zoneTargets[zk];
      const props = wetProps[zk];
      if (tgt > cur + 0.1) {
        // Gradual soaking scaled by how submerged the zone is & clothing water resistance
        const soakRate = (5.5 + (tgt / 100) * 14.0) * props.soakMult;
        this.wetnessZones[zk] = Math.min(tgt, cur + soakRate * dt);
      } else if (cur > tgt) {
        // Dry naturally above the waterline (even your dry shirt/legs dry while boots stand in shallow water!)
        const dryRate = baseDryRate * props.dryMult;
        this.wetnessZones[zk] = Math.max(tgt, cur - dryRate * dt);
      }
    }

    this.wetness = clamp(
      this.wetnessZones.feet * 0.22 +
      this.wetnessZones.legs * 0.33 +
      this.wetnessZones.torso * 0.45,
      0,
      100
    );
    this.wetnessRate = dt > 0.0001 ? (this.wetness - prevWet) / dt : 0;

    // --- Ambient & Body Temperature (Biome + Diurnal + Elevation + Clothing Insulation + Wetness) ---
    const diurnal = Math.sin(((timeH - 8) / 24) * Math.PI * 2); // Peak ~14:00, coldest ~02:00
    let baseAmbient = 48 + diurnal * 14;
    if (biomeId === 'mountainRidges') baseAmbient = 22 + diurnal * 13;
    else if (biomeId === 'denseForest') baseAmbient = 38 + diurnal * 12;
    else if (biomeId === 'redRockMesas') baseAmbient = 68 + diurnal * 22;
    else if (biomeId === 'greatPlains') baseAmbient = 54 + diurnal * 16;

    // High altitude wind-chill drop on mountain passes
    const elevationChill = feetY > 36 ? Math.min(14, (feetY - 36) * 0.24) : 0;
    baseAmbient -= elevationChill;

    const rawInsulation = characterRig ? computeOutfitInsulation(outfit) : 6;
    const zoneProt = computeZoneColdProtection(outfit);
    const wetFrac = this.wetness / 100;
    const effectiveInsulation = rawInsulation * (1.0 - wetFrac * 0.50);

    // Wet clothes pull body temperature down (helpful in scorching desert, dangerous in mountains!)
    let targetTemp = baseAmbient + (effectiveInsulation - 8) * 0.85 - wetFrac * 15.0;
    if (this.isIndoors) targetTemp = clamp(targetTemp * 0.35 + 52 * 0.65, 42, 62);
    if (this.nearCampfire) targetTemp = clamp(Math.max(targetTemp, 58), 46, 68);
    this.ambientTemp = clamp(targetTemp, 0, 100);
    this.bodyTemp += (this.ambientTemp - this.bodyTemp) * Math.min(1, dt * 0.085);

    // Update F3 debug telemetry snapshot
    this.lastTelemetry.biomeName = info.biome?.name || 'Frontier';
    this.lastTelemetry.biomeId = biomeId;
    this.lastTelemetry.elevation = feetY;
    this.lastTelemetry.baseAmbient = baseAmbient;
    this.lastTelemetry.rawInsulation = rawInsulation;
    this.lastTelemetry.effectiveInsulation = effectiveInsulation;
    this.lastTelemetry.zoneProtection = zoneProt;
    this.lastTelemetry.waterDepth = effWaterDepth;
    this.lastTelemetry.riverSpeed = riverSpeed;
    this.lastTelemetry.dryFactor = biomeDry * sunDryFactor * breezeFactor;

    // --- Per-Zone Hitbox Frostbite (Uses per-zone wetness so dry shirt/hands aren't chilled by wet boots!) ---
    const freezingAir = !this.nearCampfire && !this.isIndoors && (baseAmbient < 24 || this.bodyTemp < 22);
    const zoneWetMap = {
      head: this.wetnessZones.torso > 85 ? 0.55 : 0,
      hands: Math.max(this.wetnessZones.torso, this.wetnessZones.legs * 0.45) / 100,
      torso: this.wetnessZones.torso / 100,
      feet: this.wetnessZones.feet / 100
    };
    const zones = ['head', 'hands', 'torso', 'feet'];
    for (let z = 0; z < zones.length; z++) {
      const zk = zones[z];
      const zWet = zoneWetMap[zk];
      const prot = zoneProt[zk] * (1.0 - zWet * 0.45);
      // Unprotected or wet extremities freeze much faster than dry insulated torso/covered hands & feet!
      const effectiveZoneTemp = baseAmbient + prot * 22.0 - zWet * 14.0;
      if (freezingAir && effectiveZoneTemp < 18) {
        const severity = (18 - effectiveZoneTemp) / 18;
        const rate = (0.35 + severity * 1.95) * (1.0 - prot * 0.72);
        this.frostbite[zk] = clamp(this.frostbite[zk] + rate * dt, 0, 100);
      } else if (this.frostbite[zk] > 0) {
        const thawRate = this.nearCampfire ? 3.8 : (this.isIndoors ? 1.8 : (this.bodyTemp >= 32 ? 0.75 : 0.15));
        this.frostbite[zk] = Math.max(0, this.frostbite[zk] - thawRate * dt);
      }
    }

    // --- Sunstroke & Heat Exhaustion (Red-Rock Badlands midday, hats & water protect!) ---
    const hasHat = Boolean(outfit?.hat && outfit.hat !== 'none');
    const middaySun = Math.max(0, Math.sin(((timeH - 8) / 10) * Math.PI)); // peaks 11:00–15:00
    if (!this.isIndoors && this.bodyTemp > 78 && waterDepth <= 0.15) {
      const heatExcess = (this.bodyTemp - 78) / 22;
      const hatFactor = hasHat ? 0.55 : 1.35;
      const heavyCoatFactor = rawInsulation >= 16 ? 1.45 : 1.0;
      const heatRate = (0.6 + heatExcess * 2.1) * hatFactor * heavyCoatFactor * (0.65 + middaySun * 0.55);
      this.heatExhaustion = clamp(this.heatExhaustion + heatRate * dt, 0, 100);
    } else if (this.heatExhaustion > 0) {
      const coolRate = waterDepth > 0.25 ? 8.0 : (this.isIndoors ? 3.2 : (this.bodyTemp < 66 ? 1.4 : 0.35));
      this.heatExhaustion = Math.max(0, this.heatExhaustion - coolRate * dt);
    }

    // --- Stamina Drain & Recovery (Foot frostbite & Heat Exhaustion weigh on stamina!) ---
    const onFoot = !controller.isMounted && !controller.activeWagon;
    const movingFast = onFoot && controller._isSprinting && controller._lastHorizontalSpeed > 4.2;
    const heatStaminaMult = 1.0 + (this.heatExhaustion / 100) * 0.75;
    const coldFootRegenMult = 1.0 - clamp((this.frostbite.feet - 15) / 100, 0, 0.60);
    if (movingFast) {
      this.stamina = clamp(this.stamina - dt * 11.5 * heatStaminaMult, 0, 100);
    } else {
      const regenMult = ((this.hunger > 20 && this.thirst > 20) ? 1.0 : 0.45) * coldFootRegenMult;
      this.stamina = clamp(this.stamina + dt * 15.0 * regenMult, 0, 100);
    }

    // Meditative frontier Hunger & Thirst drain
    const hungerRate = (movingFast ? 0.055 : 0.030);
    const heatThirstMult = this.bodyTemp > 75 ? (1.75 + (this.heatExhaustion / 100) * 0.6) : 1.0;
    const thirstRate = (movingFast ? 0.070 : 0.040) * heatThirstMult;
    this.hunger = clamp(this.hunger - hungerRate * dt, 0, 100);
    this.thirst = clamp(this.thirst - thirstRate * dt, 0, 100);

    // Passive injury & pain timer decay
    if (this.whiskeyNumbTimer > 0) {
      this.whiskeyNumbTimer = Math.max(0, this.whiskeyNumbTimer - dt);
    }
    if (this.limpTimer > 0) {
      this.limpTimer = Math.max(0, this.limpTimer - dt * (this.legSplinted ? 1.8 : 1.0));
    }
    if (this.legFracture > 0 && !movingFast) {
      const fracHeal = (this.legSplinted ? 0.32 : 0.09) * (this.nearCampfire ? 1.8 : 1.0);
      this.legFracture = Math.max(0, this.legFracture - fracHeal * dt);
      if (this.legFracture <= 0) this.legSplinted = false;
    }
    if (this.armInjury > 0) {
      this.armInjury = Math.max(0, this.armInjury - (this.nearCampfire ? 0.35 : 0.14) * dt);
    }

    // Active Bleeding drain
    if (this.bleeding > 0) {
      this.applyDamage(this.bleeding * dt, `Bled out in ${info.biome?.name || 'the frontier'}`);
      if (this.isDead) return;
    }

    // Starvation / Dehydration / Exposure / Severe Frostbite & Heatstroke health effects
    if (this.hunger <= 0) {
      this.applyDamage(1.35 * dt, `Starved in ${info.biome?.name || 'the frontier'}`);
      if (this.isDead) return;
    }
    if (this.thirst <= 0) {
      this.applyDamage(1.85 * dt, `Perished of thirst in ${info.biome?.name || 'the frontier'}`);
      if (this.isDead) return;
    }
    const maxFrost = this.getMaxFrostbite();
    if (this.bodyTemp <= 10 || maxFrost >= 88) {
      this.applyDamage((this.bodyTemp <= 10 ? 1.35 : 0.65) * dt, `Succumbed to frostbite & hypothermia in ${info.biome?.name || 'the mountains'}`);
      if (this.isDead) return;
    } else if (this.bodyTemp >= 92 || this.heatExhaustion >= 92) {
      this.applyDamage(1.35 * dt, `Succumbed to sunstroke in ${info.biome?.name || 'the Badlands'}`);
      if (this.isDead) return;
    }

    // Slow natural health regeneration when well-cared-for (capped at 65 HP if lead is still lodged!)
    const maxRegenHp = this.bulletLodged ? 65 : this.maxHealth;
    if (this.bleeding <= 0 && this.health < maxRegenHp && this.hunger > 65 && this.thirst > 65 && this.bodyTemp > 30 && this.bodyTemp < 78 && maxFrost < 55) {
      const fireBoost = this.nearCampfire ? 2.2 : 0.45;
      this.health = clamp(this.health + fireBoost * dt, 0, maxRegenHp);
    }
  }
}

export function createSurvivalState() {
  return new SurvivalState();
}
