// Stylized 3D Physical Carry Gear Renderer (Zero External Assets)
// - Same 1865 Canvas & Leather Trail Pack rendered on Player's Back (max 1) OR Horse's Saddle Flanks (max 2)
// - Right-Hip Leather Holster with visibly stowed Revolver
// - Diagonal Leather Shoulder Sling across Player's Back with visibly slung Carbine Rifle or Coach Shotgun
// - Horse Leather Saddle Scabbard under right fender with visibly stowed Carbine Rifle or Coach Shotgun

import * as THREE from 'three';
import { buildRevolverMesh, buildRifleMesh, buildShotgunMesh } from './weaponModels.js';

let _gearMats = null;
function getGearMats() {
  if (_gearMats) return _gearMats;
  _gearMats = {
    canvas: new THREE.MeshStandardMaterial({ color: 0xa68e68, roughness: 0.92, flatShading: true }),
    canvasDark: new THREE.MeshStandardMaterial({ color: 0x87704e, roughness: 0.94, flatShading: true }),
    leather: new THREE.MeshStandardMaterial({ color: 0x5c361c, roughness: 0.82, flatShading: true }),
    leatherDark: new THREE.MeshStandardMaterial({ color: 0x3b2111, roughness: 0.86, flatShading: true }),
    blanket: new THREE.MeshStandardMaterial({ color: 0x8c3c2b, roughness: 0.94, flatShading: true }),
    blanketStripe: new THREE.MeshStandardMaterial({ color: 0xd9b372, roughness: 0.92, flatShading: true }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc99a42, roughness: 0.35, metalness: 0.82, flatShading: true }),
    tin: new THREE.MeshStandardMaterial({ color: 0x8a9199, roughness: 0.42, metalness: 0.65, flatShading: true })
  };
  return _gearMats;
}

function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Reusable 1865 Canvas & Leather Trail Pack with rolled wool bedroll, leather buckle straps & tin cup.
 * Identical pack model used both on the player's back AND strapped onto the horse's saddle flanks!
 */
export function buildTrailPackMesh(scale = 1.0) {
  const mats = getGearMats();
  const g = new THREE.Group();
  g.scale.setScalar(scale);

  // Main canvas haversack body
  addBox(g, 0.30, 0.36, 0.16, mats.canvas, 0, 0, 0);
  // Side pocket pouches
  addBox(g, 0.055, 0.20, 0.12, mats.canvasDark, -0.165, -0.04, 0.005);
  addBox(g, 0.055, 0.20, 0.12, mats.canvasDark, 0.165, -0.04, 0.005);

  // Top leather rain flap + twin leather cinch straps + brass buckles
  addBox(g, 0.315, 0.10, 0.175, mats.leather, 0, 0.145, -0.004, 0.08, 0, 0);
  for (const sx of [-0.085, 0.085]) {
    addBox(g, 0.032, 0.35, 0.178, mats.leatherDark, sx, 0.005, 0);
    addBox(g, 0.042, 0.042, 0.025, mats.brass, sx, -0.03, -0.092);
  }

  // Rolled wool bedroll strapped across the top
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.35, 10), mats.blanket);
  roll.rotation.z = Math.PI / 2;
  roll.position.set(0, 0.245, 0.01);
  roll.castShadow = true;
  g.add(roll);
  for (const bx of [-0.11, 0.11]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.072, 0.028, 10), mats.blanketStripe);
    band.rotation.z = Math.PI / 2;
    band.position.set(bx, 0.245, 0.01);
    g.add(band);
  }

  // Hanging tin camp mug on the lower-right corner
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.072, 8), mats.tin);
  cup.position.set(0.11, -0.14, -0.10);
  cup.rotation.x = 0.22;
  g.add(cup);

  return g;
}

/**
 * Hip Tooled Leather Gun Holster with nested stowed Revolver.
 * Note on CharacterRig local axes (+Z forward, +Y up):
 * - Anatomical RIGHT hip is at -X (side = 'right')
 * - Anatomical LEFT hip is at +X (side = 'left')
 */
export function buildHipHolsterGroup(side = 'right') {
  const mats = getGearMats();
  const g = new THREE.Group();
  const dir = side === 'left' ? 1 : -1;

  // Hip belt loop & contoured leather holster pouch
  addBox(g, 0.045, 0.08, 0.09, mats.leatherDark, 0, 0.05, 0);
  const pouch = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.030, 0.21, 8), mats.leather);
  pouch.position.set(dir * 0.015, -0.07, 0.01);
  pouch.rotation.x = 0.16;
  pouch.rotation.z = -dir * 0.08;
  pouch.castShadow = true;
  g.add(pouch);
  // Brass rivet stud on outer face
  addBox(g, 0.02, 0.02, 0.02, mats.brass, dir * 0.055, -0.01, 0.015);

  // Stowed Revolver nested inside holster (barrel pointing down, walnut grip angled back for natural draw!)
  const rev = buildRevolverMesh();
  rev.group.position.set(dir * 0.018, 0.01, 0.015);
  rev.group.rotation.set(-Math.PI * 0.44, Math.PI, dir * 0.06);
  rev.group.scale.setScalar(0.96);
  rev.group.visible = false;
  g.add(rev.group);

  return { group: g, revolverMesh: rev.group };
}

/**
 * Diagonal Leather Shoulder Sling across the player's back with nested slung Rifle or Shotgun.
 */
export function buildShoulderSlingGroup() {
  const mats = getGearMats();
  const g = new THREE.Group();

  // Diagonal leather chest/back sling strap
  const strap = addBox(g, 0.045, 0.48, 0.24, mats.leatherDark, 0, 0.02, 0, 0, 0, 0.56);
  strap.material = mats.leather;
  // Brass sling buckle on front chest
  addBox(g, 0.055, 0.045, 0.02, mats.brass, -0.06, 0.06, 0.125, 0, 0, 0.56);

  // Back mount pivot for slung longarms (offset outward when wearing a Trail Pack!)
  const weaponPivot = new THREE.Group();
  weaponPivot.position.set(0.02, 0.02, -0.175);
  // Diagonal across back: barrel pointing down-left, stock rising over right shoulder
  weaponPivot.rotation.set(Math.PI * 0.5, 0.06, -0.62);
  g.add(weaponPivot);

  const rifle = buildRifleMesh();
  rifle.group.visible = false;
  rifle.group.scale.setScalar(0.95);
  weaponPivot.add(rifle.group);

  const shotgun = buildShotgunMesh();
  shotgun.group.visible = false;
  shotgun.group.scale.setScalar(0.95);
  weaponPivot.add(shotgun.group);

  return { group: g, weaponPivot, rifleMesh: rifle.group, shotgunMesh: shotgun.group };
}

/**
 * Horse Leather Saddle Scabbard strapped under the right saddle fender with visible stowed longarm.
 */
function buildSaddleScabbardGroup() {
  const mats = getGearMats();
  const g = new THREE.Group();

  // Long tapered stiff leather rifle boot
  const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.036, 0.62, 8), mats.leather);
  boot.rotation.x = Math.PI * 0.5;
  boot.castShadow = true;
  g.add(boot);

  // Twin leather saddle-rigging straps & brass rings
  for (const bz of [-0.14, 0.14]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.032, 8), mats.leatherDark);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.z = bz;
    g.add(ring);
    addBox(g, 0.02, 0.028, 0.028, mats.brass, 0.055, 0.01, bz);
  }

  // Nested Carbine Rifle & Coach Shotgun (barrel inside boot, walnut buttstock sticking out behind!)
  const rifle = buildRifleMesh();
  rifle.group.position.set(0, 0.01, -0.18);
  rifle.group.rotation.set(0, Math.PI, 0);
  rifle.group.scale.setScalar(0.94);
  rifle.group.visible = false;
  g.add(rifle.group);

  const shotgun = buildShotgunMesh();
  shotgun.group.position.set(0, 0.01, -0.16);
  shotgun.group.rotation.set(0, Math.PI, 0);
  shotgun.group.scale.setScalar(0.94);
  shotgun.group.visible = false;
  g.add(shotgun.group);

  return { group: g, rifleMesh: rifle.group, shotgunMesh: shotgun.group };
}

/**
 * Mounts and live-syncs all physical 3D carry gear on both Player CharacterRig & HorseRig.
 */
export function createPhysicalGearRenderer({ characterRig, horseRig, survivalState }) {
  // 1. Player's Back Trail Pack + Shoulder Sling (attached to chest joint)
  const playerPack = buildTrailPackMesh(1.0);
  playerPack.position.set(0, 0.25, -0.175);
  playerPack.visible = false;

  const shoulderSling = buildShoulderSlingGroup();
  shoulderSling.group.position.set(0, 0.24, 0);
  shoulderSling.group.visible = false;

  // Shoulder straps for the player's Trail Pack
  const packStraps = new THREE.Group();
  const mats = getGearMats();
  for (const sx of [-0.115, 0.115]) {
    addBox(packStraps, 0.036, 0.36, 0.22, mats.leather, sx, 0.26, -0.01);
  }
  packStraps.visible = false;

  if (characterRig?.joints?.chest) {
    characterRig.joints.chest.add(playerPack, packStraps, shoulderSling.group);
  }

  // 2. Player's Right-Hip (-X) & Left-Hip (+X) Leather Holsters (supports Right, Left, or Dual Holsters!)
  const rightHipHolster = buildHipHolsterGroup('right');
  rightHipHolster.group.position.set(-0.185, -0.02, 0.01);
  rightHipHolster.group.visible = false;

  const leftHipHolster = buildHipHolsterGroup('left');
  leftHipHolster.group.position.set(0.185, -0.02, 0.01);
  leftHipHolster.group.visible = false;

  if (characterRig?.joints?.pelvis) {
    characterRig.joints.pelvis.add(rightHipHolster.group, leftHipHolster.group);
  }

  // 3. Horse's Left & Right Saddle Trail Packs (same physical pack mesh!) + Right Saddle Scabbard
  const horsePackLeft = buildTrailPackMesh(0.94);
  horsePackLeft.position.set(-0.33, 0.11, -0.25);
  horsePackLeft.rotation.set(0, -Math.PI * 0.5, 0.14);
  horsePackLeft.visible = false;

  const horsePackRight = buildTrailPackMesh(0.94);
  horsePackRight.position.set(0.33, 0.11, -0.25);
  horsePackRight.rotation.set(0, Math.PI * 0.5, -0.14);
  horsePackRight.visible = false;

  const horseScabbard = buildSaddleScabbardGroup();
  horseScabbard.group.position.set(0.31, 0.13, 0.05);
  horseScabbard.group.rotation.set(0.42, 0.08, -0.12);
  horseScabbard.group.visible = false;

  if (horseRig?.joints?.barrel) {
    horseRig.joints.barrel.add(horsePackLeft, horsePackRight, horseScabbard.group);
  }

  function sync(drawState = null) {
    if (!survivalState) return;
    const hideOnPlayerFP = Boolean(characterRig?._firstPersonHidden);
    // Keep weapon rendered in its holster/sling/scabbard while the hand is reaching for it (first ~45% of draw!)
    const stillInGear = Boolean(drawState && drawState.active && !drawState.isHolstering && !drawState.weaponInHand);
    const drawnFromHolsterR = stillInGear && drawState.weaponId === 'revolver_colt' && (drawState.source === 'holster' || drawState.hand === 'dual' || drawState.hand === 'right');
    const drawnFromHolsterL = stillInGear && drawState.weaponId === 'revolver_colt' && (drawState.source === 'left_holster' || drawState.hand === 'dual' || drawState.hand === 'left');
    const drawnFromSling = stillInGear && drawState.source === 'sling';
    const drawnFromScabbard = stillInGear && drawState.source === 'scabbard';

    // Player's worn Trail Pack
    const showPlayerPack = !hideOnPlayerFP && survivalState.playerPacks >= 1;
    playerPack.visible = showPlayerPack;
    packStraps.visible = showPlayerPack;

    // Player's Right-Hip & Left-Hip Holsters + stowed Revolvers
    const showRightHolster = !hideOnPlayerFP && Boolean(survivalState.hasRightHolster);
    const showLeftHolster = !hideOnPlayerFP && Boolean(survivalState.hasLeftHolster);
    rightHipHolster.group.visible = showRightHolster;
    rightHipHolster.revolverMesh.visible = showRightHolster && (survivalState.holsterWeapon === 'revolver_colt' || drawnFromHolsterR);
    leftHipHolster.group.visible = showLeftHolster;
    leftHipHolster.revolverMesh.visible = showLeftHolster && (survivalState.leftHolsterWeapon === 'revolver_colt' || drawnFromHolsterL);

    // Player's Diagonal Shoulder Sling + stowed Rifle / Shotgun (offset cleanly behind Trail Pack if wearing both!)
    shoulderSling.group.visible = !hideOnPlayerFP && survivalState.hasSling;
    shoulderSling.weaponPivot.position.z = survivalState.playerPacks >= 1 ? -0.285 : -0.165;
    shoulderSling.rifleMesh.visible = !hideOnPlayerFP && (survivalState.slingWeapon === 'carbine_rifle' || (drawnFromSling && drawState.weaponId === 'carbine_rifle'));
    shoulderSling.shotgunMesh.visible = !hideOnPlayerFP && (survivalState.slingWeapon === 'coach_shotgun' || (drawnFromSling && drawState.weaponId === 'coach_shotgun'));

    // Horse's Left & Right Saddle Trail Packs (same physical pack!)
    horsePackLeft.visible = survivalState.horsePacks >= 1;
    horsePackRight.visible = survivalState.horsePacks >= 2;

    // Horse's Leather Saddle Scabbard + stowed Rifle / Shotgun
    horseScabbard.group.visible = survivalState.hasScabbard;
    horseScabbard.rifleMesh.visible = survivalState.scabbardWeapon === 'carbine_rifle' || (drawnFromScabbard && drawState.weaponId === 'carbine_rifle');
    horseScabbard.shotgunMesh.visible = survivalState.scabbardWeapon === 'coach_shotgun' || (drawnFromScabbard && drawState.weaponId === 'coach_shotgun');
  }

  survivalState.onChange(() => sync());
  sync();

  return { sync };
}
