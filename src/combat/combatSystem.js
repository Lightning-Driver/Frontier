// Deliberate 1865 Frontier Combat Engine:
// - 3 Iconic Firearms: Revolver (mid), Lever-Action Carbine (long), Double-Barrel Coach Shotgun (short)
// - 1st-Person Viewmodel (with ADS iron-sights, recoil, lever/break-action animations) + 3rd-Person Hand Attachment
// - Tightened ADS FOV, recoil kick, pooled muzzle-flash PointLight, gunsmoke clouds, tracers & dust bursts
// - Cover-aware raycasts (boulders/walls/wagons block shots!) -> hitboxes.js anatomical zones

import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain.js';
import { WEAPON_IDS, computeRangeAdjustedDamage, getWeaponSpec } from './weaponCatalog.js';
import { buildWeaponMesh } from './weaponModels.js';
import { CombatAudio } from './combatAudio.js';

const BASE_FOV = 68;
const SMOKE_POOL_SIZE = 28;
const TRACER_POOL_SIZE = 18;
const IMPACT_POOL_SIZE = 22;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export function createCombatSystem({
  scene,
  camera,
  controller,
  characterRig,
  survivalState,
  npcHydrator,
  herdHydrator = null,
  audio,
  colliders = [],
  terrainStreamer = null
}) {
  let _herdHydrator = herdHydrator;
  let _wildlifeSystem = null;
  const combatAudio = new CombatAudio(audio.engine);

  // Ensure camera is in scene so 1st-person viewmodel children render cleanly!
  if (!camera.parent) {
    scene.add(camera);
  }

  // =========================================================================
  // 1. State: Equipped Weapon, Chambers, ADS, Recoil & Reload
  // =========================================================================

  let equippedId = null; // null = holstered, or 'revolver_colt' | 'carbine_rifle' | 'coach_shotgun'
  const chambers = {
    revolver_colt: 6,
    carbine_rifle: 8,
    coach_shotgun: 2
  };

  let isAiming = false;
  let adsAlpha = 0;         // 0 = relaxed carry, 1 = full ADS
  let fireCooldown = 0;
  let drawTimer = 0;        // Time remaining to unholster / unsling / pull from horse scabbard
  let drawTotal = 0;
  let drawSource = 'holster';
  let holsteringTimer = 0;
  let holsteringTotal = 0;
  let holsteringWeaponId = null;
  let holsteringSource = 'holster';
  let holsteringHand = 'right';
  let aimHintCooldown = 0;
  let pendingActionTimer = 0;
  let pendingActionSound = null;

  // Reload state machine
  let reloading = false;
  let reloadTimer = 0;
  let reloadTotal = 0;
  let reloadShellSoundPlayed = false;

  // Recoil & viewmodel sway state
  let recoilKick = 0;       // 0..1 snappy visual kickback (right/main hand)
  let recoilKickOff = 0;    // 0..1 snappy visual kickback (left/off hand when dual-wielding)
  let dualFireTurn = 0;     // alternates 0 = right revolver, 1 = left revolver
  let recoilPitchVel = 0;
  let muzzleFlashTimer = 0;
  let walkBobPhase = 0;
  let hitMarkerTimer = 0;
  let hitMarkerFatal = false;
  let hitMarkerLabel = '';

  function getAimHand() {
    if (!equippedId) return 'right';
    if (equippedId !== 'revolver_colt') return 'right';
    if (survivalState.isDualWielding()) return 'dual';
    if (survivalState.holsterCount === 1 && survivalState.holsterSide === 'left') return 'left';
    return 'right';
  }

  function getEffectiveMagSize(weaponId) {
    const spec = getWeaponSpec(weaponId);
    if (!spec) return 0;
    if (weaponId === 'revolver_colt' && survivalState.isDualWielding()) {
      return spec.magSize * 2;
    }
    return spec.magSize;
  }

  // =========================================================================
  // 2. 1st-Person Viewmodels (camera-attached) & 3rd-Person Models (hand-attached)
  // =========================================================================

  const vmRoot = new THREE.Group();
  vmRoot.name = 'FirstPersonWeaponRoot';
  camera.add(vmRoot);

  const vmModels = {};
  const tpModels = {};

  // Anatomical RIGHT hand anchor (-X elbow on CharacterRig) with barrel aligned along forearm (-Y)
  // so raising the arm by -PI/2 points the barrel dead level forward & right-side up!
  const tpAnchor = new THREE.Group();
  tpAnchor.name = 'ThirdPersonRightHandWeaponAnchor';
  const mainElbow = characterRig?.getAnatomicalRightElbow?.() || characterRig?.joints?.leftElbow;
  if (mainElbow) {
    mainElbow.add(tpAnchor);
    tpAnchor.position.set(0.0, -0.255, 0.02);
    tpAnchor.rotation.set(Math.PI * 0.5, Math.PI, 0);
  }

  // Anatomical LEFT hand anchor (+X elbow) for left-hip draw OR dual-wielding revolvers!
  const tpOffAnchor = new THREE.Group();
  tpOffAnchor.name = 'ThirdPersonLeftHandWeaponAnchor';
  const offElbow = characterRig?.getAnatomicalLeftElbow?.() || characterRig?.joints?.rightElbow;
  if (offElbow) {
    offElbow.add(tpOffAnchor);
    tpOffAnchor.position.set(0.0, -0.255, 0.02);
    tpOffAnchor.rotation.set(Math.PI * 0.5, Math.PI, 0);
  }

  for (const wid of WEAPON_IDS) {
    const vm = buildWeaponMesh(wid);
    vm.group.visible = false;
    vmRoot.add(vm.group);
    vmModels[wid] = vm;

    const tp = buildWeaponMesh(wid);
    tp.group.visible = false;
    tp.group.scale.setScalar(1.06);
    tpAnchor.add(tp.group);
    tpModels[wid] = tp;
  }

  // Off-hand Revolver meshes (1st-person & 3rd-person) for left-hip draw or dual-wielding!
  const vmOffRevolver = buildWeaponMesh('revolver_colt');
  vmOffRevolver.group.visible = false;
  vmRoot.add(vmOffRevolver.group);

  const tpOffRevolver = buildWeaponMesh('revolver_colt');
  tpOffRevolver.group.visible = false;
  tpOffRevolver.group.scale.setScalar(1.06);
  tpOffAnchor.add(tpOffRevolver.group);

  // =========================================================================
  // 3. Pooled Combat FX (Zero Shader Recompile Light + Gunsmoke + Tracers + Impacts)
  // =========================================================================

  // Permanent PointLight kept visible=true (intensity=0 at rest) to prevent WebGL shader recompiles!
  const muzzleLight = new THREE.PointLight(0xffa642, 0, 18, 1.5);
  muzzleLight.visible = true;
  scene.add(muzzleLight);

  const fxGroup = new THREE.Group();
  fxGroup.name = 'CombatFX';
  scene.add(fxGroup);

  // Gunsmoke puff pool
  const smokeGeo = new THREE.IcosahedronGeometry(0.16, 1);
  const smokePool = [];
  for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xd8d2c6,
      roughness: 1.0,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(smokeGeo, mat);
    mesh.visible = false;
    fxGroup.add(mesh);
    smokePool.push({
      mesh,
      mat,
      active: false,
      age: 0,
      life: 1.2,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 0.4
    });
  }

  // Bullet tracer streak pool
  const tracerPool = [];
  for (let i = 0; i < TRACER_POOL_SIZE; i++) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
    const mat = new THREE.LineBasicMaterial({
      color: 0xffe296,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const line = new THREE.Line(geo, mat);
    line.visible = false;
    line.frustumCulled = false;
    fxGroup.add(line);
    tracerPool.push({ line, geo, mat, active: false, age: 0, life: 0.075 });
  }

  // Impact dust/spark burst pool
  const impactGeo = new THREE.DodecahedronGeometry(0.12, 0);
  const impactPool = [];
  for (let i = 0; i < IMPACT_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xdec8a4,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(impactGeo, mat);
    mesh.visible = false;
    fxGroup.add(mesh);
    impactPool.push({ mesh, mat, active: false, age: 0, life: 0.35, vx: 0, vy: 0, vz: 0 });
  }

  const _raycaster = new THREE.Raycaster();
  const _rayOrigin = new THREE.Vector3();
  const _rayDir = new THREE.Vector3();
  const _tmpA = new THREE.Vector3();
  const _tmpB = new THREE.Vector3();
  const _tmpC = new THREE.Vector3();
  const _tmpHit = new THREE.Vector3();
  const _dynColBuf = [];

  function spawnSmoke(pos, dir, count = 3) {
    let spawned = 0;
    for (let i = 0; i < smokePool.length && spawned < count; i++) {
      const s = smokePool[i];
      if (s.active) continue;
      s.active = true;
      s.age = 0;
      s.life = 0.9 + Math.random() * 0.65;
      s.baseScale = 0.35 + Math.random() * 0.3;
      s.mesh.position.set(
        pos.x + (Math.random() - 0.5) * 0.14,
        pos.y + (Math.random() - 0.5) * 0.12,
        pos.z + (Math.random() - 0.5) * 0.14
      );
      const spd = 1.2 + Math.random() * 1.4;
      s.vx = dir.x * spd + (Math.random() - 0.5) * 0.8;
      s.vy = dir.y * spd + 0.55 + Math.random() * 0.6;
      s.vz = dir.z * spd + (Math.random() - 0.5) * 0.8;
      s.mesh.scale.setScalar(s.baseScale);
      s.mat.opacity = 0.52;
      s.mesh.visible = true;
      spawned++;
    }
  }

  function spawnTracer(startPos, endPos, isEnemy = false) {
    for (let i = 0; i < tracerPool.length; i++) {
      const t = tracerPool[i];
      if (t.active) continue;
      t.active = true;
      t.age = 0;
      t.life = isEnemy ? 0.11 : 0.075;
      const arr = t.geo.attributes.position.array;
      arr[0] = startPos.x; arr[1] = startPos.y; arr[2] = startPos.z;
      arr[3] = endPos.x;   arr[4] = endPos.y;   arr[5] = endPos.z;
      t.geo.attributes.position.needsUpdate = true;
      t.mat.color.setHex(isEnemy ? 0xff7b42 : 0xffe49c);
      t.mat.opacity = 0.92;
      t.line.visible = true;
      return;
    }
  }

  function spawnImpact(pos, colorHex = 0xdcc59e) {
    for (let i = 0; i < impactPool.length; i++) {
      const p = impactPool[i];
      if (p.active) continue;
      p.active = true;
      p.age = 0;
      p.life = 0.28 + Math.random() * 0.16;
      p.mesh.position.copy(pos);
      p.mesh.scale.setScalar(0.55);
      p.vx = (Math.random() - 0.5) * 2.2;
      p.vy = 1.2 + Math.random() * 1.8;
      p.vz = (Math.random() - 0.5) * 2.2;
      p.mat.color.setHex(colorHex);
      p.mat.opacity = 0.88;
      p.mesh.visible = true;
      return;
    }
  }

  // =========================================================================
  // 4. Cover & Terrain Raycast Helper (Boulders, Buildings & Hills Block Shots!)
  // =========================================================================

  function raycastWorldCover(origin, dir, maxDist) {
    let bestDist = maxDist;
    let hitCover = false;
    _raycaster.set(origin, dir);
    const ray = _raycaster.ray;

    // 1. Static settlement buildings, walls, crates & props
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (ray.intersectBox(box, _tmpHit)) {
        const d = origin.distanceTo(_tmpHit);
        if (d > 0.35 && d < bestDist) {
          bestDist = d;
          hitCover = true;
        }
      }
    }

    // 2. Dynamic terrain chunk rocks & trees along the ray (sampled near origin & midpoint)
    if (terrainStreamer?.getNearbyColliders) {
      const probeDist = Math.min(bestDist * 0.5, 45);
      const px = origin.x + dir.x * probeDist;
      const pz = origin.z + dir.z * probeDist;
      const nearCols = terrainStreamer.getNearbyColliders(px, pz, _dynColBuf);
      for (let i = 0; i < nearCols.length; i++) {
        if (ray.intersectBox(nearCols[i], _tmpHit)) {
          const d = origin.distanceTo(_tmpHit);
          if (d > 0.35 && d < bestDist) {
            bestDist = d;
            hitCover = true;
          }
        }
      }
    }

    // 3. Terrain heightfield ray march (fast coarse steps + refine)
    const step = 3.5;
    let prevT = 0.5;
    for (let t = step; t < bestDist; t += step) {
      const sx = origin.x + dir.x * t;
      const sy = origin.y + dir.y * t;
      const sz = origin.z + dir.z * t;
      const gy = getTerrainHeight(sx, sz);
      if (sy <= gy) {
        // Binary refine
        let lo = prevT;
        let hi = t;
        for (let r = 0; r < 4; r++) {
          const mid = (lo + hi) * 0.5;
          const my = origin.y + dir.y * mid;
          const mgy = getTerrainHeight(origin.x + dir.x * mid, origin.z + dir.z * mid);
          if (my <= mgy) hi = mid;
          else lo = mid;
        }
        bestDist = hi;
        hitCover = true;
        break;
      }
      prevT = t;
    }

    return { dist: bestDist, hit: hitCover };
  }

  // =========================================================================
  // 5. Equip, Cycle, Reload & Fire Actions
  // =========================================================================

  function isNearHorse() {
    if (controller.isMounted) return true;
    if (!controller.horsePosition) return false;
    return Math.hypot(
      controller.position.x - controller.horsePosition.x,
      controller.position.z - controller.horsePosition.z
    ) <= 5.5;
  }

  function syncVisibleModels() {
    // Keep equippedId strictly synced with physical handWeapon in survivalState!
    if (equippedId !== survivalState.handWeapon) {
      equippedId = survivalState.handWeapon;
      if (!equippedId) {
        isAiming = false;
        reloading = false;
      }
    }
    const inFP = controller.cameraMode === 'first_person' && !controller.devMode && !controller.isInPortraitMode();
    const inTP = controller.cameraMode === 'third_person' && !controller.devMode && !controller.isInPortraitMode();
    const hand = getAimHand();
    const drawState = getDrawState();
    const showInHandTP = !drawState.active || drawState.weaponInHand;

    for (const wid of WEAPON_IDS) {
      const isRevolver = wid === 'revolver_colt';
      vmModels[wid].group.visible = inFP && equippedId === wid;
      tpModels[wid].group.visible = inTP && showInHandTP && equippedId === wid && !(isRevolver && hand === 'left');
    }

    const showOffRevolver = equippedId === 'revolver_colt' && (hand === 'dual' || hand === 'left');
    vmOffRevolver.group.visible = inFP && equippedId === 'revolver_colt' && hand === 'dual';
    tpOffRevolver.group.visible = inTP && showInHandTP && showOffRevolver;
  }

  function getDrawState() {
    if (drawTimer > 0 && drawTotal > 0 && equippedId) {
      const progress = clamp(1 - drawTimer / drawTotal, 0, 1);
      const grabT = (drawSource === 'sling' || drawSource === 'scabbard') ? 0.48 : 0.45;
      const spec = getWeaponSpec(equippedId);
      return {
        active: true,
        isHolstering: false,
        progress,
        source: drawSource,
        twoHanded: Boolean(spec?.twoHanded),
        hand: getAimHand(),
        weaponInHand: progress >= grabT,
        weaponId: equippedId
      };
    }
    if (holsteringTimer > 0 && holsteringTotal > 0 && holsteringWeaponId) {
      const progress = clamp(holsteringTimer / holsteringTotal, 0, 1); // Plays draw pose in reverse (1 -> 0)!
      const grabT = (holsteringSource === 'sling' || holsteringSource === 'scabbard') ? 0.48 : 0.45;
      const spec = getWeaponSpec(holsteringWeaponId);
      return {
        active: true,
        isHolstering: true,
        progress,
        source: holsteringSource,
        twoHanded: Boolean(spec?.twoHanded),
        hand: holsteringHand,
        weaponInHand: progress >= grabT,
        weaponId: holsteringWeaponId
      };
    }
    return {
      active: false,
      isHolstering: false,
      progress: 1,
      source: 'hand',
      twoHanded: false,
      hand: getAimHand(),
      weaponInHand: Boolean(equippedId),
      weaponId: equippedId
    };
  }

  function equipWeapon(weaponId) {
    if (survivalState.isDead || controller.isInPortraitMode()) return false;
    const nearHorse = isNearHorse();

    if (!weaponId) {
      if (!survivalState.handWeapon) return true;
      const prevWid = survivalState.handWeapon;
      const prevHand = getAimHand();
      const res = survivalState.stowHandWeapon({ nearHorse });
      if (!res.ok) {
        survivalState.pushToast(res.reason, 'info');
        return false;
      }
      equippedId = null;
      isAiming = false;
      reloading = false;
      drawTimer = 0;
      holsteringWeaponId = prevWid;
      holsteringSource = prevWid === 'revolver_colt'
        ? (prevHand === 'left' ? 'left_holster' : 'holster')
        : (survivalState.slingWeapon === prevWid ? 'sling' : 'scabbard');
      holsteringHand = prevHand;
      holsteringTotal = prevWid === 'revolver_colt' ? 0.44 : 0.62;
      holsteringTimer = holsteringTotal;
      combatAudio.playAction('hammer_cock');
      syncVisibleModels();
      return true;
    }

    if (!survivalState.ownsWeapon(weaponId)) {
      const spec = getWeaponSpec(weaponId);
      survivalState.pushToast(`You don't own the ${spec?.name || weaponId} — buy it at a Gunsmith Counter!`, 'info');
      return false;
    }

    const res = survivalState.drawPhysicalWeapon(weaponId, { nearHorse });
    if (!res.ok) {
      survivalState.pushToast(res.reason, 'info');
      return false;
    }

    equippedId = survivalState.handWeapon;
    reloading = false;
    isAiming = false;
    adsAlpha = 0;
    // Realistic draw timing: pulling from holster/sling/scabbard takes time; raising an already-held gun is fast!
    let dTime = 0.32;
    drawSource = res.from || 'holster';
    if (res.from === 'holster' || res.from === 'left_holster') {
      dTime = res.dual ? 0.72 : 0.62;
    } else if (res.from === 'sling') {
      dTime = 0.88;
    } else if (res.from === 'scabbard') {
      dTime = 1.08;
    }
    const handPenalty = survivalState.getHandImpairmentFactor ? survivalState.getHandImpairmentFactor() : 0;
    dTime *= (1.0 + handPenalty * 0.45);
    holsteringTimer = 0;
    holsteringWeaponId = null;
    drawTotal = dTime;
    drawTimer = dTime;
    fireCooldown = Math.max(0.25, dTime);
    pendingActionTimer = 0;
    if (equippedId) {
      combatAudio.playAction(equippedId === 'coach_shotgun' ? 'shotgun_close' : 'hammer_cock');
    }
    syncVisibleModels();
    return true;
  }

  /**
   * Draws (or toggles stowed) the firearm stored in a physical carry slot:
   * 'holster' ([1] Hip Revolver), 'sling' ([2] Back Longarm), or 'scabbard' ([3] Horse Saddle Scabbard).
   */
  function equipFromPhysicalSlot(slot) {
    if (survivalState.isDead || controller.isInPortraitMode()) return false;
    const nearHorse = isNearHorse();

    if (slot === 'holster') {
      if (survivalState.holsterWeapon) return equipWeapon(survivalState.holsterWeapon);
      if (survivalState.leftHolsterWeapon) return equipWeapon(survivalState.leftHolsterWeapon);
      if (equippedId === 'revolver_colt') return equipWeapon(null);
      if (survivalState.ownsWeapon('revolver_colt')) return equipWeapon('revolver_colt');
      survivalState.pushToast('No Revolver in your Hip Holster — buy one at a Gunsmith Counter!', 'info');
      return false;
    }

    if (slot === 'sling') {
      if (survivalState.slingWeapon) return equipWeapon(survivalState.slingWeapon);
      if (equippedId && equippedId !== 'revolver_colt' && survivalState.hasSling) {
        return equipWeapon(null);
      }
      if (!survivalState.hasSling) {
        survivalState.pushToast('No Back Shoulder Sling equipped — buy one at a Gunsmith Counter!', 'info');
      } else {
        survivalState.pushToast('Nothing slung on your back right now.', 'info');
      }
      return false;
    }

    if (slot === 'scabbard') {
      if (survivalState.scabbardWeapon) return equipWeapon(survivalState.scabbardWeapon);
      if (equippedId && equippedId !== 'revolver_colt' && nearHorse && survivalState.hasScabbard) {
        return equipWeapon(null);
      }
      if (!survivalState.hasScabbard) {
        survivalState.pushToast('No Horse Saddle Scabbard equipped — buy one at a Gunsmith Counter!', 'info');
      } else if (!nearHorse) {
        survivalState.pushToast('Walk to or mount your horse to reach your Saddle Scabbard!', 'info');
      } else {
        survivalState.pushToast('Your Horse Saddle Scabbard is empty.', 'info');
      }
      return false;
    }

    return false;
  }

  function cycleWeapon() {
    if (survivalState.isDead || controller.isInPortraitMode()) return;
    const nearHorse = isNearHorse();
    const accessible = WEAPON_IDS.filter((id) => {
      const loc = survivalState.getWeaponLocation(id);
      if (!loc) return false;
      if (loc === 'scabbard' && !nearHorse) return false;
      return true;
    });
    if (accessible.length === 0) {
      survivalState.pushToast('No firearms carried — buy a Holster, Sling, or Firearm at the Gunsmith Counter!', 'info');
      return;
    }
    if (!equippedId) {
      equipWeapon(accessible[0]);
      return;
    }
    const idx = accessible.indexOf(equippedId);
    if (idx < 0 || idx === accessible.length - 1) {
      // Try stowing back into holster/sling/scabbard; if no stow gear, cycle to first weapon
      const stowed = equipWeapon(null);
      if (!stowed && accessible.length > 1) {
        equipWeapon(accessible[0]);
      }
    } else {
      equipWeapon(accessible[idx + 1]);
    }
  }

  function startReload() {
    if (!equippedId || reloading || survivalState.isDead) return false;
    const spec = getWeaponSpec(equippedId);
    if (!spec) return false;
    const maxCap = getEffectiveMagSize(equippedId);
    const cur = chambers[equippedId] || 0;
    if (cur >= maxCap) return false;
    const reserve = survivalState.getItemCount(spec.ammoItemId);
    if (reserve <= 0) {
      combatAudio.playAction('dry_fire');
      survivalState.pushToast(`Out of ${spec.ammoLabel} ammunition! Buy more at a Gunsmith Counter.`, 'danger');
      return false;
    }

    reloading = true;
    isAiming = false;
    reloadShellSoundPlayed = false;

    const handPenalty = survivalState.getHandImpairmentFactor ? survivalState.getHandImpairmentFactor() : 0;
    const reloadMult = 1.0 + handPenalty * 0.55;
    if (spec.reloadMode === 'break_action') {
      reloadTotal = spec.reloadStepTime * reloadMult;
      reloadTimer = reloadTotal;
      combatAudio.playAction('shotgun_break');
    } else {
      reloadTotal = (spec.reloadStartDelay + spec.reloadStepTime) * reloadMult;
      reloadTimer = reloadTotal;
      combatAudio.playAction('hammer_cock');
    }
    return true;
  }

  function firePlayerWeapon() {
    if (!equippedId || survivalState.isDead || controller.devMode || controller.isInPortraitMode() || controller.isGameplayBlocked?.()) {
      return false;
    }
    if (drawTimer > 0 || fireCooldown > 0) return false;

    // Require aiming (Right-Click held) before firing — relaxed carry is non-threatening & safe!
    if (!isAiming || adsAlpha < 0.42) {
      if (aimHintCooldown <= 0) {
        survivalState.pushToast('Hold Right-Click to raise and aim your firearm before firing.', 'info');
        aimHintCooldown = 2.6;
      }
      return false;
    }

    const spec = getWeaponSpec(equippedId);
    if (!spec) return false;

    // Allow interrupting shell-by-shell reload to fire immediately in an emergency!
    if (reloading) {
      if (spec.reloadMode === 'shell_by_shell' && (chambers[equippedId] || 0) > 0) {
        reloading = false;
      } else {
        return false;
      }
    }

    const cur = chambers[equippedId] || 0;
    if (cur <= 0) {
      combatAudio.playAction('dry_fire');
      fireCooldown = 0.28;
      startReload();
      return false;
    }

    // Consume chambered round (alternating right/left when dual-wielding two revolvers!)
    const hand = getAimHand();
    const isDual = hand === 'dual';
    const useOffhandModel = (isDual && (dualFireTurn % 2 === 1)) || hand === 'left';
    if (isDual) dualFireTurn++;

    chambers[equippedId] = cur - 1;
    fireCooldown = isDual ? spec.fireInterval * 0.62 : spec.fireInterval;
    muzzleFlashTimer = 0.058;
    if (isDual && useOffhandModel) {
      recoilKickOff = 1.0;
    } else {
      recoilKick = 1.0;
    }

    // Schedule mechanical chamber action sound (hammer cock / rifle lever cycle)
    if (spec.chamberActionSound && chambers[equippedId] > 0) {
      pendingActionTimer = spec.chamberActionDelay;
      pendingActionSound = spec.chamberActionSound;
    }

    // Play distinct firearm sound!
    combatAudio.playGunshot(equippedId, 0);

    // Apply physical camera recoil kick (pitch up + slight horizontal kick)
    const adsRecoilMult = isAiming ? 0.72 : 1.0;
    recoilPitchVel += spec.recoilPitch * adsRecoilMult;
    controller.yaw += (Math.random() - 0.5) * spec.recoilYaw * adsRecoilMult;

    // Resolve exact 3D muzzle world position for flash light, smoke & tracer origin
    let activeModel;
    if (controller.cameraMode === 'first_person') {
      activeModel = (isDual && useOffhandModel) ? vmOffRevolver : vmModels[equippedId];
    } else {
      activeModel = (equippedId === 'revolver_colt' && useOffhandModel) ? tpOffRevolver : tpModels[equippedId];
    }
    activeModel.muzzle.getWorldPosition(_tmpA);
    activeModel.flash.visible = true;
    activeModel.flash.rotation.z = Math.random() * Math.PI * 2;

    muzzleLight.position.copy(_tmpA);
    muzzleLight.intensity = spec.muzzleLightIntensity;

    // Base aim ray from camera center
    camera.getWorldPosition(_rayOrigin);
    camera.getWorldDirection(_tmpB);
    spawnSmoke(_tmpA, _tmpB, spec.smokeCount);

    // Compute dynamic spread (ADS tightens, moving/mounted, arm trauma, hand frostbite & heatstroke widen)
    const moveSpd = controller._lastHorizontalSpeed || 0;
    const movePenalty = Math.min(0.018, moveSpd * 0.0022);
    const handPenalty = survivalState.getHandImpairmentFactor ? survivalState.getHandImpairmentFactor() : 0;
    const heatSway = ((survivalState.heatExhaustion || 0) / 100) * 0.012;
    const spread = THREE.MathUtils.lerp(spec.spreadHip, spec.spreadAds, adsAlpha) + movePenalty + handPenalty * 0.024 + heatSway;

    // Fire 1 slug (Revolver / Rifle) or 8 buckshot pellets (Coach Shotgun)!
    const npcHitAccum = new Map();
    const animalHitAccum = new Map();
    let anyRicochet = false;

    for (let p = 0; p < spec.pellets; p++) {
      // Uniform disk-like spread around aim forward vector
      _rayDir.copy(_tmpB);
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * spread;
      const right = _tmpC.set(-_tmpB.z, 0, _tmpB.x).normalize();
      const upX = _tmpB.y * right.z - _tmpB.z * right.y;
      const upY = _tmpB.z * right.x - _tmpB.x * right.z;
      const upZ = _tmpB.x * right.y - _tmpB.y * right.x;
      _rayDir.x += right.x * Math.cos(ang) * rad + upX * Math.sin(ang) * rad;
      _rayDir.y += right.y * Math.cos(ang) * rad + upY * Math.sin(ang) * rad;
      _rayDir.z += right.z * Math.cos(ang) * rad + upZ * Math.sin(ang) * rad;
      _rayDir.normalize();

      const cover = raycastWorldCover(_rayOrigin, _rayDir, spec.maxRange);
      let bestDist = cover.dist;
      let hitEnt = null;
      let hitResult = null;
      let hitAnimal = null;

      // Test active hydrated NPCs' articulated anatomical hitboxes!
      if (npcHydrator?.active) {
        _raycaster.set(_rayOrigin, _rayDir);
        _raycaster.far = bestDist;

        for (const ent of npcHydrator.active.values()) {
          if (ent.isDead || !ent.rig || !ent.rig.group.visible) continue;
          // Quick bounding-sphere reject before testing individual skeletal hitboxes
          const ex = ent.rig.group.position.x;
          const ey = ent.rig.group.position.y + 0.98;
          const ez = ent.rig.group.position.z;
          const dx = ex - _rayOrigin.x;
          const dy = ey - _rayOrigin.y;
          const dz = ez - _rayOrigin.z;
          const proj = dx * _rayDir.x + dy * _rayDir.y + dz * _rayDir.z;
          if (proj < 0 || proj > bestDist + 1.4) continue;
          const perpSq = (dx * dx + dy * dy + dz * dz) - proj * proj;
          if (perpSq > 1.55 * 1.55) continue;

          const approxDmg = computeRangeAdjustedDamage(spec, proj);
          const hit = ent.rig.hitboxes.raycast(_raycaster, approxDmg);
          if (hit && hit.distance < bestDist) {
            bestDist = hit.distance;
            hitEnt = ent;
            hitResult = hit;
          }
        }
      }

      // Also test active hydrated Wild Buffalo, Longhorn Cattle & Wild Horses!
      if (_herdHydrator?.raycastAnimals) {
        _raycaster.set(_rayOrigin, _rayDir);
        _raycaster.far = bestDist;
        const aDmg = computeRangeAdjustedDamage(spec, Math.min(bestDist, 45));
        const aHit = _herdHydrator.raycastAnimals(_raycaster, aDmg, bestDist);
        if (aHit && aHit.distance < bestDist) {
          bestDist = aHit.distance;
          hitEnt = null;
          hitResult = null;
          hitAnimal = aHit;
        }
      }

      // Also test huntable Small Game (Jackrabbits & River Mallard Ducks)!
      let hitSmall = null;
      if (_wildlifeSystem?.raycastSmallGame) {
        const sHit = _wildlifeSystem.raycastSmallGame(_rayOrigin, _rayDir, bestDist);
        if (sHit && sHit.distance < bestDist) {
          bestDist = sHit.distance;
          hitEnt = null;
          hitResult = null;
          hitAnimal = null;
          hitSmall = sHit;
        }
      }

      const endPoint = _tmpHit.copy(_rayOrigin).addScaledVector(_rayDir, bestDist);
      spawnTracer(_tmpA, endPoint, false);

      if (hitSmall) {
        spawnImpact(endPoint, 0xc83a2e);
        if (_wildlifeSystem.killSmallGame(hitSmall.entity)) {
          combatAudio.playAction('flesh_hit');
          hitMarkerTimer = 0.26;
          hitMarkerFatal = true;
          hitMarkerLabel = `${hitSmall.entity.label} Bagged`;
        }
      } else if (hitAnimal) {
        spawnImpact(endPoint, 0xc83a2e);
        const aid = hitAnimal.entity.id;
        const rec = animalHitAccum.get(aid) || { hit: hitAnimal, totalDamage: 0, isFatal: false };
        rec.totalDamage += hitAnimal.impact?.damage || 25;
        if (hitAnimal.impact?.isFatal) rec.isFatal = true;
        animalHitAccum.set(aid, rec);
      } else if (hitEnt && hitResult) {
        spawnImpact(endPoint, 0xc83a2e);
        const rec = npcHitAccum.get(hitEnt.id) || { ent: hitEnt, totalDamage: 0, bestHit: hitResult, pellets: 0, isFatal: false };
        rec.totalDamage += hitResult.damage;
        rec.pellets += 1;
        if (hitResult.damageMultiplier > rec.bestHit.damageMultiplier) rec.bestHit = hitResult;
        if (hitResult.isFatal) rec.isFatal = true;
        npcHitAccum.set(hitEnt.id, rec);
      } else if (cover.hit) {
        spawnImpact(endPoint, 0xdfd0b2);
        if (!anyRicochet && Math.random() < (spec.pellets > 1 ? 0.14 : 0.34)) {
          anyRicochet = true;
        }
      }
    }

    if (anyRicochet) {
      combatAudio.playAction('ricochet');
    }

    // Apply accumulated hits to struck NPCs
    if (npcHitAccum.size > 0) {
      combatAudio.playAction('flesh_hit');
      for (const rec of npcHitAccum.values()) {
        const outcome = npcHydrator.applyNpcBallisticHit?.(rec.ent, {
          ...rec.bestHit,
          damage: Math.round(rec.totalDamage),
          isFatal: rec.isFatal
        }, controller.position);
        hitMarkerTimer = 0.24;
        hitMarkerFatal = Boolean(outcome?.killed || rec.isFatal);
        hitMarkerLabel = outcome?.killed
          ? `FATAL — ${rec.bestHit.label}`
          : `${rec.bestHit.label} (${Math.round(rec.totalDamage)} dmg)`;
      }
    }

    // Apply accumulated hits to struck wildlife/cattle!
    if (animalHitAccum.size > 0 && _herdHydrator) {
      combatAudio.playAction('flesh_hit');
      for (const rec of animalHitAccum.values()) {
        const outcome = _herdHydrator.applyAnimalBallisticHit({
          ...rec.hit,
          impact: {
            ...rec.hit.impact,
            damage: Math.round(rec.totalDamage),
            isFatal: rec.isFatal
          }
        }, controller.position);
        hitMarkerTimer = 0.24;
        hitMarkerFatal = Boolean(outcome?.killed || rec.isFatal);
        hitMarkerLabel = outcome?.killed
          ? `DOWNED — ${rec.hit.impact?.label || 'Vital'}`
          : `${rec.hit.impact?.label || 'Hit'} (${Math.round(rec.totalDamage)} dmg)`;
      }
    }

    // Alert nearby NPCs (townsfolk flee, outlaws engage!) and spook nearby herds into contagious fear/stampedes!
    npcHydrator?.notifyGunshot?.(controller.position, equippedId);
    _herdHydrator?.notifyGunshot?.(controller.position, equippedId === 'coach_shotgun' ? 1.2 : 1.0);
    return true;
  }

  /**
   * Called by NpcHydrator when a hostile Outlaw or provoked Marshal fires at the player!
   */
  function fireNpcShot({ shooterPos, shooterName = 'Outlaw', targetPos, weaponId = 'revolver_colt', accuracy = 0.42 }) {
    if (survivalState.isDead || controller.devMode || controller.isInPortraitMode()) return;
    _herdHydrator?.notifyGunshot?.(shooterPos, 0.92);

    const dist = shooterPos.distanceTo(targetPos);
    combatAudio.playGunshot(weaponId, dist);

    // Muzzle flash illumination at enemy position
    muzzleLight.position.copy(shooterPos);
    muzzleLight.intensity = 14;
    muzzleFlashTimer = Math.max(muzzleFlashTimer, 0.055);

    const dir = _tmpB.subVectors(targetPos, shooterPos).normalize();
    spawnSmoke(shooterPos, dir, 2);

    // Check if player is safely behind boulder / wall / wagon cover!
    const cover = raycastWorldCover(shooterPos, dir, dist - 0.35);
    if (cover.hit && cover.dist < dist - 0.55) {
      const coverPoint = _tmpHit.copy(shooterPos).addScaledVector(dir, cover.dist);
      spawnTracer(shooterPos, coverPoint, true);
      spawnImpact(coverPoint, 0xdfd0b2);
      combatAudio.playAction('ricochet');
      return;
    }

    // Roll hit probability scaled by distance & player movement speed (moving targets are harder to hit!)
    const moveEvasion = Math.min(0.45, (controller._lastHorizontalSpeed || 0) * 0.04);
    const distScale = clamp(1.0 - dist / 95, 0.15, 1.0);
    const hitChance = clamp(accuracy * distScale * (1.0 - moveEvasion), 0.06, 0.72);

    if (Math.random() < hitChance) {
      spawnTracer(shooterPos, targetPos, true);
      // Realistic wound zone weighting (mostly limbs/abdomen, rare chest/head so permadeath feels tense & fair!)
      const r = Math.random();
      const zone =
        r < 0.26 ? 'left_arm' :
        r < 0.52 ? 'right_arm' :
        r < 0.72 ? 'left_leg' :
        r < 0.87 ? 'abdomen' :
        r < 0.96 ? 'chest_vitals' : 'head';
      const impact = survivalState.applyBallisticHit(zone, weaponId === 'carbine_rifle' ? 28 : 22, `Shot by ${shooterName}`);
      audio?.foley?.playHurtSound?.();
      combatAudio.spikeTension(1.0);
      if (impact && !survivalState.isDead) {
        survivalState.pushToast(`Wounded in ${impact.label} (-${Math.round(impact.damage)} HP)! Use Bandage [3] & take cover!`, 'danger');
      }
    } else {
      // Dramatic near-miss bullet zip & dust kick beside player
      const missPt = _tmpHit.copy(targetPos).add(new THREE.Vector3((Math.random() - 0.5) * 3.4, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 3.4));
      spawnTracer(shooterPos, missPt, true);
      spawnImpact(missPt, 0xdfd0b2);
      if (Math.random() < 0.55) combatAudio.playAction('ricochet');
    }
  }

  // =========================================================================
  // 6. Input Bindings (LMB Fire, RMB Aim, R Reload, Q Cycle, 6/7/8/9 Equip)
  // =========================================================================

  window.addEventListener('mousedown', (e) => {
    if (survivalState.isDead || controller.isInPortraitMode() || controller.devMode || controller.isGameplayBlocked?.()) return;
    if (!controller.isLocked) return;
    if (e.button === 0 && equippedId) {
      firePlayerWeapon();
    } else if (e.button === 2 && equippedId) {
      isAiming = true;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 2) {
      isAiming = false;
    }
  });

  window.addEventListener('contextmenu', (e) => {
    if (controller.isLocked || equippedId) {
      e.preventDefault();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (survivalState.isDead || controller.isInPortraitMode() || controller.isTransitioning() || controller.isGameplayBlocked?.()) return;
    if (controller.devMode) return;
    const inDialogue = document.body.classList.contains('npc-dialogue-active');

    if (!inDialogue && e.code === 'Digit1' && !e.repeat) {
      equipFromPhysicalSlot('holster');
    } else if (!inDialogue && e.code === 'Digit2' && !e.repeat) {
      equipFromPhysicalSlot('sling');
    } else if (!inDialogue && e.code === 'Digit3' && !e.repeat) {
      equipFromPhysicalSlot('scabbard');
    } else if (e.code === 'KeyX' && !e.repeat && equippedId) {
      equipWeapon(null);
    } else if (!inDialogue && e.code === 'KeyC' && !e.repeat && equippedId && drawTimer <= 0) {
      // Live Holdup callout while holding a firearm!
      const lookDir = new THREE.Vector3();
      camera.getWorldDirection(lookDir);
      const res = npcHydrator?.triggerPlayerHoldup?.(controller.position, lookDir, {
        isAiming: Boolean(isAiming),
        weaponId: equippedId
      });
      if (res?.ok) {
        combatAudio.playAction('hammer_cock');
        survivalState.pushToast(res.message, 'warn');
      } else if (res?.reason) {
        survivalState.pushToast(res.reason, 'info');
      }
    } else if (e.code === 'KeyQ' && !e.repeat && !controller.isMounted && !controller.activeWagon) {
      cycleWeapon();
    } else if (e.code === 'KeyR' && !e.repeat && equippedId) {
      const maxCap = getEffectiveMagSize(equippedId);
      if (maxCap > 0 && (chambers[equippedId] || 0) < maxCap) {
        startReload();
      }
    }
  });

  // =========================================================================
  // 7. Per-Frame Update: ADS FOV, Recoil, Reload State, Viewmodel & Pooled FX
  // =========================================================================

  function update(dt) {
    if (fireCooldown > 0) fireCooldown = Math.max(0, fireCooldown - dt);
    if (drawTimer > 0) drawTimer = Math.max(0, drawTimer - dt);
    if (holsteringTimer > 0) {
      holsteringTimer = Math.max(0, holsteringTimer - dt);
      if (holsteringTimer <= 0) holsteringWeaponId = null;
    }
    if (aimHintCooldown > 0) aimHintCooldown = Math.max(0, aimHintCooldown - dt);
    if (hitMarkerTimer > 0) hitMarkerTimer = Math.max(0, hitMarkerTimer - dt);

    // Delayed mechanical action (hammer cock / lever cycle)
    if (pendingActionTimer > 0) {
      pendingActionTimer -= dt;
      if (pendingActionTimer <= 0 && pendingActionSound) {
        combatAudio.playAction(pendingActionSound);
        pendingActionSound = null;
      }
    }

    // Reload progression
    if (reloading && equippedId) {
      const spec = getWeaponSpec(equippedId);
      reloadTimer -= dt;

      if (spec.reloadMode === 'break_action') {
        if (!reloadShellSoundPlayed && reloadTimer <= spec.reloadStepTime * 0.55) {
          reloadShellSoundPlayed = true;
          combatAudio.playAction('shell_insert');
        }
        if (reloadTimer <= 0) {
          const needed = spec.magSize - (chambers[equippedId] || 0);
          const avail = survivalState.getItemCount(spec.ammoItemId);
          const loadQty = Math.min(needed, avail);
          if (loadQty > 0) {
            survivalState.removeItem(spec.ammoItemId, loadQty);
            chambers[equippedId] = (chambers[equippedId] || 0) + loadQty;
          }
          combatAudio.playAction('shotgun_close');
          reloading = false;
        }
      } else {
        // Shell-by-shell revolver / lever-action tube gate loading
        if (reloadTimer <= 0) {
          const maxCap = getEffectiveMagSize(equippedId);
          const avail = survivalState.getItemCount(spec.ammoItemId);
          if (avail > 0 && (chambers[equippedId] || 0) < maxCap) {
            survivalState.removeItem(spec.ammoItemId, 1);
            chambers[equippedId] = (chambers[equippedId] || 0) + 1;
            combatAudio.playAction('shell_insert');
            if (chambers[equippedId] < maxCap && survivalState.getItemCount(spec.ammoItemId) > 0) {
              reloadTimer = spec.reloadStepTime;
            } else {
              reloading = false;
              if (spec.chamberActionSound) combatAudio.playAction(spec.chamberActionSound);
            }
          } else {
            reloading = false;
          }
        }
      }
    }

    // Apply smooth camera recoil pitch recovery
    if (recoilPitchVel > 0.0005) {
      const step = recoilPitchVel * Math.min(1, dt * 16);
      controller.pitch = clamp(controller.pitch + step, -1.45, 1.45);
      recoilPitchVel -= step;
    }
    if (recoilKick > 0) {
      recoilKick = Math.max(0, recoilKick - dt * 5.8);
    }
    if (recoilKickOff > 0) {
      recoilKickOff = Math.max(0, recoilKickOff - dt * 5.8);
    }

    // Smooth ADS interpolation & dynamic camera FOV tightening!
    const spec = equippedId ? getWeaponSpec(equippedId) : null;
    const canAim = Boolean(spec) && drawTimer <= 0 && !reloading && !controller.isInPortraitMode() && !controller.devMode && controller.isLocked;
    const targetAds = (isAiming && canAim) ? 1.0 : 0.0;
    adsAlpha = THREE.MathUtils.lerp(adsAlpha, targetAds, Math.min(1, dt * (spec?.adsSpeed || 10)));

    const targetFov = spec ? THREE.MathUtils.lerp(BASE_FOV, spec.adsFov, adsAlpha) : BASE_FOV;
    if (Math.abs(camera.fov - targetFov) > 0.04) {
      camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, Math.min(1, dt * 11));
      camera.updateProjectionMatrix();
    }

    // Sync 1st/3rd person weapon model visibility & animate 1st-person viewmodel
    syncVisibleModels();
    if (spec && controller.cameraMode === 'first_person' && !controller.isInPortraitMode()) {
      const vm = vmModels[equippedId];
      const spd = controller._lastHorizontalSpeed || 0;
      walkBobPhase += dt * (spd > 0.4 ? 8.2 : 1.7);
      const bobAmp = (spd > 0.4 ? 0.011 : 0.0022) * (1 - adsAlpha * 0.78);
      const drawFrac = drawTotal > 0 ? clamp(1 - drawTimer / drawTotal, 0, 1) : 1;
      const drawDrop = (1 - drawFrac) * (1 - drawFrac);

      let tx, ty, tz, rx = 0, ry = 0, rz = 0;
      if (reloading) {
        [tx, ty, tz] = spec.vmReloadPos;
        [rx, ry, rz] = spec.vmReloadRot;
        ty += Math.sin(performance.now() * 0.014) * 0.014;
      } else {
        tx = THREE.MathUtils.lerp(spec.vmHipPos[0], spec.vmAdsPos[0], adsAlpha);
        ty = THREE.MathUtils.lerp(spec.vmHipPos[1], spec.vmAdsPos[1], adsAlpha) - drawDrop * 0.28;
        tz = THREE.MathUtils.lerp(spec.vmHipPos[2], spec.vmAdsPos[2], adsAlpha) + drawDrop * 0.12;
        const carryRot = spec.vmCarryRot || [0, 0, 0];
        rx = THREE.MathUtils.lerp(carryRot[0], 0, adsAlpha) - drawDrop * 0.55;
        ry = THREE.MathUtils.lerp(carryRot[1], 0, adsAlpha);
        rz = THREE.MathUtils.lerp(carryRot[2], 0, adsAlpha);
      }

      const hand = getAimHand();
      const sideSign = (equippedId === 'revolver_colt' && hand === 'left') ? -1 : 1;

      vm.group.position.set(
        tx * sideSign + Math.cos(walkBobPhase * 0.5) * bobAmp,
        ty + Math.sin(walkBobPhase) * bobAmp + recoilKick * 0.012,
        tz + recoilKick * spec.recoilKickZ
      );
      vm.group.rotation.set(
        rx + recoilKick * spec.recoilKickRotX,
        ry,
        rz * sideSign
      );

      // Animate 2nd (left-hand) revolver viewmodel when dual-wielding!
      if (equippedId === 'revolver_colt' && hand === 'dual') {
        const offTx = THREE.MathUtils.lerp(-spec.vmHipPos[0], -0.11, adsAlpha);
        const offTy = THREE.MathUtils.lerp(spec.vmHipPos[1], spec.vmAdsPos[1] - 0.015, adsAlpha);
        const offTz = THREE.MathUtils.lerp(spec.vmHipPos[2], spec.vmAdsPos[2], adsAlpha);
        vmOffRevolver.group.position.set(
          offTx - Math.cos(walkBobPhase * 0.5) * bobAmp,
          offTy + Math.sin(walkBobPhase + 1.2) * bobAmp + recoilKickOff * 0.012,
          offTz + recoilKickOff * spec.recoilKickZ
        );
        vmOffRevolver.group.rotation.set(
          rx + recoilKickOff * spec.recoilKickRotX,
          ry,
          -rz
        );
        if (vmOffRevolver.movingParts?.cylinder && recoilKickOff > 0.1) {
          vmOffRevolver.movingParts.cylinder.rotation.y += dt * 10;
        }
      }

      // Animate shotgun break-action barrel tilt during reload!
      if (equippedId === 'coach_shotgun' && vm.movingParts?.barrelPivot) {
        const targetTilt = reloading ? -0.68 : 0;
        vm.movingParts.barrelPivot.rotation.x = THREE.MathUtils.lerp(
          vm.movingParts.barrelPivot.rotation.x,
          targetTilt,
          Math.min(1, dt * 12)
        );
      }
      // Animate revolver cylinder spin on fire
      if (equippedId === 'revolver_colt' && vm.movingParts?.cylinder && recoilKick > 0.1) {
        vm.movingParts.cylinder.rotation.y += dt * 10;
      }
      // Animate rifle lever throw after shot
      if (equippedId === 'carbine_rifle' && vm.movingParts?.lever) {
        const leverTarget = (fireCooldown > 0.25 && fireCooldown < 0.72) ? 0.85 : 0.15;
        vm.movingParts.lever.rotation.x = THREE.MathUtils.lerp(
          vm.movingParts.lever.rotation.x,
          leverTarget,
          Math.min(1, dt * 18)
        );
      }
    }

    // Muzzle flash & dynamic lighting decay
    if (muzzleFlashTimer > 0) {
      muzzleFlashTimer -= dt;
      if (muzzleFlashTimer <= 0) {
        muzzleLight.intensity = 0;
        for (const wid of WEAPON_IDS) {
          vmModels[wid].flash.visible = false;
          tpModels[wid].flash.visible = false;
        }
        vmOffRevolver.flash.visible = false;
        tpOffRevolver.flash.visible = false;
      }
    }

    // Update pooled gunsmoke clouds
    for (let i = 0; i < smokePool.length; i++) {
      const s = smokePool[i];
      if (!s.active) continue;
      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        s.mesh.visible = false;
        continue;
      }
      const u = s.age / s.life;
      s.mesh.position.x += s.vx * dt;
      s.mesh.position.y += s.vy * dt;
      s.mesh.position.z += s.vz * dt;
      s.vx *= 1 - dt * 2.2;
      s.vz *= 1 - dt * 2.2;
      s.mesh.scale.setScalar(s.baseScale * (1 + u * 3.8));
      s.mat.opacity = 0.48 * (1 - u) * (1 - u);
    }

    // Update pooled bullet tracers
    for (let i = 0; i < tracerPool.length; i++) {
      const t = tracerPool[i];
      if (!t.active) continue;
      t.age += dt;
      if (t.age >= t.life) {
        t.active = false;
        t.line.visible = false;
        continue;
      }
      t.mat.opacity = 0.92 * (1 - t.age / t.life);
    }

    // Update pooled impact dust bursts
    for (let i = 0; i < impactPool.length; i++) {
      const p = impactPool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      const u = p.age / p.life;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.vy -= 5.8 * dt;
      p.mesh.scale.setScalar(0.55 + u * 1.4);
      p.mat.opacity = 0.85 * (1 - u);
    }

    // Update Audio Whiplash (ambient wind ducking + tense heartbeat)
    combatAudio.update(dt, {
      healthRatio: survivalState.health / Math.max(1, survivalState.maxHealth),
      bleeding: survivalState.bleeding > 0
    });
  }

  function getHudState() {
    const spec = equippedId ? getWeaponSpec(equippedId) : null;
    return {
      equippedId,
      spec,
      isDualWielding: survivalState.isDualWielding(),
      magSize: equippedId ? getEffectiveMagSize(equippedId) : 0,
      chamber: equippedId ? (chambers[equippedId] || 0) : 0,
      reserve: spec ? survivalState.getItemCount(spec.ammoItemId) : 0,
      isAiming: isAiming && drawTimer <= 0,
      adsAlpha,
      isDrawing: drawTimer > 0,
      drawFrac: drawTotal > 0 ? clamp(1 - drawTimer / drawTotal, 0, 1) : 1,
      reloading,
      reloadFrac: reloading && reloadTotal > 0 ? clamp(1 - reloadTimer / reloadTotal, 0, 1) : 0,
      recoilKick,
      hitMarkerActive: hitMarkerTimer > 0,
      hitMarkerFatal,
      hitMarkerLabel,
      tension: combatAudio.getTension(),
      ownedWeapons: WEAPON_IDS.filter((id) => survivalState.hasItem(id)),
      holsterWeapon: survivalState.holsterWeapon || survivalState.leftHolsterWeapon,
      slingWeapon: survivalState.slingWeapon,
      scabbardWeapon: survivalState.scabbardWeapon,
      hasHolster: survivalState.hasHolster,
      hasSling: survivalState.hasSling,
      hasScabbard: survivalState.hasScabbard
    };
  }

  return {
    equipWeapon,
    equipFromPhysicalSlot,
    cycleWeapon,
    startReload,
    firePlayerWeapon,
    fireNpcShot,
    setHerdHydrator: (hh) => { _herdHydrator = hh; },
    setWildlifeSystem: (w) => { _wildlifeSystem = w; },
    combatAudio,
    getHudState,
    getAimHand,
    getDrawState,
    getChambers: () => ({ ...chambers }),
    setChambers: (data) => {
      if (!data) return;
      for (const id of WEAPON_IDS) {
        if (Number.isFinite(data[id])) {
          const spec = getWeaponSpec(id);
          chambers[id] = clamp(Math.round(data[id]), 0, spec ? spec.magSize * 2 : 12);
        }
      }
    },
    isArmed: () => Boolean(equippedId),
    isAiming: () => Boolean(equippedId && isAiming && drawTimer <= 0 && adsAlpha >= 0.35),
    isDrawing: () => drawTimer > 0,
    getEquippedWeaponSpec: () => (equippedId ? getWeaponSpec(equippedId) : null),
    update
  };
}
