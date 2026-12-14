import * as THREE from 'three';
import {
  HORSE_EYE_COLORS,
  HORSE_HOOF_COLORS,
  sanitizeHorseTraits
} from './horseSchema.js';
import { HitboxController } from './hitboxes.js';
import { mergeStaticGroupByMaterial } from '../world/village/meshOptimizer.js';

// ============================================================================
// Procedural Equine Coat, Face Marking & Eye Canvas Textures
// ============================================================================

function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return { r: Math.round(c.r * 255), g: Math.round(c.g * 255), b: Math.round(c.b * 255) };
}

function shadeHex(hex, amount) {
  const c = new THREE.Color(hex);
  c.lerp(new THREE.Color(amount >= 0 ? 0xffffff : 0x000000), Math.abs(amount));
  return `#${c.getHexString()}`;
}

function mixHex(hexA, hexB, t) {
  const a = new THREE.Color(hexA);
  a.lerp(new THREE.Color(hexB), THREE.MathUtils.clamp(t, 0, 1));
  return `#${a.getHexString()}`;
}

function makeSeededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates a 512x512 stylized procedural equine coat texture mapped cleanly to the horse barrel:
 *   x (u): 0.0 -> top spine, 0.25 -> right flank, 0.50 -> belly, 0.75 -> left flank, 1.0 -> top spine
 *   y (1-v): 0.0 -> chest/front, 1.0 -> croup/rump
 */
function createHorseCoatTexture(traits) {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = traits.coatColor;
  ctx.fillRect(0, 0, w, h);

  // Subtle brushed coat hair grain
  const rand = makeSeededRand(18659);
  const darkCoat = hexToRgb(shadeHex(traits.coatColor, -0.22));
  const lightCoat = hexToRgb(shadeHex(traits.coatColor, 0.16));
  for (let i = 0; i < 650; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 8 + rand() * 18;
    const isLight = rand() > 0.55;
    const c = isLight ? lightCoat : darkCoat;
    ctx.strokeStyle = `rgba(${c.r}, ${c.g}, ${c.b}, 0.08)`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 4, y + len);
    ctx.stroke();
  }

  // Subtle belly shading (u ~ 0.5) & warm shoulder/croup sheen
  const bellyGrad = ctx.createLinearGradient(w * 0.34, 0, w * 0.66, 0);
  bellyGrad.addColorStop(0, 'rgba(0,0,0,0)');
  bellyGrad.addColorStop(0.5, 'rgba(20,12,8,0.18)');
  bellyGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = bellyGrad;
  ctx.fillRect(w * 0.34, 0, w * 0.32, h);

  const pat = traits.pattern;
  const patHex = traits.patternColor;
  const patRgb = hexToRgb(patHex);
  const pRand = makeSeededRand(7411);

  const drawWrappedBlob = (cx, cy, rx, ry, color, alpha = 1.0) => {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (const ox of [-w, 0, w]) {
      ctx.beginPath();
      ctx.ellipse(cx + ox, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  if (pat === 'buckskin_points') {
    // Classic dorsal eel-stripe running cleanly down top spine (u ~ 0 & u ~ 1)
    const stripeHex = shadeHex(traits.coatColor, -0.58);
    ctx.fillStyle = stripeHex;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(0, 0, 14, h);
    ctx.fillRect(w - 14, 0, 14, h);
    ctx.globalAlpha = 1.0;
  } else if (pat === 'pinto_tobiano') {
    // Bold, smooth frontier Pinto patches wrapping over topline & flanks
    const patches = [
      [w * 0.04, h * 0.30, 88, 72],
      [w * 0.24, h * 0.38, 78, 62],
      [w * 0.78, h * 0.32, 84, 68],
      [w * 0.96, h * 0.72, 92, 74],
      [w * 0.26, h * 0.78, 76, 56],
      [w * 0.74, h * 0.76, 82, 60]
    ];
    for (const [cx, cy, rx, ry] of patches) {
      drawWrappedBlob(cx, cy, rx, ry, patHex, 0.96);
      // Soft organic sub-lobes for natural equine pinto edges
      for (let k = 0; k < 4; k++) {
        drawWrappedBlob(
          cx + (pRand() - 0.5) * rx * 1.1,
          cy + (pRand() - 0.5) * ry * 1.1,
          rx * (0.35 + pRand() * 0.28),
          ry * (0.35 + pRand() * 0.28),
          patHex,
          0.95
        );
      }
    }
  } else if (pat === 'pinto_overo') {
    // Dramatic irregular Paint Overo splash patches mostly across flanks (leaving spine darker)
    const flankPatches = [
      [w * 0.27, h * 0.45, 76, 98],
      [w * 0.73, h * 0.52, 80, 102],
      [w * 0.32, h * 0.22, 54, 48],
      [w * 0.68, h * 0.78, 56, 52]
    ];
    for (const [cx, cy, rx, ry] of flankPatches) {
      for (let k = 0; k < 7; k++) {
        drawWrappedBlob(
          cx + (pRand() - 0.5) * rx * 1.25,
          cy + (pRand() - 0.5) * ry * 1.15,
          rx * (0.28 + pRand() * 0.36),
          ry * (0.22 + pRand() * 0.34),
          patHex,
          0.95
        );
      }
    }
  } else if (pat === 'appaloosa_blanket') {
    // Spotted rump blanket over the hindquarters (y > 0.54 * h)
    const blanketY = h * 0.56;
    const grad = ctx.createLinearGradient(0, blanketY - 26, 0, blanketY + 26);
    grad.addColorStop(0, `rgba(${patRgb.r}, ${patRgb.g}, ${patRgb.b}, 0)`);
    grad.addColorStop(1, `rgba(${patRgb.r}, ${patRgb.g}, ${patRgb.b}, 0.96)`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, blanketY - 26, w, 52);
    ctx.fillStyle = patHex;
    ctx.fillRect(0, blanketY + 22, w, h - (blanketY + 22));

    // Base-coat leopard spots scattered across the blanket!
    const spotCol = shadeHex(traits.coatColor, -0.18);
    for (let i = 0; i < 46; i++) {
      const sx = pRand() * w;
      const sy = blanketY + 12 + pRand() * (h - blanketY - 26);
      const r = 6 + pRand() * 14;
      drawWrappedBlob(sx, sy, r * (0.85 + pRand() * 0.35), r * (0.8 + pRand() * 0.4), spotCol, 0.92);
    }
  } else if (pat === 'appaloosa_leopard') {
    // Full-body dramatic leopard spots across entire horse!
    for (let i = 0; i < 95; i++) {
      const sx = pRand() * w;
      const sy = 16 + pRand() * (h - 32);
      const r = 7 + pRand() * 16;
      drawWrappedBlob(sx, sy, r * (0.8 + pRand() * 0.45), r * (0.8 + pRand() * 0.45), patHex, 0.90);
    }
  } else if (pat === 'dapple') {
    // Soft mottled silver/light equine dapples across rump, flanks & shoulders
    for (let i = 0; i < 120; i++) {
      const sx = pRand() * w;
      const sy = pRand() * h;
      const r = 10 + pRand() * 18;
      // Soft darker ring + brighter center dapple
      drawWrappedBlob(sx, sy, r * 1.15, r * 1.15, shadeHex(traits.coatColor, -0.22), 0.22);
      drawWrappedBlob(sx, sy, r * 0.72, r * 0.72, patHex, 0.32);
    }
  } else if (pat === 'roan') {
    // Delicate frosted white/pattern hairs finely interwoven across barrel (classic Red/Blue Roan!)
    for (let i = 0; i < 5200; i++) {
      const sx = pRand() * w;
      const sy = 20 + pRand() * (h - 40);
      ctx.fillStyle = `rgba(${patRgb.r}, ${patRgb.g}, ${patRgb.b}, ${(0.14 + pRand() * 0.24).toFixed(2)})`;
      ctx.fillRect(sx, sy, 1.2, 2.2);
    }
  } else if (pat === 'brindle') {
    // Rare vertical frontier tiger-striping along flanks
    ctx.lineCap = 'round';
    for (let i = 0; i < 34; i++) {
      const sy = 24 + (i / 34) * (h - 48);
      ctx.strokeStyle = `rgba(${patRgb.r}, ${patRgb.g}, ${patRgb.b}, ${(0.26 + pRand() * 0.26).toFixed(2)})`;
      ctx.lineWidth = 4 + pRand() * 6;
      ctx.beginPath();
      ctx.moveTo(0, sy);
      for (let x = 32; x <= w; x += 32) {
        ctx.lineTo(x, sy + Math.sin(x * 0.04 + i) * 14);
      }
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

/**
 * Procedural equine head texture with velvety muzzle & authentic face markings
 * (Star, Stripe, Blaze, Bald Face, Snip).
 * Head UV: u = 0.5 -> front bridge of face; v = 0 (poll/top) .. 1 (muzzle tip).
 */
function createHorseHeadTexture(traits) {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Roan & Buckskin Points horses naturally have slightly richer/darker solid heads
  const headBase = traits.pattern === 'buckskin_points'
    ? shadeHex(traits.coatColor, -0.10)
    : traits.coatColor;
  ctx.fillStyle = headBase;
  ctx.fillRect(0, 0, w, h);

  // Soft velvety darker muzzle tip (bottom of texture, y > 0.72 * h)
  const muzzleColor = traits.faceMarking === 'bald_face'
    ? '#dfb5a8'
    : shadeHex(headBase, -0.40);
  const mGrad = ctx.createLinearGradient(0, h * 0.68, 0, h);
  mGrad.addColorStop(0, 'rgba(0,0,0,0)');
  mGrad.addColorStop(1, muzzleColor);
  ctx.fillStyle = mGrad;
  ctx.fillRect(0, h * 0.68, w, h * 0.32);

  // Face markings centered along front bridge (u = 0.5 -> x = 128)
  const markCol = '#f2ede3';
  const fm = traits.faceMarking;
  ctx.fillStyle = markCol;

  if (fm === 'star') {
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.28, 16, 18, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (fm === 'stripe') {
    ctx.beginPath();
    ctx.roundRect(w * 0.468, h * 0.24, w * 0.064, h * 0.52, 8);
    ctx.fill();
  } else if (fm === 'blaze') {
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.18);
    ctx.lineTo(w * 0.58, h * 0.18);
    ctx.lineTo(w * 0.555, h * 0.84);
    ctx.lineTo(w * 0.445, h * 0.84);
    ctx.closePath();
    ctx.fill();
  } else if (fm === 'bald_face') {
    ctx.beginPath();
    ctx.moveTo(w * 0.30, h * 0.14);
    ctx.lineTo(w * 0.70, h * 0.14);
    ctx.lineTo(w * 0.66, h * 0.96);
    ctx.lineTo(w * 0.34, h * 0.96);
    ctx.closePath();
    ctx.fill();
  } else if (fm === 'snip') {
    ctx.beginPath();
    ctx.ellipse(w * 0.50, h * 0.84, 15, 19, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle dark nostrils on lower muzzle sides
  ctx.fillStyle = 'rgba(24, 16, 14, 0.68)';
  ctx.beginPath();
  ctx.ellipse(w * 0.38, h * 0.86, 6, 9, -0.25, 0, Math.PI * 2);
  ctx.ellipse(w * 0.62, h * 0.86, 6, 9, 0.25, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHorseEyeTexture(irisHex) {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ece5da';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.34;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = irisHex;
  ctx.fill();

  // Horizontal equine pupil
  ctx.beginPath();
  ctx.ellipse(cx, cy, r * 0.56, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0d0b0a';
  ctx.fill();

  // Bright catchlight
  ctx.beginPath();
  ctx.arc(cx - r * 0.25, cy - r * 0.26, r * 0.18, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 250, 240, 0.92)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Parametric Sculpted Equine Geometries
// ============================================================================

/**
 * Builds a smooth lofted equine body barrel (chest -> withers -> saddle dip -> croup/rump)
 * in body-local space centered around (0, 0, 0) where +Z is chest and -Z is croup.
 */
function createHorseBarrelGeometry(traits) {
  const m = traits.musculature;
  // Watertight closed-end loft from rounded rear croup tip (-0.86) to rounded chest breastbone (+0.85)!
  const rings = [
    // [z, centerY, halfWidthX, topH, botH]
    [-0.86,  0.06, 0.002,    0.002,    0.002],     // closed rear croup pole
    [-0.81,  0.06, 0.14 * m, 0.14 * m, 0.13 * m],
    [-0.68,  0.07, 0.26 * m, 0.26 * m, 0.23 * m],
    [-0.46,  0.08, 0.30 * m, 0.30 * m, 0.26 * m], // powerful croup / hindquarters
    [-0.18,  0.02, 0.28 * m, 0.27 * m, 0.29 * m], // loin / flank
    [ 0.08, -0.01, 0.29 * m, 0.27 * m, 0.31 * m], // saddle seat / deep ribcage
    [ 0.36,  0.06, 0.30 * m, 0.32 * m, 0.30 * m], // withers peak & deep girth
    [ 0.62,  0.04, 0.28 * m, 0.27 * m, 0.27 * m], // muscular chest / shoulders
    [ 0.77,  0.01, 0.18 * m, 0.18 * m, 0.17 * m], // rounded front chest
    [ 0.84,  0.00, 0.002,    0.002,    0.002]      // closed front chest pole
  ];

  const radSegs = 24;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [z, cy, rx, th, bh] = rings[r];
    // v = 0 at front chest (+Z), 1 at rear croup (-Z) so coat canvas top=front, bottom=rump
    const v = 1.0 - r / (rings.length - 1);
    for (let s = 0; s <= radSegs; s++) {
      const u = s / radSegs;
      const theta = u * Math.PI * 2; // 0 = top spine (+Y), PI/2 = right (+X), PI = belly (-Y)
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const x = sinT * rx;
      const y = cy + (cosT >= 0 ? cosT * th : cosT * bh);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = radSegs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < radSegs; s++) {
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

/**
 * Builds a smooth sculpted equine neck rising from chest/withers up to poll,
 * arched dynamically by traits.neckArch.
 */
function createHorseNeckGeometry(traits) {
  const m = traits.musculature;
  const arch = traits.neckArch;

  // Neck local space: root at (0, 0, 0) -> extends up (+Y) & forward (+Z) to poll
  const rings = [
    // [t, y, z, rx, ryBack, ryFront]
    [0.00, -0.06, -0.06, 0.21 * m, 0.23 * m, 0.21 * m],
    [0.25,  0.14,  0.07, 0.17 * m, 0.20 * m * (0.85 + 0.22 * arch), 0.16 * m],
    [0.55,  0.34,  0.19, 0.135 * m, 0.165 * m * (0.82 + 0.26 * arch), 0.13 * m],
    [0.82,  0.50,  0.30, 0.105 * m, 0.125 * m * (0.86 + 0.20 * arch), 0.10 * m],
    [1.00,  0.58,  0.37, 0.088 * m, 0.095, 0.088]
  ];

  const segs = 16;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [t, cy, cz, rx, rTop, rBot] = rings[r];
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const th = u * Math.PI * 2;
      const sinT = Math.sin(th);
      const cosT = Math.cos(th);
      const x = sinT * rx;
      // Tilt ring cross-section perpendicular to neck axis (~48 deg)
      const localUp = cosT >= 0 ? cosT * rTop : cosT * rBot;
      const y = cy + localUp * 0.62;
      const z = cz - localUp * 0.78;
      positions.push(x, y, z);
      uvs.push(u, 0.15 + t * 0.35);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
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

/**
 * Builds a smooth sculpted equine head (cranium -> cheek jowls -> nasal bridge -> velvety muzzle)
 * morphing cleanly for Straight, Dished (Arabian), and Roman profiles, with front-aligned UVs!
 */
function createHorseHeadGeometry(traits) {
  const m = 0.85 + 0.15 * traits.musculature;
  const prof = traits.headProfile;
  const bridgeBump = prof === 'roman' ? 0.024 : prof === 'dished' ? -0.017 : 0.0;
  const muzzleScale = prof === 'dished' ? 0.84 : prof === 'roman' ? 1.08 : 1.0;

  // Head local space: watertight closed loft from poll (-0.11) to rounded muzzle tip (+0.53)
  const rings = [
    // [z, cy, halfW, topH, botH]
    [-0.11,  0.02, 0.002,    0.002,    0.002],
    [-0.08,  0.02, 0.068 * m, 0.068, 0.062],
    [ 0.02,  0.00, 0.112 * m, 0.105, 0.115 * m], // forehead & cheek jowl
    [ 0.14, -0.01, 0.098 * m, 0.092, 0.105 * m], // eye line & deep jaw
    [ 0.27, -0.015 + bridgeBump * 0.5, 0.072 * m, 0.072 + bridgeBump, 0.070], // nasal bridge
    [ 0.40, -0.025 + bridgeBump * 0.2, 0.062 * muzzleScale, 0.062 * muzzleScale, 0.062 * muzzleScale], // upper muzzle
    [ 0.48, -0.030, 0.056 * muzzleScale, 0.056 * muzzleScale, 0.056 * muzzleScale], // soft nose/lips
    [ 0.515,-0.032, 0.028 * muzzleScale, 0.028 * muzzleScale, 0.028 * muzzleScale],
    [ 0.53, -0.032, 0.002,    0.002,    0.002]
  ];

  const segs = 18;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [z, cy, rx, th, bh] = rings[r];
    // Canvas v = 0 (poll) -> 1 (muzzle); Three.js flipY maps v=1 to canvas top (y=0)
    const v = 1.0 - r / (rings.length - 1);
    for (let s = 0; s <= segs; s++) {
      const u = s / segs; // u = 0.5 -> top nasal bridge (+Y)!
      const theta = (u - 0.5) * Math.PI * 2;
      const x = Math.sin(theta) * rx;
      const cosT = Math.cos(theta);
      const y = cy + (cosT >= 0 ? cosT * th : cosT * bh);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = segs + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segs; s++) {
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

function createLimbCyl(rTop, rBot, len, segs = 10) {
  const g = new THREE.CylinderGeometry(rTop, rBot, len, segs, 1);
  g.translate(0, -len * 0.5, 0);
  return g;
}

// ============================================================================
// Modular HorseRig Class
// ============================================================================

export class HorseRig {
  constructor(initialTraits = {}) {
    this.traits = sanitizeHorseTraits(initialTraits);
    this.group = new THREE.Group();
    this.group.name = 'HorseRig';

    const tk = this.traits.tack;
    this.mats = {
      coat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.03 }),
      head: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.03 }),
      coatSolid: new THREE.MeshStandardMaterial({ color: this.traits.coatColor, roughness: 0.78, metalness: 0.03 }),
      lowerPoint: new THREE.MeshStandardMaterial({ color: this.traits.coatColor, roughness: 0.80, metalness: 0.03 }),
      sockWhite: new THREE.MeshStandardMaterial({ color: 0xede7dc, roughness: 0.80, metalness: 0.02 }),
      mane: new THREE.MeshStandardMaterial({ color: this.traits.maneColor, roughness: 0.82, metalness: 0.04 }),
      maneAlt: new THREE.MeshStandardMaterial({ color: shadeHex(this.traits.maneColor, 0.10), roughness: 0.80, metalness: 0.04 }),
      hoof: new THREE.MeshStandardMaterial({ color: 0x262322, roughness: 0.55, metalness: 0.08 }),
      leather: new THREE.MeshStandardMaterial({ color: tk.leatherColor, roughness: 0.65, metalness: 0.06 }),
      leatherDark: new THREE.MeshStandardMaterial({ color: tk.leatherDark, roughness: 0.68, metalness: 0.06 }),
      blanket: new THREE.MeshStandardMaterial({ color: tk.blanketColor, roughness: 0.90, metalness: 0.01, side: THREE.DoubleSide }),
      blanketStripe: new THREE.MeshStandardMaterial({ color: tk.blanketStripe, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide }),
      metal: new THREE.MeshStandardMaterial({ color: tk.metalColor, roughness: 0.34, metalness: 0.72 }),
      bedroll: new THREE.MeshStandardMaterial({ color: tk.bedrollColor, roughness: 0.92, metalness: 0.01 })
    };

    this._coatTex = null;
    this._headTex = null;
    this._leftEyeTex = null;
    this._rightEyeTex = null;

    this.joints = {};
    this.parts = {};
    this._tailPivots = [];
    this._manePivots = [];
    this._earPivots = [];
    this._upperLidMeshes = [];

    this.hitboxes = new HitboxController('horse');

    // Animation state
    this._animTime = 0;
    this._gaitPhase = 0;
    this._blinkTimer = 3.2;
    this._blinkProgress = -1;
    this._earTwitchTimer = 2.0;
    this._tailSwishTimer = 4.2;
    this._barrelBaseY = 1.18;

    this._buildSkeleton();
    this._rebuildAll();
  }

  _buildSkeleton() {
    this.bodyRoot = new THREE.Group();
    this.group.add(this.bodyRoot);

    // Barrel root sits at center of horse chest/ribcage
    this.joints.barrel = new THREE.Group();
    this.bodyRoot.add(this.joints.barrel);

    // Rider saddle anchor (player character mounts cleanly onto this joint!)
    this.joints.riderAnchor = new THREE.Group();
    this.joints.barrel.add(this.joints.riderAnchor);

    // Neck & Head
    this.joints.neck = new THREE.Group();
    this.joints.barrel.add(this.joints.neck);

    this.joints.head = new THREE.Group();
    this.joints.neck.add(this.joints.head);

    // Bridle chin/bit anchor (lead rope & wagon driving reins attach here)
    this.joints.bridleAnchor = new THREE.Group();
    this.joints.bridleAnchor.position.set(0, -0.055, 0.415);
    this.joints.head.add(this.joints.bridleAnchor);

    // Shoulder harness collar anchors (wagon trace straps attach here)
    this.joints.collarLeftAnchor = new THREE.Group();
    this.joints.collarLeftAnchor.position.set(-0.26, 0.05, 0.56);
    this.joints.barrel.add(this.joints.collarLeftAnchor);

    this.joints.collarRightAnchor = new THREE.Group();
    this.joints.collarRightAnchor.position.set(0.26, 0.05, 0.56);
    this.joints.barrel.add(this.joints.collarRightAnchor);

    // Tail root
    this.joints.tailRoot = new THREE.Group();
    this.joints.barrel.add(this.joints.tailRoot);

    // 4 Articulated Legs (upper -> lower knee/hock)
    for (const key of ['fl', 'fr', 'bl', 'br']) {
      this.joints[`${key}Upper`] = new THREE.Group();
      this.joints[`${key}Lower`] = new THREE.Group();
      this.joints.barrel.add(this.joints[`${key}Upper`]);
      this.joints[`${key}Upper`].add(this.joints[`${key}Lower`]);
    }

    // Mesh containers
    this.parts.barrelGroup = new THREE.Group();
    this.parts.tackGroup = new THREE.Group();
    this.parts.neckGroup = new THREE.Group();
    this.parts.maneGroup = new THREE.Group();
    this.parts.headGroup = new THREE.Group();
    this.parts.tailGroup = new THREE.Group();
    this.joints.barrel.add(this.parts.barrelGroup, this.parts.tackGroup);
    this.joints.neck.add(this.parts.neckGroup, this.parts.maneGroup);
    this.joints.head.add(this.parts.headGroup);
    this.joints.tailRoot.add(this.parts.tailGroup);

    for (const key of ['fl', 'fr', 'bl', 'br']) {
      this.parts[`${key}Upper`] = new THREE.Group();
      this.parts[`${key}Lower`] = new THREE.Group();
      this.joints[`${key}Upper`].add(this.parts[`${key}Upper`]);
      this.joints[`${key}Lower`].add(this.parts[`${key}Lower`]);
    }
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
        if (obj.isMesh && obj.material && !Object.values(this.mats).includes(obj.material)) {
          obj.material.dispose();
        }
      });
    }
  }

  _updateMaterials() {
    const t = this.traits;
    this.mats.coatSolid.color.set(t.coatColor);
    const pointColor = t.pattern === 'buckskin_points'
      ? mixHex(t.patternColor, '#1c1816', 0.45)
      : shadeHex(t.coatColor, -0.10);
    this.mats.lowerPoint.color.set(pointColor);

    this.mats.mane.color.set(t.maneColor);
    this.mats.maneAlt.color.set(shadeHex(t.maneColor, 0.11));

    const hoofObj = HORSE_HOOF_COLORS.find((h) => h.id === t.hoofColor) || HORSE_HOOF_COLORS[0];
    this.mats.hoof.color.set(hoofObj.hex);
  }

  _rebuildTextures() {
    if (this._coatTex) this._coatTex.dispose();
    if (this._headTex) this._headTex.dispose();
    if (this._leftEyeTex) this._leftEyeTex.dispose();
    if (this._rightEyeTex) this._rightEyeTex.dispose();

    this._coatTex = createHorseCoatTexture(this.traits);
    this.mats.coat.map = this._coatTex;
    this.mats.coat.needsUpdate = true;

    this._headTex = createHorseHeadTexture(this.traits);
    this.mats.head.map = this._headTex;
    this.mats.head.needsUpdate = true;

    const eyeObj = HORSE_EYE_COLORS.find((e) => e.id === this.traits.eyeColor) || HORSE_EYE_COLORS[0];
    this._leftEyeTex = createHorseEyeTexture(eyeObj.left);
    this._rightEyeTex = createHorseEyeTexture(eyeObj.right);
  }

  _rebuildBodyAndLegs() {
    const t = this.traits;
    const hScale = t.height / 1.56; // 1.42 .. 1.74m withers
    const m = t.musculature;

    const legScaleY = Math.pow(hScale, 1.06);
    const upperLegLen = 0.50 * legScaleY;
    const lowerLegLen = 0.50 * legScaleY;
    const hoofH = 0.08 * hScale;
    const legRootOffsetY = -0.10;
    const barrelY = hoofH + lowerLegLen + upperLegLen - legRootOffsetY;
    this._barrelBaseY = barrelY;

    // Normalize overall vertical height cleanly so withers peak matches traits.height
    const rawWithersY = barrelY + 0.06 + 0.32 * m;
    const normY = t.height / rawWithersY;
    this.bodyRoot.scale.set(hScale * 0.96, normY, hScale);

    this.joints.barrel.position.set(0, barrelY, 0);
    // Saddle seat rider anchor right in center dip of back!
    this.joints.riderAnchor.position.set(0, 0.29 * m + 0.06, 0.05);

    this.joints.neck.position.set(0, 0.16, 0.56);
    this.joints.head.position.set(0, 0.56, 0.38);
    this.joints.head.rotation.x = 0.72; // Graceful alert 41-degree head angle

    this.joints.tailRoot.position.set(0, 0.22 * m, -0.76);

    // 1. Sculpted Barrel Torso
    this._clearGroup(this.parts.barrelGroup);
    const barrelMesh = new THREE.Mesh(createHorseBarrelGeometry(t), this.mats.coat);
    barrelMesh.castShadow = true;
    barrelMesh.receiveShadow = true;
    this.parts.barrelGroup.add(barrelMesh);

    // 2. Sculpted Neck
    this._clearGroup(this.parts.neckGroup);
    const neckMesh = new THREE.Mesh(createHorseNeckGeometry(t), this.mats.coat);
    neckMesh.castShadow = true;
    neckMesh.receiveShadow = true;
    this.parts.neckGroup.add(neckMesh);

    // 3. Sculpted Head, Expressive Ears, Blinking Eyes & Leather Bridle
    this._clearGroup(this.parts.headGroup);
    this._earPivots = [];
    this._upperLidMeshes = [];

    const headMesh = new THREE.Mesh(createHorseHeadGeometry(t), this.mats.head);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.parts.headGroup.add(headMesh);

    // Expressive Equine Ears (darker tip on buckskin_points!)
    const earMat = t.pattern === 'buckskin_points' ? this.mats.lowerPoint : this.mats.coatSolid;
    for (const side of [-1, 1]) {
      const earPivot = new THREE.Group();
      earPivot.position.set(side * 0.068, 0.095, -0.015);
      earPivot.rotation.set(-0.32, side * 0.18, side * -0.22);
      const earCone = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.135, 8), earMat);
      earCone.position.y = 0.065;
      earCone.scale.set(0.68, 1.0, 0.95);
      earCone.castShadow = true;
      earPivot.add(earCone);
      this.parts.headGroup.add(earPivot);
      this._earPivots.push(earPivot);
    }

    // Expressive Blinking Equine Eyes (side-forward placement)
    const eyeR = 0.025;
    for (const side of [-1, 1]) {
      const socket = new THREE.Group();
      socket.position.set(side * 0.096, 0.036, 0.135);
      socket.rotation.y = side * 1.15;

      const eyeMat = new THREE.MeshStandardMaterial({
        map: side < 0 ? this._leftEyeTex : this._rightEyeTex,
        roughness: 0.18,
        metalness: 0.05
      });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 12, 10), eyeMat);
      ball.rotation.y = -Math.PI * 0.5;
      socket.add(ball);

      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(eyeR * 1.10, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.50),
        this.mats.coatSolid
      );
      lid.rotation.x = -0.35;
      socket.add(lid);
      this._upperLidMeshes.push(lid);

      this.parts.headGroup.add(socket);
    }

    // Leather Bridle (noseband, browband, cheek straps & brass bit rings)
    const noseBand = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0085, 6, 16), this.mats.leather);
    noseBand.position.set(0, -0.022, 0.375);
    this.parts.headGroup.add(noseBand);

    const browBand = new THREE.Mesh(new THREE.TorusGeometry(0.104, 0.0085, 6, 16), this.mats.leather);
    browBand.position.set(0, 0.010, 0.050);
    this.parts.headGroup.add(browBand);

    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.34, 6), this.mats.leather);
      cheek.rotation.x = Math.PI * 0.5;
      cheek.position.set(side * 0.078, -0.015, 0.22);
      cheek.rotation.y = side * -0.10;
      this.parts.headGroup.add(cheek);

      const bitRing = new THREE.Mesh(new THREE.TorusGeometry(0.020, 0.0045, 6, 12), this.mats.metal);
      bitRing.position.set(side * 0.068, -0.042, 0.405);
      bitRing.rotation.y = Math.PI * 0.5;
      this.parts.headGroup.add(bitRing);
    }

    // 4. Fixed Starter Western Trail Saddle, Wool Blanket, Stirrups & Bedroll
    this._clearGroup(this.parts.tackGroup);
    const saddleY = 0.275 * m;

    // Folded wool saddle blanket draping over both sides
    const blanketGeo = new THREE.CylinderGeometry(0.312 * m, 0.320 * m, 0.64, 20, 1, true, -Math.PI * 0.68, Math.PI * 1.36);
    blanketGeo.rotateZ(Math.PI * 0.5);
    blanketGeo.rotateY(Math.PI * 0.5);
    const blanket = new THREE.Mesh(blanketGeo, this.mats.blanket);
    blanket.position.set(0, 0.02, 0.05);
    blanket.castShadow = true;
    this.parts.tackGroup.add(blanket);

    const trimStripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.316 * m, 0.324 * m, 0.07, 18, 1, true, -Math.PI * 0.66, Math.PI * 1.32),
      this.mats.blanketStripe
    );
    trimStripe.rotation.set(0, Math.PI * 0.5, Math.PI * 0.5);
    trimStripe.position.set(0, 0.02, -0.20);
    this.parts.tackGroup.add(trimStripe);

    // Sculpted Western leather saddle seat + pommel + horn + cantle
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38 * m, 0.075, 0.42), this.mats.leather);
    seat.position.set(0, saddleY + 0.02, 0.05);
    seat.castShadow = true;
    this.parts.tackGroup.add(seat);

    const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 0.10, 10), this.mats.leatherDark);
    pommel.position.set(0, saddleY + 0.08, 0.25);
    pommel.scale.set(1.25, 1.0, 0.65);
    this.parts.tackGroup.add(pommel);

    // Iconic Western saddle horn
    const hornPost = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.026, 0.085, 8), this.mats.leatherDark);
    hornPost.position.set(0, saddleY + 0.145, 0.26);
    hornPost.rotation.x = 0.18;
    this.parts.tackGroup.add(hornPost);
    const hornCap = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.024, 0.024, 10), this.mats.leather);
    hornCap.position.set(0, saddleY + 0.185, 0.27);
    this.parts.tackGroup.add(hornCap);

    // Supportive cantle behind rider
    const cantle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.11, 12, 1, false, Math.PI * 0.65, Math.PI * 0.70), this.mats.leatherDark);
    cantle.position.set(0, saddleY + 0.085, -0.14);
    cantle.rotation.x = -0.24;
    this.parts.tackGroup.add(cantle);

    // Rolled frontier canvas bedroll tied behind cantle
    const bedroll = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.42 * m, 12), this.mats.bedroll);
    bedroll.rotation.z = Math.PI * 0.5;
    bedroll.position.set(0, saddleY + 0.075, -0.27);
    bedroll.castShadow = true;
    this.parts.tackGroup.add(bedroll);

    // Saddle skirts, cinch girth strap & stirrups
    const girth = new THREE.Mesh(new THREE.TorusGeometry(0.305 * m, 0.018, 6, 20), this.mats.leatherDark);
    girth.position.set(0, 0.01, 0.15);
    this.parts.tackGroup.add(girth);

    for (const side of [-1, 1]) {
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.28, 0.36), this.mats.leather);
      skirt.position.set(side * (0.275 * m), saddleY - 0.12, 0.05);
      skirt.rotation.z = side * 0.22;
      this.parts.tackGroup.add(skirt);

      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.42, 0.035), this.mats.leatherDark);
      strap.position.set(side * (0.315 * m), saddleY - 0.30, 0.08);
      this.parts.tackGroup.add(strap);

      const stirrup = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.009, 6, 12), this.mats.metal);
      stirrup.position.set(side * (0.318 * m), saddleY - 0.54, 0.08);
      stirrup.rotation.y = Math.PI * 0.5;
      this.parts.tackGroup.add(stirrup);

      // Leather reins arching from saddle horn forward toward bridle
      const reinCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.05, saddleY + 0.16, 0.26),
        new THREE.Vector3(side * 0.14, saddleY + 0.12, 0.62),
        new THREE.Vector3(side * 0.10, saddleY + 0.22, 0.96)
      ]);
      this.parts.tackGroup.add(new THREE.Mesh(new THREE.TubeGeometry(reinCurve, 10, 0.007, 6, false), this.mats.leatherDark));
    }

    // 5. Four Articulated Multi-Segment Legs + Authentic Leg Markings + Optional Draft Feathering
    const legSpecs = [
      { key: 'fl', x: -0.185 * m, z:  0.50, isFront: true  },
      { key: 'fr', x:  0.185 * m, z:  0.50, isFront: true  },
      { key: 'bl', x: -0.195 * m, z: -0.52, isFront: false },
      { key: 'br', x:  0.195 * m, z: -0.52, isFront: false }
    ];

    const lm = t.legMarkings;
    const upperR = 0.098 * (0.75 + 0.25 * m);
    const kneeR = 0.054 * (0.78 + 0.22 * m);
    const cannonR = 0.040 * (0.80 + 0.20 * m);
    const hoofR = 0.056 * (0.82 + 0.18 * m);

    for (const ls of legSpecs) {
      this.joints[`${ls.key}Upper`].position.set(ls.x, legRootOffsetY, ls.z);
      this.joints[`${ls.key}Lower`].position.set(0, -upperLegLen, 0);

      const uGroup = this.parts[`${ls.key}Upper`];
      const lGroup = this.parts[`${ls.key}Lower`];
      this._clearGroup(uGroup);
      this._clearGroup(lGroup);

      const hasWhiteLeg =
        lm === 'coronets' || lm === 'socks' || lm === 'stockings' ||
        (lm === 'hind_socks' && !ls.isFront) ||
        (lm === 'front_socks' && ls.isFront);

      const upperMat = t.pattern === 'pinto_tobiano' ? this.mats.coatSolid : this.mats.coatSolid;
      const lowerBaseMat = t.pattern === 'buckskin_points' ? this.mats.lowerPoint : this.mats.coatSolid;

      // Muscular upper shoulder / gaskin
      const hipBall = new THREE.Mesh(new THREE.SphereGeometry(upperR * 1.15, 10, 8), upperMat);
      hipBall.scale.set(0.95, 1.12, 1.25);
      uGroup.add(hipBall);

      const upperCyl = new THREE.Mesh(createLimbCyl(upperR * (ls.isFront ? 1.0 : 1.18), kneeR * 1.06, upperLegLen, 10), upperMat);
      upperCyl.castShadow = true;
      upperCyl.receiveShadow = true;
      uGroup.add(upperCyl);

      // Knee / Hock joint
      const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(kneeR * 1.08, 10, 8), lowerBaseMat);
      lGroup.add(kneeBall);

      // Lower cannon + marking split (Stockings = full lower leg, Socks = lower 55%, Coronets = bottom 20%)
      if (hasWhiteLeg && lm === 'stockings') {
        const cannon = new THREE.Mesh(createLimbCyl(kneeR * 0.96, cannonR, lowerLegLen, 10), this.mats.sockWhite);
        cannon.castShadow = true;
        lGroup.add(cannon);
      } else if (hasWhiteLeg && (lm === 'socks' || lm === 'hind_socks' || lm === 'front_socks')) {
        const topLen = lowerLegLen * 0.46;
        const botLen = lowerLegLen * 0.54;
        const topSeg = new THREE.Mesh(createLimbCyl(kneeR * 0.96, cannonR * 1.06, topLen, 10), lowerBaseMat);
        topSeg.castShadow = true;
        const botSeg = new THREE.Mesh(createLimbCyl(cannonR * 1.06, cannonR * 0.98, botLen, 10), this.mats.sockWhite);
        botSeg.position.y = -topLen;
        botSeg.castShadow = true;
        lGroup.add(topSeg, botSeg);
      } else if (hasWhiteLeg && lm === 'coronets') {
        const topLen = lowerLegLen * 0.78;
        const botLen = lowerLegLen * 0.22;
        const topSeg = new THREE.Mesh(createLimbCyl(kneeR * 0.96, cannonR, topLen, 10), lowerBaseMat);
        topSeg.castShadow = true;
        const botSeg = new THREE.Mesh(createLimbCyl(cannonR * 1.02, cannonR * 1.08, botLen, 10), this.mats.sockWhite);
        botSeg.position.y = -topLen;
        lGroup.add(topSeg, botSeg);
      } else {
        const cannon = new THREE.Mesh(createLimbCyl(kneeR * 0.96, cannonR, lowerLegLen, 10), lowerBaseMat);
        cannon.castShadow = true;
        lGroup.add(cannon);
      }

      // Fetlock joint & optional Draft leg feathering!
      const fetMat = hasWhiteLeg ? this.mats.sockWhite : lowerBaseMat;
      const fetlock = new THREE.Mesh(new THREE.SphereGeometry(cannonR * 1.15, 8, 6), fetMat);
      fetlock.position.y = -lowerLegLen + 0.04;
      lGroup.add(fetlock);

      if (t.legFeathering !== 'none') {
        const heavy = t.legFeathering === 'heavy';
        const fMat = hasWhiteLeg ? this.mats.sockWhite : this.mats.mane;
        const feather = new THREE.Mesh(
          new THREE.ConeGeometry(hoofR * (heavy ? 1.55 : 1.18), heavy ? 0.24 : 0.14, 9),
          fMat
        );
        feather.position.set(0, -lowerLegLen + (heavy ? 0.06 : 0.02), -0.015);
        feather.castShadow = true;
        lGroup.add(feather);
      }

      // Angled Equine Hoof resting cleanly at y = -(lowerLegLen + hoofH) -> exact ground 0!
      const hoof = new THREE.Mesh(new THREE.CylinderGeometry(cannonR * 1.08, hoofR, hoofH, 10), this.mats.hoof);
      hoof.position.set(0, -lowerLegLen - hoofH * 0.5, 0.014);
      hoof.castShadow = true;
      lGroup.add(hoof);
    }

    // 6. Horse Anatomical Hitboxes (reuses HitboxController cleanly!)
    this.hitboxes.clear();
    this.hitboxes.addHitbox(this.joints.head, 'head', {
      type: 'capsule', radius: 0.11, length: 0.34, offset: [0, -0.01, 0.22], rotation: [Math.PI * 0.5, 0, 0]
    });
    this.hitboxes.addHitbox(this.joints.neck, 'neck', {
      type: 'capsule', radius: 0.15 * m, length: 0.45, offset: [0, 0.26, 0.16], rotation: [0.68, 0, 0]
    });
    this.hitboxes.addHitbox(this.joints.barrel, 'chest_vitals', {
      type: 'box', size: [0.60 * m, 0.56 * m, 0.72], offset: [0, 0.04, 0.34]
    });
    this.hitboxes.addHitbox(this.joints.barrel, 'abdomen', {
      type: 'box', size: [0.58 * m, 0.54 * m, 0.76], offset: [0, 0.04, -0.40]
    });
    for (const ls of legSpecs) {
      const zId = ls.x < 0 ? 'left_leg' : 'right_leg';
      this.hitboxes.addHitbox(this.joints[`${ls.key}Upper`], zId, {
        type: 'capsule', radius: upperR * 0.9, length: upperLegLen * 0.85, offset: [0, -upperLegLen * 0.5, 0]
      });
      this.hitboxes.addHitbox(this.joints[`${ls.key}Lower`], zId, {
        type: 'capsule', radius: kneeR * 0.95, length: lowerLegLen * 0.88, offset: [0, -lowerLegLen * 0.5, 0]
      });
    }

    // Collapse static meshes within each articulated limb/body part group (~44+ draws -> ~12-16 draws per horse)
    mergeStaticGroupByMaterial(this.parts.tackGroup);
    mergeStaticGroupByMaterial(this.parts.headGroup);
    for (const ls of legSpecs) {
      mergeStaticGroupByMaterial(this.parts[`${ls.key}Upper`]);
      mergeStaticGroupByMaterial(this.parts[`${ls.key}Lower`]);
    }
  }

  _rebuildManeAndTail() {
    const t = this.traits;
    const m = t.musculature;
    const arch = t.neckArch;

    // 1. Mane & Forelock (5 authentic styles!)
    this._clearGroup(this.parts.maneGroup);
    this._manePivots = [];
    const ms = t.maneStyle;

    // Forelock tuft between ears (on head!) — clean child of neck top so it moves with neck
    if (ms !== 'short_roached') {
      const forelock = new THREE.Mesh(new THREE.ConeGeometry(0.036, 0.18, 7), this.mats.maneAlt);
      forelock.position.set(0, 0.58, 0.43);
      forelock.rotation.x = 1.95;
      forelock.castShadow = true;
      this.parts.maneGroup.add(forelock);
    }

    if (ms === 'short_roached') {
      for (let i = 0; i < 9; i++) {
        const f = i / 8;
        const tuft = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.082, 0.075), i % 2 === 0 ? this.mats.mane : this.mats.maneAlt);
        tuft.position.set(0, THREE.MathUtils.lerp(0.10, 0.62, f), THREE.MathUtils.lerp(-0.14, 0.30, f) - 0.05 * arch);
        tuft.rotation.x = -0.62;
        tuft.castShadow = true;
        this.parts.maneGroup.add(tuft);
      }
    } else if (ms === 'braided') {
      for (let i = 0; i < 8; i++) {
        const f = i / 7;
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.044, 8, 6), i % 2 === 0 ? this.mats.mane : this.mats.maneAlt);
        knot.position.set(0.045, THREE.MathUtils.lerp(0.12, 0.61, f), THREE.MathUtils.lerp(-0.12, 0.31, f) - 0.05 * arch);
        knot.scale.set(0.85, 1.15, 0.95);
        knot.castShadow = true;
        this.parts.maneGroup.add(knot);
      }
    } else {
      // Natural Draped, Long Flowing, or Wild Mustang: continuous sculpted crest ridge + overlapping spring locks!
      const isLong = ms === 'long_wild';
      const isWild = ms === 'tousled';
      const crestCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.10, -0.11 - 0.03 * arch),
        new THREE.Vector3(0, 0.36, 0.09 - 0.055 * arch),
        new THREE.Vector3(0, 0.61, 0.31 - 0.045 * arch)
      ]);
      const crestMesh = new THREE.Mesh(
        new THREE.TubeGeometry(crestCurve, 14, isLong ? 0.046 : 0.038, 7, false),
        this.mats.mane
      );
      crestMesh.castShadow = true;
      this.parts.maneGroup.add(crestMesh);

      const lockCount = isLong ? 12 : 10;
      for (let i = 0; i < lockCount; i++) {
        const f = i / (lockCount - 1);
        const side = isWild ? (i % 2 === 0 ? 1 : -1) : 1;
        const rootY = THREE.MathUtils.lerp(0.11, 0.62, f);
        const rootZ = THREE.MathUtils.lerp(-0.11, 0.31, f) - 0.048 * arch;
        const rootX = side * (0.032 + (1 - f) * 0.042 * m);

        const pivot = new THREE.Group();
        pivot.position.set(rootX, rootY, rootZ);
        this.parts.maneGroup.add(pivot);

        const len = (isLong ? 0.34 : isWild ? 0.26 : 0.22) * (0.85 + Math.sin(f * Math.PI) * 0.30);
        const lockCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(side * 0.068, -len * 0.45, -0.025),
          new THREE.Vector3(side * 0.048, -len, -0.042)
        ]);
        const lockMesh = new THREE.Mesh(
          new THREE.TubeGeometry(lockCurve, 7, isLong ? 0.038 : 0.033, 6, false),
          i % 2 === 0 ? this.mats.mane : this.mats.maneAlt
        );
        lockMesh.castShadow = true;
        pivot.add(lockMesh);
        this._manePivots.push({ pivot, side, phase: i * 0.55, rotZ: 0, velZ: 0 });
      }
    }

    // 2. Articulated 2-Segment Spring Physics Tail (4 styles!)
    this._clearGroup(this.parts.tailGroup);
    this._tailPivots = [];
    const ts = t.tailStyle;

    const upperLen = ts === 'short_bob' ? 0.24 : ts === 'long_flowing' ? 0.46 : 0.36;
    const lowerLen = ts === 'short_bob' ? 0.16 : ts === 'long_flowing' ? 0.50 : 0.36;

    const upperPivot = new THREE.Group();
    this.parts.tailGroup.add(upperPivot);

    if (ts === 'braided_dock') {
      for (let i = 0; i < 6; i++) {
        const f = i / 5;
        const link = new THREE.Mesh(new THREE.SphereGeometry(0.046 * (1 - f * 0.25), 8, 6), i % 2 === 0 ? this.mats.mane : this.mats.maneAlt);
        link.position.set((i % 2 === 0 ? -0.006 : 0.006), -f * upperLen, -0.09 - Math.sin(f * Math.PI * 0.5) * 0.08);
        link.castShadow = true;
        upperPivot.add(link);
      }
      mergeStaticGroupByMaterial(upperPivot);
    } else {
      const uCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, -upperLen * 0.35, -0.14),
        new THREE.Vector3(0, -upperLen, -0.18)
      ]);
      const uMesh = new THREE.Mesh(new THREE.TubeGeometry(uCurve, 10, ts === 'long_flowing' ? 0.056 : 0.048, 7, false), this.mats.mane);
      uMesh.castShadow = true;
      upperPivot.add(uMesh);
    }

    const lowerPivot = new THREE.Group();
    lowerPivot.position.set(0, -upperLen, -0.18);
    upperPivot.add(lowerPivot);

    const lCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -lowerLen * 0.52, -0.03),
      new THREE.Vector3(0, -lowerLen, -0.01)
    ]);
    const lMesh = new THREE.Mesh(new THREE.TubeGeometry(lCurve, 10, ts === 'long_flowing' ? 0.052 : 0.040, 7, false), this.mats.maneAlt);
    lMesh.castShadow = true;
    lowerPivot.add(lMesh);

    const tipCone = new THREE.Mesh(new THREE.ConeGeometry(ts === 'long_flowing' ? 0.050 : 0.038, 0.16, 7), this.mats.mane);
    tipCone.rotation.x = Math.PI;
    tipCone.position.set(0, -lowerLen - 0.05, -0.01);
    tipCone.castShadow = true;
    lowerPivot.add(tipCone);

    this._tailPivots = [
      { pivot: upperPivot, rotX: 0.08, rotZ: 0, velX: 0, velZ: 0, stiffness: 32, damping: 5.8 },
      { pivot: lowerPivot, rotX: 0.05, rotZ: 0, velX: 0, velZ: 0, stiffness: 24, damping: 4.8 }
    ];
  }

  _rebuildAll() {
    this._updateMaterials();
    this._rebuildTextures();
    this._rebuildBodyAndLegs();
    this._rebuildManeAndTail();
  }

  applyTraits(nextRawTraits) {
    const prev = this.traits;
    const next = sanitizeHorseTraits(nextRawTraits);
    this.traits = next;
    const changed = (...keys) => keys.some((k) => prev[k] !== next[k]);

    this._updateMaterials();
    const texDirty = changed('coatColor', 'pattern', 'patternColor', 'faceMarking', 'eyeColor');
    const bodyDirty = changed('height', 'musculature', 'neckArch', 'headProfile', 'legFeathering', 'legMarkings', 'pattern');
    const maneDirty = changed('maneStyle', 'tailStyle', 'musculature', 'neckArch');

    if (texDirty) this._rebuildTextures();
    if (bodyDirty) this._rebuildBodyAndLegs();
    if (maneDirty) this._rebuildManeAndTail();
  }

  getWithersHeight() {
    return this.traits.height;
  }

  getRiderAnchorWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    return this.joints.riderAnchor.getWorldPosition(outVec);
  }

  getBridleAnchorWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    return this.joints.bridleAnchor.getWorldPosition(outVec);
  }

  getCollarAnchorWorldPositions(outLeft, outRight) {
    this.group.updateMatrixWorld(true);
    this.joints.collarLeftAnchor.getWorldPosition(outLeft);
    this.joints.collarRightAnchor.getWorldPosition(outRight);
  }

  setHitboxDebugVisible(visible) {
    this.hitboxes.setDebugVisible(visible);
  }

  raycastHitboxes(raycaster, baseDamage = 35) {
    return this.hitboxes.raycast(raycaster, baseDamage);
  }

  /**
   * Real-time procedural equine animation:
   * Idle breathing, blinking, ear twitches, tail fly-swishes, Walk, Trot, Gallop & Jump,
   * plus damped spring physics on tail & mane!
   */
  update(dt, { speed = 0, turnVel = 0, grounded = true, verticalVel = 0, isCreator = false, grazing = 0, bucking = 0 } = {}) {
    const cDt = Math.min(dt, 0.04);
    this._animTime += cDt;
    const t = this._animTime;

    // 1. Natural equine blinking
    this._blinkTimer -= cDt;
    if (this._blinkTimer <= 0 && this._blinkProgress < 0) this._blinkProgress = 0;
    let blinkAmt = 0;
    if (this._blinkProgress >= 0) {
      this._blinkProgress += cDt / 0.16;
      if (this._blinkProgress >= 1) {
        this._blinkProgress = -1;
        this._blinkTimer = 3.0 + Math.random() * 3.6;
      } else {
        blinkAmt = Math.sin(this._blinkProgress * Math.PI);
      }
    }
    for (let i = 0; i < this._upperLidMeshes.length; i++) {
      this._upperLidMeshes[i].rotation.x = THREE.MathUtils.lerp(-0.35, 0.65, blinkAmt);
    }

    // 2. Expressive ear twitches
    const earWave = Math.sin(t * 1.4) * 0.08 + (speed > 8 ? -0.25 : 0);
    if (this._earPivots.length === 2) {
      this._earPivots[0].rotation.x = -0.32 + earWave;
      this._earPivots[1].rotation.x = -0.32 - earWave * 0.6;
    }

    // 3. Gait vs Idle Animation (supports Reverse, Standstill, Walk, Trot, Canter, Gallop!)
    const absSpeed = Math.abs(speed);
    const isReversing = speed < -0.18;
    const isMoving = absSpeed > 0.20 && !isCreator;
    // Distinct gait progression: Walk (~3.6) -> Trot (~6.8) -> Canter (~10.6) -> Gallop (~15.0)
    const trotT = THREE.MathUtils.clamp((absSpeed - 3.6) / 3.4, 0, 1);
    const canterT = THREE.MathUtils.clamp((absSpeed - 6.8) / 4.2, 0, 1);
    const gallopT = THREE.MathUtils.clamp((absSpeed - 9.8) / 5.4, 0, 1);

    if (!grounded && !isCreator) {
      // Airborne horse leap silhouette!
      const rise = THREE.MathUtils.clamp(verticalVel * 0.05, -0.3, 0.35);
      this.joints.barrel.position.y = this._barrelBaseY;
      this.joints.barrel.rotation.set(-rise * 0.75, 0, 0);
      this.joints.neck.rotation.set(0.18 - rise * 0.3, 0, 0);
      this.joints.flUpper.rotation.x = -0.95;
      this.joints.flLower.rotation.x = 1.15;
      this.joints.frUpper.rotation.x = -0.82;
      this.joints.frLower.rotation.x = 1.05;
      this.joints.blUpper.rotation.x = 0.72;
      this.joints.blLower.rotation.x = -0.35;
      this.joints.brUpper.rotation.x = 0.62;
      this.joints.brLower.rotation.x = -0.25;
    } else if (isMoving) {
      // Smooth continuous blend from Reverse / 4-beat Walk -> diagonal Trot -> 3-beat Canter -> bounding Gallop!
      const freq = isReversing
        ? 4.6
        : THREE.MathUtils.lerp(5.2, 13.4, THREE.MathUtils.clamp(absSpeed / 15.0, 0, 1));
      this._gaitPhase += cDt * freq * (isReversing ? -1 : 1);
      const p = this._gaitPhase;
      const amp = isReversing
        ? 0.34
        : THREE.MathUtils.clamp(0.28 + absSpeed / 13.0, 0.30, 1.18);

      const bob = Math.sin(p * 2) * (0.012 + trotT * 0.014 + canterT * 0.018 + gallopT * 0.020);
      const pitchRock = Math.cos(p) * (0.010 + canterT * 0.026 + gallopT * 0.030);
      this.joints.barrel.position.y = this._barrelBaseY + bob;
      this.joints.barrel.rotation.set(pitchRock, 0, THREE.MathUtils.clamp(-turnVel * 0.05, -0.10, 0.10));

      // Neck & head nod rhythmically with stride
      this.joints.neck.rotation.set(
        (isReversing ? -0.05 : 0.04) + canterT * 0.10 + gallopT * 0.12 + Math.sin(p) * (0.04 + canterT * 0.05 + gallopT * 0.05),
        THREE.MathUtils.clamp(-turnVel * 0.14, -0.26, 0.26),
        0
      );
      this.joints.head.rotation.x = 0.72 - canterT * 0.09 - gallopT * 0.10 - Math.sin(p) * 0.05;

      // Phase offsets shift seamlessly: Walk (4-beat) -> Trot (diagonal) -> Canter (3-beat) -> Gallop (bounding)
      const flP = p;
      const frP = p + THREE.MathUtils.lerp(Math.PI, 0.52, Math.max(canterT * 0.65, gallopT));
      const blP = p + THREE.MathUtils.lerp(Math.PI * (0.55 + 0.45 * trotT), 3.05, Math.max(canterT * 0.65, gallopT));
      const brP = p + THREE.MathUtils.lerp(Math.PI * (1.55 - 1.55 * trotT), 3.60, Math.max(canterT * 0.65, gallopT));

      const driveLeg = (key, phase, isFront) => {
        const s = Math.sin(phase);
        const c = Math.cos(phase);
        const swing = (0.42 + trotT * 0.10 + canterT * 0.18 + gallopT * 0.24) * amp;
        this.joints[`${key}Upper`].rotation.x = s * swing;
        if (isFront) {
          this.joints[`${key}Lower`].rotation.x = Math.max(0, c * (0.64 + canterT * 0.26 + gallopT * 0.28) * amp);
        } else {
          this.joints[`${key}Lower`].rotation.x = -Math.max(0, -c * (0.52 + canterT * 0.20 + gallopT * 0.22) * amp);
        }
      };

      driveLeg('fl', flP, true);
      driveLeg('fr', frP, true);
      driveLeg('bl', blP, false);
      driveLeg('br', brP, false);
    } else if (bucking > 0.05 && !isCreator) {
      // Wild horse break-in bucking & rearing motion!
      const bp = t * 11.5;
      const rear = Math.sin(bp) * 0.34 * bucking;
      this.joints.barrel.position.y = this._barrelBaseY + Math.abs(Math.sin(bp)) * 0.14 * bucking;
      this.joints.barrel.rotation.set(-rear, 0, Math.sin(bp * 0.7) * 0.14 * bucking);
      this.joints.neck.rotation.set(-0.22 - rear * 0.4, Math.sin(bp * 0.9) * 0.25 * bucking, 0);
      this.joints.head.rotation.x = 0.55 + Math.cos(bp) * 0.18 * bucking;
      this.joints.flUpper.rotation.x = -0.82 * Math.max(0, Math.sin(bp)) * bucking;
      this.joints.flLower.rotation.x = 0.95 * Math.max(0, Math.sin(bp)) * bucking;
      this.joints.frUpper.rotation.x = -0.72 * Math.max(0, Math.sin(bp + 0.35)) * bucking;
      this.joints.frLower.rotation.x = 0.85 * Math.max(0, Math.sin(bp + 0.35)) * bucking;
      this.joints.blUpper.rotation.x = 0.72 * Math.max(0, -Math.sin(bp)) * bucking;
      this.joints.blLower.rotation.x = -0.35 * Math.max(0, -Math.sin(bp)) * bucking;
      this.joints.brUpper.rotation.x = 0.65 * Math.max(0, -Math.sin(bp + 0.3)) * bucking;
      this.joints.brLower.rotation.x = -0.30 * Math.max(0, -Math.sin(bp + 0.3)) * bucking;
    } else {
      // Calm noble breathing, gentle head sway, or smooth head-down grazing in paddocks & pastures!
      const breath = Math.sin(t * 1.65);
      const grazeAmt = isCreator ? 0 : THREE.MathUtils.clamp(grazing || 0, 0, 1);
      this.joints.barrel.position.y = this._barrelBaseY + breath * 0.006;
      this.joints.barrel.rotation.set(grazeAmt * 0.06, 0, 0);

      const grazeNibble = grazeAmt > 0.05 ? Math.sin(t * 3.8) * 0.06 * grazeAmt : 0;
      this.joints.neck.rotation.set(
        THREE.MathUtils.lerp(Math.sin(t * 0.62) * 0.05, 1.02 + grazeNibble, grazeAmt),
        Math.sin(t * 0.38) * 0.065 * (1 - grazeAmt * 0.5),
        0
      );
      this.joints.head.rotation.x = THREE.MathUtils.lerp(0.72 + Math.sin(t * 0.75) * 0.04, 0.34 + grazeNibble * 0.8, grazeAmt);

      for (const key of ['fl', 'fr', 'bl', 'br']) {
        this.joints[`${key}Upper`].rotation.x = 0;
        this.joints[`${key}Lower`].rotation.x = 0;
      }
      // Subtle grazing front leg stagger or resting hind leg stance
      this.joints.flUpper.rotation.x = -0.14 * grazeAmt;
      this.joints.frUpper.rotation.x = 0.08 * grazeAmt;
      this.joints.brUpper.rotation.x = 0.08;
      this.joints.brLower.rotation.x = -0.10;
    }

    // 4. Damped Spring Physics on Tail & Mane (streams smoothly behind at a gallop, never clips rump!)
    this._tailSwishTimer -= cDt;
    let swishForce = 0;
    if (this._tailSwishTimer <= 0) {
      swishForce = Math.sin(this._tailSwishTimer * -10.0) * 0.55;
      if (this._tailSwishTimer < -0.65) {
        this._tailSwishTimer = 3.5 + Math.random() * 4.5;
      }
    }

    const tailLiftTarget = 0.08 + THREE.MathUtils.clamp(speed / 12.0, 0, 1.1) * 0.75 + Math.sin(t * 1.8) * 0.04;
    const tailSideTarget = THREE.MathUtils.clamp(-turnVel * 0.22, -0.55, 0.55) + swishForce + Math.sin(t * 1.35) * 0.07;

    for (let i = 0; i < this._tailPivots.length; i++) {
      const tp = this._tailPivots[i];
      const tgtX = i === 0 ? tailLiftTarget : tailLiftTarget * 0.55;
      const tgtZ = i === 0 ? tailSideTarget : tailSideTarget * 1.25;
      const accX = (tgtX - tp.rotX) * tp.stiffness - tp.velX * tp.damping;
      const accZ = (tgtZ - tp.rotZ) * tp.stiffness - tp.velZ * tp.damping;
      tp.velX += accX * cDt;
      tp.velZ += accZ * cDt;
      // Strict lower bound keeps tail cleanly behind the hindquarters (zero rump clipping!)
      tp.rotX = THREE.MathUtils.clamp(tp.rotX + tp.velX * cDt, 0.03, 1.35);
      tp.rotZ = THREE.MathUtils.clamp(tp.rotZ + tp.velZ * cDt, -0.78, 0.78);
      tp.pivot.rotation.set(tp.rotX, 0, tp.rotZ);
    }

    // Subtle wind & gallop flutter on draped mane locks (clamped outward from neck!)
    const speedLift = THREE.MathUtils.clamp(speed / 14.0, 0, 1.0);
    for (let i = 0; i < this._manePivots.length; i++) {
      const mp = this._manePivots[i];
      const tgtZ = mp.side * (0.04 + speedLift * 0.34 + Math.sin(t * (2.2 + speedLift * 6.0) + mp.phase) * (0.04 + speedLift * 0.14));
      const accZ = (tgtZ - mp.rotZ) * 42 - mp.velZ * 7.2;
      mp.velZ += accZ * cDt;
      mp.rotZ = mp.side > 0
        ? THREE.MathUtils.clamp(mp.rotZ + mp.velZ * cDt, 0.0, 0.72)
        : THREE.MathUtils.clamp(mp.rotZ + mp.velZ * cDt, -0.72, 0.0);
      mp.pivot.rotation.z = mp.rotZ;
    }

    return this._gaitPhase;
  }

  dispose() {
    this.hitboxes.dispose();
    this._clearGroup(this.group);
    if (this._coatTex) this._coatTex.dispose();
    if (this._headTex) this._headTex.dispose();
    if (this._leftEyeTex) this._leftEyeTex.dispose();
    if (this._rightEyeTex) this._rightEyeTex.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}

export function createHorseRig(traits) {
  return new HorseRig(traits);
}
