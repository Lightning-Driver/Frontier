// Frontier Campfire Pitching, World Campfire Detection & Cooking / Resting System
// Reuses addCampfire() from interiorProps.js and integrates with animatedFlames + virtual lights.

import * as THREE from 'three';
import { addCampfire } from '../world/village/interiorProps.js';
import { getMacroWorld } from '../world/macroWorld.js';
import { getTerrainHeight } from '../world/terrain.js';

const _tmpWorldPos = new THREE.Vector3();

export function createCampfireSystem({ scene, sharedMats, lighting, animatedFlames }) {
  const playerCampGroup = new THREE.Group();
  playerCampGroup.name = 'PlayerCampfires';
  scene.add(playerCampGroup);

  const playerFires = [];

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
        best = { x: _tmpWorldPos.x, y: _tmpWorldPos.y, z: _tmpWorldPos.z, dist: d };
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

    // Ensure dry land (not in ocean, lake, or river channel)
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

  return {
    getNearestCampfire,
    pitchCampfireInFront,
    getPlayerCampfires: () => playerFires
  };
}
