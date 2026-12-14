// Real-Time 3D Herd Hydrator, Contagious Stampede Engine, Hemp Lariat (Lasso),
// Wild Cattle Branding, Wild Horse Break-In Taming & Frontier Hunting.
//
// Performance:
// - Fixed active budget (<=28 hydrated 3D animals), 3-tier distance LOD, zero per-frame allocations.
// - Smooth gradual yaw steering & pooled hoof dust puffs.

import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { HorseRig } from '../character/horseRig.js';
import { DynamicRopeMesh } from '../vehicles/wagonRig.js';
import { ANIMAL_SPECIES, BRAND_LABELS, describeAnimal, getTemperamentTag } from './animalSchema.js';
import { AnimalRig } from './animalRig.js';
import { CREW_ORDER } from './herdWorldSim.js';

const MAX_HYDRATED_ANIMALS = 28;
const HYDRATE_RADIUS = 175;
const DEHYDRATE_RADIUS = 215;

function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class HerdHydrator {
  constructor(scene, herdSim, { onToast = null, onTramplePlayer = null } = {}) {
    this.scene = scene;
    this.herdSim = herdSim;
    this.macroWorld = getMacroWorld();
    this.onToast = onToast;
    this.onTramplePlayer = onTramplePlayer;

    // Map<animalId, hydratedEntity>
    this.entities = new Map();
    this._activeList = [];

    // Hemp Lariat / Lasso state
    this.ropedEntity = null;
    this.lassoRope = new DynamicRopeMesh({
      radius: 0.013,
      segments: 12,
      radialSegments: 5,
      color: 0xc2a46f,
      sag: 0.24
    });
    this.lassoRope.mesh.visible = false;
    this.scene.add(this.lassoRope.mesh);
    this._lassoYankCooldown = 0;

    // Wild Horse Break-In minigame state
    this.breakIn = null; // { entity, progress, hitsNeeded, cursor, dir, speed, zoneCenter, zoneHalfWidth, timer, maxTime, failStrikes }

    // Reusable scratch vectors (zero per-frame GC!)
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();

    // Workload / overload complaint evaluation timer
    this._workloadAccum = 0;
    this.lastWorkloadInfo = { overloaded: false, capacity: 5, headCount: 0, ratio: 0, strayRisk: 0, complaint: null };
    this._trampleCooldown = 0;

    // Pooled warm dust puffs kicked up by running/stampeding hooves (zero runtime allocations)
    this._dustPool = [];
    this._dustCursor = 0;
    this._initDustPool();

    // External references bound from main.js
    this.npcHydrator = null;
    this.stableSystem = null;
    this.survivalState = null;
    this.campfireProvider = null; // () => Array<{x, z}>
  }

  bindSystems({ npcHydrator = null, stableSystem = null, survivalState = null, campfireProvider = null } = {}) {
    if (npcHydrator) this.npcHydrator = npcHydrator;
    if (stableSystem) this.stableSystem = stableSystem;
    if (survivalState) this.survivalState = survivalState;
    if (campfireProvider) this.campfireProvider = campfireProvider;
  }

  _initDustPool() {
    const geo = new THREE.SphereGeometry(0.42, 6, 5);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xc9ae84,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this._dustPool.push({ mesh, mat, life: 0, maxLife: 0.85, vx: 0, vy: 0.55, vz: 0 });
    }
  }

  _spawnDustPuff(x, y, z, scale = 1.0) {
    const p = this._dustPool[this._dustCursor];
    this._dustCursor = (this._dustCursor + 1) % this._dustPool.length;
    p.life = p.maxLife;
    p.mesh.visible = true;
    p.mesh.position.set(x + (Math.random() - 0.5) * 0.6, y + 0.22, z + (Math.random() - 0.5) * 0.6);
    p.mesh.scale.setScalar(0.55 * scale);
    p.vx = (Math.random() - 0.5) * 0.7;
    p.vy = 0.45 + Math.random() * 0.35;
    p.vz = (Math.random() - 0.5) * 0.7;
    p.mat.opacity = 0.38;
  }

  _updateDustPool(dt) {
    for (let i = 0; i < this._dustPool.length; i++) {
      const p = this._dustPool[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.mesh.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const sc = 0.65 + t * 1.45;
      p.mesh.scale.setScalar(sc);
      p.mat.opacity = (1 - t) * 0.34;
    }
  }

  _isDryLand(x, z) {
    if (x > this.macroWorld.getCoastlineX(z) - 80) return false;
    for (let i = 0; i < this.macroWorld.lakes.length; i++) {
      const lf = this.macroWorld.getLakeFactor(x, z, this.macroWorld.lakes[i]);
      if (lf.normDist < 1.06) return false;
    }
    const rev = this.macroWorld.queryRiver(x, z);
    if (rev && !rev.inLake && rev.dist < rev.halfWidth + 8) return false;
    return true;
  }

  _spawnAnimalEntity(herd, rec, slotIdx, totalSlots) {
    let rig = null;
    if (rec.species === ANIMAL_SPECIES.WILD_HORSE) {
      rig = new HorseRig(rec.horseTraits);
      rig.group.scale.setScalar(rec.scale || 1.0);
    } else {
      rig = new AnimalRig(rec);
    }

    const angle = (slotIdx / Math.max(1, totalSlots)) * Math.PI * 2 + (rec.id * 0.73);
    const radius = 3.2 + (slotIdx % 4) * 3.1 + (rec.id % 5) * 0.8;
    const x = herd.x + Math.cos(angle) * radius;
    const z = herd.z + Math.sin(angle) * radius;
    const y = getTerrainHeight(x, z);
    const yaw = Math.atan2(herd.dirX || 0, herd.dirZ || 1) + (Math.random() - 0.5) * 0.8;

    rig.group.position.set(x, y, z);
    rig.group.rotation.y = yaw;
    this.scene.add(rig.group);

    const ent = {
      id: rec.id,
      herdId: herd.id,
      herd,
      record: rec,
      rig,
      isHorse: rec.species === ANIMAL_SPECIES.WILD_HORSE,
      x,
      y,
      z,
      vx: 0,
      vz: 0,
      yaw,
      speed: 0,
      turnVel: 0,
      state: rec.dead ? 'dead' : 'graze',
      fear: 0,
      anger: 0,
      tameTiredness: 0,
      stray: false,
      tripTimer: 0,
      chargeTimer: 0,
      boltTimer: 0,
      breakawayCooldown: 10 + Math.random() * 25,
      wanderAngle: angle,
      wanderTimer: 2 + Math.random() * 6,
      grazingAmt: 0.65,
      buckingAmt: 0,
      fleeDirX: Math.cos(angle),
      fleeDirZ: Math.sin(angle),
      dustTimer: 0.25,
      lodAccum: Math.random() * 0.08
    };

    this.entities.set(rec.id, ent);
    this._activeList.push(ent);
    return ent;
  }

  _despawnAnimalEntity(ent) {
    if (this.ropedEntity === ent) {
      this.releaseLasso();
    }
    if (this.breakIn && this.breakIn.entity === ent) {
      this.breakIn = null;
    }
    this.scene.remove(ent.rig.group);
    ent.rig.dispose();
    this.entities.delete(ent.id);
    const idx = this._activeList.indexOf(ent);
    if (idx !== -1) this._activeList.splice(idx, 1);
  }

  _syncHydrationWindow(playerPos) {
    // 1. Dehydrate entities too far away (except roped animal or active break-in horse!)
    for (let i = this._activeList.length - 1; i >= 0; i--) {
      const ent = this._activeList[i];
      if (ent === this.ropedEntity || (this.breakIn && this.breakIn.entity === ent)) continue;
      // Remove if record was removed from herd (e.g., sold at stockyard or tamed)
      const h = this.herdSim.getHerdById(ent.herdId);
      if (!h || !h.animals.includes(ent.record)) {
        this._despawnAnimalEntity(ent);
        continue;
      }
      const d = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);
      if (d > DEHYDRATE_RADIUS) {
        this._despawnAnimalEntity(ent);
      }
    }

    // 2. Gather candidate herds near player (prioritize player herd, then closest)
    const nearbyHerds = this.herdSim.getHerdsNear(playerPos.x, playerPos.z, HYDRATE_RADIUS);
    nearbyHerds.sort((a, b) => {
      if (a.isPlayerHerd && !b.isPlayerHerd) return -1;
      if (!a.isPlayerHerd && b.isPlayerHerd) return 1;
      const da = Math.hypot(a.x - playerPos.x, a.z - playerPos.z);
      const db = Math.hypot(b.x - playerPos.x, b.z - playerPos.z);
      return da - db;
    });

    for (let hIdx = 0; hIdx < nearbyHerds.length; hIdx++) {
      if (this._activeList.length >= MAX_HYDRATED_ANIMALS) break;
      const herd = nearbyHerds[hIdx];
      const count = herd.animals.length;
      for (let aIdx = 0; aIdx < count; aIdx++) {
        if (this._activeList.length >= MAX_HYDRATED_ANIMALS) break;
        const rec = herd.animals[aIdx];
        if (rec.dead && rec.harvested) continue;
        if (this.entities.has(rec.id)) continue;
        this._spawnAnimalEntity(herd, rec, aIdx, count);
      }
    }
  }

  /**
   * Ensures freshly assembled contract cattle hydrate immediately around the player.
   */
  forceHydrateHerd(herdId) {
    const herd = this.herdSim.getHerdById(herdId);
    if (!herd) return;
    for (let i = 0; i < herd.animals.length; i++) {
      if (this._activeList.length >= MAX_HYDRATED_ANIMALS) break;
      const rec = herd.animals[i];
      if (!rec.dead && !this.entities.has(rec.id)) {
        this._spawnAnimalEntity(herd, rec, i, herd.animals.length);
      }
    }
  }

  // =========================================================================
  // CONTAGIOUS FEAR, GUNSHOTS & DROVER'S WHOOP TRIGGERS
  // =========================================================================

  notifyGunshot(origin, intensity = 1.0) {
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead || ent.state === 'tripped') continue;
      const dx = ent.x - origin.x;
      const dz = ent.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 95) continue;

      const falloff = clamp(1 - dist / 95, 0.12, 1.0);
      const rec = ent.record;
      const addFear = falloff * intensity * (0.28 + rec.skittishness * 0.78);
      ent.fear = clamp(ent.fear + addFear, 0, 1);

      if (dist > 0.1) {
        ent.fleeDirX = dx / dist;
        ent.fleeDirZ = dz / dist;
      }

      // Ornery bulls/buffalo near gunfire can get mad instead of just fleeing!
      if (rec.aggression > 0.62 && dist < 34) {
        ent.anger = clamp(ent.anger + falloff * 0.55 * rec.aggression, 0, 1);
      }

      if (ent.fear >= 0.76) {
        ent.state = 'stampede';
        ent.boltTimer = Math.max(ent.boltTimer, 6.0 + rec.skittishness * 6.0);
      } else if (ent.fear >= 0.44 && (rec.skittishness >= 0.58 || rec.boldness >= 0.68)) {
        ent.state = 'bolt';
        ent.boltTimer = Math.max(ent.boltTimer, 4.5 + rec.skittishness * 4.0);
      } else if (ent.fear >= 0.25 && ent.state === 'graze') {
        ent.state = 'alert';
      }
    }
  }

  /**
   * Mounted `[G]` Drover's Whoop / Call:
   * Moves nearby cattle forward along the caller's riding direction and calms loose strays,
   * while alerting/spooking wild horses.
   */
  notifyDroverWhoop(origin, dirX, dirZ) {
    let movedCattle = 0;
    let spookedHorses = 0;
    const len = Math.hypot(dirX, dirZ) || 1;
    const nx = dirX / len;
    const nz = dirZ / len;

    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead || ent.state === 'tripped') continue;
      const dx = ent.x - origin.x;
      const dz = ent.z - origin.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 48) continue;

      if (ent.isHorse) {
        ent.fear = clamp(ent.fear + 0.34 * (0.5 + ent.record.skittishness), 0, 1);
        if (ent.fear > 0.58) {
          ent.state = 'bolt';
          ent.boltTimer = 5.5;
          if (dist > 0.1) {
            ent.fleeDirX = dx / dist;
            ent.fleeDirZ = dz / dist;
          }
        }
        spookedHorses++;
      } else if (ent.record.species === ANIMAL_SPECIES.LONGHORN) {
        // Gentle drover push: gets grazing cattle moving forward and settles mild strays!
        if (ent.state === 'graze' || ent.state === 'alert' || ent.state === 'herd') {
          ent.state = 'herd';
          ent.grazingAmt = 0;
          ent.vx += nx * 2.6;
          ent.vz += nz * 2.6;
          ent.stray = false;
          movedCattle++;
        } else if (ent.state === 'bolt' && ent.fear < 0.72) {
          ent.fear = Math.max(0, ent.fear - 0.18);
          movedCattle++;
        }
      } else if (ent.record.species === ANIMAL_SPECIES.BUFFALO && dist < 32) {
        ent.fear = clamp(ent.fear + 0.25 * ent.record.skittishness, 0, 1);
        if (ent.state === 'graze') ent.state = 'alert';
      }
    }
    return { movedCattle, spookedHorses };
  }

  // =========================================================================
  // HEMP LARIAT / LASSO (`[L]` THROW/RELEASE, `[K]` HARD YANK)
  // =========================================================================

  _getAnimalNeckWorldPos(ent, out) {
    if (ent.isHorse) {
      return ent.rig.getBridleAnchorWorldPosition(out);
    }
    return ent.rig.getNeckAnchorWorldPosition(out);
  }

  releaseLasso() {
    if (this.ropedEntity) {
      const prev = this.ropedEntity;
      if (prev.state === 'roped') prev.state = 'alert';
      this.ropedEntity = null;
    }
    this.lassoRope.mesh.visible = false;
  }

  toggleLasso(playerPos, lookDir, survivalState) {
    if (this.ropedEntity) {
      const label = describeAnimal(this.ropedEntity.record);
      this.releaseLasso();
      this.onToast?.(`Released lariat from ${label}.`, 'info');
      return { action: 'released' };
    }

    if (survivalState && !survivalState.hasItem('lasso')) {
      this.onToast?.('Buy a Hemp Lariat (Lasso) at the Outfitter/Provisions first ($10).', 'warn');
      return { action: 'no_lasso' };
    }

    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead) continue;
      // Lasso works on Longhorn Cattle AND Wild Horses (not massive 2,000lb Plains Buffalo!)
      if (ent.record.species === ANIMAL_SPECIES.BUFFALO) continue;
      const dx = ent.x - playerPos.x;
      const dz = ent.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 14.5 || dist < 1.2) continue;
      const dot = (dx * lookDir.x + dz * lookDir.z) / dist;
      if (dot < 0.45) continue;
      const score = dist * (1.35 - dot);
      if (score < bestScore) {
        bestScore = score;
        best = ent;
      }
    }

    if (!best) {
      this.onToast?.('Aim at a Longhorn cow or Wild Horse within 14m to throw your lariat.', 'info');
      return { action: 'miss' };
    }

    this.ropedEntity = best;
    best.stray = false;
    if (best.state !== 'tripped') {
      best.state = 'roped';
    }
    // Slight initial startle on catch
    best.fear = clamp(best.fear + 0.14 * best.record.skittishness, 0, 1);

    // Witnessed cattle rustling if roping another ranch's branded cattle!
    if (best.record.brand && best.record.brand !== 'player') {
      this.npcHydrator?.reportCrime?.({
        crime: 'theft',
        pos: { x: best.x, y: best.y + 1.0, z: best.z },
        playerPos,
        stolenLabel: `${BRAND_LABELS[best.record.brand] || 'Ranch'} Longhorn`
      });
    }

    const desc = describeAnimal(best.record);
    this.onToast?.(
      best.isHorse
        ? `Roped ${desc}! Lead gently to calm, [K] yank to tire, or approach & press [T] to break in.`
        : `Roped ${desc}! Lead gently (near fire/pen to brand), or press [K] to hard-yank/trip!`,
      'info'
    );
    return { action: 'caught', entity: best };
  }

  /**
   * `[K]` Hard Lasso Yank:
   * - On charging or fleeing cattle -> trips & subdues the animal (`state = 'tripped'`)!
   * - On normal calm cattle or wild horses -> slightly angers them (`anger += ...`) while tiring wild horses.
   */
  yankLasso() {
    if (!this.ropedEntity || this.ropedEntity.record.dead) {
      this.onToast?.('No animal on your lariat to yank.', 'info');
      return { ok: false };
    }
    if (this._lassoYankCooldown > 0) return { ok: false };
    this._lassoYankCooldown = 1.4;

    const ent = this.ropedEntity;
    const rec = ent.record;
    const wasChargingOrFleeing =
      ent.state === 'charge' || ent.state === 'bolt' || ent.state === 'stampede' || ent.speed > 4.2 || ent.fear > 0.55;

    if (!ent.isHorse && (wasChargingOrFleeing || rec.aggression >= 0.62)) {
      // Skilled hard yank trips and subdues charging/running cattle!
      const tripChance = clamp(0.86 - (rec.scale - 0.9) * 0.25, 0.55, 0.92);
      if (Math.random() < tripChance) {
        ent.state = 'tripped';
        ent.tripTimer = 9.0;
        ent.speed = 0;
        ent.vx = 0;
        ent.vz = 0;
        ent.fear = Math.max(0, ent.fear * 0.45);
        ent.anger = Math.max(0, ent.anger * 0.55);
        this.onToast?.(`Hard yank! Tripped and subdued ${describeAnimal(rec)} for ~9s!`, 'success');
        return { ok: true, tripped: true };
      } else {
        ent.anger = clamp(ent.anger + 0.32, 0, 1);
        this.onToast?.(`The big ${rec.gender} dug its hooves in and fought the yank!`, 'warn');
        return { ok: true, tripped: false };
      }
    }

    if (ent.isHorse) {
      ent.anger = clamp(ent.anger + 0.24, 0, 1);
      ent.fear = clamp(ent.fear + 0.16, 0, 1);
      ent.buckingAmt = 0.85;
      ent.tameTiredness = clamp(ent.tameTiredness + 0.28, 0, 1);
      this.onToast?.(
        `Hard yank startled the ${rec.breedLabel || 'Mustang'} (agitated, but tiring — spirit ${Math.round((1 - ent.tameTiredness) * 100)}%).`,
        'warn'
      );
      return { ok: true, angered: true };
    }

    // Normal calm cattle get slightly angered by a rough yank!
    ent.anger = clamp(ent.anger + 0.36, 0, 1);
    ent.fear = clamp(ent.fear + 0.12, 0, 1);
    if (ent.anger >= 0.72) {
      this.releaseLasso();
      ent.state = 'charge';
      ent.chargeTimer = 4.5;
      this.onToast?.(`Your rough yank riled up the ${rec.gender} — it broke loose and is CHARGING!`, 'danger');
      return { ok: true, charged: true };
    }
    this.onToast?.(`Rough yank angered the ${rec.coatLabel || 'Longhorn'} slightly — gentle leading keeps cattle calm.`, 'warn');
    return { ok: true, angered: true };
  }

  // =========================================================================
  // BRANDING WILD LONGHORN CATTLE
  // =========================================================================

  _isNearHeatSource(x, z) {
    if (this.herdSim.getNearbyStockyard(x, z)) return true;
    const fires = this.campfireProvider ? this.campfireProvider() : [];
    for (let i = 0; i < fires.length; i++) {
      if (Math.hypot(x - fires[i].x, z - fires[i].z) <= 14) return true;
    }
    return false;
  }

  brandNearbyCattle(playerPos, survivalState) {
    if (!survivalState || !survivalState.hasItem('branding_iron')) {
      this.onToast?.('You need a Ranch Branding Iron ($12 at Provisions) to brand cattle.', 'warn');
      return { ok: false };
    }

    // Prefer roped cattle, else nearest tripped or calm unbranded Longhorn within 5.5m
    let target = null;
    if (this.ropedEntity && !this.ropedEntity.isHorse && this.ropedEntity.record.species === ANIMAL_SPECIES.LONGHORN) {
      target = this.ropedEntity;
    } else {
      let bestDist = 5.6;
      for (let i = 0; i < this._activeList.length; i++) {
        const ent = this._activeList[i];
        if (ent.record.dead || ent.record.species !== ANIMAL_SPECIES.LONGHORN) continue;
        if (ent.record.brand === 'player') continue;
        const d = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);
        if (d < bestDist) {
          bestDist = d;
          target = ent;
        }
      }
    }

    if (!target) {
      this.onToast?.('Lasso or get within 5m of an unbranded Wild Longhorn to brand it.', 'info');
      return { ok: false };
    }
    if (target.record.brand === 'player') {
      this.onToast?.('This Longhorn already carries your ★ brand.', 'info');
      return { ok: false };
    }
    if (target.record.brand && target.record.brand !== 'player') {
      this.onToast?.(`Already branded by ${BRAND_LABELS[target.record.brand] || target.record.brand} — re-branding ranch stock is rustling!`, 'warn');
      return { ok: false };
    }
    if (!this._isNearHeatSource(playerPos.x, playerPos.z)) {
      this.onToast?.('Lead the roped cow near a campfire or ranch stockyard pen to heat your branding iron!', 'warn');
      return { ok: false };
    }

    const oldHerdId = target.herdId;
    this.herdSim.transferAnimalToPlayerHerd(target.record, oldHerdId, target.x, target.z);
    target.herdId = 'player_herd';
    target.herd = this.herdSim.getPlayerHerd();
    target.rig.setBrandVisible?.(true);
    target.fear = Math.max(0, target.fear * 0.5);
    target.state = 'herd';
    if (this.ropedEntity === target) this.releaseLasso();

    survivalState.droverPrestige = Math.min(100, (survivalState.droverPrestige || 10) + 3);
    const count = this.herdSim.getPlayerHerdCount();
    this.onToast?.(`Branded ${target.record.coatLabel} ${target.record.gender}! Your herd now has ${count} head.`, 'success');
    return { ok: true, count };
  }

  // =========================================================================
  // WILD HORSE BREAK-IN TAMING
  // =========================================================================

  tryStartWildHorseTame(playerPos) {
    if (this.breakIn) return { ok: false, active: true };

    let target = null;
    if (this.ropedEntity && this.ropedEntity.isHorse && !this.ropedEntity.record.dead) {
      const d = Math.hypot(this.ropedEntity.x - playerPos.x, this.ropedEntity.z - playerPos.z);
      if (d <= 5.2) target = this.ropedEntity;
    }
    if (!target) {
      let bestD = 4.2;
      for (let i = 0; i < this._activeList.length; i++) {
        const ent = this._activeList[i];
        if (!ent.isHorse || ent.record.dead) continue;
        const d = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);
        if (d < bestD) {
          bestD = d;
          target = ent;
        }
      }
    }
    if (!target) return { ok: false };

    const rec = target.record;
    const spirit = clamp((rec.spirit || 0.5) - target.tameTiredness * 0.35 - (this.ropedEntity === target ? 0.15 : 0), 0.20, 0.92);
    this.breakIn = {
      entity: target,
      hits: 0,
      hitsNeeded: 3,
      cursor: 0.15,
      dir: 1,
      speed: 0.72 + spirit * 0.65,
      zoneCenter: 0.5,
      zoneHalfWidth: clamp(0.18 - spirit * 0.06, 0.10, 0.20),
      timer: 0,
      maxTime: 10.0,
      failStrikes: 0,
      horseLabel: `${rec.horseTraits?.name || 'Mustang'} (${rec.breedLabel || 'Mustang'})`
    };
    target.speed = 0;
    target.buckingAmt = 0.95;
    this.onToast?.(`Breaking in ${this.breakIn.horseLabel}! Tap [SPACE] inside the green balance bar (3 times)!`, 'info');
    return { ok: true, breakIn: this.breakIn };
  }

  handleBreakInSpace() {
    if (!this.breakIn) return false;
    const bi = this.breakIn;
    const inZone = Math.abs(bi.cursor - bi.zoneCenter) <= bi.zoneHalfWidth;
    if (inZone) {
      bi.hits++;
      // Shift sweet spot slightly for next rhythm check
      bi.zoneCenter = 0.28 + Math.random() * 0.44;
      bi.speed *= 1.08;
      if (bi.hits >= bi.hitsNeeded) {
        this._completeWildHorseTame(true);
      } else {
        this.onToast?.(`Steady seat! (${bi.hits}/${bi.hitsNeeded})`, 'success');
      }
    } else {
      bi.failStrikes++;
      if (bi.failStrikes >= 2) {
        this._completeWildHorseTame(false);
      } else {
        this.onToast?.('Almost bucked off — wait for the green zone!', 'warn');
      }
    }
    return true;
  }

  _completeWildHorseTame(success) {
    const bi = this.breakIn;
    this.breakIn = null;
    if (!bi || !bi.entity) return;
    const ent = bi.entity;
    const rec = ent.record;
    ent.buckingAmt = 0;

    if (success) {
      const pos = new THREE.Vector3(ent.x, ent.y, ent.z);
      const yaw = ent.yaw;
      const traits = {
        ...rec.horseTraits,
        saddleStyle: 'western_stock',
        bridleStyle: 'leather_reins',
        isOwned: true,
        ownerId: 'player'
      };
      this.releaseLasso();
      this.herdSim.removeAnimalFromHerd(ent.herdId, rec.id);
      this._despawnAnimalEntity(ent);

      if (this.stableSystem && typeof this.stableSystem.spawnTamedWildHorse === 'function') {
        this.stableSystem.spawnTamedWildHorse(traits, { x: pos.x, z: pos.z, yaw });
      }
      if (this.survivalState) {
        this.survivalState.wildHorsesTamed = (this.survivalState.wildHorsesTamed || 0) + 1;
        this.survivalState.droverPrestige = Math.min(100, (this.survivalState.droverPrestige || 10) + 8);
      }
      this.onToast?.(`Tamed Wild ${rec.breedLabel} "${traits.name}"! It is now yours to ride & lead!`, 'success');
    } else {
      this.releaseLasso();
      ent.state = 'bolt';
      ent.fear = 1.0;
      ent.boltTimer = 11.0;
      this.onTramplePlayer?.(10, `Thrown by wild ${rec.breedLabel || 'Mustang'}!`);
      this.onToast?.(`Bucked off by the wild ${rec.breedLabel || 'Mustang'}! (-10 HP)`, 'danger');
    }
  }

  // =========================================================================
  // BALLISTICS, HARVESTING & RETICLE / INTERACTION QUERIES
  // =========================================================================

  raycastAnimals(raycaster, baseDamage = 35, maxDist = 180) {
    let bestHit = null;
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead) continue;
      if (ent.isHorse) {
        const hit = ent.rig.raycastHitboxes(raycaster, baseDamage);
        if (hit && hit.distance <= maxDist && (!bestHit || hit.distance < bestHit.distance)) {
          bestHit = { entity: ent, impact: hit, distance: hit.distance, point: hit.point };
        }
      } else {
        const meshes = ent.rig.getHitboxMeshes();
        if (!meshes || meshes.length === 0) continue;
        for (let m = 0; m < meshes.length; m++) meshes[m].updateWorldMatrix(true, false);
        const hits = raycaster.intersectObjects(meshes, false);
        if (hits.length > 0 && hits[0].distance <= maxDist) {
          const h = hits[0];
          if (!bestHit || h.distance < bestHit.distance) {
            const zInfo = h.object.userData.hitboxZone || { zoneId: 'body', label: 'Body', damageMult: 1.0, fatalChance: 0.1 };
            const damage = Math.round(baseDamage * zInfo.damageMult);
            const isFatal = (Math.random() < zInfo.fatalChance) || damage >= ent.record.hp;
            bestHit = {
              entity: ent,
              distance: h.distance,
              point: h.point.clone(),
              impact: {
                zone: zInfo.zoneId,
                label: zInfo.label,
                damage,
                isFatal
              }
            };
          }
        }
      }
    }
    return bestHit;
  }

  applyAnimalBallisticHit(hitInfo, shooterPos) {
    if (!hitInfo || !hitInfo.entity) return null;
    const ent = hitInfo.entity;
    const rec = ent.record;
    if (rec.dead) return null;

    rec.hp = Math.max(0, rec.hp - (hitInfo.impact?.damage || 30));
    const killed = rec.hp <= 0 || hitInfo.impact?.isFatal;

    // Witnessed ranch cattle killing -> crime!
    if (rec.brand && rec.brand !== 'player') {
      this.npcHydrator?.reportCrime?.({
        crime: 'theft',
        pos: { x: ent.x, y: ent.y + 1.0, z: ent.z },
        playerPos: shooterPos,
        stolenLabel: `${BRAND_LABELS[rec.brand] || 'Ranch'} Cattle`
      });
    }

    if (killed) {
      rec.hp = 0;
      rec.dead = true;
      rec.deathTime = performance.now() * 0.001;
      ent.state = 'dead';
      ent.speed = 0;
      ent.vx = 0;
      ent.vz = 0;
      if (this.ropedEntity === ent) this.releaseLasso();
      this.onToast?.(`Downed ${describeAnimal(rec)} (${hitInfo.impact?.label || 'Vital Hit'}). Press [E] close by to harvest.`, 'info');
    } else {
      ent.fear = 1.0;
      if (rec.aggression > 0.58 && !ent.isHorse) {
        ent.state = 'charge';
        ent.chargeTimer = 5.5;
        ent.anger = 1.0;
        this.onToast?.(`Wounded ${rec.species === ANIMAL_SPECIES.BUFFALO ? 'Buffalo' : 'Longhorn'} is CHARGING!`, 'danger');
      } else {
        ent.state = 'stampede';
        ent.boltTimer = 9.0;
      }
    }
    return { killed, entity: ent };
  }

  getActiveCarcasses(out = []) {
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (!ent.record?.dead) continue;
      out.push({
        id: `animal_${ent.id}`,
        x: ent.x,
        y: ent.y,
        z: ent.z,
        deathTime: ent.record.deathTime || 0,
        kind: ent.record.species || 'animal'
      });
    }
    return out;
  }

  getNearestInteractableAnimal(playerPos, maxDist = 4.6) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      const d = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);
      if (d > bestD) continue;
      if (ent.record.dead && !ent.record.harvested && !ent.isHorse) {
        bestD = d;
        best = { kind: 'harvest_animal', entity: ent, dist: d, label: `[E] Skin & Butcher ${ent.record.species === ANIMAL_SPECIES.BUFFALO ? 'Plains Buffalo' : 'Longhorn'}` };
      } else if (!ent.record.dead && ent.isHorse && !this.breakIn) {
        bestD = d;
        best = { kind: 'tame_wild_horse', entity: ent, dist: d, label: `[T] Break In ${describeAnimal(ent.record)}` };
      } else if (!ent.record.dead && ent.record.species === ANIMAL_SPECIES.LONGHORN && !ent.record.brand && this.survivalState?.hasItem('branding_iron')) {
        bestD = d;
        best = { kind: 'brand_cattle', entity: ent, dist: d, label: `[E] Brand ${ent.record.coatLabel} ${ent.record.gender}` };
      }
    }
    return best;
  }

  harvestDeadAnimal(ent, survivalState) {
    if (!ent || !ent.record.dead || ent.record.harvested || !survivalState) return false;
    const isBuff = ent.record.species === ANIMAL_SPECIES.BUFFALO;
    const peltId = isBuff ? 'buffalo_pelt' : 'cattle_hide';
    const meatQty = isBuff ? 2 : 1;

    const addedMeat = survivalState.addItem('raw_steak', meatQty);
    const addedPelt = survivalState.addItem(peltId, 1);
    if (!addedMeat && !addedPelt) {
      this.onToast?.('Pack & saddlebags are full! Free up room before harvesting.', 'warn');
      return false;
    }
    ent.record.harvested = true;
    this.onToast?.(
      `Harvested ${addedMeat ? `${meatQty}x Raw Steak` : ''}${addedMeat && addedPelt ? ' + ' : ''}${addedPelt ? (isBuff ? 'Buffalo Pelt ($22)' : 'Cattle Hide ($14)') : ''}!`,
      'success'
    );
    return true;
  }

  /**
   * 45m look-at target scan so mounted Trail Bosses can look directly at a stray Longhorn
   * and press [Z] -> [1] to dispatch a cowboy right after THAT stray!
   */
  getReticleAnimalTarget(camPos, camDir, maxDist = 46) {
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead) continue;
      const dx = ent.x - camPos.x;
      const dy = (ent.y + 1.1) - camPos.y;
      const dz = ent.z - camPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 1.5) continue;
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / dist;
      if (dot < 0.94) continue;
      const score = (1 - dot) * dist;
      if (score < bestScore) {
        bestScore = score;
        best = ent;
      }
    }
    if (!best) return null;
    return {
      kind: 'animal',
      entity: best,
      animalId: best.id,
      isStray: best.stray || best.state === 'bolt' || best.state === 'stampede',
      title: best.stray ? `Stray ${best.record.coatLabel || 'Longhorn'}` : describeAnimal(best.record),
      subtitle: `${getTemperamentTag(best.record)} · ${best.state === 'stampede' ? 'Stampeding!' : best.stray ? 'Breaking Off' : 'In Herd'}`
    };
  }

  getActiveStrays(herdId = 'player_herd') {
    const out = [];
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead) continue;
      if (herdId && ent.herdId !== herdId) continue;
      if (ent.stray || ent.state === 'bolt' || ent.state === 'stampede') out.push(ent);
    }
    return out;
  }

  getHydratedPlayerCattleNear(x, z, radius = 95) {
    let count = 0;
    for (let i = 0; i < this._activeList.length; i++) {
      const ent = this._activeList[i];
      if (ent.record.dead || ent.herdId !== 'player_herd') continue;
      if (Math.hypot(ent.x - x, ent.z - z) <= radius) count++;
    }
    return count;
  }

  getAnimalEntityById(animalId) {
    return this.entities.get(animalId) || null;
  }

  // =========================================================================
  // MAIN FRAME UPDATE (STEERING, CONTAGION, LASSO, BREAK-IN, LOD)
  // =========================================================================

  update(dt, { playerPos, playerSpeed = 0, playerHeadingYaw = 0, playerIsMounted = false, playerHandPos = null, cowboyRiders = [] } = {}) {
    const cDt = Math.min(dt, 0.05);
    if (this._lassoYankCooldown > 0) this._lassoYankCooldown = Math.max(0, this._lassoYankCooldown - cDt);
    if (this._trampleCooldown > 0) this._trampleCooldown = Math.max(0, this._trampleCooldown - cDt);

    this._syncHydrationWindow(playerPos);
    this._updateDustPool(cDt);

    // Update Wild Horse Break-In balance bar if active
    if (this.breakIn) {
      const bi = this.breakIn;
      bi.timer += cDt;
      bi.cursor += bi.dir * bi.speed * cDt;
      if (bi.cursor >= 0.96) { bi.cursor = 0.96; bi.dir = -1; }
      else if (bi.cursor <= 0.04) { bi.cursor = 0.04; bi.dir = 1; }
      const d = Math.hypot(bi.entity.x - playerPos.x, bi.entity.z - playerPos.z);
      if (bi.timer >= bi.maxTime || d > 8.5) {
        this._completeWildHorseTame(false);
      }
    }

    // Evaluate Trail Boss & hired cowboy workload / toughness complaints (~2 Hz)
    this._workloadAccum += cDt;
    if (this._workloadAccum >= 0.5) {
      const wDt = this._workloadAccum;
      this._workloadAccum = 0;
      const pCount = this.herdSim.getPlayerHerdCount();
      if (pCount > 0 || this.herdSim.hiredCowboyIds.length > 0) {
        const res = this.herdSim.evaluateCrewWorkload(this.survivalState, pCount, wDt, playerPos.x, playerPos.z);
        this.lastWorkloadInfo = res;
        if (res.complaint) {
          this.onToast?.(res.complaint.text, res.complaint.quit ? 'danger' : 'warn');
        }
      }
    }

    const n = this._activeList.length;

    // 1. Contagious Fear Propagation Pass (bolt/stampede radiates fear to nearby neighbors scaled by skittishness!)
    for (let i = 0; i < n; i++) {
      const a = this._activeList[i];
      if (a.record.dead || a.state === 'tripped') continue;
      if (a.state !== 'bolt' && a.state !== 'stampede') continue;
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const b = this._activeList[j];
        if (b.record.dead || b.state === 'tripped' || b.state === 'roped') continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const dSq = dx * dx + dz * dz;
        if (dSq > 17 * 17) continue;
        const prox = 1 - Math.sqrt(dSq) / 17;
        const gain = (0.16 + b.record.skittishness * 0.54) * prox * cDt;
        b.fear = clamp(b.fear + gain, 0, 1);
        // Blend runaway vector from panicking neighbor
        b.fleeDirX = b.fleeDirX * 0.92 + a.fleeDirX * 0.08;
        b.fleeDirZ = b.fleeDirZ * 0.92 + a.fleeDirZ * 0.08;
        if (b.fear >= 0.78 && b.state !== 'stampede') {
          b.state = 'stampede';
          b.boltTimer = Math.max(b.boltTimer, 5.5 + b.record.skittishness * 5.0);
        } else if (b.fear >= 0.50 && b.record.skittishness >= 0.55 && b.state !== 'bolt' && b.state !== 'stampede') {
          b.state = 'bolt';
          b.stray = true;
          b.boltTimer = Math.max(b.boltTimer, 4.0 + b.record.skittishness * 3.5);
        }
      }
    }

    // Track player herd live centroid so macro herd stays synced with driven cattle!
    let pSumX = 0;
    let pSumZ = 0;
    let pLive = 0;

    // 2. Per-Animal Steering, Boids-Lite Pressure, Gradual Turning & 3-Tier LOD Animation
    for (let i = 0; i < n; i++) {
      const ent = this._activeList[i];
      const rec = ent.record;
      const herd = ent.herd;
      const distToPlayer = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);

      if (rec.dead) {
        if (!ent.isHorse) {
          ent.rig.update(cDt, { speed: 0, state: 'dead' });
        }
        continue;
      }

      // Tripped / subdued timer (from hard lasso yank!)
      if (ent.state === 'tripped') {
        ent.tripTimer -= cDt;
        ent.speed = 0;
        if (ent.tripTimer <= 0) {
          ent.state = this.ropedEntity === ent ? 'roped' : 'alert';
        }
        if (!ent.isHorse) ent.rig.update(cDt, { speed: 0, state: 'tripped' });
        continue;
      }

      // Natural fear/anger decay when calm
      ent.fear = Math.max(0, ent.fear - (ent.state === 'roped' ? 0.14 : 0.065) * cDt);
      ent.anger = Math.max(0, ent.anger - 0.05 * cDt);
      if (ent.buckingAmt > 0 && !(this.breakIn && this.breakIn.entity === ent)) {
        ent.buckingAmt = Math.max(0, ent.buckingAmt - cDt * 1.1);
      }

      // Close fast-moving player spooks skittish wild animals (or riles ornery bulls!)
      const pDx = ent.x - playerPos.x;
      const pDz = ent.z - playerPos.z;
      const pDist = Math.max(0.01, distToPlayer);
      if (pDist < 18 && ent !== this.ropedEntity && !(this.breakIn && this.breakIn.entity === ent)) {
        const rushFactor = playerSpeed > 8.2 ? 1.5 : playerSpeed > 4.2 ? 0.65 : 0.15;
        if (ent.isHorse && pDist < 16 && rushFactor > 0.4) {
          ent.fear = clamp(ent.fear + (1 - pDist / 16) * rushFactor * (0.32 + rec.skittishness * 0.55) * cDt, 0, 1);
          ent.fleeDirX = pDx / pDist;
          ent.fleeDirZ = pDz / pDist;
        } else if (rec.species === ANIMAL_SPECIES.BUFFALO && pDist < 15) {
          if (rec.aggression >= 0.62 && pDist < 11) {
            ent.anger = clamp(ent.anger + (1 - pDist / 11) * 0.52 * cDt, 0, 1);
          } else if (rushFactor > 0.6) {
            ent.fear = clamp(ent.fear + (1 - pDist / 15) * rushFactor * rec.skittishness * 0.5 * cDt, 0, 1);
            ent.fleeDirX = pDx / pDist;
            ent.fleeDirZ = pDz / pDist;
          }
        } else if (rec.species === ANIMAL_SPECIES.LONGHORN && !herd.isPlayerHerd && rushFactor > 1.0 && pDist < 12) {
          ent.fear = clamp(ent.fear + (1 - pDist / 12) * rec.skittishness * 0.45 * cDt, 0, 1);
          ent.fleeDirX = pDx / pDist;
          ent.fleeDirZ = pDz / pDist;
        }
      }

      // Bold breakaway rolls (single bold cattle deciding to bolt off as a stray, increased if crew overloaded!)
      if (rec.species === ANIMAL_SPECIES.LONGHORN && ent !== this.ropedEntity && ent.state !== 'charge' && ent.state !== 'stampede') {
        ent.breakawayCooldown -= cDt;
        if (ent.breakawayCooldown <= 0) {
          const overloadBoost = herd.isPlayerHerd ? (this.lastWorkloadInfo.strayRisk || 0) : 0;
          ent.breakawayCooldown = Math.max(8, 22 - overloadBoost * 11) + Math.random() * 14;
          const breakChance = (rec.boldness > 0.65 ? 0.16 : 0.04) + overloadBoost * 0.28;
          if (Math.random() < breakChance && !(herd.isPlayerHerd && this.herdSim.crewOrder === CREW_ORDER.HOLD && overloadBoost < 0.2)) {
            ent.state = 'bolt';
            ent.stray = true;
            ent.boltTimer = 5.5 + rec.boldness * 4.5;
            const ang = Math.random() * Math.PI * 2;
            ent.fleeDirX = Math.cos(ang);
            ent.fleeDirZ = Math.sin(ang);
          }
        }
      }

      // Check charge transition for ornery bulls / buffalo
      if (!ent.isHorse && ent !== this.ropedEntity && ent.anger >= 0.72 && pDist < 24 && ent.state !== 'charge') {
        ent.state = 'charge';
        ent.chargeTimer = 4.6;
      }

      // Compute desired velocity (desX, desZ) based on state
      let desX = 0;
      let desZ = 0;
      let targetSpeed = 0;
      let maxTurnRate = 2.1; // Smooth gradual turning!

      if (this.breakIn && this.breakIn.entity === ent) {
        ent.buckingAmt = 0.95;
        targetSpeed = 0;
      } else if (ent === this.ropedEntity) {
        // Gentle leading on Hemp Lariat!
        const ropeDx = playerPos.x - ent.x;
        const ropeDz = playerPos.z - ent.z;
        const ropeDist = Math.hypot(ropeDx, ropeDz);
        if (ropeDist > 16.5) {
          this.releaseLasso();
          this.onToast?.('Your lariat slipped loose!', 'warn');
        } else if (ropeDist > 3.8) {
          desX = ropeDx / ropeDist;
          desZ = ropeDz / ropeDist;
          targetSpeed = clamp((ropeDist - 3.4) * 1.9, 1.4, 7.6);
          maxTurnRate = 2.8;
        }
      } else if (ent.state === 'charge') {
        ent.chargeTimer -= cDt;
        if (ent.chargeTimer <= 0 || pDist > 36) {
          ent.state = 'alert';
          ent.anger *= 0.45;
        } else {
          desX = -pDx / pDist;
          desZ = -pDz / pDist;
          targetSpeed = rec.species === ANIMAL_SPECIES.BUFFALO ? 9.2 : 8.4;
          maxTurnRate = 2.2;
          if (pDist < 1.95 && this._trampleCooldown <= 0) {
            this._trampleCooldown = 1.8;
            const dmg = rec.species === ANIMAL_SPECIES.BUFFALO ? 22 : 14;
            this.onTramplePlayer?.(dmg, `Gored by charging ${rec.species === ANIMAL_SPECIES.BUFFALO ? 'Buffalo Bull' : 'Longhorn Bull'}!`);
            ent.chargeTimer = 0;
            ent.state = 'alert';
          }
        }
      } else if (ent.state === 'stampede' || ent.state === 'bolt') {
        ent.boltTimer -= cDt;
        const fl = Math.hypot(ent.fleeDirX, ent.fleeDirZ) || 1;
        desX = ent.fleeDirX / fl;
        desZ = ent.fleeDirZ / fl;
        targetSpeed = ent.isHorse ? 11.4 : (ent.state === 'stampede' ? 9.6 : 7.4);
        maxTurnRate = 2.4;
        if (ent.state === 'stampede' && pDist < 1.85 && this._trampleCooldown <= 0) {
          this._trampleCooldown = 1.6;
          this.onTramplePlayer?.(16, 'Trampled in a stampede!');
        }
        if (ent.boltTimer <= 0 && ent.fear < 0.35) {
          ent.state = 'herd';
        }
      } else {
        // Calm Herd / Graze / Drive Steering (Boids-lite + Rider Pressure)
        const hx = herd.x - ent.x;
        const hz = herd.z - ent.z;
        const hDist = Math.hypot(hx, hz);

        // Cohesion toward herd anchor (gentle & gradual!)
        const holdRadius = herd.mode === 'graze' || herd.mode === 'camp' ? 14 : 11;
        if (!herd.isPlayerHerd && hDist > holdRadius) {
          desX += (hx / hDist) * 1.15;
          desZ += (hz / hDist) * 1.15;
          targetSpeed = Math.max(targetSpeed, herd.speed > 0.2 ? herd.speed * 1.12 : 1.9);
        } else if (herd.isPlayerHerd) {
          if (hDist > 16 && !ent.stray) {
            desX += (hx / hDist) * 0.85;
            desZ += (hz / hDist) * 0.85;
            targetSpeed = Math.max(targetSpeed, 2.2);
          }
          // Check if drifting far from player herd center -> mark as stray!
          if (hDist > 26) ent.stray = true;
          else if (hDist < 14) ent.stray = false;
        }

        // Alignment with moving NPC herd route direction
        if (!herd.isPlayerHerd && herd.mode === 'move' && herd.speed > 0.2) {
          desX += (herd.dirX || 0) * 0.9;
          desZ += (herd.dirZ || 0) * 0.9;
          targetSpeed = Math.max(targetSpeed, herd.speed);
        }

        // Gentle herding pressure from player (riding behind drives cattle forward; riding on flank turns them!)
        if (rec.species === ANIMAL_SPECIES.LONGHORN && pDist < 15.5) {
          const pushStrength = clamp((15.5 - pDist) / 11.5, 0, 1) * (playerIsMounted ? 1.35 : 0.85);
          if (pushStrength > 0.12 && !(herd.isPlayerHerd && this.herdSim.crewOrder === CREW_ORDER.HOLD)) {
            desX += (pDx / pDist) * pushStrength * 1.4;
            desZ += (pDz / pDist) * pushStrength * 1.4;
            targetSpeed = Math.max(targetSpeed, clamp(1.8 + playerSpeed * 0.42, 1.8, 4.8));
            ent.state = 'herd';
          }
        }

        // Gentle herding pressure from hired & NPC cowboy riders (pushing strays back in & steering flanks!)
        for (let rIdx = 0; rIdx < cowboyRiders.length; rIdx++) {
          const cr = cowboyRiders[rIdx];
          const cdx = ent.x - cr.x;
          const cdz = ent.z - cr.z;
          const cDist = Math.hypot(cdx, cdz);
          if (cDist > 0.2 && cDist < 13.5 && rec.species === ANIMAL_SPECIES.LONGHORN) {
            const pwr = clamp((13.5 - cDist) / 10.5, 0, 1);
            desX += (cdx / cDist) * pwr * 1.3;
            desZ += (cdz / cDist) * pwr * 1.3;
            if (ent.stray && cDist < 9.5) {
              ent.stray = false;
              ent.state = 'herd';
            }
            targetSpeed = Math.max(targetSpeed, 2.2 + pwr * 2.1);
          }
        }

        // Calm idle wandering when grazing
        if (targetSpeed < 0.25) {
          ent.wanderTimer -= cDt;
          if (ent.wanderTimer <= 0) {
            ent.wanderTimer = 3.5 + Math.random() * 6.5;
            ent.wanderAngle += (Math.random() - 0.5) * 1.8;
            ent.state = Math.random() < 0.65 ? 'graze' : 'herd';
          }
          if (ent.state === 'herd') {
            desX += Math.cos(ent.wanderAngle) * 0.45;
            desZ += Math.sin(ent.wanderAngle) * 0.45;
            targetSpeed = 0.85;
          }
        }
      }

      // Neighbor separation (keeps cattle/horses from overlapping!)
      for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const other = this._activeList[j];
        if (other.record.dead) continue;
        const sdx = ent.x - other.x;
        const sdz = ent.z - other.z;
        const dSq = sdx * sdx + sdz * sdz;
        const minSep = 2.65;
        if (dSq > 0.001 && dSq < minSep * minSep) {
          const d = Math.sqrt(dSq);
          const push = (minSep - d) / minSep;
          desX += (sdx / d) * push * 1.65;
          desZ += (sdz / d) * push * 1.65;
          if (targetSpeed < 0.5) targetSpeed = 0.7;
        }
      }

      // Smooth gradual yaw turning & velocity integration (zero snapping!)
      const desLen = Math.hypot(desX, desZ);
      if (desLen > 0.05 && targetSpeed > 0.08) {
        const targetYaw = Math.atan2(desX / desLen, desZ / desLen);
        const delta = shortestAngleDelta(ent.yaw, targetYaw);
        const maxStep = maxTurnRate * cDt;
        const applied = clamp(delta, -maxStep, maxStep);
        ent.turnVel = applied / Math.max(0.001, cDt);
        ent.yaw += applied;
        ent.speed = THREE.MathUtils.lerp(ent.speed, targetSpeed, clamp(cDt * 3.8, 0, 1));
      } else {
        ent.turnVel *= 0.82;
        ent.speed = THREE.MathUtils.lerp(ent.speed, 0, clamp(cDt * 4.5, 0, 1));
      }

      const fwdX = Math.sin(ent.yaw);
      const fwdZ = Math.cos(ent.yaw);
      ent.vx = fwdX * ent.speed;
      ent.vz = fwdZ * ent.speed;

      const nextX = ent.x + ent.vx * cDt;
      const nextZ = ent.z + ent.vz * cDt;
      if (this._isDryLand(nextX, nextZ)) {
        ent.x = nextX;
        ent.z = nextZ;
      } else {
        // Gently turn away from deep water / coastline
        ent.yaw += 1.4 * cDt;
        ent.fleeDirX = -ent.fleeDirX;
        ent.fleeDirZ = -ent.fleeDirZ;
      }
      ent.y = getTerrainHeight(ent.x, ent.z);

      // Update mesh transform
      ent.rig.group.position.set(ent.x, ent.y, ent.z);
      ent.rig.group.rotation.y = ent.yaw;

      // Kick up warm plains dust puffs when bolting / stampeding / charging!
      if (ent.speed > 5.8 && distToPlayer < 110) {
        ent.dustTimer -= cDt;
        if (ent.dustTimer <= 0) {
          ent.dustTimer = 0.24 + Math.random() * 0.16;
          this._spawnDustPuff(ent.x - fwdX * 0.7, ent.y, ent.z - fwdZ * 0.7, ent.record.scale || 1.0);
        }
      }

      // Accumulate player herd centroid
      if (herd.isPlayerHerd && !ent.stray) {
        pSumX += ent.x;
        pSumZ += ent.z;
        pLive++;
      }

      // 3-Tier Distance LOD for procedural rig skeletal animation & shadow casting
      const wantShadow = distToPlayer < 36;
      if (ent._shadowLodEnabled !== wantShadow && ent.rig?.group) {
        ent._shadowLodEnabled = wantShadow;
        ent.rig.group.traverse((obj) => {
          if (!obj.isMesh) return;
          if (obj.userData._origCastShadow === undefined) {
            obj.userData._origCastShadow = Boolean(obj.castShadow);
          }
          obj.castShadow = wantShadow && obj.userData._origCastShadow;
        });
      }
      const lodInterval = distToPlayer < 48 ? 0 : distToPlayer < 95 ? 0.05 : 0.11;
      ent.lodAccum += cDt;
      if (ent.lodAccum >= lodInterval) {
        const animDt = ent.lodAccum;
        ent.lodAccum = 0;
        const targetGraze = ent.speed < 0.25 && ent.state === 'graze' && ent.fear < 0.18 ? 1.0 : 0.0;
        ent.grazingAmt = THREE.MathUtils.lerp(ent.grazingAmt, targetGraze, clamp(animDt * 2.5, 0, 1));
        if (ent.isHorse) {
          ent.rig.update(animDt, {
            speed: ent.speed,
            turnVel: ent.turnVel,
            grounded: true,
            grazing: ent.grazingAmt,
            bucking: ent.buckingAmt
          });
        } else {
          ent.rig.update(animDt, {
            speed: ent.speed,
            turnVel: ent.turnVel,
            state: ent.state
          });
        }
      }
    }

    // Keep player's macro herd position smoothly centered on their live cattle!
    if (pLive > 0) {
      const pHerd = this.herdSim.getPlayerHerd();
      if (pHerd) {
        pHerd.x = THREE.MathUtils.lerp(pHerd.x, pSumX / pLive, clamp(cDt * 2.2, 0, 1));
        pHerd.z = THREE.MathUtils.lerp(pHerd.z, pSumZ / pLive, clamp(cDt * 2.2, 0, 1));
        pHerd.dirX = Math.sin(playerHeadingYaw);
        pHerd.dirZ = Math.cos(playerHeadingYaw);
      }
    }

    // 3. Render 3D Hemp Lariat rope when roped!
    if (this.ropedEntity && !this.ropedEntity.record.dead) {
      const start = playerHandPos
        ? this._tmpA.copy(playerHandPos)
        : this._tmpA.set(playerPos.x, playerPos.y + (playerIsMounted ? 1.65 : 1.15), playerPos.z);
      const end = this._getAnimalNeckWorldPos(this.ropedEntity, this._tmpB);
      const tensionDist = start.distanceTo(end);
      const sag = clamp(0.45 - tensionDist * 0.032, 0.04, 0.42);
      this.lassoRope.setEndpoints(start, end, sag);
    } else {
      this.lassoRope.mesh.visible = false;
    }
  }
}
