// 3D Wetness Visual Feedback (Zero-GC Pooled Falling Droplets + Drying Ground Puddles)
// Emits droplets strictly from the height of whichever body zones are wet (feet / legs / torso)
// and pools subtle dark wet puddles on dry ground beneath dripping boots & clothes!

import * as THREE from 'three';
import { getTerrainHeight } from '../world/terrain.js';

export function createWetnessFX(scene) {
  const root = new THREE.Group();
  root.name = 'PlayerWetnessFX';
  scene.add(root);

  // 1. Pooled Falling Water Droplets (18 max)
  const dropGeo = new THREE.SphereGeometry(0.016, 5, 4);
  dropGeo.scale(0.75, 1.85, 0.75);
  const dropMat = new THREE.MeshBasicMaterial({
    color: 0xd4eeff,
    transparent: true,
    opacity: 0.72,
    depthWrite: false
  });
  const drops = [];
  for (let i = 0; i < 18; i++) {
    const mesh = new THREE.Mesh(dropGeo, dropMat);
    mesh.visible = false;
    root.add(mesh);
    drops.push({
      mesh,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      floorY: 0
    });
  }

  // 2. Pooled Ground Drip Puddles (6 max — slowly expand while standing & dripping, evaporate over ~10s)
  const puddleGeo = new THREE.CircleGeometry(0.45, 14);
  puddleGeo.rotateX(-Math.PI * 0.5);
  const puddles = [];
  for (let i = 0; i < 6; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x1a2630,
      roughness: 0.14,
      metalness: 0.18,
      transparent: true,
      opacity: 0,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(puddleGeo, mat);
    mesh.visible = false;
    root.add(mesh);
    puddles.push({
      mesh,
      mat,
      active: false,
      x: 0,
      y: 0,
      z: 0,
      scale: 0.15,
      targetScale: 0.25,
      age: 0,
      maxAge: 9.0
    });
  }

  let emitAccum = 0;
  let puddleAccum = 0;
  let nextPuddleIdx = 0;

  function spawnDrop(px, baseY, pz, charH, zones) {
    // Pick a free droplet slot
    let slot = null;
    for (let i = 0; i < drops.length; i++) {
      if (!drops[i].active) { slot = drops[i]; break; }
    }
    if (!slot) return;

    // Pick height strictly from a zone that is actually wet!
    const candidates = [];
    if (zones.torso >= 18) candidates.push({ minY: 0.52, maxY: 0.80, rad: 0.26, weight: zones.torso });
    if (zones.legs >= 18) candidates.push({ minY: 0.20, maxY: 0.52, rad: 0.20, weight: zones.legs });
    if (zones.feet >= 18) candidates.push({ minY: 0.04, maxY: 0.20, rad: 0.17, weight: zones.feet });
    if (candidates.length === 0) return;

    let totalW = 0;
    for (let i = 0; i < candidates.length; i++) totalW += candidates[i].weight;
    let r = Math.random() * totalW;
    let pick = candidates[0];
    for (let i = 0; i < candidates.length; i++) {
      r -= candidates[i].weight;
      if (r <= 0) { pick = candidates[i]; break; }
    }

    const ang = Math.random() * Math.PI * 2;
    const rad = pick.rad * (0.65 + Math.random() * 0.5);
    const hFrac = pick.minY + Math.random() * (pick.maxY - pick.minY);
    slot.x = px + Math.cos(ang) * rad;
    slot.y = baseY + charH * hFrac;
    slot.z = pz + Math.sin(ang) * rad;
    slot.vx = Math.cos(ang) * (0.12 + Math.random() * 0.14);
    slot.vy = -0.25 - Math.random() * 0.35;
    slot.vz = Math.sin(ang) * (0.12 + Math.random() * 0.14);
    slot.floorY = baseY + 0.02;
    slot.active = true;
    slot.mesh.position.set(slot.x, slot.y, slot.z);
    slot.mesh.visible = true;
  }

  function depositPuddle(px, baseY, pz, maxWetFrac) {
    // If already standing right on an active puddle, grow & refresh it instead of spawning a duplicate!
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      if (Math.hypot(p.x - px, p.z - pz) < 0.42) {
        p.age = Math.max(0, p.age - 1.8);
        p.targetScale = Math.min(1.25, p.targetScale + 0.10 * maxWetFrac);
        return;
      }
    }
    const p = puddles[nextPuddleIdx];
    nextPuddleIdx = (nextPuddleIdx + 1) % puddles.length;
    p.active = true;
    p.x = px + (Math.random() - 0.5) * 0.18;
    p.z = pz + (Math.random() - 0.5) * 0.18;
    p.y = baseY + 0.025;
    p.scale = 0.22;
    p.targetScale = 0.36 + maxWetFrac * 0.42;
    p.age = 0;
    p.maxAge = 7.5 + maxWetFrac * 5.0;
    p.mesh.position.set(p.x, p.y, p.z);
    p.mesh.scale.setScalar(p.scale);
    p.mesh.visible = true;
  }

  function update(dt, { controller, survivalState, characterRig }) {
    if (!controller || !survivalState) return;
    const zones = survivalState.wetnessZones || { feet: 0, legs: 0, torso: 0 };
    const maxWet = Math.max(zones.feet, zones.legs, zones.torso);
    const inWater = (survivalState.lastTelemetry?.waterDepth || 0) > 0.12;
    const isPortrait = controller.isInPortraitMode();

    // Update active falling droplets
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (!d.active) continue;
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.z += d.vz * dt;
      if (d.y <= d.floorY) {
        d.active = false;
        d.mesh.visible = false;
      } else {
        d.mesh.position.set(d.x, d.y, d.z);
      }
    }

    // Update drying ground puddles
    for (let i = 0; i < puddles.length; i++) {
      const p = puddles[i];
      if (!p.active) continue;
      p.age += dt;
      p.scale = THREE.MathUtils.lerp(p.scale, p.targetScale, Math.min(1, dt * 2.2));
      p.mesh.scale.setScalar(p.scale);
      const fadeIn = Math.min(1, p.age / 0.45);
      const fadeOut = Math.max(0, 1 - Math.max(0, p.age - (p.maxAge - 3.0)) / 3.0);
      p.mat.opacity = 0.42 * fadeIn * fadeOut;
      if (p.age >= p.maxAge) {
        p.active = false;
        p.mesh.visible = false;
      }
    }

    // Emit new droplets & ground puddles when wet and out of deep water
    if (!isPortrait && !survivalState.isDead && maxWet >= 18) {
      const charH = characterRig?.traits?.height || 1.75;
      const basePos = characterRig ? characterRig.group.position : controller.position;
      const baseY = characterRig ? basePos.y : (controller.position.y - controller.eyeHeight);
      const wetFrac = maxWet / 100;

      // Droplet rate scales with wetness (3 to 14 drops/sec)
      emitAccum += dt * (2.5 + wetFrac * 11.5);
      while (emitAccum >= 1.0) {
        emitAccum -= 1.0;
        spawnDrop(basePos.x, baseY, basePos.z, charH, zones);
      }

      // Pool water on dry ground beneath dripping boots/clothes (not while standing in water or mounted!)
      if (!inWater && !controller.isMounted && !controller.activeWagon && controller.grounded) {
        puddleAccum += dt;
        if (puddleAccum >= 0.75) {
          puddleAccum = 0;
          const gy = controller._getBridgeSurfaceHeight?.(basePos.x, basePos.z) ?? getTerrainHeight(basePos.x, basePos.z);
          depositPuddle(basePos.x, Math.max(baseY, gy), basePos.z, wetFrac);
        }
      }
    }
  }

  return { update };
}
