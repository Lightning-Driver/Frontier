import * as THREE from 'three';

function makeCanvas(w, h, drawFn) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  drawFn(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// Deterministic pseudo-random helper for crisp procedural textures
function mulberry32(seed) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWoodPlankTexture({
  baseHex = '#8d6644',
  grainHex = '#5f4228',
  plankCount = 6,
  horizontal = true,
  seed = 11
} = {}) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, w, h);

    const step = (horizontal ? h : w) / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const shade = (rand() - 0.5) * 26;
      ctx.fillStyle = shade > 0
        ? `rgba(255,235,205,${Math.abs(shade) / 255})`
        : `rgba(20,12,6,${Math.abs(shade) / 255})`;
      if (horizontal) {
        ctx.fillRect(0, i * step, w, step);
      } else {
        ctx.fillRect(i * step, 0, step, h);
      }

      ctx.strokeStyle = grainHex;
      ctx.globalAlpha = 0.22;
      for (let g = 0; g < 6; g++) {
        ctx.lineWidth = 1 + rand() * 1.5;
        ctx.beginPath();
        if (horizontal) {
          const y = i * step + rand() * step;
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(w * 0.33, y + (rand() - 0.5) * 6, w * 0.66, y + (rand() - 0.5) * 6, w, y);
        } else {
          const x = i * step + rand() * step;
          ctx.moveTo(x, 0);
          ctx.bezierCurveTo(x + (rand() - 0.5) * 6, h * 0.33, x + (rand() - 0.5) * 6, h * 0.66, x, h);
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;

      ctx.fillStyle = 'rgba(22, 14, 8, 0.55)';
      if (horizontal) {
        ctx.fillRect(0, i * step, w, 2);
      } else {
        ctx.fillRect(i * step, 0, 2, h);
      }
    }
  });
}

export function createBrickTexture({
  mortarHex = '#8d8375',
  rBase = 148,
  gBase = 68,
  bBase = 52,
  variance = 28,
  rows = 12,
  cols = 6,
  seed = 71
} = {}) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = mortarHex;
    ctx.fillRect(0, 0, w, h);

    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const shift = (rand() - 0.5) * variance;
        const soot = rand() < 0.16 ? -22 : 0;
        const rr = Math.max(20, Math.min(245, Math.round(rBase + shift + soot)));
        const gg = Math.max(18, Math.min(240, Math.round(gBase + shift * 0.7 + soot)));
        const bb = Math.max(16, Math.min(235, Math.round(bBase + shift * 0.6 + soot)));
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(c * cw + offset + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
    }
  });
}

export function createLimestoneTexture(seed = 83) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#9e9586';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const cols = 4;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const tone = 178 + Math.floor((rand() - 0.5) * 24);
        ctx.fillStyle = `rgb(${tone + 6}, ${tone + 1}, ${tone - 12})`;
        ctx.fillRect(c * cw + offset + 1.5, r * rh + 1.5, cw - 3, rh - 3);
      }
    }
  });
}

export function createCobblestoneTexture(seed = 97) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#47423c';
    ctx.fillRect(0, 0, w, h);

    const rows = 14;
    const cols = 10;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.48);
      for (let c = -1; c <= cols; c++) {
        const tone = 92 + Math.floor(rand() * 44);
        const warm = Math.floor((rand() - 0.4) * 14);
        ctx.fillStyle = `rgb(${tone + warm}, ${tone + Math.floor(warm * 0.5)}, ${tone - 5})`;
        const px = c * cw + offset + 1.5;
        const py = r * rh + 1.5;
        const pw = cw - 3;
        const ph = rh - 3;
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, 4);
        ctx.fill();
        // Subtle sunlit top highlight on each cobble
        ctx.fillStyle = 'rgba(255, 245, 228, 0.08)';
        ctx.fillRect(px + 2, py + 1, pw - 4, 2);
      }
    }
  });
}

export function createSidewalkTexture(seed = 109) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#6c665d';
    ctx.fillRect(0, 0, w, h);
    const rows = 4;
    const cols = 4;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const tone = 142 + Math.floor((rand() - 0.5) * 20);
        ctx.fillStyle = `rgb(${tone + 4}, ${tone}, ${tone - 8})`;
        ctx.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  });
}

export function createSlateRoofTexture(seed = 127) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#2c333b';
    ctx.fillRect(0, 0, w, h);
    const rows = 10;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = Math.floor(52 + rand() * 24);
        ctx.fillStyle = `rgb(${v - 2}, ${v + 4}, ${v + 12})`;
        ctx.fillRect(c * cw + offset + 1, r * rh + 1, cw - 2, rh - 2);
        ctx.fillStyle = 'rgba(10,14,18,0.45)';
        ctx.fillRect(c * cw + offset, (r + 1) * rh - 2, cw, 2);
      }
    }
  });
}

export function createCorrugatedIronTexture(seed = 139) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5a6066';
    ctx.fillRect(0, 0, w, h);
    const ribs = 24;
    const rw = w / ribs;
    for (let i = 0; i < ribs; i++) {
      const v = 82 + Math.floor((rand() - 0.5) * 16);
      ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 8})`;
      ctx.fillRect(i * rw, 0, rw * 0.55, h);
      ctx.fillStyle = `rgb(${v - 22}, ${v - 20}, ${v - 16})`;
      ctx.fillRect(i * rw + rw * 0.55, 0, rw * 0.45, h);
    }
    // Horizontal sheet seam
    ctx.fillStyle = 'rgba(20, 18, 16, 0.42)';
    ctx.fillRect(0, h * 0.5, w, 3);
  });
}

export function createShingleTexture(seed = 23) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#4c3a2f';
    ctx.fillRect(0, 0, w, h);
    const rows = 8;
    const cols = 8;
    const rh = h / rows;
    const cw = w / cols;
    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = Math.floor(62 + rand() * 26);
        ctx.fillStyle = `rgb(${v + 16}, ${v + 4}, ${v - 5})`;
        ctx.fillRect(c * cw + offset + 1, r * rh + 1, cw - 2, rh - 2);
        ctx.fillStyle = 'rgba(15,10,8,0.45)';
        ctx.fillRect(c * cw + offset, (r + 1) * rh - 2, cw, 2);
      }
    }
  });
}

export function createStoneTexture(seed = 37) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#5b564e';
    ctx.fillRect(0, 0, w, h);
    const rows = 6;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = -(rand() * 20);
      while (x < w) {
        const sw = 32 + rand() * 34;
        const tone = 92 + Math.floor(rand() * 44);
        ctx.fillStyle = `rgb(${tone + 6}, ${tone + 2}, ${tone - 5})`;
        ctx.fillRect(x + 2, r * rh + 2, sw - 4, rh - 4);
        x += sw;
      }
    }
  });
}

export function createAdobeTexture({ baseR = 198, baseG = 138, baseB = 96, seed = 151 } = {}) {
  const rand = mulberry32(seed);
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = `rgb(${baseR},${baseG},${baseB})`;
    ctx.fillRect(0, 0, w, h);
    // Subtle sun-baked plaster troweling & warm stucco blotches
    for (let i = 0; i < 140; i++) {
      const px = rand() * w;
      const py = rand() * h;
      const rw = 14 + rand() * 38;
      const rh = 8 + rand() * 22;
      const shift = Math.floor((rand() - 0.5) * 26);
      ctx.fillStyle = `rgba(${Math.min(255, Math.max(0, baseR + shift))},${Math.min(255, Math.max(0, baseG + shift))},${Math.min(255, Math.max(0, baseB + shift))},0.28)`;
      ctx.fillRect(px, py, rw, rh);
    }
    // Faint mud-brick horizontal courses showing through weathered stucco
    ctx.fillStyle = 'rgba(78, 42, 24, 0.12)';
    for (let y = 0; y < h; y += 28) {
      ctx.fillRect(0, y, w, 2);
    }
  });
}

export function createRugTexture(primary = '#8d3428', accent = '#d9b166') {
  return makeCanvas(256, 256, (ctx, w, h) => {
    ctx.fillStyle = primary;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);
    ctx.lineWidth = 4;
    ctx.strokeRect(34, 34, w - 68, h - 68);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(w / 2, 62);
    ctx.lineTo(w - 62, h / 2);
    ctx.lineTo(w / 2, h - 62);
    ctx.lineTo(62, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2c221d';
    ctx.beginPath();
    ctx.moveTo(w / 2, 92);
    ctx.lineTo(w - 92, h / 2);
    ctx.lineTo(w / 2, h - 92);
    ctx.lineTo(92, h / 2);
    ctx.closePath();
    ctx.fill();
  });
}

export function createSignTexture(title, subtitle = '', { bg = '#3b281a', border = '#c89b5c', text = '#f5e4c3' } = {}) {
  return makeCanvas(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const baseFontSize = title.length > 18 ? 34 : (subtitle ? 40 : 46);
    ctx.font = `bold ${baseFontSize}px Georgia, serif`;
    ctx.fillText(title, w / 2, subtitle ? h * 0.42 : h * 0.52);

    if (subtitle) {
      ctx.fillStyle = border;
      ctx.font = '600 21px Georgia, serif';
      ctx.fillText(subtitle, w / 2, h * 0.76);
    }
  });
}

// Shared material library to keep draw calls and texture memory minimal across all towns
export function createVillageMaterialLibrary(lighting = null) {
  const weatheredWoodTex = createWoodPlankTexture({ baseHex: '#8b6848', grainHex: '#5a3f28', plankCount: 7, seed: 11 });
  weatheredWoodTex.repeat.set(2, 2);

  const warmTimberTex = createWoodPlankTexture({ baseHex: '#a5794d', grainHex: '#6b492a', plankCount: 6, seed: 19 });
  warmTimberTex.repeat.set(2, 2);

  const darkTimberTex = createWoodPlankTexture({ baseHex: '#5c412d', grainHex: '#332216', plankCount: 6, seed: 29 });
  darkTimberTex.repeat.set(2, 2);

  const paleClapboardTex = createWoodPlankTexture({ baseHex: '#c9bba0', grainHex: '#9c8d72', plankCount: 8, seed: 41 });
  paleClapboardTex.repeat.set(2, 2);

  const blueClapboardTex = createWoodPlankTexture({ baseHex: '#6c7d88', grainHex: '#4b5a64', plankCount: 8, seed: 47 });
  blueClapboardTex.repeat.set(2, 2);

  const sageClapboardTex = createWoodPlankTexture({ baseHex: '#7d8a72', grainHex: '#55614d', plankCount: 8, seed: 51 });
  sageClapboardTex.repeat.set(2, 2);

  const whiteClapboardTex = createWoodPlankTexture({ baseHex: '#ddd6c6', grainHex: '#b8ae9b', plankCount: 8, seed: 57 });
  whiteClapboardTex.repeat.set(2, 2);

  const pineLogTex = createWoodPlankTexture({ baseHex: '#634730', grainHex: '#3d2a1b', plankCount: 5, seed: 63 });
  pineLogTex.repeat.set(2, 2);

  const redBarnTex = createWoodPlankTexture({ baseHex: '#8d3f31', grainHex: '#5a241b', plankCount: 6, horizontal: false, seed: 53 });
  redBarnTex.repeat.set(2, 2);

  const adobeWarmTex = createAdobeTexture({ baseR: 198, baseG: 132, baseB: 92, seed: 151 });
  adobeWarmTex.repeat.set(2, 2);

  const adobeOchreTex = createAdobeTexture({ baseR: 206, baseG: 162, baseB: 112, seed: 163 });
  adobeOchreTex.repeat.set(2, 2);

  const sandstoneTex = createBrickTexture({ rBase: 176, gBase: 118, bBase: 76, mortarHex: '#a88664', rows: 8, cols: 4, seed: 173 });
  sandstoneTex.repeat.set(2, 2);

  const floorBoardTex = createWoodPlankTexture({ baseHex: '#7a593c', grainHex: '#4a331f', plankCount: 8, seed: 61 });
  floorBoardTex.repeat.set(3, 3);

  const shingleTex = createShingleTexture(23);
  shingleTex.repeat.set(3, 2);

  const stoneTex = createStoneTexture(37);
  stoneTex.repeat.set(2, 2);

  const brickRedTex = createBrickTexture({ rBase: 146, gBase: 66, bBase: 50, mortarHex: '#968b7a', seed: 71 });
  brickRedTex.repeat.set(2, 2);

  const brickBrownTex = createBrickTexture({ rBase: 112, gBase: 76, bBase: 56, mortarHex: '#7a7266', seed: 79 });
  brickBrownTex.repeat.set(2, 2);

  const brickSootTex = createBrickTexture({ rBase: 92, gBase: 56, bBase: 46, mortarHex: '#625b54', seed: 89 });
  brickSootTex.repeat.set(2, 2);

  const limestoneTex = createLimestoneTexture(83);
  limestoneTex.repeat.set(2, 2);

  const cobbleTex = createCobblestoneTexture(97);
  cobbleTex.repeat.set(4, 4);

  const sidewalkTex = createSidewalkTexture(109);
  sidewalkTex.repeat.set(3, 3);

  const slateRoofTex = createSlateRoofTexture(127);
  slateRoofTex.repeat.set(3, 2);

  const corrugatedTex = createCorrugatedIronTexture(139);
  corrugatedTex.repeat.set(2, 2);

  const rugRedTex = createRugTexture('#8d3428', '#d9b166');
  const rugBlueTex = createRugTexture('#345269', '#d9c28a');

  // Emissive facade windows for filler buildings (subtle 1865 oil-lamp glow with progressive night curfews!)
  // As the night deepens (21:00 -> 23:00 -> 01:00), windows gradually go dark across town.
  const windowLitEarly = new THREE.MeshStandardMaterial({
    color: 0x262e36,
    emissive: new THREE.Color(0xe68e34),
    emissiveIntensity: 0.0,
    roughness: 0.24,
    metalness: 0.26
  });
  const windowLitMid = new THREE.MeshStandardMaterial({
    color: 0x272f37,
    emissive: new THREE.Color(0xdf822c),
    emissiveIntensity: 0.0,
    roughness: 0.24,
    metalness: 0.24
  });
  const windowLitLate = new THREE.MeshStandardMaterial({
    color: 0x283038,
    emissive: new THREE.Color(0xcf6a20),
    emissiveIntensity: 0.0,
    roughness: 0.26,
    metalness: 0.22
  });
  const windowLitAllNight = new THREE.MeshStandardMaterial({
    color: 0x262e36,
    emissive: new THREE.Color(0xd87b28),
    emissiveIntensity: 0.0,
    roughness: 0.24,
    metalness: 0.24
  });
  const windowDark = new THREE.MeshStandardMaterial({
    color: 0x1e262e,
    roughness: 0.2,
    metalness: 0.34
  });

  const lanternGlass = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: new THREE.Color(0xff9b38),
    emissiveIntensity: 1.5,
    roughness: 0.25
  });
  const lanternGlassAlwaysOn = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: new THREE.Color(0xff9b38),
    emissiveIntensity: 1.5,
    roughness: 0.25
  });
  const gasLampGlobe = new THREE.MeshStandardMaterial({
    color: 0xffe4ad,
    emissive: new THREE.Color(0xffa43c),
    emissiveIntensity: 1.8,
    roughness: 0.22
  });
  const dirtFloor = new THREE.MeshStandardMaterial({
    color: 0x7c6244,
    roughness: 0.98,
    shadowSide: THREE.DoubleSide
  });
  const stoveEmber = new THREE.MeshStandardMaterial({
    color: 0xff5a1f,
    emissive: new THREE.Color(0xff4e14),
    emissiveIntensity: 2.2,
    roughness: 0.4
  });
  const campfireFlame = new THREE.MeshStandardMaterial({
    color: 0xffa834,
    emissive: new THREE.Color(0xff5a14),
    emissiveIntensity: 2.6,
    roughness: 0.3
  });

  if (lighting && lighting.registerEmissiveGlass) {
    // Early evening windows go dark 21:00 - 22:00 and wake gradually 05:05 - 05:55
    lighting.registerEmissiveGlass(windowLitEarly, {
      maxEmissive: 0.46, alwaysOn: false, curfewOffStart: 21.0, curfewOffEnd: 22.0, wakeStart: 5.08, wakeEnd: 5.92
    });
    // Mid-evening windows go dark 22:30 - 23:45 and wake gradually 05:35 - 06:25
    lighting.registerEmissiveGlass(windowLitMid, {
      maxEmissive: 0.40, alwaysOn: false, curfewOffStart: 22.5, curfewOffEnd: 23.75, wakeStart: 5.58, wakeEnd: 6.42
    });
    // Late-night parlors go dark 00:30 - 01:45 and stay dark through dawn
    lighting.registerEmissiveGlass(windowLitLate, {
      maxEmissive: 0.32, alwaysOn: false, curfewOffStart: 0.5, curfewOffEnd: 1.75
    });
    // Rare watchmen/tavern windows stay softly lit all night until daylight
    lighting.registerEmissiveGlass(windowLitAllNight, { maxEmissive: 0.36, alwaysOn: false });
    lighting.registerEmissiveGlass(lanternGlass, { maxEmissive: 2.2, alwaysOn: false });
    lighting.registerEmissiveGlass(lanternGlassAlwaysOn, { maxEmissive: 2.2, alwaysOn: true });
    lighting.registerEmissiveGlass(gasLampGlobe, { maxEmissive: 2.3, alwaysOn: false });
  }

  return {
    woodWeathered: new THREE.MeshStandardMaterial({ map: weatheredWoodTex, roughness: 0.88, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    woodWarm: new THREE.MeshStandardMaterial({ map: warmTimberTex, roughness: 0.84, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    woodDark: new THREE.MeshStandardMaterial({ map: darkTimberTex, roughness: 0.86, metalness: 0.05, shadowSide: THREE.DoubleSide }),
    woodClapboard: new THREE.MeshStandardMaterial({ map: paleClapboardTex, roughness: 0.86, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    woodBlueClapboard: new THREE.MeshStandardMaterial({ map: blueClapboardTex, roughness: 0.86, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    woodSageClapboard: new THREE.MeshStandardMaterial({ map: sageClapboardTex, roughness: 0.86, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    woodWhite: new THREE.MeshStandardMaterial({ map: whiteClapboardTex, roughness: 0.86, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    woodPineLog: new THREE.MeshStandardMaterial({ map: pineLogTex, roughness: 0.90, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    woodRed: new THREE.MeshStandardMaterial({ map: redBarnTex, roughness: 0.86, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    adobeWarm: new THREE.MeshStandardMaterial({ map: adobeWarmTex, roughness: 0.93, metalness: 0.02, shadowSide: THREE.DoubleSide }),
    adobeOchre: new THREE.MeshStandardMaterial({ map: adobeOchreTex, roughness: 0.93, metalness: 0.02, shadowSide: THREE.DoubleSide }),
    sandstone: new THREE.MeshStandardMaterial({ map: sandstoneTex, roughness: 0.92, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    woodFloor: new THREE.MeshStandardMaterial({ map: floorBoardTex, roughness: 0.82, metalness: 0.05, shadowSide: THREE.DoubleSide }),
    shingles: new THREE.MeshStandardMaterial({ map: shingleTex, roughness: 0.92, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    slateRoof: new THREE.MeshStandardMaterial({ map: slateRoofTex, roughness: 0.82, metalness: 0.12, shadowSide: THREE.DoubleSide }),
    corrugatedIron: new THREE.MeshStandardMaterial({ map: corrugatedTex, roughness: 0.62, metalness: 0.45, shadowSide: THREE.DoubleSide }),
    stone: new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.94, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    limestone: new THREE.MeshStandardMaterial({ map: limestoneTex, roughness: 0.88, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    brickRed: new THREE.MeshStandardMaterial({ map: brickRedTex, roughness: 0.9, metalness: 0.03, shadowSide: THREE.DoubleSide }),
    brickBrown: new THREE.MeshStandardMaterial({ map: brickBrownTex, roughness: 0.91, metalness: 0.04, shadowSide: THREE.DoubleSide }),
    brickSoot: new THREE.MeshStandardMaterial({ map: brickSootTex, roughness: 0.93, metalness: 0.05, shadowSide: THREE.DoubleSide }),
    cobblestoneTex: cobbleTex,
    sidewalkTex: sidewalkTex,
    cobblestone: new THREE.MeshStandardMaterial({ map: cobbleTex, roughness: 0.92, metalness: 0.04 }),
    cobblestoneRoad: new THREE.MeshStandardMaterial({
      map: cobbleTex,
      roughness: 0.92,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1
    }),
    sidewalk: new THREE.MeshStandardMaterial({ map: sidewalkTex, roughness: 0.88, metalness: 0.04 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x2d2e30, roughness: 0.55, metalness: 0.72 }),
    railSteel: new THREE.MeshStandardMaterial({ color: 0x565a5e, roughness: 0.42, metalness: 0.82 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc89b44, roughness: 0.35, metalness: 0.82 }),
    copperVerdi: new THREE.MeshStandardMaterial({ color: 0x4f7c6e, roughness: 0.58, metalness: 0.35 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x1f1e20, roughness: 0.95, metalness: 0.08 }),
    hullDark: new THREE.MeshStandardMaterial({ color: 0x24282e, roughness: 0.78, metalness: 0.18 }),
    hullRed: new THREE.MeshStandardMaterial({ color: 0x7c2c24, roughness: 0.82, metalness: 0.10 }),
    clothCream: new THREE.MeshStandardMaterial({ color: 0xdfd3bc, roughness: 0.92 }),
    clothGreen: new THREE.MeshStandardMaterial({ color: 0x455e42, roughness: 0.92 }),
    clothRed: new THREE.MeshStandardMaterial({ color: 0x8f392d, roughness: 0.92 }),
    clothNavy: new THREE.MeshStandardMaterial({ color: 0x2d3f54, roughness: 0.90 }),
    hay: new THREE.MeshStandardMaterial({ color: 0xc9a857, roughness: 0.95 }),
    rugRed: new THREE.MeshStandardMaterial({ map: rugRedTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    rugBlue: new THREE.MeshStandardMaterial({ map: rugBlueTex, roughness: 0.92, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
    glassWarm: new THREE.MeshStandardMaterial({
      color: 0xdce9f2,
      roughness: 0.12,
      metalness: 0.22,
      transparent: true,
      opacity: 0.22
    }),
    windowLitWarm: windowLitMid,
    windowLitAmber: windowLitLate,
    windowLitEarly,
    windowLitMid,
    windowLitLate,
    windowLitAllNight,
    windowDark,
    lanternGlass,
    lanternGlassAlwaysOn,
    gasLampGlobe,
    dirtFloor,
    stoveEmber,
    campfireFlame
  };
}
