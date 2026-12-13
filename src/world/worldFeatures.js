import * as THREE from 'three';
import { WORLD_CONFIG } from '../config/worldConfig.js';
import { getMacroWorld } from './macroWorld.js';
import { getCoastlineX, getEasternRiverCenterX, getEasternRiverHalfWidth, getTerrainHeight } from './terrain.js';
import { buildIndustrialPortCity } from './village/portCityLayout.js';
import { buildRailheadTown } from './village/railheadTownLayout.js';
import { buildWesternSettlement } from './village/villageLayout.js';
import { mergeStaticGroupByMaterial } from './village/meshOptimizer.js';
import {
  addRailroadTrack,
  addRailTrestleBridge,
  addStoneArchBridge,
  addTelegraphLine
} from './village/easternArchitecture.js';
import { addRoadMilepost, addTimberStack, addWoodenBench } from './village/streetProps.js';
import { addBarrel, addCampfire, addCoveredWagon, addCrate, addHitchingPost } from './village/interiorProps.js';
import { addBox, addWorldCollider } from './village/buildingHelpers.js';

function createSimpleMat(color, roughness = 0.92) {
  return new THREE.MeshStandardMaterial({ color, roughness, flatShading: true });
}

// Lazy shared materials for Native American lodges, adobe pueblos & 3D exploration wonders
let _wm = null;
function getWonderMats() {
  if (_wm) return _wm;
  _wm = {
    hideCream: createSimpleMat(0xdccaa8, 0.92),
    hideOchre: createSimpleMat(0xc48b56, 0.92),
    hideTerracotta: createSimpleMat(0xa84f36, 0.9),
    lodgeBark: createSimpleMat(0x634b35, 0.95),
    poleWood: createSimpleMat(0x785a3c, 0.94),
    adobeWall: createSimpleMat(0xc8885e, 0.93),
    adobeTrim: createSimpleMat(0x9e5f3d, 0.94),
    redRock: createSimpleMat(0xa85234, 0.94),
    redRockDark: createSimpleMat(0x823b26, 0.95),
    cairnStone: createSimpleMat(0x878075, 0.95),
    limestone: createSimpleMat(0xb8ae9a, 0.93),
    petrified1: createSimpleMat(0x9c4c3e, 0.85),
    petrified2: createSimpleMat(0xc29248, 0.85),
    petrified3: createSimpleMat(0x5d7a72, 0.85),
    springWater: new THREE.MeshStandardMaterial({
      color: 0x35b6b0,
      emissive: 0x165654,
      emissiveIntensity: 0.35,
      roughness: 0.25
    }),
    rustIron: createSimpleMat(0x593a2a, 0.82),
    darkTimber: createSimpleMat(0x4a3525, 0.95),
    giantPine: createSimpleMat(0x1f3d28, 0.92)
  };
  return _wm;
}

function addColliderBox(colliders, x, y, z, w, h, d) {
  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(x - w * 0.5, y - h * 0.5, z - d * 0.5),
      new THREE.Vector3(x + w * 0.5, y + h * 0.5, z + d * 0.5)
    )
  );
}

// Helper: solid closed cabin with triangular gable walls on both ends (zero hollow roof ends!)
function addGabledCabin(group, colliders, wallMat, roofMat, trimMat, x, y, z, { w = 7.6, h = 3.2, d = 5.4, rotY = 0 } = {}) {
  const cab = new THREE.Group();
  cab.position.set(x, y, z);
  cab.rotation.y = rotY;
  addBox(cab, w, h, d, wallMat, 0, h * 0.5, 0);
  const pitch = 0.34;
  const slopeD = (d * 0.5 + 0.55) / Math.cos(pitch);
  const ridgeH = Math.tan(pitch) * (d * 0.5);
  addBox(cab, w + 0.8, 0.22, slopeD, roofMat, 0, h + ridgeH * 0.5, -d * 0.26, { rotX: -pitch });
  addBox(cab, w + 0.8, 0.22, slopeD, roofMat, 0, h + ridgeH * 0.5, d * 0.26, { rotX: pitch });
  addBox(cab, w + 0.85, 0.24, 0.28, trimMat, 0, h + ridgeH + 0.08, 0);
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-d * 0.5, 0);
  gableShape.lineTo(d * 0.5, 0);
  gableShape.lineTo(0, ridgeH + 0.08);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.24, bevelEnabled: false });
  gableGeo.translate(0, 0, -0.12);
  gableGeo.rotateY(Math.PI / 2);
  for (const gx of [-w * 0.5 + 0.12, w * 0.5 - 0.12]) {
    const gm = new THREE.Mesh(gableGeo, wallMat);
    gm.position.set(gx, h - 0.04, 0);
    gm.castShadow = gm.receiveShadow = true;
    cab.add(gm);
  }
  addBox(cab, 1.3, 2.2, 0.2, trimMat, 0, 1.1, d * 0.5 + 0.04);
  group.add(cab);
  addWorldCollider(colliders, cab, 0, h * 0.5 + 0.2, 0, w + 0.2, h + 0.4, d + 0.2);
  return cab;
}

// =============================================================================
// 1. FRONTIER CAMPS & OUTPOSTS (5 Completely Distinct Regional Camps!)
// =============================================================================
function buildFrontierCamp(scene, lighting, sharedMats, colliders, animatedFlames, s) {
  const group = new THREE.Group();
  const wm = getWonderMats();
  const cx = s.x;
  const cz = s.z;
  const baseY = getTerrainHeight(cx, cz);

  // Central campfire
  const campFlame = addCampfire(group, sharedMats, lighting, cx, baseY, cz);
  if (campFlame && animatedFlames) animatedFlames.push(campFlame);

  if (s.id === 'timberline_mill') {
    // TIMBERLINE MILL: Logging Camp with Heavy Log Sawhouse, Derrick Crane & Giant Pine Log Yard!
    addGabledCabin(group, colliders, sharedMats.woodPineLog, sharedMats.slateRoof, sharedMats.woodDark,
      cx - 10, getTerrainHeight(cx - 10, cz - 12), cz - 12, { w: 8.6, h: 3.4, d: 5.8, rotY: 0.12 });
    // Open-air Timber Sawhouse Shed
    const shX = cx + 11;
    const shZ = cz - 10;
    const shY = getTerrainHeight(shX, shZ);
    const shed = new THREE.Group();
    shed.position.set(shX, shY, shZ);
    addBox(shed, 11.0, 0.32, 7.2, sharedMats.woodWeathered, 0, 0.16, 0);
    for (const px of [-4.8, 0, 4.8]) {
      for (const pz of [-3.0, 3.0]) {
        addBox(shed, 0.32, 4.0, 0.32, sharedMats.woodDark, px, 2.1, pz);
      }
    }
    addBox(shed, 12.0, 0.22, 4.6, sharedMats.corrugatedIron, 0, 4.5, -1.8, { rotX: -0.24 });
    addBox(shed, 12.0, 0.22, 4.6, sharedMats.corrugatedIron, 0, 4.5, 1.8, { rotX: 0.24 });
    const saw = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.08, 14), sharedMats.railSteel);
    saw.rotation.x = Math.PI / 2;
    saw.position.set(0, 1.4, 0);
    shed.add(saw);
    group.add(shed);
    addWorldCollider(colliders, shed, 0, 2.0, 0, 11.2, 4.2, 7.4);
    // Massive timber stacks & derrick hoist
    addTimberStack(group, sharedMats, cx - 14, getTerrainHeight(cx - 14, cz + 6), cz + 6, 0.15, { colliders });
    addTimberStack(group, sharedMats, cx - 8, getTerrainHeight(cx - 8, cz + 11), cz + 11, -0.2, { colliders });
    addTimberStack(group, sharedMats, cx + 14, getTerrainHeight(cx + 14, cz + 7), cz + 7, Math.PI / 2, { colliders });
    addCoveredWagon(group, sharedMats, cx + 2, getTerrainHeight(cx + 2, cz + 13), cz + 13, -1.4, { colliders });
  } else if (s.id === 'broken_spur_ranch') {
    // BROKEN SPUR RANCH: Longhorn Cattle Station with Bunkhouse, Red Barn, Windmill & Big Corral!
    addGabledCabin(group, colliders, sharedMats.woodWeathered, sharedMats.shingles, sharedMats.woodDark,
      cx - 9, getTerrainHeight(cx - 9, cz - 13), cz - 13, { w: 8.4, h: 3.3, d: 5.6, rotY: 0.08 });
    addGabledCabin(group, colliders, sharedMats.woodRed, sharedMats.shingles, sharedMats.woodDark,
      cx - 15, getTerrainHeight(cx - 15, cz + 12), cz + 12, { w: 10.2, h: 4.4, d: 7.0, rotY: Math.PI / 2 });
    // Tall Ranch Windmill
    const wmX = cx + 3;
    const wmZ = cz - 12;
    const wmY = getTerrainHeight(wmX, wmZ);
    const mill = new THREE.Group();
    mill.position.set(wmX, wmY, wmZ);
    for (const [lx, lz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
      addBox(mill, 0.2, 9.2, 0.2, sharedMats.woodDark, lx * 0.72, 4.6, lz * 0.72, { rotX: lz * -0.07, rotZ: lx * 0.07 });
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(mill, 0.4, 2.0, 0.06, sharedMats.woodWarm, Math.sin(a) * 1.1, 9.3 + Math.cos(a) * 1.1, 0.7, { rotZ: -a });
    }
    group.add(mill);
    addWorldCollider(colliders, mill, 0, 4.5, 0, 2.2, 9.0, 2.2);
    // Cattle corral
    const corrX = cx + 16;
    const corrZ = cz + 2;
    const rW = 16;
    const rD = 14;
    for (let i = -2; i <= 2; i++) {
      const px = corrX + i * 3.8;
      addBox(group, 0.22, 1.6, 0.22, wm.poleWood, px, getTerrainHeight(px, corrZ - rD * 0.5) + 0.8, corrZ - rD * 0.5);
      addBox(group, 0.22, 1.6, 0.22, wm.poleWood, px, getTerrainHeight(px, corrZ + rD * 0.5) + 0.8, corrZ + rD * 0.5);
    }
    const cY = getTerrainHeight(corrX, corrZ);
    addBox(group, rW, 0.14, 0.14, wm.poleWood, corrX, cY + 1.25, corrZ - rD * 0.5);
    addBox(group, rW, 0.14, 0.14, wm.poleWood, corrX, cY + 0.72, corrZ - rD * 0.5);
    addBox(group, rW, 0.14, 0.14, wm.poleWood, corrX, cY + 1.25, corrZ + rD * 0.5);
    addBox(group, rW, 0.14, 0.14, wm.poleWood, corrX, cY + 0.72, corrZ + rD * 0.5);
    addBox(group, 0.14, 0.14, rD, wm.poleWood, corrX - rW * 0.5, cY + 1.25, corrZ);
    addBox(group, 0.14, 0.14, rD, wm.poleWood, corrX + rW * 0.5, cY + 1.25, corrZ);
    addCoveredWagon(group, sharedMats, cx - 22, getTerrainHeight(cx - 22, cz - 9), cz - 9, 0.25, { colliders });
  } else if (s.id === 'windbreak_camp') {
    // WINDBREAK POST: Plains Fur-Trading Post with Canvas A-Frame Tents, 3-Wagon Caravan Circle & Fur Racks!
    addGabledCabin(group, colliders, sharedMats.woodClapboard, sharedMats.shingles, sharedMats.woodDark,
      cx, getTerrainHeight(cx, cz - 14), cz - 14, { w: 8.0, h: 3.2, d: 5.4, rotY: 0 });
    // 3 Canvas A-Frame Trader Tents around the clearing
    const tentSpots = [[-13, -4, 0.6], [13, -5, -0.5], [12, 9, -2.2]];
    for (const [ox, oz, rot] of tentSpots) {
      const tx = cx + ox;
      const tz = cz + oz;
      const ty = getTerrainHeight(tx, tz);
      const tg = new THREE.Group();
      tg.position.set(tx, ty, tz);
      tg.rotation.y = rot;
      const prism = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 2.2, 4.4, 3), sharedMats.clothCream);
      prism.rotation.z = Math.PI / 2;
      prism.position.y = 1.1;
      prism.scale.set(1.0, 1.0, 0.9);
      prism.castShadow = prism.receiveShadow = true;
      tg.add(prism);
      group.add(tg);
      addColliderBox(colliders, tx, ty + 1.2, tz, 4.2, 2.4, 3.4);
    }
    // Circle of 3 Covered Caravan Wagons
    addCoveredWagon(group, sharedMats, cx - 10, getTerrainHeight(cx - 10, cz + 8), cz + 8, 0.7, { colliders });
    addCoveredWagon(group, sharedMats, cx + 1, getTerrainHeight(cx + 1, cz + 13), cz + 13, 0.05, { colliders });
    addCoveredWagon(group, sharedMats, cx - 14, getTerrainHeight(cx - 14, cz - 11), cz - 11, -0.4, { colliders });
  } else if (s.id === 'mesa_watch') {
    // SUNSTONE MESA: Desert Outlaw & Prospector Adobe Hideout with Sandstone Ruin, Shade Lean-To & Crate Stash!
    const hX = cx + 2;
    const hZ = cz - 12;
    const hY = getTerrainHeight(hX, hZ);
    const hideout = new THREE.Group();
    hideout.position.set(hX, hY, hZ);
    addBox(hideout, 8.6, 3.4, 6.0, sharedMats.adobeWarm, 0, 1.7, 0);
    addBox(hideout, 9.0, 0.65, 6.4, sharedMats.sandstone, 0, 3.65, 0);
    addBox(hideout, 1.3, 2.2, 0.2, sharedMats.woodDark, 0, 1.1, 3.04);
    // Attached wooden desert shade ramada porch
    for (const rx of [-3.6, 0, 3.6]) {
      addBox(hideout, 0.22, 2.8, 0.22, wm.poleWood, rx, 1.4, 5.4);
    }
    addBox(hideout, 8.2, 0.16, 2.8, sharedMats.woodWeathered, 0, 2.85, 4.3);
    group.add(hideout);
    addWorldCollider(colliders, hideout, 0, 1.8, 0, 8.8, 3.8, 6.2);
    // Secondary adobe prospector storehouse + desert crates & canvas lean-to (safely south of central trail!)
    const s2x = cx - 13;
    const s2z = cz + 9.5;
    addBox(group, 5.4, 2.9, 4.6, sharedMats.adobeOchre, s2x, getTerrainHeight(s2x, s2z) + 1.45, s2z, { rotY: 0.45 });
    addColliderBox(colliders, s2x, getTerrainHeight(s2x, s2z) + 1.5, s2z, 5.6, 3.1, 4.8);
    addCoveredWagon(group, sharedMats, cx + 12, getTerrainHeight(cx + 12, cz + 9.0), cz + 9.0, -2.3, { colliders });
    addHitchingPost(group, sharedMats, cx - 4, getTerrainHeight(cx - 4, cz + 10.5), cz + 10.5, 0.2, { colliders });
  } else {
    // FORT HIGHPASS: Alpine Timber Stockade Fort with Palisade Perimeter, Gate Arch, Twin Watchtowers & Barracks!
    addGabledCabin(group, colliders, sharedMats.woodPineLog, sharedMats.shingles, sharedMats.woodDark,
      cx, getTerrainHeight(cx, cz - 10), cz - 10, { w: 10.6, h: 3.6, d: 6.0, rotY: 0 });
    // Twin corner watchtowers (all 4 parapet walls enclosed!)
    for (const [ox, oz] of [[-13, -13], [13, -13]]) {
      const twX = cx + ox;
      const twZ = cz + oz;
      const twY = getTerrainHeight(twX, twZ);
      for (const [px, pz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
        addBox(group, 0.34, 8.2, 0.34, wm.darkTimber, twX + px, twY + 4.1, twZ + pz);
      }
      addBox(group, 4.4, 0.35, 4.4, sharedMats.woodWeathered, twX, twY + 5.6, twZ);
      addBox(group, 4.4, 1.2, 0.24, sharedMats.woodDark, twX, twY + 6.3, twZ - 2.1);
      addBox(group, 4.4, 1.2, 0.24, sharedMats.woodDark, twX, twY + 6.3, twZ + 2.1);
      addBox(group, 0.24, 1.2, 4.4, sharedMats.woodDark, twX - 2.1, twY + 6.3, twZ);
      addBox(group, 0.24, 1.2, 4.4, sharedMats.woodDark, twX + 2.1, twY + 6.3, twZ);
      addBox(group, 5.0, 0.28, 5.0, sharedMats.shingles, twX, twY + 8.3, twZ);
      addColliderBox(colliders, twX, twY + 4, twZ, 3.8, 8.2, 3.8);
    }
    // Log palisade perimeter walls on North, West, East, and wide South entrance gate (8.4m clear opening!)
    for (let x = -11; x <= 11; x += 1.0) {
      addBox(group, 0.38, 3.6, 0.38, wm.darkTimber, cx + x, getTerrainHeight(cx + x, cz - 14.5) + 1.8, cz - 14.5);
      if (Math.abs(x) >= 4.2) {
        addBox(group, 0.38, 3.6, 0.38, wm.darkTimber, cx + x, getTerrainHeight(cx + x, cz + 14.5) + 1.8, cz + 14.5);
      }
    }
    for (let z = -11; z <= 14; z += 1.0) {
      addBox(group, 0.38, 3.6, 0.38, wm.darkTimber, cx - 14.5, getTerrainHeight(cx - 14.5, cz + z) + 1.8, cz + z);
      addBox(group, 0.38, 3.6, 0.38, wm.darkTimber, cx + 14.5, getTerrainHeight(cx + 14.5, cz + z) + 1.8, cz + z);
    }
    // Timber fort entrance arch beam at South Gate
    addBox(group, 9.2, 0.48, 0.55, wm.darkTimber, cx, getTerrainHeight(cx, cz + 14.5) + 4.2, cz + 14.5);
    addColliderBox(colliders, cx, baseY + 1.8, cz - 14.5, 29, 3.6, 0.8);
    addColliderBox(colliders, cx - 14.5, baseY + 1.8, cz, 0.8, 3.6, 29);
    addColliderBox(colliders, cx + 14.5, baseY + 1.8, cz, 0.8, 3.6, 29);
    addColliderBox(colliders, cx - 9.5, baseY + 1.8, cz + 14.5, 10, 3.6, 0.8);
    addColliderBox(colliders, cx + 9.5, baseY + 1.8, cz + 14.5, 10, 3.6, 0.8);
  }

  // Shared camp supplies near campfire
  addCrate(group, sharedMats, cx + 4.5, baseY, cz - 3.2, { size: 0.85, rotY: 0.3, colliders });
  addBarrel(group, sharedMats, cx + 5.6, baseY, cz - 2.6, { colliders });

  mergeStaticGroupByMaterial(group);
  scene.add(group);
  return group;
}

// =============================================================================
// 2. NATIVE AMERICAN VILLAGES (6 Distinct Tribal Layouts: Longhouses, Lodges, Grand Ring, Pueblos)
// =============================================================================
function buildNativeVillage(scene, lighting, sharedMats, colliders, animatedFlames, ns) {
  const group = new THREE.Group();
  const wm = getWonderMats();
  const cx = ns.x;
  const cz = ns.z;
  const baseY = getTerrainHeight(cx, cz);

  // Central council fire
  const councilFlame = addCampfire(group, sharedMats, lighting, cx, baseY, cz);
  if (councilFlame && animatedFlames) animatedFlames.push(councilFlame);

  const addTepee = (tx, tz, scale, mat, bandMat) => {
    const ty = getTerrainHeight(tx, tz);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.85 * scale, 5.4 * scale, 9, 1), mat);
    cone.position.set(tx, ty + 2.65 * scale, tz);
    cone.castShadow = cone.receiveShadow = true;
    group.add(cone);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(2.45 * scale, 2.75 * scale, 0.65 * scale, 9, 1, true),
      bandMat
    );
    band.position.set(tx, ty + 0.72 * scale, tz);
    group.add(band);
    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 6.9 * scale, 5), wm.poleWood);
      pole.position.set(tx + Math.cos(pa) * 0.25, ty + 3.3 * scale, tz + Math.sin(pa) * 0.25);
      pole.rotation.z = Math.cos(pa) * 0.34;
      pole.rotation.x = Math.sin(pa) * 0.34;
      group.add(pole);
    }
    addColliderBox(colliders, tx, ty + 2.5 * scale, tz, 4.4 * scale, 5.0 * scale, 4.4 * scale);
  };

  if (ns.id === 'cedarwater_village') {
    // TAWANI LAKESIDE VILLAGE: Arched Bark-Clad Timber Longhouses around a lakeside council plaza!
    const longhouses = [
      [-12, -10, 11.5, 4.8, 0.25],
      [12, -9, 10.5, 4.6, -0.35],
      [-11, 12, 10.0, 4.6, -0.15],
      [13, 11, 11.0, 4.8, 0.2]
    ];
    for (const [ox, oz, len, w, rotY] of longhouses) {
      const px = cx + ox;
      const pz = cz + oz;
      const py = getTerrainHeight(px, pz);
      const lg = new THREE.Group();
      lg.position.set(px, py, pz);
      lg.rotation.y = rotY;
      // Bark side walls + arched barrel-vault bark roof
      addBox(lg, len, 2.2, w, wm.lodgeBark, 0, 1.1, 0);
      const arch = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.52, w * 0.52, len + 0.2, 8, 1, false, 0, Math.PI), wm.lodgeBark);
      arch.rotation.z = Math.PI / 2;
      arch.position.y = 2.15;
      arch.castShadow = arch.receiveShadow = true;
      lg.add(arch);
      // Dark entrance doorway & ridge pole
      addBox(lg, 0.2, 1.8, 1.2, wm.darkTimber, len * 0.5 + 0.05, 0.9, 0);
      addBox(lg, len + 0.8, 0.16, 0.16, wm.poleWood, 0, 2.15 + w * 0.52, 0);
      group.add(lg);
      addColliderBox(colliders, px, py + 2.0, pz, len, 4.2, w);
    }
    // Lakeside fishing & canoe racks
    for (const [fx, fz] of [[-4, -15], [6, 15]]) {
      const fy = getTerrainHeight(cx + fx, cz + fz);
      addBox(group, 0.14, 2.2, 0.14, wm.poleWood, cx + fx - 1.8, fy + 1.1, cz + fz);
      addBox(group, 0.14, 2.2, 0.14, wm.poleWood, cx + fx + 1.8, fy + 1.1, cz + fz);
      addBox(group, 3.8, 0.12, 0.12, wm.poleWood, cx + fx, fy + 2.1, cz + fz);
    }
  } else if (ns.id === 'birchshore_camp') {
    // TAWANI FOREST CAMP: 7 Conical Bark-Clad Forest Lodges + Elevated Timber Food Caches!
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + 0.15;
      const r = 13.5 + (i % 2 === 0 ? 2.2 : -1.4);
      addTepee(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r, 0.92 + (i % 3) * 0.12, wm.lodgeBark, wm.poleWood);
    }
    // Elevated forest cache platforms on stilts
    for (const [ex, ez] of [[-7, -7], [8, 6]]) {
      const ey = getTerrainHeight(cx + ex, cz + ez);
      for (const [sx, sz] of [[-1.0, -1.0], [1.0, -1.0], [-1.0, 1.0], [1.0, 1.0]]) {
        addBox(group, 0.16, 2.8, 0.16, wm.poleWood, cx + ex + sx, ey + 1.4, cz + ez + sz);
      }
      addBox(group, 2.6, 0.18, 2.6, wm.lodgeBark, cx + ex, ey + 2.85, cz + ez);
      addBox(group, 1.4, 0.9, 1.4, wm.hideOchre, cx + ex, ey + 3.4, cz + ez);
    }
  } else if (ns.id === 'buffalo_bend') {
    // ASHKAWI GREAT ENCAMPMENT: Grand 12-Tepee Double Ring with Larger Painted Chief's Lodge!
    addTepee(cx, cz - 14.5, 1.42, wm.hideCream, wm.hideTerracotta); // Grand Chief's Lodge
    for (let i = 0; i < 11; i++) {
      const ang = (i / 11) * Math.PI * 2 + 0.4;
      const r = i % 2 === 0 ? 15.5 : 21.5;
      const mat = i % 3 === 0 ? wm.hideOchre : wm.hideCream;
      addTepee(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r, 0.95 + (i % 3) * 0.13, mat, wm.hideTerracotta);
    }
  } else if (ns.id === 'wind_river_camp') {
    // ASHKAWI HUNTING CAMP: Compact Crescent of 6 Ochre & Terracotta Tepees + Hide-Drying Tripods!
    for (let i = 0; i < 6; i++) {
      const ang = -Math.PI * 0.82 + (i / 5) * Math.PI * 1.64;
      const r = 12.2 + (i % 2) * 1.8;
      const mat = i % 2 === 0 ? wm.hideOchre : wm.hideCream;
      addTepee(cx + Math.cos(ang) * r, cz + Math.sin(ang) * r, 0.88 + (i % 2) * 0.14, mat, wm.hideTerracotta);
    }
    // Hide-stretching wooden drying racks facing the open crescent
    for (const [rx, rz] of [[-5, 9], [5, 9]]) {
      const ry = getTerrainHeight(cx + rx, cz + rz);
      addBox(group, 0.12, 2.1, 0.12, wm.poleWood, cx + rx - 1.1, ry + 1.05, cz + rz);
      addBox(group, 0.12, 2.1, 0.12, wm.poleWood, cx + rx + 1.1, ry + 1.05, cz + rz);
      addBox(group, 2.4, 0.12, 0.12, wm.poleWood, cx + rx, ry + 2.0, cz + rz);
      addBox(group, 1.7, 1.3, 0.08, wm.hideOchre, cx + rx, ry + 1.25, cz + rz);
    }
  } else if (ns.id === 'cliffshade_pueblo') {
    // SUNKAI CANYON CLIFF DWELLING: Multi-Tier Terraced Adobe Pueblo Complex + Circular Kiva!
    const spots = [
      [-14, -9, 10.2, 6.6, 6.8, 0.18],
      [13, -11, 9.2, 6.2, 6.4, -0.32],
      [-13, 11, 8.0, 3.8, 5.6, 0.12],
      [14, 10, 9.4, 5.8, 6.2, -0.18],
      [0, -16, 11.4, 7.0, 6.2, 0]
    ];
    for (const [ox, oz, w, h, d, rotY] of spots) {
      const px = cx + ox;
      const pz = cz + oz;
      const py = getTerrainHeight(px, pz);
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      pg.rotation.y = rotY;
      addBox(pg, w, 3.2, d, wm.adobeWall, 0, 1.6, 0);
      addBox(pg, 1.1, 1.9, 0.2, wm.darkTimber, 0, 0.95, d * 0.5 + 0.05);
      for (let bx = -w * 0.36; bx <= w * 0.36; bx += 1.6) {
        addBox(pg, 0.16, 0.16, d + 0.75, wm.poleWood, bx, 2.85, 0);
      }
      if (h > 4.5) {
        addBox(pg, w * 0.64, 2.9, d * 0.64, wm.adobeTrim, -w * 0.1, 4.65, -d * 0.1);
        addBox(pg, 0.12, 4.1, 0.12, wm.poleWood, w * 0.22, 1.95, d * 0.45, { rotX: -0.25 });
        addBox(pg, 0.12, 4.1, 0.12, wm.poleWood, w * 0.22 + 0.65, 1.95, d * 0.45, { rotX: -0.25 });
      }
      group.add(pg);
      addColliderBox(colliders, px, py + h * 0.5, pz, w, h, d);
    }
    // Ceremonial stone-rimmed Kiva near center plaza
    const kiva = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 4.1, 1.1, 14), wm.adobeTrim);
    kiva.position.set(cx + 6.5, getTerrainHeight(cx + 6.5, cz + 2) + 0.55, cz + 2);
    kiva.castShadow = kiva.receiveShadow = true;
    group.add(kiva);
    addColliderBox(colliders, cx + 6.5, baseY + 0.6, cz + 2, 7.6, 1.2, 7.6);
  } else {
    // OCHRE RIM VILLAGE (sunstone_rim_village): Sun-Bleached Courtyard Adobe Plaza + Wooden Shade Ramadas!
    const spots = [
      [-15, 0, 7.2, 3.6, 11.5, 0],
      [15, 0, 7.2, 5.6, 11.5, 0],
      [0, -14, 12.6, 6.0, 6.8, 0]
    ];
    for (const [ox, oz, w, h, d, rotY] of spots) {
      const px = cx + ox;
      const pz = cz + oz;
      const py = getTerrainHeight(px, pz);
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      pg.rotation.y = rotY;
      addBox(pg, w, 3.3, d, sharedMats.adobeOchre, 0, 1.65, 0);
      for (let bx = -w * 0.36; bx <= w * 0.36; bx += 1.6) {
        addBox(pg, 0.16, 0.16, d + 0.75, wm.poleWood, bx, 2.95, 0);
      }
      if (h > 4.5) {
        addBox(pg, w * 0.58, 2.6, d * 0.58, wm.adobeWall, 0, 4.6, -d * 0.12);
      }
      group.add(pg);
      addColliderBox(colliders, px, py + h * 0.5, pz, w, h, d);
    }
    // Twin wooden desert ramada shade arbors framing the south plaza entrance
    for (const sx of [-9, 9]) {
      const ry = getTerrainHeight(cx + sx, cz + 12);
      for (const [px, pz] of [[-2.2, -1.6], [2.2, -1.6], [-2.2, 1.6], [2.2, 1.6]]) {
        addBox(group, 0.18, 2.9, 0.18, wm.poleWood, cx + sx + px, ry + 1.45, cz + 12 + pz);
      }
      addBox(group, 5.0, 0.16, 3.8, wm.lodgeBark, cx + sx, ry + 2.95, cz + 12);
    }
  }

  // Council fire log benches
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.6;
    const bx = cx + Math.cos(a) * 4.2;
    const bz = cz + Math.sin(a) * 4.2;
    addBox(group, 2.2, 0.42, 0.52, wm.poleWood, bx, getTerrainHeight(bx, bz) + 0.21, bz, { rotY: a + Math.PI * 0.5 });
  }

  mergeStaticGroupByMaterial(group);
  scene.add(group);
  return group;
}

// =============================================================================
// 3. ALL 10 3D EXPLORATION WONDERS & LANDMARKS
// =============================================================================
function buildLandmarkFeature(scene, lighting, sharedMats, colliders, animatedFlames, lm) {
  const group = new THREE.Group();
  const wm = getWonderMats();
  const cx = lm.x;
  const cz = lm.z;
  const baseY = getTerrainHeight(cx, cz);

  if (lm.id === 'medicine_wheel') {
    // The Great Medicine Wheel: 28m-diameter ancient concentric stone ring + 8 celestial spokes + central cairn
    const radius = 14.0;
    const stoneGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const placeStone = (x, z, sc = 1.0) => {
      const y = getTerrainHeight(x, z);
      const m = new THREE.Mesh(stoneGeo, wm.cairnStone);
      m.position.set(x, y + 0.22 * sc, z);
      m.scale.set(sc * 1.15, sc * 0.72, sc);
      m.rotation.y = (x + z) * 0.3;
      m.castShadow = m.receiveShadow = true;
      group.add(m);
    };

    // Central sacred cairn
    const cairn = new THREE.Mesh(new THREE.DodecahedronGeometry(1.9, 0), wm.cairnStone);
    cairn.position.set(cx, baseY + 0.9, cz);
    cairn.scale.set(1.2, 0.85, 1.2);
    cairn.castShadow = cairn.receiveShadow = true;
    group.add(cairn);
    addColliderBox(colliders, cx, baseY + 1.0, cz, 3.8, 2.4, 3.8);

    // Outer circle of 48 weathered stones
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      placeStone(cx + Math.cos(a) * radius, cz + Math.sin(a) * radius, 0.9 + (i % 3) * 0.22);
    }
    // 8 radiating celestial spokes + cardinal cairns
    for (let s = 0; s < 8; s++) {
      const a = (s / 8) * Math.PI * 2;
      for (let r = 3.0; r < radius; r += 1.65) {
        placeStone(cx + Math.cos(a) * r, cz + Math.sin(a) * r, 0.65);
      }
      if (s % 2 === 0) {
        const px = cx + Math.cos(a) * (radius + 1.4);
        const pz = cz + Math.sin(a) * (radius + 1.4);
        const py = getTerrainHeight(px, pz);
        addBox(group, 1.2, 1.5, 1.2, wm.cairnStone, px, py + 0.7, pz, { rotY: a });
      }
    }
  } else if (lm.id === 'twin_arch_butte') {
    // Towering 26m-span Natural Red-Sandstone Arch!
    const span = 26;
    const archH = 19;
    const segs = 13;
    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      const ang = t * Math.PI;
      const ax = cx + Math.cos(ang) * (span * 0.5);
      const ay = baseY + Math.sin(ang) * archH;
      const az = cz + Math.sin(ang * 2) * 1.4;
      const thickness = 2.6 + Math.pow(Math.abs(t - 0.5) * 2, 1.8) * 3.8;
      const block = new THREE.Mesh(new THREE.DodecahedronGeometry(thickness, 0), i % 2 === 0 ? wm.redRock : wm.redRockDark);
      block.position.set(ax, ay, az);
      block.scale.set(1.15, 0.92, 1.2);
      block.rotation.set(i * 0.4, i * 0.7, 0);
      block.castShadow = block.receiveShadow = true;
      group.add(block);
    }
    addColliderBox(colliders, cx - span * 0.5, baseY + 5, cz, 8, 12, 8);
    addColliderBox(colliders, cx + span * 0.5, baseY + 5, cz, 8, 12, 8);
  } else if (lm.id === 'scarlet_gorge_overlook') {
    // Timber Canyon Rim Overlook Deck + Surveyor Cairn
    addBox(group, 10, 0.35, 5.2, sharedMats.woodWeathered, cx, baseY + 0.25, cz);
    for (let x = -4.5; x <= 4.5; x += 2.25) {
      addBox(group, 0.22, 1.3, 0.22, wm.darkTimber, cx + x, baseY + 0.85, cz + 2.4);
    }
    addBox(group, 9.6, 0.16, 0.18, wm.darkTimber, cx, baseY + 1.38, cz + 2.4);
    addWoodenBench(group, sharedMats, cx - 2.4, baseY + 0.42, cz - 0.8, 0, { colliders });
    const overlookFlame = addCampfire(group, sharedMats, lighting, cx + 6.5, getTerrainHeight(cx + 6.5, cz - 4), cz - 4);
    if (overlookFlame && animatedFlames) animatedFlames.push(overlookFlame);
  } else if (lm.id === 'whispering_grove') {
    // Cathedral ring of colossal 26m old-growth giant pines around a mossy spring
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 0.35, 18), wm.springWater);
    pool.position.set(cx, baseY + 0.08, cz);
    group.add(pool);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const tx = cx + Math.cos(a) * 14;
      const tz = cz + Math.sin(a) * 14;
      const ty = getTerrainHeight(tx, tz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 1.15, 22, 7), wm.darkTimber);
      trunk.position.set(tx, ty + 11, tz);
      trunk.castShadow = trunk.receiveShadow = true;
      group.add(trunk);
      for (let t = 0; t < 4; t++) {
        const crown = new THREE.Mesh(new THREE.ConeGeometry(5.4 - t * 0.9, 6.5, 8), wm.giantPine);
        crown.position.set(tx, ty + 11 + t * 4.2, tz);
        crown.castShadow = true;
        group.add(crown);
      }
      addColliderBox(colliders, tx, ty + 6, tz, 2.2, 12, 2.2);
    }
  } else if (lm.id === 'ghost_shaft') {
    // Abandoned 1849 Gold Mine Adit + Ore Cart on Rails + Steaming Mineral Pool
    addBox(group, 0.42, 4.2, 0.42, wm.darkTimber, cx - 2.1, baseY + 2.1, cz);
    addBox(group, 0.42, 4.2, 0.42, wm.darkTimber, cx + 2.1, baseY + 2.1, cz);
    addBox(group, 5.2, 0.48, 0.56, wm.darkTimber, cx, baseY + 4.2, cz);
    addBox(group, 3.8, 3.8, 2.2, createSimpleMat(0x161210, 1.0), cx, baseY + 1.9, cz - 1.2);
    // Short rusty mine rails & ore cart
    addBox(group, 0.14, 0.12, 16, wm.rustIron, cx - 0.7, baseY + 0.08, cz + 6.5);
    addBox(group, 0.14, 0.12, 16, wm.rustIron, cx + 0.7, baseY + 0.08, cz + 6.5);
    addBox(group, 1.6, 1.1, 2.2, wm.rustIron, cx, baseY + 0.85, cz + 8.5);
    // Steaming turquoise alpine hot spring nearby
    const spring = new THREE.Mesh(new THREE.CylinderGeometry(5.8, 6.2, 0.4, 16), wm.springWater);
    spring.position.set(cx + 12, getTerrainHeight(cx + 12, cz + 4) + 0.1, cz + 4);
    group.add(spring);
    addColliderBox(colliders, cx, baseY + 2.2, cz - 0.6, 4.6, 4.4, 3.2);
  } else if (lm.id === 'smugglers_cove') {
    // Hidden coastal rock arch & lantern-lit wooden smuggler dock with barrels
    const dockY = 0.25;
    addBox(group, 14, 0.32, 4.2, sharedMats.woodWeathered, cx + 6, dockY, cz);
    addCrate(group, sharedMats, cx + 8, dockY + 0.16, cz - 0.8, { size: 0.9, rotY: 0.4, colliders });
    addBarrel(group, sharedMats, cx + 9.4, dockY + 0.16, cz + 0.6, { colliders });
    const coveFlame = addCampfire(group, sharedMats, lighting, cx - 5, getTerrainHeight(cx - 5, cz + 3), cz + 3);
    if (coveFlame && animatedFlames) animatedFlames.push(coveFlame);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(9, 2.6, 6, 10, Math.PI), wm.cairnStone);
    arch.position.set(cx + 14, -1.5, cz - 8);
    arch.castShadow = true;
    group.add(arch);
  } else if (lm.id === 'devils_well') {
    // Deep limestone cenote & watering hole rimmed with boulders
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(11.5, 11.5, 0.6, 22), wm.springWater);
    pool.position.set(cx, baseY - 0.1, cz);
    group.add(pool);
    const rimGeo = new THREE.DodecahedronGeometry(2.2, 0);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const rx = cx + Math.cos(a) * 12.8;
      const rz = cz + Math.sin(a) * 12.8;
      const ry = getTerrainHeight(rx, rz);
      const b = new THREE.Mesh(rimGeo, wm.limestone);
      b.position.set(rx, ry + 0.6, rz);
      b.scale.set(1.4, 0.75, 1.1);
      b.rotation.y = a;
      b.castShadow = b.receiveShadow = true;
      group.add(b);
    }
  } else if (lm.id === 'petrified_forest') {
    // Jewel-toned fallen giant petrified logs & tall clay hoodoo spires
    const mats = [wm.petrified1, wm.petrified2, wm.petrified3];
    for (let i = 0; i < 12; i++) {
      const a = i * 2.1;
      const r = 6 + (i % 4) * 7.5;
      const lx = cx + Math.cos(a) * r;
      const lz = cz + Math.sin(a) * r;
      const ly = getTerrainHeight(lx, lz);
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.85, 7.5 + (i % 3) * 2.5, 7), mats[i % 3]);
      log.position.set(lx, ly + 0.55, lz);
      log.rotation.z = Math.PI * 0.5;
      log.rotation.y = a * 1.4;
      log.castShadow = log.receiveShadow = true;
      group.add(log);
    }
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05 + 0.3;
      const hx = cx + Math.cos(a) * 22;
      const hz = cz + Math.sin(a) * 22;
      const hy = getTerrainHeight(hx, hz);
      const hH = 7 + (i % 3) * 3.5;
      const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 2.2, hH, 6), wm.redRock);
      spire.position.set(hx, hy + hH * 0.5, hz);
      spire.castShadow = true;
      group.add(spire);
      const cap = new THREE.Mesh(new THREE.DodecahedronGeometry(1.85, 0), wm.redRockDark);
      cap.position.set(hx, hy + hH + 0.5, hz);
      cap.scale.set(1.2, 0.55, 1.2);
      group.add(cap);
    }
  } else if (lm.id === 'san_mateo_mission') {
    // Crumbling 18th-century Spanish Adobe Bell Tower & Mission Courtyard Ruins
    // Bell tower facade
    addBox(group, 10.5, 7.2, 1.2, wm.adobeWall, cx, baseY + 3.6, cz - 8);
    addBox(group, 4.4, 4.6, 1.2, wm.adobeWall, cx, baseY + 9.2, cz - 8);
    // Wooden mission cross atop bell gable
    addBox(group, 0.24, 2.6, 0.24, wm.darkTimber, cx, baseY + 12.6, cz - 8);
    addBox(group, 1.5, 0.22, 0.22, wm.darkTimber, cx, baseY + 13.0, cz - 8);
    // Ruined side nave walls & courtyard arches
    addBox(group, 1.0, 4.4, 15.0, wm.adobeTrim, cx - 5.2, baseY + 2.2, cz);
    addBox(group, 1.0, 3.2, 12.0, wm.adobeTrim, cx + 5.2, baseY + 1.6, cz - 1.5);
    addBox(group, 11.4, 2.4, 0.9, wm.adobeWall, cx, baseY + 1.2, cz + 7.5);
    addColliderBox(colliders, cx, baseY + 4, cz - 8, 10.8, 8, 1.6);
    addColliderBox(colliders, cx - 5.2, baseY + 2.2, cz, 1.4, 4.5, 15.2);
    addColliderBox(colliders, cx + 5.2, baseY + 1.6, cz - 1.5, 1.4, 3.4, 12.2);
  } else {
    // Emerald Veil Sanctuary marker boulders & camp rest
    const veilFlame = addCampfire(group, sharedMats, lighting, cx + 24, getTerrainHeight(cx + 24, cz + 18), cz + 18);
    if (veilFlame && animatedFlames) animatedFlames.push(veilFlame);
  }

  mergeStaticGroupByMaterial(group);
  scene.add(group);
  return group;
}

// =============================================================================
// 4. ORIENTED FRONTIER BRIDGES (Stone Arch, Timber Truss & Rail Trestle over Rivers!)
// =============================================================================
function buildOrientedBridge(scene, sharedMats, colliders, walkableSurfaces, br) {
  const group = new THREE.Group();
  const wm = getWonderMats();
  group.position.set(br.x, br.deckY, br.z);
  group.rotation.y = br.rotY;

  const span = br.span;
  const width = br.width;
  const halfSpan = span * 0.5;
  const pierBottomLocalY = Math.min(-5.5, br.bedY - br.deckY - 1.5);
  const pierH = -pierBottomLocalY;
  const pierCenterY = pierBottomLocalY * 0.5;

  const deckMat = br.style === 'stone_arch' ? sharedMats.cobblestone : sharedMats.woodWeathered;
  const trimMat = br.style === 'stone_arch' ? sharedMats.limestone : sharedMats.woodDark;
  const pierMat = br.style === 'stone_arch' ? sharedMats.stone : wm.darkTimber;

  // Main walkable bridge deck (local +X along road/rail direction)
  addBox(group, span, 0.38, width, deckMat, 0, -0.19, 0);

  // Add oriented walkable ramp representing the flat deck so player walks cleanly across at ANY angle!
  const pStart = new THREE.Vector3(
    br.x - br.dirX * (halfSpan + 0.4),
    br.deckY + 0.02,
    br.z - br.dirZ * (halfSpan + 0.4)
  );
  const pEnd = new THREE.Vector3(
    br.x + br.dirX * (halfSpan + 0.4),
    br.deckY + 0.02,
    br.z + br.dirZ * (halfSpan + 0.4)
  );
  const dirVec = new THREE.Vector3(br.dirX, 0, br.dirZ);
  const perpVec = new THREE.Vector3(-br.dirZ, 0, br.dirX);
  if (walkableSurfaces) {
    walkableSurfaces.push({
      type: 'ramp',
      isBridge: true,
      p0: pStart,
      p1: pEnd,
      dir: dirVec,
      perp: perpVec,
      length: span + 0.8,
      halfWidth: width * 0.56
    });
  }

  // Smooth bidirectional approach ramps at both ends connecting graded bank terrain cleanly to bridge deck
  let maxRampLen = 10.0;
  for (const side of [-1, 1]) {
    let rampLen = 10.0;
    let endX = br.x + br.dirX * side * (halfSpan + rampLen);
    let endZ = br.z + br.dirZ * side * (halfSpan + rampLen);
    let bankY = getTerrainHeight(endX, endZ);
    const diff = Math.abs(br.deckY - bankY);
    if (diff > 1.6) {
      rampLen = Math.min(22.0, Math.max(10.0, diff * 4.8));
      endX = br.x + br.dirX * side * (halfSpan + rampLen);
      endZ = br.z + br.dirZ * side * (halfSpan + rampLen);
      bankY = getTerrainHeight(endX, endZ);
    }
    if (rampLen > maxRampLen) maxRampLen = rampLen;

    const deltaY = bankY - br.deckY;
    const angle = Math.atan2(deltaY, rampLen);
    const hyp = Math.hypot(rampLen, deltaY);
    const localMidX = side * (halfSpan + rampLen * 0.5);
    const localMidY = deltaY * 0.5 - 0.18;

    addBox(group, hyp + 0.35, 0.36, width, deckMat, localMidX, localMidY, 0, { rotZ: side * angle });
    // Heavy stone bank abutment anchoring both ends solidly into the embankment
    const abutH = Math.max(4.5, Math.min(pierH, 16.0));
    addBox(group, 3.8, abutH, width + 1.0, sharedMats.stone, side * (halfSpan + 0.4), -abutH * 0.5 - 0.15, 0);

    if (walkableSurfaces) {
      walkableSurfaces.push({
        type: 'ramp',
        isBridge: true,
        p0: new THREE.Vector3(endX, bankY + 0.02, endZ),
        p1: new THREE.Vector3(br.x + br.dirX * side * halfSpan, br.deckY + 0.02, br.z + br.dirZ * side * halfSpan),
        dir: new THREE.Vector3(-br.dirX * side, 0, -br.dirZ * side),
        perp: perpVec,
        length: rampLen,
        halfWidth: width * 0.56
      });
    }
  }

  // Support piers / multi-tier timber trestle bents anchored deep into the submerged riverbed
  const pierCount = Math.max(2, Math.min(9, Math.round(span / 12)));
  for (let i = 1; i <= pierCount; i++) {
    const lx = -halfSpan + (i / (pierCount + 1)) * span;
    if (br.style === 'stone_arch') {
      addBox(group, 1.9, pierH, width + 0.65, sharedMats.stone, lx, pierCenterY, 0);
      addBox(group, 2.3, 0.34, width + 0.95, sharedMats.limestone, lx, -0.35, 0);
    } else {
      // Twin heavy timber pilings + cross cap beam + multi-tier X-bracing for tall viaducts
      addBox(group, 0.44, pierH, 0.44, pierMat, lx, pierCenterY, -width * 0.38);
      addBox(group, 0.44, pierH, 0.44, pierMat, lx, pierCenterY, width * 0.38);
      addBox(group, 0.48, 0.40, width + 0.65, trimMat, lx, -0.5, 0);
      const tiers = Math.max(1, Math.min(4, Math.floor(pierH / 5.2)));
      for (let t = 0; t < tiers; t++) {
        const ty = -2.2 - t * 4.8;
        if (ty < pierBottomLocalY + 1.2) break;
        addBox(group, 0.28, 0.28, width * 0.84, trimMat, lx, ty - 1.5, 0);
        addBox(group, 0.22, 0.22, width * 0.86, sharedMats.woodWeathered, lx, ty, 0, { rotX: 0.42 });
        addBox(group, 0.22, 0.22, width * 0.86, sharedMats.woodWeathered, lx, ty, 0, { rotX: -0.42 });
      }
    }
  }

  // Side parapets / timber railings / rail guard curbs (visual railings; no AABB colliders on diagonal bridges so rotated Box3 never blocks the deck!)
  if (br.style === 'stone_arch') {
    for (const rz of [-width * 0.5 + 0.24, width * 0.5 - 0.24]) {
      addBox(group, span, 1.05, 0.42, sharedMats.limestone, 0, 0.52, rz);
    }
  } else if (br.style === 'timber_truss') {
    for (const rz of [-width * 0.5 + 0.16, width * 0.5 - 0.16]) {
      addBox(group, span, 0.16, 0.16, trimMat, 0, 1.05, rz);
      addBox(group, span, 0.14, 0.14, trimMat, 0, 0.55, rz);
      const postStep = Math.max(3.5, span / 10);
      for (let lx = -halfSpan + 0.5; lx <= halfSpan - 0.4; lx += postStep) {
        addBox(group, 0.2, 1.2, 0.2, trimMat, lx, 0.58, rz);
      }
    }
  } else {
    // Timber Rail Trestle: steel rails + timber guard curbs
    for (const rz of [-0.72, 0.72]) {
      addBox(group, span + maxRampLen * 2, 0.12, 0.1, wm.rustIron, 0, 0.06, rz);
    }
    for (const rz of [-width * 0.5 + 0.14, width * 0.5 - 0.14]) {
      addBox(group, span, 0.22, 0.24, trimMat, 0, 0.11, rz);
    }
  }

  mergeStaticGroupByMaterial(group);
  scene.add(group);
  return group;
}

// =============================================================================
// STREAMING WORLD FEATURE MANAGER (All Settlements, Native Villages, Wonders & Bridges)
// =============================================================================
export function createWorldFeatureManager(scene, lighting, sharedMats, {
  colliders,
  walkableSurfaces,
  ladders,
  animatedFlames,
  smokePuffs,
  interactables = []
}) {
  const mw = getMacroWorld();
  const features = [];

  // 1. Register Port Merrick + Eastern River Bridges + Rail + Telegraph immediately (starting area!)
  const sPort = mw.settlements.find((s) => s.id === 'port_merrick');
  const portBuilt = buildIndustrialPortCity(scene, lighting, colliders, {
    originX: sPort.x,
    originZ: sPort.z,
    coastX: getCoastlineX(sPort.z),
    name: sPort.name,
    settlementId: sPort.id,
    mats: sharedMats,
    walkableSurfaces,
    ladders,
    animatedFlames,
    smokePuffs,
    interactables
  });
  mergeStaticGroupByMaterial(portBuilt.group);

  // Connecting Eastern River Bridges, Rail Track & Telegraph Line leading West from Port Merrick
  const infraGroup = new THREE.Group();
  const railZ = WORLD_CONFIG.prototypeBounds.railZ;
  addRailroadTrack(infraGroup, sharedMats, colliders, {
    xStart: -150,
    xEnd: 294,
    z: railZ,
    y: 0.08,
    hasWestBufferStop: false,
    hasEastBufferStop: true
  });
  addStoneArchBridge(infraGroup, sharedMats, lighting, colliders, walkableSurfaces, {
    x: getEasternRiverCenterX(0),
    y: 0.45,
    z: 0,
    span: 26.0,
    width: 7.8
  });
  addRailTrestleBridge(infraGroup, sharedMats, {
    x: getEasternRiverCenterX(railZ),
    y: 0.08,
    z: railZ,
    span: 28.0
  });
  const telegraphPoints = [];
  const riverTelX = getEasternRiverCenterX(-6.0);
  const riverTelClear = getEasternRiverHalfWidth(-6.0) + 3.0;
  for (let tx = 294; tx >= -140; tx -= 26) {
    if (Math.abs(tx - riverTelX) < riverTelClear) continue;
    telegraphPoints.push([tx, -6.0]);
  }
  addTelegraphLine(infraGroup, sharedMats, colliders, telegraphPoints, getTerrainHeight);
  for (const mx of [105, 25, -45, -110]) {
    addRoadMilepost(infraGroup, sharedMats, mx, getTerrainHeight(mx, 5.6), 5.6, { colliders });
  }
  const bridgeX = getEasternRiverCenterX(0);
  addWoodenBench(infraGroup, sharedMats, bridgeX + 17.5, getTerrainHeight(bridgeX + 17.5, 5.8), 5.8, Math.PI, { colliders });
  addTimberStack(infraGroup, sharedMats, bridgeX - 18.0, getTerrainHeight(bridgeX - 18.0, -7.8), -7.8, Math.PI / 2, { colliders });
  scene.add(infraGroup);
  mergeStaticGroupByMaterial(infraGroup);

  features.push({
    id: 'port_merrick',
    x: sPort.x,
    z: sPort.z,
    loadDist: 800,
    cullDist: 920,
    group: portBuilt.group,
    extraGroup: infraGroup,
    built: true
  });

  // 2. Register all remaining settlements for lazy streaming across the 40 km x 25 km frontier
  for (const s of mw.settlements) {
    if (s.id === 'port_merrick') continue;
    features.push({
      id: s.id,
      kind: 'settlement',
      data: s,
      x: s.x,
      z: s.z,
      loadDist: 680,
      cullDist: 820,
      group: null,
      built: false
    });
  }

  // 3. Register all 6 Native American Villages
  for (const ns of mw.nativeSettlements) {
    features.push({
      id: ns.id,
      kind: 'native',
      data: ns,
      x: ns.x,
      z: ns.z,
      loadDist: 680,
      cullDist: 820,
      group: null,
      built: false
    });
  }

  // 4. Register all 10 Exploration Wonders
  for (const lm of mw.landmarks) {
    features.push({
      id: lm.id,
      kind: 'landmark',
      data: lm,
      x: lm.x,
      z: lm.z,
      loadDist: 750,
      cullDist: 920,
      group: null,
      built: false
    });
  }

  // 5. Register all Auto-Detected Road & Railroad Bridges over Frontier Rivers
  for (const br of mw.bridges) {
    features.push({
      id: br.id,
      kind: 'bridge',
      data: br,
      x: br.x,
      z: br.z,
      loadDist: 760,
      cullDist: 940,
      group: null,
      built: false
    });
  }

  function materialize(f) {
    if (f.built) return;
    f.built = true;

    if (f.kind === 'settlement') {
      const s = f.data;
      if (s.tier === 'port_city') {
        const res = buildIndustrialPortCity(scene, lighting, colliders, {
          originX: s.x,
          originZ: s.z,
          coastX: getCoastlineX(s.z),
          name: s.name,
          settlementId: s.id,
          mats: sharedMats,
          walkableSurfaces,
          ladders,
          animatedFlames,
          smokePuffs,
          interactables
        });
        mergeStaticGroupByMaterial(res.group);
        f.group = res.group;
      } else if (s.tier === 'railhead_town') {
        const res = buildRailheadTown(scene, lighting, colliders, {
          originX: s.x,
          originZ: s.z,
          name: s.name,
          settlementId: s.id,
          mats: sharedMats,
          walkableSurfaces,
          ladders,
          animatedFlames,
          smokePuffs,
          interactables
        });
        mergeStaticGroupByMaterial(res.group);
        f.group = res.group;
      } else if (s.tier === 'frontier_settlement') {
        const res = buildWesternSettlement(scene, lighting, colliders, {
          originX: s.x,
          originZ: s.z,
          name: s.name,
          settlementId: s.id,
          mats: sharedMats,
          walkableSurfaces,
          ladders,
          animatedFlames,
          interactables,
          includeBridge: false
        });
        mergeStaticGroupByMaterial(res.group);
        f.group = res.group;
      } else {
        f.group = buildFrontierCamp(scene, lighting, sharedMats, colliders, animatedFlames, s);
      }
    } else if (f.kind === 'native') {
      f.group = buildNativeVillage(scene, lighting, sharedMats, colliders, animatedFlames, f.data);
    } else if (f.kind === 'landmark') {
      f.group = buildLandmarkFeature(scene, lighting, sharedMats, colliders, animatedFlames, f.data);
    } else if (f.kind === 'bridge') {
      f.group = buildOrientedBridge(scene, sharedMats, colliders, walkableSurfaces, f.data);
    }
  }

  function update(playerPos) {
    const px = playerPos.x;
    const pz = playerPos.z;
    for (let i = 0; i < features.length; i++) {
      const f = features[i];
      const dx = px - f.x;
      const dz = pz - f.z;
      const distSq = dx * dx + dz * dz;

      if (!f.built && distSq <= f.loadDist * f.loadDist) {
        materialize(f);
      }
      if (f.built && f.group) {
        const vis = distSq <= f.cullDist * f.cullDist;
        f.group.visible = vis;
        if (f.extraGroup) f.extraGroup.visible = vis;
      }
    }
  }

  function ensureBuiltNear(x, z) {
    update({ x, z });
  }

  return {
    update,
    ensureBuiltNear
  };
}
