import * as THREE from 'three';
import { createCharacterRig } from '../character/characterRig.js';
import { createHorseRig } from '../character/horseRig.js';
import { describeCharacterAppearance } from '../character/characterSchema.js';
import { createWagonRig } from '../vehicles/wagonRig.js';
import { buildWeaponMesh } from '../combat/weaponModels.js';
import { buildHipHolsterGroup, buildShoulderSlingGroup } from '../combat/gearModels.js';
import { getTerrainHeight } from '../world/terrain.js';
import { generateNpcCharacterTraits, generateNpcHorseTraits } from './npcAppearance.js';
import { findSettlementPath } from './npcNavGraph.js';
import { NPC_ROLE } from './npcRegistry.js';
import { evaluateNpcSchedule, getTierLayout } from './npcSchedules.js';
import { NPC_JOB, NPC_JOB_META, REL_TYPE } from './npcSocial.js';
import { GROUP_KIND } from './npcWorldSim.js';
import { projectPointOntoRouteProgress } from './npcRoutes.js';

const MAX_ACTIVE_NPCS = 20;
const MAX_CACHED_RIGS = 28;
const MAX_ACTIVE_HORSES = 8;
const HYDRATE_SETTLEMENT_RADIUS = 148;
const HYDRATE_GROUP_RADIUS = 132;
const DEHYDRATE_RADIUS = 118;

function shortestAngleDelta(from, to) {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class NpcHydrator {
  constructor(scene, npcSim, { lighting = null, getSupportHeight = null, collidesHorizontal = null } = {}) {
    this.scene = scene;
    this.npcSim = npcSim;
    this.lighting = lighting;
    this.getSupportHeight = getSupportHeight || ((x, z) => getTerrainHeight(x, z));
    this.collidesHorizontal = collidesHorizontal || (() => false);

    // Active hydrated NPC entities: Map<npcId, entity>
    this.active = new Map();

    // Warm LRU rig cache so revisiting a street/town has 0ms mesh rebuild cost: Map<npcId, { rig, horseRig, traits, lastUsed }>
    this._rigCache = new Map();

    // Active hydrated caravan & merchant wagons: Map<groupId, { wagon, group, draftHorses, driverEnt, campfireGroup }>
    this._activeWagons = new Map();
    // Standalone trail campfires for non-wagon camped groups (cowboys, miners): Map<groupId, THREE.Group>
    this._activeCampfires = new Map();

    // Staggered spawn queue (max 1 rig built per frame for zero frame hitches!)
    this._spawnQueue = [];
    this._queuedIds = new Set();

    this._scanAccum = 0;
    this._hitboxDebug = false;
    this._talkingNpcId = -1;
    this._talkingTimer = 0;
    this._nextAmbushId = 900000;
    this._standoff = null;
    this._standoffCooldown = 0;
    this.onNpcFireShot = null;
    this.onOutlawAlert = null;
    this.onGunshotNotified = null;
    this.onStandoffStart = null;
    this.onStandoffUpdate = null;
    this.onStandoffEnd = null;

    // Reusable scratch vectors (zero per-frame GC)
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
  }

  setHitboxDebug(enabled) {
    this._hitboxDebug = Boolean(enabled);
    for (const ent of this.active.values()) {
      ent.rig.setHitboxDebugVisible(this._hitboxDebug);
      ent.horseRig?.setHitboxDebugVisible(this._hitboxDebug);
    }
    for (const rec of this._activeWagons.values()) {
      for (let i = 0; i < rec.draftHorses.length; i++) {
        rec.draftHorses[i].rig.setHitboxDebugVisible(this._hitboxDebug);
      }
    }
  }

  setTalkingNpc(npcId, duration = 9.0) {
    this._talkingNpcId = npcId;
    this._talkingTimer = duration;
  }

  getActiveCount() {
    return this.active.size;
  }

  /**
   * Finds the nearest hydrated NPC Caravan Prairie Schooner so the player can ride as passenger
   * (while NPC drives) or take the reins as driver!
   */
  queryNearbyCaravanWagon(playerPos) {
    if (!playerPos || this._activeWagons.size === 0) return null;
    let best = null;
    let bestDistSq = Infinity;
    for (const rec of this._activeWagons.values()) {
      const w = rec.wagon;
      const dx = playerPos.x - w.position.x;
      const dz = playerPos.z - w.position.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 6.8 * 6.8 || dSq >= bestDistSq) continue;
      const sinY = Math.sin(w.yaw);
      const cosY = Math.cos(w.yaw);
      const localZ = dx * sinY + dz * cosY;
      // Front box = driver seat, rear bed = passenger seat
      const zone = localZ > 0.35 ? 'driver' : 'passenger';
      best = { wagon: w, group: rec.group, zone, distSq: dSq };
      bestDistSq = dSq;
    }
    return best;
  }

  _determineNpcLoadout(id, profile, group = null) {
    const reg = this.npcSim?.registry;
    const role = reg && id < reg.poolSize ? reg.role[id] : NPC_ROLE.SETTLER;
    const combatStat = reg && id < reg.poolSize ? reg.combat[id] : 40;
    const nerveStat = reg && id < reg.poolSize ? reg.nerve[id] : 45;
    const job = profile?.job || NPC_JOB.HOMESTEADER;

    const isOutlaw = job === NPC_JOB.OUTLAW || group?.kind === GROUP_KIND.OUTLAW || role === NPC_ROLE.OUTLAW;
    const isLawOrGuard =
      job === NPC_JOB.MARSHAL ||
      job === NPC_JOB.CARAVAN_GUARD ||
      group?.kind === GROUP_KIND.MARSHAL ||
      role === NPC_ROLE.MARSHAL ||
      role === NPC_ROLE.ESCORT;
    const isFrontierArmed =
      job === NPC_JOB.COWBOY ||
      job === NPC_JOB.TEAMSTER ||
      job === NPC_JOB.TRIBAL_SCOUT ||
      job === NPC_JOB.TRIBAL_HUNTER ||
      group?.kind === GROUP_KIND.COWBOYS ||
      group?.kind === GROUP_KIND.NATIVE_PATROL ||
      group?.kind === GROUP_KIND.CARAVAN;

    // ~35-45% of hardy frontier townsfolk also carry visible firearms to defend their village!
    const isArmedLocal = combatStat >= 50 || nerveStat >= 60;
    const isArmed = isOutlaw || isLawOrGuard || isFrontierArmed || isArmedLocal;
    if (!isArmed) {
      return { isArmed: false, weaponId: null };
    }

    const pick = ((profile?.seed || id * 17) >>> 0) % 10;
    let weaponId = 'revolver_colt';
    if (job === NPC_JOB.TEAMSTER) {
      weaponId = 'coach_shotgun';
    } else if (job === NPC_JOB.CARAVAN_GUARD || job === NPC_JOB.TRIBAL_SCOUT || job === NPC_JOB.TRIBAL_HUNTER) {
      weaponId = pick < 7 ? 'carbine_rifle' : 'coach_shotgun';
    } else if (job === NPC_JOB.MARSHAL || group?.kind === GROUP_KIND.MARSHAL) {
      weaponId = pick < 6 ? 'revolver_colt' : 'carbine_rifle';
    } else if (isOutlaw) {
      weaponId = pick < 4 ? 'revolver_colt' : (pick < 8 ? 'carbine_rifle' : 'coach_shotgun');
    } else {
      weaponId = pick < 6 ? 'revolver_colt' : (pick < 8 ? 'coach_shotgun' : 'carbine_rifle');
    }

    return { isArmed: true, weaponId };
  }

  _attachNpcWeaponGear(rig, weaponId) {
    if (!rig || !weaponId) return null;
    if (rig._npcGear && rig._npcGear.weaponId === weaponId) {
      return rig._npcGear;
    }

    // Remove previous gear if this rig ever changed loadout
    if (rig._npcGear) {
      if (rig._npcGear.hipHolster) rig._npcGear.hipHolster.group.parent?.remove(rig._npcGear.hipHolster.group);
      if (rig._npcGear.shoulderSling) rig._npcGear.shoulderSling.group.parent?.remove(rig._npcGear.shoulderSling.group);
      if (rig._npcGear.handAnchor) rig._npcGear.handAnchor.parent?.remove(rig._npcGear.handAnchor);
    }

    const isSidearm = weaponId === 'revolver_colt';
    let hipHolster = null;
    let shoulderSling = null;

    if (isSidearm && rig.joints?.pelvis) {
      // Anatomical right hip is at -X on CharacterRig (+Z forward)
      hipHolster = buildHipHolsterGroup('right');
      hipHolster.group.position.set(-0.185, -0.02, 0.01);
      hipHolster.group.visible = true;
      hipHolster.revolverMesh.visible = true;
      rig.joints.pelvis.add(hipHolster.group);
    } else if (!isSidearm && rig.joints?.chest) {
      shoulderSling = buildShoulderSlingGroup();
      shoulderSling.group.position.set(0, 0.24, 0);
      shoulderSling.group.visible = true;
      shoulderSling.rifleMesh.visible = weaponId === 'carbine_rifle';
      shoulderSling.shotgunMesh.visible = weaponId === 'coach_shotgun';
      rig.joints.chest.add(shoulderSling.group);
    }

    const handAnchor = new THREE.Group();
    handAnchor.name = 'NpcHandWeaponAnchor';
    // Mount to anatomical right elbow (-X) with barrel aligned along forearm (-Y) so raising arm aims dead forward!
    const mainElbow = rig.getAnatomicalRightElbow?.() || rig.joints?.leftElbow;
    if (mainElbow) {
      handAnchor.position.set(0.0, -0.255, 0.02);
      handAnchor.rotation.set(Math.PI * 0.5, Math.PI, 0);
      mainElbow.add(handAnchor);
    }

    const handWeapon = buildWeaponMesh(weaponId);
    handWeapon.group.scale.setScalar(1.04);
    handWeapon.group.visible = false;
    handAnchor.add(handWeapon.group);

    const gear = { weaponId, isSidearm, hipHolster, shoulderSling, handAnchor, handWeapon };
    rig._npcGear = gear;
    return gear;
  }

  _syncNpcWeaponVisuals(ent) {
    const gear = ent?.weaponGear;
    if (!gear) return;
    const drawn = !ent.isDead && (ent.combatState === 'hostile' || ent.combatState === 'standoff');

    gear.handWeapon.group.visible = drawn;
    if (gear.handWeapon.flash) {
      gear.handWeapon.flash.visible = drawn && ent.muzzleFlashTimer > 0;
    }

    if (gear.hipHolster) {
      gear.hipHolster.group.visible = true;
      gear.hipHolster.revolverMesh.visible = !drawn;
    }
    if (gear.shoulderSling) {
      gear.shoulderSling.group.visible = true;
      gear.shoulderSling.rifleMesh.visible = !drawn && gear.weaponId === 'carbine_rifle';
      gear.shoulderSling.shotgunMesh.visible = !drawn && gear.weaponId === 'coach_shotgun';
    }
  }

  _needsHorseForGroup(group, memberIdx) {
    if (!group) return false;
    if (
      group.kind === GROUP_KIND.NATIVE_PATROL ||
      group.kind === GROUP_KIND.COWBOYS ||
      group.kind === GROUP_KIND.MARSHAL ||
      group.kind === GROUP_KIND.OUTLAW
    ) {
      return true;
    }
    // In a settler caravan, member 0 drives the Prairie Schooner, members 1..2 are mounted outriders, rest walk beside wagon!
    if (group.kind === GROUP_KIND.CARAVAN && memberIdx >= 1 && memberIdx <= 2) {
      return true;
    }
    return false;
  }

  _buildTrailCampfire(x, z) {
    const g = new THREE.Group();
    const y = this.getSupportHeight(x, z, 20);
    g.position.set(x, y, z);

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x5a554c, roughness: 0.95, flatShading: true });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), stoneMat);
      st.position.set(Math.cos(a) * 0.45, 0.08, Math.sin(a) * 0.45);
      g.add(st);
    }
    const logMat = new THREE.MeshStandardMaterial({ color: 0x3b2618, roughness: 0.92 });
    for (let i = 0; i < 3; i++) {
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.72, 6), logMat);
      log.position.set(0, 0.09, 0);
      log.rotation.set(Math.PI * 0.5, 0, (i * Math.PI) / 3);
      g.add(log);
    }
    const flameMat = new THREE.MeshBasicMaterial({ color: 0xff8b2b, transparent: true, opacity: 0.9 });
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.62, 6), flameMat);
    flame.position.set(0, 0.34, 0);
    g.add(flame);

    this.scene.add(g);
    return { group: g, flame };
  }

  _countActiveHorses() {
    let n = 0;
    for (const ent of this.active.values()) {
      if (ent.horseRig && ent.horseRig.group.visible) n++;
    }
    return n;
  }

  /**
   * Scans nearby settlements & roaming groups at 4 Hz to decide which integer NPC IDs
   * should be hydrated into 3D and which should dehydrate back to numeric simulation state.
   */
  _refreshDesiredRoster(playerPos, timeHours) {
    const desired = new Map(); // npcId -> descriptor
    const mw = this.npcSim.macroWorld;

    // 1. Check nearby Roaming Groups first (highest priority when you intercept a caravan/patrol/outlaws!)
    const activeGroupIds = new Set();
    for (let i = 0; i < this.npcSim.groups.length; i++) {
      const g = this.npcSim.groups[i];
      const dist = Math.hypot(playerPos.x - g.x, playerPos.z - g.z);
      if (dist > HYDRATE_GROUP_RADIUS) continue;
      activeGroupIds.add(g.id);

      // Hydrate a rolling Prairie Schooner or Buckboard WITH hitched draft horses pulling it!
      const isWagonGroup = g.kind === GROUP_KIND.CARAVAN || g.kind === GROUP_KIND.MERCHANT;
      if (isWagonGroup && !this._activeWagons.has(g.id) && this._activeWagons.size < 3) {
        const y = this.getSupportHeight(g.x, g.z, 20);
        const yaw = Math.atan2(g.dirX, g.dirZ);
        const wType = g.kind === GROUP_KIND.MERCHANT && g.cargoValue < 70 ? 'buckboard' : 'prairie_schooner';
        const wagon = createWagonRig(wType, { id: `caravan_w_${g.id}`, x: g.x, y, z: g.z, yaw });
        wagon._isNpcCaravan = true;
        wagon._caravanGroup = g;
        wagon._playerDriving = false;
        if (this.lighting) wagon.registerLights(this.lighting);
        this.scene.add(wagon.group);
        this.scene.add(wagon.harnessGroup);

        // Hitch sturdy draft horses cleanly into the wagon's harness slots!
        const draftHorses = [];
        for (let slot = 0; slot < wagon.spec.requiredHorses; slot++) {
          const hTraits = generateNpcHorseTraits(((g.id * 7919) ^ (slot * 104729) ^ 0x5c3a) >>> 0, false);
          if (wType === 'prairie_schooner') hTraits.buildPreset = 'draft';
          const hRig = createHorseRig(hTraits);
          hRig.setHitboxDebugVisible(this._hitboxDebug);
          this.scene.add(hRig.group);
          const horseRef = { rig: hRig };
          wagon.hitchHorse(horseRef);
          draftHorses.push({ slot, rig: hRig, ref: horseRef });
        }

        this._activeWagons.set(g.id, { wagon, group: g, draftHorses, driverEnt: null });
      }

      // Hydrate / dehydrate a warm 3D trail campfire OFF THE SIDE of the road whenever a nearby group camps for the night!
      if (g.mode === 'camp' && !this._activeCampfires.has(g.id)) {
        const fireX = g.campX !== undefined ? g.campX : (g.x - g.dirZ * 6.0);
        const fireZ = g.campZ !== undefined ? g.campZ : (g.z + g.dirX * 6.0);
        const cf = this._buildTrailCampfire(fireX, fireZ);
        this._activeCampfires.set(g.id, cf);
      } else if (g.mode !== 'camp' && this._activeCampfires.has(g.id)) {
        const cf = this._activeCampfires.get(g.id);
        if (cf?.group?.parent) cf.group.parent.remove(cf.group);
        this._activeCampfires.delete(g.id);
      }

      const maxMembers = Math.min(g.memberIds.length, 6);
      for (let m = 0; m < maxMembers; m++) {
        const id = g.memberIds[m];
        desired.set(id, {
          id,
          mode: 'roaming',
          group: g,
          memberIdx: m,
          priorityDist: dist - 35 // Prioritize roaming encounters over static background townfolk!
        });
      }
    }

    // Clean up hydrated caravan wagons (and their 2 hitched draft horses) when out of range or arrived at town
    for (const [gid, rec] of this._activeWagons.entries()) {
      if (!activeGroupIds.has(gid) || !this.npcSim.groups.includes(rec.group)) {
        for (let i = 0; i < rec.draftHorses.length; i++) {
          const dh = rec.draftHorses[i];
          rec.wagon.unhitchHorse(dh.ref);
          this.scene.remove(dh.rig.group);
          dh.rig.dispose();
        }
        this.scene.remove(rec.wagon.group);
        this.scene.remove(rec.wagon.harnessGroup);
        rec.wagon.dispose();
        this._activeWagons.delete(gid);
      }
    }

    // 2. Check closest Colonial Settlement or Native Village within render bubble
    let nearLoc = null;
    let nearLocDist = HYDRATE_SETTLEMENT_RADIUS;

    for (let i = 0; i < mw.settlements.length; i++) {
      const s = mw.settlements[i];
      const d = Math.hypot(playerPos.x - s.x, playerPos.z - s.z);
      if (d < nearLocDist) {
        nearLocDist = d;
        nearLoc = { ...s, isNative: false };
      }
    }
    for (let i = 0; i < mw.nativeSettlements.length; i++) {
      const ns = mw.nativeSettlements[i];
      const d = Math.hypot(playerPos.x - ns.x, playerPos.z - ns.z);
      if (d < nearLocDist) {
        nearLocDist = d;
        nearLoc = { ...ns, isNative: true };
      }
    }

    if (nearLoc) {
      const pool = this.npcSim.registry.settlementPools.get(nearLoc.id);
      if (pool && pool.length > 0) {
        const townCandidates = [];
        for (let i = 0; i < pool.length; i++) {
          const id = pool[i];
          if (desired.has(id)) continue;
          const profile = this.npcSim.social.ensureProfile(id, nearLoc);
          const sched = evaluateNpcSchedule(profile, nearLoc, timeHours);
          if (sched.retiredIndoors) continue; // Respects 1865 night curfews!

          const ent = this.active.get(id);
          const refX = ent ? ent.x : sched.target.x;
          const refZ = ent ? ent.z : sched.target.z;
          const dPlayer = Math.hypot(playerPos.x - refX, playerPos.z - refZ);
          if (dPlayer <= 102) {
            townCandidates.push({
              id,
              mode: 'settled',
              locationMeta: nearLoc,
              sched,
              priorityDist: dPlayer
            });
          }
        }
        townCandidates.sort((a, b) => a.priorityDist - b.priorityDist);
        const budget = Math.max(0, MAX_ACTIVE_NPCS - desired.size);
        for (let i = 0; i < Math.min(budget, townCandidates.length); i++) {
          desired.set(townCandidates[i].id, townCandidates[i]);
        }
      }
    }

    // 3. Dehydrate active NPCs that are no longer desired or beyond DEHYDRATE_RADIUS
    for (const [id, ent] of this.active.entries()) {
      const dist = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      if (ent.ambushOnly) {
        if (dist > DEHYDRATE_RADIUS) {
          this.scene.remove(ent.rig.group);
          ent.rig.dispose();
          this.active.delete(id);
        }
        continue;
      }
      const desc = desired.get(id);
      if (!desc || dist > DEHYDRATE_RADIUS) {
        this._dehydrateNpc(id);
      } else {
        // Update live descriptor (schedule phase or roaming group ref)
        ent.mode = desc.mode;
        ent.locationMeta = desc.locationMeta || null;
        ent.group = desc.group || null;
        ent.memberIdx = desc.memberIdx ?? 0;
        if (desc.sched) ent.sched = desc.sched;
      }
    }

    // 4. Queue newly desired NPCs (sorted closest-first; built 1 per frame!)
    this._spawnQueue.length = 0;
    this._queuedIds.clear();
    const toSpawn = [];
    for (const [id, desc] of desired.entries()) {
      if (!this.active.has(id)) {
        toSpawn.push(desc);
      }
    }
    toSpawn.sort((a, b) => a.priorityDist - b.priorityDist);
    for (let i = 0; i < toSpawn.length; i++) {
      this._spawnQueue.push(toSpawn[i]);
      this._queuedIds.add(toSpawn[i].id);
    }
  }

  _hydrateOneFromQueue() {
    if (this._spawnQueue.length === 0 || this.active.size >= MAX_ACTIVE_NPCS) return;
    const desc = this._spawnQueue.shift();
    this._queuedIds.delete(desc.id);
    if (this.active.has(desc.id)) return;

    const id = desc.id;
    const profile = this.npcSim.social.ensureProfile(id, desc.locationMeta);

    // Pull warm rig from cache if this exact NPC ID was hydrated earlier (0ms!)
    let cached = this._rigCache.get(id);
    if (!cached || cached.seed !== profile.seed) {
      if (cached) {
        this.scene.remove(cached.rig.group);
        cached.rig.dispose();
        if (cached.horseRig) {
          this.scene.remove(cached.horseRig.group);
          cached.horseRig.dispose();
        }
        this._rigCache.delete(id);
      }

      // Evict oldest inactive cached rig if over LRU limit
      if (this._rigCache.size >= MAX_CACHED_RIGS) {
        let oldestId = -1;
        let oldestTime = Infinity;
        for (const [cid, rec] of this._rigCache.entries()) {
          if (!this.active.has(cid) && rec.lastUsed < oldestTime) {
            oldestTime = rec.lastUsed;
            oldestId = cid;
          }
        }
        if (oldestId !== -1) {
          const old = this._rigCache.get(oldestId);
          this.scene.remove(old.rig.group);
          old.rig.dispose();
          if (old.horseRig) {
            this.scene.remove(old.horseRig.group);
            old.horseRig.dispose();
          }
          this._rigCache.delete(oldestId);
        }
      }

      const traits = generateNpcCharacterTraits(profile);
      const rig = createCharacterRig(traits);
      rig.setHitboxDebugVisible(this._hitboxDebug);
      this.scene.add(rig.group);

      cached = {
        seed: profile.seed,
        traits,
        description: describeCharacterAppearance(traits),
        rig,
        horseRig: null,
        lastUsed: performance.now()
      };
      this._rigCache.set(id, cached);
    }

    // Lazily attach a HorseRig if this NPC is part of a mounted roaming group (respecting horse budget!)
    const wantsHorse = desc.mode === 'roaming' && this._needsHorseForGroup(desc.group, desc.memberIdx);
    if (wantsHorse && !cached.horseRig && this._countActiveHorses() < MAX_ACTIVE_HORSES) {
      const hTraits = generateNpcHorseTraits(profile.seed, profile.isNative);
      const horseRig = createHorseRig(hTraits);
      horseRig.setHitboxDebugVisible(this._hitboxDebug);
      this.scene.add(horseRig.group);
      cached.horseRig = horseRig;
    }

    cached.rig.group.visible = true;
    cached.rig.setHitboxDebugVisible(this._hitboxDebug);
    if (cached.horseRig) {
      cached.horseRig.group.visible = wantsHorse;
      cached.horseRig.setHitboxDebugVisible(this._hitboxDebug);
    }
    cached.lastUsed = performance.now();

    // Compute initial grounded world position
    let initX = 0;
    let initZ = 0;
    let initYaw = 0;
    if (desc.mode === 'roaming' && desc.group) {
      const off = this._computeFormationOffset(desc.group, desc.memberIdx);
      initX = desc.group.x + off.x;
      initZ = desc.group.z + off.z;
      initYaw = Math.atan2(desc.group.dirX, desc.group.dirZ);
    } else if (desc.sched) {
      initX = desc.sched.target.x;
      initZ = desc.sched.target.z;
      initYaw = desc.sched.target.yaw || 0;
    }
    const initY = this.getSupportHeight(initX, initZ, 25);

    const loadout = this._determineNpcLoadout(id, profile, desc.group);
    const weaponGear = loadout.isArmed ? this._attachNpcWeaponGear(cached.rig, loadout.weaponId) : null;

    const entity = {
      id,
      profile,
      traits: cached.traits,
      description: cached.description,
      rig: cached.rig,
      horseRig: wantsHorse ? cached.horseRig : null,
      mode: desc.mode,
      locationMeta: desc.locationMeta || null,
      sched: desc.sched || null,
      group: desc.group || null,
      memberIdx: desc.memberIdx ?? 0,
      x: initX,
      y: initY,
      z: initZ,
      yaw: initYaw,
      speed: 0,
      turnVel: 0,
      gaitPhase: 0,
      strollIdx: id % 8,
      strollWaitTimer: 1.5 + (id % 5) * 0.8,
      navPath: null,
      navIdx: 0,
      navGoalX: initX,
      navGoalZ: initZ,
      stuckTimer: 0,
      conversingWithId: -1,
      activityLabel: desc.sched?.activityLabel || 'On the frontier trail',
      animAccum: 0,
      // Combat & Standoff state (Milestone 4+)
      hp: 100,
      isDead: false,
      bleeding: 0,
      combatState: 'calm', // 'calm' | 'standoff' | 'fleeing' | 'hostile'
      panicTimer: 0,
      fireCooldown: 1.4 + (id % 4) * 0.35,
      muzzleFlashTimer: 0,
      isArmed: loadout.isArmed,
      weaponId: loadout.weaponId,
      weaponGear,
      standoffRole: null, // 'lead' | 'backup' | null
      standoffFlankAngle: 0,
      outlawWarned: false,
      ambushOnly: false
    };

    entity.rig.group.rotation.x = 0;
    entity.rig.group.rotation.z = 0;
    entity.rig.setAimingPose(false, false);
    this._syncNpcWeaponVisuals(entity);
    entity.rig.group.position.set(initX, initY, initZ);
    entity.rig.group.rotation.y = initYaw;
    if (entity.horseRig) {
      entity.horseRig.group.position.set(initX, initY, initZ);
      entity.horseRig.group.rotation.y = initYaw;
    }

    this.active.set(id, entity);
  }

  _dehydrateNpc(id) {
    const ent = this.active.get(id);
    if (!ent) return;
    ent.rig.group.visible = false;
    ent.rig.group.rotation.x = 0;
    ent.rig.setAimingPose(false, false);
    if (ent.horseRig) ent.horseRig.group.visible = false;
    const rec = this._rigCache.get(id);
    if (rec) rec.lastUsed = performance.now();
    this.active.delete(id);
  }

  /**
   * Applies anatomical ballistic trauma from CombatSystem to a hydrated NPC.
   */
  applyNpcBallisticHit(ent, impact, shooterPos = null) {
    if (!ent || ent.isDead || !impact) return { killed: false };
    ent.hp = Math.max(0, ent.hp - impact.damage);
    ent.bleeding = Math.min(14, ent.bleeding + (impact.bleedRate || 0) * 0.16);

    if (impact.isFatal || ent.hp <= 0) {
      this._killNpcEntity(ent);
      return { killed: true };
    }

    if (ent.isArmed) {
      ent.combatState = 'hostile';
      ent.fireCooldown = Math.min(ent.fireCooldown, 0.95);
      this._syncNpcWeaponVisuals(ent);
    } else {
      ent.combatState = 'fleeing';
      ent.panicTimer = 18.0;
      if (shooterPos) {
        ent.yaw = Math.atan2(ent.x - shooterPos.x, ent.z - shooterPos.z);
      }
    }

    // Rally nearby armed defenders, groupmates, and armed kin when someone is shot!
    const kinIds = new Set(this.npcSim?.social?.getFriendlyCompanionIds?.(ent.id) || []);
    for (const other of this.active.values()) {
      if (other.isDead || other.id === ent.id) continue;
      const d = Math.hypot(other.x - ent.x, other.z - ent.z);
      const sameGroup = Boolean(ent.group && other.group === ent.group);
      const isKin = kinIds.has(other.id);
      if (other.isArmed && (sameGroup || isKin || d < 36)) {
        other.combatState = 'hostile';
        other.fireCooldown = Math.min(other.fireCooldown || 1.2, 0.95 + Math.random() * 0.55);
        this._syncNpcWeaponVisuals(other);
      } else if (!other.isArmed && d < 28) {
        other.combatState = 'fleeing';
        other.panicTimer = 15.0;
      }
    }

    if (this._standoff) {
      this.resolveStandoff('escalated');
    }
    return { killed: false };
  }

  _killNpcEntity(ent) {
    ent.isDead = true;
    ent.hp = 0;
    ent.speed = 0;
    ent.combatState = 'calm';
    ent.muzzleFlashTimer = 0;
    ent.rig.setAimingPose(false, false);
    this._syncNpcWeaponVisuals(ent);
    // Lay rig cleanly onto the ground
    ent.rig.group.rotation.x = -Math.PI * 0.48;
    ent.rig.group.position.y = ent.y + 0.18;
    ent.activityLabel = 'Fallen';
  }

  /**
   * Alerts nearby hydrated NPCs to gunfire: armed defenders & outlaws draw iron and fight; unarmed civilians scatter.
   */
  notifyGunshot(originPos) {
    this.onGunshotNotified?.(originPos);
    if (this._standoff) {
      this.resolveStandoff('escalated');
    }
    let ralliedDefenders = 0;
    for (const ent of this.active.values()) {
      if (ent.isDead) continue;
      const d = Math.hypot(ent.x - originPos.x, ent.z - originPos.z);
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw && d < 68) {
        ent.combatState = 'hostile';
        ent.fireCooldown = Math.min(ent.fireCooldown, 1.0 + Math.random() * 0.6);
        this._syncNpcWeaponVisuals(ent);
      } else if (ent.isArmed && d < 46) {
        if (ent.combatState !== 'hostile') ralliedDefenders++;
        ent.combatState = 'hostile';
        ent.fireCooldown = Math.min(ent.fireCooldown, 1.05 + Math.random() * 0.75);
        this._syncNpcWeaponVisuals(ent);
      } else if (!ent.isArmed && d < 36) {
        ent.combatState = 'fleeing';
        ent.panicTimer = 14.0;
      }
    }
    if (ralliedDefenders > 0) {
      this.onOutlawAlert?.(
        ralliedDefenders > 1
          ? `${ralliedDefenders} armed locals drew weapons — gunfight in the streets!`
          : `An armed local drew iron — take cover!`
      );
    }
  }

  getActiveStandoff() {
    return this._standoff;
  }

  extendStandoffPatience(extraSeconds = 4.5) {
    if (!this._standoff) return;
    this._standoff.patience = Math.min(this._standoff.maxPatience, this._standoff.patience + extraSeconds);
  }

  /**
   * Ends an active standoff either peacefully ('stood_down' | 'retreated' | 'lost_lead')
   * or by escalating ALL armed standoff defenders into coordinated gunfire ('escalated' | 'timeout').
   */
  resolveStandoff(reason = 'stood_down') {
    const so = this._standoff;
    if (!so) return;
    this._standoff = null;
    this._standoffCooldown = reason === 'stood_down' ? 9.0 : 12.0;

    const leadEnt = this.active.get(so.leadId) || null;
    const allIds = [so.leadId, ...so.backupIds];
    const escalate = reason === 'escalated' || reason === 'timeout';

    for (let i = 0; i < allIds.length; i++) {
      const ent = this.active.get(allIds[i]);
      if (!ent || ent.isDead) continue;
      ent.standoffRole = null;
      if (escalate && ent.isArmed) {
        ent.combatState = 'hostile';
        ent.fireCooldown = 0.55 + Math.random() * 0.65;
      } else if (ent.combatState === 'standoff') {
        ent.combatState = 'calm';
        ent.rig.setAimingPose(false, false);
      }
      this._syncNpcWeaponVisuals(ent);
    }

    if (escalate) {
      this.onOutlawAlert?.(
        so.backupIds.size > 0
          ? `${so.backupIds.size + 1} armed townsfolk opened fire — take cover!`
          : `${leadEnt?.profile?.fullName || 'Armed local'} opened fire!`
      );
    }

    this.onStandoffEnd?.({ reason, leadEnt, backupCount: so.backupIds.size });
  }

  _isInSettlement(x, z) {
    const settlements = this.npcSim?.macroWorld?.settlements;
    if (!settlements) return false;
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      const rad = (s.radius || 90) + 22;
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz <= rad * rad) return true;
    }
    return false;
  }

  _isPlayerAimingAtNpc(playerPos, playerLookDir, ent, maxDist = 34) {
    if (!playerLookDir || !ent || ent.isDead) return false;
    const dx = ent.x - playerPos.x;
    const dy = (ent.y + 1.15) - playerPos.y;
    const dz = ent.z - playerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5 || dist > maxDist) return false;
    const dot = (dx * playerLookDir.x + dy * playerLookDir.y + dz * playerLookDir.z) / dist;
    return dot >= 0.945; // Within ~19 deg direct aim cone
  }

  _updateStandoff(
    dt,
    playerPos,
    {
      playerWeaponArmed = false,
      playerWeaponAiming = false,
      playerLookDir = null,
      activeCaravanGroupId = -1
    } = {}
  ) {
    if (this._standoffCooldown > 0) {
      this._standoffCooldown = Math.max(0, this._standoffCooldown - dt);
    }

    const inTown = this._isInSettlement(playerPos.x, playerPos.z);

    // 1. Update an active standoff
    if (this._standoff) {
      const so = this._standoff;
      const leadEnt = this.active.get(so.leadId);
      if (!leadEnt || leadEnt.isDead) {
        this.resolveStandoff(so.backupIds.size > 0 && playerWeaponArmed ? 'escalated' : 'lost_lead');
        return;
      }

      if (!playerWeaponArmed) {
        this.resolveStandoff('stood_down');
        return;
      }

      const distLead = Math.hypot(playerPos.x - leadEnt.x, playerPos.z - leadEnt.z);
      if (distLead > 36) {
        this.resolveStandoff('retreated');
        return;
      }

      // Recruit any newly nearby armed non-outlaws as backup defenders!
      for (const ent of this.active.values()) {
        if (ent.isDead || !ent.isArmed || ent.id === so.leadId || so.backupIds.has(ent.id)) continue;
        if (ent.combatState !== 'calm') continue;
        const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
        if (isOutlaw) continue;
        if (activeCaravanGroupId !== -1 && ent.group?.id === activeCaravanGroupId && !this._isPlayerAimingAtNpc(playerPos, playerLookDir, ent)) {
          continue;
        }
        const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
        if (d < 26) {
          ent.combatState = 'standoff';
          ent.standoffRole = 'backup';
          const slot = so.backupIds.size + 1;
          ent.standoffFlankAngle = (slot % 2 === 0 ? 1 : -1) * (0.48 + Math.floor(slot / 2) * 0.35);
          so.backupIds.add(ent.id);
          this._syncNpcWeaponVisuals(ent);
        }
      }

      const aimingAtLead = playerWeaponAiming && this._isPlayerAimingAtNpc(playerPos, playerLookDir, leadEnt);
      const drainRate = aimingAtLead ? 2.45 : (playerWeaponAiming ? 1.8 : (distLead < 5.5 ? 1.15 : 0.72));
      so.patience = Math.max(0, so.patience - dt * drainRate);
      this.onStandoffUpdate?.({
        leadEnt,
        backupCount: so.backupIds.size,
        patience: so.patience,
        maxPatience: so.maxPatience
      });

      if (so.patience <= 0) {
        this.resolveStandoff('timeout');
      }
      return;
    }

    // 2. Context-aware NPC reaction to player firearms:
    // - In TOWN: carrying an unholstered gun prompts marshals/armed locals to tell you to holster it.
    // - In WILDERNESS: relaxed carry is completely normal! NPCs only react as a threat when you AIM directly at them.
    if (!playerWeaponArmed || this._standoffCooldown > 0) return;

    // Don't start a polite standoff if a gunfight is already raging right next to the player
    for (const ent of this.active.values()) {
      if (!ent.isDead && ent.combatState === 'hostile') {
        const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
        if (d < 48) return;
      }
    }

    // Check if player is actively aiming directly at any non-outlaw NPC!
    let aimedAtEnt = null;
    if (playerWeaponAiming && playerLookDir) {
      let bestAimDist = Infinity;
      for (const ent of this.active.values()) {
        if (ent.isDead || ent.combatState !== 'calm') continue;
        const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
        if (isOutlaw) continue;
        if (this._isPlayerAimingAtNpc(playerPos, playerLookDir, ent, 32)) {
          const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
          if (d < bestAimDist) {
            bestAimDist = d;
            aimedAtEnt = ent;
          }
        }
      }
    }

    // In the wilderness (outside settlements), holding a lowered gun does NOT trigger fear or standoffs!
    if (!inTown && !aimedAtEnt) {
      return;
    }

    // If the player is actively aiming directly at an unarmed civilian, that civilian panics/flees!
    if (aimedAtEnt && !aimedAtEnt.isArmed) {
      aimedAtEnt.combatState = 'fleeing';
      aimedAtEnt.panicTimer = 9.5;
    }

    const triggerRadius = aimedAtEnt ? 28 : 19;
    let bestLead = null;
    let bestScore = -Infinity;
    const armedCandidates = [];

    for (const ent of this.active.values()) {
      if (ent.isDead || !ent.isArmed || ent.combatState !== 'calm') continue;
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw) continue;
      // Allied caravan members don't challenge their own guard unless aimed directly at!
      if (activeCaravanGroupId !== -1 && ent.group?.id === activeCaravanGroupId && ent !== aimedAtEnt) {
        continue;
      }
      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      if (d > 28) continue;

      armedCandidates.push({ ent, dist: d });
      if (d <= triggerRadius) {
        const reg = this.npcSim?.registry;
        const nerve = reg && ent.id < reg.poolSize ? reg.nerve[ent.id] : 50;
        let score = nerve * 0.55 - d * 1.15;
        if (ent === aimedAtEnt) score += 160;
        if (ent.profile?.job === NPC_JOB.MARSHAL) score += 120;
        else if (ent.profile?.job === NPC_JOB.CARAVAN_GUARD) score += 65;
        else if (ent.profile?.job === NPC_JOB.COWBOY || ent.profile?.job === NPC_JOB.TRIBAL_SCOUT) score += 30;
        if (score > bestScore) {
          bestScore = score;
          bestLead = ent;
        }
      }
    }

    if (!bestLead) return;

    const backupIds = new Set();
    const backupEnts = [];
    let flankIdx = 0;
    for (let i = 0; i < armedCandidates.length; i++) {
      const { ent } = armedCandidates[i];
      if (ent.id === bestLead.id) continue;
      // In town without active aiming, keep it polite: only Marshals or very close armed locals back up the warning
      if (!aimedAtEnt && inTown && flankIdx >= 2) continue;
      ent.combatState = 'standoff';
      ent.standoffRole = 'backup';
      flankIdx++;
      ent.standoffFlankAngle = (flankIdx % 2 === 0 ? 1 : -1) * (0.48 + Math.floor(flankIdx / 2) * 0.35);
      this._syncNpcWeaponVisuals(ent);
      backupIds.add(ent.id);
      backupEnts.push(ent);
    }

    // Unarmed civilians only scatter in panic if the player actually aimed a weapon at someone!
    if (aimedAtEnt) {
      for (const ent of this.active.values()) {
        if (ent.isDead || ent.isArmed || ent.combatState !== 'calm') continue;
        const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
        if (d < 18) {
          ent.combatState = 'fleeing';
          ent.panicTimer = 8.5;
        }
      }
    }

    bestLead.combatState = 'standoff';
    bestLead.standoffRole = 'lead';
    this._syncNpcWeaponVisuals(bestLead);

    const maxPatience = aimedAtEnt ? 8.5 : 13.5;
    this._standoff = {
      leadId: bestLead.id,
      backupIds,
      patience: maxPatience,
      maxPatience,
      wasAimed: Boolean(aimedAtEnt)
    };
    this.onStandoffStart?.({
      leadEnt: bestLead,
      backupEnts,
      patience: maxPatience,
      maxPatience
    });
  }

  /**
   * Applies a dialogue-driven behavioral reaction ('hostile' | 'flee' | 'calm') to a hydrated NPC.
   */
  setNpcReaction(npcId, action, playerPos = null) {
    const ent = this.active.get(npcId);
    if (!ent || ent.isDead) return;
    if (action === 'hostile') {
      if (!ent.isArmed) {
        ent.isArmed = true;
        ent.weaponId = 'revolver_colt';
        ent.weaponGear = this._attachNpcWeaponGear(ent.rig, ent.weaponId);
      }
      ent.combatState = 'hostile';
      ent.fireCooldown = Math.min(ent.fireCooldown || 1.2, 0.9);
      this._syncNpcWeaponVisuals(ent);
      if (this._talkingNpcId === npcId) {
        this._talkingNpcId = -1;
        this._talkingTimer = 0;
      }
      // Rally nearby armed defenders or groupmates to back them up!
      for (const other of this.active.values()) {
        if (other.isDead || other.id === npcId) continue;
        const d = Math.hypot(other.x - ent.x, other.z - ent.z);
        if (other.isArmed && ((ent.group && other.group === ent.group) || d < 24)) {
          other.combatState = 'hostile';
          this._syncNpcWeaponVisuals(other);
        }
      }
      this.onOutlawAlert?.(`${ent.profile?.fullName || 'Armed local'} drew iron — take cover!`);
    } else if (action === 'flee') {
      ent.combatState = 'fleeing';
      ent.panicTimer = 18.0;
      this._syncNpcWeaponVisuals(ent);
      if (this._talkingNpcId === npcId) {
        this._talkingNpcId = -1;
        this._talkingTimer = 0;
      }
      if (playerPos) {
        ent.yaw = Math.atan2(ent.x - playerPos.x, ent.z - playerPos.z);
      }
    } else if (action === 'calm') {
      ent.combatState = 'calm';
      ent.panicTimer = 0;
      ent.rig.setAimingPose(false, false);
      this._syncNpcWeaponVisuals(ent);
    }
  }

  /**
   * Spawns 2 armed hostile Frontier Outlaws ~28m ahead of the player (for testing or ambushes!).
   */
  spawnOutlawAmbushNear(playerPos, forwardX = 0, forwardZ = -1) {
    const len = Math.hypot(forwardX, forwardZ) || 1;
    const fx = forwardX / len;
    const fz = forwardZ / len;
    const rx = -fz;
    const rz = fx;
    const weapons = ['revolver_colt', 'carbine_rifle'];
    const names = ['Red-Eyed Harlan', 'Caleb "Iron" Boone'];
    const spawned = [];

    for (let i = 0; i < 2; i++) {
      const id = this._nextAmbushId++;
      const dist = 26 + i * 6;
      const side = i === 0 ? -4.5 : 5.0;
      const sx = playerPos.x + fx * dist + rx * side;
      const sz = playerPos.z + fz * dist + rz * side;
      const sy = this.getSupportHeight(sx, sz, playerPos.y + 4);
      const yaw = Math.atan2(playerPos.x - sx, playerPos.z - sz);

      const profile = {
        id,
        firstName: names[i].split(' ')[0],
        fullName: names[i],
        age: 31 + i * 5,
        job: 'outlaw',
        personality: 'Ruthless',
        relationships: []
      };
      const traits = generateNpcCharacterTraits(profile, { kind: GROUP_KIND.OUTLAW, name: 'Outlaw Ambush' }, false);
      const rig = createCharacterRig(traits);
      rig.setHitboxDebugVisible(this._hitboxDebug);
      rig.group.position.set(sx, sy, sz);
      rig.group.rotation.y = yaw;
      this.scene.add(rig.group);

      const weaponGear = this._attachNpcWeaponGear(rig, weapons[i]);
      const ent = {
        id,
        profile,
        traits,
        description: describeCharacterAppearance(traits),
        rig,
        horseRig: null,
        mode: 'ambush',
        locationMeta: null,
        sched: null,
        group: null,
        memberIdx: i,
        x: sx,
        y: sy,
        z: sz,
        yaw,
        speed: 0,
        turnVel: 0,
        gaitPhase: 0,
        strollIdx: 0,
        strollWaitTimer: 0,
        navPath: null,
        navIdx: 0,
        navGoalX: sx,
        navGoalZ: sz,
        stuckTimer: 0,
        conversingWithId: -1,
        activityLabel: 'Outlaw Ambush',
        animAccum: 0,
        hp: 100,
        isDead: false,
        bleeding: 0,
        combatState: 'hostile',
        panicTimer: 0,
        fireCooldown: 1.5 + i * 0.65,
        muzzleFlashTimer: 0,
        isArmed: true,
        weaponId: weapons[i],
        weaponGear,
        standoffRole: null,
        standoffFlankAngle: 0,
        outlawWarned: true,
        ambushOnly: true
      };
      this._syncNpcWeaponVisuals(ent);

      this.active.set(id, ent);
      spawned.push(ent);
    }
    this.onOutlawAlert?.('Outlaw Ambush ahead — take cover & draw your firearm ([1]/[2]/[3])!');
    return spawned;
  }

  _computeFormationOffset(group, idx) {
    const dx = group.dirX || 1;
    const dz = group.dirZ || 0;
    const rx = -dz;
    const rz = dx;
    if (group.kind === GROUP_KIND.CARAVAN) {
      // Member 0 drives wagon; 1 & 2 ride flanking outriders; 3+ walk alongside/behind wagon
      if (idx === 0) return { x: 0, z: 0 };
      if (idx === 1) return { x: rx * 3.4 + dx * 2.2, z: rz * 3.4 + dz * 2.2 };
      if (idx === 2) return { x: -rx * 3.4 + dx * 1.4, z: -rz * 3.4 + dz * 1.4 };
      const side = idx % 2 === 0 ? 1 : -1;
      const back = -3.4 - Math.floor((idx - 3) / 2) * 2.4;
      return { x: rx * side * 2.2 + dx * back, z: rz * side * 2.2 + dz * back };
    }
    // Natural staggered riding/walking column for patrols, cowboys, outlaws, marshals, miners
    const row = Math.floor(idx / 2);
    const side = idx === 0 ? 0 : (idx % 2 === 1 ? -1 : 1);
    const spreadX = side * 2.1;
    const spreadBack = -row * 2.8 - (side !== 0 ? 0.8 : 0);
    return { x: rx * spreadX + dx * spreadBack, z: rz * spreadX + dz * spreadBack };
  }

  /**
   * Finds the closest hydrated NPC within `maxDist` of the player (for `[E] Talk to ...` prompt!).
   */
  getNearestInteractableNpc(playerPos, maxDist = 3.2) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (const ent of this.active.values()) {
      if (ent.isDead || ent.combatState === 'hostile') continue;
      const dx = playerPos.x - ent.x;
      const dz = playerPos.z - ent.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq && Math.abs((playerPos.y - 1.66) - ent.y) < 2.2) {
        best = ent;
        bestDistSq = dSq;
      }
    }
    return best;
  }

  /**
   * 3-Feeler Obstacle Avoidance + NPC-to-NPC Separation + Fast Horse/Wagon Yielding!
   * Returns { steerYaw, yielding, blocked } so townsfolk curve gracefully around wagons,
   * benches, building corners, each other, and fast-moving player traffic.
   */
  _computeLocalSteering(ent, desiredYaw, playerPos, playerSpeed, playerDirX, playerDirZ, playerMountedOrWagon = false) {
    const refEyeY = ent.y + 1.65;
    const probeDist = 1.35;
    const isBlocked = (yaw) => {
      const px = ent.x + Math.sin(yaw) * probeDist;
      const pz = ent.z + Math.cos(yaw) * probeDist;
      return this.collidesHorizontal(px, refEyeY, pz, 0.36, ent.x, ent.z, null);
    };

    let steerYaw = desiredYaw;
    let blocked = false;
    if (isBlocked(desiredYaw)) {
      // Probe angled feelers left & right to find the clearest open sidestep angle
      const offsets = [0.58, -0.58, 1.15, -1.15, 1.65, -1.65];
      let found = false;
      for (let i = 0; i < offsets.length; i++) {
        const cand = desiredYaw + offsets[i];
        if (!isBlocked(cand)) {
          steerYaw = cand;
          found = true;
          break;
        }
      }
      if (!found) blocked = true;
    }

    // Gentle NPC-to-NPC personal-space separation so passing pedestrians step around each other!
    let sepX = 0;
    let sepZ = 0;
    for (const other of this.active.values()) {
      if (other.id === ent.id || other.id === ent.conversingWithId) continue;
      const dx = ent.x - other.x;
      const dz = ent.z - other.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < 1.32 * 1.32 && dSq > 0.0004) {
        const d = Math.sqrt(dSq);
        const push = (1.32 - d) / 1.32;
        sepX += (dx / d) * push;
        sepZ += (dz / d) * push;
      }
    }

    // Only yield when a mounted rider or wagon is galloping/charging FAST straight at them (> 7.5 m/s)!
    // Walking players and polite slow riders are never dodged so townsfolk stay friendly & approachable.
    let yielding = false;
    if (playerMountedOrWagon && playerSpeed > 7.5) {
      const toNpcX = ent.x - playerPos.x;
      const toNpcZ = ent.z - playerPos.z;
      const distP = Math.hypot(toNpcX, toNpcZ);
      if (distP < 6.0 && distP > 0.2) {
        const ahead = (toNpcX * playerDirX + toNpcZ * playerDirZ) / distP;
        if (ahead > 0.55) {
          const perpX = -playerDirZ;
          const perpZ = playerDirX;
          const sideSign = (toNpcX * perpX + toNpcZ * perpZ) >= 0 ? 1 : -1;
          sepX += perpX * sideSign * 2.2;
          sepZ += perpZ * sideSign * 2.2;
          yielding = true;
        }
      }
    }

    if (sepX !== 0 || sepZ !== 0) {
      const fx = Math.sin(steerYaw) + sepX * 0.72;
      const fz = Math.cos(steerYaw) + sepZ * 0.72;
      if (fx * fx + fz * fz > 0.01) {
        steerYaw = Math.atan2(fx, fz);
      }
    }

    return { steerYaw, yielding, blocked };
  }

  /**
   * Main per-frame update: staggered 1/frame hydration, A* nav-graph pathing, 3-feeler steering,
   * hitched caravan draft horses, social conversations, and 3-tier distance animation LOD!
   */
  update(
    dt,
    playerPos,
    timeHours = 12,
    {
      playerSpeed = 0,
      playerDirX = 0,
      playerDirZ = 1,
      playerMountedOrWagon = false,
      playerWeaponArmed = false,
      playerWeaponAiming = false,
      playerLookDir = null,
      activeCaravanGroupId = -1
    } = {}
  ) {
    const clampedDt = Math.min(dt, 0.05);

    if (this._talkingTimer > 0) {
      this._talkingTimer -= clampedDt;
      if (this._talkingTimer <= 0) this._talkingNpcId = -1;
    }

    // 1. Periodic roster refresh (4 Hz)
    this._scanAccum += clampedDt;
    if (this._scanAccum >= 0.25) {
      this._scanAccum = 0;
      this._refreshDesiredRoster(playerPos, timeHours);
    }

    // 1b. Town & trail standoff coordinator (checks armed NPCs reacting to player's drawn weapon)
    this._updateStandoff(clampedDt, playerPos, {
      playerWeaponArmed,
      playerWeaponAiming,
      playerLookDir,
      activeCaravanGroupId
    });

    // 2. Staggered spawn budget: strictly 1 new rig per frame -> ZERO frame freeze!
    this._hydrateOneFromQueue();

    // 3. Advance hydrated caravan wagons & their 2 hitched draft horses FIRST so driver anchors are current-frame!
    for (const rec of this._activeWagons.values()) {
      const { wagon, group, draftHorses } = rec;
      rec.driverEnt = null;

      let wagonTurnVel = 0;
      if (wagon._playerDriving) {
        // Player physically holds the reins! Sync macro group position, route progress & departure from the player-driven wagon.
        group.playerDriven = true;
        group.x = wagon.position.x;
        group.z = wagon.position.z;
        group.dirX = Math.sin(wagon.yaw);
        group.dirZ = Math.cos(wagon.yaw);
        group.speed = Math.abs(wagon.speed);
        if (group.route) {
          group.progress = projectPointOntoRouteProgress(group.route, group.x, group.z);
        }
        if (group.mode === 'staging' && Math.abs(wagon.speed) > 0.35) {
          this.npcSim?.departCaravanNow?.(group.id);
        }
        // Check if player drove the caravan wagon all the way into its destination settlement!
        const destLoc = this.npcSim?.routes?.byId?.get(group.toId);
        if (destLoc) {
          const distDest = Math.hypot(group.x - destLoc.x, group.z - destLoc.z);
          if (distDest <= 95) {
            const idx = this.npcSim.groups.indexOf(group);
            if (idx !== -1) {
              group.playerDriven = false;
              wagon._playerDriving = false;
              this.npcSim._completeGroupArrival(group, idx);
            }
          }
        }
      } else {
        group.playerDriven = false;
        const prevYaw = wagon.yaw;
        const targetYaw = Math.atan2(group.dirX, group.dirZ);
        wagon.position.x = THREE.MathUtils.lerp(wagon.position.x, group.x, Math.min(1, clampedDt * 5.0));
        wagon.position.z = THREE.MathUtils.lerp(wagon.position.z, group.z, Math.min(1, clampedDt * 5.0));
        wagon.yaw += shortestAngleDelta(wagon.yaw, targetYaw) * Math.min(1, clampedDt * 4.0);
        wagonTurnVel = clampedDt > 0.0001 ? shortestAngleDelta(prevYaw, wagon.yaw) / clampedDt : 0;
        wagon.steerAngle = THREE.MathUtils.clamp(wagonTurnVel * 0.45, -0.35, 0.35);

        // Terrain slope alignment (pitch & roll sampled from front/rear/left/right wheel positions)
        const halfWB = wagon.spec.wheelBase * 0.5;
        const halfTr = wagon.spec.trackWidth * 0.5;
        const sinY = Math.sin(wagon.yaw);
        const cosY = Math.cos(wagon.yaw);
        const fY = this.getSupportHeight(wagon.position.x + sinY * halfWB, wagon.position.z + cosY * halfWB, wagon.position.y + 0.8);
        const rY = this.getSupportHeight(wagon.position.x - sinY * halfWB, wagon.position.z - cosY * halfWB, wagon.position.y + 0.8);
        const lY = this.getSupportHeight(wagon.position.x - cosY * halfTr, wagon.position.z + sinY * halfTr, wagon.position.y + 0.8);
        const rtY = this.getSupportHeight(wagon.position.x + cosY * halfTr, wagon.position.z - sinY * halfTr, wagon.position.y + 0.8);
        wagon.position.y = THREE.MathUtils.lerp(wagon.position.y, (fY + rY + lY + rtY) * 0.25, Math.min(1, clampedDt * 10));
        wagon.pitch = THREE.MathUtils.lerp(wagon.pitch, THREE.MathUtils.clamp(-Math.atan2(fY - rY, wagon.spec.wheelBase), -0.32, 0.32), Math.min(1, clampedDt * 8));
        wagon.roll = THREE.MathUtils.lerp(wagon.roll, THREE.MathUtils.clamp(Math.atan2(lY - rtY, wagon.spec.trackWidth), -0.25, 0.25), Math.min(1, clampedDt * 8));
        wagon.speed = group.speed;

        // Sync wagon matrixWorld immediately so hitched draft horses & seated driver read exact current-frame anchors!
        wagon.group.position.copy(wagon.position);
        wagon.group.rotation.set(wagon.pitch, wagon.yaw, wagon.roll, 'YXZ');
        wagon.frontAxlePivot.rotation.y = wagon.steerAngle;
        wagon.group.updateMatrixWorld(true);
      }

      // Position & animate both hitched draft horses pulling the Prairie Schooner!
      const horseYaw = wagon.yaw + wagon.steerAngle * 0.85;
      for (let i = 0; i < draftHorses.length; i++) {
        const dh = draftHorses[i];
        const slotPos = wagon.getSlotWorldPosition(dh.slot, this._tmpC);
        const hy = this.getSupportHeight(slotPos.x, slotPos.z, wagon.position.y + 0.8);
        dh.rig.group.position.set(slotPos.x, hy, slotPos.z);
        dh.rig.group.rotation.y = horseYaw;
        dh.rig.update(clampedDt, {
          speed: wagon.speed,
          turnVel: wagonTurnVel,
          grounded: true,
          verticalVel: 0,
          isCreator: false
        });
      }
    }

    // 4. Update all hydrated NPCs with nav-graph pathing, 3-feeler steering, combat AI & 3-tier LOD
    for (const ent of this.active.values()) {
      if (ent.isDead) {
        ent.rig.group.position.set(ent.x, ent.y + 0.18, ent.z);
        ent.rig.group.rotation.set(-Math.PI * 0.48, ent.yaw, 0);
        continue;
      }

      // Tick NPC bleeding from ballistic wounds
      if (ent.bleeding > 0) {
        ent.hp -= ent.bleeding * clampedDt;
        if (ent.hp <= 0) {
          this._killNpcEntity(ent);
          continue;
        }
      }

      const prevYaw = ent.yaw;
      const distToPlayer = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);

      // Tick NPC muzzle flash timer & sync visible holstered / drawn 3D firearm
      if (ent.muzzleFlashTimer > 0) {
        ent.muzzleFlashTimer = Math.max(0, ent.muzzleFlashTimer - clampedDt);
      }

      // Wild Outlaw Bands spot & challenge approaching travelers on the frontier!
      if (ent.group?.kind === GROUP_KIND.OUTLAW && ent.combatState === 'calm' && distToPlayer < 36) {
        ent.combatState = 'hostile';
        ent.fireCooldown = 1.8 + Math.random() * 0.8;
        if (!ent.outlawWarned) {
          ent.outlawWarned = true;
          this.onOutlawAlert?.(`${ent.group.name} spotted you! Take cover or draw a weapon!`);
        }
      }

      let isSeatedDriver = false;
      let isSittingGround = false;
      let lookYawOffset = 0;

      if (ent.combatState === 'standoff') {
        // --- ARMED STANDOFF STANCE (Lead faces player; armed backups fan out to flank!) ---
        const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 8.0);
        ent.rig.setAimingPose(true, ent.weaponId !== 'revolver_colt');
        ent.activityLabel = ent.standoffRole === 'lead' ? 'Holding you at gunpoint' : 'Backing up standoff';

        let moveX = 0;
        let moveZ = 0;
        let wantSpd = 0;
        if (ent.standoffRole === 'backup') {
          const awayAngle = toPlayerYaw + Math.PI + (ent.standoffFlankAngle || 0.55);
          const idealDist = 13.5;
          const gx = playerPos.x + Math.sin(awayAngle) * idealDist;
          const gz = playerPos.z + Math.cos(awayAngle) * idealDist;
          const dx = gx - ent.x;
          const dz = gz - ent.z;
          const gd = Math.hypot(dx, dz);
          if (gd > 2.2 && distToPlayer > 7.0) {
            moveX = dx / gd;
            moveZ = dz / gd;
            wantSpd = Math.min(2.1, gd * 0.65);
          }
        } else if (distToPlayer < 6.5) {
          // Lead steps back slightly to keep safe standoff distance
          moveX = -Math.sin(toPlayerYaw);
          moveZ = -Math.cos(toPlayerYaw);
          wantSpd = 1.5;
        }
        ent.speed = THREE.MathUtils.lerp(ent.speed, wantSpd, Math.min(1, clampedDt * 6.0));
        const sx = moveX * ent.speed * clampedDt;
        const sz = moveZ * ent.speed * clampedDt;
        if (!this.collidesHorizontal(ent.x + sx, ent.y + 1.65, ent.z, 0.36, ent.x, ent.z, null)) ent.x += sx;
        if (!this.collidesHorizontal(ent.x, ent.y + 1.65, ent.z + sz, 0.36, ent.x, ent.z, null)) ent.z += sz;
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
      } else if (ent.combatState === 'hostile') {
        // --- HOSTILE GUNFIGHTER AI (Face player, strafe/hold range, aim & shoot!) ---
        const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 8.5);
        ent.rig.setAimingPose(true, ent.weaponId !== 'revolver_colt');
        const wLabel = ent.weaponId === 'carbine_rifle' ? 'Rifle' : (ent.weaponId === 'coach_shotgun' ? 'Shotgun' : 'Revolver');
        ent.activityLabel = `In Gunfight (${wLabel})`;

        // Strafe or close to optimal fighting range (16m..34m)
        let moveDirX = 0;
        let moveDirZ = 0;
        let targetSpd = 0;
        if (distToPlayer > 38) {
          moveDirX = Math.sin(toPlayerYaw);
          moveDirZ = Math.cos(toPlayerYaw);
          targetSpd = 3.6;
        } else if (distToPlayer < 12) {
          moveDirX = -Math.sin(toPlayerYaw);
          moveDirZ = -Math.cos(toPlayerYaw);
          targetSpd = 2.6;
        } else {
          // Subtle lateral strafe behind cover
          const strafeSign = (Math.floor(performance.now() * 0.0004 + ent.id) % 2 === 0) ? 1 : -1;
          moveDirX = Math.cos(toPlayerYaw) * strafeSign;
          moveDirZ = -Math.sin(toPlayerYaw) * strafeSign;
          targetSpd = 1.65;
        }
        ent.speed = THREE.MathUtils.lerp(ent.speed, targetSpd, Math.min(1, clampedDt * 5.0));
        const sx = moveDirX * ent.speed * clampedDt;
        const sz = moveDirZ * ent.speed * clampedDt;
        if (!this.collidesHorizontal(ent.x + sx, ent.y + 1.65, ent.z, 0.36, ent.x, ent.z, null)) ent.x += sx;
        if (!this.collidesHorizontal(ent.x, ent.y + 1.65, ent.z + sz, 0.36, ent.x, ent.z, null)) ent.z += sz;
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);

        ent.fireCooldown -= clampedDt;
        if (ent.fireCooldown <= 0 && distToPlayer < 72) {
          ent.fireCooldown = 1.65 + Math.random() * 1.35;
          ent.muzzleFlashTimer = 0.085;
          const shooterPos = this._tmpA.set(ent.x, ent.y + 1.48, ent.z);
          this.onNpcFireShot?.({
            shooterPos: shooterPos.clone(),
            shooterName: ent.profile.fullName,
            targetPos: playerPos.clone(),
            weaponId: ent.weaponId || 'revolver_colt',
            accuracy: ent.weaponId === 'carbine_rifle' ? 0.44 : 0.38
          });
        }

        // Disengage if player rides far away (> 92m)
        if (distToPlayer > 92) {
          ent.combatState = 'calm';
          ent.rig.setAimingPose(false, false);
        }
      } else if (ent.combatState === 'fleeing') {
        // --- PANICKED CIVILIAN FLEEING GUNFIRE ---
        ent.rig.setAimingPose(false, false);
        ent.panicTimer -= clampedDt;
        const awayYaw = Math.atan2(ent.x - playerPos.x, ent.z - playerPos.z);
        ent.yaw += shortestAngleDelta(ent.yaw, awayYaw) * Math.min(1, clampedDt * 8.0);
        ent.speed = THREE.MathUtils.lerp(ent.speed, 4.6, Math.min(1, clampedDt * 6.0));
        const sx = Math.sin(ent.yaw) * ent.speed * clampedDt;
        const sz = Math.cos(ent.yaw) * ent.speed * clampedDt;
        if (!this.collidesHorizontal(ent.x + sx, ent.y + 1.65, ent.z, 0.36, ent.x, ent.z, null)) ent.x += sx;
        if (!this.collidesHorizontal(ent.x, ent.y + 1.65, ent.z + sz, 0.36, ent.x, ent.z, null)) ent.z += sz;
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
        ent.activityLabel = 'Fleeing Gunfire!';
        if (ent.panicTimer <= 0 || distToPlayer > 68) {
          ent.combatState = 'calm';
        }
      } else if (ent.mode === 'roaming' && ent.group) {
        // --- ROAMING GROUP MOVEMENT (Caravans, Merchants, Native Patrols, Cowboys, Miners, Marshals, Outlaws) ---
        const isWagonKind = ent.group.kind === GROUP_KIND.CARAVAN || ent.group.kind === GROUP_KIND.MERCHANT;
        const wagonRec = isWagonKind ? this._activeWagons.get(ent.group.id) : null;

        // Allied Caravan Guards & Marshals engage nearby Outlaws to defend the caravan!
        let alliedTargetOutlaw = null;
        if (
          ent.isArmed &&
          (ent.group.kind === GROUP_KIND.CARAVAN || ent.group.kind === GROUP_KIND.MERCHANT || ent.group.kind === GROUP_KIND.MARSHAL) &&
          ent.combatState === 'calm'
        ) {
          let bestODist = 46;
          for (const other of this.active.values()) {
            if (other.isDead || other.id === ent.id) continue;
            if (other.group?.kind === GROUP_KIND.OUTLAW || other.ambushOnly) {
              const od = Math.hypot(other.x - ent.x, other.z - ent.z);
              if (od < bestODist) {
                bestODist = od;
                alliedTargetOutlaw = other;
              }
            }
          }
        }

        if (alliedTargetOutlaw) {
          const toOutlawYaw = Math.atan2(alliedTargetOutlaw.x - ent.x, alliedTargetOutlaw.z - ent.z);
          ent.yaw += shortestAngleDelta(ent.yaw, toOutlawYaw) * Math.min(1, clampedDt * 8.0);
          ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 6.0));
          ent.rig.setAimingPose(true, ent.weaponId !== 'revolver_colt');
          ent.activityLabel = 'Defending caravan!';
          ent.fireCooldown = (ent.fireCooldown || 0) - clampedDt;
          if (ent.fireCooldown <= 0) {
            ent.fireCooldown = 1.9 + Math.random() * 1.1;
            ent.muzzleFlashTimer = 0.08;
            if (Math.random() < 0.42) {
              this.applyNpcBallisticHit(alliedTargetOutlaw, { damage: 24, isFatal: false, bleedRate: 2.0 }, { x: ent.x, z: ent.z });
            }
          }
        } else if (ent.group.mode === 'camp') {
          // Camped off the side of the trail: sit around the campfire facing the warm flames!
          const fireX = ent.group.campX !== undefined ? ent.group.campX : ent.group.x;
          const fireZ = ent.group.campZ !== undefined ? ent.group.campZ : ent.group.z;
          const ringAngle = (ent.memberIdx / Math.max(1, Math.min(6, ent.group.memberIds.length))) * Math.PI * 2 + 0.35;
          const seatX = fireX + Math.cos(ringAngle) * 2.15;
          const seatZ = fireZ + Math.sin(ringAngle) * 2.15;
          ent.x = THREE.MathUtils.lerp(ent.x, seatX, Math.min(1, clampedDt * 4.5));
          ent.z = THREE.MathUtils.lerp(ent.z, seatZ, Math.min(1, clampedDt * 4.5));
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
          ent.yaw = Math.atan2(fireX - ent.x, fireZ - ent.z);
          ent.speed = 0;
          isSittingGround = true;
          ent.activityLabel = `Sitting by trail fire (${ent.group.name})`;
        } else if (wagonRec && ent.memberIdx === 0 && !wagonRec.wagon._playerDriving) {
          // Caravan teamster sits right in the Prairie Schooner driver's box holding the reins!
          isSeatedDriver = true;
          wagonRec.driverEnt = ent;
          const seatPos = wagonRec.wagon.getDriverWorldPosition(this._tmpA);
          ent.x = seatPos.x;
          ent.y = seatPos.y - ent.rig._pelvisBaseY * 0.14;
          ent.z = seatPos.z;
          ent.yaw = wagonRec.wagon.yaw;
          ent.speed = wagonRec.wagon.speed;
          ent.activityLabel = ent.group.mode === 'camp'
            ? `Camped for the night (${ent.group.name})`
            : ent.group.mode === 'staging'
              ? `Mustering — Departs ${ent.group.departClockLabel || 'soon'} (${ent.group.name})`
              : `Driving wagon (${ent.group.name})`;
        } else if (ent.id === this._talkingNpcId && distToPlayer < 6.0) {
          ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 8.0));
          const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
          ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 6.5);
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
          ent.activityLabel = 'Speaking with you';
        } else {
          const off = this._computeFormationOffset(ent.group, ent.memberIdx);
          const tx = ent.group.x + off.x;
          const tz = ent.group.z + off.z;
          const dx = tx - ent.x;
          const dz = tz - ent.z;
          const d = Math.hypot(dx, dz);
          const desiredSpd = d > 0.35 ? Math.min(ent.group.speed * 1.35, Math.max(ent.group.speed * 0.85, d * 2.2)) : 0;
          ent.speed = THREE.MathUtils.lerp(ent.speed, desiredSpd, Math.min(1, clampedDt * 5.0));

          if (d > 0.25) {
            const desiredYaw = Math.atan2(dx, dz);
            ent.yaw += shortestAngleDelta(ent.yaw, desiredYaw) * Math.min(1, clampedDt * 5.5);
            const step = Math.min(d, ent.speed * clampedDt);
            ent.x += Math.sin(ent.yaw) * step;
            ent.z += Math.cos(ent.yaw) * step;
          } else {
            const grpYaw = Math.atan2(ent.group.dirX, ent.group.dirZ);
            ent.yaw += shortestAngleDelta(ent.yaw, grpYaw) * Math.min(1, clampedDt * 4.0);
          }
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
          ent.activityLabel = `${ent.group.name} (${Math.round(ent.group.progress * 100)}%)`;
        }
      } else if (ent.locationMeta && ent.sched) {
        // --- SETTLEMENT DAILY SCHEDULE, NAV-GRAPH PATHING, SIDESTEPPING & SOCIAL CONVERSATIONS ---
        const isTalkingToPlayer = ent.id === this._talkingNpcId && distToPlayer < 6.0;
        if (isTalkingToPlayer) {
          ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 8.0));
          const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
          ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 6.5);
          ent.activityLabel = 'Speaking with you';
          ent.conversingWithId = -1;
        } else {
          // Check if a married spouse, friend, or partner is also hydrated & socializing nearby!
          let socialPartner = null;
          if (ent.sched.seekSocial) {
            const companionIds = this.npcSim.social.getFriendlyCompanionIds(ent.id);
            for (let k = 0; k < companionIds.length; k++) {
              const cand = this.active.get(companionIds[k]);
              if (cand && cand.mode === 'settled' && cand.sched?.seekSocial) {
                const cd = Math.hypot(cand.x - ent.x, cand.z - ent.z);
                if (cd < 16.0) {
                  socialPartner = cand;
                  break;
                }
              }
            }
          }

          let goalX = ent.sched.target.x;
          let goalZ = ent.sched.target.z;
          let goalYaw = ent.sched.target.yaw || 0;
          let hasExplicitYaw = true;
          ent.conversingWithId = -1;

          if (socialPartner) {
            ent.conversingWithId = socialPartner.id;
            const pdx = socialPartner.x - ent.x;
            const pdz = socialPartner.z - ent.z;
            const pdist = Math.hypot(pdx, pdz);
            const relObj = ent.profile.relationships.find((r) => r.targetId === socialPartner.id);
            const relWord =
              relObj?.type === REL_TYPE.MARRIED ? 'spouse' :
              relObj?.type === REL_TYPE.PARTNER ? 'partner' :
              relObj?.type === REL_TYPE.SIBLING ? 'kin' : 'friend';
            ent.activityLabel = `Chatting with ${relWord} ${socialPartner.profile.firstName}`;

            if (pdist > 1.75) {
              goalX = socialPartner.x - (pdx / pdist) * 1.45;
              goalZ = socialPartner.z - (pdz / pdist) * 1.45;
              hasExplicitYaw = false;
            } else {
              goalX = ent.x;
              goalZ = ent.z;
              goalYaw = Math.atan2(pdx, pdz);
              hasExplicitYaw = true;
            }
          } else if (ent.sched.stroll) {
            const layout = getTierLayout(ent.locationMeta);
            const wps = layout.strollWaypoints;
            const wp = wps[ent.strollIdx % wps.length];
            goalX = ent.locationMeta.x + wp[0];
            goalZ = ent.locationMeta.z + wp[1];
            hasExplicitYaw = false;
            ent.activityLabel = ent.sched.activityLabel;

            if (Math.hypot(goalX - ent.x, goalZ - ent.z) < 1.35) {
              ent.strollWaitTimer -= clampedDt;
              if (ent.strollWaitTimer <= 0) {
                ent.strollIdx = (ent.strollIdx + 1) % wps.length;
                ent.strollWaitTimer = 2.0 + ((ent.id * 17 + ent.strollIdx * 7) % 5);
              }
            }
          } else {
            ent.activityLabel = ent.sched.activityLabel;
          }

          // Recompute A* nav-graph street path whenever the destination shifts meaningfully (> 2.5m)
          const totalGoalDist = Math.hypot(goalX - ent.x, goalZ - ent.z);
          if (totalGoalDist > 0.85) {
            const goalMoved = Math.hypot(goalX - ent.navGoalX, goalZ - ent.navGoalZ) > 2.5;
            if (!ent.navPath || goalMoved || ent.navIdx >= ent.navPath.length) {
              ent.navPath = findSettlementPath(ent.locationMeta, ent.x, ent.z, goalX, goalZ);
              ent.navIdx = 0;
              ent.navGoalX = goalX;
              ent.navGoalZ = goalZ;
            }

            // Advance active waypoint along A* path
            while (ent.navIdx < ent.navPath.length - 1) {
              const curWp = ent.navPath[ent.navIdx];
              if (Math.hypot(curWp.x - ent.x, curWp.z - ent.z) < 1.35) {
                ent.navIdx++;
              } else {
                break;
              }
            }
            const activeWp = ent.navPath[Math.min(ent.navIdx, ent.navPath.length - 1)];
            const dx = activeWp.x - ent.x;
            const dz = activeWp.z - ent.z;
            const desiredYaw = Math.atan2(dx, dz);

            // Apply 3-feeler obstacle sidestepping, NPC separation & fast-gallop yielding
            const steer = this._computeLocalSteering(ent, desiredYaw, playerPos, playerSpeed, playerDirX, playerDirZ, playerMountedOrWagon);
            const walkSpd = (steer.yielding ? 2.75 : 1.65) + ((ent.id % 5) * 0.14);
            ent.speed = THREE.MathUtils.lerp(ent.speed, steer.blocked ? 0 : walkSpd, Math.min(1, clampedDt * 5.5));
            ent.yaw += shortestAngleDelta(ent.yaw, steer.steerYaw) * Math.min(1, clampedDt * (steer.yielding ? 9.5 : 6.5));

            const stepX = Math.sin(ent.yaw) * ent.speed * clampedDt;
            const stepZ = Math.cos(ent.yaw) * ent.speed * clampedDt;
            const refEyeY = ent.y + 1.65;

            let moved = false;
            if (!this.collidesHorizontal(ent.x + stepX, refEyeY, ent.z, 0.34, ent.x, ent.z, null)) {
              ent.x += stepX;
              moved = true;
            }
            if (!this.collidesHorizontal(ent.x, refEyeY, ent.z + stepZ, 0.34, ent.x, ent.z, null)) {
              ent.z += stepZ;
              moved = true;
            }
            if (!moved) {
              ent.stuckTimer += clampedDt;
              if (ent.stuckTimer > 1.2) {
                ent.stuckTimer = 0;
                ent.navPath = null;
                if (ent.sched.stroll) ent.strollIdx = (ent.strollIdx + 1) % 8;
              }
              ent.speed = 0;
            } else {
              ent.stuckTimer = 0;
            }
          } else {
            // Only yield if a galloping horse/wagon charges straight at them
            const idleSteer = this._computeLocalSteering(ent, ent.yaw, playerPos, playerSpeed, playerDirX, playerDirZ, playerMountedOrWagon);
            if (idleSteer.yielding) {
              ent.speed = THREE.MathUtils.lerp(ent.speed, 2.6, Math.min(1, clampedDt * 7.0));
              ent.yaw += shortestAngleDelta(ent.yaw, idleSteer.steerYaw) * Math.min(1, clampedDt * 9.0);
              const sx = Math.sin(ent.yaw) * ent.speed * clampedDt;
              const sz = Math.cos(ent.yaw) * ent.speed * clampedDt;
              if (!this.collidesHorizontal(ent.x + sx, ent.y + 1.65, ent.z + sz, 0.34, ent.x, ent.z, null)) {
                ent.x += sx;
                ent.z += sz;
              }
            } else {
              ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 7.5));
              if (hasExplicitYaw) {
                ent.yaw += shortestAngleDelta(ent.yaw, goalYaw) * Math.min(1, clampedDt * 4.0);
              }
            }
          }

          // Subtle polite head-turn toward player when passing close!
          if (distToPlayer < 4.5 && ent.speed < 0.4) {
            const toPlayer = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
            const rel = shortestAngleDelta(ent.yaw, toPlayer);
            if (Math.abs(rel) < 1.1) lookYawOffset = rel * 0.65;
          }

          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
        }
      }

      this._syncNpcWeaponVisuals(ent);
      ent.turnVel = clampedDt > 0.0001 ? shortestAngleDelta(prevYaw, ent.yaw) / clampedDt : 0;

      // 5. 3-Tier Distance Animation LOD (60 Hz near, ~18 Hz mid, ~8 Hz far -> rock-solid 60 FPS!)
      const lodInterval = distToPlayer < 34 ? 0 : (distToPlayer < 72 ? 0.055 : 0.125);
      ent.animAccum += clampedDt;
      const runAnim = ent.animAccum >= lodInterval;
      const animDt = runAnim ? Math.min(ent.animAccum, 0.12) : 0;
      if (runAnim) ent.animAccum = 0;

      if (ent.horseRig && ent.horseRig.group.visible && !isSittingGround) {
        ent.horseRig.group.position.set(ent.x, ent.y, ent.z);
        ent.horseRig.group.rotation.y = ent.yaw;
        if (runAnim) {
          ent.gaitPhase = ent.horseRig.update(animDt, {
            speed: ent.speed,
            turnVel: ent.turnVel,
            grounded: true,
            verticalVel: 0,
            isCreator: false
          });
        }
        const seatPos = ent.horseRig.getRiderAnchorWorldPosition(this._tmpB);
        ent.rig.group.position.set(ent.x + Math.sin(ent.yaw) * 0.05, seatPos.y - ent.rig._pelvisBaseY * 0.20, ent.z + Math.cos(ent.yaw) * 0.05);
        ent.rig.group.rotation.y = ent.yaw;
        if (runAnim) {
          ent.rig.update(animDt, {
            speed: ent.speed,
            turnVel: ent.turnVel,
            grounded: true,
            isMounted: true,
            horseGaitPhase: ent.gaitPhase,
            lookYawOffset,
            isCreator: false
          });
        }
      } else {
        ent.rig.group.position.set(ent.x, ent.y, ent.z);
        ent.rig.group.rotation.y = ent.yaw;
        if (runAnim) {
          ent.rig.update(animDt, {
            speed: ent.speed,
            turnVel: ent.turnVel,
            isSprinting: false,
            grounded: true,
            isMounted: false,
            isSeatedWagon: isSeatedDriver ? 'driver' : null,
            isSittingGround,
            lookYawOffset,
            isCreator: false
          });
        }
      }
    }

    // Flicker active nighttime trail campfires & dehydrate any far campfires
    const nowSec = performance.now() * 0.001;
    for (const [gid, cf] of this._activeCampfires.entries()) {
      const grp = this.npcSim?.groups?.find((g) => g.id === gid);
      if (!grp || grp.mode !== 'camp' || Math.hypot(playerPos.x - grp.x, playerPos.z - grp.z) > DEHYDRATE_RADIUS + 30) {
        if (cf?.group?.parent) cf.group.parent.remove(cf.group);
        this._activeCampfires.delete(gid);
        continue;
      }
      const flick = 1 + Math.sin(nowSec * 15 + gid) * 0.14;
      cf.flame.scale.set(1, flick, 1);
    }

    // 6. Finalize caravan wagon wheel spin, harness traces & driving reins from seated driver's hands to both draft horses!
    for (const rec of this._activeWagons.values()) {
      const { wagon, driverEnt } = rec;
      if (driverEnt && driverEnt.rig && driverEnt.rig.group.visible) {
        const lHand = driverEnt.rig.getLeftHandWorldPosition(this._tmpC);
        const rHand = driverEnt.rig.getRightHandWorldPosition(this._tmpD);
        wagon.updateVisuals(clampedDt, { driverLeftHand: lHand, driverRightHand: rHand });
      } else {
        wagon.updateVisuals(clampedDt);
      }
    }
  }
}

export function createNpcHydrator(scene, npcSim, opts) {
  return new NpcHydrator(scene, npcSim, opts);
}
