import * as THREE from 'three';
import { createSignTexture } from '../textures.js';
import { addBox, addLantern, addWalkableFloor, addWorldCollider } from './buildingHelpers.js';

const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1);

function addScaledBox(parent, w, h, d, mat, x, y, z, { cast = true, receive = true, rotX = 0, rotY = 0, rotZ = 0 } = {}) {
  const m = new THREE.Mesh(UNIT_BOX, mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  m.rotation.set(rotX, rotY, rotZ);
  m.castShadow = cast;
  m.receiveShadow = receive;
  parent.add(m);
  return m;
}

// =============================================================================
// 1. COBBLESTONE ROADS, PLAZAS & STONE SIDEWALKS
// =============================================================================
function scaleBoxUVs(geo, sx, sy) {
  const uv = geo.attributes.uv;
  if (!uv) return geo;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * sx, uv.getY(i) * sy);
  }
  uv.needsUpdate = true;
  return geo;
}

export function addCobblestoneRoad(parent, mats, walkableSurfaces, {
  x = 0,
  y = 0,
  z = 0,
  width = 10,
  length = 40,
  rotY = 0,
  hasCurbs = true
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Scale geometry UVs instead of cloning materials so mergeStaticGroupByMaterial collapses all roads into 1 draw call
  const baseRepX = mats.cobblestoneTex?.repeat?.x || 1;
  const baseRepY = mats.cobblestoneTex?.repeat?.y || 1;
  const roadGeo = scaleBoxUVs(
    new THREE.BoxGeometry(width, 0.08, length),
    Math.max(1, width / 3.2) / baseRepX,
    Math.max(1, length / 3.2) / baseRepY
  );
  const roadMat = mats.cobblestoneRoad || mats.cobblestone;

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.position.y = 0.03;
  roadMesh.receiveShadow = true;
  roadMesh.castShadow = false;
  g.add(roadMesh);

  if (hasCurbs) {
    addScaledBox(g, 0.34, 0.14, length, mats.limestone, -width / 2 - 0.14, 0.07, 0, { cast: false });
    addScaledBox(g, 0.34, 0.14, length, mats.limestone, width / 2 + 0.14, 0.07, 0, { cast: false });
  }

  addWalkableFloor(walkableSurfaces, g, 0, 0, width, length, 0.07);
  return g;
}

export function addStoneSidewalk(parent, mats, walkableSurfaces, {
  x = 0,
  y = 0,
  z = 0,
  width = 3.2,
  length = 24,
  rotY = 0,
  height = 0.16
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const baseRepX = mats.sidewalkTex?.repeat?.x || 1;
  const baseRepY = mats.sidewalkTex?.repeat?.y || 1;
  const slabGeo = scaleBoxUVs(
    new THREE.BoxGeometry(width, height, length),
    Math.max(1, width / 2.6) / baseRepX,
    Math.max(1, length / 2.6) / baseRepY
  );

  const slab = new THREE.Mesh(slabGeo, mats.sidewalk);
  slab.position.y = height / 2;
  slab.receiveShadow = true;
  slab.castShadow = true;
  g.add(slab);

  addWalkableFloor(walkableSurfaces, g, 0, 0, width, length, height);
  return g;
}

// =============================================================================
// 2. EASTERN FILLER / FACADE BUILDINGS (2–4 Stories, Emissive Windows, 1 AABB)
// =============================================================================
export function createFacadeBuilding(parent, mats, colliders, {
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  width = 10,
  depth = 9,
  stories = 2,
  storyHeight = 3.35,
  wallMat = null,
  trimMat = null,
  roofMat = null,
  roofStyle = 'flat_parapet', // 'flat_parapet' | 'pitched' | 'mansard'
  hasShopfront = true,
  awningMat = null,
  signTitle = '',
  signSubtitle = '',
  signColors = null,
  hasChimney = true,
  seed = 1
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const wMat = wallMat || mats.brickRed;
  const tMat = trimMat || mats.limestone;
  const rMat = roofMat || mats.slateRoof;
  const totalH = stories * storyHeight;
  const halfW = width / 2;
  const halfD = depth / 2;

  // Stone foundation plinth
  addScaledBox(g, width + 0.24, 0.45, depth + 0.24, mats.stone, 0, 0.225, 0, { cast: false });
  // Main building volume
  addScaledBox(g, width, totalH, depth, wMat, 0, 0.45 + totalH / 2, 0);

  // Horizontal stone/wood belt-courses between stories
  for (let s = 1; s < stories; s++) {
    const by = 0.45 + s * storyHeight;
    addScaledBox(g, width + 0.18, 0.18, depth + 0.18, tMat, 0, by, 0, { cast: false });
  }

  // Ground-floor shopfront or residential stoop on front (+Z)
  const frontZ = halfD + 0.04;
  if (hasShopfront) {
    // Ground-floor cornice & pilasters
    addScaledBox(g, width + 0.28, 0.22, 0.34, tMat, 0, 0.45 + storyHeight - 0.1, frontZ + 0.08);
    addScaledBox(g, 0.36, storyHeight, 0.22, tMat, -halfW + 0.18, 0.45 + storyHeight / 2, frontZ);
    addScaledBox(g, 0.36, storyHeight, 0.22, tMat, halfW - 0.18, 0.45 + storyHeight / 2, frontZ);

    // Central recessed shop doorway
    addScaledBox(g, 1.55, 2.4, 0.14, mats.woodDark, 0, 0.45 + 1.2, frontZ);
    addScaledBox(g, 1.15, 1.0, 0.16, mats.windowLitAmber, 0, 0.45 + 1.65, frontZ + 0.02, { cast: false });

    // Large shopfront display windows flanking the door
    const bayOffset = Math.max(2.1, width * 0.28);
    const winW = Math.min(2.4, width * 0.27);
    if (width >= 6.5) {
      for (const sx of [-bayOffset, bayOffset]) {
        addScaledBox(g, winW + 0.18, 1.95, 0.14, mats.woodDark, sx, 0.45 + 1.45, frontZ);
        const litMat = ((seed + (sx > 0 ? 1 : 0)) % 3 === 0) ? mats.windowLitAmber : mats.windowLitWarm;
        addScaledBox(g, winW, 1.72, 0.16, litMat, sx, 0.45 + 1.45, frontZ + 0.02, { cast: false });
      }
    }

    // Sloped canvas or iron awning over shopfront
    if (awningMat) {
      addScaledBox(g, width - 0.5, 0.1, 1.75, awningMat, 0, 0.45 + 2.75, frontZ + 0.78, { rotX: 0.28 });
    }
  } else {
    // Residential / warehouse doorway with stone stoop
    addScaledBox(g, 1.9, 0.42, 0.9, mats.limestone, 0, 0.21, frontZ + 0.42, { cast: false });
    addScaledBox(g, 1.35, 2.35, 0.14, mats.woodDark, 0, 0.45 + 1.175, frontZ);
    addScaledBox(g, 1.55, 0.16, 0.22, tMat, 0, 0.45 + 2.42, frontZ + 0.04);
  }

  // Upper-story & side facade windows (emissive at dusk/night, zero PointLight cost!)
  const frontCols = Math.max(2, Math.floor((width - 1.4) / 2.35));
  const sideCols = Math.max(1, Math.floor((depth - 2.2) / 2.9));
  let winIdx = seed * 17;

  const pickWinMat = () => {
    winIdx++;
    const h = (winIdx * 2654435761) >>> 0;
    const r = (h % 100) / 100;
    // Progressive 1865 night curfews: early (~18%), mid (~15%), late (~10%), rare all-night (~7%), dark (~50%)
    if (r < 0.18) return mats.windowLitEarly;
    if (r < 0.33) return mats.windowLitMid;
    if (r < 0.43) return mats.windowLitLate;
    if (r < 0.50) return mats.windowLitAllNight;
    return mats.windowDark;
  };

  for (let s = 0; s < stories; s++) {
    const wy = 0.45 + s * storyHeight + 1.75;
    // Front (+Z) & Back (-Z)
    if (s > 0 || !hasShopfront) {
      for (let c = 0; c < frontCols; c++) {
        const fx = -halfW + 1.25 + (frontCols === 1 ? (width - 2.5) / 2 : (c / (frontCols - 1)) * (width - 2.5));
        if (s === 0 && Math.abs(fx) < 1.15) continue;
        // Front
        addScaledBox(g, 1.05, 1.55, 0.12, pickWinMat(), fx, wy, halfD + 0.03, { cast: false });
        addScaledBox(g, 1.24, 0.14, 0.2, tMat, fx, wy - 0.8, halfD + 0.06, { cast: false });
        addScaledBox(g, 1.24, 0.16, 0.2, tMat, fx, wy + 0.82, halfD + 0.06, { cast: false });
        // Back
        addScaledBox(g, 1.05, 1.55, 0.12, pickWinMat(), fx, wy, -halfD - 0.03, { cast: false });
      }
    }

    // Left (-X) & Right (+X) sides
    for (let c = 0; c < sideCols; c++) {
      const fz = -halfD + 1.6 + (sideCols === 1 ? (depth - 3.2) / 2 : (c / (sideCols - 1)) * (depth - 3.2));
      addScaledBox(g, 0.12, 1.45, 1.0, pickWinMat(), -halfW - 0.03, wy, fz, { cast: false });
      addScaledBox(g, 0.12, 1.45, 1.0, pickWinMat(), halfW + 0.03, wy, fz, { cast: false });
    }
  }

  // Roof styles
  const topY = 0.45 + totalH;
  if (roofStyle === 'pitched') {
    const pitch = 0.42;
    const slopeW = (width / 2 + 0.55) / Math.cos(pitch);
    const ridgeH = Math.tan(pitch) * (width / 2);
    addScaledBox(g, slopeW, 0.22, depth + 0.7, rMat, -(width / 4 + 0.04), topY + ridgeH / 2, 0, { rotZ: pitch });
    addScaledBox(g, slopeW, 0.22, depth + 0.7, rMat, width / 4 + 0.04, topY + ridgeH / 2, 0, { rotZ: -pitch });
    // Solid triangular gables
    const shape = new THREE.Shape();
    shape.moveTo(-halfW, 0);
    shape.lineTo(halfW, 0);
    shape.lineTo(0, ridgeH + 0.05);
    shape.closePath();
    const gableGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: false });
    gableGeo.translate(0, 0, -0.14);
    for (const gz of [-halfD + 0.14, halfD - 0.14]) {
      const gm = new THREE.Mesh(gableGeo, wMat);
      gm.position.set(0, topY - 0.04, gz);
      gm.castShadow = gm.receiveShadow = true;
      g.add(gm);
    }
  } else if (roofStyle === 'mansard') {
    // Clean stepped rectangular Second-Empire mansard roof (no rotated cylinder diamond!)
    const mansardH = 1.55;
    addScaledBox(g, width + 0.44, 0.24, depth + 0.44, tMat, 0, topY + 0.10, 0);
    // Lower sloped slate tier + upper recessed slate crown + flat cap cornice
    addScaledBox(g, width - 0.15, mansardH * 0.55, depth - 0.15, rMat, 0, topY + 0.22 + mansardH * 0.275, 0);
    addScaledBox(g, width - 1.05, mansardH * 0.48, depth - 1.05, rMat, 0, topY + 0.22 + mansardH * 0.78, 0);
    addScaledBox(g, width - 0.85, 0.16, depth - 0.85, tMat, 0, topY + 0.24 + mansardH, 0);
  } else {
    // Classic Eastern urban flat parapet + projecting cornice
    const parapetH = 0.85;
    addScaledBox(g, width + 0.12, parapetH, depth + 0.12, wMat, 0, topY + parapetH / 2, 0);
    addScaledBox(g, width + 0.56, 0.28, depth + 0.56, tMat, 0, topY + parapetH + 0.1, 0);
    addScaledBox(g, width - 0.4, 0.12, depth - 0.4, rMat, 0, topY + parapetH - 0.12, 0, { cast: false });
  }

  // Brick Chimney stack
  if (hasChimney) {
    const cx = (seed % 2 === 0 ? 1 : -1) * (halfW - 1.35);
    const cz = -halfD + 1.4;
    addScaledBox(g, 0.9, 2.4, 0.9, mats.brickSoot, cx, topY + 1.35, cz);
    addScaledBox(g, 1.12, 0.22, 1.12, tMat, cx, topY + 2.55, cz);
  }

  // Painted Sign mounted cleanly in the fascia band ABOVE the shopfront cornice/belt-course & BELOW 2nd-story sills
  if (signTitle) {
    const signTex = createSignTexture(
      signTitle,
      signSubtitle,
      signColors || { bg: '#20262d', border: '#d4ab63', text: '#f6ead4' }
    );
    const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.75 });
    const signW = Math.min(width - 0.8, 5.8);
    const signY = stories > 1 ? 0.45 + storyHeight + 0.48 : 0.45 + storyHeight - 0.55;
    addScaledBox(g, signW, 0.78, 0.12, signMat, 0, signY, halfD + 0.26, { cast: false });
  }

  // Single crisp outer AABB collider for the entire filler building!
  addWorldCollider(colliders, g, 0, totalH / 2 + 0.45, 0, width + 0.2, totalH + 1.0, depth + 0.2);
  return g;
}

// =============================================================================
// 3. INDUSTRIAL FOUNDRY / MILL WITH SMOKING CHIMNEY STACKS
// =============================================================================
export function addIndustrialFoundry(parent, mats, colliders, smokePuffs, {
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  name = 'MERRICK IRONWORKS'
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Main brick factory hall (24m wide × 14m deep × 9.2m tall)
  const w = 24;
  const d = 14;
  const h = 9.2;
  addScaledBox(g, w + 0.4, 0.6, d + 0.4, mats.stone, 0, 0.3, 0, { cast: false });
  addScaledBox(g, w, h, d, mats.brickSoot, 0, 0.6 + h / 2, 0);

  // Sawtooth / Monitor clerestory roof
  addScaledBox(g, w + 0.8, 0.35, d + 0.8, mats.slateRoof, 0, 0.6 + h + 0.15, 0);
  addScaledBox(g, w - 3.0, 2.2, 5.4, mats.corrugatedIron, 0, 0.6 + h + 1.35, 0);
  addScaledBox(g, w - 2.6, 0.26, 6.0, mats.slateRoof, 0, 0.6 + h + 2.5, 0);
  // Clerestory warm furnace glow strip
  addScaledBox(g, w - 4.2, 0.9, 5.52, mats.windowLitAmber, 0, 0.6 + h + 1.45, 0, { cast: false });

  // Tall factory industrial windows along front & back
  for (let wx = -9.5; wx <= 9.5; wx += 3.8) {
    addScaledBox(g, 2.1, 3.8, 0.16, mats.windowLitAmber, wx, 3.6, d / 2 + 0.04, { cast: false });
    addScaledBox(g, 2.1, 3.8, 0.16, mats.windowLitWarm, wx, 3.6, -d / 2 - 0.04, { cast: false });
    addScaledBox(g, 2.35, 0.2, 0.24, mats.iron, wx, 5.55, d / 2 + 0.06, { cast: false });
    // Upper tier factory windows
    addScaledBox(g, 1.9, 2.1, 0.16, mats.windowLitWarm, wx, 7.6, d / 2 + 0.04, { cast: false });
  }

  // Painted Factory Sign
  const signTex = createSignTexture(name, 'FOUNDRY · ROLLING MILL · STEAM WORKS', {
    bg: '#1c1d20',
    border: '#c98e46',
    text: '#f5e4c3'
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.78 });
  addScaledBox(g, 11.5, 1.65, 0.16, signMat, 0, h - 0.1, d / 2 + 0.14, { cast: false });

  // Two towering brick smokestacks (22m and 18m tall!) with animated drifting smoke puffs
  const stackSpecs = [
    { sx: -8.2, sz: -d / 2 - 2.1, sh: 22.5, rBot: 1.45, rTop: 0.85 },
    { sx: -2.4, sz: -d / 2 - 2.1, sh: 18.0, rBot: 1.2, rTop: 0.72 }
  ];
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xb9b4ac,
    roughness: 1.0,
    transparent: true,
    opacity: 0.42,
    depthWrite: false
  });
  const puffGeo = new THREE.DodecahedronGeometry(1.0, 0);

  for (let si = 0; si < stackSpecs.length; si++) {
    const st = stackSpecs[si];
    // Square stone base
    addScaledBox(g, st.rBot * 2.2, 3.4, st.rBot * 2.2, mats.stone, st.sx, 1.7, st.sz);
    // Tapered brick shaft
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(st.rTop, st.rBot, st.sh, 10), mats.brickSoot);
    shaft.position.set(st.sx, 3.0 + st.sh / 2, st.sz);
    shaft.castShadow = shaft.receiveShadow = true;
    g.add(shaft);
    // Iron crown collar
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(st.rTop * 1.22, st.rTop * 1.15, 0.65, 10), mats.iron);
    cap.position.set(st.sx, 3.0 + st.sh + 0.25, st.sz);
    g.add(cap);
    addWorldCollider(colliders, g, st.sx, st.sh / 2, st.sz, st.rBot * 2.2, st.sh, st.rBot * 2.2);

    // 5 animated smoke puffs per stack
    if (smokePuffs) {
      for (let p = 0; p < 5; p++) {
        const puff = new THREE.Mesh(puffGeo, smokeMat);
        puff.position.set(st.sx, 3.5 + st.sh, st.sz);
        puff.userData.skipMerge = true;
        g.add(puff);
        smokePuffs.push({
          mesh: puff,
          baseX: st.sx,
          baseY: 3.6 + st.sh,
          baseZ: st.sz,
          phase: (p / 5) + si * 0.37,
          speed: 0.14 + si * 0.03,
          rise: 13.5,
          driftX: 9.5,
          driftZ: -3.5,
          baseScale: 0.95 + si * 0.15
        });
      }
    }
  }

  // Side boiler annex & coal mound
  addScaledBox(g, 6.2, 4.4, 8.0, mats.corrugatedIron, w / 2 + 3.1, 2.2, -1.5);
  addWorldCollider(colliders, g, w / 2 + 3.1, 2.2, -1.5, 6.2, 4.4, 8.0);
  const coalPile = new THREE.Mesh(new THREE.ConeGeometry(2.6, 1.8, 7), mats.coal);
  coalPile.position.set(w / 2 + 3.2, 0.9, 5.2);
  g.add(coalPile);

  addWorldCollider(colliders, g, 0, h / 2 + 0.6, 0, w + 0.4, h + 1.0, d + 0.4);
  return g;
}

// =============================================================================
// 4. EASTERN CHURCH / COURTHOUSE CLOCKTOWER STEEPLE (Skyline Landmark)
// =============================================================================
export function addChurchSteeple(parent, mats, colliders, {
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  wallMat = null,
  trimMat = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const wMat = wallMat || mats.brickRed;
  const tMat = trimMat || mats.limestone;

  // Nave body (11m wide × 16m deep × 7.5m tall)
  addScaledBox(g, 11.4, 0.6, 16.4, mats.stone, 0, 0.3, 0, { cast: false });
  addScaledBox(g, 11.0, 7.2, 16.0, wMat, 0, 0.6 + 3.6, 0);

  // Steep pitched slate roof
  const pitch = 0.56;
  const slopeW = (5.5 + 0.6) / Math.cos(pitch);
  const ridgeH = Math.tan(pitch) * 5.5;
  addScaledBox(g, slopeW, 0.24, 16.6, mats.slateRoof, -2.85, 7.8 + ridgeH / 2, 0, { rotZ: pitch });
  addScaledBox(g, slopeW, 0.24, 16.6, mats.slateRoof, 2.85, 7.8 + ridgeH / 2, 0, { rotZ: -pitch });
  // Solid triangular front & back gable end walls sealing the pitched nave roof
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-5.5, 0);
  gableShape.lineTo(5.5, 0);
  gableShape.lineTo(0, ridgeH + 0.08);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 0.30, bevelEnabled: false });
  gableGeo.translate(0, 0, -0.15);
  for (const gz of [-7.85, 7.85]) {
    const gm = new THREE.Mesh(gableGeo, wMat);
    gm.position.set(0, 7.76, gz);
    gm.castShadow = gm.receiveShadow = true;
    g.add(gm);
  }

  // Tall side arched-style stained windows
  for (let wz = -5.0; wz <= 5.0; wz += 3.3) {
    addScaledBox(g, 0.14, 3.2, 1.25, mats.windowLitAmber, -5.54, 4.1, wz, { cast: false });
    addScaledBox(g, 0.14, 3.2, 1.25, mats.windowLitAmber, 5.54, 4.1, wz, { cast: false });
  }

  // Front entrance portico & bell tower (+Z)
  addScaledBox(g, 4.6, 13.8, 4.6, wMat, 0, 0.6 + 6.9, 6.2);
  addScaledBox(g, 5.0, 0.32, 5.0, tMat, 0, 14.5, 6.2);
  // Belfry lantern stage
  addScaledBox(g, 3.2, 3.6, 3.2, tMat, 0, 16.4, 6.2);
  addScaledBox(g, 1.4, 2.2, 3.3, mats.windowLitWarm, 0, 16.4, 6.2, { cast: false });
  addScaledBox(g, 3.3, 2.2, 1.4, mats.windowLitWarm, 0, 16.4, 6.2, { cast: false });
  // Tall copper-verdigris spire (reaches ~26.5m!)
  const spire = new THREE.Mesh(new THREE.ConeGeometry(2.15, 8.4, 8), mats.copperVerdi);
  spire.position.set(0, 22.4, 6.2);
  spire.castShadow = true;
  g.add(spire);

  // Front double doors + stone steps
  addScaledBox(g, 2.4, 3.1, 0.18, mats.woodDark, 0, 0.6 + 1.55, 8.54);
  addScaledBox(g, 4.0, 0.55, 1.4, mats.limestone, 0, 0.275, 9.2, { cast: false });

  addWorldCollider(colliders, g, 0, 5.0, 0.6, 11.4, 10.0, 17.6);
  return g;
}

// =============================================================================
// 5. VICTORIAN CAST-IRON GAS LAMP POSTS & TELEGRAPH LINES
// =============================================================================
export function addGasLampPost(parent, mats, lighting, colliders, x, y, z, {
  intensity = 11,
  distance = 18
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  // Fluted cast-iron base + tapered column
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.75, 8), mats.iron);
  base.position.y = 0.375;
  base.castShadow = true;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, 3.25, 8), mats.iron);
  pole.position.y = 2.35;
  pole.castShadow = true;
  g.add(pole);

  // Ladder cross-bar
  addScaledBox(g, 0.78, 0.06, 0.06, mats.iron, 0, 3.65, 0);

  // Glowing gas lamp globe (shares emissive glass registry, pooled virtual light!)
  const globeMat = mats.gasLampGlobe || (() => {
    const m = new THREE.MeshStandardMaterial({
      color: 0xffe4ad,
      emissive: new THREE.Color(0xffa43c),
      emissiveIntensity: 1.8,
      roughness: 0.22
    });
    if (lighting && lighting.registerEmissiveGlass) {
      lighting.registerEmissiveGlass(m, { maxEmissive: 2.3, alwaysOn: false });
    }
    return m;
  })();
  const globe = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.13, 0.42, 6), globeMat);
  globe.position.y = 4.18;
  g.add(globe);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 6), mats.iron);
  cap.position.y = 4.48;
  g.add(cap);

  if (lighting && lighting.registerVirtualLight) {
    const anchor = new THREE.Object3D();
    anchor.position.y = 4.15;
    g.add(anchor);
    lighting.registerVirtualLight(anchor, {
      color: 0xffab52,
      baseIntensity: intensity,
      distance,
      flickerSpeed: 4.2,
      flickerAmp: 0.07,
      alwaysOn: false
    });
  }

  addWorldCollider(colliders, g, 0, 2.0, 0, 0.36, 4.0, 0.36);
  return g;
}

export function addTelegraphLine(parent, mats, colliders, points, getTerrainHeightFn) {
  if (!points || points.length < 2) return;
  const g = new THREE.Group();
  parent.add(g);

  const poleTops = [];
  for (const [px, pz] of points) {
    const py = getTerrainHeightFn(px, pz);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 7.4, 6), mats.woodDark);
    pole.position.set(px, py + 3.7, pz);
    pole.castShadow = true;
    g.add(pole);

    // Crossarm & ceramic insulators
    addScaledBox(g, 0.14, 0.14, 1.8, mats.woodDark, px, py + 6.9, pz);
    for (const iz of [-0.72, 0.72]) {
      addScaledBox(g, 0.1, 0.16, 0.1, mats.clothCream, px, py + 7.05, pz + iz, { cast: false });
    }
    poleTops.push(new THREE.Vector3(px, py + 7.05, pz));

    if (colliders) {
      colliders.push(new THREE.Box3(
        new THREE.Vector3(px - 0.22, py - 0.2, pz - 0.22),
        new THREE.Vector3(px + 0.22, py + 7.4, pz + 0.22)
      ));
    }
  }

  // Sagging dark telegraph wires between consecutive poles
  const wireMat = new THREE.LineBasicMaterial({ color: 0x1c1c1e });
  for (let i = 0; i < poleTops.length - 1; i++) {
    const a = poleTops[i];
    const b = poleTops[i + 1];
    for (const zOff of [-0.72, 0.72]) {
      const pts = [];
      const segs = 8;
      for (let s = 0; s <= segs; s++) {
        const t = s / segs;
        const wx = THREE.MathUtils.lerp(a.x, b.x, t);
        const wz = THREE.MathUtils.lerp(a.z + zOff, b.z + zOff, t);
        const sag = Math.sin(t * Math.PI) * 0.72;
        const wy = THREE.MathUtils.lerp(a.y, b.y, t) - sag;
        pts.push(new THREE.Vector3(wx, wy, wz));
      }
      const lineGeo = new THREE.BufferGeometry().setFromPoints(pts);
      g.add(new THREE.Line(lineGeo, wireMat));
    }
  }
  return g;
}

// =============================================================================
// 6. RAILROAD TRACK (Instanced Ties!), STEAM LOCOMOTIVE, WATER TOWER & BRIDGES
// =============================================================================
export function addRailroadTrack(parent, mats, colliders, {
  xStart = -96,
  xEnd = 290,
  z = -56,
  y = 0.08,
  hasWestBufferStop = true,
  hasEastBufferStop = true
} = {}) {
  const g = new THREE.Group();
  parent.add(g);

  const length = xEnd - xStart;
  const cx = (xStart + xEnd) * 0.5;
  const gauge = 1.48;

  // Instanced timber sleepers/ties (1 single draw call for ~450 ties!)
  const tieSpacing = 0.85;
  const tieCount = Math.floor(length / tieSpacing);
  const tieGeo = new THREE.BoxGeometry(0.24, 0.14, 2.55);
  const ties = new THREE.InstancedMesh(tieGeo, mats.woodDark, tieCount);
  ties.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < tieCount; i++) {
    dummy.position.set(xStart + 0.4 + i * tieSpacing, y + 0.04, z);
    dummy.updateMatrix();
    ties.setMatrixAt(i, dummy.matrix);
  }
  g.add(ties);

  // Twin continuous steel rails
  for (const rz of [-gauge / 2, gauge / 2]) {
    addScaledBox(g, length, 0.14, 0.09, mats.railSteel, cx, y + 0.16, z + rz, { cast: false });
  }

  // Timber & Iron Buffer Stops at line termini
  const addBuffer = (bx) => {
    addScaledBox(g, 0.35, 1.35, 2.4, mats.woodRed, bx, y + 0.72, z);
    addScaledBox(g, 1.8, 0.18, 0.18, mats.iron, bx + (bx < cx ? 0.7 : -0.7), y + 0.55, z - 0.75, { rotZ: bx < cx ? -0.55 : 0.55 });
    addScaledBox(g, 1.8, 0.18, 0.18, mats.iron, bx + (bx < cx ? 0.7 : -0.7), y + 0.55, z + 0.75, { rotZ: bx < cx ? -0.55 : 0.55 });
    if (colliders) {
      colliders.push(new THREE.Box3(
        new THREE.Vector3(bx - 0.5, y, z - 1.3),
        new THREE.Vector3(bx + 0.5, y + 1.5, z + 1.3)
      ));
    }
  };
  if (hasWestBufferStop) addBuffer(xStart + 0.5);
  if (hasEastBufferStop) addBuffer(xEnd - 0.5);

  return g;
}

export function addRailroadTrain(parent, mats, colliders, smokePuffs, {
  x = 200,
  y = 0.24,
  z = -56,
  facingWest = true,
  cars = ['boxcar', 'passenger']
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = facingWest ? Math.PI : 0; // Local +X is front of locomotive
  parent.add(g);

  // --- 1880s 4-4-0 Steam Locomotive ---
  // Iron undercarriage frame
  addScaledBox(g, 8.6, 0.55, 2.3, mats.iron, 0, 0.85, 0);
  // Cylindrical horizontal boiler
  const boiler = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 5.4, 14), mats.iron);
  boiler.rotation.z = Math.PI / 2;
  boiler.position.set(1.25, 2.05, 0);
  boiler.castShadow = true;
  g.add(boiler);
  // Brass boiler bands & steam dome
  for (const bx of [-0.5, 1.3, 3.1]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.12, 14), mats.brass);
    band.rotation.z = Math.PI / 2;
    band.position.set(bx, 2.05, 0);
    g.add(band);
  }
  const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.85, 10), mats.brass);
  dome.position.set(0.65, 3.1, 0);
  g.add(dome);
  // Iconic diamond-flared 1880s smokestack
  const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.22, 1.65, 10), mats.iron);
  stack.position.set(3.25, 3.55, 0);
  stack.castShadow = true;
  g.add(stack);
  // Brass headlamp box
  addScaledBox(g, 0.52, 0.56, 0.48, mats.brass, 4.1, 2.85, 0);
  addScaledBox(g, 0.08, 0.36, 0.36, mats.windowLitWarm, 4.38, 2.85, 0, { cast: false });
  // Cowcatcher plow
  const plow = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.55, 3), mats.iron);
  plow.rotation.z = -Math.PI / 2;
  plow.rotation.x = Math.PI / 6;
  plow.position.set(4.85, 0.65, 0);
  g.add(plow);
  // Engineer cab
  addScaledBox(g, 2.75, 2.55, 2.55, mats.woodRed, -2.8, 2.35, 0);
  addScaledBox(g, 3.15, 0.18, 2.8, mats.slateRoof, -2.8, 3.7, 0);
  addScaledBox(g, 1.2, 1.0, 2.62, mats.windowLitAmber, -2.75, 2.7, 0, { cast: false });

  // Large flanged drive wheels
  const wheelGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 12);
  wheelGeo.rotateX(Math.PI / 2);
  for (const wx of [-1.8, -0.1, 1.8, 3.2]) {
    for (const wz of [-0.92, 0.92]) {
      const wh = new THREE.Mesh(wheelGeo, mats.hullRed);
      wh.position.set(wx, 0.68, wz);
      g.add(wh);
    }
  }
  addWorldCollider(colliders, g, 0.2, 2.0, 0, 9.6, 4.0, 2.8);

  // Coal Tender behind locomotive
  addScaledBox(g, 5.2, 1.75, 2.35, mats.iron, -7.2, 1.65, 0);
  const coalMound = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.65, 2.0), mats.coal);
  coalMound.position.set(-7.2, 2.65, 0);
  g.add(coalMound);
  addWorldCollider(colliders, g, -7.2, 1.6, 0, 5.4, 3.0, 2.5);

  // Subtle locomotive steam puffs
  if (smokePuffs) {
    const puffGeo = new THREE.DodecahedronGeometry(0.65, 0);
    const steamMat = new THREE.MeshStandardMaterial({
      color: 0xdcd7cf,
      roughness: 1.0,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(puffGeo, steamMat);
      puff.userData.skipMerge = true;
      g.add(puff);
      smokePuffs.push({
        mesh: puff,
        baseX: 3.25,
        baseY: 4.5,
        baseZ: 0,
        phase: p / 3,
        speed: 0.24,
        rise: 5.5,
        driftX: -5.5,
        driftZ: 0.6,
        baseScale: 0.65
      });
    }
  }

  // Coupled Freight Boxcars / Passenger Coaches
  let cursorX = -15.4;
  for (const carType of cars) {
    const carLen = 9.8;
    addScaledBox(g, carLen, 0.4, 2.45, mats.iron, cursorX, 0.72, 0);
    if (carType === 'passenger') {
      addScaledBox(g, carLen - 1.1, 2.6, 2.55, mats.woodSageClapboard, cursorX, 2.22, 0);
      addScaledBox(g, carLen - 0.5, 0.32, 2.78, mats.slateRoof, cursorX, 3.65, 0);
      for (let wx = -3.2; wx <= 3.2; wx += 1.6) {
        addScaledBox(g, 0.92, 0.95, 2.62, mats.windowLitWarm, cursorX + wx, 2.35, 0, { cast: false });
      }
    } else {
      addScaledBox(g, carLen - 0.4, 2.85, 2.55, mats.woodRed, cursorX, 2.32, 0);
      addScaledBox(g, carLen - 0.1, 0.26, 2.75, mats.woodDark, cursorX, 3.85, 0);
      // Sliding freight door
      addScaledBox(g, 2.1, 2.4, 2.62, mats.woodDark, cursorX, 2.22, 0);
    }
    for (const wx of [-3.4, -2.1, 2.1, 3.4]) {
      for (const wz of [-0.92, 0.92]) {
        const wh = new THREE.Mesh(wheelGeo, mats.iron);
        wh.scale.set(0.68, 0.68, 1);
        wh.position.set(cursorX + wx, 0.48, wz);
        g.add(wh);
      }
    }
    addWorldCollider(colliders, g, cursorX, 2.0, 0, carLen + 0.2, 4.0, 2.8);
    cursorX -= carLen + 1.0;
  }

  return g;
}

export function addRailWaterTower(parent, mats, colliders, x, y, z) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  for (const lx of [-1.45, 1.45]) {
    for (const lz of [-1.45, 1.45]) {
      addScaledBox(g, 0.28, 5.4, 0.28, mats.woodDark, lx, 2.7, lz);
    }
  }
  addScaledBox(g, 3.6, 0.28, 3.6, mats.woodDark, 0, 5.4, 0);

  const tank = new THREE.Mesh(new THREE.CylinderGeometry(1.9, 1.9, 3.3, 14), mats.woodWeathered);
  tank.position.y = 7.15;
  tank.castShadow = tank.receiveShadow = true;
  g.add(tank);
  for (const hy of [6.1, 7.15, 8.2]) {
    const hoop = new THREE.Mesh(new THREE.CylinderGeometry(1.94, 1.94, 0.08, 14), mats.iron);
    hoop.position.y = hy;
    g.add(hoop);
  }
  const roof = new THREE.Mesh(new THREE.ConeGeometry(2.3, 1.55, 14), mats.slateRoof);
  roof.position.y = 9.55;
  roof.castShadow = true;
  g.add(roof);

  // Pivoted water spout facing tracks (+Z)
  addScaledBox(g, 0.24, 0.24, 2.2, mats.iron, 0, 6.2, 2.4, { rotX: -0.42 });

  addWorldCollider(colliders, g, 0, 3.0, 0, 3.4, 6.0, 3.4);
  return g;
}

export function addStoneArchBridge(parent, mats, lighting, colliders, walkableSurfaces, {
  x = 70,
  y = 0.45,
  z = 0,
  span = 26.0,
  width = 7.8
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  // Cobblestone road deck spanning cleanly over the river (shares mats.cobblestone via UV scaling)
  const baseRepX = mats.cobblestoneTex?.repeat?.x || 1;
  const baseRepY = mats.cobblestoneTex?.repeat?.y || 1;
  const deckGeo = scaleBoxUVs(
    new THREE.BoxGeometry(span, 0.36, width),
    (span / 3.0) / baseRepX,
    (width / 3.0) / baseRepY
  );
  const deck = new THREE.Mesh(deckGeo, mats.cobblestone);
  deck.receiveShadow = deck.castShadow = true;
  g.add(deck);
  addWalkableFloor(walkableSurfaces, g, 0, 0, span + 0.4, width, 0.18, { isBridge: true });

  // Smooth cobblestone approach ramps at both ends connecting road level (world y ≈ 0) to deck top (world y + 0.18)
  const rampLen = 3.6;
  const deckTopWorldY = y + 0.18;
  const rampRise = Math.max(0.05, deckTopWorldY);
  const rampAngle = Math.atan2(rampRise, rampLen);
  const rampHyp = Math.hypot(rampLen, rampRise);
  for (const side of [-1, 1]) {
    const rx = side * (span / 2 + rampLen * 0.5);
    const ry = 0.18 - rampRise * 0.5 - 0.16;
    const rampGeo = scaleBoxUVs(
      new THREE.BoxGeometry(rampHyp, 0.32, width),
      (rampHyp / 3.0) / baseRepX,
      (width / 3.0) / baseRepY
    );
    const rampMesh = new THREE.Mesh(rampGeo, mats.cobblestone);
    rampMesh.position.set(rx, ry, 0);
    rampMesh.rotation.z = side * -rampAngle;
    rampMesh.receiveShadow = rampMesh.castShadow = true;
    g.add(rampMesh);

    // Side stone curb walls along approach ramps
    for (const rz of [-width / 2 + 0.24, width / 2 - 0.24]) {
      addScaledBox(g, rampLen, 0.85, 0.44, mats.limestone, rx, ry + 0.52, rz);
      addWorldCollider(colliders, g, rx, ry + 0.55, rz, rampLen, 1.1, 0.52);
    }

    if (walkableSurfaces) {
      const p0x = x + side * (span / 2 + rampLen);
      const p1x = x + side * (span / 2);
      const dirX = -side;
      walkableSurfaces.push({
        type: 'ramp',
        isBridge: true,
        p0: new THREE.Vector3(p0x, 0.0, z),
        p1: new THREE.Vector3(p1x, deckTopWorldY, z),
        dir: new THREE.Vector3(dirX, 0, 0),
        perp: new THREE.Vector3(0, 0, 1),
        length: rampLen,
        halfWidth: width * 0.52
      });
    }
  }

  // Heavy dressed-stone abutments on both banks + 2 river piers anchored deep into the riverbed (down to y ≈ -4.2)
  const pierHeight = 4.6;
  const pierY = -pierHeight * 0.5 - 0.12;
  for (const px of [-span * 0.44, span * 0.44]) {
    addScaledBox(g, 3.0, pierHeight, width + 0.8, mats.stone, px, pierY, 0);
  }
  for (const px of [-span * 0.16, span * 0.16]) {
    addScaledBox(g, 1.7, pierHeight, width + 0.65, mats.stone, px, pierY, 0);
    // Pointed cutwater caps on upstream/downstream pier faces
    addScaledBox(g, 1.3, 0.28, width + 0.95, mats.limestone, px, -0.25, 0);
  }

  // Stylized stone arch haunches & fascia beams framing the three river arches
  const archCenters = [-span * 0.30, 0, span * 0.30];
  for (const ac of archCenters) {
    addScaledBox(g, 2.2, 0.38, width + 0.25, mats.limestone, ac, -0.32, 0);
    addScaledBox(g, 2.1, 0.55, width + 0.2, mats.stone, ac - 2.35, -0.56, 0, { rotZ: 0.34 });
    addScaledBox(g, 2.1, 0.55, width + 0.2, mats.stone, ac + 2.35, -0.56, 0, { rotZ: -0.34 });
  }

  // Dressed stone parapet walls + iron bridge lamps
  for (const rz of [-width / 2 + 0.24, width / 2 - 0.24]) {
    addScaledBox(g, span, 1.05, 0.44, mats.limestone, 0, 0.65, rz);
    addWorldCollider(colliders, g, 0, 0.7, rz, span, 1.3, 0.52);
  }
  addGasLampPost(g, mats, lighting, null, -span / 2 + 1.2, 0.2, -width / 2 + 0.24, { intensity: 9, distance: 16 });
  addGasLampPost(g, mats, lighting, null, span / 2 - 1.2, 0.2, width / 2 - 0.24, { intensity: 9, distance: 16 });
  return g;
}

export function addRailTrestleBridge(parent, mats, {
  x = 58,
  y = 0.08,
  z = -56,
  span = 28.0
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);

  // Longitudinal heavy timber deck stringers & guard timbers under rails
  addScaledBox(g, span, 0.38, 2.95, mats.woodDark, 0, -0.15, 0);
  addScaledBox(g, span, 0.16, 0.24, mats.woodWeathered, 0, 0.06, -1.36);
  addScaledBox(g, span, 0.16, 0.24, mats.woodWeathered, 0, 0.06, 1.36);

  // Stone bank abutments anchoring both ends of the trestle into the riverbanks
  for (const ax of [-span / 2 + 1.1, span / 2 - 1.1]) {
    addScaledBox(g, 2.4, 3.8, 3.8, mats.stone, ax, -2.0, 0);
    addScaledBox(g, 2.6, 0.26, 4.0, mats.limestone, ax, -0.18, 0);
  }

  // Heavy timber bents & cross-bracing driven deep into the submerged riverbed (down to y ≈ -4.3)
  const bentH = 4.2;
  const bentY = -0.34 - bentH * 0.5;
  for (let bx = -span / 2 + 3.8; bx <= span / 2 - 3.8; bx += 3.8) {
    // Vertical + slightly battered outer trestle posts
    addScaledBox(g, 0.34, bentH, 0.34, mats.woodDark, bx, bentY, -1.18);
    addScaledBox(g, 0.34, bentH, 0.34, mats.woodDark, bx, bentY, 1.18);
    // Horizontal cap & mid-level tie beams
    addScaledBox(g, 0.36, 0.30, 3.1, mats.woodDark, bx, -0.45, 0);
    addScaledBox(g, 0.22, 0.22, 2.75, mats.woodWeathered, bx, -1.65, 0);
    // Diagonal X-bracing between posts
    addScaledBox(g, 0.16, 0.16, 2.85, mats.woodWeathered, bx, -1.05, 0, { rotX: 0.44 });
    addScaledBox(g, 0.16, 0.16, 2.85, mats.woodWeathered, bx, -1.05, 0, { rotX: -0.44 });
  }
  return g;
}

// =============================================================================
// 7. ATLANTIC HARBOR PORT KIT (Seawall, Piers, Cranes, Moored Steamship + Invisible Sea Wall!)
// =============================================================================
export function addHarborSeawallAndBarriers(parent, mats, colliders, {
  coastX = 315,
  harborMinZ = -80,
  harborMaxZ = 80,
  pierOpenings = [], // [{ minZ, maxZ }] where piers attach (no seawall barrier right across pier entrance)
  getCoastlineXFn = null
} = {}) {
  const g = new THREE.Group();
  parent.add(g);

  // Massive dressed-stone harbor seawall along X = coastX
  const totalZ = harborMaxZ - harborMinZ;
  const midZ = (harborMinZ + harborMaxZ) * 0.5;
  addScaledBox(g, 3.2, 4.4, totalZ, mats.stone, coastX - 1.2, -1.9, midZ, { cast: false });
  // Stone quay coping ledge at y = 0.16
  addScaledBox(g, 2.6, 0.32, totalZ, mats.limestone, coastX - 1.0, 0.16, midZ, { cast: false });

  // Sort pier openings so we place visible safety bollards/chains AND invisible ocean barriers cleanly between them
  const sorted = [...pierOpenings].sort((a, b) => a.minZ - b.minZ);
  const segments = [];
  let cursorZ = harborMinZ;
  for (const op of sorted) {
    if (op.minZ > cursorZ) segments.push({ z0: cursorZ, z1: op.minZ });
    cursorZ = Math.max(cursorZ, op.maxZ);
  }
  if (cursorZ < harborMaxZ) segments.push({ z0: cursorZ, z1: harborMaxZ });

  for (const seg of segments) {
    const segLen = seg.z1 - seg.z0;
    const segMid = (seg.z0 + seg.z1) * 0.5;

    // Low iron bollards & waterfront safety chain/rail
    for (let bz = seg.z0 + 1.2; bz <= seg.z1 - 1.2; bz += 4.2) {
      const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 0.85, 8), mats.iron);
      bollard.position.set(coastX - 0.35, 0.58, bz);
      bollard.castShadow = true;
      g.add(bollard);
    }
    addScaledBox(g, 0.08, 0.08, segLen, mats.iron, coastX - 0.35, 0.88, segMid, { cast: false });

    // Invisible wall right along seawall edge so player can NEVER jump into the Atlantic!
    if (colliders) {
      colliders.push(new THREE.Box3(
        new THREE.Vector3(coastX - 0.45, -1.0, seg.z0),
        new THREE.Vector3(coastX + 0.55, 8.0, seg.z1)
      ));
    }
  }

  // Invisible coastal barriers extending North & South along the open Atlantic beaches (-316..-80 and +80..+316)
  if (colliders) {
    for (let z = -316; z < harborMinZ; z += 12) {
      const zNext = Math.min(harborMinZ, z + 12);
      const zMid = (z + zNext) * 0.5;
      const cx = (getCoastlineXFn ? getCoastlineXFn(zMid) : coastX) - 2.5;
      colliders.push(new THREE.Box3(
        new THREE.Vector3(cx - 0.9, -4.0, z),
        new THREE.Vector3(cx + 0.9, 14.0, zNext)
      ));
    }
    for (let z = harborMaxZ; z < 316; z += 12) {
      const zNext = Math.min(316, z + 12);
      const zMid = (z + zNext) * 0.5;
      const cx = (getCoastlineXFn ? getCoastlineXFn(zMid) : coastX) - 2.5;
      colliders.push(new THREE.Box3(
        new THREE.Vector3(cx - 0.9, -4.0, z),
        new THREE.Vector3(cx + 0.9, 14.0, zNext)
      ));
    }
  }

  return g;
}

export function addHarborPier(parent, mats, lighting, colliders, walkableSurfaces, {
  coastX = 315,
  z = 0,
  length = 34,
  width = 8.4,
  deckY = 0.24
} = {}) {
  const g = new THREE.Group();
  g.position.set(coastX, 0, z);
  parent.add(g);

  // Heavy weathered plank wharf deck extending from X=0 to X=length
  addScaledBox(g, length + 0.6, 0.28, width, mats.woodWeathered, length / 2, deckY, 0);
  addWalkableFloor(walkableSurfaces, g, length / 2, 0, length + 1.0, width, deckY + 0.14);

  // Heavy timber pilings driven down into the Atlantic seabed
  const pilingGeo = new THREE.CylinderGeometry(0.24, 0.28, 4.8, 8);
  for (let px = 2.5; px <= length - 1.0; px += 4.5) {
    for (const pz of [-width / 2 + 0.45, 0, width / 2 - 0.45]) {
      const pile = new THREE.Mesh(pilingGeo, mats.woodDark);
      pile.position.set(px, deckY - 2.35, pz);
      pile.castShadow = true;
      g.add(pile);
    }
  }

  // Timber bumper curbs & mooring bollards along pier perimeter
  addScaledBox(g, length, 0.22, 0.28, mats.woodDark, length / 2, deckY + 0.22, -width / 2 + 0.14);
  addScaledBox(g, length, 0.22, 0.28, mats.woodDark, length / 2, deckY + 0.22, width / 2 - 0.14);
  addScaledBox(g, 0.28, 0.22, width, mats.woodDark, length - 0.14, deckY + 0.22, 0);

  for (let px = 5.0; px <= length - 2.0; px += 8.0) {
    for (const pz of [-width / 2 + 0.5, width / 2 - 0.5]) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.72, 8), mats.iron);
      b.position.set(px, deckY + 0.48, pz);
      g.add(b);
    }
  }

  // Pier-end harbor lamp posts
  addGasLampPost(g, mats, lighting, colliders, length - 1.5, deckY + 0.14, -width / 2 + 0.9, { intensity: 12, distance: 20 });
  addGasLampPost(g, mats, lighting, colliders, length - 1.5, deckY + 0.14, width / 2 - 0.9, { intensity: 12, distance: 20 });

  // INVISIBLE WALLS around the 3 ocean-facing sides of the pier so the player can walk all the way out
  // and admire the Atlantic & ships, but NEVER jump into the sea!
  addWorldCollider(colliders, g, length / 2, 3.8, -width / 2 - 0.15, length + 0.6, 8.0, 0.45);
  addWorldCollider(colliders, g, length / 2, 3.8, width / 2 + 0.15, length + 0.6, 8.0, 0.45);
  addWorldCollider(colliders, g, length + 0.15, 3.8, 0, 0.45, 8.0, width + 0.6);

  return g;
}

export function addDockCrane(parent, mats, colliders, x, y, z, rotY = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Heavy iron/timber crane pedestal & boom
  addScaledBox(g, 1.9, 1.2, 1.9, mats.iron, 0, 0.6, 0);
  addScaledBox(g, 0.42, 6.2, 0.42, mats.woodDark, 0, 3.8, 0);
  // Angled jib arm reaching over water (+X)
  addScaledBox(g, 6.8, 0.34, 0.34, mats.woodDark, 2.7, 7.6, 0, { rotZ: 0.46 });
  addScaledBox(g, 4.4, 0.12, 0.12, mats.iron, 2.1, 6.8, 0, { rotZ: 0.08 });
  // Hanging cable & cargo crate
  addScaledBox(g, 0.06, 4.2, 0.06, mats.iron, 5.4, 6.8, 0);
  addScaledBox(g, 1.25, 1.25, 1.25, mats.woodWarm, 5.4, 4.3, 0);

  addWorldCollider(colliders, g, 0, 2.0, 0, 2.1, 4.0, 2.1);
  return g;
}

export function addDockedSteamship(parent, mats, smokePuffs, {
  x = 342,
  y = -1.65,
  z = 11.5,
  rotY = Math.PI / 2
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  // Stylized 1880s Atlantic Iron-Hull Steam-Packet Ship (~34m long, 8.0m beam)
  // Extruded clean boat-hull polygon (pointed bow at +X, gently tapered rounded transom stern at -X)
  const makeHullGeo = (height, inset = 0) => {
    const bw = 4.0 - inset;
    const s = new THREE.Shape();
    s.moveTo(-14.2 + inset, -bw * 0.72);
    s.lineTo(-15.4 + inset, -bw * 0.42);
    s.lineTo(-15.4 + inset, bw * 0.42);
    s.lineTo(-14.2 + inset, bw * 0.72);
    s.lineTo(-9.5, bw);
    s.lineTo(10.5, bw);
    s.lineTo(15.2 - inset * 0.6, bw * 0.48);
    s.lineTo(18.2 - inset, 0);
    s.lineTo(15.2 - inset * 0.6, -bw * 0.48);
    s.lineTo(10.5, -bw);
    s.lineTo(-9.5, -bw);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    return geo;
  };

  const lowerHull = new THREE.Mesh(makeHullGeo(1.5, 0.12), mats.hullRed);
  lowerHull.position.y = -0.2;
  lowerHull.castShadow = lowerHull.receiveShadow = true;
  g.add(lowerHull);

  const upperHull = new THREE.Mesh(makeHullGeo(2.85, 0), mats.hullDark);
  upperHull.position.y = 1.25;
  upperHull.castShadow = upperHull.receiveShadow = true;
  g.add(upperHull);

  // Timber main deck matching hull silhouette cleanly
  const mainDeck = new THREE.Mesh(makeHullGeo(0.24, 0.25), mats.woodWeathered);
  mainDeck.position.y = 4.02;
  mainDeck.receiveShadow = true;
  g.add(mainDeck);

  // Cream upper deckhouse & bridge pilothouse
  addScaledBox(g, 14.5, 2.5, 5.6, mats.woodClapboard, -0.8, 5.4, 0);
  addScaledBox(g, 15.0, 0.22, 6.0, mats.woodDark, -0.8, 6.72, 0);
  addScaledBox(g, 4.2, 2.2, 4.4, mats.woodClapboard, 3.6, 7.85, 0);
  addScaledBox(g, 4.6, 0.22, 4.8, mats.slateRoof, 3.6, 9.0, 0);

  // Warm glowing cabin portholes & bridge windows
  addScaledBox(g, 3.2, 0.9, 4.48, mats.windowLitWarm, 3.6, 8.0, 0, { cast: false });
  for (let px = -6.5; px <= 5.0; px += 2.3) {
    addScaledBox(g, 0.72, 0.72, 5.68, mats.windowLitAmber, px, 5.55, 0, { cast: false });
    addScaledBox(g, 0.55, 0.55, 8.18, mats.windowLitWarm, px, 2.95, 0, { cast: false });
  }

  // Twin tall red-and-black iron funnels (smokestacks)
  const funnelPositions = [-0.6, -4.6];
  const puffGeo = new THREE.DodecahedronGeometry(0.85, 0);
  const smokeMat = new THREE.MeshStandardMaterial({
    color: 0xc2bdb6,
    roughness: 1.0,
    transparent: true,
    opacity: 0.34,
    depthWrite: false
  });
  for (let i = 0; i < funnelPositions.length; i++) {
    const fx = funnelPositions[i];
    const fLow = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.84, 4.6, 12), mats.hullRed);
    fLow.position.set(fx, 9.0, 0);
    fLow.castShadow = true;
    g.add(fLow);
    const fTop = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.76, 1.35, 12), mats.iron);
    fTop.position.set(fx, 11.8, 0);
    g.add(fTop);

    if (smokePuffs) {
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(puffGeo, smokeMat);
        puff.userData.skipMerge = true;
        g.add(puff);
        smokePuffs.push({
          mesh: puff,
          baseX: fx,
          baseY: 12.7,
          baseZ: 0,
          phase: p / 3 + i * 0.45,
          speed: 0.16,
          rise: 8.5,
          driftX: -2.0,
          driftZ: -6.5,
          baseScale: 0.82
        });
      }
    }
  }

  // Forward & Aft cargo masts with cross-booms
  for (const mx of [9.6, -10.5]) {
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.28, 15.5, 8), mats.woodWarm);
    mast.position.set(mx, 11.5, 0);
    mast.castShadow = true;
    g.add(mast);
    addScaledBox(g, 0.18, 0.18, 6.2, mats.woodDark, mx, 13.8, 0);
  }

  // Twin lifeboats hanging on davits
  for (const lz of [-3.2, 3.2]) {
    addScaledBox(g, 3.4, 0.72, 1.15, mats.clothCream, -4.5, 7.15, lz);
  }

  return g;
}

// =============================================================================
// 11. TIER-DISTINCT CARAVAN STAGING YARDS (Port City / Railhead / Frontier)
// =============================================================================
export function addCaravanStagingYard(parent, mats, lighting, {
  x = 0,
  y = 0,
  z = 0,
  rotY = 0,
  tier = 'frontier_settlement',
  townName = '',
  colliders = null
} = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.rotation.y = rotY;
  parent.add(g);

  const isPort = tier === 'port_city';
  const isRail = tier === 'railhead_town';
  const width = isPort ? 20.0 : isRail ? 14.4 : 9.2;
  const depth = isPort ? 12.0 : isRail ? 9.6 : 6.4;
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const sideLen = isPort || isRail ? depth : depth * 0.55;
  const sideCenterZ = isPort || isRail ? 0 : -halfD + sideLen * 0.5;

  // Ground apron for Port Cities (cobblestone) and Railheads (stone/gravel pad)
  if (isPort) {
    const apronGeo = scaleBoxUVs(new THREE.BoxGeometry(width, 0.08, depth), width / 3.4, depth / 3.4);
    const apron = new THREE.Mesh(apronGeo, mats.cobblestoneRoad || mats.cobblestone || mats.stone);
    apron.position.y = 0.03;
    apron.receiveShadow = true;
    apron.castShadow = false;
    g.add(apron);
  } else if (isRail) {
    const apron = new THREE.Mesh(new THREE.BoxGeometry(width, 0.06, depth), mats.stone);
    apron.position.y = 0.02;
    apron.receiveShadow = true;
    apron.castShadow = false;
    g.add(apron);
  }

  const railMat = isPort ? mats.woodDark : (mats.woodWeathered || mats.woodWarm);
  const postMat = isPort ? mats.limestone : mats.woodDark;

  const addFenceRun = (cx, cz, len, axis, isStoneWall) => {
    const alongX = axis === 'x';
    if (isStoneWall) {
      // Grand port city dressed-stone low wall + timber top rail
      addScaledBox(g, alongX ? len : 0.42, 0.58, alongX ? 0.42 : len, mats.limestone || mats.stone, cx, 0.29, cz);
      addScaledBox(g, alongX ? len + 0.08 : 0.48, 0.12, alongX ? 0.48 : len + 0.08, mats.stone, cx, 0.62, cz, { cast: false });
      addScaledBox(g, alongX ? len : 0.14, 0.12, alongX ? 0.14 : len, mats.woodDark, cx, 1.12, cz);
    } else {
      // Split-rail timber fence (2 horizontal rails)
      addScaledBox(g, alongX ? len : 0.12, 0.11, alongX ? 0.12 : len, railMat, cx, 0.50, cz);
      addScaledBox(g, alongX ? len : 0.12, 0.11, alongX ? 0.12 : len, railMat, cx, 1.02, cz);
    }

    const postSpacing = isPort ? 3.2 : 2.6;
    const count = Math.max(2, Math.round(len / postSpacing));
    for (let i = 0; i <= count; i++) {
      const offset = -len * 0.5 + (i / count) * len;
      const px = alongX ? cx + offset : cx;
      const pz = alongX ? cz : cz + offset;
      if (isStoneWall) {
        addScaledBox(g, 0.46, 1.32, 0.46, postMat, px, 0.66, pz);
        addScaledBox(g, 0.54, 0.10, 0.54, mats.stone, px, 1.35, pz, { cast: false });
      } else {
        addScaledBox(g, 0.16, 1.28, 0.16, postMat, px, 0.64, pz);
      }
    }

    if (colliders) {
      const cw = alongX ? len + 0.24 : (isStoneWall ? 0.56 : 0.30);
      const cd = alongX ? (isStoneWall ? 0.56 : 0.30) : len + 0.24;
      addWorldCollider(colliders, g, cx, 0.68, cz, cw, 1.38, cd);
    }
  };

  // Back wall/fence (-Z) and Left/Right side walls (-X, +X); Front (+Z) stays wide open for wagons!
  addFenceRun(0, -halfD, width, 'x', isPort);
  addFenceRun(-halfW, sideCenterZ, sideLen, 'z', isPort);
  addFenceRun(halfW, sideCenterZ, sideLen, 'z', isPort);

  // Entrance lantern posts (Port City gets grand twin gate pillars; Railhead gets 1 corner lantern post)
  if (isPort) {
    for (const sx of [-halfW, halfW]) {
      addScaledBox(g, 0.54, 3.25, 0.54, mats.limestone || mats.stone, sx, 1.62, halfD);
      addScaledBox(g, 0.64, 0.14, 0.64, mats.stone, sx, 3.30, halfD, { cast: false });
      const armDir = sx < 0 ? 1 : -1;
      addScaledBox(g, 0.65, 0.12, 0.12, mats.iron || mats.woodDark, sx + armDir * 0.32, 3.05, halfD);
      addLantern(g, mats, lighting, sx + armDir * 0.58, 2.75, halfD, { intensity: 12, distance: 20 });
      if (colliders) addWorldCollider(colliders, g, sx, 1.65, halfD, 0.68, 3.3, 0.68);
    }
  } else if (isRail) {
    const lx = -halfW;
    addScaledBox(g, 0.20, 3.2, 0.20, mats.woodDark, lx, 1.6, halfD);
    addScaledBox(g, 0.68, 0.12, 0.12, mats.woodDark, lx + 0.28, 3.05, halfD);
    addLantern(g, mats, lighting, lx + 0.55, 2.76, halfD, { intensity: 10, distance: 17 });
    if (colliders) addWorldCollider(colliders, g, lx, 1.6, halfD, 0.34, 3.2, 0.34);
  }

  // Tier-appropriate Signboard mounted cleanly at the back fence (-halfD)
  const signW = isPort ? 5.6 : isRail ? 4.2 : 3.0;
  const signH = isPort ? 1.15 : isRail ? 0.92 : 0.72;
  const signY = isPort ? 2.55 : isRail ? 2.25 : 1.88;
  const titleText = isPort
    ? `${(townName || 'PORT').toUpperCase()} CARAVAN DEPOT`
    : isRail
      ? 'CARAVAN STAGING POST'
      : 'TRAIL TURNOUT';
  const subText = isPort
    ? 'WESTWARD OUTFITTING · WAGONS · ESCORTS'
    : isRail
      ? 'WAGONS · OUTRIDERS · DEPARTURES'
      : 'CARAVAN MUSTER POINT';
  const signTex = createSignTexture(titleText, subText, {
    bg: isPort ? '#222b38' : isRail ? '#3a2a1d' : '#4a3624',
    fg: isPort ? '#f4e3bc' : '#f2dfc0',
    border: isPort ? '#c5a055' : '#8a6b48'
  });
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.78 });
  const signPostOff = signW * 0.42;
  for (const spx of [-signPostOff, signPostOff]) {
    addScaledBox(g, 0.16, signY + 0.35, 0.16, mats.woodDark, spx, (signY + 0.35) * 0.5, -halfD + 0.16);
  }
  addScaledBox(g, signW + 0.16, signH + 0.14, 0.14, mats.woodDark, 0, signY, -halfD + 0.16);
  const signFace = new THREE.Mesh(new THREE.PlaneGeometry(signW, signH), signMat);
  signFace.position.set(0, signY, -halfD + 0.25);
  g.add(signFace);

  return g;
}
