import * as THREE from 'three';
import { createSignTexture } from '../textures.js';

/**
 * Helper to create a box mesh with shadow flags and add it to a parent group.
 */
export function addBox(parent, w, h, d, mat, x, y, z, { cast = true, receive = true, rotY = 0, rotX = 0, rotZ = 0 } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rotX, rotY, rotZ);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/**
 * Registers a local-space AABB into a world-space colliders list after applying building transform.
 */
export function addWorldCollider(colliders, group, lx, ly, lz, w, h, d) {
  if (!colliders) return;
  group.updateMatrixWorld(true);
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;
  const corners = [
    new THREE.Vector3(lx - hw, ly - hh, lz - hd),
    new THREE.Vector3(lx + hw, ly - hh, lz - hd),
    new THREE.Vector3(lx - hw, ly + hh, lz - hd),
    new THREE.Vector3(lx + hw, ly + hh, lz - hd),
    new THREE.Vector3(lx - hw, ly - hh, lz + hd),
    new THREE.Vector3(lx + hw, ly - hh, lz + hd),
    new THREE.Vector3(lx - hw, ly + hh, lz + hd),
    new THREE.Vector3(lx + hw, ly + hh, lz + hd)
  ];
  const box = new THREE.Box3();
  for (const c of corners) {
    c.applyMatrix4(group.matrixWorld);
    box.expandByPoint(c);
  }
  colliders.push(box);
}

/**
 * Registers a flat walkable floor/porch/balcony surface in world space.
 */
export function addWalkableFloor(walkableSurfaces, group, lx, lz, w, d, topLocalY, extra = null) {
  if (!walkableSurfaces) return;
  group.updateMatrixWorld(true);
  const hw = w / 2;
  const hd = d / 2;
  const pts = [
    new THREE.Vector3(lx - hw, topLocalY, lz - hd),
    new THREE.Vector3(lx + hw, topLocalY, lz - hd),
    new THREE.Vector3(lx - hw, topLocalY, lz + hd),
    new THREE.Vector3(lx + hw, topLocalY, lz + hd)
  ];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  let worldY = 0;
  for (const p of pts) {
    p.applyMatrix4(group.matrixWorld);
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    worldY = p.y;
  }
  walkableSurfaces.push(extra ? { type: 'flat', minX, maxX, minZ, maxZ, y: worldY, ...extra } : { type: 'flat', minX, maxX, minZ, maxZ, y: worldY });
}

/**
 * Registers a sloped walkable ramp (for staircases) from local pStart (yStart) to local pEnd (yEnd).
 */
export function addWalkableRamp(walkableSurfaces, group, pStartLocal, pEndLocal, width) {
  if (!walkableSurfaces) return;
  group.updateMatrixWorld(true);
  const p0 = pStartLocal.clone().applyMatrix4(group.matrixWorld);
  const p1 = pEndLocal.clone().applyMatrix4(group.matrixWorld);

  const dir = new THREE.Vector3(p1.x - p0.x, 0, p1.z - p0.z);
  const length = dir.length();
  if (length < 0.01) return;
  dir.divideScalar(length);
  const perp = new THREE.Vector3(-dir.z, 0, dir.x);

  walkableSurfaces.push({
    type: 'ramp',
    p0,
    p1,
    dir,
    perp,
    length,
    halfWidth: width / 2 + 0.12
  });
}

/**
 * Builds a walkable wooden staircase with visible treads, stringers, handrails, and smooth ramp physics.
 * Local orientation: ascends along -Z by default (or +Z / +X / -X via rotY).
 */
export function addStaircase(group, mats, colliders, walkableSurfaces, {
  x = 0,
  y = 0,
  z = 0,
  width = 1.6,
  runLength = 4.6,
  riseHeight = 3.8,
  steps = 14,
  rotY = 0,
  leftRail = true,
  rightRail = true
} = {}) {
  const sg = new THREE.Group();
  sg.position.set(x, y, z);
  sg.rotation.y = rotY;
  group.add(sg);

  const stepDepth = runLength / steps;
  const stepRise = riseHeight / steps;

  for (let i = 0; i < steps; i++) {
    const sy = (i + 0.5) * stepRise;
    const sz = runLength / 2 - (i + 0.5) * stepDepth;
    // Solid riser + slightly overhanging tread
    addBox(sg, width, stepRise, stepDepth + 0.04, mats.woodDark, 0, sy, sz);
    addBox(sg, width + 0.06, 0.06, stepDepth + 0.08, mats.woodWarm, 0, (i + 1) * stepRise - 0.02, sz + 0.02);
  }

  // Side stringer beams & handrails
  const slopeAngle = Math.atan2(riseHeight, runLength);
  const hyp = Math.hypot(runLength, riseHeight);
  for (const side of [-1, 1]) {
    if (side === -1 && !leftRail) continue;
    if (side === 1 && !rightRail) continue;
    const sx = side * (width / 2 + 0.05);
    // Sloped handrail
    addBox(sg, 0.09, 0.09, hyp, mats.woodDark, sx, riseHeight / 2 + 0.92, 0, { rotX: slopeAngle });
    // Vertical balusters
    for (let i = 0; i <= 5; i++) {
      const f = i / 5;
      const by = f * riseHeight + 0.45;
      const bz = runLength / 2 - f * runLength;
      addBox(sg, 0.08, 0.95, 0.08, mats.woodDark, sx, by, bz);
    }
  }

  // Register smooth walkable ramp in world space (ascends from local +runLength/2 to -runLength/2)
  addWalkableRamp(
    walkableSurfaces,
    sg,
    new THREE.Vector3(0, 0, runLength / 2 + 0.15),
    new THREE.Vector3(0, riseHeight, -runLength / 2 - 0.15),
    width
  );
}

/**
 * Builds a climbable wooden ladder (e.g. up to a stable hayloft) and registers its climb zone.
 */
export function addLadder(group, mats, ladders, {
  x = 0,
  y = 0,
  z = 0,
  height = 2.8,
  width = 0.68,
  rotY = 0
} = {}) {
  const lg = new THREE.Group();
  lg.position.set(x, y, z);
  lg.rotation.y = rotY;
  group.add(lg);

  // Two vertical rails
  addBox(lg, 0.08, height + 0.15, 0.08, mats.woodDark, -width / 2, height / 2, 0);
  addBox(lg, 0.08, height + 0.15, 0.08, mats.woodDark, width / 2, height / 2, 0);

  // Horizontal wooden rungs
  const rungCount = Math.max(4, Math.floor(height / 0.34));
  for (let i = 0; i < rungCount; i++) {
    const ry = 0.25 + (i / rungCount) * (height - 0.25);
    addBox(lg, width, 0.055, 0.055, mats.woodWarm, 0, ry, 0);
  }

  if (ladders) {
    lg.updateMatrixWorld(true);
    const bottomWorld = new THREE.Vector3(0, 0, 0).applyMatrix4(lg.matrixWorld);
    const topWorld = new THREE.Vector3(0, height, 0).applyMatrix4(lg.matrixWorld);
    // Forward direction (+Z in local ladder space is the climbing side)
    const climbSideWorld = new THREE.Vector3(0, 0, 1).applyMatrix4(lg.matrixWorld).sub(bottomWorld).normalize();
    ladders.push({
      x: bottomWorld.x,
      z: bottomWorld.z,
      bottomY: bottomWorld.y,
      topY: topWorld.y,
      radius: 0.72,
      climbSide: climbSideWorld
    });
  }
  return lg;
}

/**
 * Builds an interior partition wall with an optional framed open doorway and exact Y-bounded colliders.
 * axis: 'x' (wall runs along X) or 'z' (wall runs along Z).
 */
export function addInteriorWall(group, mats, colliders, {
  x = 0,
  y = 0,
  z = 0,
  length = 4.0,
  height = 3.6,
  thickness = 0.18,
  axis = 'x',
  hasDoor = true,
  doorOffset = 0,
  doorWidth = 1.35,
  doorHeight = 2.3,
  wallMat,
  trimMat
} = {}) {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  if (axis === 'z') wg.rotation.y = Math.PI / 2;
  group.add(wg);

  const mat = wallMat || mats.woodClapboard;
  const trim = trimMat || mats.woodDark;

  if (!hasDoor) {
    addBox(wg, length, height, thickness, mat, 0, height / 2, 0);
    addWorldCollider(colliders, wg, 0, height / 2, 0, length, height, thickness + 0.08);
    return wg;
  }

  const halfL = length / 2;
  const dLeft = doorOffset - doorWidth / 2;
  const dRight = doorOffset + doorWidth / 2;

  const leftSpan = dLeft - -halfL;
  const rightSpan = halfL - dRight;

  if (leftSpan > 0.05) {
    const cx = -halfL + leftSpan / 2;
    addBox(wg, leftSpan, height, thickness, mat, cx, height / 2, 0);
    addWorldCollider(colliders, wg, cx, height / 2, 0, leftSpan, height, thickness + 0.08);
  }
  if (rightSpan > 0.05) {
    const cx = dRight + rightSpan / 2;
    addBox(wg, rightSpan, height, thickness, mat, cx, height / 2, 0);
    addWorldCollider(colliders, wg, cx, height / 2, 0, rightSpan, height, thickness + 0.08);
  }

  // Header above doorway
  const headH = Math.max(0.1, height - doorHeight);
  addBox(wg, doorWidth + 0.08, headH, thickness, mat, doorOffset, doorHeight + headH / 2, 0);

  // Doorframe trim
  addBox(wg, 0.09, doorHeight, thickness + 0.06, trim, dLeft, doorHeight / 2, 0);
  addBox(wg, 0.09, doorHeight, thickness + 0.06, trim, dRight, doorHeight / 2, 0);
  addBox(wg, doorWidth + 0.16, 0.1, thickness + 0.06, trim, doorOffset, doorHeight + 0.03, 0);

  return wg;
}

/**
 * Creates a stylized hanging oil lantern with warm PointLight registered to DayNightLighting.
 * Set castShadow: true on key interior room lights so walls, floors, and ceilings physically block light bleed!
 */
export function addLantern(parent, mats, lighting, x, y, z, {
  intensity = 10,
  distance = 14,
  alwaysOn = false,
  castShadow = false,
  nightCurfew = false
} = {}) {
  const lanternGroup = new THREE.Group();
  lanternGroup.position.set(x, y, z);

  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.45, 6), mats.iron);
  rod.position.y = 0.22;
  lanternGroup.add(rod);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 6), mats.iron);
  cap.position.y = 0.02;
  lanternGroup.add(cap);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.06, 6), mats.iron);
  base.position.y = -0.24;
  lanternGroup.add(base);

  const glassMat = (alwaysOn ? mats.lanternGlassAlwaysOn : mats.lanternGlass) || (() => {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffdf9e,
      emissive: new THREE.Color(0xff9b38),
      emissiveIntensity: 1.5,
      roughness: 0.25
    });
    lighting?.registerEmissiveGlass?.(m, { maxEmissive: 2.2, alwaysOn });
    return m;
  })();
  const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.22, 8), glassMat);
  globe.position.y = -0.11;
  lanternGroup.add(globe);

  if (lighting && lighting.registerVirtualLight) {
    const anchor = new THREE.Object3D();
    anchor.position.y = -0.24;
    lanternGroup.add(anchor);
    lighting.registerVirtualLight(anchor, {
      color: 0xffa44a,
      baseIntensity: intensity,
      distance,
      alwaysOn,
      castShadow,
      nightCurfew
    });
  } else if (lighting) {
    const light = new THREE.PointLight(0xffa44a, intensity, distance, 2.0);
    light.position.y = -0.24;
    if (castShadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(256, 256);
      light.shadow.camera.near = 0.25;
      light.shadow.camera.far = distance;
      light.shadow.bias = -0.002;
    }
    lanternGroup.add(light);
    lighting.registerLocalLight(light, { baseIntensity: intensity, alwaysOn });
  }

  parent.add(lanternGroup);
  return lanternGroup;
}

/**
 * Builds a triangular gable end wall to close pitched roof ends cleanly.
 */
function addGableTriangle(parent, width, ridgeHeight, thickness, mat, yBase, zPos) {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, ridgeHeight);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false });
  geo.translate(0, 0, -thickness / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, yBase, zPos);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

/**
 * Builds a complete, enterable Western building shell with:
 * - Raised wooden floor, porch with steps, and registered walkable surfaces
 * - Optional accessible 2nd story with stairwell opening, 2nd-floor balcony door, and balcony railings
 * - Solid gable ends under the pitched roof
 * - Exact Y-bounded wall AABB colliders
 */
export function createEnterableBuilding({
  width = 8,
  depth = 7,
  wallHeight = 3.6,
  porchDepth = 2.0,
  hasWoodFloor = true,
  doorWidth = 1.7,
  doorHeight = 2.45,
  wallMat,
  trimMat,
  mats,
  lighting,
  colliders,
  walkableSurfaces,
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  falseFront = true,
  falseFrontHeight = 1.6,
  roofStyle = 'pitched', // 'pitched' | 'flat_parapet'
  roofMat = null,
  foundationMat = null,
  porchMat = null,
  signTitle = '',
  signSubtitle = '',
  signColors = null,
  secondStory = false,
  secondStoryHeight = 3.3,
  stairCutout = null,
  hasCeilingBeams = true,
  backDoor = false,
  keepLitAtNight = false, // Saloons, stables & marshal jails stay warmly lit late at night; shops/banks go dark!
  windows = null, // Optional per-wall window offsets: { back, left, right, upperBack, upperLeft, upperRight }
  openFrontDoors = 'none' // 'none' | 'saloon' | 'ajar' | 'barn'
}) {
  const actualRoofMat = roofMat || mats.shingles;
  const actualFoundationMat = foundationMat || mats.stone;
  const actualPorchMat = porchMat || mats.woodWeathered;
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;

  const floorY = hasWoodFloor ? 0.24 : 0.0;
  const t = 0.28; // solid thick walls to block light leaks
  const halfW = width / 2;
  const halfD = depth / 2;
  const doorW = doorWidth;
  const doorH = Math.min(doorHeight, wallHeight - 0.35);
  const totalWallH = secondStory ? wallHeight + secondStoryHeight : wallHeight;

  // Register building interior volume for smooth indoor ambient dimming
  if (lighting && lighting.registerInteriorZone) {
    group.updateMatrixWorld(true);
    const inBox = new THREE.Box3();
    const pad = t + 0.15;
    for (const cx of [-halfW + pad, halfW - pad]) {
      for (const cy of [floorY, floorY + totalWallH]) {
        for (const cz of [-halfD + pad, halfD - pad]) {
          inBox.expandByPoint(new THREE.Vector3(cx, cy, cz).applyMatrix4(group.matrixWorld));
        }
      }
    }
    lighting.registerInteriorZone(inBox);
  }

  // Foundation & 1st floor boards (skipped for dirt-floor barns/stables!)
  if (hasWoodFloor) {
    addBox(group, width + 0.24, floorY, depth + 0.24, actualFoundationMat, 0, floorY / 2 - 0.04, 0, { cast: false });
    addBox(group, width - 0.02, 0.10, depth - 0.02, mats.woodFloor, 0, floorY, 0, { cast: true });
    addWalkableFloor(walkableSurfaces, group, 0, 0, width, depth, floorY + 0.05);
  } else {
    // Subtle packed-earth interior floor pad flush with terrain
    const dirtMat = mats.dirtFloor || new THREE.MeshStandardMaterial({ color: 0x7c6244, roughness: 0.98, shadowSide: THREE.DoubleSide });
    addBox(group, width - 0.1, 0.06, depth - 0.1, dirtMat, 0, 0.01, 0, { cast: false });
  }

  // Front boardwalk porch (+Z)
  if (porchDepth > 0) {
    const porchZ = halfD + porchDepth / 2;
    addBox(group, width + 0.4, floorY, porchDepth, actualPorchMat, 0, floorY / 2, porchZ, { cast: true });
    addWalkableFloor(walkableSurfaces, group, 0, porchZ, width + 0.4, porchDepth + 0.5, floorY);
    // Front wooden step
    addBox(group, doorW + 1.4, floorY * 0.5, 0.58, trimMat, 0, floorY * 0.25, halfD + porchDepth + 0.28);

    const postPositions = [-halfW + 0.15, -doorW / 2 - 0.35, doorW / 2 + 0.35, halfW - 0.15];
    for (const px of postPositions) {
      addBox(group, 0.16, wallHeight - 0.2, 0.16, trimMat, px, floorY + (wallHeight - 0.2) / 2, halfD + porchDepth - 0.15);
    }

    // Porch railing
    const railSpan = halfW - (doorW / 2 + 0.35) - 0.15;
    if (railSpan > 0.4) {
      const leftMid = -halfW + 0.15 + railSpan / 2;
      const rightMid = halfW - 0.15 - railSpan / 2;
      for (const mx of [leftMid, rightMid]) {
        addBox(group, railSpan, 0.1, 0.1, trimMat, mx, floorY + 0.92, halfD + porchDepth - 0.15);
        addBox(group, railSpan, 0.08, 0.08, trimMat, mx, floorY + 0.32, halfD + porchDepth - 0.15);
        addWorldCollider(colliders, group, mx, floorY + 0.5, halfD + porchDepth - 0.15, railSpan, 1.0, 0.2);
      }
    }

    // Porch roof (flat walkable balcony deck if secondStory, sloped awning otherwise)
    if (secondStory) {
      const balcY = floorY + wallHeight;
      addBox(group, width + 0.5, 0.18, porchDepth + 0.2, mats.woodWeathered, 0, balcY, porchZ);
      addWalkableFloor(walkableSurfaces, group, 0, porchZ, width + 0.4, porchDepth + 0.2, balcY + 0.09);
      // 2nd-story balcony posts & railings + colliders so player can't walk off edge
      addBox(group, width + 0.4, 0.1, 0.1, trimMat, 0, balcY + 1.02, halfD + porchDepth - 0.12);
      addBox(group, 0.1, 0.1, porchDepth, trimMat, -halfW - 0.12, balcY + 1.02, porchZ);
      addBox(group, 0.1, 0.1, porchDepth, trimMat, halfW + 0.12, balcY + 1.02, porchZ);
      for (let bx = -halfW + 0.25; bx <= halfW - 0.2; bx += 0.85) {
        addBox(group, 0.08, 1.0, 0.08, trimMat, bx, balcY + 0.52, halfD + porchDepth - 0.12);
      }
      addWorldCollider(colliders, group, 0, balcY + 0.65, halfD + porchDepth - 0.12, width + 0.4, 1.2, 0.2);
      addWorldCollider(colliders, group, -halfW - 0.12, balcY + 0.65, porchZ, 0.2, 1.2, porchDepth);
      addWorldCollider(colliders, group, halfW + 0.12, balcY + 0.65, porchZ, 0.2, 1.2, porchDepth);
      // Upper balcony awning roof (walkable sloped surface)
      addBox(group, width + 0.6, 0.14, porchDepth + 0.45, actualRoofMat, 0, balcY + secondStoryHeight - 0.12, porchZ + 0.1, { rotX: 0.14 });
      addWalkableRamp(
        walkableSurfaces,
        group,
        new THREE.Vector3(0, balcY + secondStoryHeight - 0.28, halfD + porchDepth + 0.25),
        new THREE.Vector3(0, balcY + secondStoryHeight + 0.05, halfD),
        width + 0.6
      );
      for (const px of [-halfW + 0.15, 0, halfW - 0.15]) {
        addBox(group, 0.14, secondStoryHeight - 0.2, 0.14, trimMat, px, balcY + (secondStoryHeight - 0.2) / 2, halfD + porchDepth - 0.12);
      }
    } else {
      addBox(group, width + 0.6, 0.14, porchDepth + 0.45, actualRoofMat, 0, floorY + wallHeight - 0.15, porchZ + 0.1, { rotX: 0.14 });
      addWalkableRamp(
        walkableSurfaces,
        group,
        new THREE.Vector3(0, floorY + wallHeight - 0.30, halfD + porchDepth + 0.25),
        new THREE.Vector3(0, floorY + wallHeight + 0.04, halfD),
        width + 0.6
      );
    }

    addLantern(group, mats, lighting, doorW / 2 + 0.55, floorY + wallHeight - 0.6, halfD + porchDepth - 0.45, {
      intensity: 11,
      distance: 18
    });
  }

  // --- 1ST FLOOR FRONT WALL (+Z) WITH OPEN DOORWAY ---
  const sideSpan = (width - doorW) / 2;
  const frontZ = halfD - t / 2;
  addWallWithWindows(group, sideSpan, wallHeight, t, wallMat, trimMat, mats, lighting, -halfW + sideSpan / 2, floorY, frontZ, 0, sideSpan > 2.2 ? [0] : []);
  addWallWithWindows(group, sideSpan, wallHeight, t, wallMat, trimMat, mats, lighting, halfW - sideSpan / 2, floorY, frontZ, 0, sideSpan > 2.2 ? [0] : []);
  const headerH = wallHeight - doorH;
  addBox(group, doorW + 0.12, headerH, t, wallMat, 0, floorY + doorH + headerH / 2, frontZ);
  addBox(group, 0.12, doorH, t + 0.08, trimMat, -doorW / 2, floorY + doorH / 2, frontZ);
  addBox(group, 0.12, doorH, t + 0.08, trimMat, doorW / 2, floorY + doorH / 2, frontZ);
  addBox(group, doorW + 0.24, 0.14, t + 0.08, trimMat, 0, floorY + doorH + 0.05, frontZ);

  if (openFrontDoors === 'saloon') {
    addBox(group, 0.72, 1.35, 0.07, mats.woodWarm, -doorW / 2 + 0.34, floorY + 1.25, frontZ + 0.22, { rotY: 0.65 });
    addBox(group, 0.72, 1.35, 0.07, mats.woodWarm, doorW / 2 - 0.34, floorY + 1.25, frontZ + 0.22, { rotY: -0.65 });
  } else if (openFrontDoors === 'ajar') {
    addBox(group, 1.05, doorH - 0.08, 0.08, trimMat, -doorW / 2 + 0.15, floorY + (doorH - 0.08) / 2, frontZ - 0.52, { rotY: 1.32 });
  } else if (openFrontDoors === 'barn') {
    const leafW = doorW * 0.48;
    const leafH = doorH - 0.06;
    const leftDoor = addBox(group, leafW, leafH, 0.12, trimMat, -doorW / 2 - leafW * 0.32, floorY + leafH / 2, frontZ + leafW * 0.42, { rotY: -2.15 });
    const rightDoor = addBox(group, leafW, leafH, 0.12, trimMat, doorW / 2 + leafW * 0.32, floorY + leafH / 2, frontZ + leafW * 0.42, { rotY: 2.15 });
    leftDoor.castShadow = rightDoor.castShadow = true;
    addWorldCollider(colliders, group, -doorW / 2 - leafW * 0.32, floorY + leafH / 2, frontZ + leafW * 0.42, 0.45, leafH, leafW * 0.85);
    addWorldCollider(colliders, group, doorW / 2 + leafW * 0.32, floorY + leafH / 2, frontZ + leafW * 0.42, 0.45, leafH, leafW * 0.85);
  }

  addWorldCollider(colliders, group, -halfW + sideSpan / 2, floorY + wallHeight / 2, frontZ, sideSpan, wallHeight, t + 0.12);
  addWorldCollider(colliders, group, halfW - sideSpan / 2, floorY + wallHeight / 2, frontZ, sideSpan, wallHeight, t + 0.12);

  // --- BACK WALL (-Z) --- (Note: rotY = Math.PI flips local X -> -worldX)
  const backZ = -halfD + t / 2;
  const backWins = windows?.back ? windows.back.map((wx) => -wx) : [0];
  if (backDoor) {
    const bSideSpan = (width - doorW) / 2;
    const leftBackWins = backWins.filter((wx) => wx < -doorW / 2 - 0.8).map((wx) => wx + (halfW - bSideSpan / 2));
    const rightBackWins = backWins.filter((wx) => wx > doorW / 2 + 0.8).map((wx) => wx - (halfW - bSideSpan / 2));
    addWallWithWindows(group, bSideSpan, wallHeight, t, wallMat, trimMat, mats, lighting, -halfW + bSideSpan / 2, floorY, backZ, Math.PI, rightBackWins);
    addWallWithWindows(group, bSideSpan, wallHeight, t, wallMat, trimMat, mats, lighting, halfW - bSideSpan / 2, floorY, backZ, Math.PI, leftBackWins);
    const bHeaderH = wallHeight - doorH;
    addBox(group, doorW + 0.12, bHeaderH, t, wallMat, 0, floorY + doorH + bHeaderH / 2, backZ);
    addBox(group, 0.12, doorH, t + 0.08, trimMat, -doorW / 2, floorY + doorH / 2, backZ);
    addBox(group, 0.12, doorH, t + 0.08, trimMat, doorW / 2, floorY + doorH / 2, backZ);
    addBox(group, doorW + 0.24, 0.14, t + 0.08, trimMat, 0, floorY + doorH + 0.05, backZ);
    addWorldCollider(colliders, group, -halfW + bSideSpan / 2, floorY + wallHeight / 2, backZ, bSideSpan, wallHeight, t + 0.12);
    addWorldCollider(colliders, group, halfW - bSideSpan / 2, floorY + wallHeight / 2, backZ, bSideSpan, wallHeight, t + 0.12);
  } else {
    addWallWithWindows(group, width, wallHeight, t, wallMat, trimMat, mats, lighting, 0, floorY, backZ, Math.PI, backWins);
    addWorldCollider(colliders, group, 0, floorY + wallHeight / 2, backZ, width, wallHeight, t + 0.12);
  }

  // --- LEFT (-X) & RIGHT (+X) SIDE WALLS ---
  // Left wall (rotY = -PI/2): local X maps to +worldZ
  // Right wall (rotY = +PI/2): local X maps to -worldZ
  const leftWins = windows?.left ?? (depth >= 6 ? [0] : []);
  const rightWins = windows?.right ? windows.right.map((wz) => -wz) : (depth >= 6 ? [0] : []);
  addWallWithWindows(group, depth - t * 2, wallHeight, t, wallMat, trimMat, mats, lighting, -halfW + t / 2, floorY, 0, -Math.PI / 2, leftWins);
  addWallWithWindows(group, depth - t * 2, wallHeight, t, wallMat, trimMat, mats, lighting, halfW - t / 2, floorY, 0, Math.PI / 2, rightWins);
  addWorldCollider(colliders, group, -halfW + t / 2, floorY + wallHeight / 2, 0, t + 0.12, wallHeight, depth);
  addWorldCollider(colliders, group, halfW - t / 2, floorY + wallHeight / 2, 0, t + 0.12, wallHeight, depth);

  // --- ACCESSIBLE SECOND STORY ---
  const upperY = floorY + wallHeight;
  if (secondStory) {
    if (stairCutout) {
      const cx0 = stairCutout.x - stairCutout.w / 2;
      const cx1 = stairCutout.x + stairCutout.w / 2;
      const cz0 = stairCutout.z - stairCutout.d / 2;
      const cz1 = stairCutout.z + stairCutout.d / 2;

      const addSlab = (x0, x1, z0, z1) => {
        const sw = x1 - x0;
        const sd = z1 - z0;
        if (sw < 0.1 || sd < 0.1) return;
        const mx = (x0 + x1) / 2;
        const mz = (z0 + z1) / 2;
        addBox(group, sw, 0.22, sd, mats.woodFloor, mx, upperY, mz);
        addWalkableFloor(walkableSurfaces, group, mx, mz, sw, sd, upperY + 0.11);
      };
      addSlab(-halfW + 0.1, cx0, -halfD + 0.1, halfD - 0.1);
      addSlab(cx1, halfW - 0.1, -halfD + 0.1, halfD - 0.1);
      addSlab(cx0, cx1, -halfD + 0.1, cz0);
      addSlab(cx0, cx1, cz1, halfD - 0.1);
    } else {
      addBox(group, width - 0.1, 0.22, depth - 0.1, mats.woodFloor, 0, upperY, 0);
      addWalkableFloor(walkableSurfaces, group, 0, 0, width, depth, upperY + 0.11);
    }

    // 2nd-story front wall: open balcony doorway if porch/balcony exists, otherwise solid wall with windows
    if (porchDepth > 0) {
      const bDoorW = 1.45;
      const bDoorH = 2.3;
      const bSide = (width - bDoorW) / 2;
      addWallWithWindows(group, bSide, secondStoryHeight, t, wallMat, trimMat, mats, lighting, -halfW + bSide / 2, upperY, frontZ, 0, [0]);
      addWallWithWindows(group, bSide, secondStoryHeight, t, wallMat, trimMat, mats, lighting, halfW - bSide / 2, upperY, frontZ, 0, [-1.1]);
      addBox(group, bDoorW + 0.12, secondStoryHeight - bDoorH, t, wallMat, 0, upperY + bDoorH + (secondStoryHeight - bDoorH) / 2, frontZ);
      addBox(group, 0.1, bDoorH, t + 0.08, trimMat, -bDoorW / 2, upperY + bDoorH / 2, frontZ);
      addBox(group, 0.1, bDoorH, t + 0.08, trimMat, bDoorW / 2, upperY + bDoorH / 2, frontZ);
      addWorldCollider(colliders, group, -halfW + bSide / 2, upperY + secondStoryHeight / 2, frontZ, bSide, secondStoryHeight, t + 0.12);
      addWorldCollider(colliders, group, halfW - bSide / 2, upperY + secondStoryHeight / 2, frontZ, bSide, secondStoryHeight, t + 0.12);
    } else {
      const uFrontWins = windows?.upperFront ?? [-width * 0.25, width * 0.25];
      addWallWithWindows(group, width, secondStoryHeight, t, wallMat, trimMat, mats, lighting, 0, upperY, frontZ, 0, uFrontWins);
      addWorldCollider(colliders, group, 0, upperY + secondStoryHeight / 2, frontZ, width, secondStoryHeight, t + 0.12);
    }

    // 2nd-story back & side walls with room-aligned windows
    const uBackWins = windows?.upperBack ? windows.upperBack.map((wx) => -wx) : [0];
    const uLeftWins = windows?.upperLeft ?? [0];
    const uRightWins = windows?.upperRight ? windows.upperRight.map((wz) => -wz) : [0];
    addWallWithWindows(group, width, secondStoryHeight, t, wallMat, trimMat, mats, lighting, 0, upperY, backZ, Math.PI, uBackWins);
    addWallWithWindows(group, depth - t * 2, secondStoryHeight, t, wallMat, trimMat, mats, lighting, -halfW + t / 2, upperY, 0, -Math.PI / 2, uLeftWins);
    addWallWithWindows(group, depth - t * 2, secondStoryHeight, t, wallMat, trimMat, mats, lighting, halfW - t / 2, upperY, 0, Math.PI / 2, uRightWins);
    addWorldCollider(colliders, group, 0, upperY + secondStoryHeight / 2, backZ, width, secondStoryHeight, t + 0.12);
    addWorldCollider(colliders, group, -halfW + t / 2, upperY + secondStoryHeight / 2, 0, t + 0.12, secondStoryHeight, depth);
    addWorldCollider(colliders, group, halfW - t / 2, upperY + secondStoryHeight / 2, 0, t + 0.12, secondStoryHeight, depth);
  }

  // Interior exposed ceiling beams (collidable so jumping on a hayloft/2nd floor hits them physically!)
  if (hasCeilingBeams) {
    const beamY = secondStory ? upperY + secondStoryHeight - 0.14 : floorY + wallHeight - 0.14;
    for (let bz = -halfD + 1.2; bz <= halfD - 1.2; bz += 2.0) {
      addBox(group, width - 0.3, 0.18, 0.18, trimMat, 0, beamY, bz, { cast: false });
      addWorldCollider(colliders, group, 0, beamY, bz, width - 0.3, 0.22, 0.22);
    }
  }

  // Roof (pitched Western/timber roof OR Eastern brick/stone flat parapet roof with cornice)
  // Both styles register solid walkable rooftop surfaces & colliders for rooftop ambushes!
  const roofBaseY = floorY + totalWallH;
  const parapetH = Math.max(1.35, falseFront ? falseFrontHeight * 0.95 : 1.35);
  if (roofStyle === 'flat_parapet') {
    // Solid walkable flat roof deck
    addBox(group, width + 0.1, 0.28, depth + 0.1, actualRoofMat, 0, roofBaseY + 0.12, 0);
    addWalkableFloor(walkableSurfaces, group, 0, 0, width + 0.2, depth + 0.2, roofBaseY + 0.26);
    addWorldCollider(colliders, group, 0, roofBaseY + 0.12, 0, width + 0.1, 0.28, depth + 0.1);
    // Perimeter brick/stone parapet walls (with colliders for rooftop cover!)
    addBox(group, width + 0.16, parapetH, 0.3, wallMat, 0, roofBaseY + parapetH / 2, halfD - 0.08);
    addBox(group, width + 0.16, parapetH, 0.3, wallMat, 0, roofBaseY + parapetH / 2, -halfD + 0.08);
    addBox(group, 0.3, parapetH, depth, wallMat, -halfW + 0.08, roofBaseY + parapetH / 2, 0);
    addBox(group, 0.3, parapetH, depth, wallMat, halfW - 0.08, roofBaseY + parapetH / 2, 0);
    addWorldCollider(colliders, group, 0, roofBaseY + parapetH / 2, halfD - 0.08, width + 0.16, parapetH, 0.34);
    addWorldCollider(colliders, group, 0, roofBaseY + parapetH / 2, -halfD + 0.08, width + 0.16, parapetH, 0.34);
    addWorldCollider(colliders, group, -halfW + 0.08, roofBaseY + parapetH / 2, 0, 0.34, parapetH, depth);
    addWorldCollider(colliders, group, halfW - 0.08, roofBaseY + parapetH / 2, 0, 0.34, parapetH, depth);
    // Projecting cornice coping around top
    addBox(group, width + 0.65, 0.24, 0.54, trimMat, 0, roofBaseY + parapetH + 0.1, halfD + 0.05);
    addBox(group, width + 0.42, 0.18, 0.38, trimMat, 0, roofBaseY + parapetH + 0.08, -halfD - 0.02);
    addBox(group, 0.38, 0.18, depth + 0.32, trimMat, -halfW - 0.02, roofBaseY + parapetH + 0.08, 0);
    addBox(group, 0.38, 0.18, depth + 0.32, trimMat, halfW + 0.02, roofBaseY + parapetH + 0.08, 0);
  } else {
    const roofPitch = 0.38;
    const slopeWidth = (width / 2 + 0.72) / Math.cos(roofPitch);
    const ridgeLift = Math.tan(roofPitch) * (width / 2);

    const roofDepth = falseFront ? depth + 0.36 : depth + 0.95;
    const roofCenterZ = falseFront ? -0.30 : 0;
    const ridgeDepth = falseFront ? depth + 0.38 : depth + 1.0;
    const ridgeCenterZ = falseFront ? -0.31 : 0;

    addBox(group, slopeWidth, 0.26, roofDepth, actualRoofMat, -(width / 4 + 0.08), roofBaseY + ridgeLift / 2 + 0.04, roofCenterZ, { rotZ: roofPitch });
    addBox(group, slopeWidth, 0.26, roofDepth, actualRoofMat, width / 4 + 0.08, roofBaseY + ridgeLift / 2 + 0.04, roofCenterZ, { rotZ: -roofPitch });
    addBox(group, 0.38, 0.28, ridgeDepth, trimMat, 0, roofBaseY + ridgeLift + 0.10, ridgeCenterZ);

    // Solid walkable slanted roof ramps (left & right slopes) + ridge walkway so players can climb & fight on rooftops!
    addWalkableRamp(
      walkableSurfaces,
      group,
      new THREE.Vector3(-halfW - 0.55, roofBaseY - 0.08, roofCenterZ),
      new THREE.Vector3(0, roofBaseY + ridgeLift + 0.20, roofCenterZ),
      roofDepth
    );
    addWalkableRamp(
      walkableSurfaces,
      group,
      new THREE.Vector3(halfW + 0.55, roofBaseY - 0.08, roofCenterZ),
      new THREE.Vector3(0, roofBaseY + ridgeLift + 0.20, roofCenterZ),
      roofDepth
    );
    // Solid ceiling-plane safety collider so nobody can fall down through the pitched roof into the building
    addWorldCollider(colliders, group, 0, roofBaseY + 0.14, roofCenterZ, width + 0.1, 0.26, depth + 0.1);

    // Flat interior plank ceiling for non-barn buildings (seals tops of interior partition walls so rooms aren't open overhead!)
    if (hasWoodFloor) {
      addBox(group, width - t * 2 + 0.08, 0.16, depth - t * 2 + 0.08, mats.woodWeathered, 0, roofBaseY + 0.06, 0, { cast: false });
    }

    // Close front & back gable triangles
    addGableTriangle(group, width + 0.04, ridgeLift + 0.14, t + 0.04, wallMat, roofBaseY - 0.04, backZ);
    if (!falseFront) {
      addGableTriangle(group, width + 0.04, ridgeLift + 0.14, t + 0.04, wallMat, roofBaseY - 0.04, frontZ);
    }

    // Western False-Front Facade (+Z)
    if (falseFront) {
      const ffH = falseFrontHeight + ridgeLift;
      addBox(group, width + 0.2, ffH, 0.24, wallMat, 0, roofBaseY + ffH / 2 - 0.05, halfD - 0.08);
      addBox(group, width + 0.5, 0.24, 0.42, trimMat, 0, roofBaseY + ffH + 0.04, halfD - 0.02);
      addWorldCollider(colliders, group, 0, roofBaseY + ffH / 2 - 0.05, halfD - 0.08, width + 0.2, ffH, 0.28);
    }
  }

  // Painted Sign — always mounted completely clear of porch awnings, balconies, and cornices!
  if (signTitle) {
    const signTex = createSignTexture(signTitle, signSubtitle, signColors || undefined);
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.78 });
    const signW = Math.min(width - 0.8, 6.2);
    let signH = 1.08;
    let signY;
    let signZ;

    if (roofStyle === 'flat_parapet') {
      if (secondStory && porchDepth > 0) {
        // Mount cleanly on the front face of the 2nd-story balcony fascia (zero awning/deck clipping!)
        signH = 0.92;
        signY = floorY + wallHeight + 0.52;
        signZ = halfD + porchDepth + 0.06;
      } else {
        // Mount high on the flat parapet fascia above any ground porch awning and below the top cornice
        signY = roofBaseY + parapetH * 0.54;
        signZ = halfD + 0.24;
      }
    } else if (falseFront) {
      // Mount cleanly on the false front well above the porch/balcony awning
      signY = roofBaseY + Math.max(0.92, falseFrontHeight * 0.58);
      signZ = halfD + 0.2;
    } else if (porchDepth > 0) {
      // Pitched-roof building with porch (e.g., rail depot): mount above the front porch roof edge
      signH = 0.98;
      signY = floorY + wallHeight + 0.52;
      signZ = halfD + porchDepth + 0.16;
    } else {
      // Open-front barn/stable without porch: mount on the front gable above the doors
      signY = floorY + wallHeight + 0.72;
      signZ = halfD + 0.18;
    }
    addBox(group, signW, signH, 0.1, signMat, 0, signY, signZ, { cast: false });
  }

  // Primary 1st-floor ceiling lantern:
  // Open-bay stables (hasWoodFloor === false) & saloons/jails (keepLitAtNight) stay warmly lit at night;
  // regular shops/banks/offices turn off after late-evening curfew!
  const isStable = !hasWoodFloor;
  addLantern(group, mats, lighting, 0, floorY + wallHeight - 0.52, 0.5, {
    intensity: isStable ? 15 : 14,
    distance: isStable ? 18 : 14,
    alwaysOn: true,
    castShadow: !isStable,
    nightCurfew: !(keepLitAtNight || isStable)
  });

  return { group, floorY, upperY: upperY + 0.11, width, depth, wallHeight, secondStoryHeight };
}

/**
 * Builds a wall segment with 0, 1, or multiple cleanly framed windows at specified offsets along the wall.
 */
function addWallWithWindows(parent, span, height, thickness, wallMat, trimMat, mats, lighting, x, floorY, z, rotY, windowOffsets = []) {
  const wg = new THREE.Group();
  wg.position.set(x, floorY, z);
  wg.rotation.y = rotY;

  const winW = Math.min(1.32, span * 0.32);
  const winH = 1.22;
  const sillY = 1.12;
  const halfSpan = span / 2;

  // Filter & sort valid window centers that fit cleanly inside the wall
  const valid = windowOffsets
    .filter((off) => off - winW / 2 > -halfSpan + 0.25 && off + winW / 2 < halfSpan - 0.25)
    .sort((a, b) => a - b);

  if (valid.length === 0 || span < 2.0) {
    addBox(wg, span, height, thickness, wallMat, 0, height / 2, 0);
    parent.add(wg);
    return;
  }

  // Continuous sill band below windows & lintel band above windows
  addBox(wg, span, sillY, thickness, wallMat, 0, sillY / 2, 0);
  const topH = Math.max(0.1, height - (sillY + winH));
  addBox(wg, span, topH, thickness, wallMat, 0, sillY + winH + topH / 2, 0);

  const cy = sillY + winH / 2;
  let cursor = -halfSpan;

  for (const off of valid) {
    const wLeft = off - winW / 2;
    const wRight = off + winW / 2;
    // Solid wall pillar before this window
    const pillarW = wLeft - cursor;
    if (pillarW > 0.02) {
      addBox(wg, pillarW, winH, thickness, wallMat, cursor + pillarW / 2, cy, 0);
    }

    // Window frame, muntins, and warm glass pane (non-shadow-casting trims keep shadow pass fast)
    addBox(wg, winW + 0.18, 0.12, thickness + 0.08, trimMat, off, sillY - 0.03, 0, { cast: false });
    addBox(wg, winW + 0.18, 0.10, thickness + 0.06, trimMat, off, sillY + winH + 0.03, 0, { cast: false });
    addBox(wg, 0.08, winH, thickness + 0.06, trimMat, wLeft, cy, 0, { cast: false });
    addBox(wg, 0.08, winH, thickness + 0.06, trimMat, wRight, cy, 0, { cast: false });
    addBox(wg, winW, 0.05, 0.05, trimMat, off, cy, 0, { cast: false });
    addBox(wg, 0.05, winH, 0.05, trimMat, off, cy, 0, { cast: false });

    // Clear translucent window glass (naturally dark looking out at night, shows warm lit interior from outside!)
    addBox(wg, winW - 0.06, winH - 0.06, 0.03, mats.glassWarm, off, cy, 0, { cast: false, receive: false });

    cursor = wRight;
  }

  // Remaining solid wall pillar after the last window
  const tailW = halfSpan - cursor;
  if (tailW > 0.02) {
    addBox(wg, tailW, winH, thickness, wallMat, cursor + tailW / 2, cy, 0);
  }

  parent.add(wg);
}
