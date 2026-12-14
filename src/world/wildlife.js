// Stylized Atmospheric Frontier Wildlife System (60 FPS Pooled, Zero-GC Update)
// - Carcass-Age Spiraling Turkey Vultures (appear & descend over dead NPCs, buffalo & cattle as carcasses age!)
// - Biome Sky Raptors (Plains/Mesa Hawks & Port Merrick Coastal Gulls)
// - Gunshot & Gallop-Scattering Songbird Flocks (visual danger telegraphs across treelines!)
// - Huntable Small Game: Prairie Jackrabbits & River/Lake Ducks (drops Raw Small Game for campfire roasting!)

import * as THREE from 'three';
import { getMacroWorld } from './macroWorld.js';
import { getTerrainHeight } from './terrain.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

// Shared lightweight geometries & materials
let _shared = null;
function getSharedAssets() {
  if (_shared) return _shared;
  _shared = {
    bodyGeo: new THREE.ConeGeometry(0.14, 0.55, 6),
    headGeo: new THREE.SphereGeometry(0.09, 6, 5),
    wingGeo: new THREE.BoxGeometry(0.46, 0.025, 0.22),
    tailGeo: new THREE.BoxGeometry(0.18, 0.02, 0.22),
    rabbitBodyGeo: new THREE.SphereGeometry(0.20, 8, 6),
    rabbitHeadGeo: new THREE.SphereGeometry(0.11, 7, 5),
    rabbitEarGeo: new THREE.BoxGeometry(0.04, 0.22, 0.05),
    rabbitTailGeo: new THREE.SphereGeometry(0.075, 6, 5),
    mats: {
      vultureBody: new THREE.MeshStandardMaterial({ color: 0x26211e, roughness: 0.88 }),
      vultureHead: new THREE.MeshStandardMaterial({ color: 0x9b3932, roughness: 0.78 }),
      vultureWing: new THREE.MeshStandardMaterial({ color: 0x332d29, roughness: 0.86 }),
      hawkBody: new THREE.MeshStandardMaterial({ color: 0x6b472b, roughness: 0.84 }),
      hawkWing: new THREE.MeshStandardMaterial({ color: 0x875c39, roughness: 0.84 }),
      gullBody: new THREE.MeshStandardMaterial({ color: 0xf0eee8, roughness: 0.75 }),
      gullWing: new THREE.MeshStandardMaterial({ color: 0xd6dce2, roughness: 0.78 }),
      songBody: new THREE.MeshStandardMaterial({ color: 0x7c5a3c, roughness: 0.82 }),
      songWing: new THREE.MeshStandardMaterial({ color: 0x4f687a, roughness: 0.82 }),
      duckBody: new THREE.MeshStandardMaterial({ color: 0x6c523b, roughness: 0.82 }),
      duckHead: new THREE.MeshStandardMaterial({ color: 0x245a3d, roughness: 0.65 }),
      duckWing: new THREE.MeshStandardMaterial({ color: 0x564332, roughness: 0.84 }),
      duckBill: new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.72 }),
      rabbitFur: new THREE.MeshStandardMaterial({ color: 0x9e876b, roughness: 0.92 }),
      rabbitEarTip: new THREE.MeshStandardMaterial({ color: 0x3a3028, roughness: 0.92 }),
      rabbitTail: new THREE.MeshStandardMaterial({ color: 0xf2ece0, roughness: 0.9 })
    }
  };
  _shared.bodyGeo.rotateX(Math.PI * 0.5);
  return _shared;
}

function createBirdMesh(species) {
  const a = getSharedAssets();
  const g = new THREE.Group();

  let bodyMat = a.mats.hawkBody;
  let headMat = a.mats.hawkBody;
  let wingMat = a.mats.hawkWing;
  let scale = 1.0;

  if (species === 'vulture') {
    bodyMat = a.mats.vultureBody;
    headMat = a.mats.vultureHead;
    wingMat = a.mats.vultureWing;
    scale = 1.55;
  } else if (species === 'hawk') {
    scale = 1.25;
  } else if (species === 'gull') {
    bodyMat = a.mats.gullBody;
    headMat = a.mats.gullBody;
    wingMat = a.mats.gullWing;
    scale = 0.98;
  } else if (species === 'songbird') {
    bodyMat = a.mats.songBody;
    headMat = a.mats.songWing;
    wingMat = a.mats.songWing;
    scale = 0.42;
  } else if (species === 'duck') {
    bodyMat = a.mats.duckBody;
    headMat = a.mats.duckHead;
    wingMat = a.mats.duckWing;
    scale = 0.78;
  }

  const body = new THREE.Mesh(a.bodyGeo, bodyMat);
  g.add(body);

  const head = new THREE.Mesh(a.headGeo, headMat);
  head.position.set(0, species === 'duck' ? 0.14 : 0.04, 0.28);
  g.add(head);

  if (species === 'duck') {
    const bill = new THREE.Mesh(a.tailGeo, a.mats.duckBill);
    bill.scale.set(0.38, 1.2, 0.52);
    bill.position.set(0, 0.12, 0.39);
    g.add(bill);
  }

  const tail = new THREE.Mesh(a.tailGeo, wingMat);
  tail.position.set(0, 0.01, -0.32);
  g.add(tail);

  const leftWing = new THREE.Group();
  leftWing.position.set(-0.08, 0.03, 0.02);
  const lwMesh = new THREE.Mesh(a.wingGeo, wingMat);
  lwMesh.position.set(-0.23, 0, 0);
  leftWing.add(lwMesh);
  g.add(leftWing);

  const rightWing = new THREE.Group();
  rightWing.position.set(0.08, 0.03, 0.02);
  const rwMesh = new THREE.Mesh(a.wingGeo, wingMat);
  rwMesh.position.set(0.23, 0, 0);
  rightWing.add(rwMesh);
  g.add(rightWing);

  g.scale.setScalar(scale);
  return { group: g, leftWing, rightWing };
}

function createRabbitMesh() {
  const a = getSharedAssets();
  const g = new THREE.Group();

  const body = new THREE.Mesh(a.rabbitBodyGeo, a.mats.rabbitFur);
  body.scale.set(0.85, 0.82, 1.32);
  body.position.set(0, 0.18, 0);
  body.castShadow = true;
  g.add(body);

  const head = new THREE.Mesh(a.rabbitHeadGeo, a.mats.rabbitFur);
  head.position.set(0, 0.30, 0.22);
  g.add(head);

  for (const sx of [-0.048, 0.048]) {
    const ear = new THREE.Mesh(a.rabbitEarGeo, a.mats.rabbitFur);
    ear.position.set(sx, 0.45, 0.18);
    ear.rotation.x = -0.18;
    ear.rotation.z = sx > 0 ? -0.14 : 0.14;
    g.add(ear);
    const tip = new THREE.Mesh(a.rabbitEarGeo, a.mats.rabbitEarTip);
    tip.scale.set(0.9, 0.32, 0.9);
    tip.position.set(sx * 1.12, 0.56, 0.15);
    tip.rotation.copy(ear.rotation);
    g.add(tip);
  }

  const tail = new THREE.Mesh(a.rabbitTailGeo, a.mats.rabbitTail);
  tail.position.set(0, 0.19, -0.26);
  g.add(tail);

  return { group: g };
}

export function createWildlifeSystem({ scene, getCarcasses = null, onToast = null }) {
  const root = new THREE.Group();
  root.name = 'FrontierWildlife';
  scene.add(root);

  const mw = getMacroWorld();

  // 1. Pooled Carcass Vultures (10 max)
  const vultures = [];
  for (let i = 0; i < 10; i++) {
    const rig = createBirdMesh('vulture');
    rig.group.visible = false;
    root.add(rig.group);
    vultures.push({
      rig,
      active: false,
      carcassId: null,
      cx: 0,
      cy: 0,
      cz: 0,
      angle: Math.random() * Math.PI * 2,
      radius: 11 + Math.random() * 6,
      altOffset: 16 + Math.random() * 8,
      angSpeed: (0.42 + Math.random() * 0.24) * (i % 2 === 0 ? 1 : -1),
      flapPhase: Math.random() * Math.PI * 2,
      spookLift: 0
    });
  }

  // 2. Pooled Sky Raptors & Coastal Gulls (8 max)
  const skyBirds = [];
  for (let i = 0; i < 8; i++) {
    const isGull = i < 3;
    const rig = createBirdMesh(isGull ? 'gull' : 'hawk');
    rig.group.visible = false;
    root.add(rig.group);
    skyBirds.push({
      rig,
      isGull,
      x: 0,
      y: 35,
      z: 0,
      cx: 0,
      cz: 0,
      angle: Math.random() * Math.PI * 2,
      radius: 26 + Math.random() * 38,
      alt: (isGull ? 15 : 28) + Math.random() * 22,
      speed: 0.22 + Math.random() * 0.18,
      flapPhase: Math.random() * Math.PI * 2,
      seeded: false
    });
  }

  // 3. Pooled Tree & Meadow Songbirds (14 max — scatter dramatically on gunshots & gallops!)
  const songbirds = [];
  for (let i = 0; i < 14; i++) {
    const rig = createBirdMesh('songbird');
    rig.group.visible = false;
    root.add(rig.group);
    songbirds.push({
      rig,
      x: 0,
      y: 6,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      state: 'flit', // 'flit' | 'perch' | 'scatter'
      timer: 1 + Math.random() * 3,
      flapPhase: Math.random() * Math.PI * 2,
      seeded: false
    });
  }

  // 4. Pooled Huntable Small Game (7 Jackrabbits + 5 River/Lake Ducks)
  const smallGame = [];
  let nextSmallId = 1;
  for (let i = 0; i < 7; i++) {
    const rig = createRabbitMesh();
    rig.group.visible = false;
    root.add(rig.group);
    smallGame.push({
      id: nextSmallId++,
      kind: 'rabbit',
      label: 'Prairie Jackrabbit',
      rig,
      active: false,
      dead: false,
      harvested: false,
      deathTime: 0,
      x: 0,
      y: 0,
      z: 0,
      yaw: Math.random() * Math.PI * 2,
      speed: 0,
      hopPhase: Math.random() * Math.PI * 2,
      state: 'graze', // 'graze' | 'hop' | 'flee' | 'dead'
      timer: 1 + Math.random() * 3
    });
  }
  for (let i = 0; i < 5; i++) {
    const rig = createBirdMesh('duck');
    rig.group.visible = false;
    root.add(rig.group);
    smallGame.push({
      id: nextSmallId++,
      kind: 'duck',
      label: 'River Mallard Duck',
      rig,
      active: false,
      dead: false,
      harvested: false,
      deathTime: 0,
      x: 0,
      y: 0,
      z: 0,
      waterY: 0,
      yaw: Math.random() * Math.PI * 2,
      speed: 0,
      flapPhase: Math.random() * Math.PI * 2,
      state: 'paddle', // 'paddle' | 'fly_flee' | 'dead'
      timer: 2 + Math.random() * 4,
      alt: 0
    });
  }

  const _carcassBuf = [];
  let carcassScanAccum = 0.8;

  function respawnSmallGameEntity(ent, playerPos) {
    ent.dead = false;
    ent.harvested = false;
    ent.deathTime = 0;
    ent.alt = 0;
    ent.rig.group.rotation.set(0, 0, 0);

    if (ent.kind === 'rabbit') {
      for (let tries = 0; tries < 6; tries++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 24 + Math.random() * 38;
        const rx = playerPos.x + Math.cos(ang) * dist;
        const rz = playerPos.z + Math.sin(ang) * dist;
        if (rx >= mw.getCoastlineX(rz) - 6) continue;
        const riv = mw.queryRiver(rx, rz);
        if (riv && riv.dist < riv.halfWidth + 3) continue;
        const lake = mw.queryLake(rx, rz);
        if (lake && lake.normDist < 1.05) continue;
        const plat = mw.querySettlementPlateau?.(rx, rz);
        if (plat && plat.inside) continue;

        ent.x = rx;
        ent.z = rz;
        ent.y = getTerrainHeight(rx, rz);
        ent.yaw = Math.random() * Math.PI * 2;
        ent.state = 'graze';
        ent.timer = 1.5 + Math.random() * 3.5;
        ent.active = true;
        ent.rig.group.visible = true;
        return;
      }
      ent.active = false;
      ent.rig.group.visible = false;
    } else {
      // River/Lake Duck — find nearby water surface!
      for (let tries = 0; tries < 8; tries++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = 16 + Math.random() * 46;
        const dx = playerPos.x + Math.cos(ang) * dist;
        const dz = playerPos.z + Math.sin(ang) * dist;
        const riv = mw.queryRiver(dx, dz);
        if (riv && riv.dist < riv.halfWidth * 0.72) {
          ent.x = dx;
          ent.z = dz;
          ent.waterY = riv.waterY;
          ent.y = riv.waterY + 0.08;
          ent.yaw = Math.random() * Math.PI * 2;
          ent.state = 'paddle';
          ent.timer = 2 + Math.random() * 4;
          ent.active = true;
          ent.rig.group.visible = true;
          return;
        }
        const lake = mw.queryLake(dx, dz);
        if (lake && lake.normDist < 0.85) {
          ent.x = dx;
          ent.z = dz;
          ent.waterY = lake.lake.waterY;
          ent.y = lake.lake.waterY + 0.08;
          ent.yaw = Math.random() * Math.PI * 2;
          ent.state = 'paddle';
          ent.timer = 2 + Math.random() * 4;
          ent.active = true;
          ent.rig.group.visible = true;
          return;
        }
      }
      ent.active = false;
      ent.rig.group.visible = false;
    }
  }

  function notifyGunshot(originPos) {
    if (!originPos) return;
    // Scatter nearby songbirds dramatically upward (danger telegraph!)
    for (let i = 0; i < songbirds.length; i++) {
      const b = songbirds[i];
      if (!b.seeded) continue;
      const d = Math.hypot(b.x - originPos.x, b.z - originPos.z);
      if (d < 85) {
        const away = Math.atan2(b.x - originPos.x, b.z - originPos.z) + (Math.random() - 0.5) * 0.9;
        const spd = 11 + Math.random() * 5;
        b.state = 'scatter';
        b.vx = Math.sin(away) * spd;
        b.vz = Math.cos(away) * spd;
        b.vy = 5.5 + Math.random() * 3.5;
        b.timer = 3.2 + Math.random() * 1.8;
      }
    }
    // Startle circling vultures higher
    for (let i = 0; i < vultures.length; i++) {
      const v = vultures[i];
      if (!v.active) continue;
      if (Math.hypot(v.cx - originPos.x, v.cz - originPos.z) < 95) {
        v.spookLift = Math.max(v.spookLift, 11.0);
      }
    }
    // Spook nearby live rabbits & ducks
    for (let i = 0; i < smallGame.length; i++) {
      const sg = smallGame[i];
      if (!sg.active || sg.dead) continue;
      if (Math.hypot(sg.x - originPos.x, sg.z - originPos.z) < 42) {
        sg.yaw = Math.atan2(sg.x - originPos.x, sg.z - originPos.z) + (Math.random() - 0.5) * 0.6;
        sg.state = sg.kind === 'rabbit' ? 'flee' : 'fly_flee';
        sg.timer = 4.5;
      }
    }
  }

  function raycastSmallGame(rayOrigin, rayDir, maxDist = 90) {
    let best = null;
    let bestDist = maxDist;
    for (let i = 0; i < smallGame.length; i++) {
      const ent = smallGame[i];
      if (!ent.active || ent.dead) continue;
      const cx = ent.x;
      const cy = ent.y + 0.22;
      const cz = ent.z;
      const dx = cx - rayOrigin.x;
      const dy = cy - rayOrigin.y;
      const dz = cz - rayOrigin.z;
      const proj = dx * rayDir.x + dy * rayDir.y + dz * rayDir.z;
      if (proj < 0.4 || proj > bestDist) continue;
      const perpSq = (dx * dx + dy * dy + dz * dz) - proj * proj;
      const hitRad = ent.kind === 'rabbit' ? 0.44 : 0.48;
      if (perpSq <= hitRad * hitRad) {
        bestDist = proj;
        best = { entity: ent, distance: proj };
      }
    }
    return best;
  }

  function killSmallGame(ent) {
    if (!ent || ent.dead) return false;
    ent.dead = true;
    ent.state = 'dead';
    ent.speed = 0;
    ent.deathTime = performance.now() * 0.001;
    if (ent.kind === 'duck' && ent.alt > 0.1) {
      ent.alt = 0;
      ent.y = Math.max(ent.waterY || getTerrainHeight(ent.x, ent.z), getTerrainHeight(ent.x, ent.z)) + 0.06;
    }
    ent.rig.group.rotation.z = Math.PI * 0.46;
    onToast?.(`Bagged a ${ent.label}! Walk over and press [E] to harvest Raw Small Game.`, 'good');
    return true;
  }

  function getNearestHarvestableSmallGame(playerPos, maxDist = 4.0) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < smallGame.length; i++) {
      const ent = smallGame[i];
      if (!ent.active || !ent.dead || ent.harvested) continue;
      const d = Math.hypot(ent.x - playerPos.x, ent.z - playerPos.z);
      if (d < bestD && Math.abs((playerPos.y - 1.66) - ent.y) < 2.6) {
        bestD = d;
        best = { kind: 'harvest_small_game', entity: ent, dist: d, label: `Harvest ${ent.label} (Raw Small Game)` };
      }
    }
    return best;
  }

  function harvestSmallGame(ent, survivalState) {
    if (!ent || !ent.dead || ent.harvested || !survivalState) return false;
    if (!survivalState.canCarryInPlayerPack('raw_small_game', 1) && !survivalState.canCarryInHorsePack('raw_small_game', 1)) {
      onToast?.('Your packs are full! Free up room before harvesting.', 'warn');
      return false;
    }
    if (survivalState.addItem('raw_small_game', 1)) {
      ent.harvested = true;
      ent.active = false;
      ent.rig.group.visible = false;
      onToast?.(`Harvested 1× Raw Small Game from ${ent.label} — roast it over a campfire!`, 'good');
      return true;
    }
    return false;
  }

  function update(dt, playerPos, playerSpeed = 0) {
    if (!playerPos) return;
    const nowSec = performance.now() * 0.001;

    // --- 1. Carcass-Age Spiraling Vultures ---
    carcassScanAccum += dt;
    if (carcassScanAccum >= 1.2) {
      carcassScanAccum = 0;
      _carcassBuf.length = 0;
      if (getCarcasses) getCarcasses(_carcassBuf);

      // Assign vultures proportionally to carcass age!
      let slot = 0;
      for (let c = 0; c < _carcassBuf.length && slot < vultures.length; c++) {
        const car = _carcassBuf[c];
        const dist = Math.hypot(car.x - playerPos.x, car.z - playerPos.z);
        if (dist > 260) continue;
        const age = Math.max(0, nowSec - (car.deathTime || nowSec));
        // 0-14s: 0 vultures; 14-75s: 1-2 high vultures; 75s+: 3-4 lower spiraling vultures!
        const desired = age < 14 ? 0 : (age < 45 ? 1 : (age < 90 ? 2 : (age < 160 ? 3 : 4)));
        const ageFrac = clamp((age - 14) / 140, 0, 1);

        for (let k = 0; k < desired && slot < vultures.length; k++) {
          const v = vultures[slot++];
          if (!v.active || v.carcassId !== car.id) {
            v.angle = (k / Math.max(1, desired)) * Math.PI * 2 + Math.random() * 0.5;
            v.carcassId = car.id;
          }
          v.active = true;
          v.cx = car.x;
          v.cy = car.y;
          v.cz = car.z;
          // Older carcasses draw vultures tighter & lower!
          v.radius = THREE.MathUtils.lerp(17.5, 8.2, ageFrac) + k * 1.4;
          v.altOffset = THREE.MathUtils.lerp(28.0, 12.5, ageFrac) + k * 2.2;
          v.rig.group.visible = true;
        }
      }
      for (let i = slot; i < vultures.length; i++) {
        vultures[i].active = false;
        vultures[i].rig.group.visible = false;
      }
    }

    for (let i = 0; i < vultures.length; i++) {
      const v = vultures[i];
      if (!v.active) continue;
      if (Math.hypot(playerPos.x - v.cx, playerPos.z - v.cz) < 8.5 && playerSpeed > 3.2) {
        v.spookLift = Math.max(v.spookLift, 7.5);
      }
      if (v.spookLift > 0) v.spookLift = Math.max(0, v.spookLift - dt * 1.4);

      v.angle += v.angSpeed * dt;
      const vx = v.cx + Math.cos(v.angle) * v.radius;
      const vz = v.cz + Math.sin(v.angle) * v.radius;
      const vy = v.cy + v.altOffset + v.spookLift + Math.sin(v.angle * 2 + i) * 1.1;
      v.rig.group.position.set(vx, vy, vz);

      // Tangent flight heading + inward thermal bank
      const dirSign = v.angSpeed >= 0 ? 1 : -1;
      const tx = -Math.sin(v.angle) * dirSign;
      const tz = Math.cos(v.angle) * dirSign;
      v.rig.group.rotation.set(0, Math.atan2(tx, tz), -dirSign * 0.28);

      // Slow lazy thermal glide with occasional flaps (rapid flaps when spooked!)
      const flapRate = v.spookLift > 0.5 ? 9.5 : 3.2;
      v.flapPhase += dt * flapRate;
      const flapAmp = v.spookLift > 0.5 ? 0.55 : (Math.sin(nowSec * 0.5 + i * 1.9) > 0.55 ? 0.34 : 0.06);
      const wingAng = 0.14 + Math.sin(v.flapPhase) * flapAmp;
      v.rig.leftWing.rotation.z = -wingAng;
      v.rig.rightWing.rotation.z = wingAng;
    }

    // --- 2. Biome Sky Raptors & Coastal Seagulls ---
    const nearCoast = playerPos.x >= mw.getCoastlineX(playerPos.z) - 420;
    for (let i = 0; i < skyBirds.length; i++) {
      const b = skyBirds[i];
      if (b.isGull && !nearCoast) {
        b.rig.group.visible = false;
        continue;
      }
      b.rig.group.visible = true;
      if (!b.seeded || Math.hypot(b.cx - playerPos.x, b.cz - playerPos.z) > 160) {
        b.cx = playerPos.x + (Math.random() - 0.5) * 120;
        b.cz = playerPos.z + (Math.random() - 0.5) * 120;
        b.seeded = true;
      }
      b.angle += b.speed * dt;
      b.x = b.cx + Math.cos(b.angle) * b.radius;
      b.z = b.cz + Math.sin(b.angle) * b.radius;
      const gY = Math.max(0, getTerrainHeight(b.x, b.z));
      b.y = gY + b.alt + Math.sin(b.angle * 2) * 2.0;
      b.rig.group.position.set(b.x, b.y, b.z);
      b.rig.group.rotation.set(0, Math.atan2(-Math.sin(b.angle), Math.cos(b.angle)), -0.22);

      b.flapPhase += dt * (b.isGull ? 5.2 : 3.6);
      const gliding = !b.isGull && Math.sin(nowSec * 0.4 + i) > -0.2;
      const wingAng = gliding ? 0.10 : Math.sin(b.flapPhase) * 0.42;
      b.rig.leftWing.rotation.z = -wingAng;
      b.rig.rightWing.rotation.z = wingAng;
    }

    // --- 3. Tree & Meadow Scattering Songbirds ---
    for (let i = 0; i < songbirds.length; i++) {
      const b = songbirds[i];
      const dist = b.seeded ? Math.hypot(b.x - playerPos.x, b.z - playerPos.z) : 999;
      if (!b.seeded || dist > 82) {
        const ang = Math.random() * Math.PI * 2;
        const r = 18 + Math.random() * 48;
        b.x = playerPos.x + Math.cos(ang) * r;
        b.z = playerPos.z + Math.sin(ang) * r;
        b.y = getTerrainHeight(b.x, b.z) + 3.0 + Math.random() * 6.5;
        b.state = 'flit';
        b.timer = 1 + Math.random() * 2.5;
        const heading = Math.random() * Math.PI * 2;
        b.vx = Math.sin(heading) * 4.5;
        b.vz = Math.cos(heading) * 4.5;
        b.vy = 0;
        b.seeded = true;
        b.rig.group.visible = true;
      }

      // Galloping close underneath flushes songbirds into the sky!
      if (b.state !== 'scatter' && dist < 13 && playerSpeed > 5.5) {
        const away = Math.atan2(b.x - playerPos.x, b.z - playerPos.z);
        b.state = 'scatter';
        b.vx = Math.sin(away) * 11.5;
        b.vz = Math.cos(away) * 11.5;
        b.vy = 5.2;
        b.timer = 2.8;
      }

      b.timer -= dt;
      if (b.state === 'scatter') {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        b.vy = Math.max(-1.0, b.vy - dt * 1.4);
        if (b.timer <= 0) {
          b.state = 'flit';
          b.timer = 2.0;
        }
      } else if (b.state === 'flit') {
        b.x += b.vx * dt;
        b.z += b.vz * dt;
        const floorY = getTerrainHeight(b.x, b.z) + 2.4;
        b.y = THREE.MathUtils.lerp(b.y, floorY + 3.2 + Math.sin(nowSec * 2 + i) * 1.5, Math.min(1, dt * 1.8));
        if (b.timer <= 0) {
          const heading = Math.random() * Math.PI * 2;
          const spd = 3.8 + Math.random() * 2.8;
          b.vx = Math.sin(heading) * spd;
          b.vz = Math.cos(heading) * spd;
          b.timer = 1.6 + Math.random() * 2.6;
        }
      }

      b.rig.group.position.set(b.x, b.y, b.z);
      b.rig.group.rotation.set(b.state === 'scatter' ? -0.35 : 0, Math.atan2(b.vx, b.vz), 0);
      b.flapPhase += dt * (b.state === 'scatter' ? 22.0 : 14.0);
      const wingAng = Math.sin(b.flapPhase) * 0.72;
      b.rig.leftWing.rotation.z = -wingAng;
      b.rig.rightWing.rotation.z = wingAng;
    }

    // --- 4. Huntable Small Game (Jackrabbits & River Ducks) ---
    for (let i = 0; i < smallGame.length; i++) {
      const sg = smallGame[i];
      if (sg.dead) {
        if (!sg.harvested && Math.hypot(sg.x - playerPos.x, sg.z - playerPos.z) > 120) {
          respawnSmallGameEntity(sg, playerPos);
        }
        continue;
      }

      const dist = sg.active ? Math.hypot(sg.x - playerPos.x, sg.z - playerPos.z) : 999;
      if (!sg.active || dist > 86) {
        respawnSmallGameEntity(sg, playerPos);
        continue;
      }

      if (sg.kind === 'rabbit') {
        if (dist < 14.5 && sg.state !== 'flee') {
          sg.state = 'flee';
          sg.yaw = Math.atan2(sg.x - playerPos.x, sg.z - playerPos.z) + (Math.random() - 0.5) * 0.5;
          sg.timer = 3.8;
        }
        sg.timer -= dt;
        if (sg.state === 'flee') {
          sg.speed = 6.8;
          if (sg.timer <= 0 && dist > 22) {
            sg.state = 'graze';
            sg.timer = 2.0 + Math.random() * 3.0;
          }
        } else if (sg.state === 'hop') {
          sg.speed = 2.4;
          if (sg.timer <= 0) {
            sg.state = 'graze';
            sg.timer = 1.8 + Math.random() * 3.5;
          }
        } else {
          sg.speed = 0;
          if (sg.timer <= 0) {
            sg.state = 'hop';
            sg.yaw += (Math.random() - 0.5) * 2.2;
            sg.timer = 1.0 + Math.random() * 1.6;
          }
        }

        if (sg.speed > 0.1) {
          sg.x += Math.sin(sg.yaw) * sg.speed * dt;
          sg.z += Math.cos(sg.yaw) * sg.speed * dt;
          sg.hopPhase += dt * (sg.state === 'flee' ? 15.0 : 8.5);
          const hopArc = Math.abs(Math.sin(sg.hopPhase)) * (sg.state === 'flee' ? 0.36 : 0.16);
          sg.y = getTerrainHeight(sg.x, sg.z) + hopArc;
          sg.rig.group.rotation.set(-Math.cos(sg.hopPhase) * 0.18, sg.yaw, 0);
        } else {
          sg.y = getTerrainHeight(sg.x, sg.z);
          sg.rig.group.rotation.set(0, sg.yaw, 0);
        }
        sg.rig.group.position.set(sg.x, sg.y, sg.z);
      } else {
        // River Mallard Duck
        if (dist < 12.5 && sg.state !== 'fly_flee') {
          sg.state = 'fly_flee';
          sg.yaw = Math.atan2(sg.x - playerPos.x, sg.z - playerPos.z) + (Math.random() - 0.5) * 0.6;
          sg.timer = 4.2;
        }
        sg.timer -= dt;
        if (sg.state === 'fly_flee') {
          sg.speed = 9.2;
          sg.x += Math.sin(sg.yaw) * sg.speed * dt;
          sg.z += Math.cos(sg.yaw) * sg.speed * dt;
          sg.alt = Math.min(8.5, sg.alt + dt * 3.2);
          sg.y = Math.max(sg.waterY, getTerrainHeight(sg.x, sg.z)) + sg.alt;
          sg.flapPhase += dt * 16.0;
          const wa = Math.sin(sg.flapPhase) * 0.68;
          sg.rig.leftWing.rotation.z = -wa;
          sg.rig.rightWing.rotation.z = wa;
          sg.rig.group.position.set(sg.x, sg.y, sg.z);
          sg.rig.group.rotation.set(-0.22, sg.yaw, 0);
          if (sg.timer <= 0) {
            respawnSmallGameEntity(sg, playerPos);
          }
        } else {
          // Calm water paddling
          sg.speed = 0.75;
          sg.x += Math.sin(sg.yaw) * sg.speed * dt;
          sg.z += Math.cos(sg.yaw) * sg.speed * dt;
          if (sg.timer <= 0) {
            sg.yaw += (Math.random() - 0.5) * 1.8;
            sg.timer = 2.0 + Math.random() * 3.5;
          }
          const riv = mw.queryRiver(sg.x, sg.z);
          const lake = mw.queryLake(sg.x, sg.z);
          if (riv && riv.dist < riv.halfWidth * 0.88) {
            sg.waterY = riv.waterY;
            sg.x += (riv.flowDirX || 0) * (riv.speed || 1) * 0.35 * dt;
            sg.z += (riv.flowDirZ || 0) * (riv.speed || 1) * 0.35 * dt;
          } else if (lake && lake.normDist < 0.92) {
            sg.waterY = lake.lake.waterY;
          } else {
            sg.yaw += Math.PI * 0.85;
          }
          sg.y = sg.waterY + 0.08 + Math.sin(nowSec * 3.2 + i) * 0.025;
          sg.rig.leftWing.rotation.z = 0.15;
          sg.rig.rightWing.rotation.z = -0.15;
          sg.rig.group.position.set(sg.x, sg.y, sg.z);
          sg.rig.group.rotation.set(0, sg.yaw, 0);
        }
      }
    }
  }

  return {
    update,
    notifyGunshot,
    raycastSmallGame,
    killSmallGame,
    getNearestHarvestableSmallGame,
    harvestSmallGame
  };
}
