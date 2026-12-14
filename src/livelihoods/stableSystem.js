// Finite Living Frontier Livery & Stable Economy
// - Every settlement owns a real, finite stock of horses (breed + randomized speed/stamina) and wagons.
// - When bought or rented, stock shrinks to 0 (no magical infinite spawns!).
// - Hydrates 3D corral horses & yard wagons ONLY for the settlement within 135m of the player (steady 60 FPS!).
// - Runs off-screen stable-to-stable trade & NPC surplus purchases so the frontier economy lives on its own.

import * as THREE from 'three';
import {
  HORSE_BUILD_PRESETS,
  HORSE_COAT_COLORS,
  HORSE_FACE_MARKINGS,
  HORSE_LEG_MARKINGS,
  HORSE_MANE_COLORS,
  HORSE_MANE_STYLES,
  HORSE_PATTERNS,
  HORSE_PATTERN_COLORS,
  HORSE_TAIL_STYLES,
  STARTER_TACK,
  generateHorseName,
  getBreedStats,
  sanitizeHorseTraits
} from '../character/horseSchema.js';
import { createHorseRig } from '../character/horseRig.js';
import { DynamicRopeMesh, createWagonRig } from '../vehicles/wagonRig.js';
import { getWagonSpec } from '../vehicles/wagonSchema.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { getTerrainHeight } from '../world/terrain.js';

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s & 0xfffffff) / 0x10000000;
  };
}

function pickRng(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function generateStableHorseRecord(seed, { preferredBreed = null, ownerId = 'stable' } = {}) {
  const rng = createRng(seed);
  const bp = preferredBreed
    ? (HORSE_BUILD_PRESETS.find((b) => b.id === preferredBreed) || pickRng(rng, HORSE_BUILD_PRESETS))
    : pickRng(rng, HORSE_BUILD_PRESETS);

  const stats = getBreedStats(bp.id, { randomize: true, seed });
  const nameList = [
    'Copper', 'Cinder', 'Dusty', 'Sundance', 'Maverick', 'Bramble', 'Juniper', 'Blackjack',
    'Willow', 'Buckshot', 'Silver', 'Roanoke', 'Dakota', 'Sage', 'Hickory', 'Briar', 'Comet', 'Clover', 'Smokey', 'Kestrel'
  ];
  const traits = sanitizeHorseTraits({
    name: pickRng(rng, nameList) || generateHorseName(),
    buildPreset: bp.id,
    height: bp.height + (rng() - 0.5) * 0.08,
    musculature: bp.musculature + (rng() - 0.5) * 0.08,
    neckArch: bp.neckArch + (rng() - 0.5) * 0.1,
    headProfile: bp.headProfile,
    legFeathering: bp.legFeathering,
    coatColor: pickRng(rng, HORSE_COAT_COLORS).hex,
    pattern: rng() < 0.55 ? 'solid' : pickRng(rng, HORSE_PATTERNS).id,
    patternColor: pickRng(rng, HORSE_PATTERN_COLORS).hex,
    faceMarking: rng() < 0.45 ? 'none' : pickRng(rng, HORSE_FACE_MARKINGS).id,
    legMarkings: rng() < 0.5 ? 'none' : pickRng(rng, HORSE_LEG_MARKINGS).id,
    maneStyle: pickRng(rng, HORSE_MANE_STYLES).id,
    tailStyle: pickRng(rng, HORSE_TAIL_STYLES).id,
    maneColor: pickRng(rng, HORSE_MANE_COLORS).hex,
    eyeColor: rng() < 0.8 ? 'dark_brown' : 'warm_amber',
    hoofColor: 'dark_slate',
    speedMult: stats.speedMult,
    maxStamina: stats.maxStamina,
    isOwned: ownerId === 'player',
    ownerId,
    tack: { ...STARTER_TACK }
  });

  return {
    id: `horse_${seed >>> 0}`,
    traits,
    breedLabel: stats.breedLabel,
    roleTag: stats.roleTag,
    speedMult: stats.speedMult,
    maxStamina: stats.maxStamina,
    price: stats.price,
    isOwned: ownerId === 'player',
    ownerId
  };
}

export class StableSystem {
  constructor({ scene, wagonManager, npcSim, interactables = [], colliders = null, getSupportHeight = null } = {}) {
    this.scene = scene;
    this.wagonManager = wagonManager;
    this.npcSim = npcSim;
    this.interactables = interactables;
    this.colliders = colliders;
    this.getSupportHeight = getSupportHeight || ((x, z) => getTerrainHeight(x, z));

    this.macroWorld = getMacroWorld();
    this.stables = new Map(); // settlementId -> stableRecord
    this.playerExtraHorses = []; // Additional owned/delivery horses following or parked in world!
    this._hydratedSettlementId = null;
    this._corralGroup = new THREE.Group();
    this._corralGroup.name = 'HydratedStableCorral';
    this.scene.add(this._corralGroup);
    this._corralColliders = [];
    this._hydratedHorses = []; // { record, rig }
    this._hydratedPreviewWagons = []; // Static yard display wagons for sale/rent
    this._economyAccumDays = 0;
    this._nextSeed = 88421;

    this._initAllStables();
  }

  _initAllStables() {
    const settlements = this.macroWorld.settlements || [];
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      const rng = createRng((i + 1) * 9187 ^ 0x51a7);

      // Place each town's fenced horse paddock & wagon yard right beside its Livery Stable (never on the road!)
      let cx = s.x - 30;
      let cz = s.z + 28;
      let wx = cx - 12;
      let wz = cz - 6;
      if (s.id === 'port_merrick') {
        // Directly beside Port Merrick's Hero WESTGATE LIVERY & SMITHY (x=141, z=14.8), clear of all cobblestone streets!
        cx = 141;
        cz = 29.0;
        wx = 125;
        wz = 18.0;
      } else if (s.id === 'cape_halcyon') {
        cx = s.x - 74;
        cz = s.z - 29.0;
        wx = s.x - 90;
        wz = s.z - 18.0;
      }

      const horseTarget = s.tier === 'port_city' ? 5 : s.tier === 'railhead_town' ? 4 : 3;
      const horses = [];
      const starterBreeds = ['quarter_horse', 'draft', 'morgan', 'mustang', 'thoroughbred', 'warmblood'];
      for (let h = 0; h < horseTarget; h++) {
        const breed = starterBreeds[(h + i) % starterBreeds.length];
        horses.push(generateStableHorseRecord(this._nextSeed++, { preferredBreed: breed, ownerId: `stable:${s.id}` }));
      }

      const wagonTypes = s.tier === 'port_city'
        ? ['buckboard', 'buggy', 'prairie_schooner']
        : s.tier === 'railhead_town'
          ? ['buckboard', 'prairie_schooner']
          : ['buckboard'];
      const wagons = wagonTypes.map((typeId, wi) => {
        const spec = getWagonSpec(typeId);
        return {
          id: `st_w_${s.id}_${wi}_${this._nextSeed++}`,
          typeId,
          spec,
          buyPrice: spec.buyPrice || 100,
          rentPrice: spec.rentPrice || 12
        };
      });

      const stable = {
        settlementId: s.id,
        settlementName: s.name,
        tier: s.tier,
        x: cx,
        z: cz,
        wagonYardX: wx,
        wagonYardZ: wz,
        horses,
        wagons
      };
      this.stables.set(s.id, stable);

      // Register world interactable post right at the Livery Stable / Corral gate!
      this.interactables.push({
        type: 'stable_shop',
        settlementId: s.id,
        settlementName: s.name,
        title: `${s.name} Livery & Stables`,
        x: cx,
        z: cz - 5.5,
        radius: 6.5
      });
    }
  }

  getStable(settlementId) {
    return this.stables.get(settlementId) || null;
  }

  getNearestStable(pos, maxDist = 140) {
    if (!pos) return null;
    let best = null;
    let bestD = maxDist;
    for (const st of this.stables.values()) {
      const d = Math.hypot(pos.x - st.x, pos.z - st.z);
      if (d < bestD) {
        bestD = d;
        best = st;
      }
    }
    return best;
  }

  /**
   * Spawns a freshly tamed wild horse directly into the player's owned horse string!
   */
  spawnTamedWildHorse(traits, { x, z, yaw = 0 } = {}) {
    const stats = getBreedStats(traits?.buildPreset || 'mustang');
    const cleanTraits = sanitizeHorseTraits({
      ...traits,
      isOwned: true,
      ownerId: 'player'
    });
    const horseRecord = {
      id: `wild_tamed_${this._nextSeed++}`,
      traits: cleanTraits,
      breedLabel: stats.breedLabel,
      roleTag: stats.roleTag,
      speedMult: cleanTraits.speedMult || stats.speedMult,
      maxStamina: cleanTraits.maxStamina || stats.maxStamina,
      price: stats.price,
      isOwned: true,
      ownerId: 'player'
    };
    return this.spawnWorldHorse(horseRecord, { x, z, yaw, isDelivery: false });
  }

  /**
   * Spawns a live world Horse entity (owned by player OR tied for a stable delivery job)
   * that can follow in a multi-horse lead string or be mounted!
   */
  spawnWorldHorse(horseRecord, { x, z, yaw = 0, isDelivery = false, deliveryDestId = null } = {}) {
    const rig = createHorseRig(horseRecord.traits);
    const y = this.getSupportHeight(x, z, 20);
    rig.group.position.set(x, y, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);
    const leadRope = new DynamicRopeMesh({ radius: 0.013, segments: 8, color: 0x6b4423, sag: 0.2 });
    leadRope.mesh.visible = false;
    this.scene.add(leadRope.mesh);
    const entry = {
      id: horseRecord.id,
      record: horseRecord,
      traits: horseRecord.traits,
      rig,
      leadRope,
      position: new THREE.Vector3(x, y, z),
      yaw,
      speed: 0,
      turnVel: 0,
      isOwned: Boolean(horseRecord.isOwned),
      isDelivery: Boolean(isDelivery),
      deliveryDestId,
      followingChain: true // Automatically follows player / player's horse in a lead string!
    };
    this.playerExtraHorses.push(entry);
    return entry;
  }

  removeWorldHorse(entry) {
    const idx = this.playerExtraHorses.indexOf(entry);
    if (idx !== -1) this.playerExtraHorses.splice(idx, 1);
    if (entry?.rig?.group?.parent) entry.rig.group.parent.remove(entry.rig.group);
    if (entry?.leadRope?.mesh?.parent) entry.leadRope.mesh.parent.remove(entry.leadRope.mesh);
  }

  /**
   * Advances multi-horse lead chains (horses tied one after the other behind the player's mount,
   * staying together as a natural group with 3D DynamicRopeMesh lead lines!).
   */
  updateExtraHorses(dt, playerPos, primaryHorsePos, primaryHorseYaw = 0) {
    if (!this.playerExtraHorses.length) return;
    const clampedDt = Math.min(dt, 0.05);
    const tmpA = new THREE.Vector3();
    const tmpB = new THREE.Vector3();

    for (let i = 0; i < this.playerExtraHorses.length; i++) {
      const h = this.playerExtraHorses[i];
      if (!h.followingChain) {
        h.speed = THREE.MathUtils.lerp(h.speed, 0, Math.min(1, clampedDt * 6));
        h.leadRope.mesh.visible = false;
        h.rig.update(clampedDt, { speed: h.speed, turnVel: 0, grounded: true, verticalVel: 0, isCreator: false });
        continue;
      }

      // Horse 0 follows the player's primary horse (or player if far); Horse i follows Horse i-1!
      let targetPos = primaryHorsePos || playerPos;
      if (i > 0) {
        targetPos = this.playerExtraHorses[i - 1].position;
      } else if (primaryHorsePos && playerPos && Math.hypot(playerPos.x - primaryHorsePos.x, playerPos.z - primaryHorsePos.z) > 18) {
        targetPos = playerPos;
      }

      const dx = targetPos.x - h.position.x;
      const dz = targetPos.z - h.position.z;
      const dist = Math.hypot(dx, dz);
      const followGap = 3.1; // Natural nose-to-tail spacing in a horse string

      const prevYaw = h.yaw;
      let targetSpeed = 0;
      if (dist > followGap) {
        const desiredYaw = Math.atan2(dx, dz);
        let dYaw = ((desiredYaw - h.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (dYaw < -Math.PI) dYaw += Math.PI * 2;
        h.yaw += dYaw * Math.min(1, clampedDt * 5.2);

        const maxSpd = 14.5 * (h.traits?.speedMult || 1.0);
        targetSpeed = Math.min(maxSpd, (dist - followGap) * 2.6 + 1.8);
      }

      h.speed = THREE.MathUtils.lerp(h.speed, targetSpeed, Math.min(1, clampedDt * 6.0));
      if (h.speed > 0.05) {
        const step = Math.min(Math.max(0, dist - followGap * 0.75), h.speed * clampedDt);
        h.position.x += Math.sin(h.yaw) * step;
        h.position.z += Math.cos(h.yaw) * step;
      }
      // Soft group separation from other extra horses
      for (let j = 0; j < this.playerExtraHorses.length; j++) {
        if (j === i) continue;
        const other = this.playerExtraHorses[j];
        const sdx = h.position.x - other.position.x;
        const sdz = h.position.z - other.position.z;
        const sd = Math.hypot(sdx, sdz);
        if (sd > 0.01 && sd < 1.55) {
          const push = (1.55 - sd) * 2.2 * clampedDt;
          h.position.x += (sdx / sd) * push;
          h.position.z += (sdz / sd) * push;
        }
      }

      h.position.y = this.getSupportHeight(h.position.x, h.position.z, h.position.y + 0.8);
      h.turnVel = clampedDt > 0.0001 ? (h.yaw - prevYaw) / clampedDt : 0;
      if (h.speed < 0.14) {
        h._idleSec = (h._idleSec || 0) + clampedDt;
        h._grazingAmt = THREE.MathUtils.lerp(h._grazingAmt || 0, h._idleSec > 3.5 ? 0.85 : 0, Math.min(1, clampedDt * 1.8));
      } else {
        h._idleSec = 0;
        h._grazingAmt = THREE.MathUtils.lerp(h._grazingAmt || 0, 0, Math.min(1, clampedDt * 5.0));
      }
      h.rig.group.position.copy(h.position);
      h.rig.group.rotation.y = h.yaw;
      h.rig.update(clampedDt, {
        speed: h.speed,
        turnVel: h.turnVel,
        grounded: true,
        verticalVel: 0,
        grazing: h._grazingAmt || 0,
        isCreator: false
      });

      // Render 3D lead rope connecting this horse's halter to the horse/player ahead!
      if (dist < 14) {
        tmpA.set(
          h.position.x + Math.sin(h.yaw) * 1.15,
          h.position.y + 1.35,
          h.position.z + Math.cos(h.yaw) * 1.15
        );
        const aheadYaw = i > 0 ? this.playerExtraHorses[i - 1].yaw : primaryHorseYaw;
        tmpB.set(
          targetPos.x - Math.sin(aheadYaw) * 0.85,
          targetPos.y + 1.15,
          targetPos.z - Math.cos(aheadYaw) * 0.85
        );
        h.leadRope.setEndpoints(tmpB, tmpA, 0.22);
      } else {
        h.leadRope.mesh.visible = false;
      }
    }
  }

  /**
   * Player buys a real horse out of a stable's finite stock!
   */
  buyHorse(settlementId, horseId, survivalState) {
    const st = this.stables.get(settlementId);
    if (!st) return { ok: false, reason: 'Stable not found.' };
    const idx = st.horses.findIndex((h) => h.id === horseId);
    if (idx === -1) return { ok: false, reason: 'That horse is no longer in the corral.' };
    const rec = st.horses[idx];
    if (!survivalState.spendCash(rec.price)) {
      return { ok: false, reason: `Need $${rec.price} (have $${survivalState.cash.toFixed(2)}).` };
    }

    st.horses.splice(idx, 1);
    rec.isOwned = true;
    rec.ownerId = 'player';
    rec.traits.isOwned = true;
    rec.traits.ownerId = 'player';

    const spawned = this.spawnWorldHorse(rec, {
      x: st.x + 2.5,
      z: st.z + 9.0,
      yaw: -Math.PI * 0.5
    });
    if (this._hydratedSettlementId === settlementId) {
      this._rebuildCorralVisuals(st);
    }
    survivalState.pushToast(`Bought ${rec.traits.name} (${rec.breedLabel}) for $${rec.price}! Following in your horse string.`, 'good');
    return { ok: true, horse: spawned };
  }

  /**
   * Player buys OR rents a wagon out of a stable's finite stock!
   */
  acquireWagon(settlementId, wagonStockId, mode, survivalState) {
    const st = this.stables.get(settlementId);
    if (!st) return { ok: false, reason: 'Stable not found.' };
    const idx = st.wagons.findIndex((w) => w.id === wagonStockId);
    if (idx === -1) return { ok: false, reason: 'That wagon is no longer available.' };
    const rec = st.wagons[idx];
    const isRent = mode === 'rent';
    const cost = isRent ? rec.rentPrice : rec.buyPrice;

    if (!survivalState.spendCash(cost)) {
      return { ok: false, reason: `Need $${cost} to ${isRent ? 'rent' : 'buy'} ${rec.spec.name}.` };
    }

    st.wagons.splice(idx, 1);
    const spawnX = st.wagonYardX ?? (st.x - 10.0);
    const spawnZ = st.wagonYardZ ?? (st.z - 4.0);
    const wagon = this.wagonManager.spawnWagon(rec.typeId, {
      id: `${isRent ? 'rent' : 'own'}_${rec.id}`,
      x: spawnX,
      z: spawnZ,
      yaw: -Math.PI * 0.5,
      groundFn: this.getSupportHeight,
      isOwned: !isRent,
      ownerId: isRent ? `stable:${settlementId}` : 'player',
      isRented: isRent,
      rentedFromId: isRent ? settlementId : null
    });

    if (this._hydratedSettlementId === settlementId) {
      this._rebuildCorralVisuals(st);
    }
    survivalState.pushToast(
      isRent
        ? `Rented ${rec.spec.name} ($${cost})! Hitch your horse to the front shafts ([R] Lead -> [T] Hitch).`
        : `Purchased ${rec.spec.name} ($${cost})! It is now marked on your Map [M].`,
      'good'
    );
    return { ok: true, wagon };
  }

  /**
   * Returns a nearby rented wagon back to a stable, restoring stock!
   */
  returnRentedWagon(settlementId, wagon, survivalState) {
    const st = this.stables.get(settlementId);
    if (!st || !wagon || !wagon.isRented) return { ok: false, reason: 'No rented wagon to return.' };
    const spec = wagon.spec;
    st.wagons.push({
      id: `st_w_ret_${this._nextSeed++}`,
      typeId: spec.id,
      spec,
      buyPrice: spec.buyPrice || 100,
      rentPrice: spec.rentPrice || 12
    });
    this.wagonManager.removeWagon(wagon);
    if (this._hydratedSettlementId === settlementId) {
      this._rebuildCorralVisuals(st);
    }
    survivalState.pushToast(`Returned rented ${spec.name} to ${st.settlementName} Stables.`, 'good');
    return { ok: true };
  }

  /**
   * Pulls 1-2 horses from a stable for a player Stable-to-Stable Horse Delivery Contract!
   */
  checkoutDeliveryHorses(originId, destId, count = 2) {
    const st = this.stables.get(originId);
    if (!st || st.horses.length <= 1) return [];
    const take = Math.min(count, Math.max(1, st.horses.length - 1));
    const out = [];
    for (let i = 0; i < take; i++) {
      const rec = st.horses.pop();
      const spawned = this.spawnWorldHorse(rec, {
        x: st.x + 2.0 + i * 2.2,
        z: st.z + 9.2,
        yaw: -Math.PI * 0.5,
        isDelivery: true,
        deliveryDestId: destId
      });
      out.push(spawned);
    }
    if (this._hydratedSettlementId === originId) {
      this._rebuildCorralVisuals(st);
    }
    return out;
  }

  completeHorseDelivery(destId) {
    const destStable = this.stables.get(destId);
    let delivered = 0;
    for (let i = this.playerExtraHorses.length - 1; i >= 0; i--) {
      const h = this.playerExtraHorses[i];
      if (h.isDelivery && h.deliveryDestId === destId) {
        if (destStable) {
          h.record.ownerId = `stable:${destId}`;
          h.record.isOwned = false;
          destStable.horses.push(h.record);
        }
        this.removeWorldHorse(h);
        delivered++;
      }
    }
    if (destStable && this._hydratedSettlementId === destId) {
      this._rebuildCorralVisuals(destStable);
    }
    return delivered;
  }

  _clearCorralVisuals() {
    while (this._corralGroup.children.length > 0) {
      this._corralGroup.remove(this._corralGroup.children[0]);
    }
    if (this.colliders && this._corralColliders.length > 0) {
      for (let i = 0; i < this._corralColliders.length; i++) {
        const idx = this.colliders.indexOf(this._corralColliders[i]);
        if (idx !== -1) this.colliders.splice(idx, 1);
      }
    }
    this._corralColliders = [];
    this._hydratedHorses = [];
    this._hydratedPreviewWagons = [];
  }

  _rebuildCorralVisuals(stable) {
    this._clearCorralVisuals();
    if (!stable) return;

    const baseY = this.getSupportHeight(stable.x, stable.z, 20);
    // Complete 4-sided enclosed split-rail wooden corral fence with exact 1-to-1 Box3 colliders!
    const postMat = new THREE.MeshStandardMaterial({ color: 0x563921, roughness: 0.92, flatShading: true });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x735032, roughness: 0.88, flatShading: true });
    const postGeo = new THREE.BoxGeometry(0.18, 1.42, 0.18);
    const halfW = 8.0;
    const halfD = 6.0;

    // 1. Perimeter fence posts evenly spaced along ALL 4 sides
    for (let sx = -halfW; sx <= halfW + 0.01; sx += 3.2) {
      const cx = Math.min(halfW, sx);
      for (const sz of [-halfD, halfD]) {
        const py = this.getSupportHeight(stable.x + cx, stable.z + sz, baseY + 1);
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(stable.x + cx, py + 0.68, stable.z + sz);
        post.castShadow = true;
        this._corralGroup.add(post);
      }
    }
    for (let sz = -halfD + 3.0; sz < halfD - 0.5; sz += 3.0) {
      for (const sx of [-halfW, halfW]) {
        const py = this.getSupportHeight(stable.x + sx, stable.z + sz, baseY + 1);
        const post = new THREE.Mesh(postGeo, postMat);
        post.position.set(stable.x + sx, py + 0.68, stable.z + sz);
        post.castShadow = true;
        this._corralGroup.add(post);
      }
    }

    // 2. Full 2-tier horizontal rails on ALL 4 sides (front, back, left, right — fully enclosed!)
    const railHeights = [0.56, 1.12];
    const fbGeo = new THREE.BoxGeometry(halfW * 2 + 0.16, 0.11, 0.09);
    const lrGeo = new THREE.BoxGeometry(0.09, 0.11, halfD * 2 + 0.16);
    for (const rh of railHeights) {
      for (const sz of [-halfD, halfD]) {
        const ry = this.getSupportHeight(stable.x, stable.z + sz, baseY + 1);
        const rail = new THREE.Mesh(fbGeo, railMat);
        rail.position.set(stable.x, ry + rh, stable.z + sz);
        rail.castShadow = true;
        this._corralGroup.add(rail);
      }
      for (const sx of [-halfW, halfW]) {
        const ry = this.getSupportHeight(stable.x + sx, stable.z, baseY + 1);
        const rail = new THREE.Mesh(lrGeo, railMat);
        rail.position.set(stable.x + sx, ry + rh, stable.z);
        rail.castShadow = true;
        this._corralGroup.add(rail);
      }
    }

    // 3. Matching solid Box3 colliders on all 4 corral fence walls!
    if (this.colliders) {
      const addFenceWallCollider = (cx, cz, w, d) => {
        const wy = this.getSupportHeight(cx, cz, baseY + 1);
        const box = new THREE.Box3(
          new THREE.Vector3(cx - w * 0.5, wy - 0.3, cz - d * 0.5),
          new THREE.Vector3(cx + w * 0.5, wy + 1.42, cz + d * 0.5)
        );
        this.colliders.push(box);
        this._corralColliders.push(box);
      };
      addFenceWallCollider(stable.x, stable.z - halfD, halfW * 2 + 0.25, 0.30);
      addFenceWallCollider(stable.x, stable.z + halfD, halfW * 2 + 0.25, 0.30);
      addFenceWallCollider(stable.x - halfW, stable.z, 0.30, halfD * 2 + 0.25);
      addFenceWallCollider(stable.x + halfW, stable.z, 0.30, halfD * 2 + 0.25);
    }

    // Hydrate up to 5 actual finite horses living & grazing freely inside the fenced paddock!
    const visibleCount = Math.min(stable.horses.length, 5);
    for (let i = 0; i < visibleCount; i++) {
      const rec = stable.horses[i];
      const hx = stable.x - 5.2 + i * 2.5;
      const hz = stable.z - 1.5 + ((i % 2) * 2.2);
      const hy = this.getSupportHeight(hx, hz, baseY + 1);
      const initYaw = (i % 2 === 0 ? 0.35 : -0.45) + i * 0.6;
      const rig = createHorseRig(rec.traits);
      rig.group.position.set(hx, hy, hz);
      rig.group.rotation.y = initYaw;
      this._corralGroup.add(rig.group);
      this._hydratedHorses.push({
        record: rec,
        rig,
        x: hx,
        y: hy,
        z: hz,
        yaw: initYaw,
        speed: 0,
        turnVel: 0,
        paddockState: i % 2 === 0 ? 'graze' : 'idle', // 'graze' | 'idle' | 'walk'
        stateTimer: 2.5 + i * 1.4,
        targetX: hx,
        targetZ: hz,
        grazingAmt: i % 2 === 0 ? 0.85 : 0.0,
        centerX: stable.x,
        centerZ: stable.z,
        halfW: 6.4,
        halfD: 4.4
      });
    }

    // Display the stable's finite available wagons parked neatly in the wagon yard beside the livery!
    const wyX = stable.wagonYardX ?? (stable.x - 12);
    const wyZ = stable.wagonYardZ ?? (stable.z - 5);
    for (let wi = 0; wi < Math.min(stable.wagons.length, 3); wi++) {
      const wRec = stable.wagons[wi];
      const px = wyX - wi * 4.4;
      const pz = wyZ;
      const py = this.getSupportHeight(px, pz, baseY + 1);
      const preview = createWagonRig(wRec.typeId, { id: `preview_${wRec.id}`, x: px, y: py, z: pz, yaw: Math.PI });
      preview.updateVisuals(0);
      this._corralGroup.add(preview.group);
      this._hydratedPreviewWagons.push({ record: wRec, preview });
    }
  }

  /**
   * Finds the nearest unowned corral horse or parked livery wagon that the player can steal ([T]).
   * Theft is only witnessed if an NPC has unobstructed forward FOV + LOS on the player!
   */
  queryNearbyStealableAsset(playerPos) {
    if (!playerPos || !this._hydratedSettlementId) return null;
    const st = this.stables.get(this._hydratedSettlementId);
    if (!st) return null;

    let best = null;
    let bestDist = Infinity;

    for (let i = 0; i < this._hydratedHorses.length; i++) {
      const h = this._hydratedHorses[i];
      const p = h.rig.group.position;
      const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
      if (d < 3.4 && d < bestDist) {
        bestDist = d;
        best = {
          kind: 'corral_horse',
          settlementId: st.settlementId,
          settlementName: st.settlementName,
          record: h.record,
          x: p.x,
          z: p.z,
          dist: d
        };
      }
    }

    for (let i = 0; i < this._hydratedPreviewWagons.length; i++) {
      const entry = this._hydratedPreviewWagons[i];
      const p = entry.preview.position;
      const d = Math.hypot(playerPos.x - p.x, playerPos.z - p.z);
      if (d < 4.2 && d < bestDist) {
        bestDist = d;
        best = {
          kind: 'stable_wagon',
          settlementId: st.settlementId,
          settlementName: st.settlementName,
          record: entry.record,
          x: p.x,
          z: p.z,
          dist: d
        };
      }
    }

    return best;
  }

  stealCorralHorse(settlementId, horseId, survivalState, npcHydrator, playerPos) {
    const st = this.stables.get(settlementId);
    if (!st) return { ok: false };
    const idx = st.horses.findIndex((h) => h.id === horseId);
    if (idx === -1) return { ok: false };
    const rec = st.horses.splice(idx, 1)[0];
    rec.isOwned = true;
    rec.isStolen = true;
    rec.ownerId = 'player';
    rec.traits.isOwned = true;
    rec.traits.ownerId = 'player';

    const spawnX = playerPos ? playerPos.x + 1.4 : st.x + 2.5;
    const spawnZ = playerPos ? playerPos.z + 1.4 : st.z + 9.0;
    const spawned = this.spawnWorldHorse(rec, { x: spawnX, z: spawnZ, yaw: -Math.PI * 0.5 });
    if (this._hydratedSettlementId === settlementId) {
      this._rebuildCorralVisuals(st);
    }

    const crimeRes = npcHydrator?.reportCrime?.({
      crime: 'horse_theft',
      pos: { x: spawnX, y: playerPos?.y || 1.5, z: spawnZ },
      playerPos,
      stolenLabel: `${rec.breedLabel} horse`
    });

    if (crimeRes?.witnessed) {
      survivalState?.pushToast?.(
        `Stole ${rec.traits.name} (${rec.breedLabel}) — ${crimeRes.witnessCount} witness(es) saw you!`,
        'danger'
      );
    } else {
      survivalState?.pushToast?.(
        `Stole ${rec.traits.name} (${rec.breedLabel}) unseen! It now follows your horse string.`,
        'warn'
      );
    }
    return { ok: true, horse: spawned, witnessed: Boolean(crimeRes?.witnessed) };
  }

  stealStableWagon(settlementId, wagonStockId, survivalState, npcHydrator, playerPos) {
    const st = this.stables.get(settlementId);
    if (!st) return { ok: false };
    const idx = st.wagons.findIndex((w) => w.id === wagonStockId);
    if (idx === -1) return { ok: false };
    const rec = st.wagons.splice(idx, 1)[0];

    const spawnX = playerPos ? playerPos.x : (st.wagonYardX ?? (st.x - 10));
    const spawnZ = playerPos ? playerPos.z : (st.wagonYardZ ?? (st.z - 4));
    const wagon = this.wagonManager.spawnWagon(rec.typeId, {
      id: `stolen_${rec.id}`,
      x: spawnX,
      z: spawnZ,
      yaw: Math.PI,
      groundFn: this.getSupportHeight,
      isOwned: true,
      isStolen: true,
      ownerId: 'player',
      isRented: false
    });

    if (this._hydratedSettlementId === settlementId) {
      this._rebuildCorralVisuals(st);
    }

    const crimeRes = npcHydrator?.reportCrime?.({
      crime: 'wagon_theft',
      pos: { x: spawnX, y: playerPos?.y || 1.5, z: spawnZ },
      playerPos,
      stolenLabel: rec.spec.name
    });

    if (crimeRes?.witnessed) {
      survivalState?.pushToast?.(
        `Stole ${rec.spec.name} — ${crimeRes.witnessCount} witness(es) spotted you!`,
        'danger'
      );
    } else {
      survivalState?.pushToast?.(
        `Stole ${rec.spec.name} unseen! Hitch a horse to its shafts ([R] Lead -> [T] Hitch) to haul it away.`,
        'warn'
      );
    }
    return { ok: true, wagon, witnessed: Boolean(crimeRes?.witnessed) };
  }

  /**
   * Off-screen living stable economy + 3D corral hydration for the nearest settlement!
   */
  update(dt, playerPos, simDaysDelta = 0) {
    // 1. Hydrate only the nearest town's corral within 135m (0 FPS cost for faraway towns!)
    const near = this.getNearestStable(playerPos, 135);
    const nextId = near ? near.settlementId : null;
    if (nextId !== this._hydratedSettlementId) {
      this._hydratedSettlementId = nextId;
      if (near) this._rebuildCorralVisuals(near);
      else this._clearCorralVisuals();
    }

    // Autonomous living paddock AI on visible corral horses (wandering, smooth turning, grazing & neighbor separation!)
    const cDt = Math.min(dt, 0.05);
    for (let i = 0; i < this._hydratedHorses.length; i++) {
      const h = this._hydratedHorses[i];
      const prevYaw = h.yaw || 0;
      h.stateTimer -= cDt;

      if (h.stateTimer <= 0) {
        const roll = Math.random();
        if (roll < 0.44) {
          h.paddockState = 'walk';
          h.targetX = h.centerX + (Math.random() * 2 - 1) * h.halfW;
          h.targetZ = h.centerZ + (Math.random() * 2 - 1) * h.halfD;
          h.stateTimer = 5.0 + Math.random() * 6.0;
        } else if (roll < 0.80) {
          h.paddockState = 'graze';
          h.stateTimer = 4.5 + Math.random() * 7.5;
        } else {
          h.paddockState = 'idle';
          h.stateTimer = 3.0 + Math.random() * 5.0;
        }
      }

      let targetSpeed = 0;
      let wantX = 0;
      let wantZ = 0;
      if (h.paddockState === 'walk') {
        const dx = h.targetX - h.x;
        const dz = h.targetZ - h.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.85) {
          h.paddockState = Math.random() < 0.65 ? 'graze' : 'idle';
          h.stateTimer = 4.0 + Math.random() * 6.0;
        } else {
          wantX = dx / dist;
          wantZ = dz / dist;
          targetSpeed = 1.45;
        }
      }

      // Soft separation between paddock mates so corral horses never clip into each other!
      for (let j = 0; j < this._hydratedHorses.length; j++) {
        if (j === i) continue;
        const o = this._hydratedHorses[j];
        const sdx = h.x - o.x;
        const sdz = h.z - o.z;
        const sd = Math.hypot(sdx, sdz);
        if (sd > 0.01 && sd < 2.25) {
          const push = (2.25 - sd) / 2.25;
          wantX += (sdx / sd) * push * 1.3;
          wantZ += (sdz / sd) * push * 1.3;
          if (targetSpeed < 0.6) targetSpeed = 0.85;
        }
      }

      const wLen = Math.hypot(wantX, wantZ);
      if (wLen > 0.05 && targetSpeed > 0.08) {
        const wantYaw = Math.atan2(wantX / wLen, wantZ / wLen);
        let dYaw = ((wantYaw - h.yaw + Math.PI) % (Math.PI * 2)) - Math.PI;
        if (dYaw < -Math.PI) dYaw += Math.PI * 2;
        const maxTurn = 1.45 * cDt;
        h.yaw += THREE.MathUtils.clamp(dYaw * Math.min(1, cDt * 3.5), -maxTurn, maxTurn);
        h.speed = THREE.MathUtils.lerp(h.speed, targetSpeed, Math.min(1, cDt * 3.6));
        h.x = THREE.MathUtils.clamp(h.x + Math.sin(h.yaw) * h.speed * cDt, h.centerX - h.halfW, h.centerX + h.halfW);
        h.z = THREE.MathUtils.clamp(h.z + Math.cos(h.yaw) * h.speed * cDt, h.centerZ - h.halfD, h.centerZ + h.halfD);
      } else {
        h.speed = THREE.MathUtils.lerp(h.speed, 0, Math.min(1, cDt * 4.5));
      }

      h.y = this.getSupportHeight(h.x, h.z, h.y + 0.5);
      h.turnVel = cDt > 0.0001 ? (h.yaw - prevYaw) / cDt : 0;
      const targetGraze = h.speed < 0.14 && h.paddockState === 'graze' ? 0.92 : 0.0;
      h.grazingAmt = THREE.MathUtils.lerp(h.grazingAmt || 0, targetGraze, Math.min(1, cDt * 2.2));

      h.rig.group.position.set(h.x, h.y, h.z);
      h.rig.group.rotation.y = h.yaw;
      h.rig.update(cDt, {
        speed: h.speed,
        turnVel: h.turnVel,
        grounded: true,
        verticalVel: 0,
        grazing: h.grazingAmt,
        isCreator: false
      });
    }

    // 2. Living off-screen stable-to-stable trade & NPC surplus buying (runs every ~0.35 sim days)
    this._economyAccumDays += simDaysDelta;
    if (this._economyAccumDays >= 0.35) {
      this._economyAccumDays = 0;
      this._tickLivingStableEconomy();
    }
  }

  _tickLivingStableEconomy() {
    const all = Array.from(this.stables.values());
    if (all.length < 2) return;

    // A. NPC townsfolk/merchants occasionally buy a surplus horse (only if stable has >= 3 so player isn't soft-locked!)
    const richStables = all.filter((s) => s.horses.length >= 3);
    if (richStables.length > 0 && Math.random() < 0.45) {
      const st = richStables[Math.floor(Math.random() * richStables.length)];
      const bought = st.horses.pop();
      this.npcSim?._logEvent?.(
        'trade',
        `A frontier traveler bought ${bought.traits.name} (${bought.breedLabel}) from ${st.settlementName} Stables.`,
        st.x,
        st.z
      );
      if (this._hydratedSettlementId === st.settlementId) this._rebuildCorralVisuals(st);
    }

    // B. Stable-to-stable restock trade: a low-stock stable buys a horse from a well-stocked stable!
    const needy = all.filter((s) => s.horses.length <= 1);
    const donors = all.filter((s) => s.horses.length >= 4);
    if (needy.length > 0 && donors.length > 0) {
      const dst = needy[Math.floor(Math.random() * needy.length)];
      const src = donors[Math.floor(Math.random() * donors.length)];
      if (dst.settlementId !== src.settlementId) {
        const moved = src.horses.pop();
        moved.ownerId = `stable:${dst.settlementId}`;
        dst.horses.push(moved);
        this.npcSim?._logEvent?.(
          'trade',
          `${dst.settlementName} Stables purchased a ${moved.breedLabel} from ${src.settlementName}.`,
          dst.x,
          dst.z
        );
        if (this._hydratedSettlementId === src.settlementId) this._rebuildCorralVisuals(src);
        if (this._hydratedSettlementId === dst.settlementId) this._rebuildCorralVisuals(dst);
      }
    }
  }
}

export function createStableSystem(opts) {
  return new StableSystem(opts);
}
