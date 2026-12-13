import * as THREE from 'three';
import { BIOME_ORDER, BIOMES, DEFAULT_WORLD_SEED, getMacroWorld } from '../world/macroWorld.js';
import { GROUP_KIND, GROUP_KIND_META, getNpcWorldSimulation } from '../npc/npcWorldSim.js';
import { getGoldPanningClaims } from '../survival/goldPanning.js';

const GRID_W = 800;
const GRID_H = 500;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function createTopoMap(controller, npcSim = null) {
  const sim = npcSim || getNpcWorldSimulation();
  const modal = document.getElementById('topo-map-modal');
  const canvas2d = document.getElementById('topo-canvas-2d');
  const canvas3d = document.getElementById('topo-canvas-3d');
  const stageEl = document.getElementById('topo-stage');
  const inspectorEl = document.getElementById('topo-inspector');
  const seedLabel = document.getElementById('topo-seed-label');
  const statsLabel = document.getElementById('topo-stats-label');
  const legendEl = document.getElementById('topo-legend');
  const btnMode2d = document.getElementById('topo-mode-2d');
  const btnMode3d = document.getElementById('topo-mode-3d');
  const btnSimSpeed = document.getElementById('topo-sim-speed');
  const btnDownload = document.getElementById('topo-download');
  const btnClose = document.getElementById('topo-close');

  const chkBiomes = document.getElementById('topo-layer-biomes');
  const chkContours = document.getElementById('topo-layer-contours');
  const chkRivers = document.getElementById('topo-layer-rivers');
  const chkSettlements = document.getElementById('topo-layer-settlements');
  const chkTribes = document.getElementById('topo-layer-tribes');
  const chkNpcs = document.getElementById('topo-layer-npcs');

  const npcFeedEl = document.getElementById('topo-npc-feed');
  const npcDayEl = document.getElementById('topo-npc-day');
  const npcCensusEl = document.getElementById('topo-npc-census');
  const npcEventsEl = document.getElementById('topo-npc-events');

  if (!modal || !canvas2d || !canvas3d) {
    return { isOpen: () => false, toggle: () => {}, close: () => {}, update: () => {} };
  }

  canvas2d.width = GRID_W;
  canvas2d.height = GRID_H;
  const ctx2d = canvas2d.getContext('2d');

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = GRID_W;
  baseCanvas.height = GRID_H;
  const baseCtx = baseCanvas.getContext('2d');

  let open = false;
  let viewMode = '3d';
  let macroWorld = null;
  let elevGrid = null;
  let lakeMask = null;
  let biomeR = null;
  let biomeG = null;
  let biomeB = null;
  let dirtyBase = true;
  let dirty3D = true;

  const layers = {
    biomes: true,
    contours: true,
    rivers: true,
    settlements: true,
    tribes: true,
    npcs: true
  };

  let glRenderer = null;
  let glScene = null;
  let glCamera = null;
  let reliefGroup = null;
  let npc3DGroup = null;
  let npc3DPool = [];
  let mapTexture = null;
  let animFrameId = null;
  let _npcRedrawAccum = 0;
  let _herdSim = null;

  const orbit = {
    yaw: -0.35,
    pitch: 0.78,
    distance: 46,
    targetX: 0,
    targetZ: 0,
    dragging: false,
    lastX: 0,
    lastY: 0
  };

  if (legendEl) {
    legendEl.innerHTML =
      BIOME_ORDER.map(
        (b) =>
          `<div class="topo-legend-item"><span class="topo-swatch" style="background:${b.swatch}"></span><span>${b.shortName}</span></div>`
      ).join('') +
      `<div class="topo-legend-divider"></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-port">★</span><span>Port</span></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-rail">◆</span><span>Railhead</span></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-town">●</span><span>Town</span></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-native">▲</span><span>Native Village</span></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-landmark">✦</span><span>Wonder</span></div>` +
      `<div class="topo-legend-item"><span class="topo-sym-fall">▼</span><span>Waterfall</span></div>` +
      `<div class="topo-legend-item"><span style="color:#ffd84d">◈</span><span>Gold Claim</span></div>` +
      `<div class="topo-legend-divider"></div>` +
      `<div class="topo-legend-item"><span style="color:#f7d06b">■</span><span>Caravan</span></div>` +
      `<div class="topo-legend-item"><span style="color:#4de3bd">▲</span><span>Native Patrol</span></div>` +
      `<div class="topo-legend-item"><span style="color:#d99652">◆</span><span>Cowboys</span></div>` +
      `<div class="topo-legend-item"><span style="color:#9ec8f5">●</span><span>Miner</span></div>` +
      `<div class="topo-legend-item"><span style="color:#6ea8ff">★</span><span>Marshal</span></div>` +
      `<div class="topo-legend-item"><span style="color:#f25c54">✖</span><span>Outlaw</span></div>`;
  }

  function worldToPixel(wx, wz) {
    const b = macroWorld.bounds;
    const u = (wx - b.minX) / b.width;
    const v = (wz - b.minZ) / b.depth;
    return [u * GRID_W, v * GRID_H];
  }

  function pixelToWorld(px, py) {
    const b = macroWorld.bounds;
    const wx = b.minX + (px / GRID_W) * b.width;
    const wz = b.minZ + (py / GRID_H) * b.depth;
    return [wx, wz];
  }

  function buildWorldData() {
    macroWorld = getMacroWorld();

    elevGrid = new Float32Array(GRID_W * GRID_H);
    lakeMask = new Uint8Array(GRID_W * GRID_H);
    biomeR = new Uint8Array(GRID_W * GRID_H);
    biomeG = new Uint8Array(GRID_W * GRID_H);
    biomeB = new Uint8Array(GRID_W * GRID_H);

    const b = macroWorld.bounds;

    // 1. Sample elevation & smoothly blended 6-biome colors
    for (let py = 0; py < GRID_H; py++) {
      const wz = b.minZ + (py / (GRID_H - 1)) * b.depth;
      const rowOffset = py * GRID_W;
      for (let px = 0; px < GRID_W; px++) {
        const wx = b.minX + (px / (GRID_W - 1)) * b.width;
        const w = macroWorld.getBiomeWeights(wx, wz);
        const h = macroWorld.getBaseElevation(wx, wz, w);
        const idx = rowOffset + px;
        elevGrid[idx] = h;

        if (h <= 0.0) {
          const depthT = clamp(-h / 65, 0, 1);
          biomeR[idx] = Math.round(lerp(66, 20, depthT));
          biomeG[idx] = Math.round(lerp(128, 54, depthT));
          biomeB[idx] = Math.round(lerp(144, 82, depthT));
        } else {
          const elevT = clamp(h / 360, 0, 1);
          const snowT = clamp((h - 305) / 95, 0, 1);

          const cS = BIOMES.easternSeaboard;
          const cB = BIOMES.rollingBorderlands;
          const cF = BIOMES.denseForest;
          const cP = BIOMES.greatPlains;
          const cM = BIOMES.redRockMesas;
          const cK = BIOMES.mountainRidges;

          let r =
            lerp(cS.color[0], cS.highColor[0], clamp(h / 55, 0, 1)) * w.seaboard +
            lerp(cB.color[0], cB.highColor[0], clamp(h / 130, 0, 1)) * w.borderlands +
            lerp(cF.color[0], cF.highColor[0], clamp(h / 145, 0, 1)) * w.forest +
            lerp(cP.color[0], cP.highColor[0], clamp((h - 45) / 80, 0, 1)) * w.plains +
            lerp(cM.color[0], cM.highColor[0], clamp((h - 75) / 170, 0, 1)) * w.mesas +
            lerp(cK.color[0], cK.highColor[0], elevT) * w.mountains;

          let g =
            lerp(cS.color[1], cS.highColor[1], clamp(h / 55, 0, 1)) * w.seaboard +
            lerp(cB.color[1], cB.highColor[1], clamp(h / 130, 0, 1)) * w.borderlands +
            lerp(cF.color[1], cF.highColor[1], clamp(h / 145, 0, 1)) * w.forest +
            lerp(cP.color[1], cP.highColor[1], clamp((h - 45) / 80, 0, 1)) * w.plains +
            lerp(cM.color[1], cM.highColor[1], clamp((h - 75) / 170, 0, 1)) * w.mesas +
            lerp(cK.color[1], cK.highColor[1], elevT) * w.mountains;

          let bl =
            lerp(cS.color[2], cS.highColor[2], clamp(h / 55, 0, 1)) * w.seaboard +
            lerp(cB.color[2], cB.highColor[2], clamp(h / 130, 0, 1)) * w.borderlands +
            lerp(cF.color[2], cF.highColor[2], clamp(h / 145, 0, 1)) * w.forest +
            lerp(cP.color[2], cP.highColor[2], clamp((h - 45) / 80, 0, 1)) * w.plains +
            lerp(cM.color[2], cM.highColor[2], clamp((h - 75) / 170, 0, 1)) * w.mesas +
            lerp(cK.color[2], cK.highColor[2], elevT) * w.mountains;

          // Rich crimson-ochre strata tint inside the Scarlet Gorge canyon walls
          if (w.mesas > 0.35 && h < 110 && wx > -29800 && wx < -18000 && wz > 2200 && wz < 6400) {
            const canyonTint = clamp((110 - h) / 75, 0, 1) * 0.55;
            r = lerp(r, 152, canyonTint);
            g = lerp(g, 64, canyonTint);
            bl = lerp(bl, 44, canyonTint);
          }

          // Lush emerald grass tint inside the hidden Emerald Veil Valley
          const vDist = Math.hypot((wx - macroWorld.hiddenValley.cx) / 1350, (wz - macroWorld.hiddenValley.cz) / 980);
          if (vDist < 1.05) {
            const lushT = (1 - clamp(vDist / 1.05, 0, 1)) * 0.72;
            r = lerp(r, 56, lushT);
            g = lerp(g, 134, lushT);
            bl = lerp(bl, 76, lushT);
          }

          if (w.inlandDist > -40 && w.inlandDist < 360 && h < 9) {
            const sandT = (1 - clamp(h / 9, 0, 1)) * 0.72;
            r = lerp(r, 206, sandT);
            g = lerp(g, 184, sandT);
            bl = lerp(bl, 138, sandT);
          }

          if (snowT > 0) {
            r = lerp(r, 238, snowT * 0.85);
            g = lerp(g, 236, snowT * 0.85);
            bl = lerp(bl, 232, snowT * 0.85);
          }

          biomeR[idx] = clamp(Math.round(r), 0, 255);
          biomeG[idx] = clamp(Math.round(g), 0, 255);
          biomeB[idx] = clamp(Math.round(bl), 0, 255);
        }
      }
    }

    // 2. Carve natural lake basins & flat water surfaces
    for (const lake of macroWorld.lakes) {
      const [cx, cy] = worldToPixel(lake.cx, lake.cz);
      const radPx = Math.ceil((Math.max(lake.rx, lake.rz) * 1.9) / (b.width / GRID_W));
      const ix0 = Math.max(0, Math.floor(cx - radPx));
      const ix1 = Math.min(GRID_W - 1, Math.ceil(cx + radPx));
      const iy0 = Math.max(0, Math.floor(cy - radPx));
      const iy1 = Math.min(GRID_H - 1, Math.ceil(cy + radPx));

      for (let py = iy0; py <= iy1; py++) {
        const wz = b.minZ + (py / (GRID_H - 1)) * b.depth;
        for (let px = ix0; px <= ix1; px++) {
          const wx = b.minX + (px / (GRID_W - 1)) * b.width;
          const lf = macroWorld.getLakeFactor(wx, wz, lake);
          if (lf.normDist >= 1.55) continue;
          const idx = py * GRID_W + px;
          if (lf.inside) {
            lakeMask[idx] = 1;
            elevGrid[idx] = lake.waterY;
          } else {
            const bankT = 1.0 - clamp((lf.normDist - 1.0) / 0.55, 0, 1);
            const smooth = bankT * bankT * (3 - 2 * bankT);
            elevGrid[idx] = lerp(elevGrid[idx], lake.waterY + 1.2, smooth * 0.85);
          }
        }
      }
    }

    // 3. Carve river valleys & gorges directly into elevGrid
    const cellMetersX = b.width / GRID_W;
    const cellMetersZ = b.depth / GRID_H;
    for (const river of macroWorld.rivers) {
      const pts = river.points;
      const valleyRadiusPx = Math.max(4, Math.round((river.widthMeters * 3.8) / cellMetersX));
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.inLake) continue;
        const [cx, cy] = worldToPixel(p.x, p.z);
        const ix0 = Math.max(0, Math.floor(cx - valleyRadiusPx));
        const ix1 = Math.min(GRID_W - 1, Math.ceil(cx + valleyRadiusPx));
        const iy0 = Math.max(0, Math.floor(cy - valleyRadiusPx));
        const iy1 = Math.min(GRID_H - 1, Math.ceil(cy + valleyRadiusPx));

        for (let py = iy0; py <= iy1; py++) {
          const dz = (py - cy) * cellMetersZ;
          for (let px = ix0; px <= ix1; px++) {
            const idx = py * GRID_W + px;
            if (lakeMask[idx]) continue;
            const dx = (px - cx) * cellMetersX;
            const dist = Math.hypot(dx, dz);
            const reach = p.width * 3.6;
            if (dist >= reach) continue;
            const t = 1 - dist / reach;
            const smooth = t * t * (3 - 2 * t);
            const targetY = p.waterY - river.depthMeters * 0.35 * smooth;
            if (elevGrid[idx] > targetY) {
              elevGrid[idx] = lerp(elevGrid[idx], targetY, smooth * 0.82);
            }
          }
        }
      }
    }

    if (seedLabel) seedLabel.textContent = `Seed #${DEFAULT_WORLD_SEED}`;
    if (statsLabel) {
      statsLabel.textContent =
        `40 km × 25 km · 6 Biomes · ${macroWorld.lakes.length} Lakes · ${macroWorld.rivers.length} Rivers · ${macroWorld.tribalTerritories.length} Tribes · ${macroWorld.landmarks.length} Wonders`;
    }

    dirtyBase = true;
    dirty3D = true;
  }

  function renderBaseTexture() {
    const img = baseCtx.createImageData(GRID_W, GRID_H);
    const data = img.data;

    const cellScale = 50.0;
    const lx = -0.62;
    const ly = 0.56;
    const lz = -0.55;

    for (let py = 0; py < GRID_H; py++) {
      const pyUp = Math.max(0, py - 1);
      const pyDn = Math.min(GRID_H - 1, py + 1);
      for (let px = 0; px < GRID_W; px++) {
        const pxL = Math.max(0, px - 1);
        const pxR = Math.min(GRID_W - 1, px + 1);

        const idx = py * GRID_W + px;
        const h = elevGrid[idx];
        const hL = elevGrid[py * GRID_W + pxL];
        const hR = elevGrid[py * GRID_W + pxR];
        const hU = elevGrid[pyUp * GRID_W + px];
        const hD = elevGrid[pyDn * GRID_W + px];

        const dzdx = ((hR - hL) / (2 * cellScale)) * 2.6;
        const dzdz = ((hD - hU) / (2 * cellScale)) * 2.6;
        const invLen = 1 / Math.hypot(-dzdx, 1.0, -dzdz);
        const nx = -dzdx * invLen;
        const ny = 1.0 * invLen;
        const nz = -dzdz * invLen;

        const ndotl = clamp(nx * lx + ny * ly + nz * lz, 0, 1);
        const shade = h <= 0 ? lerp(0.86, 1.08, ndotl) : lerp(0.46, 1.24, ndotl);

        let r, g, b;
        if (layers.rivers && lakeMask[idx]) {
          const isShore =
            !lakeMask[py * GRID_W + pxL] ||
            !lakeMask[py * GRID_W + pxR] ||
            !lakeMask[pyUp * GRID_W + px] ||
            !lakeMask[pyDn * GRID_W + px];
          r = isShore ? 112 : 58;
          g = isShore ? 174 : 138;
          b = isShore ? 196 : 168;
        } else if (layers.biomes) {
          r = biomeR[idx];
          g = biomeG[idx];
          b = biomeB[idx];
          r *= shade;
          g *= shade;
          b *= shade;
        } else if (h <= 0) {
          const dt = clamp(-h / 65, 0, 1);
          r = lerp(84, 34, dt) * shade;
          g = lerp(124, 64, dt) * shade;
          b = lerp(136, 86, dt) * shade;
        } else {
          const ht = clamp(h / 400, 0, 1);
          r = lerp(218, 132, ht) * shade;
          g = lerp(204, 114, ht) * shade;
          b = lerp(172, 92, ht) * shade;
        }

        if (layers.contours && !lakeMask[idx]) {
          const minorStep = 20;
          const majorStep = 80;

          if (h > 0) {
            const cCurr = Math.floor(h / minorStep);
            const cR = Math.floor(hR / minorStep);
            const cD = Math.floor(hD / minorStep);
            if (cCurr !== cR || cCurr !== cD) {
              const mCurr = Math.floor(h / majorStep);
              const mR = Math.floor(hR / majorStep);
              const mD = Math.floor(hD / majorStep);
              const isMajor = mCurr !== mR || mCurr !== mD;
              const ink = isMajor ? 0.42 : 0.17;
              r = lerp(r, 34, ink);
              g = lerp(g, 24, ink);
              b = lerp(b, 16, ink);
            }
          }

          if (h > 0 && (hR <= 0 || hD <= 0 || hL <= 0 || hU <= 0)) {
            r = lerp(r, 24, 0.58);
            g = lerp(g, 38, 0.58);
            b = lerp(b, 46, 0.58);
          }
        }

        const o = idx * 4;
        data[o] = clamp(Math.round(r), 0, 255);
        data[o + 1] = clamp(Math.round(g), 0, 255);
        data[o + 2] = clamp(Math.round(b), 0, 255);
        data[o + 3] = 255;
      }
    }

    baseCtx.putImageData(img, 0, 0);

    // Draw Tribal Territories softly onto base texture so both 2D & 3D relief show homelands
    if (layers.tribes) {
      drawTribalTerritoriesOnContext(baseCtx);
    }

    if (layers.rivers) {
      drawRiversOnContext(baseCtx);
    }

    if (layers.settlements) {
      drawRoutesOnContext(baseCtx);
    }

    dirtyBase = false;
    dirty3D = true;
  }

  function drawTribalTerritoriesOnContext(ctx) {
    ctx.save();
    for (const terr of macroWorld.tribalTerritories) {
      ctx.beginPath();
      terr.polygon.forEach(([wx, wz], idx) => {
        const [px, py] = worldToPixel(wx, wz);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.fillStyle = terr.fill;
      ctx.fill();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = terr.color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRiversOnContext(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    for (const river of macroWorld.rivers) {
      const pts = river.points;
      if (pts.length < 2) continue;

      // Split stroke cleanly at lake edges so rivers stop at lake shorelines & continue on the far shore!
      const segments = [];
      let cur = [];
      for (let i = 0; i < pts.length; i++) {
        if (pts[i].inLake) {
          if (cur.length >= 2) segments.push(cur);
          cur = [];
        } else {
          cur.push(pts[i]);
        }
      }
      if (cur.length >= 2) segments.push(cur);

      const scaleW = river.maxHalfWidth ? clamp(river.maxHalfWidth / 16, 0.75, 1.85) : 1.0;

      for (const seg of segments) {
        ctx.beginPath();
        for (let i = 0; i < seg.length; i++) {
          const [px, py] = worldToPixel(seg[i].x, seg[i].z);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.strokeStyle = 'rgba(18, 42, 54, 0.55)';
        ctx.lineWidth = (river.isTributary ? 2.8 : 3.8) * scaleW;
        ctx.stroke();

        ctx.strokeStyle = '#4aa6c4';
        ctx.lineWidth = (river.isTributary ? 1.6 : 2.4) * scaleW;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(190, 240, 255, 0.45)';
        ctx.lineWidth = (river.isTributary ? 0.6 : 0.9) * scaleW;
        ctx.stroke();
      }
    }

    for (const wf of macroWorld.waterfalls) {
      const [px, py] = worldToPixel(wf.x, wf.z);
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 252, 255, 0.92)';
      ctx.fill();
      ctx.strokeStyle = '#1b5f7a';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawRoutesOnContext(ctx) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = 'rgba(62, 38, 22, 0.72)';
    ctx.lineWidth = 1.5;
    for (const trail of macroWorld.trails) {
      ctx.beginPath();
      trail.forEach(([wx, wz], idx) => {
        const [px, py] = worldToPixel(wx, wz);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    for (const rail of macroWorld.railroads) {
      ctx.setLineDash([]);
      ctx.beginPath();
      rail.forEach(([wx, wz], idx) => {
        const [px, py] = worldToPixel(wx, wz);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = '#1f1915';
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = '#f2d8a7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Subtle bridge tick markers wherever roads or railroads cross rivers
    if (macroWorld.bridges) {
      ctx.setLineDash([]);
      for (const br of macroWorld.bridges) {
        const [px, py] = worldToPixel(br.x, br.z);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.atan2(br.dirZ, br.dirX));
        ctx.fillStyle = br.isRail ? '#d9b474' : '#f2dfba';
        ctx.strokeStyle = '#24180e';
        ctx.lineWidth = 1.2;
        ctx.fillRect(-4.5, -2.2, 9, 4.4);
        ctx.strokeRect(-4.5, -2.2, 9, 4.4);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  let _contractSystem = null;
  let _wagonManager = null;
  let _stableSystem = null;

  function render2D(playerPos = null) {
    if (dirtyBase) renderBaseTexture();

    ctx2d.clearRect(0, 0, GRID_W, GRID_H);
    ctx2d.drawImage(baseCanvas, 0, 0);

    // Subtle 5 km cartographic grid
    ctx2d.save();
    ctx2d.strokeStyle = 'rgba(255, 240, 210, 0.09)';
    ctx2d.lineWidth = 1;
    for (let x = -35000; x <= 0; x += 5000) {
      const [px] = worldToPixel(x, 0);
      ctx2d.beginPath();
      ctx2d.moveTo(px, 0);
      ctx2d.lineTo(px, GRID_H);
      ctx2d.stroke();
    }
    for (let z = -10000; z <= 10000; z += 5000) {
      const [, py] = worldToPixel(0, z);
      ctx2d.beginPath();
      ctx2d.moveTo(0, py);
      ctx2d.lineTo(GRID_W, py);
      ctx2d.stroke();
    }
    ctx2d.restore();

    if (layers.biomes) {
      ctx2d.save();
      ctx2d.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
      ctx2d.textAlign = 'center';
      ctx2d.fillStyle = 'rgba(255, 248, 232, 0.40)';
      const labels = [
        ['MOUNTAIN MINING RIDGES', -32800, -10400],
        ['NORTHERN TIMBERLANDS', -15200, -10600],
        ['RED-ROCK MESAS & BADLANDS', -27600, 10800],
        ['GREAT PLAINS', -13800, 2600],
        ['LONGHORN GRAZING RANGE', -13400, 10900],
        ['ROLLING BORDERLANDS', -4200, 7400],
        ['ATLANTIC', 1900, -8600]
      ];
      for (const [text, wx, wz] of labels) {
        const [px, py] = worldToPixel(wx, wz);
        ctx2d.fillText(text, px, py);
      }
      ctx2d.restore();
    }

    // Native American Territory Labels, Settlements & Exploration Landmarks
    if (layers.tribes) {
      ctx2d.save();
      // Tribal Homeland Headers
      ctx2d.font = 'italic 700 10.5px "Segoe UI", system-ui, sans-serif';
      ctx2d.textAlign = 'center';
      for (const terr of macroWorld.tribalTerritories) {
        const [px, py] = worldToPixel(terr.labelPos[0], terr.labelPos[1]);
        ctx2d.strokeStyle = 'rgba(12, 10, 8, 0.85)';
        ctx2d.lineWidth = 2.8;
        ctx2d.strokeText(terr.name.toUpperCase(), px, py);
        ctx2d.fillStyle = terr.color;
        ctx2d.fillText(terr.name.toUpperCase(), px, py);
      }

      // Native Settlements (Turquoise Tepee/Lodge triangles)
      for (const ns of macroWorld.nativeSettlements) {
        const [px, py] = worldToPixel(ns.x, ns.z);
        ctx2d.beginPath();
        ctx2d.moveTo(px, py - 5.5);
        ctx2d.lineTo(px + 5, py + 4);
        ctx2d.lineTo(px - 5, py + 4);
        ctx2d.closePath();
        ctx2d.fillStyle = '#5ce0c0';
        ctx2d.fill();
        ctx2d.strokeStyle = '#102420';
        ctx2d.lineWidth = 1.5;
        ctx2d.stroke();

        ctx2d.font = '600 9.5px "Segoe UI", sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.strokeStyle = 'rgba(10, 18, 16, 0.9)';
        ctx2d.lineWidth = 2.8;
        ctx2d.strokeText(ns.name, px, py - 8);
        ctx2d.fillStyle = '#aaf7e4';
        ctx2d.fillText(ns.name, px, py - 8);
      }

      // Exploration Landmarks & Wonders (Golden 4-point starburst / Medicine Wheel icon)
      for (const lm of macroWorld.landmarks) {
        const [px, py] = worldToPixel(lm.x, lm.z);
        ctx2d.beginPath();
        if (lm.icon === 'wheel') {
          ctx2d.arc(px, py, 5.2, 0, Math.PI * 2);
          ctx2d.strokeStyle = '#ffdf7a';
          ctx2d.lineWidth = 1.6;
          ctx2d.stroke();
          ctx2d.beginPath();
          ctx2d.moveTo(px - 5, py);
          ctx2d.lineTo(px + 5, py);
          ctx2d.moveTo(px, py - 5);
          ctx2d.lineTo(px, py + 5);
          ctx2d.stroke();
        } else {
          const rOut = 5.5;
          const rIn = 2.0;
          for (let k = 0; k < 8; k++) {
            const ang = (k * Math.PI) / 4;
            const r = k % 2 === 0 ? rOut : rIn;
            const xk = px + Math.cos(ang) * r;
            const yk = py + Math.sin(ang) * r;
            if (k === 0) ctx2d.moveTo(xk, yk);
            else ctx2d.lineTo(xk, yk);
          }
          ctx2d.closePath();
          ctx2d.fillStyle = '#ffdf7a';
          ctx2d.fill();
          ctx2d.strokeStyle = '#261a08';
          ctx2d.lineWidth = 1.2;
          ctx2d.stroke();
        }

        ctx2d.font = 'italic 700 9.5px "Segoe UI", sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.strokeStyle = 'rgba(18, 13, 6, 0.92)';
        ctx2d.lineWidth = 2.8;
        ctx2d.strokeText(`✦ ${lm.name}`, px, py + 13);
        ctx2d.fillStyle = '#ffe596';
        ctx2d.fillText(`✦ ${lm.name}`, px, py + 13);
      }
      ctx2d.restore();
    }

    // Lake & Waterfall labels
    if (layers.rivers) {
      ctx2d.save();
      ctx2d.font = 'italic 600 9px "Segoe UI", system-ui, sans-serif';
      ctx2d.textAlign = 'center';
      for (const lake of macroWorld.lakes) {
        if (lake.id === 'emerald_pool') continue; // Labeled as Emerald Veil Valley landmark
        const [px, py] = worldToPixel(lake.cx, lake.cz);
        ctx2d.strokeStyle = 'rgba(10, 24, 32, 0.85)';
        ctx2d.lineWidth = 2.6;
        ctx2d.strokeText(lake.name, px, py + 3);
        ctx2d.fillStyle = '#bfefff';
        ctx2d.fillText(lake.name, px, py + 3);
      }

      ctx2d.font = '600 9px "Segoe UI", system-ui, sans-serif';
      ctx2d.textAlign = 'left';
      for (const wf of macroWorld.waterfalls) {
        const [px, py] = worldToPixel(wf.x, wf.z);
        ctx2d.fillStyle = '#d8f8ff';
        ctx2d.strokeStyle = 'rgba(10, 24, 32, 0.85)';
        ctx2d.lineWidth = 2.6;
        const label = `▼ ${wf.name} (${wf.dropMeters}m)`;
        ctx2d.strokeText(label, px + 7, py + 3);
        ctx2d.fillText(label, px + 7, py + 3);
      }

      // Specific Rich Gold Panning Claims along rivers & mountain headwaters
      const claims = getGoldPanningClaims();
      for (const cl of claims) {
        const [px, py] = worldToPixel(cl.x, cl.z);
        ctx2d.beginPath();
        ctx2d.moveTo(px, py - 4.5);
        ctx2d.lineTo(px + 4.2, py);
        ctx2d.lineTo(px, py + 4.5);
        ctx2d.lineTo(px - 4.2, py);
        ctx2d.closePath();
        ctx2d.fillStyle = '#ffd84d';
        ctx2d.fill();
        ctx2d.strokeStyle = '#241808';
        ctx2d.lineWidth = 1.4;
        ctx2d.stroke();
      }
      ctx2d.restore();
    }

    if (layers.settlements) {
      ctx2d.save();
      for (const s of macroWorld.settlements) {
        const [px, py] = worldToPixel(s.x, s.z);

        ctx2d.beginPath();
        if (s.tier === 'port_city') {
          ctx2d.arc(px, py, 5.5, 0, Math.PI * 2);
          ctx2d.fillStyle = '#f2b857';
          ctx2d.fill();
          ctx2d.strokeStyle = '#1c1208';
          ctx2d.lineWidth = 1.8;
          ctx2d.stroke();
        } else if (s.tier === 'railhead_town') {
          ctx2d.moveTo(px, py - 5);
          ctx2d.lineTo(px + 5, py);
          ctx2d.lineTo(px, py + 5);
          ctx2d.lineTo(px - 5, py);
          ctx2d.closePath();
          ctx2d.fillStyle = '#f4d99b';
          ctx2d.fill();
          ctx2d.strokeStyle = '#1c1208';
          ctx2d.lineWidth = 1.6;
          ctx2d.stroke();
        } else if (s.tier === 'frontier_settlement') {
          ctx2d.arc(px, py, 3.6, 0, Math.PI * 2);
          ctx2d.fillStyle = '#e8c488';
          ctx2d.fill();
          ctx2d.strokeStyle = '#1c1208';
          ctx2d.lineWidth = 1.4;
          ctx2d.stroke();
        } else {
          ctx2d.moveTo(px, py - 4);
          ctx2d.lineTo(px + 4, py + 3.5);
          ctx2d.lineTo(px - 4, py + 3.5);
          ctx2d.closePath();
          ctx2d.fillStyle = '#d49a6a';
          ctx2d.fill();
          ctx2d.strokeStyle = '#1c1208';
          ctx2d.lineWidth = 1.3;
          ctx2d.stroke();
        }

        ctx2d.font = s.tier === 'port_city' ? '700 10.5px "Segoe UI", sans-serif' : '600 9.5px "Segoe UI", sans-serif';
        ctx2d.textAlign = 'center';
        ctx2d.strokeStyle = 'rgba(15, 11, 8, 0.88)';
        ctx2d.lineWidth = 3;
        ctx2d.strokeText(s.name, px, py - 8);
        ctx2d.fillStyle = s.playable ? '#ffe09e' : '#f4ead8';
        ctx2d.fillText(s.name, px, py - 8);
      }
      ctx2d.restore();
    }

    // Dynamic Off-Screen World NPCs Layer (Caravans, Native Patrols, Cowboys, Lone Miners, Marshals & Outlaws)
    if (layers.npcs && sim) {
      ctx2d.save();
      const groups = sim.groups;
      for (let i = 0; i < groups.length; i++) {
        const g = groups[i];
        const meta = GROUP_KIND_META[g.kind] || { color: '#ffffff' };
        const [px, py] = worldToPixel(g.x, g.z);

        // Faint dotted migration path for active caravans so East -> West movement is unmistakable!
        if (g.kind === GROUP_KIND.CARAVAN && g.route && g.route.points.length >= 2) {
          ctx2d.save();
          ctx2d.beginPath();
          const pts = g.route.points;
          for (let k = 0; k < pts.length; k++) {
            const [rx, ry] = worldToPixel(pts[k][0], pts[k][1]);
            if (k === 0) ctx2d.moveTo(rx, ry);
            else ctx2d.lineTo(rx, ry);
          }
          ctx2d.strokeStyle = 'rgba(247, 208, 107, 0.32)';
          ctx2d.lineWidth = 1.6;
          ctx2d.setLineDash([4, 4]);
          ctx2d.stroke();
          ctx2d.restore();
        }

        // Heading vector arrow
        ctx2d.beginPath();
        ctx2d.moveTo(px, py);
        ctx2d.lineTo(px + g.dirX * 14, py + g.dirZ * 14);
        ctx2d.strokeStyle = meta.color;
        ctx2d.lineWidth = 2.0;
        ctx2d.globalAlpha = 0.85;
        ctx2d.stroke();
        ctx2d.globalAlpha = 1.0;

        // Soft contrast halo behind every group marker so it pops cleanly over any biome
        ctx2d.beginPath();
        ctx2d.arc(px, py, g.mode === 'intercept' ? 10.5 : 8.0, 0, Math.PI * 2);
        ctx2d.fillStyle = g.mode === 'intercept' ? 'rgba(242, 92, 84, 0.35)' : 'rgba(14, 10, 7, 0.55)';
        ctx2d.fill();
        if (g.mode === 'intercept') {
          ctx2d.strokeStyle = 'rgba(242, 92, 84, 0.9)';
          ctx2d.lineWidth = 1.6;
          ctx2d.stroke();
        }

        ctx2d.fillStyle = meta.color;
        ctx2d.strokeStyle = '#120c07';
        ctx2d.lineWidth = 1.6;
        ctx2d.beginPath();
        if (g.kind === GROUP_KIND.CARAVAN) {
          ctx2d.rect(px - 5.5, py - 4.0, 11.0, 8.0);
          ctx2d.fill();
          ctx2d.stroke();
        } else if (g.kind === GROUP_KIND.NATIVE_PATROL) {
          ctx2d.moveTo(px, py - 6.0);
          ctx2d.lineTo(px + 5.5, py + 4.5);
          ctx2d.lineTo(px - 5.5, py + 4.5);
          ctx2d.closePath();
          ctx2d.fill();
          ctx2d.stroke();
        } else if (g.kind === GROUP_KIND.COWBOYS) {
          ctx2d.moveTo(px, py - 5.6);
          ctx2d.lineTo(px + 5.6, py);
          ctx2d.lineTo(px, py + 5.6);
          ctx2d.lineTo(px - 5.6, py);
          ctx2d.closePath();
          ctx2d.fill();
          ctx2d.stroke();
        } else if (g.kind === GROUP_KIND.OUTLAW) {
          ctx2d.moveTo(px - 4.8, py - 4.8);
          ctx2d.lineTo(px + 4.8, py + 4.8);
          ctx2d.moveTo(px + 4.8, py - 4.8);
          ctx2d.lineTo(px - 4.8, py + 4.8);
          ctx2d.strokeStyle = '#120c07';
          ctx2d.lineWidth = 4.2;
          ctx2d.stroke();
          ctx2d.strokeStyle = meta.color;
          ctx2d.lineWidth = 2.2;
          ctx2d.stroke();
        } else {
          ctx2d.arc(px, py, g.kind === GROUP_KIND.MINER ? 4.2 : 5.0, 0, Math.PI * 2);
          ctx2d.fill();
          ctx2d.stroke();
        }

        // Tiny crisp member count beside each group marker
        ctx2d.font = '700 8.5px "Segoe UI", sans-serif';
        ctx2d.textAlign = 'left';
        ctx2d.strokeStyle = 'rgba(12, 9, 6, 0.92)';
        ctx2d.lineWidth = 2.6;
        ctx2d.strokeText(String(g.memberIds.length), px + 7.5, py + 3);
        ctx2d.fillStyle = meta.color;
        ctx2d.fillText(String(g.memberIds.length), px + 7.5, py + 3);
      }
      ctx2d.restore();
    }

    // Finite Wildlife & Cattle Herds Layer (Buffalo, Wild Longhorns, Wild Horses & Your Branded Herd!)
    if (layers.npcs && _herdSim && Array.isArray(_herdSim.herds)) {
      ctx2d.save();
      for (let i = 0; i < _herdSim.herds.length; i++) {
        const h = _herdSim.herds[i];
        let live = 0;
        for (let k = 0; k < h.animals.length; k++) if (!h.animals[k].dead) live++;
        if (live === 0) continue;
        // Ranch cowboy herds already show on the Cowboy Herd marker, so show a tiny head count badge on them
        if (h.cowboyGroupId != null && !h.isPlayerHerd) continue;
        const [hx, hy] = worldToPixel(h.x, h.z);
        ctx2d.beginPath();
        if (h.isPlayerHerd) {
          ctx2d.arc(hx, hy, 5.6, 0, Math.PI * 2);
          ctx2d.fillStyle = '#ffe066';
          ctx2d.strokeStyle = '#1f1206';
          ctx2d.lineWidth = 1.8;
          ctx2d.fill();
          ctx2d.stroke();
          ctx2d.font = '700 8.5px "Segoe UI", sans-serif';
          ctx2d.textAlign = 'left';
          ctx2d.fillStyle = '#ffe066';
          ctx2d.fillText(`★ Herd (${live})`, hx + 7.5, hy + 3);
        } else if (h.species === 'wild_horse') {
          ctx2d.arc(hx, hy, 3.6, 0, Math.PI * 2);
          ctx2d.fillStyle = '#f5ede0';
          ctx2d.strokeStyle = '#2c1e12';
          ctx2d.lineWidth = 1.2;
          ctx2d.fill();
          ctx2d.stroke();
        } else if (h.species === 'buffalo') {
          ctx2d.arc(hx, hy, 4.1, 0, Math.PI * 2);
          ctx2d.fillStyle = '#6c4226';
          ctx2d.strokeStyle = '#f4d9b5';
          ctx2d.lineWidth = 1.0;
          ctx2d.fill();
          ctx2d.stroke();
        } else {
          // Wild Maverick Longhorn Cattle
          ctx2d.arc(hx, hy, 3.8, 0, Math.PI * 2);
          ctx2d.fillStyle = '#c88042';
          ctx2d.strokeStyle = '#1c1208';
          ctx2d.lineWidth = 1.1;
          ctx2d.fill();
          ctx2d.stroke();
        }
      }
      ctx2d.restore();
    }

    const activeContract = _contractSystem?.getActiveContract?.();
    if (activeContract && activeContract.status === 'active') {
      const [cx, cy] = worldToPixel(activeContract.destX, activeContract.destZ);
      ctx2d.save();
      ctx2d.beginPath();
      ctx2d.arc(cx, cy, 10, 0, Math.PI * 2);
      ctx2d.strokeStyle = '#ffd166';
      ctx2d.lineWidth = 2.2;
      ctx2d.setLineDash([4, 3]);
      ctx2d.stroke();
      ctx2d.setLineDash([]);
      ctx2d.font = '700 9.5px "Segoe UI", sans-serif';
      ctx2d.textAlign = 'center';
      ctx2d.strokeStyle = 'rgba(12, 9, 6, 0.94)';
      ctx2d.lineWidth = 3;
      ctx2d.strokeText(`★ ${activeContract.title}`, cx, cy - 14);
      ctx2d.fillStyle = '#ffd166';
      ctx2d.fillText(`★ ${activeContract.title}`, cx, cy - 14);
      ctx2d.restore();
    }

    // Owned / Rented Player Wagons & Extra Owned Horses (so you never lose where you parked!)
    if (_wagonManager?.getOwnedOrRentedWagons) {
      const pWagons = _wagonManager.getOwnedOrRentedWagons();
      if (pWagons.length > 0) {
        ctx2d.save();
        for (let i = 0; i < pWagons.length; i++) {
          const w = pWagons[i];
          const [wx, wy] = worldToPixel(w.position.x, w.position.z);
          ctx2d.fillStyle = w.isRented ? '#7be0a5' : '#f5b041';
          ctx2d.strokeStyle = '#1a120a';
          ctx2d.lineWidth = 1.4;
          ctx2d.fillRect(wx - 4, wy - 4, 8, 8);
          ctx2d.strokeRect(wx - 4, wy - 4, 8, 8);
          ctx2d.font = '700 8px "Segoe UI", sans-serif';
          ctx2d.textAlign = 'left';
          ctx2d.fillStyle = '#fff3d6';
          ctx2d.fillText(w.isRented ? 'Rented Wagon' : 'My Wagon', wx + 6, wy + 3);
        }
        ctx2d.restore();
      }
    }
    if (_stableSystem?.playerExtraHorses?.length) {
      ctx2d.save();
      for (let i = 0; i < _stableSystem.playerExtraHorses.length; i++) {
        const h = _stableSystem.playerExtraHorses[i];
        const [hx, hy] = worldToPixel(h.position.x, h.position.z);
        ctx2d.beginPath();
        ctx2d.arc(hx, hy, 3.2, 0, Math.PI * 2);
        ctx2d.fillStyle = h.isDelivery ? '#7be0a5' : '#e0a96d';
        ctx2d.fill();
        ctx2d.strokeStyle = '#1a120a';
        ctx2d.lineWidth = 1.1;
        ctx2d.stroke();
      }
      ctx2d.restore();
    }

    if (playerPos) {
      const [px, py] = worldToPixel(playerPos.x, playerPos.z);
      ctx2d.save();
      ctx2d.beginPath();
      ctx2d.arc(px, py, 7, 0, Math.PI * 2);
      ctx2d.fillStyle = 'rgba(255, 92, 64, 0.35)';
      ctx2d.fill();
      ctx2d.beginPath();
      ctx2d.arc(px, py, 3.2, 0, Math.PI * 2);
      ctx2d.fillStyle = '#ff5c40';
      ctx2d.fill();
      ctx2d.strokeStyle = '#fff5e0';
      ctx2d.lineWidth = 1.4;
      ctx2d.stroke();
      ctx2d.restore();
    }

    drawMapChrome(ctx2d);
  }

  function drawMapChrome(ctx) {
    ctx.save();
    const barX = 18;
    const barY = GRID_H - 20;
    const barW = 100;
    ctx.fillStyle = 'rgba(16, 12, 9, 0.68)';
    ctx.fillRect(barX - 8, barY - 18, barW + 16, 28);
    ctx.strokeStyle = 'rgba(241, 198, 129, 0.45)';
    ctx.strokeRect(barX - 8, barY - 18, barW + 16, 28);
    ctx.fillStyle = '#f4ead8';
    ctx.fillRect(barX, barY, barW * 0.5, 4);
    ctx.fillStyle = '#a88450';
    ctx.fillRect(barX + barW * 0.5, barY, barW * 0.5, 4);
    ctx.font = '600 10px "Segoe UI", sans-serif';
    ctx.fillStyle = '#f4ead8';
    ctx.textAlign = 'left';
    ctx.fillText('0', barX, barY - 5);
    ctx.textAlign = 'right';
    ctx.fillText('5 km', barX + barW, barY - 5);

    const cx = GRID_W - 34;
    const cy = 34;
    ctx.beginPath();
    ctx.arc(cx, cy, 20, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(16, 12, 9, 0.68)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(241, 198, 129, 0.45)';
    ctx.stroke();

    ctx.fillStyle = '#f1c681';
    ctx.beginPath();
    ctx.moveTo(cx, cy - 13);
    ctx.lineTo(cx + 4, cy);
    ctx.lineTo(cx - 4, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(244, 234, 216, 0.5)';
    ctx.beginPath();
    ctx.moveTo(cx, cy + 13);
    ctx.lineTo(cx + 4, cy);
    ctx.lineTo(cx - 4, cy);
    ctx.closePath();
    ctx.fill();

    ctx.font = '700 9px "Segoe UI", sans-serif';
    ctx.fillStyle = '#f7d59c';
    ctx.textAlign = 'center';
    ctx.fillText('N', cx, cy - 14);
    ctx.fillStyle = 'rgba(244, 234, 216, 0.7)';
    ctx.fillText('W', cx - 13, cy + 3);
    ctx.fillText('E', cx + 13, cy + 3);
    ctx.restore();
  }

  // --- Interactive 3D Topographic Relief Builder ---
  function init3DIfNeeded() {
    if (glRenderer) return;

    glRenderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, alpha: true, preserveDrawingBuffer: true });
    glRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    glScene = new THREE.Scene();
    glScene.background = new THREE.Color(0x14110e);

    glCamera = new THREE.PerspectiveCamera(40, GRID_W / GRID_H, 0.1, 250);

    const hemi = new THREE.HemisphereLight(0xfff1d8, 0x3b2c20, 0.95);
    glScene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffebc8, 1.35);
    sun.position.set(-28, 34, -22);
    glScene.add(sun);

    const rim = new THREE.DirectionalLight(0x7ca6c4, 0.35);
    rim.position.set(24, 14, 20);
    glScene.add(rim);

    reliefGroup = new THREE.Group();
    glScene.add(reliefGroup);

    // Tall, unmistakable 3D glowing moving beacons (stem + floating orb) for live off-screen frontier NPCs!
    npc3DGroup = new THREE.Group();
    glScene.add(npc3DGroup);
    const orbGeo = new THREE.SphereGeometry(0.42, 10, 8);
    const stemGeo = new THREE.CylinderGeometry(0.06, 0.06, 1.35, 6);
    for (let i = 0; i < 40; i++) {
      const holder = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: 0xf7d06b, emissive: 0xf7d06b, emissiveIntensity: 0.95, roughness: 0.2 });
      const stem = new THREE.Mesh(stemGeo, mat);
      stem.position.y = 0.68;
      const orb = new THREE.Mesh(orbGeo, mat);
      orb.position.y = 1.48;
      holder.add(stem, orb);
      holder.userData.mat = mat;
      holder.visible = false;
      npc3DGroup.add(holder);
      npc3DPool.push(holder);
    }

    canvas3d.addEventListener('pointerdown', (e) => {
      orbit.dragging = true;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      canvas3d.setPointerCapture(e.pointerId);
    });
    canvas3d.addEventListener('pointermove', (e) => {
      if (!orbit.dragging) return;
      const dx = e.clientX - orbit.lastX;
      const dy = e.clientY - orbit.lastY;
      orbit.lastX = e.clientX;
      orbit.lastY = e.clientY;
      orbit.yaw -= dx * 0.007;
      orbit.pitch = clamp(orbit.pitch + dy * 0.006, 0.28, 1.48);
    });
    canvas3d.addEventListener('pointerup', (e) => {
      orbit.dragging = false;
      try {
        canvas3d.releasePointerCapture(e.pointerId);
      } catch (_) {}
    });
    canvas3d.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        orbit.distance = clamp(orbit.distance + e.deltaY * 0.03, 18, 72);
      },
      { passive: false }
    );
  }

  function rebuild3DMesh() {
    init3DIfNeeded();
    if (dirtyBase) renderBaseTexture();

    while (reliefGroup.children.length > 0) {
      const child = reliefGroup.children.pop();
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else child.material.dispose();
      }
    }
    if (mapTexture) mapTexture.dispose();

    mapTexture = new THREE.CanvasTexture(baseCanvas);
    mapTexture.colorSpace = THREE.SRGBColorSpace;
    mapTexture.anisotropy = 4;

    const mapW = 40;
    const mapD = 25;
    const segX = 240;
    const segZ = 150;
    const vertScale = 0.0145;

    const geo = new THREE.PlaneGeometry(mapW, mapD, segX, segZ);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const sx = pos.getX(i);
      const sz = pos.getZ(i);
      const u = (sx + mapW * 0.5) / mapW;
      const v = (sz + mapD * 0.5) / mapD;
      const gx = clamp(Math.round(u * (GRID_W - 1)), 0, GRID_W - 1);
      const gy = clamp(Math.round(v * (GRID_H - 1)), 0, GRID_H - 1);
      const h = elevGrid[gy * GRID_W + gx];
      pos.setY(i, h <= 0 ? Math.max(-0.25, h * 0.004) : h * vertScale);
    }
    geo.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      map: mapTexture,
      roughness: 0.88,
      metalness: 0.04
    });
    const terrainMesh = new THREE.Mesh(geo, mat);
    reliefGroup.add(terrainMesh);

    const plinthGeo = new THREE.BoxGeometry(mapW + 0.6, 1.4, mapD + 0.6);
    const plinthMat = new THREE.MeshStandardMaterial({ color: 0x2b2017, roughness: 0.9 });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.y = -0.98;
    reliefGroup.add(plinth);

    const b = macroWorld.bounds;
    const to3D = (wx, wz) => {
      const u = (wx - b.minX) / b.width;
      const v = (wz - b.minZ) / b.depth;
      const gx = clamp(Math.round(u * (GRID_W - 1)), 0, GRID_W - 1);
      const gy = clamp(Math.round(v * (GRID_H - 1)), 0, GRID_H - 1);
      const h = Math.max(0, elevGrid[gy * GRID_W + gx]);
      return [u * mapW - mapW * 0.5, h * vertScale, v * mapD - mapD * 0.5];
    };

    if (layers.settlements) {
      const pinGeo = new THREE.ConeGeometry(0.24, 0.9, 6);
      pinGeo.rotateX(Math.PI);
      const headGeo = new THREE.SphereGeometry(0.21, 10, 8);
      for (const s of macroWorld.settlements) {
        const [x3, y3, z3] = to3D(s.x, s.z);
        const color =
          s.tier === 'port_city' ? 0xf2b857 : s.tier === 'railhead_town' ? 0xf5dfaa : s.tier === 'frontier_settlement' ? 0xe49d62 : 0xc97b5d;
        const pinMat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.4 });
        const pin = new THREE.Mesh(pinGeo, pinMat);
        pin.position.set(x3, y3 + 0.5, z3);
        reliefGroup.add(pin);
        const head = new THREE.Mesh(headGeo, pinMat);
        head.position.set(x3, y3 + 1.02, z3);
        reliefGroup.add(head);
      }
    }

    if (layers.tribes) {
      // Turquoise Lodge/Tepee markers for Native American settlements
      const lodgeGeo = new THREE.ConeGeometry(0.32, 0.85, 5);
      const lodgeMat = new THREE.MeshStandardMaterial({
        color: 0x5ce0c0,
        emissive: 0x2ba88c,
        emissiveIntensity: 0.35,
        roughness: 0.4
      });
      for (const ns of macroWorld.nativeSettlements) {
        const [x3, y3, z3] = to3D(ns.x, ns.z);
        const lodge = new THREE.Mesh(lodgeGeo, lodgeMat);
        lodge.position.set(x3, y3 + 0.42, z3);
        reliefGroup.add(lodge);
      }

      // Golden Octahedron beacons for Exploration Landmarks & Wonders
      const wonderGeo = new THREE.OctahedronGeometry(0.34, 0);
      const wonderMat = new THREE.MeshStandardMaterial({
        color: 0xffdf7a,
        emissive: 0xd99b26,
        emissiveIntensity: 0.45,
        roughness: 0.25
      });
      for (const lm of macroWorld.landmarks) {
        const [x3, y3, z3] = to3D(lm.x, lm.z);
        const beacon = new THREE.Mesh(wonderGeo, wonderMat);
        beacon.position.set(x3, y3 + 0.85, z3);
        reliefGroup.add(beacon);
      }
    }

    if (layers.rivers) {
      const wfGeo = new THREE.CylinderGeometry(0.15, 0.24, 0.8, 8);
      const wfMat = new THREE.MeshStandardMaterial({
        color: 0x7ce8ff,
        emissive: 0x4bc8f0,
        emissiveIntensity: 0.45,
        roughness: 0.2
      });
      for (const wf of macroWorld.waterfalls) {
        const [x3, y3, z3] = to3D(wf.x, wf.z);
        const marker = new THREE.Mesh(wfGeo, wfMat);
        marker.position.set(x3, y3 + 0.42, z3);
        reliefGroup.add(marker);
      }
    }

    dirty3D = false;
  }

  function resize3D() {
    if (!glRenderer || !stageEl) return;
    const rect = stageEl.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect.width));
    const h = Math.max(240, Math.floor(rect.height));
    glRenderer.setSize(w, h, false);
    glCamera.aspect = w / h;
    glCamera.updateProjectionMatrix();
  }

  function sync3DNpcBeacons() {
    if (!npc3DGroup || !macroWorld || !elevGrid) return;
    const showNpcs = Boolean(layers.npcs && sim);
    npc3DGroup.visible = showNpcs;
    if (!showNpcs) return;

    const b = macroWorld.bounds;
    const mapW = 40;
    const mapD = 25;
    const vertScale = 0.0145;
    const groups = sim.groups;
    for (let i = 0; i < npc3DPool.length; i++) {
      const holder = npc3DPool[i];
      if (i < groups.length) {
        const g = groups[i];
        const meta = GROUP_KIND_META[g.kind] || { color: '#ffffff' };
        const u = (g.x - b.minX) / b.width;
        const v = (g.z - b.minZ) / b.depth;
        const gx = clamp(Math.round(u * (GRID_W - 1)), 0, GRID_W - 1);
        const gy = clamp(Math.round(v * (GRID_H - 1)), 0, GRID_H - 1);
        const h = Math.max(0, elevGrid[gy * GRID_W + gx]);
        holder.position.set(u * mapW - mapW * 0.5, h * vertScale, v * mapD - mapD * 0.5);
        holder.userData.mat.color.set(meta.color);
        holder.userData.mat.emissive.set(meta.color);
        holder.scale.setScalar(g.kind === GROUP_KIND.CARAVAN ? 1.18 : g.kind === GROUP_KIND.MINER ? 0.85 : 1.0);
        holder.visible = true;
      } else {
        holder.visible = false;
      }
    }
  }

  function refreshNpcFeed() {
    if (!npcFeedEl) return;
    const show = Boolean(open && layers.npcs && sim);
    npcFeedEl.classList.toggle('visible', show);
    if (!show) return;

    const sum = sim.getSummary();
    if (npcDayEl) {
      npcDayEl.textContent = `Day ${sum.simTime.day} · ${sum.simTime.clock} (${sim.simSpeedMult}×)`;
    }
    if (npcCensusEl) {
      npcCensusEl.textContent =
        `Pool ${sum.poolSize} IDs · Settled ${sum.settled} · Roaming ${sum.roaming} (${sum.activeGroups} groups) · Reserve ${sum.dormant} · Ships ${sum.shipsArrived}`;
    }
    if (npcEventsEl) {
      const top = sim.events.slice(0, 5);
      npcEventsEl.innerHTML = top
        .map(
          (ev) =>
            `<div class="topo-npc-ev ev-${ev.kind}"><span class="ev-time">D${ev.day} ${ev.clock}</span>${ev.text}</div>`
        )
        .join('');
    }
  }

  function render3DLoop() {
    if (!open || viewMode !== '3d') {
      animFrameId = null;
      return;
    }
    animFrameId = requestAnimationFrame(render3DLoop);
    if (dirty3D) rebuild3DMesh();
    sync3DNpcBeacons();

    const r = orbit.distance;
    const cosP = Math.cos(orbit.pitch);
    glCamera.position.set(
      orbit.targetX + Math.sin(orbit.yaw) * cosP * r,
      Math.sin(orbit.pitch) * r,
      orbit.targetZ + Math.cos(orbit.yaw) * cosP * r
    );
    glCamera.lookAt(orbit.targetX, 0.8, orbit.targetZ);
    glRenderer.render(glScene, glCamera);
  }

  function refreshView() {
    if (!macroWorld) buildWorldData();
    if (dirtyBase) renderBaseTexture();

    const is3d = viewMode === '3d';
    canvas2d.style.display = is3d ? 'none' : 'block';
    canvas3d.style.display = is3d ? 'block' : 'none';
    btnMode2d?.classList.toggle('active', !is3d);
    btnMode3d?.classList.toggle('active', is3d);
    refreshNpcFeed();

    if (is3d) {
      if (dirty3D) rebuild3DMesh();
      sync3DNpcBeacons();
      resize3D();
      if (!animFrameId) render3DLoop();
      if (inspectorEl) {
        inspectorEl.textContent = '3D Relief View — Drag to orbit & tilt · Scroll to zoom · Switch to 2D Topographic to hover groups, town populations & fast travel';
      }
    } else {
      render2D(controller?.position || null);
      if (inspectorEl) {
        inspectorEl.textContent = '2D Topographic — Hover moving groups or towns to inspect live NPCs · Click anywhere to Fast Travel';
      }
    }
  }

  // Hover inspection on 2D topographic map
  canvas2d.addEventListener('mousemove', (e) => {
    if (!macroWorld || viewMode !== '2d') return;
    const rect = canvas2d.getBoundingClientRect();
    const px = clamp(((e.clientX - rect.left) / rect.width) * GRID_W, 0, GRID_W - 1);
    const py = clamp(((e.clientY - rect.top) / rect.height) * GRID_H, 0, GRID_H - 1);
    const [wx, wz] = pixelToWorld(px, py);
    const ix = Math.round(px);
    const iy = Math.round(py);
    const elev = Math.round(elevGrid[iy * GRID_W + ix]);
    const info = macroWorld.samplePoint(wx, wz);

    let nearby = '';
    if (layers.npcs && sim) {
      let closestG = null;
      let bestGDist = 1200;
      for (let i = 0; i < sim.groups.length; i++) {
        const g = sim.groups[i];
        const d = Math.hypot(wx - g.x, wz - g.z);
        if (d < bestGDist) {
          bestGDist = d;
          closestG = g;
        }
      }
      if (closestG) {
        const meta = GROUP_KIND_META[closestG.kind] || { label: closestG.kind };
        const st = sim.registry.computeGroupStats(closestG.memberIds);
        const pct = Math.round(closestG.progress * 100);
        const modeTag = closestG.mode === 'intercept' ? ' [Chasing Rumor]' : closestG.mode === 'retreat' ? ' [Backing Off]' : '';
        nearby = ` · ${meta.label}: ${closestG.name} (${st.count} NPCs · ${closestG.speed.toFixed(1)} m/s · Power ${Math.round(st.power)} · Cargo ${closestG.cargoValue} · ${pct}%)${modeTag}`;
      }
    }
    if (!nearby) {
      for (const lm of macroWorld.landmarks) {
        if (Math.hypot(wx - lm.x, wz - lm.z) < 1500) {
          nearby = ` · ✦ ${lm.name} (${lm.kind}) — ${lm.description}`;
          break;
        }
      }
    }
    if (!nearby) {
      for (const ns of macroWorld.nativeSettlements) {
        if (Math.hypot(wx - ns.x, wz - ns.z) < 1400) {
          const popNote = sim ? ` · Pop: ${sim.getSettlementPopulation(ns.id)}` : '';
          nearby = ` · ▲ ${ns.name} (${ns.tierLabel}${popNote})`;
          break;
        }
      }
    }
    if (!nearby && lakeMask[iy * GRID_W + ix]) {
      for (const lake of macroWorld.lakes) {
        if (macroWorld.getLakeFactor(wx, wz, lake).inside) {
          nearby = ` · ${lake.name} (${lake.kind})`;
          break;
        }
      }
    }
    if (!nearby) {
      for (const s of macroWorld.settlements) {
        if (Math.hypot(wx - s.x, wz - s.z) < 1400) {
          const popNote = sim ? ` · Pop: ${sim.getSettlementPopulation(s.id)}` : '';
          nearby = ` · Near ${s.name} (${s.tierLabel}${popNote})`;
          break;
        }
      }
    }
    if (!nearby) {
      const claims = getGoldPanningClaims();
      for (const cl of claims) {
        if (Math.hypot(wx - cl.x, wz - cl.z) < 1300) {
          nearby = ` · ◈ Gold Claim: ${cl.name} (${cl.tierLabel} · ${cl.richness.toFixed(1)}×)`;
          break;
        }
      }
    }
    if (!nearby) {
      for (const wf of macroWorld.waterfalls) {
        if (Math.hypot(wx - wf.x, wz - wf.z) < 1400) {
          nearby = ` · Waterfall: ${wf.name} (${wf.dropMeters}m drop: ${Math.round(wf.upperY)}m → ${Math.round(wf.lowerY)}m)`;
          break;
        }
      }
    }
    const revHit = macroWorld.queryRiver(wx, wz);
    const riverNote =
      revHit && !revHit.inLake && revHit.dist < revHit.halfWidth * 3.5 + 140
        ? ` | ${revHit.river.name}: Water Y ${revHit.waterY.toFixed(1)}m, Depth ${revHit.channelDepth.toFixed(1)}m`
        : '';

    const ew = wx >= 0 ? `${(wx / 1000).toFixed(1)} km E` : `${(-wx / 1000).toFixed(1)} km W`;
    const ns = wz <= 0 ? `${(-wz / 1000).toFixed(1)} km N` : `${(wz / 1000).toFixed(1)} km S`;
    const treePct = Math.round(info.subBiome.treeDensity * 100);
    inspectorEl.textContent = `${ew}, ${ns} | Elev: ${elev}m${riverNote} | ${info.biome.name} (${info.subBiome.label}, Trees: ${treePct}%)${nearby} [Click to Travel]`;
  });

  // Click-to-Fast-Travel anywhere across the 40 km x 25 km frontier!
  canvas2d.addEventListener('click', (e) => {
    if (!macroWorld || viewMode !== '2d' || !controller) return;
    const rect = canvas2d.getBoundingClientRect();
    const px = clamp(((e.clientX - rect.left) / rect.width) * GRID_W, 0, GRID_W - 1);
    const py = clamp(((e.clientY - rect.top) / rect.height) * GRID_H, 0, GRID_H - 1);
    let [wx, wz] = pixelToWorld(px, py);

    // Snap cleanly to clicked Settlement, Native Village, or Exploration Wonder within 1.4 km
    let snapped = false;
    for (const s of macroWorld.settlements) {
      if (Math.hypot(wx - s.x, wz - s.z) < 1300) {
        wx = s.tier === 'port_city' ? s.x + 70 : s.x + 22;
        wz = s.z;
        snapped = true;
        break;
      }
    }
    if (!snapped) {
      for (const ns of macroWorld.nativeSettlements) {
        if (Math.hypot(wx - ns.x, wz - ns.z) < 1300) {
          wx = ns.x + 22;
          wz = ns.z + 10;
          snapped = true;
          break;
        }
      }
    }
    if (!snapped) {
      for (const lm of macroWorld.landmarks) {
        if (Math.hypot(wx - lm.x, wz - lm.z) < 1300) {
          wx = lm.x + 18;
          wz = lm.z + 18;
          snapped = true;
          break;
        }
      }
    }

    // Prevent accidental click deep in the Atlantic Ocean
    const maxLandX = macroWorld.getCoastlineX(wz) - 18;
    if (wx > maxLandX) wx = maxLandX;

    controller.teleportTo(wx, wz, Math.PI / 2);
    close();
  });

  btnMode2d?.addEventListener('click', () => {
    viewMode = '2d';
    refreshView();
  });
  btnMode3d?.addEventListener('click', () => {
    viewMode = '3d';
    refreshView();
  });
  if (btnSimSpeed) {
    const speeds = [1, 10, 50, 200];
    let speedIdx = 0;
    btnSimSpeed.addEventListener('click', (e) => {
      e.stopPropagation();
      speedIdx = (speedIdx + 1) % speeds.length;
      sim.simSpeedMult = speeds[speedIdx];
      btnSimSpeed.textContent = `Sim: ${sim.simSpeedMult}×`;
      btnSimSpeed.classList.toggle('active', sim.simSpeedMult > 1);
      refreshNpcFeed();
      if (viewMode === '2d') render2D(controller?.position || null);
      else sync3DNpcBeacons();
    });
  }
  btnDownload?.addEventListener('click', () => {
    const link = document.createElement('a');
    if (viewMode === '3d' && glRenderer) {
      glRenderer.render(glScene, glCamera);
      link.href = canvas3d.toDataURL('image/png');
      link.download = `frontier-3d-relief-seed-${DEFAULT_WORLD_SEED}.png`;
    } else {
      render2D(controller?.position || null);
      link.href = canvas2d.toDataURL('image/png');
      link.download = `frontier-topo-map-seed-${DEFAULT_WORLD_SEED}.png`;
    }
    link.click();
  });
  btnClose?.addEventListener('click', () => close());

  const onLayerToggle = () => {
    layers.biomes = !!chkBiomes?.checked;
    layers.contours = !!chkContours?.checked;
    layers.rivers = !!chkRivers?.checked;
    layers.settlements = !!chkSettlements?.checked;
    layers.tribes = !!chkTribes?.checked;
    layers.npcs = chkNpcs ? !!chkNpcs.checked : true;
    dirtyBase = true;
    refreshView();
  };
  chkBiomes?.addEventListener('change', onLayerToggle);
  chkContours?.addEventListener('change', onLayerToggle);
  chkRivers?.addEventListener('change', onLayerToggle);
  chkSettlements?.addEventListener('change', onLayerToggle);
  chkTribes?.addEventListener('change', onLayerToggle);
  chkNpcs?.addEventListener('change', onLayerToggle);

  window.addEventListener('resize', () => {
    if (open && viewMode === '3d') resize3D();
  });

  function show() {
    open = true;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    modal.classList.add('visible');
    refreshView();
  }

  function close() {
    open = false;
    modal.classList.remove('visible');
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }
  }

  function toggle() {
    if (open) close();
    else show();
  }

  return {
    isOpen: () => open,
    setContractSystem: (cs) => { _contractSystem = cs; },
    setHerdSim: (hs) => { _herdSim = hs; },
    setPlayerAssets: ({ wagonManager = null, stableSystem = null } = {}) => {
      if (wagonManager) _wagonManager = wagonManager;
      if (stableSystem) _stableSystem = stableSystem;
    },
    show,
    close,
    toggle,
    update(dt = 0.016) {
      if (!open || !sim || !layers.npcs) return;
      // Fallback tick if main loop didn't step sim recently (e.g., after partial HMR)
      if (performance.now() - sim._lastExternalUpdateMs > 250) {
        sim.update(dt, 1.0);
      }
      _npcRedrawAccum += dt;
      if (_npcRedrawAccum >= 0.10) {
        _npcRedrawAccum = 0;
        refreshNpcFeed();
        if (viewMode === '2d') {
          render2D(controller?.position || null);
        }
      }
    }
  };
}
