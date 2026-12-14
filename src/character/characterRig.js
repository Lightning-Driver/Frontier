import * as THREE from 'three';
import { FACE_SHAPES, sanitizeCharacterTraits } from './characterSchema.js';
import { hatTucksHairCrown, sanitizeOutfit } from './clothingSchema.js';
import { mergeStaticGroupByMaterial } from '../world/village/meshOptimizer.js';
import {
  buildBeltAssembly,
  buildBootAssembly,
  buildCoatAssembly,
  buildEyewearAssembly,
  buildHandAndGloves,
  buildHatAssembly,
  buildLegwearExtras,
  buildNeckwearAssembly,
  buildShirtTorsoExtras,
  buildVestAssembly,
  createClothingTexture,
  getArmSleeveSpec,
  updateClothPanels
} from './clothingBuilder.js';
import { HitboxController } from './hitboxes.js';

// ============================================================================
// Procedural Fabric & Skin Helpers
// ============================================================================

function hexToRgb(hex) {
  const c = new THREE.Color(hex);
  return { r: Math.round(c.r * 255), g: Math.round(c.g * 255), b: Math.round(c.b * 255), color: c };
}

function mixHex(hexA, hexB, t) {
  const a = new THREE.Color(hexA);
  const b = new THREE.Color(hexB);
  a.lerp(b, THREE.MathUtils.clamp(t, 0, 1));
  return `#${a.getHexString()}`;
}

function shadeHex(hex, amount) {
  const c = new THREE.Color(hex);
  if (amount >= 0) {
    c.lerp(new THREE.Color(0xffffff), amount);
  } else {
    c.lerp(new THREE.Color(0x000000), -amount);
  }
  return `#${c.getHexString()}`;
}

function createWovenFabricTexture(baseHex, stripeHex, { weaveScale = 4, roughnessJitter = 12 } = {}) {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle woven linen/canvas grain
  const base = hexToRgb(baseHex);
  const alt = hexToRgb(stripeHex);
  let seed = 1865;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y += weaveScale) {
    const a = 0.04 + rand() * 0.06;
    ctx.fillStyle = `rgba(${alt.r}, ${alt.g}, ${alt.b}, ${a.toFixed(3)})`;
    ctx.fillRect(0, y, size, Math.max(1, weaveScale * 0.5));
  }
  for (let x = 0; x < size; x += weaveScale) {
    const a = 0.03 + rand() * 0.05;
    ctx.fillStyle = `rgba(${Math.max(0, base.r - roughnessJitter)}, ${Math.max(0, base.g - roughnessJitter)}, ${Math.max(0, base.b - roughnessJitter)}, ${a.toFixed(3)})`;
    ctx.fillRect(x, 0, Math.max(1, weaveScale * 0.5), size);
  }

  // Soft vertical fold shadows
  const grad = ctx.createLinearGradient(0, 0, size, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.06)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.03)');
  grad.addColorStop(0.5, 'rgba(0,0,0,0.05)');
  grad.addColorStop(0.75, 'rgba(255,255,255,0.03)');
  grad.addColorStop(1, 'rgba(0,0,0,0.06)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

function createIrisTexture(irisHex) {
  // 2:1 equirectangular canvas (360° horizontal x 180° vertical) so circles map 1:1 onto the 3D eyeball
  // with crisp white sclera clearly visible around the colored iris & dark pupil!
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Clean natural white sclera
  ctx.fillStyle = '#faf8f4';
  ctx.fillRect(0, 0, w, h);

  // Center of front UV (u=0.5, v=0.5 -> cx=128, cy=64)
  const cx = w * 0.5;
  const cy = h * 0.5;
  // ~30° half-angle (~50% of visible eyeball diameter) leaves clean white sclera on both sides!
  const irisR = 21.5;

  // Crisp subtle outer limbal ring
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 1.07, 0, Math.PI * 2);
  ctx.fillStyle = shadeHex(irisHex, -0.52);
  ctx.fill();

  // Rich colored iris gradient
  const irisGrad = ctx.createRadialGradient(cx, cy, irisR * 0.22, cx, cy, irisR);
  irisGrad.addColorStop(0, shadeHex(irisHex, 0.36));
  irisGrad.addColorStop(0.58, irisHex);
  irisGrad.addColorStop(1, shadeHex(irisHex, -0.28));
  ctx.beginPath();
  ctx.arc(cx, cy, irisR, 0, Math.PI * 2);
  ctx.fillStyle = irisGrad;
  ctx.fill();

  // Subtle radial iris fibers
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 24; i++) {
    ctx.rotate((Math.PI * 2) / 24);
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,250,238,0.20)' : 'rgba(10,8,6,0.15)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(irisR * 0.40, 0);
    ctx.lineTo(irisR * 0.94, 0);
    ctx.stroke();
  }
  ctx.restore();

  // Dark center pupil
  ctx.beginPath();
  ctx.arc(cx, cy, irisR * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = '#0c0b0e';
  ctx.fill();

  // Crisp white catchlight glint
  ctx.beginPath();
  ctx.arc(cx - irisR * 0.28, cy - irisR * 0.28, irisR * 0.20, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a 512x512 stylized skin & facial detail texture mapped cleanly
 * onto our sculpted head's cylindrical-front UV layout:
 *   u = 0.50 -> front face centerline (x = 0, z > 0)
 *   u = 0.38..0.62 -> front facial plane
 *   v_canvas = 0.0 (top crown) .. 0.50 (mid-face / eyes) .. 1.0 (bottom chin)
 */
function createFaceDetailTexture(traits) {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Base skin fill
  ctx.fillStyle = traits.skinTone;
  ctx.fillRect(0, 0, w, h);

  const skinColor = new THREE.Color(traits.skinTone);
  const lum = 0.299 * skinColor.r + 0.587 * skinColor.g + 0.114 * skinColor.b;

  // Soft anatomical warmth on cheeks & nose bridge
  const blushColor = lum > 0.35 ? 'rgba(188, 86, 68, ' : 'rgba(145, 62, 48, ';
  const blushAlpha = 0.09 + traits.weathered * 0.14;
  const drawSoftRadial = (cx, cy, rx, ry, colorStr) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, colorStr);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  // Left & Right cheek warmth + subtle nose bridge sun-kiss
  drawSoftRadial(w * 0.435, h * 0.56, 24, 18, `${blushColor}${blushAlpha.toFixed(3)})`);
  drawSoftRadial(w * 0.565, h * 0.56, 24, 18, `${blushColor}${blushAlpha.toFixed(3)})`);
  drawSoftRadial(w * 0.50, h * 0.54, 16, 12, `${blushColor}${(blushAlpha * 0.72).toFixed(3)})`);

  // Very soft warm eye-socket shading (never harsh dark rings!)
  const socketTint = hexToRgb(shadeHex(traits.skinTone, -0.34));
  const socketAlpha = 0.045 + traits.weathered * 0.055;
  drawSoftRadial(w * 0.452, h * 0.464, 15, 11, `rgba(${socketTint.r}, ${socketTint.g}, ${socketTint.b}, ${socketAlpha.toFixed(3)})`);
  drawSoftRadial(w * 0.548, h * 0.464, 15, 11, `rgba(${socketTint.r}, ${socketTint.g}, ${socketTint.b}, ${socketAlpha.toFixed(3)})`);

  // Subtle natural lip flush on skin canvas underneath 3D sculpted lips
  const lipTint = hexToRgb(mixHex(traits.skinTone, '#9e4740', traits.gender === 'feminine' ? 0.34 : 0.22));
  drawSoftRadial(w * 0.50, h * 0.704, 14 * traits.mouthWidth, 6.5 * traits.lipFullness, `rgba(${lipTint.r}, ${lipTint.g}, ${lipTint.b}, 0.42)`);

  // Subtle shading under chin/jaw & hairline shadow
  const jawGrad = ctx.createLinearGradient(0, h * 0.80, 0, h);
  jawGrad.addColorStop(0, 'rgba(30,18,12,0)');
  jawGrad.addColorStop(1, 'rgba(30,18,12,0.18)');
  ctx.fillStyle = jawGrad;
  ctx.fillRect(0, h * 0.80, w, h * 0.20);

  // Weathering & age lines (forehead creases, nasolabial folds, crow's feet)
  if (traits.weathered > 0.15) {
    const wAlpha = THREE.MathUtils.clamp((traits.weathered - 0.12) * 0.42, 0, 0.38);
    ctx.strokeStyle = `rgba(52, 28, 18, ${wAlpha.toFixed(3)})`;
    ctx.lineCap = 'round';

    // Forehead creases
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      const y = h * (0.31 + i * 0.026);
      ctx.beginPath();
      ctx.moveTo(w * 0.445, y);
      ctx.quadraticCurveTo(w * 0.50, y - 3.5, w * 0.555, y);
      ctx.stroke();
    }

    // Nasolabial / smile-weather folds
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(w * 0.472, h * 0.595);
    ctx.quadraticCurveTo(w * 0.455, h * 0.655, w * 0.462, h * 0.725);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * 0.528, h * 0.595);
    ctx.quadraticCurveTo(w * 0.545, h * 0.655, w * 0.538, h * 0.725);
    ctx.stroke();

    // Crow's feet beside outer eye corners
    ctx.lineWidth = 1.3;
    for (const side of [-1, 1]) {
      const ex = w * (0.5 + side * 0.082);
      const ey = h * 0.470;
      for (let k = -1; k <= 1; k++) {
        ctx.beginPath();
        ctx.moveTo(ex, ey + k * 2.5);
        ctx.lineTo(ex + side * 9, ey + k * 5.2);
        ctx.stroke();
      }
    }
  }

  // Freckles across nose bridge & cheeks
  if (traits.freckles !== 'none') {
    let fSeed = 4201;
    const fRand = () => {
      fSeed = (fSeed * 1664525 + 1013904223) >>> 0;
      return fSeed / 4294967296;
    };
    const count = traits.freckles === 'heavy' ? 140 : 58;
    const freckleHex = shadeHex(traits.skinTone, -0.42);
    const fr = hexToRgb(freckleHex);
    for (let i = 0; i < count; i++) {
      const spreadX = (fRand() - 0.5) * 0.19;
      const spreadY = (fRand() - 0.5) * 0.095;
      // Cluster more naturally over nose bridge & upper cheeks
      const x = w * (0.50 + spreadX);
      const y = h * (0.555 + spreadY + Math.abs(spreadX) * 0.18);
      const r = 0.8 + fRand() * (traits.freckles === 'heavy' ? 1.9 : 1.35);
      const a = 0.25 + fRand() * (traits.freckles === 'heavy' ? 0.38 : 0.26);
      ctx.fillStyle = `rgba(${fr.r}, ${fr.g}, ${fr.b}, ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 5-O'Clock Stubble Shadow (from faceMark or beardStyle === 'stubble')
  if (traits.faceMark === 'stubble_shadow' || traits.beardStyle === 'stubble') {
    const heavy = traits.beardStyle === 'stubble';
    const effectiveBeard = mixHex(
      traits.beardColorMatch ? traits.hairColor : traits.beardColor,
      '#b8b5ae',
      traits.hairGraying * 0.78
    );
    const br = hexToRgb(effectiveBeard);
    const alphaBase = heavy ? 0.28 : 0.15;

    // Soft jaw & chin shadow base
    drawSoftRadial(w * 0.50, h * 0.77, 48, 42, `rgba(${br.r}, ${br.g}, ${br.b}, ${alphaBase.toFixed(3)})`);
    drawSoftRadial(w * 0.50, h * 0.655, 24, 9, `rgba(${br.r}, ${br.g}, ${br.b}, ${(alphaBase * 0.85).toFixed(3)})`);

    // Stippled beard follicles
    let sSeed = 7717;
    const sRand = () => {
      sSeed = (sSeed * 1664525 + 1013904223) >>> 0;
      return sSeed / 4294967296;
    };
    const dots = heavy ? 900 : 420;
    for (let i = 0; i < dots; i++) {
      const ang = (sRand() - 0.5) * 0.24;
      const yFrac = 0.63 + sRand() * 0.26;
      // Leave clean space over mouth (cy ~ 0.70)
      if (Math.abs(ang) < 0.036 && yFrac > 0.675 && yFrac < 0.735) continue;
      // Taper cheeks upward slightly near sideburns
      if (yFrac < 0.69 && Math.abs(ang) > 0.05 && Math.abs(ang) < 0.085) continue;
      const x = w * (0.5 + ang);
      const y = h * yFrac;
      ctx.fillStyle = `rgba(${br.r}, ${br.g}, ${br.b}, ${(heavy ? 0.32 : 0.20)})`;
      ctx.fillRect(x, y, 1.4, 1.4);
    }
  }

  // Face Markings (Beauty Mark, Warpaint, Trail Soot)
  if (traits.faceMark === 'beauty_mark') {
    ctx.fillStyle = 'rgba(38, 22, 16, 0.82)';
    ctx.beginPath();
    ctx.arc(w * 0.542, h * 0.658, 2.2, 0, Math.PI * 2);
    ctx.fill();
  } else if (traits.faceMark === 'warpaint_cheeks') {
    ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.strokeStyle = 'rgba(185, 58, 42, 0.82)';
      ctx.lineWidth = 5.5;
      ctx.beginPath();
      ctx.moveTo(w * (0.5 + side * 0.045), h * 0.545);
      ctx.lineTo(w * (0.5 + side * 0.095), h * 0.562);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(235, 224, 200, 0.80)';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(w * (0.5 + side * 0.048), h * 0.572);
      ctx.lineTo(w * (0.5 + side * 0.095), h * 0.588);
      ctx.stroke();
    }
  } else if (traits.faceMark === 'warpaint_band') {
    ctx.fillStyle = 'rgba(30, 27, 25, 0.72)';
    ctx.fillRect(w * 0.40, h * 0.440, w * 0.20, h * 0.048);
  } else if (traits.faceMark === 'soot_smudge') {
    drawSoftRadial(w * 0.43, h * 0.56, 22, 14, 'rgba(38, 30, 24, 0.34)');
    drawSoftRadial(w * 0.55, h * 0.38, 18, 10, 'rgba(38, 30, 24, 0.26)');
    drawSoftRadial(w * 0.50, h * 0.54, 12, 9, 'rgba(46, 36, 28, 0.22)');
  }

  // Scars (7 distinct frontier battle/trail scars)
  if (traits.scar !== 'none') {
    const scarLight = lum > 0.32 ? 'rgba(225, 168, 152, 0.78)' : 'rgba(182, 126, 108, 0.62)';
    const scarDeep = 'rgba(92, 34, 28, 0.76)';
    const drawScarLine = (x0, y0, x1, y1, width = 2.8) => {
      ctx.lineCap = 'round';
      ctx.strokeStyle = scarLight;
      ctx.lineWidth = width + 2.2;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();

      ctx.strokeStyle = scarDeep;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };

    if (traits.scar === 'cheek_slash') {
      drawScarLine(w * 0.53, h * 0.52, w * 0.585, h * 0.655, 2.8);
    } else if (traits.scar === 'brow_cut') {
      drawScarLine(w * 0.442, h * 0.365, w * 0.464, h * 0.515, 2.6);
    } else if (traits.scar === 'lip_notch') {
      drawScarLine(w * 0.514, h * 0.665, w * 0.526, h * 0.785, 2.5);
    } else if (traits.scar === 'bridge_nose') {
      drawScarLine(w * 0.478, h * 0.496, w * 0.524, h * 0.512, 2.6);
    } else if (traits.scar === 'chin_scar') {
      drawScarLine(w * 0.462, h * 0.765, w * 0.492, h * 0.855, 2.7);
    } else if (traits.scar === 'double_claw') {
      drawScarLine(w * 0.415, h * 0.505, w * 0.470, h * 0.645, 2.3);
      drawScarLine(w * 0.432, h * 0.498, w * 0.486, h * 0.638, 2.3);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// ============================================================================
// Parametric Sculpted Anatomy Geometries
// ============================================================================

function getFaceShapeParams(traits) {
  const preset = FACE_SHAPES.find((f) => f.id === traits.faceShape) || FACE_SHAPES[0];
  const femBoost = traits.gender === 'feminine' ? 1 : traits.gender === 'androgynous' ? 0.5 : 0;
  return {
    shapeId: traits.faceShape,
    jaw: preset.jaw * traits.jawWidth * THREE.MathUtils.lerp(1.03, 0.93, femBoost),
    chin: preset.chin * traits.chinLength,
    cheek: preset.cheek * traits.cheekbones,
    width: preset.width,
    brow: traits.browRidge * THREE.MathUtils.lerp(1.06, 0.86, femBoost),
    femBoost
  };
}

/**
 * Single source-of-truth analytical head surface evaluation.
 * Produces natural Loomis-proportioned stylized human anatomy:
 * planar temples, rounded cranium, defined cheekbone planes, real mandible/jaw corner
 * (around ny = -0.45), sculpted chin pad, brow arch, and orbital sockets tracking actual eyeSpacing.
 * Shared by Head mesh, Eyes, Eyebrows, Nose, Lips, Hairline Cap & All 14 Beards!
 */
function evaluateHeadPoint(nx, ny, nz, traits, fp = getFaceShapeParams(traits)) {
  const baseW = 0.084 * fp.width;
  const baseH = 0.114;
  const baseD = 0.097;

  let x = nx * baseW;
  let y = ny * baseH;
  let z = nz * baseD;

  // 1. Cranium fullness toward upper-back occiput & natural forehead curve
  if (ny > 0.05) {
    const crownBell = Math.sin(THREE.MathUtils.clamp((ny - 0.05) / 0.95, 0, 1) * Math.PI * 0.88);
    if (nz < 0) {
      z *= 1.0 + 0.11 * crownBell;
    } else {
      // Gentle upright stylized forehead plane instead of receding egg dome
      z += 0.0032 * Math.exp(-Math.pow((ny - 0.44) / 0.26, 2)) * Math.exp(-nx * nx * 2.2);
    }
    x *= 1.0 + 0.025 * crownBell;
  }

  // 2. Loomis architectural side-plane flattening at temples & side cheeks (removes bloated-ball look!)
  const sideBandY = Math.exp(-Math.pow((ny - 0.05) / 0.45, 2));
  const sideEdge = THREE.MathUtils.smoothstep(Math.abs(nx), 0.56, 0.96);
  x *= 1.0 - 0.072 * sideBandY * sideEdge;

  // 3. Natural Mandible / Jaw Corner (gonion around ny ~ -0.46) -> Sculpted Chin (ny ~ -0.95)
  if (ny < 0.02) {
    const tLow = THREE.MathUtils.clamp((0.02 - ny) / 1.02, 0, 1);

    // Jaw corner width holds smoothly down to tLow ~ 0.48, then tapers cleanly to chin!
    const jawCornerBump = Math.exp(-Math.pow((tLow - 0.46) / 0.25, 2));
    const chinTaper = THREE.MathUtils.smoothstep(tLow, 0.36, 1.0);
    const chinSquareness = fp.shapeId === 'square' ? 0.09 : fp.shapeId === 'round' ? 0.06 : fp.shapeId === 'heart' ? -0.08 : 0.0;

    const widthMod =
      1.0 +
      (fp.jaw - 1.0) * (0.24 * jawCornerBump + 0.12 * chinTaper) +
      0.035 * jawCornerBump -
      (0.28 - chinSquareness) * Math.pow(chinTaper, 1.35);
    x *= Math.max(0.45, widthMod);

    // Chin vertical length
    const chinEnd = Math.pow(tLow, 1.45);
    y -= (fp.chin - 1.0) * 0.014 * chinEnd;

    if (nz > 0) {
      // Clean chin pad projection + soft front facial plane
      const centerChin = Math.exp(-Math.pow(nx / 0.36, 2));
      const chinPad = Math.exp(-Math.pow((ny + 0.78) / 0.22, 2));
      z += 0.0075 * centerChin * chinPad * fp.chin;
      // Gentle cheek-to-jaw plane below cheekbones
      z -= 0.0042 * (1.0 - centerChin) * jawCornerBump;
    } else {
      // Crisp under-jaw tuck into the neck (natural jawline silhouette in profile!)
      z *= 1.0 - 0.28 * Math.pow(tLow, 1.15);
    }
  }

  // 4. Sculpted Cheekbones (front-sides just below eye line)
  if (nz > 0.08) {
    const cheekY = Math.exp(-Math.pow((ny + 0.08) / 0.18, 2));
    const cheekX = Math.exp(-Math.pow((Math.abs(nx) - 0.56) / 0.24, 2));
    const cheekBoost = cheekY * cheekX * (fp.cheek - 0.78) * 0.0115;
    x += Math.sign(nx) * cheekBoost;
    z += cheekBoost * 0.48;
  }

  // 5. Brow Ridge Arch above eye sockets
  if (nz > 0.35) {
    const browY = Math.exp(-Math.pow((ny - 0.24) / 0.10, 2));
    const browX = Math.exp(-Math.pow(nx / 0.62, 2));
    z += browY * browX * (0.0052 * fp.brow);
  }

  // 6. Contoured Eye Sockets dynamically tracking actual eyeSpacing & eyeShape!
  if (nz > 0.40) {
    const targetEyeX = 0.0295 * traits.eyeSpacing * fp.width;
    const socketNx = THREE.MathUtils.clamp(targetEyeX / baseW, 0.24, 0.48);
    const socketDepth = traits.eyeShape === 'deep_set' ? 0.0125 : 0.0090;
    const eyeY = Math.exp(-Math.pow((ny - 0.068) / 0.115, 2));
    const eyeX = Math.exp(-Math.pow((Math.abs(nx) - socketNx) / 0.165, 2));
    z -= eyeY * eyeX * socketDepth;
  }

  // 7. Gentle Upper-Lip / Mouth Barrel Curvature
  if (nz > 0.50) {
    const mouthY = Math.exp(-Math.pow((ny + 0.42) / 0.16, 2));
    const mouthX = Math.exp(-Math.pow(nx / 0.36, 2));
    z += mouthY * mouthX * 0.0045;
  }

  return { x, y, z };
}

/**
 * Samples the exact front-surface Z coordinate of the sculpted head at local (targetX, targetY).
 * Guarantees eyes, brows, nose, lips, and ALL 14 beards sit cleanly ON top of the face!
 */
function sampleFrontHeadZ(targetX, targetY, traits, fp = getFaceShapeParams(traits)) {
  const baseW = 0.084 * fp.width;
  const baseH = 0.114;
  let nx = THREE.MathUtils.clamp(targetX / baseW, -0.94, 0.94);
  const ny = THREE.MathUtils.clamp(targetY / baseH, -0.94, 0.94);

  // Two-pass fixed-point refinement so narrowed jaws/chins resolve exact surface Z at targetX!
  for (let iter = 0; iter < 2; iter++) {
    const nzSq = Math.max(0.015, 1.0 - nx * nx - ny * ny);
    const pt = evaluateHeadPoint(nx, ny, Math.sqrt(nzSq), traits, fp);
    if (Math.abs(pt.x) > 0.001 && Math.abs(targetX) > 0.001) {
      nx = THREE.MathUtils.clamp(nx * (targetX / pt.x), -0.95, 0.95);
    }
  }
  const nz = Math.sqrt(Math.max(0.015, 1.0 - nx * nx - ny * ny));
  return evaluateHeadPoint(nx, ny, nz, traits, fp).z;
}

/**
 * Builds a smooth sculpted stylized head mesh using evaluateHeadPoint()
 * with seam-free cylindrical front UVs for crisp face detail texture alignment.
 */
function createSculptedHeadGeometry(traits) {
  const geo = new THREE.SphereGeometry(1, 36, 28);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  const fp = getFaceShapeParams(traits);

  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);

    const angle = Math.atan2(nx, nz);
    const u = 0.5 + angle / (Math.PI * 2);
    const v = 0.5 + ny * 0.5;
    uv.setXY(i, u, v);

    const pt = evaluateHeadPoint(nx, ny, nz, traits, fp);
    pos.setXYZ(i, pt.x, pt.y, pt.z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a smooth lofted torso geometry (shirt body) with natural human
 * shoulder-chest-waist-hip contours adapting to gender and all build sliders.
 */
function createSculptedTorsoGeometry(traits) {
  const fem = traits.gender === 'feminine' ? 1 : traits.gender === 'androgynous' ? 0.45 : 0;
  const sw = traits.shoulderWidth;
  const tm = traits.torsoMass;
  const hw = traits.hipWidth;

  // Rings from neatly tucked belt hem (y = +0.032) up to collar base (y = 0.515)
  // Tucked cleanly inside the belt so shirt NEVER clips through trousers below the waist!
  const rings = [
    // [y, halfWidthX, frontDepthZ, backDepthZ, chestPushZ]
    [0.032, 0.130 * hw * THREE.MathUtils.lerp(0.95, 1.03, fem) * (0.55 + 0.45 * tm), 0.094 * tm, 0.096 * tm, 0.0],
    [0.075, 0.134 * hw * THREE.MathUtils.lerp(0.96, 1.01, fem) * (0.52 + 0.48 * tm), 0.098 * tm, 0.098 * tm, 0.0],
    [0.15,  0.137 * THREE.MathUtils.lerp(1.00, 0.85, fem) * (0.48 + 0.52 * tm), 0.100 * tm, 0.098 * tm, 0.0],
    [0.25,  0.158 * THREE.MathUtils.lerp(1.03, 0.93, fem) * (0.55 + 0.45 * tm), 0.110 * tm, 0.105 * tm, 0.005],
    [0.36,  0.178 * THREE.MathUtils.lerp(1.06, 0.92, fem) * sw * 0.96, 0.116 * tm, 0.109 * tm, fem * 0.020 + (1 - fem) * 0.005],
    [0.44,  0.174 * THREE.MathUtils.lerp(1.06, 0.90, fem) * sw, 0.104 * tm, 0.100 * tm, fem * 0.004],
    [0.49,  0.122 * THREE.MathUtils.lerp(1.04, 0.91, fem) * sw, 0.084 * (0.65 + 0.35 * tm), 0.084 * (0.65 + 0.35 * tm), 0.0],
    [0.515, 0.066 * THREE.MathUtils.lerp(1.04, 0.90, fem), 0.062, 0.062, 0.0]
  ];

  const radialSegs = 22;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [y, rx, fz, bz, chestPush] = rings[r];
    const v = r / (rings.length - 1);
    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const theta = u * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      // Slight superellipse squaring at shoulders/ribcage for crisp stylized silhouette
      const sq = r >= 4 && r <= 5 ? 0.90 : 0.96;
      const sx = Math.sign(sinT) * Math.pow(Math.abs(sinT), sq);
      const cz = Math.sign(cosT) * Math.pow(Math.abs(cosT), sq);

      let z = cz >= 0 ? cz * fz : cz * bz;
      // Subtle contoured chest projection on front (+Z)
      if (cz > 0.25 && chestPush > 0) {
        const dualMound = fem > 0.2 ? 0.72 + 0.28 * Math.cos(sx * Math.PI * 1.6) : 1.0;
        z += chestPush * Math.pow(cz, 1.4) * Math.max(0.2, dualMound);
      }

      positions.push(sx * rx, y, z);
      uvs.push(u * 2, v * 1.4);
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

function createTaperedLimbGeometry(topR, botR, length, segs = 12) {
  const geo = new THREE.CylinderGeometry(topR, botR, length, segs, 1);
  geo.translate(0, -length * 0.5, 0);
  return geo;
}

// ============================================================================
// Reusable 3D Feature Builders (Eyes, Nose, Mouth, Brows, Hair, Facial Hair)
// ============================================================================

function buildEyesAssembly(traits, skinMat, lashMat, leftEyeTex, rightEyeTex) {
  const group = new THREE.Group();
  const fp = getFaceShapeParams(traits);

  const eyeRadius = 0.0132 * traits.eyeSize;
  const baseSpacing = 0.0295 * traits.eyeSpacing * fp.width;
  const eyeY = 0.008;

  // All 6 eye shapes stay ALERT and expressive (never half-asleep/droopy!),
  // distinguished by vertical aperture, outer corner tilt, lid crease & socket depth.
  const shapeCfg = {
    almond:   { upperRot: -0.58, lowerRot: 0.42, tilt: 0.05,  scaleY: 0.94, depthRatio: 0.24 },
    wide:     { upperRot: -0.74, lowerRot: 0.52, tilt: 0.00,  scaleY: 1.05, depthRatio: 0.20 },
    narrow:   { upperRot: -0.46, lowerRot: 0.24, tilt: 0.04,  scaleY: 0.80, depthRatio: 0.24 },
    hooded:   { upperRot: -0.48, lowerRot: 0.36, tilt: -0.04, scaleY: 0.88, depthRatio: 0.26, hoodFold: true },
    deep_set: { upperRot: -0.54, lowerRot: 0.36, tilt: -0.02, scaleY: 0.91, depthRatio: 0.36 },
    upturned: { upperRot: -0.60, lowerRot: 0.40, tilt: 0.16,  scaleY: 0.95, depthRatio: 0.23 }
  }[traits.eyeShape] || { upperRot: -0.58, lowerRot: 0.42, tilt: 0.05, scaleY: 0.94, depthRatio: 0.24 };

  // Compute EXACT skull surface depth right at (baseSpacing, eyeY) so even deep_set + narrow spacing
  // ALWAYS renders cleanly on top of the socket and NEVER sinks behind the face mesh!
  const socketSurfaceZ = sampleFrontHeadZ(baseSpacing, eyeY, traits, fp);
  const eyeZ = socketSurfaceZ - eyeRadius * shapeCfg.depthRatio;

  const lashThickness = traits.eyelashes === 'long' ? 0.0020 : traits.eyelashes === 'defined' ? 0.0014 : 0.0009;
  const upperLidPivots = [];
  const eyeballMeshes = [];

  for (const side of [-1, 1]) {
    const socket = new THREE.Group();
    socket.position.set(side * baseSpacing, eyeY, eyeZ);
    socket.rotation.z = side * shapeCfg.tilt;
    socket.rotation.y = side * 0.14;

    const eyeMat = new THREE.MeshStandardMaterial({
      map: side < 0 ? leftEyeTex : rightEyeTex,
      roughness: 0.16,
      metalness: 0.04
    });
    const ballGeo = new THREE.SphereGeometry(eyeRadius, 18, 14);
    const ball = new THREE.Mesh(ballGeo, eyeMat);
    ball.rotation.y = -Math.PI * 0.5;
    ball.scale.set(1.0, shapeCfg.scaleY, 1.0);
    socket.add(ball);
    eyeballMeshes.push(ball);

    // Sleek upper eyelid cap (thetaLength 0.44*PI -> crisp open aperture, closes smoothly to +0.42 on blink!)
    const upperPivot = new THREE.Group();
    const upperGeo = new THREE.SphereGeometry(
      eyeRadius * 1.08,
      16,
      10,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.44
    );
    const upperLid = new THREE.Mesh(upperGeo, skinMat);
    upperLid.scale.set(1.04, 1.0, 1.05);
    upperPivot.add(upperLid);

    // Delicate upper lash line hugging lid rim
    const lashGeo = new THREE.TorusGeometry(eyeRadius * 1.06, lashThickness, 6, 16, Math.PI * 0.78);
    const lash = new THREE.Mesh(lashGeo, lashMat);
    lash.rotation.x = Math.PI * 0.5;
    lash.rotation.z = Math.PI * 0.11;
    lash.position.y = 0.0022;
    upperPivot.add(lash);

    upperPivot.rotation.x = shapeCfg.upperRot;
    upperPivot.userData.openRotX = shapeCfg.upperRot;
    socket.add(upperPivot);
    upperLidPivots.push(upperPivot);

    // Optional subtle upper crease hood for 'hooded' eye shape (without dropping the lid over the iris!)
    if (shapeCfg.hoodFold) {
      const foldGeo = new THREE.TorusGeometry(eyeRadius * 1.12, 0.0022, 6, 14, Math.PI * 0.75);
      const fold = new THREE.Mesh(foldGeo, skinMat);
      fold.position.set(0, eyeRadius * 0.56, eyeRadius * 0.42);
      fold.rotation.set(0.32, 0, Math.PI * 0.125);
      socket.add(fold);
    }

    // Sleek lower eyelid rim
    const lowerGeo = new THREE.SphereGeometry(
      eyeRadius * 1.06,
      14,
      8,
      0,
      Math.PI * 2,
      Math.PI * 0.58,
      Math.PI * 0.42
    );
    const lowerLid = new THREE.Mesh(lowerGeo, skinMat);
    lowerLid.rotation.x = shapeCfg.lowerRot;
    socket.add(lowerLid);

    group.add(socket);
  }

  return { group, upperLidPivots, eyeballMeshes };
}

/**
 * Builds a single cohesive, smoothly lofted stylized 3D nose that blends seamlessly
 * from glabella/bridge to tip & nostril wings (no disconnected spheres!).
 */
function buildNoseAssembly(traits, skinMat) {
  const g = new THREE.Group();
  const fp = getFaceShapeParams(traits);
  const s = traits.noseSize;

  const cfg = {
    straight: { len: 0.036, proj: 0.0155, bridgeW: 0.0068, tipW: 0.0082, wingW: 0.0120, hump: 0.0,     upturn: 0.0015 },
    aquiline: { len: 0.039, proj: 0.0185, bridgeW: 0.0062, tipW: 0.0076, wingW: 0.0112, hump: 0.0034,  upturn: -0.0015 },
    button:   { len: 0.029, proj: 0.0130, bridgeW: 0.0062, tipW: 0.0078, wingW: 0.0112, hump: -0.0012, upturn: 0.0042 },
    broad:    { len: 0.034, proj: 0.0145, bridgeW: 0.0086, tipW: 0.0108, wingW: 0.0158, hump: 0.0,     upturn: 0.0010 },
    hooked:   { len: 0.041, proj: 0.0205, bridgeW: 0.0068, tipW: 0.0082, wingW: 0.0124, hump: 0.0052,  upturn: -0.0038 },
    flat:     { len: 0.031, proj: 0.0105, bridgeW: 0.0086, tipW: 0.0102, wingW: 0.0152, hump: -0.0014, upturn: 0.0014 },
    long:     { len: 0.043, proj: 0.0168, bridgeW: 0.0060, tipW: 0.0074, wingW: 0.0110, hump: 0.0008,  upturn: -0.0008 }
  }[traits.noseStyle] || { len: 0.036, proj: 0.0155, bridgeW: 0.0068, tipW: 0.0082, wingW: 0.0120, hump: 0.0, upturn: 0.0015 };

  const baseZ = sampleFrontHeadZ(0, -0.008, traits, fp) - 0.003;
  g.position.set(0, 0.009, baseZ);

  // Sculpted 5-ring lofted nose wedge (top radix -> mid bridge -> tip -> nostril base -> septum)
  const rings = [
    // [y, zFront, halfWidth, zBack]
    [ 0.004,            0.0015,                   cfg.bridgeW * 0.90, -0.006],
    [-cfg.len * 0.36,   cfg.proj * 0.56 + cfg.hump, cfg.bridgeW * 0.86, -0.004],
    [-cfg.len * 0.78,   cfg.proj + cfg.upturn * 0.5, cfg.tipW,          -0.002],
    [-cfg.len * 0.96,   cfg.proj * 0.72,          cfg.wingW,          -0.004],
    [-cfg.len * 1.06,   0.002,                    cfg.wingW * 0.52,   -0.006]
  ];

  // Cross-section around nose front: left base -> left ridge -> center crest -> right ridge -> right base
  const profileU = [-1.0, -0.55, 0.0, 0.55, 1.0];
  const profileZ = [0.0, 0.74, 1.0, 0.74, 0.0];
  const positions = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const [ry, zF, hw, zB] = rings[r];
    for (let c = 0; c < profileU.length; c++) {
      const px = profileU[c] * hw;
      const pz = THREE.MathUtils.lerp(zB, zF, profileZ[c]);
      positions.push(px, ry, pz);
    }
  }
  const cols = profileU.length;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = (r + 1) * cols + c;
      const e = d + 1;
      indices.push(a, d, e, a, e, b);
    }
  }
  const noseGeo = new THREE.BufferGeometry();
  noseGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  noseGeo.setIndex(indices);
  noseGeo.computeVertexNormals();

  const noseMesh = new THREE.Mesh(noseGeo, skinMat);
  g.add(noseMesh);

  g.scale.setScalar(s);
  return g;
}

/**
 * Builds natural tapered 3D lips (radius tapers cleanly to zero at mouth corners —
 * eliminates the uncanny tubular "puppet lips" look!) seated flush on the face surface.
 */
function createTaperedLipGeometry(curve, maxRadius, radialSegs = 8, tubularSegs = 18, scaleY = 0.78, scaleZ = 0.62) {
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const indices = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const b = new THREE.Vector3();

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    curve.getPointAt(t, p);
    // Smooth anatomical taper: full across center, pinches naturally to corners at t=0 and t=1!
    const taper = Math.pow(Math.sin(t * Math.PI), 0.72);
    const r = Math.max(0.00035, maxRadius * taper);

    const N = frames.normals[i];
    const B = frames.binormals[i];
    for (let j = 0; j <= radialSegs; j++) {
      const v = (j / radialSegs) * Math.PI * 2;
      const cosV = Math.cos(v);
      const sinV = Math.sin(v);
      n.copy(N).multiplyScalar(cosV * r);
      b.copy(B).multiplyScalar(sinV * r);
      positions.push(
        p.x + n.x + b.x,
        p.y + (n.y + b.y) * scaleY,
        p.z + (n.z + b.z) * scaleZ
      );
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const c = (i + 1) * stride + j;
      // Right-handed Frenet frame (T, N, B): B x T = +N (outward front-facing!)
      indices.push(a, a + 1, c + 1, a, c + 1, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildMouthAssembly(traits) {
  const g = new THREE.Group();
  const fp = getFaceShapeParams(traits);

  // Subtle natural rose-terracotta lip tone harmonizing cleanly with any skin tone
  const lipColor = mixHex(traits.skinTone, '#8c3b36', traits.gender === 'feminine' ? 0.42 : 0.28);
  const lipMat = new THREE.MeshStandardMaterial({ color: lipColor, roughness: 0.66, metalness: 0.02 });
  const creaseMat = new THREE.MeshStandardMaterial({ color: shadeHex(lipColor, -0.45), roughness: 0.85 });

  const w = 0.022 * traits.mouthWidth;
  const full = traits.lipFullness;
  const yBase = -0.050 - (fp.chin - 1.0) * 0.005;

  const expr = {
    neutral: { leftY: 0.0,     rightY: 0.0,     open: 0.0004 },
    stern:   { leftY: -0.0020, rightY: -0.0020, open: 0.0002 },
    warm:    { leftY: 0.0034,  rightY: 0.0034,  open: 0.0005 },
    grim:    { leftY: -0.0036, rightY: -0.0036, open: 0.0002 },
    smirk:   { leftY: -0.0008, rightY: 0.0044,  open: 0.0004 }
  }[traits.expression] || { leftY: 0, rightY: 0, open: 0.0004 };

  // Sample exact face surface Z across mouth width so lips sit flush ON the face!
  const surfZ = (x, dy) => sampleFrontHeadZ(x, yBase + dy, traits, fp) + 0.0014;

  const makeLip = (isUpper) => {
    const midY = isUpper ? 0.0026 * full : -0.0034 * full;
    const pts = [
      new THREE.Vector3(-w, yBase + expr.leftY, surfZ(-w, expr.leftY) - 0.0012),
      new THREE.Vector3(-w * 0.44, yBase + midY * 1.05 + expr.leftY * 0.35, surfZ(-w * 0.44, midY) + 0.0008),
      new THREE.Vector3(0, yBase + midY * (isUpper ? 0.72 : 1.10), surfZ(0, midY) + 0.0018),
      new THREE.Vector3(w * 0.44, yBase + midY * 1.05 + expr.rightY * 0.35, surfZ(w * 0.44, midY) + 0.0008),
      new THREE.Vector3(w, yBase + expr.rightY, surfZ(w, expr.rightY) - 0.0012)
    ];
    const curve = new THREE.CatmullRomCurve3(pts);
    const maxR = (isUpper ? 0.0036 : 0.0043) * full;
    return new THREE.Mesh(createTaperedLipGeometry(curve, maxR, 8, 18, 0.80, 0.60), lipMat);
  };

  g.add(makeLip(true));
  g.add(makeLip(false));

  // Crisp subtle lip parting shadow line
  const linePts = [
    new THREE.Vector3(-w * 0.94, yBase + expr.leftY, surfZ(-w * 0.94, expr.leftY) - 0.0004),
    new THREE.Vector3(0, yBase - expr.open, surfZ(0, 0) + 0.0032),
    new THREE.Vector3(w * 0.94, yBase + expr.rightY, surfZ(w * 0.94, expr.rightY) - 0.0004)
  ];
  g.add(new THREE.Mesh(createTaperedLipGeometry(new THREE.CatmullRomCurve3(linePts), 0.0011, 5, 12, 0.8, 0.8), creaseMat));

  return g;
}

function buildEyebrowsAssembly(traits, hairMat) {
  const g = new THREE.Group();
  const fp = getFaceShapeParams(traits);

  const thick = traits.eyebrowThickness;
  const spacing = 0.0295 * traits.eyeSpacing * fp.width;
  const yBase = 0.0285;

  const exprTilt = {
    neutral: 0.0,
    stern: -0.10,
    warm: 0.07,
    grim: -0.15,
    smirk: -0.04
  }[traits.expression] || 0;

  const styleCfg = {
    natural: { r: 0.0035, arch: 0.0038, len: 0.027, bushy: false },
    thick:   { r: 0.0052, arch: 0.0030, len: 0.029, bushy: false },
    arched:  { r: 0.0028, arch: 0.0072, len: 0.027, bushy: false },
    bushy:   { r: 0.0058, arch: 0.0024, len: 0.030, bushy: true  },
    thin:    { r: 0.0020, arch: 0.0046, len: 0.026, bushy: false },
    scarred: { r: 0.0038, arch: 0.0034, len: 0.028, bushy: false, notched: true },
    flat:    { r: 0.0038, arch: 0.0005, len: 0.029, bushy: false }
  }[traits.eyebrowStyle] || { r: 0.0035, arch: 0.0038, len: 0.027, bushy: false };

  // Place brow control points directly ON exact brow-ridge surface Z!
  const browPt = (bx, by) => new THREE.Vector3(bx, by, sampleFrontHeadZ(bx, by, traits, fp) + 0.0022);

  for (const side of [-1, 1]) {
    const cx = side * spacing;
    const smirkExtra = traits.expression === 'smirk' && side > 0 ? 0.0028 : 0;
    const r = styleCfg.r * thick;
    const halfL = styleCfg.len * 0.5;
    const innerY = yBase + smirkExtra - 0.0012 - exprTilt * 0.006;
    const midY = yBase + smirkExtra + styleCfg.arch;
    const outerY = yBase + smirkExtra - 0.0014 + exprTilt * 0.006;

    const isNotchedLeft = styleCfg.notched && side < 0;
    if (isNotchedLeft) {
      const c1 = new THREE.CatmullRomCurve3([
        browPt(cx - side * halfL * 0.92, innerY),
        browPt(cx - side * halfL * 0.14, THREE.MathUtils.lerp(innerY, midY, 0.82))
      ]);
      const c2 = new THREE.CatmullRomCurve3([
        browPt(cx + side * halfL * 0.24, midY),
        browPt(cx + side * halfL * 0.96, outerY)
      ]);
      g.add(new THREE.Mesh(createTaperedLipGeometry(c1, r, 6, 8, 0.72, 0.55), hairMat));
      g.add(new THREE.Mesh(createTaperedLipGeometry(c2, r * 0.88, 6, 8, 0.72, 0.55), hairMat));
    } else {
      const c = new THREE.CatmullRomCurve3([
        browPt(cx - side * halfL * 0.94, innerY),
        browPt(cx + side * halfL * 0.08, midY),
        browPt(cx + side * halfL * 0.98, outerY)
      ]);
      g.add(new THREE.Mesh(createTaperedLipGeometry(c, r, 7, 14, 0.72, 0.55), hairMat));
      if (styleCfg.bushy) {
        const cTop = new THREE.CatmullRomCurve3([
          browPt(cx - side * halfL * 0.84, innerY + 0.0022),
          browPt(cx + side * halfL * 0.06, midY + 0.0024),
          browPt(cx + side * halfL * 0.84, outerY + 0.0014)
        ]);
        g.add(new THREE.Mesh(createTaperedLipGeometry(cTop, r * 0.74, 6, 12, 0.68, 0.52), hairMat));
      }
    }
  }
  return g;
}

function buildEarsAssembly(traits, skinMat) {
  const g = new THREE.Group();
  const fp = getFaceShapeParams(traits);
  const s = traits.earSize;
  const earX = 0.082 * fp.width;

  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(side * earX, -0.003, -0.010);
    ear.rotation.y = side * -0.22;
    ear.rotation.z = side * -0.10;

    const helix = new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), skinMat);
    helix.scale.set(0.40, 1.34, 0.84);
    ear.add(helix);

    const lobe = new THREE.Mesh(new THREE.SphereGeometry(0.0095, 8, 6), skinMat);
    lobe.position.set(side * -0.001, -0.016, 0.002);
    lobe.scale.set(0.55, 0.9, 0.82);
    ear.add(lobe);

    ear.scale.setScalar(s);
    g.add(ear);
  }
  return g;
}

/**
 * Builds a smooth, anatomical hairline scalp cap directly from evaluateHeadPoint().
 * Conforms seamlessly to the skull crown, sides (clearing ears cleanly), and nape,
 * while curving naturally above the forehead (ny >= hairlineY ~ 0.54 -> y >= 0.062m)
 * so NO hairstyle ever creates a "mask" band across the eyes or eyebrows!
 */
function createHairCapGeometry(traits, { thickness = 0.0075, hairlineY = 0.52, napeDrop = -0.34 } = {}) {
  const fp = getFaceShapeParams(traits);
  const segsU = 32;
  const segsV = 16;
  const positions = [];
  const indices = [];

  for (let iv = 0; iv <= segsV; iv++) {
    const tv = iv / segsV; // 0 = top crown pole, 1 = hairline/nape perimeter rim
    for (let iu = 0; iu <= segsU; iu++) {
      const tu = iu / segsU;
      const azimuth = tu * Math.PI * 2; // 0 = +Z front forehead, PI = -Z back nape
      const sinA = Math.sin(azimuth);
      const cosA = Math.cos(azimuth);

      // Smooth analytical hairline cutoff latitude nyCut(azimuth):
      // - Front forehead (cosA > 0): stays cleanly HIGH above brows & eyes (hairlineY ~ 0.52..0.56)
      // - Temples / above ears (cosA ~ 0): dips gently to ~0.18 above the ear
      // - Back nape (cosA < 0): drops cleanly down the back of the skull to napeDrop (~ -0.34)
      const frontWeight = THREE.MathUtils.smoothstep(cosA, -0.25, 0.45);
      const backWeight = THREE.MathUtils.smoothstep(-cosA, 0.15, 0.72);
      const sideArch = Math.exp(-Math.pow(cosA / 0.34, 2)) * 0.06; // subtle arch clearing tops of ears
      const widowPeak = Math.exp(-Math.pow(sinA / 0.25, 2)) * Math.max(0, cosA) * -0.04;
      const nyCut =
        THREE.MathUtils.lerp(0.16 + sideArch, hairlineY + widowPeak, frontWeight) * (1 - backWeight) +
        napeDrop * backWeight;

      // Map tv in [0, 1] from crown pole (ny = 1.0) down to exact hairline rim (ny = nyCut)
      const ny = THREE.MathUtils.lerp(1.0, nyCut, Math.pow(tv, 0.92));
      const horiz = Math.sqrt(Math.max(0.0, 1.0 - ny * ny));
      const nx = sinA * horiz;
      const nz = cosA * horiz;

      const pt = evaluateHeadPoint(nx, ny, nz, traits, fp);
      // Taper thickness softly to ~1.5mm right at the hairline rim for a clean, organic edge
      const rimFade = tv > 0.85 ? THREE.MathUtils.lerp(1.0, 0.22, (tv - 0.85) / 0.15) : 1.0;
      const radOut = thickness * rimFade;
      // Push outward along radial normal from head center
      const len = Math.hypot(pt.x, pt.y, pt.z) || 1;
      positions.push(
        pt.x + (pt.x / len) * radOut,
        pt.y + (pt.y / len) * radOut,
        pt.z + (pt.z / len) * radOut
      );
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
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds 18 distinct sculpted 3D hairstyles (all anchored cleanly in head space)
 * AND constructs articulated spring-physics pivot chains for hanging/flowing styles!
 */
function buildHairAssembly(traits, hairMat, hairAltMat, tieMat) {
  const g = new THREE.Group();
  const physicsChains = [];
  const rawStyle = traits.hairStyle;
  if (rawStyle === 'bald') return { group: g, physicsChains };

  // Smart hair-under-hat tucking: keeps hanging braids/ponytails/waves visible under the brim
  // while flattening tall crowns (afro/mohawk/high-ponytail/shag puffs) so zero hair pokes through hats!
  const tuckForHat = hatTucksHairCrown(traits.outfit?.hat);
  const style = (tuckForHat && rawStyle === 'ponytail_high') ? 'ponytail_low' : rawStyle;

  const fp = getFaceShapeParams(traits);
  const sx = fp.width;

  const clampCrownY = (y) => (tuckForHat && y > 0.068 ? 0.068 + (y - 0.068) * 0.22 : y);

  const addBlob = (x, y, z, rx, ry, rz, mat = hairMat, rotX = 0, rotY = 0, rotZ = 0, detail = 1, parent = g) => {
    if (tuckForHat && y > 0.064) return null;
    const geo = detail > 0 ? new THREE.SphereGeometry(1, 14, 10) : new THREE.IcosahedronGeometry(1, 1);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x * sx, clampCrownY(y), z);
    m.scale.set(rx * sx, tuckForHat && y > 0.04 ? ry * 0.65 : ry, rz);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  const addCap = (thickness = 0.0075, hairlineY = 0.52, napeDrop = -0.34, mat = hairMat) => {
    const geo = createHairCapGeometry(traits, {
      thickness: tuckForHat ? Math.min(thickness, 0.0045) : thickness,
      hairlineY,
      napeDrop
    });
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  const addLock = (pts, radius = 0.016, mat = hairMat, scaleX = 1.0, parent = g) => {
    const mapped = pts.map(([x, y, z]) => new THREE.Vector3(x * sx, clampCrownY(y), tuckForHat && y > 0.065 ? z * 0.88 : z));
    const curve = new THREE.CatmullRomCurve3(mapped);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, tuckForHat ? radius * 0.78 : radius, 7, false), mat);
    mesh.scale.x = scaleX;
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // Tall sculptural styles (afros, curly crop, mohawk) tuck cleanly into a close lower-brim cuff under hats
  if (tuckForHat && (style === 'afro_full' || style === 'afro_short' || style === 'curly_crop' || style === 'mohawk_crest')) {
    addCap(0.0055, 0.54, -0.38, hairMat);
    if (style !== 'mohawk_crest') {
      const nape = new THREE.Mesh(new THREE.SphereGeometry(0.088 * sx, 14, 10), hairMat);
      nape.scale.set(1.02, 0.58, 0.88);
      nape.position.set(0, 0.012, -0.044);
      g.add(nape);
    }
    return { group: g, physicsChains };
  }

  /**
   * Creates a damped spring-physics hair pivot (optionally chained to a parent pivot!)
   * Points are authored in head space and automatically converted to pivot-local space.
   */
  const addSpringPivot = (parent, rootPos, {
    tipLocal = new THREE.Vector3(0, -0.14, 0),
    stiffness = 44,
    damping = 7.8,
    minRotX = -0.55,
    maxRotX = 1.15,
    minRotZ = -0.65,
    maxRotZ = 0.65,
    placement = 'back',
    radius = 0.024,
    windWeight = 1.0,
    phase = 0,
    isChildLink = false
  } = {}) => {
    const pivot = new THREE.Group();
    pivot.position.set(rootPos[0], rootPos[1], rootPos[2]);
    parent.add(pivot);
    const node = {
      pivot,
      tipLocal: tipLocal.clone(),
      midLocal: tipLocal.clone().multiplyScalar(0.55),
      rotX: 0,
      rotZ: 0,
      velX: 0,
      velZ: 0,
      stiffness,
      damping,
      minRotX,
      maxRotX,
      minRotZ,
      maxRotZ,
      placement,
      radius,
      windWeight,
      phase,
      isChildLink
    };
    physicsChains.push(node);
    return pivot;
  };

  /**
   * Builds a 2-segment articulated spring-driven woven braid that swings naturally
   * and collides cleanly against the shoulders, chest, and back without ever clipping!
   */
  const addDynamicBraidChain = (startX, startY, startZ, endX, endY, endZ, segments, baseR, placement, phase = 0) => {
    const rootX = startX * sx;
    const midIdx = Math.floor(segments * 0.5);
    const tMid = midIdx / (segments - 1);
    const midX = THREE.MathUtils.lerp(startX, endX, tMid) * sx;
    const midY = THREE.MathUtils.lerp(startY, endY, tMid);
    const midZ = THREE.MathUtils.lerp(startZ, endZ, tMid) + Math.sin(tMid * Math.PI) * 0.012;

    const isBack = placement === 'back';
    const upperPivot = addSpringPivot(g, [rootX, startY, startZ], {
      tipLocal: new THREE.Vector3(midX - rootX, midY - startY, midZ - startZ),
      stiffness: isBack ? 42 : 48,
      damping: 7.4,
      minRotX: isBack ? 0.02 : -0.55,
      maxRotX: isBack ? 1.25 : 0.45,
      minRotZ: placement === 'front_left' ? -0.68 : (placement === 'front_right' ? -0.22 : -0.65),
      maxRotZ: placement === 'front_right' ? 0.68 : (placement === 'front_left' ? 0.22 : 0.65),
      placement,
      radius: baseR * 1.15,
      windWeight: 1.0,
      phase
    });

    const lowerPivot = addSpringPivot(upperPivot, [midX - rootX, midY - startY, midZ - startZ], {
      tipLocal: new THREE.Vector3(endX * sx - midX, endY - midY, endZ - midZ),
      stiffness: 34,
      damping: 6.4,
      minRotX: isBack ? -0.18 : -0.48,
      maxRotX: 0.95,
      minRotZ: -0.60,
      maxRotZ: 0.60,
      placement,
      radius: baseR * 0.95,
      windWeight: 1.35,
      phase: phase + 0.8,
      isChildLink: true
    });

    for (let i = 0; i < segments; i++) {
      const t = i / (segments - 1);
      const wx = THREE.MathUtils.lerp(startX, endX, t) * sx + (i % 2 === 0 ? -0.003 : 0.003);
      const wy = THREE.MathUtils.lerp(startY, endY, t);
      const wz = THREE.MathUtils.lerp(startZ, endZ, t) + Math.sin(t * Math.PI) * 0.012;
      const r = baseR * (1.0 - t * 0.34);
      const link = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), i % 2 === 0 ? hairMat : hairAltMat);
      if (i < midIdx) {
        link.position.set(wx - rootX, wy - startY, wz - startZ);
        upperPivot.add(link);
      } else {
        link.position.set(wx - midX, wy - midY, wz - midZ);
        lowerPivot.add(link);
      }
      link.scale.set(1.15, 0.86, 0.92);
      link.castShadow = true;
    }

    const tie = new THREE.Mesh(new THREE.TorusGeometry(baseR * 0.56, 0.0032, 6, 10), tieMat);
    tie.position.set(endX * sx - midX, endY + 0.014 - midY, endZ + 0.002 - midZ);
    tie.rotation.x = Math.PI * 0.5;
    lowerPivot.add(tie);
  };

  // Helper to attach a local-space Tube lock to a spring pivot given head-space control points
  const addPivotLock = (pivot, rootPos, headPts, radius, mat = hairMat, scaleX = 1.0) => {
    const localPts = headPts.map(([x, y, z]) => new THREE.Vector3(x * sx - rootPos[0], y - rootPos[1], z - rootPos[2]));
    const curve = new THREE.CatmullRomCurve3(localPts);
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, radius, 7, false), mat);
    mesh.scale.x = scaleX;
    mesh.castShadow = true;
    pivot.add(mesh);
    return mesh;
  };

  switch (style) {
    case 'buzz': {
      // Crisp close-cropped anatomical scalp buzz — zero eye/forehead mask!
      addCap(0.0045, 0.54, -0.36, hairMat);
      break;
    }

    case 'short_part': {
      addCap(0.0075, 0.52, -0.36, hairMat);
      // Swept side-parted wave high across forehead hairline
      addBlob(0.016, 0.100, 0.032, 0.068, 0.032, 0.062, hairAltMat, 0.12, 0.12, -0.22);
      addBlob(-0.046, 0.088, 0.020, 0.042, 0.028, 0.056, hairMat, 0.08, -0.15, 0.24);
      // Neat tapered back volume behind ears
      addBlob(0, 0.014, -0.068, 0.074, 0.068, 0.044, hairMat);
      break;
    }

    case 'slicked_back': {
      addCap(0.0072, 0.54, -0.38, hairMat);
      for (let k = -2; k <= 2; k++) {
        addLock([
          [k * 0.020, 0.090 - Math.abs(k) * 0.007, 0.062 - Math.abs(k) * 0.012],
          [k * 0.027, 0.122 - Math.abs(k) * 0.007, 0.002],
          [k * 0.026, 0.062, -0.092],
          [k * 0.021, -0.028, -0.094]
        ], 0.019, k % 2 === 0 ? hairMat : hairAltMat);
      }
      addBlob(0, 0.022, -0.068, 0.078, 0.066, 0.044, hairMat);
      break;
    }

    case 'messy_shag': {
      addCap(0.0085, 0.50, -0.38, hairMat);
      // Airy side-swept frontier bangs staying cleanly ABOVE the eyebrows!
      const bangs = [
        [[-0.050, 0.104, 0.040], [-0.026, 0.082, 0.078], [0.004, 0.068, 0.086]],
        [[-0.010, 0.114, 0.038], [0.020, 0.088, 0.078], [0.046, 0.068, 0.078]],
        [[0.026, 0.110, 0.034], [0.060, 0.084, 0.060], [0.078, 0.056, 0.046]]
      ];
      bangs.forEach((pts, idx) => addLock(pts, 0.015, idx === 1 ? hairAltMat : hairMat));
      for (const s of [-1, 1]) {
        const sRoot = [s * 0.074 * sx, 0.062, -0.016];
        const sPiv = addSpringPivot(g, sRoot, {
          tipLocal: new THREE.Vector3(s * 0.010, -0.14, -0.032),
          stiffness: 62,
          damping: 9.2,
          minRotX: -0.15,
          maxRotX: 0.72,
          minRotZ: s < 0 ? -0.45 : -0.10,
          maxRotZ: s > 0 ? 0.45 : 0.10,
          placement: s < 0 ? 'side_left' : 'side_right',
          radius: 0.024,
          windWeight: 0.75,
          phase: s * 0.9
        });
        addPivotLock(sPiv, sRoot, [[s * 0.070, 0.072, -0.006], [s * 0.088, 0.012, -0.026], [s * 0.082, -0.066, -0.044]], 0.021, hairMat);
        addPivotLock(sPiv, sRoot, [[s * 0.056, 0.068, -0.048], [s * 0.072, -0.008, -0.086], [s * 0.062, -0.082, -0.076]], 0.024, hairAltMat);
      }
      const nRoot = [0, 0.048, -0.088];
      const nPiv = addSpringPivot(g, nRoot, {
        tipLocal: new THREE.Vector3(0, -0.14, -0.012),
        stiffness: 56,
        damping: 8.8,
        minRotX: 0.02,
        maxRotX: 0.85,
        minRotZ: -0.42,
        maxRotZ: 0.42,
        placement: 'back',
        radius: 0.032,
        windWeight: 0.85,
        phase: 0.3
      });
      addPivotLock(nPiv, nRoot, [[0, 0.056, -0.084], [0, -0.012, -0.106], [0, -0.094, -0.094]], 0.033, hairMat, 1.42);
      break;
    }

    case 'curly_crop': {
      addCap(0.0075, 0.54, -0.36, hairMat);
      let cSeed = 109;
      const cRand = () => { cSeed = (cSeed * 1664525 + 1013904223) >>> 0; return cSeed / 4294967296; };
      for (let i = 0; i < 34; i++) {
        const theta = cRand() * Math.PI * 2;
        const phi = cRand() * Math.PI * 0.50;
        const r = 0.094 + cRand() * 0.015;
        const px = Math.sin(phi) * Math.sin(theta) * r;
        const py = Math.cos(phi) * r * 1.08 + 0.036;
        const pz = Math.sin(phi) * Math.cos(theta) * r * 1.02 - 0.018;
        if (pz > 0.042 && py < 0.082) continue;
        addBlob(px, py, pz, 0.024 + cRand() * 0.009, 0.024 + cRand() * 0.009, 0.024 + cRand() * 0.009, i % 3 === 0 ? hairAltMat : hairMat, 0, 0, 0, 0);
      }
      break;
    }

    case 'afro_short': {
      addCap(0.0070, 0.54, -0.34, hairMat);
      addBlob(0, 0.074, -0.036, 0.112, 0.102, 0.108, hairMat, 0, 0, 0, 0);
      addBlob(0, 0.086, -0.042, 0.106, 0.094, 0.104, hairAltMat, 0.2, 0.5, 0.1, 0);
      break;
    }

    case 'afro_full': {
      addCap(0.0070, 0.54, -0.34, hairMat);
      addBlob(0, 0.094, -0.048, 0.154, 0.136, 0.132, hairMat, 0, 0, 0, 0);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        const px = Math.sin(a) * 0.096;
        const pz = Math.cos(a) * 0.082 - 0.048;
        if (pz > 0.016) continue;
        addBlob(px, 0.086 + (i % 3) * 0.024, pz, 0.066, 0.064, 0.064, i % 2 === 0 ? hairMat : hairAltMat, 0, 0, 0, 0);
      }
      addBlob(0, 0.168, -0.042, 0.106, 0.064, 0.094, hairAltMat, 0, 0, 0, 0);
      break;
    }

    case 'shoulder_waves': {
      addCap(0.0085, 0.52, -0.38, hairMat);
      for (const s of [-1, 1]) {
        // Static crown sweep to temple/ear root
        addLock([[s * 0.020, 0.114, 0.032], [s * 0.084, 0.062, 0.034], [s * 0.094, 0.012, 0.014]], 0.022, hairAltMat);
        const sideRoot = [s * 0.092 * sx, 0.018, -0.024];
        const sidePiv = addSpringPivot(g, sideRoot, {
          tipLocal: new THREE.Vector3(s * 0.012, -0.175, -0.018),
          stiffness: 46,
          damping: 7.6,
          minRotX: -0.22,
          maxRotX: 0.98,
          minRotZ: s < 0 ? -0.58 : -0.12,
          maxRotZ: s > 0 ? 0.58 : 0.12,
          placement: s < 0 ? 'side_left' : 'side_right',
          radius: 0.028,
          windWeight: 1.05,
          phase: s * 0.7
        });
        addPivotLock(sidePiv, sideRoot, [[s * 0.094, 0.016, 0.012], [s * 0.106, -0.065, 0.010], [s * 0.098, -0.148, 0.002]], 0.023, hairAltMat);
        addPivotLock(sidePiv, sideRoot, [[s * 0.086, 0.022, -0.034], [s * 0.108, -0.055, -0.044], [s * 0.102, -0.158, -0.048]], 0.028, hairMat);
        addPivotLock(sidePiv, sideRoot, [[s * 0.064, 0.026, -0.078], [s * 0.074, -0.055, -0.100], [s * 0.070, -0.168, -0.092]], 0.030, hairMat);
      }
      const bRoot = [0, 0.032, -0.094];
      const bPiv = addSpringPivot(g, bRoot, {
        tipLocal: new THREE.Vector3(0, -0.20, -0.015),
        stiffness: 42,
        damping: 7.2,
        minRotX: 0.03,
        maxRotX: 1.15,
        minRotZ: -0.50,
        maxRotZ: 0.50,
        placement: 'back',
        radius: 0.036,
        windWeight: 1.15,
        phase: 0.2
      });
      addPivotLock(bPiv, bRoot, [[0, 0.044, -0.088], [0, -0.055, -0.116], [0, -0.176, -0.104]], 0.042, hairAltMat, 1.35);
      break;
    }

    case 'long_straight': {
      addCap(0.0082, 0.52, -0.38, hairMat);
      for (const s of [-1, 1]) {
        addLock([[s * 0.018, 0.114, 0.030], [s * 0.084, 0.052, 0.028], [s * 0.094, 0.002, 0.008]], 0.022, hairAltMat);
        const sRoot = [s * 0.094 * sx, 0.008, -0.018];
        const sPiv = addSpringPivot(g, sRoot, {
          tipLocal: new THREE.Vector3(s * 0.008, -0.265, -0.015),
          stiffness: 38,
          damping: 7.0,
          minRotX: -0.22,
          maxRotX: 1.08,
          minRotZ: s < 0 ? -0.62 : -0.12,
          maxRotZ: s > 0 ? 0.62 : 0.12,
          placement: s < 0 ? 'side_left' : 'side_right',
          radius: 0.028,
          windWeight: 1.15,
          phase: s * 0.8
        });
        addPivotLock(sPiv, sRoot, [[s * 0.094, 0.010, 0.010], [s * 0.102, -0.115, 0.008], [s * 0.096, -0.255, 0.002]], 0.022, hairAltMat);
        addPivotLock(sPiv, sRoot, [[s * 0.080, 0.012, -0.048], [s * 0.094, -0.115, -0.068], [s * 0.086, -0.285, -0.076]], 0.030, hairMat);
      }
      // 2-segment flowing long back sheet!
      const bRoot = [0, 0.028, -0.094];
      const bUpper = addSpringPivot(g, bRoot, {
        tipLocal: new THREE.Vector3(0, -0.165, -0.018),
        stiffness: 40,
        damping: 7.2,
        minRotX: 0.03,
        maxRotX: 1.18,
        minRotZ: -0.45,
        maxRotZ: 0.45,
        placement: 'back',
        radius: 0.040,
        windWeight: 1.1,
        phase: 0.1
      });
      addPivotLock(bUpper, bRoot, [[0, 0.042, -0.088], [0, -0.055, -0.112], [0, -0.145, -0.114]], 0.048, hairMat, 1.48);

      const bMidRoot = [0, -0.135, -0.112];
      const bLower = addSpringPivot(bUpper, [0, bMidRoot[1] - bRoot[1], bMidRoot[2] - bRoot[2]], {
        tipLocal: new THREE.Vector3(0, -0.175, 0.004),
        stiffness: 30,
        damping: 6.2,
        minRotX: -0.12,
        maxRotX: 0.92,
        minRotZ: -0.52,
        maxRotZ: 0.52,
        placement: 'back',
        radius: 0.036,
        windWeight: 1.4,
        phase: 0.9,
        isChildLink: true
      });
      addPivotLock(bLower, bMidRoot, [[0, -0.130, -0.112], [0, -0.220, -0.112], [0, -0.312, -0.108]], 0.044, hairMat, 1.45);
      break;
    }

    case 'ponytail_low': {
      addCap(0.0075, 0.54, -0.38, hairMat);
      addBlob(0, 0.002, -0.078, 0.074, 0.072, 0.042, hairMat);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 8, 14), tieMat);
      tie.position.set(0, -0.042, -0.106);
      tie.rotation.x = 0.45;
      g.add(tie);

      const pRoot = [0, -0.042, -0.108];
      const pUpper = addSpringPivot(g, pRoot, {
        tipLocal: new THREE.Vector3(0, -0.130, -0.036),
        stiffness: 42,
        damping: 6.8,
        minRotX: 0.04,
        maxRotX: 1.32,
        minRotZ: -0.68,
        maxRotZ: 0.68,
        placement: 'back',
        radius: 0.028,
        windWeight: 1.25,
        phase: 0.0
      });
      addPivotLock(pUpper, pRoot, [[0, -0.042, -0.108], [0, -0.105, -0.138], [0, -0.175, -0.145]], 0.027, hairAltMat, 0.92);
      addPivotLock(pUpper, pRoot, [[-0.014, -0.046, -0.112], [-0.020, -0.115, -0.144], [-0.018, -0.172, -0.146]], 0.017, hairMat);
      addPivotLock(pUpper, pRoot, [[0.014, -0.046, -0.112], [0.020, -0.115, -0.144], [0.018, -0.172, -0.146]], 0.017, hairMat);

      const pMid = [0, -0.170, -0.144];
      const pLower = addSpringPivot(pUpper, [0, pMid[1] - pRoot[1], pMid[2] - pRoot[2]], {
        tipLocal: new THREE.Vector3(0, -0.130, 0.018),
        stiffness: 32,
        damping: 5.8,
        minRotX: -0.22,
        maxRotX: 1.05,
        minRotZ: -0.65,
        maxRotZ: 0.65,
        placement: 'back',
        radius: 0.022,
        windWeight: 1.55,
        phase: 0.85,
        isChildLink: true
      });
      addPivotLock(pLower, pMid, [[0, -0.168, -0.144], [0, -0.235, -0.140], [0, -0.298, -0.125]], 0.023, hairAltMat, 0.90);
      addPivotLock(pLower, pMid, [[-0.016, -0.168, -0.144], [-0.014, -0.230, -0.138], [-0.008, -0.275, -0.128]], 0.014, hairMat);
      addPivotLock(pLower, pMid, [[0.016, -0.168, -0.144], [0.014, -0.230, -0.138], [0.008, -0.275, -0.128]], 0.014, hairMat);
      break;
    }

    case 'ponytail_high': {
      addCap(0.0075, 0.54, -0.38, hairMat);
      const tie = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.007, 8, 14), tieMat);
      tie.position.set(0, 0.088, -0.095);
      tie.rotation.x = -0.65;
      g.add(tie);

      const pRoot = [0, 0.088, -0.096];
      const pUpper = addSpringPivot(g, pRoot, {
        tipLocal: new THREE.Vector3(0, -0.075, -0.078),
        stiffness: 40,
        damping: 6.4,
        minRotX: -0.08,
        maxRotX: 1.35,
        minRotZ: -0.72,
        maxRotZ: 0.72,
        placement: 'back',
        radius: 0.028,
        windWeight: 1.35,
        phase: 0.1
      });
      addPivotLock(pUpper, pRoot, [[0, 0.088, -0.096], [0, 0.115, -0.148], [0, 0.018, -0.175]], 0.028, hairAltMat, 0.95);
      addPivotLock(pUpper, pRoot, [[0, 0.085, -0.100], [0.020, 0.068, -0.160], [0.018, 0.012, -0.172]], 0.017, hairMat);
      addPivotLock(pUpper, pRoot, [[0, 0.085, -0.100], [-0.020, 0.068, -0.160], [-0.018, 0.012, -0.172]], 0.017, hairMat);

      const pMid = [0, 0.018, -0.174];
      const pLower = addSpringPivot(pUpper, [0, pMid[1] - pRoot[1], pMid[2] - pRoot[2]], {
        tipLocal: new THREE.Vector3(0, -0.155, 0.020),
        stiffness: 30,
        damping: 5.5,
        minRotX: -0.25,
        maxRotX: 1.05,
        minRotZ: -0.68,
        maxRotZ: 0.68,
        placement: 'back',
        radius: 0.022,
        windWeight: 1.65,
        phase: 0.9,
        isChildLink: true
      });
      addPivotLock(pLower, pMid, [[0, 0.022, -0.174], [0, -0.055, -0.168], [0, -0.138, -0.152]], 0.024, hairAltMat, 0.92);
      addPivotLock(pLower, pMid, [[0.018, 0.015, -0.170], [0.016, -0.048, -0.162], [0.012, -0.110, -0.150]], 0.014, hairMat);
      addPivotLock(pLower, pMid, [[-0.018, 0.015, -0.170], [-0.016, -0.048, -0.162], [-0.012, -0.110, -0.150]], 0.014, hairMat);
      break;
    }

    case 'frontier_bun': {
      addCap(0.0075, 0.54, -0.38, hairMat);
      for (const s of [-1, 1]) {
        addLock([
          [s * 0.012, 0.116, 0.036],
          [s * 0.072, 0.072, 0.022],
          [s * 0.082, 0.016, -0.048],
          [0, 0.008, -0.108]
        ], 0.021, hairAltMat);
      }
      addBlob(0, 0.008, -0.118, 0.054, 0.050, 0.046, hairMat);
      const bunRing = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.013, 8, 16), hairAltMat);
      bunRing.position.set(0, 0.008, -0.112);
      g.add(bunRing);
      break;
    }

    case 'twin_braids': {
      addCap(0.0075, 0.52, -0.38, hairMat);
      // Sleek center-parted waves sweeping smoothly along temples behind ears into physics twin braids!
      for (const s of [-1, 1]) {
        addLock([
          [s * 0.016, 0.102, 0.022],
          [s * 0.072, 0.064, 0.014],
          [s * 0.086, -0.006, -0.024]
        ], 0.018, hairAltMat);
        addDynamicBraidChain(
          s * 0.088, -0.008, -0.026,
          s * 0.102, -0.275, 0.052,
          11, 0.020,
          s < 0 ? 'front_left' : 'front_right',
          s * 0.7
        );
      }
      break;
    }

    case 'single_braid': {
      addCap(0.0075, 0.54, -0.38, hairMat);
      addBlob(0, 0.008, -0.082, 0.072, 0.068, 0.040, hairMat);
      addDynamicBraidChain(0, -0.032, -0.106, 0, -0.345, -0.122, 13, 0.025, 'back', 0.2);
      break;
    }

    case 'mohawk_crest': {
      for (let i = 0; i < 8; i++) {
        const t = i / 7;
        const ang = THREE.MathUtils.lerp(-0.45, 1.95, t);
        const y = Math.cos(ang) * 0.125 + 0.020;
        const z = -Math.sin(ang) * 0.115 + 0.025;
        addBlob(0, y, z, 0.022, 0.044 - t * 0.012, 0.032, i % 2 === 0 ? hairMat : hairAltMat, -ang * 0.65, 0, 0);
      }
      break;
    }

    case 'locs_shoulder': {
      addCap(0.0078, 0.54, -0.36, hairMat);
      const locCount = 14;
      for (let i = 0; i < locCount; i++) {
        const ang = (i / locCount) * Math.PI * 2;
        const sx0 = Math.sin(ang);
        const sz0 = Math.cos(ang);
        if (sz0 > 0.68) continue;
        const len = sz0 > 0 ? 0.19 : 0.25;
        // Static crown attachment down to temple/nape root
        addLock([
          [sx0 * 0.045, 0.112, sz0 * 0.048 - 0.006],
          [sx0 * 0.100, 0.042, sz0 * 0.100 - 0.008]
        ], 0.0145, i % 2 === 0 ? hairMat : hairAltMat);

        const lRoot = [sx0 * 0.102 * sx, 0.040, sz0 * 0.102 - 0.008];
        const placement = sz0 < -0.25 ? 'back' : (sx0 < 0 ? 'side_left' : 'side_right');
        const lPiv = addSpringPivot(g, lRoot, {
          tipLocal: new THREE.Vector3(sx0 * 0.006, -len - 0.03, sz0 * 0.004 - 0.010),
          stiffness: 40 + (i % 4) * 5,
          damping: 7.0,
          minRotX: placement === 'back' ? 0.02 : -0.22,
          maxRotX: 1.05,
          minRotZ: placement === 'side_left' ? -0.58 : -0.45,
          maxRotZ: placement === 'side_right' ? 0.58 : 0.45,
          placement,
          radius: 0.018,
          windWeight: 1.05 + (i % 3) * 0.18,
          phase: i * 0.65
        });
        addPivotLock(lPiv, lRoot, [
          [sx0 * 0.102, 0.040, sz0 * 0.102 - 0.008],
          [sx0 * 0.112, -len * 0.48, sz0 * 0.106 - 0.012],
          [sx0 * 0.104, -len, sz0 * 0.098 - 0.016]
        ], 0.0145, i % 2 === 0 ? hairMat : hairAltMat);
      }
      break;
    }

    case 'receding_side': {
      for (const s of [-1, 1]) {
        addBlob(s * 0.084, 0.036, -0.018, 0.028, 0.054, 0.068, hairMat);
        addBlob(s * 0.072, 0.006, -0.062, 0.034, 0.048, 0.046, hairAltMat);
      }
      addBlob(0, 0.020, -0.074, 0.082, 0.066, 0.046, hairMat);
      addBlob(0, -0.024, -0.082, 0.074, 0.036, 0.038, hairAltMat);
      break;
    }
  }

  return { group: g, physicsChains };
}

/**
 * Builds 14 distinct sculpted 1865 facial hair styles that conform directly
 * to the exact sculpted face & jawline surface via sampleFrontHeadZ() —
 * guarantees EVERY beard and mustache renders cleanly ON TOP of the face!
 */
function buildBeardAssembly(traits, beardMat, beardAltMat) {
  const g = new THREE.Group();
  const physicsChains = [];
  const style = traits.beardStyle;
  if (style === 'none' || style === 'stubble') return { group: g, physicsChains };

  const fp = getFaceShapeParams(traits);
  const jw = fp.jaw * fp.width;
  const chinOff = (fp.chin - 1.0) * 0.014;

  // Compute exact outer face surface point at (x, y) pushed slightly outward along +Z
  const facePt = (xRaw, yRaw, zLift = 0.004) => {
    const x = xRaw * jw;
    const y = yRaw - chinOff * (yRaw < -0.06 ? 1.0 : 0.3);
    const surfZ = sampleFrontHeadZ(x, y, traits, fp);
    return new THREE.Vector3(x, y, surfZ + zLift);
  };

  // Side-cheek / jawline surface point evaluated along true jaw silhouette (azimuthal)
  const jawSidePt = (side, angleFromFront, yRaw, radOut = 0.006) => {
    const y = yRaw - chinOff * (yRaw < -0.06 ? 1.0 : 0.3);
    const ny = THREE.MathUtils.clamp(y / 0.114, -0.94, 0.25);
    const horiz = Math.sqrt(Math.max(0.02, 1.0 - ny * ny));
    const nx = side * Math.sin(angleFromFront) * horiz;
    const nz = Math.cos(angleFromFront) * horiz;
    const pt = evaluateHeadPoint(nx, ny, nz, traits, fp);
    const len = Math.hypot(pt.x, pt.z) || 1;
    return new THREE.Vector3(pt.x + (pt.x / len) * radOut, pt.y, pt.z + (pt.z / len) * radOut);
  };

  const addSurfaceTube = (vecPts, r, mat = beardMat, tapered = false) => {
    const curve = new THREE.CatmullRomCurve3(vecPts);
    const geo = tapered
      ? createTaperedLipGeometry(curve, r, 7, 16, 1.0, 0.85)
      : new THREE.TubeGeometry(curve, 14, r, 7, false);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    g.add(m);
    return m;
  };

  const addChunkOnSurface = (xRaw, yRaw, zLift, rx, ry, rz, mat = beardMat, rotZ = 0) => {
    const p = facePt(xRaw, yRaw, zLift);
    const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), mat);
    m.position.copy(p);
    m.scale.set(rx * jw, ry, rz);
    m.rotation.z = rotZ;
    m.castShadow = true;
    g.add(m);
    return m;
  };

  const addMustache = (variant) => {
    if (variant === 'handlebar') {
      for (const s of [-1, 1]) {
        const p0 = facePt(0, -0.036, 0.0055);
        const p1 = facePt(s * 0.018, -0.038, 0.0065);
        const p2 = facePt(s * 0.036, -0.044, 0.0075);
        const p3 = facePt(s * 0.048, -0.038, 0.0095);
        const p4 = facePt(s * 0.046, -0.030, 0.0105);
        addSurfaceTube([p0, p1, p2, p3, p4], 0.0064, beardMat, true);
      }
    } else if (variant === 'walrus') {
      addChunkOnSurface(0, -0.041, 0.004, 0.036, 0.015, 0.017, beardMat);
      for (const s of [-1, 1]) {
        addChunkOnSurface(s * 0.024, -0.048, 0.003, 0.018, 0.015, 0.016, beardAltMat, s * -0.30);
      }
    } else if (variant === 'horseshoe') {
      for (const s of [-1, 1]) {
        addSurfaceTube([
          facePt(0, -0.035, 0.0055),
          facePt(s * 0.022, -0.038, 0.0065),
          facePt(s * 0.032, -0.058, 0.0065),
          facePt(s * 0.034, -0.084, 0.0055)
        ], 0.0072, beardMat, false);
      }
    } else if (variant === 'pencil') {
      for (const s of [-1, 1]) {
        addSurfaceTube([
          facePt(s * 0.002, -0.037, 0.0045),
          facePt(s * 0.016, -0.039, 0.0048),
          facePt(s * 0.029, -0.044, 0.0045)
        ], 0.0034, beardMat, true);
      }
    } else {
      // Standard neat mustache
      for (const s of [-1, 1]) {
        addSurfaceTube([
          facePt(0, -0.036, 0.0052),
          facePt(s * 0.017, -0.039, 0.0058),
          facePt(s * 0.030, -0.046, 0.0055)
        ], 0.0058, beardAltMat, true);
      }
    }
  };

  const addJawWrap = (thickness = 0.017, dropY = -0.098, fullness = 1.0) => {
    const chinP = facePt(0, dropY, 0.003);
    const chinMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), beardMat);
    chinMesh.position.set(0, chinP.y, chinP.z - 0.004);
    chinMesh.scale.set(0.045 * jw * fullness, 0.036 * fullness, 0.038 * fullness);
    chinMesh.castShadow = true;
    g.add(chinMesh);

    for (const s of [-1, 1]) {
      addSurfaceTube([
        jawSidePt(s, 1.24, -0.006, 0.004),
        jawSidePt(s, 1.08, -0.048, 0.006),
        jawSidePt(s, 0.68, -0.084, 0.007),
        new THREE.Vector3(0, chinP.y - 0.002, chinP.z + 0.004)
      ], thickness, beardMat, false);
    }
  };

  switch (style) {
    case 'handlebar':
      addMustache('handlebar');
      break;
    case 'walrus':
      addMustache('walrus');
      break;
    case 'horseshoe':
      addMustache('horseshoe');
      break;
    case 'pencil':
      addMustache('pencil');
      break;
    case 'goatee':
      addMustache('standard');
      addChunkOnSurface(0, -0.088, 0.004, 0.025, 0.024, 0.022, beardMat);
      for (const s of [-1, 1]) {
        addSurfaceTube([
          facePt(s * 0.025, -0.045, 0.0055),
          facePt(s * 0.024, -0.066, 0.0062),
          facePt(s * 0.018, -0.086, 0.0055)
        ], 0.0062, beardMat, false);
      }
      break;
    case 'van_dyke':
      addMustache('handlebar');
      addChunkOnSurface(0, -0.080, 0.004, 0.019, 0.022, 0.019, beardMat);
      addChunkOnSurface(0, -0.104, 0.002, 0.013, 0.024, 0.015, beardAltMat);
      break;
    case 'mutton_chops':
      for (const s of [-1, 1]) {
        addSurfaceTube([
          jawSidePt(s, 1.26, 0.006, 0.005),
          jawSidePt(s, 1.12, -0.042, 0.007),
          jawSidePt(s, 0.80, -0.072, 0.008)
        ], 0.018, beardMat, false);
        const cheekP = jawSidePt(s, 0.88, -0.062, 0.006);
        const fluff = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), beardAltMat);
        fluff.position.copy(cheekP);
        fluff.scale.set(0.022 * jw, 0.026, 0.024);
        fluff.castShadow = true;
        g.add(fluff);
      }
      break;
    case 'friendly_chops':
      addMustache('walrus');
      for (const s of [-1, 1]) {
        addSurfaceTube([
          jawSidePt(s, 1.26, 0.006, 0.005),
          jawSidePt(s, 1.10, -0.042, 0.007),
          facePt(s * 0.036, -0.050, 0.006)
        ], 0.018, beardMat, false);
      }
      break;
    case 'short_boxed':
      addMustache('standard');
      addJawWrap(0.015, -0.094, 0.92);
      break;
    case 'full_beard':
      addMustache('walrus');
      addJawWrap(0.022, -0.112, 1.15);
      addChunkOnSurface(0, -0.126, 0.004, 0.048, 0.040, 0.040, beardAltMat);
      break;
    case 'long_prospector': {
      addMustache('walrus');
      addJawWrap(0.021, -0.116, 1.10);
      const bRootP = facePt(0, -0.120, 0.004);
      const bRootY = bRootP.y;
      const bRootZ = bRootP.z;
      const beardPivot = new THREE.Group();
      beardPivot.position.set(0, bRootY, bRootZ);
      g.add(beardPivot);

      const addBeardChunk = (x, dy, dz, rx, ry, rz, mat, rotZ = 0) => {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), mat);
        m.position.set(x * jw, dy, dz);
        m.scale.set(rx * jw, ry, rz);
        m.rotation.z = rotZ;
        m.castShadow = true;
        beardPivot.add(m);
      };
      addBeardChunk(0, -0.034,  0.000, 0.050, 0.064, 0.042, beardMat);
      addBeardChunk(0, -0.092, -0.004, 0.040, 0.058, 0.035, beardAltMat);
      addBeardChunk(0, -0.144, -0.008, 0.026, 0.042, 0.025, beardMat);
      for (const s of [-1, 1]) {
        addBeardChunk(s * 0.026, -0.048, -0.006, 0.022, 0.050, 0.027, beardAltMat, s * 0.08);
      }

      physicsChains.push({
        pivot: beardPivot,
        tipLocal: new THREE.Vector3(0, -0.15, -0.004),
        midLocal: new THREE.Vector3(0, -0.08, 0.0),
        rotX: 0,
        rotZ: 0,
        velX: 0,
        velZ: 0,
        stiffness: 52,
        damping: 8.6,
        minRotX: -0.68,
        maxRotX: -0.02,
        minRotZ: -0.42,
        maxRotZ: 0.42,
        placement: 'beard',
        radius: 0.036,
        windWeight: 0.65,
        phase: 0.4,
        isChildLink: false
      });
      break;
    }
    case 'chin_curtain':
      addJawWrap(0.018, -0.104, 1.02);
      break;
  }

  return { group: g, physicsChains };
}

// ============================================================================
// Modular CharacterRig Class
// ============================================================================

export class CharacterRig {
  constructor(initialTraits = {}) {
    this.traits = sanitizeCharacterTraits(initialTraits);
    this.group = new THREE.Group();
    this.group.name = 'CharacterRig';

    // Dynamic clothing fabric textures (rebuilt cleanly whenever outfit fabrics/colors change)
    this._shirtTex = null;
    this._pantsTex = null;
    this._coatTex = null;
    this._ponchoTex = null;
    this._fleeceTex = createClothingTexture('fleece', '#e4dac5', '#cfc1a6', { repeatX: 2, repeatY: 2 });
    this._furTex = createClothingTexture('fleece', '#634832', '#3a281a', { repeatX: 2, repeatY: 2 });
    this._strawTex = createClothingTexture('woven', '#dfc586', '#bfa05e', { repeatX: 4, repeatY: 4 });
    this._woollyTex = null;

    const o = this.traits.outfit;

    // Persistent materials (warm painterly matte skin roughness -> avoids plastic doll shine!)
    this.mats = {
      skin: new THREE.MeshStandardMaterial({ color: this.traits.skinTone, roughness: 0.80, metalness: 0.01 }),
      face: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.01 }),
      hair: new THREE.MeshStandardMaterial({ color: this.traits.hairColor, roughness: 0.78, metalness: 0.04 }),
      hairAlt: new THREE.MeshStandardMaterial({ color: shadeHex(this.traits.hairColor, 0.12), roughness: 0.76, metalness: 0.04 }),
      beard: new THREE.MeshStandardMaterial({ color: this.traits.hairColor, roughness: 0.82, metalness: 0.03 }),
      beardAlt: new THREE.MeshStandardMaterial({ color: shadeHex(this.traits.hairColor, 0.10), roughness: 0.80, metalness: 0.03 }),
      lash: new THREE.MeshStandardMaterial({ color: 0x1b1512, roughness: 0.85 }),
      tie: new THREE.MeshStandardMaterial({ color: 0x6f4328, roughness: 0.82 }),

      // Dynamic Modular Clothing Materials
      shirt: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02 }),
      shirtDouble: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.02, side: THREE.DoubleSide }),
      shirtTrim: new THREE.MeshStandardMaterial({ color: o.shirtTrimColor, roughness: 0.86 }),
      whiteTrim: new THREE.MeshStandardMaterial({ color: 0xf1e8d6, roughness: 0.84 }),
      button: new THREE.MeshStandardMaterial({ color: 0x453526, roughness: 0.55 }),

      vest: new THREE.MeshStandardMaterial({ color: o.vestColor, roughness: 0.84, metalness: 0.03, side: THREE.DoubleSide }),
      vestTrim: new THREE.MeshStandardMaterial({ color: shadeHex(o.vestColor, -0.22), roughness: 0.78, metalness: 0.04 }),

      coat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.03 }),
      coatDouble: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.03, side: THREE.DoubleSide }),
      coatTrim: new THREE.MeshStandardMaterial({ color: shadeHex(o.coatColor, -0.22), roughness: 0.84 }),
      poncho: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.01, side: THREE.DoubleSide }),

      hat: new THREE.MeshStandardMaterial({ color: o.hatColor, roughness: 0.86, metalness: 0.02, side: THREE.DoubleSide }),
      hatBand: new THREE.MeshStandardMaterial({ color: shadeHex(o.hatColor, -0.34), roughness: 0.74, metalness: 0.04 }),
      accent: new THREE.MeshStandardMaterial({ color: o.accentColor, roughness: 0.82, metalness: 0.02, side: THREE.DoubleSide }),

      glove: new THREE.MeshStandardMaterial({ color: o.gloveColor, roughness: 0.66, metalness: 0.06 }),
      pants: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.02 }),
      pantsDouble: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.90, metalness: 0.02, side: THREE.DoubleSide }),
      chapsDouble: new THREE.MeshStandardMaterial({ color: o.chapsColor, roughness: 0.68, metalness: 0.05, side: THREE.DoubleSide }),
      woolly: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.01 }),

      belt: new THREE.MeshStandardMaterial({ color: o.beltColor, roughness: 0.68, metalness: 0.06 }),
      buckle: new THREE.MeshStandardMaterial({ color: o.buckleColor, roughness: 0.34, metalness: 0.68 }),
      gunmetal: new THREE.MeshStandardMaterial({ color: 0x3b3d42, roughness: 0.42, metalness: 0.72 }),
      boot: new THREE.MeshStandardMaterial({ color: o.bootColor, roughness: 0.62, metalness: 0.05 }),
      sole: new THREE.MeshStandardMaterial({ color: 0x1c1410, roughness: 0.85 }),

      fleece: new THREE.MeshStandardMaterial({ map: this._fleeceTex, color: 0xffffff, roughness: 0.94, metalness: 0.01, side: THREE.DoubleSide }),
      fur: new THREE.MeshStandardMaterial({ map: this._furTex, color: o.hatColor, roughness: 0.92, metalness: 0.01 }),
      straw: new THREE.MeshStandardMaterial({ map: this._strawTex, color: 0xffffff, roughness: 0.88, metalness: 0.01, side: THREE.DoubleSide }),
      clearGlass: new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.34, side: THREE.DoubleSide }),
      tintedGlass: new THREE.MeshStandardMaterial({ color: 0x3b2612, roughness: 0.14, metalness: 0.20, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
    };

    // Dynamic texture handles for clean GPU disposal on rebuild
    this._faceTex = null;
    this._leftEyeTex = null;
    this._rightEyeTex = null;

    // Articulated skeletal hierarchy
    this.joints = {};
    this.parts = {};
    this._upperLidPivots = [];
    this._eyeballMeshes = [];

    // Hair, Long Beard & Horse-Safe Cloth Panel Physics + Body Collision Proxy Spheres
    this._hairPhysics = [];
    this._beardPhysics = [];
    this._clothPanels = [];
    this._bodyCollisionSpheres = [];
    this._hpScratchA = new THREE.Vector3();
    this._hpScratchB = new THREE.Vector3();
    this._hpInvMat = new THREE.Matrix4();

    // Multi-Zone Anatomical Hitboxes (Fatal Head/Neck, Critical Chest, Severe Gut, Non-Fatal Limbs)
    this.hitboxes = new HitboxController('player');

    // Animation state
    this._animTime = 0;
    this._walkCycle = 0;
    this._blinkTimer = 2.4;
    this._blinkProgress = -1;
    this._eyeHeight = 1.66;
    this._pelvisBaseY = 0.91;
    this._firstPersonHidden = false;
    this._actionState = null; // { id, progress, elapsed, duration, weight, upperBodyOnly, horseHeightScale, panPhase }
    this._eyeFlipQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);

    this._buildSkeleton();
    this._rebuildAll();
  }

  _buildSkeleton() {
    this.bodyRoot = new THREE.Group();
    this.group.add(this.bodyRoot);

    this.joints.pelvis = new THREE.Group();
    this.bodyRoot.add(this.joints.pelvis);

    this.joints.spine = new THREE.Group();
    this.joints.pelvis.add(this.joints.spine);

    this.joints.chest = new THREE.Group();
    this.joints.spine.add(this.joints.chest);

    this.joints.neck = new THREE.Group();
    this.joints.chest.add(this.joints.neck);

    this.joints.head = new THREE.Group();
    this.joints.neck.add(this.joints.head);

    // Arms
    this.joints.leftShoulder = new THREE.Group();
    this.joints.rightShoulder = new THREE.Group();
    this.joints.chest.add(this.joints.leftShoulder, this.joints.rightShoulder);

    this.joints.leftElbow = new THREE.Group();
    this.joints.rightElbow = new THREE.Group();
    this.joints.leftShoulder.add(this.joints.leftElbow);
    this.joints.rightShoulder.add(this.joints.rightElbow);

    // Legs
    this.joints.leftHip = new THREE.Group();
    this.joints.rightHip = new THREE.Group();
    this.joints.pelvis.add(this.joints.leftHip, this.joints.rightHip);

    this.joints.leftKnee = new THREE.Group();
    this.joints.rightKnee = new THREE.Group();
    this.joints.leftHip.add(this.joints.leftKnee);
    this.joints.rightHip.add(this.joints.rightKnee);

    // Reusable containers for replaceable anatomical & clothing sub-meshes
    this.parts.pelvisMeshGroup = new THREE.Group();
    this.parts.coatTailGroup = new THREE.Group();
    this.joints.pelvis.add(this.parts.pelvisMeshGroup, this.parts.coatTailGroup);

    this.parts.torsoMeshGroup = new THREE.Group();
    this.parts.neckwearGroup = new THREE.Group();
    this.parts.vestGroup = new THREE.Group();
    this.parts.coatGroup = new THREE.Group();
    this.joints.chest.add(
      this.parts.torsoMeshGroup,
      this.parts.neckwearGroup,
      this.parts.vestGroup,
      this.parts.coatGroup
    );

    this.parts.neckMeshGroup = new THREE.Group();
    this.joints.neck.add(this.parts.neckMeshGroup);

    this.parts.headBaseGroup = new THREE.Group();
    this.parts.eyesGroup = new THREE.Group();
    this.parts.noseGroup = new THREE.Group();
    this.parts.mouthGroup = new THREE.Group();
    this.parts.browsGroup = new THREE.Group();
    this.parts.earsGroup = new THREE.Group();
    this.parts.hairGroup = new THREE.Group();
    this.parts.beardGroup = new THREE.Group();
    this.parts.hatGroup = new THREE.Group();
    this.parts.eyewearGroup = new THREE.Group();

    this.joints.head.add(
      this.parts.headBaseGroup,
      this.parts.eyesGroup,
      this.parts.noseGroup,
      this.parts.mouthGroup,
      this.parts.browsGroup,
      this.parts.earsGroup,
      this.parts.hairGroup,
      this.parts.beardGroup,
      this.parts.hatGroup,
      this.parts.eyewearGroup
    );

    this.parts.leftUpperArm = new THREE.Group();
    this.parts.rightUpperArm = new THREE.Group();
    this.parts.leftForearm = new THREE.Group();
    this.parts.rightForearm = new THREE.Group();
    this.joints.leftShoulder.add(this.parts.leftUpperArm);
    this.joints.rightShoulder.add(this.parts.rightUpperArm);
    this.joints.leftElbow.add(this.parts.leftForearm);
    this.joints.rightElbow.add(this.parts.rightForearm);

    this.parts.leftThigh = new THREE.Group();
    this.parts.rightThigh = new THREE.Group();
    this.parts.leftShin = new THREE.Group();
    this.parts.rightShin = new THREE.Group();
    this.joints.leftHip.add(this.parts.leftThigh);
    this.joints.rightHip.add(this.parts.rightThigh);
    this.joints.leftKnee.add(this.parts.leftShin);
    this.joints.rightKnee.add(this.parts.rightShin);
  }

  _clearGroup(group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      child.traverse((obj) => {
        if (obj.isMesh && obj.geometry) {
          obj.geometry.dispose();
        }
        // Dispose temporary materials (like per-eye or lip materials) while keeping shared rig mats
        if (obj.isMesh && obj.material && !Object.values(this.mats).includes(obj.material)) {
          obj.material.dispose();
        }
      });
    }
  }

  _updateSharedColors() {
    const t = this.traits;
    this.mats.skin.color.set(t.skinTone);

    const effectiveHair = mixHex(t.hairColor, '#cfccc6', t.hairGraying * 0.85);
    this.mats.hair.color.set(effectiveHair);
    this.mats.hairAlt.color.set(shadeHex(effectiveHair, 0.07));

    const beardBase = t.beardColorMatch ? t.hairColor : t.beardColor;
    const effectiveBeard = mixHex(beardBase, '#cfccc6', t.hairGraying * 0.85);
    this.mats.beard.color.set(effectiveBeard);
    this.mats.beardAlt.color.set(shadeHex(effectiveBeard, 0.07));

    // Eyelashes match dark natural lash tone softly influenced by hair
    this.mats.lash.color.set(mixHex('#181310', effectiveHair, 0.28));
  }

  _updateOutfitMaterials() {
    const o = this.traits.outfit;

    // 1. Procedural Shirt Fabric Texture
    if (this._shirtTex) this._shirtTex.dispose();
    const shirtPattern =
      o.shirt === 'plaid_flannel' ? 'plaid' :
      o.shirt === 'striped_saloon' ? 'pinstripe' :
      o.shirt === 'fringe_buckskin' ? 'leather' :
      o.shirt === 'union_suit' ? 'ribbed' : 'woven';
    const shirtSec = o.shirt === 'striped_saloon'
      ? shadeHex(o.shirtColor, -0.45)
      : shadeHex(o.shirtColor, -0.22);
    this._shirtTex = createClothingTexture(shirtPattern, o.shirtColor, shirtSec, { repeatX: 2, repeatY: 2 });
    this.mats.shirt.map = this._shirtTex;
    this.mats.shirt.needsUpdate = true;
    this.mats.shirtDouble.map = this._shirtTex;
    this.mats.shirtDouble.needsUpdate = true;
    this.mats.shirtTrim.color.set(shadeHex(o.shirtColor, -0.14));

    // 2. Procedural Pants / Skirt Fabric Texture
    if (this._pantsTex) this._pantsTex.dispose();
    const pantsPattern =
      o.pants === 'denim_work' ? 'denim' :
      o.pants === 'striped_trousers' ? 'pinstripe' :
      o.pants === 'buckskin_leggings' ? 'leather' : 'woven';
    this._pantsTex = createClothingTexture(pantsPattern, o.pantsColor, shadeHex(o.pantsColor, -0.24), { repeatX: 2, repeatY: 2 });
    this.mats.pants.map = this._pantsTex;
    this.mats.pants.needsUpdate = true;
    this.mats.pantsDouble.map = this._pantsTex;
    this.mats.pantsDouble.needsUpdate = true;

    // 3. Procedural Coat & Poncho Fabric Textures
    if (this._coatTex) this._coatTex.dispose();
    const coatPattern =
      o.coat === 'buckskin_coat' || o.coat === 'ranch_jacket' ? 'leather' : 'woven';
    this._coatTex = createClothingTexture(coatPattern, o.coatColor, shadeHex(o.coatColor, -0.22), { repeatX: 2, repeatY: 2 });
    this.mats.coat.map = this._coatTex;
    this.mats.coat.needsUpdate = true;
    this.mats.coatDouble.map = this._coatTex;
    this.mats.coatDouble.needsUpdate = true;
    this.mats.coatTrim.color.set(shadeHex(o.coatColor, -0.24));

    if (this._ponchoTex) this._ponchoTex.dispose();
    this._ponchoTex = createClothingTexture('serape', o.coatColor, o.accentColor, { repeatX: 1, repeatY: 1 });
    this.mats.poncho.map = this._ponchoTex;
    this.mats.poncho.needsUpdate = true;

    // 4. Woolly Chaps Texture
    if (this._woollyTex) this._woollyTex.dispose();
    this._woollyTex = createClothingTexture('fleece', o.chapsColor, shadeHex(o.chapsColor, -0.20), { repeatX: 2, repeatY: 2 });
    this.mats.woolly.map = this._woollyTex;
    this.mats.woolly.needsUpdate = true;

    // 5. Direct Dye / Leather Material Colors
    this.mats.vest.color.set(o.vestColor);
    this.mats.vestTrim.color.set(shadeHex(o.vestColor, -0.24));
    this.mats.hat.color.set(o.hatColor);
    this.mats.hatBand.color.set(shadeHex(o.hatColor, -0.34));
    this.mats.fur.color.set(o.hatColor);
    this.mats.accent.color.set(o.accentColor);
    this.mats.glove.color.set(o.gloveColor);
    this.mats.belt.color.set(o.beltColor);
    this.mats.buckle.color.set(o.buckleColor);
    this.mats.chapsDouble.color.set(o.chapsColor);
    this.mats.boot.color.set(o.bootColor);

    // Snapshot dry colors & roughnesses so per-zone wetness can darken & gloss wet garments cleanly!
    const keys = ['boot', 'pants', 'pantsDouble', 'chapsDouble', 'woolly', 'shirt', 'shirtDouble', 'vest', 'coat', 'coatDouble'];
    this._dryMatSnapshot = {};
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const m = this.mats[k];
      if (m) {
        this._dryMatSnapshot[k] = {
          color: m.color.clone(),
          roughness: m.roughness ?? 0.85
        };
      }
    }
    this._lastWetVisuals = null;
  }

  /**
   * Subtle per-zone wet darkening & glossy sheen on boots, pants/chaps, and shirt/vest/coat.
   * Restores exact dry colors & roughness as each zone dries!
   */
  setWetnessVisuals(zones) {
    if (!zones || !this._dryMatSnapshot) return;
    const f = THREE.MathUtils.clamp((zones.feet || 0) / 100, 0, 1);
    const l = THREE.MathUtils.clamp((zones.legs || 0) / 100, 0, 1);
    const t = THREE.MathUtils.clamp((zones.torso || 0) / 100, 0, 1);
    const prev = this._lastWetVisuals;
    if (prev && Math.abs(prev.f - f) < 0.015 && Math.abs(prev.l - l) < 0.015 && Math.abs(prev.t - t) < 0.015) {
      return;
    }
    this._lastWetVisuals = { f, l, t };

    const applyMat = (key, wetAmt, darkenMax, minRough) => {
      const m = this.mats[key];
      const base = this._dryMatSnapshot[key];
      if (!m || !base) return;
      const mult = 1.0 - wetAmt * darkenMax;
      m.color.setRGB(base.color.r * mult, base.color.g * mult, base.color.b * mult);
      m.roughness = THREE.MathUtils.lerp(base.roughness, minRough, wetAmt);
    };

    applyMat('boot', f, 0.30, 0.24);
    applyMat('pants', l, 0.32, 0.38);
    applyMat('pantsDouble', l, 0.32, 0.38);
    applyMat('chapsDouble', l, 0.28, 0.30);
    applyMat('woolly', l, 0.34, 0.55);
    applyMat('shirt', t, 0.30, 0.42);
    applyMat('shirtDouble', t, 0.30, 0.42);
    applyMat('vest', t, 0.30, 0.40);
    applyMat('coat', t, 0.32, 0.34);
    applyMat('coatDouble', t, 0.32, 0.34);
  }

  _rebuildFaceTexture() {
    if (this._faceTex) this._faceTex.dispose();
    this._faceTex = createFaceDetailTexture(this.traits);
    this.mats.face.map = this._faceTex;
    this.mats.face.needsUpdate = true;
  }

  _rebuildEyeTextures() {
    if (this._leftEyeTex) this._leftEyeTex.dispose();
    if (this._rightEyeTex) this._rightEyeTex.dispose();
    this._leftEyeTex = createIrisTexture(this.traits.eyeColor);
    const rightHex = this.traits.heterochromia ? this.traits.rightEyeColor : this.traits.eyeColor;
    this._rightEyeTex = createIrisTexture(rightHex);
  }

  _rebuildBody() {
    const t = this.traits;
    const fem = t.gender === 'feminine' ? 1 : t.gender === 'androgynous' ? 0.45 : 0;
    const sw = t.shoulderWidth;
    const tm = t.torsoMass;
    const hw = t.hipWidth;
    const lt = t.limbThickness;

    // Realistic non-uniform height scaling: legs & torso scale more than head size!
    const hRatio = t.height / 1.78;
    const legScaleY = Math.pow(hRatio, 1.12);
    const torsoScaleY = Math.pow(hRatio, 0.96);
    const armScaleY = Math.pow(hRatio, 1.04);
    const headBaseScale = Math.pow(hRatio, 0.44) * t.headScale;

    const ankleH = 0.092 * Math.pow(hRatio, 0.85);
    const shinLen = 0.405 * legScaleY;
    const thighLen = 0.415 * legScaleY;
    const pelvisY = ankleH + shinLen + thighLen;
    const torsoLen = 0.505 * torsoScaleY;
    const neckLen = 0.088 * Math.pow(hRatio, 0.72);
    const upperArmLen = 0.285 * armScaleY;
    const forearmLen = 0.265 * armScaleY;

    // Normalize overall vertical height so crown of head matches exact traits.height!
    const rawCrownY = pelvisY + 0.055 * torsoScaleY + torsoLen + neckLen + 0.114 * headBaseScale;
    const normY = t.height / rawCrownY;
    this.bodyRoot.scale.set(1, normY, 1);

    // Compute accurate world eye height for 1st-person & 3rd-person camera framing
    this._eyeHeight = (pelvisY + 0.055 * torsoScaleY + torsoLen + neckLen + 0.0085 * headBaseScale) * normY;
    this._pelvisBaseY = pelvisY;

    // Joint placements
    this.joints.pelvis.position.set(0, pelvisY, 0);
    this.joints.spine.position.set(0, 0.045 * torsoScaleY, 0);
    this.joints.chest.position.set(0, 0, 0);
    this.joints.neck.position.set(0, torsoLen, 0);
    this.joints.head.position.set(0, neckLen, 0.006);
    this.joints.head.scale.setScalar(headBaseScale);

    const hipHalfX = 0.095 * hw * THREE.MathUtils.lerp(0.95, 1.08, fem);
    this.joints.leftHip.position.set(-hipHalfX, 0, 0);
    this.joints.rightHip.position.set(hipHalfX, 0, 0);
    this.joints.leftKnee.position.set(0, -thighLen, 0);
    this.joints.rightKnee.position.set(0, -thighLen, 0);

    const shoulderHalfX = 0.174 * sw * THREE.MathUtils.lerp(1.05, 0.90, fem);
    const shoulderY = torsoLen * 0.850;
    this.joints.leftShoulder.position.set(-shoulderHalfX, shoulderY, -0.004);
    this.joints.rightShoulder.position.set(shoulderHalfX, shoulderY, -0.004);
    this.joints.leftElbow.position.set(0, -upperArmLen, 0);
    this.joints.rightElbow.position.set(0, -upperArmLen, 0);

    // Reset cloth physics panels for fresh body/clothing build
    this._clothPanels = [];
    this._clearGroup(this.parts.pelvisMeshGroup);
    this._clearGroup(this.parts.coatTailGroup);
    this._clearGroup(this.parts.torsoMeshGroup);
    this._clearGroup(this.parts.neckwearGroup);
    this._clearGroup(this.parts.vestGroup);
    this._clearGroup(this.parts.coatGroup);

    const pelW = 0.154 * hw * THREE.MathUtils.lerp(0.95, 1.09, fem);
    const pelD = 0.110 * tm;
    const neckR = 0.051 * THREE.MathUtils.lerp(1.06, 0.86, fem) * (0.74 + 0.26 * lt);
    const chestFrontZ = 0.112 * tm + (fem > 0.2 ? 0.014 : 0.004);
    const upperArmR = 0.048 * lt * THREE.MathUtils.lerp(1.05, 0.87, fem);
    const elbowR = 0.039 * lt * THREE.MathUtils.lerp(1.03, 0.86, fem);
    const wristR = 0.030 * lt * THREE.MathUtils.lerp(1.03, 0.85, fem);
    const thighTopR = 0.088 * lt * THREE.MathUtils.lerp(0.98, 1.05, fem);
    const kneeR = 0.062 * lt * THREE.MathUtils.lerp(1.00, 0.94, fem);
    const ankleR = 0.048 * lt * THREE.MathUtils.lerp(1.02, 0.92, fem);

    const metrics = {
      fem, sw, tm, hw, lt, hRatio,
      torsoLen, torsoScaleY, neckLen, neckR, chestFrontZ,
      pelW, pelD,
      upperArmLen, forearmLen, upperArmR, elbowR, wristR,
      thighLen, shinLen, ankleH, thighTopR, kneeR, ankleR
    };

    // 1. Pelvis, Trousers Seat & Belt / Gunbelt / Bandolier / Sash / Suspenders
    const pelMesh = new THREE.Mesh(new THREE.CylinderGeometry(pelW * 0.94, pelW * 0.90, 0.165 * torsoScaleY, 18), this.mats.pants);
    pelMesh.scale.set(1, 1, pelD / pelW);
    pelMesh.position.y = 0.015 * torsoScaleY;
    pelMesh.castShadow = true;
    pelMesh.receiveShadow = true;
    this.parts.pelvisMeshGroup.add(pelMesh);

    // 2. Sculpted Shirt Torso + Style-Specific Collars, Plackets, Bibs, Fringe & Tunic Flaps
    const torsoGeo = createSculptedTorsoGeometry(t);
    const torsoMesh = new THREE.Mesh(torsoGeo, this.mats.shirt);
    torsoMesh.scale.set(1, torsoScaleY, 1);
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.parts.torsoMeshGroup.add(torsoMesh);

    buildShirtTorsoExtras(t, metrics, this.mats, this.parts.torsoMeshGroup, this.parts.coatTailGroup, this._clothPanels);

    // 2b. Neckwear, Vests, Coats/Ponchos/Dusters (horse-safe!), and Belts/Holsters
    this.parts.neckwearGroup.add(buildNeckwearAssembly(t, metrics, this.mats));
    this.parts.vestGroup.add(buildVestAssembly(t, metrics, this.mats));
    buildCoatAssembly(t, metrics, this.mats, this.parts.coatGroup, this.parts.coatTailGroup, this._clothPanels);
    buildBeltAssembly(t, metrics, this.mats, this.parts.pelvisMeshGroup, this.parts.torsoMeshGroup);

    // 3. Neck (adapts thickness to gender & build)
    this._clearGroup(this.parts.neckMeshGroup);
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(neckR * 0.92, neckR * 1.08, neckLen + 0.045, 14), this.mats.skin);
    neckMesh.position.y = neckLen * 0.42;
    neckMesh.castShadow = true;
    this.parts.neckMeshGroup.add(neckMesh);

    // 4. Arms (Dynamic Coat Sleeves / Full Shirt / Rolled Henley / Sleeveless + Gloves & Gauntlets!)
    const armSpec = getArmSleeveSpec(t.outfit);

    for (const side of [-1, 1]) {
      const uGroup = side < 0 ? this.parts.leftUpperArm : this.parts.rightUpperArm;
      const fGroup = side < 0 ? this.parts.leftForearm : this.parts.rightForearm;
      this._clearGroup(uGroup);
      this._clearGroup(fGroup);

      const isCoatArm = armSpec.mode === 'coat_full';
      const isSleeveless = armSpec.mode === 'sleeveless';
      const upperMat = isCoatArm ? this.mats.coat : isSleeveless ? this.mats.skin : this.mats.shirt;
      const sleeveBulge = isCoatArm ? 1.18 : isSleeveless ? 0.96 : 1.04;

      // Shoulder deltoid cap (or gathered Victorian puff shoulder for pioneer blouse!)
      const puffScale = armSpec.hasPuff ? 1.32 : 1.0;
      const cap = new THREE.Mesh(new THREE.SphereGeometry(upperArmR * sleeveBulge * puffScale, 12, 10), upperMat);
      cap.scale.set(0.94, armSpec.hasPuff ? 1.12 : 0.86, 0.96);
      cap.position.y = -0.006;
      cap.castShadow = true;
      uGroup.add(cap);

      // Upper arm mesh
      const uArm = new THREE.Mesh(
        createTaperedLimbGeometry(upperArmR * sleeveBulge, elbowR * sleeveBulge, upperArmLen, 12),
        upperMat
      );
      uArm.castShadow = true;
      uArm.receiveShadow = true;
      uGroup.add(uArm);

      // Brass saloon sleeve garter on upper arm
      if (armSpec.hasGarters) {
        const garter = new THREE.Mesh(new THREE.TorusGeometry(upperArmR * 1.06, 0.007, 6, 14), this.mats.accent);
        garter.rotation.x = Math.PI * 0.5;
        garter.position.y = -upperArmLen * 0.58;
        uGroup.add(garter);
      }

      // Outer sleeve leather fringe for buckskin hunting shirt / scout jacket
      if (armSpec.hasFringe || armSpec.coatStyle === 'buckskin_coat') {
        const frMat = isCoatArm ? this.mats.coatTrim : this.mats.shirtTrim;
        for (let i = 0; i < 5; i++) {
          const fr = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.012, 0.006), frMat);
          fr.position.set(side * (upperArmR * sleeveBulge + 0.010), -upperArmLen * (0.18 + i * 0.17), -0.006);
          fr.rotation.z = side * -0.42;
          uGroup.add(fr);
        }
      }

      // Elbow joint cap
      const elbowCap = new THREE.Mesh(new THREE.SphereGeometry(elbowR * sleeveBulge, 10, 8), upperMat);
      fGroup.add(elbowCap);

      if (isCoatArm || armSpec.mode === 'shirt_full') {
        // Full-length sleeve down to wrist + tailored cuff (or shearling fleece / cavalry chevron cuff!)
        const fullSleeve = new THREE.Mesh(
          createTaperedLimbGeometry(elbowR * sleeveBulge, wristR * (isCoatArm ? 1.32 : 1.18), forearmLen * 0.96, 12),
          upperMat
        );
        fullSleeve.castShadow = true;
        fGroup.add(fullSleeve);

        const cuffMat =
          armSpec.coatStyle === 'shearling_coat' ? this.mats.fleece :
          armSpec.coatStyle === 'cavalry_coat' ? this.mats.buckle :
          isCoatArm ? this.mats.coatTrim : this.mats.shirtTrim;
        const cuffH = armSpec.coatStyle === 'shearling_coat' ? 0.068 : 0.040;
        const cuff = new THREE.Mesh(
          new THREE.CylinderGeometry(wristR * (isCoatArm ? 1.44 : 1.24), wristR * (isCoatArm ? 1.46 : 1.24), cuffH, 12),
          cuffMat
        );
        cuff.position.y = -forearmLen * 0.90;
        fGroup.add(cuff);
      } else if (isSleeveless) {
        // Bare muscular forearm
        const bareArm = new THREE.Mesh(createTaperedLimbGeometry(elbowR * 0.92, wristR, forearmLen, 12), this.mats.skin);
        bareArm.castShadow = true;
        fGroup.add(bareArm);
      } else {
        // Classic rolled mid-forearm sleeve + folded linen cuff + bare lower forearm
        const sleeveLen = forearmLen * 0.36;
        const sleeveMesh = new THREE.Mesh(createTaperedLimbGeometry(elbowR * 1.04, elbowR * 0.96, sleeveLen, 12), this.mats.shirt);
        sleeveMesh.castShadow = true;
        fGroup.add(sleeveMesh);

        const cuff = new THREE.Mesh(new THREE.TorusGeometry(elbowR * 0.96, 0.011, 7, 14), this.mats.shirtTrim);
        cuff.rotation.x = Math.PI * 0.5;
        cuff.position.y = -sleeveLen;
        fGroup.add(cuff);

        const bareLen = forearmLen * 0.64;
        const bareArm = new THREE.Mesh(createTaperedLimbGeometry(elbowR * 0.88, wristR, bareLen, 12), this.mats.skin);
        bareArm.position.y = -sleeveLen;
        bareArm.castShadow = true;
        fGroup.add(bareArm);
      }

      // Sculpted Hand + Riding Gloves / Cowboy Gauntlets / Fingerless Wraps / Laced Bracers
      buildHandAndGloves(t, metrics, this.mats, side, fGroup);
    }

    // 5. Legs (Trousers / Chaps / Divided Riding Skirts / Prairie Skirts + 7 Boot Styles & Spurs!)
    for (const side of [-1, 1]) {
      const tGroup = side < 0 ? this.parts.leftThigh : this.parts.rightThigh;
      const sGroup = side < 0 ? this.parts.leftShin : this.parts.rightShin;
      this._clearGroup(tGroup);
      this._clearGroup(sGroup);

      // Base hip & leg trousers (underlies chaps & riding skirts so zero gaps when straddling a horse!)
      const hipBall = new THREE.Mesh(new THREE.SphereGeometry(thighTopR * 0.98, 10, 8), this.mats.pants);
      tGroup.add(hipBall);

      const thigh = new THREE.Mesh(createTaperedLimbGeometry(thighTopR, kneeR * 1.03, thighLen, 12), this.mats.pants);
      thigh.castShadow = true;
      thigh.receiveShadow = true;
      tGroup.add(thigh);

      const kneeBall = new THREE.Mesh(new THREE.SphereGeometry(kneeR * 1.02, 10, 8), this.mats.pants);
      sGroup.add(kneeBall);

      const pantShinLen = shinLen * 0.84;
      const shin = new THREE.Mesh(createTaperedLimbGeometry(kneeR * 1.02, ankleR * 1.12, pantShinLen, 12), this.mats.pants);
      shin.castShadow = true;
      shin.receiveShadow = true;
      sGroup.add(shin);

      // Equipped Footwear (Work Boots, Cowboy Boots, Spurs, Cavalry Boots, Moccasins, Brogans, Miner Boots)
      sGroup.add(buildBootAssembly(t, metrics, this.mats));
    }

    // Add Chaps, Woolly Chaps, Buckskin Fringe, Cavalry Stripes, or Horse-Safe Divided/Prairie Skirts!
    buildLegwearExtras(
      t, metrics, this.mats,
      this.parts.coatTailGroup,
      this.parts.leftThigh, this.parts.rightThigh,
      this.parts.leftShin, this.parts.rightShin,
      this._clothPanels
    );

    // 6. Dynamic Body Collision Proxy Spheres in `joints.chest` local space (prevents hair/beard clipping!)
    const chestHalfW = 0.175 * sw * THREE.MathUtils.lerp(1.06, 0.91, fem);
    const chestDepth = 0.114 * tm;
    this._bodyCollisionSpheres = [
      // Neck column
      { center: new THREE.Vector3(0, torsoLen + neckLen * 0.45, 0.0), radius: neckR * 1.28 },
      // Upper chest front
      { center: new THREE.Vector3(0, torsoLen * 0.72, chestDepth * 0.45), radius: Math.max(0.115, chestDepth * 1.05) },
      // Upper back / shoulder blades
      { center: new THREE.Vector3(0, torsoLen * 0.72, -chestDepth * 0.46), radius: Math.max(0.118, chestDepth * 1.08) },
      // Mid spine / torso back
      { center: new THREE.Vector3(0, torsoLen * 0.42, -chestDepth * 0.36), radius: Math.max(0.112, chestDepth * 1.02) },
      // Left & Right shoulders (deltoids)
      { center: new THREE.Vector3(-shoulderHalfX * 0.94, shoulderY + 0.005, -0.004), radius: upperArmR * 1.48 + chestHalfW * 0.12 },
      { center: new THREE.Vector3(shoulderHalfX * 0.94, shoulderY + 0.005, -0.004), radius: upperArmR * 1.48 + chestHalfW * 0.12 }
    ];

    // 7. Anatomical Multi-Zone Hitboxes attached directly to live articulated skeletal joints!
    this.hitboxes.clear();
    // Mostly Fatal zones: Head & Neck
    this.hitboxes.addHitbox(this.joints.head, 'head', {
      type: 'capsule',
      radius: 0.095,
      length: 0.068,
      offset: [0, 0.004, 0.004]
    });
    this.hitboxes.addHitbox(this.joints.neck, 'neck', {
      type: 'capsule',
      radius: neckR * 1.12,
      length: Math.max(0.02, neckLen * 0.85),
      offset: [0, neckLen * 0.48, 0]
    });
    // Critical / Often Fatal: Upper Chest Vitals (Heart & Lungs)
    this.hitboxes.addHitbox(this.joints.chest, 'chest_vitals', {
      type: 'box',
      size: [chestHalfW * 1.92, torsoLen * 0.48, chestDepth * 2.15],
      offset: [0, torsoLen * 0.69, 0.005]
    });
    // Severe (Treatable): Abdomen / Gut & Pelvis
    this.hitboxes.addHitbox(this.joints.chest, 'abdomen', {
      type: 'box',
      size: [chestHalfW * 1.62, torsoLen * 0.40, chestDepth * 1.95],
      offset: [0, torsoLen * 0.24, 0.0]
    });
    this.hitboxes.addHitbox(this.joints.pelvis, 'pelvis', {
      type: 'box',
      size: [pelW * 2.02, 0.17 * torsoScaleY, pelD * 2.15],
      offset: [0, 0.015 * torsoScaleY, 0]
    });
    // Non-Fatal: Arms (aim/reload penalties) & Legs (limp / no sprint)
    this.hitboxes.addHitbox(this.joints.leftShoulder, 'left_arm', {
      type: 'capsule', radius: upperArmR * 1.15, length: upperArmLen * 0.86, offset: [0, -upperArmLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.leftElbow, 'left_arm', {
      type: 'capsule', radius: elbowR * 1.12, length: forearmLen * 0.92, offset: [0, -forearmLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.rightShoulder, 'right_arm', {
      type: 'capsule', radius: upperArmR * 1.15, length: upperArmLen * 0.86, offset: [0, -upperArmLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.rightElbow, 'right_arm', {
      type: 'capsule', radius: elbowR * 1.12, length: forearmLen * 0.92, offset: [0, -forearmLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.leftHip, 'left_leg', {
      type: 'capsule', radius: thighTopR * 1.05, length: thighLen * 0.84, offset: [0, -thighLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.leftKnee, 'left_leg', {
      type: 'capsule', radius: kneeR * 1.06, length: (shinLen + ankleH * 0.7) * 0.86, offset: [0, -shinLen * 0.52, 0]
    });
    this.hitboxes.addHitbox(this.joints.rightHip, 'right_leg', {
      type: 'capsule', radius: thighTopR * 1.05, length: thighLen * 0.84, offset: [0, -thighLen * 0.5, 0]
    });
    this.hitboxes.addHitbox(this.joints.rightKnee, 'right_leg', {
      type: 'capsule', radius: kneeR * 1.06, length: (shinLen + ankleH * 0.7) * 0.86, offset: [0, -shinLen * 0.52, 0]
    });

    // Collapse rigid meshes per articulated limb/body part group (keeps hitboxes & animated coatTailGroup untouched)
    mergeStaticGroupByMaterial(this.parts.pelvisMeshGroup);
    mergeStaticGroupByMaterial(this.parts.torsoMeshGroup);
    mergeStaticGroupByMaterial(this.parts.neckwearGroup);
    mergeStaticGroupByMaterial(this.parts.vestGroup);
    mergeStaticGroupByMaterial(this.parts.coatGroup);
    mergeStaticGroupByMaterial(this.parts.leftUpperArm);
    mergeStaticGroupByMaterial(this.parts.rightUpperArm);
    mergeStaticGroupByMaterial(this.parts.leftForearm);
    mergeStaticGroupByMaterial(this.parts.rightForearm);
    mergeStaticGroupByMaterial(this.parts.leftThigh);
    mergeStaticGroupByMaterial(this.parts.rightThigh);
    mergeStaticGroupByMaterial(this.parts.leftShin);
    mergeStaticGroupByMaterial(this.parts.rightShin);
  }

  _rebuildHeadBase() {
    this._clearGroup(this.parts.headBaseGroup);
    const headGeo = createSculptedHeadGeometry(this.traits);
    const headMesh = new THREE.Mesh(headGeo, this.mats.face);
    headMesh.castShadow = true;
    headMesh.receiveShadow = true;
    this.parts.headBaseGroup.add(headMesh);
  }

  _rebuildEyes() {
    this._clearGroup(this.parts.eyesGroup);
    const { group, upperLidPivots, eyeballMeshes } = buildEyesAssembly(
      this.traits,
      this.mats.skin,
      this.mats.lash,
      this._leftEyeTex,
      this._rightEyeTex
    );
    this._upperLidPivots = upperLidPivots;
    this._eyeballMeshes = eyeballMeshes;
    this.parts.eyesGroup.add(group);
  }

  _rebuildFaceFeatures() {
    this._clearGroup(this.parts.noseGroup);
    this.parts.noseGroup.add(buildNoseAssembly(this.traits, this.mats.skin));
    mergeStaticGroupByMaterial(this.parts.noseGroup);

    this._clearGroup(this.parts.mouthGroup);
    this.parts.mouthGroup.add(buildMouthAssembly(this.traits));
    mergeStaticGroupByMaterial(this.parts.mouthGroup);

    this._clearGroup(this.parts.browsGroup);
    this.parts.browsGroup.add(buildEyebrowsAssembly(this.traits, this.mats.hair));
    mergeStaticGroupByMaterial(this.parts.browsGroup);

    this._clearGroup(this.parts.earsGroup);
    this.parts.earsGroup.add(buildEarsAssembly(this.traits, this.mats.skin));
    mergeStaticGroupByMaterial(this.parts.earsGroup);
  }

  _rebuildHair() {
    this._clearGroup(this.parts.hairGroup);
    const built = buildHairAssembly(this.traits, this.mats.hair, this.mats.hairAlt, this.mats.tie);
    this._hairPhysics = built.physicsChains;
    this.parts.hairGroup.add(built.group);
    for (let i = 0; i < this._hairPhysics.length; i++) {
      this._hairPhysics[i].pivot.userData.skipMerge = true;
    }
    mergeStaticGroupByMaterial(this.parts.hairGroup);
    for (let i = 0; i < this._hairPhysics.length; i++) {
      const piv = this._hairPhysics[i].pivot;
      const hadSkip = piv.userData.skipMerge;
      piv.userData.skipMerge = false;
      mergeStaticGroupByMaterial(piv);
      piv.userData.skipMerge = hadSkip;
    }
  }

  _rebuildBeard() {
    this._clearGroup(this.parts.beardGroup);
    const built = buildBeardAssembly(this.traits, this.mats.beard, this.mats.beardAlt);
    this._beardPhysics = built.physicsChains;
    this.parts.beardGroup.add(built.group);
    for (let i = 0; i < this._beardPhysics.length; i++) {
      this._beardPhysics[i].pivot.userData.skipMerge = true;
    }
    mergeStaticGroupByMaterial(this.parts.beardGroup);
    for (let i = 0; i < this._beardPhysics.length; i++) {
      const piv = this._beardPhysics[i].pivot;
      const hadSkip = piv.userData.skipMerge;
      piv.userData.skipMerge = false;
      mergeStaticGroupByMaterial(piv);
      piv.userData.skipMerge = hadSkip;
    }
  }

  _rebuildHeadClothing() {
    const fp = getFaceShapeParams(this.traits);
    this._clearGroup(this.parts.hatGroup);
    this.parts.hatGroup.add(buildHatAssembly(this.traits, this.mats, fp));
    mergeStaticGroupByMaterial(this.parts.hatGroup);

    this._clearGroup(this.parts.eyewearGroup);
    this.parts.eyewearGroup.add(buildEyewearAssembly(this.traits, this.mats, fp, sampleFrontHeadZ));
    mergeStaticGroupByMaterial(this.parts.eyewearGroup);
  }

  _rebuildAll() {
    this._updateSharedColors();
    this._updateOutfitMaterials();
    this._rebuildFaceTexture();
    this._rebuildEyeTextures();
    this._rebuildBody();
    this._rebuildHeadBase();
    this._rebuildEyes();
    this._rebuildFaceFeatures();
    this._rebuildHair();
    this._rebuildBeard();
    this._rebuildHeadClothing();
  }

  /**
   * Convenience helper for Outfitter Clothing Shops: updates outfit slots cleanly
   * while preserving all sculpted body, face, hair, and beard character traits!
   */
  applyOutfit(partialOutfit) {
    const mergedOutfit = sanitizeOutfit({ ...this.traits.outfit, ...(partialOutfit || {}) });
    this.applyTraits({ ...this.traits, outfit: mergedOutfit });
  }

  /**
   * Smart incremental update: only rebuilds the specific anatomical or clothing subsystems
   * whose traits actually changed so dragging sliders & trying on outfits stays locked at 60 FPS!
   */
  applyTraits(nextRawTraits) {
    const prev = this.traits;
    const next = sanitizeCharacterTraits(nextRawTraits);
    this.traits = next;

    const changed = (...keys) => keys.some((k) => prev[k] !== next[k]);
    const outfitChanged = (...keys) => keys.some((k) => prev.outfit[k] !== next.outfit[k]);

    this._updateSharedColors();

    const outfitColorOrTexDirty = outfitChanged(
      'hat', 'hatColor', 'eyewear', 'neckwear', 'accentColor',
      'shirt', 'shirtColor', 'shirtTrimColor',
      'vest', 'vestColor', 'coat', 'coatColor',
      'gloves', 'gloveColor', 'belt', 'beltColor', 'buckleColor',
      'pants', 'pantsColor', 'chapsColor', 'boots', 'bootColor'
    );
    if (outfitColorOrTexDirty) {
      this._updateOutfitMaterials();
    }

    const bodyClothingDirty = outfitChanged('neckwear', 'shirt', 'vest', 'coat', 'gloves', 'belt', 'pants', 'boots');
    const hatChanged = outfitChanged('hat');
    const eyewearChanged = outfitChanged('eyewear');
    const hatTuckChanged = hatTucksHairCrown(prev.outfit.hat) !== hatTucksHairCrown(next.outfit.hat);

    const bodyDirty = bodyClothingDirty || changed('gender', 'height', 'shoulderWidth', 'torsoMass', 'hipWidth', 'limbThickness', 'headScale');
    const faceTexDirty = changed('skinTone', 'freckles', 'weathered', 'scar', 'faceMark', 'beardStyle', 'beardColor', 'beardColorMatch', 'hairColor', 'hairGraying', 'mouthWidth', 'lipFullness');
    const eyeTexDirty = changed('eyeColor', 'heterochromia', 'rightEyeColor');
    const headBaseDirty = changed('gender', 'faceShape', 'jawWidth', 'chinLength', 'cheekbones', 'browRidge', 'eyeSpacing', 'eyeShape');
    const eyesDirty = eyeTexDirty || headBaseDirty || changed('eyeShape', 'eyeSize', 'eyeSpacing', 'eyelashes');
    const featuresDirty = headBaseDirty || changed('noseStyle', 'noseSize', 'earSize', 'lipFullness', 'mouthWidth', 'expression', 'eyebrowStyle', 'eyebrowThickness', 'eyeSpacing', 'skinTone');
    const hairDirty = headBaseDirty || hatTuckChanged || changed('hairStyle');
    const beardDirty = headBaseDirty || changed('beardStyle');
    const headClothingDirty = headBaseDirty || hatChanged || eyewearChanged || changed('eyeSpacing');

    if (faceTexDirty) this._rebuildFaceTexture();
    if (eyeTexDirty) this._rebuildEyeTextures();
    if (bodyDirty) this._rebuildBody();
    if (headBaseDirty) this._rebuildHeadBase();
    if (eyesDirty) this._rebuildEyes();
    if (featuresDirty) this._rebuildFaceFeatures();
    if (hairDirty) this._rebuildHair();
    if (beardDirty) this._rebuildBeard();
    if (headClothingDirty) this._rebuildHeadClothing();
  }

  getEyeHeight() {
    return this._eyeHeight;
  }

  getHeight() {
    return this.traits.height;
  }

  setFirstPersonHidden(hidden) {
    this._firstPersonHidden = hidden;
    this.group.visible = !hidden;
  }

  setHitboxDebugVisible(visible) {
    this.hitboxes.setDebugVisible(visible);
  }

  isHitboxDebugVisible() {
    return this.hitboxes.debugVisible;
  }

  getHitboxMeshes() {
    return this.hitboxes.getMeshes();
  }

  raycastHitboxes(raycaster, baseDamage = 35) {
    return this.hitboxes.raycast(raycaster, baseDamage);
  }

  /**
   * Damped spring hair & long beard physics with real-time body sphere collision
   * so flowing hair reacts smoothly to movement, turning, jumping, horse gallops, and breeze
   * without clipping through the neck, shoulders, chest, or back!
   */
  _updateHairPhysics(dt, { speed = 0, turnVel = 0, verticalVel = 0, isMounted = false, isCreator = false } = {}) {
    const allChains = this._hairPhysics.length + this._beardPhysics.length;
    if (allChains === 0) return;

    // Refresh chest & head world matrices so collision checks use the live posed skeleton
    this.group.updateMatrixWorld(true);
    this._hpInvMat.copy(this.joints.chest.matrixWorld).invert();

    const t = this._animTime;
    const clampedDt = Math.min(dt, 0.035);
    const speedFactor = isMounted
      ? THREE.MathUtils.clamp(speed / 14.5, 0, 1.05)
      : THREE.MathUtils.clamp(speed / 8.0, 0, 1.35);
    const gallopBoost = isMounted ? 0.88 : 1.0;

    // Head pitch & yaw compensation so gravity keeps hanging hair natural even when looking sideways on horseback
    const headPitch = this.joints.head.rotation.x + this.joints.spine.rotation.x;
    const headYaw = this.joints.head.rotation.y || 0;
    const cosHY = Math.cos(-headYaw);
    const sinHY = Math.sin(-headYaw);
    const dampScale = isMounted ? 1.35 : 1.0;

    const stepList = (list) => {
      for (let i = 0; i < list.length; i++) {
        const node = list[i];
        const w = node.windWeight;

        // Gentle frontier breeze (visible even in Character Creator so long hair feels alive!)
        const breezeBase = isCreator ? 0.055 : 0.065;
        const breezeX = Math.sin(t * 1.9 + node.phase) * breezeBase * w + Math.cos(t * 3.1 + node.phase * 1.7) * 0.020 * w;
        const breezeZ = Math.sin(t * 1.45 + node.phase * 1.3) * (breezeBase * 0.85) * w;

        // Smooth inertia from forward speed (streams backward +X), gentle stride bounce, jump lift & turn sway
        const strideBounce = speed > 0.35
          ? (isMounted
            ? Math.abs(Math.sin(this._walkCycle * 0.5 + node.phase * 0.35)) * 0.045 * speedFactor
            : Math.abs(Math.sin(this._walkCycle + node.phase * 0.35)) * 0.11 * speedFactor)
          : 0;
        const fallLift = THREE.MathUtils.clamp(-verticalVel * 0.045, -0.14, 0.36);

        let targetX = -headPitch * (node.isChildLink ? 0.30 : 0.62);
        let targetZ = THREE.MathUtils.clamp(-turnVel * 0.12 * w, -0.45, 0.45) + breezeZ;

        if (node.placement === 'beard') {
          // Beard gently trails slightly forward/sideways in breeze/turn, never pushes into chest
          targetX = -0.06 - Math.min(0.24, speedFactor * 0.12 + fallLift * 0.40) - Math.abs(breezeX) * 0.45;
          targetZ = THREE.MathUtils.clamp(-turnVel * 0.08, -0.30, 0.30) + breezeZ * 0.75;
        } else if (node.placement === 'back') {
          targetX += speedFactor * 0.46 * gallopBoost * w + strideBounce + fallLift + Math.max(0, breezeX);
        } else if (node.placement === 'front_left' || node.placement === 'front_right') {
          const sideSign = node.placement === 'front_left' ? -1 : 1;
          targetX += speedFactor * 0.26 * gallopBoost * w + strideBounce * 0.65 + fallLift * 0.45 + breezeX;
          targetZ += sideSign * (0.04 + speedFactor * 0.09);
        } else {
          // Side locks (left/right)
          const sideSign = node.placement === 'side_left' ? -1 : 1;
          targetX += speedFactor * 0.36 * gallopBoost * w + strideBounce * 0.75 + fallLift * 0.55 + breezeX;
          targetZ += sideSign * (0.03 + speedFactor * 0.08);
        }

        // 2nd-order damped spring integration (extra damping while mounted prevents gallop jitter)
        const accX = (targetX - node.rotX) * node.stiffness - node.velX * (node.damping * dampScale);
        const accZ = (targetZ - node.rotZ) * node.stiffness - node.velZ * (node.damping * dampScale);
        node.velX += accX * clampedDt;
        node.velZ += accZ * clampedDt;
        node.rotX = THREE.MathUtils.clamp(node.rotX + node.velX * clampedDt, node.minRotX, node.maxRotX);
        node.rotZ = THREE.MathUtils.clamp(node.rotZ + node.velZ * clampedDt, node.minRotZ, node.maxRotZ);

        node.pivot.rotation.set(node.rotX, 0, node.rotZ);
        node.pivot.updateMatrixWorld(true);

        // Body proxy sphere collision push-out (rotates normal into head-local yaw so sideways free-look never glitches!)
        const samplePts = [node.midLocal, node.tipLocal];
        let pushed = false;
        for (let pIdx = 0; pIdx < samplePts.length; pIdx++) {
          this._hpScratchA.copy(samplePts[pIdx]).applyMatrix4(node.pivot.matrixWorld).applyMatrix4(this._hpInvMat);
          for (let sIdx = 0; sIdx < this._bodyCollisionSpheres.length; sIdx++) {
            const sph = this._bodyCollisionSpheres[sIdx];
            this._hpScratchB.subVectors(this._hpScratchA, sph.center);
            const dist = this._hpScratchB.length();
            const minDist = sph.radius + node.radius;
            if (dist < minDist && dist > 0.0001) {
              const pen = minDist - dist;
              this._hpScratchB.divideScalar(dist); // outward normal in chest space
              const hx = this._hpScratchB.x * cosHY + this._hpScratchB.z * sinHY;
              const hz = -this._hpScratchB.x * sinHY + this._hpScratchB.z * cosHY;

              if (node.placement === 'back') {
                node.rotX = Math.min(node.maxRotX, node.rotX + pen * 4.2);
                if (node.velX < 0) node.velX = 0;
              } else if (node.placement === 'beard') {
                node.rotX = Math.max(node.minRotX, node.rotX - pen * 4.2);
                if (node.velX > 0) node.velX = 0;
              } else {
                const pushZ = -hz * pen * 3.6;
                const pushX = hx * pen * 4.0;
                node.rotX = THREE.MathUtils.clamp(node.rotX + pushZ, node.minRotX, node.maxRotX);
                node.rotZ = THREE.MathUtils.clamp(node.rotZ + pushX, node.minRotZ, node.maxRotZ);
                node.velX *= 0.40;
                node.velZ *= 0.40;
              }
              pushed = true;
            }
          }
        }
        if (pushed) {
          node.pivot.rotation.set(node.rotX, 0, node.rotZ);
          node.pivot.updateMatrixWorld(true);
        }
      }
    };

    stepList(this._hairPhysics);
    stepList(this._beardPhysics);
  }

  getRightHandWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    outVec.set(0, -0.28, 0.03);
    return this.joints.rightElbow.localToWorld(outVec);
  }

  getLeftHandWorldPosition(outVec) {
    this.group.updateMatrixWorld(true);
    outVec.set(0, -0.28, 0.03);
    return this.joints.leftElbow.localToWorld(outVec);
  }

  /**
   * Computes exact world-space eye position & camera-aligned gaze quaternion from joints.head.
   * Because CharacterRig faces local +Z while Three.js PerspectiveCamera looks down -Z,
   * multiplying head's world quaternion by Y=PI aligns the camera strictly along where the eyes point!
   */
  getEyeWorldPose(outPos, outQuat) {
    this.group.updateMatrixWorld(true);
    outPos.set(0, 0.014, 0.088).applyMatrix4(this.joints.head.matrixWorld);
    this.joints.head.getWorldQuaternion(outQuat);
    outQuat.multiply(this._eyeFlipQuat);
    return outPos;
  }

  setActionPose(actionState) {
    this._actionState = actionState || null;
  }

  /**
   * Real-time procedural animation for Creator Showcase, Idle, Walk, Sprint, Jump, Ladder Climb,
   * Horseback Riding, Wagon Seating, Limp/Shiver & Timed Action Animations.
   */
  update(dt, {
    speed = 0,
    turnVel = 0,
    isSprinting = false,
    grounded = true,
    onLadder = false,
    isMounted = false,
    isSeatedWagon = null,
    isSittingGround = false,
    isLeadingHorse = false,
    horseGaitPhase = 0,
    verticalVel = 0,
    lookPitch = 0,
    lookYawOffset = 0,
    limpFactor = 0,
    shiverFactor = 0,
    isCreator = false
  } = {}) {
    this._animTime += dt;
    const t = this._animTime;
    const skipVisualExtras = this._firstPersonHidden;

    // 1. Natural eye blink every 2.8 .. 5.4 seconds (skip when hidden in 1st-person)
    if (!skipVisualExtras) {
      this._blinkTimer -= dt;
      if (this._blinkTimer <= 0 && this._blinkProgress < 0) {
        this._blinkProgress = 0;
      }
      let blinkAmt = 0;
      if (this._blinkProgress >= 0) {
        this._blinkProgress += dt / 0.14;
        if (this._blinkProgress >= 1) {
          this._blinkProgress = -1;
          this._blinkTimer = 2.6 + Math.random() * 2.8;
        } else {
          blinkAmt = Math.sin(this._blinkProgress * Math.PI);
        }
      }
      for (let i = 0; i < this._upperLidPivots.length; i++) {
        const p = this._upperLidPivots[i];
        p.rotation.x = THREE.MathUtils.lerp(p.userData.openRotX, 0.42, blinkAmt);
      }
    }

    // 2. Posture baseline offsets (negative armX = slightly forward; armZ flares outward away from hips)
    const post = {
      upright:    { spineX: -0.02, chestX: -0.01, armZ: 0.10, armX: -0.02, elbowX: -0.14 },
      relaxed:    { spineX: 0.03,  chestX: 0.02,  armZ: 0.09, armX: -0.01, elbowX: -0.16 },
      gunslinger: { spineX: 0.02,  chestX: -0.01, armZ: 0.16, armX: -0.04, elbowX: -0.32 },
      stooped:    { spineX: 0.11,  chestX: 0.07,  armZ: 0.09, armX: -0.05, elbowX: -0.22 }
    }[this.traits.posture] || { spineX: 0.03, chestX: 0.02, armZ: 0.09, armX: -0.01, elbowX: -0.16 };

    const moveBlend = THREE.MathUtils.clamp(speed / 4.2, 0, 1.5);
    const breath = Math.sin(t * 2.15);

    if (isSittingGround) {
      // Relaxed seated-on-ground pose (around trail campfires or resting in town!)
      this.joints.pelvis.position.y = this._pelvisBaseY * 0.24;
      this.joints.pelvis.rotation.set(-0.08, 0, 0);
      this.joints.spine.rotation.set(0.14 + breath * 0.015, 0, 0);
      this.joints.chest.rotation.set(0.06 + breath * 0.015, 0, 0);

      // Legs folded forward / relaxed cross-legged on the ground
      this.joints.leftHip.rotation.set(-1.38, 0.28, -0.22);
      this.joints.rightHip.rotation.set(-1.38, -0.28, 0.22);
      this.joints.leftKnee.rotation.set(1.82, 0, 0);
      this.joints.rightKnee.rotation.set(1.82, 0, 0);

      // Hands resting comfortably near knees / warming toward campfire
      const warmSway = Math.sin(t * 1.45) * 0.03;
      this.joints.leftShoulder.rotation.set(-0.46 + warmSway, 0.16, -0.14);
      this.joints.rightShoulder.rotation.set(-0.46 - warmSway, -0.16, 0.14);
      this.joints.leftElbow.rotation.set(-0.88, 0, 0.18);
      this.joints.rightElbow.rotation.set(-0.88, 0, -0.18);

      this.joints.head.rotation.set(0.06, THREE.MathUtils.clamp(lookYawOffset, -0.85, 0.85), 0);
      if (this._aimingWeapon) {
        this._applyAimingPose(lookPitch);
      }

      updateClothPanels(this._clothPanels, dt, { isMounted: false, speed: 0, walkCycle: 0, turnVel: 0, animTime: this._animTime, isCreator: false });
      this._updateHairPhysics(dt, { speed: 0, turnVel: 0, verticalVel: 0, isMounted: false, isCreator: false });
      return;
    }

    if (isSeatedWagon) {
      // Seated on wagon driver's box or inside wagon bed/cabin
      const isDriver = isSeatedWagon === 'driver';
      const rattle = Math.sin(t * 9.5) * THREE.MathUtils.clamp(Math.abs(speed) / 9.0, 0, 1) * 0.012;
      this.joints.pelvis.position.y = this._pelvisBaseY * 0.16 + rattle;
      this.joints.pelvis.rotation.set(-0.04, 0, 0);

      // Torso twists subtly toward lookYawOffset so looking sideways feels natural!
      const torsoTwist = THREE.MathUtils.clamp(lookYawOffset * 0.28, -0.45, 0.45);
      const headYaw = THREE.MathUtils.clamp(lookYawOffset - torsoTwist, -1.15, 1.15);
      this.joints.spine.rotation.set(isDriver ? 0.08 : 0.02, torsoTwist * 0.55, 0);
      this.joints.chest.rotation.set(breath * 0.015, torsoTwist * 0.45, 0);

      // Seated legs bent ~90 deg forward onto floorboards
      this.joints.leftHip.rotation.set(-1.38, 0.06, -0.06);
      this.joints.rightHip.rotation.set(-1.38, -0.06, 0.06);
      this.joints.leftKnee.rotation.set(1.42, 0, 0);
      this.joints.rightKnee.rotation.set(1.42, 0, 0);

      if (isDriver) {
        const reinSway = Math.sin(t * 4.5) * THREE.MathUtils.clamp(Math.abs(speed) / 8.0, 0, 1) * 0.035;
        this.joints.leftShoulder.rotation.set(-0.62 + reinSway, 0.12, -0.10);
        this.joints.rightShoulder.rotation.set(-0.62 + reinSway, -0.12, 0.10);
        this.joints.leftElbow.rotation.set(-0.78 - reinSway * 0.5, 0, 0.14);
        this.joints.rightElbow.rotation.set(-0.78 - reinSway * 0.5, 0, -0.14);
      } else {
        this.joints.leftShoulder.rotation.set(-0.28, 0.08, -0.14);
        this.joints.rightShoulder.rotation.set(-0.28, -0.08, 0.14);
        this.joints.leftElbow.rotation.set(-0.82, 0, 0.16);
        this.joints.rightElbow.rotation.set(-0.82, 0, -0.16);
      }

      this.joints.head.rotation.set(
        THREE.MathUtils.clamp(-lookPitch * 0.45, -0.45, 0.45),
        headYaw,
        0
      );
      if (this._handsUpActive) {
        this._applyHandsUpPose(t);
      } else if (this._drawActive) {
        this._applyDrawPose(lookPitch);
      } else if (this._aimingWeapon) {
        this._applyAimingPose(lookPitch);
      }

      updateClothPanels(this._clothPanels, dt, {
        isMounted: true,
        speed: Math.abs(speed),
        walkCycle: t * 3.5,
        turnVel,
        animTime: this._animTime,
        isCreator: false
      });
      this._updateHairPhysics(dt, { speed: Math.abs(speed), turnVel, verticalVel: 0, isMounted: true, isCreator: false });
      return;
    }

    if (isMounted) {
      // Saddle riding pose — legs straddling saddle into stirrups, hands holding leather reins!
      const absSpeed = Math.abs(speed);
      const gallopT = THREE.MathUtils.clamp(absSpeed / 15.0, 0, 1.0);
      const bob = Math.sin(horseGaitPhase) * (0.010 + gallopT * 0.014);
      this._walkCycle = horseGaitPhase;

      const torsoTwist = isCreator ? 0 : THREE.MathUtils.clamp(lookYawOffset * 0.30, -0.52, 0.52);
      const headYaw = isCreator
        ? 0
        : THREE.MathUtils.clamp(lookYawOffset - torsoTwist, -1.18, 1.18);

      this.joints.pelvis.position.y = (isCreator ? this._pelvisBaseY * 0.84 : this._pelvisBaseY * 0.22) + bob;
      this.joints.pelvis.rotation.set(-0.04, 0, 0);
      this.joints.spine.rotation.set(0.06 + gallopT * 0.14, torsoTwist * 0.55, 0);
      this.joints.chest.rotation.set(breath * 0.012, torsoTwist * 0.45, 0);

      // Straddled riding legs tucked cleanly beside the saddle & stirrups
      this.joints.leftHip.rotation.set(-0.74, 0.12, -0.38);
      this.joints.rightHip.rotation.set(-0.74, -0.12, 0.38);
      this.joints.leftKnee.rotation.set(0.78, 0, 0.06);
      this.joints.rightKnee.rotation.set(0.78, 0, -0.06);

      // Hands held forward gripping reins
      const reinBob = Math.sin(horseGaitPhase + 0.4) * 0.04 * gallopT;
      this.joints.leftShoulder.rotation.set(-0.52 + reinBob, 0.14, -0.14);
      this.joints.rightShoulder.rotation.set(-0.52 + reinBob, -0.14, 0.14);
      this.joints.leftElbow.rotation.set(-0.72 - reinBob * 0.6, 0, 0.18);
      this.joints.rightElbow.rotation.set(-0.72 - reinBob * 0.6, 0, -0.18);

      this.joints.head.rotation.set(
        THREE.MathUtils.clamp(-lookPitch * 0.40 - gallopT * 0.12, -0.42, 0.42),
        headYaw,
        0
      );
      if (this._actionState) {
        this._applyActionPose(t, lookPitch, headYaw, true);
      }
      if (this._handsUpActive) {
        this._applyHandsUpPose(t);
      } else if (this._drawActive) {
        this._applyDrawPose(lookPitch);
      } else if (this._aimingWeapon) {
        this._applyAimingPose(lookPitch);
      }

      if (!skipVisualExtras) {
        updateClothPanels(this._clothPanels, dt, {
          isMounted: true,
          speed: absSpeed,
          walkCycle: this._walkCycle,
          turnVel,
          animTime: this._animTime,
          isCreator
        });
        this._updateHairPhysics(dt, { speed: absSpeed, turnVel, verticalVel, isMounted: true, isCreator });
      }
      return;
    }

    if (onLadder) {
      const climbPhase = t * 6.5;
      const s = Math.sin(climbPhase);
      this.joints.pelvis.position.y = this._pelvisBaseY;
      this.joints.pelvis.rotation.set(0, 0, 0);
      this.joints.spine.rotation.set(0.08, 0, 0);
      this.joints.chest.rotation.set(post.chestX, 0, 0);
      this.joints.leftShoulder.rotation.set(-1.35 + s * 0.65, 0, -0.12);
      this.joints.rightShoulder.rotation.set(-1.35 - s * 0.65, 0, 0.12);
      this.joints.leftElbow.rotation.set(-0.75 + s * 0.35, 0, 0);
      this.joints.rightElbow.rotation.set(-0.75 - s * 0.35, 0, 0);
      this.joints.leftHip.rotation.set(-0.45 - s * 0.55, 0, 0);
      this.joints.rightHip.rotation.set(-0.45 + s * 0.55, 0, 0);
      this.joints.leftKnee.rotation.set(0.70 + s * 0.45, 0, 0);
      this.joints.rightKnee.rotation.set(0.70 - s * 0.45, 0, 0);
      this.joints.head.rotation.set(-0.22, 0, 0);
      if (this._aimingWeapon) {
        this._applyAimingPose(lookPitch);
      }

      updateClothPanels(this._clothPanels, dt, { isMounted: false, speed: 1.5, walkCycle: climbPhase, turnVel: 0, animTime: this._animTime, isCreator: false });
      this._updateHairPhysics(dt, { speed: 1.5, turnVel: 0, verticalVel, isMounted: false, isCreator: false });
      return;
    }

    if (!grounded && !isCreator) {
      // Airborne jump/fall silhouette
      const jumpLift = THREE.MathUtils.clamp(verticalVel * 0.06, -0.3, 0.35);
      this.joints.pelvis.position.y = this._pelvisBaseY;
      this.joints.pelvis.rotation.set(0, 0, 0);
      this.joints.spine.rotation.set(0.10 - jumpLift * 0.2, 0, 0);
      this.joints.chest.rotation.set(post.chestX, 0, 0);
      this.joints.leftHip.rotation.set(-0.45 - jumpLift * 0.4, 0, 0);
      this.joints.rightHip.rotation.set(0.25, 0, 0);
      this.joints.leftKnee.rotation.set(0.85, 0, 0);
      this.joints.rightKnee.rotation.set(0.45, 0, 0);
      this.joints.leftShoulder.rotation.set(-0.45, 0, -0.24);
      this.joints.rightShoulder.rotation.set(0.32, 0, 0.24);
      this.joints.leftElbow.rotation.set(-0.48, 0, 0);
      this.joints.rightElbow.rotation.set(-0.48, 0, 0);
      this.joints.head.rotation.set(THREE.MathUtils.clamp(-lookPitch * 0.35, -0.35, 0.35), 0, 0);
      if (this._aimingWeapon) {
        this._applyAimingPose(lookPitch);
      }

      updateClothPanels(this._clothPanels, dt, { isMounted: false, speed: Math.max(speed, 4.5), walkCycle: this._walkCycle, turnVel, animTime: this._animTime, isCreator: false });
      this._updateHairPhysics(dt, { speed, turnVel, verticalVel, isMounted: false, isCreator: false });
      return;
    }

    if (moveBlend > 0.04 && !isCreator) {
      // Smooth procedural walk / sprint stride
      const freq = isSprinting ? 11.4 : 7.8;
      this._walkCycle += dt * freq;
      const w = this._walkCycle;
      const amp = THREE.MathUtils.clamp(moveBlend, 0.25, 1.35);
      const stride = (isSprinting ? 0.82 : 0.56) * amp;
      const armSwing = (isSprinting ? 0.90 : 0.52) * amp;

      const bob = Math.abs(Math.sin(w)) * (isSprinting ? 0.055 : 0.028) * amp;
      this.joints.pelvis.position.y = this._pelvisBaseY + bob;
      this.joints.pelvis.rotation.set(0, Math.sin(w) * 0.07 * amp, Math.cos(w) * 0.025 * amp);

      const forwardLean = post.spineX + (isSprinting ? 0.16 : 0.06) * amp;
      this.joints.spine.rotation.set(forwardLean, -Math.sin(w) * 0.10 * amp, 0);
      this.joints.chest.rotation.set(post.chestX + breath * 0.012, 0, 0);

      const lSin = Math.sin(w);
      const rSin = Math.sin(w + Math.PI);
      // Asymmetric limp cadence when leg is fractured or feet frostbitten
      const lf = THREE.MathUtils.clamp(limpFactor, 0, 1);
      const limpDip = lf > 0.15 ? Math.max(0, rSin) * 0.065 * lf : 0;
      const limpTilt = lf > 0.15 ? Math.max(0, rSin) * 0.10 * lf : 0;
      this.joints.pelvis.position.y = this._pelvisBaseY + bob - limpDip;
      this.joints.pelvis.rotation.z += limpTilt;

      this.joints.leftHip.rotation.set(lSin * stride, 0, 0);
      this.joints.rightHip.rotation.set(rSin * stride * (1 - lf * 0.42), 0, 0);
      this.joints.leftKnee.rotation.set(Math.max(0, -Math.cos(w) * 0.85 * amp + 0.18), 0, 0);
      this.joints.rightKnee.rotation.set(Math.max(0, -Math.cos(w + Math.PI) * 0.85 * amp * (1 - lf * 0.45) + 0.18 + lf * 0.14), 0, 0);

      this.joints.leftShoulder.rotation.set(rSin * armSwing, 0, -post.armZ * 0.85);
      if (isLeadingHorse) {
        this.joints.rightShoulder.rotation.set(-0.34, -0.18, 0.22);
        this.joints.rightElbow.rotation.set(-0.85, 0, -0.10);
      } else {
        this.joints.rightShoulder.rotation.set(lSin * armSwing, 0, post.armZ * 0.85);
        this.joints.rightElbow.rotation.set(-0.28 - Math.max(0, -lSin) * 0.65 * amp, 0, 0);
      }
      this.joints.leftElbow.rotation.set(-0.28 - Math.max(0, -rSin) * 0.65 * amp, 0, 0);

      this.joints.head.rotation.set(
        THREE.MathUtils.clamp(-lookPitch * 0.35 - forwardLean * 0.45, -0.35, 0.35),
        Math.sin(w) * 0.04,
        0
      );
    } else {
      // Calm breathing idle / Character Creator showcase pose
      const sway = Math.sin(t * 0.72) * 0.015;
      this.joints.pelvis.position.y = this._pelvisBaseY + breath * 0.004;
      this.joints.pelvis.rotation.set(0, sway, sway * 0.45);

      this.joints.spine.rotation.set(post.spineX + breath * 0.014, -sway * 0.6, -sway * 0.3);
      this.joints.chest.rotation.set(post.chestX + breath * 0.012, 0, 0);

      this.joints.leftHip.rotation.set(-0.02, -0.06, -0.028);
      this.joints.rightHip.rotation.set(0.02, 0.06, 0.028);
      this.joints.leftKnee.rotation.set(0.03, 0, 0);
      this.joints.rightKnee.rotation.set(0.03, 0, 0);

      this.joints.leftShoulder.rotation.set(post.armX + breath * 0.012, 0, -(post.armZ + breath * 0.008));
      this.joints.leftElbow.rotation.set(post.elbowX, 0, 0.04);
      if (isLeadingHorse) {
        this.joints.rightShoulder.rotation.set(-0.36 + breath * 0.015, -0.18, 0.22);
        this.joints.rightElbow.rotation.set(-0.86, 0, -0.10);
      } else {
        this.joints.rightShoulder.rotation.set(post.armX + breath * 0.012, 0, +(post.armZ + breath * 0.008));
        this.joints.rightElbow.rotation.set(post.elbowX, 0, -0.04);
      }

      if (isCreator) {
        this.joints.head.rotation.set(
          Math.sin(t * 0.65) * 0.025 - post.spineX * 0.45,
          Math.sin(t * 0.42) * 0.055,
          Math.sin(t * 0.51) * 0.018
        );
      } else {
        this.joints.head.rotation.set(
          THREE.MathUtils.clamp(-lookPitch * 0.35 - post.spineX * 0.45, -0.38, 0.38),
          0,
          0
        );
      }
    }

    // Subtle cold shiver micro-tremor when freezing or frostbitten
    if (shiverFactor > 0.12 && !isCreator) {
      const sh = THREE.MathUtils.clamp(shiverFactor, 0, 1);
      const tremA = Math.sin(t * 28.0) * 0.022 * sh;
      const tremB = Math.cos(t * 23.5) * 0.018 * sh;
      this.joints.chest.rotation.z += tremA;
      this.joints.leftShoulder.rotation.x += tremB;
      this.joints.rightShoulder.rotation.x -= tremB;
      this.joints.head.rotation.z += tremA * 0.6;
    }

    // Layer timed & continuous procedural player action animations (mount, forage, panning, triage, drink, whoop, lasso...)
    if (this._actionState) {
      this._applyActionPose(t, lookPitch, lookYawOffset, false);
    }

    if (this._handsUpActive) {
      this._applyHandsUpPose(t);
    } else if (this._drawActive) {
      this._applyDrawPose(lookPitch);
    } else if (this._aimingWeapon) {
      this._applyAimingPose(lookPitch);
    }

    if (!skipVisualExtras) {
      updateClothPanels(this._clothPanels, dt, {
        isMounted: false,
        speed,
        walkCycle: this._walkCycle,
        turnVel,
        animTime: this._animTime,
        isCreator
      });
      this._updateHairPhysics(dt, { speed, turnVel, verticalVel, isMounted: false, isCreator });
    }
  }

  /**
   * Proportion-aware procedural action animation poses.
   * - Scales all crouch/kneel pelvis drops by `this._pelvisBaseY` so short & tall characters keep boots grounded.
   * - Applies `buildFlare` clearance on shoulders based on character build & bulky coats so arms never clip torso.
   * - Animates `joints.head` gaze explicitly so 1st-person eye-tracking follows where the eyes naturally look!
   */
  _applyActionPose(t, lookPitch = 0, lookYawOffset = 0, isMounted = false) {
    const act = this._actionState;
    if (!act || !act.id) return;
    const p = THREE.MathUtils.clamp(act.progress ?? 0, 0, 1);
    const w = THREE.MathUtils.clamp(act.weight ?? 1, 0, 1);
    if (w <= 0.001) return;

    const smooth = (x) => {
      const c = THREE.MathUtils.clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };
    const lerpJoint = (joint, tx, ty, tz, k = w) => {
      joint.rotation.x = THREE.MathUtils.lerp(joint.rotation.x, tx, k);
      joint.rotation.y = THREE.MathUtils.lerp(joint.rotation.y, ty, k);
      joint.rotation.z = THREE.MathUtils.lerp(joint.rotation.z, tz, k);
    };

    // Build & bulky-coat arm clearance so slim & heavy characters both animate cleanly
    const buildMap = { slim: 0.0, athletic: 0.03, average: 0.05, stocky: 0.10, heavy: 0.14 };
    const coatBulk = (this.traits.outfit?.coat && this.traits.outfit.coat !== 'none') ? 0.04 : 0.0;
    const flare = (buildMap[this.traits.build] ?? 0.05) + coatBulk;

    // Anatomical sides on CharacterRig: leftShoulder (+X) = viewer right, rightShoulder (-X) = viewer left.
    // Match existing conventions in _applyAimingPose/_applyDrawPose:
    const rSh = this.joints.leftShoulder;
    const rEl = this.joints.leftElbow;
    const lSh = this.joints.rightShoulder;
    const lEl = this.joints.rightElbow;
    const pel = this.joints.pelvis;
    const sp = this.joints.spine;
    const ch = this.joints.chest;
    const hd = this.joints.head;
    const lHip = this.joints.leftHip;
    const rHip = this.joints.rightHip;
    const lKn = this.joints.leftKnee;
    const rKn = this.joints.rightKnee;

    const id = act.id;

    if (id === 'mount' || id === 'dismount') {
      // Timed horse mount (0->1) or dismount (1->0), side-aware (left or right stirrup) & scaled by horse height!
      const rawU = id === 'mount' ? THREE.MathUtils.clamp((p - 0.24) / 0.76, 0, 1) : (1 - p);
      const isRightSide = act.mountSide === 'right';
      const sSign = isRightSide ? -1 : 1;
      const hScale = THREE.MathUtils.clamp(act.horseHeightScale || 1.0, 0.86, 1.18);
      const stepUp = smooth(rawU / 0.38);
      const legSwing = Math.sin(THREE.MathUtils.clamp((rawU - 0.28) / 0.56, 0, 1) * Math.PI);
      const settle = smooth((rawU - 0.72) / 0.28);

      // Pelvis settles smoothly into riding seat ratio at end of mount
      const targetPelY = THREE.MathUtils.lerp(this._pelvisBaseY, this._pelvisBaseY * 0.22, settle) - stepUp * (1 - settle) * 0.08 * this._pelvisBaseY;
      pel.position.y = THREE.MathUtils.lerp(pel.position.y, targetPelY, w);
      lerpJoint(pel, -0.06 * settle, -0.25 * legSwing * sSign, 0.12 * legSwing * sSign);
      lerpJoint(sp, 0.22 * stepUp * (1 - settle * 0.55), 0.12 * legSwing * sSign, -0.08 * legSwing * sSign);
      lerpJoint(ch, 0.08 * (1 - settle), 0, 0);

      // Stirrup leg steps up first; outer leg swings wide over the horse's croup (mirroring cleanly left vs right!)
      const swingLift = (1.12 + (hScale - 1.0) * 0.45) * legSwing;
      const stirrupHip = isRightSide ? rHip : lHip;
      const stirrupKnee = isRightSide ? rKn : lKn;
      const outerHip = isRightSide ? lHip : rHip;
      const outerKnee = isRightSide ? lKn : rKn;

      lerpJoint(stirrupHip, THREE.MathUtils.lerp(-0.95 * stepUp, -0.68, settle), 0.12 * settle * sSign, -0.34 * settle * sSign);
      lerpJoint(stirrupKnee, THREE.MathUtils.lerp(1.22 * stepUp, 0.78, settle), 0, 0);
      lerpJoint(outerHip, THREE.MathUtils.lerp(-0.15 - swingLift, -0.68, settle), -0.20 * legSwing * sSign, THREE.MathUtils.lerp(0.88 * legSwing * hScale * sSign, 0.34 * sSign, settle));
      lerpJoint(outerKnee, THREE.MathUtils.lerp(0.55 * legSwing, 0.78, settle), 0, 0);

      // Hands grip saddle pommel & cantle as you hoist up, then move to reins
      lerpJoint(lSh, THREE.MathUtils.lerp(-1.05 * stepUp, -0.52, settle), -0.18, 0.16 + flare * 0.5);
      lerpJoint(lEl, THREE.MathUtils.lerp(-0.68, -0.72, settle), 0, -0.12);
      lerpJoint(rSh, THREE.MathUtils.lerp(-0.92 * stepUp, -0.52, settle), 0.18, -(0.18 + flare * 0.5));
      lerpJoint(rEl, THREE.MathUtils.lerp(-0.62, -0.72, settle), 0, 0.12);

      // Eyes glance down at stirrup/saddle while mounting, then level forward onto trail!
      lerpJoint(hd, 0.28 * (1 - settle) * stepUp, -0.22 * legSwing * sSign, 0.05 * legSwing * sSign);
      return;
    }

    if (id === 'forage' || id === 'harvest' || id === 'campfire_pitch' || id === 'campfire_tend' || id === 'roast_stick' || id === 'splint' || id === 'extract_bullet') {
      // Full-body proportional crouch / kneel down to ground
      const inOut = Math.min(smooth(p / 0.22), smooth((1 - p) / 0.22));
      const crouch = inOut * w;
      const isKneel = id === 'campfire_pitch' || id === 'campfire_tend' || id === 'roast_stick' || id === 'splint' || id === 'extract_bullet';
      const dropFrac = isKneel ? 0.46 : 0.40;
      pel.position.y = THREE.MathUtils.lerp(pel.position.y, this._pelvisBaseY * (1 - dropFrac), crouch);

      lerpJoint(pel, 0.14, 0, 0, crouch);
      lerpJoint(sp, isKneel ? 0.44 : 0.52, 0, 0, crouch);
      lerpJoint(ch, 0.16, 0, 0, crouch);
      lerpJoint(lHip, isKneel ? -1.32 : -1.16, 0.12, -0.10, crouch);
      lerpJoint(rHip, isKneel ? -0.95 : -1.16, -0.12, 0.10, crouch);
      lerpJoint(lKn, isKneel ? 2.10 : 1.92, 0, 0, crouch);
      lerpJoint(rKn, isKneel ? 1.85 : 1.92, 0, 0, crouch);

      // Distinct hand choreography per grounded action!
      if (id === 'campfire_pitch') {
        const strike = Math.sin(p * Math.PI * 6);
        lerpJoint(lSh, -1.02, -0.26, 0.16 + flare, crouch);
        lerpJoint(lEl, -0.92, 0, -0.18, crouch);
        lerpJoint(rSh, -1.06 + strike * 0.26, 0.30, -(0.16 + flare), crouch);
        lerpJoint(rEl, -0.98 - strike * 0.28, 0, 0.22, crouch);
        lerpJoint(hd, 0.36 + strike * 0.04, 0, 0, crouch);
      } else if (id === 'campfire_tend') {
        // Reaching forward over campfire stones to set skillet / tin cup / retrieve cooked food
        const reach = Math.sin(p * Math.PI);
        lerpJoint(lSh, -0.82 - reach * 0.32, -0.14, 0.16 + flare, crouch);
        lerpJoint(lEl, -0.68 + reach * 0.18, 0, -0.12, crouch);
        lerpJoint(rSh, -0.88 - reach * 0.42, 0.16, -(0.16 + flare), crouch);
        lerpJoint(rEl, -0.62 + reach * 0.22, 0, 0.12, crouch);
        lerpJoint(hd, 0.38 + reach * 0.06, 0, 0, crouch);
      } else if (id === 'roast_stick') {
        // Kneeling beside fire, slowly turning the roasting stick over the flames!
        const turn = Math.sin(p * Math.PI * 4);
        lerpJoint(lSh, -0.86, -0.18, 0.18 + flare, crouch);
        lerpJoint(lEl, -0.82, 0, -0.14, crouch);
        lerpJoint(rSh, -1.08 + turn * 0.08, 0.18, -(0.16 + flare), crouch);
        lerpJoint(rEl, -0.78 + turn * 0.14, turn * 0.22, 0.14, crouch);
        lerpJoint(hd, 0.36 + turn * 0.03, 0, 0, crouch);
      } else if (id === 'splint' || id === 'extract_bullet') {
        const wrap = Math.sin(p * Math.PI * 5);
        const flinch = id === 'extract_bullet' && p > 0.48 && p < 0.72 ? Math.sin(((p - 0.48) / 0.24) * Math.PI) : 0;
        lerpJoint(lSh, -0.95, -0.22, 0.14 + flare, crouch);
        lerpJoint(lEl, -0.88, 0, -0.16, crouch);
        lerpJoint(rSh, -0.98 + wrap * 0.16, 0.28 + wrap * 0.14, -(0.14 + flare), crouch);
        lerpJoint(rEl, -0.94 - wrap * 0.18, 0, 0.18, crouch);
        lerpJoint(hd, 0.42 - flinch * 0.34, flinch * 0.12, flinch * 0.08, crouch);
      } else {
        // Forage branches/herbs or harvest meat: sweeping two-hand reach toward ground
        const gather = Math.sin(p * Math.PI * 4);
        lerpJoint(lSh, -1.25 + gather * 0.18, -0.16, 0.12 + flare, crouch);
        lerpJoint(lEl, -0.45 - Math.abs(gather) * 0.25, 0, -0.10, crouch);
        lerpJoint(rSh, -1.25 - gather * 0.18, 0.16, -(0.12 + flare), crouch);
        lerpJoint(rEl, -0.45 - Math.abs(gather) * 0.25, 0, 0.10, crouch);
        lerpJoint(hd, 0.34 + gather * 0.05, gather * 0.08, 0, crouch);
      }
      return;
    }

    if (id === 'gold_pan') {
      // Continuous wading/crouching gold-panning swirl synced to the minigame rhythm!
      const swirl = act.panPhase ?? (t * 4.5);
      const sx = Math.sin(swirl);
      const sy = Math.cos(swirl);
      pel.position.y = THREE.MathUtils.lerp(pel.position.y, this._pelvisBaseY * 0.64, w);
      lerpJoint(pel, 0.10, sx * 0.06, 0, w);
      lerpJoint(sp, 0.38, sx * 0.08, sy * 0.03, w);
      lerpJoint(ch, 0.12, sx * 0.06, 0, w);
      lerpJoint(lHip, -0.92, 0.14, -0.12, w);
      lerpJoint(rHip, -0.92, -0.14, 0.12, w);
      lerpJoint(lKn, 1.54, 0, 0, w);
      lerpJoint(rKn, 1.54, 0, 0, w);

      // Both hands hold the wide iron pan in front and swirl it rhythmically
      lerpJoint(lSh, -0.98 + sy * 0.10, -0.22 + sx * 0.14, 0.18 + flare, w);
      lerpJoint(lEl, -0.86 + sx * 0.10, 0, -0.16, w);
      lerpJoint(rSh, -0.98 - sy * 0.10, 0.22 + sx * 0.14, -(0.18 + flare), w);
      lerpJoint(rEl, -0.86 - sx * 0.10, 0, 0.16, w);
      lerpJoint(hd, 0.42 + sy * 0.03, sx * 0.06, 0, w);
      return;
    }

    // --- Upper-Body Overlay Actions (work smoothly on foot OR mounted!) ---
    const env = Math.min(smooth(p / 0.22), smooth((1 - p) / 0.24)) * w;

    if (id === 'drink') {
      // Lift canteen / coffee / whiskey to lips & tilt head back slightly
      const sip = Math.sin(THREE.MathUtils.clamp((p - 0.18) / 0.64, 0, 1) * Math.PI);
      lerpJoint(rSh, -1.48 - sip * 0.26, 0.36, -(0.22 + flare), env);
      lerpJoint(rEl, -1.68 - sip * 0.18, 0, 0.26, env);
      lerpJoint(ch, -0.08 * sip, -0.06 * sip, 0, env);
      lerpJoint(hd, -0.34 * sip, -0.05 * sip, 0.04 * sip, env);
      return;
    }

    if (id === 'eat') {
      // Two rhythmic bites from right hand to mouth
      const chew = Math.abs(Math.sin(p * Math.PI * 2));
      lerpJoint(rSh, -1.12 - chew * 0.38, 0.34, -(0.18 + flare), env);
      lerpJoint(rEl, -1.35 - chew * 0.46, 0, 0.24, env);
      lerpJoint(hd, 0.12 * chew - 0.04, 0.04 * chew, 0, env);
      return;
    }

    if (id === 'bandage' || id === 'poultice' || id === 'salve') {
      // Hold left forearm across chest while right hand wraps/applies dressing
      const wrap = Math.sin(p * Math.PI * 6);
      lerpJoint(sp, (isMounted ? 0.12 : 0.16), 0, 0, env);
      lerpJoint(lSh, -0.86, -0.44, 0.16 + flare, env);
      lerpJoint(lEl, -1.28, 0, -0.22, env);
      lerpJoint(rSh, -0.96 + wrap * 0.16, 0.48 + wrap * 0.18, -(0.18 + flare), env);
      lerpJoint(rEl, -1.38 - wrap * 0.22, 0, 0.24, env);
      lerpJoint(hd, 0.36 + wrap * 0.03, -0.10, 0.04, env);
      return;
    }

    if (id === 'whoop') {
      // Mounted Drover's Whoop ("HYAH!") — throw right arm overhead & wave forward!
      const wave = Math.sin(p * Math.PI * 3.5);
      lerpJoint(ch, 0.14, -0.14, -0.06, env);
      lerpJoint(rSh, -2.72 + wave * 0.28, 0.18, -(0.36 + flare + wave * 0.22), env);
      lerpJoint(rEl, -0.42 - Math.abs(wave) * 0.24, 0, 0.16, env);
      lerpJoint(hd, -0.16, 0.06 * wave, -0.05, env);
      return;
    }

    if (id === 'whistle') {
      // Bring right fingers up to mouth for sharp horse whistle
      lerpJoint(rSh, -1.52, 0.42, -(0.22 + flare), env);
      lerpJoint(rEl, -1.82, 0, 0.24, env);
      lerpJoint(hd, -0.14, 0.08, -0.05, env);
      return;
    }

    if (id === 'lasso_throw') {
      // Overhead rope spin (0..0.55) into snapping forward throw (0.55..1.0)!
      if (p < 0.55) {
        const twirl = (p / 0.55) * Math.PI * 3.5;
        lerpJoint(ch, 0.06, -0.22, 0, env);
        lerpJoint(rSh, -2.45 + Math.sin(twirl) * 0.24, 0.18, -(0.46 + flare + Math.cos(twirl) * 0.24), env);
        lerpJoint(rEl, -0.58 + Math.cos(twirl) * 0.22, 0, 0.18, env);
        lerpJoint(hd, -0.08, 0.12, 0, env);
      } else {
        const cast = smooth((p - 0.55) / 0.45);
        lerpJoint(ch, 0.20 * cast, THREE.MathUtils.lerp(-0.22, 0.28, cast), 0, env);
        lerpJoint(rSh, THREE.MathUtils.lerp(-2.35, -1.18, cast), 0.10, -(0.20 + flare), env);
        lerpJoint(rEl, THREE.MathUtils.lerp(-0.52, -0.18, cast), 0, 0.06, env);
        lerpJoint(hd, 0.06 * cast, -0.08 * cast, 0, env);
      }
      return;
    }

    if (id === 'lasso_yank') {
      // Sharp two-handed lean-back haul to trip charging/fleeing cattle
      const haul = Math.sin(p * Math.PI);
      lerpJoint(sp, -0.24 * haul, 0.16 * haul, 0, env);
      lerpJoint(ch, -0.14 * haul, 0.12 * haul, 0, env);
      lerpJoint(lSh, -0.68 + haul * 0.52, -0.24, 0.22 + flare, env);
      lerpJoint(lEl, -1.18 - haul * 0.35, 0, -0.14, env);
      lerpJoint(rSh, -0.68 + haul * 0.52, 0.24, -(0.22 + flare), env);
      lerpJoint(rEl, -1.18 - haul * 0.35, 0, 0.14, env);
      lerpJoint(hd, -0.14 * haul, -0.08 * haul, 0.04 * haul, env);
    }
  }

  /**
   * Realistic Western gunfighter aiming pose.
   * Note on CharacterRig local axes (+Z = Forward, +Y = Up):
   * - `joints.leftShoulder / leftElbow` (-X) is anatomically the character's RIGHT arm.
   * - `joints.rightShoulder / rightElbow` (+X) is anatomically the character's LEFT arm.
   * Combined shoulder.x + elbow.x = -PI/2 (-1.57 rad) points the forearm & gun barrel level straight ahead!
   */
  _applyAimingPose(lookPitch = 0) {
    const pitchRad = THREE.MathUtils.clamp(lookPitch || 0, -0.85, 0.85);
    const hand = this._aimingHand || 'right';
    const isActivelyAiming = this._aimingReady !== false;

    // Anatomical right arm (-X) vs anatomical left arm (+X)
    const rSh = this.joints.leftShoulder;
    const rEl = this.joints.leftElbow;
    const lSh = this.joints.rightShoulder;
    const lEl = this.joints.rightElbow;

    if (!isActivelyAiming) {
      // Relaxed, non-threatening trail carry pose (weapon in hand, NOT aimed at anyone!):
      if (this._aimingTwoHanded) {
        // Longarm (Carbine / Shotgun) held relaxed diagonally across chest / low-ready
        rSh.rotation.set(-0.42, 0.32, -0.18);
        rEl.rotation.set(-0.62, 0.38, 0.16);
        lSh.rotation.set(-0.34, -0.48, 0.16);
        lEl.rotation.set(-0.78, -0.24, -0.14);
      } else if (hand === 'dual') {
        // Both revolvers held down at sides pointed safely toward the ground
        rSh.rotation.set(-0.14, 0.04, -0.12);
        rEl.rotation.set(-0.24, 0, 0.04);
        lSh.rotation.set(-0.14, -0.04, 0.12);
        lEl.rotation.set(-0.24, 0, -0.04);
      } else if (hand === 'left') {
        // Left-hand revolver relaxed down at side pointing at the ground
        lSh.rotation.set(-0.14, -0.04, 0.12);
        lEl.rotation.set(-0.24, 0, -0.04);
      } else {
        // Right-hand revolver relaxed down at side pointing at the ground
        rSh.rotation.set(-0.14, 0.04, -0.12);
        rEl.rotation.set(-0.24, 0, 0.04);
      }
      return;
    }

    if (this._aimingTwoHanded) {
      // Realistic shouldered longarm (Carbine Rifle / Coach Shotgun):
      // True right arm holds trigger/stock; true left arm reaches across to support the wooden forend
      this.joints.chest.rotation.y += 0.16;
      rSh.rotation.set(-1.24 - pitchRad, 0.18, -0.14);
      rEl.rotation.set(-0.33, 0, 0.06);
      lSh.rotation.set(-1.14 - pitchRad, -0.46, 0.12);
      lEl.rotation.set(-0.56, 0, -0.18);
    } else if (hand === 'dual') {
      // Dual-wielding revolvers: both arms raised steadily with subtle inward aim convergence
      rSh.rotation.set(-1.35 - pitchRad, 0.06, -0.08);
      rEl.rotation.set(-0.22, 0, 0.04);
      lSh.rotation.set(-1.35 - pitchRad, -0.06, 0.08);
      lEl.rotation.set(-0.22, 0, -0.04);
    } else if (hand === 'left') {
      // Left-handed single revolver draw
      this.joints.chest.rotation.y -= 0.10;
      lSh.rotation.set(-1.36 - pitchRad, -0.06, 0.08);
      lEl.rotation.set(-0.21, 0, -0.04);
      rSh.rotation.set(-0.18, 0.06, -0.14);
      rEl.rotation.set(-0.36, 0, 0.06);
    } else {
      // Default right-handed single revolver draw (true right arm at -X!)
      this.joints.chest.rotation.y += 0.10;
      rSh.rotation.set(-1.36 - pitchRad, 0.06, -0.08);
      rEl.rotation.set(-0.21, 0, 0.04);
      lSh.rotation.set(-0.18, -0.06, 0.14);
      lEl.rotation.set(-0.36, 0, -0.06);
    }
  }

  /**
   * Visible firearm draw / holster animation used by BOTH Player and NPCs!
   * - 'holster' / 'left_holster': hand reaches down to hip holster (0..0.45), clears leather & sweeps up (0.45..1.0)
   * - 'sling' / 'scabbard': hand reaches over right shoulder behind back (0..0.48), swings longarm forward (0.48..1.0)
   */
  _applyDrawPose(lookPitch = 0) {
    const p = THREE.MathUtils.clamp(this._drawProgress || 0, 0, 1);
    const smooth = (x) => {
      const c = THREE.MathUtils.clamp(x, 0, 1);
      return c * c * (3 - 2 * c);
    };
    const pitchRad = THREE.MathUtils.clamp(lookPitch || 0, -0.75, 0.75);
    const source = this._drawSource || 'holster';
    const hand = this._drawHand || this._aimingHand || 'right';
    const twoHanded = Boolean(this._drawTwoHanded);
    const isActivelyAiming = this._aimingReady !== false;

    const rSh = this.joints.leftShoulder;
    const rEl = this.joints.leftElbow;
    const lSh = this.joints.rightShoulder;
    const lEl = this.joints.rightElbow;

    if (twoHanded || source === 'sling' || source === 'scabbard') {
      // Longarm draw from back shoulder sling or saddle scabbard
      const grabT = 0.48;
      if (p < grabT) {
        const u = smooth(p / grabT);
        this.joints.chest.rotation.y += u * 0.14;
        // Right arm reaches up and back over shoulder toward slung rifle stock
        rSh.rotation.set(
          THREE.MathUtils.lerp(-0.15, -2.35, u),
          THREE.MathUtils.lerp(0, -0.22, u),
          THREE.MathUtils.lerp(-0.10, -0.32, u)
        );
        rEl.rotation.set(THREE.MathUtils.lerp(-0.22, -1.18, u), 0, 0.08 * u);
        // Left arm rises across chest ready to catch forend
        lSh.rotation.set(THREE.MathUtils.lerp(-0.15, -0.58, u), -0.35 * u, 0.14);
        lEl.rotation.set(THREE.MathUtils.lerp(-0.22, -0.82, u), 0, -0.10 * u);
      } else {
        const u = smooth((p - grabT) / (1 - grabT));
        const endRShX = isActivelyAiming ? (-1.24 - pitchRad) : -0.42;
        const endRElX = isActivelyAiming ? -0.33 : -0.62;
        const endLShX = isActivelyAiming ? (-1.14 - pitchRad) : -0.34;
        const endLElX = isActivelyAiming ? -0.56 : -0.78;
        this.joints.chest.rotation.y += THREE.MathUtils.lerp(0.14, isActivelyAiming ? 0.16 : 0.04, u);
        rSh.rotation.set(
          THREE.MathUtils.lerp(-2.35, endRShX, u),
          THREE.MathUtils.lerp(-0.22, isActivelyAiming ? 0.18 : 0.32, u),
          THREE.MathUtils.lerp(-0.32, -0.16, u)
        );
        rEl.rotation.set(THREE.MathUtils.lerp(-1.18, endRElX, u), isActivelyAiming ? 0 : 0.38 * u, 0.10);
        lSh.rotation.set(
          THREE.MathUtils.lerp(-0.58, endLShX, u),
          THREE.MathUtils.lerp(-0.35, -0.46, u),
          0.14
        );
        lEl.rotation.set(THREE.MathUtils.lerp(-0.82, endLElX, u), 0, -0.16);
      }
      return;
    }

    // Sidearm draw from hip holster (Right, Left, or Dual!)
    const grabT = 0.45;
    const animateSidearmArm = (sh, el, sign) => {
      // sign = +1 for anatomical right (-X), -1 for anatomical left (+X)
      if (p < grabT) {
        const u = smooth(p / grabT);
        // Reach hand down & slightly back to hip holster grip
        sh.rotation.set(
          THREE.MathUtils.lerp(-0.10, 0.38, u),
          0.08 * sign * u,
          -0.26 * sign * u - 0.08 * sign
        );
        el.rotation.set(THREE.MathUtils.lerp(-0.20, -0.78, u), 0, 0.12 * sign * u);
      } else {
        const u = smooth((p - grabT) / (1 - grabT));
        const endShX = isActivelyAiming ? (-1.36 - pitchRad) : -0.14;
        const endElX = isActivelyAiming ? -0.21 : -0.24;
        sh.rotation.set(
          THREE.MathUtils.lerp(0.38, endShX, u),
          THREE.MathUtils.lerp(0.08 * sign, 0.06 * sign, u),
          THREE.MathUtils.lerp(-0.34 * sign, -0.10 * sign, u)
        );
        el.rotation.set(THREE.MathUtils.lerp(-0.78, endElX, u), 0, 0.04 * sign);
      }
    };

    if (hand === 'dual') {
      animateSidearmArm(rSh, rEl, 1);
      animateSidearmArm(lSh, lEl, -1);
    } else if (hand === 'left' || source === 'left_holster') {
      this.joints.chest.rotation.y -= 0.08 * Math.sin(p * Math.PI);
      animateSidearmArm(lSh, lEl, -1);
    } else {
      this.joints.chest.rotation.y += 0.08 * Math.sin(p * Math.PI);
      animateSidearmArm(rSh, rEl, 1);
    }
  }

  /**
   * Unmistakable nervous hands-up surrender pose when held up at gunpoint!
   */
  _applyHandsUpPose(t = 0) {
    const nerv = THREE.MathUtils.clamp(this._handsUpNervousness ?? 0.65, 0, 1);
    const tremble = Math.sin(t * 16.5) * 0.038 * nerv;
    const tremble2 = Math.cos(t * 14.2) * 0.032 * nerv;
    this.joints.spine.rotation.x += 0.06;
    this.joints.chest.rotation.x += 0.04;
    this.joints.leftShoulder.rotation.set(-2.58 + tremble, 0.12, -0.36);
    this.joints.leftElbow.rotation.set(-0.56 + tremble2, 0, 0.18);
    this.joints.rightShoulder.rotation.set(-2.58 - tremble, -0.12, 0.36);
    this.joints.rightElbow.rotation.set(-0.56 - tremble2, 0, -0.18);
  }

  getAnatomicalRightElbow() {
    return this.joints.leftElbow;
  }

  getAnatomicalLeftElbow() {
    return this.joints.rightElbow;
  }

  setAimingPose(active, twoHanded = false, hand = 'right', isActivelyAiming = true) {
    this._aimingWeapon = Boolean(active);
    this._aimingTwoHanded = Boolean(twoHanded);
    this._aimingHand = hand || 'right';
    this._aimingReady = Boolean(isActivelyAiming);
  }

  setDrawPose(active, progress = 0, source = 'holster', twoHanded = false, hand = 'right') {
    this._drawActive = Boolean(active);
    this._drawProgress = THREE.MathUtils.clamp(progress || 0, 0, 1);
    this._drawSource = source || 'holster';
    this._drawTwoHanded = Boolean(twoHanded);
    this._drawHand = hand || 'right';
  }

  setHandsUpPose(active, nervousness = 0.65) {
    this._handsUpActive = Boolean(active);
    this._handsUpNervousness = nervousness;
  }

  dispose() {
    this.hitboxes.dispose();
    this._clearGroup(this.group);
    if (this._faceTex) this._faceTex.dispose();
    if (this._leftEyeTex) this._leftEyeTex.dispose();
    if (this._rightEyeTex) this._rightEyeTex.dispose();
    if (this._shirtTex) this._shirtTex.dispose();
    if (this._pantsTex) this._pantsTex.dispose();
    if (this._coatTex) this._coatTex.dispose();
    if (this._ponchoTex) this._ponchoTex.dispose();
    if (this._fleeceTex) this._fleeceTex.dispose();
    if (this._furTex) this._furTex.dispose();
    if (this._strawTex) this._strawTex.dispose();
    if (this._woollyTex) this._woollyTex.dispose();
    Object.values(this.mats).forEach((m) => m.dispose());
  }
}

export function createCharacterRig(traits) {
  return new CharacterRig(traits);
}
