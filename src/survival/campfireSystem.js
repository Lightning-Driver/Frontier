// Frontier Campfire Pitching, World Campfire Detection & Real-Time 3D Physical Cooking System
// Supports:
// - Cast-Iron Camp Skillet (`cast_iron_pan`): sits on the coals, holds up to 3 cuts at once, cooks fast (~8s)
// - Improvised Rotating Roasting Stick (no pan needed!): holds 1 cut at a time, rotates over the flame, cooks slower (~15s)
// - Enamel Tin Coffee Cup (`tin_cup`): sits on fire stones, boils coffee (~9s) with rising steam

import * as THREE from 'three';
import { addCampfire } from '../world/village/interiorProps.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { getTerrainHeight } from '../world/terrain.js';
import { getItemDef } from './itemCatalog.js';

const _tmpWorldPos = new THREE.Vector3();
const _rawMeatColor = new THREE.Color(0xb84e48);
const _cookedMeatColor = new THREE.Color(0x5e2d17);

export const PAN_COOK_SECONDS = 8.0;
export const PAN_MAX_SLOTS = 3;
export const STICK_COOK_SECONDS = 15.0;
export const COFFEE_BOIL_SECONDS = 9.0;

const COOK_MAP = Object.freeze({
  raw_steak: 'cooked_steak',
  salted_pork: 'cooked_pork',
  raw_small_game: 'cooked_small_game'
});

function buildCastIronPanGroup() {
  const g = new THREE.Group();
  const ironMat = new THREE.MeshStandardMaterial({ color: 0x222022, roughness: 0.62, metalness: 0.72 });

  // Skillet base & raised rim
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.17, 0.045, 14), ironMat);
  base.castShadow = true;
  g.add(base);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.018, 6, 16), ironMat);
  rim.rotation.x = Math.PI * 0.5;
  rim.position.y = 0.025;
  g.add(rim);

  // Long forged iron handle resting out toward the stones
  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.036), ironMat);
  handle.position.set(0.30, 0.032, 0);
  handle.rotation.z = 0.12;
  g.add(handle);

  return g;
}

function buildTinCupGroup() {
  const g = new THREE.Group();
  const tinMat = new THREE.MeshStandardMaterial({ color: 0xc2c8cc, roughness: 0.36, metalness: 0.76 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x263442, roughness: 0.42, metalness: 0.4 });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x2b170b, roughness: 0.25, metalness: 0.05 });

  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.13, 12), tinMat);
  body.position.y = 0.065;
  body.castShadow = true;
  g.add(body);

  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 6, 12), rimMat);
  lip.rotation.x = Math.PI * 0.5;
  lip.position.y = 0.13;
  g.add(lip);

  const liquid = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.060, 0.012, 10), coffeeMat);
  liquid.position.y = 0.115;
  g.add(liquid);

  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 6, 10, Math.PI), tinMat);
  handle.position.set(0.068, 0.072, 0);
  handle.rotation.z = -Math.PI * 0.5;
  g.add(handle);

  return g;
}

function buildRoastingStickGroup() {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x5c3e24, roughness: 0.9 });

  // Two Y-forked wooden support stakes flanking the flame
  for (const sx of [-0.54, 0.54]) {
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.72, 6), woodMat);
    stake.position.set(sx, 0.34, 0);
    stake.rotation.z = sx > 0 ? 0.08 : -0.08;
    stake.castShadow = true;
    g.add(stake);
  }

  // Rotating horizontal spit stick resting across both stakes above the flame
  const spitPivot = new THREE.Group();
  spitPivot.position.set(0, 0.64, 0);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.24, 6), woodMat);
  stick.rotation.z = Math.PI * 0.5;
  spitPivot.add(stick);
  g.add(spitPivot);

  return { group: g, spitPivot };
}

function createMeatCutMesh(rawId) {
  const mat = new THREE.MeshStandardMaterial({ color: _rawMeatColor.clone(), roughness: 0.72 });
  const isSmall = rawId === 'raw_small_game';
  const geo = isSmall
    ? new THREE.SphereGeometry(0.055, 8, 6)
    : new THREE.BoxGeometry(0.11, 0.042, 0.082);
  const mesh = new THREE.Mesh(geo, mat);
  if (isSmall) mesh.scale.set(1.25, 0.78, 0.92);
  mesh.castShadow = true;
  return { mesh, mat };
}

function createSteamPuffMesh() {
  const mat = new THREE.MeshBasicMaterial({
    color: 0xf4f0e8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });
  return new THREE.Mesh(new THREE.SphereGeometry(0.055, 6, 5), mat);
}

export function createCampfireSystem({ scene, sharedMats, lighting, animatedFlames, onToast = null }) {
  const playerCampGroup = new THREE.Group();
  playerCampGroup.name = 'PlayerCampfires';
  scene.add(playerCampGroup);

  const cookingPropsGroup = new THREE.Group();
  cookingPropsGroup.name = 'CampfireCookingProps';
  scene.add(cookingPropsGroup);

  const playerFires = [];
  const stations = new Map(); // fireKey -> station record

  function makeFireKey(x, z) {
    return `${Math.round(x)}_${Math.round(z)}`;
  }

  function getOrCreateStation(fire) {
    const key = fire.key || makeFireKey(fire.x, fire.z);
    let st = stations.get(key);
    if (st) return st;

    const root = new THREE.Group();
    const baseY = fire.baseY ?? getTerrainHeight(fire.x, fire.z);
    root.position.set(fire.x, baseY, fire.z);
    cookingPropsGroup.add(root);

    // Build reusable 3D cookware sub-groups (toggled visible only when placed on the fire!)
    const panGroup = buildCastIronPanGroup();
    panGroup.position.set(0.32, 0.22, 0.14);
    panGroup.visible = false;
    root.add(panGroup);

    const cupGroup = buildTinCupGroup();
    cupGroup.position.set(-0.42, 0.20, 0.24);
    cupGroup.visible = false;
    root.add(cupGroup);

    const stickBuilt = buildRoastingStickGroup();
    stickBuilt.group.visible = false;
    root.add(stickBuilt.group);

    // 4 pooled steam puffs rising from active pan/cup/stick
    const steamPuffs = [];
    for (let i = 0; i < 4; i++) {
      const m = createSteamPuffMesh();
      m.visible = false;
      root.add(m);
      steamPuffs.push({ mesh: m, phase: i * 0.25, source: 'pan' });
    }

    st = {
      key,
      x: fire.x,
      z: fire.z,
      baseY,
      root,
      panGroup,
      cupGroup,
      stickGroup: stickBuilt.group,
      spitPivot: stickBuilt.spitPivot,
      steamPuffs,
      panItems: [],  // up to 3: { rawId, cookedId, elapsed, duration, ready, notified, mesh, mat }
      stickItem: null, // max 1: { rawId, cookedId, elapsed, duration, ready, notified, mesh, mat }
      cupJob: null   // max 1: { elapsed, duration, ready, notified }
    };
    stations.set(key, st);
    return st;
  }

  /**
   * Returns the closest campfire flame world position within `maxDist` meters, or null.
   */
  function getNearestCampfire(playerPos, maxDist = 3.8) {
    let best = null;
    let bestDist = maxDist;
    for (let i = 0; i < animatedFlames.length; i++) {
      const f = animatedFlames[i];
      if (!f || !f.parent) continue;
      f.getWorldPosition(_tmpWorldPos);
      const d = Math.hypot(playerPos.x - _tmpWorldPos.x, playerPos.z - _tmpWorldPos.z);
      if (d < bestDist && Math.abs(playerPos.y - _tmpWorldPos.y) < 3.5) {
        bestDist = d;
        const baseY = _tmpWorldPos.y - 0.46;
        best = {
          key: makeFireKey(_tmpWorldPos.x, _tmpWorldPos.z),
          x: _tmpWorldPos.x,
          y: _tmpWorldPos.y,
          baseY,
          z: _tmpWorldPos.z,
          dist: d
        };
      }
    }
    return best;
  }

  /**
   * Pitches a permanent-for-session 3D campfire ~2.0m in front of the player on open dry ground.
   */
  function pitchCampfireInFront(controller) {
    if (!controller) return { ok: false, reason: 'Unavailable right now.' };
    if (controller.isMounted || controller.activeWagon) {
      return { ok: false, reason: 'Dismount before pitching a campfire.' };
    }
    if (lighting && lighting.interiorFactor > 0.35) {
      return { ok: false, reason: 'Cannot light a campfire indoors.' };
    }

    const fwdX = -Math.sin(controller.yaw);
    const fwdZ = -Math.cos(controller.yaw);
    const tx = controller.position.x + fwdX * 2.1;
    const tz = controller.position.z + fwdZ * 2.1;

    const mw = getMacroWorld();
    if (tx >= mw.getCoastlineX(tz) - 2.0) {
      return { ok: false, reason: 'Too close to the Atlantic surf to light a fire.' };
    }
    const lake = mw.queryLake(tx, tz);
    if (lake && lake.normDist < 1.03) {
      return { ok: false, reason: 'Ground is underwater — step onto dry bank.' };
    }
    const river = mw.queryRiver(tx, tz);
    if (river && river.dist < (river.halfWidth || 10) * 1.02) {
      return { ok: false, reason: 'Too wet near the river — move to dry ground.' };
    }

    const ty = getTerrainHeight(tx, tz);
    const flame = addCampfire(playerCampGroup, sharedMats, lighting, tx, ty, tz);
    if (flame) {
      animatedFlames.push(flame);
      playerFires.push({ x: tx, y: ty, z: tz, flame });
    }
    return { ok: true, x: tx, y: ty, z: tz };
  }

  // --- Physical 3D Cooking & Boiling Actions ---

  function startPanCook(fire, rawItemId, survivalState) {
    if (!fire || !survivalState) return { ok: false, reason: 'No campfire nearby.' };
    const cookedId = COOK_MAP[rawItemId];
    if (!cookedId) return { ok: false, reason: 'Cannot cook that item in a skillet.' };
    if (!survivalState.hasItem('cast_iron_pan')) {
      return { ok: false, reason: 'Need a Cast-Iron Camp Skillet ($7 at General Store) — or use the Roasting Stick!' };
    }
    const st = getOrCreateStation(fire);
    if (st.panItems.length >= PAN_MAX_SLOTS) {
      return { ok: false, reason: `Skillet is full (${PAN_MAX_SLOTS}/${PAN_MAX_SLOTS} cuts) — collect ready cuts first.` };
    }
    if (!survivalState.removeItem(rawItemId, 1)) {
      return { ok: false, reason: 'No raw meat left in your packs.' };
    }

    const slotIdx = st.panItems.length;
    const offsets = [
      [-0.06, 0.04, -0.04],
      [0.065, 0.04, -0.02],
      [0.0, 0.04, 0.065]
    ];
    const cut = createMeatCutMesh(rawItemId);
    const off = offsets[slotIdx] || [0, 0.04, 0];
    cut.mesh.position.set(off[0], off[1], off[2]);
    cut.mesh.rotation.y = slotIdx * 1.1;
    st.panGroup.add(cut.mesh);
    st.panGroup.visible = true;

    st.panItems.push({
      rawId: rawItemId,
      cookedId,
      elapsed: 0,
      duration: PAN_COOK_SECONDS,
      ready: false,
      notified: false,
      mesh: cut.mesh,
      mat: cut.mat
    });
    return { ok: true, method: 'pan', duration: PAN_COOK_SECONDS };
  }

  function startStickRoast(fire, rawItemId, survivalState) {
    if (!fire || !survivalState) return { ok: false, reason: 'No campfire nearby.' };
    const cookedId = COOK_MAP[rawItemId];
    if (!cookedId) return { ok: false, reason: 'Cannot roast that item on a stick.' };
    const st = getOrCreateStation(fire);
    if (st.stickItem) {
      return { ok: false, reason: 'The roasting stick already holds a cut of meat! Buy an Iron Skillet to cook 3 at once.' };
    }
    if (!survivalState.removeItem(rawItemId, 1)) {
      return { ok: false, reason: 'No raw meat left in your packs.' };
    }

    const cut = createMeatCutMesh(rawItemId);
    cut.mesh.position.set(0, 0, 0);
    st.spitPivot.add(cut.mesh);
    st.stickGroup.visible = true;

    st.stickItem = {
      rawId: rawItemId,
      cookedId,
      elapsed: 0,
      duration: STICK_COOK_SECONDS,
      ready: false,
      notified: false,
      mesh: cut.mesh,
      mat: cut.mat
    };
    return { ok: true, method: 'stick', duration: STICK_COOK_SECONDS };
  }

  function startCoffeeBoil(fire, survivalState) {
    if (!fire || !survivalState) return { ok: false, reason: 'No campfire nearby.' };
    if (!survivalState.hasItem('tin_cup')) {
      return { ok: false, reason: 'Buy an Enamel Tin Coffee Cup ($2.50 at any General Store) to boil coffee on the fire!' };
    }
    const st = getOrCreateStation(fire);
    if (st.cupJob) {
      return { ok: false, reason: st.cupJob.ready ? 'Hot Coffee is ready — collect it first!' : 'Coffee is already boiling in the Tin Cup.' };
    }
    if (!survivalState.removeItem('coffee_tin', 1)) {
      return { ok: false, reason: 'Need Roasted Coffee Grounds.' };
    }
    st.cupGroup.visible = true;
    st.cupJob = {
      elapsed: 0,
      duration: COFFEE_BOIL_SECONDS,
      ready: false,
      notified: false
    };
    return { ok: true, method: 'cup', duration: COFFEE_BOIL_SECONDS };
  }

  function collectReadyItems(fire, survivalState) {
    if (!fire || !survivalState) return { ok: false, collected: [] };
    const st = stations.get(fire.key || makeFireKey(fire.x, fire.z));
    if (!st) return { ok: false, collected: [] };

    const collected = [];

    // 1. Collect ready skillet cuts
    for (let i = st.panItems.length - 1; i >= 0; i--) {
      const it = st.panItems[i];
      if (!it.ready) continue;
      if (survivalState.addItem(it.cookedId, 1)) {
        st.panGroup.remove(it.mesh);
        it.mesh.geometry?.dispose?.();
        it.mat?.dispose?.();
        st.panItems.splice(i, 1);
        collected.push(it.cookedId);
      }
    }
    if (st.panItems.length === 0) st.panGroup.visible = false;

    // 2. Collect ready stick roast
    if (st.stickItem && st.stickItem.ready) {
      if (survivalState.addItem(st.stickItem.cookedId, 1)) {
        st.spitPivot.remove(st.stickItem.mesh);
        st.stickItem.mesh.geometry?.dispose?.();
        st.stickItem.mat?.dispose?.();
        collected.push(st.stickItem.cookedId);
        st.stickItem = null;
        st.stickGroup.visible = false;
      }
    }

    // 3. Collect ready boiled coffee
    if (st.cupJob && st.cupJob.ready) {
      if (survivalState.addItem('campfire_coffee', 1)) {
        collected.push('campfire_coffee');
        st.cupJob = null;
        st.cupGroup.visible = false;
      }
    }

    return { ok: collected.length > 0, collected };
  }

  function getStationState(fire) {
    if (!fire) return null;
    const st = stations.get(fire.key || makeFireKey(fire.x, fire.z));
    if (!st) {
      return {
        panItems: [],
        stickItem: null,
        cupJob: null,
        readyCount: 0,
        cookingCount: 0
      };
    }
    let readyCount = 0;
    let cookingCount = 0;
    const panItems = st.panItems.map((it) => {
      if (it.ready) readyCount++;
      else cookingCount++;
      return {
        rawId: it.rawId,
        cookedId: it.cookedId,
        progress: Math.min(1, it.elapsed / it.duration),
        remainingSec: Math.max(0, it.duration - it.elapsed),
        ready: it.ready
      };
    });
    let stickItem = null;
    if (st.stickItem) {
      if (st.stickItem.ready) readyCount++;
      else cookingCount++;
      stickItem = {
        rawId: st.stickItem.rawId,
        cookedId: st.stickItem.cookedId,
        progress: Math.min(1, st.stickItem.elapsed / st.stickItem.duration),
        remainingSec: Math.max(0, st.stickItem.duration - st.stickItem.elapsed),
        ready: st.stickItem.ready
      };
    }
    let cupJob = null;
    if (st.cupJob) {
      if (st.cupJob.ready) readyCount++;
      else cookingCount++;
      cupJob = {
        progress: Math.min(1, st.cupJob.elapsed / st.cupJob.duration),
        remainingSec: Math.max(0, st.cupJob.duration - st.cupJob.elapsed),
        ready: st.cupJob.ready
      };
    }
    return { panItems, stickItem, cupJob, readyCount, cookingCount };
  }

  function update(dt) {
    if (stations.size === 0) return;
    for (const st of stations.values()) {
      let hasPan = st.panItems.length > 0;
      let hasStick = Boolean(st.stickItem);
      let hasCup = Boolean(st.cupJob);

      // Update Cast-Iron Skillet cuts (browning color + sizzling)
      for (let i = 0; i < st.panItems.length; i++) {
        const it = st.panItems[i];
        if (!it.ready) {
          it.elapsed += dt;
          const p = Math.min(1, it.elapsed / it.duration);
          it.mat.color.lerpColors(_rawMeatColor, _cookedMeatColor, p);
          if (it.elapsed >= it.duration) {
            it.ready = true;
            if (!it.notified) {
              it.notified = true;
              const name = getItemDef(it.cookedId)?.shortName || 'Cooked Meat';
              onToast?.(`🍳 ${name} finished sizzling in the Cast-Iron Skillet! Press [E] at the fire to collect.`, 'warm');
            }
          }
        }
      }

      // Update Rotating Roasting Stick (rotates continuously over the flames!)
      if (st.stickItem) {
        const it = st.stickItem;
        st.spitPivot.rotation.x += dt * 1.45;
        if (!it.ready) {
          it.elapsed += dt;
          const p = Math.min(1, it.elapsed / it.duration);
          it.mat.color.lerpColors(_rawMeatColor, _cookedMeatColor, p);
          if (it.elapsed >= it.duration) {
            it.ready = true;
            if (!it.notified) {
              it.notified = true;
              const name = getItemDef(it.cookedId)?.shortName || 'Roasted Meat';
              onToast?.(`🪵 ${name} finished roasting on the stick! Press [E] at the fire to collect.`, 'warm');
            }
          }
        }
      }

      // Update Tin Coffee Cup boiling timer
      if (st.cupJob && !st.cupJob.ready) {
        st.cupJob.elapsed += dt;
        if (st.cupJob.elapsed >= st.cupJob.duration) {
          st.cupJob.ready = true;
          if (!st.cupJob.notified) {
            st.cupJob.notified = true;
            onToast?.('☕ Hot Tin Coffee has come to a boil! Press [E] at the fire to grab your mug.', 'warm');
          }
        }
      }

      // Animate rising white steam wisps over active pan, cup & stick
      for (let i = 0; i < st.steamPuffs.length; i++) {
        const sp = st.steamPuffs[i];
        let ox = 0, oy = 0, oz = 0, show = false;
        if (i < 2 && hasPan) {
          ox = 0.32; oy = 0.28; oz = 0.14; show = true;
        } else if (i === 2 && hasCup) {
          ox = -0.42; oy = 0.34; oz = 0.24; show = true;
        } else if (i === 3 && hasStick) {
          ox = 0.0; oy = 0.68; oz = 0.0; show = true;
        }
        sp.mesh.visible = show;
        if (show) {
          sp.phase = (sp.phase + dt * 0.62) % 1.0;
          const ph = sp.phase;
          sp.mesh.position.set(
            ox + Math.sin(ph * Math.PI * 3 + i) * 0.05,
            oy + ph * 0.42,
            oz + Math.cos(ph * Math.PI * 2 + i) * 0.04
          );
          sp.mesh.scale.setScalar(0.55 + ph * 1.15);
          sp.mesh.material.opacity = Math.sin(ph * Math.PI) * 0.42;
        }
      }
    }
  }

  return {
    getNearestCampfire,
    pitchCampfireInFront,
    getStationState,
    startPanCook,
    startStickRoast,
    startCoffeeBoil,
    collectReadyItems,
    update,
    getPlayerCampfires: () => playerFires
  };
}
