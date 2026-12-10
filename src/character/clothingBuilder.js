import * as THREE from 'three';

// ============================================================================
// Procedural Fabric & Leather Texture Generators
// ============================================================================

function shadeHex(hex, amount) {
  const c = new THREE.Color(hex);
  if (amount >= 0) c.lerp(new THREE.Color(0xffffff), amount);
  else c.lerp(new THREE.Color(0x000000), -amount);
  return `#${c.getHexString()}`;
}

function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return { r: Math.round(c.r * 255), g: Math.round(c.g * 255), b: Math.round(c.b * 255) };
}

export function createClothingTexture(pattern, primaryHex, secondaryHex = null, { repeatX = 2, repeatY = 2 } = {}) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const sec = secondaryHex || shadeHex(primaryHex, -0.24);
  const hi = shadeHex(primaryHex, 0.22);
  const dark = shadeHex(primaryHex, -0.38);

  ctx.fillStyle = primaryHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 1865 + pattern.length * 97;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  if (pattern === 'plaid') {
    // Authentic frontier flannel plaid check
    ctx.fillStyle = dark;
    ctx.globalAlpha = 0.42;
    for (let i = 0; i < size; i += 64) {
      ctx.fillRect(i, 0, 22, size);
      ctx.fillRect(0, i, size, 22);
    }
    ctx.fillStyle = sec;
    ctx.globalAlpha = 0.55;
    for (let i = 32; i < size; i += 64) {
      ctx.fillRect(i, 0, 8, size);
      ctx.fillRect(0, i, size, 8);
    }
    ctx.fillStyle = hi;
    ctx.globalAlpha = 0.42;
    for (let i = 35; i < size; i += 64) {
      ctx.fillRect(i, 0, 2, size);
      ctx.fillRect(0, i, size, 2);
    }
    ctx.globalAlpha = 1.0;
  } else if (pattern === 'pinstripe') {
    // Crisp 1865 Victorian saloon & gentleman vertical stripes
    ctx.fillStyle = sec;
    ctx.globalAlpha = 0.50;
    for (let x = 0; x < size; x += 14) {
      ctx.fillRect(x, 0, 4, size);
    }
    ctx.fillStyle = hi;
    ctx.globalAlpha = 0.28;
    for (let x = 5; x < size; x += 14) {
      ctx.fillRect(x, 0, 1.5, size);
    }
    ctx.globalAlpha = 1.0;
  } else if (pattern === 'denim') {
    // Diagonal workwear denim twill grain
    const base = hexToRgb(primaryHex);
    ctx.strokeStyle = `rgba(${Math.min(255, base.r + 36)}, ${Math.min(255, base.g + 40)}, ${Math.min(255, base.b + 48)}, 0.18)`;
    ctx.lineWidth = 1.6;
    for (let i = -size; i < size * 2; i += 6) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    for (let y = 0; y < size; y += 3) {
      if (rand() > 0.4) ctx.fillRect(0, y, size, 1);
    }
  } else if (pattern === 'serape') {
    // Rich woven Southwestern Vaquero serape horizontal stripes & geometric diamonds
    const bandColors = [primaryHex, dark, '#e5d4b0', sec, '#2a221d', '#d69d3b', primaryHex, '#e5d4b0'];
    const bandH = size / 8;
    for (let b = 0; b < 8; b++) {
      ctx.fillStyle = bandColors[b % bandColors.length];
      ctx.fillRect(0, b * bandH, size, bandH);
      // Thin accent pinstripes between bands
      ctx.fillStyle = 'rgba(20, 14, 10, 0.35)';
      ctx.fillRect(0, b * bandH, size, 2);
    }
    // Geometric woven diamond motifs on two key bands
    ctx.fillStyle = '#e9dcc0';
    for (const bandY of [bandH * 1.5, bandH * 5.5]) {
      for (let x = 16; x < size; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, bandY - 10);
        ctx.lineTo(x + 12, bandY);
        ctx.lineTo(x, bandY + 10);
        ctx.lineTo(x - 12, bandY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = sec;
        ctx.beginPath();
        ctx.moveTo(x, bandY - 5);
        ctx.lineTo(x + 6, bandY);
        ctx.lineTo(x, bandY + 5);
        ctx.lineTo(x - 6, bandY);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#e9dcc0';
      }
    }
  } else if (pattern === 'leather') {
    // Burnished pebbled saddle leather grain
    const rgb = hexToRgb(dark);
    for (let i = 0; i < 650; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 1.2 + rand() * 3.0;
      ctx.fillStyle = rand() > 0.35
        ? `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${(0.08 + rand() * 0.14).toFixed(2)})`
        : `rgba(255, 232, 198, ${(0.04 + rand() * 0.08).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'fleece') {
    // Plush mottled shearling / wool curls
    for (let i = 0; i < 900; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 2 + rand() * 5.5;
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,250,240,0.20)' : 'rgba(130,110,85,0.16)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (pattern === 'ribbed') {
    // Thermal knit union-suit ribbing
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let x = 0; x < size; x += 6) ctx.fillRect(x, 0, 2, size);
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    for (let x = 2; x < size; x += 6) ctx.fillRect(x, 0, 1, size);
  } else {
    // Default woven linen / canvas / wool
    const alt = hexToRgb(sec);
    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = `rgba(${alt.r}, ${alt.g}, ${alt.b}, ${(0.04 + rand() * 0.06).toFixed(3)})`;
      ctx.fillRect(0, y, size, 2);
    }
    for (let x = 0; x < size; x += 4) {
      ctx.fillStyle = `rgba(${alt.r}, ${alt.g}, ${alt.b}, ${(0.03 + rand() * 0.05).toFixed(3)})`;
      ctx.fillRect(x, 0, 2, size);
    }
  }

  // Subtle fabric fold shading
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.06)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.03)');
  grad.addColorStop(1, 'rgba(0,0,0,0.06)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  return tex;
}

// ============================================================================
// Parametric Open-Front Shell & Curved Riding-Panel Geometries
// ============================================================================

/**
 * Creates a smooth lofted torso shell (vest or coat torso) conforming cleanly
 * over the sculpted character torso with an optional open front V/gap!
 * Angle theta = 0 is +Z (front center), PI/2 is +X, PI is -Z (back), 3*PI/2 is -X.
 */
function createTorsoShellGeometry(traits, {
  radialPad = 0.009,
  yBottom = 0.035,
  yTop = 0.495,
  frontOpenRad = 0.28,
  vNeckDrop = 0.0,
  bottomFlare = 0.0,
  radialSegs = 22
} = {}) {
  const fem = traits.gender === 'feminine' ? 1 : traits.gender === 'androgynous' ? 0.45 : 0;
  const sw = traits.shoulderWidth;
  const tm = traits.torsoMass;
  const hw = traits.hipWidth;

  const baseRings = [
    [0.032, 0.130 * hw * THREE.MathUtils.lerp(0.95, 1.03, fem) * (0.55 + 0.45 * tm), 0.094 * tm, 0.096 * tm, 0.0],
    [0.075, 0.134 * hw * THREE.MathUtils.lerp(0.96, 1.01, fem) * (0.52 + 0.48 * tm), 0.098 * tm, 0.098 * tm, 0.0],
    [0.15,  0.137 * THREE.MathUtils.lerp(1.00, 0.85, fem) * (0.48 + 0.52 * tm), 0.100 * tm, 0.098 * tm, 0.0],
    [0.25,  0.158 * THREE.MathUtils.lerp(1.03, 0.93, fem) * (0.55 + 0.45 * tm), 0.110 * tm, 0.105 * tm, 0.005],
    [0.36,  0.178 * THREE.MathUtils.lerp(1.06, 0.92, fem) * sw * 0.96, 0.116 * tm, 0.109 * tm, fem * 0.020 + (1 - fem) * 0.005],
    [0.44,  0.174 * THREE.MathUtils.lerp(1.06, 0.90, fem) * sw, 0.104 * tm, 0.100 * tm, fem * 0.004],
    [0.49,  0.122 * THREE.MathUtils.lerp(1.04, 0.91, fem) * sw, 0.084 * (0.65 + 0.35 * tm), 0.084 * (0.65 + 0.35 * tm), 0.0]
  ];

  // Filter & sample rings between yBottom and yTop
  const rings = [];
  const sampleBase = (targetY) => {
    for (let i = 0; i < baseRings.length - 1; i++) {
      const a = baseRings[i];
      const b = baseRings[i + 1];
      if (targetY >= a[0] && targetY <= b[0]) {
        const t = (targetY - a[0]) / Math.max(0.0001, b[0] - a[0]);
        return [
          targetY,
          THREE.MathUtils.lerp(a[1], b[1], t),
          THREE.MathUtils.lerp(a[2], b[2], t),
          THREE.MathUtils.lerp(a[3], b[3], t),
          THREE.MathUtils.lerp(a[4], b[4], t)
        ];
      }
    }
    return targetY < baseRings[0][0] ? [...baseRings[0], targetY].slice(0, 5) : [...baseRings[baseRings.length - 1]];
  };

  const ringCount = 8;
  for (let i = 0; i < ringCount; i++) {
    const f = i / (ringCount - 1);
    const y = THREE.MathUtils.lerp(yBottom, yTop, f);
    const s = sampleBase(Math.max(0.032, Math.min(0.49, y)));
    const flare = (1.0 - f) * bottomFlare;
    rings.push([y, s[1] + radialPad + flare, s[2] + radialPad + flare, s[3] + radialPad + flare, s[4], f]);
  }

  const closed = frontOpenRad <= 0.005;
  const startA = closed ? 0 : frontOpenRad;
  const endA = closed ? Math.PI * 2 : Math.PI * 2 - frontOpenRad;

  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [y, rx, fz, bz, chestPush, f] = rings[r];
    // Optional V-neck opening wider near the top chest
    const extraOpen = !closed ? 0 : (vNeckDrop > 0 && f > 0.55 ? (f - 0.55) / 0.45 * vNeckDrop : 0);
    const a0 = closed ? extraOpen : startA;
    const a1 = closed ? Math.PI * 2 - extraOpen : endA;

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = THREE.MathUtils.lerp(a0, a1, u);
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const sq = f >= 0.55 && f <= 0.85 ? 0.90 : 0.96;
      const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), sq);
      const cz = Math.sign(cosT) * Math.pow(Math.abs(cosT), sq);

      let z = cz >= 0 ? cz * fz : cz * bz;
      if (cz > 0.25 && chestPush > 0) {
        const dualMound = fem > 0.2 ? 0.72 + 0.28 * Math.cos(sx * Math.PI * 1.6) : 1.0;
        z += chestPush * Math.pow(cz, 1.4) * Math.max(0.2, dualMound);
      }
      positions.push(sx * rx, y, z);
      uvs.push(u, f);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Creates a smooth curved hanging cloth panel (coat tails, poncho drapes, skirt gores)
 * hanging down from local y = 0 to y = -length along angular arc [thetaStart, thetaEnd].
 * Uses DoubleSide materials so lining and outer drape render cleanly from every riding angle!
 */
function createCurvedClothPanelGeometry({
  topRx = 0.16,
  topRz = 0.12,
  botRx = 0.22,
  botRz = 0.16,
  length = 0.55,
  thetaStart = 0.3,
  thetaEnd = 2.6,
  pivotOffsetX = 0,
  pivotOffsetZ = 0,
  segsU = 12,
  segsV = 7,
  bottomCurve = 0.0
} = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const v = iv / segsV;
    const y = -v * length;
    const rx = THREE.MathUtils.lerp(topRx, botRx, Math.pow(v, 0.92));
    const rz = THREE.MathUtils.lerp(topRz, botRz, Math.pow(v, 0.92));
    for (let iu = 0; iu <= segsU; iu++) {
      const u = iu / segsU;
      const theta = THREE.MathUtils.lerp(thetaStart, thetaEnd, u);
      const px = Math.sin(theta) * rx - pivotOffsetX;
      const pz = Math.cos(theta) * rz - pivotOffsetZ;
      const hemCurve = Math.sin(u * Math.PI) * bottomCurve * v;
      positions.push(px, y - hemCurve, pz);
      uvs.push(u, 1.0 - v);
    }
  }

  const stride = segsU + 1;
  for (let iv = 0; iv < segsV; iv++) {
    for (let iu = 0; iu < segsU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = (iv + 1) * stride + iu;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createTaperedCylinder(rTop, rBot, len, segs = 12) {
  const geo = new THREE.CylinderGeometry(rTop, rBot, len, segs);
  geo.translate(0, -len * 0.5, 0);
  return geo;
}

/**
 * Helper to create a curved cylindrical hat brim whose edges curl upward on the sides
 * (Cattleman / Sombrero) or dip slightly front/back (Pinch-Front / Gambler).
 */
function createShapedHatBrimGeometry({
  innerR = 0.088,
  outerR = 0.19,
  sideCurl = 0.026,
  frontDip = 0.012,
  backDip = 0.008,
  rxScale = 0.94,
  rzScale = 1.12,
  radialSegs = 32,
  ringSegs = 5
} = {}) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r <= ringSegs; r++) {
    const f = r / ringSegs;
    const rad = THREE.MathUtils.lerp(innerR, outerR, f);
    const curlWeight = Math.pow(f, 1.65);
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const x = sinT * rad * rxScale;
      const z = cosT * rad * rzScale;
      // Side curl upward (sin^2), front (+Z) & back (-Z) dip downward
      const y =
        sideCurl * (sinT * sinT) * curlWeight -
        (cosT > 0 ? frontDip * cosT * cosT : backDip * cosT * cosT) * curlWeight;
      positions.push(x, y, z);
      uvs.push(u, f);
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringSegs; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = (r + 1) * stride + s;
      const d = c + 1;
      indices.push(a, c, d, a, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// 1. HATS (15 Distinct 1865 Frontier & Victorian Styles)
// ============================================================================

export function buildHatAssembly(traits, mats, fp) {
  const g = new THREE.Group();
  const hat = traits.outfit.hat;
  if (!hat || hat === 'none') return g;

  const hatMat = mats.hat;
  const bandMat = mats.hatBand;
  const trimMat = mats.accent;
  const buckleMat = mats.buckle;

  // Adapt cleanly to sculpted head width so hats fit every face shape snugly
  const sx = Math.max(0.92, fp.width * 1.01);
  const baseY = 0.072;

  const addRibbonBand = (rx, rz, y, h = 0.022, mat = bandMat) => {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(rx, rx * 1.02, h, 24), mat);
    band.scale.set(1, 1, rz / rx);
    band.position.y = y;
    g.add(band);
  };

  switch (hat) {
    case 'cattleman': {
      // Iconic Cattleman cowboy Stetson: tall creased crown + swept-up side brim
      g.position.set(0, baseY, -0.005);
      g.rotation.x = -0.05;
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.195 * sx, sideCurl: 0.036, frontDip: 0.016, backDip: 0.010, rxScale: 0.96, rzScale: 1.15
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      // Creased crown built from sculpted lofted dome with center valley dent
      const crownGeo = new THREE.CylinderGeometry(0.082 * sx, 0.095 * sx, 0.108, 24, 6);
      const pos = crownGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        let py = pos.getY(i);
        const pz = pos.getZ(i) * 1.15;
        if (py > 0.015) {
          // Center cattleman crease along Z + slight front side pinches
          const topT = (py - 0.015) / 0.04;
          const centerCrease = Math.exp(-Math.pow(px / 0.028, 2)) * 0.024 * topT;
          py -= centerCrease;
        }
        const pinch = pz > 0.02 && py > -0.01 ? 0.88 : 1.0;
        pos.setXYZ(i, px * pinch, py, pz);
      }
      crownGeo.computeVertexNormals();
      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.y = 0.052;
      crown.castShadow = true;
      g.add(crown);

      addRibbonBand(0.096 * sx, 0.110 * sx, 0.015, 0.020, bandMat);
      const sidePin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.016, 0.022), buckleMat);
      sidePin.position.set(-0.095 * sx, 0.015, 0.018);
      g.add(sidePin);
      break;
    }

    case 'gambler': {
      // Riverboat Gambler: crisp flat telescope crown + pencil-rolled curled brim + accent ribbon
      g.position.set(0, baseY + 0.004, -0.004);
      g.rotation.x = -0.04;
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.172 * sx, sideCurl: 0.022, frontDip: -0.006, backDip: -0.006, rxScale: 0.96, rzScale: 1.14
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.086 * sx, 0.094 * sx, 0.082, 24), hatMat);
      crown.scale.set(1, 1, 1.14);
      crown.position.y = 0.041;
      crown.castShadow = true;
      g.add(crown);

      // Telescope recessed ring rim on top
      const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.074 * sx, 0.010, 8, 22), hatMat);
      topRim.rotation.x = Math.PI * 0.5;
      topRim.scale.set(1, 1.14, 1);
      topRim.position.y = 0.080;
      g.add(topRim);

      addRibbonBand(0.095 * sx, 0.109 * sx, 0.014, 0.024, trimMat);
      // Tiny tucked Ace card / feather accent on left side
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.032, 0.024), mats.whiteTrim);
      card.position.set(-0.095 * sx, 0.030, 0.015);
      card.rotation.z = 0.18;
      g.add(card);
      break;
    }

    case 'pinch_front': {
      // Frontier Ranger / Outlaw wide pinch-front hat tilted low over eyes
      g.position.set(0, baseY - 0.004, 0.0);
      g.rotation.x = 0.04;
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.205 * sx, sideCurl: 0.014, frontDip: 0.024, backDip: 0.014, rxScale: 0.98, rzScale: 1.16
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      const crownGeo = new THREE.CylinderGeometry(0.074 * sx, 0.096 * sx, 0.104, 22, 5);
      const pos = crownGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let px = pos.getX(i);
        let py = pos.getY(i);
        const pz = pos.getZ(i) * 1.14;
        if (pz > 0.0 && py > -0.02) {
          px *= 0.80 + 0.20 * (1 - THREE.MathUtils.clamp(pz / 0.09, 0, 1));
        }
        if (py > 0.02) py -= Math.exp(-Math.pow(px / 0.034, 2)) * 0.018;
        pos.setXYZ(i, px, py, pz);
      }
      crownGeo.computeVertexNormals();
      const crown = new THREE.Mesh(crownGeo, hatMat);
      crown.position.y = 0.050;
      crown.castShadow = true;
      g.add(crown);

      addRibbonBand(0.097 * sx, 0.111 * sx, 0.014, 0.022, bandMat);
      break;
    }

    case 'sombrero': {
      // Wide dramatic Vaquero Sombrero with sweeping upturned brim & ornate band
      g.position.set(0, baseY + 0.004, -0.006);
      g.rotation.x = -0.08;
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.268 * sx, sideCurl: 0.052, frontDip: -0.046, backDip: -0.046, rxScale: 1.0, rzScale: 1.08
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      // Embroidered outer brim trim ring
      const trimRing = new THREE.Mesh(new THREE.TorusGeometry(0.258 * sx, 0.008, 7, 32), trimMat);
      trimRing.rotation.x = Math.PI * 0.5;
      trimRing.scale.set(1.0, 1.08, 1.0);
      trimRing.position.y = 0.046;
      g.add(trimRing);

      // Tall tapered conical crown
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.058 * sx, 0.098 * sx, 0.145, 22), hatMat);
      crown.scale.set(1, 1, 1.10);
      crown.position.y = 0.072;
      crown.castShadow = true;
      g.add(crown);
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.058 * sx, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hatMat);
      dome.scale.set(1, 0.55, 1.10);
      dome.position.y = 0.142;
      g.add(dome);

      addRibbonBand(0.098 * sx, 0.108 * sx, 0.018, 0.028, trimMat);
      addRibbonBand(0.093 * sx, 0.102 * sx, 0.036, 0.010, buckleMat);
      break;
    }

    case 'bowler': {
      // Classic 1865 Eastern Derby / Bowler
      g.position.set(0, baseY + 0.004, -0.004);
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.132 * sx, sideCurl: 0.024, frontDip: -0.006, backDip: -0.008, rxScale: 0.96, rzScale: 1.12
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.095 * sx, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), hatMat);
      dome.scale.set(1.0, 1.15, 1.12);
      dome.position.y = 0.002;
      dome.castShadow = true;
      g.add(dome);

      addRibbonBand(0.096 * sx, 0.108 * sx, 0.013, 0.022, bandMat);
      break;
    }

    case 'top_hat': {
      // Tall Victorian Stovepipe Top Hat
      g.position.set(0, baseY + 0.005, -0.004);
      g.rotation.x = -0.03;
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.145 * sx, sideCurl: 0.022, frontDip: 0.005, backDip: 0.005, rxScale: 0.96, rzScale: 1.12
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      // Slight outward flare at the top stovepipe rim
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.104 * sx, 0.091 * sx, 0.175, 24), hatMat);
      crown.scale.set(1, 1, 1.12);
      crown.position.y = 0.088;
      crown.castShadow = true;
      g.add(crown);

      addRibbonBand(0.094 * sx, 0.105 * sx, 0.018, 0.032, trimMat);
      break;
    }

    case 'flat_cap': {
      // Dockworker / Newsboy Tweed Flat Cap
      g.position.set(0, baseY - 0.002, 0.0);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.102 * sx, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), hatMat);
      body.scale.set(1.04, 0.56, 1.24);
      body.position.set(0, 0.008, 0.010);
      body.rotation.x = 0.10;
      body.castShadow = true;
      g.add(body);

      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.094 * sx, 0.104 * sx, 0.012, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.90), bandMat);
      visor.scale.set(0.95, 1.0, 1.12);
      visor.position.set(0, 0.004, 0.056);
      visor.rotation.x = 0.16;
      visor.castShadow = true;
      g.add(visor);

      const topBtn = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), bandMat);
      topBtn.position.set(0, 0.064, -0.004);
      g.add(topBtn);
      break;
    }

    case 'cavalry_slouch': {
      // 1865 Cavalry Slouch Hat — right brim pinned sharply upward with brass rosette & gold cord!
      g.position.set(0, baseY, -0.004);
      const brimGeo = createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.188 * sx, sideCurl: 0.016, frontDip: 0.012, backDip: 0.010, rxScale: 0.96, rzScale: 1.14
      });
      // Pin the left side (-X) sharply upward against the crown!
      const pos = brimGeo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let px = pos.getX(i);
        let py = pos.getY(i);
        if (px < -0.088 * sx) {
          const t = THREE.MathUtils.clamp((-px - 0.088 * sx) / (0.10 * sx), 0, 1);
          px = -0.088 * sx - Math.cos(t * 1.25) * 0.095 * sx * t;
          py += Math.sin(t * 1.35) * 0.088;
        }
        pos.setXY(i, px, py);
      }
      brimGeo.computeVertexNormals();
      const brim = new THREE.Mesh(brimGeo, hatMat);
      brim.castShadow = true;
      g.add(brim);

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.082 * sx, 0.096 * sx, 0.108, 22), hatMat);
      crown.scale.set(1, 1, 1.14);
      crown.position.y = 0.054;
      crown.castShadow = true;
      g.add(crown);

      // Gold cavalry hat cord + brass rosette pin
      const cord = new THREE.Mesh(new THREE.TorusGeometry(0.097 * sx, 0.007, 7, 24), buckleMat);
      cord.rotation.x = Math.PI * 0.5;
      cord.scale.set(1, 1.14, 1);
      cord.position.y = 0.014;
      g.add(cord);

      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), buckleMat);
      pin.rotation.z = Math.PI * 0.5;
      pin.position.set(-0.104 * sx, 0.058, 0.010);
      g.add(pin);
      break;
    }

    case 'kepi': {
      // 1865 Frontier Military Kepi Forage Cap
      g.position.set(0, baseY - 0.002, -0.002);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.086 * sx, 0.095 * sx, 0.072, 20), hatMat);
      base.scale.set(1, 1, 1.10);
      base.position.set(0, 0.036, 0.008);
      base.rotation.x = 0.22;
      base.castShadow = true;
      g.add(base);

      const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.086 * sx, 0.098 * sx, 0.010, 16, 1, false, -Math.PI * 0.44, Math.PI * 0.88), mats.sole);
      visor.scale.set(0.96, 1.0, 1.18);
      visor.position.set(0, 0.002, 0.056);
      visor.rotation.x = 0.26;
      visor.castShadow = true;
      g.add(visor);

      // Brass chinstrap band & side buttons
      const strap = new THREE.Mesh(new THREE.TorusGeometry(0.095 * sx, 0.0055, 6, 18, Math.PI), mats.sole);
      strap.rotation.set(Math.PI * 0.5, 0, -Math.PI * 0.5);
      strap.scale.set(1, 1.10, 1);
      strap.position.set(0, 0.016, 0.012);
      g.add(strap);
      for (const s of [-1, 1]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 6), buckleMat);
        b.position.set(s * 0.094 * sx, 0.018, 0.012);
        g.add(b);
      }
      break;
    }

    case 'boater': {
      // Crisp Eastern Straw Boater with colored grosgrain band
      g.position.set(0, baseY + 0.008, -0.004);
      g.rotation.x = -0.04;
      const strawMat = mats.straw;
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.165 * sx, 0.165 * sx, 0.008, 28), strawMat);
      brim.scale.set(0.97, 1, 1.12);
      brim.castShadow = true;
      g.add(brim);

      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.092 * sx, 0.095 * sx, 0.068, 24), strawMat);
      crown.scale.set(1, 1, 1.12);
      crown.position.y = 0.036;
      crown.castShadow = true;
      g.add(crown);

      addRibbonBand(0.096 * sx, 0.107 * sx, 0.018, 0.026, trimMat);
      break;
    }

    case 'sun_bonnet': {
      // 1865 Pioneer Sun Bonnet — arched sheltering front brim, gathered crown & chin ribbons!
      g.position.set(0, 0.024, -0.005);
      // Arched bonnet hood framing the face cleanly without covering eyes
      const hood = new THREE.Mesh(
        new THREE.CylinderGeometry(0.132 * sx, 0.106 * sx, 0.118, 22, 1, true, -Math.PI * 0.62, Math.PI * 1.24),
        hatMat
      );
      hood.rotation.x = Math.PI * 0.5;
      hood.position.set(0, 0.028, 0.038);
      hood.castShadow = true;
      g.add(hood);

      // Gathered rear bonnet crown
      const rearCrown = new THREE.Mesh(new THREE.SphereGeometry(0.108 * sx, 18, 12), hatMat);
      rearCrown.scale.set(1.02, 1.0, 1.05);
      rearCrown.position.set(0, 0.026, -0.028);
      rearCrown.castShadow = true;
      g.add(rearCrown);

      // Back neck cape curtain
      const curtain = new THREE.Mesh(
        new THREE.CylinderGeometry(0.100 * sx, 0.125 * sx, 0.085, 16, 1, true, Math.PI * 0.58, Math.PI * 0.84),
        hatMat
      );
      curtain.position.set(0, -0.048, -0.016);
      g.add(curtain);

      // Ribbon trim around bonnet rim + ties framing cheeks
      const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.108 * sx, 0.008, 7, 20, Math.PI * 1.2), trimMat);
      ribbon.rotation.z = -Math.PI * 0.1;
      ribbon.position.set(0, 0.028, -0.008);
      g.add(ribbon);
      for (const s of [-1, 1]) {
        const tie = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.095, 0.008), trimMat);
        tie.position.set(s * 0.072 * sx, -0.088, 0.028);
        tie.rotation.z = s * -0.18;
        g.add(tie);
      }
      break;
    }

    case 'coonskin': {
      // Mountain-Man Fur Coonskin Cap with striped raccoon tail hanging down the back!
      g.position.set(0, baseY - 0.004, -0.006);
      const furMat = mats.fur;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.108 * sx, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), furMat);
      cap.scale.set(1.04, 0.92, 1.15);
      cap.position.y = 0.002;
      cap.castShadow = true;
      g.add(cap);

      // Plush fur headband cuff
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.096 * sx, 0.024, 8, 22), furMat);
      cuff.rotation.x = Math.PI * 0.5;
      cuff.scale.set(1.0, 1.12, 1.0);
      cuff.position.y = 0.006;
      cuff.castShadow = true;
      g.add(cuff);

      // Ringed raccoon tail draping gracefully down the back of the head!
      const ringCount = 6;
      for (let i = 0; i < ringCount; i++) {
        const f = i / (ringCount - 1);
        const r = THREE.MathUtils.lerp(0.026, 0.016, f);
        const seg = new THREE.Mesh(
          new THREE.CylinderGeometry(r * 0.95, r * 1.05, 0.036, 10),
          i % 2 === 0 ? furMat : mats.sole
        );
        seg.position.set(0, -0.015 - i * 0.032, -0.118 - Math.sin(f * Math.PI) * 0.015);
        seg.rotation.x = 0.12 - f * 0.14;
        seg.castShadow = true;
        g.add(seg);
      }
      break;
    }

    case 'tricorn_trapper': {
      // Rakishly tilted wide weathered frontier trapper felt hat
      g.position.set(0, baseY + 0.002, -0.005);
      g.rotation.set(-0.04, 0, 0.09);
      const brim = new THREE.Mesh(createShapedHatBrimGeometry({
        innerR: 0.088 * sx, outerR: 0.218 * sx, sideCurl: 0.028, frontDip: 0.032, backDip: 0.020, rxScale: 1.02, rzScale: 1.14
      }), hatMat);
      brim.castShadow = true;
      g.add(brim);

      const crown = new THREE.Mesh(new THREE.SphereGeometry(0.095 * sx, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), hatMat);
      crown.scale.set(1.0, 1.12, 1.12);
      crown.castShadow = true;
      g.add(crown);

      addRibbonBand(0.096 * sx, 0.109 * sx, 0.014, 0.020, bandMat);
      // Small frontier feather tucked on right
      const feather = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.095, 6), trimMat);
      feather.position.set(0.096 * sx, 0.056, -0.008);
      feather.rotation.set(-0.22, 0, -0.35);
      feather.scale.set(0.45, 1.0, 1.0);
      g.add(feather);
      break;
    }

    case 'headband': {
      // Woven frontier cloth brow band + twin trailing cloth tails at nape
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.089 * sx, 0.089 * sx, 0.028, 24, 1, true), hatMat);
      band.scale.set(1.0, 1.0, 1.14);
      band.position.set(0, 0.054, -0.002);
      band.rotation.x = -0.10;
      g.add(band);

      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), hatMat);
      knot.position.set(0, 0.040, -0.104);
      g.add(knot);
      for (const s of [-1, 1]) {
        const tail = new THREE.Mesh(new THREE.BoxGeometry(0.020, 0.125, 0.006), hatMat);
        tail.position.set(s * 0.016, -0.022, -0.108);
        tail.rotation.set(0.18, 0, s * 0.16);
        g.add(tail);
      }
      break;
    }
  }

  return g;
}

// ============================================================================
// 2. EYEWEAR & FACEWEAR (7 Styles — Glasses, Monocle, Eyepatch, Outlaw Mask)
// ============================================================================

export function buildEyewearAssembly(traits, mats, fp, sampleFrontHeadZ) {
  const g = new THREE.Group();
  const style = traits.outfit.eyewear;
  if (!style || style === 'none') return g;

  const eyeX = 0.0295 * traits.eyeSpacing * fp.width;
  const eyeY = 0.008;
  const eyeZ = sampleFrontHeadZ(eyeX, eyeY, traits, fp) + 0.016;
  const bridgeZ = sampleFrontHeadZ(0, eyeY + 0.003, traits, fp) + 0.015;
  const templeX = 0.084 * fp.width;

  const frameMat = mats.buckle;
  const glassMat = style === 'tinted_specs' ? mats.tintedGlass : mats.clearGlass;

  if (style === 'round_specs' || style === 'tinted_specs') {
    const r = 0.0175;
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0018, 7, 20), frameMat);
      rim.position.set(side * eyeX, eyeY, eyeZ);
      g.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 18), glassMat);
      lens.position.set(side * eyeX, eyeY, eyeZ - 0.0005);
      g.add(lens);

      // Side temple wire reaching smoothly over ear
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * (eyeX + r), eyeY + 0.002, eyeZ - 0.001),
        new THREE.Vector3(side * (templeX + 0.005), eyeY + 0.005, 0.018),
        new THREE.Vector3(side * (templeX + 0.003), eyeY + 0.006, -0.026),
        new THREE.Vector3(side * (templeX + 0.002), eyeY - 0.014, -0.036)
      ]);
      const arm = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.0014, 5, false), frameMat);
      g.add(arm);
    }
    // Nose bridge arch
    const bridgeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-eyeX + r, eyeY + 0.003, eyeZ),
      new THREE.Vector3(0, eyeY + 0.008, bridgeZ + 0.005),
      new THREE.Vector3(eyeX - r, eyeY + 0.003, eyeZ)
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(bridgeCurve, 8, 0.0016, 5, false), frameMat));
  } else if (style === 'monocle') {
    const r = 0.0185;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0022, 8, 22), frameMat);
    rim.position.set(eyeX, eyeY, eyeZ);
    g.add(rim);
    const lens = new THREE.Mesh(new THREE.CircleGeometry(r * 0.94, 18), mats.clearGlass);
    lens.position.set(eyeX, eyeY, eyeZ - 0.0005);
    g.add(lens);

    // Delicate drooping gold chain to collar
    const chain = new THREE.CatmullRomCurve3([
      new THREE.Vector3(eyeX + r, eyeY - 0.004, eyeZ),
      new THREE.Vector3(templeX + 0.004, eyeY - 0.055, eyeZ - 0.018),
      new THREE.Vector3(templeX * 0.72, -0.108, 0.025)
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(chain, 12, 0.0012, 5, false), frameMat));
  } else if (style === 'eyepatch_left' || style === 'eyepatch_right') {
    const side = style === 'eyepatch_left' ? -1 : 1;
    const patch = new THREE.Mesh(new THREE.SphereGeometry(0.020, 12, 10), mats.sole);
    patch.scale.set(1.06, 0.96, 0.36);
    patch.position.set(side * eyeX, eyeY, eyeZ - 0.004);
    g.add(patch);

    // Diagonal leather strap wrapping smoothly over brow and around cranium
    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.094 * fp.width, 0.0035, 6, 28), mats.sole);
    strap.scale.set(0.95, 1.0, 1.12);
    strap.rotation.set(Math.PI * 0.44, side * -0.28, 0);
    strap.position.set(0, 0.020, -0.004);
    g.add(strap);
  } else if (style === 'bandana_mask') {
    // Classic Outlaw Lower-Face Bandana Mask wrapping cleanly over nose bridge, cheeks & chin!
    const maskMat = mats.accent;
    const noseZ = sampleFrontHeadZ(0, -0.006, traits, fp) + 0.018;
    const chinZ = sampleFrontHeadZ(0, -0.088, traits, fp) + 0.024;
    const cheekW = 0.088 * fp.width;

    // Sculpted triangular cloth drape over lower face
    const segsU = 16;
    const segsV = 8;
    const positions = [];
    const uvs = [];
    const indices = [];
    for (let iv = 0; iv <= segsV; iv++) {
      const v = iv / segsV; // 0 = nose bridge top edge, 1 = pointed hanging bottom tip
      for (let iu = 0; iu <= segsU; iu++) {
        const u = iu / segsU;
        const theta = THREE.MathUtils.lerp(-Math.PI * 0.72, Math.PI * 0.72, u);
        const centerFactor = Math.cos(theta * 0.65);
        const topY = -0.006 - (1 - centerFactor) * 0.018;
        const botY = -0.075 - Math.pow(Math.max(0, Math.cos(theta)), 1.6) * 0.095;
        const y = THREE.MathUtils.lerp(topY, botY, v);
        const radX = cheekW * (1.02 - v * 0.10);
        const radZ = THREE.MathUtils.lerp(noseZ, chinZ + 0.016, v);
        const x = Math.sin(theta) * radX;
        const z = Math.cos(theta) * radZ;
        positions.push(x, y, z);
        uvs.push(u, v);
      }
    }
    const stride = segsU + 1;
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = (iv + 1) * stride + iu;
        const d = c + 1;
        indices.push(a, c, d, a, d, b);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, maskMat);
    mesh.castShadow = true;
    g.add(mesh);

    // Tie knot & tails behind the neck
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 6), maskMat);
    knot.position.set(0, -0.052, -0.078);
    g.add(knot);
  }

  return g;
}

// ============================================================================
// 3. NECKWEAR (7 Styles — Neckerchief, Bolo, Bow Tie, Cravat, Scarf, Medallion)
// ============================================================================

export function buildNeckwearAssembly(traits, metrics, mats) {
  const g = new THREE.Group();
  const style = traits.outfit.neckwear;
  if (!style || style === 'none') return g;

  const { torsoLen, chestFrontZ, neckR } = metrics;
  const collarY = torsoLen * 0.965;
  const accentMat = mats.accent;
  const buckleMat = mats.buckle;

  switch (style) {
    case 'bandana_neck': {
      // Folded frontier cowboy neckerchief around neck with triangular point down chest
      const ring = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.24, 0.020, 8, 18), accentMat);
      ring.rotation.x = Math.PI * 0.5 + 0.14;
      ring.position.set(0, collarY + 0.008, 0.008);
      ring.castShadow = true;
      g.add(ring);

      const flap = new THREE.Mesh(new THREE.ConeGeometry(0.074, 0.138, 4), accentMat);
      flap.rotation.set(Math.PI - 0.14, Math.PI * 0.25, 0);
      flap.scale.set(1.05, 1.0, 0.22);
      flap.position.set(0, collarY - 0.058, chestFrontZ * 0.88 + 0.012);
      flap.castShadow = true;
      g.add(flap);

      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 6), accentMat);
      knot.position.set(0, collarY - 0.002, neckR * 1.18 + 0.010);
      g.add(knot);
      break;
    }

    case 'bolo_tie': {
      // Braided leather cord + turquoise/brass ornamental slide + silver tips
      const cord = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.14, 0.005, 6, 18), mats.sole);
      cord.rotation.x = Math.PI * 0.5 + 0.16;
      cord.position.set(0, collarY + 0.010, 0.006);
      g.add(cord);

      const slide = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.008, 12), buckleMat);
      slide.rotation.x = Math.PI * 0.5;
      slide.scale.set(0.85, 1.0, 1.2);
      slide.position.set(0, collarY - 0.022, chestFrontZ * 0.94 + 0.014);
      g.add(slide);

      const stone = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), accentMat);
      stone.scale.set(0.82, 1.15, 0.45);
      stone.position.set(0, collarY - 0.022, chestFrontZ * 0.94 + 0.019);
      g.add(stone);

      for (const s of [-1, 1]) {
        const strand = new THREE.Mesh(new THREE.CylinderGeometry(0.0032, 0.0032, 0.125, 6), mats.sole);
        strand.position.set(s * 0.012, collarY - 0.088, chestFrontZ * 0.98 + 0.012);
        strand.rotation.z = s * 0.07;
        g.add(strand);
        const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0055, 0.022, 6), buckleMat);
        tip.rotation.x = Math.PI;
        tip.position.set(s * 0.017, collarY - 0.155, chestFrontZ * 0.98 + 0.012);
        g.add(tip);
      }
      break;
    }

    case 'bow_tie': {
      const z = neckR * 1.08 + 0.018;
      const knot = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.016, 0.014), accentMat);
      knot.position.set(0, collarY - 0.004, z);
      g.add(knot);
      for (const s of [-1, 1]) {
        const wing = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.044, 4), accentMat);
        wing.rotation.z = s * Math.PI * 0.5;
        wing.scale.set(1.0, 1.0, 0.35);
        wing.position.set(s * 0.024, collarY - 0.004, z - 0.002);
        g.add(wing);
      }
      break;
    }

    case 'cravat': {
      // Puffed Victorian silk ascot / cravat + gold stickpin
      const band = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.15, 0.016, 7, 16), accentMat);
      band.rotation.x = Math.PI * 0.5;
      band.position.set(0, collarY + 0.012, 0.004);
      g.add(band);

      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 10), accentMat);
      puff.scale.set(0.92, 1.38, 0.42);
      puff.position.set(0, collarY - 0.046, chestFrontZ * 0.90 + 0.014);
      g.add(puff);

      const pin = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 8, 6), buckleMat);
      pin.position.set(0, collarY - 0.040, chestFrontZ * 0.90 + 0.032);
      g.add(pin);
      break;
    }

    case 'scarf_trail': {
      // Cozy wrapped wool trail scarf with draped chest tail
      const wrap1 = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.34, 0.028, 9, 20), accentMat);
      wrap1.rotation.x = Math.PI * 0.5 + 0.08;
      wrap1.position.set(0, collarY + 0.016, 0.006);
      wrap1.castShadow = true;
      g.add(wrap1);

      const wrap2 = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.30, 0.022, 8, 20), accentMat);
      wrap2.rotation.x = Math.PI * 0.5 - 0.12;
      wrap2.position.set(0, collarY - 0.008, 0.008);
      wrap2.castShadow = true;
      g.add(wrap2);

      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.24, 0.016), accentMat);
      tail.position.set(0.044, collarY - 0.128, chestFrontZ + 0.016);
      tail.rotation.set(-0.08, 0, -0.10);
      tail.castShadow = true;
      g.add(tail);
      break;
    }

    case 'sheriff_medallion': {
      const cord = new THREE.Mesh(new THREE.TorusGeometry(neckR * 1.18, 0.004, 6, 18), mats.sole);
      cord.rotation.x = Math.PI * 0.5 + 0.24;
      cord.position.set(0, collarY + 0.002, 0.012);
      g.add(cord);

      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.006, 12), buckleMat);
      disc.rotation.x = Math.PI * 0.5;
      disc.position.set(0, collarY - 0.096, chestFrontZ + 0.014);
      g.add(disc);
      const gem = new THREE.Mesh(new THREE.SphereGeometry(0.010, 8, 6), accentMat);
      gem.scale.set(1, 1, 0.45);
      gem.position.set(0, collarY - 0.096, chestFrontZ + 0.018);
      g.add(gem);
      break;
    }
  }

  return g;
}

// ============================================================================
// 4. SHIRT DETAILS & ARMS (10 Distinct Styles — Sleeves, Collars, Bibs, Fringe)
// ============================================================================

export function buildShirtTorsoExtras(traits, metrics, mats, torsoGroup, pelvisGroup, clothPanels) {
  const style = traits.outfit.shirt;
  const { torsoLen, torsoScaleY, chestFrontZ, fem, tm, pelW, pelD } = metrics;

  // Bare skin V-neck inset for open-collar styles
  const isOpenCollar = style === 'eastern_henley' || style === 'union_suit' || style === 'sleeveless_trail' || style === 'fringe_buckskin' || style === 'tunic_frontier';
  if (isOpenCollar) {
    const chestZ = 0.094 * tm;
    const vNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.022, 0.095, 10), mats.skin);
    vNeck.position.set(0, torsoLen * 0.935, chestZ * 0.42);
    vNeck.rotation.x = 0.30;
    vNeck.scale.set(1.0, 1.0, 0.72);
    torsoGroup.add(vNeck);
  }

  // Collar construction
  const collarMat = style === 'striped_saloon' || style === 'pioneer_blouse' ? mats.whiteTrim : mats.shirtTrim;
  if (style !== 'union_suit' && style !== 'sleeveless_trail') {
    for (const s of [-1, 1]) {
      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.036, 0.014), collarMat);
      collar.position.set(s * 0.044, torsoLen * 0.985, 0.025);
      collar.rotation.set(0.28, s * -0.58, s * -0.25);
      collar.castShadow = true;
      torsoGroup.add(collar);
    }
    const backCollar = new THREE.Mesh(
      new THREE.TorusGeometry(0.066 * THREE.MathUtils.lerp(1.04, 0.90, fem), 0.013, 7, 14, Math.PI * 1.25),
      collarMat
    );
    backCollar.position.set(0, torsoLen * 0.99, -0.004);
    backCollar.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.875);
    torsoGroup.add(backCollar);
  }

  // Style-specific chest tailoring
  const tilt = fem > 0.2 ? -0.05 : 0.03;
  if (style === 'bib_front') {
    // Iconic 1865 Cavalry / Frontier double-row brass-buttoned shield bib
    const bib = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.225 * torsoScaleY, 0.014), mats.shirtTrim);
    bib.position.set(0, torsoLen * 0.68, chestFrontZ + 0.004);
    bib.rotation.x = tilt;
    bib.castShadow = true;
    torsoGroup.add(bib);

    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.005, 8), mats.buckle);
        btn.rotation.x = Math.PI * 0.5 + tilt;
        btn.position.set(s * 0.054, torsoLen * (0.83 - i * 0.082), chestFrontZ + 0.013);
        torsoGroup.add(btn);
      }
    }
  } else if (style === 'pioneer_blouse') {
    // High Victorian ruffled stand collar & front lace jabot strip
    const highCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.064, 0.070, 0.044, 16), mats.whiteTrim);
    highCollar.position.set(0, torsoLen * 1.015, 0.004);
    torsoGroup.add(highCollar);
    const jabot = new THREE.Mesh(new THREE.BoxGeometry(0.054, 0.19 * torsoScaleY, 0.010), mats.whiteTrim);
    jabot.position.set(0, torsoLen * 0.72, chestFrontZ + 0.005);
    jabot.rotation.x = tilt;
    torsoGroup.add(jabot);
  } else if (style === 'fringe_buckskin') {
    // V-shaped suede yoke across chest with hanging frontier buckskin leather fringe!
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.075, 0.012), mats.shirtTrim);
    yoke.position.set(0, torsoLen * 0.80, chestFrontZ + 0.003);
    torsoGroup.add(yoke);
    for (let i = -5; i <= 5; i++) {
      const len = 0.072 - Math.abs(i) * 0.004;
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.008, len, 0.006), mats.shirtTrim);
      strip.position.set(i * 0.022, torsoLen * 0.75 - len * 0.5 - Math.abs(i) * 0.003, chestFrontZ + 0.009);
      torsoGroup.add(strip);
    }
  } else {
    // Placket + horn/brass buttons + optional flannel pockets
    const placketLen = style === 'button_dress' || style === 'plaid_flannel' || style === 'striped_saloon' ? 0.34 : 0.145;
    const placketY = style === 'button_dress' || style === 'plaid_flannel' || style === 'striped_saloon' ? 0.56 : 0.74;
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.022, placketLen * torsoScaleY, 0.005), collarMat);
    placket.position.set(0, torsoLen * placketY, chestFrontZ + 0.001);
    placket.rotation.x = tilt;
    torsoGroup.add(placket);

    const btnCount = placketLen > 0.2 ? 5 : 3;
    for (let i = 0; i < btnCount; i++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0046, 0.004, 8), mats.button);
      btn.rotation.x = Math.PI * 0.5 + tilt;
      const frac = 0.83 - i * (placketLen > 0.2 ? 0.13 : 0.068);
      btn.position.set(0, torsoLen * frac, chestFrontZ + 0.004);
      torsoGroup.add(btn);
    }

    if (style === 'plaid_flannel') {
      for (const s of [-1, 1]) {
        const pock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.072, 0.007), mats.shirtTrim);
        pock.position.set(s * 0.072, torsoLen * 0.68, chestFrontZ + 0.003);
        torsoGroup.add(pock);
      }
    }
  }

  // Frontier Tunic: untucked side-split lower hem panels on pelvis (horse-safe!)
  if (style === 'tunic_frontier') {
    const addTunicFlap = (role, thetaStart, thetaEnd, mountRotX, mountRotZ) => {
      const piv = new THREE.Group();
      piv.position.set(0, 0.055 * torsoScaleY, 0);
      const geo = createCurvedClothPanelGeometry({
        topRx: pelW * 1.02, topRz: pelD * 1.08,
        botRx: pelW * 1.18, botRz: pelD * 1.24,
        length: 0.24 * torsoScaleY,
        thetaStart, thetaEnd, segsU: 8, segsV: 4
      });
      const mesh = new THREE.Mesh(geo, mats.shirtDouble);
      mesh.castShadow = true;
      piv.add(mesh);
      pelvisGroup.add(piv);
      clothPanels.push({
        pivot: piv, role,
        restRotX: 0, restRotZ: 0,
        mountRotX, mountRotZ,
        strideWeight: 0.28, gallopWeight: 0.22,
        rotX: 0, rotZ: 0, velX: 0, velZ: 0
      });
    };
    addTunicFlap('front', -0.78, 0.78, -0.58, 0);
    addTunicFlap('back', Math.PI - 0.86, Math.PI + 0.86, 0.48, 0);
  }
}

/**
 * Determines sleeve coverage for each arm based on equipped Shirt + Coat.
 */
export function getArmSleeveSpec(outfit) {
  const coat = outfit.coat;
  const shirt = outfit.shirt;
  // Long-sleeved coats override arm sleeve appearance cleanly
  const coatHasSleeves = ['duster_coat', 'frock_coat', 'tailcoat', 'ranch_jacket', 'shearling_coat', 'buckskin_coat', 'cavalry_coat'].includes(coat);
  if (coatHasSleeves) {
    return { mode: 'coat_full', coatStyle: coat };
  }
  if (shirt === 'sleeveless_trail') {
    return { mode: 'sleeveless', coatStyle: 'none' };
  }
  if (shirt === 'button_dress' || shirt === 'bib_front' || shirt === 'pioneer_blouse' || shirt === 'fringe_buckskin' || shirt === 'striped_saloon') {
    return { mode: 'shirt_full', hasGarters: shirt === 'striped_saloon', hasPuff: shirt === 'pioneer_blouse', hasFringe: shirt === 'fringe_buckskin' };
  }
  // eastern_henley, plaid_flannel, union_suit, tunic_frontier -> classic rolled mid-forearm sleeve!
  return { mode: 'shirt_rolled', coatStyle: 'none' };
}

// ============================================================================
// 5. VESTS (7 Distinct Tailored & Frontier Styles)
// ============================================================================

export function buildVestAssembly(traits, metrics, mats) {
  const g = new THREE.Group();
  const style = traits.outfit.vest;
  if (!style || style === 'none') return g;

  const { torsoLen, torsoScaleY, chestFrontZ, fem, sw } = metrics;
  const vestMat = mats.vest;
  const trimMat = mats.vestTrim;
  const buckleMat = mats.buckle;
  const fleeceMat = mats.fleece;

  // Contoured outer torso shell (+0.009m above shirt) with clean V-cut chest
  const isCorset = style === 'corset_bodice';
  const yBot = isCorset ? 0.022 : 0.044;
  const yTop = isCorset ? 0.37 : 0.475;
  const frontOpen = style === 'double_breasted' ? 0.04 : style === 'quilted_vest' ? 0.06 : isCorset ? 0.02 : 0.14;

  const shellGeo = createTorsoShellGeometry(traits, {
    radialPad: 0.0092,
    yBottom: yBot,
    yTop,
    frontOpenRad: frontOpen,
    vNeckDrop: isCorset ? 0.18 : 0.34,
    bottomFlare: isCorset ? 0.016 : 0.004
  });
  const shell = new THREE.Mesh(shellGeo, vestMat);
  shell.scale.set(1, torsoScaleY, 1);
  shell.castShadow = true;
  shell.receiveShadow = true;
  g.add(shell);

  const tilt = fem > 0.2 ? -0.05 : 0.03;

  if (style === 'tailored_vest' || style === 'double_breasted') {
    // Classic 5-button or double-breasted waistcoat + gleaming gold pocket-watch chain!
    const cols = style === 'double_breasted' ? [-0.032, 0.032] : [0];
    for (const cx of cols) {
      for (let i = 0; i < 4; i++) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0052, 0.006, 8), buckleMat);
        btn.rotation.x = Math.PI * 0.5 + tilt;
        btn.position.set(cx, torsoLen * (0.58 - i * 0.115), chestFrontZ + 0.013);
        g.add(btn);
      }
    }
    // Gold pocket-watch chain curving gracefully across lower vest front
    const chainPts = [
      new THREE.Vector3(-0.088, torsoLen * 0.28, chestFrontZ + 0.004),
      new THREE.Vector3(-0.042, torsoLen * 0.22, chestFrontZ + 0.015),
      new THREE.Vector3(0.0, torsoLen * 0.29, chestFrontZ + 0.014),
      new THREE.Vector3(0.046, torsoLen * 0.22, chestFrontZ + 0.015),
      new THREE.Vector3(0.088, torsoLen * 0.28, chestFrontZ + 0.004)
    ];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(chainPts), 14, 0.0025, 5, false), buckleMat));

    if (style === 'double_breasted') {
      // Formal shawl lapels framing chest
      for (const s of [-1, 1]) {
        const lap = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.16 * torsoScaleY, 0.012), trimMat);
        lap.position.set(s * 0.052, torsoLen * 0.72, chestFrontZ + 0.008);
        lap.rotation.set(tilt, s * -0.22, s * -0.24);
        g.add(lap);
      }
    }
  } else if (style === 'leather_vest') {
    // Rugged frontier laced leather vest with shoulder yokes & brass studs
    for (let i = 0; i < 4; i++) {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.006, 0.008), mats.sole);
      lace.position.set(0, torsoLen * (0.54 - i * 0.105), chestFrontZ + 0.013);
      lace.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.16;
      g.add(lace);
    }
    for (const s of [-1, 1]) {
      const stud = new THREE.Mesh(new THREE.SphereGeometry(0.0065, 8, 6), buckleMat);
      stud.position.set(s * 0.095 * sw, torsoLen * 0.72, chestFrontZ + 0.004);
      g.add(stud);
    }
  } else if (style === 'sheepskin_vest') {
    // Plush fleece trim around collar, front opening, and hem!
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.086, 0.022, 8, 18), fleeceMat);
    collar.rotation.x = Math.PI * 0.5 + 0.18;
    collar.position.set(0, torsoLen * 0.94, 0.004);
    g.add(collar);

    for (const s of [-1, 1]) {
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.36 * torsoScaleY, 0.020), fleeceMat);
      edge.position.set(s * 0.038, torsoLen * 0.48, chestFrontZ + 0.011);
      edge.rotation.x = tilt;
      g.add(edge);
    }
  } else if (style === 'quilted_vest') {
    // Horizontal padded trail-vest quilt ribs + high stand collar
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.080, 0.086, 0.052, 16), vestMat);
    stand.position.set(0, torsoLen * 0.96, 0.0);
    g.add(stand);
    for (let i = 0; i < 4; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(0.145 * sw, 0.008, 6, 18), trimMat);
      rib.rotation.x = Math.PI * 0.5;
      rib.scale.set(1.0, 0.74, 1.0);
      rib.position.y = torsoLen * (0.24 + i * 0.17);
      g.add(rib);
    }
  } else if (style === 'corset_bodice') {
    // Contoured 1865 frontier laced waist bodice with cross-front laces & brass grommets
    for (let i = 0; i < 5; i++) {
      const y = torsoLen * (0.58 - i * 0.105);
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.005, 0.008), mats.whiteTrim);
      lace.position.set(0, y, chestFrontZ + 0.013);
      lace.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.22;
      g.add(lace);
    }
  }

  return g;
}

// ============================================================================
// 6. COATS, DUSTERS, PONCHOS, CAPES & SHAWLS (11 Styles — 100% Horse-Safe!)
// ============================================================================

export function buildCoatAssembly(traits, metrics, mats, chestGroup, pelvisGroup, clothPanels) {
  const style = traits.outfit.coat;
  if (!style || style === 'none') return;

  const { torsoLen, torsoScaleY, chestFrontZ, fem, sw, tm, pelW, pelD, thighLen, shinLen } = metrics;
  const coatMat = mats.coat;
  const coatDouble = mats.coatDouble;
  const trimMat = mats.coatTrim;
  const buckleMat = mats.buckle;
  const fleeceMat = mats.fleece;
  const ponchoMat = mats.poncho;

  const coatContainer = new THREE.Group();
  chestGroup.add(coatContainer);

  // ---- A. DRAPED SHOULDER GARMENTS (Poncho, Shawl, Drifter Mantle) ----
  if (style === 'frontier_poncho' || style === 'shawl_wrap' || style === 'cape_drifter') {
    const isPoncho = style === 'frontier_poncho';
    const isShawl = style === 'shawl_wrap';
    const mat = isPoncho || isShawl ? ponchoMat : coatDouble;

    // Sculpted shoulder yoke covering upper chest & shoulders cleanly
    const yoke = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.228 * sw, 0.145 * torsoScaleY, 22, 1, true),
      mat
    );
    yoke.scale.set(1.0, 1.0, 0.72 * (0.75 + 0.25 * tm));
    yoke.position.set(0, torsoLen * 0.89, 0);
    yoke.castShadow = true;
    coatContainer.add(yoke);

    // Collar / clasp at throat
    const neckRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.086, 0.016, 7, 18),
      style === 'cape_drifter' ? trimMat : mat
    );
    neckRing.rotation.x = Math.PI * 0.5 + 0.12;
    neckRing.position.set(0, torsoLen * 0.97, 0.005);
    coatContainer.add(neckRing);

    if (style === 'cape_drifter') {
      // Brass cloak clasp chain at throat
      const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.016, 0.012), buckleMat);
      clasp.position.set(0, torsoLen * 0.92, chestFrontZ * 0.78 + 0.018);
      coatContainer.add(clasp);
    }

    const addChestDrape = (role, { topRx, topRz, botRx, botRz, length, thetaStart, thetaEnd, mountRotX, mountRotZ, bottomCurve = 0.04 }) => {
      const piv = new THREE.Group();
      piv.position.set(0, torsoLen * 0.84, 0);
      const geo = createCurvedClothPanelGeometry({
        topRx, topRz, botRx, botRz, length, thetaStart, thetaEnd,
        segsU: 12, segsV: 6, bottomCurve
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      piv.add(mesh);

      // Decorative tassel fringe dots along bottom edge of poncho & shawl
      if (isPoncho || isShawl) {
        const count = 7;
        for (let i = 0; i < count; i++) {
          const u = (i + 0.5) / count;
          const th = THREE.MathUtils.lerp(thetaStart, thetaEnd, u);
          const tassel = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.003, 0.042, 5), mats.whiteTrim);
          const yOff = -length - Math.sin(u * Math.PI) * bottomCurve - 0.016;
          tassel.position.set(Math.sin(th) * botRx, yOff, Math.cos(th) * botRz);
          piv.add(tassel);
        }
      }

      coatContainer.add(piv);
      clothPanels.push({
        pivot: piv, role,
        restRotX: 0, restRotZ: 0,
        mountRotX, mountRotZ,
        strideWeight: role === 'back' ? 0.22 : 0.14,
        gallopWeight: role === 'back' ? 0.55 : 0.28,
        rotX: 0, rotZ: 0, velX: 0, velZ: 0
      });
    };

    const topW = 0.224 * sw;
    const topD = 0.158 * (0.72 + 0.28 * tm);
    if (isPoncho) {
      // 4-panel authentic serape poncho: lifts cleanly over reins, pommel & cantle when mounted!
      addChestDrape('front', { topRx: topW, topRz: topD, botRx: topW * 1.12, botRz: topD * 1.24, length: 0.44 * torsoScaleY, thetaStart: -0.92, thetaEnd: 0.92, mountRotX: -0.34, mountRotZ: 0, bottomCurve: 0.10 });
      addChestDrape('back',  { topRx: topW, topRz: topD, botRx: topW * 1.18, botRz: topD * 1.28, length: 0.52 * torsoScaleY, thetaStart: Math.PI - 0.96, thetaEnd: Math.PI + 0.96, mountRotX: 0.42, mountRotZ: 0, bottomCurve: 0.10 });
      addChestDrape('side_left',  { topRx: topW, topRz: topD, botRx: topW * 1.24, botRz: topD * 1.14, length: 0.36 * torsoScaleY, thetaStart: -Math.PI + 0.88, thetaEnd: -0.84, mountRotX: -0.22, mountRotZ: -0.30, bottomCurve: 0.05 });
      addChestDrape('side_right', { topRx: topW, topRz: topD, botRx: topW * 1.24, botRz: topD * 1.14, length: 0.36 * torsoScaleY, thetaStart: 0.84, thetaEnd: Math.PI - 0.88, mountRotX: -0.22, mountRotZ: 0.30, bottomCurve: 0.05 });
    } else if (isShawl) {
      // Frontier woven triangular shawl: warm back & shoulder wrap leaving front bodice visible!
      addChestDrape('back', { topRx: topW, topRz: topD, botRx: topW * 1.18, botRz: topD * 1.26, length: 0.48 * torsoScaleY, thetaStart: Math.PI - 1.15, thetaEnd: Math.PI + 1.15, mountRotX: 0.34, mountRotZ: 0, bottomCurve: 0.14 });
      addChestDrape('side_left',  { topRx: topW, topRz: topD, botRx: topW * 1.14, botRz: topD * 1.12, length: 0.34 * torsoScaleY, thetaStart: -Math.PI + 1.05, thetaEnd: -0.45, mountRotX: -0.18, mountRotZ: -0.22, bottomCurve: 0.04 });
      addChestDrape('side_right', { topRx: topW, topRz: topD, botRx: topW * 1.14, botRz: topD * 1.12, length: 0.34 * torsoScaleY, thetaStart: 0.45, thetaEnd: Math.PI - 1.05, mountRotX: -0.18, mountRotZ: 0.22, bottomCurve: 0.04 });
    } else {
      // Drifter Shoulder Mantle: sweeping outlaw half-cloak billowing back in a gallop!
      addChestDrape('back', { topRx: topW * 1.02, topRz: topD, botRx: topW * 1.48, botRz: topD * 1.48, length: 0.62 * torsoScaleY, thetaStart: Math.PI - 1.38, thetaEnd: Math.PI + 1.38, mountRotX: 0.52, mountRotZ: 0, bottomCurve: 0.08 });
    }
    return;
  }

  // ---- B. TAILORED SLEEVED COATS & JACKETS ----
  const isClosedFront = style === 'cavalry_coat';
  const frontOpenRad = isClosedFront ? 0.02 : (style === 'tailcoat' ? 0.44 : 0.34);

  const upperGeo = createTorsoShellGeometry(traits, {
    radialPad: 0.0175,
    yBottom: style === 'ranch_jacket' ? 0.055 : 0.012,
    yTop: 0.492,
    frontOpenRad,
    bottomFlare: 0.008
  });
  const upperMesh = new THREE.Mesh(upperGeo, coatDouble);
  upperMesh.scale.set(1, torsoScaleY, 1);
  upperMesh.castShadow = true;
  upperMesh.receiveShadow = true;
  coatContainer.add(upperMesh);

  // Coat Collar & Lapels
  const isShearling = style === 'shearling_coat';
  const collarMat = isShearling ? fleeceMat : trimMat;
  const collarR = 0.088 * THREE.MathUtils.lerp(1.05, 0.92, fem);
  const backCollar = new THREE.Mesh(
    new THREE.TorusGeometry(collarR, isShearling ? 0.028 : 0.018, 8, 18, Math.PI * 1.45),
    collarMat
  );
  backCollar.position.set(0, torsoLen * 0.985, -0.006);
  backCollar.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.775);
  coatContainer.add(backCollar);

  if (!isClosedFront) {
    for (const s of [-1, 1]) {
      const lapel = new THREE.Mesh(
        new THREE.BoxGeometry(isShearling ? 0.060 : 0.048, 0.24 * torsoScaleY, isShearling ? 0.024 : 0.014),
        collarMat
      );
      lapel.position.set(s * 0.068, torsoLen * 0.68, chestFrontZ + 0.018);
      lapel.rotation.set(0.04, s * -0.34, s * -0.14);
      lapel.castShadow = true;
      coatContainer.add(lapel);
    }
  }

  // Style-specific upper coat details
  if (style === 'duster_coat') {
    // Iconic Frontier Riding Duster Shoulder Storm Capelet!
    const capelet = new THREE.Mesh(
      new THREE.CylinderGeometry(0.115 * sw, 0.238 * sw, 0.16 * torsoScaleY, 20, 1, true, 0.42, Math.PI * 2 - 0.84),
      coatDouble
    );
    capelet.scale.set(1, 1, 0.68 * (0.78 + 0.22 * tm));
    capelet.position.set(0, torsoLen * 0.80, -0.004);
    capelet.castShadow = true;
    coatContainer.add(capelet);
  } else if (style === 'cavalry_coat') {
    // Brass buttons + shoulder epaulettes + gold stand collar trim
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.084, 0.052, 16), coatMat);
    stand.position.set(0, torsoLen * 0.98, 0);
    coatContainer.add(stand);
    for (let i = 0; i < 5; i++) {
      const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.006, 8), buckleMat);
      btn.rotation.x = Math.PI * 0.5;
      btn.position.set(0, torsoLen * (0.84 - i * 0.145), chestFrontZ + 0.021);
      coatContainer.add(btn);
    }
    for (const s of [-1, 1]) {
      const ep = new THREE.Mesh(new THREE.BoxGeometry(0.076, 0.014, 0.036), buckleMat);
      ep.position.set(s * 0.142 * sw, torsoLen * 0.915, 0.0);
      ep.rotation.z = s * -0.18;
      coatContainer.add(ep);
    }
  } else if (style === 'ranch_jacket') {
    // Cropped waist hem band + twin chest flap pockets
    for (const s of [-1, 1]) {
      const pock = new THREE.Mesh(new THREE.BoxGeometry(0.064, 0.068, 0.012), trimMat);
      pock.position.set(s * 0.095, torsoLen * 0.60, chestFrontZ + 0.014);
      coatContainer.add(pock);
    }
  } else if (style === 'buckskin_coat') {
    // Layered frontier buckskin fringe across chest & back yoke
    for (const zSide of [-1, 1]) {
      for (let i = -4; i <= 4; i++) {
        if (zSide > 0 && Math.abs(i) < 2) continue;
        const f = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.078, 0.006), trimMat);
        f.position.set(i * 0.028, torsoLen * 0.66, zSide * (chestFrontZ + 0.018));
        coatContainer.add(f);
      }
    }
  } else if (style === 'shearling_coat') {
    // Heavy leather horn toggles across front
    for (let i = 0; i < 3; i++) {
      const tog = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.044, 6), mats.sole);
      tog.rotation.z = Math.PI * 0.5;
      tog.position.set(0, torsoLen * (0.64 - i * 0.16), chestFrontZ + 0.022);
      coatContainer.add(tog);
    }
  }

  // ---- C. ARTICULATED HORSE-SAFE COAT TAILS (Attached to Pelvis!) ----
  // Every long coat splits into Left Wing, Right Wing, and Back Panel(s) that
  // drape cleanly OVER the rider's thighs & saddle cantle when mounted -> ZERO horse clipping!
  const tailLengths = {
    duster_coat:    thighLen + shinLen * 0.72,
    frock_coat:     thighLen * 0.96,
    tailcoat:       thighLen * 1.02,
    shearling_coat: thighLen * 0.82,
    buckskin_coat:  thighLen * 0.42,
    cavalry_coat:   thighLen * 0.56
  };
  const tailLen = tailLengths[style] || 0;
  if (tailLen <= 0.02) return;

  const waistY = 0.055 * torsoScaleY;
  const topRx = pelW * 1.12;
  const topRz = pelD * 1.18;
  const flareMul = style === 'duster_coat' ? 1.48 : 1.28;
  const botRx = topRx * flareMul;
  const botRz = topRz * flareMul;

  const addCoatTailPanel = (role, { thetaStart, thetaEnd, pivotX = 0, pivotZ = 0, mountRotX, mountRotZ, len = tailLen, strideW = 0.34, gallopW = 0.45 }) => {
    const piv = new THREE.Group();
    piv.position.set(pivotX, waistY, pivotZ);
    const geo = createCurvedClothPanelGeometry({
      topRx, topRz, botRx, botRz,
      length: len,
      thetaStart, thetaEnd,
      pivotOffsetX: pivotX,
      pivotOffsetZ: pivotZ,
      segsU: 10, segsV: 7
    });
    const mesh = new THREE.Mesh(geo, coatDouble);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    piv.add(mesh);

    // Shearling fleece bottom hem border
    if (isShearling) {
      const hemGeo = createCurvedClothPanelGeometry({
        topRx: botRx * 0.99, topRz: botRz * 0.99,
        botRx: botRx * 1.03, botRz: botRz * 1.03,
        length: 0.048,
        thetaStart, thetaEnd,
        pivotOffsetX: pivotX,
        pivotOffsetZ: pivotZ,
        segsU: 8, segsV: 2
      });
      const hem = new THREE.Mesh(hemGeo, fleeceMat);
      hem.position.y = -len + 0.036;
      piv.add(hem);
    }

    pelvisGroup.add(piv);
    clothPanels.push({
      pivot: piv, role,
      restRotX: 0, restRotZ: 0,
      mountRotX, mountRotZ,
      strideWeight: strideW,
      gallopWeight: gallopW,
      rotX: 0, rotZ: 0, velX: 0, velZ: 0
    });
  };

  if (style === 'tailcoat') {
    // Formal cutaway front waist with dramatic twin swallowtails behind (splits cleanly over saddle cantle!)
    addCoatTailPanel('back_left', {
      thetaStart: Math.PI + 0.08, thetaEnd: Math.PI + 0.86,
      pivotX: -pelW * 0.32, pivotZ: -pelD * 0.86,
      mountRotX: 0.72, mountRotZ: -0.26, strideW: 0.26, gallopW: 0.56
    });
    addCoatTailPanel('back_right', {
      thetaStart: Math.PI - 0.86, thetaEnd: Math.PI - 0.08,
      pivotX: pelW * 0.32, pivotZ: -pelD * 0.86,
      mountRotX: 0.72, mountRotZ: 0.26, strideW: 0.26, gallopW: 0.56
    });
  } else {
    // Left outer coat skirt (drapes forward + outward over left riding thigh & saddle skirt!)
    addCoatTailPanel('side_left', {
      thetaStart: -Math.PI + 0.56, thetaEnd: -0.34,
      pivotX: -pelW * 0.84, pivotZ: 0.0,
      mountRotX: -0.58, mountRotZ: -0.50,
      strideW: 0.42, gallopW: 0.36
    });
    // Right outer coat skirt (drapes forward + outward over right riding thigh & saddle skirt!)
    addCoatTailPanel('side_right', {
      thetaStart: 0.34, thetaEnd: Math.PI - 0.56,
      pivotX: pelW * 0.84, pivotZ: 0.0,
      mountRotX: -0.58, mountRotZ: 0.50,
      strideW: 0.42, gallopW: 0.36
    });
    // Back split riding coat tail (sweeps gracefully backward over the saddle cantle & horse croup!)
    addCoatTailPanel('back', {
      thetaStart: Math.PI - 0.62, thetaEnd: Math.PI + 0.62,
      pivotX: 0, pivotZ: -pelD * 0.94,
      mountRotX: 0.68, mountRotZ: 0,
      strideW: 0.26, gallopW: 0.62
    });
  }
}

// ============================================================================
// 7. BELTS, GUNBELTS, HOLSTERS, BANDOLIERS, SASHES & SUSPENDERS (7 Styles)
// ============================================================================

export function buildBeltAssembly(traits, metrics, mats, pelvisGroup, torsoGroup) {
  const style = traits.outfit.belt;
  const { pelW, pelD, torsoScaleY, torsoLen, chestFrontZ, sw } = metrics;
  const beltMat = mats.belt;
  const buckleMat = mats.buckle;
  const beltY = 0.072 * torsoScaleY;

  if (style === 'sash_vaquero') {
    // Richly wrapped Vaquero woven cloth waist sash with side hanging fringe tail!
    const sash = new THREE.Mesh(new THREE.CylinderGeometry(pelW * 1.03, pelW * 1.02, 0.105, 22), mats.accent);
    sash.scale.set(1, 1, (pelD * 1.08) / pelW);
    sash.position.y = beltY - 0.008;
    sash.castShadow = true;
    pelvisGroup.add(sash);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 8), mats.accent);
    knot.position.set(-pelW * 1.02, beltY - 0.014, pelD * 0.36);
    pelvisGroup.add(knot);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.22, 0.016), mats.accent);
    tail.position.set(-pelW * 1.04, beltY - 0.13, pelD * 0.36);
    tail.rotation.z = -0.14;
    pelvisGroup.add(tail);
    return;
  }

  // Standard waist belt (also anchors gunbelts & bandoliers)
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(pelW * 0.99, pelW * 0.99, 0.050, 20), beltMat);
  belt.scale.set(1, 1, (pelD * 1.05) / pelW);
  belt.position.y = beltY;
  belt.castShadow = true;
  pelvisGroup.add(belt);

  // Brass belt buckle
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.050, 0.050, 0.015), buckleMat);
  buckle.position.set(0, beltY, pelD * 1.035);
  pelvisGroup.add(buckle);
  const buckleInner = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.028, 0.018), beltMat);
  buckleInner.position.set(0, beltY, pelD * 1.037);
  pelvisGroup.add(buckleInner);

  const addHipHolster = (side) => {
    const hGroup = new THREE.Group();
    // Slung drop-loop leather gunbelt ring angled across hips
    const slung = new THREE.Mesh(new THREE.CylinderGeometry(pelW * 1.04, pelW * 1.06, 0.044, 20), beltMat);
    slung.scale.set(1, 1, (pelD * 1.09) / pelW);
    slung.position.y = beltY - 0.044;
    slung.rotation.z = side * -0.15;
    pelvisGroup.add(slung);

    // Molded Western leather hip holster positioned cleanly on outer hip (clear of horse saddle!)
    hGroup.position.set(side * (pelW * 1.08 + 0.016), beltY - 0.115, 0.016);
    hGroup.rotation.set(0.10, side * 0.12, side * -0.10);

    const sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.018, 0.175, 10), beltMat);
    sheath.scale.set(0.74, 1.0, 1.24);
    sheath.castShadow = true;
    hGroup.add(sheath);

    // Classic walnut revolver butt peeking cleanly out of holster top!
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.068, 0.038), mats.sole);
    grip.position.set(0, 0.095, -0.018);
    grip.rotation.x = -0.45;
    hGroup.add(grip);

    const hammer = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.036, 8), mats.gunmetal);
    hammer.rotation.x = Math.PI * 0.5;
    hammer.position.set(0, 0.088, 0.016);
    hGroup.add(hammer);

    pelvisGroup.add(hGroup);
  };

  if (style === 'gunbelt_single' || style === 'gunbelt_bandolier') {
    addHipHolster(1); // Classic right-hand fast-draw holster
  } else if (style === 'gunbelt_dual') {
    addHipHolster(-1);
    addHipHolster(1);
  }

  // Brass cartridge loops across waist gunbelt
  if (style === 'gunbelt_single' || style === 'gunbelt_dual' || style === 'gunbelt_bandolier') {
    for (let i = -4; i <= 4; i++) {
      if (Math.abs(i) <= 1) continue;
      const th = i * 0.34;
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.030, 6), buckleMat);
      shell.position.set(Math.sin(th) * (pelW * 1.06), beltY - 0.035, Math.cos(th) * (pelD * 1.12));
      pelvisGroup.add(shell);
    }
  }

  // Diagonal Cross-Chest Leather Cartridge Bandolier
  if (style === 'bandolier' || style === 'gunbelt_bandolier') {
    const bPts = [
      new THREE.Vector3(-0.115 * sw, torsoLen * 0.90, chestFrontZ * 0.65),
      new THREE.Vector3(-0.025, torsoLen * 0.54, chestFrontZ + 0.024),
      new THREE.Vector3(0.115 * sw, torsoLen * 0.14, chestFrontZ * 0.78),
      new THREE.Vector3(0.125 * sw, torsoLen * 0.14, -chestFrontZ * 0.85),
      new THREE.Vector3(0.0, torsoLen * 0.54, -chestFrontZ * 1.04),
      new THREE.Vector3(-0.115 * sw, torsoLen * 0.90, -chestFrontZ * 0.65)
    ];
    const bCurve = new THREE.CatmullRomCurve3(bPts, true);
    const strap = new THREE.Mesh(new THREE.TubeGeometry(bCurve, 32, 0.017, 6, true), beltMat);
    strap.scale.set(1.0, 1.0, 0.85);
    strap.castShadow = true;
    torsoGroup.add(strap);

    // 10 gleaming brass rifle cartridges lined cleanly along the front diagonal strap
    for (let i = 0; i < 10; i++) {
      const t = 0.04 + i * 0.026;
      const pt = bCurve.getPoint(t);
      const cart = new THREE.Mesh(new THREE.CylinderGeometry(0.0055, 0.0055, 0.036, 6), buckleMat);
      cart.position.set(pt.x, pt.y, pt.z * 0.85 + 0.012);
      cart.rotation.z = -0.62;
      torsoGroup.add(cart);
    }
  }

  // Frontier Y-Back Suspenders
  if (style === 'suspenders') {
    for (const s of [-1, 1]) {
      const fPts = [
        new THREE.Vector3(s * 0.092 * sw, torsoLen * 0.04, chestFrontZ * 0.90 + 0.012),
        new THREE.Vector3(s * 0.098 * sw, torsoLen * 0.55, chestFrontZ + 0.014),
        new THREE.Vector3(s * 0.094 * sw, torsoLen * 0.93, 0.0),
        new THREE.Vector3(s * 0.068 * sw, torsoLen * 0.58, -chestFrontZ * 0.98),
        new THREE.Vector3(0, torsoLen * 0.30, -chestFrontZ * 0.96)
      ];
      const strap = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(fPts), 18, 0.012, 6, false), beltMat);
      torsoGroup.add(strap);

      // Brass suspender clip adjuster on chest
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.020, 0.010), buckleMat);
      clip.position.set(s * 0.097 * sw, torsoLen * 0.56, chestFrontZ + 0.018);
      torsoGroup.add(clip);
    }
    const backTail = new THREE.Mesh(new THREE.BoxGeometry(0.028, torsoLen * 0.30, 0.012), beltMat);
    backTail.position.set(0, torsoLen * 0.16, -chestFrontZ * 0.96);
    torsoGroup.add(backTail);
  }
}

// ============================================================================
// 8. GLOVES & WRIST BRACERS (5 Styles)
// ============================================================================

export function buildHandAndGloves(traits, metrics, mats, side, forearmGroup) {
  const { forearmLen, wristR, elbowR, fem, lt } = metrics;
  const style = traits.outfit.gloves;
  const gloveMat = mats.glove;
  const handScale = THREE.MathUtils.lerp(1.04, 0.88, fem) * (0.78 + 0.22 * lt);

  const palmMat = (style === 'riding_gloves' || style === 'gauntlet_gloves' || style === 'fingerless_gloves') ? gloveMat : mats.skin;
  const fingerMat = (style === 'riding_gloves' || style === 'gauntlet_gloves') ? gloveMat : mats.skin;

  const hand = new THREE.Group();
  hand.position.y = -forearmLen;

  const palm = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.068, 0.066), palmMat);
  palm.position.set(0, -0.034, 0.004);
  palm.castShadow = true;
  hand.add(palm);

  const fingers = new THREE.Mesh(new THREE.BoxGeometry(0.029, 0.056, 0.057), fingerMat);
  fingers.position.set(side * -0.005, -0.088, 0.005);
  fingers.rotation.z = side * -0.14;
  fingers.castShadow = true;
  hand.add(fingers);

  const thumb = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.012, 0.046, 7), fingerMat);
  thumb.position.set(side * -0.014, -0.044, 0.038);
  thumb.rotation.set(0.45, 0, side * 0.25);
  hand.add(thumb);

  hand.scale.setScalar(handScale);
  forearmGroup.add(hand);

  if (style === 'riding_gloves') {
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(wristR * 1.18, wristR * 1.08, 0.048, 10), gloveMat);
    cuff.position.y = -forearmLen + 0.024;
    forearmGroup.add(cuff);
  } else if (style === 'gauntlet_gloves') {
    // Wide flared cowboy / cavalry leather gauntlet cuff!
    const gauntlet = new THREE.Mesh(
      new THREE.CylinderGeometry(elbowR * 1.24, wristR * 1.12, forearmLen * 0.44, 12),
      gloveMat
    );
    gauntlet.position.y = -forearmLen * 0.78;
    gauntlet.castShadow = true;
    forearmGroup.add(gauntlet);
    const strap = new THREE.Mesh(new THREE.TorusGeometry(wristR * 1.15, 0.006, 6, 12), mats.buckle);
    strap.rotation.x = Math.PI * 0.5;
    strap.position.y = -forearmLen + 0.024;
    forearmGroup.add(strap);
  } else if (style === 'leather_bracers') {
    const bracer = new THREE.Mesh(
      new THREE.CylinderGeometry(elbowR * 1.02, wristR * 1.12, forearmLen * 0.46, 12),
      gloveMat
    );
    bracer.position.y = -forearmLen * 0.72;
    bracer.castShadow = true;
    forearmGroup.add(bracer);
    for (let i = 0; i < 3; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(wristR * (1.16 + i * 0.06), 0.0045, 5, 12), mats.buckle);
      ring.rotation.x = Math.PI * 0.5;
      ring.position.y = -forearmLen * (0.58 + i * 0.14);
      forearmGroup.add(ring);
    }
  }
}

// ============================================================================
// 9. LEGWEAR, CHAPS & HORSE-SAFE DIVIDED/PRAIRIE SKIRTS (9 Styles)
// ============================================================================

export function buildLegwearExtras(traits, metrics, mats, pelvisGroup, leftThigh, rightThigh, leftShin, rightShin, clothPanels) {
  const style = traits.outfit.pants;
  const { thighTopR, kneeR, ankleR, thighLen, shinLen, pelW, pelD, torsoScaleY } = metrics;

  if (style === 'leather_chaps') {
    // Authentic Batwing Cowboy Riding Chaps attached directly to thighs & shins -> ZERO horse clipping!
    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? leftThigh : rightThigh;
      const sGroup = side < 0 ? leftShin : rightShin;

      // Outer wrapped thigh leather armor + wide batwing flare fin
      const chapThigh = new THREE.Mesh(
        new THREE.CylinderGeometry(thighTopR * 1.12, kneeR * 1.18, thighLen * 0.94, 12, 1, true, side < 0 ? Math.PI * 0.82 : -Math.PI * 0.18, Math.PI * 1.36),
        mats.chapsDouble
      );
      chapThigh.position.y = -thighLen * 0.50;
      chapThigh.castShadow = true;
      tGroup.add(chapThigh);

      const wingUpper = new THREE.Mesh(new THREE.BoxGeometry(0.014, thighLen * 0.88, 0.088), mats.chapsDouble);
      wingUpper.position.set(side * (thighTopR * 1.16), -thighLen * 0.50, -0.016);
      wingUpper.rotation.y = side * -0.18;
      wingUpper.castShadow = true;
      tGroup.add(wingUpper);

      // Lower shin chap + batwing outer flare + silver concho studs
      const chapShin = new THREE.Mesh(
        new THREE.CylinderGeometry(kneeR * 1.18, ankleR * 1.34, shinLen * 0.88, 12, 1, true, side < 0 ? Math.PI * 0.82 : -Math.PI * 0.18, Math.PI * 1.36),
        mats.chapsDouble
      );
      chapShin.position.y = -shinLen * 0.44;
      chapShin.castShadow = true;
      sGroup.add(chapShin);

      const wingLower = new THREE.Mesh(new THREE.BoxGeometry(0.014, shinLen * 0.86, 0.115), mats.chapsDouble);
      wingLower.position.set(side * (kneeR * 1.24), -shinLen * 0.44, -0.018);
      wingLower.rotation.y = side * -0.22;
      wingLower.castShadow = true;
      sGroup.add(wingLower);

      for (let i = 0; i < 3; i++) {
        const concho = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.007, 10), mats.buckle);
        concho.rotation.z = Math.PI * 0.5;
        concho.position.set(side * (kneeR * 1.26), -shinLen * (0.18 + i * 0.28), 0.012);
        sGroup.add(concho);
      }
    }
  } else if (style === 'woolly_chaps') {
    // Shaggy Angora Mountain-Man Fur Riding Chaps attached directly to thighs & shins!
    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? leftThigh : rightThigh;
      const sGroup = side < 0 ? leftShin : rightShin;

      const upperWool = new THREE.Mesh(createTaperedCylinder(thighTopR * 1.26, kneeR * 1.34, thighLen * 0.94, 12), mats.woolly);
      upperWool.position.y = -0.02;
      upperWool.castShadow = true;
      tGroup.add(upperWool);

      const lowerWool = new THREE.Mesh(createTaperedCylinder(kneeR * 1.34, ankleR * 1.56, shinLen * 0.86, 12), mats.woolly);
      lowerWool.castShadow = true;
      sGroup.add(lowerWool);

      // Shaggy fur tufts down the outer leg silhouette
      for (let i = 0; i < 4; i++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(0.044 + (i % 2) * 0.008, 8, 6), mats.woolly);
        puff.scale.set(0.85, 1.35, 1.05);
        puff.position.set(side * (kneeR * 1.28), -shinLen * (0.14 + i * 0.21), 0.012);
        sGroup.add(puff);
      }
    }
  } else if (style === 'buckskin_leggings') {
    // Outer-seam buckskin scout leather fringe down both thighs & shins
    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? leftThigh : rightThigh;
      const sGroup = side < 0 ? leftShin : rightShin;
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        const r = THREE.MathUtils.lerp(thighTopR, kneeR, t);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.016, 0.008), mats.chapsDouble);
        fr.position.set(side * (r + 0.016), -t * thighLen, 0);
        fr.rotation.z = side * -0.42;
        tGroup.add(fr);
      }
      for (let i = 0; i < 6; i++) {
        const t = (i + 0.5) / 6;
        const r = THREE.MathUtils.lerp(kneeR, ankleR, t);
        const fr = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.016, 0.008), mats.chapsDouble);
        fr.position.set(side * (r + 0.018), -t * shinLen * 0.82, 0);
        fr.rotation.z = side * -0.45;
        sGroup.add(fr);
      }
    }
  } else if (style === 'cavalry_breeches') {
    // Classic 1865 US Cavalry gold outer leg stripes!
    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? leftThigh : rightThigh;
      const sGroup = side < 0 ? leftShin : rightShin;
      const st1 = new THREE.Mesh(new THREE.BoxGeometry(0.010, thighLen * 0.96, 0.022), mats.buckle);
      st1.position.set(side * (thighTopR * 0.94), -thighLen * 0.50, 0);
      st1.rotation.z = side * -0.05;
      tGroup.add(st1);
      const st2 = new THREE.Mesh(new THREE.BoxGeometry(0.010, shinLen * 0.80, 0.020), mats.buckle);
      st2.position.set(side * (kneeR * 0.98), -shinLen * 0.40, 0);
      sGroup.add(st2);
    }
  } else if (style === 'denim_work') {
    // Turned-up lighter indigo denim cuffs right above boots
    for (const sGroup of [leftShin, rightShin]) {
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(ankleR * 1.24, ankleR * 1.26, 0.056, 12), mats.whiteTrim);
      cuff.position.y = -shinLen * 0.80;
      sGroup.add(cuff);
    }
  } else if (style === 'riding_skirt' || style === 'pioneer_skirt') {
    // HORSE-SAFE DIVIDED RIDING SKIRT & MULTI-GORE PRAIRIE SKIRT!
    // Each leg wears a generous pleated culotte/skirt cone locked to thigh & shin,
    // while front & back waist gore panels hinge cleanly OVER the saddle pommel & cantle when mounted!
    const isFull = style === 'pioneer_skirt';
    const skirtMat = mats.pantsDouble;

    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? leftThigh : rightThigh;
      const sGroup = side < 0 ? leftShin : rightShin;

      const upperCone = new THREE.Mesh(
        createTaperedCylinder(thighTopR * 1.18, kneeR * (isFull ? 2.15 : 1.85), thighLen * 1.04, 16),
        skirtMat
      );
      upperCone.position.y = 0.02;
      upperCone.castShadow = true;
      upperCone.receiveShadow = true;
      tGroup.add(upperCone);

      const lowerCone = new THREE.Mesh(
        createTaperedCylinder(kneeR * (isFull ? 2.02 : 1.72), ankleR * (isFull ? 3.25 : 2.65), shinLen * (isFull ? 0.84 : 0.72), 16),
        skirtMat
      );
      lowerCone.castShadow = true;
      lowerCone.receiveShadow = true;
      sGroup.add(lowerCone);

      if (isFull) {
        // Ruffled contrast frontier petticoat hem border
        const ruffle = new THREE.Mesh(
          new THREE.CylinderGeometry(ankleR * 3.12, ankleR * 3.38, 0.068, 16, 1, true),
          mats.accent
        );
        ruffle.position.y = -shinLen * 0.82;
        sGroup.add(ruffle);
      }
    }

    // Hinged front & back modesty/riding skirt panels on pelvis (swing over pommel & cantle on horseback!)
    const panelLen = thighLen + shinLen * (isFull ? 0.70 : 0.56);
    const addSkirtGore = (role, thetaStart, thetaEnd, pivotZ, mountRotX) => {
      const piv = new THREE.Group();
      piv.position.set(0, 0.045 * torsoScaleY, pivotZ);
      const geo = createCurvedClothPanelGeometry({
        topRx: pelW * 1.08, topRz: pelD * 1.14,
        botRx: pelW * (isFull ? 1.92 : 1.64), botRz: pelD * (isFull ? 1.88 : 1.62),
        length: panelLen,
        thetaStart, thetaEnd,
        pivotOffsetZ: pivotZ,
        segsU: 10, segsV: 7
      });
      const mesh = new THREE.Mesh(geo, skirtMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      piv.add(mesh);
      pelvisGroup.add(piv);
      clothPanels.push({
        pivot: piv, role,
        restRotX: 0, restRotZ: 0,
        mountRotX, mountRotZ: 0,
        strideWeight: 0.34, gallopWeight: 0.28,
        rotX: 0, rotZ: 0, velX: 0, velZ: 0
      });
    };

    // Front apron gore lifts forward over the saddle horn/lap; back gore drapes back over the cantle!
    addSkirtGore('front', -0.74, 0.74, pelD * 0.86, -0.78);
    addSkirtGore('back', Math.PI - 0.80, Math.PI + 0.80, -pelD * 0.88, 0.66);
  }
}

// ============================================================================
// 10. BOOTS & SPURS (7 Distinct Frontier Footwear Styles)
// ============================================================================

export function buildBootAssembly(traits, metrics, mats) {
  const { shinLen, ankleH, ankleR, kneeR, hRatio, fem, lt } = metrics;
  const style = traits.outfit.boots;
  const bootMat = mats.boot;
  const soleMat = mats.sole;
  const buckleMat = mats.buckle;

  const boot = new THREE.Group();
  boot.position.y = -shinLen;

  const footLen = 0.245 * Math.pow(hRatio, 0.72) * THREE.MathUtils.lerp(1.03, 0.91, fem);
  const footW = 0.092 * THREE.MathUtils.lerp(1.04, 0.90, fem) * (0.85 + 0.15 * lt);

  // Shaft height & silhouette per boot style
  const isCowboy = style === 'cowboy_boots' || style === 'cowboy_spurs';
  const isCavalry = style === 'cavalry_boots';
  const isMoccasin = style === 'moccasins';
  const isBrogan = style === 'lace_brogans';
  const isMiner = style === 'miner_boots';

  const shaftH = isCavalry
    ? shinLen * 0.82 + ankleH * 0.55
    : isCowboy
      ? shinLen * 0.58 + ankleH * 0.55
      : isBrogan
        ? shinLen * 0.36 + ankleH * 0.55
        : shinLen * 0.24 + ankleH * 0.55;

  const topR = isCavalry ? kneeR * 1.10 : isCowboy ? THREE.MathUtils.lerp(ankleR, kneeR, 0.55) * 1.18 : ankleR * 1.18;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(topR, ankleR * 1.05, shaftH, 12), bootMat);
  shaft.position.y = shaftH * 0.5 - ankleH * 0.35;
  shaft.castShadow = true;
  boot.add(shaft);

  // Vamp & toe box
  const vamp = new THREE.Mesh(new THREE.BoxGeometry(footW, ankleH * (isMoccasin ? 0.50 : 0.62), footLen * 0.76), bootMat);
  vamp.position.set(0, -ankleH * 0.54, footLen * 0.20);
  vamp.castShadow = true;
  boot.add(vamp);

  const toeMat = isMiner ? mats.gunmetal : isBrogan ? soleMat : bootMat;
  const toe = new THREE.Mesh(new THREE.SphereGeometry(footW * (isCowboy ? 0.44 : 0.50), 10, 8), toeMat);
  toe.scale.set(isCowboy ? 0.88 : 1.0, isMoccasin ? 0.48 : 0.60, isCowboy ? 1.38 : 1.18);
  toe.position.set(0, -ankleH * 0.64, footLen * (isCowboy ? 0.58 : 0.54));
  toe.castShadow = true;
  boot.add(toe);

  // Outsole & riding heel (touches exact ground y = -ankleH!)
  const sole = new THREE.Mesh(new THREE.BoxGeometry(footW * 1.04, isMoccasin ? 0.012 : 0.020, footLen * 1.02), soleMat);
  sole.position.set(0, -ankleH + (isMoccasin ? 0.006 : 0.010), footLen * 0.24);
  boot.add(sole);

  if (!isMoccasin) {
    const heelH = isCowboy ? 0.040 : 0.028;
    const heel = new THREE.Mesh(new THREE.BoxGeometry(footW * 0.90, heelH, footLen * 0.28), soleMat);
    heel.position.set(0, -ankleH + heelH * 0.5, -footLen * 0.11);
    boot.add(heel);
  }

  // Style-specific flourishes
  if (isCowboy) {
    // Decorative contrast top pull-collar & boot pull loops
    const collar = new THREE.Mesh(new THREE.TorusGeometry(topR * 1.01, 0.008, 6, 14), mats.accent);
    collar.rotation.x = Math.PI * 0.5;
    collar.position.y = shaftH - ankleH * 0.36;
    boot.add(collar);
  }

  if (style === 'cowboy_spurs') {
    // Gleaming brass spur yoke + shank + star rowel wheel at boot heel!
    const yoke = new THREE.Mesh(new THREE.TorusGeometry(footW * 0.54, 0.006, 6, 14, Math.PI * 1.25), buckleMat);
    yoke.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.875);
    yoke.position.set(0, -ankleH + 0.036, -footLen * 0.06);
    boot.add(yoke);

    const shank = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.044, 6), buckleMat);
    shank.rotation.x = Math.PI * 0.5;
    shank.position.set(0, -ankleH + 0.036, -footLen * 0.30);
    boot.add(shank);

    const rowel = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.005, 8), buckleMat);
    rowel.rotation.z = Math.PI * 0.5;
    rowel.position.set(0, -ankleH + 0.036, -footLen * 0.39);
    boot.add(rowel);
  } else if (isCavalry) {
    // Folded top cuff at knee
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(topR * 1.12, topR * 1.05, 0.072, 12), bootMat);
    cuff.position.y = shaftH - ankleH * 0.38;
    boot.add(cuff);
  } else if (isMoccasin) {
    // Folded fringed buckskin ankle cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(ankleR * 1.26, ankleR * 1.34, 0.062, 12), mats.chapsDouble);
    cuff.position.y = shaftH - ankleH * 0.42;
    boot.add(cuff);
  } else if (isBrogan) {
    // Vertical brass lace eyelets down the front shaft
    for (let i = 0; i < 4; i++) {
      const lace = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.005, 0.008), buckleMat);
      lace.position.set(0, -ankleH * 0.10 + i * 0.034, ankleR * 1.12);
      boot.add(lace);
    }
  } else if (isMiner) {
    // Heavy mud-boot buckled ankle straps
    for (let i = 0; i < 2; i++) {
      const band = new THREE.Mesh(new THREE.TorusGeometry(ankleR * 1.16, 0.008, 6, 12), soleMat);
      band.rotation.x = Math.PI * 0.5;
      band.position.y = -ankleH * 0.14 + i * 0.056;
      boot.add(band);
    }
  }

  return boot;
}

// ============================================================================
// 11. REAL-TIME HORSE-SAFE CLOTH PANEL ANIMATOR (Zero Clipping Guaranteed!)
// ============================================================================

export function updateClothPanels(panels, dt, {
  isMounted = false,
  speed = 0,
  walkCycle = 0,
  turnVel = 0,
  animTime = 0,
  isCreator = false
} = {}) {
  if (!panels || panels.length === 0) return;
  const clampedDt = Math.min(dt, 0.04);
  const speedNorm = THREE.MathUtils.clamp(speed / 9.0, 0, 1.45);
  const strideSin = Math.sin(walkCycle);
  const breeze = Math.sin(animTime * 2.1) * (isCreator ? 0.022 : 0.034);

  for (let i = 0; i < panels.length; i++) {
    const p = panels[i];
    let targetX = p.restRotX;
    let targetZ = p.restRotZ;

    if (isMounted) {
      // Smoothly lift & splay coat tails / skirts / poncho panels clear of horse barrel, pommel & cantle!
      const mountSpd = THREE.MathUtils.clamp(speed / 14.5, 0, 1.0);
      const gallopFlutter = Math.sin(walkCycle * 0.5 + i * 0.8) * (0.018 + mountSpd * 0.035) * p.gallopWeight;
      const gallopSweep = mountSpd * 0.14 * p.gallopWeight;
      targetX = THREE.MathUtils.clamp(
        p.mountRotX + (p.role.startsWith('back') ? gallopSweep : -gallopSweep * 0.22) + gallopFlutter,
        -0.85,
        0.92
      );
      targetZ = p.mountRotZ + THREE.MathUtils.clamp(-turnVel * 0.06, -0.18, 0.18);
      if (p.role === 'side_left') targetZ -= mountSpd * 0.06;
      if (p.role === 'side_right') targetZ += mountSpd * 0.06;
    } else if (speed > 0.25 && !isCreator) {
      // Natural stride swing & wind billow on foot
      const swing = strideSin * 0.32 * speedNorm * p.strideWeight;
      if (p.role === 'side_left') {
        targetX = swing - 0.06 * speedNorm;
        targetZ = -0.05 - speedNorm * 0.10;
      } else if (p.role === 'side_right') {
        targetX = -swing - 0.06 * speedNorm;
        targetZ = 0.05 + speedNorm * 0.10;
      } else if (p.role.startsWith('back')) {
        targetX = 0.12 * speedNorm + Math.abs(swing) * 0.6 + speedNorm * 0.26 * p.gallopWeight;
        targetZ = THREE.MathUtils.clamp(-turnVel * 0.10, -0.28, 0.28);
      } else if (p.role === 'front') {
        targetX = -0.10 * speedNorm - Math.abs(swing) * 0.55;
      }
    } else {
      // Subtle alive frontier breeze at idle / inside shop fitting view
      if (p.role.startsWith('back')) targetX += Math.abs(breeze) * 0.9;
      else if (p.role === 'side_left') targetZ -= Math.abs(breeze) * 0.5;
      else if (p.role === 'side_right') targetZ += Math.abs(breeze) * 0.5;
      else targetX += breeze * 0.5;
    }

    // Smooth critically damped spring response
    const stiff = isMounted ? 72 : 52;
    const damp = isMounted ? 13.5 : 10.2;
    p.velX += ((targetX - p.rotX) * stiff - p.velX * damp) * clampedDt;
    p.velZ += ((targetZ - p.rotZ) * stiff - p.velZ * damp) * clampedDt;
    p.rotX = THREE.MathUtils.clamp(p.rotX + p.velX * clampedDt, -1.35, 1.45);
    p.rotZ = THREE.MathUtils.clamp(p.rotZ + p.velZ * clampedDt, -1.15, 1.15);
    p.pivot.rotation.set(p.rotX, 0, p.rotZ);
  }
}
