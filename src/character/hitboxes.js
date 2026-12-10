import * as THREE from 'three';

/**
 * Anatomical Multi-Zone Hitbox & Wound Severity Definitions
 * Designed for permadeath Frontier combat (AGENTS.md §1 & §3):
 * - Head & Neck hits are mostly fatal (instant lethality or rapid arterial bleed)
 * - Chest Vitals are critical / often fatal
 * - Abdomen & Pelvis are severe (treatable if bandaged quickly)
 * - Limbs (Arms & Legs) are non-fatal but inflict functional penalties (aim sway, limp)
 *
 * Reusable across the Player CharacterRig, future NPCs, and Mounts (HorseRig).
 */

export const HITBOX_ZONES = Object.freeze({
  head: {
    id: 'head',
    label: 'Head (Cranium)',
    severity: 'fatal',
    severityLabel: 'Mostly Fatal',
    damageMultiplier: 4.5,
    lethalityChance: 0.96,
    bleedRate: 14.0,
    effect: 'catastrophic_trauma',
    debugColor: 0xff2b38
  },
  neck: {
    id: 'neck',
    label: 'Neck / Throat',
    severity: 'fatal',
    severityLabel: 'Mostly Fatal',
    damageMultiplier: 3.2,
    lethalityChance: 0.85,
    bleedRate: 18.0,
    effect: 'arterial_bleed',
    debugColor: 0xff4d2e
  },
  chest_vitals: {
    id: 'chest_vitals',
    label: 'Upper Chest (Heart & Lungs)',
    severity: 'critical',
    severityLabel: 'Critical / Often Fatal',
    damageMultiplier: 2.25,
    lethalityChance: 0.65,
    bleedRate: 9.5,
    effect: 'vital_organ_shock',
    debugColor: 0xff8c1a
  },
  abdomen: {
    id: 'abdomen',
    label: 'Abdomen / Gut',
    severity: 'severe',
    severityLabel: 'Severe (Treatable)',
    damageMultiplier: 1.35,
    lethalityChance: 0.18,
    bleedRate: 5.5,
    effect: 'gut_wound',
    debugColor: 0xf2c94c
  },
  pelvis: {
    id: 'pelvis',
    label: 'Pelvis / Hip',
    severity: 'severe',
    severityLabel: 'Severe',
    damageMultiplier: 1.15,
    lethalityChance: 0.10,
    bleedRate: 4.5,
    effect: 'stagger_bleed',
    debugColor: 0xe6b84c
  },
  left_arm: {
    id: 'left_arm',
    label: 'Left Arm',
    severity: 'non_fatal',
    severityLabel: 'Non-Fatal (Aim/Reload Penalty)',
    damageMultiplier: 0.65,
    lethalityChance: 0.0,
    bleedRate: 2.2,
    effect: 'arm_impairment',
    debugColor: 0x4cd97b
  },
  right_arm: {
    id: 'right_arm',
    label: 'Right Arm',
    severity: 'non_fatal',
    severityLabel: 'Non-Fatal (Aim/Draw Penalty)',
    damageMultiplier: 0.68,
    lethalityChance: 0.0,
    bleedRate: 2.2,
    effect: 'weapon_arm_impairment',
    debugColor: 0x4cd97b
  },
  left_leg: {
    id: 'left_leg',
    label: 'Left Leg',
    severity: 'non_fatal',
    severityLabel: 'Non-Fatal (Limp / No Sprint)',
    damageMultiplier: 0.75,
    lethalityChance: 0.0,
    bleedRate: 3.0,
    effect: 'leg_limp',
    debugColor: 0x3eb8e5
  },
  right_leg: {
    id: 'right_leg',
    label: 'Right Leg',
    severity: 'non_fatal',
    severityLabel: 'Non-Fatal (Limp / No Sprint)',
    damageMultiplier: 0.75,
    lethalityChance: 0.0,
    bleedRate: 3.0,
    effect: 'leg_limp',
    debugColor: 0x3eb8e5
  }
});

// Shared material pool for hitbox debug overlays (invisible during normal play -> zero draw calls)
const _debugMatCache = new Map();
const _raycastInvisibleMat = new THREE.MeshBasicMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.0,
  depthWrite: false,
  colorWrite: false
});

function getDebugMaterial(hex) {
  if (!_debugMatCache.has(hex)) {
    _debugMatCache.set(
      hex,
      new THREE.MeshBasicMaterial({
        color: hex,
        wireframe: true,
        transparent: true,
        opacity: 0.72,
        depthTest: true
      })
    );
  }
  return _debugMatCache.get(hex);
}

/**
 * Manages anatomical hitboxes attached directly to live articulated joints of a rig.
 * Keeps raycast collision meshes synced automatically with animations, height & build morphs,
 * with zero render overhead unless debug wireframe overlay is explicitly toggled on.
 */
export class HitboxController {
  constructor(ownerType = 'humanoid') {
    this.ownerType = ownerType;
    this.entries = [];
    this.debugVisible = false;
  }

  clear() {
    for (const entry of this.entries) {
      if (entry.mesh.parent) entry.mesh.parent.remove(entry.mesh);
      if (entry.debugMesh && entry.debugMesh.parent) entry.debugMesh.parent.remove(entry.debugMesh);
      entry.mesh.geometry.dispose();
    }
    this.entries.length = 0;
  }

  /**
   * Attaches a shaped anatomical hitbox directly to a skeletal joint.
   * @param {THREE.Object3D} parentJoint
   * @param {string} zoneId - Key in HITBOX_ZONES
   * @param {object} shape - { type: 'capsule'|'sphere'|'box', radius, length, size, offset, rotation }
   */
  addHitbox(parentJoint, zoneId, shape) {
    const spec = HITBOX_ZONES[zoneId];
    if (!spec || !parentJoint) return null;

    let geo;
    if (shape.type === 'sphere') {
      geo = new THREE.SphereGeometry(shape.radius, 10, 8);
    } else if (shape.type === 'box') {
      const [sx, sy, sz] = shape.size;
      geo = new THREE.BoxGeometry(sx, sy, sz);
    } else {
      // Default capsule matching anatomical limbs & torso
      geo = new THREE.CapsuleGeometry(shape.radius, Math.max(0.01, shape.length), 5, 10);
    }

    // Raycast-only invisible collider mesh (skipped by renderer when debug is off, still raycastable via force-check!)
    const mesh = new THREE.Mesh(geo, _raycastInvisibleMat);
    mesh.name = `Hitbox_${zoneId}`;
    mesh.visible = false; // Zero draw call cost in normal play; raycastHitboxes enables temporarily or checks directly
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (shape.offset) mesh.position.set(shape.offset[0], shape.offset[1], shape.offset[2]);
    if (shape.rotation) mesh.rotation.set(shape.rotation[0], shape.rotation[1], shape.rotation[2]);
    if (shape.scale) mesh.scale.set(shape.scale[0], shape.scale[1], shape.scale[2]);
    mesh.userData.hitbox = {
      ownerType: this.ownerType,
      zone: spec.id,
      spec
    };
    parentJoint.add(mesh);

    // Optional color-coded wireframe overlay sharing exact geometry & transform
    const debugMesh = new THREE.Mesh(geo, getDebugMaterial(spec.debugColor));
    debugMesh.position.copy(mesh.position);
    debugMesh.rotation.copy(mesh.rotation);
    debugMesh.scale.copy(mesh.scale);
    debugMesh.visible = this.debugVisible;
    debugMesh.castShadow = false;
    debugMesh.receiveShadow = false;
    debugMesh.raycast = () => {}; // Never intercept raycasts
    parentJoint.add(debugMesh);

    const entry = { zone: spec.id, spec, mesh, debugMesh };
    this.entries.push(entry);
    return entry;
  }

  setDebugVisible(visible) {
    this.debugVisible = Boolean(visible);
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].debugMesh.visible = this.debugVisible;
    }
  }

  getMeshes() {
    return this.entries.map((e) => e.mesh);
  }

  /**
   * Raycasts against all live articulated hitboxes (even while hidden from rendering).
   * Returns the nearest anatomical hit with full wound/damage metadata, or null.
   */
  raycast(raycaster, baseDamage = 35) {
    if (this.entries.length === 0) return null;
    const meshes = [];
    for (let i = 0; i < this.entries.length; i++) {
      const m = this.entries[i].mesh;
      m.visible = true;
      m.updateWorldMatrix(true, false);
      meshes.push(m);
    }

    const hits = raycaster.intersectObjects(meshes, false);

    for (let i = 0; i < meshes.length; i++) {
      meshes[i].visible = false;
    }

    if (hits.length === 0) return null;
    const hit = hits[0];
    const info = hit.object.userData.hitbox;
    const spec = info.spec;
    return evaluateBallisticImpact(spec, baseDamage, hit.point, hit.distance);
  }

  dispose() {
    this.clear();
  }
}

/**
 * Resolves ballistic trauma outcome for a hit zone.
 * Clean hook ready for Milestone 3 Permadeath & Milestone 5 Firearms.
 */
export function evaluateBallisticImpact(zoneOrId, baseDamage = 35, hitPoint = null, distance = 0) {
  const spec = typeof zoneOrId === 'string' ? HITBOX_ZONES[zoneOrId] : zoneOrId;
  if (!spec) return null;

  const damage = Math.round(baseDamage * spec.damageMultiplier * 10) / 10;
  const fatalRoll = spec.lethalityChance > 0 && Math.random() < spec.lethalityChance;

  return {
    zone: spec.id,
    label: spec.label,
    severity: spec.severity,
    severityLabel: spec.severityLabel,
    damage,
    damageMultiplier: spec.damageMultiplier,
    bleedRate: spec.bleedRate,
    effect: spec.effect,
    isFatal: fatalRoll || damage >= 100,
    point: hitPoint ? hitPoint.clone() : null,
    distance
  };
}
