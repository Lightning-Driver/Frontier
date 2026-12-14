import * as THREE from 'three';
import { createCharacterRig } from '../character/characterRig.js';
import { createHorseRig } from '../character/horseRig.js';
import { describeCharacterAppearance } from '../character/characterSchema.js';
import { createWagonRig } from '../vehicles/wagonRig.js';
import { buildWeaponMesh } from '../combat/weaponModels.js';
import { buildHipHolsterGroup, buildShoulderSlingGroup } from '../combat/gearModels.js';
import { getTerrainHeight } from '../world/terrain.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { generateNpcCharacterTraits, generateNpcHorseTraits } from './npcAppearance.js';
import { findSettlementPath } from './npcNavGraph.js';
import { NPC_ROLE } from './npcRegistry.js';
import { evaluateNpcSchedule, getTierLayout } from './npcSchedules.js';
import { NPC_JOB, NPC_JOB_META, REL_TYPE } from './npcSocial.js';
import { GROUP_KIND } from './npcWorldSim.js';
import { projectPointOntoRouteProgress } from './npcRoutes.js';
import { CREW_ORDER, INDIVIDUAL_ORDER } from '../herds/herdWorldSim.js';

const MAX_ACTIVE_NPCS = 24;
const MAX_CACHED_RIGS = 32;
const MAX_ACTIVE_HORSES = 13;
const HYDRATE_SETTLEMENT_RADIUS = 148;
const HYDRATE_GROUP_RADIUS = 132;
const DEHYDRATE_RADIUS = 118;

function shortestAngleDelta(from, to) {
  let d = ((to - from + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class NpcHydrator {
  constructor(
    scene,
    npcSim,
    {
      lighting = null,
      getSupportHeight = null,
      collidesHorizontal = null,
      colliders = [],
      terrainStreamer = null,
      npcMemory = null,
      getPlayerSnapshot = null
    } = {}
  ) {
    this.scene = scene;
    this.npcSim = npcSim;
    this.lighting = lighting;
    this.getSupportHeight = getSupportHeight || ((x, z) => getTerrainHeight(x, z));
    this.collidesHorizontal = collidesHorizontal || (() => false);
    this.colliders = colliders || [];
    this.terrainStreamer = terrainStreamer;
    this.npcMemory = npcMemory;
    this.getPlayerSnapshot = getPlayerSnapshot;
    this.herdSim = null;
    this.herdHydrator = null;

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
    this._marshalScanAccum = 0;
    this._calloutCooldown = 0;
    this._lastWitnessToastSec = -999;
    this._hitboxDebug = false;
    this._talkingNpcId = -1;
    this._talkingTimer = 0;
    this._nextAmbushId = 900000;
    this._standoff = null;
    this._standoffCooldown = 0;
    this._wantedStandoffCooldown = 0;
    this.onNpcFireShot = null;
    this.onOutlawAlert = null;
    this.onGunshotNotified = null;
    this.onStandoffStart = null;
    this.onStandoffUpdate = null;
    this.onStandoffEnd = null;
    this.onWitnessAlert = null;

    // Reusable scratch vectors & raycast helpers (zero per-frame GC)
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
    this._tmpC = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._losRay = new THREE.Ray();
    this._losOrigin = new THREE.Vector3();
    this._losDir = new THREE.Vector3();
    this._losHit = new THREE.Vector3();
    this._dynColBuf = [];
  }

  bindWitnessSystems({ npcMemory = null, getPlayerSnapshot = null } = {}) {
    if (npcMemory) this.npcMemory = npcMemory;
    if (getPlayerSnapshot) this.getPlayerSnapshot = getPlayerSnapshot;
  }

  bindHerdSystems(herdSim, herdHydrator) {
    this.herdSim = herdSim || null;
    this.herdHydrator = herdHydrator || null;
  }

  bindStableSystem(stableSystem, wagonManager = null) {
    this.stableSystem = stableSystem || null;
    this.wagonManager = wagonManager || null;
  }

  /**
   * Returns world positions of all hydrated mounted cowboys (hired crew + NPC cattle drives)
   * so HerdHydrator applies realistic herding pressure & stray containment.
   */
  getCowboyRiderPositions() {
    const out = [];
    for (const ent of this.active.values()) {
      if (ent.isDead) continue;
      if (ent.mode === 'player_crew' || ent.group?.kind === GROUP_KIND.COWBOYS) {
        out.push({ x: ent.x, z: ent.z, isHired: ent.mode === 'player_crew', npcId: ent.id });
      }
    }
    return out;
  }

  /**
   * Returns active trail campfire coordinates for cattle branding heat checks.
   */
  getActiveCampfirePositions() {
    const out = [];
    for (const cf of this._activeCampfires.values()) {
      if (cf?.group) out.push({ x: cf.group.position.x, z: cf.group.position.z });
    }
    return out;
  }

  /**
   * 46m reticle look-at scan for hired cowboys so the Trail Boss can aim at a rider at a gallop
   * and issue Go / Stay / Fetch Stray / Follow orders via [Z]!
   */
  getReticleCowboyTarget(camPos, camDir, maxDist = 46) {
    if (!this.herdSim || this.herdSim.hiredCowboyIds.length === 0) return null;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < this.herdSim.hiredCowboyIds.length; i++) {
      const id = this.herdSim.hiredCowboyIds[i];
      const ent = this.active.get(id);
      if (!ent || ent.isDead) continue;
      const dx = ent.x - camPos.x;
      const dy = (ent.y + 1.55) - camPos.y;
      const dz = ent.z - camPos.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist > maxDist || dist < 1.2) continue;
      const dot = (dx * camDir.x + dy * camDir.y + dz * camDir.z) / dist;
      if (dot < 0.94) continue;
      const score = (1 - dot) * dist;
      if (score < bestScore) {
        bestScore = score;
        best = ent;
      }
    }
    if (!best) return null;
    const indiv = this.herdSim.cowboyOrders.get(best.id);
    const statusLabel = indiv ? (indiv.label || indiv.order.toUpperCase()) : (this.herdSim.crewOrder || 'FLANK').toUpperCase();
    return {
      kind: 'cowboy',
      npcId: best.id,
      entity: best,
      title: best.profile?.fullName || `Cowboy #${best.id}`,
      subtitle: `Hired Hand · ${statusLabel} · [Z] Command`
    };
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

  _getNpcDrawDuration(ent) {
    const isLongarm = ent?.weaponId && ent.weaponId !== 'revolver_colt';
    const base = isLongarm ? 0.96 : 0.68;
    const isSkilled =
      ent?.profile?.job === NPC_JOB.MARSHAL ||
      ent?.profile?.job === NPC_JOB.CARAVAN_GUARD ||
      ent?.group?.kind === GROUP_KIND.MARSHAL ||
      ent?.group?.kind === GROUP_KIND.OUTLAW ||
      ent?.ambushOnly;
    return isSkilled ? base * 0.80 : base * 1.08;
  }

  _requestNpcDraw(ent) {
    if (!ent || !ent.isArmed || ent.isDead) return;
    if (ent.drawState === 'ready' || ent.drawState === 'drawing') return;
    ent.drawDuration = this._getNpcDrawDuration(ent);
    ent.drawState = 'drawing';
    if (ent.drawState !== 'holstering') {
      ent.drawProgress = Math.max(0, ent.drawProgress || 0);
    }
  }

  _requestNpcHolster(ent) {
    if (!ent || !ent.isArmed) return;
    if (ent.drawState === 'holstered' || ent.drawState === 'holstering') return;
    ent.drawDuration = this._getNpcDrawDuration(ent) * 0.8;
    ent.drawState = 'holstering';
  }

  _tickNpcDraw(ent, dt) {
    if (!ent || !ent.isArmed || ent.isDead) return;
    const dur = Math.max(0.25, ent.drawDuration || 0.72);
    if (ent.drawState === 'drawing') {
      ent.drawProgress = Math.min(1, (ent.drawProgress || 0) + dt / dur);
      if (ent.drawProgress >= 1) {
        ent.drawProgress = 1;
        ent.drawState = 'ready';
      }
    } else if (ent.drawState === 'holstering') {
      ent.drawProgress = Math.max(0, (ent.drawProgress || 1) - dt / dur);
      if (ent.drawProgress <= 0) {
        ent.drawProgress = 0;
        ent.drawState = 'holstered';
      }
    }
  }

  _syncNpcWeaponVisuals(ent) {
    const gear = ent?.weaponGear;
    if (!gear) return;
    const grabT = gear.isSidearm ? 0.45 : 0.48;
    const inHand =
      !ent.isDead &&
      (ent.drawState === 'ready' ||
        ((ent.drawState === 'drawing' || ent.drawState === 'holstering') && (ent.drawProgress || 0) >= grabT));

    gear.handWeapon.group.visible = inHand;
    if (gear.handWeapon.flash) {
      gear.handWeapon.flash.visible = inHand && ent.muzzleFlashTimer > 0;
    }

    if (gear.hipHolster) {
      gear.hipHolster.group.visible = true;
      gear.hipHolster.revolverMesh.visible = !inHand;
    }
    if (gear.shoulderSling) {
      gear.shoulderSling.group.visible = true;
      gear.shoulderSling.rifleMesh.visible = !inHand && gear.weaponId === 'carbine_rifle';
      gear.shoulderSling.shotgunMesh.visible = !inHand && gear.weaponId === 'coach_shotgun';
    }
  }

  /**
   * Computes diurnal lighting visibility (1.0 daylight, 0.72 dawn/dusk, 0.44 night).
   */
  getLightingVisibility() {
    const h = this.lighting ? this.lighting.timeHours : 12;
    if (h >= 7.0 && h <= 17.5) return 1.0;
    if ((h >= 5.5 && h < 7.0) || (h > 17.5 && h <= 19.8)) return 0.72;
    return 0.44;
  }

  /**
   * Fast AABB + terrain ridge raycast: ensures NPCs CANNOT see through building walls,
   * solid fences, boulders, or hills!
   */
  hasUnobstructedLineOfSight(ax, ay, az, bx, by, bz) {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.4) return true;

    const invD = 1 / dist;
    this._losOrigin.set(ax, ay, az);
    this._losDir.set(dx * invD, dy * invD, dz * invD);
    this._losRay.set(this._losOrigin, this._losDir);

    const maxHitDist = dist - 0.35;
    const midX = (ax + bx) * 0.5;
    const midZ = (az + bz) * 0.5;
    const halfSpan = dist * 0.5 + 14;

    // 1. Static settlement walls, building colliders & solid props
    for (let i = 0; i < this.colliders.length; i++) {
      const box = this.colliders[i];
      // Fast 2D cull before full ray-AABB intersection
      if (box.max.x < midX - halfSpan || box.min.x > midX + halfSpan) continue;
      if (box.max.z < midZ - halfSpan || box.min.z > midZ + halfSpan) continue;
      // Ignore very low curbs/steps below waist height that wouldn't block eye-to-chest sight
      if (box.max.y < Math.min(ay, by) - 0.35) continue;
      if (this._losRay.intersectBox(box, this._losHit)) {
        const hd = this._losOrigin.distanceTo(this._losHit);
        if (hd > 0.25 && hd < maxHitDist) return false;
      }
    }

    // 2. Dynamic terrain boulders/trees
    if (this.terrainStreamer?.getNearbyColliders) {
      const nearCols = this.terrainStreamer.getNearbyColliders(midX, midZ, this._dynColBuf);
      for (let i = 0; i < nearCols.length; i++) {
        const box = nearCols[i];
        if (box.max.y < Math.min(ay, by) - 0.35) continue;
        if (this._losRay.intersectBox(box, this._losHit)) {
          const hd = this._losOrigin.distanceTo(this._losHit);
          if (hd > 0.25 && hd < maxHitDist) return false;
        }
      }
    }

    // 3. Terrain hillcrest check every 4.5m
    for (let t = 4.5; t < maxHitDist; t += 4.5) {
      const sx = ax + this._losDir.x * t;
      const sy = ay + this._losDir.y * t;
      const sz = az + this._losDir.z * t;
      if (sy < getTerrainHeight(sx, sz) - 0.15) return false;
    }

    return true;
  }

  /**
   * Strict NPC vision test: forward horizontal FOV cone + distance + unobstructed wall/terrain LOS!
   * NPCs CANNOT see behind their back or through solid walls.
   */
  canNpcSeePlayer(ent, playerPos, { maxDist = 34, fovCos = 0.28, allowCloseBackBump = false } = {}) {
    if (!ent || ent.isDead || !playerPos) return false;
    const vis = this.getLightingVisibility();
    const effMaxDist = maxDist * (0.58 + 0.42 * vis);

    const dx = playerPos.x - ent.x;
    const dz = playerPos.z - ent.z;
    const dist2D = Math.hypot(dx, dz);
    if (dist2D > effMaxDist) return false;

    if (dist2D > 0.05) {
      const fx = Math.sin(ent.yaw);
      const fz = Math.cos(ent.yaw);
      const dot = (fx * dx + fz * dz) / dist2D;
      if (dot < fovCos && !(allowCloseBackBump && dist2D < 1.1)) {
        return false;
      }
    }

    return this.hasUnobstructedLineOfSight(
      ent.x,
      ent.y + 1.56,
      ent.z,
      playerPos.x,
      playerPos.y - 0.32,
      playerPos.z
    );
  }

  /**
   * When an NPC actually spots a threat or crime, they shout a warning — nearby NPCs within earshot
   * turn around to investigate the shout and can THEN spot the player with genuine FOV + LOS!
   */
  alertNearbyNpcCallout(callerEnt, targetPos, shoutText = '', radius = 24) {
    if (!callerEnt || !targetPos) return;
    if (shoutText && this._calloutCooldown <= 0) {
      this._calloutCooldown = 2.8;
      this.onOutlawAlert?.(`${callerEnt.profile?.fullName || 'Bystander'}: "${shoutText}"`);
    }
    for (const other of this.active.values()) {
      if (other.isDead || other.id === callerEnt.id) continue;
      if (other.combatState === 'hostile' || other.combatState === 'held_up' || other.combatState === 'witness_fleeing') continue;
      const d = Math.hypot(other.x - callerEnt.x, other.z - callerEnt.z);
      if (d <= radius) {
        other.investigatePos = { x: targetPos.x, z: targetPos.z };
        other.investigateTimer = 5.5;
      }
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

    // 0. Always hydrate the player's hired cowboy crew first so they NEVER disappear on the trail!
    if (this.herdSim && this.herdSim.hiredCowboyIds.length > 0) {
      for (let c = 0; c < this.herdSim.hiredCowboyIds.length; c++) {
        const cid = this.herdSim.hiredCowboyIds[c];
        if (this.npcSim.registry.health[cid] <= 0) continue;
        desired.set(cid, {
          id: cid,
          mode: 'player_crew',
          crewIdx: c,
          group: null,
          memberIdx: c,
          priorityDist: -100 + c
        });
      }
    }

    // 1. Check nearby Roaming Groups first (highest priority when you intercept a caravan/patrol/outlaws!)
    const activeGroupIds = new Set();
    for (let i = 0; i < this.npcSim.groups.length; i++) {
      const g = this.npcSim.groups[i];
      const dist = Math.hypot(playerPos.x - g.x, playerPos.z - g.z);
      if (dist > HYDRATE_GROUP_RADIUS) continue;
      activeGroupIds.add(g.id);

      // Neutral trail sighting: passing caravans/travelers quietly notice if the player is leading extra horses OR hauling a wagon!
      // They don't suspect anything on the trail—only if they later reach a town with an unsolved horse/wagon theft.
      if (
        dist <= 52 &&
        g.kind !== GROUP_KIND.OUTLAW &&
        (g.mode === 'migrate' || g.mode === 'patrol') &&
        this.getPlayerSnapshot
      ) {
        const nowSec = performance.now() * 0.001;
        if (!g._lastTrailSightingSec || nowSec - g._lastTrailSightingSec > 90) {
          const extraHorses = (this.stableSystem?.playerExtraHorses || []).filter((h) => !h.isDelivery);
          const nearPlayerWagon = this.wagonManager?.findNearestPlayerWagon?.(playerPos, 24) || null;
          if (extraHorses.length > 0 || nearPlayerWagon) {
            g._lastTrailSightingSec = nowSec;
            if (!g.carriedSightings) g.carriedSightings = [];
            g.carriedSightings.push({
              playerVisible: this.getPlayerSnapshot(),
              extraHorseCount: extraHorses.length,
              stolenCount: extraHorses.filter((h) => h.record?.isStolen).length,
              hasWagon: Boolean(nearPlayerWagon),
              wagonType: nearPlayerWagon?.spec?.id || null,
              wagonName: nearPlayerWagon?.spec?.name || null,
              distance: dist,
              visibility: dist < 24 ? 0.95 : 0.78,
              x: playerPos.x,
              z: playerPos.z,
              simDay: this.npcSim?.simDays || 1.0
            });
            if (g.carriedSightings.length > 6) g.carriedSightings.shift();
          }
        }
      }

      // Hydrate a rolling Prairie Schooner or Buckboard ONLY if this caravan actually rented one from a town's finite yard!
      const isWagonGroup = (g.kind === GROUP_KIND.CARAVAN || g.kind === GROUP_KIND.MERCHANT) && g.hasRentedWagon !== false;
      if (isWagonGroup && !this._activeWagons.has(g.id) && this._activeWagons.size < 3) {
        const y = this.getSupportHeight(g.x, g.z, 20);
        const yaw = Math.atan2(g.dirX, g.dirZ);
        const wType = g.rentedWagonType || (g.kind === GROUP_KIND.MERCHANT && g.cargoValue < 70 ? 'buckboard' : 'prairie_schooner');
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
      if (!desc || (desc.mode !== 'player_crew' && dist > DEHYDRATE_RADIUS)) {
        this._dehydrateNpc(id);
      } else {
        // Update live descriptor (schedule phase or roaming group ref)
        const prevMode = ent.mode;
        ent.mode = desc.mode;
        ent.locationMeta = desc.locationMeta || null;
        ent.group = desc.group || null;
        ent.memberIdx = desc.memberIdx ?? 0;
        if (desc.crewIdx !== undefined) ent.crewIdx = desc.crewIdx;
        if (desc.sched) ent.sched = desc.sched;
        // If just hired as a player cowboy while already hydrated in town, lazily mount them up!
        if (ent.mode === 'player_crew' && prevMode !== 'player_crew' && !ent.horseRig) {
          const hTraits = generateNpcHorseTraits(ent.profile.seed, false);
          const horseRig = createHorseRig(hTraits);
          horseRig.setHitboxDebugVisible(this._hitboxDebug);
          horseRig.group.position.set(ent.x, ent.y, ent.z);
          horseRig.group.rotation.y = ent.yaw;
          this.scene.add(horseRig.group);
          ent.horseRig = horseRig;
          const cached = this._rigCache.get(id);
          if (cached) cached.horseRig = horseRig;
        }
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

    // Lazily attach a HorseRig if this NPC is part of a mounted roaming group or hired cowboy crew!
    const wantsHorse =
      desc.mode === 'player_crew' ||
      (desc.mode === 'roaming' && this._needsHorseForGroup(desc.group, desc.memberIdx));
    if (wantsHorse && !cached.horseRig && (desc.mode === 'player_crew' || this._countActiveHorses() < MAX_ACTIVE_HORSES)) {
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
    if (desc.mode === 'player_crew') {
      const pHerd = this.herdSim?.getPlayerHerd?.();
      const baseX = pHerd ? pHerd.x : (this._lastPlayerPos?.x || 0);
      const baseZ = pHerd ? pHerd.z : (this._lastPlayerPos?.z || 0);
      const ang = (desc.crewIdx || 0) * 1.45;
      initX = baseX + Math.cos(ang) * 9.5;
      initZ = baseZ + Math.sin(ang) * 9.5;
      initYaw = ang;
    } else if (desc.mode === 'roaming' && desc.group) {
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
      crewIdx: desc.crewIdx ?? 0,
      orbitAngle: ((id * 1.618) % (Math.PI * 2)),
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
      // Combat, Draw Animation, Holdup & Witness state
      hp: 100,
      isDead: false,
      bleeding: 0,
      combatState: 'calm', // 'calm' | 'standoff' | 'held_up' | 'witness_fleeing' | 'fleeing' | 'hostile'
      panicTimer: 0,
      fireCooldown: 1.4 + (id % 4) * 0.35,
      muzzleFlashTimer: 0,
      isArmed: loadout.isArmed,
      weaponId: loadout.weaponId,
      weaponGear,
      drawState: 'holstered', // 'holstered' | 'drawing' | 'ready' | 'holstering'
      drawProgress: 0,
      drawDuration: 0.72,
      wasHostileFirst: false,
      heldUpTimer: 0,
      heldUpNerve: 0,
      heldUpRobbed: false,
      witnessingCrime: null,
      investigatePos: null,
      investigateTimer: 0,
      standoffRole: null, // 'lead' | 'backup' | null
      standoffFlankAngle: 0,
      outlawWarned: false,
      ambushOnly: false
    };

    entity.rig.group.rotation.x = 0;
    entity.rig.group.rotation.z = 0;
    entity.rig.setAimingPose(false, false);
    entity.rig.setDrawPose(false);
    entity.rig.setHandsUpPose(false);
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
   * Respects self-defense (outlaws or NPCs who turned hostile first do NOT count as crimes).
   */
  applyNpcBallisticHit(ent, impact, shooterPos = null, { isPlayerShot = true } = {}) {
    if (!ent || ent.isDead || !impact) return { killed: false };
    const wasNonHostileTarget =
      ent.group?.kind !== GROUP_KIND.OUTLAW &&
      !ent.ambushOnly &&
      !ent.wasHostileFirst &&
      ent.combatState !== 'hostile';

    ent.hp = Math.max(0, ent.hp - impact.damage);
    ent.bleeding = Math.min(14, ent.bleeding + (impact.bleedRate || 0) * 0.16);

    if (impact.isFatal || ent.hp <= 0) {
      this._killNpcEntity(ent);
      if (isPlayerShot && wasNonHostileTarget && shooterPos) {
        this.reportCrime({ crime: 'murder', pos: { x: ent.x, y: ent.y + 1.4, z: ent.z }, targetEnt: ent, playerPos: shooterPos });
      }
      return { killed: true };
    }

    if (isPlayerShot && wasNonHostileTarget && shooterPos) {
      this.reportCrime({ crime: 'assault', pos: { x: ent.x, y: ent.y + 1.4, z: ent.z }, targetEnt: ent, playerPos: shooterPos });
    }

    if (ent.isArmed) {
      ent.combatState = 'hostile';
      this._requestNpcDraw(ent);
      ent.fireCooldown = Math.min(ent.fireCooldown, 0.85);
      this._syncNpcWeaponVisuals(ent);
    } else {
      ent.combatState = 'fleeing';
      ent.panicTimer = 18.0;
      if (shooterPos) {
        ent.yaw = Math.atan2(ent.x - shooterPos.x, ent.z - shooterPos.z);
      }
    }

    // Rally nearby armed defenders, groupmates, and armed kin who see or hear the shot!
    const kinIds = new Set(this.npcSim?.social?.getFriendlyCompanionIds?.(ent.id) || []);
    for (const other of this.active.values()) {
      if (other.isDead || other.id === ent.id) continue;
      if (other.combatState === 'held_up' && other.id !== ent.id) {
        // Shooting someone during a holdup snaps nearby armed victims out of paralysis!
        if (other.isArmed) {
          other.combatState = 'hostile';
          this._requestNpcDraw(other);
          other.fireCooldown = 0.65 + Math.random() * 0.45;
        } else {
          other.combatState = 'witness_fleeing';
        }
        continue;
      }
      const d = Math.hypot(other.x - ent.x, other.z - ent.z);
      const sameGroup = Boolean(ent.group && other.group === ent.group);
      const isKin = kinIds.has(other.id);
      if (other.isArmed && (sameGroup || isKin || d < 32)) {
        if (shooterPos && d > 14 && !this.canNpcSeePlayer(other, shooterPos, { maxDist: 36, fovCos: -1 })) {
          // Behind a wall -> turns to investigate first rather than magically x-ray shooting!
          other.investigatePos = { x: shooterPos.x, z: shooterPos.z };
          other.investigateTimer = 7.0;
          continue;
        }
        other.combatState = 'hostile';
        this._requestNpcDraw(other);
        other.fireCooldown = Math.min(other.fireCooldown || 1.2, 0.85 + Math.random() * 0.55);
        this._syncNpcWeaponVisuals(other);
      } else if (!other.isArmed && d < 26) {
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
    ent.deathTime = performance.now() * 0.001;
    ent.hp = 0;
    ent.speed = 0;
    ent.combatState = 'calm';
    ent.witnessingCrime = null;
    ent.muzzleFlashTimer = 0;
    ent.rig.setAimingPose(false, false);
    ent.rig.setDrawPose(false);
    ent.rig.setHandsUpPose(false);
    this._syncNpcWeaponVisuals(ent);
    // Lay rig cleanly onto the ground
    ent.rig.group.rotation.x = -Math.PI * 0.48;
    ent.rig.group.position.y = ent.y + 0.18;
    ent.activityLabel = 'Fallen';
  }

  /**
   * Returns active fallen NPC carcasses with world position & deathTime for age-based circling vultures.
   */
  getActiveCarcasses(out = []) {
    for (const ent of this.active.values()) {
      if (!ent.isDead) continue;
      out.push({
        id: `npc_${ent.id}`,
        x: ent.x,
        y: ent.y,
        z: ent.z,
        deathTime: ent.deathTime || 0,
        kind: 'human'
      });
    }
    return out;
  }

  /**
   * Alerts nearby hydrated NPCs to gunfire: NPCs within earshot turn toward the sound;
   * armed defenders & outlaws with LOS visibly draw iron; unarmed civilians scatter.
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
        ent.wasHostileFirst = true;
        ent.combatState = 'hostile';
        this._requestNpcDraw(ent);
        ent.fireCooldown = Math.min(ent.fireCooldown, 0.9 + Math.random() * 0.6);
        this._syncNpcWeaponVisuals(ent);
      } else if (ent.isArmed && d < 42) {
        const hasLos = this.hasUnobstructedLineOfSight(ent.x, ent.y + 1.56, ent.z, originPos.x, originPos.y - 0.2, originPos.z);
        if (!hasLos && d > 12) {
          ent.investigatePos = { x: originPos.x, z: originPos.z };
          ent.investigateTimer = 7.0;
          continue;
        }
        if (ent.combatState !== 'hostile') ralliedDefenders++;
        ent.combatState = 'hostile';
        this._requestNpcDraw(ent);
        ent.fireCooldown = Math.min(ent.fireCooldown, 0.95 + Math.random() * 0.7);
        this._syncNpcWeaponVisuals(ent);
      } else if (!ent.isArmed && d < 34) {
        ent.combatState = 'fleeing';
        ent.panicTimer = 14.0;
      }
    }
    if (ralliedDefenders > 0) {
      this.onOutlawAlert?.(
        ralliedDefenders > 1
          ? `${ralliedDefenders} armed locals are drawing weapons — take cover!`
          : `An armed local is reaching for iron — take cover!`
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
    if (so.isWantedConfrontation) {
      this._wantedStandoffCooldown = reason === 'paid_bounty' || reason === 'bluffed' ? 45.0 : 16.0;
    }

    const leadEnt = this.active.get(so.leadId) || null;
    const allIds = [so.leadId, ...so.backupIds];
    const escalate = reason === 'escalated' || reason === 'timeout';

    for (let i = 0; i < allIds.length; i++) {
      const ent = this.active.get(allIds[i]);
      if (!ent || ent.isDead) continue;
      ent.standoffRole = null;
      if (escalate && ent.isArmed) {
        ent.combatState = 'hostile';
        this._requestNpcDraw(ent);
        ent.fireCooldown = 0.55 + Math.random() * 0.65;
      } else if (ent.combatState === 'standoff') {
        ent.combatState = 'calm';
        this._requestNpcHolster(ent);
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

    this.onStandoffEnd?.({
      reason,
      leadEnt,
      backupCount: so.backupIds.size,
      isWantedConfrontation: Boolean(so.isWantedConfrontation),
      witnessMatch: so.witnessMatch || null
    });
  }

  _getCurrentSettlementMeta(x, z) {
    const settlements = this.npcSim?.macroWorld?.settlements;
    if (!settlements) return null;
    for (let i = 0; i < settlements.length; i++) {
      const s = settlements[i];
      const rad = (s.radius || 90) + 26;
      const dx = x - s.x;
      const dz = z - s.z;
      if (dx * dx + dz * dz <= rad * rad) return s;
    }
    return null;
  }

  _isInSettlement(x, z) {
    return Boolean(this._getCurrentSettlementMeta(x, z));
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

  /**
   * Reports a crime (murder, assault, holdup, horse_theft, wagon_theft) with STRICT NPC FOV + wall LOS checks.
   * Nobody behind a wall or facing away witnesses it unless another witness calls out & makes them turn around!
   * Living witnesses must survive & escape (or reach a Marshal/town) before the description commits to memory.
   */
  reportCrime({ crime = 'theft', pos = null, targetEnt = null, playerPos = null, stolenLabel = '' } = {}) {
    if (!playerPos) return { witnessed: false, witnessCount: 0 };
    const snap = this.getPlayerSnapshot ? this.getPlayerSnapshot() : null;
    const vis = this.getLightingVisibility();
    const nearSettlement = this._getCurrentSettlementMeta(playerPos.x, playerPos.z) || this.npcSim?._nearestSettlement?.(playerPos.x, playerPos.z)?.settlement || null;
    const inTown = this._isInSettlement(playerPos.x, playerPos.z);

    const witnesses = [];
    const maxSight = crime === 'murder' || crime === 'assault' ? 38 : 30;
    for (const ent of this.active.values()) {
      if (ent.isDead || ent === targetEnt) continue;
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw) continue;

      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      const sawDirect = this.canNpcSeePlayer(ent, playerPos, { maxDist: maxSight, fovCos: 0.25 });
      if (sawDirect) {
        witnesses.push({ ent, dist: d });
      } else if ((crime === 'murder' || crime === 'assault') && d < 24) {
        // Heard loud gunshot nearby -> turns around to look!
        ent.investigatePos = { x: playerPos.x, z: playerPos.z };
        ent.investigateTimer = 6.0;
      }
    }

    if (witnesses.length === 0) {
      return { witnessed: false, witnessCount: 0 };
    }

    // Nearest witness shouts a callout, turning other nearby NPCs around!
    witnesses.sort((a, b) => a.dist - b.dist);
    const primary = witnesses[0].ent;
    const shoutMap = {
      horse_theft: `Stop! Someone's stealing ${stolenLabel || 'a horse'}!`,
      wagon_theft: `Hey! Stop that wagon thief!`,
      holdup: `Help! Armed holdup!`,
      murder: `Murder! Somebody shot ${targetEnt?.profile?.firstName || 'someone'}!`,
      assault: `Watch out — they're shooting folks!`,
      theft: `Stop, thief!`
    };
    this.alertNearbyNpcCallout(primary, playerPos, shoutMap[crime] || 'Stop them!', 26);

    const crimeBatchId = `${crime}_${Math.floor(performance.now())}`;
    for (let i = 0; i < witnesses.length; i++) {
      const { ent, dist } = witnesses[i];
      const isLaw = ent.profile?.job === NPC_JOB.MARSHAL || ent.group?.kind === GROUP_KIND.MARSHAL;
      const isHeldUpVictim = ent.combatState === 'held_up';
      const draft = {
        batchId: crimeBatchId,
        crime,
        settlementId: nearSettlement?.id || null,
        locationName: nearSettlement?.name || 'the Frontier',
        groupId: ent.group?.id ?? -1,
        x: pos?.x ?? playerPos.x,
        z: pos?.z ?? playerPos.z,
        playerVisible: snap,
        distance: dist,
        visibility: vis,
        escapeTimer: isLaw ? 2.2 : (inTown ? 4.2 : 9.5),
        originX: ent.x,
        originZ: ent.z,
        committed: false
      };

      // Don't downgrade a higher-severity witnessed crime already being carried
      if (!ent.witnessingCrime || ent.witnessingCrime.crime === 'brandishing') {
        ent.witnessingCrime = draft;
      }

      if (!isHeldUpVictim) {
        if (isLaw && ent.isArmed) {
          ent.combatState = 'hostile';
          this._requestNpcDraw(ent);
          ent.fireCooldown = Math.min(ent.fireCooldown || 1.1, 0.85);
        } else if (crime === 'horse_theft' || crime === 'wagon_theft' || crime === 'theft') {
          if (ent.isArmed && (ent.profile?.job === NPC_JOB.STABLEHAND || ent.profile?.job === NPC_JOB.CARAVAN_GUARD || dist < 14)) {
            ent.combatState = 'hostile';
            this._requestNpcDraw(ent);
            ent.fireCooldown = 1.0 + Math.random() * 0.5;
          } else {
            ent.combatState = 'witness_fleeing';
            ent.panicTimer = 14.0;
          }
        } else if (!ent.isArmed) {
          ent.combatState = 'witness_fleeing';
          ent.panicTimer = 16.0;
        }
      }
    }

    const nowSec = performance.now() * 0.001;
    if (nowSec - this._lastWitnessToastSec > 2.2) {
      this._lastWitnessToastSec = nowSec;
      this.onWitnessAlert?.(
        `Witnessed (${witnesses.length})! ${inTown ? 'Stop them before word reaches the Marshal!' : 'A witness is fleeing to report your description!'}`
      );
    }

    return { witnessed: true, witnessCount: witnesses.length };
  }

  _commitWitnessReport(ent) {
    const wc = ent?.witnessingCrime;
    if (!wc || wc.committed) return;
    wc.committed = true;

    // Prevent duplicate reports for the same crime batch from multiple fleeing witnesses
    for (const other of this.active.values()) {
      if (other.witnessingCrime && other.witnessingCrime.batchId === wc.batchId) {
        other.witnessingCrime.committed = true;
      }
    }

    if (!this.npcMemory?.recordWitnessCrime) return;
    const report = this.npcMemory.recordWitnessCrime(ent.id, {
      settlementId: wc.settlementId,
      locationName: wc.locationName,
      groupId: wc.groupId,
      x: wc.x,
      z: wc.z,
      playerVisible: wc.playerVisible,
      crime: wc.crime,
      distance: wc.distance,
      visibility: wc.visibility,
      nowSec: performance.now() * 0.001,
      simDay: this.npcSim?.simDays || 1.0
    });
    if (report) {
      // Attach report to the witness's roaming group so fleeing caravans physically carry it to the next town!
      if (ent.group) {
        if (!ent.group.carriedReportIds) ent.group.carriedReportIds = new Set();
        ent.group.carriedReportIds.add(report.id);
      }
      // Only show immediate "Witness reported..." alert if the crime happened inside a town!
      // Out in the wilderness, fleeing witnesses must physically reach a settlement before town rumors start.
      if (wc.settlementId) {
        this.onOutlawAlert?.(
          `Witness reported ${report.crimeLabel} in ${report.locationName}: "${report.description}"`
        );
      }
    }
  }

  /**
   * Returns count of nearby non-hostile NPCs who can be held up right now if the player calls a holdup ([C]).
   */
  getNearbyHoldupCount(playerPos, playerLookDir = null) {
    if (!playerPos) return 0;
    let count = 0;
    for (const ent of this.active.values()) {
      if (ent.isDead || ent.combatState === 'hostile' || ent.combatState === 'held_up') continue;
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw) continue;
      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      if (d > 14.0) continue;
      if (!this.hasUnobstructedLineOfSight(playerPos.x, playerPos.y - 0.15, playerPos.z, ent.x, ent.y + 1.4, ent.z)) {
        continue;
      }
      if (playerLookDir && d > 4.5) {
        const dx = ent.x - playerPos.x;
        const dz = ent.z - playerPos.z;
        const dot = (dx * playerLookDir.x + dz * playerLookDir.z) / Math.max(0.001, d);
        if (dot < 0.25) continue;
      }
      count++;
    }
    return count;
  }

  /**
   * Player calls a live Holdup ([C]) while holding a firearm!
   * Makes nearby NPCs freeze & put their hands up nervously instead of instant-drawing,
   * because the player already has the drop on them and could shoot instantly.
   */
  triggerPlayerHoldup(playerPos, playerLookDir = null, { isAiming = false, weaponId = 'revolver_colt' } = {}) {
    if (!playerPos) return { ok: false };
    const snap = this.getPlayerSnapshot ? this.getPlayerSnapshot() : null;
    const vis = this.getLightingVisibility();
    const nearSettlement = this._getCurrentSettlementMeta(playerPos.x, playerPos.z) || this.npcSim?._nearestSettlement?.(playerPos.x, playerPos.z)?.settlement || null;
    const inTown = this._isInSettlement(playerPos.x, playerPos.z);

    const victims = [];
    for (const ent of this.active.values()) {
      if (ent.isDead || ent.combatState === 'hostile') continue;
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw) continue;
      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      if (d > 14.5) continue;
      if (!this.hasUnobstructedLineOfSight(playerPos.x, playerPos.y - 0.15, playerPos.z, ent.x, ent.y + 1.4, ent.z)) {
        continue;
      }
      // Must be roughly in front of the player (or very close within 5m)
      if (playerLookDir && d > 5.0) {
        const dx = ent.x - playerPos.x;
        const dz = ent.z - playerPos.z;
        const dot = (dx * playerLookDir.x + dz * playerLookDir.z) / Math.max(0.001, d);
        if (dot < 0.2) continue;
      }
      victims.push({ ent, dist: d });
    }

    if (victims.length === 0) {
      return { ok: false, reason: 'No one in sight close enough to hold up.' };
    }

    // Cancel any polite gun-warning standoff if you seize the initiative and hold them up!
    if (this._standoff && !this._standoff.isWantedConfrontation) {
      this._standoff = null;
      this._standoffCooldown = 5.0;
      this.onStandoffEnd?.({ reason: 'holdup_seized', leadEnt: null, backupCount: 0 });
    }

    const batchId = `holdup_${Math.floor(performance.now())}`;
    let frozeCount = 0;
    let resistedCount = 0;

    for (let i = 0; i < victims.length; i++) {
      const { ent, dist } = victims[i];
      const reg = this.npcSim?.registry;
      const nerve = reg && ent.id < reg.poolSize ? reg.nerve[ent.id] : 50;
      const isLaw = ent.profile?.job === NPC_JOB.MARSHAL || ent.group?.kind === GROUP_KIND.MARSHAL;

      // Only an already-drawn Marshal/gunfighter at range (>8m) dares resist immediately;
      // holstered NPCs know you have the drop on them and freeze nervously with hands up!
      const alreadyDrawn = ent.drawState === 'ready';
      const refuses = alreadyDrawn && isLaw && dist > 7.5 && nerve >= 72 && !isAiming;
      if (refuses) {
        ent.combatState = 'hostile';
        ent.fireCooldown = 0.7;
        resistedCount++;
        continue;
      }

      ent.combatState = 'held_up';
      ent.standoffRole = null;
      ent.heldUpTimer = 0;
      ent.heldUpNerve = 0;
      ent.heldUpRobbed = false;
      this._requestNpcHolster(ent);
      ent.rig.setAimingPose(false, false);
      ent.rig.setHandsUpPose(true, 0.78);
      ent.activityLabel = 'Hands up! (Held up — Press [E] to demand)';

      // Victim observes you (respecting mask & lighting!) and will report if they escape alive later!
      ent.witnessingCrime = {
        batchId,
        crime: 'holdup',
        settlementId: nearSettlement?.id || null,
        locationName: nearSettlement?.name || 'the Frontier',
        groupId: ent.group?.id ?? -1,
        x: playerPos.x,
        z: playerPos.z,
        playerVisible: snap,
        distance: dist,
        visibility: vis,
        escapeTimer: inTown ? 4.5 : 9.0,
        originX: ent.x,
        originZ: ent.z,
        committed: false
      };
      frozeCount++;
    }

    // Any OTHER NPCs nearby who happen to have FOV + LOS on the holdup notice it and react!
    for (const other of this.active.values()) {
      if (other.isDead || other.combatState === 'held_up' || other.combatState === 'hostile') continue;
      const isOutlaw = other.group?.kind === GROUP_KIND.OUTLAW || other.ambushOnly;
      if (isOutlaw) continue;
      if (this.canNpcSeePlayer(other, playerPos, { maxDist: 28, fovCos: 0.25 })) {
        this.alertNearbyNpcCallout(other, playerPos, 'Holdup! Somebody get the Marshal!', 24);
        other.witnessingCrime = {
          batchId,
          crime: 'holdup',
          settlementId: nearSettlement?.id || null,
          locationName: nearSettlement?.name || 'the Frontier',
          groupId: other.group?.id ?? -1,
          x: playerPos.x,
          z: playerPos.z,
          playerVisible: snap,
          distance: Math.hypot(playerPos.x - other.x, playerPos.z - other.z),
          visibility: vis,
          escapeTimer: inTown ? 3.8 : 8.5,
          originX: other.x,
          originZ: other.z,
          committed: false
        };
        if (other.isArmed && (other.profile?.job === NPC_JOB.MARSHAL || other.group?.kind === GROUP_KIND.MARSHAL)) {
          other.combatState = 'hostile';
          this._requestNpcDraw(other);
        } else if (!other.isArmed) {
          other.combatState = 'witness_fleeing';
          other.panicTimer = 14.0;
        }
      }
    }

    return {
      ok: true,
      frozeCount,
      resistedCount,
      message:
        frozeCount > 0
          ? `Holdup called! ${frozeCount} froze with hands up — keep your gun trained on them or press [E] to rob!`
          : 'The lawman refused to freeze — take cover!'
    };
  }

  /**
   * Periodic check (~1.2 Hz): Town Marshals & roaming Marshal Posses inspect visible passersby
   * against witness descriptions that have physically reached their town/posse!
   */
  _updateMarshalRecognition(dt, playerPos) {
    if (this._wantedStandoffCooldown > 0) {
      this._wantedStandoffCooldown = Math.max(0, this._wantedStandoffCooldown - dt);
    }
    this._marshalScanAccum += dt;
    if (this._marshalScanAccum < 0.85) return;
    this._marshalScanAccum = 0;

    if (this._standoff || this._wantedStandoffCooldown > 0 || !this.npcMemory || !this.getPlayerSnapshot) return;
    // Skip if already in active gunfight
    for (const ent of this.active.values()) {
      if (!ent.isDead && ent.combatState === 'hostile' && Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z) < 48) {
        return;
      }
    }

    const snap = this.getPlayerSnapshot();
    const simDays = this.npcSim?.simDays || 1.0;

    for (const ent of this.active.values()) {
      if (ent.isDead || ent.combatState !== 'calm') continue;
      const isMarshal = ent.profile?.job === NPC_JOB.MARSHAL || ent.group?.kind === GROUP_KIND.MARSHAL;
      if (!isMarshal) continue;

      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
      if (d > 24) continue;
      if (!this.canNpcSeePlayer(ent, playerPos, { maxDist: 24, fovCos: 0.30 })) continue;

      const settlementId = ent.locationMeta?.id || null;
      const locationName = ent.locationMeta?.name || ent.group?.name || null;
      const groupId = ent.group?.id ?? -1;
      const match = this.npcMemory.evaluateWitnessMatch({
        settlementId,
        locationName,
        groupId,
        playerVisible: snap,
        simDays
      });
      if (!match) continue;
      if (match.tier === 'vague') continue;
      if (match.tier === 'probable' && d > 13.5) continue;

      // Marshal recognized you from a carried/local witness description -> Wanted Confrontation Standoff!
      const backupIds = new Set();
      const backupEnts = [];
      for (const other of this.active.values()) {
        if (other.isDead || !other.isArmed || other.id === ent.id || other.combatState !== 'calm') continue;
        if (other.group?.kind === GROUP_KIND.OUTLAW || other.ambushOnly) continue;
        const od = Math.hypot(other.x - ent.x, other.z - ent.z);
        if (od < 22 && (other.profile?.job === NPC_JOB.MARSHAL || other.group === ent.group || backupIds.size < 1)) {
          other.combatState = 'standoff';
          other.standoffRole = 'backup';
          other.standoffFlankAngle = (backupIds.size % 2 === 0 ? 1 : -1) * 0.55;
          this._requestNpcDraw(other);
          backupIds.add(other.id);
          backupEnts.push(other);
        }
      }

      ent.combatState = 'standoff';
      ent.standoffRole = 'lead';
      this._requestNpcDraw(ent);

      const bounty = this.npcMemory.getActiveBountyAt({ settlementId, locationName, groupId, simDays });
      const maxPatience = 15.0;
      this._standoff = {
        leadId: ent.id,
        backupIds,
        patience: maxPatience,
        maxPatience,
        wasAimed: false,
        isWantedConfrontation: true,
        witnessMatch: match,
        bounty
      };
      this.onStandoffStart?.({
        leadEnt: ent,
        backupEnts,
        patience: maxPatience,
        maxPatience,
        isWantedConfrontation: true,
        witnessMatch: match,
        bounty
      });
      return;
    }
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

    // 1. Update an active standoff (either Gun Warning OR Marshal Wanted Confrontation!)
    if (this._standoff) {
      const so = this._standoff;
      const leadEnt = this.active.get(so.leadId);
      if (!leadEnt || leadEnt.isDead) {
        this.resolveStandoff(so.backupIds.size > 0 && (playerWeaponArmed || so.isWantedConfrontation) ? 'escalated' : 'lost_lead');
        return;
      }

      if (!so.isWantedConfrontation && !playerWeaponArmed) {
        this.resolveStandoff('stood_down');
        return;
      }

      const distLead = Math.hypot(playerPos.x - leadEnt.x, playerPos.z - leadEnt.z);
      if (distLead > 36) {
        this.resolveStandoff(so.isWantedConfrontation ? 'escalated' : 'retreated');
        return;
      }

      // Recruit newly nearby armed non-outlaws who can actually SEE the standoff!
      for (const ent of this.active.values()) {
        if (ent.isDead || !ent.isArmed || ent.id === so.leadId || so.backupIds.has(ent.id)) continue;
        if (ent.combatState !== 'calm') continue;
        const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
        if (isOutlaw) continue;
        if (activeCaravanGroupId !== -1 && ent.group?.id === activeCaravanGroupId && !this._isPlayerAimingAtNpc(playerPos, playerLookDir, ent)) {
          continue;
        }
        if (this.canNpcSeePlayer(ent, playerPos, { maxDist: 26, fovCos: 0.15 })) {
          ent.combatState = 'standoff';
          ent.standoffRole = 'backup';
          const slot = so.backupIds.size + 1;
          ent.standoffFlankAngle = (slot % 2 === 0 ? 1 : -1) * (0.48 + Math.floor(slot / 2) * 0.35);
          this._requestNpcDraw(ent);
          so.backupIds.add(ent.id);
          this._syncNpcWeaponVisuals(ent);
        }
      }

      const aimingAtLead = playerWeaponAiming && this._isPlayerAimingAtNpc(playerPos, playerLookDir, leadEnt);
      const drainRate = aimingAtLead ? 2.45 : (playerWeaponAiming ? 1.8 : (so.isWantedConfrontation ? 0.55 : (distLead < 5.5 ? 1.15 : 0.72)));
      so.patience = Math.max(0, so.patience - dt * drainRate);
      this.onStandoffUpdate?.({
        leadEnt,
        backupCount: so.backupIds.size,
        patience: so.patience,
        maxPatience: so.maxPatience,
        isWantedConfrontation: Boolean(so.isWantedConfrontation)
      });

      if (so.patience <= 0) {
        this.resolveStandoff('timeout');
      }
      return;
    }

    // 2. Context-aware NPC reaction to player firearms (STRICTLY gated by FOV + unobstructed wall LOS!)
    // - Behind an NPC's back or behind a building wall, they CANNOT see your gun unless someone else spots it & calls out!
    if (!playerWeaponArmed || this._standoffCooldown > 0) return;

    // Don't start a polite standoff if a gunfight is raging or a live holdup is already in progress nearby
    for (const ent of this.active.values()) {
      if (!ent.isDead && (ent.combatState === 'hostile' || ent.combatState === 'held_up')) {
        const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);
        if (d < 42) return;
      }
    }

    // Check if player is actively aiming directly at any non-outlaw NPC who can actually SEE them!
    let aimedAtEnt = null;
    if (playerWeaponAiming && playerLookDir) {
      let bestAimDist = Infinity;
      for (const ent of this.active.values()) {
        if (ent.isDead || ent.combatState !== 'calm') continue;
        const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
        if (isOutlaw) continue;
        if (
          this._isPlayerAimingAtNpc(playerPos, playerLookDir, ent, 32) &&
          this.canNpcSeePlayer(ent, playerPos, { maxDist: 32, fovCos: 0.25 })
        ) {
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

    // Check if an unarmed civilian spotted the player's gun in town (can shout & alert nearby guards!)
    let civilianSpotter = null;
    if (aimedAtEnt && !aimedAtEnt.isArmed) {
      civilianSpotter = aimedAtEnt;
      aimedAtEnt.combatState = 'fleeing';
      aimedAtEnt.panicTimer = 9.5;
      this.alertNearbyNpcCallout(aimedAtEnt, playerPos, 'Watch out! They pointed a gun at me!', 22);
    } else if (inTown) {
      for (const ent of this.active.values()) {
        if (ent.isDead || ent.isArmed || ent.combatState !== 'calm') continue;
        if (this.canNpcSeePlayer(ent, playerPos, { maxDist: 17, fovCos: 0.30 })) {
          civilianSpotter = ent;
          break;
        }
      }
    }

    const triggerRadius = aimedAtEnt ? 28 : 19;
    let bestLead = null;
    let bestScore = -Infinity;
    const armedCandidates = [];

    for (const ent of this.active.values()) {
      if (ent.isDead || !ent.isArmed || ent.combatState !== 'calm') continue;
      const isOutlaw = ent.group?.kind === GROUP_KIND.OUTLAW || ent.ambushOnly;
      if (isOutlaw) continue;
      if (activeCaravanGroupId !== -1 && ent.group?.id === activeCaravanGroupId && ent !== aimedAtEnt) {
        continue;
      }
      // STRICT VISION CHECK: behind their back or through walls they do NOT see your weapon!
      if (!this.canNpcSeePlayer(ent, playerPos, { maxDist: 28, fovCos: 0.28 })) {
        continue;
      }
      const d = Math.hypot(playerPos.x - ent.x, playerPos.z - ent.z);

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

    // If ONLY an unarmed civilian saw your gun in town, they call out so nearby guards turn around!
    if (!bestLead) {
      if (civilianSpotter && inTown) {
        this.alertNearbyNpcCallout(civilianSpotter, playerPos, 'Hey! Someone is carrying iron on the street!', 22);
      }
      return;
    }

    // Lead calls out so nearby townsfolk/guards turn toward the threat!
    this.alertNearbyNpcCallout(
      bestLead,
      playerPos,
      aimedAtEnt ? 'Drop that iron! Hands off the trigger!' : 'Hold on — put that gun away in town!',
      22
    );

    const backupIds = new Set();
    const backupEnts = [];
    let flankIdx = 0;
    for (let i = 0; i < armedCandidates.length; i++) {
      const { ent } = armedCandidates[i];
      if (ent.id === bestLead.id) continue;
      if (!aimedAtEnt && inTown && flankIdx >= 2) continue;
      ent.combatState = 'standoff';
      ent.standoffRole = 'backup';
      flankIdx++;
      ent.standoffFlankAngle = (flankIdx % 2 === 0 ? 1 : -1) * (0.48 + Math.floor(flankIdx / 2) * 0.35);
      this._requestNpcDraw(ent);
      this._syncNpcWeaponVisuals(ent);
      backupIds.add(ent.id);
      backupEnts.push(ent);
    }

    // Unarmed civilians who actually see you aiming scatter in panic
    if (aimedAtEnt) {
      for (const ent of this.active.values()) {
        if (ent.isDead || ent.isArmed || ent.combatState !== 'calm') continue;
        if (this.canNpcSeePlayer(ent, playerPos, { maxDist: 18, fovCos: 0.15 })) {
          ent.combatState = 'fleeing';
          ent.panicTimer = 8.5;
        }
      }
    }

    bestLead.combatState = 'standoff';
    bestLead.standoffRole = 'lead';
    this._requestNpcDraw(bestLead);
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
      this._requestNpcDraw(ent);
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
          this._requestNpcDraw(other);
          this._syncNpcWeaponVisuals(other);
        }
      }
      this.onOutlawAlert?.(`${ent.profile?.fullName || 'Armed local'} is reaching for iron — take cover!`);
    } else if (action === 'flee') {
      ent.combatState = ent.witnessingCrime ? 'witness_fleeing' : 'fleeing';
      ent.panicTimer = 18.0;
      this._requestNpcHolster(ent);
      ent.rig.setHandsUpPose(false);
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
      this._requestNpcHolster(ent);
      ent.rig.setAimingPose(false, false);
      ent.rig.setHandsUpPose(false);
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
        drawState: 'drawing',
        drawProgress: 0.1,
        drawDuration: weapons[i] === 'revolver_colt' ? 0.56 : 0.78,
        wasHostileFirst: true,
        heldUpTimer: 0,
        heldUpNerve: 0,
        heldUpRobbed: false,
        witnessingCrime: null,
        investigatePos: null,
        investigateTimer: 0,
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

  _isNearAnyBridge(x, z, pad = 28) {
    const mw = getMacroWorld();
    // Port Merrick Stone Arch Bridge over Eastern River
    if (Math.hypot(x - 62, z) <= 38 + pad) return true;
    const bridges = mw?.bridges;
    if (!bridges) return false;
    for (let i = 0; i < bridges.length; i++) {
      const br = bridges[i];
      const maxR = (br.halfSpan || 18) + pad;
      if (Math.abs(x - br.x) <= maxR && Math.abs(z - br.z) <= maxR) {
        if (Math.hypot(x - br.x, z - br.z) <= maxR) return true;
      }
    }
    return false;
  }

  _computeFormationOffset(group, idx) {
    const dx = group.dirX || 1;
    const dz = group.dirZ || 0;
    const rx = -dz;
    const rz = dx;
    if (group.kind === GROUP_KIND.CARAVAN) {
      // Member 0 drives wagon; 1 & 2 ride flanking outriders; 3+ walk alongside/behind wagon
      if (idx === 0) return { x: 0, z: 0 };
      const onBridge = this._isNearAnyBridge(group.x, group.z, 26);
      if (onBridge) {
        // Funnel outriders & settlers neatly into single/tight column so nobody rides off bridge railings!
        if (idx === 1) return { x: rx * 0.9 + dx * 6.2, z: rz * 0.9 + dz * 6.2 };
        if (idx === 2) return { x: -rx * 0.9 - dx * 5.2, z: -rz * 0.9 - dz * 5.2 };
        const side = idx % 2 === 0 ? 1 : -1;
        const back = -6.8 - Math.floor((idx - 3) / 2) * 2.5;
        return { x: rx * side * 1.0 + dx * back, z: rz * side * 1.0 + dz * back };
      }
      if (idx === 1) return { x: rx * 3.4 + dx * 2.2, z: rz * 3.4 + dz * 2.2 };
      if (idx === 2) return { x: -rx * 3.4 + dx * 1.4, z: -rz * 3.4 + dz * 1.4 };
      const side = idx % 2 === 0 ? 1 : -1;
      const back = -3.4 - Math.floor((idx - 3) / 2) * 2.4;
      return { x: rx * side * 2.2 + dx * back, z: rz * side * 2.2 + dz * back };
    }
    if (group.kind === GROUP_KIND.COWBOYS) {
      // Wide flanking drover positions around the moving cattle herd (wings + rear drag!)
      if (idx === 0) return { x: rx * 13.0 + dx * 2.5, z: rz * 13.0 + dz * 2.5 };
      if (idx === 1) return { x: -rx * 13.0 + dx * 2.5, z: -rz * 13.0 + dz * 2.5 };
      if (idx === 2) return { x: -dx * 13.5, z: -dz * 13.5 };
      const side = idx % 2 === 0 ? 1 : -1;
      return { x: rx * side * 15.0 - dx * 8.0, z: rz * side * 15.0 - dz * 8.0 };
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

  getActiveFleeingWitnessCount() {
    let n = 0;
    for (const ent of this.active.values()) {
      if (!ent.isDead && ent.witnessingCrime && !ent.witnessingCrime.committed && ent.combatState !== 'held_up') {
        n++;
      }
    }
    return n;
  }

  /**
   * 3-Feeler Obstacle Avoidance + NPC-to-NPC Separation + Fast Horse/Wagon Yielding!
   * Returns { steerYaw, yielding, blocked } so townsfolk curve gracefully around wagons,
   * benches, building corners, each other, and fast-moving player traffic.
   */
  _computeLocalSteering(ent, desiredYaw, playerPos, playerSpeed, playerDirX, playerDirZ, playerMountedOrWagon = false) {
    const refEyeY = ent.y + 1.65;
    // Multi-distance feeler probe so thin obstacles (lamp posts, hitching posts, signposts)
    // can never slip between the NPC and a single far probe point!
    const isBlocked = (yaw) => {
      const sinY = Math.sin(yaw);
      const cosY = Math.cos(yaw);
      return (
        this.collidesHorizontal(ent.x + sinY * 0.42, refEyeY, ent.z + cosY * 0.42, 0.38, ent.x, ent.z, null) ||
        this.collidesHorizontal(ent.x + sinY * 0.85, refEyeY, ent.z + cosY * 0.85, 0.38, ent.x, ent.z, null) ||
        this.collidesHorizontal(ent.x + sinY * 1.35, refEyeY, ent.z + cosY * 1.35, 0.38, ent.x, ent.z, null)
      );
    };

    let steerYaw = desiredYaw;
    let blocked = false;
    if (isBlocked(desiredYaw)) {
      // Commit consistently to one sidestep direction until the path clears (prevents left/right dithering on posts)
      let prefSide = ent._avoidSide || 0;
      if (!prefSide) {
        const curDiff = shortestAngleDelta(desiredYaw, ent.yaw);
        prefSide = Math.abs(curDiff) > 0.08 ? (curDiff > 0 ? 1 : -1) : ((ent.id % 2 === 0) ? 1 : -1);
      }
      const mags = [0.58, 1.08, 1.58, 2.15];
      let found = false;
      for (let i = 0; i < mags.length && !found; i++) {
        for (const s of [prefSide, -prefSide]) {
          const cand = desiredYaw + mags[i] * s;
          if (!isBlocked(cand)) {
            steerYaw = cand;
            ent._avoidSide = s;
            found = true;
            break;
          }
        }
      }
      if (!found) blocked = true;
    } else {
      ent._avoidSide = 0;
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
    this._lastPlayerPos = playerPos;
    if (this._calloutCooldown > 0) this._calloutCooldown = Math.max(0, this._calloutCooldown - clampedDt);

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

    // 1b. Town & trail standoff coordinator + Marshal wanted recognition!
    this._updateStandoff(clampedDt, playerPos, {
      playerWeaponArmed,
      playerWeaponAiming,
      playerLookDir,
      activeCaravanGroupId
    });
    this._updateMarshalRecognition(clampedDt, playerPos);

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
        wagon.position.x = THREE.MathUtils.lerp(wagon.position.x, group.x, Math.min(1, clampedDt * 3.8));
        wagon.position.z = THREE.MathUtils.lerp(wagon.position.z, group.z, Math.min(1, clampedDt * 3.8));
        // Smooth gradual turn-rate cap so caravan wagons glide through road curves instead of snapping!
        const yawDiff = shortestAngleDelta(wagon.yaw, targetYaw);
        const maxWagonTurn = 1.25 * clampedDt;
        wagon.yaw += THREE.MathUtils.clamp(yawDiff * Math.min(1, clampedDt * 2.8), -maxWagonTurn, maxWagonTurn);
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

      // Tick NPC muzzle flash timer & realistic weapon draw/holster animation progress!
      if (ent.muzzleFlashTimer > 0) {
        ent.muzzleFlashTimer = Math.max(0, ent.muzzleFlashTimer - clampedDt);
      }
      this._tickNpcDraw(ent, clampedDt);

      // Tick witness report countdown when witness is fleeing or a Marshal already spotted the crime!
      if (ent.witnessingCrime && !ent.witnessingCrime.committed) {
        const wc = ent.witnessingCrime;
        if (ent.combatState !== 'held_up') {
          wc.escapeTimer -= clampedDt;
          const escapedFar = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z) > 48;
          if (wc.escapeTimer <= 0 || escapedFar) {
            this._commitWitnessReport(ent);
          }
        }
      }

      // Wild Outlaw Bands spot & challenge approaching travelers (respecting LOS!)
      if (
        ent.group?.kind === GROUP_KIND.OUTLAW &&
        ent.combatState === 'calm' &&
        distToPlayer < 36 &&
        this.canNpcSeePlayer(ent, playerPos, { maxDist: 36, fovCos: 0.15 })
      ) {
        ent.wasHostileFirst = true;
        ent.combatState = 'hostile';
        this._requestNpcDraw(ent);
        ent.fireCooldown = 1.6 + Math.random() * 0.8;
        if (!ent.outlawWarned) {
          ent.outlawWarned = true;
          this.onOutlawAlert?.(`${ent.group.name} spotted you and is drawing iron! Take cover!`);
        }
      }

      let isSeatedDriver = false;
      let isSittingGround = false;
      let lookYawOffset = 0;

      // Apply live draw / holster / hands-up poses cleanly every frame
      const isDrawingOrHolstering = ent.isArmed && (ent.drawState === 'drawing' || ent.drawState === 'holstering');
      const drawSrc = ent.weaponId === 'revolver_colt' ? 'holster' : 'sling';
      ent.rig.setDrawPose(
        isDrawingOrHolstering,
        ent.drawProgress || 0,
        drawSrc,
        ent.weaponId !== 'revolver_colt',
        'right'
      );
      ent.rig.setHandsUpPose(ent.combatState === 'held_up', 0.78);

      if (ent.combatState === 'held_up') {
        // --- HELD UP AT GUNPOINT (Nervous freeze with hands raised; does NOT instant-draw!) ---
        const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 8.0);
        ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 8.0));
        ent.rig.setAimingPose(false, false);
        ent.heldUpTimer += clampedDt;
        ent.activityLabel = ent.heldUpRobbed ? 'Hands up (Robbed · terrified)' : 'Hands up! ([E] Demand / Rob)';

        const playerAimingAtMe =
          playerWeaponArmed &&
          (this._isPlayerAimingAtNpc(playerPos, playerLookDir, ent, 16) || distToPlayer < 6.0);
        const reg = this.npcSim?.registry;
        const nerve = reg && ent.id < reg.poolSize ? reg.nerve[ent.id] : 50;

        // If player holsters or walks far away, victim breaks free and runs to report the holdup!
        if (!playerWeaponArmed || distToPlayer > 17.5) {
          ent.combatState = ent.witnessingCrime ? 'witness_fleeing' : 'fleeing';
          ent.panicTimer = 14.0;
          ent.rig.setHandsUpPose(false);
        } else if (ent.isArmed && !playerAimingAtMe && nerve >= 56) {
          // Player looked away or lowered gun from an armed, high-nerve victim -> builds nerve to try a draw!
          const buildRate = playerWeaponAiming ? 0.18 : 0.34;
          ent.heldUpNerve += clampedDt * buildRate * (nerve / 65);
          if (ent.heldUpNerve >= 1.0) {
            ent.combatState = 'hostile';
            ent.rig.setHandsUpPose(false);
            this._requestNpcDraw(ent); // Visible draw delay so player can spot their hand moving & shoot first!
            ent.fireCooldown = 0.55;
            this.onOutlawAlert?.(`${ent.profile?.fullName || 'Captive'} is making a break for their gun!`);
          }
        } else if (playerAimingAtMe) {
          // Keeping gun trained on them suppresses their nerve to draw!
          ent.heldUpNerve = Math.max(0, ent.heldUpNerve - clampedDt * 0.45);
        }
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
      } else if (ent.combatState === 'standoff') {
        // --- ARMED STANDOFF STANCE (Lead faces player; armed backups fan out to flank!) ---
        const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 8.0);
        ent.rig.setAimingPose(ent.drawState === 'ready', ent.weaponId !== 'revolver_colt');
        ent.activityLabel =
          ent.drawState === 'drawing'
            ? 'Drawing firearm...'
            : (ent.standoffRole === 'lead' ? 'Holding you at gunpoint' : 'Backing up standoff');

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
        // --- HOSTILE GUNFIGHTER AI (Must complete visible draw before shooting!) ---
        const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 8.5);
        if (ent.isArmed && ent.drawState === 'holstered') this._requestNpcDraw(ent);
        const readyToFire = !ent.isArmed || ent.drawState === 'ready';
        ent.rig.setAimingPose(readyToFire, ent.weaponId !== 'revolver_colt');
        const wLabel = ent.weaponId === 'carbine_rifle' ? 'Rifle' : (ent.weaponId === 'coach_shotgun' ? 'Shotgun' : 'Revolver');
        ent.activityLabel = readyToFire ? `In Gunfight (${wLabel})` : `Drawing ${wLabel}...`;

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

        if (readyToFire) {
          ent.fireCooldown -= clampedDt;
          if (ent.fireCooldown <= 0 && distToPlayer < 72) {
            const hasLos = this.hasUnobstructedLineOfSight(ent.x, ent.y + 1.5, ent.z, playerPos.x, playerPos.y - 0.25, playerPos.z);
            if (hasLos) {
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
            } else {
              ent.fireCooldown = 0.45;
            }
          }
        }

        // Disengage if player rides far away (> 92m)
        if (distToPlayer > 92) {
          ent.combatState = 'calm';
          this._requestNpcHolster(ent);
          ent.rig.setAimingPose(false, false);
        }
      } else if (ent.combatState === 'fleeing' || ent.combatState === 'witness_fleeing') {
        // --- PANICKED CIVILIAN OR ESCAPING WITNESS ---
        ent.rig.setAimingPose(false, false);
        ent.panicTimer -= clampedDt;
        const awayYaw = Math.atan2(ent.x - playerPos.x, ent.z - playerPos.z);
        ent.yaw += shortestAngleDelta(ent.yaw, awayYaw) * Math.min(1, clampedDt * 8.0);
        const fleeSpd = ent.combatState === 'witness_fleeing' ? 5.0 : 4.6;
        ent.speed = THREE.MathUtils.lerp(ent.speed, fleeSpd, Math.min(1, clampedDt * 6.0));
        const sx = Math.sin(ent.yaw) * ent.speed * clampedDt;
        const sz = Math.cos(ent.yaw) * ent.speed * clampedDt;
        if (!this.collidesHorizontal(ent.x + sx, ent.y + 1.65, ent.z, 0.36, ent.x, ent.z, null)) ent.x += sx;
        if (!this.collidesHorizontal(ent.x, ent.y + 1.65, ent.z + sz, 0.36, ent.x, ent.z, null)) ent.z += sz;
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
        ent.activityLabel =
          ent.combatState === 'witness_fleeing' && ent.witnessingCrime && !ent.witnessingCrime.committed
            ? 'Witness fleeing to report you!'
            : 'Fleeing!';
        if (ent.panicTimer <= 0 || distToPlayer > 68) {
          ent.combatState = 'calm';
        }
      } else if (ent.investigateTimer > 0 && ent.investigatePos) {
        // --- HEARD A SHOUT / CALLOUT BEHIND THEM -> TURNS AROUND TO LOOK! ---
        ent.investigateTimer -= clampedDt;
        const toInvestYaw = Math.atan2(ent.investigatePos.x - ent.x, ent.investigatePos.z - ent.z);
        ent.yaw += shortestAngleDelta(ent.yaw, toInvestYaw) * Math.min(1, clampedDt * 6.5);
        ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 7.0));
        ent.activityLabel = 'Looking toward commotion';
        ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.55);
        if (ent.investigateTimer <= 0) ent.investigatePos = null;
      } else if (ent.mode === 'player_crew' && this.herdSim) {
        // --- HIRED PLAYER COWBOY AI (Flanking, Smooth Grazing Orbit, Stray Fetching, Go/Stay & Rustler Defense!) ---
        let crewOutlaw = null;
        if (ent.isArmed) {
          let bestODist = 46;
          for (const other of this.active.values()) {
            if (other.isDead || other.id === ent.id) continue;
            if (other.group?.kind === GROUP_KIND.OUTLAW || other.ambushOnly) {
              const od = Math.hypot(other.x - ent.x, other.z - ent.z);
              if (od < bestODist) {
                bestODist = od;
                crewOutlaw = other;
              }
            }
          }
        }

        if (crewOutlaw) {
          const toOutlawYaw = Math.atan2(crewOutlaw.x - ent.x, crewOutlaw.z - ent.z);
          ent.yaw += shortestAngleDelta(ent.yaw, toOutlawYaw) * Math.min(1, clampedDt * 7.5);
          ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 6.0));
          if (ent.isArmed && ent.drawState === 'holstered') this._requestNpcDraw(ent);
          const readyDef = !ent.isArmed || ent.drawState === 'ready';
          ent.rig.setAimingPose(readyDef, ent.weaponId !== 'revolver_colt');
          ent.activityLabel = readyDef ? 'Defending your herd from rustlers!' : 'Drawing iron against rustlers...';
          if (readyDef) {
            ent.fireCooldown = (ent.fireCooldown || 0) - clampedDt;
            if (ent.fireCooldown <= 0) {
              ent.fireCooldown = 1.7 + Math.random() * 1.1;
              ent.muzzleFlashTimer = 0.085;
              if (Math.random() < 0.48) {
                this.applyNpcBallisticHit(
                  crewOutlaw,
                  { damage: 28, isFatal: false, bleedRate: 2.4 },
                  { x: ent.x, z: ent.z },
                  { isPlayerShot: false }
                );
              }
            }
          }
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
        } else if (ent.id === this._talkingNpcId && distToPlayer < 6.0) {
          ent.speed = THREE.MathUtils.lerp(ent.speed, 0, Math.min(1, clampedDt * 8.0));
          const toPlayerYaw = Math.atan2(playerPos.x - ent.x, playerPos.z - ent.z);
          ent.yaw += shortestAngleDelta(ent.yaw, toPlayerYaw) * Math.min(1, clampedDt * 6.5);
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
          ent.activityLabel = 'Listening to Trail Boss';
        } else {
          if (ent.isArmed && ent.drawState === 'ready') this._requestNpcHolster(ent);
          ent.rig.setAimingPose(false, false);

          const pHerd = this.herdSim.getPlayerHerd();
          const hasCattle = pHerd && pHerd.animals.some((a) => !a.dead);
          const anchorX = hasCattle ? pHerd.x : playerPos.x;
          const anchorZ = hasCattle ? pHerd.z : playerPos.z;
          const indiv = this.herdSim.cowboyOrders.get(ent.id) || null;
          const cOrder = this.herdSim.crewOrder || CREW_ORDER.FLANK;
          const crewIdx = ent.crewIdx || 0;
          const totalCrew = Math.max(1, this.herdSim.hiredCowboyIds.length);

          let tx = anchorX;
          let tz = anchorZ;
          let maxSpd = 6.8;
          let maxTurn = 2.3;
          let isSmoothOrbit = false;

          if (indiv && indiv.order === INDIVIDUAL_ORDER.FETCH_STRAY) {
            const strayEnt = this.herdHydrator?.getAnimalEntityById?.(indiv.targetAnimalId);
            if (!strayEnt || strayEnt.record.dead || (!strayEnt.stray && Math.hypot(strayEnt.x - anchorX, strayEnt.z - anchorZ) < 15)) {
              this.herdSim.clearIndividualCowboyOrder(ent.id);
            } else {
              // Ride PAST the stray relative to herd center to pressure & turn it back home!
              const odx = strayEnt.x - anchorX;
              const odz = strayEnt.z - anchorZ;
              const olen = Math.hypot(odx, odz) || 1;
              tx = strayEnt.x + (odx / olen) * 5.8;
              tz = strayEnt.z + (odz / olen) * 5.8;
              maxSpd = 10.6;
              ent.activityLabel = `Fetching stray (${strayEnt.record.coatLabel || 'Longhorn'})`;
            }
          } else if (indiv && indiv.order === INDIVIDUAL_ORDER.STAY) {
            isSmoothOrbit = true;
            const cx = indiv.targetX ?? ent.x;
            const cz = indiv.targetZ ?? ent.z;
            ent.orbitAngle = (ent.orbitAngle || 0) + 0.16 * clampedDt;
            tx = cx + Math.cos(ent.orbitAngle) * 12.0;
            tz = cz + Math.sin(ent.orbitAngle) * 12.0;
            maxSpd = 3.2;
            maxTurn = 1.65;
            ent.activityLabel = 'Holding position (Circling)';
          } else if (indiv && indiv.order === INDIVIDUAL_ORDER.GO) {
            tx = indiv.targetX ?? (playerPos.x + playerDirX * 26);
            tz = indiv.targetZ ?? (playerPos.z + playerDirZ * 26);
            maxSpd = 9.4;
            ent.activityLabel = 'Riding out on orders';
            if (Math.hypot(tx - ent.x, tz - ent.z) < 4.5) {
              this.herdSim.setIndividualCowboyOrder(ent.id, {
                order: INDIVIDUAL_ORDER.STAY,
                targetX: tx,
                targetZ: tz,
                label: 'Holding Point'
              });
            }
          } else if ((indiv && indiv.order === INDIVIDUAL_ORDER.FOLLOW) || cOrder === CREW_ORDER.RALLY || !hasCattle) {
            const side = crewIdx % 2 === 0 ? 1 : -1;
            const row = Math.floor(crewIdx / 2);
            const rx = -playerDirZ;
            const rz = playerDirX;
            tx = playerPos.x + rx * side * (4.2 + row * 1.4) - playerDirX * (4.0 + row * 3.4);
            tz = playerPos.z + rz * side * (4.2 + row * 1.4) - playerDirZ * (4.0 + row * 3.4);
            maxSpd = Math.max(6.2, playerSpeed * 1.18);
            ent.activityLabel = 'Riding escort with you';
          } else if (cOrder === CREW_ORDER.HOLD) {
            // Smooth continuous circular grazing orbit around the cattle herd!
            isSmoothOrbit = true;
            const orbitR = 16.5;
            const phaseOffset = (crewIdx / totalCrew) * Math.PI * 2;
            ent.orbitAngle = (ent.orbitAngle || phaseOffset) + 0.15 * clampedDt;
            tx = anchorX + Math.cos(ent.orbitAngle) * orbitR;
            tz = anchorZ + Math.sin(ent.orbitAngle) * orbitR;
            maxSpd = 3.4;
            maxTurn = 1.65;
            ent.activityLabel = 'Circling grazing herd';
          } else if (cOrder === CREW_ORDER.GATHER) {
            const strays = this.herdHydrator?.getActiveStrays?.('player_herd') || [];
            if (strays.length > 0) {
              const st = strays[crewIdx % strays.length];
              const odx = st.x - anchorX;
              const odz = st.z - anchorZ;
              const olen = Math.hypot(odx, odz) || 1;
              tx = st.x + (odx / olen) * 5.5;
              tz = st.z + (odz / olen) * 5.5;
              maxSpd = 9.8;
              ent.activityLabel = 'Rounding up strays';
            } else {
              const orbitR = 15.0;
              ent.orbitAngle = (ent.orbitAngle || (crewIdx * 1.5)) + 0.14 * clampedDt;
              tx = anchorX + Math.cos(ent.orbitAngle) * orbitR;
              tz = anchorZ + Math.sin(ent.orbitAngle) * orbitR;
              maxSpd = 3.6;
              isSmoothOrbit = true;
              ent.activityLabel = 'Patrolling herd perimeter';
            }
          } else {
            // Default CREW_ORDER.FLANK: ride left wing, right wing & rear drag around the herd!
            const fDirX = pHerd?.dirX || playerDirX || 0;
            const fDirZ = pHerd?.dirZ || playerDirZ || 1;
            const fLen = Math.hypot(fDirX, fDirZ) || 1;
            const fx = fDirX / fLen;
            const fz = fDirZ / fLen;
            const rx = -fz;
            const rz = fx;
            if (crewIdx === 0) { tx = anchorX + rx * 14.0 + fx * 1.5; tz = anchorZ + rz * 14.0 + fz * 1.5; ent.activityLabel = 'Flanking right wing'; }
            else if (crewIdx === 1) { tx = anchorX - rx * 14.0 + fx * 1.5; tz = anchorZ - rz * 14.0 + fz * 1.5; ent.activityLabel = 'Flanking left wing'; }
            else if (crewIdx === 2) { tx = anchorX - fx * 14.5; tz = anchorZ - fz * 14.5; ent.activityLabel = 'Riding rear drag'; }
            else {
              const s = crewIdx % 2 === 0 ? 1 : -1;
              tx = anchorX + rx * s * 16.0 - fx * 9.0;
              tz = anchorZ + rz * s * 16.0 - fz * 9.0;
              ent.activityLabel = 'Riding flank swing';
            }
            maxSpd = Math.max(5.5, playerSpeed * 1.15);
          }

          const dx = tx - ent.x;
          const dz = tz - ent.z;
          const d = Math.hypot(dx, dz);
          const desiredSpd = isSmoothOrbit ? Math.min(maxSpd, Math.max(2.1, d * 0.9)) : (d > 1.2 ? Math.min(maxSpd, Math.max(2.2, d * 0.85)) : 0);
          ent.speed = THREE.MathUtils.lerp(ent.speed, desiredSpd, Math.min(1, clampedDt * 4.2));
          if (d > 0.35) {
            const desiredYaw = Math.atan2(dx, dz);
            const delta = shortestAngleDelta(ent.yaw, desiredYaw);
            const maxStep = maxTurn * clampedDt;
            ent.yaw += THREE.MathUtils.clamp(delta * Math.min(1, clampedDt * 4.5), -maxStep, maxStep);
            const step = Math.min(d, ent.speed * clampedDt);
            ent.x += Math.sin(ent.yaw) * step;
            ent.z += Math.cos(ent.yaw) * step;
          }
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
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
          if (ent.isArmed && ent.drawState === 'holstered') this._requestNpcDraw(ent);
          const readyDef = !ent.isArmed || ent.drawState === 'ready';
          ent.rig.setAimingPose(readyDef, ent.weaponId !== 'revolver_colt');
          ent.activityLabel = readyDef ? 'Defending caravan!' : 'Drawing to defend caravan...';
          if (readyDef) {
            ent.fireCooldown = (ent.fireCooldown || 0) - clampedDt;
            if (ent.fireCooldown <= 0) {
              ent.fireCooldown = 1.9 + Math.random() * 1.1;
              ent.muzzleFlashTimer = 0.08;
              if (Math.random() < 0.42) {
                this.applyNpcBallisticHit(
                  alliedTargetOutlaw,
                  { damage: 24, isFatal: false, bleedRate: 2.0 },
                  { x: ent.x, z: ent.z },
                  { isPlayerShot: false }
                );
              }
            }
          }
        } else if (ent.group.kind === GROUP_KIND.COWBOYS && (ent.group.mode === 'grazing' || (ent.group.mode === 'camp' && ent.memberIdx === 0))) {
          // Smooth continuous parametric night-herd / midday grazing orbit around the cattle herd!
          const orbitR = 16.5;
          const count = Math.max(1, ent.group.memberIds.length);
          const basePhase = (ent.memberIdx / count) * Math.PI * 2;
          ent.orbitAngle = (ent.orbitAngle || basePhase) + 0.14 * clampedDt;
          const tx = ent.group.x + Math.cos(ent.orbitAngle) * orbitR;
          const tz = ent.group.z + Math.sin(ent.orbitAngle) * orbitR;
          const dx = tx - ent.x;
          const dz = tz - ent.z;
          const d = Math.hypot(dx, dz);
          const desiredSpd = Math.min(3.6, Math.max(2.0, d * 0.85));
          ent.speed = THREE.MathUtils.lerp(ent.speed, desiredSpd, Math.min(1, clampedDt * 3.8));
          if (d > 0.3) {
            const desiredYaw = Math.atan2(dx, dz);
            const delta = shortestAngleDelta(ent.yaw, desiredYaw);
            const maxStep = 1.6 * clampedDt;
            ent.yaw += THREE.MathUtils.clamp(delta * Math.min(1, clampedDt * 4.0), -maxStep, maxStep);
            const step = Math.min(d, ent.speed * clampedDt);
            ent.x += Math.sin(ent.yaw) * step;
            ent.z += Math.cos(ent.yaw) * step;
          }
          ent.y = this.getSupportHeight(ent.x, ent.z, ent.y + 0.65);
          ent.activityLabel = ent.group.mode === 'camp'
            ? `Riding night-herd watch (${ent.group.name})`
            : `Circling grazing herd (${ent.group.name})`;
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
            // Gradual angular turn-rate cap so mounted cowboys, escorts & patrols arc smoothly into turns!
            const delta = shortestAngleDelta(ent.yaw, desiredYaw);
            const maxTurn = (ent.horseRig ? 2.15 : 4.2) * clampedDt;
            ent.yaw += THREE.MathUtils.clamp(delta * Math.min(1, clampedDt * 4.2), -maxTurn, maxTurn);
            const step = Math.min(d, ent.speed * clampedDt);
            ent.x += Math.sin(ent.yaw) * step;
            ent.z += Math.cos(ent.yaw) * step;
          } else {
            const grpYaw = Math.atan2(ent.group.dirX, ent.group.dirZ);
            const delta = shortestAngleDelta(ent.yaw, grpYaw);
            const maxTurn = (ent.horseRig ? 1.85 : 3.6) * clampedDt;
            ent.yaw += THREE.MathUtils.clamp(delta * Math.min(1, clampedDt * 3.5), -maxTurn, maxTurn);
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

            const prevX = ent.x;
            const prevZ = ent.z;
            if (!this.collidesHorizontal(ent.x + stepX, refEyeY, ent.z, 0.34, ent.x, ent.z, null)) {
              ent.x += stepX;
            }
            if (!this.collidesHorizontal(ent.x, refEyeY, ent.z + stepZ, 0.34, ent.x, ent.z, null)) {
              ent.z += stepZ;
            }
            const actualDisp = Math.hypot(ent.x - prevX, ent.z - prevZ);
            const expectedDisp = ent.speed * clampedDt;
            if (actualDisp < Math.max(0.003, expectedDisp * 0.25)) {
              ent.stuckTimer += clampedDt;
              if (ent.stuckTimer > 1.2) {
                ent.stuckTimer = 0;
                ent._avoidSide = -(ent._avoidSide || 1);
                ent.navPath = null;
                if (ent.sched.stroll) ent.strollIdx = (ent.strollIdx + 1) % 8;
              }
              if (actualDisp < 0.001) ent.speed = 0;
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

      // 5. 3-Tier Distance Animation, Shadow & Detail LOD (60 Hz near, ~18 Hz mid, ~8 Hz far)
      const wantShadow = distToPlayer < 34;
      if (ent._shadowLodEnabled !== wantShadow) {
        ent._shadowLodEnabled = wantShadow;
        const applyShadowLod = (grp) => {
          if (!grp) return;
          grp.traverse((obj) => {
            if (!obj.isMesh) return;
            if (obj.userData._origCastShadow === undefined) {
              obj.userData._origCastShadow = Boolean(obj.castShadow);
            }
            obj.castShadow = wantShadow && obj.userData._origCastShadow;
          });
        };
        applyShadowLod(ent.rig?.group);
        applyShadowLod(ent.horseRig?.group);
      }
      const wantFaceDetails = distToPlayer < 28;
      if (ent._faceLodEnabled !== wantFaceDetails && ent.rig?.parts) {
        ent._faceLodEnabled = wantFaceDetails;
        const p = ent.rig.parts;
        if (p.eyesGroup) p.eyesGroup.visible = wantFaceDetails;
        if (p.noseGroup) p.noseGroup.visible = wantFaceDetails;
        if (p.mouthGroup) p.mouthGroup.visible = wantFaceDetails;
        if (p.browsGroup) p.browsGroup.visible = wantFaceDetails;
        if (p.earsGroup) p.earsGroup.visible = wantFaceDetails;
        if (p.eyewearGroup) p.eyewearGroup.visible = wantFaceDetails;
      }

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
