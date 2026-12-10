import * as THREE from 'three';

/**
 * Lightweight deterministic PRNG so every plant variant is reproducible.
 */
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Assigns a uniform RGB vertex color to a geometry.
 */
function paintSolid(geo, colorHex) {
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  const c = new THREE.Color(colorHex);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Applies a vertical vertex-color gradient along local Y (root -> sunlit tip).
 */
function paintVertical(geo, minY, maxY, lowHex, highHex) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);
  const cLow = new THREE.Color(lowHex);
  const cHigh = new THREE.Color(highHex);
  const cTmp = new THREE.Color();
  const invRange = 1.0 / Math.max(0.001, maxY - minY);

  for (let i = 0; i < count; i++) {
    const t = Math.max(0, Math.min(1, (pos.getY(i) - minY) * invRange));
    cTmp.copy(cLow).lerp(cHigh, t);
    colors[i * 3] = cTmp.r;
    colors[i * 3 + 1] = cTmp.g;
    colors[i * 3 + 2] = cTmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Merges BufferGeometries (position + normal + color) into one draw-call-ready BufferGeometry.
 */
function mergeColoredGeometries(geometries) {
  const nonIndexed = geometries.map((g) => {
    const ni = g.index ? g.toNonIndexed() : g.clone();
    if (!ni.attributes.normal) ni.computeVertexNormals();
    return ni;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) {
    totalVerts += g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const colors = new Float32Array(totalVerts * 3);
  let offset = 0;

  for (const g of nonIndexed) {
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    positions.set(pos, offset);
    normals.set(norm, offset);
    if (g.attributes.color) {
      colors.set(g.attributes.color.array, offset);
    } else {
      colors.fill(1.0, offset, offset + pos.length);
    }
    offset += pos.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return merged;
}

const _upVec = new THREE.Vector3(0, 1, 0);

function createStemSegment(start, end, rBot, rTop, segs, colorHex) {
  const dir = new THREE.Vector3().subVectors(end, start);
  const rawLen = dir.length();
  const len = Math.max(0.03, rawLen);
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  geo.translate(0, len * 0.5, 0);
  if (rawLen > 1e-4) dir.divideScalar(rawLen);
  else dir.set(0, 1, 0);
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_upVec, dir));
  geo.translate(start.x, start.y, start.z);
  return paintSolid(geo, colorHex);
}

// =============================================================================
// 1. MULTI-BLADE GRASS TUFT ARCHETYPE
// =============================================================================
function buildGrassTuft(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const blades = config.blades || 7;
  const spread = config.spread || 0.34;
  const baseH = config.height || 0.72;
  const bladeW = config.bladeWidth || 0.085;

  for (let i = 0; i < blades; i++) {
    const ang = (i / blades) * Math.PI * 2 + (rand() - 0.5) * 0.65;
    const rad = spread * (0.2 + rand() * 0.8);
    const h = baseH * (0.68 + rand() * 0.55);
    const tilt = 0.14 + rand() * (config.droop || 0.36);

    const blade = new THREE.ConeGeometry(bladeW * (0.8 + rand() * 0.4), h, 3, 1);
    blade.scale(1.0, 1.0, 0.42); // Flattened grass blade profile
    blade.translate(0, h * 0.5, 0);
    paintVertical(blade, 0, h, config.baseColor, config.tipColor);
    blade.rotateZ(tilt);
    blade.rotateY(ang);
    blade.translate(Math.cos(ang) * rad, -0.04, Math.sin(ang) * rad);
    parts.push(blade);
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 2. WILDFLOWER CLUSTER ARCHETYPE (Daisy, Spire, Sunflower, Cup/Bell)
// =============================================================================
function buildWildflowerCluster(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];

  // Basal leafy grass blades framing the flower clump
  const leafCount = config.leafCount || 5;
  for (let i = 0; i < leafCount; i++) {
    const a = (i / leafCount) * Math.PI * 2 + rand() * 0.5;
    const lh = (config.height || 0.58) * (0.38 + rand() * 0.25);
    const leaf = new THREE.ConeGeometry(0.08, lh, 3, 1);
    leaf.scale(1.1, 1.0, 0.38);
    leaf.translate(0, lh * 0.5, 0);
    paintVertical(leaf, 0, lh, config.stemColor, config.leafTipColor || config.stemColor);
    leaf.rotateZ(0.45 + rand() * 0.35);
    leaf.rotateY(a);
    leaf.translate(Math.cos(a) * 0.14, -0.03, Math.sin(a) * 0.14);
    parts.push(leaf);
  }

  const stems = config.stems || 6;
  const spread = config.spread || 0.42;
  const style = config.bloomStyle || 'daisy';

  for (let i = 0; i < stems; i++) {
    const ang = (i / stems) * Math.PI * 2 + (rand() - 0.5) * 0.7;
    const dist = spread * (0.18 + rand() * 0.82);
    const h = (config.height || 0.6) * (0.72 + rand() * 0.46);
    const ox = Math.cos(ang) * dist;
    const oz = Math.sin(ang) * dist;
    const leanX = Math.cos(ang) * (0.08 + rand() * 0.14);
    const leanZ = Math.sin(ang) * (0.08 + rand() * 0.14);

    const p0 = new THREE.Vector3(ox, -0.03, oz);
    const pTop = new THREE.Vector3(ox + leanX, h, oz + leanZ);
    parts.push(createStemSegment(p0, pTop, 0.026, 0.018, 4, config.stemColor));

    const bloomR = (config.bloomRadius || 0.13) * (0.82 + rand() * 0.36);

    if (style === 'spire') {
      // Tall alpine lupine / Indian paintbrush flower spire (stacked tapered florets)
      const spireH = bloomR * 3.1;
      const spire = new THREE.ConeGeometry(bloomR * 0.72, spireH, 5, 2);
      paintVertical(spire, -spireH * 0.5, spireH * 0.5, config.petalColor, config.centerColor || config.petalColor);
      spire.rotateY(rand() * Math.PI);
      spire.translate(pTop.x, pTop.y + spireH * 0.25, pTop.z);
      parts.push(spire);
    } else if (style === 'sunflower') {
      // Bold wide golden ray ring + dark contrasting center disc
      const petals = new THREE.CylinderGeometry(bloomR * 1.15, bloomR * 0.75, bloomR * 0.24, 7, 1);
      paintSolid(petals, config.petalColor);
      petals.rotateX(0.32 + rand() * 0.25);
      petals.rotateY(ang);
      petals.translate(pTop.x, pTop.y + 0.02, pTop.z);
      parts.push(petals);

      const center = new THREE.DodecahedronGeometry(bloomR * 0.56, 0);
      center.scale(1.0, 0.55, 1.0);
      paintSolid(center, config.centerColor || 0x3b2616);
      center.rotateX(0.32);
      center.rotateY(ang);
      center.translate(pTop.x, pTop.y + 0.05, pTop.z);
      parts.push(center);
    } else if (style === 'cup') {
      // Soft rounded clover / buttercup / desert marigold cup bloom
      const head = new THREE.DodecahedronGeometry(bloomR, 0);
      head.scale(1.12, 0.76, 1.12);
      paintVertical(head, -bloomR * 0.76, bloomR * 0.76, config.petalColor, config.centerColor || config.petalColor);
      head.rotateY(rand() * Math.PI);
      head.translate(pTop.x, pTop.y + bloomR * 0.3, pTop.z);
      parts.push(head);
    } else {
      // Classic daisy: radiating flat petal star + sunny center
      const petalCount = 5;
      for (let p = 0; p < petalCount; p++) {
        const pa = (p / petalCount) * Math.PI * 2 + rand() * 0.25;
        const pet = new THREE.DodecahedronGeometry(bloomR * 0.48, 0);
        pet.scale(1.45, 0.32, 0.72);
        paintSolid(pet, config.petalColor);
        pet.rotateY(pa);
        pet.translate(
          pTop.x + Math.cos(pa) * bloomR * 0.65,
          pTop.y + 0.02,
          pTop.z + Math.sin(pa) * bloomR * 0.65
        );
        parts.push(pet);
      }
      const center = new THREE.DodecahedronGeometry(bloomR * 0.42, 0);
      center.scale(1.0, 0.62, 1.0);
      paintSolid(center, config.centerColor || 0xe8b828);
      center.translate(pTop.x, pTop.y + 0.05, pTop.z);
      parts.push(center);
    }
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 3. WOODLAND FERN ARCHETYPE (Radiating Arched Fountain Fronds)
// =============================================================================
function buildFern(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const fronds = config.fronds || 7;
  const len = config.length || 0.85;

  for (let i = 0; i < fronds; i++) {
    const ang = (i / fronds) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    const fLen = len * (0.78 + rand() * 0.36);
    const frond = new THREE.ConeGeometry(0.24, fLen, 3, 1);
    frond.scale(1.0, 1.0, 0.22); // Flat broad frond
    frond.translate(0, fLen * 0.5, 0);
    paintVertical(frond, 0, fLen, config.baseColor, config.tipColor);
    // Arch outward at ~55-70 degrees
    frond.rotateZ(0.88 + rand() * 0.28);
    frond.rotateY(ang);
    frond.translate(0, 0.02, 0);
    parts.push(frond);
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 4. SHRUB / SAGEBRUSH / HEATHER / BERRY BUSH ARCHETYPE
// =============================================================================
function buildShrub(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const h = config.height || 0.85;
  const puffs = config.puffs || 5;

  // Mini gnarled woody stems at the base
  const twigs = 3;
  for (let i = 0; i < twigs; i++) {
    const a = (i / twigs) * Math.PI * 2 + rand() * 0.8;
    const p0 = new THREE.Vector3(0, -0.05, 0);
    const p1 = new THREE.Vector3(Math.cos(a) * 0.28, h * (0.45 + rand() * 0.25), Math.sin(a) * 0.28);
    parts.push(createStemSegment(p0, p1, 0.06, 0.03, 5, config.woodColor || 0x5c4a3c));
  }

  // Layered low-poly foliage clumps
  for (let i = 0; i < puffs; i++) {
    const a = (i / puffs) * Math.PI * 2 + rand() * 0.6;
    const dist = (config.spread || 0.42) * (i === 0 ? 0.1 : 0.55 + rand() * 0.45);
    const r = (config.puffRadius || 0.36) * (0.78 + rand() * 0.38);
    const squash = config.squash || 0.72;
    const puff = new THREE.DodecahedronGeometry(r, 0);
    puff.scale(1.15, squash, 1.15);
    paintVertical(puff, -r * squash, r * squash, config.baseColor, config.tipColor);
    puff.rotateY(rand() * Math.PI);
    const py = h * (i === 0 ? 0.68 : 0.42 + rand() * 0.28);
    puff.translate(Math.cos(a) * dist, py, Math.sin(a) * dist);
    parts.push(puff);

    // Optional bright wild berries / heather blossoms dotting the shrub
    if (config.berryColor && rand() < 0.75) {
      const b = new THREE.DodecahedronGeometry(0.065, 0);
      paintSolid(b, config.berryColor);
      b.translate(
        Math.cos(a) * (dist + r * 0.65),
        py + r * squash * 0.45,
        Math.sin(a) * (dist + r * 0.65)
      );
      parts.push(b);
    }
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 5. DESERT SUCCULENT ARCHETYPE (Prickly Pear Pads + Agave Rosette)
// =============================================================================
function buildDesertSucculent(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];

  if (config.succulentStyle === 'agave') {
    const blades = 10;
    for (let i = 0; i < blades; i++) {
      const ring = i < 4 ? 0 : 1;
      const a = (i / (ring === 0 ? 4 : 6)) * Math.PI * 2 + ring * 0.5 + rand() * 0.25;
      const len = (config.height || 0.78) * (ring === 0 ? 0.95 : 0.8 + rand() * 0.25);
      const sp = new THREE.ConeGeometry(0.13, len, 4, 1);
      sp.scale(1.0, 1.0, 0.42);
      sp.translate(0, len * 0.5, 0);
      paintVertical(sp, 0, len, config.baseColor, config.tipColor);
      sp.rotateZ(ring === 0 ? 0.35 + rand() * 0.2 : 0.78 + rand() * 0.25);
      sp.rotateY(a);
      sp.translate(0, -0.02, 0);
      parts.push(sp);
    }
    return mergeColoredGeometries(parts);
  }

  // Prickly Pear Cactus: clustered flattened oval pads + tiny bright desert blooms
  const pads = 5 + Math.floor(rand() * 2);
  for (let i = 0; i < pads; i++) {
    const a = (i / pads) * Math.PI * 2 + rand() * 0.55;
    const r = 0.24 + rand() * 0.1;
    const isUpper = i >= 3;
    const dist = isUpper ? 0.22 + rand() * 0.16 : 0.14 + rand() * 0.14;
    const py = isUpper ? 0.42 + rand() * 0.18 : 0.18 + rand() * 0.08;

    const pad = new THREE.DodecahedronGeometry(r, 0);
    pad.scale(0.95, 1.22, 0.32); // Flat cactus paddle
    paintVertical(pad, -r * 1.2, r * 1.2, config.baseColor, config.tipColor);
    pad.rotateZ((rand() - 0.5) * 0.55);
    pad.rotateY(a);
    pad.translate(Math.cos(a) * dist, py, Math.sin(a) * dist);
    parts.push(pad);

    if (isUpper && config.bloomColor && rand() < 0.75) {
      const bud = new THREE.DodecahedronGeometry(0.068, 0);
      paintSolid(bud, config.bloomColor);
      bud.translate(Math.cos(a) * dist, py + r * 1.18, Math.sin(a) * dist);
      parts.push(bud);
    }
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 6. RIPARIAN REEDS & CATTAILS ARCHETYPE
// =============================================================================
function buildReedsCattails(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const blades = 8;
  const hBase = config.height || 1.38;

  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * Math.PI * 2 + rand() * 0.45;
    const r = 0.1 + rand() * 0.22;
    const h = hBase * (0.7 + rand() * 0.42);
    const blade = new THREE.ConeGeometry(0.055, h, 3, 1);
    blade.scale(1.0, 1.0, 0.4);
    blade.translate(0, h * 0.5, 0);
    paintVertical(blade, 0, h, config.baseColor, config.tipColor);
    blade.rotateZ(0.08 + rand() * 0.18);
    blade.rotateY(a);
    blade.translate(Math.cos(a) * r, -0.05, Math.sin(a) * r);
    parts.push(blade);
  }

  // 3 unmistakable upright stalks with brown cylindrical cattail heads
  const stalks = 3;
  for (let s = 0; s < stalks; s++) {
    const a = (s / stalks) * Math.PI * 2 + rand() * 0.8;
    const dist = 0.08 + rand() * 0.15;
    const sh = hBase * (0.85 + rand() * 0.28);
    const sx = Math.cos(a) * dist;
    const sz = Math.sin(a) * dist;
    const tipX = sx + Math.cos(a) * 0.08;
    const tipZ = sz + Math.sin(a) * 0.08;
    parts.push(createStemSegment(
      new THREE.Vector3(sx, -0.04, sz),
      new THREE.Vector3(tipX, sh, tipZ),
      0.022,
      0.016,
      4,
      config.baseColor
    ));
    const head = new THREE.CylinderGeometry(0.052, 0.052, 0.28, 6, 1);
    paintSolid(head, config.headColor || 0x4e3220);
    head.translate(tipX, sh - 0.16, tipZ);
    parts.push(head);
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// 7. WOODLAND MUSHROOM CLUSTER ARCHETYPE
// =============================================================================
function buildMushroomCluster(config, seed) {
  const rand = mulberry32(seed);
  const parts = [];
  const count = 4;

  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.7;
    const dist = i === 0 ? 0.04 : 0.14 + rand() * 0.14;
    const h = (config.height || 0.34) * (i === 0 ? 1.15 : 0.62 + rand() * 0.45);
    const capR = 0.12 + (i === 0 ? 0.07 : rand() * 0.06);
    const mx = Math.cos(a) * dist;
    const mz = Math.sin(a) * dist;

    const stem = new THREE.CylinderGeometry(capR * 0.24, capR * 0.34, h, 5, 1);
    paintSolid(stem, config.stemColor || 0xe2d6be);
    stem.translate(mx, h * 0.5 - 0.02, mz);
    parts.push(stem);

    const cap = new THREE.ConeGeometry(capR, capR * 0.78, 6, 1);
    paintVertical(cap, -capR * 0.39, capR * 0.39, config.capBaseColor || 0x9b4628, config.capTopColor || 0xcf6a34);
    cap.rotateZ((rand() - 0.5) * 0.2);
    cap.translate(mx, h + capR * 0.22, mz);
    parts.push(cap);
  }

  return mergeColoredGeometries(parts);
}

// =============================================================================
// EXTENSIBLE GROUND VEGETATION REGISTRY (22 SPECIES!)
// =============================================================================
export const VEGETATION_SPECIES = {
  // --- GRASSES (6) ---
  prairie_tallgrass: {
    archetype: 'grass',
    blades: 8,
    height: 1.08,
    bladeWidth: 0.095,
    spread: 0.42,
    droop: 0.38,
    baseColor: 0x7c743a,
    tipColor: 0xd0b85e,
    scaleRange: [0.82, 1.48],
    tints: [0xf6f0d8, 0xffffff, 0xe8deb8]
  },
  shortgrass_tuft: {
    archetype: 'grass',
    blades: 7,
    height: 0.56,
    bladeWidth: 0.085,
    spread: 0.32,
    droop: 0.34,
    baseColor: 0x6f743c,
    tipColor: 0xb6a456,
    scaleRange: [0.78, 1.35],
    tints: [0xf2eed6, 0xffffff, 0xe2dab8]
  },
  meadow_grass: {
    archetype: 'grass',
    blades: 8,
    height: 0.7,
    bladeWidth: 0.088,
    spread: 0.36,
    droop: 0.32,
    baseColor: 0x456630,
    tipColor: 0x8aa244,
    scaleRange: [0.78, 1.38],
    tints: [0xedf4e0, 0xffffff, 0xe2eacc]
  },
  woodland_grass: {
    archetype: 'grass',
    blades: 7,
    height: 0.62,
    bladeWidth: 0.085,
    spread: 0.34,
    droop: 0.36,
    baseColor: 0x2f502d,
    tipColor: 0x5c7c3e,
    scaleRange: [0.76, 1.32],
    tints: [0xe8f2e2, 0xffffff, 0xdce6d4]
  },
  alpine_tussock: {
    archetype: 'grass',
    blades: 7,
    height: 0.48,
    bladeWidth: 0.075,
    spread: 0.28,
    droop: 0.32,
    baseColor: 0x4d6246,
    tipColor: 0x9aa368,
    scaleRange: [0.74, 1.28],
    tints: [0xecf2e8, 0xffffff, 0xe0e6d6]
  },
  desert_bunchgrass: {
    archetype: 'grass',
    blades: 6,
    height: 0.58,
    bladeWidth: 0.07,
    spread: 0.3,
    droop: 0.4,
    baseColor: 0x7e6d44,
    tipColor: 0xc8b276,
    scaleRange: [0.76, 1.32],
    tints: [0xf4ecd8, 0xffffff, 0xe6dac0]
  },

  // --- WILDFLOWERS (8) ---
  meadow_daisy: {
    archetype: 'flower',
    bloomStyle: 'daisy',
    stems: 6,
    height: 0.56,
    spread: 0.44,
    bloomRadius: 0.13,
    stemColor: 0x4b7034,
    leafTipColor: 0x6f9240,
    petalColor: 0xf6f3e8,
    centerColor: 0xeab624,
    scaleRange: [0.82, 1.32],
    tints: [0xffffff, 0xfaf6ea, 0xf2f0e4]
  },
  golden_buttercup: {
    archetype: 'flower',
    bloomStyle: 'cup',
    stems: 7,
    height: 0.5,
    spread: 0.42,
    bloomRadius: 0.11,
    stemColor: 0x4c7234,
    leafTipColor: 0x749642,
    petalColor: 0xe6a818,
    centerColor: 0xffd842,
    scaleRange: [0.82, 1.34],
    tints: [0xffffff, 0xfff6dc, 0xf6e8c4]
  },
  wild_clover_blossom: {
    archetype: 'flower',
    bloomStyle: 'cup',
    stems: 7,
    height: 0.44,
    spread: 0.42,
    bloomRadius: 0.115,
    stemColor: 0x456d34,
    leafTipColor: 0x668d40,
    petalColor: 0xc26890,
    centerColor: 0xe6a4c2,
    scaleRange: [0.82, 1.32],
    tints: [0xffffff, 0xfaeef4, 0xf2e0ea]
  },
  prairie_sunflower: {
    archetype: 'flower',
    bloomStyle: 'sunflower',
    stems: 5,
    height: 1.05,
    spread: 0.48,
    bloomRadius: 0.2,
    stemColor: 0x567432,
    leafTipColor: 0x78923e,
    petalColor: 0xf2bc22,
    centerColor: 0x3f2716,
    scaleRange: [0.84, 1.36],
    tints: [0xffffff, 0xfcf2d6, 0xf4e6bc]
  },
  prairie_coneflower: {
    archetype: 'flower',
    bloomStyle: 'daisy',
    stems: 6,
    height: 0.72,
    spread: 0.44,
    bloomRadius: 0.135,
    stemColor: 0x527236,
    leafTipColor: 0x769242,
    petalColor: 0xb6528c,
    centerColor: 0x7a3a1c,
    scaleRange: [0.82, 1.34],
    tints: [0xffffff, 0xfaeaf4, 0xf0d8ea]
  },
  alpine_lupine: {
    archetype: 'flower',
    bloomStyle: 'spire',
    stems: 6,
    height: 0.68,
    spread: 0.44,
    bloomRadius: 0.125,
    stemColor: 0x3f683c,
    leafTipColor: 0x5c8652,
    petalColor: 0x4c48a8,
    centerColor: 0x948ce6,
    scaleRange: [0.84, 1.38],
    tints: [0xffffff, 0xeeeefa, 0xe4e0f6]
  },
  indian_paintbrush: {
    archetype: 'flower',
    bloomStyle: 'spire',
    stems: 6,
    height: 0.6,
    spread: 0.4,
    bloomRadius: 0.115,
    stemColor: 0x466838,
    leafTipColor: 0x688846,
    petalColor: 0xc8341e,
    centerColor: 0xf2762e,
    scaleRange: [0.82, 1.34],
    tints: [0xffffff, 0xfceee6, 0xf6e2d6]
  },
  desert_marigold: {
    archetype: 'flower',
    bloomStyle: 'cup',
    stems: 5,
    height: 0.46,
    spread: 0.36,
    bloomRadius: 0.11,
    stemColor: 0x6c7c4e,
    leafTipColor: 0x8c9866,
    petalColor: 0xe6941c,
    centerColor: 0xffc838,
    scaleRange: [0.8, 1.3],
    tints: [0xffffff, 0xfcf2dc, 0xf4e4c4]
  },

  // --- FERNS, SHRUBS, SUCCULENTS, REEDS & MUSHROOMS (8) ---
  woodland_fern: {
    archetype: 'fern',
    fronds: 7,
    length: 0.88,
    baseColor: 0x264c28,
    tipColor: 0x5e8c3a,
    scaleRange: [0.82, 1.42],
    tints: [0xeef6e6, 0xffffff, 0xe0ecd6]
  },
  sagebrush: {
    archetype: 'shrub',
    height: 0.88,
    spread: 0.46,
    puffs: 5,
    puffRadius: 0.36,
    squash: 0.72,
    woodColor: 0x625346,
    baseColor: 0x5c6d5a,
    tipColor: 0x8ea088,
    scaleRange: [0.78, 1.38],
    tints: [0xf0f4ec, 0xffffff, 0xe4eadc]
  },
  berry_bramble: {
    archetype: 'shrub',
    height: 0.84,
    spread: 0.46,
    puffs: 5,
    puffRadius: 0.38,
    squash: 0.76,
    woodColor: 0x513f2e,
    baseColor: 0x33562c,
    tipColor: 0x597e38,
    berryColor: 0xb62e38,
    scaleRange: [0.8, 1.38],
    tints: [0xf2f6ec, 0xffffff, 0xe6ecdc]
  },
  alpine_heather: {
    archetype: 'shrub',
    height: 0.44,
    spread: 0.44,
    puffs: 5,
    puffRadius: 0.28,
    squash: 0.56,
    woodColor: 0x58493c,
    baseColor: 0x3d5c46,
    tipColor: 0x6c825c,
    berryColor: 0x9c64a8,
    scaleRange: [0.78, 1.34],
    tints: [0xf2eef6, 0xffffff, 0xe6e2ec]
  },
  prickly_pear: {
    archetype: 'succulent',
    succulentStyle: 'prickly_pear',
    baseColor: 0x3d6436,
    tipColor: 0x648844,
    bloomColor: 0xe2566c,
    scaleRange: [0.78, 1.36],
    tints: [0xf2f6ea, 0xffffff, 0xe4ecda]
  },
  desert_agave: {
    archetype: 'succulent',
    succulentStyle: 'agave',
    height: 0.82,
    baseColor: 0x3f6456,
    tipColor: 0x72967c,
    scaleRange: [0.78, 1.38],
    tints: [0xedf4f0, 0xffffff, 0xe0eae4]
  },
  river_cattails: {
    archetype: 'reeds',
    height: 1.44,
    baseColor: 0x3c6230,
    tipColor: 0x789640,
    headColor: 0x4e301c,
    scaleRange: [0.82, 1.38],
    tints: [0xf2f6e8, 0xffffff, 0xe6ecda]
  },
  forest_mushrooms: {
    archetype: 'mushroom',
    height: 0.34,
    stemColor: 0xe6dac2,
    capBaseColor: 0xa04224,
    capTopColor: 0xd87630,
    scaleRange: [0.82, 1.38],
    tints: [0xffffff, 0xfaf0e2, 0xf0e4d2]
  }
};

// =============================================================================
// BIOME-DRIVEN GROUND VEGETATION DISTRIBUTION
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

export const BIOME_VEGETATION_ROSTER = {
  greatPlains: [
    'prairie_tallgrass', 'shortgrass_tuft', 'prairie_sunflower', 'prairie_coneflower',
    'golden_buttercup', 'sagebrush', 'prickly_pear', 'river_cattails'
  ],
  rollingBorderlands: [
    'meadow_grass', 'meadow_daisy', 'golden_buttercup', 'wild_clover_blossom',
    'prairie_coneflower', 'woodland_fern', 'berry_bramble', 'river_cattails'
  ],
  easternSeaboard: [
    'meadow_grass', 'shortgrass_tuft', 'meadow_daisy', 'wild_clover_blossom',
    'golden_buttercup', 'berry_bramble', 'woodland_fern', 'river_cattails'
  ],
  denseForest: [
    'woodland_fern', 'woodland_grass', 'berry_bramble', 'forest_mushrooms',
    'indian_paintbrush', 'wild_clover_blossom', 'river_cattails'
  ],
  mountainRidges: [
    'alpine_tussock', 'alpine_lupine', 'indian_paintbrush', 'golden_buttercup',
    'alpine_heather', 'sagebrush'
  ],
  redRockMesas: [
    'sagebrush', 'desert_bunchgrass', 'prickly_pear', 'desert_agave',
    'desert_marigold', 'meadow_grass', 'river_cattails'
  ]
};

/**
 * Returns recommended ground-flora attempt budget per LOD 0 chunk based on dominant biome.
 * Great Plains gets the densest grass carpet; arid mesas stay sparser and wide open.
 */
export function getChunkVegetationAttempts(weights) {
  if (weights.plains > 0.42) return 165;
  if (weights.borderlands > 0.42 || weights.seaboard > 0.42) return 125;
  if (weights.forest > 0.42) return 110;
  if (weights.mountains > 0.42) return 95;
  if (weights.mesas > 0.42) return 78;
  return 115;
}

/**
 * Selects an ecologically authentic ground vegetation species (grass, wildflower, fern, shrub,
 * succulent, cattails, or mushrooms) based on biome, elevation, moisture, water proximity,
 * and smooth ~50m meadow patch noise (`patchNoise`).
 */
export function selectVegetationForLocation({
  weights,
  elevation,
  moisture = 0.5,
  canopyPatch = 0.5,
  patchNoise = 0.5,
  z = 0,
  isNearWater = false,
  inHiddenValley = false,
  roll = 0.5
}) {
  // 0. Emerald Veil Valley sanctuary — lush hidden wildflower & fern meadow
  if (inHiddenValley) {
    if (isNearWater) {
      return roll < 0.52 ? 'river_cattails' : roll < 0.8 ? 'woodland_fern' : 'alpine_lupine';
    }
    if (patchNoise < 0.35) return roll < 0.55 ? 'alpine_lupine' : 'indian_paintbrush';
    if (patchNoise < 0.68) return roll < 0.58 ? 'woodland_fern' : 'meadow_grass';
    return roll < 0.62 ? 'meadow_grass' : 'forest_mushrooms';
  }

  let dom = 'seaboard';
  let maxW = weights.seaboard;
  if (weights.borderlands > maxW) { maxW = weights.borderlands; dom = 'borderlands'; }
  if (weights.forest > maxW) { maxW = weights.forest; dom = 'forest'; }
  if (weights.plains > maxW) { maxW = weights.plains; dom = 'plains'; }
  if (weights.mesas > maxW) { maxW = weights.mesas; dom = 'mesas'; }
  if (weights.mountains > maxW) { maxW = weights.mountains; dom = 'mountains'; }

  // 1. GREAT PLAINS — Primarily sweeping prairie grass (~85%), with occasional wildflower patches!
  if (dom === 'plains') {
    if (isNearWater) {
      return pickWeighted([
        ['river_cattails', 0.44],
        ['prairie_tallgrass', 0.38],
        ['golden_buttercup', 0.18]
      ], roll);
    }
    // Dry warm southern/western fringe -> shortgrass + occasional sage/prickly pear
    if (z > 3000 && moisture < 0.46) {
      return pickWeighted([
        ['shortgrass_tuft', 0.62],
        ['prairie_tallgrass', 0.22],
        ['sagebrush', 0.10],
        ['prickly_pear', 0.06]
      ], roll);
    }
    // Occasional blooming wildflower pocket in moist tallgrass prairie (only ~18% of patches!)
    if (patchNoise > 0.80 && moisture > 0.46) {
      return pickWeighted([
        ['prairie_tallgrass', 0.54],
        ['prairie_sunflower', 0.22],
        ['prairie_coneflower', 0.14],
        ['golden_buttercup', 0.10]
      ], roll);
    }
    // Main open grasslands: almost purely grass!
    return pickWeighted([
      ['prairie_tallgrass', moisture > 0.48 ? 0.72 : 0.48],
      ['shortgrass_tuft', moisture > 0.48 ? 0.24 : 0.46],
      ['sagebrush', 0.04]
    ], roll);
  }

  // 2. RED-ROCK MESAS & BADLANDS — Desert scrub, sagebrush, succulents, bunchgrass & desert blooms
  if (dom === 'mesas') {
    if (isNearWater) {
      return pickWeighted([
        ['river_cattails', 0.42],
        ['meadow_grass', 0.32],
        ['desert_marigold', 0.26]
      ], roll);
    }
    if (patchNoise < 0.36) {
      return pickWeighted([
        ['sagebrush', 0.48],
        ['desert_bunchgrass', 0.34],
        ['desert_marigold', 0.18]
      ], roll);
    }
    if (patchNoise < 0.72) {
      return pickWeighted([
        ['prickly_pear', 0.40],
        ['desert_agave', 0.34],
        ['desert_bunchgrass', 0.26]
      ], roll);
    }
    return pickWeighted([
      ['desert_bunchgrass', 0.42],
      ['sagebrush', 0.34],
      ['prickly_pear', 0.14],
      ['desert_marigold', 0.10]
    ], roll);
  }

  // 3. MOUNTAIN MINING RIDGES — Vibrant subalpine wildflower meadows + hardy alpine tussocks & heather
  if (dom === 'mountains') {
    // High cold alpine zone (above 235m): tough cushion heather & tussocks only
    if (elevation > 235) {
      return pickWeighted([
        ['alpine_tussock', 0.60],
        ['alpine_heather', 0.40]
      ], roll);
    }
    // Classic subalpine wildflower drifts (Lupine & Indian Paintbrush!)
    if (patchNoise < 0.34) {
      return pickWeighted([
        ['alpine_lupine', 0.52],
        ['alpine_tussock', 0.32],
        ['golden_buttercup', 0.16]
      ], roll);
    }
    if (patchNoise < 0.64) {
      return pickWeighted([
        ['indian_paintbrush', 0.48],
        ['alpine_tussock', 0.34],
        ['alpine_heather', 0.18]
      ], roll);
    }
    return pickWeighted([
      ['alpine_tussock', 0.46],
      ['alpine_heather', 0.32],
      ['sagebrush', elevation < 185 ? 0.22 : 0.05],
      ['alpine_lupine', 0.17]
    ], roll);
  }

  // 4. NORTHERN TIMBERLANDS — Lush woodland ferns, shaded grass, berry bushes, mushrooms & glade blooms
  if (dom === 'forest') {
    if (isNearWater) {
      return pickWeighted([
        ['river_cattails', 0.44],
        ['woodland_fern', 0.40],
        ['forest_mushrooms', 0.16]
      ], roll);
    }
    // Deep shady old-growth floor -> ferns, mossy grass, mushrooms, berry brambles
    if (canopyPatch > 0.52) {
      if (patchNoise < 0.45) {
        return pickWeighted([
          ['woodland_fern', 0.58],
          ['woodland_grass', 0.26],
          ['forest_mushrooms', 0.16]
        ], roll);
      }
      return pickWeighted([
        ['woodland_grass', 0.44],
        ['berry_bramble', 0.30],
        ['woodland_fern', 0.18],
        ['forest_mushrooms', 0.08]
      ], roll);
    }
    // Sunlit birch-pine glades -> pops of Indian paintbrush & wild clover!
    return pickWeighted([
      ['woodland_grass', 0.36],
      ['woodland_fern', 0.24],
      ['indian_paintbrush', 0.20],
      ['wild_clover_blossom', 0.12],
      ['berry_bramble', 0.08]
    ], roll);
  }

  // 5. ROLLING BORDERLANDS — Painterly wildflower meadows, clover, daisies, ferns & berry shrubs
  if (dom === 'borderlands') {
    if (isNearWater) {
      return pickWeighted([
        ['river_cattails', 0.46],
        ['woodland_fern', 0.32],
        ['golden_buttercup', 0.22]
      ], roll);
    }
    if (patchNoise < 0.34) {
      return pickWeighted([
        ['meadow_grass', 0.42],
        ['meadow_daisy', 0.34],
        ['golden_buttercup', 0.24]
      ], roll);
    }
    if (patchNoise < 0.66) {
      return pickWeighted([
        ['meadow_grass', 0.40],
        ['wild_clover_blossom', 0.32],
        ['prairie_coneflower', 0.16],
        ['berry_bramble', 0.12]
      ], roll);
    }
    return pickWeighted([
      ['meadow_grass', 0.46],
      ['woodland_fern', 0.30],
      ['berry_bramble', 0.24]
    ], roll);
  }

  // 6. EASTERN SEABOARD — Coastal meadow grass, daisies, clover, buttercups & estuary reeds
  if (isNearWater) {
    return pickWeighted([
      ['river_cattails', 0.50],
      ['meadow_grass', 0.32],
      ['golden_buttercup', 0.18]
    ], roll);
  }
  // Sandy coastal dune strip
  if (weights.inlandDist < 420) {
    return pickWeighted([
      ['shortgrass_tuft', 0.52],
      ['meadow_grass', 0.30],
      ['meadow_daisy', 0.18]
    ], roll);
  }
  if (patchNoise < 0.42) {
    return pickWeighted([
      ['meadow_grass', 0.46],
      ['meadow_daisy', 0.32],
      ['wild_clover_blossom', 0.22]
    ], roll);
  }
  if (patchNoise < 0.74) {
    return pickWeighted([
      ['meadow_grass', 0.48],
      ['golden_buttercup', 0.32],
      ['berry_bramble', 0.20]
    ], roll);
  }
  return pickWeighted([
    ['meadow_grass', 0.54],
    ['woodland_fern', 0.26],
    ['berry_bramble', 0.20]
  ], roll);
}

export function getVegetationScale(speciesId, t) {
  const cfg = VEGETATION_SPECIES[speciesId];
  const [minS, maxS] = cfg?.scaleRange || [0.8, 1.35];
  return minS + t * (maxS - minS);
}

// =============================================================================
// GLOBAL GEOMETRY & MATERIAL CACHE (Single draw call per species per chunk!)
// =============================================================================
const _vegCache = new Map();
let _sharedVegMat = null;

function getSharedVegMaterial() {
  if (!_sharedVegMat) {
    _sharedVegMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.93,
      flatShading: true,
      vertexColors: true
    });
  }
  return _sharedVegMat;
}

function buildGeometryForConfig(config, seed) {
  switch (config.archetype) {
    case 'grass':
      return buildGrassTuft(config, seed);
    case 'flower':
      return buildWildflowerCluster(config, seed);
    case 'fern':
      return buildFern(config, seed);
    case 'shrub':
      return buildShrub(config, seed);
    case 'succulent':
      return buildDesertSucculent(config, seed);
    case 'reeds':
      return buildReedsCattails(config, seed);
    case 'mushroom':
      return buildMushroomCluster(config, seed);
    default:
      return buildGrassTuft(config, seed);
  }
}

export function getVegetationPrototype(speciesId) {
  if (_vegCache.has(speciesId)) return _vegCache.get(speciesId);
  const config = VEGETATION_SPECIES[speciesId];
  if (!config) return null;

  const seed = hashString(speciesId);
  const geo = buildGeometryForConfig(config, seed);
  const tints = (config.tints || [0xffffff]).map((hex) => new THREE.Color(hex));
  const proto = { config, geo, mat: getSharedVegMaterial(), tints };
  _vegCache.set(speciesId, proto);
  return proto;
}

/**
 * Builds a single-mesh InstancedMesh pool for any registered ground vegetation species.
 * placements: Array<{ x, y, z, scale, scaleY, rotY, colorT }>
 */
export function buildInstancedVegetation(parent, speciesId, placements, { offsetX = 0, offsetZ = 0 } = {}) {
  if (!placements || placements.length === 0) return null;
  const proto = getVegetationPrototype(speciesId);
  if (!proto) return null;

  const { geo, mat, tints } = proto;
  const mesh = new THREE.InstancedMesh(geo, mat, placements.length);
  mesh.castShadow = false; // Ground flora skips shadow map pass for locked 60 FPS
  mesh.receiveShadow = true;
  mesh.userData.sharedGeo = true;

  const dummy = new THREE.Object3D();
  const cTmp = new THREE.Color();

  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    dummy.position.set(p.x - offsetX, p.y - 0.03, p.z - offsetZ);
    dummy.rotation.set(0, p.rotY, 0);
    dummy.scale.set(p.scale, p.scale * (p.scaleY ?? 1.0), p.scale);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    if (tints.length > 1) {
      const t = Math.max(0, Math.min(0.999, p.colorT ?? 0.5)) * (tints.length - 1);
      const i0 = Math.floor(t);
      const i1 = Math.min(tints.length - 1, i0 + 1);
      cTmp.copy(tints[i0]).lerp(tints[i1], t - i0);
      mesh.setColorAt(i, cTmp);
    }
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  parent.add(mesh);
  return mesh;
}
