// Procedural Stylized 3D 1865 Firearm Models (Zero External Assets)
// Builds crisp low-poly Revolver, Lever-Action Carbine Rifle, and Double-Barrel Coach Shotgun
// oriented along -Z (pointing straight ahead for camera viewmodels & easily rotated for 3rd-person hand!).

import * as THREE from 'three';

let _sharedWeaponMats = null;
function getWeaponMats() {
  if (_sharedWeaponMats) return _sharedWeaponMats;
  _sharedWeaponMats = {
    steelDark: new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.42, metalness: 0.78, flatShading: true }),
    steelMid: new THREE.MeshStandardMaterial({ color: 0x4b515c, roughness: 0.38, metalness: 0.72, flatShading: true }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc99a42, roughness: 0.34, metalness: 0.84, flatShading: true }),
    walnut: new THREE.MeshStandardMaterial({ color: 0x5c361e, roughness: 0.82, metalness: 0.05, flatShading: true }),
    walnutDark: new THREE.MeshStandardMaterial({ color: 0x402312, roughness: 0.86, metalness: 0.04, flatShading: true }),
    flashCore: new THREE.MeshBasicMaterial({ color: 0xfff3c4, transparent: true, opacity: 0.95, depthWrite: false }),
    flashOuter: new THREE.MeshBasicMaterial({ color: 0xff8a24, transparent: true, opacity: 0.82, depthWrite: false })
  };
  return _sharedWeaponMats;
}

function addPart(parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = false;
  m.receiveShadow = false;
  parent.add(m);
  return m;
}

function createMuzzleFlashGroup(scale = 1.0) {
  const mats = getWeaponMats();
  const g = new THREE.Group();
  g.visible = false;

  // Star-shaped stylized 3D flash spikes
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.042 * scale, 0), mats.flashCore);
  g.add(core);
  for (let i = 0; i < 4; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.022 * scale, 0.14 * scale, 5), mats.flashOuter);
    spike.rotation.z = (i * Math.PI) / 2 + Math.PI / 4;
    spike.position.set(Math.sin(spike.rotation.z) * 0.05 * scale, Math.cos(spike.rotation.z) * 0.05 * scale, -0.02 * scale);
    g.add(spike);
  }
  const fwd = new THREE.Mesh(new THREE.ConeGeometry(0.028 * scale, 0.19 * scale, 6), mats.flashOuter);
  fwd.rotation.x = -Math.PI / 2;
  fwd.position.set(0, 0, -0.09 * scale);
  g.add(fwd);

  return g;
}

/**
 * 1865 Frontier Single-Action Revolver (barrel points along -Z)
 */
export function buildRevolverMesh() {
  const mats = getWeaponMats();
  const g = new THREE.Group();

  // Walnut pistol grip (angled comfortably back)
  addPart(g, new THREE.BoxGeometry(0.032, 0.105, 0.042), mats.walnut, 0, -0.055, 0.072, 0.34, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.036, 0.018, 0.048), mats.brass, 0, -0.104, 0.090, 0.34, 0, 0);

  // Frame & brass trigger guard
  addPart(g, new THREE.BoxGeometry(0.030, 0.046, 0.125), mats.steelMid, 0, 0.008, 0.005);
  addPart(g, new THREE.BoxGeometry(0.012, 0.026, 0.046), mats.brass, 0, -0.024, 0.018);

  // Fluted 6-shot revolving cylinder
  const cyl = addPart(g, new THREE.CylinderGeometry(0.025, 0.025, 0.058, 12), mats.steelDark, 0, 0.020, -0.008, Math.PI / 2, 0, 0);

  // Octagonal barrel + under-barrel ejector rod
  addPart(g, new THREE.CylinderGeometry(0.011, 0.013, 0.21, 8), mats.steelDark, 0, 0.030, -0.145, Math.PI / 2, 0, 0);
  addPart(g, new THREE.CylinderGeometry(0.006, 0.006, 0.16, 6), mats.steelMid, 0.010, 0.014, -0.12, Math.PI / 2, 0, 0);

  // Hammer spur & front blade sight (aligned cleanly for 1st-person ADS!)
  const hammer = addPart(g, new THREE.BoxGeometry(0.010, 0.026, 0.022), mats.steelMid, 0, 0.042, 0.058, -0.45, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.005, 0.016, 0.016), mats.brass, 0, 0.046, -0.236);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.030, -0.258);
  g.add(muzzle);

  const flash = createMuzzleFlashGroup(0.95);
  muzzle.add(flash);

  return { group: g, muzzle, flash, movingParts: { cylinder: cyl, hammer } };
}

/**
 * 1865 Lever-Action Frontier Carbine Rifle (long octagonal barrel, brass receiver, lever loop)
 */
export function buildRifleMesh() {
  const mats = getWeaponMats();
  const g = new THREE.Group();

  // Carved walnut buttstock & wrist
  addPart(g, new THREE.BoxGeometry(0.040, 0.098, 0.28), mats.walnut, 0, -0.035, 0.22, 0.12, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.043, 0.104, 0.016), mats.brass, 0, -0.050, 0.362, 0.12, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.032, 0.048, 0.11), mats.walnutDark, 0, -0.008, 0.075, 0.16, 0, 0);

  // Iconic brass Henry/Winchester receiver
  addPart(g, new THREE.BoxGeometry(0.038, 0.062, 0.165), mats.brass, 0, 0.014, -0.048);

  // Under-receiver finger-loop lever
  const lever = addPart(g, new THREE.BoxGeometry(0.014, 0.036, 0.115), mats.steelMid, 0, -0.032, -0.005, 0.15, 0, 0);

  // Walnut forend + brass barrel bands
  addPart(g, new THREE.BoxGeometry(0.036, 0.042, 0.28), mats.walnut, 0, 0.008, -0.27);
  addPart(g, new THREE.BoxGeometry(0.040, 0.048, 0.020), mats.brass, 0, 0.012, -0.405);
  addPart(g, new THREE.BoxGeometry(0.038, 0.046, 0.018), mats.brass, 0, 0.014, -0.20);

  // Long octagonal rifle barrel + under-barrel tubular magazine
  addPart(g, new THREE.CylinderGeometry(0.011, 0.013, 0.64, 8), mats.steelDark, 0, 0.034, -0.445, Math.PI / 2, 0, 0);
  addPart(g, new THREE.CylinderGeometry(0.009, 0.009, 0.56, 8), mats.steelMid, 0, 0.013, -0.41, Math.PI / 2, 0, 0);

  // Rear buckhorn sight + crisp front brass bead sight (centered for deep ADS zoom!)
  addPart(g, new THREE.BoxGeometry(0.022, 0.014, 0.012), mats.steelDark, 0, 0.050, -0.18);
  addPart(g, new THREE.BoxGeometry(0.005, 0.018, 0.012), mats.brass, 0, 0.052, -0.745);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.034, -0.775);
  g.add(muzzle);

  const flash = createMuzzleFlashGroup(1.22);
  muzzle.add(flash);

  return { group: g, muzzle, flash, movingParts: { lever } };
}

/**
 * 1865 Double-Barrel Coach Shotgun (twin side-by-side 12-gauge barrels, dual hammers)
 */
export function buildShotgunMesh() {
  const mats = getWeaponMats();
  const g = new THREE.Group();

  // Heavy walnut buttstock & checkered wrist
  addPart(g, new THREE.BoxGeometry(0.046, 0.105, 0.27), mats.walnutDark, 0, -0.038, 0.215, 0.14, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.048, 0.110, 0.018), mats.steelMid, 0, -0.054, 0.352, 0.14, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.038, 0.052, 0.10), mats.walnut, 0, -0.006, 0.068, 0.18, 0, 0);

  // Break-action steel breech receiver + twin external rabbit-ear hammers
  addPart(g, new THREE.BoxGeometry(0.054, 0.058, 0.12), mats.steelMid, 0, 0.014, -0.035);
  addPart(g, new THREE.BoxGeometry(0.010, 0.028, 0.020), mats.steelDark, -0.022, 0.048, 0.005, -0.38, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.010, 0.028, 0.020), mats.steelDark, 0.022, 0.048, 0.005, -0.38, 0, 0);
  addPart(g, new THREE.BoxGeometry(0.016, 0.026, 0.065), mats.brass, 0, -0.024, 0.010);

  // Break-action barrel assembly pivot (tilts downward cleanly during break-action reload!)
  const barrelPivot = new THREE.Group();
  barrelPivot.position.set(0, 0.010, -0.095);
  g.add(barrelPivot);

  // Wide walnut splinter forend
  addPart(barrelPivot, new THREE.BoxGeometry(0.052, 0.036, 0.22), mats.walnut, 0, -0.004, -0.125);

  // Twin side-by-side 12-gauge barrels + center sighting rib + brass bead
  addPart(barrelPivot, new THREE.CylinderGeometry(0.0165, 0.018, 0.50, 10), mats.steelDark, -0.017, 0.022, -0.25, Math.PI / 2, 0, 0);
  addPart(barrelPivot, new THREE.CylinderGeometry(0.0165, 0.018, 0.50, 10), mats.steelDark, 0.017, 0.022, -0.25, Math.PI / 2, 0, 0);
  addPart(barrelPivot, new THREE.BoxGeometry(0.012, 0.009, 0.49), mats.steelMid, 0, 0.037, -0.245);
  addPart(barrelPivot, new THREE.SphereGeometry(0.006, 8, 6), mats.brass, 0, 0.045, -0.488);

  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0.024, -0.515);
  barrelPivot.add(muzzle);

  const flash = createMuzzleFlashGroup(1.55);
  muzzle.add(flash);

  return { group: g, muzzle, flash, movingParts: { barrelPivot } };
}

export function buildWeaponMesh(weaponId) {
  if (weaponId === 'carbine_rifle') return buildRifleMesh();
  if (weaponId === 'coach_shotgun') return buildShotgunMesh();
  return buildRevolverMesh();
}
