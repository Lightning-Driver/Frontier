import * as THREE from 'three';

/**
 * Lightweight deterministic PRNG so every tree variant and placement is reproducible.
 */
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic string hash for unique per-species geometry seeds.
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Applies a subtle vertical vertex-color gradient to a geometry (e.g. shaded underside -> sunlit crown, or snow caps).
 */
function applyVerticalVertexColors(geo, minY, maxY, lowColorHex, highColorHex, bias = 0.0) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const cLow = new THREE.Color(lowColorHex);
  const cHigh = new THREE.Color(highColorHex);
  const cTmp = new THREE.Color();
  const invRange = 1.0 / Math.max(0.001, maxY - minY);

  for (let i = 0; i < count; i++) {
    const y = pos.getY(i);
    let t = (y - minY) * invRange + bias;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    cTmp.copy(cLow).lerp(cHigh, t);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Merges an array of non-indexed or indexed BufferGeometries (position + normal + optional vertex color)
 * into one BufferGeometry. Keeps zero external dependency beyond core 'three'.
 */
function mergeGeometries(geometries) {
  let hasColors = false;
  const nonIndexed = geometries.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    if (ni.attributes.color) hasColors = true;
    return ni;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = hasColors ? new Float32Array(totalVerts * 3) : null;
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    positions.set(pos, offset);
    normals.set(norm, offset);
    if (hasColors) {
      if (g.attributes.color) {
        colors.set(g.attributes.color.array, offset);
      } else {
        colors.fill(1.0, offset, offset + pos.length);
      }
    }
    offset += pos.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (hasColors) {
    merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return merged;
}

const _upVec = new THREE.Vector3(0, 1, 0);

/**
 * Creates a tapered branch cylinder oriented from point A to point B.
 */
function createBranchSegment(start, end, radiusBottom, radiusTop, radialSegments = 6) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const rawLen = dir.length();
  const length = Math.max(0.05, rawLen);
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, radialSegments, 1);
  geo.translate(0, length / 2, 0);
  if (rawLen > 1e-4) {
    dir.divideScalar(rawLen);
  } else {
    dir.set(0, 1, 0);
  }
  const quat = new THREE.Quaternion().setFromUnitVectors(_upVec, dir);
  geo.applyQuaternion(quat);
  geo.translate(start.x, start.y, start.z);
  return geo;
}

/**
 * Helper to create a shaded stylized foliage puff at a world position.
 */
function createFoliagePuff(radius, scaleX, scaleY, scaleZ, x, y, z, rotY, shadeLow = 0xc6cbc4, shadeHigh = 0xffffff) {
  const f = new THREE.DodecahedronGeometry(radius, 0);
  f.scale(scaleX, scaleY, scaleZ);
  f.rotateY(rotY);
  applyVerticalVertexColors(f, -radius * scaleY, radius * scaleY, shadeLow, shadeHigh);
  f.translate(x, y, z);
  return f;
}

// =============================================================================
// 1. BROADLEAF ARCHETYPE (Oaks, Maples, Hickories, Elms, Cottonwoods, Live Oaks, Mesquite)
// =============================================================================
function buildBroadleafVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const trunkH = config.trunkHeight * (0.88 + rand() * 0.24);
  const baseR = config.trunkRadius;
  const leanX = (rand() - 0.5) * config.trunkLean;
  const leanZ = (rand() - 0.5) * config.trunkLean;
  const squash = config.canopySquash ?? 0.82;
  const startFrac = config.branchStartFrac ?? 0.58;
  const multiStem = config.multiStem || 1;

  // Optional flared root buttresses for massive trees (cottonwoods, live oaks, bur oaks)
  if (config.flaredRoots) {
    const rootCount = 4;
    for (let r = 0; r < rootCount; r++) {
      const ang = (r / rootCount) * Math.PI * 2 + rand() * 0.6;
      const rStart = new THREE.Vector3(Math.cos(ang) * baseR * 0.35, trunkH * 0.16, Math.sin(ang) * baseR * 0.35);
      const rEnd = new THREE.Vector3(Math.cos(ang) * baseR * 1.95, -0.32, Math.sin(ang) * baseR * 1.95);
      woodParts.push(createBranchSegment(rStart, rEnd, baseR * 0.42, baseR * 0.18, 5));
    }
  }

  for (let stem = 0; stem < multiStem; stem++) {
    const stemAngle = (stem / Math.max(1, multiStem)) * Math.PI * 2 + rand() * 0.8;
    const stemSpread = multiStem > 1 ? 0.55 + rand() * 0.45 : 0;
    const sH = trunkH * (stem === 0 ? 1.0 : 0.78 + rand() * 0.22);
    const sR = baseR * (multiStem > 1 ? 0.74 : 1.0);
    const sLeanX = leanX + Math.cos(stemAngle) * stemSpread;
    const sLeanZ = leanZ + Math.sin(stemAngle) * stemSpread;

    const p0 = new THREE.Vector3(0, -0.25, 0);
    const pMid = new THREE.Vector3(sLeanX * 0.45, sH * 0.54, sLeanZ * 0.45);
    const pTop = new THREE.Vector3(sLeanX, sH, sLeanZ);

    woodParts.push(createBranchSegment(p0, pMid, sR * 1.16, sR * 0.82, 7));
    woodParts.push(createBranchSegment(pMid, pTop, sR * 0.82, sR * 0.5, 6));

    const branchCount = Math.max(3, Math.round(config.branchCount / (multiStem > 1 ? 1.35 : 1)));
    for (let i = 0; i < branchCount; i++) {
      const frac = startFrac + (i / Math.max(1, branchCount - 1)) * (1.0 - startFrac);
      const origin = new THREE.Vector3().lerpVectors(p0, pTop, frac);
      const angle = (i / branchCount) * Math.PI * 2 + stem * 1.1 + (rand() - 0.5) * 0.65;
      const pitch = config.branchPitch + (rand() - 0.5) * 0.26;
      const len = config.branchLength * (0.76 + rand() * 0.42) * (1.14 - frac * 0.24);

      const tip = new THREE.Vector3(
        origin.x + Math.cos(angle) * Math.cos(pitch) * len,
        origin.y + Math.sin(pitch) * len,
        origin.z + Math.sin(angle) * Math.cos(pitch) * len
      );

      const bRad = sR * (0.48 - frac * 0.14);
      woodParts.push(createBranchSegment(origin, tip, bRad, bRad * 0.42, 5));

      // Secondary sub-branch for rich silhouette
      const subOrigin = new THREE.Vector3().lerpVectors(origin, tip, 0.55);
      const subAngle = angle + (rand() > 0.5 ? 0.68 : -0.68);
      const subLen = len * 0.58;
      const subPitch = Math.max(0.15, pitch + (config.vaseCrown ? 0.22 : 0.08));
      const subTip = new THREE.Vector3(
        subOrigin.x + Math.cos(subAngle) * Math.cos(subPitch) * subLen,
        subOrigin.y + Math.sin(subPitch) * subLen,
        subOrigin.z + Math.sin(subAngle) * Math.cos(subPitch) * subLen
      );
      woodParts.push(createBranchSegment(subOrigin, subTip, bRad * 0.55, bRad * 0.22, 4));

      if (config.foliageRadius > 0) {
        const r1 = config.foliageRadius * (0.82 + rand() * 0.36);
        foliageParts.push(
          createFoliagePuff(r1, 1.14, squash, 1.14, tip.x, tip.y + 0.16, tip.z, rand() * Math.PI)
        );
        const r2 = config.foliageRadius * (0.64 + rand() * 0.28);
        foliageParts.push(
          createFoliagePuff(r2, 1.08, squash * 0.94, 1.08, subTip.x, subTip.y + 0.12, subTip.z, rand() * Math.PI)
        );
      }
    }

    // Crown canopy cap at trunk top
    if (config.foliageRadius > 0) {
      const capScale = config.crownCapScale ?? 1.15;
      const capR = config.foliageRadius * capScale;
      foliageParts.push(
        createFoliagePuff(
          capR,
          1.16,
          squash * 1.05,
          1.16,
          pTop.x,
          pTop.y + config.foliageRadius * (config.vaseCrown ? 0.72 : 0.48),
          pTop.z,
          rand() * Math.PI
        )
      );
    }
  }

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: foliageParts.length ? mergeGeometries(foliageParts) : null
  };
}

// =============================================================================
// 2. BIRCH / ASPEN ARCHETYPE (Slender White/Cinnamon Trunks, Clustered Stems, Airy High Crowns)
// =============================================================================
function buildBirchAspenVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const minStems = config.minStems || 1;
  const maxStems = config.maxStems || 1;
  const stemCount = minStems + Math.floor(rand() * (maxStems - minStems + 0.99));
  const baseH = config.trunkHeight * (0.88 + rand() * 0.24);
  const baseR = config.trunkRadius;

  for (let s = 0; s < stemCount; s++) {
    const sAng = (s / Math.max(1, stemCount)) * Math.PI * 2 + rand() * 0.9;
    const sSpread = stemCount > 1 ? 0.55 + rand() * 0.75 : 0;
    const sH = baseH * (s === 0 ? 1.0 : 0.76 + rand() * 0.24);
    const sR = baseR * (s === 0 ? 1.0 : 0.78 + rand() * 0.18);

    const leanX = Math.cos(sAng) * sSpread + (rand() - 0.5) * config.trunkLean;
    const leanZ = Math.sin(sAng) * sSpread + (rand() - 0.5) * config.trunkLean;

    const p0 = new THREE.Vector3(Math.cos(sAng) * (stemCount > 1 ? 0.14 : 0), -0.25, Math.sin(sAng) * (stemCount > 1 ? 0.14 : 0));
    const p1 = new THREE.Vector3(leanX * 0.38, sH * 0.46, leanZ * 0.38);
    const p2 = new THREE.Vector3(leanX * 0.85, sH * 0.78, leanZ * 0.85);
    const pTop = new THREE.Vector3(leanX, sH, leanZ);

    woodParts.push(createBranchSegment(p0, p1, sR * 1.12, sR * 0.82, 6));
    woodParts.push(createBranchSegment(p1, p2, sR * 0.82, sR * 0.52, 6));
    woodParts.push(createBranchSegment(p2, pTop, sR * 0.52, sR * 0.22, 5));

    const branchCount = Math.max(4, Math.round((config.branchCount || 6) / (stemCount > 1 ? 1.2 : 1)));
    for (let i = 0; i < branchCount; i++) {
      const frac = 0.48 + (i / Math.max(1, branchCount - 1)) * 0.46;
      const origin = frac < 0.78
        ? new THREE.Vector3().lerpVectors(p1, p2, Math.max(0, (frac - 0.46) / 0.32))
        : new THREE.Vector3().lerpVectors(p2, pTop, (frac - 0.78) / 0.22);

      const angle = (i / branchCount) * Math.PI * 2 + s * 1.4 + (rand() - 0.5) * 0.75;
      const pitch = 0.52 + rand() * 0.36;
      const len = config.branchLength * (0.72 + rand() * 0.42) * (1.2 - frac * 0.48);

      const tip = new THREE.Vector3(
        origin.x + Math.cos(angle) * Math.cos(pitch) * len,
        origin.y + Math.sin(pitch) * len,
        origin.z + Math.sin(angle) * Math.cos(pitch) * len
      );

      const bRad = sR * (0.38 - frac * 0.14);
      woodParts.push(createBranchSegment(origin, tip, bRad, bRad * 0.32, 4));

      const fR = config.foliageRadius * (0.74 + rand() * 0.38) * (1.1 - frac * 0.22);
      foliageParts.push(
        createFoliagePuff(fR, 0.96, 1.12, 0.96, tip.x, tip.y + 0.15, tip.z, rand() * Math.PI, 0xd4d8cc, 0xffffff)
      );
    }

    // Slender luminous spire top tuft
    const topR = config.foliageRadius * 0.92;
    foliageParts.push(
      createFoliagePuff(topR, 0.92, 1.24, 0.92, pTop.x, pTop.y + topR * 0.55, pTop.z, rand() * Math.PI, 0xd6dace, 0xffffff)
    );
  }

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: mergeGeometries(foliageParts)
  };
}

// =============================================================================
// 3. WEEPING WILLOW ARCHETYPE (Arched Limbs + Hanging Drooping Curtain Foliage)
// =============================================================================
function buildWillowVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const trunkH = config.trunkHeight * (0.9 + rand() * 0.22);
  const baseR = config.trunkRadius;
  const leanX = (rand() - 0.5) * config.trunkLean;
  const leanZ = (rand() - 0.5) * config.trunkLean;

  const p0 = new THREE.Vector3(0, -0.25, 0);
  const pMid = new THREE.Vector3(leanX * 0.5, trunkH * 0.55, leanZ * 0.5);
  const pTop = new THREE.Vector3(leanX, trunkH, leanZ);

  woodParts.push(createBranchSegment(p0, pMid, baseR * 1.25, baseR * 0.86, 7));
  woodParts.push(createBranchSegment(pMid, pTop, baseR * 0.86, baseR * 0.56, 6));

  // Arching limbs radiating outward with long drooping willow curtains
  const limbs = config.branchCount || 7;
  for (let i = 0; i < limbs; i++) {
    const angle = (i / limbs) * Math.PI * 2 + (rand() - 0.5) * 0.45;
    const origin = new THREE.Vector3().lerpVectors(pMid, pTop, 0.45 + rand() * 0.55);
    const len = config.branchLength * (0.82 + rand() * 0.34);

    // Arch apex rising outward, then drooping tip curving down
    const apex = new THREE.Vector3(
      origin.x + Math.cos(angle) * len * 0.62,
      origin.y + len * 0.52,
      origin.z + Math.sin(angle) * len * 0.62
    );
    const tip = new THREE.Vector3(
      origin.x + Math.cos(angle) * len * 1.12,
      origin.y + len * 0.16,
      origin.z + Math.sin(angle) * len * 1.12
    );

    woodParts.push(createBranchSegment(origin, apex, baseR * 0.44, baseR * 0.24, 5));
    woodParts.push(createBranchSegment(apex, tip, baseR * 0.24, baseR * 0.11, 4));

    // Upper domed shoulder puff
    const domeR = config.foliageRadius * (0.76 + rand() * 0.26);
    foliageParts.push(
      createFoliagePuff(domeR, 1.12, 0.78, 1.12, apex.x, apex.y + 0.35, apex.z, rand() * Math.PI, 0xb8c8ae, 0xffffff)
    );

    // 2 cascading vertical drooping foliage curtains per arching limb
    for (let c = 0; c < 2; c++) {
      const cPos = c === 0 ? tip : new THREE.Vector3().lerpVectors(apex, tip, 0.52);
      const dropH = (2.4 + rand() * 1.8) * (c === 0 ? 1.05 : 0.85);
      const dropR = config.foliageRadius * (0.48 + rand() * 0.18);
      const curtain = new THREE.ConeGeometry(dropR, dropH, 6, 1);
      // Invert cone subtly or use elongated tapered cylinder for soft hanging fronds
      curtain.scale(1.0, 1.0, 1.0);
      curtain.rotateX(Math.PI); // Point downward like weeping fronds!
      applyVerticalVertexColors(curtain, -dropH * 0.5, dropH * 0.5, 0xadbca2, 0xf6faee);
      curtain.translate(
        cPos.x + (rand() - 0.5) * 0.55,
        cPos.y - dropH * 0.36,
        cPos.z + (rand() - 0.5) * 0.55
      );
      foliageParts.push(curtain);
    }
  }

  // Broad soft willow crown cap
  foliageParts.push(
    createFoliagePuff(
      config.foliageRadius * 1.25,
      1.26,
      0.72,
      1.26,
      pTop.x,
      pTop.y + 1.35,
      pTop.z,
      rand() * Math.PI,
      0xc4d2ba,
      0xffffff
    )
  );

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: mergeGeometries(foliageParts)
  };
}

// =============================================================================
// 4. CONIFER / PINE / SPRUCE / FIR / LARCH / PONDEROSA ARCHETYPE
// =============================================================================
function buildConiferVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const totalH = config.trunkHeight * (0.88 + rand() * 0.24);
  const baseR = config.trunkRadius;
  const leanX = (rand() - 0.5) * config.trunkLean;
  const leanZ = (rand() - 0.5) * config.trunkLean;

  const p0 = new THREE.Vector3(0, -0.25, 0);
  const pTop = new THREE.Vector3(leanX, totalH, leanZ);
  woodParts.push(createBranchSegment(p0, pTop, baseR, baseR * 0.14, 7));

  // Special style: Western Ponderosa Pine — tall bare cinnamon trunk + high layered flat-topped tufted pine plates!
  if (config.crownStyle === 'ponderosa') {
    const startFrac = config.startFrac ?? 0.52;
    const limbCount = 7;
    for (let i = 0; i < limbCount; i++) {
      const progress = i / (limbCount - 1);
      const frac = startFrac + progress * 0.44;
      const origin = new THREE.Vector3().lerpVectors(p0, pTop, frac);
      const angle = i * 2.399 + rand() * 0.45; // Golden angle spiral
      const len = config.branchLength * (1.18 - progress * 0.52) * (0.86 + rand() * 0.28);
      const pitch = 0.08 + progress * 0.24 + (rand() - 0.5) * 0.12;
      const tip = new THREE.Vector3(
        origin.x + Math.cos(angle) * Math.cos(pitch) * len,
        origin.y + Math.sin(pitch) * len,
        origin.z + Math.sin(angle) * Math.cos(pitch) * len
      );
      const bRad = baseR * (0.38 - progress * 0.18);
      woodParts.push(createBranchSegment(origin, tip, bRad, bRad * 0.34, 5));

      // Flat layered ponderosa pine needle cushion at limb tip
      const padR = config.foliageRadius * (1.05 - progress * 0.28) * (0.88 + rand() * 0.24);
      foliageParts.push(
        createFoliagePuff(padR, 1.32, 0.52, 1.32, tip.x, tip.y + padR * 0.18, tip.z, rand() * Math.PI, 0xb8c0b4, 0xffffff)
      );
    }

    // Broad flat-domed ponderosa crown plate
    foliageParts.push(
      createFoliagePuff(
        config.foliageRadius * 1.18,
        1.38,
        0.58,
        1.38,
        pTop.x,
        pTop.y + 0.35,
        pTop.z,
        rand() * Math.PI,
        0xc2c8be,
        0xffffff
      )
    );

    return {
      woodGeo: mergeGeometries(woodParts),
      foliageGeo: mergeGeometries(foliageParts)
    };
  }

  // Standard & Snow-Capped Tiered Conifers (Spruce, White Pine, Alpine Fir, Lodgepole, Hemlock, Larch)
  const startFrac = config.startFrac ?? 0.30;
  const lowerBranchCount = startFrac > 0.4 ? 4 : 3;
  for (let i = 0; i < lowerBranchCount; i++) {
    const frac = Math.max(0.14, startFrac - 0.14) + (i / lowerBranchCount) * 0.12;
    const origin = new THREE.Vector3().lerpVectors(p0, pTop, frac);
    const angle = (i / lowerBranchCount) * Math.PI * 2 + rand() * 0.7;
    const len = config.branchLength * (0.45 + rand() * 0.25);
    const tip = new THREE.Vector3(
      origin.x + Math.cos(angle) * len,
      origin.y - len * 0.2,
      origin.z + Math.sin(angle) * len
    );
    woodParts.push(createBranchSegment(origin, tip, baseR * 0.3, baseR * 0.09, 5));
  }

  const tiers = config.tiers || 5;
  const heightSpan = 0.94 - startFrac;
  const tierHeightScale = config.tierHeightScale ?? 0.34;
  const widthTaper = config.widthTaper ?? 1.02;
  const isSnowy = Boolean(config.snowCap);

  for (let t = 0; t < tiers; t++) {
    const progress = tiers > 1 ? t / (tiers - 1) : 1;
    const frac = startFrac + progress * heightSpan;
    const center = new THREE.Vector3().lerpVectors(p0, pTop, frac);

    const tierRadius = config.foliageRadius * (1.52 - progress * widthTaper) * (0.94 + rand() * 0.12);
    const tierHeight = totalH * tierHeightScale * (1.0 - progress * 0.32);

    const wobbleX = (rand() - 0.5) * 0.16;
    const wobbleZ = (rand() - 0.5) * 0.16;

    const cone = new THREE.ConeGeometry(tierRadius, tierHeight, 8, isSnowy ? 2 : 1);
    cone.rotateY(t * 0.7 + rand() * 0.4);

    if (isSnowy) {
      // Lower skirt vertices stay deep evergreen; mid/upper cone faces get crisp alpine snow!
      const pos = cone.attributes.position;
      const colors = new Float32Array(pos.count * 3);
      const cNeedles = new THREE.Color(0x28473e);
      const cFrost = new THREE.Color(0x88a4a6);
      const cSnow = new THREE.Color(0xf6f9fc);
      const cTmp = new THREE.Color();
      const halfH = tierHeight * 0.5;
      const snowBias = progress * 0.24; // Upper tiers carry thicker snow
      for (let i = 0; i < pos.count; i++) {
        const ny = (pos.getY(i) + halfH) / Math.max(0.01, tierHeight); // 0 at skirt base, 1 at apex
        const s = Math.min(1, Math.max(0, ny + snowBias));
        if (s < 0.42) {
          cTmp.copy(cNeedles).lerp(cFrost, s / 0.42);
        } else {
          cTmp.copy(cFrost).lerp(cSnow, (s - 0.42) / 0.58);
        }
        colors[i * 3] = cTmp.r;
        colors[i * 3 + 1] = cTmp.g;
        colors[i * 3 + 2] = cTmp.b;
      }
      cone.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    } else {
      applyVerticalVertexColors(cone, -tierHeight * 0.5, tierHeight * 0.5, 0xb8c0b8, 0xffffff, progress * 0.14);
    }

    cone.translate(center.x + wobbleX, center.y + tierHeight * 0.36, center.z + wobbleZ);
    foliageParts.push(cone);

    // Visible wooden boughs underneath each foliage skirt
    if (t < tiers - 1) {
      const boughs = 4 + (t % 2);
      for (let b = 0; b < boughs; b++) {
        const angle = (b / boughs) * Math.PI * 2 + t * 0.9 + (rand() - 0.5) * 0.3;
        const bLen = tierRadius * (0.76 + rand() * 0.18);
        const bStart = new THREE.Vector3(center.x, center.y - 0.14, center.z);
        const bEnd = new THREE.Vector3(
          center.x + Math.cos(angle) * bLen,
          center.y - (config.droopingBoughs ? 0.55 : 0.32) + progress * 0.18,
          center.z + Math.sin(angle) * bLen
        );
        const bRad = baseR * (0.31 - progress * 0.15);
        woodParts.push(createBranchSegment(bStart, bEnd, bRad, bRad * 0.3, 5));
      }
    }
  }

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: mergeGeometries(foliageParts)
  };
}

// =============================================================================
// 5. GNARLED SCRUB / ANCIENT TIMBERLINE ARCHETYPE (Pinyon Juniper, Bristlecone Pine, Deadwood Snag)
// =============================================================================
function buildGnarledScrubVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const totalH = config.trunkHeight * (0.85 + rand() * 0.3);
  const baseR = config.trunkRadius;
  const twistDir = rand() * Math.PI * 2;
  const windDir = rand() * Math.PI * 2;

  // Zig-zag gnarled 3-segment trunk
  const p0 = new THREE.Vector3(0, -0.25, 0);
  const p1 = new THREE.Vector3(
    Math.cos(twistDir) * config.trunkLean * 0.45,
    totalH * 0.36,
    Math.sin(twistDir) * config.trunkLean * 0.45
  );
  const p2 = new THREE.Vector3(
    p1.x + Math.cos(twistDir + 1.1) * config.trunkLean * 0.55,
    totalH * 0.72,
    p1.z + Math.sin(twistDir + 1.1) * config.trunkLean * 0.55
  );
  const pTop = new THREE.Vector3(
    p2.x + Math.cos(windDir) * config.trunkLean * 0.48,
    totalH,
    p2.z + Math.sin(windDir) * config.trunkLean * 0.48
  );

  woodParts.push(createBranchSegment(p0, p1, baseR * 1.25, baseR * 0.88, 6));
  woodParts.push(createBranchSegment(p1, p2, baseR * 0.88, baseR * 0.58, 6));
  woodParts.push(createBranchSegment(p2, pTop, baseR * 0.58, baseR * 0.24, 5));

  const limbs = config.branchCount || 5;
  for (let i = 0; i < limbs; i++) {
    const frac = 0.32 + (i / Math.max(1, limbs - 1)) * 0.62;
    const origin = frac < 0.55
      ? new THREE.Vector3().lerpVectors(p0, p1, frac / 0.55)
      : new THREE.Vector3().lerpVectors(p1, pTop, (frac - 0.55) / 0.45);

    // Wind-flagged trees bias branches toward windDir
    const angle = config.windFlagged
      ? windDir + (rand() - 0.5) * 1.75
      : (i / limbs) * Math.PI * 2 + (rand() - 0.5) * 0.8;
    const len = config.branchLength * (0.7 + rand() * 0.5);

    const elbow = new THREE.Vector3(
      origin.x + Math.cos(angle) * len * 0.56,
      origin.y + len * (0.14 + rand() * 0.25),
      origin.z + Math.sin(angle) * len * 0.56
    );
    const tip = new THREE.Vector3(
      elbow.x + Math.cos(angle + (rand() - 0.5) * 0.9) * len * 0.54,
      elbow.y + len * (0.22 + rand() * 0.28),
      elbow.z + Math.sin(angle + (rand() - 0.5) * 0.9) * len * 0.54
    );

    const bRad = baseR * (0.45 - frac * 0.18);
    woodParts.push(createBranchSegment(origin, elbow, bRad, bRad * 0.6, 5));
    woodParts.push(createBranchSegment(elbow, tip, bRad * 0.6, bRad * 0.22, 4));

    // Exposed dead snag spike on bristlecone or deadwood
    if (config.foliageRadius === 0 || (config.windFlagged && i % 3 === 0)) {
      const spikeTip = new THREE.Vector3(
        elbow.x + (rand() - 0.5) * 0.8,
        elbow.y + 0.75 + rand() * 0.65,
        elbow.z + (rand() - 0.5) * 0.8
      );
      woodParts.push(createBranchSegment(elbow, spikeTip, bRad * 0.42, bRad * 0.1, 4));
      if (config.foliageRadius === 0) continue;
      if (config.windFlagged && i % 3 === 0) continue; // Leave this limb as gnarled deadwood!
    }

    if (config.foliageRadius > 0) {
      const padR = config.foliageRadius * (0.78 + rand() * 0.38);
      foliageParts.push(
        createFoliagePuff(padR, 1.32, 0.56, 1.24, tip.x, tip.y + 0.12, tip.z, rand() * Math.PI, 0xbec4ba, 0xffffff)
      );
    }
  }

  if (config.foliageRadius > 0 && !config.windFlagged) {
    foliageParts.push(
      createFoliagePuff(
        config.foliageRadius * 1.05,
        1.28,
        0.58,
        1.28,
        pTop.x,
        pTop.y + 0.22,
        pTop.z,
        rand() * Math.PI,
        0xc4cabf,
        0xffffff
      )
    );
  }

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: foliageParts.length ? mergeGeometries(foliageParts) : null
  };
}

// =============================================================================
// 6. JOSHUA TREE / YUCCA ARCHETYPE (Forked Shaggy Desert Arms + Spiky Starburst Rosettes)
// =============================================================================
function buildJoshuaVariant(config, seed) {
  const rand = mulberry32(seed);
  const woodParts = [];
  const foliageParts = [];

  const trunkH = config.trunkHeight * (0.84 + rand() * 0.34);
  const baseR = config.trunkRadius;
  const p0 = new THREE.Vector3(0, -0.2, 0);
  const pFork = new THREE.Vector3((rand() - 0.5) * 0.35, trunkH * 0.56, (rand() - 0.5) * 0.35);
  woodParts.push(createBranchSegment(p0, pFork, baseR * 1.15, baseR * 0.88, 6));

  // Helper: spiky agave/yucca starburst rosette at each upturned arm tip
  const addRosette = (pos, radius) => {
    const core = new THREE.IcosahedronGeometry(radius * 0.52, 0);
    applyVerticalVertexColors(core, -radius * 0.5, radius * 0.5, 0xb4be9c, 0xf2f6dc);
    core.translate(pos.x, pos.y + radius * 0.18, pos.z);
    foliageParts.push(core);

    const spikes = 7;
    for (let k = 0; k < spikes; k++) {
      const a = (k / spikes) * Math.PI * 2 + rand() * 0.4;
      const tilt = 0.48 + (k % 2) * 0.38;
      const sp = new THREE.ConeGeometry(radius * 0.24, radius * 1.15, 4, 1);
      sp.translate(0, radius * 0.42, 0);
      sp.rotateZ(tilt);
      sp.rotateY(a);
      applyVerticalVertexColors(sp, -radius * 0.2, radius * 0.9, 0xadb892, 0xf6fad8);
      sp.translate(pos.x, pos.y + radius * 0.1, pos.z);
      foliageParts.push(sp);
    }
  };

  const arms = 3 + Math.floor(rand() * 3);
  for (let i = 0; i < arms; i++) {
    const ang = (i / arms) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const outLen = 0.85 + rand() * 0.75;
    const upLen = 1.0 + rand() * 1.25;
    const elbow = new THREE.Vector3(
      pFork.x + Math.cos(ang) * outLen,
      pFork.y + 0.35 + rand() * 0.45,
      pFork.z + Math.sin(ang) * outLen
    );
    const tip = new THREE.Vector3(
      elbow.x + Math.cos(ang) * 0.22,
      elbow.y + upLen,
      elbow.z + Math.sin(ang) * 0.22
    );
    woodParts.push(createBranchSegment(pFork, elbow, baseR * 0.76, baseR * 0.62, 6));
    woodParts.push(createBranchSegment(elbow, tip, baseR * 0.62, baseR * 0.48, 5));
    addRosette(tip, config.foliageRadius * (0.85 + rand() * 0.32));

    // Occasional secondary fork on larger arms
    if (rand() < 0.48) {
      const subAng = ang + (rand() > 0.5 ? 0.95 : -0.95);
      const subTip = new THREE.Vector3(
        elbow.x + Math.cos(subAng) * 0.75,
        elbow.y + 0.85 + rand() * 0.65,
        elbow.z + Math.sin(subAng) * 0.75
      );
      woodParts.push(createBranchSegment(elbow, subTip, baseR * 0.52, baseR * 0.42, 5));
      addRosette(subTip, config.foliageRadius * 0.78);
    }
  }

  return {
    woodGeo: mergeGeometries(woodParts),
    foliageGeo: mergeGeometries(foliageParts)
  };
}

// =============================================================================
// 7. CACTUS ARCHETYPE (Saguaro + Multi-Stem Organ Pipe Cactus)
// =============================================================================
function buildCactusVariant(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];

  if (config.cactusStyle === 'organ_pipe') {
    const stems = 5 + Math.floor(rand() * 4);
    for (let i = 0; i < stems; i++) {
      const ang = (i / stems) * Math.PI * 2 + rand() * 0.45;
      const spread = 0.24 + rand() * 0.38;
      const h = config.trunkHeight * (0.55 + rand() * 0.62);
      const r = config.trunkRadius * (0.72 + rand() * 0.34);

      const p0 = new THREE.Vector3(0, -0.15, 0);
      const p1 = new THREE.Vector3(Math.cos(ang) * spread, h * 0.22, Math.sin(ang) * spread);
      const p2 = new THREE.Vector3(p1.x + Math.cos(ang) * 0.16, h, p1.z + Math.sin(ang) * 0.16);
      parts.push(createBranchSegment(p0, p1, r * 0.95, r * 0.92, 6));
      parts.push(createBranchSegment(p1, p2, r * 0.92, r * 0.78, 6));
      const cap = new THREE.DodecahedronGeometry(r * 0.78, 0);
      cap.translate(p2.x, p2.y, p2.z);
      parts.push(cap);
    }
    const merged = mergeGeometries(parts);
    applyVerticalVertexColors(merged, 0, config.trunkHeight, 0xbec8b4, 0xffffff);
    return { woodGeo: null, foliageGeo: merged };
  }

  // Classic Desert Saguaro
  const h = config.trunkHeight * (0.8 + rand() * 0.45);
  const r = config.trunkRadius;

  const main = new THREE.CylinderGeometry(r * 0.85, r * 1.02, h, 7, 1);
  main.translate(0, h * 0.5 - 0.15, 0);
  parts.push(main);

  const cap = new THREE.DodecahedronGeometry(r * 0.86, 0);
  cap.translate(0, h - 0.15, 0);
  parts.push(cap);

  const armCount = 1 + Math.floor(rand() * 2.5);
  for (let i = 0; i < armCount; i++) {
    const ang = (i / Math.max(1, armCount)) * Math.PI * 2 + rand() * 1.1;
    const armY = h * (0.34 + rand() * 0.28);
    const outLen = 0.65 + rand() * 0.45;
    const upLen = 1.1 + rand() * 1.35;
    const armR = r * 0.68;

    const p0 = new THREE.Vector3(0, armY, 0);
    const p1 = new THREE.Vector3(Math.cos(ang) * outLen, armY + 0.12, Math.sin(ang) * outLen);
    const p2 = new THREE.Vector3(p1.x, p1.y + upLen, p1.z);
    parts.push(createBranchSegment(p0, p1, armR, armR * 0.92, 6));
    parts.push(createBranchSegment(p1, p2, armR * 0.92, armR * 0.8, 6));
    const aCap = new THREE.DodecahedronGeometry(armR * 0.8, 0);
    aCap.translate(p2.x, p2.y, p2.z);
    parts.push(aCap);
  }

  const merged = mergeGeometries(parts);
  applyVerticalVertexColors(merged, 0, h, 0xc2ccb8, 0xffffff);
  return { woodGeo: null, foliageGeo: merged };
}

// =============================================================================
// EXTENSIBLE TREE & DESERT FLORA SPECIES REGISTRY (26 DISTINCT SPECIES!)
// =============================================================================
export const TREE_SPECIES = {
  // --- COLD / BOREAL / ALPINE CONIFERS ---
  northern_spruce: {
    archetype: 'conifer',
    variants: 2,
    trunkHeight: 13.8,
    trunkRadius: 0.38,
    trunkLean: 0.25,
    tiers: 6,
    startFrac: 0.24,
    branchLength: 2.2,
    foliageRadius: 1.54,
    scaleRange: [0.85, 1.55],
    colliderRadius: 0.42,
    barkColor: 0x3e2d20,
    foliageColors: [0x1b3428, 0x244232, 0x2f5039]
  },
  eastern_pine: {
    archetype: 'conifer',
    variants: 2,
    trunkHeight: 10.2,
    trunkRadius: 0.35,
    trunkLean: 0.38,
    tiers: 5,
    startFrac: 0.34,
    branchLength: 2.2,
    foliageRadius: 1.72,
    scaleRange: [0.85, 1.48],
    colliderRadius: 0.4,
    barkColor: 0x4c3727,
    foliageColors: [0x243e2d, 0x2e4e35, 0x395c3c]
  },
  alpine_fir: {
    archetype: 'conifer',
    variants: 2,
    trunkHeight: 9.8,
    trunkRadius: 0.3,
    trunkLean: 0.35,
    tiers: 6,
    startFrac: 0.22,
    widthTaper: 1.12,
    branchLength: 1.5,
    foliageRadius: 1.18,
    scaleRange: [0.8, 1.45],
    colliderRadius: 0.34,
    barkColor: 0x44362c,
    foliageColors: [0x213a38, 0x2b4a44, 0x385850]
  },
  snowy_spruce: {
    archetype: 'conifer',
    variants: 2,
    snowCap: true,
    trunkHeight: 10.6,
    trunkRadius: 0.34,
    trunkLean: 0.3,
    tiers: 6,
    startFrac: 0.22,
    widthTaper: 1.08,
    branchLength: 1.85,
    foliageRadius: 1.38,
    scaleRange: [0.78, 1.42],
    colliderRadius: 0.38,
    barkColor: 0x3b312a,
    // Neutral cool alpine tints so vertex-color snow caps stay bright white while lower skirts stay deep spruce!
    foliageColors: [0xeaf2f6, 0xf4f8fa, 0xdfeaee]
  },
  ponderosa_pine: {
    archetype: 'conifer',
    crownStyle: 'ponderosa',
    variants: 2,
    trunkHeight: 12.6,
    trunkRadius: 0.44,
    trunkLean: 0.32,
    startFrac: 0.52,
    branchLength: 2.55,
    foliageRadius: 1.48,
    scaleRange: [0.86, 1.52],
    colliderRadius: 0.48,
    barkColor: 0x7c4a30, // Warm cinnamon-red bark
    foliageColors: [0x355331, 0x436236, 0x2b472b]
  },
  lodgepole_pine: {
    archetype: 'conifer',
    variants: 2,
    trunkHeight: 12.2,
    trunkRadius: 0.26,
    trunkLean: 0.22,
    tiers: 4,
    startFrac: 0.54,
    tierHeightScale: 0.24,
    widthTaper: 0.92,
    branchLength: 1.35,
    foliageRadius: 1.02,
    scaleRange: [0.82, 1.42],
    colliderRadius: 0.3,
    barkColor: 0x5c4738,
    foliageColors: [0x2b4a30, 0x385936, 0x46633c]
  },
  eastern_hemlock: {
    archetype: 'conifer',
    droopingBoughs: true,
    variants: 2,
    trunkHeight: 11.0,
    trunkRadius: 0.36,
    trunkLean: 0.4,
    tiers: 5,
    startFrac: 0.20,
    tierHeightScale: 0.36,
    branchLength: 2.35,
    foliageRadius: 1.82,
    scaleRange: [0.84, 1.46],
    colliderRadius: 0.42,
    barkColor: 0x49372c,
    foliageColors: [0x1f3a2a, 0x2a4932, 0x345538]
  },
  mountain_larch: {
    archetype: 'conifer',
    variants: 2,
    trunkHeight: 10.4,
    trunkRadius: 0.31,
    trunkLean: 0.36,
    tiers: 5,
    startFrac: 0.32,
    tierHeightScale: 0.3,
    branchLength: 1.85,
    foliageRadius: 1.36,
    scaleRange: [0.82, 1.4],
    colliderRadius: 0.35,
    barkColor: 0x594234,
    // Luminous golden-amber tamarack needles!
    foliageColors: [0xb98b2c, 0xcfa036, 0x9c7b2c]
  },
  bristlecone_pine: {
    archetype: 'gnarled_scrub',
    windFlagged: true,
    variants: 2,
    trunkHeight: 4.8,
    trunkRadius: 0.44,
    trunkLean: 1.55,
    branchCount: 5,
    branchLength: 2.25,
    foliageRadius: 0.92,
    scaleRange: [0.76, 1.32],
    colliderRadius: 0.46,
    barkColor: 0x877664, // Weathered pale timberline wood
    foliageColors: [0x274036, 0x324d40, 0x1f352e]
  },

  // --- TEMPERATE BROADLEAF HARDWOODS (Seaboard & Rolling Borderlands) ---
  eastern_oak: {
    archetype: 'broadleaf',
    variants: 2,
    trunkHeight: 4.5,
    trunkRadius: 0.42,
    trunkLean: 0.65,
    branchCount: 5,
    branchLength: 2.55,
    branchPitch: 0.56,
    foliageRadius: 1.52,
    scaleRange: [0.85, 1.5],
    colliderRadius: 0.46,
    barkColor: 0x57402e,
    foliageColors: [0x4c6830, 0x627936, 0x82843a]
  },
  red_maple: {
    archetype: 'broadleaf',
    variants: 2,
    trunkHeight: 4.9,
    trunkRadius: 0.36,
    trunkLean: 0.52,
    branchStartFrac: 0.56,
    branchCount: 6,
    branchLength: 2.45,
    branchPitch: 0.68,
    canopySquash: 0.9,
    foliageRadius: 1.44,
    scaleRange: [0.82, 1.42],
    colliderRadius: 0.4,
    barkColor: 0x5c4f46,
    // Firewatch-style crimson, burnt orange & warm amber canopy!
    foliageColors: [0xa63c28, 0xc2542b, 0xcf7a2e]
  },
  golden_hickory: {
    archetype: 'broadleaf',
    variants: 2,
    trunkHeight: 5.8,
    trunkRadius: 0.39,
    trunkLean: 0.45,
    branchStartFrac: 0.62,
    branchCount: 5,
    branchLength: 2.3,
    branchPitch: 0.65,
    canopySquash: 1.02,
    foliageRadius: 1.46,
    scaleRange: [0.86, 1.48],
    colliderRadius: 0.42,
    barkColor: 0x5e5042,
    foliageColors: [0x8b8e36, 0xb29834, 0xc78932]
  },
  american_elm: {
    archetype: 'broadleaf',
    vaseCrown: true,
    variants: 2,
    trunkHeight: 6.2,
    trunkRadius: 0.42,
    trunkLean: 0.42,
    branchStartFrac: 0.72,
    branchCount: 6,
    branchLength: 3.1,
    branchPitch: 0.78,
    canopySquash: 0.72,
    crownCapScale: 0.92,
    foliageRadius: 1.56,
    scaleRange: [0.88, 1.5],
    colliderRadius: 0.46,
    barkColor: 0x55493e,
    foliageColors: [0x4c6d33, 0x62803a, 0x7a8a3e]
  },
  coastal_live_oak: {
    archetype: 'broadleaf',
    flaredRoots: true,
    variants: 2,
    trunkHeight: 3.4,
    trunkRadius: 0.56,
    trunkLean: 1.05,
    branchStartFrac: 0.36,
    branchCount: 6,
    branchLength: 3.45,
    branchPitch: 0.32,
    canopySquash: 0.62,
    crownCapScale: 1.28,
    foliageRadius: 1.72,
    scaleRange: [0.84, 1.45],
    colliderRadius: 0.58,
    barkColor: 0x52453a,
    foliageColors: [0x345230, 0x426137, 0x4f6d3c]
  },

  // --- BIRCHES & ASPENS ---
  paper_birch: {
    archetype: 'birch_aspen',
    variants: 2,
    minStems: 2,
    maxStems: 3,
    trunkHeight: 8.6,
    trunkRadius: 0.21,
    trunkLean: 0.75,
    branchCount: 6,
    branchLength: 1.75,
    foliageRadius: 1.12,
    scaleRange: [0.82, 1.38],
    colliderRadius: 0.34,
    barkColor: 0xded8cc, // Bright papery white-cream bark
    foliageColors: [0x7c9640, 0x99ab44, 0xc4b042]
  },
  quaking_aspen: {
    archetype: 'birch_aspen',
    variants: 2,
    minStems: 1,
    maxStems: 2,
    trunkHeight: 9.4,
    trunkRadius: 0.2,
    trunkLean: 0.55,
    branchCount: 7,
    branchLength: 1.55,
    foliageRadius: 1.06,
    scaleRange: [0.84, 1.42],
    colliderRadius: 0.28,
    barkColor: 0xd6d2c6, // Pale silver-white mountain aspen bark
    foliageColors: [0xcfa82e, 0xe0bc38, 0xa8a634]
  },
  river_birch: {
    archetype: 'birch_aspen',
    variants: 2,
    minStems: 2,
    maxStems: 3,
    trunkHeight: 7.4,
    trunkRadius: 0.23,
    trunkLean: 1.15,
    branchCount: 6,
    branchLength: 2.05,
    foliageRadius: 1.24,
    scaleRange: [0.82, 1.38],
    colliderRadius: 0.36,
    barkColor: 0x9a6d52, // Peeling warm cinnamon-tan bark
    foliageColors: [0x587a38, 0x6f8c3e, 0x8a9a42]
  },

  // --- RIPARIAN & GREAT PLAINS TREES (NO PINES!) ---
  weeping_willow: {
    archetype: 'willow',
    variants: 2,
    trunkHeight: 4.6,
    trunkRadius: 0.48,
    trunkLean: 0.95,
    branchCount: 7,
    branchLength: 3.1,
    foliageRadius: 1.48,
    scaleRange: [0.86, 1.45],
    colliderRadius: 0.52,
    barkColor: 0x584a3c,
    foliageColors: [0x6b8842, 0x809a4a, 0x5c7c3e]
  },
  prairie_cottonwood: {
    archetype: 'broadleaf',
    flaredRoots: true,
    variants: 2,
    trunkHeight: 5.8,
    trunkRadius: 0.52,
    trunkLean: 0.85,
    branchStartFrac: 0.52,
    branchCount: 6,
    branchLength: 3.25,
    branchPitch: 0.5,
    canopySquash: 0.84,
    foliageRadius: 1.82,
    scaleRange: [0.88, 1.56],
    colliderRadius: 0.56,
    barkColor: 0x6f6252,
    foliageColors: [0x7b8c3c, 0x99a042, 0xc29e3c]
  },
  bur_oak: {
    archetype: 'broadleaf',
    flaredRoots: true,
    variants: 2,
    trunkHeight: 3.6,
    trunkRadius: 0.48,
    trunkLean: 0.85,
    branchStartFrac: 0.44,
    branchCount: 5,
    branchLength: 2.85,
    branchPitch: 0.42,
    canopySquash: 0.72,
    foliageRadius: 1.56,
    scaleRange: [0.8, 1.38],
    colliderRadius: 0.5,
    barkColor: 0x514335,
    foliageColors: [0x657537, 0x7d843c, 0x98863c]
  },

  // --- ARID BADLANDS, MESAS & DESERT FLORA ---
  desert_mesquite: {
    archetype: 'broadleaf',
    multiStem: 2,
    variants: 2,
    trunkHeight: 2.7,
    trunkRadius: 0.26,
    trunkLean: 0.95,
    branchStartFrac: 0.42,
    branchCount: 5,
    branchLength: 2.35,
    branchPitch: 0.34,
    canopySquash: 0.46, // Flat airy desert umbrella!
    crownCapScale: 0.95,
    foliageRadius: 1.18,
    scaleRange: [0.78, 1.32],
    colliderRadius: 0.38,
    barkColor: 0x5c4637,
    foliageColors: [0x6d7c46, 0x7e8a4e, 0x5d6e40]
  },
  desert_juniper: {
    archetype: 'gnarled_scrub',
    variants: 2,
    trunkHeight: 3.5,
    trunkRadius: 0.34,
    trunkLean: 1.15,
    branchCount: 5,
    branchLength: 1.95,
    foliageRadius: 1.05,
    scaleRange: [0.76, 1.32],
    colliderRadius: 0.4,
    barkColor: 0x6e4f3e,
    foliageColors: [0x4c6852, 0x5c775c, 0x405b4a]
  },
  joshua_tree: {
    archetype: 'joshua_yucca',
    variants: 2,
    trunkHeight: 4.3,
    trunkRadius: 0.28,
    foliageRadius: 0.92,
    scaleRange: [0.8, 1.38],
    colliderRadius: 0.36,
    barkColor: 0x654c38,
    foliageColors: [0x667844, 0x78884c, 0x56683c]
  },
  saguaro_cactus: {
    archetype: 'cactus',
    cactusStyle: 'saguaro',
    variants: 2,
    trunkHeight: 4.6,
    trunkRadius: 0.32,
    scaleRange: [0.8, 1.45],
    colliderRadius: 0.4,
    barkColor: 0x4a6b3e,
    foliageColors: [0x4c6e3c, 0x5c7c44, 0x3f5e35]
  },
  organ_pipe_cactus: {
    archetype: 'cactus',
    cactusStyle: 'organ_pipe',
    variants: 2,
    trunkHeight: 3.6,
    trunkRadius: 0.19,
    scaleRange: [0.78, 1.36],
    colliderRadius: 0.48,
    barkColor: 0x496a3f,
    foliageColors: [0x4e7042, 0x62824c, 0x3e5e38]
  },
  deadwood_snag: {
    archetype: 'gnarled_scrub',
    variants: 2,
    trunkHeight: 3.8,
    trunkRadius: 0.34,
    trunkLean: 1.25,
    branchCount: 4,
    branchLength: 2.15,
    foliageRadius: 0,
    scaleRange: [0.78, 1.38],
    colliderRadius: 0.38,
    barkColor: 0x7e6f5e,
    foliageColors: [0x7e6f5e]
  }
};

// =============================================================================
// BIOME-DRIVEN TREE SELECTION (Climate, Elevation, Moisture, Latitude & Riparian Ecology)
// =============================================================================
function pickWeighted(entries, roll) {
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += entries[i][1];
  let acc = roll * total;
  for (let i = 0; i < entries.length; i++) {
    acc -= entries[i][1];
    if (acc <= 0) return entries[i][0];
  }
  return entries[entries.length - 1][0];
}

/**
 * Declarative biome summary exported for debugging, tools, and UI inspection.
 */
export const BIOME_TREE_ROSTER = {
  denseForest: [
    'northern_spruce', 'eastern_pine', 'lodgepole_pine', 'eastern_hemlock',
    'mountain_larch', 'ponderosa_pine', 'paper_birch', 'quaking_aspen', 'deadwood_snag'
  ],
  mountainRidges: [
    'alpine_fir', 'snowy_spruce', 'bristlecone_pine', 'northern_spruce',
    'ponderosa_pine', 'lodgepole_pine', 'mountain_larch', 'quaking_aspen', 'deadwood_snag'
  ],
  greatPlains: [
    'prairie_cottonwood', 'bur_oak', 'weeping_willow', 'river_birch',
    'american_elm', 'desert_mesquite', 'deadwood_snag'
  ],
  redRockMesas: [
    'saguaro_cactus', 'organ_pipe_cactus', 'joshua_tree', 'desert_mesquite',
    'desert_juniper', 'deadwood_snag', 'prairie_cottonwood', 'weeping_willow'
  ],
  rollingBorderlands: [
    'eastern_oak', 'red_maple', 'golden_hickory', 'american_elm',
    'weeping_willow', 'river_birch', 'paper_birch', 'eastern_hemlock', 'eastern_pine'
  ],
  easternSeaboard: [
    'eastern_oak', 'coastal_live_oak', 'red_maple', 'american_elm',
    'golden_hickory', 'weeping_willow', 'river_birch', 'paper_birch', 'eastern_pine'
  ]
};

/**
 * Selects an ecologically authentic tree species for a world point based on:
 * - Biome weights (6 frontier biomes)
 * - Cold/North vs Warm/South climate gradient (z < 0 is North/colder, z > 0 is South/warmer)
 * - Elevation (alpine snowline, timberline, lower slopes)
 * - Riparian proximity (riversides & lakeshores -> willows, river birches, cottonwoods)
 * - Natural stand/grove clustering (`groveNoise` in [0..1]) so species form believable patches
 *   while keeping per-chunk draw calls low!
 *
 * Key ecology rule: Pines & boreal conifers stay in COLD / alpine / northern zones and NEVER spawn
 * in Great Plains or Red-Rock Mesas!
 */
export function selectTreeSpeciesForLocation({
  weights,
  elevation,
  moisture = 0.5,
  canopyPatch = 0.5,
  groveNoise = 0.5,
  z = 0,
  isNearWater = false,
  inHiddenValley = false,
  roll = 0.5
}) {
  // 0. Emerald Veil Valley sanctuary — secluded lush waterfall micro-biome
  if (inHiddenValley) {
    if (isNearWater) {
      return roll < 0.52 ? 'weeping_willow' : roll < 0.82 ? 'river_birch' : 'quaking_aspen';
    }
    if (groveNoise < 0.38) {
      return roll < 0.65 ? 'quaking_aspen' : 'paper_birch';
    }
    return roll < 0.55 ? 'eastern_hemlock' : 'ponderosa_pine';
  }

  // Determine dominant biome cleanly from weights
  let dom = 'seaboard';
  let maxW = weights.seaboard;
  if (weights.borderlands > maxW) { maxW = weights.borderlands; dom = 'borderlands'; }
  if (weights.forest > maxW) { maxW = weights.forest; dom = 'forest'; }
  if (weights.plains > maxW) { maxW = weights.plains; dom = 'plains'; }
  if (weights.mesas > maxW) { maxW = weights.mesas; dom = 'mesas'; }
  if (weights.mountains > maxW) { maxW = weights.mountains; dom = 'mountains'; }

  // 1. RED-ROCK MESAS & BADLANDS (Hot & Arid — ZERO pine/spruce/fir!)
  if (dom === 'mesas') {
    if (isNearWater) {
      // Desert oasis / canyon riverbank
      return pickWeighted([
        ['prairie_cottonwood', 0.45],
        ['desert_mesquite', 0.35],
        ['weeping_willow', 0.20]
      ], roll);
    }
    // Higher mesa rims / moister canyon arroyos -> gnarled desert juniper & mesquite
    if (elevation > 175 || (moisture > 0.52 && groveNoise > 0.48)) {
      return pickWeighted([
        ['desert_juniper', 0.48],
        ['desert_mesquite', 0.32],
        ['joshua_tree', 0.12],
        ['deadwood_snag', 0.08]
      ], roll);
    }
    // Classic sunlit badlands & desert flats — clustered cactus & joshua stands
    if (groveNoise < 0.36) {
      return pickWeighted([
        ['saguaro_cactus', 0.54],
        ['organ_pipe_cactus', 0.34],
        ['deadwood_snag', 0.12]
      ], roll);
    }
    if (groveNoise < 0.72) {
      return pickWeighted([
        ['joshua_tree', 0.48],
        ['saguaro_cactus', 0.28],
        ['desert_mesquite', 0.16],
        ['deadwood_snag', 0.08]
      ], roll);
    }
    return pickWeighted([
      ['desert_mesquite', 0.42],
      ['organ_pipe_cactus', 0.28],
      ['desert_juniper', 0.18],
      ['deadwood_snag', 0.12]
    ], roll);
  }

  // 2. GREAT PLAINS (Open Temperate/Dry Grasslands — ZERO pine/conifer!)
  if (dom === 'plains') {
    if (isNearWater) {
      // Iconic Plains riparian gallery forest tracing rivers & lakes
      return pickWeighted([
        ['prairie_cottonwood', 0.48],
        ['weeping_willow', 0.34],
        ['river_birch', 0.18]
      ], roll);
    }
    // Warm dry southern plains approaching badlands
    if (z > 3200 && moisture < 0.48) {
      return pickWeighted([
        ['desert_mesquite', 0.42],
        ['bur_oak', 0.44],
        ['deadwood_snag', 0.14]
      ], roll);
    }
    // Oak savanna & tallgrass groves vs scattered cottonwood valleys
    if (groveNoise < 0.45) {
      return pickWeighted([
        ['bur_oak', 0.66],
        ['american_elm', 0.24],
        ['deadwood_snag', 0.10]
      ], roll);
    }
    return pickWeighted([
      ['prairie_cottonwood', 0.58],
      ['bur_oak', 0.34],
      ['american_elm', 0.08]
    ], roll);
  }

  // 3. MOUNTAIN MINING RIDGES (Cold Subalpine & High Alpine — Conifer & High-Elevation Specialists)
  if (dom === 'mountains') {
    // High snowy timberline (> 245m): wind-twisted bristlecone + snow-dusted spruce + narrow fir
    if (elevation > 245) {
      return pickWeighted([
        ['snowy_spruce', 0.46],
        ['bristlecone_pine', 0.30],
        ['alpine_fir', 0.18],
        ['deadwood_snag', 0.06]
      ], roll);
    }
    // Upper subalpine snow-belt (212m..245m)
    if (elevation > 212) {
      return pickWeighted([
        ['snowy_spruce', 0.42],
        ['alpine_fir', 0.38],
        ['mountain_larch', 0.14],
        ['bristlecone_pine', 0.06]
      ], roll);
    }
    // Lower/mid montane slopes: golden aspen groves, ponderosa benches, lodgepole & alpine fir
    if (groveNoise < 0.28 && elevation < 195) {
      return pickWeighted([
        ['quaking_aspen', 0.68],
        ['ponderosa_pine', 0.22],
        ['mountain_larch', 0.10]
      ], roll);
    }
    if (groveNoise < 0.62) {
      return pickWeighted([
        ['alpine_fir', 0.44],
        ['northern_spruce', 0.34],
        ['lodgepole_pine', 0.22]
      ], roll);
    }
    return pickWeighted([
      ['ponderosa_pine', 0.48],
      ['mountain_larch', 0.28],
      ['lodgepole_pine', 0.24]
    ], roll);
  }

  // 4. NORTHERN TIMBERLANDS (Cold Boreal Old-Growth Pine, Spruce, Hemlock & Birch Glades)
  if (dom === 'forest') {
    if (isNearWater) {
      return pickWeighted([
        ['paper_birch', 0.42],
        ['eastern_hemlock', 0.36],
        ['river_birch', 0.22]
      ], roll);
    }
    // Open Birch-Pine glades (`canopyPatch < 0.48`)
    if (canopyPatch < 0.48 && groveNoise < 0.48) {
      return pickWeighted([
        ['paper_birch', 0.46],
        ['quaking_aspen', 0.24],
        ['eastern_pine', 0.30]
      ], roll);
    }
    // Deep boreal old-growth stands grouped naturally by groveNoise
    if (groveNoise < 0.38) {
      return pickWeighted([
        ['northern_spruce', 0.58],
        ['eastern_hemlock', 0.28],
        ['deadwood_snag', 0.06],
        ['paper_birch', 0.08]
      ], roll);
    }
    if (groveNoise < 0.72) {
      return pickWeighted([
        ['eastern_pine', 0.48],
        ['lodgepole_pine', 0.30],
        ['northern_spruce', 0.22]
      ], roll);
    }
    return pickWeighted([
      ['ponderosa_pine', 0.38],
      ['mountain_larch', 0.34],
      ['northern_spruce', 0.28]
    ], roll);
  }

  // 5. ROLLING BORDERLANDS (Temperate Appalachian Hardwood Foothills)
  if (dom === 'borderlands') {
    if (isNearWater) {
      return pickWeighted([
        ['weeping_willow', 0.44],
        ['river_birch', 0.34],
        ['american_elm', 0.22]
      ], roll);
    }
    // Cool northern borderlands (z < -1600): mix in birch, hemlock & occasional white pine
    if (z < -1600 && groveNoise > 0.68) {
      return pickWeighted([
        ['paper_birch', 0.36],
        ['eastern_hemlock', 0.34],
        ['eastern_pine', 0.30]
      ], roll);
    }
    // Lush hardwood groves (Oak, Crimson Maple, Golden Hickory, American Elm)
    if (groveNoise < 0.36) {
      return pickWeighted([
        ['red_maple', 0.56],
        ['eastern_oak', 0.32],
        ['american_elm', 0.12]
      ], roll);
    }
    if (groveNoise < 0.70) {
      return pickWeighted([
        ['eastern_oak', 0.52],
        ['golden_hickory', 0.38],
        ['red_maple', 0.10]
      ], roll);
    }
    return pickWeighted([
      ['golden_hickory', 0.46],
      ['american_elm', 0.36],
      ['eastern_oak', 0.18]
    ], roll);
  }

  // 6. EASTERN SEABOARD (Mild Coastal Harbors, Estuaries & Settled Woodlands)
  if (isNearWater) {
    return pickWeighted([
      ['weeping_willow', 0.48],
      ['river_birch', 0.32],
      ['american_elm', 0.20]
    ], roll);
  }
  // Immediate coastal salt-air strip
  if (weights.inlandDist < 540) {
    if (z < -2000) {
      // Cool northern rocky coast (Cape Halcyon New England vibe)
      return pickWeighted([
        ['eastern_pine', 0.48],
        ['paper_birch', 0.28],
        ['eastern_oak', 0.24]
      ], roll);
    }
    // Temperate & southern seaboard coast — sweeping live oaks & elms
    return pickWeighted([
      ['coastal_live_oak', 0.56],
      ['american_elm', 0.26],
      ['eastern_oak', 0.18]
    ], roll);
  }
  // Inland Eastern Seaboard — warm oak, red maple, elm, hickory (pines only in cool north!)
  if (z < -1800 && groveNoise > 0.65) {
    return pickWeighted([
      ['eastern_pine', 0.44],
      ['red_maple', 0.32],
      ['paper_birch', 0.24]
    ], roll);
  }
  if (z > 1400 && groveNoise < 0.45) {
    return pickWeighted([
      ['coastal_live_oak', 0.52],
      ['eastern_oak', 0.32],
      ['golden_hickory', 0.16]
    ], roll);
  }
  if (groveNoise < 0.42) {
    return pickWeighted([
      ['red_maple', 0.48],
      ['eastern_oak', 0.34],
      ['american_elm', 0.18]
    ], roll);
  }
  return pickWeighted([
    ['eastern_oak', 0.48],
    ['american_elm', 0.30],
    ['golden_hickory', 0.22]
  ], roll);
}

/**
 * Returns authentic random scale for a species given uniform `t` in [0..1].
 */
export function getTreeScale(speciesId, t) {
  const cfg = TREE_SPECIES[speciesId];
  const [minS, maxS] = cfg?.scaleRange || [0.82, 1.48];
  return minS + t * (maxS - minS);
}

/**
 * Returns trunk collider half-width for a species at a given scale.
 */
export function getTreeColliderRadius(speciesId, scale) {
  const cfg = TREE_SPECIES[speciesId];
  return (cfg?.colliderRadius || 0.4) * scale;
}

// =============================================================================
// GLOBAL GEOMETRY & MATERIAL CACHE PER SPECIES (Zero GC churn across streaming chunks!)
// =============================================================================
const _speciesCache = new Map();

function buildVariantForConfig(config, seed) {
  switch (config.archetype) {
    case 'conifer':
      return buildConiferVariant(config, seed);
    case 'birch_aspen':
      return buildBirchAspenVariant(config, seed);
    case 'willow':
      return buildWillowVariant(config, seed);
    case 'gnarled_scrub':
      return buildGnarledScrubVariant(config, seed);
    case 'joshua_yucca':
      return buildJoshuaVariant(config, seed);
    case 'cactus':
      return buildCactusVariant(config, seed);
    case 'broadleaf':
    default:
      return buildBroadleafVariant(config, seed);
  }
}

export function getSpeciesPrototype(speciesId) {
  if (_speciesCache.has(speciesId)) return _speciesCache.get(speciesId);
  const config = TREE_SPECIES[speciesId];
  if (!config) return null;

  const variantCount = config.variants || 2;
  const variants = [];
  let hasFoliageVertexColors = false;
  const baseSeed = hashString(speciesId);

  for (let v = 0; v < variantCount; v++) {
    const seed = (baseSeed + Math.imul(v + 1, 2654435761)) >>> 0;
    const built = buildVariantForConfig(config, seed);
    if (built.foliageGeo && built.foliageGeo.attributes.color) {
      hasFoliageVertexColors = true;
    }
    variants.push(built);
  }

  const barkMat = new THREE.MeshStandardMaterial({
    color: config.barkColor,
    roughness: 0.93,
    flatShading: true
  });
  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: config.snowCap ? 0.82 : 0.89,
    flatShading: true,
    vertexColors: hasFoliageVertexColors
  });
  const palette = config.foliageColors.map((hex) => new THREE.Color(hex));

  const proto = { config, variantCount, barkMat, foliageMat, palette, variants };
  _speciesCache.set(speciesId, proto);
  return proto;
}

/**
 * Builds instanced branched trees/cacti for any registered species from a list of transforms:
 * placements: Array<{ x, y, z, scale, rotY, colorT }>
 * Supports chunk-local offset (offsetX, offsetZ) to eliminate WebGL Float32 jitter at 40km,
 * plus optional `maxVariants` (e.g. 1 on distant LOD 1 chunks) to cut distant draw calls in half!
 */
export function buildInstancedTrees(
  parent,
  speciesId,
  placements,
  { offsetX = 0, offsetZ = 0, castShadow = true, maxVariants = null } = {}
) {
  if (!placements || placements.length === 0) return [];
  const proto = getSpeciesPrototype(speciesId);
  if (!proto) return [];

  const { variantCount, barkMat, foliageMat, palette, variants } = proto;
  const activeVariants = maxVariants ? Math.min(variantCount, maxVariants) : variantCount;
  const buckets = Array.from({ length: activeVariants }, () => []);
  placements.forEach((p, i) => {
    buckets[i % activeVariants].push(p);
  });

  const cTmp = new THREE.Color();
  const dummy = new THREE.Object3D();
  const createdMeshes = [];

  for (let v = 0; v < activeVariants; v++) {
    const list = buckets[v];
    if (list.length === 0) continue;

    const { woodGeo, foliageGeo } = variants[v];

    let woodInst = null;
    if (woodGeo) {
      woodInst = new THREE.InstancedMesh(woodGeo, barkMat, list.length);
      woodInst.castShadow = castShadow;
      woodInst.receiveShadow = true;
      woodInst.userData.sharedGeo = true;
    }

    let foliageInst = null;
    if (foliageGeo) {
      foliageInst = new THREE.InstancedMesh(foliageGeo, foliageMat, list.length);
      foliageInst.castShadow = castShadow;
      foliageInst.receiveShadow = true;
      foliageInst.userData.sharedGeo = true;
    }

    for (let idx = 0; idx < list.length; idx++) {
      const p = list[idx];
      dummy.position.set(p.x - offsetX, p.y, p.z - offsetZ);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();
      if (woodInst) woodInst.setMatrixAt(idx, dummy.matrix);

      if (foliageInst) {
        foliageInst.setMatrixAt(idx, dummy.matrix);
        const t = Math.max(0, Math.min(0.999, p.colorT ?? 0.5)) * (palette.length - 1);
        const i0 = Math.floor(t);
        const i1 = Math.min(palette.length - 1, i0 + 1);
        cTmp.copy(palette[i0]).lerp(palette[i1], t - i0);
        foliageInst.setColorAt(idx, cTmp);
      }
    }

    if (woodInst) {
      woodInst.instanceMatrix.needsUpdate = true;
      parent.add(woodInst);
      createdMeshes.push(woodInst);
    }
    if (foliageInst) {
      foliageInst.instanceMatrix.needsUpdate = true;
      if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
      parent.add(foliageInst);
      createdMeshes.push(foliageInst);
    }
  }

  return createdMeshes;
}
