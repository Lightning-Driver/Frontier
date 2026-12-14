import * as THREE from 'three';
import { createWagonRig } from './wagonRig.js';
import { getTerrainHeight } from '../world/terrain.js';

export class WagonManager {
  constructor(scene, lighting = null) {
    this.scene = scene;
    this.lighting = lighting;
    this.wagons = [];
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
  }

  spawnWagon(typeId, {
    id = null,
    x = 0,
    z = 0,
    yaw = 0,
    groundFn = null,
    isOwned = false,
    isStolen = false,
    stolenFromId = null,
    stolenFromName = null,
    stolenAtSimDay = 0,
    ownerId = null,
    isRented = false,
    rentedFromId = null
  } = {}) {
    const y = groundFn ? groundFn(x, z) : getTerrainHeight(x, z);
    const wagon = createWagonRig(typeId, { id, x, y, z, yaw });
    wagon.isOwned = Boolean(isOwned);
    wagon.isStolen = Boolean(isStolen);
    wagon.stolenFromId = stolenFromId || null;
    wagon.stolenFromName = stolenFromName || null;
    wagon.stolenAtSimDay = stolenAtSimDay || 0;
    wagon.ownerId = ownerId;
    wagon.isRented = Boolean(isRented);
    wagon.rentedFromId = rentedFromId;
    if (this.lighting) {
      wagon.registerLights(this.lighting);
    }
    this.scene.add(wagon.group);
    this.scene.add(wagon.harnessGroup);
    this.wagons.push(wagon);
    this.alignWagonToGround(wagon, groundFn, 1.0);
    wagon.updateVisuals(0);
    return wagon;
  }

  removeWagon(wagon) {
    const idx = this.wagons.indexOf(wagon);
    if (idx !== -1) this.wagons.splice(idx, 1);
    if (wagon?.group?.parent) wagon.group.parent.remove(wagon.group);
    if (wagon?.harnessGroup?.parent) wagon.harnessGroup.parent.remove(wagon.harnessGroup);
  }

  findNearestPlayerWagon(pos, maxDist = 22) {
    if (!pos) return null;
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < this.wagons.length; i++) {
      const w = this.wagons[i];
      if (!w.isOwned && !w.isRented) continue;
      const d = Math.hypot(w.position.x - pos.x, w.position.z - pos.z);
      if (d <= bestD) {
        bestD = d;
        best = w;
      }
    }
    return best;
  }

  getOwnedOrRentedWagons() {
    return this.wagons.filter((w) => w.isOwned || w.isRented);
  }

  /**
   * Aligns wagon vertical position, pitch & roll to terrain/cobblestone support heights
   * sampled under front/rear/left/right wheels.
   */
  alignWagonToGround(wagon, groundFn = null, lerpAlpha = 0.25) {
    const sampleY = (wx, wz) => (groundFn ? groundFn(wx, wz, wagon.position.y + 0.65) : getTerrainHeight(wx, wz));
    const s = wagon.spec;
    const halfWB = s.wheelBase * 0.5;
    const halfTr = s.trackWidth * 0.5;
    const sinY = Math.sin(wagon.yaw);
    const cosY = Math.cos(wagon.yaw);

    const fY = sampleY(wagon.position.x + sinY * halfWB, wagon.position.z + cosY * halfWB);
    const rY = sampleY(wagon.position.x - sinY * halfWB, wagon.position.z - cosY * halfWB);
    const lY = sampleY(wagon.position.x - cosY * halfTr, wagon.position.z + sinY * halfTr);
    const rtY = sampleY(wagon.position.x + cosY * halfTr, wagon.position.z - sinY * halfTr);

    const targetY = (fY + rY + lY + rtY) * 0.25;
    // +Z local forward: pitching nose UP when front is higher means negative X rotation in Three.js!
    const targetPitch = -Math.atan2(fY - rY, s.wheelBase);
    const targetRoll = Math.atan2(lY - rtY, s.trackWidth);

    wagon.position.y = THREE.MathUtils.lerp(wagon.position.y, targetY, lerpAlpha);
    wagon.pitch = THREE.MathUtils.lerp(wagon.pitch, THREE.MathUtils.clamp(targetPitch, -0.35, 0.35), lerpAlpha);
    wagon.roll = THREE.MathUtils.lerp(wagon.roll, THREE.MathUtils.clamp(targetRoll, -0.28, 0.28), lerpAlpha);
  }

  /**
   * Finds the closest interactable wagon & specific zone ('hitch' | 'driver' | 'passenger')
   * relative to the player's world position.
   */
  queryNearbyWagonInteraction(playerPos, { isLeadingHorse = false, playerHorseRef = null } = {}) {
    let best = null;
    let bestDistSq = Infinity;

    for (let i = 0; i < this.wagons.length; i++) {
      const w = this.wagons[i];
      const dx = playerPos.x - w.position.x;
      const dz = playerPos.z - w.position.z;
      const quickDistSq = dx * dx + dz * dz;
      if (quickDistSq > 10.5 * 10.5) continue;

      // Convert player XZ into wagon local space (+Z forward, +X right)
      const sinY = Math.sin(w.yaw);
      const cosY = Math.cos(w.yaw);
      const localZ = dx * sinY + dz * cosY;
      const localX = dx * cosY - dz * sinY;

      const s = w.spec;
      const hasPlayerHorseHitched = playerHorseRef ? w.hitchedHorses.includes(playerHorseRef) : false;

      // 1. If player is leading a horse, prioritize the front hitch shafts/tongue!
      if (isLeadingHorse && w.findEmptyHitchSlot() !== -1) {
        const hz = s.hitchZone;
        const hDistSq = (localX - hz.x) * (localX - hz.x) + (localZ - hz.z) * (localZ - hz.z);
        if (hDistSq <= (hz.radius + 0.8) * (hz.radius + 0.8) && hDistSq < bestDistSq) {
          best = { wagon: w, zone: 'hitch', hasPlayerHorseHitched, distSq: hDistSq };
          bestDistSq = hDistSq;
          continue;
        }
      }

      // 2. Check driver seat vs passenger bed/cabin proximity
      const dSeat = s.driverSeat;
      const pSeat = s.passengerSeat;
      const dDistSq = (localX * localX) + (localZ - dSeat.interactZ) * (localZ - dSeat.interactZ);
      const pDistSq = (localX * localX) + (localZ - pSeat.interactZ) * (localZ - pSeat.interactZ);

      const maxReach = Math.max(s.colliderHalfX + 2.0, 2.75);
      const inDriverRange = Math.abs(localX) <= maxReach && Math.abs(localZ - dSeat.interactZ) <= dSeat.interactRadius;
      const inPassRange = Math.abs(localX) <= maxReach && Math.abs(localZ - pSeat.interactZ) <= pSeat.interactRadius;

      if (inDriverRange && (!inPassRange || dDistSq <= pDistSq)) {
        if (dDistSq < bestDistSq) {
          best = { wagon: w, zone: 'driver', hasPlayerHorseHitched, distSq: dDistSq };
          bestDistSq = dDistSq;
        }
      } else if (inPassRange) {
        if (pDistSq < bestDistSq) {
          best = { wagon: w, zone: 'passenger', hasPlayerHorseHitched, distSq: pDistSq };
          bestDistSq = pDistSq;
        }
      } else if (hasPlayerHorseHitched) {
        const hz = s.hitchZone;
        const hDistSq = (localX - hz.x) * (localX - hz.x) + (localZ - hz.z) * (localZ - hz.z);
        if (hDistSq <= (hz.radius + 0.9) * (hz.radius + 0.9) && hDistSq < bestDistSq) {
          best = { wagon: w, zone: 'unhitch', hasPlayerHorseHitched: true, distSq: hDistSq };
          bestDistSq = hDistSq;
        }
      }
    }

    return best;
  }

  /**
   * Checks horizontal collision against all wagons (ignoring the wagon the player is currently riding/driving).
   */
  collidesWithWagons(x, z, radius = 0.36, ignoreWagon = null) {
    for (let i = 0; i < this.wagons.length; i++) {
      const w = this.wagons[i];
      if (w === ignoreWagon) continue;
      const dx = x - w.position.x;
      const dz = z - w.position.z;
      if (dx * dx + dz * dz > 16) continue;

      const sinY = Math.sin(w.yaw);
      const cosY = Math.cos(w.yaw);
      const localZ = dx * sinY + dz * cosY;
      const localX = dx * cosY - dz * sinY;

      const hx = w.spec.colliderHalfX + radius;
      const hz = w.spec.colliderHalfZ + radius;
      if (Math.abs(localX) < hx && Math.abs(localZ) < hz) {
        return true;
      }
    }
    return false;
  }

  updateAllVisuals(dt, activeWagon = null, { driverLeftHand = null, driverRightHand = null } = {}) {
    for (let i = 0; i < this.wagons.length; i++) {
      const w = this.wagons[i];
      if (w === activeWagon) {
        w.updateVisuals(dt, { driverLeftHand, driverRightHand });
      } else {
        w.updateVisuals(dt);
      }
    }
  }
}

export function createWagonManager(scene, lighting = null) {
  return new WagonManager(scene, lighting);
}
